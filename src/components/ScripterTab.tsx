import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Play,
  Square,
  Save,
  FolderOpen,
  Trash2,
  X,
  ArrowUp,
  ArrowDown,
  Copy,
  Footprints,
  Landmark,
  PackageOpen,
  RefreshCw,
  Flag,
  Zap,
  GitBranch,
  CornerUpLeft,
  Settings2,
  Crosshair,
  Plus,
  CheckCircle2,
  AlertCircle,
  Pause,
  Swords,
  Pickaxe,
} from 'lucide-react';
import {
  GeneralConfigState,
  MapperConfigState,
  RegionCapture,
  SavedScriptPreset,
  ScripterActionKind,
  ScripterBankTarget,
  ScripterCoordXYZ,
  ScripterGatherSprite,
  ScripterWaypoint,
  ScripterWaypointType,
  SlotScriptConfig,
} from '../types';
import { StepMarkModal } from './StepMarkModal';

interface ScripterTabProps {
  config: GeneralConfigState;
  mapperState: MapperConfigState;
  botPaused: boolean;
  onUpdateSlotScript: (slotIndex: number, next: SlotScriptConfig) => void;
  onSaveScriptPreset: (name: string, data: SlotScriptConfig) => void;
  onDeleteScriptPreset: (presetId: string) => void;
  onLog: (level: 'info' | 'success' | 'warning' | 'error', source: string, message: string) => void;
}

const ACTION_META: Record<
  ScripterActionKind,
  { label: string; short: string; badgeClass: string }
> = {
  prayer_on: {
    label: 'prayer on',
    short: 'Prayer ON',
    badgeClass: 'border-amber-300 bg-amber-50 text-amber-800',
  },
  prayer_off: {
    label: 'prayer off',
    short: 'Prayer OFF',
    badgeClass: 'border-slate-300 bg-slate-100 text-slate-700',
  },
  food_on: {
    label: 'food on',
    short: 'Food ON',
    badgeClass: 'border-rose-300 bg-rose-50 text-rose-800',
  },
  food_off: {
    label: 'food off',
    short: 'Food OFF',
    badgeClass: 'border-slate-300 bg-slate-100 text-slate-700',
  },
  potion_on: {
    label: 'potion on',
    short: 'Potion ON',
    badgeClass: 'border-indigo-300 bg-indigo-50 text-indigo-800',
  },
  potion_off: {
    label: 'potion off',
    short: 'Potion OFF',
    badgeClass: 'border-slate-300 bg-slate-100 text-slate-700',
  },
  gather_resources: {
    label: 'gather resources',
    short: 'Gather',
    badgeClass: 'border-emerald-300 bg-emerald-50 text-emerald-800',
  },
  kill_mobs: {
    label: 'kill mobs',
    short: 'Kill Mobs',
    badgeClass: 'border-red-300 bg-red-50 text-red-800',
  },
};

const WAYPOINT_TYPE_META: Record<
  ScripterWaypointType,
  { label: string; badgeClass: string }
> = {
  walk: { label: 'WALK', badgeClass: 'border-sky-300 bg-sky-50 text-sky-800' },
  use: { label: 'USE', badgeClass: 'border-amber-300 bg-amber-50 text-amber-800' },
  deposit: { label: 'DEPOSIT', badgeClass: 'border-orange-300 bg-orange-50 text-orange-800' },
  refill: { label: 'REFILL', badgeClass: 'border-violet-300 bg-violet-50 text-violet-800' },
  hunt: { label: 'HUNT', badgeClass: 'border-emerald-300 bg-emerald-50 text-emerald-800' },
  action: { label: 'ACTION', badgeClass: 'border-indigo-300 bg-indigo-50 text-indigo-800' },
  check: { label: 'CHECK', badgeClass: 'border-teal-300 bg-teal-50 text-teal-800' },
  return: { label: 'RETURN', badgeClass: 'border-rose-300 bg-rose-50 text-rose-800' },
};

function makeId(prefix: string): string {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
}

function build3x3Area(center: ScripterCoordXYZ): ScripterCoordXYZ[] {
  const list: ScripterCoordXYZ[] = [];
  for (let dy = -1; dy <= 1; dy += 1) {
    for (let dx = -1; dx <= 1; dx += 1) {
      list.push({ x: center.x + dx, y: center.y + dy, z: center.z });
    }
  }
  return list;
}

function cloneWaypoint(wp: ScripterWaypoint): ScripterWaypoint {
  return {
    ...wp,
    center: wp.center ? { ...wp.center } : undefined,
    areaSqms: wp.areaSqms ? wp.areaSqms.map((c) => ({ ...c })) : undefined,
    bankTargets: wp.bankTargets ? wp.bankTargets.map((b) => ({ ...b })) : undefined,
    gatherSprites: wp.gatherSprites ? wp.gatherSprites.map((s) => ({ ...s })) : undefined,
    mobExplorableSqms: wp.mobExplorableSqms
      ? wp.mobExplorableSqms.map((c) => ({ ...c }))
      : undefined,
  };
}

function coordKey(c: ScripterCoordXYZ): string {
  return `${c.x},${c.y},${c.z}`;
}

export const ScripterTab: React.FC<ScripterTabProps> = ({
  config,
  mapperState,
  botPaused,
  onUpdateSlotScript,
  onSaveScriptPreset,
  onDeleteScriptPreset,
  onLog,
}) => {
  const [activeSlotIdx, setActiveSlotIdx] = useState(0);
  const [running, setRunning] = useState(false);
  const [activeStepIdx, setActiveStepIdx] = useState<number | null>(null);
  const [selectedWpId, setSelectedWpId] = useState<string | null>(null);

  // Preset modal
  const [presetModal, setPresetModal] = useState<'save' | 'load' | null>(null);
  const [presetName, setPresetName] = useState('');
  const presetInputRef = useRef<HTMLInputElement | null>(null);

  // Action picker modal
  const [actionPickerOpen, setActionPickerOpen] = useState(false);

  // Editing modals (shared for newly added or existing waypoints)
  const [editingWpId, setEditingWpId] = useState<string | null>(null);
  const [editingModalKind, setEditingModalKind] = useState<
    'walk' | 'use' | 'gather' | 'kill' | 'check' | 'label' | null
  >(null);

  // Capture modal for bank booth, gather target/sprites, mob target
  const [captureTarget, setCaptureTarget] = useState<{
    label: string;
    existing: RegionCapture | null;
    onSave: (region: RegionCapture) => void;
  } | null>(null);

  // Manual bank entry inputs inside Use modal
  const [newBankLabel, setNewBankLabel] = useState('');
  const [newBankX, setNewBankX] = useState(mapperState.playerPos.x);
  const [newBankY, setNewBankY] = useState(mapperState.playerPos.y);
  const [newBankZ, setNewBankZ] = useState(mapperState.playerPos.z);

  const slotScript: SlotScriptConfig = config.scripterConfigs[activeSlotIdx] ?? {
    waypoints: [],
  };
  const waypoints = slotScript.waypoints;

  const bankConfig = config.bankConfigs[activeSlotIdx];
  const invConfig = config.inventoryConfigs[activeSlotIdx];
  const prayerConfig = config.prayerConfigs[activeSlotIdx];
  const healerConfig = config.healerInvConfigs[activeSlotIdx];

  const depositAllEl = config.essentialElements.find(
    (el) => el.id === bankConfig?.bankDepositAllKeyElementId
  );
  const openPrayerKeyEl = config.essentialElements.find(
    (el) => el.id === prayerConfig?.openPrayerKeyElementId
  );
  const inventoryKeyEl = config.essentialElements.find(
    (el) => el.id === invConfig?.inventoryKeyElementId
  );

  const huntLabels = useMemo(
    () => waypoints.filter((w) => w.type === 'hunt').map((w) => w.label),
    [waypoints]
  );
  const returnLabels = useMemo(
    () => waypoints.filter((w) => w.type === 'return').map((w) => w.label),
    [waypoints]
  );

  const editingWp = useMemo(
    () => waypoints.find((w) => w.id === editingWpId) ?? null,
    [waypoints, editingWpId]
  );

  const bankAssetSuggestions = useMemo(() => {
    const banks = mapperState.assets.filter(
      (a) =>
        a.category === 'depot_bank' ||
        a.label.toLowerCase().includes('bank') ||
        a.label.toLowerCase().includes('depot')
    );
    return banks.length > 0 ? banks : mapperState.assets;
  }, [mapperState.assets]);

  const updateWaypoints = (updater: (prev: ScripterWaypoint[]) => ScripterWaypoint[]) => {
    onUpdateSlotScript(activeSlotIdx, {
      waypoints: updater(waypoints),
    });
  };

  const patchWaypoint = (id: string, patch: Partial<ScripterWaypoint>) => {
    updateWaypoints((prev) => prev.map((w) => (w.id === id ? { ...w, ...patch } : w)));
  };

  // Stop runner if user switches character slot with no waypoints
  useEffect(() => {
    setSelectedWpId(null);
    setActiveStepIdx(null);
    setRunning(false);
    setEditingWpId(null);
    setEditingModalKind(null);
  }, [activeSlotIdx]);

  // Step-by-step runner preview (respects global pause/play hotkey via botPaused)
  useEffect(() => {
    if (!running || botPaused) return;
    const enabledIndices = waypoints
      .map((w, idx) => (w.enabled ? idx : -1))
      .filter((idx) => idx >= 0);
    if (enabledIndices.length === 0) {
      setRunning(false);
      setActiveStepIdx(null);
      return;
    }

    if (activeStepIdx === null || !waypoints[activeStepIdx]?.enabled) {
      setActiveStepIdx(enabledIndices[0]);
      return;
    }

    const currentWp = waypoints[activeStepIdx];
    const timer = window.setTimeout(() => {
      if (currentWp.type === 'walk' && currentWp.areaSqms && currentWp.areaSqms.length > 0) {
        const picked =
          currentWp.areaSqms[Math.floor(Math.random() * currentWp.areaSqms.length)];
        onLog(
          'info',
          'Scripter',
          `[P${activeSlotIdx + 1}] Walk "${currentWp.label}" → SQM (${picked.x}, ${picked.y}, ${picked.z}).`
        );
      } else if (currentWp.type === 'use') {
        const list = currentWp.bankTargets ?? [];
        if (list.length > 0) {
          const chosen = list[Math.floor(Math.random() * list.length)];
          onLog('info', 'Scripter', `[P${activeSlotIdx + 1}] Use "${chosen.label}" (${chosen.x}, ${chosen.y}, ${chosen.z}).`);
        } else {
          onLog('warning', 'Scripter', `[P${activeSlotIdx + 1}] Use "${currentWp.label}" sem alvos de banco cadastrados.`);
        }
      } else if (currentWp.type === 'deposit') {
        onLog(
          depositAllEl ? 'success' : 'warning',
          'Scripter',
          depositAllEl
            ? `[P${activeSlotIdx + 1}] Deposit → "${depositAllEl.name}".`
            : `[P${activeSlotIdx + 1}] Deposit sem bank deposit all key configurado em Character Config.`
        );
      } else if (currentWp.type === 'refill') {
        onLog('info', 'Scripter', `[P${activeSlotIdx + 1}] Refill (slots de Healer/Inv Config).`);
      } else if (currentWp.type === 'action' && currentWp.actionKind) {
        onLog(
          'info',
          'Scripter',
          `[P${activeSlotIdx + 1}] Action: ${ACTION_META[currentWp.actionKind].label}.`
        );
      } else if (currentWp.type === 'check') {
        const loopIdx = waypoints.findIndex(
          (w) => w.type === 'hunt' && w.label === (currentWp.checkLoopLabel || '')
        );
        if (loopIdx >= 0) {
          onLog(
            'info',
            'Scripter',
            `[P${activeSlotIdx + 1}] Check: mochila livre → voltando para "${currentWp.checkLoopLabel}".`
          );
          setActiveStepIdx(loopIdx);
          return;
        }
      }

      const pos = enabledIndices.indexOf(activeStepIdx);
      const nextIdx = enabledIndices[(pos + 1) % enabledIndices.length];
      setActiveStepIdx(nextIdx);
    }, 1200);

    return () => window.clearTimeout(timer);
  }, [running, botPaused, activeStepIdx, waypoints, activeSlotIdx, depositAllEl, onLog]);

  const handleToggleStartStop = () => {
    if (running) {
      setRunning(false);
      setActiveStepIdx(null);
      onLog('info', 'Scripter', `Script do Personagem ${activeSlotIdx + 1} parada.`);
      return;
    }
    const enabledCount = waypoints.filter((w) => w.enabled).length;
    if (enabledCount === 0) {
      onLog('warning', 'Scripter', 'Adicione ao menos um waypoint habilitado antes de iniciar.');
      return;
    }
    const firstEnabled = waypoints.findIndex((w) => w.enabled);
    setActiveStepIdx(firstEnabled >= 0 ? firstEnabled : 0);
    setRunning(true);
    onLog(
      'success',
      'Scripter',
      `Script do Personagem ${activeSlotIdx + 1} iniciada${botPaused ? ' (aguardando retomar da hotkey global)' : ''}.`
    );
  };

  // --- Waypoint Creators ---
  const addWalkWaypoint = () => {
    const center: ScripterCoordXYZ = {
      x: mapperState.playerPos.x,
      y: mapperState.playerPos.y,
      z: mapperState.playerPos.z,
    };
    const count = waypoints.filter((w) => w.type === 'walk').length + 1;
    const wp: ScripterWaypoint = {
      id: makeId('wp'),
      type: 'walk',
      label: `walk_${count}`,
      enabled: true,
      center,
      areaSqms: build3x3Area(center),
      minClicks: 1,
      maxClicks: 10,
      minDelayMs: 90,
      maxDelayMs: 320,
    };
    updateWaypoints((prev) => [...prev, wp]);
    setSelectedWpId(wp.id);
    onLog(
      'success',
      'Scripter',
      `Walk waypoint "${wp.label}" criado em (${center.x}, ${center.y}, ${center.z}) com 9 SQMs (3×3).`
    );
  };

  const addUseWaypoint = () => {
    const count = waypoints.filter((w) => w.type === 'use').length + 1;
    const wp: ScripterWaypoint = {
      id: makeId('wp'),
      type: 'use',
      label: `bank_use_${count}`,
      enabled: true,
      bankTargets: [],
    };
    updateWaypoints((prev) => [...prev, wp]);
    setSelectedWpId(wp.id);
    setNewBankX(mapperState.playerPos.x);
    setNewBankY(mapperState.playerPos.y);
    setNewBankZ(mapperState.playerPos.z);
    setEditingWpId(wp.id);
    setEditingModalKind('use');
  };

  const addDepositWaypoint = () => {
    const count = waypoints.filter((w) => w.type === 'deposit').length + 1;
    const wp: ScripterWaypoint = {
      id: makeId('wp'),
      type: 'deposit',
      label: `deposit_${count}`,
      enabled: true,
    };
    updateWaypoints((prev) => [...prev, wp]);
    setSelectedWpId(wp.id);
    onLog('info', 'Scripter', `Deposit waypoint "${wp.label}" adicionado.`);
  };

  const addRefillWaypoint = () => {
    const count = waypoints.filter((w) => w.type === 'refill').length + 1;
    const wp: ScripterWaypoint = {
      id: makeId('wp'),
      type: 'refill',
      label: `refill_${count}`,
      enabled: true,
    };
    updateWaypoints((prev) => [...prev, wp]);
    setSelectedWpId(wp.id);
    onLog('info', 'Scripter', `Refill waypoint "${wp.label}" adicionado.`);
  };

  const addHuntWaypoint = () => {
    const count = waypoints.filter((w) => w.type === 'hunt').length + 1;
    const wp: ScripterWaypoint = {
      id: makeId('wp'),
      type: 'hunt',
      label: count === 1 ? 'hunt' : `hunt_${count}`,
      enabled: true,
    };
    updateWaypoints((prev) => [...prev, wp]);
    setSelectedWpId(wp.id);
    onLog('info', 'Scripter', `Label hunt "${wp.label}" adicionada.`);
  };

  const addActionWaypoint = (kind: ScripterActionKind) => {
    const wp: ScripterWaypoint = {
      id: makeId('wp'),
      type: 'action',
      label: ACTION_META[kind].label,
      enabled: true,
      actionKind: kind,
      ...(kind === 'gather_resources'
        ? {
            gatherTargetAssetId: '',
            gatherTargetLabel: '',
            gatherTargetRegion: null,
            gatherSprites: [
              { id: makeId('gs'), label: 'Cheio', state: 'full', region: null },
              { id: makeId('gs'), label: 'Vazio', state: 'empty', region: null },
            ],
          }
        : {}),
      ...(kind === 'kill_mobs'
        ? {
            mobTargetEntityId: '',
            mobTargetLabel: '',
            mobTargetRegion: null,
            mobSearchRadius: 4,
            mobExplorableSqms: [],
            mobStopOnFullInv: true,
            mobStopOnNoFood: true,
            mobStopOnNoPotion: true,
            mobLootClicksMin: 2,
            mobLootClicksMax: 5,
          }
        : {}),
    };
    updateWaypoints((prev) => [...prev, wp]);
    setSelectedWpId(wp.id);
    setActionPickerOpen(false);
    if (kind === 'gather_resources') {
      setEditingWpId(wp.id);
      setEditingModalKind('gather');
    } else if (kind === 'kill_mobs') {
      setEditingWpId(wp.id);
      setEditingModalKind('kill');
    } else {
      onLog('info', 'Scripter', `Action "${ACTION_META[kind].label}" adicionada.`);
    }
  };

  const addCheckWaypoint = () => {
    const count = waypoints.filter((w) => w.type === 'check').length + 1;
    const wp: ScripterWaypoint = {
      id: makeId('wp'),
      type: 'check',
      label: `check_inv_${count}`,
      enabled: true,
      checkLoopLabel: huntLabels[0] ?? 'hunt',
      checkReturnLabel: returnLabels[0] ?? 'return',
    };
    updateWaypoints((prev) => [...prev, wp]);
    setSelectedWpId(wp.id);
    setEditingWpId(wp.id);
    setEditingModalKind('check');
  };

  const addReturnWaypoint = () => {
    const count = waypoints.filter((w) => w.type === 'return').length + 1;
    const wp: ScripterWaypoint = {
      id: makeId('wp'),
      type: 'return',
      label: count === 1 ? 'return' : `return_${count}`,
      enabled: true,
    };
    updateWaypoints((prev) => [...prev, wp]);
    setSelectedWpId(wp.id);
    onLog('info', 'Scripter', `Label return "${wp.label}" adicionada.`);
  };

  const moveWaypoint = (index: number, delta: -1 | 1) => {
    const target = index + delta;
    if (target < 0 || target >= waypoints.length) return;
    updateWaypoints((prev) => {
      const next = [...prev];
      const [item] = next.splice(index, 1);
      next.splice(target, 0, item);
      return next;
    });
  };

  const duplicateWaypoint = (index: number) => {
    const original = waypoints[index];
    if (!original) return;
    const copy: ScripterWaypoint = {
      ...cloneWaypoint(original),
      id: makeId('wp'),
      label: `${original.label}_copy`,
    };
    updateWaypoints((prev) => {
      const next = [...prev];
      next.splice(index + 1, 0, copy);
      return next;
    });
    setSelectedWpId(copy.id);
  };

  const removeWaypoint = (id: string) => {
    updateWaypoints((prev) => prev.filter((w) => w.id !== id));
    if (selectedWpId === id) setSelectedWpId(null);
    if (editingWpId === id) {
      setEditingWpId(null);
      setEditingModalKind(null);
    }
  };

  const openWaypointEditor = (wp: ScripterWaypoint) => {
    setSelectedWpId(wp.id);
    setEditingWpId(wp.id);
    if (wp.type === 'walk') setEditingModalKind('walk');
    else if (wp.type === 'use') {
      setNewBankX(mapperState.playerPos.x);
      setNewBankY(mapperState.playerPos.y);
      setNewBankZ(mapperState.playerPos.z);
      setEditingModalKind('use');
    } else if (wp.type === 'check') setEditingModalKind('check');
    else if (wp.type === 'action' && wp.actionKind === 'gather_resources')
      setEditingModalKind('gather');
    else if (wp.type === 'action' && wp.actionKind === 'kill_mobs')
      setEditingModalKind('kill');
    else setEditingModalKind('label');
  };

  const renderWaypointSummary = (wp: ScripterWaypoint) => {
    switch (wp.type) {
      case 'walk': {
        const c = wp.center ?? { x: 0, y: 0, z: 0 };
        const nSqms = wp.areaSqms?.length ?? 9;
        return (
          <span className="font-mono text-[11px] text-slate-600">
            Centro ({c.x}, {c.y}, {c.z}) · {nSqms} SQMs (3×3) · {wp.minClicks ?? 1}–{wp.maxClicks ?? 10} cliques · {wp.minDelayMs ?? 90}–{wp.maxDelayMs ?? 320}ms
          </span>
        );
      }
      case 'use': {
        const count = wp.bankTargets?.length ?? 0;
        return (
          <span className="font-mono text-[11px] text-slate-600">
            {count === 0
              ? 'Nenhum bank booth selecionado'
              : `${count} bank booth(s) cadastrado(s)`}
          </span>
        );
      }
      case 'deposit':
        return (
          <span
            className={`text-[11px] ${
              depositAllEl ? 'text-slate-600' : 'text-amber-700'
            }`}
          >
            {depositAllEl
              ? `Tecla/botão: ${depositAllEl.name}`
              : 'Configure bank deposit all key em Character Config'}
          </span>
        );
      case 'refill': {
        const loadoutSlots = healerConfig?.inventoryLoadout?.slots ?? [];
        const invTotal = invConfig?.numberOfInvSlots ?? 0;
        const filled = loadoutSlots.filter((s) => s.mode !== 'empty');
        const withBank = filled.filter((s) => s.bankPage > 0 && s.bankSlot > 0).length;
        const emptyCount = invTotal > 0 ? Math.max(0, invTotal - filled.length) : 0;
        return (
          <span className="text-[11px] text-slate-600">
            {filled.length > 0
              ? `Refill Inventario: ${filled.length} retirada(s) (${withBank}/${filled.length} c/ banco) · ${emptyCount} vazio(s)`
              : `Configure a seção inventario em Healer/Inv Config`}
          </span>
        );
      }
      case 'hunt':
        return (
          <span className="text-[11px] text-emerald-700">
            Label de retorno do loop de caça
          </span>
        );
      case 'return':
        return (
          <span className="text-[11px] text-rose-700">
            Label indicando retorno para a cidade
          </span>
        );
      case 'check':
        return (
          <span className="font-mono text-[11px] text-slate-600">
            Se livre → <strong className="text-emerald-700">{wp.checkLoopLabel || 'hunt'}</strong> · Se cheio → <strong className="text-rose-700">{wp.checkReturnLabel || 'return'}</strong>
          </span>
        );
      case 'action': {
        if (wp.actionKind === 'gather_resources') {
          const sprites = wp.gatherSprites?.length ?? 0;
          const captured = wp.gatherSprites?.filter((s) => Boolean(s.region)).length ?? 0;
          return (
            <span className="text-[11px] text-slate-600">
              Alvo: {wp.gatherTargetLabel || 'Não definido'} · Sprites: {captured}/{sprites} capturada(s)
            </span>
          );
        }
        if (wp.actionKind === 'kill_mobs') {
          const radius = wp.mobSearchRadius ?? 4;
          const sqms = wp.mobExplorableSqms?.length ?? 0;
          const stops: string[] = [];
          if (wp.mobStopOnFullInv) stops.push('inv cheio');
          if (wp.mobStopOnNoFood) stops.push('sem food');
          if (wp.mobStopOnNoPotion) stops.push('sem pot');
          return (
            <span className="text-[11px] text-slate-600">
              Alvo: {wp.mobTargetLabel || 'Qualquer criatura'} · Raio: {radius} SQMs ({sqms} marcado(s)){stops.length > 0 ? ` · Sai se: ${stops.join(', ')}` : ''}
            </span>
          );
        }
        if (wp.actionKind === 'prayer_on' || wp.actionKind === 'prayer_off') {
          const pSlots = healerConfig?.prayer?.prayerSlotIndices.length ?? 0;
          return (
            <span className="text-[11px] text-slate-600">
              {pSlots} slot(s) de prayer · key: {openPrayerKeyEl?.name || '—'} · inv: {inventoryKeyEl?.name || '—'}
            </span>
          );
        }
        if (wp.actionKind === 'food_on' || wp.actionKind === 'food_off') {
          const foodSlots = healerConfig?.healing.foodSlotIndices.length ?? 0;
          return (
            <span className="text-[11px] text-slate-600">
              Controle automático de comida ({foodSlots} slot(s) em Healer/Inv)
            </span>
          );
        }
        if (wp.actionKind === 'potion_on' || wp.actionKind === 'potion_off') {
          const potCount = healerConfig?.potions.entries.length ?? 0;
          return (
            <span className="text-[11px] text-slate-600">
              Controle automático de poções ({potCount} configurada(s) em Healer/Inv)
            </span>
          );
        }
        return null;
      }
      default:
        return null;
    }
  };

  // Helper to toggle explorable SQM inside kill mobs modal
  const toggleExplorableSqm = (wp: ScripterWaypoint, coord: ScripterCoordXYZ) => {
    const current = wp.mobExplorableSqms ?? [];
    const k = coordKey(coord);
    const exists = current.some((c) => coordKey(c) === k);
    const next = exists
      ? current.filter((c) => coordKey(c) !== k)
      : [...current, coord];
    patchWaypoint(wp.id, { mobExplorableSqms: next });
  };

  const renderKillMobGrid = (wp: ScripterWaypoint) => {
    const radius = Math.max(1, Math.min(7, wp.mobSearchRadius ?? 4));
    const center = mapperState.playerPos;
    const selectedSet = new Set((wp.mobExplorableSqms ?? []).map(coordKey));
    const size = radius * 2 + 1;

    return (
      <div className="space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-600">
          <span>
            Clique nos SQMs exploráveis ao redor de{' '}
            <span className="font-mono font-semibold text-slate-800">
              ({center.x}, {center.y}, {center.z})
            </span>
          </span>
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => {
                const all: ScripterCoordXYZ[] = [];
                for (let dy = -radius; dy <= radius; dy += 1) {
                  for (let dx = -radius; dx <= radius; dx += 1) {
                    all.push({ x: center.x + dx, y: center.y + dy, z: center.z });
                  }
                }
                patchWaypoint(wp.id, { mobExplorableSqms: all });
              }}
              className="font-medium text-teal-700 hover:underline"
            >
              Marcar todos
            </button>
            <button
              type="button"
              onClick={() => patchWaypoint(wp.id, { mobExplorableSqms: [] })}
              className="font-medium text-slate-500 hover:text-red-700 hover:underline"
            >
              Limpar
            </button>
          </div>
        </div>
        <div className="overflow-x-auto rounded-md border border-slate-200 bg-slate-50 p-2">
          <div
            className="mx-auto grid gap-1"
            style={{
              gridTemplateColumns: `repeat(${size}, minmax(26px, 32px))`,
              width: 'fit-content',
            }}
          >
            {Array.from({ length: size * size }, (_, idx) => {
              const dx = (idx % size) - radius;
              const dy = Math.floor(idx / size) - radius;
              const c: ScripterCoordXYZ = {
                x: center.x + dx,
                y: center.y + dy,
                z: center.z,
              };
              const isCenter = dx === 0 && dy === 0;
              const marked = selectedSet.has(coordKey(c));
              return (
                <button
                  key={coordKey(c)}
                  type="button"
                  onClick={() => toggleExplorableSqm(wp, c)}
                  title={`SQM (${c.x}, ${c.y}, ${c.z})`}
                  className={`flex h-7 items-center justify-center rounded border font-mono text-[9px] font-semibold transition-colors ${
                    isCenter
                      ? 'border-slate-900 bg-slate-900 text-white'
                      : marked
                      ? 'border-red-600 bg-red-100 text-red-900'
                      : 'border-slate-200 bg-white text-slate-400 hover:border-slate-400 hover:text-slate-700'
                  }`}
                >
                  {isCenter ? 'P' : marked ? '✓' : '·'}
                </button>
              );
            })}
          </div>
        </div>
      </div>
    );
  };

  return (
    <div className="space-y-6">
      {/* Character Slot Sub-Tabs + Controls */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-slate-200 bg-white p-3 shadow-xs">
        <div className="flex flex-wrap items-center gap-1.5">
          {Array.from({ length: 5 }, (_, idx) => {
            const slot = config.slots[idx];
            const isActive = activeSlotIdx === idx;
            const wpCount = config.scripterConfigs[idx]?.waypoints.length ?? 0;
            return (
              <button
                key={idx}
                type="button"
                onClick={() => setActiveSlotIdx(idx)}
                className={`inline-flex h-8 items-center gap-1.5 rounded-md border px-3 text-xs font-semibold transition-colors ${
                  isActive
                    ? 'border-teal-700 bg-teal-700 text-white'
                    : 'border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100'
                }`}
              >
                <span>{slot?.characterName?.trim() || `Personagem ${idx + 1}`}</span>
                <span
                  className={`rounded px-1.5 py-0.5 font-mono text-[10px] ${
                    isActive ? 'bg-white/20 text-white' : 'bg-slate-200 text-slate-600'
                  }`}
                >
                  {wpCount}
                </span>
              </button>
            );
          })}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => {
              setPresetName(`Script P${activeSlotIdx + 1}`);
              setPresetModal('save');
              requestAnimationFrame(() => {
                presetInputRef.current?.focus();
                presetInputRef.current?.select();
              });
            }}
            className="inline-flex h-8 items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 text-xs font-semibold text-slate-800 hover:bg-slate-50"
          >
            <Save className="h-3.5 w-3.5" />
            save script
          </button>
          <button
            type="button"
            onClick={() => setPresetModal('load')}
            className="inline-flex h-8 items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 text-xs font-semibold text-slate-800 hover:bg-slate-50"
          >
            <FolderOpen className="h-3.5 w-3.5" />
            load script
          </button>
          <button
            type="button"
            onClick={handleToggleStartStop}
            className={`inline-flex h-8 items-center gap-1.5 rounded-md px-4 text-xs font-semibold text-white transition-colors ${
              running
                ? 'bg-slate-900 hover:bg-slate-800'
                : 'bg-teal-700 hover:bg-teal-800'
            }`}
          >
            {running ? (
              <>
                <Square className="h-3.5 w-3.5" />
                stop
              </>
            ) : (
              <>
                <Play className="h-3.5 w-3.5" />
                start
              </>
            )}
          </button>
        </div>
      </div>

      {/* Global hotkey pause banner when active */}
      {botPaused && (
        <div className="flex items-center gap-2 rounded-md border border-amber-300 bg-amber-50 px-4 py-2.5 text-xs font-medium text-amber-900">
          <Pause className="h-4 w-4 shrink-0 text-amber-700" />
          Automação pausada pela hotkey global configurada em <strong>General Configs</strong> ({config.pausePlayHotkey || 'sem tecla definida'}). Pressione a hotkey para retomar.
        </div>
      )}

      {/* Main Split Workspace: Left Prompt/Queue Box + Right Waypoint Buttons */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-[1fr_290px]">
        {/* Left: Prompt box listing all configured waypoints */}
        <section className="flex min-h-[520px] flex-col rounded-lg border border-slate-200 bg-white shadow-xs">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 px-4 py-3">
            <div className="flex items-center gap-2">
              <h2 className="text-sm font-bold text-slate-900">
                Script Prompt ({waypoints.length} waypoint{waypoints.length === 1 ? '' : 's'})
              </h2>
              {running && (
                <span
                  className={`inline-flex items-center gap-1 rounded border px-2 py-0.5 font-mono text-[10px] font-semibold ${
                    botPaused
                      ? 'border-amber-300 bg-amber-50 text-amber-800'
                      : 'border-emerald-300 bg-emerald-50 text-emerald-800'
                  }`}
                >
                  {botPaused ? 'PAUSADO' : 'EXECUTANDO'}
                </span>
              )}
            </div>
            <div className="flex items-center gap-3 text-[11px] text-slate-500">
              <span className="font-mono">
                Player XYZ: ({mapperState.playerPos.x}, {mapperState.playerPos.y}, {mapperState.playerPos.z})
              </span>
              {waypoints.length > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    updateWaypoints(() => []);
                    setRunning(false);
                    setActiveStepIdx(null);
                    setSelectedWpId(null);
                  }}
                  className="font-medium text-slate-500 hover:text-red-700 hover:underline"
                >
                  Limpar script
                </button>
              )}
            </div>
          </div>

          <div className="flex-1 overflow-y-auto p-3">
            {waypoints.length === 0 ? (
              <div className="flex h-full min-h-[380px] flex-col items-center justify-center rounded-md border border-dashed border-slate-300 bg-slate-50/70 px-6 text-center">
                <p className="text-sm font-semibold text-slate-700">
                  Nenhum waypoint adicionado nesta script ainda.
                </p>
                <p className="mt-1 max-w-md text-xs text-slate-500">
                  Use os botões à direita para montar a sequência de caminhada, banco, depósito, refill, labels de hunt/return, checks e actions.
                </p>
              </div>
            ) : (
              <div className="space-y-2">
                {waypoints.map((wp, idx) => {
                  const typeMeta = WAYPOINT_TYPE_META[wp.type];
                  const isRunningHere = running && activeStepIdx === idx;
                  const isSelected = selectedWpId === wp.id;

                  return (
                    <div
                      key={wp.id}
                      onClick={() => setSelectedWpId(wp.id)}
                      className={`group flex flex-wrap items-start justify-between gap-3 rounded-md border px-3 py-2.5 transition-colors ${
                        isRunningHere
                          ? 'border-teal-600 bg-teal-50/80 ring-1 ring-teal-500'
                          : isSelected
                          ? 'border-slate-400 bg-slate-50'
                          : wp.enabled
                          ? 'border-slate-200 bg-white hover:border-slate-300'
                          : 'border-slate-200 bg-slate-100/70 opacity-65'
                      }`}
                    >
                      <div className="flex min-w-0 flex-1 items-start gap-2.5">
                        <input
                          type="checkbox"
                          checked={wp.enabled}
                          onChange={(e) => {
                            e.stopPropagation();
                            patchWaypoint(wp.id, { enabled: e.target.checked });
                          }}
                          className="mt-1 h-3.5 w-3.5 shrink-0 accent-teal-700"
                          title="Ativar / desativar waypoint"
                        />
                        <div className="min-w-0 flex-1 space-y-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="font-mono text-[10px] font-semibold text-slate-400">
                              #{idx + 1}
                            </span>
                            <span
                              className={`rounded border px-1.5 py-0.5 font-mono text-[10px] font-bold ${typeMeta.badgeClass}`}
                            >
                              {typeMeta.label}
                            </span>
                            {wp.type === 'action' && wp.actionKind && (
                              <span
                                className={`rounded border px-1.5 py-0.5 font-mono text-[10px] font-semibold ${ACTION_META[wp.actionKind].badgeClass}`}
                              >
                                {ACTION_META[wp.actionKind].short}
                              </span>
                            )}
                            <span className="truncate text-xs font-semibold text-slate-900">
                              {wp.label}
                            </span>
                          </div>
                          <div>{renderWaypointSummary(wp)}</div>
                        </div>
                      </div>

                      <div
                        className="flex shrink-0 items-center gap-1"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <button
                          type="button"
                          onClick={() => openWaypointEditor(wp)}
                          title="Configurar waypoint"
                          className="rounded border border-slate-200 bg-white p-1.5 text-slate-600 hover:bg-slate-100 hover:text-slate-900"
                        >
                          <Settings2 className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          disabled={idx === 0}
                          onClick={() => moveWaypoint(idx, -1)}
                          title="Mover para cima"
                          className="rounded border border-slate-200 bg-white p-1.5 text-slate-600 hover:bg-slate-100 disabled:opacity-35"
                        >
                          <ArrowUp className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          disabled={idx === waypoints.length - 1}
                          onClick={() => moveWaypoint(idx, 1)}
                          title="Mover para baixo"
                          className="rounded border border-slate-200 bg-white p-1.5 text-slate-600 hover:bg-slate-100 disabled:opacity-35"
                        >
                          <ArrowDown className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => duplicateWaypoint(idx)}
                          title="Duplicar"
                          className="rounded border border-slate-200 bg-white p-1.5 text-slate-600 hover:bg-slate-100"
                        >
                          <Copy className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => removeWaypoint(wp.id)}
                          title="Remover"
                          className="rounded border border-slate-200 bg-white p-1.5 text-slate-500 hover:border-red-200 hover:bg-red-50 hover:text-red-700"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </section>

        {/* Right: Waypoint Action Palette */}
        <aside className="space-y-2.5 rounded-lg border border-slate-200 bg-white p-4 shadow-xs">
          <h3 className="mb-3 text-xs font-bold uppercase tracking-wider text-slate-500">
            Waypoints
          </h3>

          <button
            type="button"
            onClick={addWalkWaypoint}
            className="flex w-full items-center gap-2.5 rounded-md border border-sky-200 bg-sky-50 px-3 py-2.5 text-left text-xs font-semibold text-sky-900 transition-colors hover:bg-sky-100"
          >
            <Footprints className="h-4 w-4 shrink-0 text-sky-700" />
            <div>
              <div>add walk waypoint</div>
              <div className="text-[10px] font-normal text-sky-700/90">
                SQM atual + 8 ao redor (3×3)
              </div>
            </div>
          </button>

          <button
            type="button"
            onClick={addUseWaypoint}
            className="flex w-full items-center gap-2.5 rounded-md border border-amber-200 bg-amber-50 px-3 py-2.5 text-left text-xs font-semibold text-amber-900 transition-colors hover:bg-amber-100"
          >
            <Landmark className="h-4 w-4 shrink-0 text-amber-700" />
            <div>
              <div>use waypoint</div>
              <div className="text-[10px] font-normal text-amber-700/90">
                Lista de bank booths disponíveis
              </div>
            </div>
          </button>

          <button
            type="button"
            onClick={addDepositWaypoint}
            className="flex w-full items-center gap-2.5 rounded-md border border-orange-200 bg-orange-50 px-3 py-2.5 text-left text-xs font-semibold text-orange-900 transition-colors hover:bg-orange-100"
          >
            <PackageOpen className="h-4 w-4 shrink-0 text-orange-700" />
            <div>
              <div>deposit waypoint</div>
              <div className="text-[10px] font-normal text-orange-700/90">
                Usa bank deposit all key
              </div>
            </div>
          </button>

          <button
            type="button"
            onClick={addRefillWaypoint}
            className="flex w-full items-center gap-2.5 rounded-md border border-violet-200 bg-violet-50 px-3 py-2.5 text-left text-xs font-semibold text-violet-900 transition-colors hover:bg-violet-100"
          >
            <RefreshCw className="h-4 w-4 shrink-0 text-violet-700" />
            <div>
              <div>refill waypoint</div>
              <div className="text-[10px] font-normal text-violet-700/90">
                Itens de Healer/Inv Config
              </div>
            </div>
          </button>

          <button
            type="button"
            onClick={addHuntWaypoint}
            className="flex w-full items-center gap-2.5 rounded-md border border-emerald-200 bg-emerald-50 px-3 py-2.5 text-left text-xs font-semibold text-emerald-900 transition-colors hover:bg-emerald-100"
          >
            <Flag className="h-4 w-4 shrink-0 text-emerald-700" />
            <div>
              <div>hunt waypoint</div>
              <div className="text-[10px] font-normal text-emerald-700/90">
                Label de loop da área de caça
              </div>
            </div>
          </button>

          <button
            type="button"
            onClick={() => setActionPickerOpen(true)}
            className="flex w-full items-center gap-2.5 rounded-md border border-indigo-200 bg-indigo-50 px-3 py-2.5 text-left text-xs font-semibold text-indigo-900 transition-colors hover:bg-indigo-100"
          >
            <Zap className="h-4 w-4 shrink-0 text-indigo-700" />
            <div>
              <div>action waypoint</div>
              <div className="text-[10px] font-normal text-indigo-700/90">
                Prayer, food, potion, gather, mobs
              </div>
            </div>
          </button>

          <button
            type="button"
            onClick={addCheckWaypoint}
            className="flex w-full items-center gap-2.5 rounded-md border border-teal-200 bg-teal-50 px-3 py-2.5 text-left text-xs font-semibold text-teal-900 transition-colors hover:bg-teal-100"
          >
            <GitBranch className="h-4 w-4 shrink-0 text-teal-700" />
            <div>
              <div>check waypoint</div>
              <div className="text-[10px] font-normal text-teal-700/90">
                Checa inventário (hunt / return)
              </div>
            </div>
          </button>

          <button
            type="button"
            onClick={addReturnWaypoint}
            className="flex w-full items-center gap-2.5 rounded-md border border-rose-200 bg-rose-50 px-3 py-2.5 text-left text-xs font-semibold text-rose-900 transition-colors hover:bg-rose-100"
          >
            <CornerUpLeft className="h-4 w-4 shrink-0 text-rose-700" />
            <div>
              <div>return waypoint</div>
              <div className="text-[10px] font-normal text-rose-700/90">
                Label de retorno à cidade
              </div>
            </div>
          </button>

          <div className="mt-4 space-y-1.5 border-t border-slate-100 pt-3 text-[11px] text-slate-600">
            <div className="flex items-center gap-1.5">
              {depositAllEl ? (
                <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" />
              ) : (
                <AlertCircle className="h-3.5 w-3.5 text-amber-600" />
              )}
              <span className="truncate">
                Deposit key: <strong>{depositAllEl?.name || 'não definida'}</strong>
              </span>
            </div>
            <div className="flex items-center gap-1.5">
              {openPrayerKeyEl ? (
                <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" />
              ) : (
                <AlertCircle className="h-3.5 w-3.5 text-amber-600" />
              )}
              <span className="truncate">
                Prayer key: <strong>{openPrayerKeyEl?.name || 'não definida'}</strong>
              </span>
            </div>
            <div className="flex items-center gap-1.5">
              {inventoryKeyEl ? (
                <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" />
              ) : (
                <AlertCircle className="h-3.5 w-3.5 text-amber-600" />
              )}
              <span className="truncate">
                Inventory key: <strong>{inventoryKeyEl?.name || 'não definida'}</strong>
              </span>
            </div>
          </div>
        </aside>
      </div>

      {/* Action Picker Modal */}
      {actionPickerOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-[2px]"
          role="dialog"
          aria-modal="true"
          onClick={(e) => {
            if (e.target === e.currentTarget) setActionPickerOpen(false);
          }}
        >
          <div className="w-full max-w-md rounded-lg border border-slate-200 bg-white shadow-xl">
            <div className="flex items-center justify-between border-b border-slate-200 px-5 py-3.5">
              <h3 className="text-sm font-semibold text-slate-900">
                Selecionar action waypoint
              </h3>
              <button
                type="button"
                onClick={() => setActionPickerOpen(false)}
                className="rounded p-1 text-slate-500 hover:bg-slate-100"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="grid grid-cols-2 gap-2.5 p-5">
              {(Object.keys(ACTION_META) as ScripterActionKind[]).map((kind) => (
                <button
                  key={kind}
                  type="button"
                  onClick={() => addActionWaypoint(kind)}
                  className="flex items-center gap-2 rounded-md border border-slate-200 bg-slate-50 px-3 py-2.5 text-left text-xs font-semibold text-slate-800 hover:border-teal-600 hover:bg-teal-50 hover:text-teal-900"
                >
                  {kind === 'gather_resources' ? (
                    <Pickaxe className="h-4 w-4 shrink-0 text-emerald-700" />
                  ) : kind === 'kill_mobs' ? (
                    <Swords className="h-4 w-4 shrink-0 text-red-700" />
                  ) : (
                    <Zap className="h-4 w-4 shrink-0 text-indigo-700" />
                  )}
                  <span>{ACTION_META[kind].label}</span>
                </button>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Save / Load Script Preset Modal */}
      {presetModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-[2px]"
          role="dialog"
          aria-modal="true"
          onClick={(e) => {
            if (e.target === e.currentTarget) setPresetModal(null);
          }}
        >
          <div className="w-full max-w-md rounded-lg border border-slate-200 bg-white shadow-xl">
            <div className="flex items-center justify-between border-b border-slate-200 px-5 py-3.5">
              <h3 className="text-sm font-semibold text-slate-900">
                {presetModal === 'save' ? 'save script' : 'load script'}
              </h3>
              <button
                type="button"
                onClick={() => setPresetModal(null)}
                className="rounded p-1 text-slate-500 hover:bg-slate-100"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="p-5">
              {presetModal === 'save' ? (
                <div className="space-y-3">
                  <input
                    ref={presetInputRef}
                    type="text"
                    value={presetName}
                    onChange={(e) => setPresetName(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' && presetName.trim()) {
                        onSaveScriptPreset(presetName.trim(), {
                          waypoints: waypoints.map(cloneWaypoint),
                        });
                        setPresetModal(null);
                      }
                    }}
                    placeholder="Nome da script"
                    className="h-9 w-full rounded-md border border-slate-300 px-3 text-xs focus:border-teal-700 focus:outline-none"
                  />
                  <div className="flex justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => setPresetModal(null)}
                      className="rounded-md px-3 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-100"
                    >
                      Cancelar
                    </button>
                    <button
                      type="button"
                      disabled={!presetName.trim()}
                      onClick={() => {
                        onSaveScriptPreset(presetName.trim(), {
                          waypoints: waypoints.map(cloneWaypoint),
                        });
                        setPresetModal(null);
                      }}
                      className="rounded-md bg-teal-700 px-4 py-1.5 text-xs font-semibold text-white hover:bg-teal-800 disabled:opacity-45"
                    >
                      Salvar
                    </button>
                  </div>
                </div>
              ) : config.scriptPresets.length === 0 ? (
                <p className="py-4 text-center text-xs text-slate-500">
                  Nenhuma script salva ainda.
                </p>
              ) : (
                <div className="max-h-72 space-y-2 overflow-y-auto">
                  {config.scriptPresets.map((preset: SavedScriptPreset) => (
                    <div
                      key={preset.id}
                      className="flex items-center justify-between gap-2 rounded-md border border-slate-200 px-3 py-2 text-xs"
                    >
                      <div>
                        <div className="font-semibold text-slate-900">{preset.name}</div>
                        <div className="font-mono text-[10px] text-slate-500">
                          {preset.data.waypoints.length} waypoint(s) · {preset.savedAt}
                        </div>
                      </div>
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => {
                            onUpdateSlotScript(activeSlotIdx, {
                              waypoints: preset.data.waypoints.map(cloneWaypoint),
                            });
                            setRunning(false);
                            setActiveStepIdx(null);
                            setPresetModal(null);
                            onLog('success', 'Scripter', `Script "${preset.name}" carregada.`);
                          }}
                          className="rounded bg-teal-700 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-teal-800"
                        >
                          Carregar
                        </button>
                        <button
                          type="button"
                          onClick={() => onDeleteScriptPreset(preset.id)}
                          className="rounded p-1 text-slate-400 hover:bg-red-50 hover:text-red-700"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Walk Waypoint Editor Modal */}
      {editingWp && editingModalKind === 'walk' && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-[2px]"
          role="dialog"
          aria-modal="true"
          onClick={(e) => {
            if (e.target === e.currentTarget) setEditingModalKind(null);
          }}
        >
          <div className="w-full max-w-lg rounded-lg border border-slate-200 bg-white shadow-xl">
            <div className="flex items-center justify-between border-b border-slate-200 px-5 py-3.5">
              <h3 className="text-sm font-semibold text-slate-900">
                Configurar walk waypoint
              </h3>
              <button
                type="button"
                onClick={() => setEditingModalKind(null)}
                className="rounded p-1 text-slate-500 hover:bg-slate-100"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="space-y-4 p-5 text-xs">
              <div>
                <label className="mb-1 block font-semibold text-slate-700">Nome / Label</label>
                <input
                  type="text"
                  value={editingWp.label}
                  onChange={(e) => patchWaypoint(editingWp.id, { label: e.target.value })}
                  className="h-9 w-full rounded-md border border-slate-300 px-3 focus:border-teal-700 focus:outline-none"
                />
              </div>

              <div>
                <div className="mb-1 flex items-center justify-between">
                  <span className="font-semibold text-slate-700">Centro (XYZ)</span>
                  <button
                    type="button"
                    onClick={() => {
                      const c = { ...mapperState.playerPos };
                      patchWaypoint(editingWp.id, {
                        center: { x: c.x, y: c.y, z: c.z },
                        areaSqms: build3x3Area({ x: c.x, y: c.y, z: c.z }),
                      });
                    }}
                    className="font-medium text-teal-700 hover:underline"
                  >
                    Usar posição atual do Mapper
                  </button>
                </div>
                <div className="grid grid-cols-3 gap-2">
                  {(['x', 'y', 'z'] as const).map((axis) => (
                    <label key={axis} className="space-y-1">
                      <span className="font-mono text-[10px] uppercase text-slate-500">{axis}</span>
                      <input
                        type="number"
                        value={editingWp.center?.[axis] ?? 0}
                        onChange={(e) => {
                          const nextCenter: ScripterCoordXYZ = {
                            x: editingWp.center?.x ?? 0,
                            y: editingWp.center?.y ?? 0,
                            z: editingWp.center?.z ?? 0,
                            [axis]: Number(e.target.value) || 0,
                          };
                          patchWaypoint(editingWp.id, {
                            center: nextCenter,
                            areaSqms: build3x3Area(nextCenter),
                          });
                        }}
                        className="h-8 w-full rounded border border-slate-300 px-2 font-mono text-xs"
                      />
                    </label>
                  ))}
                </div>
              </div>

              {/* 3x3 SQM preview */}
              <div className="rounded-md border border-slate-200 bg-slate-50 p-3">
                <div className="mb-2 text-[11px] font-semibold text-slate-600">
                  Área 3×3 (SQM central + 8 ao redor)
                </div>
                <div className="mx-auto grid w-fit grid-cols-3 gap-1.5">
                  {(editingWp.areaSqms ?? []).map((c, idx) => (
                    <div
                      key={coordKey(c)}
                      className={`rounded border px-2 py-1.5 text-center font-mono text-[10px] ${
                        idx === 4
                          ? 'border-sky-700 bg-sky-100 font-bold text-sky-950'
                          : 'border-slate-300 bg-white text-slate-600'
                      }`}
                    >
                      {c.x},{c.y}
                    </div>
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <label className="space-y-1">
                  <span className="font-semibold text-slate-700">Cliques mín.</span>
                  <input
                    type="number"
                    min={1}
                    max={10}
                    value={editingWp.minClicks ?? 1}
                    onChange={(e) =>
                      patchWaypoint(editingWp.id, {
                        minClicks: Math.max(1, Math.min(10, Number(e.target.value) || 1)),
                      })
                    }
                    className="h-8 w-full rounded border border-slate-300 px-2 font-mono"
                  />
                </label>
                <label className="space-y-1">
                  <span className="font-semibold text-slate-700">Cliques máx.</span>
                  <input
                    type="number"
                    min={1}
                    max={10}
                    value={editingWp.maxClicks ?? 10}
                    onChange={(e) =>
                      patchWaypoint(editingWp.id, {
                        maxClicks: Math.max(1, Math.min(10, Number(e.target.value) || 1)),
                      })
                    }
                    className="h-8 w-full rounded border border-slate-300 px-2 font-mono"
                  />
                </label>
                <label className="space-y-1">
                  <span className="font-semibold text-slate-700">Intervalo mín. (ms)</span>
                  <input
                    type="number"
                    min={20}
                    max={5000}
                    value={editingWp.minDelayMs ?? 90}
                    onChange={(e) =>
                      patchWaypoint(editingWp.id, {
                        minDelayMs: Math.max(20, Math.min(5000, Number(e.target.value) || 20)),
                      })
                    }
                    className="h-8 w-full rounded border border-slate-300 px-2 font-mono"
                  />
                </label>
                <label className="space-y-1">
                  <span className="font-semibold text-slate-700">Intervalo máx. (ms)</span>
                  <input
                    type="number"
                    min={20}
                    max={5000}
                    value={editingWp.maxDelayMs ?? 320}
                    onChange={(e) =>
                      patchWaypoint(editingWp.id, {
                        maxDelayMs: Math.max(20, Math.min(5000, Number(e.target.value) || 20)),
                      })
                    }
                    className="h-8 w-full rounded border border-slate-300 px-2 font-mono"
                  />
                </label>
              </div>

              <div className="flex justify-end pt-2">
                <button
                  type="button"
                  onClick={() => setEditingModalKind(null)}
                  className="rounded-md bg-teal-700 px-4 py-1.5 text-xs font-semibold text-white hover:bg-teal-800"
                >
                  Concluir
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Use Waypoint (Bank Booths) Modal */}
      {editingWp && editingModalKind === 'use' && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-[2px]"
          role="dialog"
          aria-modal="true"
          onClick={(e) => {
            if (e.target === e.currentTarget) setEditingModalKind(null);
          }}
        >
          <div className="w-full max-w-xl rounded-lg border border-slate-200 bg-white shadow-xl">
            <div className="flex items-center justify-between border-b border-slate-200 px-5 py-3.5">
              <h3 className="text-sm font-semibold text-slate-900">
                Configurar use waypoint (bank booths)
              </h3>
              <button
                type="button"
                onClick={() => setEditingModalKind(null)}
                className="rounded p-1 text-slate-500 hover:bg-slate-100"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="max-h-[75vh] space-y-4 overflow-y-auto p-5 text-xs">
              <div>
                <label className="mb-1 block font-semibold text-slate-700">Nome / Label</label>
                <input
                  type="text"
                  value={editingWp.label}
                  onChange={(e) => patchWaypoint(editingWp.id, { label: e.target.value })}
                  className="h-9 w-full rounded-md border border-slate-300 px-3 focus:border-teal-700 focus:outline-none"
                />
              </div>

              {/* Add from Mapper assets */}
              {bankAssetSuggestions.length > 0 && (
                <div className="space-y-1.5">
                  <span className="font-semibold text-slate-700">
                    Adicionar a partir dos assets do Mapper
                  </span>
                  <div className="flex max-h-32 flex-wrap gap-1.5 overflow-y-auto rounded-md border border-slate-200 bg-slate-50 p-2">
                    {bankAssetSuggestions.map((asset) => (
                      <button
                        key={asset.id}
                        type="button"
                        onClick={() => {
                          const target: ScripterBankTarget = {
                            id: makeId('bank'),
                            label: `${asset.shortId} · ${asset.label}`,
                            assetId: asset.id,
                            x: asset.sqmX,
                            y: asset.sqmY,
                            z: asset.z,
                            region: null,
                          };
                          patchWaypoint(editingWp.id, {
                            bankTargets: [...(editingWp.bankTargets ?? []), target],
                          });
                        }}
                        className="inline-flex items-center gap-1 rounded border border-slate-300 bg-white px-2 py-1 text-[11px] font-medium text-slate-800 hover:border-amber-500 hover:bg-amber-50"
                      >
                        <Plus className="h-3 w-3" />
                        <span className="font-mono font-bold">{asset.shortId}</span>
                        {asset.label}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {/* Add manually or capture region */}
              <div className="space-y-2 rounded-md border border-slate-200 bg-slate-50 p-3">
                <div className="font-semibold text-slate-700">Adicionar booth manualmente</div>
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-[1fr_64px_64px_56px]">
                  <input
                    type="text"
                    placeholder="Nome (ex: Bank Booth 1)"
                    value={newBankLabel}
                    onChange={(e) => setNewBankLabel(e.target.value)}
                    className="h-8 rounded border border-slate-300 bg-white px-2"
                  />
                  <input
                    type="number"
                    value={newBankX}
                    onChange={(e) => setNewBankX(Number(e.target.value) || 0)}
                    className="h-8 rounded border border-slate-300 bg-white px-2 font-mono"
                    title="X"
                  />
                  <input
                    type="number"
                    value={newBankY}
                    onChange={(e) => setNewBankY(Number(e.target.value) || 0)}
                    className="h-8 rounded border border-slate-300 bg-white px-2 font-mono"
                    title="Y"
                  />
                  <input
                    type="number"
                    value={newBankZ}
                    onChange={(e) => setNewBankZ(Number(e.target.value) || 0)}
                    className="h-8 rounded border border-slate-300 bg-white px-2 font-mono"
                    title="Z"
                  />
                </div>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      const count = (editingWp.bankTargets?.length ?? 0) + 1;
                      const target: ScripterBankTarget = {
                        id: makeId('bank'),
                        label: newBankLabel.trim() || `Bank Booth #${count}`,
                        assetId: '',
                        x: newBankX,
                        y: newBankY,
                        z: newBankZ,
                        region: null,
                      };
                      patchWaypoint(editingWp.id, {
                        bankTargets: [...(editingWp.bankTargets ?? []), target],
                      });
                      setNewBankLabel('');
                    }}
                    className="inline-flex h-8 items-center gap-1 rounded bg-amber-600 px-3 text-[11px] font-semibold text-white hover:bg-amber-700"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    Adicionar booth
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      const count = (editingWp.bankTargets?.length ?? 0) + 1;
                      setCaptureTarget({
                        label: `Bank Booth #${count}`,
                        existing: null,
                        onSave: (region) => {
                          const target: ScripterBankTarget = {
                            id: makeId('bank'),
                            label: newBankLabel.trim() || `Bank Booth #${count}`,
                            assetId: '',
                            x: newBankX,
                            y: newBankY,
                            z: newBankZ,
                            region,
                          };
                          patchWaypoint(editingWp.id, {
                            bankTargets: [...(editingWp.bankTargets ?? []), target],
                          });
                          setNewBankLabel('');
                        },
                      });
                    }}
                    className="inline-flex h-8 items-center gap-1 rounded border border-slate-300 bg-white px-3 text-[11px] font-semibold text-slate-800 hover:bg-slate-100"
                  >
                    <Crosshair className="h-3.5 w-3.5" />
                    Capturar região
                  </button>
                </div>
              </div>

              {/* Stored list */}
              <div className="space-y-1.5">
                <span className="font-semibold text-slate-700">
                  Booths armazenados ({editingWp.bankTargets?.length ?? 0})
                </span>
                {(editingWp.bankTargets?.length ?? 0) === 0 ? (
                  <p className="rounded-md border border-dashed border-slate-300 py-4 text-center text-[11px] text-slate-500">
                    Nenhum bank booth adicionado ainda.
                  </p>
                ) : (
                  <div className="space-y-1.5">
                    {(editingWp.bankTargets ?? []).map((b) => (
                      <div
                        key={b.id}
                        className="flex items-center justify-between gap-2 rounded border border-slate-200 bg-white px-2.5 py-2"
                      >
                        <div className="flex items-center gap-2">
                          {b.region?.thumbnailDataUrl ? (
                            <img
                              src={b.region.thumbnailDataUrl}
                              alt={b.label}
                              className="h-8 w-8 rounded border border-slate-200 object-cover"
                            />
                          ) : (
                            <div className="flex h-8 w-8 items-center justify-center rounded border border-slate-200 bg-slate-100">
                              <Landmark className="h-3.5 w-3.5 text-slate-500" />
                            </div>
                          )}
                          <div>
                            <div className="font-semibold text-slate-900">{b.label}</div>
                            <div className="font-mono text-[10px] text-slate-500">
                              XYZ: ({b.x}, {b.y}, {b.z})
                            </div>
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() =>
                            patchWaypoint(editingWp.id, {
                              bankTargets: (editingWp.bankTargets ?? []).filter(
                                (item) => item.id !== b.id
                              ),
                            })
                          }
                          className="rounded p-1 text-slate-400 hover:bg-red-50 hover:text-red-700"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div className="flex justify-end pt-2">
                <button
                  type="button"
                  onClick={() => setEditingModalKind(null)}
                  className="rounded-md bg-teal-700 px-4 py-1.5 text-xs font-semibold text-white hover:bg-teal-800"
                >
                  Concluir
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Gather Resources Floating Modal (1..5 comparison sprites) */}
      {editingWp && editingModalKind === 'gather' && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-[2px]"
          role="dialog"
          aria-modal="true"
          onClick={(e) => {
            if (e.target === e.currentTarget) setEditingModalKind(null);
          }}
        >
          <div className="w-full max-w-xl rounded-lg border border-slate-200 bg-white shadow-xl">
            <div className="flex items-center justify-between border-b border-slate-200 px-5 py-3.5">
              <h3 className="text-sm font-semibold text-slate-900">
                Configurar gather resources (1–5 sprites)
              </h3>
              <button
                type="button"
                onClick={() => setEditingModalKind(null)}
                className="rounded p-1 text-slate-500 hover:bg-slate-100"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="max-h-[75vh] space-y-4 overflow-y-auto p-5 text-xs">
              <div>
                <label className="mb-1 block font-semibold text-slate-700">Nome / Label</label>
                <input
                  type="text"
                  value={editingWp.label}
                  onChange={(e) => patchWaypoint(editingWp.id, { label: e.target.value })}
                  className="h-9 w-full rounded-md border border-slate-300 px-3 focus:border-teal-700 focus:outline-none"
                />
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-[1fr_auto]">
                <label className="space-y-1">
                  <span className="font-semibold text-slate-700">
                    Objeto / Recurso alvo (Mapper ou texto)
                  </span>
                  <select
                    value={editingWp.gatherTargetAssetId ?? ''}
                    onChange={(e) => {
                      const asset = mapperState.assets.find((a) => a.id === e.target.value);
                      patchWaypoint(editingWp.id, {
                        gatherTargetAssetId: e.target.value,
                        gatherTargetLabel: asset
                          ? `${asset.shortId} · ${asset.label}`
                          : editingWp.gatherTargetLabel || '',
                      });
                    }}
                    className="h-9 w-full rounded-md border border-slate-300 bg-white px-2.5"
                  >
                    <option value="">— Selecionar asset do Mapper —</option>
                    {mapperState.assets.map((a) => (
                      <option key={a.id} value={a.id}>
                        {a.shortId} · {a.label} ({a.sqmX},{a.sqmY},{a.z})
                      </option>
                    ))}
                  </select>
                </label>
                <div className="flex items-end">
                  <button
                    type="button"
                    onClick={() =>
                      setCaptureTarget({
                        label: `Alvo: ${editingWp.label}`,
                        existing: editingWp.gatherTargetRegion ?? null,
                        onSave: (region) =>
                          patchWaypoint(editingWp.id, {
                            gatherTargetRegion: region,
                            gatherTargetLabel: editingWp.gatherTargetLabel || 'Alvo capturado',
                          }),
                      })
                    }
                    className="inline-flex h-9 items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 text-xs font-semibold text-slate-800 hover:bg-slate-50"
                  >
                    <Crosshair className="h-3.5 w-3.5" />
                    Capturar alvo
                  </button>
                </div>
              </div>

              <div className="space-y-2 border-t border-slate-100 pt-3">
                <div className="flex items-center justify-between">
                  <span className="font-semibold text-slate-700">
                    Sprites de comparação ({editingWp.gatherSprites?.length ?? 0}/5)
                  </span>
                  <button
                    type="button"
                    disabled={(editingWp.gatherSprites?.length ?? 0) >= 5}
                    onClick={() => {
                      const list = editingWp.gatherSprites ?? [];
                      if (list.length >= 5) return;
                      const nextSprite: ScripterGatherSprite = {
                        id: makeId('gs'),
                        label: `Estado ${list.length + 1}`,
                        state: 'stage',
                        region: null,
                      };
                      patchWaypoint(editingWp.id, { gatherSprites: [...list, nextSprite] });
                    }}
                    className="inline-flex items-center gap-1 rounded border border-emerald-300 bg-emerald-50 px-2.5 py-1 text-[11px] font-semibold text-emerald-800 hover:bg-emerald-100 disabled:opacity-40"
                  >
                    <Plus className="h-3 w-3" />
                    Adicionar sprite
                  </button>
                </div>

                <div className="space-y-2">
                  {(editingWp.gatherSprites ?? []).map((sprite) => (
                    <div
                      key={sprite.id}
                      className="flex flex-wrap items-center gap-2 rounded-md border border-slate-200 bg-slate-50 p-2.5"
                    >
                      <div className="flex h-10 w-10 shrink-0 items-center justify-center overflow-hidden rounded border border-slate-300 bg-slate-900">
                        {sprite.region?.thumbnailDataUrl ? (
                          <img
                            src={sprite.region.thumbnailDataUrl}
                            alt={sprite.label}
                            className="h-full w-full object-contain"
                          />
                        ) : (
                          <span className="text-[9px] text-slate-400">—</span>
                        )}
                      </div>
                      <input
                        type="text"
                        value={sprite.label}
                        onChange={(e) =>
                          patchWaypoint(editingWp.id, {
                            gatherSprites: (editingWp.gatherSprites ?? []).map((s) =>
                              s.id === sprite.id ? { ...s, label: e.target.value } : s
                            ),
                          })
                        }
                        className="h-8 min-w-[120px] flex-1 rounded border border-slate-300 bg-white px-2"
                      />
                      <select
                        value={sprite.state}
                        onChange={(e) =>
                          patchWaypoint(editingWp.id, {
                            gatherSprites: (editingWp.gatherSprites ?? []).map((s) =>
                              s.id === sprite.id
                                ? { ...s, state: e.target.value as 'full' | 'empty' | 'stage' }
                                : s
                            ),
                          })
                        }
                        className="h-8 rounded border border-slate-300 bg-white px-2"
                      >
                        <option value="full">Cheio</option>
                        <option value="stage">Intermediário</option>
                        <option value="empty">Vazio</option>
                      </select>
                      <button
                        type="button"
                        onClick={() =>
                          setCaptureTarget({
                            label: `Sprite: ${sprite.label}`,
                            existing: sprite.region,
                            onSave: (region) =>
                              patchWaypoint(editingWp.id, {
                                gatherSprites: (editingWp.gatherSprites ?? []).map((s) =>
                                  s.id === sprite.id ? { ...s, region } : s
                                ),
                              }),
                          })
                        }
                        className="inline-flex h-8 items-center gap-1 rounded border border-slate-300 bg-white px-2.5 text-[11px] font-semibold text-slate-800 hover:bg-slate-100"
                      >
                        <Crosshair className="h-3 w-3" />
                        Capturar
                      </button>
                      <button
                        type="button"
                        disabled={(editingWp.gatherSprites?.length ?? 0) <= 1}
                        onClick={() =>
                          patchWaypoint(editingWp.id, {
                            gatherSprites: (editingWp.gatherSprites ?? []).filter(
                              (s) => s.id !== sprite.id
                            ),
                          })
                        }
                        className="rounded p-1 text-slate-400 hover:bg-red-50 hover:text-red-700 disabled:opacity-30"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  ))}
                </div>
              </div>

              <div className="flex justify-end pt-2">
                <button
                  type="button"
                  onClick={() => setEditingModalKind(null)}
                  className="rounded-md bg-teal-700 px-4 py-1.5 text-xs font-semibold text-white hover:bg-teal-800"
                >
                  Concluir
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Kill Mobs Popup Modal */}
      {editingWp && editingModalKind === 'kill' && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-[2px]"
          role="dialog"
          aria-modal="true"
          onClick={(e) => {
            if (e.target === e.currentTarget) setEditingModalKind(null);
          }}
        >
          <div className="w-full max-w-2xl rounded-lg border border-slate-200 bg-white shadow-xl">
            <div className="flex items-center justify-between border-b border-slate-200 px-5 py-3.5">
              <h3 className="text-sm font-semibold text-slate-900">
                Configurar kill mobs
              </h3>
              <button
                type="button"
                onClick={() => setEditingModalKind(null)}
                className="rounded p-1 text-slate-500 hover:bg-slate-100"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="max-h-[80vh] space-y-4 overflow-y-auto p-5 text-xs">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <label className="space-y-1">
                  <span className="font-semibold text-slate-700">Nome / Label</span>
                  <input
                    type="text"
                    value={editingWp.label}
                    onChange={(e) => patchWaypoint(editingWp.id, { label: e.target.value })}
                    className="h-9 w-full rounded-md border border-slate-300 px-3"
                  />
                </label>
                <label className="space-y-1">
                  <span className="font-semibold text-slate-700">Raio de busca (SQMs)</span>
                  <input
                    type="number"
                    min={1}
                    max={7}
                    value={editingWp.mobSearchRadius ?? 4}
                    onChange={(e) =>
                      patchWaypoint(editingWp.id, {
                        mobSearchRadius: Math.max(1, Math.min(7, Number(e.target.value) || 1)),
                      })
                    }
                    className="h-9 w-full rounded-md border border-slate-300 px-3 font-mono"
                  />
                </label>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-[1fr_auto]">
                <label className="space-y-1">
                  <span className="font-semibold text-slate-700">
                    Criatura alvo (ID do Mapper)
                  </span>
                  <select
                    value={editingWp.mobTargetEntityId ?? ''}
                    onChange={(e) => {
                      const ent = mapperState.entities.find((item) => item.id === e.target.value);
                      patchWaypoint(editingWp.id, {
                        mobTargetEntityId: e.target.value,
                        mobTargetLabel: ent ? `${ent.shortId} · ${ent.label}` : '',
                      });
                    }}
                    className="h-9 w-full rounded-md border border-slate-300 bg-white px-2.5"
                  >
                    <option value="">— Selecionar mob/entidade do Mapper —</option>
                    {mapperState.entities.map((ent) => (
                      <option key={ent.id} value={ent.id}>
                        {ent.shortId} · {ent.label} ({ent.kind})
                      </option>
                    ))}
                  </select>
                </label>
                <div className="flex items-end">
                  <button
                    type="button"
                    onClick={() =>
                      setCaptureTarget({
                        label: `Mob: ${editingWp.mobTargetLabel || editingWp.label}`,
                        existing: editingWp.mobTargetRegion ?? null,
                        onSave: (region) =>
                          patchWaypoint(editingWp.id, {
                            mobTargetRegion: region,
                            mobTargetLabel: editingWp.mobTargetLabel || 'Alvo capturado',
                          }),
                      })
                    }
                    className="inline-flex h-9 items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 text-xs font-semibold text-slate-800 hover:bg-slate-50"
                  >
                    <Crosshair className="h-3.5 w-3.5" />
                    Capturar alvo
                  </button>
                </div>
              </div>

              {/* Explorable SQM Grid */}
              {renderKillMobGrid(editingWp)}

              {/* Loot clicks & Exit conditions */}
              <div className="grid grid-cols-2 gap-3 border-t border-slate-100 pt-3">
                <label className="space-y-1">
                  <span className="font-semibold text-slate-700">Cliques de loot (mín.)</span>
                  <input
                    type="number"
                    min={1}
                    max={15}
                    value={editingWp.mobLootClicksMin ?? 2}
                    onChange={(e) =>
                      patchWaypoint(editingWp.id, {
                        mobLootClicksMin: Math.max(1, Math.min(15, Number(e.target.value) || 1)),
                      })
                    }
                    className="h-8 w-full rounded border border-slate-300 px-2 font-mono"
                  />
                </label>
                <label className="space-y-1">
                  <span className="font-semibold text-slate-700">Cliques de loot (máx.)</span>
                  <input
                    type="number"
                    min={1}
                    max={15}
                    value={editingWp.mobLootClicksMax ?? 5}
                    onChange={(e) =>
                      patchWaypoint(editingWp.id, {
                        mobLootClicksMax: Math.max(1, Math.min(15, Number(e.target.value) || 1)),
                      })
                    }
                    className="h-8 w-full rounded border border-slate-300 px-2 font-mono"
                  />
                </label>
              </div>

              <div className="space-y-2 rounded-md border border-slate-200 bg-slate-50 p-3">
                <div className="font-semibold text-slate-700">
                  Encerrar esta waypoint automaticamente quando:
                </div>
                <label className="flex cursor-pointer items-center gap-2">
                  <input
                    type="checkbox"
                    checked={Boolean(editingWp.mobStopOnFullInv)}
                    onChange={(e) =>
                      patchWaypoint(editingWp.id, { mobStopOnFullInv: e.target.checked })
                    }
                    className="h-3.5 w-3.5 accent-teal-700"
                  />
                  <span>Mochila cheia (slots de Character Config)</span>
                </label>
                <label className="flex cursor-pointer items-center gap-2">
                  <input
                    type="checkbox"
                    checked={Boolean(editingWp.mobStopOnNoFood)}
                    onChange={(e) =>
                      patchWaypoint(editingWp.id, { mobStopOnNoFood: e.target.checked })
                    }
                    className="h-3.5 w-3.5 accent-teal-700"
                  />
                  <span>
                    Acabar food ({healerConfig?.healing.foodSlotIndices.length ?? 0} slot(s) em Healer/Inv Config)
                  </span>
                </label>
                <label className="flex cursor-pointer items-center gap-2">
                  <input
                    type="checkbox"
                    checked={Boolean(editingWp.mobStopOnNoPotion)}
                    onChange={(e) =>
                      patchWaypoint(editingWp.id, { mobStopOnNoPotion: e.target.checked })
                    }
                    className="h-3.5 w-3.5 accent-teal-700"
                  />
                  <span>
                    Acabar potion ({healerConfig?.potions.entries.length ?? 0} poção(ões) em Healer/Inv Config)
                  </span>
                </label>
              </div>

              <div className="flex justify-end pt-2">
                <button
                  type="button"
                  onClick={() => setEditingModalKind(null)}
                  className="rounded-md bg-teal-700 px-4 py-1.5 text-xs font-semibold text-white hover:bg-teal-800"
                >
                  Concluir
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Check Waypoint Modal */}
      {editingWp && editingModalKind === 'check' && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-[2px]"
          role="dialog"
          aria-modal="true"
          onClick={(e) => {
            if (e.target === e.currentTarget) setEditingModalKind(null);
          }}
        >
          <div className="w-full max-w-md rounded-lg border border-slate-200 bg-white shadow-xl">
            <div className="flex items-center justify-between border-b border-slate-200 px-5 py-3.5">
              <h3 className="text-sm font-semibold text-slate-900">
                Configurar check waypoint
              </h3>
              <button
                type="button"
                onClick={() => setEditingModalKind(null)}
                className="rounded p-1 text-slate-500 hover:bg-slate-100"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="space-y-3 p-5 text-xs">
              <label className="block space-y-1">
                <span className="font-semibold text-slate-700">Nome / Label</span>
                <input
                  type="text"
                  value={editingWp.label}
                  onChange={(e) => patchWaypoint(editingWp.id, { label: e.target.value })}
                  className="h-9 w-full rounded-md border border-slate-300 px-3"
                />
              </label>
              <label className="block space-y-1">
                <span className="font-semibold text-slate-700">
                  Se inventário NÃO estiver cheio → ir para label:
                </span>
                <input
                  type="text"
                  list="scripter-hunt-labels"
                  value={editingWp.checkLoopLabel ?? ''}
                  onChange={(e) =>
                    patchWaypoint(editingWp.id, { checkLoopLabel: e.target.value })
                  }
                  placeholder="hunt"
                  className="h-9 w-full rounded-md border border-slate-300 px-3 font-mono"
                />
                <datalist id="scripter-hunt-labels">
                  {huntLabels.map((lbl) => (
                    <option key={lbl} value={lbl} />
                  ))}
                </datalist>
              </label>
              <label className="block space-y-1">
                <span className="font-semibold text-slate-700">
                  Se inventário estiver cheio → ir para label:
                </span>
                <input
                  type="text"
                  list="scripter-return-labels"
                  value={editingWp.checkReturnLabel ?? ''}
                  onChange={(e) =>
                    patchWaypoint(editingWp.id, { checkReturnLabel: e.target.value })
                  }
                  placeholder="return"
                  className="h-9 w-full rounded-md border border-slate-300 px-3 font-mono"
                />
                <datalist id="scripter-return-labels">
                  {returnLabels.map((lbl) => (
                    <option key={lbl} value={lbl} />
                  ))}
                </datalist>
              </label>
              <div className="flex justify-end pt-2">
                <button
                  type="button"
                  onClick={() => setEditingModalKind(null)}
                  className="rounded-md bg-teal-700 px-4 py-1.5 text-xs font-semibold text-white hover:bg-teal-800"
                >
                  Concluir
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Generic Label Edit Modal */}
      {editingWp && editingModalKind === 'label' && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-[2px]"
          role="dialog"
          aria-modal="true"
          onClick={(e) => {
            if (e.target === e.currentTarget) setEditingModalKind(null);
          }}
        >
          <div className="w-full max-w-sm rounded-lg border border-slate-200 bg-white shadow-xl">
            <div className="flex items-center justify-between border-b border-slate-200 px-5 py-3.5">
              <h3 className="text-sm font-semibold text-slate-900">
                Editar waypoint ({WAYPOINT_TYPE_META[editingWp.type].label})
              </h3>
              <button
                type="button"
                onClick={() => setEditingModalKind(null)}
                className="rounded p-1 text-slate-500 hover:bg-slate-100"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="space-y-3 p-5 text-xs">
              <label className="block space-y-1">
                <span className="font-semibold text-slate-700">Label</span>
                <input
                  type="text"
                  value={editingWp.label}
                  onChange={(e) => patchWaypoint(editingWp.id, { label: e.target.value })}
                  className="h-9 w-full rounded-md border border-slate-300 px-3 font-mono"
                />
              </label>
              <div className="flex justify-end pt-1">
                <button
                  type="button"
                  onClick={() => setEditingModalKind(null)}
                  className="rounded-md bg-teal-700 px-4 py-1.5 text-xs font-semibold text-white hover:bg-teal-800"
                >
                  Concluir
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Screen Region Capture Modal */}
      {captureTarget && (
        <StepMarkModal
          isOpen={true}
          titlePrefix="capturar região"
          stepLabel={captureTarget.label}
          existingRegion={captureTarget.existing}
          onClose={() => setCaptureTarget(null)}
          onSave={(region) => {
            captureTarget.onSave(region);
            setCaptureTarget(null);
          }}
        />
      )}
    </div>
  );
};
