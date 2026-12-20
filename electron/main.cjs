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

function parseCsvLine(line) {
  const fields = [];
  let cur = '';
  let inQuotes = false;
  for (let i = 0; i < line.length; i += 1) {
    const ch = line[i];
    if (inQuotes) {
      if (ch === '"' && line[i + 1] === '"') {
        cur += '"';
        i += 1;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        cur += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      fields.push(cur);
      cur = '';
    } else {
      cur += ch;
    }
  }
  fields.push(cur);
  return fields;
}

function parseTasklistMemoryMb(raw) {
  if (!raw) return undefined;
  const digits = String(raw).replace(/[^\d]/g, '');
  if (!digits) return undefined;
  const kb = Number(digits);
  if (!Number.isFinite(kb) || kb <= 0) return undefined;
  return Math.round((kb / 1024) * 10) / 10;
}

function cleanWindowTitle(raw) {
  if (!raw) return '';
  const t = String(raw).trim();
  if (
    !t ||
    /^n\/a$/i.test(t) ||
    /^n\/d$/i.test(t) ||
    /^olemainthreadwndname$/i.test(t) ||
    /^msctfime ui$/i.test(t) ||
    /^default ime$/i.test(t)
  ) {
    return '';
  }
  return t;
}

function runExecBuffer(cmd, args, timeoutMs) {
  return new Promise((resolve) => {
    execFile(
      cmd,
      args,
      {
        windowsHide: true,
        timeout: timeoutMs,
        maxBuffer: 12 * 1024 * 1024,
        encoding: 'buffer',
      },
      (err, stdout) => {
        if (err || !stdout || stdout.length === 0) {
          resolve('');
          return;
        }
        // Strip UTF-8 BOM if present, decode UTF-8 safely (fallback latin1 for Windows-1252)
        const strUtf8 = stdout.toString('utf8').replace(/^\uFEFF/, '');
        if (strUtf8.includes('\uFFFD')) {
          resolve(stdout.toString('latin1'));
        } else {
          resolve(strUtf8);
        }
      }
    );
  });
}

function parseTasklistCsv(output, hasVerboseColumns) {
  const byPid = new Map();
  const lines = String(output || '').split(/\r?\n/);
  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line || !line.startsWith('"')) continue;
    const cols = parseCsvLine(line);
    if (cols.length < 5) continue;
    const executable = String(cols[0] || '').trim();
    const pid = Number(String(cols[1] || '').replace(/[^\d]/g, ''));
    if (!executable || !Number.isInteger(pid) || pid <= 0) continue;
    if (/^system idle process$/i.test(executable)) continue;
    const memoryMb = parseTasklistMemoryMb(cols[4]);
    const windowTitle = hasVerboseColumns && cols.length >= 9 ? cleanWindowTitle(cols[8]) : '';
    if (!byPid.has(pid)) {
      byPid.set(pid, {
        pid,
        executable,
        windowTitle,
        memoryMb,
      });
    }
  }
  return Array.from(byPid.values());
}

function sortProcessesForPicker(list) {
  return [...list].sort((a, b) => {
    const aHasWin = a.windowTitle ? 1 : 0;
    const bHasWin = b.windowTitle ? 1 : 0;
    if (aHasWin !== bHasWin) return bHasWin - aHasWin;
    const memDiff = (b.memoryMb || 0) - (a.memoryMb || 0);
    if (memDiff !== 0) return memDiff;
    return a.executable.localeCompare(b.executable);
  });
}

function getSystem32Binary(relativeParts, fallbackName) {
  const sysRoot = process.env.SystemRoot || 'C:\\Windows';
  const candidate = path.join(sysRoot, 'System32', ...relativeParts);
  return fs.existsSync(candidate) ? candidate : fallbackName;
}

async function listRunningProcesses() {
  if (process.platform === 'win32') {
    const tasklistBin = getSystem32Binary(['tasklist.exe'], 'tasklist.exe');
    const powershellBin = getSystem32Binary(
      ['WindowsPowerShell', 'v1.0', 'powershell.exe'],
      'powershell.exe'
    );

    // Stage 1: tasklist /V /FO CSV /NH (fast, includes Window Title + Memory + PID)
    const verboseOut = await runExecBuffer(tasklistBin, ['/V', '/FO', 'CSV', '/NH'], 15000);
    let list = parseTasklistCsv(verboseOut, true);
    if (list.length > 0) {
      return sortProcessesForPicker(list);
    }

    // Stage 2: tasklist /FO CSV /NH (ultra fast, never hangs on hung windows)
    const basicOut = await runExecBuffer(tasklistBin, ['/FO', 'CSV', '/NH'], 10000);
    list = parseTasklistCsv(basicOut, false);
    if (list.length > 0) {
      return sortProcessesForPicker(list);
    }

    // Stage 3: PowerShell Get-Process fallback (all processes, UTF-8)
    const psScript =
      "[Console]::OutputEncoding=[System.Text.Encoding]::UTF8; Get-Process | Select-Object Id, ProcessName, MainWindowTitle, @{N='MemMb';E={[math]::Round($_.WorkingSet64/1MB,1)}} | ConvertTo-Json -Compress";
    const psOut = await runExecBuffer(
      powershellBin,
      ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-Command', psScript],
      15000
    );
    if (psOut.trim()) {
      try {
        const parsed = JSON.parse(psOut.trim());
        const rows = Array.isArray(parsed) ? parsed : [parsed];
        const normalized = rows
          .map((r) => ({
            pid: Number(r.Id) || 0,
            executable: `${String(r.ProcessName || 'app')}.exe`,
            windowTitle: cleanWindowTitle(r.MainWindowTitle),
            memoryMb: typeof r.MemMb === 'number' ? r.MemMb : undefined,
          }))
          .filter((r) => r.pid > 0);
        if (normalized.length > 0) {
          return sortProcessesForPicker(normalized);
        }
      } catch {
        // ignore JSON parse failure
      }
    }

    return [];
  }

  return new Promise((resolve) => {
    execFile('ps', ['-e', '-o', 'pid=,comm='], { timeout: 5000 }, (err, stdout) => {
      if (err || !stdout) return resolve([]);
      const rows = stdout
        .split('\n')
        .map((line) => line.trim())
        .filter(Boolean)
        .slice(0, 120)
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

  const powershellBin = getSystem32Binary(
    ['WindowsPowerShell', 'v1.0', 'powershell.exe'],
    'powershell.exe'
  );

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
      powershellBin,
      ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-Command', psScript],
      { windowsHide: true, timeout: 8000 },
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
