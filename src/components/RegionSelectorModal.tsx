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

interface RegionSelectorModalProps {
  isOpen: boolean;
  kind: 'login' | 'logout';
  existingRegion: RegionCapture | null;
  onClose: () => void;
  onSave: (region: RegionCapture) => void;
}

const DEFAULT_W = 680;
const DEFAULT_H = 380;

export const RegionSelectorModal: React.FC<RegionSelectorModalProps> = ({
  isOpen,
  kind,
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

      if (kind === 'login') {
        ctx.fillStyle = '#0f172a';
        ctx.fillRect(0, 0, DEFAULT_W, DEFAULT_H);

        ctx.fillStyle = '#1e293b';
        ctx.fillRect(140, 56, 400, 268);
        ctx.strokeStyle = '#334155';
        ctx.lineWidth = 1.5;
        ctx.strokeRect(140, 56, 400, 268);

        ctx.fillStyle = '#e2e8f0';
        ctx.font = '600 18px "Plus Jakarta Sans", sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText('Viewport Local — Tela de Login', DEFAULT_W / 2, 108);

        ctx.fillStyle = '#94a3b8';
        ctx.font = '400 12px "Plus Jakarta Sans", sans-serif';
        ctx.fillText('Use "Capturar tela ao vivo" para selecionar diretamente do desktop', DEFAULT_W / 2, 134);

        ctx.fillStyle = '#0f766e';
        ctx.fillRect(240, 178, 200, 56);
        ctx.strokeStyle = '#5eead4';
        ctx.lineWidth = 1.5;
        ctx.strokeRect(240, 178, 200, 56);

        ctx.fillStyle = '#ffffff';
        ctx.font = '600 15px "Plus Jakarta Sans", sans-serif';
        ctx.fillText('LOG IN', DEFAULT_W / 2, 212);

        ctx.fillStyle = '#64748b';
        ctx.font = '500 11px "JetBrains Mono", monospace';
        ctx.fillText('Canvas de teste (opcional) · 680x380', DEFAULT_W / 2, 286);
        ctx.textAlign = 'left';
      } else {
        ctx.fillStyle = '#f1f5f9';
        ctx.fillRect(0, 0, DEFAULT_W, DEFAULT_H);

        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, DEFAULT_W, 56);
        ctx.strokeStyle = '#cbd5e1';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(0, 56);
        ctx.lineTo(DEFAULT_W, 56);
        ctx.stroke();

        ctx.fillStyle = '#0f172a';
        ctx.font = '600 14px "Plus Jakarta Sans", sans-serif';
        ctx.fillText('Viewport Ativo — Sessão Conectada', 24, 34);

        ctx.fillStyle = '#b91c1c';
        ctx.fillRect(528, 12, 128, 32);
        ctx.fillStyle = '#ffffff';
        ctx.font = '600 12px "Plus Jakarta Sans", sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText('LOG OUT', 592, 32);
        ctx.textAlign = 'left';

        ctx.fillStyle = '#ffffff';
        ctx.fillRect(24, 82, 420, 250);
        ctx.strokeStyle = '#cbd5e1';
        ctx.strokeRect(24, 82, 420, 250);
        ctx.fillStyle = '#64748b';
        ctx.font = '500 12px "JetBrains Mono", monospace';
        ctx.fillText('CANVAS DE TESTE (OPCIONAL)', 48, 118);
        ctx.font = '400 12px "Plus Jakarta Sans", sans-serif';
        ctx.fillText('Use "Capturar tela ao vivo" acima para ler o desktop real.', 48, 142);

        ctx.fillStyle = '#ffffff';
        ctx.fillRect(468, 82, 188, 250);
        ctx.strokeStyle = '#cbd5e1';
        ctx.strokeRect(468, 82, 188, 250);

        ctx.fillStyle = '#e2e8f0';
        ctx.fillRect(488, 108, 148, 16);
        ctx.fillRect(488, 138, 118, 16);
        ctx.fillRect(488, 168, 132, 16);

        ctx.fillStyle = '#dc2626';
        ctx.fillRect(488, 266, 148, 42);
        ctx.fillStyle = '#ffffff';
        ctx.font = '600 12px "Plus Jakarta Sans", sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText('SAIR DA SESSÃO', 562, 291);
        ctx.textAlign = 'left';
      }
    },
    [kind, customImg]
  );

  const strokeColor = kind === 'login' ? '#14b8a6' : '#f87171';
  const badgeBg = kind === 'login' ? '#0f766e' : '#b91c1c';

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
            strokeColor,
            badgeBg,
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
  }, [isOpen, isLive, strokeColor, badgeBg]);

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
      drawSelectionOverlay(ctx, DEFAULT_W, DEFAULT_H, rect, strokeColor, badgeBg, false);
    }
  }, [isOpen, isLive, drawFallbackScene, rect, strokeColor, badgeBg]);

  if (!isOpen) return null;

  const handleStartLiveCapture = async () => {
    setCaptureError(null);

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

  const getCanvasPoint = (e: React.MouseEvent<HTMLCanvasElement>) => {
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
    const pt = getCanvasPoint(e);
    startPtRef.current = pt;
    isDraggingRef.current = true;
    updateRect({ x: pt.x, y: pt.y, width: 0, height: 0 });
  };

  const handleMouseMove = (e: React.MouseEvent<HTMLCanvasElement>) => {
    if (!isDraggingRef.current || !startPtRef.current) return;
    const pt = getCanvasPoint(e);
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

  const handleSaveRegion = () => {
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
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="region-modal-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) handleClose();
      }}
    >
      <video ref={videoRef} muted playsInline autoPlay className="hidden" />

      <div className="w-full max-w-4xl rounded-lg border border-slate-200 bg-white shadow-xl">
        <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4">
          <div>
            <h2 id="region-modal-title" className="text-base font-semibold text-slate-900">
              {kind === 'login' ? 'Demarcar posição do botão de Login' : 'Demarcar posição do botão de Logout'}
            </h2>
            <p className="mt-0.5 text-xs text-slate-500">
              Clique em &quot;Capturar tela ao vivo&quot; para selecionar diretamente do desktop e arraste a área — ao soltar o mouse a imagem e as coordenadas são salvas automaticamente.
            </p>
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
                  ? `Área selecionada: x=${rect.x} y=${rect.y} · ${rect.width}×${rect.height}px`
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
            onClick={handleSaveRegion}
            disabled={!rect || rect.width < 6 || rect.height < 6}
            className="inline-flex items-center gap-1.5 rounded-md bg-teal-700 px-4 py-2 text-xs font-semibold text-white hover:bg-teal-800 disabled:cursor-not-allowed disabled:opacity-45"
          >
            <Check className="h-3.5 w-3.5" />
            Salvar área e imagem
          </button>
        </div>
      </div>
    </div>
  );
};
