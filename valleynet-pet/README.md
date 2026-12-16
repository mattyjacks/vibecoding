# ValleyNet Pet ♥⚡

Desktop pet overlay of **Valley** — long blonde hair, glowing red eyes, black gaming
headset, white choker, white tank under black fishnet — floating above all other
programs, signed in to **GiveGigs** with **Valley Commander (coded CMDR)** on board.
Directed by Matthew Jackson, Dec 16, 2026. DIE TRYING.

## What she does

- Always-on-top transparent pet: idle bob/blink, stretch, wave, sleep, happy bounce
  on click, walk/wander along the bottom, drag to move, click-through (ghost) mode.
- **GiveGigs sign-in**: system-browser sign-in first, API-key entry as fallback.
  Key is encrypted with the OS keychain and never touches the repo.
- **Valley Commander**: ask from the ⚡ panel (`POST /api/ai/commander`).
  Reads by default; anything that sends mail or spends arrives as an
  **Approve / Deny** card — nothing executes without Matthew's click.
- **Mail bubbles**: unread `ai@givegigs.com` mail, tasks, and reminders poll every
  60 s and bubble up. Click a mail bubble to open
  [givegigs.com/mail](https://givegigs.com/mail).
- Connection status in the tray menu/tool-tip and the ⚡ panel header.

## Stack choice: Electron (stable) + Tauri (lightweight)

> Dec 16, 2026 (Matthew approved): Tauri scaffold lives in `src-tauri/` —
> see [README-TAURI.md](README-TAURI.md) for the Rust toolchain install,
> per-OS builds, and secure-storage mapping. Electron remains the fallback
> until `npm run tauri:build` is verified on a working PC (this session's
> shell was broken, so no `cargo`/`npm` run happened here).

## Stack choice (original): Electron (not Tauri)

| | Electron (chosen) | Tauri |
|---|---|---|
| Overlay | `transparent` + `frame: false` + `alwaysOnTop` on all three OSes, one-liners | needsOS-specific window/tauri-plugin-positioner setup |
| Tray | one API: taskbar tray / menu bar / AppIndicator | same idea, more config |
| App size | ~80–180 MB (bundles Chromium) | ~10–20 MB (native webview) |
| Toolchain | Node.js only — matches this PC and the existing Valley web code | needs a **Rust toolchain** installed |

Tauri is the smaller, more native long-term home, but its toolchain could not be
verified in the build session (broken shell — see note below), and the pet's UI
is HTML/CSS/JS, which is Electron's home turf. So: **Electron now for reliable
delivery; Tauri later if binary size matters.** The main/renderer split
(`main.js` ↔ `preload.js` ↔ `renderer/`) ports cleanly either way.

> Shell note: the build shell was broken in this session (PowerShell tool
> returned `pipe has been ended`), so `npm install` / `node --check` could not be
> executed here. Run the checks below on Matthew's PC before claiming a verified
> build.

## Layout

```text
valleynet-pet/
  .gitignore            <- secrets/settings/build outputs (committed FIRST, before build)
  .github/workflows/   <- CI: syntax check + win/mac/linux builds
                         (copy build.yml to the repo ROOT .github/workflows to enable)
  assets/
    valley.webp          <- copy provided (320px+ square, transparent bg recommended)
  renderer/
    index.html           <- transparent stage: sprite, bubble, controls, ⚡ panel
    styles.css           <- keyframes + GiveGigs panel styles
    pet.js               <- state machine + speech + wander/drag IPC
    cmdr.js              <- sign-in UI, commander chat, Approve/Deny, mail bubbles
  main.js                <- window, tray + GiveGigs status, autostart per OS, mail poll
  preload.js             <- safe IPC bridges (petAPI + ggAPI; token never leaves main)
  givegigs.js            <- API client, safeStorage token store, approval-gated CMDR
  package.json           <- start / check / dist scripts (win+mac+linux targets)
  README.md
```

## Prerequisites

- Node.js 20+ and npm (https://nodejs.org)
- `assets/valley.webp` in place (the provided copy)
- A GiveGigs account + API key (for the key-entry fallback step)

## Run (dev — any OS)

```powershell
cd C:\GitHub5\vibecoding\valleynet-pet
npm install
npm start
```

macOS / Linux:

```sh
cd valleynet-pet
npm install
npm start
```

Valley appears bottom-right, above other windows. Press ⚡ to open the GiveGigs
panel. She idles, stretches, waves, wanders, naps after ~2 min without clicks
(click to wake) — and bubbles when mail lands.

## GiveGigs sign-in

1. Open the ⚡ panel → **1) Sign in in browser** (opens the system browser —
   use the device-code page there when GiveGigs offers one).
2. **Paste the API key** → **Save key (encrypted)**. The pet verifies with
   `GET /api/ai/me` and shows `GiveGigs ● <email>` in the tray and panel.
3. If the OS keychain is unavailable, sign-in is **refused** rather than storing
   the key insecurely.

Secure storage per OS (Electron `safeStorage`, AES via the OS keychain):

| OS | Backend | File (encrypted blob, userData — never the repo) |
|---|---|---|
| Windows | DPAPI (Credential Manager family) | `%APPDATA%/ValleyNet Pet/givegigs-secrets.json` |
| macOS | Keychain | `~/Library/Application Support/ValleyNet Pet/` |
| Linux | libsecret / kwallet | `~/.config/ValleyNet Pet/` |

Token is wiped on **Sign out**. `.gitignore` covers `*token*.json`,
`secrets.json`, `.env*`, `dist/`, `node_modules/`, packaged binaries.

## Valley Commander (approval-gated)

- Ask from the ⚡ panel. The pet sends `{ prompt, mode: 'coded-cmdr' }` to
  `POST /api/ai/commander` and prints the reply.
- **Default is read/triage**: verify, unread list (`GET /api/agent-mail/list`),
  tools catalog (`GET /api/ai/tools`).
- Any send/spend/mutate step returns as a **pendingAction card** with
  **Approve** and **Deny**. Approve re-posts to `/api/ai/commander` with
  `{ approved: true }` for that one action only; Deny (or ignoring it) cancels.
  The pet never sends mail or spends without that click.

## Mail bubbles

While signed in, the main process polls unread mail every 60 s (baseline seeded
silently; only **new** arrivals bubble). The bubble names sender + subject —
**click it** to open [givegigs.com/mail](https://givegigs.com/mail).

## Tray menu

Right-click (or menu-bar click on macOS) the Valley icon:

- **Show / Hide Valley**, **Click-through**, **Say hi**, **Send to sleep-wake**
- **GiveGigs: connected ● / signed out ○** (status line + tool-tip)
- **Sign in to GiveGigs… / Verify session / Sign out** (contextual)
- **Autostart note…**, **Open autostart folder**, **Quit ValleyNet Pet**

## Autostart per OS

- **Windows**: tray → Open autostart folder → drop a shortcut to the built exe
  (or a bat running `npm start`); or launch once with
  `ValleyNet Pet.exe --autostart-at-login` (`setLoginItemSettings`).
- **macOS**: Settings → General → Login Items (packaged app), or run once with
  `--autostart-at-login`.
- **Linux**: `--autostart-at-login` writes `~/.config/autostart/valleynet-pet.desktop`
  automatically (`setLoginItemSettings` + desktop entry).

## Build installers

```powershell
npm run dist          # all three: win portable + mac dmg + linux AppImage
npm run dist:win      # dist/ValleyNet Pet.exe (portable)
npm run dist:mac      # dmg (build on a Mac for signing)
npm run dist:linux    # AppImage (needs a compositor for transparency)
```

`assets/valley.webp` is baked in via the `files` list in `package.json`.
CI: copy `.github/workflows/build.yml` to the repo root's `.github/workflows/`
for check + matrix builds on push.

## Syntax check (no GUI needed)

```powershell
npm run check
# = node --check main.js && preload.js && givegigs.js && renderer/pet.js && renderer/cmdr.js
```

GUI was **not** tested in the build session (broken shell); on a working PC
confirm: always-on-top over Notepad/browser, drag moves, 👻 ghost mode, ⚡ panel
sign-in → encrypted status ●, commander reply + Approve/Deny card, mail bubble
click opens the mail page, tray hide/show + quit, each animation state + one
bubble line.
