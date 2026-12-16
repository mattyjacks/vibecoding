'use strict';
// Preload bridge — no Node access in the renderer.
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('petAPI', {
  dragBy: (dx, dy) => ipcRenderer.send('pet:drag', dx, dy),
  wanderBy: (dx) => ipcRenderer.send('pet:wander', dx),
  setClickThrough: (on) => ipcRenderer.send('pet:set-click-through', !!on),
  onClickThrough: (fn) => ipcRenderer.on('pet:click-through', (_e, on) => fn(!!on)),
  onCheer: (fn) => ipcRenderer.on('pet:cheer', () => fn()),
  onToggleSleep: (fn) => ipcRenderer.on('pet:toggle-sleep', () => fn()),
});
