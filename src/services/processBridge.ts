import { RegionCapture } from '../types';

export type NativePlatform = 'windows' | 'android' | 'preview';

export interface RunningProcess {
  pid: number;
  executable: string;
  windowTitle: string;
  memoryMb?: number;
}

export interface DesktopProcessBridge {
  /** Identifies the compiled native runtime host ('windows' for .exe, 'android' for .apk) */
  platform?: 'windows' | 'android';
  /** Returns all active processes/apps reported by the host OS (Windows Task Manager / Android active apps) */
  listRunningProcesses: () => Promise<RunningProcess[]>;
  /** Optionally focuses/maximizes the chosen application window when confirmed */
  focusProcess?: (pid: number) => Promise<boolean>;
  /** Captures a region directly from the desktop/device screen overlay */
  captureScreenRegion?: () => Promise<RegionCapture | null>;
  /** Registers a system-wide pause/play hotkey active even when another app is focused */
  registerGlobalHotkey?: (hotkey: string, onTrigger: () => void) => Promise<boolean>;
  /** Removes any previously registered system-wide pause/play hotkey */
  unregisterGlobalHotkey?: () => Promise<void>;
  /** Displays a floating HUD text overlay directly over the game/app screen */
  showNativeHud?: (text: string, durationMs: number) => Promise<void>;
  /** Compares a saved RegionCapture template against the live screen */
  compareScreenRegion?: (region: RegionCapture) => Promise<{ match: boolean; confidence: number }>;
  /** Reads a numeric bar value (e.g. HP or Prayer points 0..99+) from a health/prayer bar element region */
  readBarPoints?: (region: RegionCapture) => Promise<number | null>;
  /** Optional native mapper hooks for real-time desktop/device region scanning */
  startNativeMapper?: (config: {
    region: RegionCapture;
    intervalMs: number;
    tileSizePx: number;
    sensitivity: number;
  }) => Promise<boolean>;
  stopNativeMapper?: () => Promise<void>;
  captureNativeFrame?: (region: RegionCapture) => Promise<string | null>;
  syncMapperSnapshot?: (payloadJson: string) => Promise<void>;
  /** Enables/updates a persistent translucent overlay HUD highlighting mapped assets/entities with their IDs */
  setNativeHighlightHud?: (
    enabled: boolean,
    items: Array<{
      shortId: string;
      label: string;
      kind: 'asset' | 'entity';
      category: string;
      color: string;
      x: number;
      y: number;
      width: number;
      height: number;
      sqmX: number;
      sqmY: number;
      z: number;
    }>
  ) => Promise<void>;
  /** Optional keyed global hotkeys (e.g. 'pause_play', 'mapper_toggle') */
  registerHotkeyById?: (id: string, hotkey: string, onTrigger: () => void) => Promise<boolean>;
  unregisterHotkeyById?: (id: string) => Promise<void>;
  /** Optional native persistent storage hooks (AppData JSON on Windows / FilesDir on Android) */
  storageRead?: (key: string) => Promise<string | null>;
  storageWrite?: (key: string, value: string) => Promise<void>;
}

declare global {
  interface Window {
    desktopBridge?: DesktopProcessBridge;
  }
}

export function getNativePlatform(): NativePlatform {
  if (typeof window === 'undefined' || !window.desktopBridge) {
    return 'preview';
  }
  return window.desktopBridge.platform ?? 'windows';
}

export function hasDesktopBridge(): boolean {
  return (
    typeof window !== 'undefined' &&
    typeof window.desktopBridge?.listRunningProcesses === 'function'
  );
}

export async function captureDesktopRegionNative(): Promise<RegionCapture | null> {
  if (typeof window === 'undefined' || typeof window.desktopBridge?.captureScreenRegion !== 'function') {
    return null;
  }
  return window.desktopBridge.captureScreenRegion();
}

/**
 * Fetches real running executables/apps when compiled into the native
 * Windows (.exe via Tauri/Electron/WebView2) or Android (.apk via Capacitor) host.
 */
export async function fetchSystemExecutables(): Promise<RunningProcess[] | null> {
  if (!hasDesktopBridge()) {
    return null;
  }
  const items = await window.desktopBridge!.listRunningProcesses();
  return Array.isArray(items) ? items : [];
}

export async function focusSystemProcess(pid: number): Promise<boolean> {
  if (typeof window === 'undefined' || typeof window.desktopBridge?.focusProcess !== 'function') {
    return false;
  }
  return window.desktopBridge.focusProcess(pid);
}

export async function registerNativeGlobalHotkey(
  hotkey: string,
  onTrigger: () => void
): Promise<boolean> {
  if (typeof window === 'undefined' || typeof window.desktopBridge?.registerGlobalHotkey !== 'function') {
    return false;
  }
  return window.desktopBridge.registerGlobalHotkey(hotkey, onTrigger);
}

export async function unregisterNativeGlobalHotkey(): Promise<void> {
  if (typeof window === 'undefined' || typeof window.desktopBridge?.unregisterGlobalHotkey !== 'function') {
    return;
  }
  await window.desktopBridge.unregisterGlobalHotkey();
}

export async function registerNativeHotkeyById(
  id: string,
  hotkey: string,
  onTrigger: () => void
): Promise<boolean> {
  if (typeof window === 'undefined' || typeof window.desktopBridge?.registerHotkeyById !== 'function') {
    return false;
  }
  return window.desktopBridge.registerHotkeyById(id, hotkey, onTrigger);
}

export async function unregisterNativeHotkeyById(id: string): Promise<void> {
  if (typeof window === 'undefined' || typeof window.desktopBridge?.unregisterHotkeyById !== 'function') {
    return;
  }
  await window.desktopBridge.unregisterHotkeyById(id);
}

export async function showNativeHudOverlay(text: string, durationMs = 5000): Promise<boolean> {
  if (typeof window === 'undefined' || typeof window.desktopBridge?.showNativeHud !== 'function') {
    return false;
  }
  await window.desktopBridge.showNativeHud(text, durationMs);
  return true;
}

export async function captureNativeMapperFrame(region: RegionCapture): Promise<string | null> {
  if (typeof window === 'undefined' || typeof window.desktopBridge?.captureNativeFrame !== 'function') {
    return null;
  }
  return window.desktopBridge.captureNativeFrame(region);
}

export async function syncNativeMapperSnapshot(payloadJson: string): Promise<boolean> {
  if (typeof window === 'undefined' || typeof window.desktopBridge?.syncMapperSnapshot !== 'function') {
    return false;
  }
  await window.desktopBridge.syncMapperSnapshot(payloadJson);
  return true;
}

export async function syncNativeHighlightHud(
  enabled: boolean,
  items: Array<{
    shortId: string;
    label: string;
    kind: 'asset' | 'entity';
    category: string;
    color: string;
    x: number;
    y: number;
    width: number;
    height: number;
    sqmX: number;
    sqmY: number;
    z: number;
  }>
): Promise<boolean> {
  if (typeof window === 'undefined' || typeof window.desktopBridge?.setNativeHighlightHud !== 'function') {
    return false;
  }
  await window.desktopBridge.setNativeHighlightHud(enabled, items);
  return true;
}

export async function readNativeBarPoints(region: RegionCapture): Promise<number | null> {
  if (typeof window === 'undefined' || typeof window.desktopBridge?.readBarPoints !== 'function') {
    return null;
  }
  return window.desktopBridge.readBarPoints(region);
}
