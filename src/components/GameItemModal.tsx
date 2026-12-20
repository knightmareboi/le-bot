import React, { useEffect, useMemo, useState } from 'react';
import { X, Crosshair, RefreshCw, Trash2 } from 'lucide-react';
import { GameItem, RegionCapture } from '../types';
import { StepMarkModal } from './StepMarkModal';

interface GameItemModalProps {
  isOpen: boolean;
  editingItem: GameItem | null;
  existingItems: GameItem[];
  onClose: () => void;
  onSave: (item: GameItem, isEdit: boolean) => void;
}

const DEFAULT_CATEGORY_TREE: Record<string, string[]> = {
  Food: ['Comida', 'Peixe', 'Bolo / Doce'],
  Potion: ['Prayer Potion', 'Boost / Buff', 'Vida / Cura', 'Energia / Mana'],
  Consumível: ['Cura', 'Mana / Energia', 'Buff Temporário', 'Antídoto', 'Comida', 'Potion', 'Food'],
  Equipamento: ['Arma', 'Armadura', 'Escudo', 'Acessório'],
  Recurso: ['Minério', 'Madeira', 'Erva', 'Peixe'],
  Ferramenta: ['Coleta', 'Artesanato', 'Utilidade'],
  Munição: ['Flecha', 'Projétil', 'Runa'],
  Outros: [],
};

const SUBCATEGORY_VALUE_LABELS: Record<string, { label: string; placeholder: string }> = {
  Cura: { label: 'Valor de cura (HP)', placeholder: 'Ex: 10' },
  'Mana / Energia': { label: 'Valor de mana / energia', placeholder: 'Ex: 25' },
  'Buff Temporário': { label: 'Valor / duração do buff', placeholder: 'Ex: +15% por 60s' },
  Antídoto: { label: 'Duração da proteção (s)', placeholder: 'Ex: 120' },
  Comida: { label: 'Hitpoints restaurados', placeholder: 'Ex: 14' },
  Food: { label: 'Hitpoints restaurados', placeholder: 'Ex: 14' },
  Potion: { label: 'Doses / efeito', placeholder: 'Ex: 4 doses' },
  'Prayer Potion': { label: 'Pontos restaurados', placeholder: 'Ex: 25' },
  'Boost / Buff': { label: 'Duração (min)', placeholder: 'Ex: 5' },
  'Vida / Cura': { label: 'Valor de cura (HP)', placeholder: 'Ex: 20' },
  'Energia / Mana': { label: 'Valor restaurado', placeholder: 'Ex: 25' },
  'Bolo / Doce': { label: 'Hitpoints restaurados', placeholder: 'Ex: 12' },
  Arma: { label: 'Dano / ataque', placeholder: 'Ex: 32' },
  Armadura: { label: 'Defesa', placeholder: 'Ex: 18' },
  Escudo: { label: 'Defesa / bloqueio', placeholder: 'Ex: 12' },
  Acessório: { label: 'Bônus de atributo', placeholder: 'Ex: +5' },
  Minério: { label: 'Valor / nível', placeholder: 'Ex: 15' },
  Madeira: { label: 'Valor / nível', placeholder: 'Ex: 15' },
  Erva: { label: 'Potência / nível', placeholder: 'Ex: 10' },
  Peixe: { label: 'Valor de cura / peso', placeholder: 'Ex: 12' },
  Flecha: { label: 'Dano / quantidade', placeholder: 'Ex: 8' },
  Projétil: { label: 'Dano / quantidade', placeholder: 'Ex: 12' },
  Runa: { label: 'Cargas / poder', placeholder: 'Ex: 5' },
};

const CUSTOM_OPTION = '__custom__';

function generateUniqueItemId(existingIds: Set<string>): string {
  let candidate = '';
  let attempts = 0;
  do {
    const token = Math.random().toString(36).slice(2, 8).toUpperCase();
    candidate = `ITM-${token}`;
    attempts += 1;
  } while (existingIds.has(candidate) && attempts < 100);
  if (existingIds.has(candidate)) {
    candidate = `ITM-${Date.now().toString(36).toUpperCase()}`;
  }
  return candidate;
}

export const GameItemModal: React.FC<GameItemModalProps> = ({
  isOpen,
  editingItem,
  existingItems,
  onClose,
  onSave,
}) => {
  const [name, setName] = useState('');
  const [itemId, setItemId] = useState('');
  const [categoryChoice, setCategoryChoice] = useState('Consumível');
  const [customCategory, setCustomCategory] = useState('');
  const [subcategoryChoice, setSubcategoryChoice] = useState('Cura');
  const [customSubcategory, setCustomSubcategory] = useState('');
  const [valueAmount, setValueAmount] = useState('');
  const [customHasValue, setCustomHasValue] = useState(false);
  const [customValueLabel, setCustomValueLabel] = useState('Valor do efeito');
  const [region, setRegion] = useState<RegionCapture | null>(null);
  const [markModalOpen, setMarkModalOpen] = useState(false);

  // Merge preset category tree with any custom categories/subcategories already registered by user
  const categoryTree = useMemo(() => {
    const tree: Record<string, Set<string>> = {};
    Object.entries(DEFAULT_CATEGORY_TREE).forEach(([cat, subs]) => {
      tree[cat] = new Set(subs);
    });
    existingItems.forEach((item) => {
      if (!item.category) return;
      if (!tree[item.category]) {
        tree[item.category] = new Set();
      }
      if (item.subcategory) {
        tree[item.category].add(item.subcategory);
      }
    });
    return tree;
  }, [existingItems]);

  const categoryNames = Object.keys(categoryTree);

  useEffect(() => {
    if (!isOpen) return;
    setMarkModalOpen(false);

    if (editingItem) {
      setName(editingItem.name);
      setItemId(editingItem.id);
      if (categoryTree[editingItem.category]) {
        setCategoryChoice(editingItem.category);
        setCustomCategory('');
        const subs = Array.from(categoryTree[editingItem.category]);
        if (editingItem.subcategory && subs.includes(editingItem.subcategory)) {
          setSubcategoryChoice(editingItem.subcategory);
          setCustomSubcategory('');
        } else if (editingItem.subcategory) {
          setSubcategoryChoice(CUSTOM_OPTION);
          setCustomSubcategory(editingItem.subcategory);
        } else {
          setSubcategoryChoice('');
          setCustomSubcategory('');
        }
      } else {
        setCategoryChoice(CUSTOM_OPTION);
        setCustomCategory(editingItem.category);
        setSubcategoryChoice(editingItem.subcategory ? CUSTOM_OPTION : '');
        setCustomSubcategory(editingItem.subcategory);
      }
      setValueAmount(editingItem.valueAmount ?? '');
      const knownSub = SUBCATEGORY_VALUE_LABELS[editingItem.subcategory];
      if (!knownSub && editingItem.valueAmount) {
        setCustomHasValue(true);
        setCustomValueLabel(editingItem.valueLabel || 'Valor do efeito');
      } else {
        setCustomHasValue(false);
        setCustomValueLabel('Valor do efeito');
      }
      setRegion(editingItem.region ?? null);
    } else {
      const idSet = new Set(existingItems.map((i) => i.id));
      setName('');
      setItemId(generateUniqueItemId(idSet));
      setCategoryChoice('Consumível');
      setCustomCategory('');
      setSubcategoryChoice('Cura');
      setCustomSubcategory('');
      setValueAmount('');
      setCustomHasValue(false);
      setCustomValueLabel('Valor do efeito');
      setRegion(null);
    }
  }, [isOpen, editingItem, existingItems, categoryTree]);

  useEffect(() => {
    if (!isOpen || markModalOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isOpen, markModalOpen, onClose]);

  if (!isOpen) return null;

  const activeCategory =
    categoryChoice === CUSTOM_OPTION ? customCategory.trim() : categoryChoice;
  const availableSubcategories =
    categoryChoice !== CUSTOM_OPTION && categoryTree[categoryChoice]
      ? Array.from(categoryTree[categoryChoice])
      : [];
  const activeSubcategory =
    subcategoryChoice === CUSTOM_OPTION ? customSubcategory.trim() : subcategoryChoice;

  const presetValueMeta = activeSubcategory ? SUBCATEGORY_VALUE_LABELS[activeSubcategory] : undefined;
  const shouldShowValueInput = Boolean(presetValueMeta) || customHasValue;
  const effectiveValueLabel = presetValueMeta?.label ?? (customValueLabel.trim() || 'Valor');

  const handleCategoryChange = (next: string) => {
    setCategoryChoice(next);
    setCustomCategory('');
    setCustomSubcategory('');
    setValueAmount('');
    setCustomHasValue(false);
    if (next !== CUSTOM_OPTION) {
      const subs = Array.from(categoryTree[next] ?? []);
      setSubcategoryChoice(subs[0] ?? '');
    } else {
      setSubcategoryChoice(CUSTOM_OPTION);
    }
  };

  const handleRegenerateId = () => {
    const idSet = new Set(existingItems.map((i) => i.id));
    setItemId(generateUniqueItemId(idSet));
  };

  const handleSubmit = () => {
    const finalName = name.trim() || `Item ${itemId}`;
    const finalCategory = activeCategory || 'Outros';
    const finalSubcategory = activeSubcategory || '';

    const item: GameItem = {
      id: itemId,
      name: finalName,
      category: finalCategory,
      subcategory: finalSubcategory,
      valueLabel: shouldShowValueInput ? effectiveValueLabel : '',
      valueAmount: shouldShowValueInput ? valueAmount.trim() : '',
      region,
    };

    onSave(item, Boolean(editingItem));
    onClose();
  };

  return (
    <>
      <div
        className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-[2px]"
        role="dialog"
        aria-modal="true"
        aria-labelledby="game-item-modal-title"
        onClick={(e) => {
          if (e.target === e.currentTarget) onClose();
        }}
      >
        <div className="flex max-h-[90vh] w-full max-w-xl flex-col rounded-lg border border-slate-200 bg-white shadow-xl">
          {/* Header */}
          <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4">
            <div>
              <h2 id="game-item-modal-title" className="text-base font-semibold text-slate-900">
                {editingItem ? `Editar item — ${editingItem.name}` : 'add new item'}
              </h2>
              <p className="mt-0.5 text-xs text-slate-500">
                Defina nome, categoria, subcategoria, valor de efeito, ID único e área de
                referência.
              </p>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Fechar"
              className="rounded-md p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-900"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          {/* Body */}
          <div className="flex-1 space-y-4 overflow-y-auto px-6 py-5">
            {/* item name */}
            <div>
              <label
                htmlFor="item-name-input"
                className="block text-xs font-semibold text-slate-800"
              >
                item name
              </label>
              <input
                id="item-name-input"
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Ex: Poção de Vida Pequena"
                className="mt-1 h-9 w-full rounded-md border border-slate-300 bg-white px-3 text-sm text-slate-900 placeholder:text-slate-400 focus:border-teal-700 focus:outline-none focus:ring-2 focus:ring-teal-700/15"
              />
            </div>

            {/* item type (category) */}
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <label
                  htmlFor="item-category-select"
                  className="block text-xs font-semibold text-slate-800"
                >
                  item type (categoria)
                </label>
                <select
                  id="item-category-select"
                  value={categoryChoice}
                  onChange={(e) => handleCategoryChange(e.target.value)}
                  className="mt-1 h-9 w-full rounded-md border border-slate-300 bg-white px-3 text-sm text-slate-900 focus:border-teal-700 focus:outline-none focus:ring-2 focus:ring-teal-700/15"
                >
                  {categoryNames.map((cat) => (
                    <option key={cat} value={cat}>
                      {cat}
                    </option>
                  ))}
                  <option value={CUSTOM_OPTION}>+ Nova categoria...</option>
                </select>

                {categoryChoice === CUSTOM_OPTION && (
                  <input
                    type="text"
                    value={customCategory}
                    onChange={(e) => setCustomCategory(e.target.value)}
                    placeholder="Nome da categoria"
                    className="mt-2 h-8 w-full rounded-md border border-slate-300 bg-white px-2.5 text-xs text-slate-900 placeholder:text-slate-400 focus:border-teal-700 focus:outline-none"
                  />
                )}
              </div>

              {/* Subcategory (subclass) asked right after category is chosen */}
              {activeCategory && (
                <div>
                  <label
                    htmlFor="item-subcategory-select"
                    className="block text-xs font-semibold text-slate-800"
                  >
                    subcategoria (subclasse)
                  </label>
                  <select
                    id="item-subcategory-select"
                    value={subcategoryChoice}
                    onChange={(e) => {
                      setSubcategoryChoice(e.target.value);
                      if (e.target.value !== CUSTOM_OPTION) setCustomSubcategory('');
                    }}
                    className="mt-1 h-9 w-full rounded-md border border-slate-300 bg-white px-3 text-sm text-slate-900 focus:border-teal-700 focus:outline-none focus:ring-2 focus:ring-teal-700/15"
                  >
                    <option value="">Sem subcategoria</option>
                    {availableSubcategories.map((sub) => (
                      <option key={sub} value={sub}>
                        {sub}
                      </option>
                    ))}
                    <option value={CUSTOM_OPTION}>+ Nova subcategoria...</option>
                  </select>

                  {subcategoryChoice === CUSTOM_OPTION && (
                    <input
                      type="text"
                      value={customSubcategory}
                      onChange={(e) => setCustomSubcategory(e.target.value)}
                      placeholder="Nome da subcategoria"
                      className="mt-2 h-8 w-full rounded-md border border-slate-300 bg-white px-2.5 text-xs text-slate-900 placeholder:text-slate-400 focus:border-teal-700 focus:outline-none"
                    />
                  )}
                </div>
              )}
            </div>

            {/* Dynamic value field for subclasses that demand a numeric/effect value */}
            {shouldShowValueInput ? (
              <div className="rounded-md border border-slate-200 bg-slate-50/70 p-3.5">
                {!presetValueMeta && (
                  <div className="mb-2">
                    <label className="block text-[11px] font-medium text-slate-600">
                      Descrição do valor
                    </label>
                    <input
                      type="text"
                      value={customValueLabel}
                      onChange={(e) => setCustomValueLabel(e.target.value)}
                      placeholder="Ex: Valor de cura"
                      className="mt-1 h-8 w-full rounded-md border border-slate-300 bg-white px-2.5 text-xs text-slate-900 focus:border-teal-700 focus:outline-none"
                    />
                  </div>
                )}
                <label
                  htmlFor="item-value-amount"
                  className="block text-xs font-semibold text-slate-800"
                >
                  {effectiveValueLabel}
                </label>
                <input
                  id="item-value-amount"
                  type="text"
                  value={valueAmount}
                  onChange={(e) => setValueAmount(e.target.value)}
                  placeholder={presetValueMeta?.placeholder ?? 'Ex: 10'}
                  className="mt-1 h-9 w-full rounded-md border border-slate-300 bg-white px-3 font-mono text-sm tabular-nums text-slate-900 placeholder:text-slate-400 focus:border-teal-700 focus:outline-none focus:ring-2 focus:ring-teal-700/15"
                />
              </div>
            ) : (
              activeSubcategory && (
                <label className="inline-flex cursor-pointer items-center gap-2 text-xs text-slate-600">
                  <input
                    type="checkbox"
                    checked={customHasValue}
                    onChange={(e) => setCustomHasValue(e.target.checked)}
                    className="h-4 w-4 rounded border-slate-300 accent-teal-700"
                  />
                  <span>Definir um valor numérico / efeito para esta subcategoria</span>
                </label>
              )
            )}

            {/* item id (auto-generated unique ID) */}
            <div>
              <label
                htmlFor="item-id-input"
                className="block text-xs font-semibold text-slate-800"
              >
                item id
              </label>
              <div className="mt-1 flex items-center gap-2">
                <input
                  id="item-id-input"
                  type="text"
                  readOnly
                  value={itemId}
                  className="h-9 flex-1 rounded-md border border-slate-200 bg-slate-50 px-3 font-mono text-sm font-medium tabular-nums text-slate-800 focus:outline-none"
                />
                {!editingItem && (
                  <button
                    type="button"
                    onClick={handleRegenerateId}
                    title="Gerar novo ID único"
                    className="inline-flex h-9 items-center gap-1.5 whitespace-nowrap rounded-md border border-slate-300 bg-white px-3 text-xs font-medium text-slate-700 hover:bg-slate-50"
                  >
                    <RefreshCw className="h-3.5 w-3.5" />
                    Novo ID
                  </button>
                )}
              </div>
            </div>

            {/* Sprite Model Preview Box + set sprite model Button */}
            <div className="border-t border-slate-200 pt-4">
              <div className="flex flex-col gap-3 sm:flex-row sm:items-start">
                <div className="flex h-24 w-36 shrink-0 items-center justify-center overflow-hidden rounded-md border border-slate-300 bg-slate-50">
                  {region ? (
                    <img
                      src={region.thumbnailDataUrl}
                      alt={`Sprite modelo de ${name || itemId}`}
                      className="h-full w-full object-contain p-1"
                    />
                  ) : (
                    <span className="px-2 text-center text-[11px] text-slate-400">
                      Sem sprite salva
                    </span>
                  )}
                </div>

                <div className="flex flex-1 flex-col items-start gap-2">
                  <button
                    type="button"
                    onClick={() => setMarkModalOpen(true)}
                    className="inline-flex h-9 items-center gap-1.5 whitespace-nowrap rounded-md border border-slate-300 bg-white px-4 text-xs font-semibold text-slate-800 transition-colors hover:border-teal-700 hover:bg-teal-50/50 hover:text-teal-900"
                  >
                    <Crosshair className="h-3.5 w-3.5" />
                    set sprite model
                  </button>

                  {region ? (
                    <div className="flex items-center gap-2 font-mono text-[11px] tabular-nums text-slate-500">
                      <span>
                        sprite: {region.width}×{region.height}px · {region.avgHex}
                      </span>
                      <button
                        type="button"
                        onClick={() => setRegion(null)}
                        title="Remover sprite"
                        className="rounded p-0.5 text-slate-400 hover:bg-slate-100 hover:text-red-600"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  ) : (
                    <p className="text-xs text-slate-500">
                      Selecione a sprite do item no canvas (ou carregue uma imagem) para usá-la
                      como exemplar de comparação visual em outras funcionalidades.
                    </p>
                  )}
                </div>
              </div>
            </div>
          </div>

          {/* Footer: add item */}
          <div className="flex items-center justify-end gap-2 border-t border-slate-200 px-6 py-3.5">
            <button
              type="button"
              onClick={onClose}
              className="rounded-md px-4 py-2 text-xs font-medium text-slate-600 hover:bg-slate-100 hover:text-slate-900"
            >
              Cancelar
            </button>
            <button
              type="button"
              onClick={handleSubmit}
              className="rounded-md bg-teal-700 px-5 py-2 text-xs font-semibold text-white transition-colors hover:bg-teal-800"
            >
              {editingItem ? 'salvar alterações' : 'add item'}
            </button>
          </div>
        </div>
      </div>

      <StepMarkModal
        isOpen={markModalOpen}
        stepLabel={name.trim() || itemId}
        titlePrefix="set sprite model"
        description="Arraste sobre a sprite no canvas (ou carregue uma imagem local) para salvá-la como modelo de comparação visual."
        existingRegion={region}
        onClose={() => setMarkModalOpen(false)}
        onSave={(captured) => setRegion(captured)}
      />
    </>
  );
};
