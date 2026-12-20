import React from 'react';
import {
  Play,
  Square,
  SkipForward,
  WifiOff,
  LogIn,
  LogOut,
  RotateCcw,
  Trash2,
} from 'lucide-react';
import { CharacterSlot, GeneralConfigState, LogEntry, SimulationState } from '../types';
import { formatSecondsClock, getEligibleNextSlots } from '../utils/scheduler';

interface SessionMonitorTabProps {
  config: GeneralConfigState;
  simulation: SimulationState;
  logs: LogEntry[];
  forceReconnectFail: boolean;
  onToggleForceReconnectFail: (val: boolean) => void;
  onStartSimulation: () => void;
  onStopSimulation: () => void;
  onForceNextTurn: () => void;
  onSetSpeed: (speed: 1 | 60 | 3600) => void;
  onSimulateDisconnect: (slotUid: string) => void;
  onManualLogin: (slotUid: string) => void;
  onManualLogout: (slotUid: string) => void;
  onClearHistory: () => void;
  onClearLogs: () => void;
}

const CONNECTION_LABELS: Record<CharacterSlot['connectionState'], { text: string; className: string }> = {
  idle: { text: 'Inativo', className: 'text-slate-500' },
  connected: { text: 'Conectado', className: 'text-emerald-700 font-medium' },
  disconnected: { text: 'Desconectado', className: 'text-red-700 font-medium' },
  reconnecting: { text: 'Reconectando…', className: 'text-amber-700 font-medium' },
  paused: { text: 'Pausado (erro)', className: 'text-red-700 font-semibold' },
};

export const SessionMonitorTab: React.FC<SessionMonitorTabProps> = ({
  config,
  simulation,
  logs,
  forceReconnectFail,
  onToggleForceReconnectFail,
  onStartSimulation,
  onStopSimulation,
  onForceNextTurn,
  onSetSpeed,
  onSimulateDisconnect,
  onManualLogin,
  onManualLogout,
  onClearHistory,
  onClearLogs,
}) => {
  const { eligible, cooldownUids } = getEligibleNextSlots(
    config.slots,
    simulation.recentTurnSlotUids
  );

  const activeIndex = simulation.activeSlotUid
    ? config.slots.findIndex((s) => s.uid === simulation.activeSlotUid)
    : -1;
  const activeSlot = activeIndex >= 0 ? config.slots[activeIndex] : null;

  const progressPct =
    simulation.totalTurnSeconds > 0
      ? Math.min(
          100,
          Math.max(
            0,
            ((simulation.totalTurnSeconds - simulation.remainingSeconds) /
              simulation.totalTurnSeconds) *
              100
          )
        )
      : 0;

  const activeModeLabel = config.takeTurnsMaster
    ? 'take turns'
    : config.multiboxingMaster
      ? 'multiboxing login'
      : 'nenhum modo ativo';

  return (
    <div className="space-y-6">
      {/* Top Control Bar Card */}
      <div className="rounded-lg border border-slate-200 bg-white px-6 py-5 sm:px-8">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h2 className="text-base font-semibold text-slate-900">
              Monitor de Sessões e Rotação
            </h2>
            <p className="mt-0.5 text-xs text-slate-500">
              Modo configurado:{' '}
              <span className="font-medium text-slate-800">{activeModeLabel}</span>
              <span aria-hidden="true" className="mx-1.5">·</span>
              Slots cadastrados: <span className="font-mono tabular-nums">{config.slots.length}</span>
              <span aria-hidden="true" className="mx-1.5">·</span>
              Entrada:{' '}
              <span className="font-medium text-slate-800">
                {config.inputMode === 'screen_touching' ? 'screen touching' : 'mouse/keyboard'}
              </span>
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {/* Speed Segmented Control */}
            <div className="flex items-center rounded-md border border-slate-200 bg-slate-50 p-0.5">
              {([1, 60, 3600] as const).map((speed) => (
                <button
                  key={speed}
                  type="button"
                  onClick={() => onSetSpeed(speed)}
                  className={`whitespace-nowrap rounded px-2.5 py-1 font-mono text-[11px] font-medium tabular-nums transition-colors ${
                    simulation.speedMultiplier === speed
                      ? 'bg-white text-slate-900 shadow-sm'
                      : 'text-slate-500 hover:text-slate-900'
                  }`}
                >
                  {speed === 1 ? '1x' : speed === 60 ? '60x' : '3600x'}
                </button>
              ))}
            </div>

            {simulation.running && simulation.mode === 'take_turns' && (
              <button
                type="button"
                onClick={onForceNextTurn}
                className="inline-flex h-9 items-center gap-1.5 whitespace-nowrap rounded-md border border-slate-300 bg-white px-3.5 text-xs font-medium text-slate-800 transition-colors hover:bg-slate-50"
              >
                <SkipForward className="h-3.5 w-3.5" />
                Avançar turno
              </button>
            )}

            {simulation.running ? (
              <button
                type="button"
                onClick={onStopSimulation}
                className="inline-flex h-9 items-center gap-1.5 whitespace-nowrap rounded-md bg-slate-900 px-4 text-xs font-semibold text-white transition-colors hover:bg-slate-800"
              >
                <Square className="h-3.5 w-3.5" />
                Parar
              </button>
            ) : (
              <button
                type="button"
                onClick={onStartSimulation}
                disabled={config.slots.length === 0 || (!config.takeTurnsMaster && !config.multiboxingMaster)}
                className="inline-flex h-9 items-center gap-1.5 whitespace-nowrap rounded-md bg-teal-700 px-4 text-xs font-semibold text-white transition-colors hover:bg-teal-800 disabled:cursor-not-allowed disabled:opacity-45"
              >
                <Play className="h-3.5 w-3.5" />
                Iniciar simulação
              </button>
            )}
          </div>
        </div>

        {/* Active Turn Banner when take turns is active */}
        {config.takeTurnsMaster && (
          <div className="mt-5 border-t border-slate-200 pt-5">
            <div className="grid grid-cols-1 gap-6 sm:grid-cols-3">
              <div>
                <div className="text-xs text-slate-500">Slot em execução</div>
                <div className="mt-1 text-lg font-semibold text-slate-900">
                  {activeSlot ? `personagem ${activeIndex + 1}` : 'Aguardando início'}
                </div>
                <div className="text-xs text-slate-500">
                  {activeSlot
                    ? `${activeSlot.characterName || 'Sem nome'} · ${activeSlot.linkedViewportTitle || 'Sem viewport'}`
                    : `${eligible.length} elegíveis para sorteio`}
                </div>
              </div>

              <div>
                <div className="text-xs text-slate-500">Tempo restante do turno</div>
                <div className="mt-1 font-mono text-2xl font-semibold tabular-nums text-slate-900">
                  {formatSecondsClock(simulation.remainingSeconds)}
                </div>
                <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-slate-100">
                  <div
                    className="h-full bg-teal-700 transition-transform duration-200"
                    style={{ width: `${progressPct}%` }}
                  />
                </div>
              </div>

              <div>
                <div className="text-xs text-slate-500">Turnos concluídos · Cooldown ativo</div>
                <div className="mt-1 font-mono text-2xl font-semibold tabular-nums text-slate-900">
                  {simulation.completedTurns}
                </div>
                <div className="text-xs text-slate-500">
                  {cooldownUids.length === 0
                    ? 'Nenhum slot em cooldown'
                    : `Em cooldown: ${cooldownUids
                        .map((uid) => {
                          const idx = config.slots.findIndex((s) => s.uid === uid);
                          return idx >= 0 ? `#${idx + 1}` : '';
                        })
                        .filter(Boolean)
                        .join(', ')}`}
                </div>
              </div>
            </div>
          </div>
        )}

        {/* Multiboxing Shuffled 10-50 Actions Cycle Banner */}
        {config.multiboxingMaster && (
          <div className="mt-5 border-t border-slate-200 pt-5">
            <div className="grid grid-cols-1 gap-6 sm:grid-cols-3">
              <div>
                <div className="text-xs text-slate-500">Ciclo aleatório atual</div>
                <div className="mt-1 font-mono text-2xl font-semibold tabular-nums text-slate-900">
                  #{simulation.cycleNumber || 0}
                </div>
                <div className="text-xs text-slate-500">
                  Lotes de 10 a 50 ações por slot sem repetição no ciclo
                </div>
              </div>

              <div>
                <div className="text-xs text-slate-500">Slot da vez · Progresso do lote</div>
                <div className="mt-1 text-lg font-semibold text-slate-900">
                  {activeSlot ? `personagem ${activeIndex + 1}` : 'Aguardando início'}
                </div>
                <div className="mt-1 flex items-center gap-2">
                  <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-slate-100">
                    <div
                      className="h-full bg-teal-700 transition-transform duration-150"
                      style={{
                        width: `${
                          simulation.currentBatchTarget > 0
                            ? Math.min(
                                100,
                                (simulation.currentBatchDone / simulation.currentBatchTarget) * 100
                              )
                            : 0
                        }%`,
                      }}
                    />
                  </div>
                  <span className="font-mono text-xs tabular-nums text-slate-700">
                    {simulation.currentBatchDone}/{simulation.currentBatchTarget || 0}
                  </span>
                </div>
              </div>

              <div>
                <div className="text-xs text-slate-500">Fila restante neste ciclo</div>
                <div className="mt-1 font-mono text-sm font-medium tabular-nums text-slate-900">
                  {simulation.cycleQueueUids.length === 0
                    ? simulation.running
                      ? 'Reiniciando novo sorteio…'
                      : '—'
                    : simulation.cycleQueueUids
                        .map((uid) => {
                          const i = config.slots.findIndex((s) => s.uid === uid);
                          return i >= 0 ? `#${i + 1}` : '';
                        })
                        .filter(Boolean)
                        .join(' → ')}
                </div>
                <div className="mt-1 text-xs text-slate-500">
                  Concluídos:{' '}
                  {simulation.cycleCompletedUids.length === 0
                    ? 'nenhum'
                    : simulation.cycleCompletedUids
                        .map((uid) => {
                          const i = config.slots.findIndex((s) => s.uid === uid);
                          return i >= 0 ? `#${i + 1}` : '';
                        })
                        .filter(Boolean)
                        .join(', ')}
                </div>
              </div>
            </div>
          </div>
        )}

        {/* Reconnect Test Option & Reference Regions */}
        <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-4 text-xs text-slate-600">
          <label className="inline-flex cursor-pointer items-center gap-2">
            <input
              type="checkbox"
              checked={forceReconnectFail}
              onChange={(e) => onToggleForceReconnectFail(e.target.checked)}
              className="h-4 w-4 rounded border-slate-300 accent-amber-600"
            />
            <span>
              Forçar falha nas tentativas de reconexão (simula 3 falhas seguidas + alarme contínuo)
            </span>
          </label>
          <div className="flex flex-wrap items-center gap-4 text-slate-500">
            {(() => {
              const loginEl = config.essentialElements.find(
                (el) => el.id === config.loginElementId
              );
              const logoutEl = config.essentialElements.find(
                (el) => el.id === config.logoutElementId
              );
              const loginReg =
                loginEl?.region ?? loginEl?.steps?.find((s) => s.region !== null)?.region ?? config.loginRegion;
              const logoutReg =
                logoutEl?.region ?? logoutEl?.steps?.find((s) => s.region !== null)?.region ?? config.logoutRegion;
              return (
                <>
                  <span>
                    Login ref:{' '}
                    <strong className="font-medium text-slate-800">
                      {loginEl
                        ? `${loginEl.name}${loginReg ? ` (${loginReg.avgHex})` : ''}`
                        : loginReg
                          ? `${loginReg.avgHex}`
                          : 'não definida'}
                    </strong>
                  </span>
                  <span>
                    Logout ref:{' '}
                    <strong className="font-medium text-slate-800">
                      {logoutEl
                        ? `${logoutEl.name}${logoutReg ? ` (${logoutReg.avgHex})` : ''}`
                        : logoutReg
                          ? `${logoutReg.avgHex}`
                          : 'não definida'}
                    </strong>
                  </span>
                </>
              );
            })()}
            <span>
              Reconexão:{' '}
              <strong className="font-semibold text-slate-800">
                {config.reconnectMaster ? 'Ativada' : 'Desativada'}
              </strong>
            </span>
          </div>
        </div>
      </div>

      {/* Slots Grid */}
      <div className="rounded-lg border border-slate-200 bg-white px-6 py-5 sm:px-8">
        <div className="flex items-baseline justify-between gap-2 pb-4">
          <h3 className="text-sm font-semibold text-slate-900">
            Estado dos Viewports ({config.slots.length}/5)
          </h3>
          <span className="text-xs text-slate-500">
            {config.multiboxingMaster
              ? 'Grade simultânea — login e logout manuais'
              : 'Rotação sequencial por turno'}
          </span>
        </div>

        {config.slots.length === 0 ? (
          <div className="rounded-md bg-slate-50 px-4 py-10 text-center text-xs text-slate-500">
            Adicione slots na aba <strong className="font-semibold text-slate-700">General Configs</strong> para
            simular reconexão, turnos ou multiboxing.
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5">
            {config.slots.map((slot, index) => {
              const slotNum = index + 1;
              const isActiveSlot = simulation.activeSlotUid === slot.uid && simulation.running;
              const isActiveTurn = simulation.activeSlotUid === slot.uid && simulation.mode === 'take_turns';
              const isActiveBatch = simulation.activeSlotUid === slot.uid && simulation.mode === 'multiboxing';
              const isCooldown = cooldownUids.includes(slot.uid) && config.takeTurnsMaster;
              const connInfo = CONNECTION_LABELS[slot.connectionState];

              return (
                <div
                  key={slot.uid}
                  className={`flex flex-col justify-between rounded-md border p-3.5 ${
                    isActiveSlot
                      ? 'border-teal-700 bg-teal-50/30'
                      : 'border-slate-200 bg-white'
                  }`}
                >
                  <div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-sm font-semibold text-slate-900">
                        personagem {slotNum}
                      </span>
                      <span className={`text-[11px] ${connInfo.className}`}>
                        {connInfo.text}
                      </span>
                    </div>
                    <div className="mt-1 truncate text-xs text-slate-600">
                      {slot.characterName.trim() || 'Sem nome'}
                    </div>
                    <div className="truncate text-[11px] text-slate-400">
                      {slot.linkedViewportTitle || 'Sem viewport vinculado'}
                    </div>

                    <div className="mt-2.5 space-y-1 text-[11px] text-slate-500">
                      <div>
                        reconnect:{' '}
                        <span className={slot.reconnectEnabled ? 'text-slate-900 font-medium' : 'text-slate-400'}>
                          {slot.reconnectEnabled ? 'marcado' : 'desmarcado'}
                        </span>
                      </div>
                      {isActiveBatch && (
                        <div className="font-mono tabular-nums font-medium text-teal-800">
                          lote: {simulation.currentBatchDone}/{simulation.currentBatchTarget} ações
                        </div>
                      )}
                      {config.takeTurnsMaster && (
                        <div>
                          fila:{' '}
                          <span
                            className={
                              isActiveTurn
                                ? 'font-medium text-teal-800'
                                : isCooldown
                                  ? 'font-medium text-amber-700'
                                  : slot.takeTurnsEnabled
                                    ? 'text-emerald-700'
                                    : 'text-slate-400'
                            }
                          >
                            {isActiveTurn
                              ? 'em execução'
                              : isCooldown
                                ? 'cooldown (2 turnos)'
                                : slot.takeTurnsEnabled
                                  ? 'elegível'
                                  : 'fora do sorteio'}
                          </span>
                        </div>
                      )}
                      {slot.reconnectAttempts > 0 && (
                        <div className="font-mono tabular-nums text-amber-700">
                          tentativas: {slot.reconnectAttempts}/3
                        </div>
                      )}
                    </div>
                  </div>

                  <div className="mt-3 flex flex-wrap gap-1.5 border-t border-slate-100 pt-3">
                    {config.multiboxingMaster && (
                      slot.connectionState === 'connected' ? (
                        <button
                          type="button"
                          onClick={() => onManualLogout(slot.uid)}
                          className="inline-flex flex-1 items-center justify-center gap-1 whitespace-nowrap rounded border border-slate-300 bg-white px-2 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-50"
                        >
                          <LogOut className="h-3 w-3" />
                          Logout
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => onManualLogin(slot.uid)}
                          className="inline-flex flex-1 items-center justify-center gap-1 whitespace-nowrap rounded bg-teal-700 px-2 py-1 text-[11px] font-medium text-white hover:bg-teal-800"
                        >
                          <LogIn className="h-3 w-3" />
                          Login
                        </button>
                      )
                    )}

                    <button
                      type="button"
                      onClick={() => onSimulateDisconnect(slot.uid)}
                      disabled={slot.connectionState === 'reconnecting'}
                      className="inline-flex flex-1 items-center justify-center gap-1 whitespace-nowrap rounded border border-slate-300 bg-white px-2 py-1 text-[11px] font-medium text-slate-700 hover:border-amber-400 hover:bg-amber-50 hover:text-amber-800 disabled:opacity-45"
                    >
                      <WifiOff className="h-3 w-3" />
                      Simular queda
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Bottom Split: 24h Drawn History + Event Log */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <div className="rounded-lg border border-slate-200 bg-white lg:col-span-5">
          <div className="flex items-center justify-between border-b border-slate-200 px-5 py-3.5">
            <h3 className="text-sm font-semibold text-slate-900">
              Durações Sorteadas (janela 24h)
            </h3>
            <button
              type="button"
              onClick={onClearHistory}
              disabled={simulation.drawnHistory.length === 0}
              className="inline-flex items-center gap-1 text-xs font-medium text-slate-500 hover:text-slate-900 disabled:opacity-40"
            >
              <RotateCcw className="h-3 w-3" />
              Limpar
            </button>
          </div>
          <div className="max-h-72 overflow-y-auto">
            {simulation.drawnHistory.length === 0 ? (
              <p className="px-5 py-8 text-center text-xs text-slate-400">
                Nenhum turno sorteado ainda. Ative <strong className="font-medium text-slate-600">take turns</strong> com
                3+ slots e inicie a simulação.
              </p>
            ) : (
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 text-slate-500">
                  <tr>
                    <th className="px-5 py-2 font-medium">Slot</th>
                    <th className="px-5 py-2 font-medium">Duração sorteada</th>
                    <th className="px-5 py-2 text-right font-medium">Minutos</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {simulation.drawnHistory.slice().reverse().map((rec) => (
                    <tr key={rec.id} className="hover:bg-slate-50/70">
                      <td className="px-5 py-2.5 text-slate-700">personagem {rec.slotNumber}</td>
                      <td className="px-5 py-2.5 font-mono font-medium tabular-nums text-slate-900">
                        {rec.label}
                      </td>
                      <td className="px-5 py-2.5 text-right font-mono tabular-nums text-slate-500">
                        {rec.minutes} min
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        </div>

        <div className="rounded-lg border border-slate-200 bg-white lg:col-span-7">
          <div className="flex items-center justify-between border-b border-slate-200 px-5 py-3.5">
            <h3 className="text-sm font-semibold text-slate-900">Registro de Eventos</h3>
            <button
              type="button"
              onClick={onClearLogs}
              disabled={logs.length === 0}
              className="inline-flex items-center gap-1 text-xs font-medium text-slate-500 hover:text-slate-900 disabled:opacity-40"
            >
              <Trash2 className="h-3 w-3" />
              Limpar
            </button>
          </div>
          <div className="max-h-72 overflow-y-auto divide-y divide-slate-100">
            {logs.length === 0 ? (
              <p className="px-5 py-8 text-center text-xs text-slate-400">
                As ações do agendador e tentativas de reconexão aparecerão aqui.
              </p>
            ) : (
              logs.map((entry) => (
                <div
                  key={entry.id}
                  className="flex items-baseline gap-3 px-5 py-2.5 text-xs hover:bg-slate-50/70"
                >
                  <span className="shrink-0 font-mono tabular-nums text-slate-400">
                    {entry.time}
                  </span>
                  <span
                    className={`w-16 shrink-0 font-medium ${
                      entry.level === 'error'
                        ? 'text-red-700'
                        : entry.level === 'warning'
                          ? 'text-amber-700'
                          : entry.level === 'success'
                            ? 'text-emerald-700'
                            : 'text-slate-600'
                    }`}
                  >
                    {entry.source}
                  </span>
                  <span className="text-slate-700">{entry.message}</span>
                </div>
              ))
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
