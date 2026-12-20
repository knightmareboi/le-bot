import React, { useCallback, useEffect, useRef, useState } from 'react';
import { X, Check, RotateCcw, Upload, Monitor, Square, AlertCircle } from 'lucide-react';
import { RegionCapture } from '../types';
import { captureDesktopRegionNative } from '../services/processBridge';
import {
  SelectionRect,
  drawSelectionOverlay,
  extractRegionFromSource,
  formatCaptureError,
  requestDesktopDisplayStream,
  stopMediaStream,
} from '../utils/screenCapture';

interface StepMarkModalProps {
  isOpen: boolean;
  stepLabel: string;
  titlePrefix?: string;
  description?: string;
  existingRegion: RegionCapture | null;
  onClose: () => void;
  onSave: (region: RegionCapture) => void;
}

const DEFAULT_W = 680;
const DEFAULT_H = 380;

export const StepMarkModal: React.FC<StepMarkModalProps> = ({
  isOpen,
  stepLabel,
  titlePrefix = 'set mark',
  description = 'Clique em "Capturar tela ao vivo" para ler a tela em tempo real e arraste sobre a área desejada — ao soltar o mouse o recorte é salvo automaticamente.',
  existingRegion,
  onClose,
  onSave,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const fileRef = useRef<HTMLInputElement | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const rafRef = useRef<number | null>(null);
  const rectRef = useRef<SelectionRect | null>(null);
  const isDraggingRef = useRef(false);
  const startPtRef = useRef<{ x: number; y: number } | null>(null);

  const [customImg, setCustomImg] = useState<HTMLImageElement | null>(null);
  const [isLive, setIsLive] = useState(false);
  const [isRequesting, setIsRequesting] = useState(false);
  const [captureError, setCaptureError] = useState<string | null>(null);
  const [videoDims, setVideoDims] = useState<{ width: number; height: number }>({
    width: DEFAULT_W,
    height: DEFAULT_H,
  });
  const [rect, setRect] = useState<SelectionRect | null>(null);

  const updateRect = useCallback((next: SelectionRect | null) => {
    rectRef.current = next;
    setRect(next);
  }, []);

  const stopLiveCapture = useCallback(() => {
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    stopMediaStream(streamRef.current);
    streamRef.current = null;
    if (videoRef.current) {
      videoRef.current.pause();
      videoRef.current.srcObject = null;
    }
    setIsLive(false);
    isDraggingRef.current = false;
    startPtRef.current = null;
  }, []);

  useEffect(() => {
    if (isOpen) {
      setCustomImg(null);
      setCaptureError(null);
      setVideoDims({ width: DEFAULT_W, height: DEFAULT_H });
      isDraggingRef.current = false;
      startPtRef.current = null;
      if (
        existingRegion &&
        existingRegion.canvasWidth === DEFAULT_W &&
        existingRegion.canvasHeight === DEFAULT_H
      ) {
        updateRect({
          x: existingRegion.x,
          y: existingRegion.y,
          width: existingRegion.width,
          height: existingRegion.height,
        });
      } else {
        updateRect(null);
      }
    } else {
      stopLiveCapture();
    }
    return () => {
      stopLiveCapture();
    };
  }, [isOpen, existingRegion, stopLiveCapture, updateRect]);

  useEffect(() => {
    if (!isOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        stopLiveCapture();
        onClose();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isOpen, onClose, stopLiveCapture]);

  const drawFallbackScene = useCallback(
    (ctx: CanvasRenderingContext2D) => {
      ctx.clearRect(0, 0, DEFAULT_W, DEFAULT_H);

      if (customImg) {
        ctx.fillStyle = '#0f172a';
        ctx.fillRect(0, 0, DEFAULT_W, DEFAULT_H);
        const scale = Math.min(DEFAULT_W / customImg.width, DEFAULT_H / customImg.height);
        const w = customImg.width * scale;
        const h = customImg.height * scale;
        ctx.drawImage(customImg, (DEFAULT_W - w) / 2, (DEFAULT_H - h) / 2, w, h);
        return;
      }

      // Multipurpose neutral UI canvas for offline/sandbox marking
      ctx.fillStyle = '#e2e8f0';
      ctx.fillRect(0, 0, DEFAULT_W, DEFAULT_H);

      ctx.fillStyle = '#0f172a';
      ctx.fillRect(0, 0, 140, DEFAULT_H);
      ctx.fillStyle = '#1e293b';
      ctx.fillRect(16, 20, 108, 32);
      ctx.fillStyle = '#0f766e';
      ctx.fillRect(16, 68, 108, 22);
      ctx.fillStyle = '#1d4ed8';
      ctx.fillRect(16, 98, 108, 22);
      ctx.fillStyle = '#e2e8f0';
      ctx.font = '600 10px "JetBrains Mono", monospace';
      ctx.fillText('BAR A', 24, 83);
      ctx.fillText('BAR B', 24, 113);

      ctx.fillStyle = '#ffffff';
      ctx.fillRect(156, 16, 336, 260);
      ctx.strokeStyle = '#cbd5e1';
      ctx.lineWidth = 1;
      ctx.strokeRect(156, 16, 336, 260);

      ctx.strokeStyle = '#f1f5f9';
      for (let gx = 196; gx < 492; gx += 40) {
        ctx.beginPath();
        ctx.moveTo(gx, 16);
        ctx.lineTo(gx, 276);
        ctx.stroke();
      }
      for (let gy = 56; gy < 276; gy += 40) {
        ctx.beginPath();
        ctx.moveTo(156, gy);
        ctx.lineTo(492, gy);
        ctx.stroke();
      }
      ctx.fillStyle = '#475569';
      ctx.font = '600 11px "JetBrains Mono", monospace';
      ctx.fillText('CANVAS DE TESTE (OPCIONAL)', 174, 42);
      ctx.fillStyle = '#64748b';
      ctx.font = '500 11px "Plus Jakarta Sans", sans-serif';
      ctx.fillText('Use "Capturar tela ao vivo" acima para ler o desktop real.', 174, 66);

      ctx.fillStyle = '#ffffff';
      ctx.fillRect(508, 16, 156, 260);
      ctx.strokeStyle = '#cbd5e1';
      ctx.strokeRect(508, 16, 156, 260);

      const tabColors = ['#0f766e', '#b45309', '#334155', '#1d4ed8'];
      tabColors.forEach((c, idx) => {
        ctx.fillStyle = c;
        ctx.fillRect(516 + idx * 36, 24, 30, 24);
      });

      for (let r = 0; r < 5; r += 1) {
        for (let col = 0; col < 4; col += 1) {
          ctx.fillStyle = (r + col) % 3 === 0 ? '#cbd5e1' : '#f1f5f9';
          ctx.fillRect(518 + col * 35, 60 + r * 40, 28, 32);
          ctx.strokeStyle = '#e2e8f0';
          ctx.strokeRect(518 + col * 35, 60 + r * 40, 28, 32);
        }
      }

      ctx.fillStyle = '#ffffff';
      ctx.fillRect(156, 290, 508, 74);
      ctx.strokeStyle = '#cbd5e1';
      ctx.strokeRect(156, 290, 508, 74);
      ctx.fillStyle = '#64748b';
      ctx.font = '500 11px "JetBrains Mono", monospace';
      ctx.fillText('PAINEL INFERIOR / LOG / HOTKEYS', 172, 316);
      for (let i = 0; i < 8; i += 1) {
        ctx.fillStyle = '#f1f5f9';
        ctx.fillRect(172 + i * 58, 328, 50, 24);
        ctx.strokeStyle = '#cbd5e1';
        ctx.strokeRect(172 + i * 58, 328, 50, 24);
      }
    },
    [customImg]
  );

  // Live rendering loop using requestAnimationFrame when screen capture is active
  useEffect(() => {
    if (!isOpen || !isLive) return;
    const canvas = canvasRef.current;
    const video = videoRef.current;
    if (!canvas || !video) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const renderFrame = () => {
      if (video.readyState >= 2 && video.videoWidth > 0 && video.videoHeight > 0) {
        if (canvas.width !== video.videoWidth || canvas.height !== video.videoHeight) {
          canvas.width = video.videoWidth;
          canvas.height = video.videoHeight;
          setVideoDims({ width: video.videoWidth, height: video.videoHeight });
        }
        ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
        if (rectRef.current && rectRef.current.width > 0 && rectRef.current.height > 0) {
          drawSelectionOverlay(
            ctx,
            canvas.width,
            canvas.height,
            rectRef.current,
            '#14b8a6',
            '#0f766e',
            true
          );
        }
      }
      rafRef.current = requestAnimationFrame(renderFrame);
    };

    rafRef.current = requestAnimationFrame(renderFrame);
    return () => {
      if (rafRef.current !== null) {
        cancelAnimationFrame(rafRef.current);
        rafRef.current = null;
      }
    };
  }, [isOpen, isLive]);

  // Static rendering for fallback canvas / custom uploaded image
  useEffect(() => {
    if (!isOpen || isLive) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) return;

    if (canvas.width !== DEFAULT_W || canvas.height !== DEFAULT_H) {
      canvas.width = DEFAULT_W;
      canvas.height = DEFAULT_H;
    }

    drawFallbackScene(ctx);

    if (rect && rect.width > 0 && rect.height > 0) {
      drawSelectionOverlay(ctx, DEFAULT_W, DEFAULT_H, rect, '#14b8a6', '#0f766e', false);
    }
  }, [isOpen, isLive, drawFallbackScene, rect]);

  if (!isOpen) return null;

  const handleStartLiveCapture = async () => {
    setCaptureError(null);

    // Prefer native desktop wrapper overlay when available (Electron/Tauri/WebView2)
    if (typeof window !== 'undefined' && typeof window.desktopBridge?.captureScreenRegion === 'function') {
      setIsRequesting(true);
      try {
        const nativeRegion = await captureDesktopRegionNative();
        if (nativeRegion) {
          onSave(nativeRegion);
          onClose();
        }
      } catch (err) {
        setCaptureError(formatCaptureError(err));
      } finally {
        setIsRequesting(false);
      }
      return;
    }

    stopLiveCapture();
    setIsRequesting(true);
    try {
      const stream = await requestDesktopDisplayStream();
      const video = videoRef.current;
      if (!video) {
        stopMediaStream(stream);
        setIsRequesting(false);
        return;
      }

      streamRef.current = stream;
      const [videoTrack] = stream.getVideoTracks();
      if (videoTrack) {
        videoTrack.onended = () => {
          stopLiveCapture();
        };
      }

      video.srcObject = stream;
      await video.play();

      const vw = video.videoWidth || DEFAULT_W;
      const vh = video.videoHeight || DEFAULT_H;
      setVideoDims({ width: vw, height: vh });
      setCustomImg(null);
      updateRect(null);
      setIsLive(true);
    } catch (err) {
      stopLiveCapture();
      setCaptureError(formatCaptureError(err));
    } finally {
      setIsRequesting(false);
    }
  };

  const getPt = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (!canvas) return { x: 0, y: 0 };
    const bounds = canvas.getBoundingClientRect();
    const w = canvas.width;
    const h = canvas.height;
    return {
      x: Math.round(Math.max(0, Math.min(w, ((e.clientX - bounds.left) / bounds.width) * w))),
      y: Math.round(Math.max(0, Math.min(h, ((e.clientY - bounds.top) / bounds.height) * h))),
    };
  };

  const handleMouseDown = (e: React.MouseEvent<HTMLCanvasElement>) => {
    if (e.button !== 0) return;
    const pt = getPt(e);
    startPtRef.current = pt;
    isDraggingRef.current = true;
    updateRect({ x: pt.x, y: pt.y, width: 0, height: 0 });
  };

  const handleMouseMove = (e: React.MouseEvent<HTMLCanvasElement>) => {
    if (!isDraggingRef.current || !startPtRef.current) return;
    const pt = getPt(e);
    const start = startPtRef.current;
    updateRect({
      x: Math.min(start.x, pt.x),
      y: Math.min(start.y, pt.y),
      width: Math.abs(pt.x - start.x),
      height: Math.abs(pt.y - start.y),
    });
  };

  const handleMouseUp = () => {
    if (!isDraggingRef.current) return;
    isDraggingRef.current = false;
    startPtRef.current = null;

    // Auto-capture, crop, save, stop stream and close immediately on release during live capture
    if (isLive && rectRef.current && rectRef.current.width >= 6 && rectRef.current.height >= 6) {
      const video = videoRef.current;
      if (video && video.videoWidth > 0 && video.videoHeight > 0) {
        const captured = extractRegionFromSource(
          video,
          video.videoWidth,
          video.videoHeight,
          rectRef.current
        );
        if (captured) {
          stopLiveCapture();
          onSave(captured);
          onClose();
        }
      }
    }
  };

  const handleUploadImage = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    stopLiveCapture();
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      setCustomImg(img);
      updateRect(null);
      URL.revokeObjectURL(url);
    };
    img.src = url;
  };

  const handleConfirm = () => {
    if (!rect || rect.width < 6 || rect.height < 6) return;

    if (isLive) {
      const video = videoRef.current;
      if (!video || video.videoWidth <= 0 || video.videoHeight <= 0) return;
      const captured = extractRegionFromSource(video, video.videoWidth, video.videoHeight, rect);
      if (!captured) return;
      stopLiveCapture();
      onSave(captured);
      onClose();
      return;
    }

    const cleanCanvas = document.createElement('canvas');
    cleanCanvas.width = DEFAULT_W;
    cleanCanvas.height = DEFAULT_H;
    const cleanCtx = cleanCanvas.getContext('2d', { willReadFrequently: true });
    if (!cleanCtx) return;
    drawFallbackScene(cleanCtx);

    const captured = extractRegionFromSource(cleanCanvas, DEFAULT_W, DEFAULT_H, rect);
    if (!captured) return;
    onSave(captured);
    onClose();
  };

  const handleClose = () => {
    stopLiveCapture();
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-[60] flex items-center justify-center bg-slate-900/55 p-4 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
      onClick={(e) => {
        if (e.target === e.currentTarget) handleClose();
      }}
    >
      <video ref={videoRef} muted playsInline autoPlay className="hidden" />

      <div className="w-full max-w-4xl rounded-lg border border-slate-200 bg-white shadow-2xl">
        <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4">
          <div>
            <h3 className="text-base font-semibold text-slate-900">
              {titlePrefix} — {stepLabel}
            </h3>
            <p className="mt-0.5 text-xs text-slate-500">{description}</p>
          </div>
          <button
            type="button"
            onClick={handleClose}
            aria-label="Fechar"
            className="rounded-md p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-900"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="px-6 py-4">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2 text-xs">
            <div className="flex flex-wrap items-center gap-2">
              {!isLive ? (
                <button
                  type="button"
                  onClick={handleStartLiveCapture}
                  disabled={isRequesting}
                  className="inline-flex h-8 items-center gap-1.5 whitespace-nowrap shrink-0 rounded-md bg-teal-700 px-3 text-xs font-semibold text-white transition-colors hover:bg-teal-800 disabled:opacity-50"
                >
                  <Monitor className="h-3.5 w-3.5" />
                  {isRequesting ? 'Solicitando tela…' : 'Capturar tela ao vivo'}
                </button>
              ) : (
                <button
                  type="button"
                  onClick={stopLiveCapture}
                  className="inline-flex h-8 items-center gap-1.5 whitespace-nowrap shrink-0 rounded-md bg-rose-700 px-3 text-xs font-semibold text-white transition-colors hover:bg-rose-800"
                >
                  <Square className="h-3 w-3 fill-current" />
                  Parar captura
                </button>
              )}

              <button
                type="button"
                onClick={() => fileRef.current?.click()}
                className="inline-flex h-8 items-center gap-1 whitespace-nowrap shrink-0 rounded-md border border-slate-300 bg-white px-2.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
              >
                <Upload className="h-3 w-3" />
                Imagem própria
              </button>
              <input
                ref={fileRef}
                type="file"
                accept="image/*"
                className="hidden"
                onChange={handleUploadImage}
              />

              {rect && !isLive && (
                <button
                  type="button"
                  onClick={() => updateRect(null)}
                  className="inline-flex h-8 items-center gap-1 whitespace-nowrap shrink-0 rounded-md border border-slate-300 bg-white px-2.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                >
                  <RotateCcw className="h-3 w-3" />
                  Limpar
                </button>
              )}
            </div>

            <span className="font-mono tabular-nums text-slate-600">
              {isLive
                ? `AO VIVO ${videoDims.width}×${videoDims.height} · arraste e solte para salvar`
                : rect && rect.width >= 6 && rect.height >= 6
                  ? `Área: x=${rect.x} y=${rect.y} · ${rect.width}×${rect.height}px`
                  : 'Pronto para capturar'}
            </span>
          </div>

          {captureError && (
            <div className="mb-3 flex items-start gap-2 rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900">
              <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-700" />
              <span>{captureError}</span>
            </div>
          )}

          <div
            className={`flex items-center justify-center overflow-hidden rounded-md border ${
              isLive ? 'border-teal-600 ring-2 ring-teal-600/20' : 'border-slate-300'
            } bg-slate-900`}
          >
            <canvas
              ref={canvasRef}
              width={DEFAULT_W}
              height={DEFAULT_H}
              onMouseDown={handleMouseDown}
              onMouseMove={handleMouseMove}
              onMouseUp={handleMouseUp}
              onMouseLeave={handleMouseUp}
              className="block h-auto w-auto max-h-[60vh] max-w-full cursor-crosshair select-none"
            />
          </div>
        </div>

        <div className="flex items-center justify-end gap-2 border-t border-slate-200 px-6 py-3.5">
          <button
            type="button"
            onClick={handleClose}
            className="rounded-md px-4 py-2 text-xs font-medium text-slate-600 hover:bg-slate-100 hover:text-slate-900"
          >
            Cancelar
          </button>
          <button
            type="button"
            onClick={handleConfirm}
            disabled={!rect || rect.width < 6 || rect.height < 6}
            className="inline-flex items-center gap-1.5 rounded-md bg-teal-700 px-4 py-2 text-xs font-semibold text-white hover:bg-teal-800 disabled:cursor-not-allowed disabled:opacity-45"
          >
            <Check className="h-3.5 w-3.5" />
            Confirmar marcação
          </button>
        </div>
      </div>
    </div>
  );
};
