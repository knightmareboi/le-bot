const { contextBridge, ipcRenderer } = require('electron');

const hotkeyCallbacks = new Map();

ipcRenderer.on('bridge:hotkey-triggered', (_evt, id) => {
  const cb = hotkeyCallbacks.get(id);
  if (typeof cb === 'function') cb();
});

contextBridge.exposeInMainWorld('desktopBridge', {
  platform: 'windows',
  listRunningProcesses: () => ipcRenderer.invoke('bridge:list-processes'),
  focusProcess: (pid) => ipcRenderer.invoke('bridge:focus-process', pid),
  registerGlobalHotkey: async (hotkey, onTrigger) => {
    hotkeyCallbacks.set('pause_play', onTrigger);
    return ipcRenderer.invoke('bridge:register-hotkey', 'pause_play', hotkey);
  },
  unregisterGlobalHotkey: async () => {
    hotkeyCallbacks.delete('pause_play');
    return ipcRenderer.invoke('bridge:unregister-hotkey', 'pause_play');
  },
  registerHotkeyById: async (id, hotkey, onTrigger) => {
    hotkeyCallbacks.set(id, onTrigger);
    return ipcRenderer.invoke('bridge:register-hotkey', id, hotkey);
  },
  unregisterHotkeyById: async (id) => {
    hotkeyCallbacks.delete(id);
    return ipcRenderer.invoke('bridge:unregister-hotkey', id);
  },
  showNativeHud: (text, durationMs) =>
    ipcRenderer.invoke('bridge:show-hud', text, durationMs),
  captureNativeFrame: (region) =>
    ipcRenderer.invoke('bridge:capture-native-frame', region),
  storageRead: (key) => ipcRenderer.invoke('bridge:storage-read', key),
  storageWrite: (key, value) => ipcRenderer.invoke('bridge:storage-write', key, value),
});
