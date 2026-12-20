export type AppTab = 'general' | 'character' | 'mapper' | 'healer' | 'scripter' | 'pixel' | 'monitor';

export interface VirtualViewport {
  id: string;
  windowTitle: string;
  displayLabel: string;
  resolution: string;
  themeColor: string;
}

export type SlotConnectionState = 'idle' | 'connected' | 'disconnected' | 'reconnecting' | 'paused';

export interface CharacterSlot {
  /** Stable internal ID preserved when slot numbers are reordered */
  uid: string;
  /** Display name typed in the "character" input */
  characterName: string;
  /** Linked virtual viewport from the in-app sandbox picker */
  linkedViewportId: string | null;
  linkedViewportTitle: string | null;
  /** Per-slot checkboxes synchronized with the active slot list */
  reconnectEnabled: boolean;
  takeTurnsEnabled: boolean;
  /** Runtime simulation status */
  connectionState: SlotConnectionState;
  reconnectAttempts: number;
}

export interface DrawnDurationRecord {
  id: string;
  timestampMs: number;
  minutes: number;
  label: string;
  slotUid: string;
  slotNumber: number;
}

export interface LogEntry {
  id: string;
  time: string;
  level: 'info' | 'success' | 'warning' | 'error';
  source: string;
  message: string;
}

export interface RegionCapture {
  x: number;
  y: number;
  width: number;
  height: number;
  avgHex: string;
  thumbnailDataUrl: string;
  canvasWidth: number;
  canvasHeight: number;
}

export type EssentialElementType =
  | 'inventory'
  | 'bank'
  | 'prayer'
  | 'connection'
  | 'health bar'
  | 'mana bar'
  | 'prayer bar'
  | 'map'
  | 'chat box'
  | 'set item slots'
  | 'player position'
  | 'hotkey bar'
  | 'others';

export type ElementActionType =
  | 'LMB click'
  | 'RMB click'
  | 'MMB click'
  | 'double tap'
  | 'wait x seconds'
  | 'hold key x'
  | 'press key x'
  | 'scroll up'
  | 'scroll down'
  | 'move cursor'
  | 'verify image';

export interface EssentialElementStep {
  id: string;
  order: number;
  region: RegionCapture | null;
  actionType: ElementActionType;
  actionValue: string;
}

export interface EssentialElement {
  id: string;
  name: string;
  elementType: EssentialElementType;
  extraSteps: number; // 0..20 (total visible boxes = extraSteps + 1)
  steps: EssentialElementStep[];
  /** Kept synced with first marked region for compact display/compatibility */
  region: RegionCapture | null;
}

export interface GameItem {
  id: string; // unique generated item ID (e.g. ITM-4F2A9C)
  name: string;
  category: string;
  subcategory: string;
  valueLabel: string;
  valueAmount: string;
  region: RegionCapture | null;
}

export interface SlotInventoryConfig {
  inventoryPositionElementId: string;
  inventoryKeyElementId: string;
  numberOfInvSlots: number; // 0..60
  /** Array of length >= numberOfInvSlots holding selected element ID for each inv slot */
  slotElementIds: string[];
}

export interface InventoryPreset {
  id: string;
  name: string;
  savedAt: string;
  data: SlotInventoryConfig;
}

export interface BankPageConfig {
  pageElementId: string;
  slotElementIds: string[];
}

export interface SlotBankConfig {
  bankPositionElementId: string;
  bankCloseButtonElementId: string;
  bankDepositAllKeyElementId: string;
  numberOfBankSlotsPerPage: number; // 0..60
  numberOfBankPages: number; // 0..20
  pages: BankPageConfig[];
}

export interface BankPreset {
  id: string;
  name: string;
  savedAt: string;
  data: SlotBankConfig;
}

export interface SlotPrayerConfig {
  prayerBoxPositionElementId: string;
  openPrayerKeyElementId: string;
  numberOfPrayerSlots: number; // 0..60
  slotElementIds: string[];
}

export interface PrayerPreset {
  id: string;
  name: string;
  savedAt: string;
  data: SlotPrayerConfig;
}

export interface SlotHotkeyBarConfig {
  primaryPositionElementId: string;
  secondaryPositionElementId: string;
  numberOfPrimarySlots: number; // 0..60
  numberOfSecondarySlots: number; // 0..60
  primarySlotElementIds: string[];
  secondarySlotElementIds: string[];
}

export interface HotkeyBarPreset {
  id: string;
  name: string;
  savedAt: string;
  data: SlotHotkeyBarConfig;
}

export interface GeneralConfigPresetSnapshot {
  slots: CharacterSlot[];
  reconnectMaster: boolean;
  loginElementId: string;
  logoutElementId: string;
  takeTurnsMaster: boolean;
  timerMinHours: string;
  timerMaxHours: string;
  multiboxingMaster: boolean;
  inputMode: 'mouse_keyboard' | 'screen_touching';
  pausePlayHotkey: string;
  inventoryConfigs: SlotInventoryConfig[];
  bankConfigs: SlotBankConfig[];
  prayerConfigs: SlotPrayerConfig[];
  hotkeyBarConfigs?: SlotHotkeyBarConfig[];
  healerInvConfigs?: SlotHealerInvConfig[];
  scripterConfigs?: SlotScriptConfig[];
  mapperState?: MapperConfigState;
}

export interface GeneralConfigPreset {
  id: string;
  name: string;
  savedAt: string;
  data: GeneralConfigPresetSnapshot;
}

export interface GeneralConfigState {
  slots: CharacterSlot[];
  reconnectMaster: boolean;
  loginElementId: string;
  logoutElementId: string;
  takeTurnsMaster: boolean;
  timerMinHours: string; // '1'..'9'
  timerMaxHours: string; // '1'..'9'
  multiboxingMaster: boolean;
  inputMode: 'mouse_keyboard' | 'screen_touching';
  pausePlayHotkey: string;
  loginRegion: RegionCapture | null;
  logoutRegion: RegionCapture | null;
  essentialElements: EssentialElement[];
  gameItems: GameItem[];
  inventoryConfigs: SlotInventoryConfig[];
  inventoryPresets: InventoryPreset[];
  bankConfigs: SlotBankConfig[];
  bankPresets: BankPreset[];
  prayerConfigs: SlotPrayerConfig[];
  prayerPresets: PrayerPreset[];
  hotkeyBarConfigs: SlotHotkeyBarConfig[];
  hotkeyBarPresets: HotkeyBarPreset[];
  healerInvConfigs: SlotHealerInvConfig[];
  healingPresets: HealingPreset[];
  potionPresets: PotionPreset[];
  healerPrayerPresets: HealerPrayerPreset[];
  inventoryLoadoutPresets: InventoryLoadoutPreset[];
  scripterConfigs: SlotScriptConfig[];
  scriptPresets: SavedScriptPreset[];
}

export interface HealingConfig {
  healthBarElementId: string;
  foodItemId: string;
  hitpointsRestored: number; // 0..100
  foodSlotIndices: number[]; // 1-based inventory slot numbers
  eatBelowHp: number; // 1..99
}

export interface HealingPreset {
  id: string;
  name: string;
  savedAt: string;
  data: HealingConfig;
}

export interface PotionDoseSprites {
  dose4: RegionCapture | null; // totally full (4 doses)
  dose3: RegionCapture | null;
  dose2: RegionCapture | null;
  dose1: RegionCapture | null;
  emptyVial: RegionCapture | null; // 0 doses (empty vial)
}

export interface PotionBoostEntry {
  id: string;
  itemId: string;
  checkForPrayerPoints: boolean;
  prayerBarElementId: string;
  prayerBelow: number; // 1..99
  sipTimerMinutes: number; // used when checkForPrayerPoints is false
  slotIndices: number[]; // 1-based inventory slot numbers
  doseSprites: PotionDoseSprites;
}

export interface PotionBoostConfig {
  numberOfPotions: number; // 0..20
  entries: PotionBoostEntry[];
}

export interface PotionPreset {
  id: string;
  name: string;
  savedAt: string;
  data: PotionBoostConfig;
}

export interface HealerPrayerConfig {
  prayerSlotIndices: number[]; // 1-based prayer slot numbers (from Character Config -> Prayer Config)
}

export interface HealerPrayerPreset {
  id: string;
  name: string;
  savedAt: string;
  data: HealerPrayerConfig;
}

export type InventorySlotMode = 'empty' | 'food' | 'potion' | 'item';

export interface InventoryLoadoutSlot {
  slotIndex: number; // 1-based inventory slot (1..numberOfInvSlots)
  mode: InventorySlotMode;
  itemId: string; // GameItem ID
  potionEntryId: string; // linked PotionBoostEntry.id when mode === 'potion'
  bankPage: number; // 1-based bank page (0 = unset)
  bankSlot: number; // 1-based bank slot on that page (0 = unset)
  quantity: string; // e.g. '1', '100', 'all'
  note: string;
}

export interface InventoryLoadoutConfig {
  slots: InventoryLoadoutSlot[];
}

export interface InventoryLoadoutPreset {
  id: string;
  name: string;
  savedAt: string;
  data: InventoryLoadoutConfig;
}

export interface SlotHealerInvConfig {
  healing: HealingConfig;
  potions: PotionBoostConfig;
  prayer?: HealerPrayerConfig;
  inventoryLoadout?: InventoryLoadoutConfig;
}

export interface PixelRuleStep {
  id: string;
  name: string;
  action: 'verify_color' | 'click_target' | 'wait_change';
  x: number;
  y: number;
  radius: number;
  expectedHex: string;
  tolerance: number; // 0..100
  delayMs: number;
  fallbackLabel: string;
  labelTag: string;
}

export interface SimulationState {
  running: boolean;
  paused: boolean;
  mode: 'idle' | 'take_turns' | 'multiboxing';
  speedMultiplier: 1 | 60 | 3600;
  activeSlotUid: string | null;
  /** Remaining duration of the current turn in simulated seconds */
  remainingSeconds: number;
  totalTurnSeconds: number;
  /** Simulated clock in milliseconds for tracking 24h duration uniqueness */
  simClockMs: number;
  /** Queue of the last up to 2 slot UIDs that completed a turn (cooldown = 2 turns) */
  recentTurnSlotUids: string[];
  /** Records of drawn durations within the last 24h simulated window */
  drawnHistory: DrawnDurationRecord[];
  /** Continuous alarm state */
  alarmActive: boolean;
  alarmReason: string;
  completedTurns: number;
  /** Multiboxing shuffled 10-50 action batch cycle state */
  cycleNumber: number;
  cycleQueueUids: string[];
  cycleCompletedUids: string[];
  currentBatchTarget: number;
  currentBatchDone: number;
}

export type MapperAssetCategory =
  | 'tree'
  | 'rock'
  | 'fishing_spot'
  | 'herb'
  | 'loot_drop'
  | 'ground_item'
  | 'interactable'
  | 'door_portal'
  | 'depot_bank'
  | 'obstacle'
  | 'walkable_sqm'
  | 'custom';

export type MapperEntityKind = 'mob' | 'npc' | 'boss' | 'player' | 'pet' | 'unknown';

export type MapperScriptActionType =
  | 'walk_sqm'
  | 'attack_mob'
  | 'interact_npc'
  | 'collect_loot'
  | 'chop_tree'
  | 'mine_rock'
  | 'fish_spot'
  | 'interact_object'
  | 'avoid_entity'
  | 'follow_entity'
  | 'monitor_only'
  | 'custom';

export interface MapperPoint {
  sqmX: number;
  sqmY: number;
  z?: number;
  x: number;
  y: number;
  timestamp: number;
}

export interface MapperPlayerPosition {
  x: number;
  y: number;
  z: number;
  facing?: 'n' | 's' | 'e' | 'w';
  updatedAtMs: number;
}

export interface MapperAssetRecord {
  id: string;
  /** Short human/script-friendly ID generated by the mapper (e.g. A1, A2, A3) */
  shortId: string;
  label: string;
  category: MapperAssetCategory;
  customCategory?: string;
  sqmX: number;
  sqmY: number;
  z: number;
  x: number;
  y: number;
  width: number;
  height: number;
  avgHex: string;
  thumbnailDataUrl: string;
  isMoving: boolean;
  isVisible: boolean;
  seenCount: number;
  confidence: number; // 0..100
  firstSeenMs: number;
  lastSeenMs: number;
  trail: MapperPoint[];
  scriptAction: MapperScriptActionType;
  actionParam: string;
  linkedElementId: string;
  linkedGameItemId: string;
  notes: string;
}

export interface MapperEntityRecord {
  id: string;
  /** Short human/script-friendly ID generated by the mapper (e.g. E1, E2, E3) */
  shortId: string;
  label: string;
  kind: MapperEntityKind;
  sqmX: number;
  sqmY: number;
  z: number;
  x: number;
  y: number;
  width: number;
  height: number;
  avgHex: string;
  thumbnailDataUrl: string;
  isMoving: boolean;
  isVisible: boolean;
  velocitySqmX: number;
  velocitySqmY: number;
  seenCount: number;
  confidence: number; // 0..100
  firstSeenMs: number;
  lastSeenMs: number;
  trail: MapperPoint[];
  scriptAction: MapperScriptActionType;
  actionParam: string;
  linkedElementId: string;
  linkedGameItemId: string;
  notes: string;
}

export interface MapperSqmTile {
  key: string; // `${sqmX},${sqmY},${z}`
  sqmX: number;
  sqmY: number;
  z: number;
  walkable: boolean;
  tag: string;
  lastColorHex: string;
  mappedAtMs?: number;
}

export interface MapperScriptRule {
  id: string;
  enabled: boolean;
  name: string;
  actionType: MapperScriptActionType;
  targetType: 'asset' | 'entity' | 'asset_category' | 'entity_kind' | 'sqm';
  targetId: string;
  priority: number; // 1..100
  radiusSqm: number;
  actionParam: string;
}

export type MapperScriptStepAction =
  | 'walk_xyz'
  | 'click_asset_id'
  | 'click_entity_id'
  | 'collect_asset_id'
  | 'check_inventory_full'
  | 'use_element'
  | 'deposit_game_items'
  | 'close_bank_tab'
  | 'goto_label'
  | 'wait_ms'
  | 'custom';

export interface MapperScriptStep {
  id: string;
  enabled: boolean;
  label: string;
  action: MapperScriptStepAction;
  x: number;
  y: number;
  z: number;
  /** Comma-separated mapper IDs (e.g. A1, A2, E1) or CEI game item IDs */
  targetIds: string;
  /** Optional linked essential element ID (CB) */
  elementId: string;
  /** Character slot index (0..4) for checking inventory/bank configs */
  characterSlotIndex: number;
  /** Conditional or unconditional jump label (e.g. 'bank', 'start') */
  jumpToLabel: string;
  /** Wait duration (ms) or free custom parameter */
  param: string;
}

export interface MapperConfigState {
  linkedSlotUid: string;
  scanArea: RegionCapture | null;
  toggleHotkey: string;
  tileSizePx: number; // 16..64
  scanIntervalMs: number; // 200..2000
  sensitivity: number; // 10..90
  autoCatalogDrops: boolean;
  autoCatalogMoving: boolean;
  highlightHudEnabled: boolean;
  playerPos: MapperPlayerPosition;
  nextAssetSeq: number;
  nextEntitySeq: number;
  assets: MapperAssetRecord[];
  entities: MapperEntityRecord[];
  sqmTiles: Record<string, MapperSqmTile>;
  scriptRules: MapperScriptRule[];
  scriptSteps: MapperScriptStep[];
}

export type ScripterWaypointType =
  | 'walk'
  | 'use'
  | 'deposit'
  | 'refill'
  | 'hunt'
  | 'action'
  | 'check'
  | 'return';

export type ScripterActionKind =
  | 'prayer_on'
  | 'prayer_off'
  | 'food_on'
  | 'food_off'
  | 'potion_on'
  | 'potion_off'
  | 'gather_resources'
  | 'kill_mobs';

export interface ScripterCoordXYZ {
  x: number;
  y: number;
  z: number;
}

export interface ScripterBankTarget {
  id: string;
  label: string;
  assetId: string;
  x: number;
  y: number;
  z: number;
  region: RegionCapture | null;
}

export interface ScripterGatherSprite {
  id: string;
  label: string;
  state: 'full' | 'empty' | 'stage';
  region: RegionCapture | null;
}

export interface ScripterWaypoint {
  id: string;
  type: ScripterWaypointType;
  label: string;
  enabled: boolean;
  /** Walk waypoint (center SQM + 8 surrounding SQMs = 3x3 grid) */
  center?: ScripterCoordXYZ;
  areaSqms?: ScripterCoordXYZ[];
  minClicks?: number;
  maxClicks?: number;
  minDelayMs?: number;
  maxDelayMs?: number;
  /** Use waypoint (list of bank booth targets to cycle/pick from) */
  bankTargets?: ScripterBankTarget[];
  /** Check waypoint jump targets */
  checkLoopLabel?: string;
  checkReturnLabel?: string;
  /** Action waypoint */
  actionKind?: ScripterActionKind;
  /** Gather resources configuration */
  gatherTargetAssetId?: string;
  gatherTargetLabel?: string;
  gatherTargetRegion?: RegionCapture | null;
  gatherSprites?: ScripterGatherSprite[]; // 1..5 comparison sprites
  /** Target / combat area configuration */
  mobTargetEntityId?: string;
  mobTargetLabel?: string;
  mobTargetRegion?: RegionCapture | null;
  mobSearchRadius?: number; // 1..15 SQMs
  mobExplorableSqms?: ScripterCoordXYZ[];
  mobStopOnFullInv?: boolean;
  mobStopOnNoFood?: boolean;
  mobStopOnNoPotion?: boolean;
  mobLootClicksMin?: number;
  mobLootClicksMax?: number;
  /** Free notes / parameters */
  notes?: string;
}

export interface SlotScriptConfig {
  waypoints: ScripterWaypoint[];
}

export interface SavedScriptPreset {
  id: string;
  name: string;
  savedAt: string;
  data: SlotScriptConfig;
}

