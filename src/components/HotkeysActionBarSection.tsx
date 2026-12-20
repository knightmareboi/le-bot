import React, { useMemo, useRef, useState } from 'react';
import { FolderOpen, Save, Trash2, X, Image as ImageIcon } from 'lucide-react';
import {
  EssentialElement,
  GeneralConfigState,
  HotkeyBarPreset,
  RegionCapture,
  SlotHotkeyBarConfig,
} from '../types';

interface HotkeysActionBarSectionProps {
  config: GeneralConfigState;
  onUpdateSlotHotkeyBar: (slotIndex: number, next: SlotHotkeyBarConfig) => void;
  onSaveHotkeyBarPreset: (name: string, data: SlotHotkeyBarConfig) => void;
  onDeleteHotkeyBarPreset: (presetId: string) => void;
}

const SLOT_COUNT = 5;
const MAX_HOTKEY_SLOTS = 60;

interface OverlayBox {
  index: number;
  label: string;
  elementName: string;
  leftPct: number;
  topPct: number;
  widthPct: number;
  heightPct: number;
}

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

function computeBarOverlays(
  barRegion: RegionCapture | null,
  slotCount: number,
  slotElementIds: string[],
  hotkeyElements: EssentialElement[]
): { overlayBoxes: OverlayBox[]; outsideSlots: string[] } {
  const inside: OverlayBox[] = [];
  const outside: string[] = [];

  if (!barRegion || barRegion.width <= 0 || barRegion.height <= 0) {
    return { overlayBoxes: inside, outsideSlots: outside };
  }

  const bCw = barRegion.canvasWidth || 680;
  const bCh = barRegion.canvasHeight || 380;

  for (let i = 0; i < slotCount; i += 1) {
    const elemId = slotElementIds[i];
    if (!elemId) continue;
    const el = hotkeyElements.find((item) => item.id === elemId);
    const slotRegion = getElementRegion(el);
    if (!slotRegion) continue;

    const sCw = slotRegion.canvasWidth || bCw;
    const sCh = slotRegion.canvasHeight || bCh;

    const normX = (slotRegion.x / sCw) * bCw;
    const normY = (slotRegion.y / sCh) * bCh;
    const normW = (slotRegion.width / sCw) * bCw;
    const normH = (slotRegion.height / sCh) * bCh;

    const overlaps =
      normX < barRegion.x + barRegion.width &&
      normX + normW > barRegion.x &&
      normY < barRegion.y + barRegion.height &&
      normY + normH > barRegion.y;

    if (!overlaps) {
      outside.push(`hk${i + 1}`);
      continue;
    }

    const clampedLeft = Math.max(0, normX - barRegion.x);
    const clampedTop = Math.max(0, normY - barRegion.y);
    const clampedRight = Math.min(barRegion.width, normX + normW - barRegion.x);
    const clampedBottom = Math.min(barRegion.height, normY + normH - barRegion.y);

    inside.push({
      index: i,
      label: `hk${i + 1}`,
      elementName: el?.name ?? `slot ${i + 1}`,
      leftPct: (clampedLeft / barRegion.width) * 100,
      topPct: (clampedTop / barRegion.height) * 100,
      widthPct: (Math.max(2, clampedRight - clampedLeft) / barRegion.width) * 100,
      heightPct: (Math.max(2, clampedBottom - clampedTop) / barRegion.height) * 100,
    });
  }

  return { overlayBoxes: inside, outsideSlots: outside };
}

function cloneHotkeyBarConfig(cfg: SlotHotkeyBarConfig): SlotHotkeyBarConfig {
  return {
    primaryPositionElementId: cfg.primaryPositionElementId,
    secondaryPositionElementId: cfg.secondaryPositionElementId,
    numberOfPrimarySlots: cfg.numberOfPrimarySlots,
    numberOfSecondarySlots: cfg.numberOfSecondarySlots,
    primarySlotElementIds: [...cfg.primarySlotElementIds],
    secondarySlotElementIds: [...cfg.secondarySlotElementIds],
  };
}

interface BarPreviewGridProps {
  idPrefix: string;
  previewHeading: string;
  emptyPositionLabel: string;
  slotsHeading: string;
  slotCountLabel: string;
  selectedBarElement: EssentialElement | undefined;
  slotCount: number;
  slotElementIds: string[];
  hotkeyElements: EssentialElement[];
  hoveredSlotIdx: number | null;
  onHoverSlot: (idx: number | null) => void;
  onSelectSlotElement: (slotIdx: number, elementId: string) => void;
}

const BarPreviewGrid: React.FC<BarPreviewGridProps> = ({
  idPrefix,
  previewHeading,
  emptyPositionLabel,
  slotsHeading,
  slotCountLabel,
  selectedBarElement,
  slotCount,
  slotElementIds,
  hotkeyElements,
  hoveredSlotIdx,
  onHoverSlot,
  onSelectSlotElement,
}) => {
  const barRegion = getElementRegion(selectedBarElement);
  const previewUrl = getElementPreviewUrl(selectedBarElement);
  const dims = getElementDimensionsLabel(selectedBarElement);

  const { overlayBoxes, outsideSlots } = useMemo(
    () => computeBarOverlays(barRegion, slotCount, slotElementIds, hotkeyElements),
    [barRegion, slotCount, slotElementIds, hotkeyElements]
  );

  return (
    <div className="grid grid-cols-1 gap-6 border-t border-slate-200 pt-5 lg:grid-cols-12">
      {/* Left: Action bar preview image with red hkX overlays */}
      <div className="lg:col-span-5">
        <div className="mb-2 flex items-baseline justify-between gap-2">
          <span className="text-xs font-semibold text-slate-800">
            {selectedBarElement ? selectedBarElement.name : previewHeading}
          </span>
          {dims && (
            <span className="font-mono text-[11px] tabular-nums text-slate-500">{dims}</span>
          )}
        </div>

        <div className="flex min-h-[240px] w-full items-center justify-center overflow-hidden rounded-md border border-slate-200 bg-slate-50/70 p-4">
          {previewUrl ? (
            <div className="relative inline-block max-w-full leading-none">
              <img
                src={previewUrl}
                alt={`${previewHeading}: ${selectedBarElement?.name ?? ''}`}
                className="block max-h-[340px] w-auto max-w-full rounded"
              />
              {overlayBoxes.map((box) => {
                const isHovered = hoveredSlotIdx === box.index;
                return (
                  <div
                    key={`${idPrefix}-${box.label}-${box.index}`}
                    title={`${box.label} · ${box.elementName}`}
                    onMouseEnter={() => onHoverSlot(box.index)}
                    onMouseLeave={() => onHoverSlot(null)}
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
              <p className="text-xs font-medium text-slate-600">Nenhuma imagem para exibir</p>
              <p className="mt-1 max-w-[260px] text-[11px] text-slate-400">
                Selecione um elemento de categoria <span className="font-mono">hotkey bar</span> com
                marcação salva em{' '}
                <strong className="font-medium text-slate-600">{emptyPositionLabel}</strong>.
              </p>
            </div>
          )}
        </div>

        {previewUrl && (overlayBoxes.length > 0 || outsideSlots.length > 0) && (
          <div className="mt-2 space-y-1 text-[11px] text-slate-500">
            {overlayBoxes.length > 0 && (
              <p>
                <span className="font-mono font-medium text-red-700">{overlayBoxes.length}</span>{' '}
                marcação(ões) sobreposta(s) ({overlayBoxes.map((b) => b.label).join(', ')}).
              </p>
            )}
            {outsideSlots.length > 0 && (
              <p className="text-amber-700">
                Fora dos limites de {emptyPositionLabel}:{' '}
                <span className="font-mono font-medium">{outsideSlots.join(', ')}</span>.
              </p>
            )}
          </div>
        )}
      </div>

      {/* Right: set slots position heading + dynamic slot dropdowns */}
      <div className="lg:col-span-7">
        <div className="mb-2 flex items-baseline justify-between gap-2">
          <h3 className="text-sm font-semibold text-slate-900">{slotsHeading}</h3>
          <span className="font-mono text-xs tabular-nums text-slate-500">
            {slotCount} slot(s)
          </span>
        </div>

        {slotCount === 0 ? (
          <div className="flex min-h-[240px] items-center justify-center rounded-md border border-slate-200 bg-slate-50/70 px-6 text-center text-xs text-slate-400">
            Informe um valor maior que 0 em{' '}
            <strong className="mx-1 font-medium text-slate-600">{slotCountLabel}</strong> para gerar
            as caixas de <span className="font-mono">hk1</span> até{' '}
            <span className="font-mono">hkX</span>.
          </div>
        ) : (
          <div className="max-h-[380px] overflow-y-auto rounded-md border border-slate-200 bg-slate-50/70 p-3.5">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              {Array.from({ length: slotCount }, (_, i) => {
                const currentVal = slotElementIds[i] ?? '';
                return (
                  <div
                    key={i}
                    onMouseEnter={() => onHoverSlot(i)}
                    onMouseLeave={() => onHoverSlot(null)}
                    className={`rounded-md border p-2.5 transition-colors ${
                      hoveredSlotIdx === i
                        ? 'border-red-500 bg-red-50/40'
                        : 'border-slate-200 bg-white'
                    }`}
                  >
                    <label
                      htmlFor={`${idPrefix}-slot-${i}`}
                      className="flex items-center justify-between font-mono text-[11px] font-semibold tabular-nums text-slate-700"
                    >
                      <span>slot {i + 1}</span>
                      <span className="text-[10px] font-medium text-red-600">hk{i + 1}</span>
                    </label>
                    <select
                      id={`${idPrefix}-slot-${i}`}
                      value={currentVal}
                      onFocus={() => onHoverSlot(i)}
                      onBlur={() => onHoverSlot(null)}
                      onChange={(e) => onSelectSlotElement(i, e.target.value)}
                      className="mt-1 h-8 w-full rounded border border-slate-300 bg-white px-2 text-xs text-slate-900 focus:border-teal-700 focus:outline-none"
                    >
                      <option value="">
                        {hotkeyElements.length === 0
                          ? 'Sem elementos hotkey bar'
                          : 'Selecionar marcação…'}
                      </option>
                      {hotkeyElements.map((el) => (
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
  );
};

export const HotkeysActionBarSection: React.FC<HotkeysActionBarSectionProps> = ({
  config,
  onUpdateSlotHotkeyBar,
  onSaveHotkeyBarPreset,
  onDeleteHotkeyBarPreset,
}) => {
  const [activeSlotIdx, setActiveSlotIdx] = useState<number>(0);
  const [presetModalOpen, setPresetModalOpen] = useState(false);
  const [presetModalMode, setPresetModalMode] = useState<'load' | 'save'>('load');
  const [presetName, setPresetName] = useState('');
  const [presetNotice, setPresetNotice] = useState<string | null>(null);
  const [hoveredPrimaryIdx, setHoveredPrimaryIdx] = useState<number | null>(null);
  const [hoveredSecondaryIdx, setHoveredSecondaryIdx] = useState<number | null>(null);
  const presetInputRef = useRef<HTMLInputElement | null>(null);

  const hotkeyElements = useMemo(
    () => config.essentialElements.filter((el) => el.elementType === 'hotkey bar'),
    [config.essentialElements]
  );

  const activeSlot = config.slots[activeSlotIdx] ?? null;
  const activeCfg: SlotHotkeyBarConfig = config.hotkeyBarConfigs[activeSlotIdx] ?? {
    primaryPositionElementId: '',
    secondaryPositionElementId: '',
    numberOfPrimarySlots: 0,
    numberOfSecondarySlots: 0,
    primarySlotElementIds: [],
    secondarySlotElementIds: [],
  };

  const selectedPrimaryEl = hotkeyElements.find(
    (el) => el.id === activeCfg.primaryPositionElementId
  );
  const selectedSecondaryEl = hotkeyElements.find(
    (el) => el.id === activeCfg.secondaryPositionElementId
  );

  const handleNumberChange = (which: 'primary' | 'secondary', raw: string) => {
    const digits = raw.replace(/\D/g, '');
    const count = digits === '' ? 0 : Math.min(MAX_HOTKEY_SLOTS, parseInt(digits, 10));
    if (which === 'primary') {
      const nextIds = [...activeCfg.primarySlotElementIds];
      while (nextIds.length < count) nextIds.push('');
      onUpdateSlotHotkeyBar(activeSlotIdx, {
        ...activeCfg,
        numberOfPrimarySlots: count,
        primarySlotElementIds: nextIds,
      });
    } else {
      const nextIds = [...activeCfg.secondarySlotElementIds];
      while (nextIds.length < count) nextIds.push('');
      onUpdateSlotHotkeyBar(activeSlotIdx, {
        ...activeCfg,
        numberOfSecondarySlots: count,
        secondarySlotElementIds: nextIds,
      });
    }
  };

  const handleSelectSlot = (which: 'primary' | 'secondary', slotIdx: number, elementId: string) => {
    if (which === 'primary') {
      const nextIds = [...activeCfg.primarySlotElementIds];
      while (nextIds.length <= slotIdx) nextIds.push('');
      nextIds[slotIdx] = elementId;
      onUpdateSlotHotkeyBar(activeSlotIdx, {
        ...activeCfg,
        primarySlotElementIds: nextIds,
      });
    } else {
      const nextIds = [...activeCfg.secondarySlotElementIds];
      while (nextIds.length <= slotIdx) nextIds.push('');
      nextIds[slotIdx] = elementId;
      onUpdateSlotHotkeyBar(activeSlotIdx, {
        ...activeCfg,
        secondarySlotElementIds: nextIds,
      });
    }
  };

  const handleSavePreset = () => {
    const trimmed = presetName.trim();
    if (!trimmed) return;
    onSaveHotkeyBarPreset(trimmed, cloneHotkeyBarConfig(activeCfg));
    setPresetName('');
    setPresetNotice(`Preset "${trimmed}" salvo.`);
    window.setTimeout(() => setPresetNotice(null), 2500);
  };

  const handleLoadPreset = (preset: HotkeyBarPreset) => {
    onUpdateSlotHotkeyBar(activeSlotIdx, cloneHotkeyBarConfig(preset.data));
    setPresetModalOpen(false);
    setPresetNotice(`Preset "${preset.name}" carregado em personagem ${activeSlotIdx + 1}.`);
    window.setTimeout(() => setPresetNotice(null), 2500);
  };

  return (
    <section className="px-6 py-6 sm:px-8">
      {/* Title: hotkeys/action bar */}
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="text-base font-semibold tracking-tight text-slate-900">
          hotkeys/action bar
        </h2>
        <span className="text-xs text-slate-500">
          {hotkeyElements.length} elemento(s) de categoria hotkey bar disponível(is)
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
              setPresetName(`Hotkeys personagem ${activeSlotIdx + 1}`);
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
                  ? `${activeSlot.characterName.trim()} - hotkeys`
                  : `Hotkeys personagem ${activeSlotIdx + 1}`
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
                Nenhum personagem adicionado a este slot em General Configs
              </span>
            )}
          </div>
        </div>

        {/* Dropdowns: hotkey/action bar position & secondary hotkey/action bar position */}
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div>
            <label
              htmlFor={`hk-primary-pos-${activeSlotIdx}`}
              className="block text-xs font-semibold text-slate-800"
            >
              hotkey/action bar position
            </label>
            <select
              id={`hk-primary-pos-${activeSlotIdx}`}
              value={activeCfg.primaryPositionElementId}
              onChange={(e) =>
                onUpdateSlotHotkeyBar(activeSlotIdx, {
                  ...activeCfg,
                  primaryPositionElementId: e.target.value,
                })
              }
              className="mt-1.5 h-9 w-full rounded-md border border-slate-300 bg-white px-3 text-xs text-slate-900 focus:border-teal-700 focus:outline-none focus:ring-2 focus:ring-teal-700/15"
            >
              <option value="">
                {hotkeyElements.length === 0
                  ? 'Nenhum elemento hotkey bar adicionado'
                  : 'Selecionar hotkey/action bar position…'}
              </option>
              {hotkeyElements.map((el) => (
                <option key={el.id} value={el.id}>
                  {el.name} ({el.steps?.length || 1} etapa(s))
                </option>
              ))}
            </select>
          </div>

          <div>
            <label
              htmlFor={`hk-secondary-pos-${activeSlotIdx}`}
              className="block text-xs font-semibold text-slate-800"
            >
              secondary hotkey/action bar position
            </label>
            <select
              id={`hk-secondary-pos-${activeSlotIdx}`}
              value={activeCfg.secondaryPositionElementId}
              onChange={(e) =>
                onUpdateSlotHotkeyBar(activeSlotIdx, {
                  ...activeCfg,
                  secondaryPositionElementId: e.target.value,
                })
              }
              className="mt-1.5 h-9 w-full rounded-md border border-slate-300 bg-white px-3 text-xs text-slate-900 focus:border-teal-700 focus:outline-none focus:ring-2 focus:ring-teal-700/15"
            >
              <option value="">
                {hotkeyElements.length === 0
                  ? 'Nenhum elemento hotkey bar adicionado'
                  : 'Selecionar secondary hotkey/action bar position…'}
              </option>
              {hotkeyElements.map((el) => (
                <option key={el.id} value={el.id}>
                  {el.name} ({el.steps?.length || 1} etapa(s))
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* Numeric inputs: number of hotkey/action bar slots & secondary */}
        <div className="flex flex-wrap items-center gap-x-8 gap-y-3 pt-1">
          <div className="flex flex-wrap items-center gap-3">
            <label
              htmlFor={`hk-primary-count-${activeSlotIdx}`}
              className="text-xs font-semibold text-slate-800"
            >
              number of hotkey/action bar slots
            </label>
            <input
              id={`hk-primary-count-${activeSlotIdx}`}
              type="text"
              inputMode="numeric"
              value={
                activeCfg.numberOfPrimarySlots === 0
                  ? ''
                  : String(activeCfg.numberOfPrimarySlots)
              }
              onChange={(e) => handleNumberChange('primary', e.target.value)}
              placeholder="0"
              className="h-9 w-20 rounded-md border border-slate-300 bg-white text-center font-mono text-sm font-medium tabular-nums text-slate-900 placeholder:text-slate-400 focus:border-teal-700 focus:outline-none focus:ring-2 focus:ring-teal-700/15"
            />
            <span className="font-mono text-xs tabular-nums text-slate-500">
              (0–{MAX_HOTKEY_SLOTS})
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <label
              htmlFor={`hk-secondary-count-${activeSlotIdx}`}
              className="text-xs font-semibold text-slate-800"
            >
              number of secondary hotkey/action bar slots
            </label>
            <input
              id={`hk-secondary-count-${activeSlotIdx}`}
              type="text"
              inputMode="numeric"
              value={
                activeCfg.numberOfSecondarySlots === 0
                  ? ''
                  : String(activeCfg.numberOfSecondarySlots)
              }
              onChange={(e) => handleNumberChange('secondary', e.target.value)}
              placeholder="0"
              className="h-9 w-20 rounded-md border border-slate-300 bg-white text-center font-mono text-sm font-medium tabular-nums text-slate-900 placeholder:text-slate-400 focus:border-teal-700 focus:outline-none focus:ring-2 focus:ring-teal-700/15"
            />
            <span className="font-mono text-xs tabular-nums text-slate-500">
              (0–{MAX_HOTKEY_SLOTS})
            </span>
          </div>
        </div>

        {/* Primary Bar Preview + set hotkey/action bar slots position */}
        <BarPreviewGrid
          idPrefix={`char-${activeSlotIdx}-hk-primary`}
          previewHeading="Pré-visualização da hotkey/action bar"
          emptyPositionLabel="hotkey/action bar position"
          slotsHeading="set hotkey/action bar slots position"
          slotCountLabel="number of hotkey/action bar slots"
          selectedBarElement={selectedPrimaryEl}
          slotCount={activeCfg.numberOfPrimarySlots}
          slotElementIds={activeCfg.primarySlotElementIds}
          hotkeyElements={hotkeyElements}
          hoveredSlotIdx={hoveredPrimaryIdx}
          onHoverSlot={setHoveredPrimaryIdx}
          onSelectSlotElement={(idx, elId) => handleSelectSlot('primary', idx, elId)}
        />

        {/* Secondary Bar Preview + set secondary hotkey/action bar slots position */}
        <BarPreviewGrid
          idPrefix={`char-${activeSlotIdx}-hk-secondary`}
          previewHeading="Pré-visualização da secondary hotkey/action bar"
          emptyPositionLabel="secondary hotkey/action bar position"
          slotsHeading="set secondary hotkey/action bar slots position"
          slotCountLabel="number of secondary hotkey/action bar slots"
          selectedBarElement={selectedSecondaryEl}
          slotCount={activeCfg.numberOfSecondarySlots}
          slotElementIds={activeCfg.secondarySlotElementIds}
          hotkeyElements={hotkeyElements}
          hoveredSlotIdx={hoveredSecondaryIdx}
          onHoverSlot={setHoveredSecondaryIdx}
          onSelectSlotElement={(idx, elId) => handleSelectSlot('secondary', idx, elId)}
        />
      </div>

      {/* Hotkeys/Action Bar Preset Save / Load Modal */}
      {presetModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 p-4 backdrop-blur-[2px]"
          role="dialog"
          aria-modal="true"
          aria-labelledby="hotkey-preset-modal-title"
          onClick={(e) => {
            if (e.target === e.currentTarget) setPresetModalOpen(false);
          }}
        >
          <div className="w-full max-w-lg rounded-lg border border-slate-200 bg-white shadow-xl">
            <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4">
              <div>
                <h3
                  id="hotkey-preset-modal-title"
                  className="text-base font-semibold text-slate-900"
                >
                  {presetModalMode === 'save'
                    ? `Salvar preset de hotkeys/action bar — personagem ${activeSlotIdx + 1}`
                    : `Presets de hotkeys/action bar — personagem ${activeSlotIdx + 1}`}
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
              <div>
                <label
                  htmlFor="new-hotkey-preset-name"
                  className="block text-xs font-semibold text-slate-800"
                >
                  Salvar configuração atual como preset
                </label>
                <div className="mt-1.5 flex gap-2">
                  <input
                    ref={presetInputRef}
                    id="new-hotkey-preset-name"
                    type="text"
                    value={presetName}
                    onChange={(e) => setPresetName(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' && presetName.trim()) {
                        handleSavePreset();
                      }
                    }}
                    placeholder="Ex: Barra principal 12 slots"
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

              <div>
                <div className="mb-2 text-xs font-semibold text-slate-800">
                  Presets salvos ({config.hotkeyBarPresets.length})
                </div>
                {config.hotkeyBarPresets.length === 0 ? (
                  <p className="rounded-md bg-slate-50 px-4 py-6 text-center text-xs text-slate-400">
                    Nenhum preset salvo ainda.
                  </p>
                ) : (
                  <ul className="max-h-60 divide-y divide-slate-200 overflow-y-auto rounded-md border border-slate-200">
                    {config.hotkeyBarPresets.map((preset) => (
                      <li
                        key={preset.id}
                        className="flex items-center justify-between gap-3 px-4 py-2.5 text-xs hover:bg-slate-50"
                      >
                        <div className="min-w-0 flex-1">
                          <div className="truncate font-medium text-slate-900">{preset.name}</div>
                          <div className="font-mono text-[11px] tabular-nums text-slate-500">
                            {preset.data.numberOfPrimarySlots} +{' '}
                            {preset.data.numberOfSecondarySlots} slot(s) · {preset.savedAt}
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
                            onClick={() => onDeleteHotkeyBarPreset(preset.id)}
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
    </section>
  );
};
