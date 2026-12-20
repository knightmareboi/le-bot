import { RegionCapture } from '../types';

export function rgbToHex(r: number, g: number, b: number): string {
  return (
    '#' +
    [r, g, b]
      .map((c) => Math.max(0, Math.min(255, Math.round(c))).toString(16).padStart(2, '0'))
      .join('')
  );
}

export interface SelectionRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export function extractRegionFromSource(
  source: HTMLVideoElement | HTMLCanvasElement,
  sourceWidth: number,
  sourceHeight: number,
  rect: SelectionRect
): RegionCapture | null {
  if (sourceWidth <= 0 || sourceHeight <= 0 || rect.width < 6 || rect.height < 6) {
    return null;
  }

  const sx = Math.max(0, Math.min(sourceWidth - 1, Math.round(rect.x)));
  const sy = Math.max(0, Math.min(sourceHeight - 1, Math.round(rect.y)));
  const sw = Math.max(1, Math.min(sourceWidth - sx, Math.round(rect.width)));
  const sh = Math.max(1, Math.min(sourceHeight - sy, Math.round(rect.height)));

  const cropCanvas = document.createElement('canvas');
  cropCanvas.width = sw;
  cropCanvas.height = sh;
  const cropCtx = cropCanvas.getContext('2d', { willReadFrequently: true });
  if (!cropCtx) return null;

  cropCtx.drawImage(source, sx, sy, sw, sh, 0, 0, sw, sh);

  const imgData = cropCtx.getImageData(0, 0, sw, sh).data;
  let rSum = 0;
  let gSum = 0;
  let bSum = 0;
  const totalPx = sw * sh;
  // Sample every pixel for small/medium captures, or stride cleanly on huge selections
  const step = totalPx > 250000 ? Math.max(1, Math.floor(totalPx / 100000)) : 1;
  let sampled = 0;
  for (let i = 0; i < totalPx; i += step) {
    const idx = i * 4;
    rSum += imgData[idx];
    gSum += imgData[idx + 1];
    bSum += imgData[idx + 2];
    sampled += 1;
  }

  return {
    x: sx,
    y: sy,
    width: sw,
    height: sh,
    avgHex: rgbToHex(rSum / sampled, gSum / sampled, bSum / sampled),
    thumbnailDataUrl: cropCanvas.toDataURL('image/png'),
    canvasWidth: sourceWidth,
    canvasHeight: sourceHeight,
  };
}

export async function requestDesktopDisplayStream(): Promise<MediaStream> {
  if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getDisplayMedia) {
    throw new Error('unsupported');
  }

  try {
    return await navigator.mediaDevices.getDisplayMedia({
      video: { cursor: 'always' } as MediaTrackConstraints,
      audio: false,
    });
  } catch (err) {
    const errName = err instanceof DOMException ? err.name : err instanceof Error ? err.name : '';
    // Retry with minimal constraints when optional cursor constraint fails in Electron/Chromium
    if (errName === 'OverconstrainedError' || errName === 'TypeError' || errName === 'NotSupportedError') {
      return await navigator.mediaDevices.getDisplayMedia({
        video: true,
        audio: false,
      });
    }
    throw err;
  }
}

export function formatCaptureError(err: unknown): string {
  if (err instanceof Error && err.message === 'unsupported') {
    return 'A captura direta requer a ponte nativa do app compilado (.exe via Tauri/Electron ou .apk via Capacitor) usando window.desktopBridge.captureScreenRegion.';
  }
  const name = err instanceof DOMException ? err.name : err instanceof Error ? err.name : '';
  const detail = err instanceof Error && err.message ? ` (${name || 'Erro'}: ${err.message})` : '';
  if (name === 'NotAllowedError') {
    return 'Permissão de captura cancelada ou indisponível neste ambiente. Selecione uma tela ou janela ao abrir o seletor.';
  }
  if (name === 'SecurityError' || name === 'AbortError') {
    return 'A captura de tela foi interrompida ou bloqueada. Tente novamente.';
  }
  return `Não foi possível iniciar a captura em tempo real neste dispositivo.${detail}`;
}

export function stopMediaStream(stream: MediaStream | null): void {
  if (!stream) return;
  stream.getTracks().forEach((track) => {
    track.onended = null;
    try {
      track.stop();
    } catch {
      // Ignore stop errors on already-ended tracks
    }
  });
}

export function drawSelectionOverlay(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  rect: SelectionRect,
  strokeColor: string,
  badgeBg: string,
  isLive: boolean
): void {
  if (rect.width <= 0 || rect.height <= 0) return;

  ctx.fillStyle = 'rgba(15, 23, 42, 0.35)';
  ctx.fillRect(0, 0, width, rect.y);
  ctx.fillRect(0, rect.y + rect.height, width, height - (rect.y + rect.height));
  ctx.fillRect(0, rect.y, rect.x, rect.height);
  ctx.fillRect(rect.x + rect.width, rect.y, width - (rect.x + rect.width), rect.height);

  const scaleFactor = Math.max(1, width / 680);
  ctx.strokeStyle = strokeColor;
  ctx.lineWidth = Math.max(2, Math.round(2 * scaleFactor));
  ctx.strokeRect(rect.x, rect.y, rect.width, rect.height);

  const fontSize = Math.max(10, Math.round(10 * scaleFactor));
  const badgeH = Math.round(fontSize * 1.85);
  const label = isLive
    ? `${Math.round(rect.width)}×${Math.round(rect.height)} px · solte p/ salvar`
    : `${Math.round(rect.width)}×${Math.round(rect.height)} px`;
  ctx.font = `600 ${fontSize}px "JetBrains Mono", monospace`;
  const textW = ctx.measureText(label).width;
  const padX = Math.round(8 * scaleFactor);
  const badgeW = textW + padX * 2;
  const tagX = Math.max(0, Math.min(width - badgeW, rect.x));
  const tagY = rect.y >= badgeH + 4 ? rect.y - badgeH - 2 : Math.min(height - badgeH, rect.y + rect.height + 4);

  ctx.fillStyle = badgeBg;
  ctx.fillRect(tagX, tagY, badgeW, badgeH);
  ctx.fillStyle = '#ffffff';
  ctx.fillText(label, tagX + padX, tagY + Math.round(badgeH * 0.68));
}
