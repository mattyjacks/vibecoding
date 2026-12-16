# ValleyNet Pet ♥

Desktop pet overlay of **Valley** — long blonde hair, glowing red eyes, black gaming
headset, white choker, white tank under black fishnet — floating above all other
programs on Windows. Directed by Matthew Jackson, Dec 16, 2026. DIE TRYING.

## Stack choice

**Electron** (not Tauri / WinForms).

- Transparent frameless `alwaysOnTop` window + `setIgnoreMouseEvents` click-through
  + real system tray menu are all one-liners in Electron; WinForms transparency is
  painful and animation is manual; Tauri would need a Rust toolchain installed.
- Pet is HTML/CSS/JS (sprite + speech bubbles + keyframe state machine), which is
  Electron's home turf and matches the existing Valley showcase web code.
- Trade-off: Electron bundles Chromium (~80–180 MB portable). Accepted because
  reliability on an unknown PC beats binary size for a pet overlay.

> Runtime check note: the build shell was broken in this session (PowerShell tool
> returned `pipe has been ended`), so installed runtimes could not be probed and
> `npm install` / `node --check` could not be executed here. Run the checks below
> on Matthew's PC before claiming a verified build.

## Layout

```text
valleynet-pet/
  assets/
    valley.webp        <- copy provided (320px+ square, transparent bg recommended)
  renderer/
    index.html         <- transparent stage: sprite, bubble, controls
    styles.css         <- all keyframes: bob/blink, stretch, wave, sleep, happy, walk
    pet.js             <- state machine + speech + wander/drag IPC
  main.js              <- window, tray, click-through, wander clamp, autostart flag
  preload.js           <- safe IPC bridge (petAPI)
  package.json         <- start / check / dist scripts
  README.md
```

## Prerequisites

- Node.js 20+ and npm (https://nodejs.org)
- `assets/valley.webp` in place (the provided copy)

## Run (dev)

```powershell
cd C:\GitHub5\vibecoding\valleynet-pet
npm install
npm start
```

Valley appears bottom-right, above other windows. Drag her to move. Click her for a
happy bounce. She idles (bob + blink), stretches, waves, wanders along the bottom,
and naps after ~2 min without clicks (click to wake).

## Tray menu

Right-click the Valley tray icon:

- **Show / Hide Valley**
- **Click-through** — when on, mouse passes through the pet (can't drag/click her;
  use the tray to toggle back, or the 👻 button in the window)
- **Say hi / Send to sleep-wake**
- **Autostart note…** — in-app instructions
- **Open autostart folder**
- **Quit ValleyNet Pet**

## Autostart with Windows

Option A — Startup folder (no admin, recommended):

1. Tray → **Open autostart folder**.
2. Put a shortcut to the built `ValleyNet Pet.exe` (or a `valleynet-pet.bat` containing
   `npm start --prefix C:\GitHub5\vibecoding\valleynet-pet`) in that folder.
3. Reboot — Valley boots with Windows.

Option B — login item (packaged app): launch once with
`ValleyNet Pet.exe --autostart-at-login`; `main.js` calls
`app.setLoginItemSettings({ openAtLogin: true })`.

## Build a portable exe

```powershell
npm run dist
```

Output: `dist/ValleyNet Pet.exe` (portable, no installer). Ship it with
`assets/valley.webp` baked in via the `files` list in `package.json`.

## Syntax check (no GUI needed)

```powershell
npm run check
# = node --check main.js && node --check preload.js && node --check renderer/pet.js
```

GUI was **not** tested in the build session (broken shell); run `npm start` on a
working PC and confirm: always-on-top over Notepad/browser, drag moves, 👻 toggles
click-through, tray hide/show + quit work, each state (idle/stretch/wave/sleep/
happy/walk) + one bubble line appears.
