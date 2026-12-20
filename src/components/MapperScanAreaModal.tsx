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

interface MapperScanAreaModalProps {
  isOpen: boolean;
  linkedAppLabel: string | null;
  existingRegion: RegionCapture | null;
  onClose: () => void;
  onSave: (region: RegionCapture) => void;
}

const DEFAULT_W = 800;
const DEFAULT_H = 480;

export const MapperScanAreaModal: React.FC<MapperScanAreaModalProps> = ({
  isOpen,
  linkedAppLabel,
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

  const drawCanvasBase = useCallback(
    (ctx: CanvasRenderingContext2D, w: number, h: number) => {
      ctx.clearRect(0, 0, w, h);

      if (customImg) {
        ctx.fillStyle = '#0f172a';
        ctx.fillRect(0, 0, w, h);
        ctx.drawImage(customImg, 0, 0, w, h);
        return;
      }

      // Clean neutral calibration canvas with SQM guide grid
      ctx.fillStyle = '#0f172a';
      ctx.fillRect(0, 0, w, h);

      ctx.strokeStyle = 'rgba(148, 163, 184, 0.14)';
      ctx.lineWidth = 1;
      for (let x = 0; x <= w; x += 32) {
        ctx.beginPath();
        ctx.moveTo(x, 0);
        ctx.lineTo(x, h);
        ctx.stroke();
      }
      for (let y = 0; y <= h; y += 32) {
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.lineTo(w, y);
        ctx.stroke();
      }

      ctx.strokeStyle = '#334155';
      ctx.lineWidth = 1.5;
      ctx.strokeRect(48, 44, w - 96, h - 88);

      ctx.fillStyle = '#e2e8f0';
      ctx.font = '600 18px "Plus Jakarta Sans", sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('Demarcar área de scan em tempo real', w / 2, h / 2 - 22);

      ctx.fillStyle = '#94a3b8';
      ctx.font = '400 13px "Plus Jakarta Sans", sans-serif';
      ctx.fillText(
        'Clique em "Capturar tela ao vivo" para selecionar diretamente do aplicativo vinculado',
        w / 2,
        h / 2 + 8
      );
      ctx.fillText(
        'ou carregue uma imagem de referência para demarcar a grade SQM.',
        w / 2,
        h / 2 + 30
      );

      if (linkedAppLabel) {
        ctx.fillStyle = '#5eead4';
        ctx.font = '500 12px "JetBrains Mono", monospace';
        ctx.fillText(`Alvo vinculado: ${linkedAppLabel}`, w / 2, h / 2 + 64);
      }
      ctx.textAlign = 'left';
    },
    [customImg, linkedAppLabel]
  );

  // Live stream render loop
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
            '#0ea5e9',
            '#0369a1',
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

  // Static / image fallback render
  useEffect(() => {
    if (!isOpen || isLive) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) return;

    const targetW = customImg ? Math.min(1920, customImg.naturalWidth || DEFAULT_W) : DEFAULT_W;
    const targetH = customImg ? Math.min(1080, customImg.naturalHeight || DEFAULT_H) : DEFAULT_H;

    if (canvas.width !== targetW || canvas.height !== targetH) {
      canvas.width = targetW;
      canvas.height = targetH;
      setVideoDims({ width: targetW, height: targetH });
    }

    drawCanvasBase(ctx, targetW, targetH);

    if (rect && rect.width > 0 && rect.height > 0) {
      drawSelectionOverlay(ctx, targetW, targetH, rect, '#0ea5e9', '#0369a1', false);
    }
  }, [isOpen, isLive, customImg, drawCanvasBase, rect]);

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

      setVideoDims({
        width: video.videoWidth || DEFAULT_W,
        height: video.videoHeight || DEFAULT_H,
      });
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
    return {
      x: Math.round(
        Math.max(0, Math.min(canvas.width, ((e.clientX - bounds.left) / bounds.width) * canvas.width))
      ),
      y: Math.round(
        Math.max(0, Math.min(canvas.height, ((e.clientY - bounds.top) / bounds.height) * canvas.height))
      ),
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

    if (isLive && rectRef.current && rectRef.current.width >= 32 && rectRef.current.height >= 32) {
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
      const w = Math.min(1920, img.naturalWidth || DEFAULT_W);
      const h = Math.min(1080, img.naturalHeight || DEFAULT_H);
      updateRect({ x: 0, y: 0, width: w, height: h });
      URL.revokeObjectURL(url);
    };
    img.src = url;
    e.target.value = '';
  };

  const handleSaveRegion = () => {
    if (!rect || rect.width < 16 || rect.height < 16) return;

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

    const w = videoDims.width || DEFAULT_W;
    const h = videoDims.height || DEFAULT_H;
    const cleanCanvas = document.createElement('canvas');
    cleanCanvas.width = w;
    cleanCanvas.height = h;
    const cleanCtx = cleanCanvas.getContext('2d', { willReadFrequently: true });
    if (!cleanCtx) return;

    drawCanvasBase(cleanCtx, w, h);
    const captured = extractRegionFromSource(cleanCanvas, w, h, rect);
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
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/55 p-4 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="mapper-scan-modal-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) handleClose();
      }}
    >
      <video ref={videoRef} muted playsInline autoPlay className="hidden" />

      <div className="w-full max-w-4xl rounded-lg border border-slate-200 bg-white shadow-xl">
        <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4">
          <div>
            <h2 id="mapper-scan-modal-title" className="text-base font-semibold text-slate-900">
              set scan area — Área de escaneamento do Mapper
            </h2>
            <p className="mt-0.5 text-xs text-slate-500">
              Demarque a região do aplicativo vinculado que será lida em tempo real para geolocalização SQM, rastreamento de mobs/NPCs e catálogo de assets/drops.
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
                Imagem de referência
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
                : rect && rect.width >= 16 && rect.height >= 16
                  ? `Área: x=${rect.x} y=${rect.y} · ${rect.width}×${rect.height}px`
                  : 'Pronto para demarcar'}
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
            disabled={!rect || rect.width < 16 || rect.height < 16}
            className="inline-flex items-center gap-1.5 rounded-md bg-teal-700 px-4 py-2 text-xs font-semibold text-white hover:bg-teal-800 disabled:cursor-not-allowed disabled:opacity-45"
          >
            <Check className="h-3.5 w-3.5" />
            Salvar scan area
          </button>
        </div>
      </div>
    </div>
  );
};
