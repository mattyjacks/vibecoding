'use strict';
/* ValleyNet Pet — Tauri bridge (replaces Electron preload.js).
   Provides the SAME window.petAPI + window.ggAPI shape that pet.js and
   cmdr.js already use, backed by Tauri commands/events instead of IPC.
   No-op when Tauri is absent (Electron/dev-browser keeps working). */

(function () {
  if (window.petAPI && window.ggAPI) return; // Electron preload already did it
  var T = window.__TAURI__;
  if (!T || !T.core) return; // plain browser preview: cmdr.js shows "no bridge"

  var invoke = T.core.invoke;
  var listen = T.event.listen;

  function on(event, fn) {
    listen(event, function (e) { fn(e.payload); }).catch(function () {});
  }

  // pet.js expects: dragBy, wanderBy, setClickThrough, onClickThrough,
  // onCheer, onToggleSleep. Events from Rust: pet:click-through, pet:cheer,
  // pet:toggle-sleep.
  window.petAPI = {
    dragBy: function (dx, dy) { invoke('pet_drag', { dx: dx, dy: dy }).catch(function () {}); },
    wanderBy: function (dx) { invoke('pet_wander', { dx: dx }).catch(function () {}); },
    setClickThrough: function (on) { invoke('pet_set_click_through', { on: !!on }).catch(function () {}); },
    onClickThrough: function (fn) { on('pet:click-through', function (v) { fn(!!v); }); },
    onCheer: function (fn) { on('pet:cheer', fn); },
    onToggleSleep: function (fn) { on('pet:toggle-sleep', fn); },
  };

  // cmdr.js expects: getStatus, openBrowserSignIn, saveToken, verify,
  // signOut, commander, approve, deny, openMail, onStatus, onNotice,
  // onMail, onOpenSignIn. Events from Rust: gg:status, gg:notice,
  // gg:mail, gg:open-signin.
  window.ggAPI = {
    getStatus: function () { return invoke('gg_get_status'); },
    openBrowserSignIn: function () { return invoke('gg_open_browser_signin'); },
    saveToken: function (token) { return invoke('gg_save_token', { token: token }); },
    verify: function () { return invoke('gg_verify'); },
    signOut: function () { return invoke('gg_sign_out'); },
    commander: function (prompt) { return invoke('gg_commander', { prompt: prompt }); },
    approve: function (id) { return invoke('gg_approve', { id: Number(id) }); },
    deny: function (id) { return invoke('gg_deny', { id: Number(id) }); },
    openMail: function () { return invoke('gg_open_mail'); },
    onStatus: function (fn) { on('gg:status', fn); },
    onNotice: function (fn) { on('gg:notice', fn); },
    onMail: function (fn) { on('gg:mail', fn); },
    onOpenSignIn: function (fn) { on('gg:open-signin', fn); },
  };
})();
