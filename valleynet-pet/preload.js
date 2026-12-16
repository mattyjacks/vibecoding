'use strict';
// Preload bridge — no Node access in the renderer.
// petAPI: window drag / click-through / cheer. ggAPI: GiveGigs sign-in,
// connection status, Valley Commander (approval-gated), mail actions.
// The API token never leaves the main process.
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('petAPI', {
  dragBy: (dx, dy) => ipcRenderer.send('pet:drag', dx, dy),
  wanderBy: (dx) => ipcRenderer.send('pet:wander', dx),
  setClickThrough: (on) => ipcRenderer.send('pet:set-click-through', !!on),
  onClickThrough: (fn) => ipcRenderer.on('pet:click-through', (_e, on) => fn(!!on)),
  onCheer: (fn) => ipcRenderer.on('pet:cheer', () => fn()),
  onToggleSleep: (fn) => ipcRenderer.on('pet:toggle-sleep', () => fn()),
});

contextBridge.exposeInMainWorld('ggAPI', {
  getStatus: () => ipcRenderer.invoke('gg:get-status'),
  openBrowserSignIn: () => ipcRenderer.invoke('gg:open-browser-signin'),
  saveToken: (token) => ipcRenderer.invoke('gg:save-token', token),
  verify: () => ipcRenderer.invoke('gg:verify'),
  signOut: () => ipcRenderer.invoke('gg:sign-out'),
  commander: (prompt) => ipcRenderer.invoke('gg:commander', prompt),
  approve: (id) => ipcRenderer.invoke('gg:approve', id),
  deny: (id) => ipcRenderer.invoke('gg:deny', id),
  openMail: () => ipcRenderer.invoke('gg:open-mail'),
  onStatus: (fn) => ipcRenderer.on('gg:status', (_e, s) => fn(s)),
  onNotice: (fn) => ipcRenderer.on('gg:notice', (_e, text) => fn(text)),
  onMail: (fn) => ipcRenderer.on('gg:mail', (_e, items) => fn(items)),
  onOpenSignIn: (fn) => ipcRenderer.on('gg:open-signin', () => fn()),
});
