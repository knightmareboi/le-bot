import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Monitor, X, CheckCircle2, AlertCircle, Maximize2, RefreshCw, Search } from 'lucide-react';
import { CharacterSlot, VirtualViewport } from '../types';
import {
  fetchSystemExecutables,
  focusSystemProcess,
  RunningProcess,
} from '../services/processBridge';

interface SelectClientModalProps {
  isOpen: boolean;
  slot: CharacterSlot | null;
  slotNumber: number;
  viewports: VirtualViewport[];
  linkedViewportIds: string[];
  onClose: () => void;
  onUpdateViewportLabel: (viewportId: string, newLabel: string) => void;
  onBind: (slotUid: string, viewport: VirtualViewport) => void;
}

type ModalPhase = 'list' | 'verifying' | 'matched' | 'mismatch';

export const SelectClientModal: React.FC<SelectClientModalProps> = ({
  isOpen,
  slot,
  slotNumber,
  viewports,
  linkedViewportIds,
  onClose,
  onUpdateViewportLabel,
  onBind,
}) => {
  const [phase, setPhase] = useState<ModalPhase>('list');
  const [searchQuery, setSearchQuery] = useState('');
  const [loadingProcesses, setLoadingProcesses] = useState(false);
  const [processError, setProcessError] = useState<string | null>(null);
  const [systemProcesses, setSystemProcesses] = useState<RunningProcess[] | null>(null);
  const [selectedPid, setSelectedPid] = useState<number | null>(null);
  const [onlyWithWindow, setOnlyWithWindow] = useState(false);

  // Explicit sandbox mode only when running inside a browser without window.desktopBridge
  const [showSandbox, setShowSandbox] = useState(false);
  const [selectedViewportId, setSelectedViewportId] = useState<string | null>(null);
  const [editingLabel, setEditingLabel] = useState<string>('');

  const loadProcesses = useCallback(async () => {
    setLoadingProcesses(true);
    setProcessError(null);
    try {
      const list = await fetchSystemExecutables();
      setSystemProcesses(list);
      if (list !== null) {
        setShowSandbox(false);
        setSelectedPid((prev) =>
          prev !== null && list.some((p) => p.pid === prev) ? prev : list[0]?.pid ?? null
        );
      }
    } catch (err) {
      setProcessError(
        err instanceof Error ? err.message : 'Não foi possível consultar os processos do sistema.'
      );
      setSystemProcesses([]);
    } finally {
      setLoadingProcesses(false);
    }
  }, []);

  useEffect(() => {
    if (isOpen && slot) {
      setPhase('list');
      setSearchQuery('');
      setShowSandbox(false);
      setSelectedViewportId(slot.linkedViewportId ?? viewports[0]?.id ?? null);
      const initialVp = viewports.find((v) => v.id === (slot.linkedViewportId ?? viewports[0]?.id));
      setEditingLabel(initialVp?.displayLabel ?? '');
      void loadProcesses();
    }
  }, [isOpen, slot, viewports, loadProcesses]);

  useEffect(() => {
    if (!isOpen) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [isOpen, onClose]);

  const filteredProcesses = useMemo(() => {
    if (!systemProcesses) return [];
    const q = searchQuery.trim().toLowerCase();
    return systemProcesses.filter((p) => {
      if (onlyWithWindow && !p.windowTitle) return false;
      if (!q) return true;
      return (
        p.executable.toLowerCase().includes(q) ||
        p.windowTitle.toLowerCase().includes(q) ||
        String(p.pid).includes(q)
      );
    });
  }, [systemProcesses, searchQuery, onlyWithWindow]);

  if (!isOpen || !slot) return null;

  const isDesktopMode = systemProcesses !== null;
  const selectedProcess =
    systemProcesses?.find((p) => p.pid === selectedPid) ?? null;
  const selectedViewport =
    viewports.find((v) => v.id === selectedViewportId) ?? null;

  const handleSelectViewportRow = (vp: VirtualViewport) => {
    setSelectedViewportId(vp.id);
    setEditingLabel(vp.displayLabel);
    setPhase('list');
  };

  const handleConfirmSelect = async () => {
    if (isDesktopMode && selectedProcess) {
      setPhase('verifying');
      await focusSystemProcess(selectedProcess.pid).catch(() => false);
      onBind(slot.uid, {
        id: `pid-${selectedProcess.pid}`,
        windowTitle: selectedProcess.windowTitle
          ? `${selectedProcess.windowTitle} (${selectedProcess.executable})`
          : selectedProcess.executable,
        displayLabel: selectedProcess.executable,
        resolution: `PID ${selectedProcess.pid}`,
        themeColor: '#0f766e',
      });
      setPhase('matched');
      window.setTimeout(() => {
        onClose();
      }, 350);
      return;
    }

    if (!showSandbox || !selectedViewport) return;

    const effectiveLabel = editingLabel.trim();
    if (effectiveLabel !== selectedViewport.displayLabel) {
      onUpdateViewportLabel(selectedViewport.id, effectiveLabel);
    }

    setPhase('verifying');
    window.setTimeout(() => {
      const typed = slot.characterName.trim().toLowerCase();
      const target = effectiveLabel.toLowerCase();
      if (typed.length > 0 && typed === target) {
        setPhase('matched');
        window.setTimeout(() => {
          onBind(slot.uid, { ...selectedViewport, displayLabel: effectiveLabel });
          onClose();
        }, 550);
      } else {
        setPhase('mismatch');
      }
    }, 650);
  };

  const canConfirm =
    phase === 'list' &&
    ((isDesktopMode && selectedProcess !== null) ||
      (!isDesktopMode && showSandbox && selectedViewport !== null));

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="select-client-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-2xl rounded-lg border border-slate-200 bg-white shadow-xl">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4">
          <div>
            <h2 id="select-client-title" className="text-base font-semibold text-slate-900">
              Selecionar Aplicativo em Execução — personagem {slotNumber}
            </h2>
            <p className="mt-0.5 text-xs text-slate-500">
              {isDesktopMode
                ? 'Executáveis obtidos diretamente do Gerenciador de Tarefas via ponte desktop.'
                : 'Aguardando ponte desktop nativa para listar executáveis do Gerenciador de Tarefas do Windows.'}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar janela"
            className="rounded-md p-1.5 text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-900"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Body */}
        <div className="px-6 py-5">
          {phase === 'list' ? (
            isDesktopMode ? (
              <>
                <div className="mb-3 flex flex-wrap items-center gap-2">
                  <div className="relative flex-1">
                    <Search className="pointer-events-none absolute left-2.5 top-2.5 h-3.5 w-3.5 text-slate-400" />
                    <input
                      type="text"
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      placeholder="Filtrar por executável, título da janela ou PID…"
                      className="h-8 w-full rounded-md border border-slate-300 bg-white pl-8 pr-3 text-xs text-slate-900 placeholder:text-slate-400 focus:border-teal-700 focus:outline-none"
                    />
                  </div>
                  <label className="inline-flex h-8 cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-md border border-slate-300 bg-white px-2.5 text-xs text-slate-700 hover:bg-slate-50">
                    <input
                      type="checkbox"
                      checked={onlyWithWindow}
                      onChange={(e) => setOnlyWithWindow(e.target.checked)}
                      className="h-3.5 w-3.5 accent-teal-700"
                    />
                    Com janela
                  </label>
                  <button
                    type="button"
                    onClick={() => void loadProcesses()}
                    disabled={loadingProcesses}
                    className="inline-flex h-8 items-center gap-1.5 whitespace-nowrap rounded-md border border-slate-300 bg-white px-3 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
                  >
                    <RefreshCw className={`h-3.5 w-3.5 ${loadingProcesses ? 'animate-spin' : ''}`} />
                    Atualizar
                  </button>
                </div>

                {processError && (
                  <p className="mb-3 text-xs font-medium text-red-700">{processError}</p>
                )}

                <div className="max-h-72 overflow-y-auto divide-y divide-slate-200 rounded-md border border-slate-200">
                  {filteredProcesses.length === 0 ? (
                    <div className="px-4 py-8 text-center text-xs text-slate-500">
                      {loadingProcesses
                        ? 'Consultando processos em execução…'
                        : searchQuery.trim() || onlyWithWindow
                        ? 'Nenhum executável encontrado para este filtro.'
                        : 'Nenhum processo retornado pelo sistema operacional. Clique em Atualizar para tentar novamente.'}
                    </div>
                  ) : (
                    filteredProcesses.map((proc) => {
                      const isSelected = proc.pid === selectedPid;
                      const procId = `pid-${proc.pid}`;
                      const alreadyUsed =
                        linkedViewportIds.includes(procId) && slot.linkedViewportId !== procId;
                      return (
                        <button
                          key={proc.pid}
                          type="button"
                          onClick={() => setSelectedPid(proc.pid)}
                          className={`flex w-full items-center justify-between gap-4 px-4 py-2.5 text-left transition-colors ${
                            isSelected ? 'bg-teal-50/70' : 'bg-white hover:bg-slate-50'
                          }`}
                        >
                          <div className="min-w-0">
                            <div className="truncate text-sm font-medium text-slate-900">
                              {proc.executable}
                            </div>
                            <div className="flex items-center gap-2 text-xs text-slate-500">
                              <span className="truncate">
                                {proc.windowTitle || 'Processo em segundo plano'}
                              </span>
                              <span aria-hidden="true">·</span>
                              <span className="font-mono tabular-nums">PID {proc.pid}</span>
                              {typeof proc.memoryMb === 'number' && (
                                <>
                                  <span aria-hidden="true">·</span>
                                  <span className="font-mono tabular-nums">
                                    {proc.memoryMb.toFixed(0)} MB
                                  </span>
                                </>
                              )}
                            </div>
                          </div>
                          <div className="shrink-0 text-xs">
                            {alreadyUsed ? (
                              <span className="text-amber-700">Em outro slot</span>
                            ) : isSelected ? (
                              <span className="font-medium text-teal-800">Selecionado</span>
                            ) : (
                              <span className="text-slate-400">Disponível</span>
                            )}
                          </div>
                        </button>
                      );
                    })
                  )}
                </div>
              </>
            ) : !showSandbox ? (
              <div className="space-y-4">
                <div className="rounded-md border border-slate-200 bg-slate-50 px-5 py-6 text-center">
                  <p className="text-sm font-medium text-slate-900">
                    Ponte nativa do dispositivo não conectada neste preview
                  </p>
                  <p className="mx-auto mt-1.5 max-w-md text-xs leading-relaxed text-slate-600">
                    A listagem real de processos/aplicativos está conectada via{' '}
                    <span className="font-mono text-slate-800">
                      window.desktopBridge.listRunningProcesses()
                    </span>
                    . Ao compilar o app como <strong>.exe</strong> (Windows via Tauri/Electron) ou{' '}
                    <strong>.apk</strong> (Android via Capacitor), esta lista exibe diretamente os
                    aplicativos ativos do dispositivo.
                  </p>

                  <div className="mt-4 flex flex-wrap items-center justify-center gap-2">
                    <button
                      type="button"
                      onClick={() => void loadProcesses()}
                      disabled={loadingProcesses}
                      className="inline-flex h-8 items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 text-xs font-medium text-slate-700 hover:bg-slate-100"
                    >
                      <RefreshCw
                        className={`h-3.5 w-3.5 ${loadingProcesses ? 'animate-spin' : ''}`}
                      />
                      Verificar ponte nativa
                    </button>
                    <button
                      type="button"
                      onClick={() => setShowSandbox(true)}
                      className="inline-flex h-8 items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 text-xs font-medium text-slate-700 hover:bg-slate-100"
                    >
                      Usar viewports de teste
                    </button>
                  </div>
                </div>
              </div>
            ) : (
              <>
                <div className="mb-3 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600">
                  <span>
                    Nome esperado em <strong className="font-semibold text-slate-900">character</strong>:{' '}
                    <span className="font-mono font-medium text-teal-800">
                      {slot.characterName.trim() || '(vazio)'}
                    </span>
                  </span>
                  <button
                    type="button"
                    onClick={() => setShowSandbox(false)}
                    className="text-xs font-medium text-slate-500 underline-offset-2 hover:text-slate-900 hover:underline"
                  >
                    Voltar ao modo desktop
                  </button>
                </div>

                <div className="divide-y divide-slate-200 rounded-md border border-slate-200">
                  {viewports.map((vp) => {
                    const isSelected = vp.id === selectedViewportId;
                    const alreadyUsedByOther =
                      linkedViewportIds.includes(vp.id) && slot.linkedViewportId !== vp.id;
                    return (
                      <button
                        key={vp.id}
                        type="button"
                        onClick={() => handleSelectViewportRow(vp)}
                        className={`flex w-full items-center justify-between gap-4 px-4 py-3 text-left transition-colors ${
                          isSelected
                            ? 'bg-teal-50/70 text-slate-900'
                            : 'bg-white text-slate-700 hover:bg-slate-50'
                        }`}
                      >
                        <div className="flex min-w-0 items-center gap-3">
                          <span
                            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md text-white"
                            style={{ backgroundColor: vp.themeColor }}
                          >
                            <Monitor className="h-4 w-4" />
                          </span>
                          <div className="min-w-0">
                            <div className="truncate text-sm font-medium text-slate-900">
                              {vp.windowTitle}
                            </div>
                            <div className="flex items-center gap-2 text-xs text-slate-500">
                              <span className="font-mono tabular-nums">{vp.resolution}</span>
                              <span aria-hidden="true">·</span>
                              <span>
                                Botão central:{' '}
                                <span className="font-medium text-slate-700">{vp.displayLabel}</span>
                              </span>
                            </div>
                          </div>
                        </div>
                        <div className="shrink-0 text-xs">
                          {slot.linkedViewportId === vp.id ? (
                            <span className="font-medium text-teal-700">Vinculado aqui</span>
                          ) : alreadyUsedByOther ? (
                            <span className="text-amber-700">Em outro slot</span>
                          ) : isSelected ? (
                            <span className="font-medium text-slate-900">Selecionado</span>
                          ) : (
                            <span className="text-slate-400">Disponível</span>
                          )}
                        </div>
                      </button>
                    );
                  })}
                </div>

                {selectedViewport && (
                  <div className="mt-4 flex flex-col gap-2 border-t border-slate-200 pt-4 sm:flex-row sm:items-end sm:justify-between">
                    <div className="flex-1">
                      <label
                        htmlFor="vp-label-edit"
                        className="block text-xs font-medium text-slate-700"
                      >
                        Rótulo exibido no botão central do viewport de teste
                      </label>
                      <input
                        id="vp-label-edit"
                        type="text"
                        value={editingLabel}
                        onChange={(e) => setEditingLabel(e.target.value)}
                        placeholder="Ex: Alpha"
                        className="mt-1 w-full rounded-md border border-slate-300 bg-white px-3 py-1.5 text-sm text-slate-900 focus:border-teal-700 focus:outline-none focus:ring-2 focus:ring-teal-700/15"
                      />
                    </div>
                    {slot.characterName.trim() && (
                      <button
                        type="button"
                        onClick={() => setEditingLabel(slot.characterName.trim())}
                        className="shrink-0 whitespace-nowrap rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50"
                      >
                        Igualar ao character
                      </button>
                    )}
                  </div>
                )}
              </>
            )
          ) : (
            <div className="flex flex-col items-center justify-center rounded-md border border-slate-200 bg-slate-50 px-6 py-10 text-center">
              <div className="mb-3 flex items-center gap-2 text-xs font-medium text-slate-600">
                <Maximize2 className="h-3.5 w-3.5" />
                <span>
                  {phase === 'verifying'
                    ? isDesktopMode
                      ? `Vinculando ${selectedProcess?.executable} (PID ${selectedProcess?.pid})…`
                      : `Expandindo ${selectedViewport?.windowTitle} e lendo rótulo central…`
                    : phase === 'matched'
                      ? 'Vínculo confirmado'
                      : 'Falha na comparação entre character e viewport'}
                </span>
              </div>

              {phase === 'matched' && (
                <div className="mt-2 flex items-center gap-1.5 text-sm font-medium text-emerald-700">
                  <CheckCircle2 className="h-4 w-4" />
                  <span>
                    {isDesktopMode
                      ? `Executável vinculado: ${selectedProcess?.executable}`
                      : `Correspondência exata: “${slot.characterName.trim()}”`}
                  </span>
                </div>
              )}

              {phase === 'mismatch' && (
                <div className="mt-4 space-y-2">
                  <div className="flex items-center justify-center gap-1.5 text-sm font-medium text-red-700">
                    <AlertCircle className="h-4 w-4" />
                    <span>
                      Esperado “{slot.characterName.trim() || '(vazio)'}”, mas o viewport exibe “
                      {editingLabel.trim() || '(vazio)'}”.
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => setPhase('list')}
                    className="rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                  >
                    Voltar e ajustar
                  </button>
                </div>
              )}
            </div>
          )}
        </div>

        {/* Footer — Select button in bottom-right corner */}
        <div className="flex items-center justify-end gap-2 border-t border-slate-200 px-6 py-3.5">
          <button
            type="button"
            onClick={onClose}
            className="whitespace-nowrap rounded-md px-4 py-2 text-xs font-medium text-slate-600 transition-colors hover:bg-slate-100 hover:text-slate-900"
          >
            Cancelar
          </button>
          <button
            type="button"
            onClick={() => void handleConfirmSelect()}
            disabled={!canConfirm}
            className="whitespace-nowrap rounded-md bg-teal-700 px-5 py-2 text-xs font-semibold text-white transition-colors hover:bg-teal-800 disabled:cursor-not-allowed disabled:opacity-50"
          >
            Select
          </button>
        </div>
      </div>
    </div>
  );
};
