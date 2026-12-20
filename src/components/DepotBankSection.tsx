import React, { useEffect, useMemo, useRef, useState } from 'react';
import { FolderOpen, Save, Trash2, X, Image as ImageIcon } from 'lucide-react';
import {
  BankPageConfig,
  BankPreset,
  EssentialElement,
  GeneralConfigState,
  RegionCapture,
  SlotBankConfig,
} from '../types';

interface DepotBankSectionProps {
  config: GeneralConfigState;
  onUpdateSlotBank: (slotIndex: number, next: SlotBankConfig) => void;
  onSaveBankPreset: (name: string, data: SlotBankConfig) => void;
  onDeleteBankPreset: (presetId: string) => void;
}

const SLOT_COUNT = 5;
const MAX_BANK_SLOTS_PER_PAGE = 60;
const MAX_BANK_PAGES = 20;

interface OverlayBox {
  key: string;
  index: number;
  label: string;
  elementName: string;
  kind: 'page' | 'slot';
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

function createEmptyBankPage(): BankPageConfig {
  return {
    pageElementId: '',
    slotElementIds: [],
  };
}

function cloneBankConfig(cfg: SlotBankConfig): SlotBankConfig {
  return {
    bankPositionElementId: cfg.bankPositionElementId,
    bankCloseButtonElementId: cfg.bankCloseButtonElementId,
    bankDepositAllKeyElementId: cfg.bankDepositAllKeyElementId,
    numberOfBankSlotsPerPage: cfg.numberOfBankSlotsPerPage,
    numberOfBankPages: cfg.numberOfBankPages,
    pages: cfg.pages.map((p) => ({
      pageElementId: p.pageElementId,
      slotElementIds: [...p.slotElementIds],
    })),
  };
}

function computeOverlapBox(
  bankPosRegion: RegionCapture,
  targetRegion: RegionCapture,
  meta: { key: string; index: number; label: string; elementName: string; kind: 'page' | 'slot' }
): OverlayBox | null {
  const bCw = bankPosRegion.canvasWidth || 680;
  const bCh = bankPosRegion.canvasHeight || 380;
  const tCw = targetRegion.canvasWidth || bCw;
  const tCh = targetRegion.canvasHeight || bCh;

  const normX = (targetRegion.x / tCw) * bCw;
  const normY = (targetRegion.y / tCh) * bCh;
  const normW = (targetRegion.width / tCw) * bCw;
  const normH = (targetRegion.height / tCh) * bCh;

  const overlaps =
    normX < bankPosRegion.x + bankPosRegion.width &&
    normX + normW > bankPosRegion.x &&
    normY < bankPosRegion.y + bankPosRegion.height &&
    normY + normH > bankPosRegion.y;

  if (!overlaps) return null;

  const clampedLeft = Math.max(0, normX - bankPosRegion.x);
  const clampedTop = Math.max(0, normY - bankPosRegion.y);
  const clampedRight = Math.min(bankPosRegion.width, normX + normW - bankPosRegion.x);
  const clampedBottom = Math.min(bankPosRegion.height, normY + normH - bankPosRegion.y);

  return {
    ...meta,
    leftPct: (clampedLeft / bankPosRegion.width) * 100,
    topPct: (clampedTop / bankPosRegion.height) * 100,
    widthPct: (Math.max(2, clampedRight - clampedLeft) / bankPosRegion.width) * 100,
    heightPct: (Math.max(2, clampedBottom - clampedTop) / bankPosRegion.height) * 100,
  };
}

export const DepotBankSection: React.FC<DepotBankSectionProps> = ({
  config,
  onUpdateSlotBank,
  onSaveBankPreset,
  onDeleteBankPreset,
}) => {
  const [activeSlotIdx, setActiveSlotIdx] = useState<number>(0);
  const [activePageIdx, setActivePageIdx] = useState<number>(0);
  const [presetModalOpen, setPresetModalOpen] = useState(false);
  const [presetModalMode, setPresetModalMode] = useState<'load' | 'save'>('load');
  const [presetName, setPresetName] = useState('');
  const [presetNotice, setPresetNotice] = useState<string | null>(null);
  const [hoveredPageIdx, setHoveredPageIdx] = useState<number | null>(null);
  const [hoveredSlotIdx, setHoveredSlotIdx] = useState<number | null>(null);
  const presetInputRef = useRef<HTMLInputElement | null>(null);

  const bankElements = useMemo(
    () => config.essentialElements.filter((el) => el.elementType === 'bank'),
    [config.essentialElements]
  );

  const activeSlot = config.slots[activeSlotIdx] ?? null;
  const activeBankConfig: SlotBankConfig = config.bankConfigs[activeSlotIdx] ?? {
    bankPositionElementId: '',
    bankCloseButtonElementId: '',
    bankDepositAllKeyElementId: '',
    numberOfBankSlotsPerPage: 0,
    numberOfBankPages: 0,
    pages: [],
  };

  useEffect(() => {
    if (activeBankConfig.numberOfBankPages === 0) {
      setActivePageIdx(0);
    } else if (activePageIdx >= activeBankConfig.numberOfBankPages) {
      setActivePageIdx(activeBankConfig.numberOfBankPages - 1);
    }
  }, [activeBankConfig.numberOfBankPages, activePageIdx]);

  const activePageConfig: BankPageConfig =
    activeBankConfig.pages[activePageIdx] ?? createEmptyBankPage();

  const selectedBankPosElement = bankElements.find(
    (el) => el.id === activeBankConfig.bankPositionElementId
  );
  const bankPosRegion = getElementRegion(selectedBankPosElement);
  const bankPosPreviewUrl = getElementPreviewUrl(selectedBankPosElement);
  const bankPosDims = getElementDimensionsLabel(selectedBankPosElement);

  const { pageBoxes, slotBoxes, outsidePages, outsideSlots } = useMemo(() => {
    const pBoxes: OverlayBox[] = [];
    const sBoxes: OverlayBox[] = [];
    const outPages: string[] = [];
    const outSlots: string[] = [];

    if (!bankPosRegion || bankPosRegion.width <= 0 || bankPosRegion.height <= 0) {
      return { pageBoxes: pBoxes, slotBoxes: sBoxes, outsidePages: outPages, outsideSlots: outSlots };
    }

    // Blue BPx boxes for every configured bank page (set page x)
    for (let p = 0; p < activeBankConfig.numberOfBankPages; p += 1) {
      const pageElemId = activeBankConfig.pages[p]?.pageElementId;
      if (!pageElemId) continue;
      const el = bankElements.find((item) => item.id === pageElemId);
      const region = getElementRegion(el);
      if (!region) continue;

      const box = computeOverlapBox(bankPosRegion, region, {
        key: `BP-${p}`,
        index: p,
        label: `BP${p + 1}`,
        elementName: el?.name ?? `set page ${p + 1}`,
        kind: 'page',
      });
      if (box) {
        pBoxes.push(box);
      } else {
        outPages.push(`BP${p + 1}`);
      }
    }

    // Red BSx boxes for the slots configured on the active bank page tab
    const currentPage = activeBankConfig.pages[activePageIdx];
    if (currentPage && activeBankConfig.numberOfBankPages > 0) {
      for (let s = 0; s < activeBankConfig.numberOfBankSlotsPerPage; s += 1) {
        const slotElemId = currentPage.slotElementIds[s];
        if (!slotElemId) continue;
        const el = bankElements.find((item) => item.id === slotElemId);
        const region = getElementRegion(el);
        if (!region) continue;

        const box = computeOverlapBox(bankPosRegion, region, {
          key: `BS-${s}`,
          index: s,
          label: `BS${s + 1}`,
          elementName: el?.name ?? `slot ${s + 1}`,
          kind: 'slot',
        });
        if (box) {
          sBoxes.push(box);
        } else {
          outSlots.push(`BS${s + 1}`);
        }
      }
    }

    return { pageBoxes: pBoxes, slotBoxes: sBoxes, outsidePages: outPages, outsideSlots: outSlots };
  }, [
    bankPosRegion,
    activeBankConfig.numberOfBankPages,
    activeBankConfig.numberOfBankSlotsPerPage,
    activeBankConfig.pages,
    activePageIdx,
    bankElements,
  ]);

  const ensurePagesArray = (pages: BankPageConfig[], pageCount: number, slotCount: number): BankPageConfig[] => {
    const next = pages.map((p) => ({
      pageElementId: p.pageElementId,
      slotElementIds: [...p.slotElementIds],
    }));
    while (next.length < pageCount) {
      next.push(createEmptyBankPage());
    }
    for (let i = 0; i < pageCount; i += 1) {
      while (next[i].slotElementIds.length < slotCount) {
        next[i].slotElementIds.push('');
      }
    }
    return next;
  };

  const handleNumberOfSlotsChange = (raw: string) => {
    const digits = raw.replace(/\D/g, '');
    const count = digits === '' ? 0 : Math.min(MAX_BANK_SLOTS_PER_PAGE, parseInt(digits, 10));
    const nextPages = ensurePagesArray(
      activeBankConfig.pages,
      activeBankConfig.numberOfBankPages,
      count
    );
    onUpdateSlotBank(activeSlotIdx, {
      ...activeBankConfig,
      numberOfBankSlotsPerPage: count,
      pages: nextPages,
    });
  };

  const handleNumberOfPagesChange = (raw: string) => {
    const digits = raw.replace(/\D/g, '');
    const count = digits === '' ? 0 : Math.min(MAX_BANK_PAGES, parseInt(digits, 10));
    const nextPages = ensurePagesArray(
      activeBankConfig.pages,
      count,
      activeBankConfig.numberOfBankSlotsPerPage
    );
    if (count > 0 && activePageIdx >= count) {
      setActivePageIdx(count - 1);
    } else if (count === 0) {
      setActivePageIdx(0);
    }
    onUpdateSlotBank(activeSlotIdx, {
      ...activeBankConfig,
      numberOfBankPages: count,
      pages: nextPages,
    });
  };

  const handleSelectPageElement = (pageIdx: number, elementId: string) => {
    const nextPages = ensurePagesArray(
      activeBankConfig.pages,
      Math.max(activeBankConfig.numberOfBankPages, pageIdx + 1),
      activeBankConfig.numberOfBankSlotsPerPage
    );
    nextPages[pageIdx].pageElementId = elementId;
    onUpdateSlotBank(activeSlotIdx, {
      ...activeBankConfig,
      pages: nextPages,
    });
  };

  const handleSelectSlotElement = (pageIdx: number, slotIdx: number, elementId: string) => {
    const nextPages = ensurePagesArray(
      activeBankConfig.pages,
      Math.max(activeBankConfig.numberOfBankPages, pageIdx + 1),
      Math.max(activeBankConfig.numberOfBankSlotsPerPage, slotIdx + 1)
    );
    nextPages[pageIdx].slotElementIds[slotIdx] = elementId;
    onUpdateSlotBank(activeSlotIdx, {
      ...activeBankConfig,
      pages: nextPages,
    });
  };

  const handleSavePreset = () => {
    const trimmed = presetName.trim();
    if (!trimmed) return;
    onSaveBankPreset(trimmed, cloneBankConfig(activeBankConfig));
    setPresetName('');
    setPresetNotice(`Preset "${trimmed}" salvo.`);
    window.setTimeout(() => setPresetNotice(null), 2500);
  };

  const handleLoadPreset = (preset: BankPreset) => {
    onUpdateSlotBank(activeSlotIdx, cloneBankConfig(preset.data));
    setPresetModalOpen(false);
    setActivePageIdx(0);
    setPresetNotice(`Preset "${preset.name}" carregado em personagem ${activeSlotIdx + 1}.`);
    window.setTimeout(() => setPresetNotice(null), 2500);
  };

  return (
    <section className="px-6 py-6 sm:px-8">
      {/* Title: depot/bank */}
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="text-base font-semibold tracking-tight text-slate-900">depot/bank</h2>
        <span className="text-xs text-slate-500">
          {bankElements.length} elemento(s) de categoria bank disponível(is)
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
              onClick={() => {
                setActiveSlotIdx(idx);
                setActivePageIdx(0);
              }}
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
              setPresetName(`Bank personagem ${activeSlotIdx + 1}`);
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
                  ? `${activeSlot.characterName.trim()} - bank`
                  : `Bank personagem ${activeSlotIdx + 1}`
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

        {/* 3 bank element dropdowns side by side */}
        <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
          <div>
            <label
              htmlFor={`bank-pos-${activeSlotIdx}`}
              className="block text-xs font-semibold text-slate-800"
            >
              bank position
            </label>
            <select
              id={`bank-pos-${activeSlotIdx}`}
              value={activeBankConfig.bankPositionElementId}
              onChange={(e) =>
                onUpdateSlotBank(activeSlotIdx, {
                  ...activeBankConfig,
                  bankPositionElementId: e.target.value,
                })
              }
              className="mt-1.5 h-9 w-full rounded-md border border-slate-300 bg-white px-3 text-xs text-slate-900 focus:border-teal-700 focus:outline-none focus:ring-2 focus:ring-teal-700/15"
            >
              <option value="">
                {bankElements.length === 0
                  ? 'Nenhum elemento bank adicionado'
                  : 'Selecionar bank position…'}
              </option>
              {bankElements.map((el) => (
                <option key={el.id} value={el.id}>
                  {el.name} ({el.steps?.length || 1} etapa(s))
                </option>
              ))}
            </select>
          </div>

          <div>
            <label
              htmlFor={`bank-close-${activeSlotIdx}`}
              className="block text-xs font-semibold text-slate-800"
            >
              bank close button
            </label>
            <select
              id={`bank-close-${activeSlotIdx}`}
              value={activeBankConfig.bankCloseButtonElementId}
              onChange={(e) =>
                onUpdateSlotBank(activeSlotIdx, {
                  ...activeBankConfig,
                  bankCloseButtonElementId: e.target.value,
                })
              }
              className="mt-1.5 h-9 w-full rounded-md border border-slate-300 bg-white px-3 text-xs text-slate-900 focus:border-teal-700 focus:outline-none focus:ring-2 focus:ring-teal-700/15"
            >
              <option value="">
                {bankElements.length === 0
                  ? 'Nenhum elemento bank adicionado'
                  : 'Selecionar bank close button…'}
              </option>
              {bankElements.map((el) => (
                <option key={el.id} value={el.id}>
                  {el.name} ({el.steps?.length || 1} etapa(s))
                </option>
              ))}
            </select>
          </div>

          <div>
            <label
              htmlFor={`bank-deposit-all-${activeSlotIdx}`}
              className="block text-xs font-semibold text-slate-800"
            >
              bank deposit all key
            </label>
            <select
              id={`bank-deposit-all-${activeSlotIdx}`}
              value={activeBankConfig.bankDepositAllKeyElementId}
              onChange={(e) =>
                onUpdateSlotBank(activeSlotIdx, {
                  ...activeBankConfig,
                  bankDepositAllKeyElementId: e.target.value,
                })
              }
              className="mt-1.5 h-9 w-full rounded-md border border-slate-300 bg-white px-3 text-xs text-slate-900 focus:border-teal-700 focus:outline-none focus:ring-2 focus:ring-teal-700/15"
            >
              <option value="">
                {bankElements.length === 0
                  ? 'Nenhum elemento bank adicionado'
                  : 'Selecionar bank deposit all key…'}
              </option>
              {bankElements.map((el) => (
                <option key={el.id} value={el.id}>
                  {el.name} ({el.steps?.length || 1} etapa(s))
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* Numeric inputs: number of bank slots per page & number of bank pages */}
        <div className="flex flex-wrap items-center gap-6 pt-1">
          <div className="flex flex-wrap items-center gap-3">
            <label
              htmlFor={`bank-slots-per-page-${activeSlotIdx}`}
              className="text-xs font-semibold text-slate-800"
            >
              number of bank slots per page
            </label>
            <input
              id={`bank-slots-per-page-${activeSlotIdx}`}
              type="text"
              inputMode="numeric"
              value={
                activeBankConfig.numberOfBankSlotsPerPage === 0
                  ? ''
                  : String(activeBankConfig.numberOfBankSlotsPerPage)
              }
              onChange={(e) => handleNumberOfSlotsChange(e.target.value)}
              placeholder="0"
              className="h-9 w-20 rounded-md border border-slate-300 bg-white text-center font-mono text-sm font-medium tabular-nums text-slate-900 placeholder:text-slate-400 focus:border-teal-700 focus:outline-none focus:ring-2 focus:ring-teal-700/15"
            />
            <span className="font-mono text-xs tabular-nums text-slate-500">
              (0–{MAX_BANK_SLOTS_PER_PAGE})
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <label
              htmlFor={`bank-pages-${activeSlotIdx}`}
              className="text-xs font-semibold text-slate-800"
            >
              number of bank pages
            </label>
            <input
              id={`bank-pages-${activeSlotIdx}`}
              type="text"
              inputMode="numeric"
              value={
                activeBankConfig.numberOfBankPages === 0
                  ? ''
                  : String(activeBankConfig.numberOfBankPages)
              }
              onChange={(e) => handleNumberOfPagesChange(e.target.value)}
              placeholder="0"
              className="h-9 w-20 rounded-md border border-slate-300 bg-white text-center font-mono text-sm font-medium tabular-nums text-slate-900 placeholder:text-slate-400 focus:border-teal-700 focus:outline-none focus:ring-2 focus:ring-teal-700/15"
            />
            <span className="font-mono text-xs tabular-nums text-slate-500">
              (0–{MAX_BANK_PAGES})
            </span>
          </div>
        </div>

        {/* Split Area: Left = bank position preview with BPx (blue) & BSx (red) overlays | Right = page tabs */}
        <div className="grid grid-cols-1 gap-6 border-t border-slate-200 pt-5 lg:grid-cols-12">
          {/* Left: Bank Position Reference Image */}
          <div className="lg:col-span-5">
            <div className="mb-2 flex items-baseline justify-between gap-2">
              <span className="text-xs font-semibold text-slate-800">
                {selectedBankPosElement ? selectedBankPosElement.name : 'Pré-visualização do bank'}
              </span>
              {bankPosDims && (
                <span className="font-mono text-[11px] tabular-nums text-slate-500">
                  {bankPosDims}
                </span>
              )}
            </div>

            <div className="flex min-h-[260px] w-full items-center justify-center overflow-hidden rounded-md border border-slate-200 bg-slate-50/70 p-4">
              {bankPosPreviewUrl ? (
                <div className="relative inline-block max-w-full leading-none">
                  <img
                    src={bankPosPreviewUrl}
                    alt={`Posição do bank: ${selectedBankPosElement?.name ?? ''}`}
                    className="block max-h-[360px] w-auto max-w-full rounded"
                  />

                  {/* Blue BPx boxes for bank pages */}
                  {pageBoxes.map((box) => {
                    const isHighlighted =
                      hoveredPageIdx === box.index || activePageIdx === box.index;
                    return (
                      <div
                        key={box.key}
                        title={`${box.label} · ${box.elementName}`}
                        onMouseEnter={() => setHoveredPageIdx(box.index)}
                        onMouseLeave={() => setHoveredPageIdx(null)}
                        onClick={() => setActivePageIdx(box.index)}
                        className={`absolute flex cursor-pointer items-center justify-center border-2 transition-colors ${
                          isHighlighted
                            ? 'z-30 border-blue-700 bg-blue-600/35 ring-2 ring-white/80'
                            : 'z-10 border-blue-600 bg-blue-600/20'
                        }`}
                        style={{
                          left: `${box.leftPct}%`,
                          top: `${box.topPct}%`,
                          width: `${box.widthPct}%`,
                          height: `${box.heightPct}%`,
                        }}
                      >
                        <span className="rounded bg-blue-600 px-1 py-0.5 font-mono text-[10px] font-semibold leading-none text-white shadow-sm">
                          {box.label}
                        </span>
                      </div>
                    );
                  })}

                  {/* Red BSx boxes for slots on the active bank page */}
                  {slotBoxes.map((box) => {
                    const isHovered = hoveredSlotIdx === box.index;
                    return (
                      <div
                        key={box.key}
                        title={`${box.label} (page ${activePageIdx + 1}) · ${box.elementName}`}
                        onMouseEnter={() => setHoveredSlotIdx(box.index)}
                        onMouseLeave={() => setHoveredSlotIdx(null)}
                        className={`absolute flex items-center justify-center border-2 transition-colors ${
                          isHovered
                            ? 'z-30 border-red-700 bg-red-600/35 ring-2 ring-white/80'
                            : 'z-20 border-red-600 bg-red-600/20'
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
                    Selecione um elemento de categoria <span className="font-mono">bank</span> com
                    marcação salva em <strong className="font-medium text-slate-600">bank position</strong>.
                  </p>
                </div>
              )}
            </div>

            {bankPosPreviewUrl &&
              (pageBoxes.length > 0 ||
                slotBoxes.length > 0 ||
                outsidePages.length > 0 ||
                outsideSlots.length > 0) && (
                <div className="mt-2 space-y-1 text-[11px] text-slate-500">
                  {pageBoxes.length > 0 && (
                    <p>
                      <span className="font-mono font-medium text-blue-700">
                        {pageBoxes.length}
                      </span>{' '}
                      página(s) sobreposta(s) ({pageBoxes.map((b) => b.label).join(', ')}).
                    </p>
                  )}
                  {slotBoxes.length > 0 && (
                    <p>
                      <span className="font-mono font-medium text-red-700">
                        {slotBoxes.length}
                      </span>{' '}
                      slot(s) sobreposto(s) na página {activePageIdx + 1} (
                      {slotBoxes.map((b) => b.label).join(', ')}).
                    </p>
                  )}
                  {(outsidePages.length > 0 || outsideSlots.length > 0) && (
                    <p className="text-amber-700">
                      Fora dos limites de bank position:{' '}
                      <span className="font-mono font-medium">
                        {[...outsidePages, ...outsideSlots].join(', ')}
                      </span>
                      .
                    </p>
                  )}
                </div>
              )}
          </div>

          {/* Right: Bank page tabs matching number of bank pages */}
          <div className="lg:col-span-7">
            <div className="mb-2 flex items-baseline justify-between gap-2">
              <h3 className="text-sm font-semibold text-slate-900">bank pages &amp; slots</h3>
              <span className="font-mono text-xs tabular-nums text-slate-500">
                {activeBankConfig.numberOfBankPages} página(s) ·{' '}
                {activeBankConfig.numberOfBankSlotsPerPage} slot(s)/pág
              </span>
            </div>

            {activeBankConfig.numberOfBankPages === 0 ? (
              <div className="flex min-h-[260px] items-center justify-center rounded-md border border-slate-200 bg-slate-50/70 px-6 text-center text-xs text-slate-400">
                Informe um valor maior que 0 em{' '}
                <strong className="mx-1 font-medium text-slate-600">number of bank pages</strong> para
                gerar as abas de configuração das páginas e slots.
              </div>
            ) : (
              <div className="overflow-hidden rounded-md border border-slate-200 bg-slate-50/70">
                {/* Page Sub-Tabs */}
                <div
                  className="flex flex-wrap gap-1 border-b border-slate-200 bg-white px-2 pt-1.5"
                  role="tablist"
                >
                  {Array.from({ length: activeBankConfig.numberOfBankPages }, (_, pIdx) => {
                    const isSelected = pIdx === activePageIdx;
                    return (
                      <button
                        key={pIdx}
                        type="button"
                        role="tab"
                        aria-selected={isSelected}
                        onClick={() => setActivePageIdx(pIdx)}
                        onMouseEnter={() => setHoveredPageIdx(pIdx)}
                        onMouseLeave={() => setHoveredPageIdx(null)}
                        className={`-mb-px whitespace-nowrap shrink-0 border-b-2 px-3 py-2 text-xs font-semibold transition-colors ${
                          isSelected
                            ? 'border-blue-600 text-blue-900'
                            : 'border-transparent text-slate-500 hover:border-slate-300 hover:text-slate-900'
                        }`}
                      >
                        page {pIdx + 1}
                        <span className="ml-1 font-mono text-[10px] font-medium text-blue-600">
                          BP{pIdx + 1}
                        </span>
                      </button>
                    );
                  })}
                </div>

                {/* Active Page Body */}
                <div className="space-y-4 p-4">
                  {/* set page x dropdown */}
                  <div
                    onMouseEnter={() => setHoveredPageIdx(activePageIdx)}
                    onMouseLeave={() => setHoveredPageIdx(null)}
                    className={`rounded-md border p-3 transition-colors ${
                      hoveredPageIdx === activePageIdx
                        ? 'border-blue-500 bg-blue-50/40'
                        : 'border-slate-200 bg-white'
                    }`}
                  >
                    <label
                      htmlFor={`bank-${activeSlotIdx}-page-${activePageIdx}`}
                      className="flex items-center justify-between text-xs font-semibold text-slate-800"
                    >
                      <span>set page {activePageIdx + 1}</span>
                      <span className="font-mono text-[10px] font-semibold text-blue-600">
                        BP{activePageIdx + 1}
                      </span>
                    </label>
                    <select
                      id={`bank-${activeSlotIdx}-page-${activePageIdx}`}
                      value={activePageConfig.pageElementId}
                      onFocus={() => setHoveredPageIdx(activePageIdx)}
                      onBlur={() => setHoveredPageIdx(null)}
                      onChange={(e) => handleSelectPageElement(activePageIdx, e.target.value)}
                      className="mt-1.5 h-8 w-full rounded border border-slate-300 bg-white px-2 text-xs text-slate-900 focus:border-blue-600 focus:outline-none"
                    >
                      <option value="">
                        {bankElements.length === 0
                          ? 'Sem elementos bank'
                          : 'Selecionar marcação da página…'}
                      </option>
                      {bankElements.map((el) => (
                        <option key={el.id} value={el.id}>
                          {el.name}
                        </option>
                      ))}
                    </select>
                  </div>

                  {/* Slots for active page */}
                  {activeBankConfig.numberOfBankSlotsPerPage === 0 ? (
                    <div className="rounded-md border border-dashed border-slate-300 bg-white px-4 py-6 text-center text-xs text-slate-400">
                      Informe um valor em{' '}
                      <strong className="font-medium text-slate-600">
                        number of bank slots per page
                      </strong>{' '}
                      para exibir os slots desta página.
                    </div>
                  ) : (
                    <div className="max-h-[340px] overflow-y-auto pr-0.5">
                      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                        {Array.from(
                          { length: activeBankConfig.numberOfBankSlotsPerPage },
                          (_, sIdx) => {
                            const currentVal = activePageConfig.slotElementIds[sIdx] ?? '';
                            return (
                              <div
                                key={sIdx}
                                onMouseEnter={() => setHoveredSlotIdx(sIdx)}
                                onMouseLeave={() => setHoveredSlotIdx(null)}
                                className={`rounded-md border p-2.5 transition-colors ${
                                  hoveredSlotIdx === sIdx
                                    ? 'border-red-500 bg-red-50/40'
                                    : 'border-slate-200 bg-white'
                                }`}
                              >
                                <label
                                  htmlFor={`bank-${activeSlotIdx}-p-${activePageIdx}-s-${sIdx}`}
                                  className="flex items-center justify-between font-mono text-[11px] font-semibold tabular-nums text-slate-700"
                                >
                                  <span>slot {sIdx + 1}</span>
                                  <span className="text-[10px] font-medium text-red-600">
                                    BS{sIdx + 1}
                                  </span>
                                </label>
                                <select
                                  id={`bank-${activeSlotIdx}-p-${activePageIdx}-s-${sIdx}`}
                                  value={currentVal}
                                  onFocus={() => setHoveredSlotIdx(sIdx)}
                                  onBlur={() => setHoveredSlotIdx(null)}
                                  onChange={(e) =>
                                    handleSelectSlotElement(activePageIdx, sIdx, e.target.value)
                                  }
                                  className="mt-1 h-8 w-full rounded border border-slate-300 bg-white px-2 text-xs text-slate-900 focus:border-teal-700 focus:outline-none"
                                >
                                  <option value="">
                                    {bankElements.length === 0
                                      ? 'Sem elementos bank'
                                      : 'Selecionar marcação…'}
                                  </option>
                                  {bankElements.map((el) => (
                                    <option key={el.id} value={el.id}>
                                      {el.name}
                                    </option>
                                  ))}
                                </select>
                              </div>
                            );
                          }
                        )}
                      </div>
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Bank Preset Save / Load Modal */}
      {presetModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 p-4 backdrop-blur-[2px]"
          role="dialog"
          aria-modal="true"
          aria-labelledby="bank-preset-modal-title"
          onClick={(e) => {
            if (e.target === e.currentTarget) setPresetModalOpen(false);
          }}
        >
          <div className="w-full max-w-lg rounded-lg border border-slate-200 bg-white shadow-xl">
            <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4">
              <div>
                <h3
                  id="bank-preset-modal-title"
                  className="text-base font-semibold text-slate-900"
                >
                  {presetModalMode === 'save'
                    ? `Salvar preset de depot/bank — personagem ${activeSlotIdx + 1}`
                    : `Presets de depot/bank — personagem ${activeSlotIdx + 1}`}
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
                  htmlFor="new-bank-preset-name"
                  className="block text-xs font-semibold text-slate-800"
                >
                  Salvar configuração atual como preset
                </label>
                <div className="mt-1.5 flex gap-2">
                  <input
                    ref={presetInputRef}
                    id="new-bank-preset-name"
                    type="text"
                    value={presetName}
                    onChange={(e) => setPresetName(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' && presetName.trim()) {
                        handleSavePreset();
                      }
                    }}
                    placeholder="Ex: Depot 4 páginas x 12 slots"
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
                  Presets salvos ({config.bankPresets.length})
                </div>
                {config.bankPresets.length === 0 ? (
                  <p className="rounded-md bg-slate-50 px-4 py-6 text-center text-xs text-slate-400">
                    Nenhum preset salvo ainda.
                  </p>
                ) : (
                  <ul className="max-h-60 divide-y divide-slate-200 overflow-y-auto rounded-md border border-slate-200">
                    {config.bankPresets.map((preset) => (
                      <li
                        key={preset.id}
                        className="flex items-center justify-between gap-3 px-4 py-2.5 text-xs hover:bg-slate-50"
                      >
                        <div className="min-w-0 flex-1">
                          <div className="truncate font-medium text-slate-900">{preset.name}</div>
                          <div className="font-mono text-[11px] tabular-nums text-slate-500">
                            {preset.data.numberOfBankPages} pág ·{' '}
                            {preset.data.numberOfBankSlotsPerPage} slot(s)/pág · {preset.savedAt}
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
                            onClick={() => onDeleteBankPreset(preset.id)}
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
