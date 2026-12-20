import React, { useMemo, useRef, useState } from 'react';
import {
  Backpack,
  Save,
  FolderOpen,
  Trash2,
  X,
  RefreshCw,
  AlertCircle,
  CopyCheck,
  CheckCircle2,
  Utensils,
  FlaskConical,
  Package,
} from 'lucide-react';
import {
  GameItem,
  GeneralConfigState,
  HealingConfig,
  InventoryLoadoutConfig,
  InventoryLoadoutPreset,
  InventoryLoadoutSlot,
  InventorySlotMode,
  PotionBoostConfig,
} from '../types';

interface InventoryLoadoutSectionProps {
  activeSlotIdx: number;
  config: GeneralConfigState;
  healing: HealingConfig;
  potions: PotionBoostConfig;
  loadout: InventoryLoadoutConfig;
  onUpdateLoadout: (next: InventoryLoadoutConfig) => void;
  onSavePreset: (name: string, data: InventoryLoadoutConfig) => void;
  onDeletePreset: (presetId: string) => void;
  onLog: (level: 'info' | 'success' | 'warning' | 'error', source: string, message: string) => void;
}

const MODE_META: Record<
  InventorySlotMode,
  { label: string; short: string; cardClass: string; badgeClass: string }
> = {
  empty: {
    label: 'Vazio (deixar livre)',
    short: 'Vazio',
    cardClass: 'border-dashed border-slate-300 bg-slate-50/70 text-slate-500 hover:border-slate-400',
    badgeClass: 'bg-slate-200 text-slate-600',
  },
  food: {
    label: 'Food (Healing)',
    short: 'Food',
    cardClass: 'border-rose-300 bg-rose-50/80 text-rose-900 hover:border-rose-400',
    badgeClass: 'bg-rose-200/80 text-rose-900',
  },
  potion: {
    label: 'Potion / Boost',
    short: 'Potion',
    cardClass: 'border-indigo-300 bg-indigo-50/80 text-indigo-900 hover:border-indigo-400',
    badgeClass: 'bg-indigo-200/80 text-indigo-900',
  },
  item: {
    label: 'Outro Item',
    short: 'Item',
    cardClass: 'border-teal-300 bg-teal-50/80 text-teal-900 hover:border-teal-400',
    badgeClass: 'bg-teal-200/80 text-teal-900',
  },
};

function createEmptyLoadoutSlot(slotIndex: number): InventoryLoadoutSlot {
  return {
    slotIndex,
    mode: 'empty',
    itemId: '',
    potionEntryId: '',
    bankPage: 0,
    bankSlot: 0,
    quantity: '1',
    note: '',
  };
}

export const InventoryLoadoutSection: React.FC<InventoryLoadoutSectionProps> = ({
  activeSlotIdx,
  config,
  healing,
  potions,
  loadout,
  onUpdateLoadout,
  onSavePreset,
  onDeletePreset,
  onLog,
}) => {
  const [selectedSlotNum, setSelectedSlotNum] = useState<number>(1);
  const [presetModal, setPresetModal] = useState<'save' | 'load' | null>(null);
  const [presetName, setPresetName] = useState('');
  const presetInputRef = useRef<HTMLInputElement | null>(null);

  const invConfig = config.inventoryConfigs[activeSlotIdx];
  const bankConfig = config.bankConfigs[activeSlotIdx];
  const invSlotCount = invConfig?.numberOfInvSlots ?? 0;
  const bankPageCount = bankConfig?.numberOfBankPages ?? 0;
  const bankSlotsPerPage = bankConfig?.numberOfBankSlotsPerPage ?? 0;

  const slotMap = useMemo(() => {
    const map = new Map<number, InventoryLoadoutSlot>();
    for (const s of loadout.slots) {
      map.set(s.slotIndex, s);
    }
    return map;
  }, [loadout.slots]);

  const getSlotRecord = (slotNum: number): InventoryLoadoutSlot =>
    slotMap.get(slotNum) ?? createEmptyLoadoutSlot(slotNum);

  const effectiveSelectedSlot =
    invSlotCount > 0 ? Math.max(1, Math.min(invSlotCount, selectedSlotNum)) : 1;
  const currentSlot = getSlotRecord(effectiveSelectedSlot);

  const updateSlot = (slotNum: number, patch: Partial<InventoryLoadoutSlot>) => {
    const base = getSlotRecord(slotNum);
    const updated: InventoryLoadoutSlot = { ...base, ...patch, slotIndex: slotNum };
    const others = loadout.slots.filter((s) => s.slotIndex !== slotNum);
    const nextSlots = [...others, updated].sort((a, b) => a.slotIndex - b.slotIndex);
    onUpdateLoadout({ slots: nextSlots });
  };

  // Detect overlaps between Healing food slots and Potion entries
  const conflicts = useMemo(() => {
    const owners = new Map<number, string[]>();
    for (const s of healing.foodSlotIndices) {
      if (s < 1 || s > invSlotCount) continue;
      owners.set(s, [...(owners.get(s) ?? []), 'Food']);
    }
    potions.entries.forEach((ent, idx) => {
      const potItem = config.gameItems.find((i) => i.id === ent.itemId);
      const label = potItem?.name || `Potion #${idx + 1}`;
      for (const s of ent.slotIndices) {
        if (s < 1 || s > invSlotCount) continue;
        owners.set(s, [...(owners.get(s) ?? []), label]);
      }
    });
    const list: Array<{ slotNum: number; labels: string[] }> = [];
    owners.forEach((labels, slotNum) => {
      if (labels.length > 1) list.push({ slotNum, labels });
    });
    return list.sort((a, b) => a.slotNum - b.slotNum);
  }, [healing.foodSlotIndices, potions.entries, config.gameItems, invSlotCount]);

  // Resolve display info (name & thumbnail) for any slot
  const resolveSlotVisual = (slot: InventoryLoadoutSlot): { name: string; thumb: string | null } => {
    if (slot.mode === 'empty') return { name: 'Vazio', thumb: null };
    if (slot.mode === 'food') {
      const foodItem = config.gameItems.find(
        (i) => i.id === (slot.itemId || healing.foodItemId)
      );
      return {
        name: foodItem?.name || 'Food (Healing)',
        thumb: foodItem?.region?.thumbnailDataUrl ?? null,
      };
    }
    if (slot.mode === 'potion') {
      const potEntry =
        potions.entries.find((e) => e.id === slot.potionEntryId) ??
        potions.entries.find((e) => e.slotIndices.includes(slot.slotIndex));
      const potItem = config.gameItems.find(
        (i) => i.id === (potEntry?.itemId || slot.itemId)
      );
      return {
        name: potItem?.name || 'Potion / Boost',
        thumb:
          potEntry?.doseSprites.dose4?.thumbnailDataUrl ||
          potItem?.region?.thumbnailDataUrl ||
          null,
      };
    }
    const item: GameItem | undefined = config.gameItems.find((i) => i.id === slot.itemId);
    return {
      name: item?.name || 'Item não selecionado',
      thumb: item?.region?.thumbnailDataUrl ?? null,
    };
  };

  // Sync automatically from Healer/Inv Food & Potion slots while preserving bank page/slot choices
  const handleSyncFromHealerPotions = () => {
    if (invSlotCount === 0) {
      onLog('warning', 'Inventario', 'Configure number of inv slots em Character Config.');
      return;
    }
    const nextMap = new Map<number, InventoryLoadoutSlot>();
    for (let s = 1; s <= invSlotCount; s += 1) {
      const existing = slotMap.get(s);
      if (existing) {
        nextMap.set(s, { ...existing });
      }
    }

    let foodApplied = 0;
    for (const s of healing.foodSlotIndices) {
      if (s < 1 || s > invSlotCount) continue;
      const prev = nextMap.get(s) ?? createEmptyLoadoutSlot(s);
      nextMap.set(s, {
        ...prev,
        slotIndex: s,
        mode: 'food',
        itemId: healing.foodItemId,
        potionEntryId: '',
      });
      foodApplied += 1;
    }

    let potApplied = 0;
    for (const ent of potions.entries) {
      for (const s of ent.slotIndices) {
        if (s < 1 || s > invSlotCount) continue;
        const prev = nextMap.get(s) ?? createEmptyLoadoutSlot(s);
        nextMap.set(s, {
          ...prev,
          slotIndex: s,
          mode: 'potion',
          itemId: ent.itemId,
          potionEntryId: ent.id,
        });
        potApplied += 1;
      }
    }

    const nextSlots = Array.from(nextMap.values()).sort((a, b) => a.slotIndex - b.slotIndex);
    onUpdateLoadout({ slots: nextSlots });
    onLog(
      'success',
      'Inventario',
      `Sincronizado com Food (${foodApplied} slot(s)) e Potions (${potApplied} slot(s)).`
    );
  };

  // Propagate bankPage, bankSlot, and quantity to all slots sharing the same mode + item/potion
  const handlePropagateBankToSameItems = () => {
    if (currentSlot.mode === 'empty') return;
    let updatedCount = 0;
    const nextMap = new Map<number, InventoryLoadoutSlot>();
    for (const s of loadout.slots) {
      nextMap.set(s.slotIndex, { ...s });
    }
    for (let s = 1; s <= invSlotCount; s += 1) {
      if (s === effectiveSelectedSlot) continue;
      const target = nextMap.get(s);
      if (!target || target.mode !== currentSlot.mode) continue;
      const matches =
        currentSlot.mode === 'food'
          ? true
          : currentSlot.mode === 'potion'
          ? target.potionEntryId === currentSlot.potionEntryId ||
            (currentSlot.itemId !== '' && target.itemId === currentSlot.itemId)
          : currentSlot.itemId !== '' && target.itemId === currentSlot.itemId;
      if (matches) {
        nextMap.set(s, {
          ...target,
          bankPage: currentSlot.bankPage,
          bankSlot: currentSlot.bankSlot,
          quantity: currentSlot.quantity,
        });
        updatedCount += 1;
      }
    }
    const nextSlots = Array.from(nextMap.values()).sort((a, b) => a.slotIndex - b.slotIndex);
    onUpdateLoadout({ slots: nextSlots });
    onLog(
      'success',
      'Inventario',
      `Página/slot do banco aplicado a mais ${updatedCount} slot(s) do mesmo item.`
    );
  };

  const allSlotsNormalized = useMemo(
    () => Array.from({ length: invSlotCount }, (_, idx) => getSlotRecord(idx + 1)),
    [invSlotCount, slotMap]
  );

  const stats = useMemo(() => {
    let food = 0;
    let potion = 0;
    let item = 0;
    let empty = 0;
    let withBank = 0;
    for (const s of allSlotsNormalized) {
      if (s.mode === 'food') food += 1;
      else if (s.mode === 'potion') potion += 1;
      else if (s.mode === 'item') item += 1;
      else empty += 1;
      if (s.mode !== 'empty' && s.bankPage > 0 && s.bankSlot > 0) withBank += 1;
    }
    return { food, potion, item, empty, nonEmpty: food + potion + item, withBank };
  }, [allSlotsNormalized]);

  const refillOrder = useMemo(
    () => allSlotsNormalized.filter((s) => s.mode !== 'empty'),
    [allSlotsNormalized]
  );
  const emptySlotNumbers = useMemo(
    () => allSlotsNormalized.filter((s) => s.mode === 'empty').map((s) => s.slotIndex),
    [allSlotsNormalized]
  );

  const selectedBankPageObj =
    currentSlot.bankPage > 0 ? bankConfig?.pages?.[currentSlot.bankPage - 1] : undefined;
  const selectedBankPageEl = config.essentialElements.find(
    (el) => el.id === selectedBankPageObj?.pageElementId
  );
  const selectedBankSlotElId =
    currentSlot.bankSlot > 0
      ? selectedBankPageObj?.slotElementIds?.[currentSlot.bankSlot - 1]
      : undefined;
  const selectedBankSlotEl = config.essentialElements.find(
    (el) => el.id === selectedBankSlotElId
  );

  return (
    <section className="rounded-lg border border-slate-200 bg-white p-5 shadow-xs">
      {/* Header */}
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-4">
        <div className="flex items-center gap-2.5">
          <div className="flex h-8 w-8 items-center justify-center rounded-md border border-teal-200 bg-teal-50 text-teal-700">
            <Backpack className="h-4 w-4" />
          </div>
          <div>
            <h2 className="text-sm font-bold text-slate-900">inventario</h2>
            <p className="text-xs text-slate-500">
              Mapa completo da mochila usado pelo <span className="font-mono font-semibold">refill waypoint</span>: retira cada item da página/slot exato do banco na ordem configurada e mantém vazios os slots livres.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleSyncFromHealerPotions}
            className="inline-flex h-8 items-center gap-1.5 rounded-md border border-indigo-300 bg-indigo-50 px-3 text-xs font-semibold text-indigo-800 hover:bg-indigo-100"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            Sincronizar Food/Potions
          </button>
          <button
            type="button"
            onClick={() => {
              setPresetName(`Inventario P${activeSlotIdx + 1}`);
              setPresetModal('save');
              requestAnimationFrame(() => {
                presetInputRef.current?.focus();
                presetInputRef.current?.select();
              });
            }}
            className="inline-flex h-8 items-center gap-1.5 rounded-md bg-teal-700 px-3 text-xs font-semibold text-white hover:bg-teal-800"
          >
            <Save className="h-3.5 w-3.5" />
            save configs
          </button>
          <button
            type="button"
            onClick={() => setPresetModal('load')}
            className="inline-flex h-8 items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 text-xs font-semibold text-slate-800 hover:bg-slate-50"
          >
            <FolderOpen className="h-3.5 w-3.5" />
            load configs
          </button>
        </div>
      </div>

      {invSlotCount === 0 ? (
        <div className="flex items-center gap-2 rounded-md border border-amber-200 bg-amber-50 px-3 py-3 text-xs text-amber-900">
          <AlertCircle className="h-4 w-4 shrink-0 text-amber-700" />
          Configure <span className="font-mono font-semibold">number of inv slots</span> para o Personagem {activeSlotIdx + 1} na aba Character Config (função inventory).
        </div>
      ) : (
        <div className="space-y-5">
          {/* Summary counts */}
          <div className="flex flex-wrap items-center gap-2 text-[11px]">
            <span className="rounded border border-rose-200 bg-rose-50 px-2.5 py-1 font-semibold text-rose-800">
              Food: {stats.food}
            </span>
            <span className="rounded border border-indigo-200 bg-indigo-50 px-2.5 py-1 font-semibold text-indigo-800">
              Potions: {stats.potion}
            </span>
            <span className="rounded border border-teal-200 bg-teal-50 px-2.5 py-1 font-semibold text-teal-800">
              Outros itens: {stats.item}
            </span>
            <span className="rounded border border-slate-200 bg-slate-100 px-2.5 py-1 font-semibold text-slate-700">
              Vazios: {stats.empty}
            </span>
            <span
              className={`inline-flex items-center gap-1 rounded border px-2.5 py-1 font-semibold ${
                stats.nonEmpty > 0 && stats.withBank === stats.nonEmpty
                  ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                  : 'border-amber-200 bg-amber-50 text-amber-800'
              }`}
            >
              {stats.nonEmpty > 0 && stats.withBank === stats.nonEmpty ? (
                <CheckCircle2 className="h-3.5 w-3.5" />
              ) : (
                <AlertCircle className="h-3.5 w-3.5" />
              )}
              Banco mapeado: {stats.withBank}/{stats.nonEmpty}
            </span>
          </div>

          {conflicts.length > 0 && (
            <div className="flex items-start gap-2 rounded-md border border-amber-300 bg-amber-50 px-3 py-2 text-xs text-amber-900">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" />
              <div>
                <strong>Conflito de slots detectado:</strong>{' '}
                {conflicts.map((c) => `slot #${c.slotNum} (${c.labels.join(' + ')})`).join(', ')}. Ajuste em Healing ou Potions/Boosts antes de sincronizar.
              </div>
            </div>
          )}

          {/* Inventory Grid */}
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4 md:grid-cols-7">
            {allSlotsNormalized.map((slot) => {
              const meta = MODE_META[slot.mode];
              const visual = resolveSlotVisual(slot);
              const isSelected = slot.slotIndex === effectiveSelectedSlot;
              const missingBank =
                slot.mode !== 'empty' && (slot.bankPage <= 0 || slot.bankSlot <= 0);

              return (
                <button
                  key={slot.slotIndex}
                  type="button"
                  onClick={() => setSelectedSlotNum(slot.slotIndex)}
                  className={`flex flex-col items-center gap-1 rounded-md border p-2 text-center transition-all ${meta.cardClass} ${
                    isSelected ? 'ring-2 ring-teal-600 ring-offset-1' : ''
                  }`}
                >
                  <div className="flex w-full items-center justify-between text-[10px] font-bold">
                    <span className="font-mono">#{slot.slotIndex}</span>
                    <span className={`rounded px-1 py-0.5 text-[9px] ${meta.badgeClass}`}>
                      {meta.short}
                    </span>
                  </div>

                  <div className="flex h-9 w-9 items-center justify-center overflow-hidden rounded border border-slate-200/80 bg-white/80">
                    {visual.thumb ? (
                      <img
                        src={visual.thumb}
                        alt={visual.name}
                        className="h-full w-full object-contain"
                      />
                    ) : slot.mode === 'food' ? (
                      <Utensils className="h-4 w-4 text-rose-400" />
                    ) : slot.mode === 'potion' ? (
                      <FlaskConical className="h-4 w-4 text-indigo-400" />
                    ) : slot.mode === 'item' ? (
                      <Package className="h-4 w-4 text-teal-500" />
                    ) : (
                      <span className="font-mono text-[9px] text-slate-400">—</span>
                    )}
                  </div>

                  <span className="w-full truncate text-[10px] font-medium">
                    {visual.name}
                  </span>

                  {slot.mode !== 'empty' && (
                    <span
                      className={`font-mono text-[9px] font-semibold ${
                        missingBank ? 'text-amber-700' : 'text-slate-600'
                      }`}
                    >
                      {missingBank
                        ? 'Banco?'
                        : `P${slot.bankPage}·S${slot.bankSlot}`}
                    </span>
                  )}
                </button>
              );
            })}
          </div>

          {/* Selected Slot Editor Panel */}
          <div className="space-y-4 rounded-lg border border-slate-200 bg-slate-50/70 p-4 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 pb-3">
              <div className="flex items-center gap-2">
                <span className="rounded bg-slate-900 px-2 py-0.5 font-mono text-[11px] font-bold text-white">
                  Slot #{effectiveSelectedSlot}
                </span>
                <span className="font-semibold text-slate-800">
                  {resolveSlotVisual(currentSlot).name}
                </span>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {currentSlot.mode !== 'empty' && (
                  <button
                    type="button"
                    onClick={handlePropagateBankToSameItems}
                    className="inline-flex items-center gap-1 rounded border border-teal-300 bg-teal-50 px-2.5 py-1 text-[11px] font-semibold text-teal-800 hover:bg-teal-100"
                  >
                    <CopyCheck className="h-3.5 w-3.5" />
                    Aplicar banco aos slots iguais
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => updateSlot(effectiveSelectedSlot, createEmptyLoadoutSlot(effectiveSelectedSlot))}
                  className="rounded border border-slate-300 bg-white px-2.5 py-1 text-[11px] font-medium text-slate-600 hover:border-red-200 hover:bg-red-50 hover:text-red-700"
                >
                  Deixar vazio
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
              {/* Mode */}
              <label className="space-y-1">
                <span className="font-semibold text-slate-700">Tipo do slot</span>
                <select
                  value={currentSlot.mode}
                  onChange={(e) => {
                    const nextMode = e.target.value as InventorySlotMode;
                    updateSlot(effectiveSelectedSlot, {
                      mode: nextMode,
                      itemId:
                        nextMode === 'food'
                          ? healing.foodItemId
                          : nextMode === 'empty'
                          ? ''
                          : currentSlot.itemId,
                      potionEntryId:
                        nextMode === 'potion'
                          ? potions.entries[0]?.id ?? ''
                          : '',
                    });
                  }}
                  className="h-9 w-full rounded-md border border-slate-300 bg-white px-2.5"
                >
                  {(Object.keys(MODE_META) as InventorySlotMode[]).map((m) => (
                    <option key={m} value={m}>
                      {MODE_META[m].label}
                    </option>
                  ))}
                </select>
              </label>

              {/* Linked item / potion entry selector */}
              {currentSlot.mode === 'potion' && (
                <label className="space-y-1">
                  <span className="font-semibold text-slate-700">Poção vinculada</span>
                  <select
                    value={currentSlot.potionEntryId}
                    onChange={(e) => {
                      const ent = potions.entries.find((p) => p.id === e.target.value);
                      updateSlot(effectiveSelectedSlot, {
                        potionEntryId: e.target.value,
                        itemId: ent?.itemId ?? '',
                      });
                    }}
                    className="h-9 w-full rounded-md border border-slate-300 bg-white px-2.5"
                  >
                    <option value="">— Selecionar poção —</option>
                    {potions.entries.map((ent, idx) => {
                      const potItem = config.gameItems.find((i) => i.id === ent.itemId);
                      return (
                        <option key={ent.id} value={ent.id}>
                          Potion #{idx + 1}: {potItem?.name || 'Sem item'}
                        </option>
                      );
                    })}
                  </select>
                </label>
              )}

              {currentSlot.mode === 'item' && (
                <label className="space-y-1">
                  <span className="font-semibold text-slate-700">Item da lista geral</span>
                  <select
                    value={currentSlot.itemId}
                    onChange={(e) =>
                      updateSlot(effectiveSelectedSlot, { itemId: e.target.value })
                    }
                    className="h-9 w-full rounded-md border border-slate-300 bg-white px-2.5"
                  >
                    <option value="">— Selecionar item —</option>
                    {config.gameItems.map((item) => (
                      <option key={item.id} value={item.id}>
                        {item.name} ({item.category})
                      </option>
                    ))}
                  </select>
                </label>
              )}

              {currentSlot.mode === 'food' && (
                <div className="space-y-1">
                  <span className="font-semibold text-slate-700">Food configurada</span>
                  <div className="flex h-9 items-center rounded-md border border-rose-200 bg-rose-50 px-2.5 text-rose-900">
                    {config.gameItems.find((i) => i.id === healing.foodItemId)?.name ||
                      'Selecione a food em Healing'}
                  </div>
                </div>
              )}

              {/* Bank Page */}
              {currentSlot.mode !== 'empty' && (
                <label className="space-y-1">
                  <span className="font-semibold text-slate-700">
                    Página do banco {bankPageCount > 0 ? `(1–${bankPageCount})` : ''}
                  </span>
                  <input
                    type="number"
                    min={0}
                    max={bankPageCount > 0 ? bankPageCount : 20}
                    value={currentSlot.bankPage}
                    onChange={(e) =>
                      updateSlot(effectiveSelectedSlot, {
                        bankPage: Math.max(
                          0,
                          Math.min(bankPageCount > 0 ? bankPageCount : 20, Number(e.target.value) || 0)
                        ),
                      })
                    }
                    className="h-9 w-full rounded-md border border-slate-300 bg-white px-2.5 font-mono"
                  />
                  {selectedBankPageEl && (
                    <span className="block truncate text-[10px] text-slate-500">
                      Element: {selectedBankPageEl.name}
                    </span>
                  )}
                </label>
              )}

              {/* Bank Slot */}
              {currentSlot.mode !== 'empty' && (
                <label className="space-y-1">
                  <span className="font-semibold text-slate-700">
                    Slot do banco {bankSlotsPerPage > 0 ? `(1–${bankSlotsPerPage})` : ''}
                  </span>
                  <input
                    type="number"
                    min={0}
                    max={bankSlotsPerPage > 0 ? bankSlotsPerPage : 60}
                    value={currentSlot.bankSlot}
                    onChange={(e) =>
                      updateSlot(effectiveSelectedSlot, {
                        bankSlot: Math.max(
                          0,
                          Math.min(
                            bankSlotsPerPage > 0 ? bankSlotsPerPage : 60,
                            Number(e.target.value) || 0
                          )
                        ),
                      })
                    }
                    className="h-9 w-full rounded-md border border-slate-300 bg-white px-2.5 font-mono"
                  />
                  {selectedBankSlotEl && (
                    <span className="block truncate text-[10px] text-slate-500">
                      Element: {selectedBankSlotEl.name}
                    </span>
                  )}
                </label>
              )}
            </div>

            {currentSlot.mode !== 'empty' && (
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-[140px_1fr]">
                <label className="space-y-1">
                  <span className="font-semibold text-slate-700">Quantidade</span>
                  <input
                    type="text"
                    value={currentSlot.quantity}
                    onChange={(e) =>
                      updateSlot(effectiveSelectedSlot, { quantity: e.target.value })
                    }
                    placeholder="1, 100, all"
                    className="h-8 w-full rounded-md border border-slate-300 bg-white px-2.5 font-mono"
                  />
                </label>
                <label className="space-y-1">
                  <span className="font-semibold text-slate-700">Observação (opcional)</span>
                  <input
                    type="text"
                    value={currentSlot.note}
                    onChange={(e) =>
                      updateSlot(effectiveSelectedSlot, { note: e.target.value })
                    }
                    placeholder="Ex: retirar 1 antes de ir para hunt"
                    className="h-8 w-full rounded-md border border-slate-300 bg-white px-2.5"
                  />
                </label>
              </div>
            )}

            {bankPageCount === 0 && (
              <p className="text-[11px] text-amber-700">
                Dica: configure <span className="font-mono font-semibold">number of bank pages</span> e <span className="font-mono font-semibold">slots per page</span> em Character Config (função depot/bank) para vincular automaticamente os elements das páginas e slots.
              </p>
            )}
          </div>

          {/* Ordered Refill Withdrawal Preview */}
          <div className="space-y-2 border-t border-slate-100 pt-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-xs font-bold text-slate-800">
                Ordem de retirada no banco (refill waypoint)
              </h3>
              <span className="font-mono text-[10px] text-slate-500">
                {refillOrder.length} retirada(s) · {emptySlotNumbers.length} slot(s) vazio(s)
              </span>
            </div>

            {refillOrder.length === 0 ? (
              <p className="rounded-md border border-dashed border-slate-300 bg-slate-50 py-4 text-center text-xs text-slate-500">
                Todos os {invSlotCount} slots estão definidos como vazios. Clique em um slot acima ou em <strong>Sincronizar Food/Potions</strong> para montar o loadout.
              </p>
            ) : (
              <div className="max-h-56 overflow-y-auto rounded-md border border-slate-200">
                <table className="w-full text-left text-[11px]">
                  <thead className="sticky top-0 bg-slate-100 text-[10px] font-semibold uppercase text-slate-600">
                    <tr>
                      <th className="px-3 py-1.5">Slot Inv</th>
                      <th className="px-3 py-1.5">Tipo</th>
                      <th className="px-3 py-1.5">Item</th>
                      <th className="px-3 py-1.5">Banco (Página · Slot)</th>
                      <th className="px-3 py-1.5">Qtd</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 bg-white">
                    {refillOrder.map((s) => {
                      const vis = resolveSlotVisual(s);
                      const ok = s.bankPage > 0 && s.bankSlot > 0;
                      return (
                        <tr
                          key={s.slotIndex}
                          onClick={() => setSelectedSlotNum(s.slotIndex)}
                          className="cursor-pointer hover:bg-slate-50"
                        >
                          <td className="px-3 py-1.5 font-mono font-bold text-slate-800">
                            #{s.slotIndex}
                          </td>
                          <td className="px-3 py-1.5">
                            <span
                              className={`rounded px-1.5 py-0.5 text-[10px] font-semibold ${MODE_META[s.mode].badgeClass}`}
                            >
                              {MODE_META[s.mode].short}
                            </span>
                          </td>
                          <td className="px-3 py-1.5 font-medium text-slate-800">
                            {vis.name}
                          </td>
                          <td
                            className={`px-3 py-1.5 font-mono ${
                              ok ? 'text-slate-700' : 'font-semibold text-amber-700'
                            }`}
                          >
                            {ok
                              ? `Página ${s.bankPage} · Slot ${s.bankSlot}`
                              : 'Não definido'}
                          </td>
                          <td className="px-3 py-1.5 font-mono text-slate-600">
                            {s.quantity || '1'}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}

            {emptySlotNumbers.length > 0 && (
              <p className="text-[11px] text-slate-500">
                <strong className="text-slate-700">Slots mantidos vazios:</strong>{' '}
                <span className="font-mono">
                  {emptySlotNumbers.map((n) => `#${n}`).join(', ')}
                </span>
              </p>
            )}
          </div>
        </div>
      )}

      {/* Save / Load Inventory Loadout Preset Modal */}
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
                {presetModal === 'save'
                  ? 'save configs — Inventario'
                  : 'load configs — Inventario'}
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
                        onSavePreset(presetName.trim(), {
                          slots: loadout.slots.map((s) => ({ ...s })),
                        });
                        setPresetModal(null);
                      }
                    }}
                    placeholder="Nome do preset de inventário"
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
                        onSavePreset(presetName.trim(), {
                          slots: loadout.slots.map((s) => ({ ...s })),
                        });
                        setPresetModal(null);
                      }}
                      className="rounded-md bg-teal-700 px-4 py-1.5 text-xs font-semibold text-white hover:bg-teal-800 disabled:opacity-45"
                    >
                      Salvar
                    </button>
                  </div>
                </div>
              ) : config.inventoryLoadoutPresets.length === 0 ? (
                <p className="py-4 text-center text-xs text-slate-500">
                  Nenhum preset de inventário salvo ainda.
                </p>
              ) : (
                <div className="max-h-72 space-y-2 overflow-y-auto">
                  {config.inventoryLoadoutPresets.map((preset: InventoryLoadoutPreset) => {
                    const nonEmpty = preset.data.slots.filter((s) => s.mode !== 'empty').length;
                    return (
                      <div
                        key={preset.id}
                        className="flex items-center justify-between gap-2 rounded-md border border-slate-200 px-3 py-2 text-xs"
                      >
                        <div>
                          <div className="font-semibold text-slate-900">{preset.name}</div>
                          <div className="font-mono text-[10px] text-slate-500">
                            {nonEmpty} slot(s) preenchido(s) · {preset.savedAt}
                          </div>
                        </div>
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => {
                              onUpdateLoadout({
                                slots: preset.data.slots.map((s) => ({ ...s })),
                              });
                              setPresetModal(null);
                              onLog('success', 'Inventario', `Preset "${preset.name}" carregado.`);
                            }}
                            className="rounded bg-teal-700 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-teal-800"
                          >
                            Carregar
                          </button>
                          <button
                            type="button"
                            onClick={() => onDeletePreset(preset.id)}
                            className="rounded p-1 text-slate-400 hover:bg-red-50 hover:text-red-700"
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
          </div>
        </div>
      )}
    </section>
  );
};
