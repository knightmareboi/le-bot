const { app, BrowserWindow, desktopCapturer, globalShortcut, ipcMain, screen, session } = require('electron');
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

ipcMain.handle('bridge:capture-native-frame', async (_evt, region) => {
  try {
    const primary = screen.getPrimaryDisplay();
    const scale = primary.scaleFactor || 1;
    const thumbW = Math.max(1, Math.round(primary.size.width * scale));
    const thumbH = Math.max(1, Math.round(primary.size.height * scale));
    const sources = await desktopCapturer.getSources({
      types: ['screen'],
      thumbnailSize: { width: thumbW, height: thumbH },
      fetchWindowIcons: false,
    });
    const src = sources[0];
    if (!src || !src.thumbnail || src.thumbnail.isEmpty()) return null;
    if (!region || typeof region !== 'object') {
      return src.thumbnail.toDataURL();
    }
    const imgSize = src.thumbnail.getSize();
    const refW = Number(region.canvasWidth) || imgSize.width;
    const refH = Number(region.canvasHeight) || imgSize.height;
    const sx = imgSize.width / refW;
    const sy = imgSize.height / refH;
    const x = Math.max(0, Math.min(imgSize.width - 1, Math.round((Number(region.x) || 0) * sx)));
    const y = Math.max(0, Math.min(imgSize.height - 1, Math.round((Number(region.y) || 0) * sy)));
    const width = Math.max(1, Math.min(imgSize.width - x, Math.round((Number(region.width) || imgSize.width) * sx)));
    const height = Math.max(1, Math.min(imgSize.height - y, Math.round((Number(region.height) || imgSize.height) * sy)));
    return src.thumbnail.crop({ x, y, width, height }).toDataURL();
  } catch {
    return null;
  }
});

function escapeHtml(text) {
  return String(text || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function pickDesktopSource(sources) {
  return new Promise((resolve) => {
    let settled = false;
    const finish = (choice) => {
      if (settled) return;
      settled = true;
      resolve(choice);
      if (picker && !picker.isDestroyed()) {
        picker.close();
      }
    };

    const picker = new BrowserWindow({
      width: 780,
      height: 540,
      minWidth: 520,
      minHeight: 380,
      parent: mainWindow && !mainWindow.isDestroyed() ? mainWindow : undefined,
      modal: Boolean(mainWindow && !mainWindow.isDestroyed()),
      title: 'Selecionar Tela ou Janela para Captura',
      autoHideMenuBar: true,
      backgroundColor: '#f8fafc',
      webPreferences: {
        contextIsolation: true,
        nodeIntegration: false,
      },
    });

    const cardsHtml = sources
      .map((src, idx) => {
        const isScreen = String(src.id || '').startsWith('screen:');
        const badge = isScreen ? 'TELA' : 'JANELA';
        const thumb = src.thumbnail && !src.thumbnail.isEmpty() ? src.thumbnail.toDataURL() : '';
        return `<a href="pixelflow-pick://select/${idx}" class="card">
          <div class="thumb">${
            thumb ? `<img src="${thumb}" alt="" />` : '<span>Sem prévia</span>'
          }</div>
          <div class="meta">
            <span class="badge ${isScreen ? 'screen' : 'win'}">${badge}</span>
            <span class="name">${escapeHtml(src.name)}</span>
          </div>
        </a>`;
      })
      .join('');

    const html = `<!doctype html><html><head><meta charset="utf-8" /><style>
      *{box-sizing:border-box}
      body{margin:0;padding:18px;font-family:'Segoe UI',system-ui,sans-serif;background:#f8fafc;color:#0f172a}
      header{display:flex;align-items:center;justify-content:space-between;margin-bottom:14px}
      h1{margin:0;font-size:15px;font-weight:700}
      p{margin:2px 0 0;font-size:12px;color:#475569}
      .cancel{text-decoration:none;border:1px solid #cbd5e1;background:#fff;color:#334155;border-radius:6px;padding:6px 12px;font-size:12px;font-weight:600}
      .cancel:hover{background:#f1f5f9}
      .grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(215px,1fr));gap:12px}
      .card{display:flex;flex-direction:column;text-decoration:none;color:inherit;background:#fff;border:1px solid #cbd5e1;border-radius:8px;overflow:hidden;transition:border-color .15s,box-shadow .15s}
      .card:hover{border-color:#0f766e;box-shadow:0 0 0 2px rgba(15,118,110,.2)}
      .thumb{height:126px;background:#0f172a;display:flex;align-items:center;justify-content:center;color:#94a3b8;font-size:11px;overflow:hidden}
      .thumb img{width:100%;height:100%;object-fit:contain}
      .meta{display:flex;align-items:center;gap:6px;padding:8px 10px}
      .badge{font-size:9px;font-weight:700;padding:2px 5px;border-radius:4px;flex-shrink:0}
      .badge.screen{background:#ccfbf1;color:#115e59}
      .badge.win{background:#e0e7ff;color:#3730a3}
      .name{font-size:12px;font-weight:600;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
    </style></head><body>
      <header>
        <div>
          <h1>Selecionar fonte de captura ao vivo</h1>
          <p>Clique na tela ou na janela do aplicativo/jogo que deseja capturar.</p>
        </div>
        <a href="pixelflow-pick://cancel" class="cancel">Cancelar</a>
      </header>
      <div class="grid">${cardsHtml}</div>
    </body></html>`;

    picker.webContents.on('will-navigate', (event, url) => {
      if (url.startsWith('pixelflow-pick://')) {
        event.preventDefault();
        const m = url.match(/^pixelflow-pick:\/\/select\/(\d+)$/);
        if (m) {
          const idx = Number(m[1]);
          finish(sources[idx] || null);
        } else {
          finish(null);
        }
      }
    });

    picker.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
    picker.on('closed', () => {
      if (!settled) {
        settled = true;
        resolve(null);
      }
    });

    picker.loadURL('data:text/html;charset=utf-8,' + encodeURIComponent(html));
  });
}

function setupDisplayCapture() {
  session.defaultSession.setPermissionCheckHandler((_wc, permission) => {
    return permission === 'media' || permission === 'display-capture';
  });
  session.defaultSession.setPermissionRequestHandler((_wc, permission, callback) => {
    if (permission === 'media' || permission === 'display-capture') {
      callback(true);
      return;
    }
    callback(false);
  });

  if (typeof session.defaultSession.setDisplayMediaRequestHandler === 'function') {
    session.defaultSession.setDisplayMediaRequestHandler(async (_request, callback) => {
      try {
        const sources = await desktopCapturer.getSources({
          types: ['screen', 'window'],
          thumbnailSize: { width: 320, height: 180 },
          fetchWindowIcons: false,
        });
        if (!sources || sources.length === 0) {
          callback({});
          return;
        }
        if (sources.length === 1) {
          callback({ video: sources[0] });
          return;
        }
        const selected = await pickDesktopSource(sources);
        if (selected) {
          callback({ video: selected });
        } else {
          callback({});
        }
      } catch {
        callback({});
      }
    });
  }
}

app.whenReady().then(() => {
  setupDisplayCapture();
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
