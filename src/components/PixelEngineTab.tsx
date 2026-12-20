import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Play,
  Square,
  Plus,
  Trash2,
  Crosshair,
  Upload,
  CheckCircle2,
  AlertTriangle,
} from 'lucide-react';
import { PixelRuleStep } from '../types';

type ScenePreset = 'workflow_ui' | 'color_grid' | 'custom_image';

interface PixelEngineTabProps {
  onTriggerAlarm: (reason: string) => void;
}

const CANVAS_W = 640;
const CANVAS_H = 380;

const DEFAULT_STEPS: PixelRuleStep[] = [
  {
    id: 'step-1',
    name: 'Validar botão Iniciar (verde)',
    action: 'verify_color',
    x: 132,
    y: 120,
    radius: 22,
    expectedHex: '#0f766e',
    tolerance: 12,
    delayMs: 550,
    fallbackLabel: 'inicio',
    labelTag: 'inicio',
  },
  {
    id: 'step-2',
    name: 'Clicar região de processamento',
    action: 'click_target',
    x: 320,
    y: 190,
    radius: 26,
    expectedHex: '#1d4ed8',
    tolerance: 14,
    delayMs: 650,
    fallbackLabel: 'inicio',
    labelTag: 'acao',
  },
  {
    id: 'step-3',
    name: 'Confirmar indicador concluído',
    action: 'wait_change',
    x: 508,
    y: 256,
    radius: 22,
    expectedHex: '#15803d',
    tolerance: 12,
    delayMs: 600,
    fallbackLabel: 'acao',
    labelTag: 'confirmar',
  },
];

function rgbToHex(r: number, g: number, b: number): string {
  return (
    '#' +
    [r, g, b].map((c) => Math.max(0, Math.min(255, c)).toString(16).padStart(2, '0')).join('')
  );
}

function hexToRgb(hex: string): { r: number; g: number; b: number } {
  const clean = hex.replace('#', '');
  if (clean.length !== 6) return { r: 0, g: 0, b: 0 };
  return {
    r: parseInt(clean.slice(0, 2), 16) || 0,
    g: parseInt(clean.slice(2, 4), 16) || 0,
    b: parseInt(clean.slice(4, 6), 16) || 0,
  };
}

function colorDistancePct(a: { r: number; g: number; b: number }, b: { r: number; g: number; b: number }): number {
  const dr = a.r - b.r;
  const dg = a.g - b.g;
  const db = a.b - b.b;
  const dist = Math.sqrt(dr * dr + dg * dg + db * db);
  const maxDist = Math.sqrt(255 * 255 * 3);
  return (dist / maxDist) * 100;
}

export const PixelEngineTab: React.FC<PixelEngineTabProps> = ({ onTriggerAlarm }) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [scene, setScene] = useState<ScenePreset>('workflow_ui');
  const [customImg, setCustomImg] = useState<HTMLImageElement | null>(null);
  const [steps, setSteps] = useState<PixelRuleStep[]>(DEFAULT_STEPS);
  const [selectedStepId, setSelectedStepId] = useState<string | null>(DEFAULT_STEPS[0].id);
  const [pickingMode, setPickingMode] = useState(false);

  const [hoveredPixel, setHoveredPixel] = useState<{ x: number; y: number; hex: string; rgb: string } | null>(
    null
  );

  const [running, setRunning] = useState(false);
  const [activeStepIdx, setActiveStepIdx] = useState<number>(-1);
  const [consecutiveFailures, setConsecutiveFailures] = useState(0);
  const [simulateError, setSimulateError] = useState(false);
  const [pointer, setPointer] = useState<{ x: number; y: number; visible: boolean }>({
    x: 80,
    y: 80,
    visible: false,
  });
  const [runnerLog, setRunnerLog] = useState<Array<{ id: string; text: string; ok: boolean }>>([]);

  const drawScene = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) return;

    ctx.clearRect(0, 0, CANVAS_W, CANVAS_H);

    if (scene === 'custom_image' && customImg) {
      ctx.fillStyle = '#0f172a';
      ctx.fillRect(0, 0, CANVAS_W, CANVAS_H);
      const scale = Math.min(CANVAS_W / customImg.width, CANVAS_H / customImg.height);
      const w = customImg.width * scale;
      const h = customImg.height * scale;
      ctx.drawImage(customImg, (CANVAS_W - w) / 2, (CANVAS_H - h) / 2, w, h);
    } else if (scene === 'color_grid') {
      ctx.fillStyle = '#f8fafc';
      ctx.fillRect(0, 0, CANVAS_W, CANVAS_H);
      const swatches = [
        '#0f766e', '#1d4ed8', '#15803d', '#b45309',
        '#be123c', '#334155', '#0284c7', '#4338ca',
        '#059669', '#d97706', '#dc2626', '#475569',
      ];
      const cols = 4;
      const pad = 28;
      const cellW = (CANVAS_W - pad * (cols + 1)) / cols;
      const cellH = 88;
      swatches.forEach((hex, idx) => {
        const col = idx % cols;
        const row = Math.floor(idx / cols);
        const x = pad + col * (cellW + pad);
        const y = 32 + row * (cellH + 26);
        ctx.fillStyle = hex;
        ctx.fillRect(x, y, cellW, cellH);
        ctx.fillStyle = '#ffffff';
        ctx.font = '500 12px "JetBrains Mono", monospace';
        ctx.fillText(hex, x + 10, y + cellH - 12);
      });
    } else {
      // Built-in multipurpose UI workflow canvas
      ctx.fillStyle = '#f1f5f9';
      ctx.fillRect(0, 0, CANVAS_W, CANVAS_H);

      // Subtle grid lines
      ctx.strokeStyle = '#e2e8f0';
      ctx.lineWidth = 1;
      for (let gx = 40; gx < CANVAS_W; gx += 40) {
        ctx.beginPath();
        ctx.moveTo(gx, 0);
        ctx.lineTo(gx, CANVAS_H);
        ctx.stroke();
      }
      for (let gy = 40; gy < CANVAS_H; gy += 40) {
        ctx.beginPath();
        ctx.moveTo(0, gy);
        ctx.lineTo(CANVAS_W, gy);
        ctx.stroke();
      }

      // Panel 1: Start Node
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(48, 60, 168, 120);
      ctx.strokeStyle = '#cbd5e1';
      ctx.strokeRect(48, 60, 168, 120);
      ctx.fillStyle = '#0f766e';
      ctx.fillRect(68, 96, 128, 48);
      ctx.fillStyle = '#ffffff';
      ctx.font = '600 13px "Plus Jakarta Sans", sans-serif';
      ctx.fillText('INICIAR', 107, 125);
      ctx.fillStyle = '#64748b';
      ctx.font = '500 11px "JetBrains Mono", monospace';
      ctx.fillText('label: inicio', 68, 164);

      // Connector 1 -> 2
      ctx.strokeStyle = '#64748b';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(216, 120);
      ctx.lineTo(236, 190);
      ctx.stroke();

      // Panel 2: Process Action Node
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(236, 130, 168, 120);
      ctx.strokeStyle = '#cbd5e1';
      ctx.lineWidth = 1;
      ctx.strokeRect(236, 130, 168, 120);
      ctx.fillStyle = simulateError ? '#b91c1c' : '#1d4ed8';
      ctx.fillRect(256, 166, 128, 48);
      ctx.fillStyle = '#ffffff';
      ctx.font = '600 13px "Plus Jakarta Sans", sans-serif';
      ctx.fillText(simulateError ? 'FALHA' : 'PROCESSAR', simulateError ? 299 : 279, 195);
      ctx.fillStyle = '#64748b';
      ctx.font = '500 11px "JetBrains Mono", monospace';
      ctx.fillText('label: acao', 256, 234);

      // Connector 2 -> 3
      ctx.strokeStyle = '#64748b';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(404, 190);
      ctx.lineTo(424, 256);
      ctx.stroke();

      // Panel 3: Confirm Node
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(424, 196, 168, 120);
      ctx.strokeStyle = '#cbd5e1';
      ctx.lineWidth = 1;
      ctx.strokeRect(424, 196, 168, 120);
      ctx.fillStyle = '#15803d';
      ctx.fillRect(444, 232, 128, 48);
      ctx.fillStyle = '#ffffff';
      ctx.font = '600 13px "Plus Jakarta Sans", sans-serif';
      ctx.fillText('CONFIRMAR', 468, 261);
      ctx.fillStyle = '#64748b';
      ctx.font = '500 11px "JetBrains Mono", monospace';
      ctx.fillText('label: confirmar', 444, 300);

      // Footer label inside canvas
      ctx.fillStyle = '#475569';
      ctx.font = '500 11px "JetBrains Mono", monospace';
      ctx.fillText('CANVAS LOCAL 640x380 · LEITURA PURA DE PIXELS RGB', 20, 360);
    }

    // Draw step overlay markers (only after reading clean scene? We keep overlays light & inspectable)
  }, [scene, customImg, simulateError]);

  useEffect(() => {
    drawScene();
  }, [drawScene]);

  const readCanvasPixel = (x: number, y: number): { r: number; g: number; b: number; hex: string } => {
    const canvas = canvasRef.current;
    if (!canvas) return { r: 0, g: 0, b: 0, hex: '#000000' };
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) return { r: 0, g: 0, b: 0, hex: '#000000' };
    const safeX = Math.max(0, Math.min(CANVAS_W - 1, Math.round(x)));
    const safeY = Math.max(0, Math.min(CANVAS_H - 1, Math.round(y)));
    const data = ctx.getImageData(safeX, safeY, 1, 1).data;
    return {
      r: data[0],
      g: data[1],
      b: data[2],
      hex: rgbToHex(data[0], data[1], data[2]),
    };
  };

  const getRelativeCanvasCoords = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (!canvas) return { x: 0, y: 0 };
    const rect = canvas.getBoundingClientRect();
    const scaleX = CANVAS_W / rect.width;
    const scaleY = CANVAS_H / rect.height;
    return {
      x: Math.round((e.clientX - rect.left) * scaleX),
      y: Math.round((e.clientY - rect.top) * scaleY),
    };
  };

  const handleCanvasMove = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const { x, y } = getRelativeCanvasCoords(e);
    const px = readCanvasPixel(x, y);
    setHoveredPixel({ x, y, hex: px.hex, rgb: `${px.r}, ${px.g}, ${px.b}` });
  };

  const handleCanvasClick = (e: React.MouseEvent<HTMLCanvasElement>) => {
    if (!pickingMode || !selectedStepId) return;
    const { x, y } = getRelativeCanvasCoords(e);
    const px = readCanvasPixel(x, y);
    setSteps((prev) =>
      prev.map((step) =>
        step.id === selectedStepId ? { ...step, x, y, expectedHex: px.hex } : step
      )
    );
    setPickingMode(false);
  };

  const handleUploadImage = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      setCustomImg(img);
      setScene('custom_image');
      URL.revokeObjectURL(url);
    };
    img.src = url;
  };

  // Execution loop inside browser canvas
  useEffect(() => {
    if (!running || steps.length === 0) return;

    const currentIdx = activeStepIdx >= 0 && activeStepIdx < steps.length ? activeStepIdx : 0;
    const step = steps[currentIdx];

    // Pick a slight natural offset inside the configured target radius
    const angle = Math.random() * Math.PI * 2;
    const dist = Math.random() * Math.min(8, step.radius * 0.5);
    const targetX = Math.max(0, Math.min(CANVAS_W - 1, Math.round(step.x + Math.cos(angle) * dist)));
    const targetY = Math.max(0, Math.min(CANVAS_H - 1, Math.round(step.y + Math.sin(angle) * dist)));

    setPointer({ x: targetX, y: targetY, visible: true });

    const jitterDelay = Math.max(250, Math.round(step.delayMs + (Math.random() - 0.5) * 180));
    const timer = window.setTimeout(() => {
      const actual = readCanvasPixel(targetX, targetY);
      const expected = hexToRgb(step.expectedHex);
      const diffPct = colorDistancePct(actual, expected);
      const matched = diffPct <= step.tolerance;

      if (matched) {
        setConsecutiveFailures(0);
        setRunnerLog((prev) => [
          {
            id: `${Date.now()}-${Math.random()}`,
            text: `Passo ${currentIdx + 1} (${step.name}): confirmado ${actual.hex} em (${targetX}, ${targetY}) — diferença ${diffPct.toFixed(1)}%`,
            ok: true,
          },
          ...prev.slice(0, 14),
        ]);
        const nextIdx = (currentIdx + 1) % steps.length;
        setActiveStepIdx(nextIdx);
      } else {
        const nextFailCount = consecutiveFailures + 1;
        setConsecutiveFailures(nextFailCount);
        setRunnerLog((prev) => [
          {
            id: `${Date.now()}-${Math.random()}`,
            text: `Falha ${nextFailCount}/5 no passo ${currentIdx + 1}: lido ${actual.hex}, esperado ${step.expectedHex} (${diffPct.toFixed(1)}%)`,
            ok: false,
          },
          ...prev.slice(0, 14),
        ]);

        if (nextFailCount >= 5) {
          setRunning(false);
          setPointer((p) => ({ ...p, visible: false }));
          const fallbackIdx = steps.findIndex((s) => s.labelTag === step.fallbackLabel);
          setActiveStepIdx(fallbackIdx >= 0 ? fallbackIdx : 0);
          onTriggerAlarm(
            `5 falhas consecutivas na leitura de pixel do passo "${step.name}". Fluxo pausado e redirecionado para label "${step.fallbackLabel}".`
          );
        }
      }
    }, jitterDelay);

    return () => window.clearTimeout(timer);
  }, [running, activeStepIdx, steps, consecutiveFailures, onTriggerAlarm]);

  const handleStartRunner = () => {
    setConsecutiveFailures(0);
    setActiveStepIdx(0);
    setRunnerLog([]);
    setRunning(true);
  };

  const handleStopRunner = () => {
    setRunning(false);
    setPointer((p) => ({ ...p, visible: false }));
  };

  const handleAddStep = () => {
    const newStep: PixelRuleStep = {
      id: `step-${Date.now()}`,
      name: `Novo passo ${steps.length + 1}`,
      action: 'verify_color',
      x: 320,
      y: 190,
      radius: 20,
      expectedHex: '#1d4ed8',
      tolerance: 12,
      delayMs: 600,
      fallbackLabel: 'inicio',
      labelTag: `passo_${steps.length + 1}`,
    };
    setSteps((prev) => [...prev, newStep]);
    setSelectedStepId(newStep.id);
  };

  const handleRemoveStep = (id: string) => {
    setSteps((prev) => {
      const next = prev.filter((s) => s.id !== id);
      if (selectedStepId === id) {
        setSelectedStepId(next[0]?.id ?? null);
      }
      return next;
    });
  };

  const selectedStep = steps.find((s) => s.id === selectedStepId) ?? null;

  return (
    <div className="space-y-6">
      <div className="rounded-lg border border-slate-200 bg-white px-6 py-5 sm:px-8">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h2 className="text-base font-semibold text-slate-900">
              Motor Pixel-Based (Canvas Local)
            </h2>
            <p className="mt-0.5 text-xs text-slate-500">
              Inspeção pura de pixels RGB sobre o quadro local — conectado à ponte nativa quando
              compilado em .exe ou .apk.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {/* Scene Switcher */}
            <div className="flex items-center rounded-md border border-slate-200 bg-slate-50 p-0.5">
              <button
                type="button"
                onClick={() => setScene('workflow_ui')}
                className={`whitespace-nowrap rounded px-2.5 py-1 text-xs font-medium transition-colors ${
                  scene === 'workflow_ui'
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Fluxo UI
              </button>
              <button
                type="button"
                onClick={() => setScene('color_grid')}
                className={`whitespace-nowrap rounded px-2.5 py-1 text-xs font-medium transition-colors ${
                  scene === 'color_grid'
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Grade RGB
              </button>
            </div>

            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="inline-flex h-8 items-center gap-1.5 whitespace-nowrap rounded-md border border-slate-300 bg-white px-3 text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              <Upload className="h-3.5 w-3.5" />
              Carregar imagem
            </button>
            <input
              ref={fileInputRef}
              type="file"
              accept="image/*"
              className="hidden"
              onChange={handleUploadImage}
            />

            {running ? (
              <button
                type="button"
                onClick={handleStopRunner}
                className="inline-flex h-8 items-center gap-1.5 whitespace-nowrap rounded-md bg-slate-900 px-3.5 text-xs font-semibold text-white hover:bg-slate-800"
              >
                <Square className="h-3 w-3" />
                Parar fluxo
              </button>
            ) : (
              <button
                type="button"
                onClick={handleStartRunner}
                disabled={steps.length === 0}
                className="inline-flex h-8 items-center gap-1.5 whitespace-nowrap rounded-md bg-teal-700 px-3.5 text-xs font-semibold text-white hover:bg-teal-800 disabled:opacity-45"
              >
                <Play className="h-3 w-3" />
                Executar fluxo
              </button>
            )}
          </div>
        </div>

        {/* Main 2-column split: Canvas + Step Editor */}
        <div className="mt-5 grid grid-cols-1 gap-6 lg:grid-cols-12">
          {/* Canvas Column */}
          <div className="lg:col-span-7">
            <div className="relative overflow-hidden rounded-md border border-slate-300 bg-slate-100">
              <canvas
                ref={canvasRef}
                width={CANVAS_W}
                height={CANVAS_H}
                onMouseMove={handleCanvasMove}
                onMouseLeave={() => setHoveredPixel(null)}
                onClick={handleCanvasClick}
                className={`block h-auto w-full ${
                  pickingMode ? 'cursor-crosshair' : 'cursor-default'
                }`}
              />

              {/* Overlay Step Target Boxes */}
              {steps.map((step, idx) => {
                const isSelected = step.id === selectedStepId;
                const isRunningStep = running && idx === activeStepIdx;
                return (
                  <div
                    key={step.id}
                    className={`pointer-events-none absolute -translate-x-1/2 -translate-y-1/2 rounded border transition-colors ${
                      isRunningStep
                        ? 'border-2 border-amber-500 bg-amber-400/20'
                        : isSelected
                          ? 'border-2 border-teal-600 bg-teal-400/10'
                          : 'border border-slate-700/60 bg-white/10'
                    }`}
                    style={{
                      left: `${(step.x / CANVAS_W) * 100}%`,
                      top: `${(step.y / CANVAS_H) * 100}%`,
                      width: `${((step.radius * 2) / CANVAS_W) * 100}%`,
                      height: `${((step.radius * 2) / CANVAS_H) * 100}%`,
                    }}
                  >
                    <span className="absolute -top-5 left-0 font-mono text-[10px] font-semibold text-slate-900 bg-white/90 px-1 rounded">
                      #{idx + 1}
                    </span>
                  </div>
                );
              })}

              {/* Simulated Pointer */}
              {pointer.visible && (
                <div
                  className="pointer-events-none absolute -translate-x-1/2 -translate-y-1/2 h-4 w-4 rounded-full border-2 border-white bg-slate-900 shadow-md transition-transform duration-300"
                  style={{
                    left: `${(pointer.x / CANVAS_W) * 100}%`,
                    top: `${(pointer.y / CANVAS_H) * 100}%`,
                  }}
                />
              )}
            </div>

            {/* Canvas Inspector Bar */}
            <div className="mt-3 flex flex-wrap items-center justify-between gap-3 text-xs text-slate-600">
              <div className="flex items-center gap-3 font-mono tabular-nums">
                {hoveredPixel ? (
                  <>
                    <span>
                      x:{hoveredPixel.x} y:{hoveredPixel.y}
                    </span>
                    <span className="inline-flex items-center gap-1.5">
                      <span
                        className="inline-block h-3 w-3 rounded-sm border border-slate-300"
                        style={{ backgroundColor: hoveredPixel.hex }}
                      />
                      {hoveredPixel.hex}
                    </span>
                    <span className="text-slate-400">rgb({hoveredPixel.rgb})</span>
                  </>
                ) : (
                  <span className="font-sans text-slate-400">
                    Passe o mouse sobre o canvas para inspecionar RGB/HEX.
                  </span>
                )}
              </div>

              <label className="inline-flex cursor-pointer items-center gap-2 font-sans">
                <input
                  type="checkbox"
                  checked={simulateError}
                  onChange={(e) => setSimulateError(e.target.checked)}
                  className="h-3.5 w-3.5 rounded accent-red-600"
                />
                <span>Simular mudança de cor / falha (passo 2)</span>
              </label>
            </div>
          </div>

          {/* Rules Editor Column */}
          <div className="flex flex-col lg:col-span-5">
            <div className="flex items-center justify-between pb-2.5">
              <span className="text-xs font-semibold text-slate-800">
                Sequência de Ações ({steps.length})
              </span>
              <button
                type="button"
                onClick={handleAddStep}
                className="inline-flex items-center gap-1 rounded border border-slate-300 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50"
              >
                <Plus className="h-3 w-3" />
                Adicionar passo
              </button>
            </div>

            <div className="divide-y divide-slate-200 rounded-md border border-slate-200">
              {steps.map((step, idx) => {
                const isSelected = step.id === selectedStepId;
                return (
                  <div
                    key={step.id}
                    onClick={() => setSelectedStepId(step.id)}
                    className={`flex cursor-pointer items-center justify-between gap-2 px-3 py-2.5 text-xs transition-colors ${
                      isSelected ? 'bg-teal-50/60' : 'bg-white hover:bg-slate-50'
                    }`}
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2">
                        <span className="font-mono text-[11px] font-semibold text-slate-500">
                          {idx + 1}.
                        </span>
                        <span className="truncate font-medium text-slate-900">{step.name}</span>
                      </div>
                      <div className="mt-0.5 flex items-center gap-2 font-mono text-[11px] tabular-nums text-slate-500">
                        <span
                          className="inline-block h-2.5 w-2.5 rounded-sm border border-slate-300"
                          style={{ backgroundColor: step.expectedHex }}
                        />
                        <span>{step.expectedHex}</span>
                        <span>({step.x}, {step.y})</span>
                        <span>tol {step.tolerance}%</span>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        handleRemoveStep(step.id);
                      }}
                      className="rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-red-600"
                      aria-label="Remover passo"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                );
              })}
            </div>

            {selectedStep && (
              <div className="mt-4 space-y-3 border-t border-slate-200 pt-4 text-xs">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-semibold text-slate-900">Editar passo selecionado</span>
                  <button
                    type="button"
                    onClick={() => setPickingMode((p) => !p)}
                    className={`inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1 text-xs font-medium transition-colors ${
                      pickingMode
                        ? 'border-teal-700 bg-teal-700 text-white'
                        : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    <Crosshair className="h-3.5 w-3.5" />
                    {pickingMode ? 'Clique no canvas…' : 'Capturar pixel'}
                  </button>
                </div>

                <div>
                  <label className="block text-slate-600">Descrição</label>
                  <input
                    type="text"
                    value={selectedStep.name}
                    onChange={(e) =>
                      setSteps((prev) =>
                        prev.map((s) =>
                          s.id === selectedStep.id ? { ...s, name: e.target.value } : s
                        )
                      )
                    }
                    className="mt-1 w-full rounded border border-slate-300 px-2.5 py-1.5 text-xs text-slate-900 focus:border-teal-700 focus:outline-none"
                  />
                </div>

                <div className="grid grid-cols-3 gap-2">
                  <div>
                    <label className="block text-slate-600">Cor HEX</label>
                    <input
                      type="text"
                      value={selectedStep.expectedHex}
                      onChange={(e) =>
                        setSteps((prev) =>
                          prev.map((s) =>
                            s.id === selectedStep.id ? { ...s, expectedHex: e.target.value } : s
                          )
                        )
                      }
                      className="mt-1 w-full rounded border border-slate-300 px-2 py-1.5 font-mono text-xs text-slate-900"
                    />
                  </div>
                  <div>
                    <label className="block text-slate-600">Tolerância (%)</label>
                    <input
                      type="number"
                      min={1}
                      max={60}
                      value={selectedStep.tolerance}
                      onChange={(e) =>
                        setSteps((prev) =>
                          prev.map((s) =>
                            s.id === selectedStep.id
                              ? { ...s, tolerance: Number(e.target.value) || 1 }
                              : s
                          )
                        )
                      }
                      className="mt-1 w-full rounded border border-slate-300 px-2 py-1.5 font-mono tabular-nums text-xs text-slate-900"
                    />
                  </div>
                  <div>
                    <label className="block text-slate-600">Label erro</label>
                    <input
                      type="text"
                      value={selectedStep.fallbackLabel}
                      onChange={(e) =>
                        setSteps((prev) =>
                          prev.map((s) =>
                            s.id === selectedStep.id
                              ? { ...s, fallbackLabel: e.target.value }
                              : s
                          )
                        )
                      }
                      className="mt-1 w-full rounded border border-slate-300 px-2 py-1.5 font-mono text-xs text-slate-900"
                    />
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Execution Log */}
      <div className="rounded-lg border border-slate-200 bg-white">
        <div className="flex items-center justify-between border-b border-slate-200 px-6 py-3.5">
          <h3 className="text-sm font-semibold text-slate-900">
            Confirmação de Leitura e Recuperação
          </h3>
          <span className="font-mono text-xs tabular-nums text-slate-500">
            Falhas consecutivas: {consecutiveFailures}/5
          </span>
        </div>
        <div className="max-h-48 overflow-y-auto divide-y divide-slate-100">
          {runnerLog.length === 0 ? (
            <p className="px-6 py-6 text-center text-xs text-slate-400">
              Clique em <strong className="font-medium text-slate-600">Executar fluxo</strong> para
              validar a leitura de pixels passo a passo no canvas.
            </p>
          ) : (
            runnerLog.map((item) => (
              <div
                key={item.id}
                className="flex items-center gap-2.5 px-6 py-2 text-xs text-slate-700"
              >
                {item.ok ? (
                  <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-emerald-600" />
                ) : (
                  <AlertTriangle className="h-3.5 w-3.5 shrink-0 text-amber-600" />
                )}
                <span className="font-mono text-[11px]">{item.text}</span>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
};
