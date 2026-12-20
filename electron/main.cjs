const { app, BrowserWindow, globalShortcut, ipcMain, screen } = require('electron');
const { execFile } = require('child_process');
const fs = require('fs');
const path = require('path');

let mainWindow = null;
let hudWindow = null;
let hudTimer = null;
const registeredHotkeys = new Map(); // id -> accelerator

function normalizeAccelerator(hotkey) {
  if (!hotkey || typeof hotkey !== 'string') return '';
  return hotkey
    .split('+')
    .map((part) => {
      const p = part.trim();
      if (!p) return '';
      if (/^ctrl$/i.test(p)) return 'CommandOrControl';
      if (/^esc$/i.test(p)) return 'Escape';
      if (p.length === 1) return p.toUpperCase();
      return p;
    })
    .filter(Boolean)
    .join('+');
}

function createMainWindow() {
  mainWindow = new BrowserWindow({
    width: 1280,
    height: 820,
    minWidth: 960,
    minHeight: 640,
    title: 'PixelFlow Workbench',
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
    },
  });

  const indexPath = path.join(__dirname, '..', 'dist', 'index.html');
  mainWindow.loadFile(indexPath);

  mainWindow.on('closed', () => {
    mainWindow = null;
  });
}

function showHudMessage(text, durationMs = 5000) {
  const safeText = String(text || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
  const display = screen.getPrimaryDisplay();
  const { width, height } = display.workAreaSize;
  const w = 420;
  const h = 86;

  if (hudTimer) {
    clearTimeout(hudTimer);
    hudTimer = null;
  }

  if (!hudWindow || hudWindow.isDestroyed()) {
    hudWindow = new BrowserWindow({
      width: w,
      height: h,
      x: Math.round((width - w) / 2),
      y: Math.round((height - h) / 2),
      transparent: true,
      frame: false,
      alwaysOnTop: true,
      focusable: false,
      skipTaskbar: true,
      resizable: false,
      hasShadow: false,
      webPreferences: {
        contextIsolation: true,
        nodeIntegration: false,
      },
    });
    hudWindow.setIgnoreMouseEvents(true);
  } else {
    hudWindow.setPosition(Math.round((width - w) / 2), Math.round((height - h) / 2));
  }

  const html = `<!doctype html><html><body style="margin:0;display:flex;align-items:center;justify-content:center;height:100vh;background:transparent;font-family:Segoe UI,system-ui,sans-serif;">
    <div style="padding:12px 26px;border-radius:10px;background:rgba(6,78,59,0.92);border:2px solid #22c55e;color:#4ade80;font-size:22px;font-weight:700;letter-spacing:0.3px;">
      ${safeText}
    </div>
  </body></html>`;

  hudWindow.loadURL('data:text/html;charset=utf-8,' + encodeURIComponent(html));
  hudWindow.showInactive();

  hudTimer = setTimeout(() => {
    if (hudWindow && !hudWindow.isDestroyed()) {
      hudWindow.hide();
    }
    hudTimer = null;
  }, Math.max(500, Math.min(30000, Number(durationMs) || 5000)));
}

function listRunningProcesses() {
  return new Promise((resolve) => {
    if (process.platform === 'win32') {
      const psScript =
        "Get-Process | Where-Object { $_.MainWindowTitle -ne '' } | Select-Object Id, ProcessName, MainWindowTitle, @{N='MemMb';E={[math]::Round($_.WorkingSet64/1MB,1)}} | ConvertTo-Json -Compress";
      execFile(
        'powershell.exe',
        ['-NoProfile', '-NonInteractive', '-Command', psScript],
        { windowsHide: true, timeout: 6000 },
        (err, stdout) => {
          if (err || !stdout.trim()) return resolve([]);
          try {
            const parsed = JSON.parse(stdout.trim());
            const rows = Array.isArray(parsed) ? parsed : [parsed];
            resolve(
              rows.map((r) => ({
                pid: Number(r.Id) || 0,
                executable: `${String(r.ProcessName || 'app')}.exe`,
                windowTitle: String(r.MainWindowTitle || ''),
                memoryMb: typeof r.MemMb === 'number' ? r.MemMb : undefined,
              }))
            );
          } catch {
            resolve([]);
          }
        }
      );
      return;
    }

    execFile('ps', ['-e', '-o', 'pid=,comm='], { timeout: 4000 }, (err, stdout) => {
      if (err || !stdout) return resolve([]);
      const rows = stdout
        .split('\n')
        .map((line) => line.trim())
        .filter(Boolean)
        .slice(0, 60)
        .map((line) => {
          const match = line.match(/^(\d+)\s+(.*)$/);
          if (!match) return null;
          return {
            pid: Number(match[1]),
            executable: match[2],
            windowTitle: match[2],
          };
        })
        .filter(Boolean);
      resolve(rows);
    });
  });
}

function focusProcess(pid) {
  const safePid = Number(pid);
  if (!Number.isInteger(safePid) || safePid <= 0) return Promise.resolve(false);
  if (process.platform !== 'win32') return Promise.resolve(false);

  return new Promise((resolve) => {
    const psScript = `Add-Type @"
using System;
using System.Runtime.InteropServices;
public class WinFocus {
  [DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr hWnd);
  [DllImport("user32.dll")] public static extern bool ShowWindow(IntPtr hWnd, int nCmdShow);
}
"@
$p = Get-Process -Id ${safePid} -ErrorAction SilentlyContinue
if ($p -and $p.MainWindowHandle -ne 0) {
  [WinFocus]::ShowWindow($p.MainWindowHandle, 9) | Out-Null
  [WinFocus]::SetForegroundWindow($p.MainWindowHandle) | Out-Null
  'ok'
}`;
    execFile(
      'powershell.exe',
      ['-NoProfile', '-NonInteractive', '-Command', psScript],
      { windowsHide: true, timeout: 4000 },
      (err, stdout) => resolve(!err && stdout.includes('ok'))
    );
  });
}

function getStorageFilePath(key) {
  const safeName = String(key || 'default').replace(/[^a-zA-Z0-9_-]/g, '_');
  return path.join(app.getPath('userData'), 'pixelflow-data', `${safeName}.json`);
}

function unregisterById(id) {
  const prev = registeredHotkeys.get(id);
  if (prev) {
    try {
      globalShortcut.unregister(prev);
    } catch {
      // ignore invalid unregister
    }
    registeredHotkeys.delete(id);
  }
}

ipcMain.handle('bridge:list-processes', async () => listRunningProcesses());
ipcMain.handle('bridge:focus-process', async (_evt, pid) => focusProcess(pid));
ipcMain.handle('bridge:show-hud', async (_evt, text, durationMs) => {
  showHudMessage(text, durationMs);
});

ipcMain.handle('bridge:register-hotkey', async (_evt, id, hotkey) => {
  const keyId = String(id || 'pause_play');
  unregisterById(keyId);
  const accel = normalizeAccelerator(hotkey);
  if (!accel) return false;
  try {
    const ok = globalShortcut.register(accel, () => {
      if (mainWindow && !mainWindow.isDestroyed()) {
        mainWindow.webContents.send('bridge:hotkey-triggered', keyId);
      }
    });
    if (ok) registeredHotkeys.set(keyId, accel);
    return ok;
  } catch {
    return false;
  }
});

ipcMain.handle('bridge:unregister-hotkey', async (_evt, id) => {
  unregisterById(String(id || 'pause_play'));
});

ipcMain.handle('bridge:storage-read', async (_evt, key) => {
  try {
    const filePath = getStorageFilePath(key);
    if (!fs.existsSync(filePath)) return null;
    return fs.readFileSync(filePath, 'utf-8');
  } catch {
    return null;
  }
});

ipcMain.handle('bridge:storage-write', async (_evt, key, value) => {
  try {
    const filePath = getStorageFilePath(key);
    fs.mkdirSync(path.dirname(filePath), { recursive: true });
    fs.writeFileSync(filePath, String(value ?? ''), 'utf-8');
  } catch {
    // ignore storage write failures
  }
});

app.whenReady().then(() => {
  createMainWindow();
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createMainWindow();
  });
});

app.on('will-quit', () => {
  globalShortcut.unregisterAll();
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});
