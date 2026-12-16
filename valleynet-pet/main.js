'use strict';
// ValleyNet Pet — Electron main process.
// Frameless transparent always-on-top window + tray menu + click-through toggle.

const { app, BrowserWindow, Tray, Menu, ipcMain, screen, shell, dialog, nativeImage } = require('electron');
const path = require('path');

let win = null;
let tray = null;
let hidden = false;
let clickThrough = false;
let quitting = false;

function assetPath(name) {
  return path.join(__dirname, 'assets', name);
}

function createWindow() {
  const { width: sw, height: sh } = screen.getPrimaryDisplay().workAreaSize;
  const W = 300;
  const H = 400;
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
  win.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });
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

function updateTrayMenu() {
  if (!tray) return;
  const menu = Menu.buildFromTemplate([
    { label: hidden ? 'Show Valley' : 'Hide Valley', click: toggleShow },
    { label: clickThrough ? '✓ Click-through (pet ignores mouse)' : 'Click-through (pet ignores mouse)', type: 'checkbox', checked: clickThrough, click: toggleClickThrough },
    { type: 'separator' },
    { label: 'Say hi', click: () => win && win.webContents.send('pet:cheer') },
    { label: 'Send to sleep / wake', click: () => win && win.webContents.send('pet:toggle-sleep') },
    { type: 'separator' },
    { label: 'Autostart note…', click: showAutostartNote },
    { label: 'Open autostart folder', click: () => shell.openPath(app.getPath('appData') + '\\Microsoft\\Windows\\Start Menu\\Programs\\Startup').catch(() => {}) },
    { type: 'separator' },
    { label: 'Quit ValleyNet Pet', click: () => { quitting = true; app.quit(); } },
  ]);
  tray.setContextMenu(menu);
  tray.setToolTip(hidden ? 'ValleyNet Pet (hidden — click to show)' : 'ValleyNet Pet');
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
  dialog.showMessageBox({
    type: 'info',
    title: 'ValleyNet Pet — autostart',
    message: 'Start Valley with Windows (two easy options)',
    detail:
      'Option A — Startup folder (no admin):\n' +
      '1. Open the Startup folder from this tray menu.\n' +
      '2. Drop a shortcut to ValleyNet Pet there (or to `npm start` / the portable exe).\n\n' +
      'Option B — Login item (packaged app):\n' +
      'app.setLoginItemSettings({ openAtLogin: true }) is wired in main.js behind --autostart-at-login.\n' +
      'Run the packaged exe once with that flag, or enable it in Task Manager > Startup apps.\n\n' +
      'See README.md for the full steps.',
    buttons: ['Got it'],
  });
}

function createTray() {
  const iconPath = assetPath('valley.webp');
  let icon = nativeImage.createFromPath(iconPath);
  if (icon.isEmpty()) {
    icon = nativeImage.createFromPath(path.join(__dirname, 'renderer', 'index.html')); // fallback, replaced below
  }
  tray = new Tray(icon.isEmpty() ? nativeImage.createEmpty() : icon.resize({ width: 16, height: 16 }));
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
  // Optional: launch packaged app at login with --autostart-at-login
  if (process.argv.includes('--autostart-at-login')) {
    app.setLoginItemSettings({ openAtLogin: true });
  }
  createWindow();
  createTray();
  applyClickThrough();
});

app.on('window-all-closed', (e) => e.preventDefault());
app.on('activate', () => { if (win && hidden) toggleShow(); });
