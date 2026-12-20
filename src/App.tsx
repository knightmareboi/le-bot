import { useCallback, useEffect, useRef, useState } from 'react';
import { BellOff, Pause, Play, Square } from 'lucide-react';
import {
  AppTab,
  BankPreset,
  CharacterSlot,
  EssentialElement,
  GameItem,
  GeneralConfigPreset,
  GeneralConfigState,
  HealingPreset,
  HealerPrayerPreset,
  HotkeyBarPreset,
  InventoryLoadoutPreset,
  InventoryPreset,
  LogEntry,
  MapperConfigState,
  PotionPreset,
  PrayerPreset,
  SavedScriptPreset,
  SimulationState,
  SlotBankConfig,
  SlotHealerInvConfig,
  SlotHotkeyBarConfig,
  SlotInventoryConfig,
  SlotPrayerConfig,
  SlotScriptConfig,
  VirtualViewport,
} from './types';
import { INITIAL_VIRTUAL_VIEWPORTS } from './data/virtualViewports';
import { GeneralConfigsTab } from './components/GeneralConfigsTab';
import { CharacterConfigTab } from './components/CharacterConfigTab';
import { MapperTab } from './components/MapperTab';
import { HealerInvConfigTab } from './components/HealerInvConfigTab';
import { ScripterTab } from './components/ScripterTab';
import { PixelEngineTab } from './components/PixelEngineTab';
import { SessionMonitorTab } from './components/SessionMonitorTab';
import { alarmController } from './utils/audioAlarm';
import {
  drawUniqueDurationMinutes,
  formatMinutesToLabel,
  getEligibleNextSlots,
  nowTimeLabel,
} from './utils/scheduler';
import { eventMatchesHotkey, isEditableTarget } from './utils/hotkey';
import {
  registerNativeGlobalHotkey,
  registerNativeHotkeyById,
  showNativeHudOverlay,
  unregisterNativeGlobalHotkey,
  unregisterNativeHotkeyById,
} from './services/processBridge';

const STORAGE_KEY = 'pixelflow_general_config_v1';
const PERMANENT_LIBRARY_KEY = 'pixelflow_permanent_library_v1';
const GENERAL_PRESETS_KEY = 'pixelflow_general_presets_v1';
const MAPPER_STORAGE_KEY = 'pixelflow_mapper_state_v1';

function createEmptyMapperState(): MapperConfigState {
  return {
    linkedSlotUid: '',
    scanArea: null,
    toggleHotkey: '',
    tileSizePx: 32,
    scanIntervalMs: 500,
    sensitivity: 55,
    autoCatalogDrops: true,
    autoCatalogMoving: true,
    highlightHudEnabled: false,
    playerPos: { x: 0, y: 0, z: 0, facing: 's', updatedAtMs: Date.now() },
    nextAssetSeq: 1,
    nextEntitySeq: 1,
    assets: [],
    entities: [],
    sqmTiles: {},
    scriptRules: [],
    scriptSteps: [],
  };
}

function normalizeMapperState(raw: unknown): MapperConfigState {
  if (!raw || typeof raw !== 'object') return createEmptyMapperState();
  const r = raw as Partial<MapperConfigState>;
  const rawAssets = Array.isArray(r.assets) ? r.assets : [];
  const rawEntities = Array.isArray(r.entities) ? r.entities : [];
  const normalizedAssets = rawAssets.map((a, idx) => ({
    ...a,
    shortId: a.shortId ? String(a.shortId) : `A${idx + 1}`,
    z: typeof a.z === 'number' ? a.z : 0,
  }));
  const normalizedEntities = rawEntities.map((e, idx) => ({
    ...e,
    shortId: e.shortId ? String(e.shortId) : `E${idx + 1}`,
    z: typeof e.z === 'number' ? e.z : 0,
  }));
  const rawTiles = r.sqmTiles && typeof r.sqmTiles === 'object' ? r.sqmTiles : {};
  const normalizedTiles: MapperConfigState['sqmTiles'] = {};
  for (const [k, tile] of Object.entries(rawTiles)) {
    if (!tile || typeof tile !== 'object') continue;
    const z = typeof tile.z === 'number' ? tile.z : 0;
    const key = k.split(',').length === 3 ? k : `${tile.sqmX},${tile.sqmY},${z}`;
    normalizedTiles[key] = { ...tile, key, z };
  }
  const p = r.playerPos;
  const playerPos =
    p && typeof p === 'object'
      ? {
          x: typeof p.x === 'number' ? p.x : 0,
          y: typeof p.y === 'number' ? p.y : 0,
          z: typeof p.z === 'number' ? p.z : 0,
          facing: p.facing ?? 's',
          updatedAtMs: typeof p.updatedAtMs === 'number' ? p.updatedAtMs : Date.now(),
        }
      : { x: 0, y: 0, z: 0, facing: 's' as const, updatedAtMs: Date.now() };
  return {
    linkedSlotUid: String(r.linkedSlotUid ?? ''),
    scanArea: r.scanArea ?? null,
    toggleHotkey: String(r.toggleHotkey ?? ''),
    tileSizePx:
      typeof r.tileSizePx === 'number' ? Math.max(16, Math.min(64, Math.round(r.tileSizePx))) : 32,
    scanIntervalMs:
      typeof r.scanIntervalMs === 'number'
        ? Math.max(200, Math.min(2000, Math.round(r.scanIntervalMs)))
        : 500,
    sensitivity:
      typeof r.sensitivity === 'number' ? Math.max(10, Math.min(90, Math.round(r.sensitivity))) : 55,
    autoCatalogDrops: r.autoCatalogDrops !== undefined ? Boolean(r.autoCatalogDrops) : true,
    autoCatalogMoving: r.autoCatalogMoving !== undefined ? Boolean(r.autoCatalogMoving) : true,
    highlightHudEnabled: Boolean(r.highlightHudEnabled),
    playerPos,
    nextAssetSeq:
      typeof r.nextAssetSeq === 'number'
        ? Math.max(normalizedAssets.length + 1, Math.round(r.nextAssetSeq))
        : normalizedAssets.length + 1,
    nextEntitySeq:
      typeof r.nextEntitySeq === 'number'
        ? Math.max(normalizedEntities.length + 1, Math.round(r.nextEntitySeq))
        : normalizedEntities.length + 1,
    assets: normalizedAssets,
    entities: normalizedEntities,
    sqmTiles: normalizedTiles,
    scriptRules: Array.isArray(r.scriptRules) ? r.scriptRules : [],
    scriptSteps: Array.isArray(r.scriptSteps) ? r.scriptSteps : [],
  };
}

function loadInitialMapperState(): MapperConfigState {
  try {
    const raw = window.localStorage.getItem(MAPPER_STORAGE_KEY);
    if (!raw) return createEmptyMapperState();
    return normalizeMapperState(JSON.parse(raw));
  } catch {
    return createEmptyMapperState();
  }
}

function createEmptyInventoryConfig(): SlotInventoryConfig {
  return {
    inventoryPositionElementId: '',
    inventoryKeyElementId: '',
    numberOfInvSlots: 0,
    slotElementIds: [],
  };
}

function normalizeInventoryConfigs(raw: unknown): SlotInventoryConfig[] {
  const arr = Array.isArray(raw) ? raw : [];
  return Array.from({ length: 5 }, (_, idx) => {
    const item = arr[idx] as Partial<SlotInventoryConfig> | undefined;
    if (!item || typeof item !== 'object') return createEmptyInventoryConfig();
    const count =
      typeof item.numberOfInvSlots === 'number'
        ? Math.max(0, Math.min(60, Math.floor(item.numberOfInvSlots)))
        : 0;
    return {
      inventoryPositionElementId: String(item.inventoryPositionElementId ?? ''),
      inventoryKeyElementId: String(item.inventoryKeyElementId ?? ''),
      numberOfInvSlots: count,
      slotElementIds: Array.isArray(item.slotElementIds)
        ? item.slotElementIds.map((id) => String(id ?? ''))
        : [],
    };
  });
}

function createEmptyBankConfig(): SlotBankConfig {
  return {
    bankPositionElementId: '',
    bankCloseButtonElementId: '',
    bankDepositAllKeyElementId: '',
    numberOfBankSlotsPerPage: 0,
    numberOfBankPages: 0,
    pages: [],
  };
}

function normalizeBankConfigs(raw: unknown): SlotBankConfig[] {
  const arr = Array.isArray(raw) ? raw : [];
  return Array.from({ length: 5 }, (_, idx) => {
    const item = arr[idx] as Partial<SlotBankConfig> | undefined;
    if (!item || typeof item !== 'object') return createEmptyBankConfig();
    const slotsPerPage =
      typeof item.numberOfBankSlotsPerPage === 'number'
        ? Math.max(0, Math.min(60, Math.floor(item.numberOfBankSlotsPerPage)))
        : 0;
    const pagesCount =
      typeof item.numberOfBankPages === 'number'
        ? Math.max(0, Math.min(20, Math.floor(item.numberOfBankPages)))
        : 0;
    const rawPages = Array.isArray(item.pages) ? item.pages : [];
    const pages = rawPages.map((p) => ({
      pageElementId: String((p as { pageElementId?: unknown })?.pageElementId ?? ''),
      slotElementIds: Array.isArray((p as { slotElementIds?: unknown })?.slotElementIds)
        ? ((p as { slotElementIds: unknown[] }).slotElementIds).map((id) => String(id ?? ''))
        : [],
    }));
    return {
      bankPositionElementId: String(item.bankPositionElementId ?? ''),
      bankCloseButtonElementId: String(item.bankCloseButtonElementId ?? ''),
      bankDepositAllKeyElementId: String(item.bankDepositAllKeyElementId ?? ''),
      numberOfBankSlotsPerPage: slotsPerPage,
      numberOfBankPages: pagesCount,
      pages,
    };
  });
}

function createEmptyPrayerConfig(): SlotPrayerConfig {
  return {
    prayerBoxPositionElementId: '',
    openPrayerKeyElementId: '',
    numberOfPrayerSlots: 0,
    slotElementIds: [],
  };
}

function normalizePrayerConfigs(raw: unknown): SlotPrayerConfig[] {
  const arr = Array.isArray(raw) ? raw : [];
  return Array.from({ length: 5 }, (_, idx) => {
    const item = arr[idx] as Partial<SlotPrayerConfig> | undefined;
    if (!item || typeof item !== 'object') return createEmptyPrayerConfig();
    const count =
      typeof item.numberOfPrayerSlots === 'number'
        ? Math.max(0, Math.min(60, Math.floor(item.numberOfPrayerSlots)))
        : 0;
    return {
      prayerBoxPositionElementId: String(item.prayerBoxPositionElementId ?? ''),
      openPrayerKeyElementId: String(item.openPrayerKeyElementId ?? ''),
      numberOfPrayerSlots: count,
      slotElementIds: Array.isArray(item.slotElementIds)
        ? item.slotElementIds.map((id) => String(id ?? ''))
        : [],
    };
  });
}

function createEmptyHotkeyBarConfig(): SlotHotkeyBarConfig {
  return {
    primaryPositionElementId: '',
    secondaryPositionElementId: '',
    numberOfPrimarySlots: 0,
    numberOfSecondarySlots: 0,
    primarySlotElementIds: [],
    secondarySlotElementIds: [],
  };
}

function normalizeHotkeyBarConfigs(raw: unknown): SlotHotkeyBarConfig[] {
  const arr = Array.isArray(raw) ? raw : [];
  return Array.from({ length: 5 }, (_, idx) => {
    const item = arr[idx] as Partial<SlotHotkeyBarConfig> | undefined;
    if (!item || typeof item !== 'object') return createEmptyHotkeyBarConfig();
    const pCount =
      typeof item.numberOfPrimarySlots === 'number'
        ? Math.max(0, Math.min(60, Math.floor(item.numberOfPrimarySlots)))
        : 0;
    const sCount =
      typeof item.numberOfSecondarySlots === 'number'
        ? Math.max(0, Math.min(60, Math.floor(item.numberOfSecondarySlots)))
        : 0;
    return {
      primaryPositionElementId: String(item.primaryPositionElementId ?? ''),
      secondaryPositionElementId: String(item.secondaryPositionElementId ?? ''),
      numberOfPrimarySlots: pCount,
      numberOfSecondarySlots: sCount,
      primarySlotElementIds: Array.isArray(item.primarySlotElementIds)
        ? item.primarySlotElementIds.map((id) => String(id ?? ''))
        : [],
      secondarySlotElementIds: Array.isArray(item.secondarySlotElementIds)
        ? item.secondarySlotElementIds.map((id) => String(id ?? ''))
        : [],
    };
  });
}

function createEmptyHealerInvConfig(): SlotHealerInvConfig {
  return {
    healing: {
      healthBarElementId: '',
      foodItemId: '',
      hitpointsRestored: 0,
      foodSlotIndices: [],
      eatBelowHp: 50,
    },
    potions: {
      numberOfPotions: 0,
      entries: [],
    },
    prayer: {
      prayerSlotIndices: [],
    },
    inventoryLoadout: {
      slots: [],
    },
  };
}

function normalizeHealerInvConfigs(raw: unknown): SlotHealerInvConfig[] {
  const arr = Array.isArray(raw) ? raw : [];
  return Array.from({ length: 5 }, (_, idx) => {
    const item = arr[idx] as Partial<SlotHealerInvConfig> | undefined;
    if (!item || typeof item !== 'object') return createEmptyHealerInvConfig();
    const h = item.healing;
    const p = item.potions;
    return {
      healing: {
        healthBarElementId: String(h?.healthBarElementId ?? ''),
        foodItemId: String(h?.foodItemId ?? ''),
        hitpointsRestored:
          typeof h?.hitpointsRestored === 'number'
            ? Math.max(0, Math.min(100, Math.round(h.hitpointsRestored)))
            : 0,
        foodSlotIndices: Array.isArray(h?.foodSlotIndices)
          ? h.foodSlotIndices.map((n) => Number(n)).filter((n) => Number.isFinite(n) && n >= 1)
          : [],
        eatBelowHp:
          typeof h?.eatBelowHp === 'number'
            ? Math.max(1, Math.min(99, Math.round(h.eatBelowHp)))
            : 50,
      },
      potions: {
        numberOfPotions:
          typeof p?.numberOfPotions === 'number'
            ? Math.max(0, Math.min(20, Math.round(p.numberOfPotions)))
            : 0,
        entries: Array.isArray(p?.entries) ? p.entries : [],
      },
      prayer: {
        prayerSlotIndices: Array.isArray(item.prayer?.prayerSlotIndices)
          ? item.prayer.prayerSlotIndices
              .map((n) => Number(n))
              .filter((n) => Number.isFinite(n) && n >= 1)
          : [],
      },
      inventoryLoadout: {
        slots: Array.isArray(item.inventoryLoadout?.slots)
          ? item.inventoryLoadout.slots
              .filter((s) => s && typeof s === 'object' && Number.isFinite(Number(s.slotIndex)))
              .map((s) => ({
                slotIndex: Math.max(1, Math.floor(Number(s.slotIndex))),
                mode:
                  s.mode === 'food' || s.mode === 'potion' || s.mode === 'item'
                    ? s.mode
                    : 'empty',
                itemId: String(s.itemId ?? ''),
                potionEntryId: String(s.potionEntryId ?? ''),
                bankPage:
                  typeof s.bankPage === 'number' && Number.isFinite(s.bankPage)
                    ? Math.max(0, Math.floor(s.bankPage))
                    : 0,
                bankSlot:
                  typeof s.bankSlot === 'number' && Number.isFinite(s.bankSlot)
                    ? Math.max(0, Math.floor(s.bankSlot))
                    : 0,
                quantity: String(s.quantity ?? '1'),
                note: String(s.note ?? ''),
              }))
          : [],
      },
    };
  });
}

const DEFAULT_CONFIG: GeneralConfigState = {
  slots: [],
  reconnectMaster: false,
  loginElementId: '',
  logoutElementId: '',
  takeTurnsMaster: false,
  timerMinHours: '2',
  timerMaxHours: '5',
  multiboxingMaster: false,
  inputMode: 'mouse_keyboard',
  pausePlayHotkey: '',
  loginRegion: null,
  logoutRegion: null,
  essentialElements: [],
  gameItems: [],
  inventoryConfigs: Array.from({ length: 5 }, () => createEmptyInventoryConfig()),
  inventoryPresets: [],
  bankConfigs: Array.from({ length: 5 }, () => createEmptyBankConfig()),
  bankPresets: [],
  prayerConfigs: Array.from({ length: 5 }, () => createEmptyPrayerConfig()),
  prayerPresets: [],
  hotkeyBarConfigs: Array.from({ length: 5 }, () => createEmptyHotkeyBarConfig()),
  hotkeyBarPresets: [],
  healerInvConfigs: Array.from({ length: 5 }, () => createEmptyHealerInvConfig()),
  healingPresets: [],
  potionPresets: [],
  healerPrayerPresets: [],
  inventoryLoadoutPresets: [],
  scripterConfigs: Array.from({ length: 5 }, () => ({ waypoints: [] })),
  scriptPresets: [],
};

function createEmptyScriptConfig(): SlotScriptConfig {
  return { waypoints: [] };
}

function normalizeScripterConfigs(raw: unknown): SlotScriptConfig[] {
  const arr = Array.isArray(raw) ? raw : [];
  return Array.from({ length: 5 }, (_, idx) => {
    const item = arr[idx] as Partial<SlotScriptConfig> | undefined;
    if (!item || typeof item !== 'object') return createEmptyScriptConfig();
    return {
      waypoints: Array.isArray(item.waypoints) ? item.waypoints : [],
    };
  });
}

function shuffleArray<T>(arr: T[]): T[] {
  const copy = [...arr];
  for (let i = copy.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

function drawBatchTarget(): number {
  return 10 + Math.floor(Math.random() * 41); // 10..50 inclusive
}

function normalizeEssentialElements(raw: unknown): EssentialElement[] {
  if (!Array.isArray(raw)) return [];
  return raw.map((el) => {
    const legacyRegion = el.region ?? null;
    const steps =
      Array.isArray(el.steps) && el.steps.length > 0
        ? el.steps
        : [
            {
              id: `step-${el.id}-1`,
              order: 1,
              region: legacyRegion,
              actionType: 'LMB click' as const,
              actionValue: '',
            },
          ];
    const extraSteps =
      typeof el.extraSteps === 'number'
        ? Math.max(0, Math.min(20, el.extraSteps))
        : Math.max(0, steps.length - 1);
    return {
      id: String(el.id),
      name: String(el.name ?? 'Elemento'),
      elementType: el.elementType ?? 'others',
      extraSteps,
      steps,
      region: legacyRegion ?? steps.find((s: { region: unknown }) => s.region !== null)?.region ?? null,
    };
  });
}

function loadPermanentLibrary(): { essentialElements: EssentialElement[]; gameItems: GameItem[] } {
  try {
    const raw = window.localStorage.getItem(PERMANENT_LIBRARY_KEY);
    if (!raw) return { essentialElements: [], gameItems: [] };
    const parsed = JSON.parse(raw) as { essentialElements?: unknown; gameItems?: unknown };
    return {
      essentialElements: normalizeEssentialElements(parsed.essentialElements),
      gameItems: Array.isArray(parsed.gameItems) ? (parsed.gameItems as GameItem[]) : [],
    };
  } catch {
    return { essentialElements: [], gameItems: [] };
  }
}

function loadGeneralPresets(): GeneralConfigPreset[] {
  try {
    const raw = window.localStorage.getItem(GENERAL_PRESETS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as GeneralConfigPreset[]) : [];
  } catch {
    return [];
  }
}

function loadInitialConfig(): GeneralConfigState {
  const permanent = loadPermanentLibrary();
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) {
      return {
        ...DEFAULT_CONFIG,
        essentialElements: permanent.essentialElements,
        gameItems: permanent.gameItems,
      };
    }
    const parsed = JSON.parse(raw) as Partial<GeneralConfigState>;
    const slots: CharacterSlot[] = Array.isArray(parsed.slots)
      ? parsed.slots.slice(0, 5).map((s) => ({
          uid: String(s.uid),
          characterName: String(s.characterName ?? ''),
          linkedViewportId: s.linkedViewportId ?? null,
          linkedViewportTitle: s.linkedViewportTitle ?? null,
          reconnectEnabled: Boolean(s.reconnectEnabled),
          takeTurnsEnabled: Boolean(s.takeTurnsEnabled),
          connectionState: 'idle',
          reconnectAttempts: 0,
        }))
      : [];
    const takeTurnsAllowed = slots.length >= 3 && Boolean(parsed.takeTurnsMaster);

    const parsedElements = normalizeEssentialElements(parsed.essentialElements);
    let essentialElements =
      parsedElements.length > 0 ? parsedElements : permanent.essentialElements;
    const gameItems =
      Array.isArray(parsed.gameItems) && parsed.gameItems.length > 0
        ? parsed.gameItems
        : permanent.gameItems;

    let loginElementId = String(parsed.loginElementId ?? '');
    let logoutElementId = String(parsed.logoutElementId ?? '');

    // Auto-migrate legacy loginRegion / logoutRegion into connection elements once
    if (!loginElementId && parsed.loginRegion) {
      const migratedId = 'conn-login-migrated';
      if (!essentialElements.some((el) => el.id === migratedId)) {
        essentialElements = [
          ...essentialElements,
          {
            id: migratedId,
            name: 'login position',
            elementType: 'connection',
            extraSteps: 0,
            steps: [
              {
                id: `${migratedId}-step-1`,
                order: 1,
                region: parsed.loginRegion,
                actionType: 'LMB click',
                actionValue: '',
              },
            ],
            region: parsed.loginRegion,
          },
        ];
      }
      loginElementId = migratedId;
    }

    if (!logoutElementId && parsed.logoutRegion) {
      const migratedId = 'conn-logout-migrated';
      if (!essentialElements.some((el) => el.id === migratedId)) {
        essentialElements = [
          ...essentialElements,
          {
            id: migratedId,
            name: 'logout position',
            elementType: 'connection',
            extraSteps: 0,
            steps: [
              {
                id: `${migratedId}-step-1`,
                order: 1,
                region: parsed.logoutRegion,
                actionType: 'LMB click',
                actionValue: '',
              },
            ],
            region: parsed.logoutRegion,
          },
        ];
      }
      logoutElementId = migratedId;
    }

    return {
      slots,
      reconnectMaster: Boolean(parsed.reconnectMaster),
      loginElementId,
      logoutElementId,
      takeTurnsMaster: takeTurnsAllowed,
      timerMinHours: parsed.timerMinHours ?? '2',
      timerMaxHours: parsed.timerMaxHours ?? '5',
      multiboxingMaster: takeTurnsAllowed ? false : Boolean(parsed.multiboxingMaster),
      inputMode: parsed.inputMode === 'screen_touching' ? 'screen_touching' : 'mouse_keyboard',
      pausePlayHotkey: String(parsed.pausePlayHotkey ?? ''),
      loginRegion: parsed.loginRegion ?? null,
      logoutRegion: parsed.logoutRegion ?? null,
      essentialElements,
      gameItems,
      inventoryConfigs: normalizeInventoryConfigs(parsed.inventoryConfigs),
      inventoryPresets: Array.isArray(parsed.inventoryPresets) ? parsed.inventoryPresets : [],
      bankConfigs: normalizeBankConfigs(parsed.bankConfigs),
      bankPresets: Array.isArray(parsed.bankPresets) ? parsed.bankPresets : [],
      prayerConfigs: normalizePrayerConfigs(parsed.prayerConfigs),
      prayerPresets: Array.isArray(parsed.prayerPresets) ? parsed.prayerPresets : [],
      hotkeyBarConfigs: normalizeHotkeyBarConfigs(parsed.hotkeyBarConfigs),
      hotkeyBarPresets: Array.isArray(parsed.hotkeyBarPresets) ? parsed.hotkeyBarPresets : [],
      healerInvConfigs: normalizeHealerInvConfigs(parsed.healerInvConfigs),
      healingPresets: Array.isArray(parsed.healingPresets) ? parsed.healingPresets : [],
      potionPresets: Array.isArray(parsed.potionPresets) ? parsed.potionPresets : [],
      healerPrayerPresets: Array.isArray(parsed.healerPrayerPresets)
        ? parsed.healerPrayerPresets
        : [],
      inventoryLoadoutPresets: Array.isArray(parsed.inventoryLoadoutPresets)
        ? parsed.inventoryLoadoutPresets
        : [],
      scripterConfigs: normalizeScripterConfigs(parsed.scripterConfigs),
      scriptPresets: Array.isArray(parsed.scriptPresets) ? parsed.scriptPresets : [],
    };
  } catch {
    return {
      ...DEFAULT_CONFIG,
      essentialElements: permanent.essentialElements,
      gameItems: permanent.gameItems,
    };
  }
}

export default function App() {
  const [activeTab, setActiveTab] = useState<AppTab>('general');
  const [config, setConfig] = useState<GeneralConfigState>(() => loadInitialConfig());
  const [generalPresets, setGeneralPresets] = useState<GeneralConfigPreset[]>(() =>
    loadGeneralPresets()
  );
  const [mapperState, setMapperState] = useState<MapperConfigState>(() =>
    loadInitialMapperState()
  );
  const [mapperActive, setMapperActive] = useState(false);
  const [viewports, setViewports] = useState<VirtualViewport[]>(INITIAL_VIRTUAL_VIEWPORTS);
  const [logs, setLogs] = useState<LogEntry[]>([]);
  const [forceReconnectFail, setForceReconnectFail] = useState(false);
  const [hudMessage, setHudMessage] = useState<string | null>(null);

  const [simulation, setSimulation] = useState<SimulationState>({
    running: false,
    paused: false,
    mode: 'idle',
    speedMultiplier: 60,
    activeSlotUid: null,
    remainingSeconds: 0,
    totalTurnSeconds: 0,
    simClockMs: 0,
    recentTurnSlotUids: [],
    drawnHistory: [],
    alarmActive: false,
    alarmReason: '',
    completedTurns: 0,
    cycleNumber: 0,
    cycleQueueUids: [],
    cycleCompletedUids: [],
    currentBatchTarget: 0,
    currentBatchDone: 0,
  });

  const reconnectTimersRef = useRef<number[]>([]);
  const pausedReconnectCallbacksRef = useRef<Array<() => void>>([]);
  const hudTimerRef = useRef<number | null>(null);
  const capturingHotkeyRef = useRef(false);
  const configRef = useRef(config);
  const simulationRef = useRef(simulation);
  const forceFailRef = useRef(forceReconnectFail);
  const mapperStateRef = useRef(mapperState);
  const mapperActiveRef = useRef(mapperActive);

  configRef.current = config;
  simulationRef.current = simulation;
  forceFailRef.current = forceReconnectFail;
  mapperStateRef.current = mapperState;
  mapperActiveRef.current = mapperActive;

  // Persist general config to localStorage
  useEffect(() => {
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(config));
    } catch {
      // Ignore storage quota errors
    }
  }, [config]);

  // Permanent independent mirror for essentialElements and gameItems
  useEffect(() => {
    try {
      window.localStorage.setItem(
        PERMANENT_LIBRARY_KEY,
        JSON.stringify({
          essentialElements: config.essentialElements,
          gameItems: config.gameItems,
        })
      );
    } catch {
      // Ignore storage quota errors
    }
  }, [config.essentialElements, config.gameItems]);

  // Persist general config presets independently
  useEffect(() => {
    try {
      window.localStorage.setItem(GENERAL_PRESETS_KEY, JSON.stringify(generalPresets));
    } catch {
      // Ignore storage quota errors
    }
  }, [generalPresets]);

  // Persist Mapper catalog & configuration
  useEffect(() => {
    try {
      window.localStorage.setItem(MAPPER_STORAGE_KEY, JSON.stringify(mapperState));
    } catch {
      // Ignore storage quota errors
    }
  }, [mapperState]);

  const showHudMessage = useCallback((text: string) => {
    if (hudTimerRef.current !== null) {
      window.clearTimeout(hudTimerRef.current);
    }
    setHudMessage(text);
    void showNativeHudOverlay(text, 5000);
    hudTimerRef.current = window.setTimeout(() => {
      setHudMessage(null);
      hudTimerRef.current = null;
    }, 5000);
  }, []);

  useEffect(() => {
    return () => {
      if (hudTimerRef.current !== null) {
        window.clearTimeout(hudTimerRef.current);
      }
    };
  }, []);

  // Cleanup audio and reconnect timers on unmount
  useEffect(() => {
    return () => {
      alarmController.stop();
      reconnectTimersRef.current.forEach((id) => window.clearTimeout(id));
    };
  }, []);

  const addLog = useCallback(
    (level: LogEntry['level'], source: string, message: string) => {
      setLogs((prev) => [
        {
          id: `${Date.now()}-${Math.random()}`,
          time: nowTimeLabel(),
          level,
          source,
          message,
        },
        ...prev.slice(0, 99),
      ]);
    },
    []
  );

  const triggerAlarm = useCallback(
    (reason: string) => {
      alarmController.start();
      setSimulation((prev) => ({
        ...prev,
        alarmActive: true,
        alarmReason: reason,
      }));
      addLog('error', 'Alarme', reason);
    },
    [addLog]
  );

  const dismissAlarm = useCallback(() => {
    alarmController.stop();
    setSimulation((prev) => ({
      ...prev,
      alarmActive: false,
      alarmReason: '',
    }));
    addLog('info', 'Alarme', 'Alarme silenciado após interação manual do usuário.');
  }, [addLog]);

  // Slot Management (FIFO queue renumbering preserved automatically by array index)
  const handleAddSlot = () => {
    setConfig((prev) => {
      if (prev.slots.length >= 5) return prev;
      const newSlot: CharacterSlot = {
        uid: `slot-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        characterName: '',
        linkedViewportId: null,
        linkedViewportTitle: null,
        reconnectEnabled: true,
        takeTurnsEnabled: true,
        connectionState: 'idle',
        reconnectAttempts: 0,
      };
      const nextSlots = [...prev.slots, newSlot];
      addLog('info', 'Slots', `Adicionado personagem ${nextSlots.length}.`);
      return { ...prev, slots: nextSlots };
    });
  };

  const handleRemoveSlot = (uid: string) => {
    setConfig((prev) => {
      const removedIdx = prev.slots.findIndex((s) => s.uid === uid);
      if (removedIdx < 0) return prev;
      const nextSlots = prev.slots.filter((s) => s.uid !== uid);
      const mustDisableTakeTurns = prev.takeTurnsMaster && nextSlots.length < 3;
      addLog(
        'info',
        'Slots',
        `Removido personagem ${removedIdx + 1}. Slots restantes renumerados linearmente (1–${nextSlots.length}).`
      );
      if (mustDisableTakeTurns) {
        addLog('warning', 'Turnos', 'take turns desligado automaticamente (menos de 3 slots).');
      }
      const nextInventoryConfigs = prev.inventoryConfigs
        .filter((_, idx) => idx !== removedIdx)
        .concat(createEmptyInventoryConfig())
        .slice(0, 5);
      const nextBankConfigs = prev.bankConfigs
        .filter((_, idx) => idx !== removedIdx)
        .concat(createEmptyBankConfig())
        .slice(0, 5);
      const nextPrayerConfigs = prev.prayerConfigs
        .filter((_, idx) => idx !== removedIdx)
        .concat(createEmptyPrayerConfig())
        .slice(0, 5);
      const nextHotkeyBarConfigs = prev.hotkeyBarConfigs
        .filter((_, idx) => idx !== removedIdx)
        .concat(createEmptyHotkeyBarConfig())
        .slice(0, 5);
      const nextHealerInvConfigs = prev.healerInvConfigs
        .filter((_, idx) => idx !== removedIdx)
        .concat(createEmptyHealerInvConfig())
        .slice(0, 5);
      const nextScripterConfigs = prev.scripterConfigs
        .filter((_, idx) => idx !== removedIdx)
        .concat(createEmptyScriptConfig())
        .slice(0, 5);
      return {
        ...prev,
        slots: nextSlots,
        inventoryConfigs: nextInventoryConfigs,
        bankConfigs: nextBankConfigs,
        prayerConfigs: nextPrayerConfigs,
        hotkeyBarConfigs: nextHotkeyBarConfigs,
        healerInvConfigs: nextHealerInvConfigs,
        scripterConfigs: nextScripterConfigs,
        takeTurnsMaster: mustDisableTakeTurns ? false : prev.takeTurnsMaster,
      };
    });

    setSimulation((prev) => ({
      ...prev,
      recentTurnSlotUids: prev.recentTurnSlotUids.filter((id) => id !== uid),
      activeSlotUid: prev.activeSlotUid === uid ? null : prev.activeSlotUid,
    }));
  };

  const handleUpdateSlotName = (uid: string, name: string) => {
    setConfig((prev) => ({
      ...prev,
      slots: prev.slots.map((s) => (s.uid === uid ? { ...s, characterName: name } : s)),
    }));
  };

  const handleBindViewport = (uid: string, viewport: VirtualViewport) => {
    setConfig((prev) => {
      const idx = prev.slots.findIndex((s) => s.uid === uid);
      if (idx >= 0) {
        addLog(
          'success',
          `Slot #${idx + 1}`,
          `Vinculado a "${viewport.windowTitle}" após confirmação do rótulo "${viewport.displayLabel}".`
        );
      }
      return {
        ...prev,
        slots: prev.slots.map((s) =>
          s.uid === uid
            ? {
                ...s,
                linkedViewportId: viewport.id,
                linkedViewportTitle: viewport.windowTitle,
              }
            : s
        ),
      };
    });
  };

  const handleUnbindViewport = (uid: string) => {
    setConfig((prev) => ({
      ...prev,
      slots: prev.slots.map((s) =>
        s.uid === uid
          ? { ...s, linkedViewportId: null, linkedViewportTitle: null, connectionState: 'idle' }
          : s
      ),
    }));
  };

  const handleUpdateViewportLabel = (viewportId: string, label: string) => {
    setViewports((prev) =>
      prev.map((vp) => (vp.id === viewportId ? { ...vp, displayLabel: label } : vp))
    );
  };

  // Mutual Exclusion Toggles
  const handleToggleTakeTurnsMaster = (enabled: boolean) => {
    setConfig((prev) => {
      if (enabled && prev.slots.length < 3) return prev;
      return {
        ...prev,
        takeTurnsMaster: enabled,
        multiboxingMaster: enabled ? false : prev.multiboxingMaster,
      };
    });
    if (enabled) {
      addLog('info', 'Modo', 'take turns ativado (multiboxing login desligado automaticamente).');
    }
  };

  const handleToggleMultiboxingMaster = (enabled: boolean) => {
    setConfig((prev) => ({
      ...prev,
      multiboxingMaster: enabled,
      takeTurnsMaster: enabled ? false : prev.takeTurnsMaster,
    }));
    if (enabled) {
      addLog('info', 'Modo', 'multiboxing login ativado (take turns desligado automaticamente).');
    }
  };

  // Turn transition engine
  const advanceTurn = useCallback(
    (isInitialStart = false) => {
      const currentConfig = configRef.current;
      const currentSim = simulationRef.current;

      const previousUid = currentSim.activeSlotUid;
      const updatedRecent =
        !isInitialStart && previousUid
          ? [...currentSim.recentTurnSlotUids, previousUid].slice(-2)
          : currentSim.recentTurnSlotUids;

      const { eligible, relaxedCooldown } = getEligibleNextSlots(
        currentConfig.slots,
        updatedRecent
      );

      if (eligible.length === 0) {
        addLog('warning', 'Turnos', 'Nenhum slot marcado para take turns.');
        setSimulation((prev) => ({ ...prev, running: false, mode: 'idle', activeSlotUid: null }));
        return;
      }

      if (relaxedCooldown) {
        addLog(
          'warning',
          'Turnos',
          'Menos de 3 slots marcados: cooldown de 2 turnos flexibilizado para manter a rotação.'
        );
      }

      const chosen = eligible[Math.floor(Math.random() * eligible.length)];
      const chosenNumber = currentConfig.slots.findIndex((s) => s.uid === chosen.uid) + 1;

      const minH = Number(currentConfig.timerMinHours || '1');
      const maxH = Number(currentConfig.timerMaxHours || minH);
      const { minutes, historyPruned, exhaustedPool } = drawUniqueDurationMinutes(
        minH,
        maxH,
        currentSim.drawnHistory,
        currentSim.simClockMs
      );
      const label = formatMinutesToLabel(minutes);
      const turnSeconds = minutes * 60;

      if (!isInitialStart && previousUid) {
        const prevNum = currentConfig.slots.findIndex((s) => s.uid === previousUid) + 1;
        addLog(
          'info',
          'Turnos',
          `personagem ${prevNum}: logout realizado e janela minimizada. Entrando em cooldown por 2 turnos.`
        );
      }

      if (exhaustedPool) {
        addLog(
          'warning',
          'Sorteio',
          'Todos os minutos possíveis do intervalo já foram sorteados nas últimas 24h; reiniciando pool.'
        );
      }

      addLog(
        'success',
        `Slot #${chosenNumber}`,
        `Sorteado para sessão de ${label} (${minutes} min). Viewport maximizado e conectado.`
      );

      setConfig((prev) => ({
        ...prev,
        slots: prev.slots.map((s) => ({
          ...s,
          connectionState: s.uid === chosen.uid ? 'connected' : 'idle',
          reconnectAttempts: 0,
        })),
      }));

      setSimulation((prev) => ({
        ...prev,
        running: true,
        mode: 'take_turns',
        activeSlotUid: chosen.uid,
        remainingSeconds: turnSeconds,
        totalTurnSeconds: turnSeconds,
        recentTurnSlotUids: updatedRecent,
        completedTurns: isInitialStart ? prev.completedTurns : prev.completedTurns + 1,
        drawnHistory: [
          ...historyPruned,
          {
            id: `${Date.now()}-${Math.random()}`,
            timestampMs: prev.simClockMs,
            minutes,
            label,
            slotUid: chosen.uid,
            slotNumber: chosenNumber,
          },
        ],
      }));
    },
    [addLog]
  );

  // Main Simulation Clock Ticker (freezes cleanly while simulation.paused is true)
  useEffect(() => {
    if (!simulation.running || simulation.mode !== 'take_turns' || simulation.paused) return;

    const tickId = window.setInterval(() => {
      const current = simulationRef.current;
      if (!current.running || current.mode !== 'take_turns' || current.paused) return;

      const deltaSeconds = current.speedMultiplier;
      const nextRemaining = current.remainingSeconds - deltaSeconds;

      if (nextRemaining <= 0) {
        setSimulation((prev) => ({
          ...prev,
          simClockMs: prev.simClockMs + Math.max(0, prev.remainingSeconds) * 1000,
          remainingSeconds: 0,
        }));
        advanceTurn(false);
      } else {
        setSimulation((prev) => ({
          ...prev,
          remainingSeconds: nextRemaining,
          simClockMs: prev.simClockMs + deltaSeconds * 1000,
        }));
      }
    }, 1000);

    return () => window.clearInterval(tickId);
  }, [simulation.running, simulation.mode, simulation.paused, advanceTurn]);

  const handleStartSimulation = () => {
    if (config.slots.length === 0) {
      setActiveTab('general');
      addLog('warning', 'Sistema', 'Adicione ao menos 1 slot em General Configs.');
      return;
    }

    if (config.takeTurnsMaster) {
      if (config.slots.length < 3) {
        addLog('warning', 'Turnos', 'take turns requer 3 ou mais slots.');
        return;
      }
      setActiveTab('monitor');
      advanceTurn(true);
      return;
    }

    if (config.multiboxingMaster) {
      setActiveTab('monitor');
      const shuffled = shuffleArray(config.slots.map((s) => s.uid));
      const [firstUid, ...restUids] = shuffled;
      const target = drawBatchTarget();
      const firstNum = config.slots.findIndex((s) => s.uid === firstUid) + 1;

      setSimulation((prev) => ({
        ...prev,
        running: true,
        paused: false,
        mode: 'multiboxing',
        activeSlotUid: firstUid ?? null,
        remainingSeconds: 0,
        totalTurnSeconds: 0,
        cycleNumber: 1,
        cycleQueueUids: restUids,
        cycleCompletedUids: [],
        currentBatchTarget: target,
        currentBatchDone: 0,
      }));
      addLog(
        'info',
        'Multibox',
        `Ciclo #1 iniciado. Sorteado personagem ${firstNum} para lote de ${target} ações (10–50).`
      );
      return;
    }

    setActiveTab('general');
    addLog('warning', 'Modo', 'Ative take turns ou multiboxing login antes de iniciar.');
  };

  // Multiboxing shuffled 10-50 actions round-robin ticker (freezes while paused)
  useEffect(() => {
    if (!simulation.running || simulation.mode !== 'multiboxing' || simulation.paused) return;

    const intervalId = window.setInterval(() => {
      const currentConfig = configRef.current;
      const currentSim = simulationRef.current;
      if (!currentSim.running || currentSim.mode !== 'multiboxing' || currentSim.paused) return;
      if (currentConfig.slots.length === 0) return;

      const nextDone = currentSim.currentBatchDone + 1;
      if (nextDone < currentSim.currentBatchTarget) {
        setSimulation((prev) => ({ ...prev, currentBatchDone: nextDone }));
        return;
      }

      // Batch completed for active slot
      const finishedUid = currentSim.activeSlotUid;
      const finishedNum = finishedUid
        ? currentConfig.slots.findIndex((s) => s.uid === finishedUid) + 1
        : 0;
      const updatedCompleted = finishedUid
        ? [...currentSim.cycleCompletedUids, finishedUid]
        : currentSim.cycleCompletedUids;

      // Filter queue to keep only slots that still exist
      let remainingQueue = currentSim.cycleQueueUids.filter((id) =>
        currentConfig.slots.some((s) => s.uid === id)
      );

      let nextCycleNumber = currentSim.cycleNumber;
      let nextCompleted = updatedCompleted;

      if (remainingQueue.length === 0) {
        // Reshuffle a brand new cycle of all active slots
        remainingQueue = shuffleArray(currentConfig.slots.map((s) => s.uid));
        nextCycleNumber += 1;
        nextCompleted = [];
        addLog(
          'info',
          'Multibox',
          `Ciclo #${currentSim.cycleNumber} finalizado. Novo sorteio iniciado (Ciclo #${nextCycleNumber}).`
        );
      } else if (finishedNum > 0) {
        addLog(
          'success',
          `Slot #${finishedNum}`,
          `Concluiu lote de ${currentSim.currentBatchTarget} ações.`
        );
      }

      const [nextUid, ...rest] = remainingQueue;
      const nextTarget = drawBatchTarget();
      const nextNum = currentConfig.slots.findIndex((s) => s.uid === nextUid) + 1;

      addLog(
        'info',
        `Slot #${nextNum}`,
        `Sorteado no ciclo #${nextCycleNumber} para executar ${nextTarget} ações.`
      );

      setSimulation((prev) => ({
        ...prev,
        activeSlotUid: nextUid,
        cycleNumber: nextCycleNumber,
        cycleQueueUids: rest,
        cycleCompletedUids: nextCompleted,
        currentBatchTarget: nextTarget,
        currentBatchDone: 0,
      }));
    }, 240);

    return () => window.clearInterval(intervalId);
  }, [simulation.running, simulation.mode, simulation.paused, addLog]);

  const togglePauseBot = useCallback(() => {
    const current = simulationRef.current;
    if (!current.running) return;
    const nextPaused = !current.paused;
    setSimulation((prev) => ({ ...prev, paused: nextPaused }));
    if (nextPaused) {
      showHudMessage('Bot paused!');
      addLog('warning', 'Controle', 'Bot paused! Todas as funções ativas foram pausadas.');
    } else {
      showHudMessage('Bot Activated!');
      addLog('success', 'Controle', 'Bot Activated! Atividades retomadas de onde pararam.');
      const pending = [...pausedReconnectCallbacksRef.current];
      pausedReconnectCallbacksRef.current = [];
      pending.forEach((fn) => fn());
    }
  }, [addLog, showHudMessage]);

  // Global keyboard hotkey listener (registers natively in .exe/.apk shells + local fallback)
  useEffect(() => {
    const hotkey = config.pausePlayHotkey;
    if (hotkey) {
      void registerNativeGlobalHotkey(hotkey, () => {
        if (simulationRef.current.running) {
          togglePauseBot();
        }
      });
    } else {
      void unregisterNativeGlobalHotkey();
    }

    const onGlobalKeyDown = (e: KeyboardEvent) => {
      if (capturingHotkeyRef.current) return;
      if (isEditableTarget(e.target)) return;
      const activeKey = configRef.current.pausePlayHotkey;
      if (!activeKey) return;
      if (!eventMatchesHotkey(e, activeKey)) return;
      if (!simulationRef.current.running) return;
      e.preventDefault();
      togglePauseBot();
    };
    window.addEventListener('keydown', onGlobalKeyDown);
    return () => {
      window.removeEventListener('keydown', onGlobalKeyDown);
      void unregisterNativeGlobalHotkey();
    };
  }, [config.pausePlayHotkey, togglePauseBot]);

  const toggleMapperActive = useCallback(
    (forceState?: boolean) => {
      const next = typeof forceState === 'boolean' ? forceState : !mapperActiveRef.current;
      if (next && !mapperStateRef.current.scanArea) {
        setMapperActive(false);
        addLog('warning', 'Mapper', 'Defina "set scan area..." antes de ativar o Mapper.');
        return;
      }
      setMapperActive(next);
      addLog(
        next ? 'success' : 'info',
        'Mapper',
        next ? 'Mapper ativado — leitura em tempo real iniciada.' : 'Mapper desligado.'
      );
      showHudMessage(next ? 'Mapper Activated!' : 'Mapper Stopped!');
    },
    [addLog, showHudMessage]
  );

  // Global keyboard hotkey listener for Start/Stop Mapper
  useEffect(() => {
    const hotkey = mapperState.toggleHotkey;
    if (hotkey) {
      void registerNativeHotkeyById('mapper_toggle', hotkey, () => {
        toggleMapperActive();
      });
    } else {
      void unregisterNativeHotkeyById('mapper_toggle');
    }

    const onMapperKeyDown = (e: KeyboardEvent) => {
      if (capturingHotkeyRef.current) return;
      if (isEditableTarget(e.target)) return;
      const activeKey = mapperStateRef.current.toggleHotkey;
      if (!activeKey) return;
      if (!eventMatchesHotkey(e, activeKey)) return;
      e.preventDefault();
      toggleMapperActive();
    };
    window.addEventListener('keydown', onMapperKeyDown);
    return () => {
      window.removeEventListener('keydown', onMapperKeyDown);
      void unregisterNativeHotkeyById('mapper_toggle');
    };
  }, [mapperState.toggleHotkey, toggleMapperActive]);

  const handleStopSimulation = () => {
    reconnectTimersRef.current.forEach((id) => window.clearTimeout(id));
    reconnectTimersRef.current = [];
    pausedReconnectCallbacksRef.current = [];
    setSimulation((prev) => ({
      ...prev,
      running: false,
      paused: false,
      mode: 'idle',
      activeSlotUid: null,
      remainingSeconds: 0,
      totalTurnSeconds: 0,
      cycleQueueUids: [],
      cycleCompletedUids: [],
      currentBatchTarget: 0,
      currentBatchDone: 0,
    }));
    setConfig((prev) => ({
      ...prev,
      slots: prev.slots.map((s) => ({
        ...s,
        connectionState: 'idle',
        reconnectAttempts: 0,
      })),
    }));
    addLog('info', 'Sistema', 'Simulação encerrada.');
  };

  const handleSimulateDisconnect = (slotUid: string) => {
    const slotIdx = configRef.current.slots.findIndex((s) => s.uid === slotUid);
    const slot = configRef.current.slots[slotIdx];
    if (!slot) return;
    const slotNum = slotIdx + 1;

    setConfig((prev) => ({
      ...prev,
      slots: prev.slots.map((s) =>
        s.uid === slotUid ? { ...s, connectionState: 'disconnected', reconnectAttempts: 0 } : s
      ),
    }));
    addLog('warning', `Slot #${slotNum}`, 'Desconexão detectada no viewport.');

    if (!configRef.current.reconnectMaster || !slot.reconnectEnabled) {
      addLog(
        'info',
        `Slot #${slotNum}`,
        'Reconexão automática desativada para este slot. Aguardando ação manual.'
      );
      return;
    }

    // Look up selected connection element for login comparison
    const loginEl = configRef.current.essentialElements.find(
      (el) => el.id === configRef.current.loginElementId
    );
    const loginReg =
      loginEl?.region ?? loginEl?.steps?.find((s) => s.region !== null)?.region ?? configRef.current.loginRegion;

    // Run up to 3 reconnect attempts with randomized delay (respecting global pause)
    const runAttempt = (attempt: number) => {
      const delayMs = 650 + Math.floor(Math.random() * 650);
      setConfig((prev) => ({
        ...prev,
        slots: prev.slots.map((s) =>
          s.uid === slotUid
            ? { ...s, connectionState: 'reconnecting', reconnectAttempts: attempt }
            : s
        ),
      }));
      addLog(
        'info',
        `Slot #${slotNum}`,
        loginReg
          ? `Tentativa ${attempt}/3 comparando modelo connection "${loginEl?.name ?? 'login'}" (${loginReg.width}×${loginReg.height}px, atraso ${delayMs}ms)…`
          : `Tentativa de reconexão ${attempt}/3 (atraso aleatório ${delayMs}ms)…`
      );

      const finishAttempt = () => {
        if (simulationRef.current.paused) {
          pausedReconnectCallbacksRef.current.push(finishAttempt);
          return;
        }
        const shouldSucceed = !forceFailRef.current && attempt >= 2;
        if (shouldSucceed) {
          setConfig((prev) => ({
            ...prev,
            slots: prev.slots.map((s) =>
              s.uid === slotUid ? { ...s, connectionState: 'connected', reconnectAttempts: 0 } : s
            ),
          }));
          addLog('success', `Slot #${slotNum}`, `Reconectado com sucesso na tentativa ${attempt}/3.`);
        } else if (attempt < 3) {
          addLog('warning', `Slot #${slotNum}`, `Falha na tentativa ${attempt}/3.`);
          runAttempt(attempt + 1);
        } else {
          setConfig((prev) => ({
            ...prev,
            slots: prev.slots.map((s) =>
              s.uid === slotUid ? { ...s, connectionState: 'paused', reconnectAttempts: 3 } : s
            ),
          }));
          triggerAlarm(
            `personagem ${slotNum} falhou em reconectar após 3 tentativas. Script pausado aguardando ajuste manual.`
          );
        }
      };

      const tId = window.setTimeout(finishAttempt, delayMs);
      reconnectTimersRef.current.push(tId);
    };

    runAttempt(1);
  };

  const handleManualLogin = (slotUid: string) => {
    const idx = config.slots.findIndex((s) => s.uid === slotUid);
    setConfig((prev) => ({
      ...prev,
      slots: prev.slots.map((s) =>
        s.uid === slotUid ? { ...s, connectionState: 'connected', reconnectAttempts: 0 } : s
      ),
    }));
    addLog('success', `Slot #${idx + 1}`, 'Login manual confirmado.');
  };

  const handleManualLogout = (slotUid: string) => {
    const idx = config.slots.findIndex((s) => s.uid === slotUid);
    setConfig((prev) => ({
      ...prev,
      slots: prev.slots.map((s) =>
        s.uid === slotUid ? { ...s, connectionState: 'idle', reconnectAttempts: 0 } : s
      ),
    }));
    addLog('info', `Slot #${idx + 1}`, 'Logout manual realizado.');
  };

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      {/* Top Bar Contract: [Brand wordmark] — [Tab links] — [1 primary action] */}
      <header className="sticky top-0 z-30 border-b border-slate-200 bg-white">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-8 px-4 sm:px-6">
          <a
            href="#top"
            onClick={(e) => {
              e.preventDefault();
              setActiveTab('general');
            }}
            className="whitespace-nowrap shrink-0 text-lg font-bold tracking-tight text-slate-900"
          >
            PixelFlow
          </a>

          <nav className="flex items-center gap-6 overflow-x-auto text-sm font-medium">
            <button
              type="button"
              onClick={() => setActiveTab('general')}
              className={`relative h-16 whitespace-nowrap shrink-0 border-b-2 px-1 transition-colors ${
                activeTab === 'general'
                  ? 'border-teal-700 text-slate-900'
                  : 'border-transparent text-slate-500 hover:text-slate-900'
              }`}
            >
              General Configs
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('character')}
              className={`relative h-16 whitespace-nowrap shrink-0 border-b-2 px-1 transition-colors ${
                activeTab === 'character'
                  ? 'border-teal-700 text-slate-900'
                  : 'border-transparent text-slate-500 hover:text-slate-900'
              }`}
            >
              Character Config
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('mapper')}
              className={`relative h-16 whitespace-nowrap shrink-0 border-b-2 px-1 transition-colors ${
                activeTab === 'mapper'
                  ? 'border-teal-700 text-slate-900'
                  : 'border-transparent text-slate-500 hover:text-slate-900'
              }`}
            >
              Mapper
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('healer')}
              className={`relative h-16 whitespace-nowrap shrink-0 border-b-2 px-1 transition-colors ${
                activeTab === 'healer'
                  ? 'border-teal-700 text-slate-900'
                  : 'border-transparent text-slate-500 hover:text-slate-900'
              }`}
            >
              Healer/Inv Config
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('scripter')}
              className={`relative h-16 whitespace-nowrap shrink-0 border-b-2 px-1 transition-colors ${
                activeTab === 'scripter'
                  ? 'border-teal-700 text-slate-900'
                  : 'border-transparent text-slate-500 hover:text-slate-900'
              }`}
            >
              Scripter
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('pixel')}
              className={`relative h-16 whitespace-nowrap shrink-0 border-b-2 px-1 transition-colors ${
                activeTab === 'pixel'
                  ? 'border-teal-700 text-slate-900'
                  : 'border-transparent text-slate-500 hover:text-slate-900'
              }`}
            >
              Pixel Engine
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('monitor')}
              className={`relative h-16 whitespace-nowrap shrink-0 border-b-2 px-1 transition-colors ${
                activeTab === 'monitor'
                  ? 'border-teal-700 text-slate-900'
                  : 'border-transparent text-slate-500 hover:text-slate-900'
              }`}
            >
              Session Monitor
            </button>
          </nav>

          <div className="flex shrink-0 items-center gap-2">
            {simulation.running ? (
              <>
                <button
                  type="button"
                  onClick={togglePauseBot}
                  className={`inline-flex h-9 items-center gap-1.5 whitespace-nowrap shrink-0 rounded-md border px-3.5 text-xs font-semibold transition-colors ${
                    simulation.paused
                      ? 'border-emerald-600 bg-emerald-50 text-emerald-800 hover:bg-emerald-100'
                      : 'border-slate-300 bg-white text-slate-800 hover:bg-slate-50'
                  }`}
                >
                  {simulation.paused ? (
                    <>
                      <Play className="h-3.5 w-3.5" />
                      Retomar
                    </>
                  ) : (
                    <>
                      <Pause className="h-3.5 w-3.5" />
                      Pausar
                    </>
                  )}
                </button>
                <button
                  type="button"
                  onClick={handleStopSimulation}
                  className="inline-flex h-9 items-center gap-1.5 whitespace-nowrap shrink-0 rounded-md bg-slate-900 px-4 text-xs font-semibold text-white transition-colors hover:bg-slate-800"
                >
                  <Square className="h-3.5 w-3.5" />
                  Parar
                </button>
              </>
            ) : (
              <button
                type="button"
                onClick={handleStartSimulation}
                className="inline-flex h-9 items-center gap-1.5 whitespace-nowrap shrink-0 rounded-md bg-teal-700 px-4 text-xs font-semibold text-white transition-colors hover:bg-teal-800"
              >
                <Play className="h-3.5 w-3.5" />
                Iniciar Simulação
              </button>
            )}
          </div>
        </div>
      </header>

      {/* Continuous Alarm Banner (stops audio on user interaction) */}
      {simulation.alarmActive && (
        <div
          role="alert"
          className="border-b border-red-800 bg-red-700 text-white"
        >
          <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-4 px-4 py-3 sm:px-6">
            <div className="text-xs font-medium sm:text-sm">
              <strong className="font-semibold">Alarme contínuo ativo:</strong>{' '}
              {simulation.alarmReason}
            </div>
            <button
              type="button"
              onClick={dismissAlarm}
              className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-md bg-white px-3.5 py-1.5 text-xs font-semibold text-red-800 transition-colors hover:bg-red-50"
            >
              <BellOff className="h-3.5 w-3.5" />
              Silenciar e assumir controle
            </button>
          </div>
        </div>
      )}

      {/* Main Content */}
      <main className="mx-auto max-w-6xl px-4 py-8 sm:px-6">
        <div className="mb-6">
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900">
            {activeTab === 'general'
              ? 'General Configs'
              : activeTab === 'character'
                ? 'Character Config'
                : activeTab === 'mapper'
                  ? 'Mapper'
                  : activeTab === 'healer'
                    ? 'Healer/Inv Config'
                    : activeTab === 'scripter'
                      ? 'Scripter'
                      : activeTab === 'pixel'
                        ? 'Pixel Engine'
                        : 'Session Monitor'}
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            {activeTab === 'general'
              ? 'Gerencie até 5 slots independentes, regras de reconexão, rotação por turnos e modo de entrada em ambiente local isolado.'
              : activeTab === 'character'
                ? 'Configure inventário, depot/bank, prayer e hotkeys/action bar (posições, slots e presets) para cada um dos 5 slots.'
                : activeTab === 'mapper'
                  ? 'Escaneie a área do aplicativo vinculado em tempo real, explore o mapa acumulado XYZ, ative o HUD translúcido com IDs e catalogue assets, drops, mobs e NPCs.'
                  : activeTab === 'healer'
                    ? 'Configure cura automática por comida, monitoramento contínuo de vida/prayer e poções/boosts com 5 estágios de sprite e sip timer para cada personagem.'
                    : activeTab === 'scripter'
                      ? 'Monte sequências de waypoints por personagem integradas ao Mapper, Character Config e Healer/Inv Config.'
                      : activeTab === 'pixel'
                        ? 'Inspecione cores RGB/HEX e teste sequências de verificação visual no quadro local.'
                        : 'Acompanhe o sorteio de durações únicas em 24h, cooldown de 2 turnos, multiboxing simultâneo e tentativas de reconexão.'}
          </p>
        </div>

        {activeTab === 'general' && (
          <GeneralConfigsTab
            config={config}
            simulation={simulation}
            generalPresets={generalPresets}
            viewports={viewports}
            onAddSlot={handleAddSlot}
            onRemoveSlot={handleRemoveSlot}
            onUpdateSlotName={handleUpdateSlotName}
            onBindViewport={handleBindViewport}
            onUnbindViewport={handleUnbindViewport}
            onUpdateViewportLabel={handleUpdateViewportLabel}
            onToggleReconnectMaster={(enabled) => {
              setConfig((prev) => ({ ...prev, reconnectMaster: enabled }));
              addLog('info', 'Reconexão', enabled ? 'reconnect ativado.' : 'reconnect desativado.');
            }}
            onToggleSlotReconnect={(uid) =>
              setConfig((prev) => ({
                ...prev,
                slots: prev.slots.map((s) =>
                  s.uid === uid ? { ...s, reconnectEnabled: !s.reconnectEnabled } : s
                ),
              }))
            }
            onChangeLoginElementId={(elementId) => {
              setConfig((prev) => ({ ...prev, loginElementId: elementId }));
              const el = configRef.current.essentialElements.find((item) => item.id === elementId);
              addLog(
                'info',
                'Login Ref',
                el
                  ? `Elemento connection "${el.name}" vinculado a set login position.`
                  : 'set login position limpo.'
              );
            }}
            onChangeLogoutElementId={(elementId) => {
              setConfig((prev) => ({ ...prev, logoutElementId: elementId }));
              const el = configRef.current.essentialElements.find((item) => item.id === elementId);
              addLog(
                'info',
                'Logout Ref',
                el
                  ? `Elemento connection "${el.name}" vinculado a set logout position.`
                  : 'set logout position limpo.'
              );
            }}
            onToggleTakeTurnsMaster={handleToggleTakeTurnsMaster}
            onToggleSlotTakeTurns={(uid) =>
              setConfig((prev) => ({
                ...prev,
                slots: prev.slots.map((s) =>
                  s.uid === uid ? { ...s, takeTurnsEnabled: !s.takeTurnsEnabled } : s
                ),
              }))
            }
            onChangeTimerMin={(val) => setConfig((prev) => ({ ...prev, timerMinHours: val }))}
            onChangeTimerMax={(val) => setConfig((prev) => ({ ...prev, timerMaxHours: val }))}
            onToggleMultiboxingMaster={handleToggleMultiboxingMaster}
            onChangeInputMode={(mode) => setConfig((prev) => ({ ...prev, inputMode: mode }))}
            onChangePausePlayHotkey={(hotkey) => {
              setConfig((prev) => ({ ...prev, pausePlayHotkey: hotkey }));
              addLog(
                'info',
                'Hotkey',
                hotkey
                  ? `Hotkey pause/play definida para "${hotkey}".`
                  : 'Hotkey pause/play removida.'
              );
            }}
            onHotkeyCaptureChange={(capturing) => {
              capturingHotkeyRef.current = capturing;
            }}
            onSaveGeneralPreset={(name) => {
              const curr = configRef.current;
              const preset: GeneralConfigPreset = {
                id: `gen-preset-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
                name,
                savedAt: nowTimeLabel(),
                data: {
                  slots: curr.slots.map((s) => ({ ...s, connectionState: 'idle', reconnectAttempts: 0 })),
                  reconnectMaster: curr.reconnectMaster,
                  loginElementId: curr.loginElementId,
                  logoutElementId: curr.logoutElementId,
                  takeTurnsMaster: curr.takeTurnsMaster,
                  timerMinHours: curr.timerMinHours,
                  timerMaxHours: curr.timerMaxHours,
                  multiboxingMaster: curr.multiboxingMaster,
                  inputMode: curr.inputMode,
                  pausePlayHotkey: curr.pausePlayHotkey,
                  inventoryConfigs: curr.inventoryConfigs.map((c) => ({
                    ...c,
                    slotElementIds: [...c.slotElementIds],
                  })),
                  bankConfigs: curr.bankConfigs.map((c) => ({
                    ...c,
                    pages: c.pages.map((p) => ({
                      pageElementId: p.pageElementId,
                      slotElementIds: [...p.slotElementIds],
                    })),
                  })),
                  prayerConfigs: curr.prayerConfigs.map((c) => ({
                    ...c,
                    slotElementIds: [...c.slotElementIds],
                  })),
                  hotkeyBarConfigs: curr.hotkeyBarConfigs.map((c) => ({
                    ...c,
                    primarySlotElementIds: [...c.primarySlotElementIds],
                    secondarySlotElementIds: [...c.secondarySlotElementIds],
                  })),
                  healerInvConfigs: curr.healerInvConfigs.map((c) => ({
                    healing: {
                      ...c.healing,
                      foodSlotIndices: [...c.healing.foodSlotIndices],
                    },
                    potions: {
                      numberOfPotions: c.potions.numberOfPotions,
                      entries: c.potions.entries.map((ent) => ({
                        ...ent,
                        slotIndices: [...ent.slotIndices],
                        doseSprites: { ...ent.doseSprites },
                      })),
                    },
                    prayer: {
                      prayerSlotIndices: [...(c.prayer?.prayerSlotIndices ?? [])],
                    },
                    inventoryLoadout: {
                      slots: (c.inventoryLoadout?.slots ?? []).map((s) => ({ ...s })),
                    },
                  })),
                  scripterConfigs: curr.scripterConfigs.map((sc) => ({
                    waypoints: sc.waypoints.map((w) => ({ ...w })),
                  })),
                  mapperState: {
                    ...mapperStateRef.current,
                    playerPos: { ...mapperStateRef.current.playerPos },
                    assets: [...mapperStateRef.current.assets],
                    entities: [...mapperStateRef.current.entities],
                    sqmTiles: { ...mapperStateRef.current.sqmTiles },
                    scriptRules: [...mapperStateRef.current.scriptRules],
                    scriptSteps: [...mapperStateRef.current.scriptSteps],
                  },
                },
              };
              setGeneralPresets((prev) => [...prev, preset]);
              addLog('success', 'Presets', `Configurações gerais "${name}" salvas.`);
            }}
            onLoadGeneralPreset={(preset) => {
              setConfig((prev) => ({
                ...prev,
                slots: preset.data.slots.map((s) => ({
                  ...s,
                  connectionState: 'idle',
                  reconnectAttempts: 0,
                })),
                reconnectMaster: preset.data.reconnectMaster,
                loginElementId: preset.data.loginElementId,
                logoutElementId: preset.data.logoutElementId,
                takeTurnsMaster: preset.data.slots.length >= 3 && preset.data.takeTurnsMaster,
                timerMinHours: preset.data.timerMinHours,
                timerMaxHours: preset.data.timerMaxHours,
                multiboxingMaster:
                  preset.data.slots.length >= 3 && preset.data.takeTurnsMaster
                    ? false
                    : preset.data.multiboxingMaster,
                inputMode: preset.data.inputMode,
                pausePlayHotkey: preset.data.pausePlayHotkey,
                inventoryConfigs: normalizeInventoryConfigs(preset.data.inventoryConfigs),
                bankConfigs: normalizeBankConfigs(preset.data.bankConfigs),
                prayerConfigs: normalizePrayerConfigs(preset.data.prayerConfigs),
                hotkeyBarConfigs: preset.data.hotkeyBarConfigs
                  ? normalizeHotkeyBarConfigs(preset.data.hotkeyBarConfigs)
                  : prev.hotkeyBarConfigs,
                healerInvConfigs: preset.data.healerInvConfigs
                  ? normalizeHealerInvConfigs(preset.data.healerInvConfigs)
                  : prev.healerInvConfigs,
                scripterConfigs: preset.data.scripterConfigs
                  ? normalizeScripterConfigs(preset.data.scripterConfigs)
                  : prev.scripterConfigs,
                // Always preserve permanent library of elements & game items!
                essentialElements: prev.essentialElements,
                gameItems: prev.gameItems,
              }));
              if (preset.data.mapperState) {
                setMapperState(normalizeMapperState(preset.data.mapperState));
              }
              addLog('success', 'Presets', `Configurações gerais "${preset.name}" carregadas.`);
            }}
            onDeleteGeneralPreset={(presetId) => {
              setGeneralPresets((prev) => prev.filter((p) => p.id !== presetId));
              addLog('info', 'Presets', 'Preset geral removido.');
            }}
            onAddEssentialElement={(element: EssentialElement) => {
              setConfig((prev) => ({
                ...prev,
                essentialElements: [...prev.essentialElements, element],
              }));
              addLog(
                'success',
                'Elementos',
                `Elemento "${element.name}" (${element.elementType}, ${element.steps.length} etapa(s)) adicionado à CB.`
              );
            }}
            onUpdateEssentialElement={(element: EssentialElement) => {
              setConfig((prev) => ({
                ...prev,
                essentialElements: prev.essentialElements.map((el) =>
                  el.id === element.id ? element : el
                ),
              }));
              addLog(
                'info',
                'Elementos',
                `Elemento "${element.name}" atualizado (${element.steps.length} etapa(s)).`
              );
            }}
            onRemoveEssentialElements={(ids: string[]) => {
              setConfig((prev) => ({
                ...prev,
                essentialElements: prev.essentialElements.filter((el) => !ids.includes(el.id)),
              }));
              addLog(
                'info',
                'Elementos',
                `${ids.length} elemento(s) removido(s) da lista.`
              );
            }}
            onAddGameItem={(item: GameItem) => {
              setConfig((prev) => ({
                ...prev,
                gameItems: [...prev.gameItems, item],
              }));
              addLog(
                'success',
                'Itens',
                `Item "${item.name}" (${item.id} · ${item.category}${
                  item.subcategory ? ` / ${item.subcategory}` : ''
                }) adicionado à CEI.`
              );
            }}
            onUpdateGameItem={(item: GameItem) => {
              setConfig((prev) => ({
                ...prev,
                gameItems: prev.gameItems.map((existing) =>
                  existing.id === item.id ? item : existing
                ),
              }));
              addLog('info', 'Itens', `Item "${item.name}" (${item.id}) atualizado na CEI.`);
            }}
            onRemoveGameItems={(ids: string[]) => {
              setConfig((prev) => ({
                ...prev,
                gameItems: prev.gameItems.filter((item) => !ids.includes(item.id)),
              }));
              addLog('info', 'Itens', `${ids.length} item(ns) removido(s) da CEI.`);
            }}
          />
        )}

        {activeTab === 'character' && (
          <CharacterConfigTab
            config={config}
            onUpdateSlotInventory={(slotIndex, next) => {
              setConfig((prev) => ({
                ...prev,
                inventoryConfigs: prev.inventoryConfigs.map((item, idx) =>
                  idx === slotIndex ? next : item
                ),
              }));
            }}
            onSavePreset={(name, data) => {
              const preset: InventoryPreset = {
                id: `preset-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
                name,
                savedAt: nowTimeLabel(),
                data,
              };
              setConfig((prev) => ({
                ...prev,
                inventoryPresets: [...prev.inventoryPresets, preset],
              }));
              addLog('success', 'Presets', `Preset "${name}" salvo.`);
            }}
            onDeletePreset={(presetId) => {
              setConfig((prev) => ({
                ...prev,
                inventoryPresets: prev.inventoryPresets.filter((p) => p.id !== presetId),
              }));
              addLog('info', 'Presets', 'Preset removido.');
            }}
            onUpdateSlotBank={(slotIndex, next) => {
              setConfig((prev) => ({
                ...prev,
                bankConfigs: prev.bankConfigs.map((item, idx) => (idx === slotIndex ? next : item)),
              }));
            }}
            onSaveBankPreset={(name, data) => {
              const preset: BankPreset = {
                id: `bank-preset-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
                name,
                savedAt: nowTimeLabel(),
                data,
              };
              setConfig((prev) => ({
                ...prev,
                bankPresets: [...prev.bankPresets, preset],
              }));
              addLog('success', 'Presets', `Preset de depot/bank "${name}" salvo.`);
            }}
            onDeleteBankPreset={(presetId) => {
              setConfig((prev) => ({
                ...prev,
                bankPresets: prev.bankPresets.filter((p) => p.id !== presetId),
              }));
              addLog('info', 'Presets', 'Preset de depot/bank removido.');
            }}
            onUpdateSlotPrayer={(slotIndex, next) => {
              setConfig((prev) => ({
                ...prev,
                prayerConfigs: prev.prayerConfigs.map((item, idx) =>
                  idx === slotIndex ? next : item
                ),
              }));
            }}
            onSavePrayerPreset={(name, data) => {
              const preset: PrayerPreset = {
                id: `prayer-preset-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
                name,
                savedAt: nowTimeLabel(),
                data,
              };
              setConfig((prev) => ({
                ...prev,
                prayerPresets: [...prev.prayerPresets, preset],
              }));
              addLog('success', 'Presets', `Preset de prayer "${name}" salvo.`);
            }}
            onDeletePrayerPreset={(presetId) => {
              setConfig((prev) => ({
                ...prev,
                prayerPresets: prev.prayerPresets.filter((p) => p.id !== presetId),
              }));
              addLog('info', 'Presets', 'Preset de prayer removido.');
            }}
            onUpdateSlotHotkeyBar={(slotIndex, next) => {
              setConfig((prev) => ({
                ...prev,
                hotkeyBarConfigs: prev.hotkeyBarConfigs.map((item, idx) =>
                  idx === slotIndex ? next : item
                ),
              }));
            }}
            onSaveHotkeyBarPreset={(name, data) => {
              const preset: HotkeyBarPreset = {
                id: `hk-preset-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
                name,
                savedAt: nowTimeLabel(),
                data,
              };
              setConfig((prev) => ({
                ...prev,
                hotkeyBarPresets: [...prev.hotkeyBarPresets, preset],
              }));
              addLog('success', 'Presets', `Preset de hotkeys/action bar "${name}" salvo.`);
            }}
            onDeleteHotkeyBarPreset={(presetId) => {
              setConfig((prev) => ({
                ...prev,
                hotkeyBarPresets: prev.hotkeyBarPresets.filter((p) => p.id !== presetId),
              }));
              addLog('info', 'Presets', 'Preset de hotkeys/action bar removido.');
            }}
          />
        )}

        {activeTab === 'mapper' && (
          <MapperTab
            config={config}
            mapperState={mapperState}
            mapperActive={mapperActive}
            botPaused={simulation.paused}
            onUpdateMapperState={setMapperState}
            onToggleMapperActive={toggleMapperActive}
            onHotkeyCaptureChange={(capturing) => {
              capturingHotkeyRef.current = capturing;
            }}
            onLog={addLog}
          />
        )}

        {activeTab === 'healer' && (
          <HealerInvConfigTab
            config={config}
            botPaused={simulation.paused}
            onUpdateSlotHealerInv={(slotIndex, next) => {
              setConfig((prev) => ({
                ...prev,
                healerInvConfigs: prev.healerInvConfigs.map((item, idx) =>
                  idx === slotIndex ? next : item
                ),
              }));
            }}
            onSaveHealingPreset={(name, data) => {
              const preset: HealingPreset = {
                id: `heal-preset-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
                name,
                savedAt: nowTimeLabel(),
                data,
              };
              setConfig((prev) => ({
                ...prev,
                healingPresets: [...prev.healingPresets, preset],
              }));
              addLog('success', 'Presets', `Preset de healing "${name}" salvo.`);
            }}
            onDeleteHealingPreset={(presetId) => {
              setConfig((prev) => ({
                ...prev,
                healingPresets: prev.healingPresets.filter((p) => p.id !== presetId),
              }));
              addLog('info', 'Presets', 'Preset de healing removido.');
            }}
            onSavePotionPreset={(name, data) => {
              const preset: PotionPreset = {
                id: `pot-preset-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
                name,
                savedAt: nowTimeLabel(),
                data,
              };
              setConfig((prev) => ({
                ...prev,
                potionPresets: [...prev.potionPresets, preset],
              }));
              addLog('success', 'Presets', `Preset de potions/boosts "${name}" salvo.`);
            }}
            onDeletePotionPreset={(presetId) => {
              setConfig((prev) => ({
                ...prev,
                potionPresets: prev.potionPresets.filter((p) => p.id !== presetId),
              }));
              addLog('info', 'Presets', 'Preset de potions/boosts removido.');
            }}
            onSaveHealerPrayerPreset={(name, data) => {
              const preset: HealerPrayerPreset = {
                id: `healer-prayer-preset-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
                name,
                savedAt: nowTimeLabel(),
                data,
              };
              setConfig((prev) => ({
                ...prev,
                healerPrayerPresets: [...prev.healerPrayerPresets, preset],
              }));
              addLog('success', 'Presets', `Preset de prayer "${name}" salvo.`);
            }}
            onDeleteHealerPrayerPreset={(presetId) => {
              setConfig((prev) => ({
                ...prev,
                healerPrayerPresets: prev.healerPrayerPresets.filter((p) => p.id !== presetId),
              }));
              addLog('info', 'Presets', 'Preset de prayer removido.');
            }}
            onSaveInventoryLoadoutPreset={(name, data) => {
              const preset: InventoryLoadoutPreset = {
                id: `inv-loadout-preset-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
                name,
                savedAt: nowTimeLabel(),
                data,
              };
              setConfig((prev) => ({
                ...prev,
                inventoryLoadoutPresets: [...prev.inventoryLoadoutPresets, preset],
              }));
              addLog('success', 'Presets', `Preset de inventário "${name}" salvo.`);
            }}
            onDeleteInventoryLoadoutPreset={(presetId) => {
              setConfig((prev) => ({
                ...prev,
                inventoryLoadoutPresets: prev.inventoryLoadoutPresets.filter(
                  (p) => p.id !== presetId
                ),
              }));
              addLog('info', 'Presets', 'Preset de inventário removido.');
            }}
            onLog={addLog}
          />
        )}

        {activeTab === 'scripter' && (
          <ScripterTab
            config={config}
            mapperState={mapperState}
            botPaused={simulation.paused}
            onUpdateSlotScript={(slotIndex, next) => {
              setConfig((prev) => ({
                ...prev,
                scripterConfigs: prev.scripterConfigs.map((item, idx) =>
                  idx === slotIndex ? next : item
                ),
              }));
            }}
            onSaveScriptPreset={(name, data) => {
              const preset: SavedScriptPreset = {
                id: `script-preset-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
                name,
                savedAt: nowTimeLabel(),
                data,
              };
              setConfig((prev) => ({
                ...prev,
                scriptPresets: [...prev.scriptPresets, preset],
              }));
              addLog('success', 'Scripter', `Script "${name}" salva.`);
            }}
            onDeleteScriptPreset={(presetId) => {
              setConfig((prev) => ({
                ...prev,
                scriptPresets: prev.scriptPresets.filter((p) => p.id !== presetId),
              }));
              addLog('info', 'Scripter', 'Script removida.');
            }}
            onLog={addLog}
          />
        )}

        {activeTab === 'pixel' && <PixelEngineTab onTriggerAlarm={triggerAlarm} />}

        {activeTab === 'monitor' && (
          <SessionMonitorTab
            config={config}
            simulation={simulation}
            logs={logs}
            forceReconnectFail={forceReconnectFail}
            onToggleForceReconnectFail={setForceReconnectFail}
            onStartSimulation={handleStartSimulation}
            onStopSimulation={handleStopSimulation}
            onForceNextTurn={() => advanceTurn(false)}
            onSetSpeed={(speed) => setSimulation((prev) => ({ ...prev, speedMultiplier: speed }))}
            onSimulateDisconnect={handleSimulateDisconnect}
            onManualLogin={handleManualLogin}
            onManualLogout={handleManualLogout}
            onClearHistory={() => setSimulation((prev) => ({ ...prev, drawnHistory: [] }))}
            onClearLogs={() => setLogs([])}
          />
        )}
      </main>

      {/* Persistent Translucent Highlight HUD Indicator (active until user disables it) */}
      {mapperState.highlightHudEnabled && (
        <div className="fixed bottom-4 left-4 z-[80] flex items-center gap-3 rounded-lg border border-emerald-400/70 bg-slate-950/85 px-3.5 py-2 text-xs text-emerald-300 shadow-lg backdrop-blur-sm">
          <span className="font-mono font-semibold">
            HUD HIGHLIGHT ON · {mapperState.assets.length}A / {mapperState.entities.length}E · Z=
            {mapperState.playerPos.z}
          </span>
          <button
            type="button"
            onClick={() => {
              setMapperState((prev) => ({ ...prev, highlightHudEnabled: false }));
              addLog('info', 'HUD Highlight', 'HUD translúcido desligado.');
            }}
            className="rounded border border-emerald-400/50 bg-emerald-950/70 px-2 py-0.5 text-[11px] font-semibold text-white hover:bg-emerald-800"
          >
            Desligar
          </button>
        </div>
      )}

      {/* Centered Green HUD Notification (5 seconds) for Bot paused! / Bot Activated! */}
      {hudMessage && (
        <div
          role="status"
          aria-live="assertive"
          className="pointer-events-none fixed inset-0 z-[90] flex items-center justify-center p-4"
        >
          <div className="rounded-lg border border-emerald-400/60 bg-slate-950/85 px-8 py-4 text-center text-3xl font-bold tracking-wide text-emerald-400 shadow-2xl backdrop-blur-sm">
            {hudMessage}
          </div>
        </div>
      )}
    </div>
  );
}
