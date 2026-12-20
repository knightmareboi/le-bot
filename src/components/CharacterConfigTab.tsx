import React, { useMemo, useRef, useState } from 'react';
import { FolderOpen, Save, Trash2, X, Image as ImageIcon } from 'lucide-react';
import {
  EssentialElement,
  GeneralConfigState,
  InventoryPreset,
  RegionCapture,
  SlotBankConfig,
  SlotHotkeyBarConfig,
  SlotInventoryConfig,
  SlotPrayerConfig,
} from '../types';
import { DepotBankSection } from './DepotBankSection';
import { PrayerConfigSection } from './PrayerConfigSection';
import { HotkeysActionBarSection } from './HotkeysActionBarSection';

interface CharacterConfigTabProps {
  config: GeneralConfigState;
  onUpdateSlotInventory: (slotIndex: number, next: SlotInventoryConfig) => void;
  onSavePreset: (name: string, data: SlotInventoryConfig) => void;
  onDeletePreset: (presetId: string) => void;
  onUpdateSlotBank: (slotIndex: number, next: SlotBankConfig) => void;
  onSaveBankPreset: (name: string, data: SlotBankConfig) => void;
  onDeleteBankPreset: (presetId: string) => void;
  onUpdateSlotPrayer: (slotIndex: number, next: SlotPrayerConfig) => void;
  onSavePrayerPreset: (name: string, data: SlotPrayerConfig) => void;
  onDeletePrayerPreset: (presetId: string) => void;
  onUpdateSlotHotkeyBar: (slotIndex: number, next: SlotHotkeyBarConfig) => void;
  onSaveHotkeyBarPreset: (name: string, data: SlotHotkeyBarConfig) => void;
  onDeleteHotkeyBarPreset: (presetId: string) => void;
}

const SLOT_COUNT = 5;
const MAX_INV_SLOTS = 60;

function getElementRegion(el: EssentialElement | undefined): RegionCapture | null {
  if (!el) return null;
  return el.region ?? el.steps?.find((s) => s.region !== null)?.region ?? null;
}

function getElementPreviewUrl(el: EssentialElement | undefined): string | null {
  return getElementRegion(el)?.thumbnailDataUrl ?? null;
}

function getElementDimensionsLabel(el: EssentialElement | undefined): string | null {
  const region = getElementRegion(el);
  if (!region) return null;
  return `${region.width}×${region.height}px (${region.x},${region.y})`;
}

export const CharacterConfigTab: React.FC<CharacterConfigTabProps> = ({
  config,
  onUpdateSlotInventory,
  onSavePreset,
  onDeletePreset,
  onUpdateSlotBank,
  onSaveBankPreset,
  onDeleteBankPreset,
  onUpdateSlotPrayer,
  onSavePrayerPreset,
  onDeletePrayerPreset,
  onUpdateSlotHotkeyBar,
  onSaveHotkeyBarPreset,
  onDeleteHotkeyBarPreset,
}) => {
  const [activeSlotIdx, setActiveSlotIdx] = useState<number>(0);
  const [presetModalOpen, setPresetModalOpen] = useState(false);
  const [presetModalMode, setPresetModalMode] = useState<'load' | 'save'>('load');
  const [presetName, setPresetName] = useState('');
  const [presetNotice, setPresetNotice] = useState<string | null>(null);
  const [hoveredSlotIdx, setHoveredSlotIdx] = useState<number | null>(null);
  const presetInputRef = useRef<HTMLInputElement | null>(null);

  const inventoryElements = useMemo(
    () => config.essentialElements.filter((el) => el.elementType === 'inventory'),
    [config.essentialElements]
  );

  const allElements = config.essentialElements;

  const activeSlot = config.slots[activeSlotIdx] ?? null;
  const activeInvConfig: SlotInventoryConfig = config.inventoryConfigs[activeSlotIdx] ?? {
    inventoryPositionElementId: '',
    inventoryKeyElementId: '',
    numberOfInvSlots: 0,
    slotElementIds: [],
  };

  const selectedInvPosElement = inventoryElements.find(
    (el) => el.id === activeInvConfig.inventoryPositionElementId
  );
  const invPosRegion = getElementRegion(selectedInvPosElement);
  const invPosPreviewUrl = getElementPreviewUrl(selectedInvPosElement);
  const invPosDims = getElementDimensionsLabel(selectedInvPosElement);

  const { overlayBoxes, outsideSlots } = useMemo(() => {
    const inside: Array<{
      index: number;
      label: string;
      elementName: string;
      leftPct: number;
      topPct: number;
      widthPct: number;
      heightPct: number;
    }> = [];
    const outside: string[] = [];

    if (!invPosRegion || invPosRegion.width <= 0 || invPosRegion.height <= 0) {
      return { overlayBoxes: inside, outsideSlots: outside };
    }

    const invCw = invPosRegion.canvasWidth || 680;
    const invCh = invPosRegion.canvasHeight || 380;

    for (let i = 0; i < activeInvConfig.numberOfInvSlots; i += 1) {
      const elemId = activeInvConfig.slotElementIds[i];
      if (!elemId) continue;
      const el = inventoryElements.find((item) => item.id === elemId);
      const slotRegion = getElementRegion(el);
      if (!slotRegion) continue;

      const sCw = slotRegion.canvasWidth || invCw;
      const sCh = slotRegion.canvasHeight || invCh;

      // Normalize slot coordinates into the inventory position's canvas coordinate space
      const normX = (slotRegion.x / sCw) * invCw;
      const normY = (slotRegion.y / sCh) * invCh;
      const normW = (slotRegion.width / sCw) * invCw;
      const normH = (slotRegion.height / sCh) * invCh;

      const overlaps =
        normX < invPosRegion.x + invPosRegion.width &&
        normX + normW > invPosRegion.x &&
        normY < invPosRegion.y + invPosRegion.height &&
        normY + normH > invPosRegion.y;

      if (!overlaps) {
        outside.push(`s${i + 1}`);
        continue;
      }

      const clampedLeft = Math.max(0, normX - invPosRegion.x);
      const clampedTop = Math.max(0, normY - invPosRegion.y);
      const clampedRight = Math.min(invPosRegion.width, normX + normW - invPosRegion.x);
      const clampedBottom = Math.min(invPosRegion.height, normY + normH - invPosRegion.y);

      inside.push({
        index: i,
        label: `s${i + 1}`,
        elementName: el?.name ?? `slot ${i + 1}`,
        leftPct: (clampedLeft / invPosRegion.width) * 100,
        topPct: (clampedTop / invPosRegion.height) * 100,
        widthPct: (Math.max(2, clampedRight - clampedLeft) / invPosRegion.width) * 100,
        heightPct: (Math.max(2, clampedBottom - clampedTop) / invPosRegion.height) * 100,
      });
    }

    return { overlayBoxes: inside, outsideSlots: outside };
  }, [invPosRegion, activeInvConfig.numberOfInvSlots, activeInvConfig.slotElementIds, inventoryElements]);

  const handleNumberOfSlotsChange = (raw: string) => {
    const digits = raw.replace(/\D/g, '');
    const count = digits === '' ? 0 : Math.min(MAX_INV_SLOTS, parseInt(digits, 10));
    const nextSlotIds = [...activeInvConfig.slotElementIds];
    while (nextSlotIds.length < count) {
      nextSlotIds.push('');
    }
    onUpdateSlotInventory(activeSlotIdx, {
      ...activeInvConfig,
      numberOfInvSlots: count,
      slotElementIds: nextSlotIds,
    });
  };

  const handleSelectInvSlotElement = (invSlotIdx: number, elementId: string) => {
    const nextSlotIds = [...activeInvConfig.slotElementIds];
    while (nextSlotIds.length <= invSlotIdx) {
      nextSlotIds.push('');
    }
    nextSlotIds[invSlotIdx] = elementId;
    onUpdateSlotInventory(activeSlotIdx, {
      ...activeInvConfig,
      slotElementIds: nextSlotIds,
    });
  };

  const handleSavePreset = () => {
    const trimmed = presetName.trim();
    if (!trimmed) return;
    onSavePreset(trimmed, {
      inventoryPositionElementId: activeInvConfig.inventoryPositionElementId,
      inventoryKeyElementId: activeInvConfig.inventoryKeyElementId,
      numberOfInvSlots: activeInvConfig.numberOfInvSlots,
      slotElementIds: [...activeInvConfig.slotElementIds],
    });
    setPresetName('');
    setPresetNotice(`Preset "${trimmed}" salvo.`);
    window.setTimeout(() => setPresetNotice(null), 2500);
  };

  const handleLoadPreset = (preset: InventoryPreset) => {
    onUpdateSlotInventory(activeSlotIdx, {
      inventoryPositionElementId: preset.data.inventoryPositionElementId,
      inventoryKeyElementId: preset.data.inventoryKeyElementId,
      numberOfInvSlots: preset.data.numberOfInvSlots,
      slotElementIds: [...preset.data.slotElementIds],
    });
    setPresetModalOpen(false);
    setPresetNotice(`Preset "${preset.name}" carregado em personagem ${activeSlotIdx + 1}.`);
    window.setTimeout(() => setPresetNotice(null), 2500);
  };

  return (
    <div className="w-full rounded-lg border border-slate-200 bg-white">
      <section className="px-6 py-6 sm:px-8">
        {/* First Title: inventory */}
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="text-base font-semibold tracking-tight text-slate-900">inventory</h2>
          <span className="text-xs text-slate-500">
            {inventoryElements.length} elemento(s) de categoria inventory disponível(is)
          </span>
        </div>

        {/* 5 Sub-Tabs — one for each slot (personagem 1..5) */}
        <div className="mt-4 flex flex-wrap gap-1 border-b border-slate-200" role="tablist">
          {Array.from({ length: SLOT_COUNT }, (_, idx) => {
            const isSelected = idx === activeSlotIdx;
            const slotMeta = config.slots[idx];
            return (
              <button
                key={idx}
                type="button"
                role="tab"
                aria-selected={isSelected}
                onClick={() => setActiveSlotIdx(idx)}
                className={`-mb-px whitespace-nowrap shrink-0 border-b-2 px-4 py-2.5 text-xs font-semibold transition-colors ${
                  isSelected
                    ? 'border-teal-700 text-teal-900'
                    : 'border-transparent text-slate-500 hover:border-slate-300 hover:text-slate-900'
                }`}
              >
                personagem {idx + 1}
                {slotMeta?.characterName?.trim() && (
                  <span className="ml-1.5 font-normal text-slate-400">
                    · {slotMeta.characterName}
                  </span>
                )}
              </button>
            );
          })}
        </div>

        {/* Slot Panel Content */}
        <div className="mt-5 space-y-5">
          {/* Top buttons: load preset & save preset */}
          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={() => {
                setPresetModalMode('load');
                setPresetName(`Preset personagem ${activeSlotIdx + 1}`);
                setPresetModalOpen(true);
              }}
              className="inline-flex h-9 items-center gap-1.5 whitespace-nowrap shrink-0 rounded-md bg-teal-700 px-4 text-xs font-semibold text-white transition-colors hover:bg-teal-800"
            >
              <FolderOpen className="h-3.5 w-3.5" />
              load preset
            </button>

            <button
              type="button"
              onClick={() => {
                setPresetModalMode('save');
                setPresetName(
                  activeSlot?.characterName?.trim()
                    ? `${activeSlot.characterName.trim()} - inventário`
                    : `Preset personagem ${activeSlotIdx + 1}`
                );
                setPresetModalOpen(true);
                requestAnimationFrame(() => {
                  presetInputRef.current?.focus();
                  presetInputRef.current?.select();
                });
              }}
              className="inline-flex h-9 items-center gap-1.5 whitespace-nowrap shrink-0 rounded-md border border-teal-700 bg-white px-4 text-xs font-semibold text-teal-800 transition-colors hover:bg-teal-50"
            >
              <Save className="h-3.5 w-3.5" />
              save preset
            </button>

            {presetNotice && (
              <span className="text-xs font-medium text-emerald-700">{presetNotice}</span>
            )}
          </div>

          {/* Connected Character Name */}
          <div className="border-b border-slate-100 pb-4">
            <div className="text-xs font-medium text-slate-500">personagem conectado ao slot</div>
            <div className="mt-1 text-base font-semibold text-slate-900">
              {activeSlot ? (
                <>
                  {activeSlot.characterName.trim() || `personagem ${activeSlotIdx + 1} (sem nome)`}
                  {activeSlot.linkedViewportTitle && (
                    <span className="ml-2 text-xs font-normal text-slate-500">
                      · {activeSlot.linkedViewportTitle}
                    </span>
                  )}
                </>
              ) : (
                <span className="font-normal text-slate-400">
                  Slot {activeSlotIdx + 1} não adicionado em General Configs
                </span>
              )}
            </div>
          </div>

          {/* Side-by-side Dropdowns: inventory position & inventory key */}
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:max-w-2xl">
            <div>
              <label
                htmlFor={`inv-position-${activeSlotIdx}`}
                className="block text-xs font-semibold text-slate-800"
              >
                inventory position
              </label>
              <select
                id={`inv-position-${activeSlotIdx}`}
                value={activeInvConfig.inventoryPositionElementId}
                onChange={(e) =>
                  onUpdateSlotInventory(activeSlotIdx, {
                    ...activeInvConfig,
                    inventoryPositionElementId: e.target.value,
                  })
                }
                className="mt-1.5 h-9 w-full rounded-md border border-slate-300 bg-white px-3 text-xs text-slate-900 focus:border-teal-700 focus:outline-none focus:ring-2 focus:ring-teal-700/15"
              >
                <option value="">
                  {inventoryElements.length === 0
                    ? 'Nenhum elemento inventory adicionado'
                    : 'Selecionar posição do inventário…'}
                </option>
                {inventoryElements.map((el) => (
                  <option key={el.id} value={el.id}>
                    {el.name} ({el.steps?.length || 1} etapa(s))
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label
                htmlFor={`inv-key-${activeSlotIdx}`}
                className="block text-xs font-semibold text-slate-800"
              >
                inventory key
              </label>
              <select
                id={`inv-key-${activeSlotIdx}`}
                value={activeInvConfig.inventoryKeyElementId}
                onChange={(e) =>
                  onUpdateSlotInventory(activeSlotIdx, {
                    ...activeInvConfig,
                    inventoryKeyElementId: e.target.value,
                  })
                }
                className="mt-1.5 h-9 w-full rounded-md border border-slate-300 bg-white px-3 text-xs text-slate-900 focus:border-teal-700 focus:outline-none focus:ring-2 focus:ring-teal-700/15"
              >
                <option value="">
                  {allElements.length === 0
                    ? 'Nenhum elemento adicionado'
                    : 'Selecionar marcação de tecla/atalho…'}
                </option>
                {allElements.map((el) => (
                  <option key={el.id} value={el.id}>
                    {el.name} ({el.elementType})
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Numeric input: number of inv slots */}
          <div className="flex flex-wrap items-center gap-3 pt-1">
            <label
              htmlFor={`inv-slots-count-${activeSlotIdx}`}
              className="text-xs font-semibold text-slate-800"
            >
              number of inv slots
            </label>
            <input
              id={`inv-slots-count-${activeSlotIdx}`}
              type="text"
              inputMode="numeric"
              value={activeInvConfig.numberOfInvSlots === 0 ? '' : String(activeInvConfig.numberOfInvSlots)}
              onChange={(e) => handleNumberOfSlotsChange(e.target.value)}
              placeholder="0"
              className="h-9 w-20 rounded-md border border-slate-300 bg-white text-center font-mono text-sm font-medium tabular-nums text-slate-900 placeholder:text-slate-400 focus:border-teal-700 focus:outline-none focus:ring-2 focus:ring-teal-700/15"
            />
            <span className="font-mono text-xs tabular-nums text-slate-500">
              (0–{MAX_INV_SLOTS} espaços)
            </span>
          </div>

          {/* Split Area: Left = selected inventory position image | Right = set inv slots list */}
          <div className="grid grid-cols-1 gap-6 border-t border-slate-200 pt-5 lg:grid-cols-12">
            {/* Left: Inventory Position Reference Image */}
            <div className="lg:col-span-5">
              <div className="mb-2 flex items-baseline justify-between gap-2">
                <span className="text-xs font-semibold text-slate-800">
                  {selectedInvPosElement ? selectedInvPosElement.name : 'Pré-visualização do inventário'}
                </span>
                {invPosDims && (
                  <span className="font-mono text-[11px] tabular-nums text-slate-500">
                    {invPosDims}
                  </span>
                )}
              </div>

              <div className="flex min-h-[260px] w-full items-center justify-center overflow-hidden rounded-md border border-slate-200 bg-slate-50/70 p-4">
                {invPosPreviewUrl ? (
                  <div className="relative inline-block max-w-full leading-none">
                    <img
                      src={invPosPreviewUrl}
                      alt={`Posição do inventário: ${selectedInvPosElement?.name ?? ''}`}
                      className="block max-h-[360px] w-auto max-w-full rounded"
                    />
                    {overlayBoxes.map((box) => {
                      const isHovered = hoveredSlotIdx === box.index;
                      return (
                        <div
                          key={`${box.label}-${box.index}`}
                          title={`${box.label} · ${box.elementName}`}
                          onMouseEnter={() => setHoveredSlotIdx(box.index)}
                          onMouseLeave={() => setHoveredSlotIdx(null)}
                          className={`absolute flex items-center justify-center border-2 transition-colors ${
                            isHovered
                              ? 'z-20 border-red-700 bg-red-600/35 ring-2 ring-white/80'
                              : 'z-10 border-red-600 bg-red-600/20'
                          }`}
                          style={{
                            left: `${box.leftPct}%`,
                            top: `${box.topPct}%`,
                            width: `${box.widthPct}%`,
                            height: `${box.heightPct}%`,
                          }}
                        >
                          <span className="rounded bg-red-600 px-1 py-0.5 font-mono text-[10px] font-semibold leading-none text-white shadow-sm">
                            {box.label}
                          </span>
                        </div>
                      );
                    })}
                  </div>
                ) : (
                  <div className="flex flex-col items-center justify-center text-center text-slate-400">
                    <ImageIcon className="mb-2 h-6 w-6" />
                    <p className="text-xs font-medium text-slate-600">
                      Nenhuma imagem para exibir
                    </p>
                    <p className="mt-1 max-w-[240px] text-[11px] text-slate-400">
                      Selecione um elemento de categoria <span className="font-mono">inventory</span> com
                      marcação salva em <strong className="font-medium text-slate-600">inventory position</strong>.
                    </p>
                  </div>
                )}
              </div>

              {invPosPreviewUrl && (overlayBoxes.length > 0 || outsideSlots.length > 0) && (
                <div className="mt-2 space-y-1 text-[11px] text-slate-500">
                  {overlayBoxes.length > 0 && (
                    <p>
                      <span className="font-mono font-medium text-red-700">
                        {overlayBoxes.length}
                      </span>{' '}
                      marcação(ões) sobreposta(s) no inventário ({overlayBoxes.map((b) => b.label).join(', ')}).
                    </p>
                  )}
                  {outsideSlots.length > 0 && (
                    <p className="text-amber-700">
                      Fora dos limites da área de inventário:{' '}
                      <span className="font-mono font-medium">{outsideSlots.join(', ')}</span>.
                    </p>
                  )}
                </div>
              )}
            </div>

            {/* Right: set inv slots header + dynamic slot 1..X dropdowns */}
            <div className="lg:col-span-7">
              <div className="mb-2 flex items-baseline justify-between gap-2">
                <h3 className="text-sm font-semibold text-slate-900">set inv slots</h3>
                <span className="font-mono text-xs tabular-nums text-slate-500">
                  {activeInvConfig.numberOfInvSlots} slot(s)
                </span>
              </div>

              {activeInvConfig.numberOfInvSlots === 0 ? (
                <div className="flex min-h-[260px] items-center justify-center rounded-md border border-slate-200 bg-slate-50/70 px-6 text-center text-xs text-slate-400">
                  Informe um valor maior que 0 em{' '}
                  <strong className="mx-1 font-medium text-slate-600">number of inv slots</strong> para
                  gerar as caixas de <span className="font-mono">slot 1</span> até{' '}
                  <span className="font-mono">slot X</span>.
                </div>
              ) : (
                <div className="max-h-[420px] overflow-y-auto rounded-md border border-slate-200 bg-slate-50/70 p-3.5">
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    {Array.from({ length: activeInvConfig.numberOfInvSlots }, (_, i) => {
                      const currentVal = activeInvConfig.slotElementIds[i] ?? '';
                      return (
                        <div
                          key={i}
                          onMouseEnter={() => setHoveredSlotIdx(i)}
                          onMouseLeave={() => setHoveredSlotIdx(null)}
                          className={`rounded-md border p-2.5 transition-colors ${
                            hoveredSlotIdx === i
                              ? 'border-red-500 bg-red-50/40'
                              : 'border-slate-200 bg-white'
                          }`}
                        >
                          <label
                            htmlFor={`char-${activeSlotIdx}-inv-slot-${i}`}
                            className="flex items-center justify-between font-mono text-[11px] font-semibold tabular-nums text-slate-700"
                          >
                            <span>slot {i + 1}</span>
                            <span className="text-[10px] font-medium text-red-600">s{i + 1}</span>
                          </label>
                          <select
                            id={`char-${activeSlotIdx}-inv-slot-${i}`}
                            value={currentVal}
                            onFocus={() => setHoveredSlotIdx(i)}
                            onBlur={() => setHoveredSlotIdx(null)}
                            onChange={(e) => handleSelectInvSlotElement(i, e.target.value)}
                            className="mt-1 h-8 w-full rounded border border-slate-300 bg-white px-2 text-xs text-slate-900 focus:border-teal-700 focus:outline-none"
                          >
                            <option value="">
                              {inventoryElements.length === 0
                                ? 'Sem elementos inventory'
                                : 'Selecionar marcação…'}
                            </option>
                            {inventoryElements.map((el) => (
                              <option key={el.id} value={el.id}>
                                {el.name}
                              </option>
                            ))}
                          </select>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      </section>

      <hr className="border-slate-200" />

      <DepotBankSection
        config={config}
        onUpdateSlotBank={onUpdateSlotBank}
        onSaveBankPreset={onSaveBankPreset}
        onDeleteBankPreset={onDeleteBankPreset}
      />

      <hr className="border-slate-200" />

      <PrayerConfigSection
        config={config}
        onUpdateSlotPrayer={onUpdateSlotPrayer}
        onSavePrayerPreset={onSavePrayerPreset}
        onDeletePrayerPreset={onDeletePrayerPreset}
      />

      <hr className="border-slate-200" />

      <HotkeysActionBarSection
        config={config}
        onUpdateSlotHotkeyBar={onUpdateSlotHotkeyBar}
        onSaveHotkeyBarPreset={onSaveHotkeyBarPreset}
        onDeleteHotkeyBarPreset={onDeleteHotkeyBarPreset}
      />

      {/* Preset Save / Load Modal */}
      {presetModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 p-4 backdrop-blur-[2px]"
          role="dialog"
          aria-modal="true"
          aria-labelledby="preset-modal-title"
          onClick={(e) => {
            if (e.target === e.currentTarget) setPresetModalOpen(false);
          }}
        >
          <div className="w-full max-w-lg rounded-lg border border-slate-200 bg-white shadow-xl">
            <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4">
              <div>
                <h3 id="preset-modal-title" className="text-base font-semibold text-slate-900">
                  {presetModalMode === 'save'
                    ? `Salvar preset de inventário — personagem ${activeSlotIdx + 1}`
                    : `Presets de inventário — personagem ${activeSlotIdx + 1}`}
                </h3>
                <p className="mt-0.5 text-xs text-slate-500">
                  Salve a configuração atual ou carregue um preset salvo anteriormente.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setPresetModalOpen(false)}
                aria-label="Fechar"
                className="rounded-md p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-900"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="space-y-5 px-6 py-5">
              {/* Save current slot config as preset */}
              <div>
                <label
                  htmlFor="new-preset-name"
                  className="block text-xs font-semibold text-slate-800"
                >
                  Salvar configuração atual como preset
                </label>
                <div className="mt-1.5 flex gap-2">
                  <input
                    ref={presetInputRef}
                    id="new-preset-name"
                    type="text"
                    value={presetName}
                    onChange={(e) => setPresetName(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' && presetName.trim()) {
                        handleSavePreset();
                      }
                    }}
                    placeholder="Ex: Inventário 28 slots"
                    className="h-9 flex-1 rounded-md border border-slate-300 bg-white px-3 text-xs text-slate-900 focus:border-teal-700 focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={handleSavePreset}
                    disabled={!presetName.trim()}
                    className="inline-flex h-9 items-center gap-1.5 whitespace-nowrap rounded-md bg-teal-700 px-4 text-xs font-semibold text-white hover:bg-teal-800 disabled:opacity-45"
                  >
                    <Save className="h-3.5 w-3.5" />
                    Salvar
                  </button>
                </div>
              </div>

              <hr className="border-slate-200" />

              {/* Load saved presets */}
              <div>
                <div className="mb-2 text-xs font-semibold text-slate-800">
                  Presets salvos ({config.inventoryPresets.length})
                </div>
                {config.inventoryPresets.length === 0 ? (
                  <p className="rounded-md bg-slate-50 px-4 py-6 text-center text-xs text-slate-400">
                    Nenhum preset salvo ainda.
                  </p>
                ) : (
                  <ul className="max-h-60 divide-y divide-slate-200 overflow-y-auto rounded-md border border-slate-200">
                    {config.inventoryPresets.map((preset) => (
                      <li
                        key={preset.id}
                        className="flex items-center justify-between gap-3 px-4 py-2.5 text-xs hover:bg-slate-50"
                      >
                        <div className="min-w-0 flex-1">
                          <div className="truncate font-medium text-slate-900">{preset.name}</div>
                          <div className="font-mono text-[11px] tabular-nums text-slate-500">
                            {preset.data.numberOfInvSlots} slot(s) · {preset.savedAt}
                          </div>
                        </div>
                        <div className="flex shrink-0 items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => handleLoadPreset(preset)}
                            className="rounded-md border border-teal-700 px-3 py-1 text-xs font-semibold text-teal-800 hover:bg-teal-50"
                          >
                            Carregar
                          </button>
                          <button
                            type="button"
                            onClick={() => onDeletePreset(preset.id)}
                            aria-label={`Excluir preset ${preset.name}`}
                            className="rounded p-1.5 text-slate-400 hover:bg-slate-100 hover:text-red-600"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </div>

            <div className="flex justify-end border-t border-slate-200 px-6 py-3">
              <button
                type="button"
                onClick={() => setPresetModalOpen(false)}
                className="rounded-md px-4 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-100 hover:text-slate-900"
              >
                Fechar
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
