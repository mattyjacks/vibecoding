# ValleyNet Pet — Tauri build (lightweight)

Tauri port of the Electron pet. Same renderer (`renderer/`), same pet states
(`pet.js`: idle / stretch / wave / sleep / happy / walk), same GiveGigs
sign-in + Valley Commander approval gates, same `assets/valley.webp`.
Rust backend in `src-tauri/` replaces `main.js` + `givegigs.js`.

Bundle size drops from ~80–180 MB (Electron/Chromium) to ~10–20 MB
(native webview). Behavior is otherwise identical.

## 1. Rust toolchain (install once)

Tauri needs Rust + the platform webview SDK. If `cargo --version` fails,
install Rust first:

```sh
# any OS with a shell: rustup (https://rustup.rs)
curl --proto '=https' --tlsv1.2 -sSf https://sh.rustup.rs | sh
# then restart the shell and verify:
cargo --version
rustc --version
```

Windows (PowerShell):

```powershell
winget install Rustlang.Rustup
# restart the shell, then:
cargo --version
# WebView2 ships with Windows 10 1803+ / 11 — no extra step on Matthew's PC.
# MSVC build tools are required for the default target:
winget install Microsoft.VisualStudio.2022.BuildTools --override "--add Microsoft.VisualStudio.Workload.VCTools --includeRecommended --passive"
```

macOS:

```sh
xcode-select --install   # Xcode CLT (WebKit is built in)
curl --proto '=https' --tlsv1.2 -sSf https://sh.rustup.rs | sh
rustup target add aarch64-apple-darwin x86_64-apple-darwin
```

Ubuntu:

```sh
sudo apt update
sudo apt install -y curl build-essential pkg-config \
  libwebkit2gtk-4.1-dev libjavascriptcoregtk-4.1-dev \
  libsoup-3.0-dev libgtk-3-dev libayatana-appindicator3-dev \
  librsvg2-dev patchelf libsecret-1-dev libssl-dev
curl --proto '=https' --tlsv1.2 -sSf https://sh.rustup.rs | sh
```

`libsecret-1-dev` is what lets the `keyring` crate reach the Linux Secret
Service (GNOME Keyring / KWallet) — the Tauri equivalent of Electron
`safeStorage`.

## 2. First run (any OS)

```sh
cd valleynet-pet
npm install
npm run tauri:icon     # generate src-tauri/icons/* from assets/valley.webp
npm run tauri:dev      # transparent pet, bottom-right, always-on-top
```

`tauri:dev` uses `renderer/` directly (`tauri.conf.json` →
`frontendDist: ../renderer`). `tauri-bridge.js` supplies the same
`window.petAPI` / `window.ggAPI` that `pet.js` / `cmdr.js` already call,
so no renderer logic changed.

## 3. Build installers per OS

```sh
npm run tauri:build          # current OS (portable / dmg / AppImage)
npm run tauri:build:win      # x86_64-pc-windows-msvc (run on Windows)
npm run tauri:build:mac      # universal-apple-darwin (run on a Mac for signing)
npm run tauri:build:linux    # x86_64-unknown-linux-gnu (needs a compositor for transparency)
```

Outputs land in `src-tauri/target/release/bundle/` (git-ignored).
Build the Mac dmg on a Mac and sign it there; the Windows NSIS/MSI
installers and Linux AppImage build on their own OSes in CI too.
(Tauri v2 has no `portable` bundle target — `bundle.targets` only accepts
`app`, `dmg`, `deb`, `rpm`, `appimage`, `pacman`, `msi`, `nsis`. For a
no-install Windows binary, ship `target/release/valleynet-pet.exe`
directly.)

## 4. What maps to what (Electron → Tauri)

| Electron | Tauri |
|---|---|
| `main.js` window/tray/autostart/mail-poll | `src-tauri/src/main.rs` |
| `givegigs.js` + `safeStorage` | `src-tauri/src/givegigs.rs` + `keyring` crate |
| `preload.js` contextBridge | `renderer/tauri-bridge.js` (`invoke`/`listen`, same API shape) |
| `renderer/pet.js`, `cmdr.js`, `styles.css`, `index.html` | unchanged, plus one `<script src="tauri-bridge.js">` line |
| `assets/valley.webp` | unchanged; `npm run tauri:icon` derives installer icons from it |

Transparent `alwaysOnTop` frameless window, tray menu (Show/Hide,
click-through toggle, GiveGigs status, Sign in/Verify/Sign out, Say hi,
Sleep, Quit), click-through via `set_ignore_cursor_events`, autostart via
`tauri-plugin-autostart` (`--autostart-at-login`), external browser via
`tauri-plugin-opener`.

## 5. Secure credential storage per OS

| OS | Backend (`keyring` crate) | Approx. store location |
|---|---|---|
| Windows | Credential Manager (DPAPI family) | Windows Credential Locker |
| macOS | Keychain | login keychain, service `ValleyNet Pet` |
| Ubuntu | Secret Service (`libsecret`) / KWallet | GNOME Keyring / KWallet, service `ValleyNet Pet` |

Sign-in is refused when the OS store is unavailable — same rule as the
Electron build. **Sign out** deletes the credential. Token never touches
the repo (`.gitignore` covers secrets + `src-tauri/target/` + bundles).

## 6. Valley Commander (approval-gated, unchanged contract)

- Ask from the ⚡ panel → `gg_commander` → `POST /api/ai/commander`
  with `{ prompt, mode: 'coded-cmdr', readOnly: true }`.
- Reads render inline; every send/spend/mutate step returns as a
  `pendingActions[]` card with **Approve** / **Deny**.
- Approve re-posts with `{ approveActionId, approved: true }` for that one
  action only. Deny (or ignoring the card) cancels it. No auto-execution.

## 7. CI

`.github/workflows/build-tauri.yml` (copy to the repo root
`.github/workflows/` to enable): installs Node 20 + Rust stable + per-OS
webview deps, runs `npm run tauri:icon` + `tauri build` on
windows/macOS/ubuntu, uploads bundles as artifacts.

## 8. Verification status

The build session shell was broken (`powershell` tool returned
`pipe has been ended`), so `cargo build`, `tauri info`, and
`node --check renderer/tauri-bridge.js` could NOT be executed here.
Before claiming a verified build, run on a working PC:

```sh
cd valleynet-pet
npm run check        # node syntax on renderer + bridge
cargo check --manifest-path src-tauri/Cargo.toml
npm run tauri:build  # per-OS installer smoke
```

GUI checklist (same as Electron): always-on-top over Notepad/browser,
drag moves, 👻 ghost mode, ⚡ sign-in → encrypted status ●, commander
reply + Approve/Deny card, mail bubble click opens the mail page,
tray hide/show + quit, every animation state + one bubble line.
