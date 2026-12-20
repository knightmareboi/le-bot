import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  HeartPulse,
  FlaskConical,
  Save,
  FolderOpen,
  Trash2,
  X,
  Crosshair,
  Timer,
  AlertCircle,
  Sparkles,
} from 'lucide-react';
import {
  GameItem,
  GeneralConfigState,
  HealingConfig,
  HealingPreset,
  HealerPrayerConfig,
  HealerPrayerPreset,
  InventoryLoadoutConfig,
  PotionBoostConfig,
  PotionBoostEntry,
  PotionDoseSprites,
  PotionPreset,
  RegionCapture,
  SlotHealerInvConfig,
} from '../types';
import { readNativeBarPoints } from '../services/processBridge';
import { StepMarkModal } from './StepMarkModal';
import { InventoryLoadoutSection } from './InventoryLoadoutSection';

interface HealerInvConfigTabProps {
  config: GeneralConfigState;
  botPaused: boolean;
  onUpdateSlotHealerInv: (slotIndex: number, next: SlotHealerInvConfig) => void;
  onSaveHealingPreset: (name: string, data: HealingConfig) => void;
  onDeleteHealingPreset: (presetId: string) => void;
  onSavePotionPreset: (name: string, data: PotionBoostConfig) => void;
  onDeletePotionPreset: (presetId: string) => void;
  onSaveHealerPrayerPreset: (name: string, data: HealerPrayerConfig) => void;
  onDeleteHealerPrayerPreset: (presetId: string) => void;
  onSaveInventoryLoadoutPreset: (name: string, data: InventoryLoadoutConfig) => void;
  onDeleteInventoryLoadoutPreset: (presetId: string) => void;
  onLog: (level: 'info' | 'success' | 'warning' | 'error', source: string, message: string) => void;
}

type DoseKey = keyof PotionDoseSprites;

const DOSE_STAGE_META: Array<{ key: DoseKey; label: string; short: string }> = [
  { key: 'dose4', label: '4 doses (Cheia)', short: '4/4' },
  { key: 'dose3', label: '3 doses', short: '3/4' },
  { key: 'dose2', label: '2 doses', short: '2/4' },
  { key: 'dose1', label: '1 dose', short: '1/4' },
  { key: 'emptyVial', label: 'Vial vazio', short: '0/4' },
];

function createEmptyPotionEntry(index: number): PotionBoostEntry {
  return {
    id: `pot-${Date.now().toString(36)}-${index}-${Math.random().toString(36).slice(2, 5)}`,
    itemId: '',
    checkForPrayerPoints: false,
    prayerBarElementId: '',
    prayerBelow: 40,
    sipTimerMinutes: 5,
    slotIndices: [],
    doseSprites: {
      dose4: null,
      dose3: null,
      dose2: null,
      dose1: null,
      emptyVial: null,
    },
  };
}

function isFoodItem(item: GameItem): boolean {
  const cat = item.category.toLowerCase();
  const sub = item.subcategory.toLowerCase();
  return (
    cat.includes('food') ||
    cat.includes('comida') ||
    sub.includes('food') ||
    sub.includes('comida') ||
    sub.includes('peixe')
  );
}

function isPotionItem(item: GameItem): boolean {
  const cat = item.category.toLowerCase();
  const sub = item.subcategory.toLowerCase();
  return (
    cat.includes('potion') ||
    cat.includes('poç') ||
    cat.includes('poc') ||
    cat.includes('pot') ||
    sub.includes('potion') ||
    sub.includes('poç') ||
    sub.includes('boost') ||
    sub.includes('prayer')
  );
}

function formatTimerMMSS(seconds: number): string {
  const s = Math.max(0, Math.floor(seconds));
  const m = Math.floor(s / 60);
  const rem = s % 60;
  return `${String(m).padStart(2, '0')}:${String(rem).padStart(2, '0')}`;
}

export const HealerInvConfigTab: React.FC<HealerInvConfigTabProps> = ({
  config,
  botPaused,
  onUpdateSlotHealerInv,
  onSaveHealingPreset,
  onDeleteHealingPreset,
  onSavePotionPreset,
  onDeletePotionPreset,
  onSaveHealerPrayerPreset,
  onDeleteHealerPrayerPreset,
  onSaveInventoryLoadoutPreset,
  onDeleteInventoryLoadoutPreset,
  onLog,
}) => {
  const [activeSlotIdx, setActiveSlotIdx] = useState(0);
  const [showAllFoodItems, setShowAllFoodItems] = useState(false);
  const [showAllPotionItems, setShowAllPotionItems] = useState(false);

  // Live reading states (updated continuously via native readBarPoints)
  const [monitorEnabled, setMonitorEnabled] = useState(true);
  const [currentHp, setCurrentHp] = useState<number>(99);
  const [currentPrayer, setCurrentPrayer] = useState<number>(99);

  // Per-entry sip timers (keyed by `${slotIdx}:${entry.id}`)
  const [sipRemainingSec, setSipRemainingSec] = useState<Record<string, number>>({});

  // Preset modals
  const [healingPresetModal, setHealingPresetModal] = useState<'save' | 'load' | null>(null);
  const [healingPresetName, setHealingPresetName] = useState('');
  const healingPresetInputRef = useRef<HTMLInputElement | null>(null);

  const [potionPresetModal, setPotionPresetModal] = useState<'save' | 'load' | null>(null);
  const [potionPresetName, setPotionPresetName] = useState('');
  const potionPresetInputRef = useRef<HTMLInputElement | null>(null);

  const [prayerPresetModal, setPrayerPresetModal] = useState<'save' | 'load' | null>(null);
  const [prayerPresetName, setPrayerPresetName] = useState('');
  const prayerPresetInputRef = useRef<HTMLInputElement | null>(null);

  // Sprite capture modal for potion dose stages
  const [spriteCaptureTarget, setSpriteCaptureTarget] = useState<{
    entryId: string;
    doseKey: DoseKey;
    label: string;
    existing: RegionCapture | null;
  } | null>(null);

  const activeSlot = config.slots[activeSlotIdx] ?? null;
  const invConfig = config.inventoryConfigs[activeSlotIdx];
  const invSlotCount = invConfig?.numberOfInvSlots ?? 0;
  const prayerConfig = config.prayerConfigs[activeSlotIdx];
  const prayerSlotCount = prayerConfig?.numberOfPrayerSlots ?? 0;

  const slotData: SlotHealerInvConfig = config.healerInvConfigs[activeSlotIdx] ?? {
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
  const prayerData: HealerPrayerConfig = slotData.prayer ?? { prayerSlotIndices: [] };
  const inventoryLoadoutData: InventoryLoadoutConfig = slotData.inventoryLoadout ?? {
    slots: [],
  };

  const healthBarElements = useMemo(
    () => config.essentialElements.filter((el) => el.elementType === 'health bar'),
    [config.essentialElements]
  );

  const prayerBarElements = useMemo(
    () => config.essentialElements.filter((el) => el.elementType === 'prayer bar'),
    [config.essentialElements]
  );

  const foodItemOptions = useMemo(() => {
    const filtered = config.gameItems.filter(isFoodItem);
    if (showAllFoodItems || filtered.length === 0) return config.gameItems;
    return filtered;
  }, [config.gameItems, showAllFoodItems]);

  const potionItemOptions = useMemo(() => {
    const filtered = config.gameItems.filter(isPotionItem);
    if (showAllPotionItems || filtered.length === 0) return config.gameItems;
    return filtered;
  }, [config.gameItems, showAllPotionItems]);

  const selectedHealthBarEl = healthBarElements.find(
    (el) => el.id === slotData.healing.healthBarElementId
  );
  const selectedFoodItem = config.gameItems.find((i) => i.id === slotData.healing.foodItemId);
  const openPrayerKeyEl = config.essentialElements.find(
    (el) => el.id === prayerConfig?.openPrayerKeyElementId
  );
  const prayerBoxEl = config.essentialElements.find(
    (el) => el.id === prayerConfig?.prayerBoxPositionElementId
  );
  const inventoryKeyEl = config.essentialElements.find(
    (el) => el.id === invConfig?.inventoryKeyElementId
  );

  const sortedPrayerSlots = useMemo(
    () =>
      [...prayerData.prayerSlotIndices]
        .filter((s) => s >= 1 && s <= prayerSlotCount)
        .sort((a, b) => a - b),
    [prayerData.prayerSlotIndices, prayerSlotCount]
  );

  const updateHealing = (updater: (prev: HealingConfig) => HealingConfig) => {
    onUpdateSlotHealerInv(activeSlotIdx, {
      ...slotData,
      healing: updater(slotData.healing),
    });
  };

  const updatePotions = (updater: (prev: PotionBoostConfig) => PotionBoostConfig) => {
    onUpdateSlotHealerInv(activeSlotIdx, {
      ...slotData,
      potions: updater(slotData.potions),
    });
  };

  const updatePrayer = (updater: (prev: HealerPrayerConfig) => HealerPrayerConfig) => {
    onUpdateSlotHealerInv(activeSlotIdx, {
      ...slotData,
      prayer: updater(prayerData),
    });
  };

  const togglePrayerSlot = (slotNumber: number) => {
    updatePrayer((prev) => {
      const exists = prev.prayerSlotIndices.includes(slotNumber);
      const next = exists
        ? prev.prayerSlotIndices.filter((n) => n !== slotNumber)
        : [...prev.prayerSlotIndices, slotNumber].sort((a, b) => a - b);
      return { ...prev, prayerSlotIndices: next };
    });
  };

  const ensureEntriesLength = (count: number) => {
    const clamped = Math.max(0, Math.min(20, Math.floor(count || 0)));
    updatePotions((prev) => {
      const nextEntries = [...prev.entries];
      while (nextEntries.length < clamped) {
        nextEntries.push(createEmptyPotionEntry(nextEntries.length + 1));
      }
      return {
        numberOfPotions: clamped,
        entries: nextEntries.slice(0, clamped),
      };
    });
  };

  // Continuous HP / Prayer / Sip Timer monitoring loop
  useEffect(() => {
    if (!monitorEnabled || botPaused) return;
    const timer = window.setInterval(() => {
      // Poll native bar readings when running inside Windows .exe / Android .apk shell
      const healthReg =
        selectedHealthBarEl?.region ??
        selectedHealthBarEl?.steps?.find((s) => s.region !== null)?.region ??
        null;
      if (healthReg) {
        void readNativeBarPoints(healthReg).then((val) => {
          if (typeof val === 'number' && !Number.isNaN(val)) {
            setCurrentHp(Math.max(0, Math.min(999, Math.round(val))));
          }
        });
      }

      const prayerEntryWithBar = slotData.potions.entries.find(
        (e) => e.checkForPrayerPoints && e.prayerBarElementId
      );
      if (prayerEntryWithBar) {
        const pEl = prayerBarElements.find((el) => el.id === prayerEntryWithBar.prayerBarElementId);
        const pReg = pEl?.region ?? pEl?.steps?.find((s) => s.region !== null)?.region ?? null;
        if (pReg) {
          void readNativeBarPoints(pReg).then((val) => {
            if (typeof val === 'number' && !Number.isNaN(val)) {
              setCurrentPrayer(Math.max(0, Math.min(999, Math.round(val))));
            }
          });
        }
      }

      // Tick sip timers for non-prayer boost potions
      setSipRemainingSec((prev) => {
        const next = { ...prev };
        let changed = false;
        for (const entry of slotData.potions.entries) {
          if (entry.checkForPrayerPoints) continue;
          const k = `${activeSlotIdx}:${entry.id}`;
          if (typeof next[k] === 'number' && next[k] > 0) {
            next[k] -= 1;
            changed = true;
          }
        }
        return changed ? next : prev;
      });
    }, 1000);
    return () => window.clearInterval(timer);
  }, [
    monitorEnabled,
    botPaused,
    selectedHealthBarEl,
    slotData.potions.entries,
    prayerBarElements,
    activeSlotIdx,
  ]);

  const sortedFoodSlots = useMemo(
    () =>
      [...slotData.healing.foodSlotIndices]
        .filter((s) => s >= 1 && s <= invSlotCount)
        .sort((a, b) => a - b),
    [slotData.healing.foodSlotIndices, invSlotCount]
  );

  const shouldEatNow =
    slotData.healing.eatBelowHp > 0 && currentHp < slotData.healing.eatBelowHp;

  const toggleFoodSlot = (slotNumber: number) => {
    updateHealing((prev) => {
      const exists = prev.foodSlotIndices.includes(slotNumber);
      const next = exists
        ? prev.foodSlotIndices.filter((n) => n !== slotNumber)
        : [...prev.foodSlotIndices, slotNumber].sort((a, b) => a - b);
      return { ...prev, foodSlotIndices: next };
    });
  };

  const togglePotionSlot = (entryId: string, slotNumber: number) => {
    updatePotions((prev) => ({
      ...prev,
      entries: prev.entries.map((e) => {
        if (e.id !== entryId) return e;
        const exists = e.slotIndices.includes(slotNumber);
        const next = exists
          ? e.slotIndices.filter((n) => n !== slotNumber)
          : [...e.slotIndices, slotNumber].sort((a, b) => a - b);
        return { ...e, slotIndices: next };
      }),
    }));
  };

  return (
    <div className="space-y-6">
      {/* 5 Character Sub-tabs */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-3">
        <div className="flex flex-wrap items-center gap-2">
          {[0, 1, 2, 3, 4].map((idx) => {
            const slot = config.slots[idx];
            const isSelected = activeSlotIdx === idx;
            return (
              <button
                key={idx}
                type="button"
                onClick={() => setActiveSlotIdx(idx)}
                className={`rounded-md px-3.5 py-2 text-xs font-semibold transition-colors ${
                  isSelected
                    ? 'bg-teal-700 text-white'
                    : 'border border-slate-300 bg-white text-slate-700 hover:bg-slate-50'
                }`}
              >
                Personagem {idx + 1}
                {slot?.characterName ? ` · ${slot.characterName}` : ''}
              </button>
            );
          })}
        </div>

        <label className="inline-flex cursor-pointer items-center gap-2 text-xs font-medium text-slate-700">
          <input
            type="checkbox"
            checked={monitorEnabled}
            onChange={(e) => setMonitorEnabled(e.target.checked)}
            className="h-3.5 w-3.5 accent-teal-700"
          />
          Leitura contínua {botPaused ? '(pausada com o bot)' : 'ativa'}
        </label>
      </div>

      {/* SECTION 1: HEALING */}
      <section className="rounded-lg border border-slate-200 bg-white p-6">
        <div className="mb-5 flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-4">
          <div className="flex items-center gap-2">
            <HeartPulse className="h-5 w-5 text-rose-600" />
            <div>
              <h2 className="text-base font-semibold text-slate-900">Healing</h2>
              <p className="text-xs text-slate-500">
                Personagem {activeSlotIdx + 1}
                {activeSlot?.characterName ? ` — ${activeSlot.characterName}` : ''} ·{' '}
                {invSlotCount} slot(s) de inventário configurados em Character Config
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => {
                setHealingPresetName(`Healing P${activeSlotIdx + 1}`);
                setHealingPresetModal('save');
                requestAnimationFrame(() => {
                  healingPresetInputRef.current?.focus();
                  healingPresetInputRef.current?.select();
                });
              }}
              className="inline-flex h-8 items-center gap-1.5 rounded-md bg-teal-700 px-3 text-xs font-semibold text-white hover:bg-teal-800"
            >
              <Save className="h-3.5 w-3.5" />
              save configs
            </button>
            <button
              type="button"
              onClick={() => setHealingPresetModal('load')}
              className="inline-flex h-8 items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 text-xs font-semibold text-slate-800 hover:bg-slate-50"
            >
              <FolderOpen className="h-3.5 w-3.5" />
              load configs
            </button>
          </div>
        </div>

        <div className="space-y-5">
          {/* set health bar asset */}
          <div className="flex flex-wrap items-center gap-4">
            <div className="min-w-[260px] flex-1">
              <label
                htmlFor="healer-health-bar"
                className="mb-1 block text-xs font-semibold text-slate-700"
              >
                set health bar asset
              </label>
              <select
                id="healer-health-bar"
                value={slotData.healing.healthBarElementId}
                onChange={(e) =>
                  updateHealing((prev) => ({ ...prev, healthBarElementId: e.target.value }))
                }
                className="h-9 w-full rounded-md border border-slate-300 bg-white px-3 text-xs text-slate-800 focus:border-teal-700 focus:outline-none"
              >
                <option value="">Selecionar elemento (categoria health bar)…</option>
                {healthBarElements.map((el) => (
                  <option key={el.id} value={el.id}>
                    {el.name}
                  </option>
                ))}
              </select>
              {healthBarElements.length === 0 && (
                <p className="mt-1 text-[11px] text-amber-700">
                  Cadastre um elemento do tipo <span className="font-mono">health bar</span> em General Configs.
                </p>
              )}
            </div>

            {selectedHealthBarEl?.region && (
              <div className="flex items-center gap-2 rounded-md border border-slate-200 bg-slate-50 p-2">
                <img
                  src={selectedHealthBarEl.region.thumbnailDataUrl}
                  alt={selectedHealthBarEl.name}
                  className="h-9 w-20 rounded border border-slate-300 object-cover"
                />
                <span className="font-mono text-[10px] text-slate-600">
                  {selectedHealthBarEl.region.width}×{selectedHealthBarEl.region.height}px
                </span>
              </div>
            )}

            <div className="flex items-center gap-2 rounded-md border border-slate-200 bg-slate-50 px-3 py-2 text-xs">
              <span className="font-medium text-slate-600">HP lido:</span>
              <input
                type="number"
                min={0}
                max={999}
                value={currentHp}
                onChange={(e) => setCurrentHp(Math.max(0, Math.min(999, Number(e.target.value) || 0)))}
                className={`h-7 w-16 rounded border px-2 font-mono text-xs font-bold tabular-nums focus:outline-none ${
                  shouldEatNow
                    ? 'border-rose-500 bg-rose-50 text-rose-800'
                    : 'border-slate-300 bg-white text-emerald-800'
                }`}
              />
              {shouldEatNow && (
                <span className="rounded bg-rose-600 px-2 py-0.5 text-[10px] font-bold text-white">
                  EAT NOW
                </span>
              )}
            </div>
          </div>

          {/* add food item + preview */}
          <div className="flex flex-wrap items-start gap-4 border-t border-slate-100 pt-5">
            <div className="min-w-[260px] flex-1 space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <label
                  htmlFor="healer-food-item"
                  className="text-xs font-semibold text-slate-700"
                >
                  add food item
                </label>
                <label className="inline-flex cursor-pointer items-center gap-1.5 text-[11px] text-slate-500">
                  <input
                    type="checkbox"
                    checked={showAllFoodItems}
                    onChange={(e) => setShowAllFoodItems(e.target.checked)}
                    className="h-3 w-3 accent-teal-700"
                  />
                  Mostrar todos os itens
                </label>
              </div>
              <select
                id="healer-food-item"
                value={slotData.healing.foodItemId}
                onChange={(e) => updateHealing((prev) => ({ ...prev, foodItemId: e.target.value }))}
                className="h-9 w-full rounded-md border border-slate-300 bg-white px-3 text-xs text-slate-800 focus:border-teal-700 focus:outline-none"
              >
                <option value="">Selecionar item da categoria food…</option>
                {foodItemOptions.map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.name} ({item.category}
                    {item.subcategory ? ` / ${item.subcategory}` : ''}) — {item.id}
                  </option>
                ))}
              </select>
            </div>

            {/* Food item preview box */}
            <div className="flex h-16 w-16 shrink-0 items-center justify-center overflow-hidden rounded-md border border-slate-300 bg-slate-900">
              {selectedFoodItem?.region?.thumbnailDataUrl ? (
                <img
                  src={selectedFoodItem.region.thumbnailDataUrl}
                  alt={selectedFoodItem.name}
                  className="h-full w-full object-contain"
                />
              ) : (
                <span className="px-1 text-center text-[10px] text-slate-400">Preview</span>
              )}
            </div>
          </div>

          {/* amount of hitpoints restored */}
          <div className="flex flex-wrap items-center gap-3">
            <label
              htmlFor="healer-hp-restored"
              className="text-xs font-semibold text-slate-700"
            >
              amount of hitpoints restored
            </label>
            <input
              id="healer-hp-restored"
              type="number"
              min={0}
              max={100}
              value={slotData.healing.hitpointsRestored}
              onChange={(e) =>
                updateHealing((prev) => ({
                  ...prev,
                  hitpointsRestored: Math.max(0, Math.min(100, Number(e.target.value) || 0)),
                }))
              }
              className="h-8 w-20 rounded-md border border-slate-300 px-2.5 font-mono text-xs tabular-nums text-slate-900 focus:border-teal-700 focus:outline-none"
            />
            <span className="text-xs text-slate-500">HP (0–100)</span>
          </div>

          {/* choose inventory slots with food */}
          <div className="space-y-2.5 border-t border-slate-100 pt-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-3">
                <span className="text-xs font-semibold text-slate-700">
                  choose inventory slots with food ({sortedFoodSlots.length}/{invSlotCount})
                </span>
                {sortedFoodSlots.length > 0 && (
                  <span className="font-mono text-[10px] text-slate-500">
                    Ordem de consumo: slots {sortedFoodSlots.join(' → ')}
                  </span>
                )}
              </div>
              {invSlotCount > 0 && (
                <div className="flex items-center gap-3 text-[11px]">
                  <button
                    type="button"
                    onClick={() =>
                      updateHealing((prev) => ({
                        ...prev,
                        foodSlotIndices: Array.from({ length: invSlotCount }, (_, i) => i + 1),
                      }))
                    }
                    className="font-medium text-teal-700 hover:underline"
                  >
                    Marcar todos
                  </button>
                  <button
                    type="button"
                    onClick={() => updateHealing((prev) => ({ ...prev, foodSlotIndices: [] }))}
                    className="font-medium text-slate-500 hover:text-red-700 hover:underline"
                  >
                    Limpar
                  </button>
                </div>
              )}
            </div>

            {invSlotCount === 0 ? (
              <div className="flex items-center gap-2 rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900">
                <AlertCircle className="h-4 w-4 shrink-0 text-amber-700" />
                Configure <span className="font-mono font-semibold">number of inv slots</span> para o Personagem {activeSlotIdx + 1} na aba Character Config.
              </div>
            ) : (
              <>
                <div className="grid grid-cols-4 gap-2 sm:grid-cols-7 md:grid-cols-10">
                  {Array.from({ length: invSlotCount }, (_, idx) => {
                    const slotNum = idx + 1;
                    const checked = slotData.healing.foodSlotIndices.includes(slotNum);
                    return (
                      <label
                        key={slotNum}
                        className={`flex cursor-pointer items-center justify-center gap-1.5 rounded-md border px-2 py-1.5 font-mono text-xs font-semibold transition-colors ${
                          checked
                            ? 'border-teal-700 bg-teal-50 text-teal-900'
                            : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                        }`}
                      >
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => toggleFoodSlot(slotNum)}
                          className="h-3.5 w-3.5 accent-teal-700"
                        />
                        {slotNum}
                      </label>
                    );
                  })}
                </div>
                <p className="text-[11px] text-slate-500">
                  Leitura automática em ordem crescente dos slots marcados, ignorando slots vazios. Ao retornar do banco com os slots reabastecidos, o consumo reinicia do primeiro slot configurado.
                </p>
              </>
            )}
          </div>

          {/* if health below [ ] eat food */}
          <div className="flex flex-wrap items-center gap-2.5 border-t border-slate-100 pt-5 text-sm text-slate-800">
            <span className="font-semibold">if health below</span>
            <input
              type="number"
              min={1}
              max={99}
              value={slotData.healing.eatBelowHp}
              onChange={(e) =>
                updateHealing((prev) => ({
                  ...prev,
                  eatBelowHp: Math.max(1, Math.min(99, Number(e.target.value) || 1)),
                }))
              }
              className="h-8 w-16 rounded-md border border-slate-300 px-2 text-center font-mono text-xs font-bold tabular-nums focus:border-teal-700 focus:outline-none"
            />
            <span className="font-semibold">eat food</span>
            {sortedFoodSlots.length > 0 && (
              <span className="ml-2 text-xs text-slate-500">
                Ordem de comparação da sprite: slots{' '}
                <span className="font-mono text-slate-700">{sortedFoodSlots.join(' → ')}</span>
              </span>
            )}
          </div>
        </div>
      </section>

      {/* SECTION 2: POTIONS / BOOSTS */}
      <section className="rounded-lg border border-slate-200 bg-white p-6">
        <div className="mb-5 flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-4">
          <div className="flex items-center gap-2">
            <FlaskConical className="h-5 w-5 text-indigo-600" />
            <div>
              <h2 className="text-base font-semibold text-slate-900">Potions / Boosts</h2>
              <p className="text-xs text-slate-500">
                Controle de 4 doses até vial vazio (5 estágios de sprite), Prayer Potion por barra ou Boost com <span className="font-mono">sip timer</span> em minutos.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => {
                setPotionPresetName(`Potions P${activeSlotIdx + 1}`);
                setPotionPresetModal('save');
                requestAnimationFrame(() => {
                  potionPresetInputRef.current?.focus();
                  potionPresetInputRef.current?.select();
                });
              }}
              className="inline-flex h-8 items-center gap-1.5 rounded-md bg-teal-700 px-3 text-xs font-semibold text-white hover:bg-teal-800"
            >
              <Save className="h-3.5 w-3.5" />
              save config
            </button>
            <button
              type="button"
              onClick={() => setPotionPresetModal('load')}
              className="inline-flex h-8 items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 text-xs font-semibold text-slate-800 hover:bg-slate-50"
            >
              <FolderOpen className="h-3.5 w-3.5" />
              load config
            </button>
          </div>
        </div>

        {/* numero de potions boosts */}
        <div className="mb-5 flex flex-wrap items-center gap-3">
          <label
            htmlFor="num-potions-boosts"
            className="text-xs font-semibold text-slate-700"
          >
            numero de potions boosts
          </label>
          <input
            id="num-potions-boosts"
            type="number"
            min={0}
            max={20}
            value={slotData.potions.numberOfPotions}
            onChange={(e) => ensureEntriesLength(Number(e.target.value))}
            className="h-8 w-20 rounded-md border border-slate-300 px-2.5 font-mono text-xs font-bold tabular-nums focus:border-teal-700 focus:outline-none"
          />
          <label className="ml-4 inline-flex cursor-pointer items-center gap-1.5 text-[11px] text-slate-500">
            <input
              type="checkbox"
              checked={showAllPotionItems}
              onChange={(e) => setShowAllPotionItems(e.target.checked)}
              className="h-3 w-3 accent-teal-700"
            />
            Mostrar todos os itens nas listas de poção
          </label>
        </div>

        {slotData.potions.entries.length === 0 ? (
          <div className="rounded-md border border-dashed border-slate-300 bg-slate-50 py-8 text-center text-xs text-slate-500">
            Defina <span className="font-mono font-semibold">numero de potions boosts</span> acima de 0 para adicionar suas poções e boosts.
          </div>
        ) : (
          <div className="space-y-5">
            {slotData.potions.entries.map((entry, idx) => {
              const selectedPot = config.gameItems.find((i) => i.id === entry.itemId);
              const selectedPrayerBar = prayerBarElements.find(
                (el) => el.id === entry.prayerBarElementId
              );
              const sortedSlots = [...entry.slotIndices]
                .filter((s) => s >= 1 && s <= invSlotCount)
                .sort((a, b) => a - b);
              const baseKey = `${activeSlotIdx}:${entry.id}`;
              const timerSec = sipRemainingSec[baseKey] ?? 0;
              const prayerLow = entry.checkForPrayerPoints && currentPrayer < entry.prayerBelow;

              return (
                <div
                  key={entry.id}
                  className="space-y-4 rounded-lg border border-slate-200 bg-slate-50/50 p-4"
                >
                  {/* Potion header + item dropdown */}
                  <div className="flex flex-wrap items-start gap-4">
                    <div className="flex h-14 w-14 shrink-0 items-center justify-center overflow-hidden rounded-md border border-slate-300 bg-slate-900">
                      {entry.doseSprites.dose4?.thumbnailDataUrl ||
                      selectedPot?.region?.thumbnailDataUrl ? (
                        <img
                          src={
                            entry.doseSprites.dose4?.thumbnailDataUrl ||
                            selectedPot?.region?.thumbnailDataUrl
                          }
                          alt={selectedPot?.name || `Potion ${idx + 1}`}
                          className="h-full w-full object-contain"
                        />
                      ) : (
                        <FlaskConical className="h-5 w-5 text-slate-500" />
                      )}
                    </div>

                    <div className="min-w-[240px] flex-1 space-y-1.5">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="text-xs font-bold text-slate-900">
                          Potion / Boost #{idx + 1}
                        </span>
                      </div>
                      <select
                        value={entry.itemId}
                        onChange={(e) =>
                          updatePotions((prev) => ({
                            ...prev,
                            entries: prev.entries.map((item) =>
                              item.id === entry.id ? { ...item, itemId: e.target.value } : item
                            ),
                          }))
                        }
                        className="h-9 w-full rounded-md border border-slate-300 bg-white px-3 text-xs text-slate-800 focus:border-teal-700 focus:outline-none"
                      >
                        <option value="">Selecionar item da categoria potion…</option>
                        {potionItemOptions.map((item) => (
                          <option key={item.id} value={item.id}>
                            {item.name} ({item.category}
                            {item.subcategory ? ` / ${item.subcategory}` : ''}) — {item.id}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>

                  {/* 5 Dose Stage Sprites */}
                  <div className="space-y-2">
                    <span className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                      5 estágios da sprite (4 doses → 3 → 2 → 1 → vial vazio)
                    </span>
                    <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
                      {DOSE_STAGE_META.map((stage) => {
                        const sprite = entry.doseSprites[stage.key];
                        return (
                          <div
                            key={stage.key}
                            className="flex flex-col items-center gap-1.5 rounded-md border border-slate-200 bg-white p-2 text-center"
                          >
                            <div className="flex h-12 w-12 items-center justify-center overflow-hidden rounded border border-slate-300 bg-slate-900">
                              {sprite?.thumbnailDataUrl ? (
                                <img
                                  src={sprite.thumbnailDataUrl}
                                  alt={stage.label}
                                  className="h-full w-full object-contain"
                                />
                              ) : (
                                <span className="font-mono text-[10px] text-slate-400">
                                  {stage.short}
                                </span>
                              )}
                            </div>
                            <span className="text-[10px] font-semibold text-slate-700">
                              {stage.label}
                            </span>
                            <div className="flex items-center gap-1">
                              <button
                                type="button"
                                onClick={() =>
                                  setSpriteCaptureTarget({
                                    entryId: entry.id,
                                    doseKey: stage.key,
                                    label: `${selectedPot?.name || `Potion #${idx + 1}`} — ${stage.label}`,
                                    existing: sprite,
                                  })
                                }
                                className="inline-flex items-center gap-0.5 rounded border border-slate-300 bg-white px-1.5 py-0.5 text-[10px] font-medium text-slate-700 hover:border-teal-700 hover:text-teal-800"
                              >
                                <Crosshair className="h-2.5 w-2.5" />
                                Capturar
                              </button>
                              {sprite && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    updatePotions((prev) => ({
                                      ...prev,
                                      entries: prev.entries.map((item) =>
                                        item.id === entry.id
                                          ? {
                                              ...item,
                                              doseSprites: {
                                                ...item.doseSprites,
                                                [stage.key]: null,
                                              },
                                            }
                                          : item
                                      ),
                                    }))
                                  }
                                  className="rounded p-0.5 text-slate-400 hover:text-red-700"
                                  title="Remover sprite"
                                >
                                  <Trash2 className="h-2.5 w-2.5" />
                                </button>
                              )}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>

                  {/* Prayer Check vs Sip Timer */}
                  <div className="space-y-3 border-t border-slate-200 pt-3">
                    <label className="inline-flex cursor-pointer items-center gap-2 text-xs font-semibold text-slate-800">
                      <input
                        type="checkbox"
                        checked={entry.checkForPrayerPoints}
                        onChange={(e) =>
                          updatePotions((prev) => ({
                            ...prev,
                            entries: prev.entries.map((item) =>
                              item.id === entry.id
                                ? { ...item, checkForPrayerPoints: e.target.checked }
                                : item
                            ),
                          }))
                        }
                        className="h-4 w-4 accent-teal-700"
                      />
                      check for prayer points?
                    </label>

                    {entry.checkForPrayerPoints ? (
                      <div className="flex flex-wrap items-center gap-3 pl-6">
                        <div className="min-w-[240px] flex-1">
                          <label className="mb-1 block text-xs font-semibold text-slate-700">
                            set prayer points bar
                          </label>
                          <select
                            value={entry.prayerBarElementId}
                            onChange={(e) =>
                              updatePotions((prev) => ({
                                ...prev,
                                entries: prev.entries.map((item) =>
                                  item.id === entry.id
                                    ? { ...item, prayerBarElementId: e.target.value }
                                    : item
                                ),
                              }))
                            }
                            className="h-8 w-full rounded-md border border-slate-300 bg-white px-2.5 text-xs text-slate-800 focus:border-teal-700 focus:outline-none"
                          >
                            <option value="">Selecionar elemento (categoria prayer bar)…</option>
                            {prayerBarElements.map((el) => (
                              <option key={el.id} value={el.id}>
                                {el.name}
                              </option>
                            ))}
                          </select>
                          {prayerBarElements.length === 0 && (
                            <p className="mt-1 text-[11px] text-amber-700">
                              Cadastre um elemento do tipo <span className="font-mono">prayer bar</span> em General Configs.
                            </p>
                          )}
                        </div>

                        {selectedPrayerBar?.region && (
                          <img
                            src={selectedPrayerBar.region.thumbnailDataUrl}
                            alt={selectedPrayerBar.name}
                            className="h-8 w-16 rounded border border-slate-300 object-cover"
                          />
                        )}

                        <div className="flex items-center gap-2 text-xs">
                          <span className="font-semibold text-slate-700">if prayer below</span>
                          <input
                            type="number"
                            min={1}
                            max={99}
                            value={entry.prayerBelow}
                            onChange={(e) =>
                              updatePotions((prev) => ({
                                ...prev,
                                entries: prev.entries.map((item) =>
                                  item.id === entry.id
                                    ? {
                                        ...item,
                                        prayerBelow: Math.max(
                                          1,
                                          Math.min(99, Number(e.target.value) || 1)
                                        ),
                                      }
                                    : item
                                ),
                              }))
                            }
                            className="h-8 w-14 rounded-md border border-slate-300 bg-white px-2 text-center font-mono text-xs font-bold tabular-nums"
                          />
                        </div>

                        <div className="flex items-center gap-1.5 rounded border border-slate-200 bg-white px-2.5 py-1 text-xs">
                          <span className="text-slate-500">Prayer lido:</span>
                          <input
                            type="number"
                            min={0}
                            max={999}
                            value={currentPrayer}
                            onChange={(e) =>
                              setCurrentPrayer(Math.max(0, Math.min(999, Number(e.target.value) || 0)))
                            }
                            className={`h-6 w-14 rounded border px-1.5 font-mono text-xs font-bold ${
                              prayerLow
                                ? 'border-sky-500 bg-sky-50 text-sky-900'
                                : 'border-slate-300 bg-white text-slate-800'
                            }`}
                          />
                          {prayerLow && (
                            <span className="rounded bg-sky-600 px-1.5 py-0.5 text-[10px] font-bold text-white">
                              SIP
                            </span>
                          )}
                        </div>
                      </div>
                    ) : (
                      <div className="flex flex-wrap items-center gap-3 pl-6 text-xs">
                        <Timer className="h-4 w-4 text-slate-500" />
                        <label className="font-semibold text-slate-700">sip timer (min)</label>
                        <input
                          type="number"
                          min={0.5}
                          max={120}
                          step={0.5}
                          value={entry.sipTimerMinutes}
                          onChange={(e) =>
                            updatePotions((prev) => ({
                              ...prev,
                              entries: prev.entries.map((item) =>
                                item.id === entry.id
                                  ? {
                                      ...item,
                                      sipTimerMinutes: Math.max(
                                        0.5,
                                        Math.min(120, Number(e.target.value) || 1)
                                      ),
                                    }
                                  : item
                              ),
                            }))
                          }
                          className="h-8 w-20 rounded-md border border-slate-300 bg-white px-2 text-center font-mono text-xs font-bold tabular-nums"
                        />
                        <span className="rounded border border-slate-200 bg-white px-2.5 py-1 font-mono text-xs font-semibold tabular-nums text-slate-700">
                          Próxima dose: {timerSec > 0 ? formatTimerMMSS(timerSec) : 'pronta'}
                        </span>
                      </div>
                    )}
                  </div>

                  {/* Inventory slot ticking boxes for this potion */}
                  <div className="space-y-2 border-t border-slate-200 pt-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-xs font-semibold text-slate-700">
                        Slots do inventário com esta poção ({sortedSlots.length}/{invSlotCount})
                      </span>
                      {sortedSlots.length > 0 && (
                        <span className="font-mono text-[10px] text-slate-500">
                          Ordem de consumo: slots {sortedSlots.join(' → ')}
                        </span>
                      )}
                    </div>
                    {invSlotCount === 0 ? (
                      <p className="text-[11px] text-amber-700">
                        Configure os slots do inventário em Character Config.
                      </p>
                    ) : (
                      <>
                        <div className="grid grid-cols-4 gap-1.5 sm:grid-cols-7 md:grid-cols-10">
                          {Array.from({ length: invSlotCount }, (_, sIdx) => {
                            const slotNum = sIdx + 1;
                            const checked = entry.slotIndices.includes(slotNum);
                            return (
                              <label
                                key={slotNum}
                                className={`flex cursor-pointer items-center justify-center gap-1 rounded border px-1.5 py-1.5 font-mono text-[11px] font-semibold transition-colors ${
                                  checked
                                    ? 'border-indigo-600 bg-indigo-50 text-indigo-900'
                                    : 'border-slate-200 bg-white text-slate-500 hover:bg-slate-50'
                                }`}
                                title={`Slot ${slotNum}`}
                              >
                                <input
                                  type="checkbox"
                                  checked={checked}
                                  onChange={() => togglePotionSlot(entry.id, slotNum)}
                                  className="h-3 w-3 accent-indigo-600"
                                />
                                {slotNum}
                              </label>
                            );
                          })}
                        </div>
                        <p className="text-[11px] text-slate-500">
                          O bot consome cada slot até restar apenas vial vazio (0/4) e então avança em ordem crescente, ignorando vials vazios. Ao retornar do banco com os slots reabastecidos, reinicia do primeiro slot configurado.
                        </p>
                      </>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* ============ PRAYER SECTION ============ */}
      <section className="rounded-lg border border-slate-200 bg-white p-5 shadow-xs">
        <div className="mb-5 flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-4">
          <div className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-md border border-amber-200 bg-amber-50 text-amber-700">
              <Sparkles className="h-4 w-4" />
            </div>
            <div>
              <h2 className="text-sm font-bold text-slate-900">prayer</h2>
              <p className="text-xs text-slate-500">
                Slots ativados pela action <span className="font-mono font-semibold">start prayer</span> e desativados por <span className="font-mono font-semibold">stop prayer</span> na script.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => {
                setPrayerPresetName(`Prayer P${activeSlotIdx + 1}`);
                setPrayerPresetModal('save');
                requestAnimationFrame(() => {
                  prayerPresetInputRef.current?.focus();
                  prayerPresetInputRef.current?.select();
                });
              }}
              className="inline-flex h-8 items-center gap-1.5 rounded-md bg-teal-700 px-3 text-xs font-semibold text-white hover:bg-teal-800"
            >
              <Save className="h-3.5 w-3.5" />
              save configs
            </button>
            <button
              type="button"
              onClick={() => setPrayerPresetModal('load')}
              className="inline-flex h-8 items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 text-xs font-semibold text-slate-800 hover:bg-slate-50"
            >
              <FolderOpen className="h-3.5 w-3.5" />
              load configs
            </button>
          </div>
        </div>

        <div className="space-y-4">
          {/* Linked elements from Character Config */}
          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
            <div
              className={`rounded-md border px-3 py-2 text-xs ${
                openPrayerKeyEl
                  ? 'border-slate-200 bg-slate-50 text-slate-800'
                  : 'border-amber-200 bg-amber-50 text-amber-900'
              }`}
            >
              <div className="text-[10px] font-semibold uppercase tracking-wide text-slate-500">
                open prayer key
              </div>
              <div className="mt-0.5 font-mono text-[11px] font-semibold">
                {openPrayerKeyEl ? openPrayerKeyEl.name : 'Não definido em Character Config'}
              </div>
            </div>

            <div
              className={`rounded-md border px-3 py-2 text-xs ${
                prayerBoxEl
                  ? 'border-slate-200 bg-slate-50 text-slate-800'
                  : 'border-amber-200 bg-amber-50 text-amber-900'
              }`}
            >
              <div className="text-[10px] font-semibold uppercase tracking-wide text-slate-500">
                prayer box position
              </div>
              <div className="mt-0.5 font-mono text-[11px] font-semibold">
                {prayerBoxEl ? prayerBoxEl.name : 'Não definido em Character Config'}
              </div>
            </div>

            <div
              className={`rounded-md border px-3 py-2 text-xs ${
                inventoryKeyEl
                  ? 'border-slate-200 bg-slate-50 text-slate-800'
                  : 'border-amber-200 bg-amber-50 text-amber-900'
              }`}
            >
              <div className="text-[10px] font-semibold uppercase tracking-wide text-slate-500">
                inventory key
              </div>
              <div className="mt-0.5 font-mono text-[11px] font-semibold">
                {inventoryKeyEl ? inventoryKeyEl.name : 'Não definido em Character Config'}
              </div>
            </div>
          </div>

          {/* Prayer slots ticking boxes */}
          <div className="space-y-2.5 border-t border-slate-100 pt-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-3">
                <span className="text-xs font-semibold text-slate-700">
                  choose prayer slots ({sortedPrayerSlots.length}/{prayerSlotCount})
                </span>
                {sortedPrayerSlots.length > 0 && (
                  <span className="font-mono text-[10px] text-slate-500">
                    Ordem: slots {sortedPrayerSlots.join(' → ')}
                  </span>
                )}
              </div>
              {prayerSlotCount > 0 && (
                <div className="flex items-center gap-3 text-[11px]">
                  <button
                    type="button"
                    onClick={() =>
                      updatePrayer((prev) => ({
                        ...prev,
                        prayerSlotIndices: Array.from({ length: prayerSlotCount }, (_, i) => i + 1),
                      }))
                    }
                    className="font-medium text-amber-700 hover:underline"
                  >
                    Marcar todos
                  </button>
                  <button
                    type="button"
                    onClick={() => updatePrayer((prev) => ({ ...prev, prayerSlotIndices: [] }))}
                    className="font-medium text-slate-500 hover:text-red-700 hover:underline"
                  >
                    Limpar
                  </button>
                </div>
              )}
            </div>

            {prayerSlotCount === 0 ? (
              <div className="flex items-center gap-2 rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900">
                <AlertCircle className="h-4 w-4 shrink-0 text-amber-700" />
                Configure <span className="font-mono font-semibold">number of prayer slots</span> para o Personagem {activeSlotIdx + 1} na aba Character Config (função prayer config).
              </div>
            ) : (
              <>
                <div className="grid grid-cols-4 gap-2 sm:grid-cols-7 md:grid-cols-10">
                  {Array.from({ length: prayerSlotCount }, (_, idx) => {
                    const slotNum = idx + 1;
                    const checked = prayerData.prayerSlotIndices.includes(slotNum);
                    return (
                      <label
                        key={slotNum}
                        className={`flex cursor-pointer items-center justify-center gap-1.5 rounded-md border px-2 py-1.5 font-mono text-xs font-semibold transition-colors ${
                          checked
                            ? 'border-amber-600 bg-amber-50 text-amber-900'
                            : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                        }`}
                        title={`Prayer slot ${slotNum}`}
                      >
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => togglePrayerSlot(slotNum)}
                          className="h-3.5 w-3.5 accent-amber-600"
                        />
                        {slotNum}
                      </label>
                    );
                  })}
                </div>
                <div className="space-y-1 rounded-md border border-slate-200 bg-slate-50 px-3 py-2 text-[11px] text-slate-600">
                  <p>
                    <span className="font-mono font-semibold text-slate-800">start prayer:</span>{' '}
                    usa <span className="font-mono">open prayer key</span> → ativa os slots marcados → pressiona <span className="font-mono">inventory key</span> para voltar ao inventário.
                  </p>
                  <p>
                    <span className="font-mono font-semibold text-slate-800">stop prayer:</span>{' '}
                    abre a prayer box → desliga os slots marcados (ordem inversa) → pressiona <span className="font-mono">inventory key</span> para voltar ao inventário.
                  </p>
                </div>
              </>
            )}
          </div>
        </div>
      </section>

      {/* ============ INVENTARIO (LOADOUT / REFILL) SECTION ============ */}
      <InventoryLoadoutSection
        activeSlotIdx={activeSlotIdx}
        config={config}
        healing={slotData.healing}
        potions={slotData.potions}
        loadout={inventoryLoadoutData}
        onUpdateLoadout={(next) =>
          onUpdateSlotHealerInv(activeSlotIdx, {
            ...slotData,
            inventoryLoadout: next,
          })
        }
        onSavePreset={onSaveInventoryLoadoutPreset}
        onDeletePreset={onDeleteInventoryLoadoutPreset}
        onLog={onLog}
      />

      {/* Healing Preset Modal */}
      {healingPresetModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-[2px]"
          role="dialog"
          aria-modal="true"
          onClick={(e) => {
            if (e.target === e.currentTarget) setHealingPresetModal(null);
          }}
        >
          <div className="w-full max-w-md rounded-lg border border-slate-200 bg-white shadow-xl">
            <div className="flex items-center justify-between border-b border-slate-200 px-5 py-3.5">
              <h3 className="text-sm font-semibold text-slate-900">
                {healingPresetModal === 'save' ? 'save configs — Healing' : 'load configs — Healing'}
              </h3>
              <button
                type="button"
                onClick={() => setHealingPresetModal(null)}
                className="rounded p-1 text-slate-500 hover:bg-slate-100"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="p-5">
              {healingPresetModal === 'save' ? (
                <div className="space-y-3">
                  <input
                    ref={healingPresetInputRef}
                    type="text"
                    value={healingPresetName}
                    onChange={(e) => setHealingPresetName(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' && healingPresetName.trim()) {
                        onSaveHealingPreset(healingPresetName.trim(), {
                          ...slotData.healing,
                          foodSlotIndices: [...slotData.healing.foodSlotIndices],
                        });
                        setHealingPresetModal(null);
                      }
                    }}
                    placeholder="Nome do preset de healing"
                    className="h-9 w-full rounded-md border border-slate-300 px-3 text-xs focus:border-teal-700 focus:outline-none"
                  />
                  <div className="flex justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => setHealingPresetModal(null)}
                      className="rounded-md px-3 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-100"
                    >
                      Cancelar
                    </button>
                    <button
                      type="button"
                      disabled={!healingPresetName.trim()}
                      onClick={() => {
                        onSaveHealingPreset(healingPresetName.trim(), {
                          ...slotData.healing,
                          foodSlotIndices: [...slotData.healing.foodSlotIndices],
                        });
                        setHealingPresetModal(null);
                      }}
                      className="rounded-md bg-teal-700 px-4 py-1.5 text-xs font-semibold text-white hover:bg-teal-800 disabled:opacity-45"
                    >
                      Salvar
                    </button>
                  </div>
                </div>
              ) : config.healingPresets.length === 0 ? (
                <p className="py-4 text-center text-xs text-slate-500">
                  Nenhum preset de healing salvo ainda.
                </p>
              ) : (
                <div className="max-h-72 space-y-2 overflow-y-auto">
                  {config.healingPresets.map((preset: HealingPreset) => (
                    <div
                      key={preset.id}
                      className="flex items-center justify-between gap-2 rounded-md border border-slate-200 px-3 py-2 text-xs"
                    >
                      <div>
                        <div className="font-semibold text-slate-900">{preset.name}</div>
                        <div className="font-mono text-[10px] text-slate-500">
                          HP &lt; {preset.data.eatBelowHp} · {preset.data.foodSlotIndices.length}{' '}
                          slots · {preset.savedAt}
                        </div>
                      </div>
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => {
                            updateHealing(() => ({
                              ...preset.data,
                              foodSlotIndices: [...preset.data.foodSlotIndices],
                            }));
                            setHealingPresetModal(null);
                            onLog('success', 'Healing', `Preset "${preset.name}" carregado.`);
                          }}
                          className="rounded bg-teal-700 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-teal-800"
                        >
                          Carregar
                        </button>
                        <button
                          type="button"
                          onClick={() => onDeleteHealingPreset(preset.id)}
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

      {/* Potion Preset Modal */}
      {potionPresetModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-[2px]"
          role="dialog"
          aria-modal="true"
          onClick={(e) => {
            if (e.target === e.currentTarget) setPotionPresetModal(null);
          }}
        >
          <div className="w-full max-w-md rounded-lg border border-slate-200 bg-white shadow-xl">
            <div className="flex items-center justify-between border-b border-slate-200 px-5 py-3.5">
              <h3 className="text-sm font-semibold text-slate-900">
                {potionPresetModal === 'save'
                  ? 'save config — Potions / Boosts'
                  : 'load config — Potions / Boosts'}
              </h3>
              <button
                type="button"
                onClick={() => setPotionPresetModal(null)}
                className="rounded p-1 text-slate-500 hover:bg-slate-100"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="p-5">
              {potionPresetModal === 'save' ? (
                <div className="space-y-3">
                  <input
                    ref={potionPresetInputRef}
                    type="text"
                    value={potionPresetName}
                    onChange={(e) => setPotionPresetName(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' && potionPresetName.trim()) {
                        onSavePotionPreset(potionPresetName.trim(), {
                          numberOfPotions: slotData.potions.numberOfPotions,
                          entries: slotData.potions.entries.map((ent) => ({
                            ...ent,
                            slotIndices: [...ent.slotIndices],
                            doseSprites: { ...ent.doseSprites },
                          })),
                        });
                        setPotionPresetModal(null);
                      }
                    }}
                    placeholder="Nome do preset de potions/boosts"
                    className="h-9 w-full rounded-md border border-slate-300 px-3 text-xs focus:border-teal-700 focus:outline-none"
                  />
                  <div className="flex justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => setPotionPresetModal(null)}
                      className="rounded-md px-3 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-100"
                    >
                      Cancelar
                    </button>
                    <button
                      type="button"
                      disabled={!potionPresetName.trim()}
                      onClick={() => {
                        onSavePotionPreset(potionPresetName.trim(), {
                          numberOfPotions: slotData.potions.numberOfPotions,
                          entries: slotData.potions.entries.map((ent) => ({
                            ...ent,
                            slotIndices: [...ent.slotIndices],
                            doseSprites: { ...ent.doseSprites },
                          })),
                        });
                        setPotionPresetModal(null);
                      }}
                      className="rounded-md bg-teal-700 px-4 py-1.5 text-xs font-semibold text-white hover:bg-teal-800 disabled:opacity-45"
                    >
                      Salvar
                    </button>
                  </div>
                </div>
              ) : config.potionPresets.length === 0 ? (
                <p className="py-4 text-center text-xs text-slate-500">
                  Nenhum preset de potions/boosts salvo ainda.
                </p>
              ) : (
                <div className="max-h-72 space-y-2 overflow-y-auto">
                  {config.potionPresets.map((preset: PotionPreset) => (
                    <div
                      key={preset.id}
                      className="flex items-center justify-between gap-2 rounded-md border border-slate-200 px-3 py-2 text-xs"
                    >
                      <div>
                        <div className="font-semibold text-slate-900">{preset.name}</div>
                        <div className="font-mono text-[10px] text-slate-500">
                          {preset.data.numberOfPotions} poção(ões) · {preset.savedAt}
                        </div>
                      </div>
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => {
                            updatePotions(() => ({
                              numberOfPotions: preset.data.numberOfPotions,
                              entries: preset.data.entries.map((ent) => ({
                                ...ent,
                                slotIndices: [...ent.slotIndices],
                                doseSprites: { ...ent.doseSprites },
                              })),
                            }));
                            setPotionPresetModal(null);
                            onLog('success', 'Potions', `Preset "${preset.name}" carregado.`);
                          }}
                          className="rounded bg-teal-700 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-teal-800"
                        >
                          Carregar
                        </button>
                        <button
                          type="button"
                          onClick={() => onDeletePotionPreset(preset.id)}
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

      {/* Prayer Preset Modal */}
      {prayerPresetModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-[2px]"
          role="dialog"
          aria-modal="true"
          onClick={(e) => {
            if (e.target === e.currentTarget) setPrayerPresetModal(null);
          }}
        >
          <div className="w-full max-w-md rounded-lg border border-slate-200 bg-white shadow-xl">
            <div className="flex items-center justify-between border-b border-slate-200 px-5 py-3.5">
              <h3 className="text-sm font-semibold text-slate-900">
                {prayerPresetModal === 'save' ? 'save configs — Prayer' : 'load configs — Prayer'}
              </h3>
              <button
                type="button"
                onClick={() => setPrayerPresetModal(null)}
                className="rounded p-1 text-slate-500 hover:bg-slate-100"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="p-5">
              {prayerPresetModal === 'save' ? (
                <div className="space-y-3">
                  <input
                    ref={prayerPresetInputRef}
                    type="text"
                    value={prayerPresetName}
                    onChange={(e) => setPrayerPresetName(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' && prayerPresetName.trim()) {
                        onSaveHealerPrayerPreset(prayerPresetName.trim(), {
                          prayerSlotIndices: [...prayerData.prayerSlotIndices],
                        });
                        setPrayerPresetModal(null);
                      }
                    }}
                    placeholder="Nome do preset de prayer"
                    className="h-9 w-full rounded-md border border-slate-300 px-3 text-xs focus:border-teal-700 focus:outline-none"
                  />
                  <div className="flex justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => setPrayerPresetModal(null)}
                      className="rounded-md px-3 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-100"
                    >
                      Cancelar
                    </button>
                    <button
                      type="button"
                      disabled={!prayerPresetName.trim()}
                      onClick={() => {
                        onSaveHealerPrayerPreset(prayerPresetName.trim(), {
                          prayerSlotIndices: [...prayerData.prayerSlotIndices],
                        });
                        setPrayerPresetModal(null);
                      }}
                      className="rounded-md bg-teal-700 px-4 py-1.5 text-xs font-semibold text-white hover:bg-teal-800 disabled:opacity-45"
                    >
                      Salvar
                    </button>
                  </div>
                </div>
              ) : config.healerPrayerPresets.length === 0 ? (
                <p className="py-4 text-center text-xs text-slate-500">
                  Nenhum preset de prayer salvo ainda.
                </p>
              ) : (
                <div className="max-h-72 space-y-2 overflow-y-auto">
                  {config.healerPrayerPresets.map((preset: HealerPrayerPreset) => (
                    <div
                      key={preset.id}
                      className="flex items-center justify-between gap-2 rounded-md border border-slate-200 px-3 py-2 text-xs"
                    >
                      <div>
                        <div className="font-semibold text-slate-900">{preset.name}</div>
                        <div className="font-mono text-[10px] text-slate-500">
                          {preset.data.prayerSlotIndices.length} slot(s) · {preset.savedAt}
                        </div>
                      </div>
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => {
                            updatePrayer(() => ({
                              prayerSlotIndices: [...preset.data.prayerSlotIndices],
                            }));
                            setPrayerPresetModal(null);
                            onLog('success', 'Prayer', `Preset "${preset.name}" carregado.`);
                          }}
                          className="rounded bg-teal-700 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-teal-800"
                        >
                          Carregar
                        </button>
                        <button
                          type="button"
                          onClick={() => onDeleteHealerPrayerPreset(preset.id)}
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

      {/* Live Desktop Capture Modal for Potion Dose Stage Sprites */}
      {spriteCaptureTarget && (
        <StepMarkModal
          isOpen={true}
          titlePrefix="capturar sprite"
          stepLabel={spriteCaptureTarget.label}
          existingRegion={spriteCaptureTarget.existing}
          onClose={() => setSpriteCaptureTarget(null)}
          onSave={(region) => {
            updatePotions((prev) => ({
              ...prev,
              entries: prev.entries.map((item) =>
                item.id === spriteCaptureTarget.entryId
                  ? {
                      ...item,
                      doseSprites: {
                        ...item.doseSprites,
                        [spriteCaptureTarget.doseKey]: region,
                      },
                    }
                  : item
              ),
            }));
            onLog('success', 'Potions', `Sprite salva para "${spriteCaptureTarget.label}".`);
            setSpriteCaptureTarget(null);
          }}
        />
      )}
    </div>
  );
};
