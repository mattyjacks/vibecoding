'use strict';
// ValleyNet Pet — GiveGigs + Valley Commander (CMDR) integration (main process).
//
// Endpoints used:
//   GET  /api/ai/me            verify sign-in (whoami)
//   GET  /api/agent-mail/list  unread mail / tasks / reminders triage
//   POST /api/ai/commander     coded CMDR (Valley Commander)
//   GET  /api/ai/tools         tools catalog
// Mail UI: https://givegigs.com/mail
//
// Security model (approval-gated writes only):
//   - The API token is encrypted with Electron safeStorage before it touches disk.
//     safeStorage is backed by the OS keychain on every platform:
//       Windows -> DPAPI (Credential Manager family), macOS -> Keychain,
//       Linux   -> libsecret / kwallet. Plaintext token is never written to the
//     repo, to settings files, or to logs.
//   - The pet only READS by default (verify, unread list, commander replies).
//     Anything that sends mail, spends, or mutates state arrives as a
//     `pendingAction` and needs Matthew's explicit Approve click in the pet UI.
//     Deny (or ignoring it) cancels the action. No silent writes, ever.

const { app, shell, safeStorage } = require('electron');
const fs = require('fs');
const path = require('path');

const GIVEGIGS_BASE = 'https://givegigs.com';
const ENDPOINTS = {
  me: '/api/ai/me',
  mailList: '/api/agent-mail/list',
  commander: '/api/ai/commander',
  tools: '/api/ai/tools',
  mailPage: 'https://givegigs.com/mail',
  // Browser sign-in entry point. If GiveGigs ships a device-code flow, point
  // DEVICE_URL at it (e.g. /api/auth/device?app=valleynet-pet); the pet opens
  // it in the SYSTEM browser and then verifies via /api/ai/me.
  signIn: 'https://givegigs.com/signin?app=valleynet-pet',
};

function secretsPath() {
  return path.join(app.getPath('userData'), 'givegigs-secrets.json');
}

function readStore() {
  try {
    const raw = fs.readFileSync(secretsPath(), 'utf8');
    return JSON.parse(raw);
  } catch (_e) {
    return {};
  }
}

function writeStore(obj) {
  fs.mkdirSync(path.dirname(secretsPath()), { recursive: true });
  fs.writeFileSync(secretsPath(), JSON.stringify(obj), { mode: 0o600 });
  try {
    fs.chmodSync(secretsPath(), 0o600);
  } catch (_e) { /* Windows has no POSIX modes; ACLs apply */ }
}

function storageBackend() {
  // Human-readable label for the tray / bubble status per OS.
  if (process.platform === 'win32') return 'DPAPI (Credential Manager family)';
  if (process.platform === 'darwin') return 'Keychain';
  return 'libsecret / kwallet';
}

const GiveGigs = {
  base: GIVEGIGS_BASE,
  endpoints: ENDPOINTS,
  pendingActions: [], // { id, kind, summary, payload, createdAt } — needs Approve click
  _nextActionId: 1,

  isEncryptionAvailable() {
    try {
      return safeStorage.isEncryptionAvailable();
    } catch (_e) {
      return false;
    }
  },

  // --- token handling: encrypted at rest, never plaintext on disk ---

  getToken() {
    const store = readStore();
    if (!store.encryptedToken) return null;
    try {
      const buf = Buffer.from(store.encryptedToken, 'base64');
      return safeStorage.decryptString(buf);
    } catch (_e) {
      return null;
    }
  },

  setToken(token) {
    const clean = String(token || '').trim();
    if (!clean) throw new Error('Empty token.');
    if (!this.isEncryptionAvailable()) {
      throw new Error(
        'OS encryption unavailable (' + storageBackend() + '). ' +
        'Sign-in refused rather than storing a secret insecurely.'
      );
    }
    const enc = safeStorage.encryptString(clean);
    const store = readStore();
    store.encryptedToken = enc.toString('base64');
    store.updatedAt = new Date().toISOString();
    writeStore(store);
  },

  signOut() {
    const store = readStore();
    delete store.encryptedToken;
    delete store.profile;
    writeStore(store);
    this.pendingActions = [];
  },

  status() {
    const store = readStore();
    return {
      signedIn: !!this.getToken(),
      profile: store.profile || null,
      backend: storageBackend(),
      encryption: this.isEncryptionAvailable(),
    };
  },

  // --- sign-in flow: system browser first, API-key entry as fallback ---

  openBrowserSignIn() {
    // Device-code style when GiveGigs offers it, else the normal sign-in page:
    // either way Matthew approves in the SYSTEM browser, never inside the pet.
    return shell.openExternal(ENDPOINTS.signIn);
  },

  openMailPage() {
    return shell.openExternal(ENDPOINTS.mailPage);
  },

  // --- low-level API ---

  async api(pathSuffix, options) {
    const token = this.getToken();
    if (!token) {
      const err = new Error('Not signed in to GiveGigs.');
      err.code = 'NOT_SIGNED_IN';
      throw err;
    }
    const opts = options || {};
    const res = await fetch(this.base + pathSuffix, {
      method: opts.method || 'GET',
      headers: Object.assign(
        { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
        opts.headers || {}
      ),
      body: opts.body ? JSON.stringify(opts.body) : undefined,
    });
    if (res.status === 401 || res.status === 403) {
      const err = new Error('GiveGigs rejected the token (HTTP ' + res.status + '). Sign in again.');
      err.code = 'BAD_TOKEN';
      throw err;
    }
    if (!res.ok) {
      const err = new Error('GiveGigs API error: HTTP ' + res.status + ' on ' + pathSuffix);
      err.code = 'API_ERROR';
      throw err;
    }
    return res.json();
  },

  async verify() {
    const me = await this.api(ENDPOINTS.me);
    const store = readStore();
    store.profile = {
      email: me.email || me.name || 'givegigs-user',
      raw: me,
      verifiedAt: new Date().toISOString(),
    };
    writeStore(store);
    return store.profile;
  },

  async unreadMail() {
    // Read-only triage: unread ai@givegigs.com mail, tasks, reminders.
    const data = await this.api(ENDPOINTS.mailList + '?unread=1');
    const items = Array.isArray(data) ? data : data.items || data.mail || [];
    return items;
  },

  async toolsCatalog() {
    try {
      return await this.api(ENDPOINTS.tools);
    } catch (_e) {
      return null; // catalog is informational; commander still works without it
    }
  },

  // --- Valley Commander (coded CMDR), approval-gated ---

  async askCommander(prompt) {
    // Sends the prompt; returns { reply, pendingActions[] }.
    // NOTHING the commander proposes is executed here — every write-like
    // step comes back as a pendingAction for Matthew to Approve/Deny.
    const data = await this.api(ENDPOINTS.commander, {
      method: 'POST',
      body: { prompt: String(prompt || ''), mode: 'coded-cmdr', readOnly: true },
    });
    const reply = data.reply || data.text || data.message || JSON.stringify(data);
    const proposed = data.pendingActions || data.actions || data.proposals || [];
    this.pendingActions = proposed.map((a) => ({
      id: this._nextActionId++,
      kind: a.kind || a.type || 'write',
      summary: a.summary || a.description || a.label || 'Proposed action',
      payload: a,
      createdAt: new Date().toISOString(),
    }));
    return { reply, pendingActions: this.pendingActions.slice() };
  },

  approveAction(id) {
    // Matthew explicitly approved ONE action in the pet UI. The approval
    // itself is the gate: without this call, pending actions expire untouched.
    const idx = this.pendingActions.findIndex((a) => a.id === Number(id));
    if (idx === -1) {
      const err = new Error('Action not found (it may have expired).');
      err.code = 'NO_SUCH_ACTION';
      throw err;
    }
    const [action] = this.pendingActions.splice(idx, 1);
    // Execution goes back through the commander endpoint WITH explicit
    // approval attached, so the server — not the pet — performs the write.
    return this.api(ENDPOINTS.commander, {
      method: 'POST',
      body: { approveActionId: action.id, action: action.payload, approved: true },
    });
  },

  denyAction(id) {
    const idx = this.pendingActions.findIndex((a) => a.id === Number(id));
    if (idx !== -1) this.pendingActions.splice(idx, 1);
    return { denied: true };
  },
};

module.exports = { GiveGigs };
