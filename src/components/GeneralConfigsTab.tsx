import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ChevronDown,
  Plus,
  Trash2,
  Monitor,
  Unlink,
  Search,
  Keyboard,
  Save,
  FolderOpen,
  X,
} from 'lucide-react';
import {
  CharacterSlot,
  EssentialElement,
  GameItem,
  GeneralConfigPreset,
  GeneralConfigState,
  RegionCapture,
  SimulationState,
  VirtualViewport,
} from '../types';
import { SelectClientModal } from './SelectClientModal';
import { EssentialElementModal } from './EssentialElementModal';
import { GameItemModal } from './GameItemModal';
import { formatSecondsHHMM } from '../utils/scheduler';
import { formatHotkeyFromEvent } from '../utils/hotkey';

interface GeneralConfigsTabProps {
  config: GeneralConfigState;
  simulation: SimulationState;
  generalPresets: GeneralConfigPreset[];
  viewports: VirtualViewport[];
  onAddSlot: () => void;
  onRemoveSlot: (uid: string) => void;
  onUpdateSlotName: (uid: string, name: string) => void;
  onBindViewport: (uid: string, viewport: VirtualViewport) => void;
  onUnbindViewport: (uid: string) => void;
  onUpdateViewportLabel: (viewportId: string, label: string) => void;
  onToggleReconnectMaster: (enabled: boolean) => void;
  onToggleSlotReconnect: (uid: string) => void;
  onChangeLoginElementId: (elementId: string) => void;
  onChangeLogoutElementId: (elementId: string) => void;
  onToggleTakeTurnsMaster: (enabled: boolean) => void;
  onToggleSlotTakeTurns: (uid: string) => void;
  onChangeTimerMin: (val: string) => void;
  onChangeTimerMax: (val: string) => void;
  onToggleMultiboxingMaster: (enabled: boolean) => void;
  onChangeInputMode: (mode: 'mouse_keyboard' | 'screen_touching') => void;
  onChangePausePlayHotkey: (hotkey: string) => void;
  onHotkeyCaptureChange: (capturing: boolean) => void;
  onSaveGeneralPreset: (name: string) => void;
  onLoadGeneralPreset: (preset: GeneralConfigPreset) => void;
  onDeleteGeneralPreset: (presetId: string) => void;
  onAddEssentialElement: (element: EssentialElement) => void;
  onUpdateEssentialElement: (element: EssentialElement) => void;
  onRemoveEssentialElements: (ids: string[]) => void;
  onAddGameItem: (item: GameItem) => void;
  onUpdateGameItem: (item: GameItem) => void;
  onRemoveGameItems: (ids: string[]) => void;
}

function getElementRegion(el: EssentialElement | undefined): RegionCapture | null {
  if (!el) return null;
  return el.region ?? el.steps?.find((s) => s.region !== null)?.region ?? null;
}

const ToggleSwitch: React.FC<{
  checked: boolean;
  onChange: (next: boolean) => void;
  label: string;
  disabled?: boolean;
}> = ({ checked, onChange, label, disabled = false }) => {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer items-center rounded-full border transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-700/40 ${
        checked
          ? 'border-teal-700 bg-teal-700'
          : 'border-slate-300 bg-slate-200'
      } ${disabled ? 'cursor-not-allowed opacity-50' : ''}`}
    >
      <span
        className={`pointer-events-none inline-block h-4 w-4 transform rounded-full bg-white shadow-sm transition-transform duration-150 ${
          checked ? 'translate-x-6' : 'translate-x-1'
        }`}
      />
    </button>
  );
};

export const GeneralConfigsTab: React.FC<GeneralConfigsTabProps> = ({
  config,
  simulation,
  generalPresets,
  viewports,
  onAddSlot,
  onRemoveSlot,
  onUpdateSlotName,
  onBindViewport,
  onUnbindViewport,
  onUpdateViewportLabel,
  onToggleReconnectMaster,
  onToggleSlotReconnect,
  onChangeLoginElementId,
  onChangeLogoutElementId,
  onToggleTakeTurnsMaster,
  onToggleSlotTakeTurns,
  onChangeTimerMin,
  onChangeTimerMax,
  onToggleMultiboxingMaster,
  onChangeInputMode,
  onChangePausePlayHotkey,
  onHotkeyCaptureChange,
  onSaveGeneralPreset,
  onLoadGeneralPreset,
  onDeleteGeneralPreset,
  onAddEssentialElement,
  onUpdateEssentialElement,
  onRemoveEssentialElements,
  onAddGameItem,
  onUpdateGameItem,
  onRemoveGameItems,
}) => {
  const [selectedUid, setSelectedUid] = useState<string | null>(null);
  const [dropdownOpen, setDropdownOpen] = useState(false);
  const [modalSlotUid, setModalSlotUid] = useState<string | null>(null);
  const [hotkeyModalOpen, setHotkeyModalOpen] = useState(false);
  const [pendingHotkey, setPendingHotkey] = useState('');
  const [generalPresetModalOpen, setGeneralPresetModalOpen] = useState(false);
  const [generalPresetMode, setGeneralPresetMode] = useState<'save' | 'load'>('save');
  const [generalPresetName, setGeneralPresetName] = useState('');
  const [generalPresetNotice, setGeneralPresetNotice] = useState<string | null>(null);
  const generalPresetInputRef = useRef<HTMLInputElement | null>(null);
  const [addElementOpen, setAddElementOpen] = useState(false);
  const [editingElement, setEditingElement] = useState<EssentialElement | null>(null);
  const [removeSelectionMode, setRemoveSelectionMode] = useState(false);
  const [checkedElementIds, setCheckedElementIds] = useState<string[]>([]);
  const [essentialPopup, setEssentialPopup] = useState<
    'empty_error' | 'no_selection_error' | 'confirm_delete' | null
  >(null);
  const [elementSearch, setElementSearch] = useState('');
  const [elementCategoryFilter, setElementCategoryFilter] = useState('all');
  const [elementSortOrder, setElementSortOrder] = useState<'default' | 'category' | 'name_asc' | 'name_desc'>('default');

  // CEI ("add game items") state
  const [itemModalOpen, setItemModalOpen] = useState(false);
  const [editingItem, setEditingItem] = useState<GameItem | null>(null);
  const [itemSearch, setItemSearch] = useState('');
  const [itemCategoryFilter, setItemCategoryFilter] = useState('all');
  const [itemSubcategoryFilter, setItemSubcategoryFilter] = useState('all');
  const [itemSortOrder, setItemSortOrder] = useState<'default' | 'category' | 'name_asc' | 'name_desc'>('default');
  const [itemRemoveMode, setItemRemoveMode] = useState(false);
  const [checkedItemIds, setCheckedItemIds] = useState<string[]>([]);
  const [itemPopup, setItemPopup] = useState<
    'empty_error' | 'no_selection_error' | 'confirm_delete' | null
  >(null);

  const [takeTurnsNotice, setTakeTurnsNotice] = useState<string | null>(null);
  const [touchNotice, setTouchNotice] = useState<string | null>(null);
  const dropdownRef = useRef<HTMLDivElement | null>(null);

  const hasTouchSupport =
    typeof window !== 'undefined' &&
    ('ontouchstart' in window || navigator.maxTouchPoints > 0);

  // Keep selected dropdown item synced after removals/additions
  useEffect(() => {
    if (config.slots.length === 0) {
      setSelectedUid(null);
      setDropdownOpen(false);
      return;
    }
    if (selectedUid && !config.slots.some((s) => s.uid === selectedUid)) {
      setSelectedUid(null);
    }
  }, [config.slots, selectedUid]);

  // Keep checked essential element IDs synced if list changes
  useEffect(() => {
    setCheckedElementIds((prev) =>
      prev.filter((id) => config.essentialElements.some((el) => el.id === id))
    );
    if (config.essentialElements.length === 0 && removeSelectionMode) {
      setRemoveSelectionMode(false);
    }
  }, [config.essentialElements, removeSelectionMode]);

  const resetEssentialRemoval = () => {
    setRemoveSelectionMode(false);
    setCheckedElementIds([]);
    setEssentialPopup(null);
  };

  const handleRemoveElementsClick = () => {
    if (!removeSelectionMode) {
      // First click
      if (config.essentialElements.length === 0) {
        setEssentialPopup('empty_error');
        return;
      }
      setCheckedElementIds([]);
      setRemoveSelectionMode(true);
      setEssentialPopup(null);
      return;
    }

    // Second click (while in selection mode)
    if (checkedElementIds.length === 0) {
      setEssentialPopup('no_selection_error');
      return;
    }

    // Hide instruction popup by leaving selection mode banner hidden while confirm popup is open
    setEssentialPopup('confirm_delete');
  };

  const handleToggleElementCheck = (id: string) => {
    setCheckedElementIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const selectedEssentialElements = config.essentialElements.filter((el) =>
    checkedElementIds.includes(el.id)
  );

  // Connection elements for reconnect login/logout comparison
  const connectionElements = useMemo(
    () => config.essentialElements.filter((el) => el.elementType === 'connection'),
    [config.essentialElements]
  );

  const selectedLoginElement = connectionElements.find((el) => el.id === config.loginElementId);
  const selectedLogoutElement = connectionElements.find((el) => el.id === config.logoutElementId);
  const activeLoginRegion = getElementRegion(selectedLoginElement);
  const activeLogoutRegion = getElementRegion(selectedLogoutElement);

  // Capture hotkey inside the set pause/play bot modal
  useEffect(() => {
    onHotkeyCaptureChange(hotkeyModalOpen);
    if (!hotkeyModalOpen) return;

    const handleKeyCapture = (e: KeyboardEvent) => {
      e.preventDefault();
      e.stopPropagation();
      if (e.key === 'Escape') {
        setHotkeyModalOpen(false);
        return;
      }
      const combo = formatHotkeyFromEvent(e);
      if (combo) {
        setPendingHotkey(combo);
      }
    };

    window.addEventListener('keydown', handleKeyCapture, true);
    return () => {
      window.removeEventListener('keydown', handleKeyCapture, true);
    };
  }, [hotkeyModalOpen, onHotkeyCaptureChange]);

  useEffect(() => {
    return () => {
      onHotkeyCaptureChange(false);
    };
  }, [onHotkeyCaptureChange]);

  // CB ("set essential elements position") category filter & sort
  const elementCategories = useMemo(() => {
    const counts: Record<string, number> = {};
    config.essentialElements.forEach((el) => {
      counts[el.elementType] = (counts[el.elementType] ?? 0) + 1;
    });
    return Object.entries(counts).sort(([a], [b]) => a.localeCompare(b));
  }, [config.essentialElements]);

  useEffect(() => {
    if (
      elementCategoryFilter !== 'all' &&
      !elementCategories.some(([cat]) => cat === elementCategoryFilter)
    ) {
      setElementCategoryFilter('all');
    }
  }, [elementCategoryFilter, elementCategories]);

  const filteredEssentialElements = useMemo(() => {
    const q = elementSearch.trim().toLowerCase();
    const list = config.essentialElements.filter((el) => {
      if (q && !el.name.toLowerCase().includes(q) && !el.elementType.toLowerCase().includes(q)) {
        return false;
      }
      if (elementCategoryFilter !== 'all' && el.elementType !== elementCategoryFilter) {
        return false;
      }
      return true;
    });

    if (elementSortOrder === 'category') {
      return [...list].sort(
        (a, b) => a.elementType.localeCompare(b.elementType) || a.name.localeCompare(b.name)
      );
    }
    if (elementSortOrder === 'name_asc') {
      return [...list].sort((a, b) => a.name.localeCompare(b.name));
    }
    if (elementSortOrder === 'name_desc') {
      return [...list].sort((a, b) => b.name.localeCompare(a.name));
    }
    return list;
  }, [config.essentialElements, elementSearch, elementCategoryFilter, elementSortOrder]);

  // CEI category/subcategory derivation, filtering & sort
  const itemCategoryMap = useMemo(() => {
    const map: Record<string, { count: number; subcategories: Record<string, number> }> = {};
    config.gameItems.forEach((item) => {
      if (!item.category) return;
      if (!map[item.category]) map[item.category] = { count: 0, subcategories: {} };
      map[item.category].count += 1;
      if (item.subcategory) {
        map[item.category].subcategories[item.subcategory] =
          (map[item.category].subcategories[item.subcategory] ?? 0) + 1;
      }
    });
    return map;
  }, [config.gameItems]);

  const itemCategories = useMemo(
    () =>
      Object.entries(itemCategoryMap)
        .map(([cat, meta]) => [cat, meta.count] as [string, number])
        .sort(([a], [b]) => a.localeCompare(b)),
    [itemCategoryMap]
  );

  const activeSubcategories = useMemo(
    () =>
      itemCategoryFilter !== 'all' && itemCategoryMap[itemCategoryFilter]
        ? Object.entries(itemCategoryMap[itemCategoryFilter].subcategories).sort(([a], [b]) =>
            a.localeCompare(b)
          )
        : [],
    [itemCategoryFilter, itemCategoryMap]
  );

  useEffect(() => {
    if (itemCategoryFilter !== 'all' && !itemCategoryMap[itemCategoryFilter]) {
      setItemCategoryFilter('all');
      setItemSubcategoryFilter('all');
    } else if (
      itemSubcategoryFilter !== 'all' &&
      !activeSubcategories.some(([sub]) => sub === itemSubcategoryFilter)
    ) {
      setItemSubcategoryFilter('all');
    }
  }, [itemCategoryFilter, itemSubcategoryFilter, itemCategoryMap, activeSubcategories]);

  useEffect(() => {
    setCheckedItemIds((prev) =>
      prev.filter((id) => config.gameItems.some((item) => item.id === id))
    );
    if (config.gameItems.length === 0 && itemRemoveMode) {
      setItemRemoveMode(false);
    }
  }, [config.gameItems, itemRemoveMode]);

  const filteredGameItems = useMemo(() => {
    const q = itemSearch.trim().toLowerCase();
    const list = config.gameItems.filter((item) => {
      if (q && !item.name.toLowerCase().includes(q) && !item.id.toLowerCase().includes(q)) {
        return false;
      }
      if (itemCategoryFilter !== 'all' && item.category !== itemCategoryFilter) {
        return false;
      }
      if (
        activeSubcategories.length > 0 &&
        itemSubcategoryFilter !== 'all' &&
        item.subcategory !== itemSubcategoryFilter
      ) {
        return false;
      }
      return true;
    });

    if (itemSortOrder === 'category') {
      return [...list].sort(
        (a, b) =>
          a.category.localeCompare(b.category) ||
          a.subcategory.localeCompare(b.subcategory) ||
          a.name.localeCompare(b.name)
      );
    }
    if (itemSortOrder === 'name_asc') {
      return [...list].sort((a, b) => a.name.localeCompare(b.name));
    }
    if (itemSortOrder === 'name_desc') {
      return [...list].sort((a, b) => b.name.localeCompare(a.name));
    }
    return list;
  }, [
    config.gameItems,
    itemSearch,
    itemCategoryFilter,
    itemSubcategoryFilter,
    activeSubcategories,
    itemSortOrder,
  ]);

  const resetItemRemoval = () => {
    setItemRemoveMode(false);
    setCheckedItemIds([]);
    setItemPopup(null);
  };

  const handleRemoveItemsClick = () => {
    if (!itemRemoveMode) {
      if (config.gameItems.length === 0) {
        setItemPopup('empty_error');
        return;
      }
      setCheckedItemIds([]);
      setItemRemoveMode(true);
      setItemPopup(null);
      return;
    }

    if (checkedItemIds.length === 0) {
      setItemPopup('no_selection_error');
      return;
    }

    setItemPopup('confirm_delete');
  };

  const handleToggleItemCheck = (id: string) => {
    setCheckedItemIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  };

  const selectedGameItems = config.gameItems.filter((item) =>
    checkedItemIds.includes(item.id)
  );

  // Clear take turns notice once 3+ slots are added
  useEffect(() => {
    if (config.slots.length >= 3 && takeTurnsNotice) {
      setTakeTurnsNotice(null);
    }
  }, [config.slots.length, takeTurnsNotice]);

  // Close dropdown on outside click
  useEffect(() => {
    const handleOutside = (e: MouseEvent) => {
      if (dropdownRef.current && !dropdownRef.current.contains(e.target as Node)) {
        setDropdownOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, []);

  const selectedIndex = selectedUid
    ? config.slots.findIndex((s) => s.uid === selectedUid)
    : -1;
  const selectedLabel = selectedIndex >= 0 ? `personagem ${selectedIndex + 1}` : '';

  const modalIndex = modalSlotUid
    ? config.slots.findIndex((s) => s.uid === modalSlotUid)
    : -1;
  const modalSlot: CharacterSlot | null = modalIndex >= 0 ? config.slots[modalIndex] : null;

  const linkedViewportIds = config.slots
    .map((s) => s.linkedViewportId)
    .filter((id): id is string => Boolean(id));

  const handleRemoveSelected = () => {
    if (!selectedUid) return;
    onRemoveSlot(selectedUid);
    setSelectedUid(null);
    setDropdownOpen(false);
  };

  const handleTakeTurnsSwitch = (next: boolean) => {
    if (next && config.slots.length < 3) {
      setTakeTurnsNotice(
        'A função take turns exige pelo menos 3 personagens adicionados nos slots acima.'
      );
      return;
    }
    setTakeTurnsNotice(null);
    onToggleTakeTurnsMaster(next);
  };

  const handleInputModeToggle = (nextIsTouch: boolean) => {
    if (nextIsTouch && !hasTouchSupport) {
      setTouchNotice(
        'Tela sensível ao toque não detectada neste dispositivo. Mantendo mouse/keyboard.'
      );
      onChangeInputMode('mouse_keyboard');
      return;
    }
    setTouchNotice(null);
    onChangeInputMode(nextIsTouch ? 'screen_touching' : 'mouse_keyboard');
  };

  const handleSingleDigitChange = (raw: string, onValid: (val: string) => void) => {
    const cleaned = raw.replace(/[^1-9]/g, '').slice(-1);
    if (cleaned === '') {
      onValid('');
      return;
    }
    onValid(cleaned);
  };

  const minNum = Number(config.timerMinHours || '1');
  const maxNum = Number(config.timerMaxHours || '1');
  const timerInvalidOrder =
    config.timerMinHours !== '' && config.timerMaxHours !== '' && minNum > maxNum;

  return (
    <div className="w-full rounded-lg border border-slate-200 bg-white">
      {/* GROUP 1: personagem(s) */}
      <section className="px-6 py-6 sm:px-8">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="text-base font-semibold tracking-tight text-slate-900">
            personagem(s)
          </h2>
          <span className="text-xs tabular-nums text-slate-500">
            {config.slots.length} / 5 slots ativos · numeração linear por ordem de inserção
          </span>
        </div>

        {/* Add, Remove, Dropdown Listbox */}
        <div className="mt-4 flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={onAddSlot}
            disabled={config.slots.length >= 5}
            className="inline-flex h-9 items-center gap-1.5 whitespace-nowrap shrink-0 rounded-md bg-teal-700 px-4 text-xs font-semibold text-white transition-colors hover:bg-teal-800 disabled:cursor-not-allowed disabled:opacity-45"
          >
            <Plus className="h-3.5 w-3.5" />
            add
          </button>

          <button
            type="button"
            onClick={handleRemoveSelected}
            disabled={!selectedUid}
            className="inline-flex h-9 items-center gap-1.5 whitespace-nowrap shrink-0 rounded-md border border-slate-300 bg-white px-4 text-xs font-semibold text-slate-700 transition-colors hover:bg-slate-50 hover:text-red-700 disabled:cursor-not-allowed disabled:opacity-45"
          >
            <Trash2 className="h-3.5 w-3.5" />
            remove
          </button>

          {/* Custom Listbox */}
          <div ref={dropdownRef} className="relative w-52">
            <button
              type="button"
              onClick={() => setDropdownOpen((open) => !open)}
              aria-haspopup="listbox"
              aria-expanded={dropdownOpen}
              className="flex h-9 w-full items-center justify-between gap-2 rounded-md border border-slate-300 bg-white px-3 text-left text-xs font-medium text-slate-900 transition-colors hover:border-slate-400 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-700/20"
            >
              <span className={selectedLabel ? 'text-slate-900' : 'text-slate-400'}>
                {selectedLabel || 'Selecionar slot...'}
              </span>
              <ChevronDown
                className={`h-3.5 w-3.5 shrink-0 text-slate-500 transition-transform ${
                  dropdownOpen ? 'rotate-180' : ''
                }`}
              />
            </button>

            {dropdownOpen && (
              <ul
                role="listbox"
                className="absolute left-0 top-10 z-20 max-h-60 w-full overflow-auto rounded-md border border-slate-200 bg-white py-1 shadow-lg"
              >
                {config.slots.length === 0 ? (
                  <li className="px-3 py-2 text-xs text-slate-400">Lista vazia</li>
                ) : (
                  config.slots.map((slot, index) => {
                    const label = `personagem ${index + 1}`;
                    const isActive = slot.uid === selectedUid;
                    return (
                      <li key={slot.uid} role="option" aria-selected={isActive}>
                        <button
                          type="button"
                          onClick={() => {
                            setSelectedUid(slot.uid);
                            setDropdownOpen(false);
                          }}
                          className={`flex w-full items-center justify-between px-3 py-2 text-left text-xs transition-colors ${
                            isActive
                              ? 'bg-teal-50 font-semibold text-teal-900'
                              : 'text-slate-700 hover:bg-slate-50'
                          }`}
                        >
                          <span>{label}</span>
                          {slot.characterName.trim() && (
                            <span className="max-w-[90px] truncate text-[11px] font-normal text-slate-500">
                              {slot.characterName}
                            </span>
                          )}
                        </button>
                      </li>
                    );
                  })
                )}
              </ul>
            )}
          </div>
        </div>

        {/* Reserved Area for Side-by-Side Slot Boxes */}
        <div className="mt-5 min-h-[172px] rounded-md bg-slate-50/70 p-4">
          {config.slots.length === 0 ? (
            <div className="flex h-[140px] flex-col items-center justify-center text-center">
              <p className="text-sm font-medium text-slate-600">
                Nenhum slot criado nesta sessão
              </p>
              <p className="mt-1 text-xs text-slate-500">
                Clique em <strong className="font-semibold text-slate-700">add</strong> para adicionar
                de <span className="font-mono">personagem 1</span> até{' '}
                <span className="font-mono">personagem 5</span> lado a lado.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5">
              {config.slots.map((slot, index) => {
                const slotNumber = index + 1;
                const isSelectedInDropdown = slot.uid === selectedUid;
                return (
                  <div
                    key={slot.uid}
                    onClick={() => setSelectedUid(slot.uid)}
                    className={`flex flex-col justify-between rounded-md border bg-white p-3.5 transition-colors ${
                      isSelectedInDropdown
                        ? 'border-teal-700 ring-1 ring-teal-700/20'
                        : 'border-slate-200 hover:border-slate-300'
                    }`}
                  >
                    <div>
                      <div className="flex items-center justify-between gap-2 pb-2.5">
                        <h3 className="text-sm font-semibold text-slate-900">
                          personagem {slotNumber}
                        </h3>
                        <span className="font-mono text-[11px] tabular-nums text-slate-400">
                          #{slotNumber}
                        </span>
                      </div>

                      <div className="flex items-center gap-2">
                        <label
                          htmlFor={`char-${slot.uid}`}
                          className="shrink-0 text-xs font-medium text-slate-600"
                        >
                          character
                        </label>
                        <input
                          id={`char-${slot.uid}`}
                          type="text"
                          value={slot.characterName}
                          onChange={(e) => onUpdateSlotName(slot.uid, e.target.value)}
                          onClick={(e) => e.stopPropagation()}
                          placeholder="Ex: Alpha"
                          className="min-w-0 flex-1 rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-900 placeholder:text-slate-400 focus:border-teal-700 focus:outline-none focus:ring-2 focus:ring-teal-700/15"
                        />
                      </div>
                    </div>

                    <div className="mt-3 space-y-2">
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setModalSlotUid(slot.uid);
                        }}
                        className="flex h-8 w-full items-center justify-center gap-1.5 whitespace-nowrap rounded-md border border-slate-300 bg-slate-50 px-2.5 text-xs font-medium text-slate-800 transition-colors hover:border-teal-700 hover:bg-teal-50/50 hover:text-teal-900"
                      >
                        <Monitor className="h-3.5 w-3.5 shrink-0" />
                        select client...
                      </button>

                      {slot.linkedViewportTitle ? (
                        <div className="flex items-center justify-between gap-1 text-[11px] text-emerald-700">
                          <span className="truncate font-medium">
                            {slot.linkedViewportTitle}
                          </span>
                          <button
                            type="button"
                            title="Desvincular viewport"
                            onClick={(e) => {
                              e.stopPropagation();
                              onUnbindViewport(slot.uid);
                            }}
                            className="shrink-0 rounded p-0.5 text-slate-400 hover:bg-slate-100 hover:text-red-600"
                          >
                            <Unlink className="h-3 w-3" />
                          </button>
                        </div>
                      ) : (
                        <p className="text-[11px] text-slate-400">Nenhum viewport vinculado</p>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </section>

      <hr className="border-slate-200" />

      {/* GROUP 2: reconnect */}
      <section className="px-6 py-5 sm:px-8">
        <div className="flex flex-wrap items-center gap-5">
          <div className="flex min-w-[190px] items-center justify-between gap-4">
            <span className="text-sm font-semibold text-slate-900">reconnect</span>
            <ToggleSwitch
              checked={config.reconnectMaster}
              onChange={onToggleReconnectMaster}
              label="Ativar reconexão automática"
            />
          </div>

          <div className="flex flex-wrap items-center gap-3">
            {config.slots.length === 0 ? (
              <span className="text-xs text-slate-400">
                Adicione personagens acima para exibir as caixas de seleção 1–5.
              </span>
            ) : (
              config.slots.map((slot, index) => (
                <label
                  key={slot.uid}
                  className="inline-flex cursor-pointer select-none items-center gap-1.5 text-xs font-medium text-slate-700"
                >
                  <input
                    type="checkbox"
                    checked={slot.reconnectEnabled}
                    onChange={() => onToggleSlotReconnect(slot.uid)}
                    className="h-4 w-4 rounded border-slate-300 text-teal-700 accent-teal-700 focus:ring-teal-700"
                  />
                  <span className="font-mono tabular-nums">{index + 1}</span>
                </label>
              ))
            )}
          </div>

          <div className="flex flex-wrap items-end gap-3">
            <div>
              <label
                htmlFor="reconnect-login-element"
                className="block text-[11px] font-semibold text-slate-700"
              >
                set login position
              </label>
              <select
                id="reconnect-login-element"
                value={config.loginElementId}
                onChange={(e) => onChangeLoginElementId(e.target.value)}
                className="mt-1 h-8 min-w-[200px] rounded-md border border-slate-300 bg-white px-2.5 text-xs text-slate-900 focus:border-teal-700 focus:outline-none focus:ring-2 focus:ring-teal-700/15"
              >
                <option value="">
                  {connectionElements.length === 0
                    ? 'Nenhum elemento connection'
                    : 'Selecionar login position…'}
                </option>
                {connectionElements.map((el) => (
                  <option key={el.id} value={el.id}>
                    {el.name} ({el.steps?.length || 1} etapa(s))
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label
                htmlFor="reconnect-logout-element"
                className="block text-[11px] font-semibold text-slate-700"
              >
                set logout position
              </label>
              <select
                id="reconnect-logout-element"
                value={config.logoutElementId}
                onChange={(e) => onChangeLogoutElementId(e.target.value)}
                className="mt-1 h-8 min-w-[200px] rounded-md border border-slate-300 bg-white px-2.5 text-xs text-slate-900 focus:border-teal-700 focus:outline-none focus:ring-2 focus:ring-teal-700/15"
              >
                <option value="">
                  {connectionElements.length === 0
                    ? 'Nenhum elemento connection'
                    : 'Selecionar logout position…'}
                </option>
                {connectionElements.map((el) => (
                  <option key={el.id} value={el.id}>
                    {el.name} ({el.steps?.length || 1} etapa(s))
                  </option>
                ))}
              </select>
            </div>
          </div>
        </div>

        {(activeLoginRegion || activeLogoutRegion) && (
          <div className="mt-3 flex flex-wrap items-center gap-6 text-xs text-slate-600">
            {activeLoginRegion && (
              <div className="flex items-center gap-2.5">
                <img
                  src={activeLoginRegion.thumbnailDataUrl}
                  alt={`Área demarcada de login: ${selectedLoginElement?.name ?? ''}`}
                  className="h-8 w-16 rounded border border-slate-300 object-cover"
                />
                <span className="font-mono text-[11px] tabular-nums">
                  login ({selectedLoginElement?.name}): {activeLoginRegion.width}×
                  {activeLoginRegion.height}px ({activeLoginRegion.x},{activeLoginRegion.y}) ·{' '}
                  {activeLoginRegion.avgHex}
                </span>
              </div>
            )}
            {activeLogoutRegion && (
              <div className="flex items-center gap-2.5">
                <img
                  src={activeLogoutRegion.thumbnailDataUrl}
                  alt={`Área demarcada de logout: ${selectedLogoutElement?.name ?? ''}`}
                  className="h-8 w-16 rounded border border-slate-300 object-cover"
                />
                <span className="font-mono text-[11px] tabular-nums">
                  logout ({selectedLogoutElement?.name}): {activeLogoutRegion.width}×
                  {activeLogoutRegion.height}px ({activeLogoutRegion.x},{activeLogoutRegion.y}) ·{' '}
                  {activeLogoutRegion.avgHex}
                </span>
              </div>
            )}
          </div>
        )}

        <p className="mt-2 max-w-3xl text-xs leading-relaxed text-slate-500">
          Quando ativado, compara em tempo real o modelo do elemento de tipo{' '}
          <strong className="font-medium text-slate-700">connection</strong> selecionado em{' '}
          <strong className="font-medium text-slate-700">set login position</strong> e{' '}
          <strong className="font-medium text-slate-700">set logout position</strong> para
          identificar desconexões nos slots marcados e executar até 3 tentativas de reconexão.
        </p>
      </section>

      <hr className="border-slate-200" />

      {/* GROUP 3: take turns */}
      <section className="px-6 py-5 sm:px-8">
        <div className="flex flex-wrap items-center gap-x-6 gap-y-3">
          <div className="flex min-w-[190px] items-center justify-between gap-4">
            <span className="text-sm font-semibold text-slate-900">take turns</span>
            <ToggleSwitch
              checked={config.takeTurnsMaster}
              onChange={handleTakeTurnsSwitch}
              label="Ativar rotação por turnos"
            />
          </div>

          <div className="flex flex-wrap items-center gap-3">
            {config.slots.length === 0 ? (
              <span className="text-xs text-slate-400">Sem slots ativos</span>
            ) : (
              config.slots.map((slot, index) => (
                <label
                  key={slot.uid}
                  className="inline-flex cursor-pointer select-none items-center gap-1.5 text-xs font-medium text-slate-700"
                >
                  <input
                    type="checkbox"
                    checked={slot.takeTurnsEnabled}
                    onChange={() => onToggleSlotTakeTurns(slot.uid)}
                    className="h-4 w-4 rounded border-slate-300 text-teal-700 accent-teal-700 focus:ring-teal-700"
                  />
                  <span className="font-mono tabular-nums">{index + 1}</span>
                </label>
              ))
            )}
          </div>

          {/* timer [x] to [y] hours */}
          <div className="flex items-center gap-2 text-xs font-medium text-slate-700">
            <span>timer</span>
            <input
              type="text"
              inputMode="numeric"
              maxLength={1}
              value={config.timerMinHours}
              onChange={(e) => handleSingleDigitChange(e.target.value, onChangeTimerMin)}
              aria-label="Horas mínimas por turno"
              className={`h-8 w-9 rounded-md border bg-white text-center font-mono text-sm font-medium tabular-nums text-slate-900 focus:border-teal-700 focus:outline-none focus:ring-2 focus:ring-teal-700/15 ${
                timerInvalidOrder ? 'border-amber-500' : 'border-slate-300'
              }`}
            />
            <span>to</span>
            <input
              type="text"
              inputMode="numeric"
              maxLength={1}
              value={config.timerMaxHours}
              onChange={(e) => handleSingleDigitChange(e.target.value, onChangeTimerMax)}
              aria-label="Horas máximas por turno"
              className={`h-8 w-9 rounded-md border bg-white text-center font-mono text-sm font-medium tabular-nums text-slate-900 focus:border-teal-700 focus:outline-none focus:ring-2 focus:ring-teal-700/15 ${
                timerInvalidOrder ? 'border-amber-500' : 'border-slate-300'
              }`}
            />
            <span>hours</span>

            {/* Live hh:mm countdown box for current take_turns session */}
            <div
              title={
                simulation.running && simulation.mode === 'take_turns'
                  ? simulation.paused
                    ? 'Cronômetro pausado'
                    : 'Tempo restante da sessão atual (hh:mm)'
                  : 'Nenhuma sessão take turns ativa'
              }
              className={`ml-2 inline-flex h-8 min-w-[74px] items-center justify-center rounded-md border px-2.5 font-mono text-sm font-semibold tabular-nums transition-colors ${
                simulation.running && simulation.mode === 'take_turns'
                  ? simulation.paused
                    ? 'border-amber-400 bg-amber-50 text-amber-800'
                    : 'border-teal-700/40 bg-teal-50 text-teal-900'
                  : 'border-slate-300 bg-slate-100 text-slate-500'
              }`}
            >
              {simulation.running && simulation.mode === 'take_turns'
                ? formatSecondsHHMM(simulation.remainingSeconds)
                : '00:00'}
            </div>
            {simulation.running && simulation.mode === 'take_turns' && simulation.paused && (
              <span className="text-[11px] font-semibold text-amber-700">pausado</span>
            )}
          </div>
        </div>

        {takeTurnsNotice && (
          <p className="mt-2 text-xs font-medium text-amber-700">{takeTurnsNotice}</p>
        )}
        {timerInvalidOrder && (
          <p className="mt-2 text-xs font-medium text-amber-700">
            O valor mínimo ({minNum}) está maior que o máximo ({maxNum}). O sorteio usará {minNum}h
            até que os valores sejam ajustados.
          </p>
        )}
        <p className="mt-2 max-w-3xl text-xs leading-relaxed text-slate-500">
          Requer 3 ou mais slots e é mutuamente exclusivo com multiboxing login. Sorteia durações
          em horas e minutos dentro do intervalo definido (sem repetir valores sorteados nas últimas
          24h simuladas) e mantém cada slot em cooldown por 2 turnos consecutivos ao encerrar sua
          sessão.
        </p>
      </section>

      <hr className="border-slate-200" />

      {/* GROUP 4: multiboxing login */}
      <section className="px-6 py-5 sm:px-8">
        <div className="flex flex-wrap items-center gap-5">
          <div className="flex min-w-[190px] items-center justify-between gap-4">
            <span className="text-sm font-semibold text-slate-900">multiboxing login</span>
            <ToggleSwitch
              checked={config.multiboxingMaster}
              onChange={onToggleMultiboxingMaster}
              label="Ativar multiboxing login"
            />
          </div>
          <span className="text-xs text-slate-500">
            {config.multiboxingMaster
              ? 'Ativo · take turns desligado automaticamente'
              : 'Desligado · exclusivo em relação a take turns'}
          </span>
        </div>
        <p className="mt-2 max-w-3xl text-xs leading-relaxed text-slate-500">
          Executa todos os viewports virtuais vinculados simultaneamente em grade visível lado a
          lado. O login e o logout de cada sessão simultânea são controlados manualmente na aba
          Session Monitor.
        </p>
      </section>

      <hr className="border-slate-200" />

      {/* GROUP 5: set essential elements position */}
      <section className="px-6 py-5 sm:px-8">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="text-sm font-semibold text-slate-900">
            set essential elements position
          </h2>
          <span className="text-xs tabular-nums text-slate-500">
            {config.essentialElements.length} elemento(s) · clique duas vezes em um item para editar
          </span>
        </div>

        <div className="mt-3 flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={() => {
              resetEssentialRemoval();
              setEditingElement(null);
              setAddElementOpen(true);
            }}
            className="inline-flex h-9 items-center gap-1.5 whitespace-nowrap shrink-0 rounded-md bg-teal-700 px-4 text-xs font-semibold text-white transition-colors hover:bg-teal-800"
          >
            <Plus className="h-3.5 w-3.5" />
            add new element
          </button>

          <button
            type="button"
            onClick={handleRemoveElementsClick}
            className={`inline-flex h-9 items-center gap-1.5 whitespace-nowrap shrink-0 rounded-md border px-4 text-xs font-semibold transition-colors ${
              removeSelectionMode
                ? 'border-red-600 bg-red-600 text-white hover:bg-red-700'
                : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50 hover:text-red-700'
            }`}
          >
            <Trash2 className="h-3.5 w-3.5" />
            remove elements...
          </button>
        </div>

        {/* CB display box with optional left-anchored instruction popup at the same vertical start */}
        <div className="mt-4 flex flex-col items-start gap-3 md:flex-row">
          {removeSelectionMode && essentialPopup === null && (
            <div
              role="status"
              className="w-full shrink-0 rounded-md border border-teal-700/40 bg-white p-3.5 shadow-md md:w-64"
            >
              <p className="text-xs leading-relaxed text-slate-800">
                para selecionar os elementos que voce deseja excluir, apenas marque os tick boxes ao
                lado esquerdo daqueles que devem ser descartados
              </p>
            </div>
          )}

          <div className="min-h-[108px] w-full flex-1 space-y-3 rounded-md border border-slate-200 bg-slate-50/70 p-3.5">
            {/* Search box */}
            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-2.5 h-3.5 w-3.5 text-slate-400" />
              <input
                type="text"
                value={elementSearch}
                onChange={(e) => setElementSearch(e.target.value)}
                placeholder="Pesquisar elemento registrado pelo nome ou categoria…"
                aria-label="Pesquisar elemento por nome ou categoria"
                className="h-9 w-full rounded-md border border-slate-300 bg-white pl-9 pr-3 text-xs text-slate-900 placeholder:text-slate-400 focus:border-teal-700 focus:outline-none focus:ring-2 focus:ring-teal-700/15"
              />
            </div>

            {/* Category filter & sort selector */}
            <div className="flex flex-wrap items-center gap-2.5">
              <select
                value={elementCategoryFilter}
                onChange={(e) => setElementCategoryFilter(e.target.value)}
                aria-label="Filtrar elementos por categoria"
                className="h-8 min-w-[180px] rounded-md border border-slate-300 bg-white px-2.5 text-xs text-slate-900 focus:border-teal-700 focus:outline-none"
              >
                <option value="all">Todas as categorias ({config.essentialElements.length})</option>
                {elementCategories.map(([cat, count]) => (
                  <option key={cat} value={cat}>
                    {cat} ({count})
                  </option>
                ))}
              </select>

              <select
                value={elementSortOrder}
                onChange={(e) =>
                  setElementSortOrder(
                    e.target.value as 'default' | 'category' | 'name_asc' | 'name_desc'
                  )
                }
                aria-label="Ordenar elementos"
                className="h-8 min-w-[180px] rounded-md border border-slate-300 bg-white px-2.5 text-xs text-slate-900 focus:border-teal-700 focus:outline-none"
              >
                <option value="default">Ordem adicionada</option>
                <option value="category">Ordenar por categoria (A–Z)</option>
                <option value="name_asc">Ordenar por nome (A–Z)</option>
                <option value="name_desc">Ordenar por nome (Z–A)</option>
              </select>
            </div>

            {config.essentialElements.length === 0 ? (
              <div className="flex h-20 items-center justify-center text-center text-xs text-slate-400">
                Nenhum elemento adicionado ainda. Clique em <strong className="mx-1 font-medium text-slate-600">add new element</strong> para registrar elementos essenciais.
              </div>
            ) : filteredEssentialElements.length === 0 ? (
              <div className="flex h-20 items-center justify-center text-center text-xs text-slate-400">
                Nenhum elemento corresponde à pesquisa ou categoria selecionada.
              </div>
            ) : (
              <ul className="divide-y divide-slate-200 rounded-md border border-slate-200 bg-white">
                {filteredEssentialElements.map((el) => {
                  const isChecked = checkedElementIds.includes(el.id);
                  const stepCount = Array.isArray(el.steps) && el.steps.length > 0 ? el.steps.length : 1;
                  const markedCount = Array.isArray(el.steps)
                    ? el.steps.filter((s) => s.region !== null).length
                    : el.region
                      ? 1
                      : 0;
                  return (
                    <li
                      key={el.id}
                      onClick={() => {
                        if (removeSelectionMode) handleToggleElementCheck(el.id);
                      }}
                      onDoubleClick={() => {
                        if (!removeSelectionMode) {
                          setEditingElement(el);
                          setAddElementOpen(true);
                        }
                      }}
                      title={
                        removeSelectionMode
                          ? 'Clique para marcar ou desmarcar'
                          : 'Clique duas vezes para editar este elemento'
                      }
                      className={`flex select-none items-center gap-3 px-3.5 py-2.5 text-xs transition-colors ${
                        removeSelectionMode
                          ? isChecked
                            ? 'cursor-pointer bg-red-50/60'
                            : 'cursor-pointer hover:bg-slate-50'
                          : 'cursor-pointer hover:bg-slate-50'
                      }`}
                    >
                      {removeSelectionMode && (
                        <input
                          type="checkbox"
                          checked={isChecked}
                          onChange={() => handleToggleElementCheck(el.id)}
                          onClick={(e) => e.stopPropagation()}
                          aria-label={`Selecionar ${el.name} para exclusão`}
                          className="h-4 w-4 shrink-0 rounded border-slate-300 accent-red-600"
                        />
                      )}

                      {el.region && (
                        <img
                          src={el.region.thumbnailDataUrl}
                          alt={el.name}
                          className="h-7 w-12 shrink-0 rounded border border-slate-200 object-cover"
                        />
                      )}

                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-baseline gap-2">
                          <span className="truncate font-medium text-slate-900">{el.name}</span>
                          <span className="text-[11px] text-slate-500">
                            {el.elementType ?? 'others'}
                          </span>
                        </div>
                        <div className="font-mono text-[11px] tabular-nums text-slate-500">
                          {stepCount} {stepCount === 1 ? 'etapa' : 'etapas'} · {markedCount} marcada(s)
                          {el.region ? ` · ${el.region.width}×${el.region.height}px` : ''}
                        </div>
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        </div>
      </section>

      <hr className="border-slate-200" />

      {/* GROUP 6: add game items (CEI) */}
      <section className="px-6 py-5 sm:px-8">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="text-sm font-semibold text-slate-900">add game items</h2>
          <span className="text-xs tabular-nums text-slate-500">
            {config.gameItems.length} item(ns) · clique duas vezes em um item para editar
          </span>
        </div>

        <div className="mt-3 flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={() => {
              resetItemRemoval();
              setEditingItem(null);
              setItemModalOpen(true);
            }}
            className="inline-flex h-9 items-center gap-1.5 whitespace-nowrap shrink-0 rounded-md bg-teal-700 px-4 text-xs font-semibold text-white transition-colors hover:bg-teal-800"
          >
            <Plus className="h-3.5 w-3.5" />
            add new item
          </button>

          <button
            type="button"
            onClick={handleRemoveItemsClick}
            className={`inline-flex h-9 items-center gap-1.5 whitespace-nowrap shrink-0 rounded-md border px-4 text-xs font-semibold transition-colors ${
              itemRemoveMode
                ? 'border-red-600 bg-red-600 text-white hover:bg-red-700'
                : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50 hover:text-red-700'
            }`}
          >
            <Trash2 className="h-3.5 w-3.5" />
            remove items..
          </button>
        </div>

        {/* CEI display box with optional left-anchored instruction popup */}
        <div className="mt-4 flex flex-col items-start gap-3 md:flex-row">
          {itemRemoveMode && itemPopup === null && (
            <div
              role="status"
              className="w-full shrink-0 rounded-md border border-teal-700/40 bg-white p-3.5 shadow-md md:w-64"
            >
              <p className="text-xs leading-relaxed text-slate-800">
                para selecionar os itens que voce deseja excluir, apenas marque os tick boxes ao
                lado esquerdo daqueles que devem ser descartados
              </p>
            </div>
          )}

          <div className="w-full flex-1 space-y-3 rounded-md border border-slate-200 bg-slate-50/70 p-3.5">
            {/* Search box */}
            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-2.5 h-3.5 w-3.5 text-slate-400" />
              <input
                type="text"
                value={itemSearch}
                onChange={(e) => setItemSearch(e.target.value)}
                placeholder="Pesquisar item registrado pelo nome ou ID…"
                aria-label="Pesquisar item por nome"
                className="h-9 w-full rounded-md border border-slate-300 bg-white pl-9 pr-3 text-xs text-slate-900 placeholder:text-slate-400 focus:border-teal-700 focus:outline-none focus:ring-2 focus:ring-teal-700/15"
              />
            </div>

            {/* Category filter, dynamic Subcategory dropdown & sort selector */}
            <div className="flex flex-wrap items-center gap-2.5">
              <select
                value={itemCategoryFilter}
                onChange={(e) => {
                  setItemCategoryFilter(e.target.value);
                  setItemSubcategoryFilter('all');
                }}
                aria-label="Filtrar itens por categoria"
                className="h-8 min-w-[180px] rounded-md border border-slate-300 bg-white px-2.5 text-xs text-slate-900 focus:border-teal-700 focus:outline-none"
              >
                <option value="all">Todas as categorias ({config.gameItems.length})</option>
                {itemCategories.map(([cat, count]) => (
                  <option key={cat} value={cat}>
                    {cat} ({count})
                  </option>
                ))}
              </select>

              {activeSubcategories.length > 0 && (
                <select
                  value={itemSubcategoryFilter}
                  onChange={(e) => setItemSubcategoryFilter(e.target.value)}
                  aria-label="Filtrar itens por subcategoria"
                  className="h-8 min-w-[180px] rounded-md border border-slate-300 bg-white px-2.5 text-xs text-slate-900 focus:border-teal-700 focus:outline-none"
                >
                  <option value="all">Todas as subcategorias</option>
                  {activeSubcategories.map(([sub, count]) => (
                    <option key={sub} value={sub}>
                      {sub} ({count})
                    </option>
                  ))}
                </select>
              )}

              <select
                value={itemSortOrder}
                onChange={(e) =>
                  setItemSortOrder(
                    e.target.value as 'default' | 'category' | 'name_asc' | 'name_desc'
                  )
                }
                aria-label="Ordenar itens"
                className="h-8 min-w-[180px] rounded-md border border-slate-300 bg-white px-2.5 text-xs text-slate-900 focus:border-teal-700 focus:outline-none"
              >
                <option value="default">Ordem adicionada</option>
                <option value="category">Ordenar por categoria (A–Z)</option>
                <option value="name_asc">Ordenar por nome (A–Z)</option>
                <option value="name_desc">Ordenar por nome (Z–A)</option>
              </select>
            </div>

            {/* CEI items list */}
            {config.gameItems.length === 0 ? (
              <div className="flex h-20 items-center justify-center text-center text-xs text-slate-400">
                Nenhum item registrado ainda. Clique em{' '}
                <strong className="mx-1 font-medium text-slate-600">add new item</strong> para
                cadastrar itens na CEI.
              </div>
            ) : filteredGameItems.length === 0 ? (
              <div className="flex h-20 items-center justify-center text-center text-xs text-slate-400">
                Nenhum item corresponde à pesquisa ou filtro selecionado.
              </div>
            ) : (
              <ul className="divide-y divide-slate-200 rounded-md border border-slate-200 bg-white">
                {filteredGameItems.map((item) => {
                  const isChecked = checkedItemIds.includes(item.id);
                  return (
                    <li
                      key={item.id}
                      onClick={() => {
                        if (itemRemoveMode) handleToggleItemCheck(item.id);
                      }}
                      onDoubleClick={() => {
                        if (!itemRemoveMode) {
                          setEditingItem(item);
                          setItemModalOpen(true);
                        }
                      }}
                      title={
                        itemRemoveMode
                          ? 'Clique para marcar ou desmarcar'
                          : 'Clique duas vezes para editar este item'
                      }
                      className={`flex select-none items-center gap-3 px-3.5 py-2.5 text-xs transition-colors ${
                        itemRemoveMode
                          ? isChecked
                            ? 'cursor-pointer bg-red-50/60'
                            : 'cursor-pointer hover:bg-slate-50'
                          : 'cursor-pointer hover:bg-slate-50'
                      }`}
                    >
                      {itemRemoveMode && (
                        <input
                          type="checkbox"
                          checked={isChecked}
                          onChange={() => handleToggleItemCheck(item.id)}
                          onClick={(e) => e.stopPropagation()}
                          aria-label={`Selecionar ${item.name} para exclusão`}
                          className="h-4 w-4 shrink-0 rounded border-slate-300 accent-red-600"
                        />
                      )}

                      {item.region && (
                        <img
                          src={item.region.thumbnailDataUrl}
                          alt={item.name}
                          className="h-7 w-12 shrink-0 rounded border border-slate-200 object-cover"
                        />
                      )}

                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-baseline gap-2">
                          <span className="truncate font-medium text-slate-900">{item.name}</span>
                          <span className="font-mono text-[11px] tabular-nums text-slate-400">
                            {item.id}
                          </span>
                        </div>
                        <div className="text-[11px] text-slate-500">
                          <span>{item.category}</span>
                          {item.subcategory && (
                            <>
                              <span aria-hidden="true"> · </span>
                              <span>{item.subcategory}</span>
                            </>
                          )}
                          {item.valueAmount && (
                            <>
                              <span aria-hidden="true"> · </span>
                              <span className="font-mono font-medium tabular-nums text-teal-800">
                                {item.valueLabel ? `${item.valueLabel}: ` : ''}
                                {item.valueAmount}
                              </span>
                            </>
                          )}
                        </div>
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        </div>
      </section>

      <hr className="border-slate-200" />

      {/* GROUP 7: mouse/keyboard <-> screen touching */}
      <section className="px-6 py-5 sm:px-8">
        <div className="flex flex-wrap items-center gap-4">
          <span
            className={`text-sm ${
              config.inputMode === 'mouse_keyboard'
                ? 'font-semibold text-slate-900'
                : 'font-normal text-slate-500'
            }`}
          >
            mouse/keyboard
          </span>

          <ToggleSwitch
            checked={config.inputMode === 'screen_touching'}
            onChange={handleInputModeToggle}
            label="Alternar entre mouse/keyboard e screen touching"
          />

          <span
            className={`text-sm ${
              config.inputMode === 'screen_touching'
                ? 'font-semibold text-slate-900'
                : 'font-normal text-slate-500'
            }`}
          >
            screen touching
          </span>

          <span className="text-xs text-slate-500">
            {hasTouchSupport
              ? 'Suporte a toque detectado neste dispositivo'
              : 'Sem suporte a toque detectado neste dispositivo'}
          </span>
        </div>
        {touchNotice && (
          <p className="mt-2 text-xs font-medium text-amber-700">{touchNotice}</p>
        )}

        {/* Pause/Play Hotkey Button */}
        <div className="mt-5 flex flex-wrap items-center gap-3 border-t border-slate-100 pt-5">
          <button
            type="button"
            onClick={() => {
              setPendingHotkey(config.pausePlayHotkey);
              setHotkeyModalOpen(true);
            }}
            className="inline-flex h-9 items-center gap-1.5 whitespace-nowrap shrink-0 rounded-md border border-slate-300 bg-white px-4 text-xs font-semibold text-slate-800 transition-colors hover:border-teal-700 hover:bg-teal-50/50 hover:text-teal-900"
          >
            <Keyboard className="h-3.5 w-3.5" />
            set pause/play bot...
          </button>

          <span className="text-xs text-slate-600">
            Hotkey:{' '}
            <strong className="font-mono font-semibold text-slate-900">
              {config.pausePlayHotkey || 'não definida'}
            </strong>
          </span>

          {config.pausePlayHotkey && (
            <button
              type="button"
              onClick={() => onChangePausePlayHotkey('')}
              className="text-xs font-medium text-slate-500 underline-offset-2 hover:text-red-700 hover:underline"
            >
              limpar
            </button>
          )}
        </div>

        {/* Save / Load General Configs Presets */}
        <div className="mt-4 flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={() => {
              setGeneralPresetMode('save');
              setGeneralPresetName('Configuração geral');
              setGeneralPresetModalOpen(true);
              requestAnimationFrame(() => {
                generalPresetInputRef.current?.focus();
                generalPresetInputRef.current?.select();
              });
            }}
            className="inline-flex h-9 items-center gap-1.5 whitespace-nowrap shrink-0 rounded-md bg-teal-700 px-4 text-xs font-semibold text-white transition-colors hover:bg-teal-800"
          >
            <Save className="h-3.5 w-3.5" />
            save general configs
          </button>

          <button
            type="button"
            onClick={() => {
              setGeneralPresetMode('load');
              setGeneralPresetName('');
              setGeneralPresetModalOpen(true);
            }}
            className="inline-flex h-9 items-center gap-1.5 whitespace-nowrap shrink-0 rounded-md border border-teal-700 bg-white px-4 text-xs font-semibold text-teal-800 transition-colors hover:bg-teal-50"
          >
            <FolderOpen className="h-3.5 w-3.5" />
            load general configs
          </button>

          {generalPresetNotice && (
            <span className="text-xs font-medium text-emerald-700">{generalPresetNotice}</span>
          )}
        </div>
        <p className="mt-2 text-xs text-slate-500">
          Todos os elementos essenciais e game itens são salvos permanentemente no dispositivo mesmo
          após fechar o aplicativo ou carregar outro preset geral.
        </p>
      </section>

      {/* Select Client Modal */}
      <SelectClientModal
        isOpen={Boolean(modalSlot)}
        slot={modalSlot}
        slotNumber={modalIndex + 1}
        viewports={viewports}
        linkedViewportIds={linkedViewportIds}
        onClose={() => setModalSlotUid(null)}
        onUpdateViewportLabel={onUpdateViewportLabel}
        onBind={onBindViewport}
      />

      {/* Pause / Play Hotkey Capture Modal */}
      {hotkeyModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 p-4 backdrop-blur-[2px]"
          role="dialog"
          aria-modal="true"
          aria-labelledby="hotkey-modal-title"
          onClick={(e) => {
            if (e.target === e.currentTarget) setHotkeyModalOpen(false);
          }}
        >
          <div className="w-full max-w-md rounded-lg border border-slate-200 bg-white shadow-xl">
            <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4">
              <div>
                <h3 id="hotkey-modal-title" className="text-base font-semibold text-slate-900">
                  Definir hotkey de pause/play
                </h3>
                <p className="mt-0.5 text-xs text-slate-500">
                  Pressione qualquer tecla ou combinação no teclado (Esc cancela).
                </p>
              </div>
              <button
                type="button"
                onClick={() => setHotkeyModalOpen(false)}
                aria-label="Fechar"
                className="rounded-md p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-900"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="px-6 py-6 text-center">
              <div className="flex h-16 items-center justify-center rounded-md border-2 border-dashed border-teal-700/40 bg-teal-50/40 font-mono text-lg font-semibold text-teal-900">
                {pendingHotkey || 'Aguardando tecla…'}
              </div>
              <p className="mt-3 text-xs text-slate-500">
                Ao pressionar esta hotkey com o bot ativo, todas as funções pausam e exibem{' '}
                <strong className="font-semibold text-emerald-700">&quot;Bot paused!&quot;</strong>{' '}
                por 5s. Pressionando novamente, retoma exibindo{' '}
                <strong className="font-semibold text-emerald-700">
                  &quot;Bot Activated!&quot;
                </strong>
                .
              </p>
            </div>

            <div className="flex items-center justify-end gap-2 border-t border-slate-200 px-6 py-3.5">
              <button
                type="button"
                onClick={() => setHotkeyModalOpen(false)}
                className="rounded-md px-4 py-2 text-xs font-medium text-slate-600 hover:bg-slate-100 hover:text-slate-900"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={() => {
                  onChangePausePlayHotkey(pendingHotkey);
                  setHotkeyModalOpen(false);
                }}
                disabled={!pendingHotkey}
                className="rounded-md bg-teal-700 px-4 py-2 text-xs font-semibold text-white hover:bg-teal-800 disabled:opacity-45"
              >
                Salvar hotkey
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Save / Load General Configs Modal */}
      {generalPresetModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 p-4 backdrop-blur-[2px]"
          role="dialog"
          aria-modal="true"
          aria-labelledby="general-preset-modal-title"
          onClick={(e) => {
            if (e.target === e.currentTarget) setGeneralPresetModalOpen(false);
          }}
        >
          <div className="w-full max-w-lg rounded-lg border border-slate-200 bg-white shadow-xl">
            <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4">
              <div>
                <h3
                  id="general-preset-modal-title"
                  className="text-base font-semibold text-slate-900"
                >
                  {generalPresetMode === 'save'
                    ? 'Salvar configurações gerais'
                    : 'Carregar configurações gerais'}
                </h3>
                <p className="mt-0.5 text-xs text-slate-500">
                  Elementos essenciais e game itens continuam salvos permanentemente.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setGeneralPresetModalOpen(false)}
                aria-label="Fechar"
                className="rounded-md p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-900"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="space-y-5 px-6 py-5">
              <div>
                <label
                  htmlFor="new-general-preset-name"
                  className="block text-xs font-semibold text-slate-800"
                >
                  Salvar preset atual de todas as configurações
                </label>
                <div className="mt-1.5 flex gap-2">
                  <input
                    ref={generalPresetInputRef}
                    id="new-general-preset-name"
                    type="text"
                    value={generalPresetName}
                    onChange={(e) => setGeneralPresetName(e.target.value)}
                    onKeyDown={(e) => {
                      const trimmed = generalPresetName.trim();
                      if (e.key === 'Enter' && trimmed) {
                        onSaveGeneralPreset(trimmed);
                        setGeneralPresetName('');
                        setGeneralPresetNotice(`Preset geral "${trimmed}" salvo.`);
                        window.setTimeout(() => setGeneralPresetNotice(null), 2500);
                      }
                    }}
                    placeholder="Ex: Setup Farm Principal"
                    className="h-9 flex-1 rounded-md border border-slate-300 bg-white px-3 text-xs text-slate-900 focus:border-teal-700 focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => {
                      const trimmed = generalPresetName.trim();
                      if (!trimmed) return;
                      onSaveGeneralPreset(trimmed);
                      setGeneralPresetName('');
                      setGeneralPresetNotice(`Preset geral "${trimmed}" salvo.`);
                      window.setTimeout(() => setGeneralPresetNotice(null), 2500);
                    }}
                    disabled={!generalPresetName.trim()}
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
                  Presets salvos ({generalPresets.length})
                </div>
                {generalPresets.length === 0 ? (
                  <p className="rounded-md bg-slate-50 px-4 py-6 text-center text-xs text-slate-400">
                    Nenhum preset geral salvo ainda.
                  </p>
                ) : (
                  <ul className="max-h-60 divide-y divide-slate-200 overflow-y-auto rounded-md border border-slate-200">
                    {generalPresets.map((preset) => (
                      <li
                        key={preset.id}
                        className="flex items-center justify-between gap-3 px-4 py-2.5 text-xs hover:bg-slate-50"
                      >
                        <div className="min-w-0 flex-1">
                          <div className="truncate font-medium text-slate-900">{preset.name}</div>
                          <div className="font-mono text-[11px] tabular-nums text-slate-500">
                            {preset.data.slots.length} slot(s) ·{' '}
                            {preset.data.pausePlayHotkey || 'sem hotkey'} · {preset.savedAt}
                          </div>
                        </div>
                        <div className="flex shrink-0 items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => {
                              onLoadGeneralPreset(preset);
                              setGeneralPresetModalOpen(false);
                              setGeneralPresetNotice(`Preset "${preset.name}" carregado.`);
                              window.setTimeout(() => setGeneralPresetNotice(null), 2500);
                            }}
                            className="rounded-md border border-teal-700 px-3 py-1 text-xs font-semibold text-teal-800 hover:bg-teal-50"
                          >
                            Carregar
                          </button>
                          <button
                            type="button"
                            onClick={() => onDeleteGeneralPreset(preset.id)}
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
                onClick={() => setGeneralPresetModalOpen(false)}
                className="rounded-md px-4 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-100 hover:text-slate-900"
              >
                Fechar
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Add / Edit Essential Element Modal */}
      <EssentialElementModal
        isOpen={addElementOpen}
        editingElement={editingElement}
        suggestedName={`Elemento ${config.essentialElements.length + 1}`}
        onClose={() => {
          setAddElementOpen(false);
          setEditingElement(null);
        }}
        onSave={(element, isEdit) => {
          if (isEdit) {
            onUpdateEssentialElement(element);
          } else {
            onAddEssentialElement(element);
          }
        }}
      />

      {/* Error Popup: Empty list on first remove click */}
      {essentialPopup === 'empty_error' && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4 backdrop-blur-[2px]"
          role="alertdialog"
          aria-modal="true"
        >
          <div className="w-full max-w-sm rounded-lg border border-slate-200 bg-white p-6 shadow-xl">
            <p className="text-sm font-medium text-slate-900">
              a lista não possui elementos para remover
            </p>
            <div className="mt-5 flex justify-end">
              <button
                type="button"
                onClick={() => setEssentialPopup(null)}
                className="rounded-md bg-teal-700 px-5 py-2 text-xs font-semibold text-white hover:bg-teal-800"
              >
                ok
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Error Popup: No tick box checked on second remove click */}
      {essentialPopup === 'no_selection_error' && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4 backdrop-blur-[2px]"
          role="alertdialog"
          aria-modal="true"
        >
          <div className="w-full max-w-md rounded-lg border border-slate-200 bg-white p-6 shadow-xl">
            <p className="text-sm font-medium text-slate-900">
              selecione um ou mais elementos que deseja excluir, antes de confirmar um exclusão
            </p>
            <div className="mt-5 flex justify-end">
              <button
                type="button"
                onClick={resetEssentialRemoval}
                className="rounded-md bg-teal-700 px-5 py-2 text-xs font-semibold text-white hover:bg-teal-800"
              >
                ok
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Confirm Yes/No Popup: Delete selected essential elements */}
      {essentialPopup === 'confirm_delete' && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4 backdrop-blur-[2px]"
          role="alertdialog"
          aria-modal="true"
        >
          <div className="w-full max-w-md rounded-lg border border-slate-200 bg-white p-6 shadow-xl">
            <p className="text-sm font-medium text-slate-900">
              {selectedEssentialElements.length === 1
                ? 'tem certeza que voce deseja apagar o elemento abaixo?'
                : `tem certeza que voce deseja apagar os ${selectedEssentialElements.length} elementos abaixo?`}
            </p>

            <ul className="mt-3 max-h-48 divide-y divide-slate-100 overflow-y-auto rounded-md border border-slate-200 bg-slate-50 px-3 py-1">
              {selectedEssentialElements.map((el) => (
                <li key={el.id} className="py-2 text-xs font-medium text-slate-800">
                  {el.name}
                </li>
              ))}
            </ul>

            <div className="mt-5 flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={resetEssentialRemoval}
                className="rounded-md border border-slate-300 bg-white px-5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
              >
                não
              </button>
              <button
                type="button"
                onClick={() => {
                  onRemoveEssentialElements(checkedElementIds);
                  resetEssentialRemoval();
                }}
                className="rounded-md bg-red-600 px-5 py-2 text-xs font-semibold text-white hover:bg-red-700"
              >
                sim
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Add / Edit Game Item Modal */}
      <GameItemModal
        isOpen={itemModalOpen}
        editingItem={editingItem}
        existingItems={config.gameItems}
        onClose={() => {
          setItemModalOpen(false);
          setEditingItem(null);
        }}
        onSave={(item, isEdit) => {
          if (isEdit) {
            onUpdateGameItem(item);
          } else {
            onAddGameItem(item);
          }
        }}
      />

      {/* Item Error Popup: Empty list on first remove click */}
      {itemPopup === 'empty_error' && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4 backdrop-blur-[2px]"
          role="alertdialog"
          aria-modal="true"
        >
          <div className="w-full max-w-sm rounded-lg border border-slate-200 bg-white p-6 shadow-xl">
            <p className="text-sm font-medium text-slate-900">
              a lista não possui itens para remover
            </p>
            <div className="mt-5 flex justify-end">
              <button
                type="button"
                onClick={() => setItemPopup(null)}
                className="rounded-md bg-teal-700 px-5 py-2 text-xs font-semibold text-white hover:bg-teal-800"
              >
                ok
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Item Error Popup: No tick box checked on second remove click */}
      {itemPopup === 'no_selection_error' && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4 backdrop-blur-[2px]"
          role="alertdialog"
          aria-modal="true"
        >
          <div className="w-full max-w-md rounded-lg border border-slate-200 bg-white p-6 shadow-xl">
            <p className="text-sm font-medium text-slate-900">
              selecione um ou mais itens que deseja excluir, antes de confirmar uma exclusão
            </p>
            <div className="mt-5 flex justify-end">
              <button
                type="button"
                onClick={resetItemRemoval}
                className="rounded-md bg-teal-700 px-5 py-2 text-xs font-semibold text-white hover:bg-teal-800"
              >
                ok
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Item Confirm Yes/No Popup: Delete selected game items */}
      {itemPopup === 'confirm_delete' && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4 backdrop-blur-[2px]"
          role="alertdialog"
          aria-modal="true"
        >
          <div className="w-full max-w-md rounded-lg border border-slate-200 bg-white p-6 shadow-xl">
            <p className="text-sm font-medium text-slate-900">
              {selectedGameItems.length === 1
                ? 'tem certeza que voce deseja apagar o item abaixo?'
                : `tem certeza que voce deseja apagar os ${selectedGameItems.length} itens abaixo?`}
            </p>

            <ul className="mt-3 max-h-48 divide-y divide-slate-100 overflow-y-auto rounded-md border border-slate-200 bg-slate-50 px-3 py-1">
              {selectedGameItems.map((item) => (
                <li key={item.id} className="py-2 text-xs font-medium text-slate-800">
                  {item.name}{' '}
                  <span className="font-mono font-normal text-slate-500">({item.id})</span>
                </li>
              ))}
            </ul>

            <div className="mt-5 flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={resetItemRemoval}
                className="rounded-md border border-slate-300 bg-white px-5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
              >
                não
              </button>
              <button
                type="button"
                onClick={() => {
                  onRemoveGameItems(checkedItemIds);
                  resetItemRemoval();
                }}
                className="rounded-md bg-red-600 px-5 py-2 text-xs font-semibold text-white hover:bg-red-700"
              >
                sim
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
