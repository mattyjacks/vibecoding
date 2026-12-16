'use strict';
// ValleyNet Pet — Electron main process.
// Frameless transparent always-on-top window + tray menu + click-through toggle
// + GiveGigs sign-in / Valley Commander (approval-gated writes) + mail polling.
//
// Cross-platform notes:
//   Overlay: transparent+frame:false+alwaysOnTop on all three OSes; on macOS
//     setVisibleOnAllWorkspaces(visibleOnFullScreen) keeps Valley above
//     fullscreen apps; on Linux a compositor must be running for transparency.
//   Tray: Windows taskbar tray, macOS menu bar, Linux AppIndicator — one API.
//   Autostart: setLoginItemSettings on Windows/macOS; a .desktop file in
//     ~/.config/autostart on Linux (ensureLinuxAutostart).
//   Secrets: Electron safeStorage -> DPAPI (Windows) / Keychain (macOS) /
//     libsecret (Linux). See givegigs.js.

const { app, BrowserWindow, Tray, Menu, ipcMain, screen, shell, dialog, nativeImage } = require('electron');
const path = require('path');
const fs = require('fs');
const { GiveGigs } = require('./givegigs');

let win = null;
let tray = null;
let hidden = false;
let clickThrough = false;
let quitting = false;
let ggConnected = false; // GiveGigs connection status shown in tray + bubble
let mailTimer = null;
let seenMailIds = new Set();

function assetPath(name) {
  return path.join(__dirname, 'assets', name);
}

function createWindow() {
  const { width: sw, height: sh } = screen.getPrimaryDisplay().workAreaSize;
  const W = 300;
  const H = 460; // taller than v1: room for the Commander panel
  const x = sw - W - 24;
  const y = sh - H - 48; // rest just above taskbar

  win = new BrowserWindow({
    width: W,
    height: H,
    x,
    y,
    transparent: true,
    frame: false,
    alwaysOnTop: true,
    skipTaskbar: false,
    resizable: false,
    hasShadow: false,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
    },
  });

  // Keep above all other programs, including fullscreen-ish apps.
  win.setAlwaysOnTop(true, 'screen-saver');
  if (process.platform === 'darwin') {
    // macOS: stay visible across spaces / above fullscreen windows.
    win.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });
  } else {
    win.setVisibleOnAllWorkspaces(true);
  }
  win.loadFile(path.join(__dirname, 'renderer', 'index.html'));

  win.on('close', (e) => {
    if (!quitting) {
      e.preventDefault();
      win.hide();
      hidden = true;
      updateTrayMenu();
    }
  });
}

function applyClickThrough() {
  if (!win) return;
  // forward:true lets hover/mousemove reach the page when ignored is false path;
  // when true, clicks pass through to windows below.
  win.setIgnoreMouseEvents(clickThrough, { forward: true });
  if (win.webContents) win.webContents.send('pet:click-through', clickThrough);
}

function ggStatusLabel() {
  return ggConnected ? 'GiveGigs: connected ●' : 'GiveGigs: signed out ○';
}

function updateTrayMenu() {
  if (!tray) return;
  const menu = Menu.buildFromTemplate([
    { label: hidden ? 'Show Valley' : 'Hide Valley', click: toggleShow },
    { label: clickThrough ? '✓ Click-through (pet ignores mouse)' : 'Click-through (pet ignores mouse)', type: 'checkbox', checked: clickThrough, click: toggleClickThrough },
    { type: 'separator' },
    { label: ggStatusLabel(), enabled: false },
    ggConnected
      ? { label: 'Verify GiveGigs session', click: () => { verifySession(true); } }
      : { label: 'Sign in to GiveGigs…', click: () => { if (win) win.webContents.send('gg:open-signin'); } },
    ggConnected
      ? { label: 'Sign out of GiveGigs', click: () => { handleSignOut(); } }
      : { label: 'Open givegigs.com/mail', click: () => { GiveGigs.openMailPage(); } },
    { type: 'separator' },
    { label: 'Say hi', click: () => win && win.webContents.send('pet:cheer') },
    { label: 'Send to sleep / wake', click: () => win && win.webContents.send('pet:toggle-sleep') },
    { type: 'separator' },
    { label: 'Autostart note…', click: showAutostartNote },
    { label: 'Open autostart folder', click: openAutostartLocation },
    { type: 'separator' },
    { label: 'Quit ValleyNet Pet', click: () => { quitting = true; app.quit(); } },
  ]);
  tray.setContextMenu(menu);
  const base = hidden ? 'ValleyNet Pet (hidden — click to show)' : 'ValleyNet Pet';
  tray.setToolTip(ggConnected ? base + ' — GiveGigs connected' : base + ' — GiveGigs signed out');
  if (win && win.webContents) win.webContents.send('gg:status', currentStatus());
}

function currentStatus() {
  const s = GiveGigs.status();
  s.connected = ggConnected;
  return s;
}

function toggleShow() {
  if (!win) return;
  hidden = !hidden;
  if (hidden) win.hide();
  else { win.show(); }
  updateTrayMenu();
}

function toggleClickThrough() {
  clickThrough = !clickThrough;
  applyClickThrough();
  updateTrayMenu();
}

function showAutostartNote() {
  const perOS =
    process.platform === 'win32'
      ? 'Windows: Startup-folder shortcut (no admin) or run the packaged exe once with --autostart-at-login.\n'
      : process.platform === 'darwin'
        ? 'macOS: packaged app -> Settings > General > Login Items, or run once with --autostart-at-login (setLoginItemSettings).\n'
        : 'Linux: a valleynet-pet.desktop file in ~/.config/autostart (created automatically with --autostart-at-login).\n';
  dialog.showMessageBox({
    type: 'info',
    title: 'ValleyNet Pet — autostart',
    message: 'Start Valley with your computer',
    detail: perOS + '\nSee README.md for the full per-OS steps.',
    buttons: ['Got it'],
  });
}

function openAutostartLocation() {
  if (process.platform === 'win32') {
    Promise.resolve(shell.openPath(path.join(app.getPath('appData'), 'Microsoft', 'Windows', 'Start Menu', 'Programs', 'Startup'))).catch(() => {});
  } else if (process.platform === 'darwin') {
    Promise.resolve(shell.openPath(path.join(app.getPath('home'), 'Library', 'LaunchAgents'))).catch(() => {});
  } else {
    const dir = path.join(app.getPath('home'), '.config', 'autostart');
    try { fs.mkdirSync(dir, { recursive: true }); } catch (_e) { /* already exists */ }
    Promise.resolve(shell.openPath(dir)).catch(() => {});
  }
}

function ensureLinuxAutostart() {
  // setLoginItemSettings covers Windows/macOS; on Linux write the .desktop entry.
  if (process.platform !== 'linux') return;
  try {
    const dir = path.join(app.getPath('home'), '.config', 'autostart');
    fs.mkdirSync(dir, { recursive: true });
    const execPath = process.execPath.includes('electron')
      ? 'npm start --prefix ' + __dirname
      : '"' + process.execPath + '"';
    const desktop = '[Desktop Entry]\nType=Application\nName=ValleyNet Pet\nExec=' +
      execPath + '\nX-GNOME-Autostart-enabled=true\nNoDisplay=false\n';
    fs.writeFileSync(path.join(dir, 'valleynet-pet.desktop'), desktop);
  } catch (_e) { /* autostart is best-effort on Linux */ }
}

// --- GiveGigs session handling (main process owns the token) ---

async function verifySession(announce) {
  try {
    const profile = await GiveGigs.verify();
    ggConnected = true;
    updateTrayMenu();
    if (win) {
      win.webContents.send('gg:status', currentStatus());
      if (announce) win.webContents.send('gg:notice', 'Signed in as ' + profile.email + ' — Valley Commander ready.');
    }
    startMailPoll();
    return profile;
  } catch (err) {
    ggConnected = false;
    updateTrayMenu();
    if (win) {
      win.webContents.send('gg:status', currentStatus());
      if (announce) win.webContents.send('gg:notice', 'GiveGigs: ' + err.message);
    }
    return null;
  }
}

function handleSignOut() {
  GiveGigs.signOut();
  ggConnected = false;
  seenMailIds = new Set();
  stopMailPoll();
  updateTrayMenu();
  if (win) {
    win.webContents.send('gg:status', currentStatus());
    win.webContents.send('gg:notice', 'Signed out. Token wiped from ' + GiveGigs.status().backend + '.');
  }
}

function mailId(m, i) {
  return String(m.id || m.uid || m.subject || ('mail-' + i));
}

async function pollMailOnce() {
  if (!ggConnected) return;
  let items = [];
  try {
    items = await GiveGigs.unreadMail();
  } catch (err) {
    if (err && (err.code === 'BAD_TOKEN' || err.code === 'NOT_SIGNED_IN')) {
      ggConnected = false;
      updateTrayMenu();
      if (win) {
        win.webContents.send('gg:status', currentStatus());
        win.webContents.send('gg:notice', 'GiveGigs session expired — sign in again.');
      }
      stopMailPoll();
    }
    return;
  }
  if (!Array.isArray(items)) return;
  const fresh = [];
  items.forEach((m, i) => {
    const id = mailId(m, i);
    if (!seenMailIds.has(id)) {
      seenMailIds.add(id);
      fresh.push({ id, from: m.from || 'ai@givegigs.com', subject: m.subject || '(no subject)', kind: m.kind || m.type || 'mail' });
    }
  });
  // First successful poll seeds the baseline silently; only NEW arrivals bubble.
  if (pollMailOnce._seeded && fresh.length && win) {
    win.webContents.send('gg:mail', fresh);
  }
  pollMailOnce._seeded = true;
}

function startMailPoll() {
  stopMailPoll();
  pollMailOnce._seeded = false;
  mailTimer = setInterval(pollMailOnce, 60000);
  setTimeout(pollMailOnce, 5000); // quick baseline shortly after sign-in
}

function stopMailPoll() {
  if (mailTimer) clearInterval(mailTimer);
  mailTimer = null;
}

// --- IPC: renderer asks, main answers (token never leaves main) ---

ipcMain.handle('gg:get-status', () => currentStatus());

ipcMain.handle('gg:open-browser-signin', () => GiveGigs.openBrowserSignIn());

ipcMain.handle('gg:save-token', (_e, token) => {
  GiveGigs.setToken(token);
  return verifySession(false).then((profile) => ({ ok: !!profile, profile }));
});

ipcMain.handle('gg:verify', () => verifySession(true).then((p) => ({ ok: !!p })));

// Coded CMDR: read/triage by default; writes come back as pendingActions.
ipcMain.handle('gg:commander', (_e, prompt) => GiveGigs.askCommander(prompt));

ipcMain.handle('gg:approve', (_e, id) => GiveGigs.approveAction(id));

ipcMain.handle('gg:deny', (_e, id) => GiveGigs.denyAction(id));

ipcMain.handle('gg:sign-out', () => { handleSignOut(); return { ok: true }; });

ipcMain.handle('gg:open-mail', () => GiveGigs.openMailPage());

function createTray() {
  const iconPath = assetPath('valley.webp');
  const loaded = nativeImage.createFromPath(iconPath);
  const icon = loaded.isEmpty() ? nativeImage.createEmpty() : loaded.resize({ width: 16, height: 16 });
  tray = new Tray(icon);
  tray.on('click', toggleShow);
  updateTrayMenu();
}

// Renderer-initiated window nudges for the wander behavior.
function clamp(n, lo, hi) { return Math.max(lo, Math.min(hi, n)); }

ipcMain.on('pet:drag', (_e, dx, dy) => {
  if (!win || clickThrough) return;
  const [x, y] = win.getPosition();
  win.setPosition(Math.round(x + dx), Math.round(y + dy));
});

ipcMain.on('pet:wander', (_e, dx) => {
  if (!win || hidden) return;
  const bounds = screen.getPrimaryDisplay().workArea;
  const [x, y] = win.getPosition();
  const size = win.getSize();
  const nx = clamp(Math.round(x + dx), bounds.x, bounds.x + bounds.width - size[0]);
  win.setPosition(nx, y); // y stays pinned near the bottom
});

ipcMain.on('pet:set-click-through', (_e, on) => {
  clickThrough = !!on;
  applyClickThrough();
  updateTrayMenu();
});

app.whenReady().then(() => {
  // Optional: launch packaged app at login with --autostart-at-login.
  // Windows/macOS via login items; Linux via ~/.config/autostart entry.
  if (process.argv.includes('--autostart-at-login')) {
    try {
      app.setLoginItemSettings({ openAtLogin: true });
    } catch (_e) { /* Linux builds may not support login items */ }
    ensureLinuxAutostart();
  }
  createWindow();
  createTray();
  applyClickThrough();
  // Silent restore: if a token was stored last run, verify it (no bubble spam).
  if (GiveGigs.getToken()) verifySession(false);
  else updateTrayMenu();
});

app.on('window-all-closed', (e) => e.preventDefault());
app.on('activate', () => { if (win && hidden) toggleShow(); });
