import React, { useEffect, useState } from 'react';
import { X, Crosshair, Trash2 } from 'lucide-react';
import {
  ElementActionType,
  EssentialElement,
  EssentialElementStep,
  EssentialElementType,
  RegionCapture,
} from '../types';
import { StepMarkModal } from './StepMarkModal';

interface EssentialElementModalProps {
  isOpen: boolean;
  editingElement: EssentialElement | null;
  suggestedName: string;
  onClose: () => void;
  onSave: (element: EssentialElement, isEdit: boolean) => void;
}

const ELEMENT_TYPES: EssentialElementType[] = [
  'inventory',
  'bank',
  'prayer',
  'connection',
  'health bar',
  'mana bar',
  'prayer bar',
  'map',
  'chat box',
  'set item slots',
  'player position',
  'hotkey bar',
  'others',
];

const ACTION_TYPES: ElementActionType[] = [
  'LMB click',
  'RMB click',
  'MMB click',
  'double tap',
  'wait x seconds',
  'hold key x',
  'press key x',
  'scroll up',
  'scroll down',
  'move cursor',
  'verify image',
];

const VALUE_CONFIG: Partial<
  Record<ElementActionType, { label: string; placeholder: string; inputType: 'number' | 'text' }>
> = {
  'wait x seconds': {
    label: 'Tempo (segundos)',
    placeholder: 'Ex: 2.5',
    inputType: 'number',
  },
  'hold key x': {
    label: 'Tecla para segurar',
    placeholder: 'Ex: Shift, Ctrl, Space',
    inputType: 'text',
  },
  'press key x': {
    label: 'Tecla para pressionar',
    placeholder: 'Ex: F1, Esc, Enter',
    inputType: 'text',
  },
  'scroll up': {
    label: 'Quantidade (scroll)',
    placeholder: 'Ex: 3',
    inputType: 'number',
  },
  'scroll down': {
    label: 'Quantidade (scroll)',
    placeholder: 'Ex: 3',
    inputType: 'number',
  },
};

function createEmptyStep(order: number): EssentialElementStep {
  return {
    id: `step-${Date.now()}-${order}-${Math.random().toString(36).slice(2, 6)}`,
    order,
    region: null,
    actionType: 'LMB click',
    actionValue: '',
  };
}

export const EssentialElementModal: React.FC<EssentialElementModalProps> = ({
  isOpen,
  editingElement,
  suggestedName,
  onClose,
  onSave,
}) => {
  const [elementType, setElementType] = useState<EssentialElementType>('inventory');
  const [labelName, setLabelName] = useState<string>(suggestedName);
  const [extraStepsInput, setExtraStepsInput] = useState<string>('0');
  const [steps, setSteps] = useState<EssentialElementStep[]>([createEmptyStep(1)]);
  const [markModalStepIdx, setMarkModalStepIdx] = useState<number | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    if (editingElement) {
      setElementType(editingElement.elementType ?? 'others');
      setLabelName(editingElement.name);
      const count = Math.max(0, Math.min(20, editingElement.extraSteps ?? 0));
      setExtraStepsInput(String(count));
      const total = count + 1;
      const baseSteps = Array.isArray(editingElement.steps) ? editingElement.steps : [];
      const hydrated: EssentialElementStep[] = [];
      for (let i = 0; i < total; i += 1) {
        const existing = baseSteps[i];
        if (existing) {
          hydrated.push({
            ...existing,
            order: Math.max(1, Math.min(total, existing.order || i + 1)),
            actionValue: existing.actionValue ?? '',
          });
        } else {
          hydrated.push(createEmptyStep(i + 1));
        }
      }
      setSteps(hydrated);
    } else {
      setElementType('inventory');
      setLabelName(suggestedName);
      setExtraStepsInput('0');
      setSteps([createEmptyStep(1)]);
    }
    setMarkModalStepIdx(null);
  }, [isOpen, editingElement, suggestedName]);

  useEffect(() => {
    if (!isOpen || markModalStepIdx !== null) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isOpen, markModalStepIdx, onClose]);

  if (!isOpen) return null;

  const extraSteps = Math.max(0, Math.min(20, parseInt(extraStepsInput || '0', 10) || 0));
  const totalSteps = extraSteps + 1;

  const handleExtraStepsChange = (raw: string) => {
    const digitsOnly = raw.replace(/\D/g, '');
    if (digitsOnly === '') {
      setExtraStepsInput('');
      setSteps((prev) => [prev[0] ? { ...prev[0], order: 1 } : createEmptyStep(1)]);
      return;
    }

    const clamped = Math.max(0, Math.min(20, parseInt(digitsOnly, 10)));
    setExtraStepsInput(String(clamped));
    const nextTotal = clamped + 1;

    setSteps((prev) => {
      const next: EssentialElementStep[] = [];
      for (let i = 0; i < nextTotal; i += 1) {
        if (prev[i]) {
          next.push({
            ...prev[i],
            order: Math.max(1, Math.min(nextTotal, prev[i].order)),
          });
        } else {
          next.push(createEmptyStep(i + 1));
        }
      }
      return next;
    });
  };

  const updateStep = (index: number, patch: Partial<EssentialElementStep>) => {
    setSteps((prev) =>
      prev.map((step, i) => (i === index ? { ...step, ...patch } : step))
    );
  };

  const handleSaveMark = (region: RegionCapture) => {
    if (markModalStepIdx === null) return;
    updateStep(markModalStepIdx, { region });
  };

  const handleSubmit = () => {
    const finalName = labelName.trim() || suggestedName;
    const firstMarkedRegion = steps.find((s) => s.region !== null)?.region ?? null;
    const element: EssentialElement = {
      id: editingElement
        ? editingElement.id
        : `elem-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      name: finalName,
      elementType,
      extraSteps,
      steps,
      region: firstMarkedRegion,
    };
    onSave(element, Boolean(editingElement));
    onClose();
  };

  return (
    <>
      <div
        className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-[2px]"
        role="dialog"
        aria-modal="true"
        aria-labelledby="essential-modal-title"
        onClick={(e) => {
          if (e.target === e.currentTarget) onClose();
        }}
      >
        <div className="flex max-h-[90vh] w-full max-w-4xl flex-col rounded-lg border border-slate-200 bg-white shadow-xl">
          {/* Header */}
          <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4">
            <div>
              <h2 id="essential-modal-title" className="text-base font-semibold text-slate-900">
                {editingElement ? `Editar elemento — ${editingElement.name}` : 'add new element'}
              </h2>
              <p className="mt-0.5 text-xs text-slate-500">
                Defina o tipo, label, número de etapas extras (0–20), marcações e ações de cada
                passo.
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

          {/* Scrollable Body */}
          <div className="flex-1 overflow-y-auto px-6 py-5">
            {/* Core Metadata Fields in Exact Requested Order */}
            <div className="max-w-md space-y-4">
              {/* 1. tipo de elemento */}
              <div>
                <label
                  htmlFor="el-type-select"
                  className="block text-xs font-semibold text-slate-800"
                >
                  tipo de elemento
                </label>
                <select
                  id="el-type-select"
                  value={elementType}
                  onChange={(e) => setElementType(e.target.value as EssentialElementType)}
                  className="mt-1 h-9 w-full rounded-md border border-slate-300 bg-white px-3 text-sm text-slate-900 focus:border-teal-700 focus:outline-none focus:ring-2 focus:ring-teal-700/15"
                >
                  {ELEMENT_TYPES.map((type) => (
                    <option key={type} value={type}>
                      {type}
                    </option>
                  ))}
                </select>
              </div>

              {/* 2. label */}
              <div>
                <label
                  htmlFor="el-label-input"
                  className="block text-xs font-semibold text-slate-800"
                >
                  label
                </label>
                <input
                  id="el-label-input"
                  type="text"
                  value={labelName}
                  onChange={(e) => setLabelName(e.target.value)}
                  placeholder="Ex: openBp, open inv"
                  className="mt-1 h-9 w-full rounded-md border border-slate-300 bg-white px-3 text-sm text-slate-900 placeholder:text-slate-400 focus:border-teal-700 focus:outline-none focus:ring-2 focus:ring-teal-700/15"
                />
              </div>

              {/* 3. number of steps in this action (0..20) */}
              <div className="flex flex-wrap items-center gap-3">
                <label
                  htmlFor="el-extra-steps"
                  className="text-xs font-semibold text-slate-800"
                >
                  number of steps in this action
                </label>
                <input
                  id="el-extra-steps"
                  type="text"
                  inputMode="numeric"
                  value={extraStepsInput}
                  onChange={(e) => handleExtraStepsChange(e.target.value)}
                  aria-label="Número de etapas extras (0 a 20)"
                  className="h-9 w-16 rounded-md border border-slate-300 bg-white text-center font-mono text-sm font-medium tabular-nums text-slate-900 focus:border-teal-700 focus:outline-none focus:ring-2 focus:ring-teal-700/15"
                />
                <span className="font-mono text-xs tabular-nums text-slate-500">
                  (0–20 extras · {totalSteps} {totalSteps === 1 ? 'bloco' : 'blocos'})
                </span>
              </div>
            </div>

            <hr className="my-5 border-slate-200" />

            {/* Dynamic Step Boxes (1 .. totalSteps, up to 21) */}
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {steps.map((step, idx) => {
                const valueCfg = VALUE_CONFIG[step.actionType];
                return (
                  <div
                    key={step.id}
                    className="flex flex-col rounded-md border border-slate-200 bg-slate-50/70 p-3.5"
                  >
                    <div className="mb-2 flex items-center justify-between text-[11px] font-medium text-slate-500">
                      <span>{idx === 0 ? 'Etapa padrão' : `Etapa extra ${idx}`}</span>
                      <span className="font-mono tabular-nums">#{idx + 1}</span>
                    </div>

                    {/* Preview / Thumbnail Box above set mark */}
                    <div className="flex h-24 w-full items-center justify-center overflow-hidden rounded-md border border-slate-300 bg-white">
                      {step.region ? (
                        <img
                          src={step.region.thumbnailDataUrl}
                          alt={`Miniatura etapa ${idx + 1}`}
                          className="h-full w-full object-contain p-1"
                        />
                      ) : (
                        <span className="text-[11px] text-slate-400">Área não demarcada</span>
                      )}
                    </div>

                    {step.region && (
                      <div className="mt-1.5 flex items-center justify-between gap-2 font-mono text-[10px] tabular-nums text-slate-500">
                        <span className="truncate">
                          {step.region.width}×{step.region.height}px ({step.region.x},{step.region.y})
                        </span>
                        <button
                          type="button"
                          onClick={() => updateStep(idx, { region: null })}
                          title="Limpar marcação"
                          className="shrink-0 rounded p-0.5 text-slate-400 hover:bg-slate-200 hover:text-red-600"
                        >
                          <Trash2 className="h-3 w-3" />
                        </button>
                      </div>
                    )}

                    {/* set mark button */}
                    <button
                      type="button"
                      onClick={() => setMarkModalStepIdx(idx)}
                      className="mt-2.5 inline-flex h-8 w-full items-center justify-center gap-1.5 whitespace-nowrap rounded-md border border-slate-300 bg-white px-3 text-xs font-semibold text-slate-800 transition-colors hover:border-teal-700 hover:bg-teal-50/50 hover:text-teal-900"
                    >
                      <Crosshair className="h-3.5 w-3.5" />
                      set mark
                    </button>

                    {/* exe. order dropdown (1..totalSteps) */}
                    <div className="mt-3">
                      <label
                        htmlFor={`exe-order-${step.id}`}
                        className="block text-[11px] font-medium text-slate-600"
                      >
                        exe. order
                      </label>
                      <select
                        id={`exe-order-${step.id}`}
                        value={step.order}
                        onChange={(e) => updateStep(idx, { order: Number(e.target.value) })}
                        className="mt-1 h-8 w-full rounded-md border border-slate-300 bg-white px-2.5 font-mono text-xs tabular-nums text-slate-900 focus:border-teal-700 focus:outline-none"
                      >
                        {Array.from({ length: totalSteps }, (_, n) => n + 1).map((pos) => (
                          <option key={pos} value={pos}>
                            {pos}
                          </option>
                        ))}
                      </select>
                    </div>

                    {/* action type dropdown */}
                    <div className="mt-2.5">
                      <label
                        htmlFor={`action-type-${step.id}`}
                        className="block text-[11px] font-medium text-slate-600"
                      >
                        action type
                      </label>
                      <select
                        id={`action-type-${step.id}`}
                        value={step.actionType}
                        onChange={(e) =>
                          updateStep(idx, {
                            actionType: e.target.value as ElementActionType,
                            actionValue: '',
                          })
                        }
                        className="mt-1 h-8 w-full rounded-md border border-slate-300 bg-white px-2.5 text-xs text-slate-900 focus:border-teal-700 focus:outline-none"
                      >
                        {ACTION_TYPES.map((action) => (
                          <option key={action} value={action}>
                            {action}
                          </option>
                        ))}
                      </select>
                    </div>

                    {/* Conditional value box for actions that require a parameter */}
                    {valueCfg && (
                      <div className="mt-2.5">
                        <label
                          htmlFor={`action-val-${step.id}`}
                          className="block text-[11px] font-medium text-slate-600"
                        >
                          {valueCfg.label}
                        </label>
                        <input
                          id={`action-val-${step.id}`}
                          type={valueCfg.inputType}
                          value={step.actionValue}
                          onChange={(e) => updateStep(idx, { actionValue: e.target.value })}
                          placeholder={valueCfg.placeholder}
                          className="mt-1 h-8 w-full rounded-md border border-slate-300 bg-white px-2.5 text-xs text-slate-900 placeholder:text-slate-400 focus:border-teal-700 focus:outline-none"
                        />
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>

          {/* Footer: add to CB / salvar alterações */}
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
              {editingElement ? 'salvar alterações' : 'add to CB'}
            </button>
          </div>
        </div>
      </div>

      {/* Sub-modal for dragging/capturing a step mark */}
      <StepMarkModal
        isOpen={markModalStepIdx !== null}
        stepLabel={
          markModalStepIdx !== null
            ? `${labelName.trim() || suggestedName} · Etapa #${markModalStepIdx + 1}`
            : ''
        }
        existingRegion={markModalStepIdx !== null ? steps[markModalStepIdx]?.region ?? null : null}
        onClose={() => setMarkModalStepIdx(null)}
        onSave={handleSaveMark}
      />
    </>
  );
};
