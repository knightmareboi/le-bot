import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Crosshair,
  Copy,
  Check,
  Keyboard,
  Play,
  Square,
  Trash2,
  Plus,
  Search,
  MapPin,
  Move,
  Upload,
  Scan,
  AlertCircle,
  Compass,
  SlidersHorizontal,
  X,
} from 'lucide-react';
import {
  GeneralConfigState,
  MapperAssetCategory,
  MapperAssetRecord,
  MapperConfigState,
  MapperEntityKind,
  MapperEntityRecord,
  MapperScriptActionType,
  RegionCapture,
} from '../types';
import {
  MAPPER_ASSET_CATEGORIES,
  MAPPER_ENTITY_KINDS,
  MAPPER_SCRIPT_ACTIONS,
  analyzeFrameForMapper,
  buildHighlightHudItems,
  buildMapperExportJson,
  getAssetCategoryMeta,
  getEntityKindMeta,
  reconcileMapperDetections,
} from '../utils/mapperVision';
import {
  captureNativeMapperFrame,
  syncNativeHighlightHud,
  syncNativeMapperSnapshot,
} from '../services/processBridge';
import {
  formatCaptureError,
  requestDesktopDisplayStream,
  stopMediaStream,
} from '../utils/screenCapture';
import { formatHotkeyFromEvent } from '../utils/hotkey';
import { MapperScanAreaModal } from './MapperScanAreaModal';
import { InteractiveWorldMap } from './InteractiveWorldMap';

interface MapperTabProps {
  config: GeneralConfigState;
  mapperState: MapperConfigState;
  mapperActive: boolean;
  botPaused: boolean;
  onUpdateMapperState: (updater: (prev: MapperConfigState) => MapperConfigState) => void;
  onToggleMapperActive: (forceState?: boolean) => void;
  onHotkeyCaptureChange: (capturing: boolean) => void;
  onLog: (level: 'info' | 'success' | 'warning' | 'error', source: string, message: string) => void;
}

type AssetSortMode = 'recent' | 'category' | 'name' | 'sqm';
type EntitySortMode = 'recent' | 'kind' | 'name' | 'sqm';

export const MapperTab: React.FC<MapperTabProps> = ({
  config,
  mapperState,
  mapperActive,
  botPaused,
  onUpdateMapperState,
  onToggleMapperActive,
  onHotkeyCaptureChange,
  onLog,
}) => {
  const [scanModalOpen, setScanModalOpen] = useState(false);
  const [hotkeyModalOpen, setHotkeyModalOpen] = useState(false);
  const [pendingHotkey, setPendingHotkey] = useState('');
  const [captureError, setCaptureError] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [focusedItemId, setFocusedItemId] = useState<string | null>(null);
  const [selectedSqm, setSelectedSqm] = useState<{ sqmX: number; sqmY: number; z: number } | null>(
    null
  );
  const [sourceMode, setSourceMode] = useState<'none' | 'native' | 'stream' | 'image'>('none');
  const [scanCount, setScanCount] = useState(0);

  // Asset list filters
  const [assetSearch, setAssetSearch] = useState('');
  const [assetCategoryFilter, setAssetCategoryFilter] = useState<string>('all');
  const [assetSort, setAssetSort] = useState<AssetSortMode>('recent');

  // Entity list filters
  const [entitySearch, setEntitySearch] = useState('');
  const [entityKindFilter, setEntityKindFilter] = useState<string>('all');
  const [entitySort, setEntitySort] = useState<EntitySortMode>('recent');

  // Hidden media / offscreen processing refs
  const liveVideoRef = useRef<HTMLVideoElement | null>(null);
  const liveStreamRef = useRef<MediaStream | null>(null);
  const previewCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const workCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const prevPixelsRef = useRef<Uint8ClampedArray | null>(null);
  const testImageRef = useRef<HTMLImageElement | null>(null);
  const testImageFileRef = useRef<HTMLInputElement | null>(null);
  const mapperStateRef = useRef(mapperState);
  const botPausedRef = useRef(botPaused);
  const mapperActiveRef = useRef(mapperActive);
  const focusedIdRef = useRef(focusedItemId);
  const sourceModeRef = useRef(sourceMode);

  mapperStateRef.current = mapperState;
  botPausedRef.current = botPaused;
  mapperActiveRef.current = mapperActive;
  focusedIdRef.current = focusedItemId;
  sourceModeRef.current = sourceMode;

  const linkedSlot = useMemo(() => {
    if (!mapperState.linkedSlotUid) return config.slots[0] ?? null;
    return config.slots.find((s) => s.uid === mapperState.linkedSlotUid) ?? config.slots[0] ?? null;
  }, [config.slots, mapperState.linkedSlotUid]);

  const linkedAppLabel = linkedSlot?.linkedViewportTitle || linkedSlot?.characterName || null;

  useEffect(() => {
    onHotkeyCaptureChange(hotkeyModalOpen);
    return () => {
      if (hotkeyModalOpen) onHotkeyCaptureChange(false);
    };
  }, [hotkeyModalOpen, onHotkeyCaptureChange]);

  useEffect(() => {
    if (!hotkeyModalOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setHotkeyModalOpen(false);
        return;
      }
      e.preventDefault();
      e.stopPropagation();
      const formatted = formatHotkeyFromEvent(e);
      if (formatted) {
        setPendingHotkey(formatted);
      }
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [hotkeyModalOpen]);

  const stopLiveStream = useCallback(() => {
    stopMediaStream(liveStreamRef.current);
    liveStreamRef.current = null;
    if (liveVideoRef.current) {
      liveVideoRef.current.pause();
      liveVideoRef.current.srcObject = null;
    }
    setSourceMode((prev) => (prev === 'stream' ? 'none' : prev));
  }, []);

  useEffect(() => {
    return () => {
      stopMediaStream(liveStreamRef.current);
    };
  }, []);

  // Draw annotated live scan area preview with optional translucent Highlight HUD & shortIds
  const drawAnnotatedFrame = useCallback((source: HTMLCanvasElement | HTMLImageElement | null) => {
    const canvas = previewCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const state = mapperStateRef.current;
    const area = state.scanArea;
    const tile = Math.max(16, Math.min(64, state.tileSizePx || 32));
    const targetW =
      source instanceof HTMLCanvasElement
        ? source.width
        : area
          ? Math.max(240, Math.min(1280, area.width))
          : 640;
    const targetH =
      source instanceof HTMLCanvasElement
        ? source.height
        : area
          ? Math.max(180, Math.min(800, area.height))
          : 360;

    if (canvas.width !== targetW || canvas.height !== targetH) {
      canvas.width = targetW;
      canvas.height = targetH;
    }

    ctx.clearRect(0, 0, targetW, targetH);

    if (source) {
      ctx.drawImage(source, 0, 0, targetW, targetH);
    } else {
      ctx.fillStyle = '#0f172a';
      ctx.fillRect(0, 0, targetW, targetH);
      if (!area) {
        ctx.fillStyle = '#94a3b8';
        ctx.font = '500 13px "Plus Jakarta Sans", sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText('Defina a scan area acima para iniciar o mapeamento', targetW / 2, targetH / 2);
        ctx.textAlign = 'left';
      }
    }

    // Subtle SQM grid
    ctx.strokeStyle = 'rgba(226, 232, 240, 0.14)';
    ctx.lineWidth = 1;
    for (let x = 0; x <= targetW; x += tile) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, targetH);
      ctx.stroke();
    }
    for (let y = 0; y <= targetH; y += tile) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(targetW, y);
      ctx.stroke();
    }

    const hudOn = state.highlightHudEnabled;
    const activeZ = state.playerPos.z;

    // Assets on current floor
    for (const asset of state.assets) {
      if ((asset.z ?? 0) !== activeZ) continue;
      const meta = getAssetCategoryMeta(asset.category);
      const isFocused = focusedIdRef.current === asset.id;
      const cx = asset.x + asset.width / 2;
      const cy = asset.y + asset.height / 2;

      ctx.save();
      if (hudOn) {
        ctx.fillStyle = `${meta.stroke}33`;
        ctx.strokeStyle = meta.stroke;
        ctx.lineWidth = isFocused ? 3.5 : 2;
        ctx.fillRect(asset.x, asset.y, asset.width, asset.height);
        ctx.strokeRect(asset.x, asset.y, asset.width, asset.height);
      } else {
        const rad = Math.max(10, Math.max(asset.width, asset.height) * 0.52);
        ctx.strokeStyle = meta.stroke;
        ctx.lineWidth = isFocused ? 3.5 : asset.isVisible ? 2 : 1.25;
        if (!asset.isVisible) ctx.setLineDash([4, 3]);
        ctx.beginPath();
        ctx.arc(cx, cy, rad, 0, Math.PI * 2);
        ctx.stroke();
        ctx.setLineDash([]);
      }

      const tag = hudOn
        ? `${asset.shortId} · ${asset.label}`
        : `${asset.shortId} (${asset.sqmX},${asset.sqmY})`;
      ctx.font = '700 10px "JetBrains Mono", monospace';
      const tw = ctx.measureText(tag).width;
      const lx = Math.max(2, Math.min(targetW - tw - 8, asset.x));
      const ly = Math.max(13, asset.y - 3);
      ctx.fillStyle = hudOn ? meta.stroke : 'rgba(15, 23, 42, 0.85)';
      ctx.fillRect(lx, ly - 11, tw + 6, 13);
      ctx.fillStyle = '#ffffff';
      ctx.fillText(tag, lx + 3, ly - 1);
      ctx.restore();
    }

    // Mobs / NPCs on current floor
    for (const ent of state.entities) {
      if ((ent.z ?? 0) !== activeZ) continue;
      const meta = getEntityKindMeta(ent.kind);
      const isFocused = focusedIdRef.current === ent.id;
      const cx = ent.x + ent.width / 2;
      const cy = ent.y + ent.height / 2;

      ctx.save();
      if (ent.trail.length > 1) {
        ctx.strokeStyle = meta.stroke;
        ctx.globalAlpha = 0.65;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ent.trail.forEach((pt, idx) => {
          const px = pt.x + ent.width / 2;
          const py = pt.y + ent.height / 2;
          if (idx === 0) ctx.moveTo(px, py);
          else ctx.lineTo(px, py);
        });
        ctx.stroke();
        ctx.globalAlpha = 1;
      }

      if (hudOn) {
        ctx.fillStyle = `${meta.stroke}33`;
        ctx.strokeStyle = meta.stroke;
        ctx.lineWidth = isFocused ? 4 : 2.25;
        ctx.fillRect(ent.x, ent.y, ent.width, ent.height);
        ctx.strokeRect(ent.x, ent.y, ent.width, ent.height);
      } else {
        const rad = Math.max(12, Math.max(ent.width, ent.height) * 0.58);
        ctx.strokeStyle = meta.stroke;
        ctx.lineWidth = isFocused ? 4 : ent.isMoving ? 2.5 : 1.75;
        if (!ent.isVisible) ctx.setLineDash([3, 3]);
        ctx.beginPath();
        ctx.arc(cx, cy, rad, 0, Math.PI * 2);
        ctx.stroke();
        ctx.setLineDash([]);
      }

      const tag = `${ent.isMoving ? '● ' : ''}${ent.shortId} · ${ent.label}`;
      ctx.font = '700 10px "JetBrains Mono", monospace';
      const tw = ctx.measureText(tag).width;
      const lx = Math.max(2, Math.min(targetW - tw - 8, ent.x));
      const ly = Math.min(targetH - 4, ent.y + ent.height + 13);
      ctx.fillStyle = meta.stroke;
      ctx.fillRect(lx, ly - 10, tw + 6, 13);
      ctx.fillStyle = '#ffffff';
      ctx.fillText(tag, lx + 3, ly);
      ctx.restore();
    }
  }, []);

  useEffect(() => {
    if (mapperActive && (sourceMode === 'stream' || sourceMode === 'native')) return;
    if (testImageRef.current) {
      const work = workCanvasRef.current ?? document.createElement('canvas');
      workCanvasRef.current = work;
      const img = testImageRef.current;
      const area = mapperState.scanArea;
      work.width = area
        ? Math.min(960, Math.max(160, area.width))
        : Math.min(960, img.naturalWidth || 640);
      work.height = area
        ? Math.min(640, Math.max(120, area.height))
        : Math.min(640, img.naturalHeight || 360);
      const wctx = work.getContext('2d');
      if (wctx) {
        wctx.drawImage(img, 0, 0, work.width, work.height);
        drawAnnotatedFrame(work);
        return;
      }
    }
    if (mapperState.scanArea?.thumbnailDataUrl) {
      const img = new Image();
      img.onload = () => drawAnnotatedFrame(img);
      img.src = mapperState.scanArea.thumbnailDataUrl;
    } else {
      drawAnnotatedFrame(null);
    }
  }, [
    mapperActive,
    sourceMode,
    mapperState.scanArea,
    mapperState.assets,
    mapperState.entities,
    mapperState.tileSizePx,
    mapperState.highlightHudEnabled,
    mapperState.playerPos.z,
    focusedItemId,
    drawAnnotatedFrame,
  ]);

  // Run one real frame scan pass (APPEND-ONLY for already mapped tiles & static assets)
  const runSingleScanPass = useCallback(async () => {
    if (botPausedRef.current) return;
    const state = mapperStateRef.current;
    const area = state.scanArea;
    if (!area) return;

    const work = workCanvasRef.current ?? document.createElement('canvas');
    workCanvasRef.current = work;
    const workW = Math.min(960, Math.max(128, Math.round(area.width)));
    const workH = Math.min(640, Math.max(128, Math.round(area.height)));
    if (work.width !== workW || work.height !== workH) {
      work.width = workW;
      work.height = workH;
      prevPixelsRef.current = null;
    }
    const wctx = work.getContext('2d', { willReadFrequently: true });
    if (!wctx) return;

    let frameReady = false;

    if (sourceModeRef.current === 'native') {
      const dataUrl = await captureNativeMapperFrame(area);
      if (dataUrl) {
        await new Promise<void>((resolve) => {
          const img = new Image();
          img.onload = () => {
            wctx.drawImage(img, 0, 0, workW, workH);
            frameReady = true;
            resolve();
          };
          img.onerror = () => resolve();
          img.src = dataUrl;
        });
      }
    } else if (sourceModeRef.current === 'stream' && liveVideoRef.current) {
      const video = liveVideoRef.current;
      if (video.readyState >= 2 && video.videoWidth > 0 && video.videoHeight > 0) {
        const sx = (area.x / Math.max(1, area.canvasWidth)) * video.videoWidth;
        const sy = (area.y / Math.max(1, area.canvasHeight)) * video.videoHeight;
        const sw = (area.width / Math.max(1, area.canvasWidth)) * video.videoWidth;
        const sh = (area.height / Math.max(1, area.canvasHeight)) * video.videoHeight;
        wctx.drawImage(video, sx, sy, sw, sh, 0, 0, workW, workH);
        frameReady = true;
      }
    } else if (sourceModeRef.current === 'image' && testImageRef.current) {
      wctx.drawImage(testImageRef.current, 0, 0, workW, workH);
      frameReady = true;
    } else if (area.thumbnailDataUrl) {
      await new Promise<void>((resolve) => {
        const img = new Image();
        img.onload = () => {
          wctx.drawImage(img, 0, 0, workW, workH);
          frameReady = true;
          resolve();
        };
        img.onerror = () => resolve();
        img.src = area.thumbnailDataUrl;
      });
    }

    if (!frameReady) return;

    const scan = analyzeFrameForMapper(
      work,
      prevPixelsRef.current,
      state.tileSizePx,
      state.sensitivity,
      state.playerPos
    );
    prevPixelsRef.current = scan.nextPixels;

    onUpdateMapperState((prev) => {
      const reconciled = reconcileMapperDetections(prev.assets, prev.entities, scan, {
        autoCatalogMoving: prev.autoCatalogMoving,
        autoCatalogDrops: prev.autoCatalogDrops,
        nowMs: Date.now(),
        nextAssetSeq: prev.nextAssetSeq,
        nextEntitySeq: prev.nextEntitySeq,
        existingTiles: prev.sqmTiles,
      });

      // APPEND-ONLY: Never overwrite already-mapped world tiles!
      const mergedTiles = { ...prev.sqmTiles };
      for (const [k, tile] of Object.entries(scan.tiles)) {
        if (!mergedTiles[k]) {
          mergedTiles[k] = tile;
        }
      }

      return {
        ...prev,
        assets: reconciled.assets,
        entities: reconciled.entities,
        nextAssetSeq: reconciled.nextAssetSeq,
        nextEntitySeq: reconciled.nextEntitySeq,
        sqmTiles: mergedTiles,
      };
    });

    setScanCount((c) => c + 1);
    drawAnnotatedFrame(work);
  }, [drawAnnotatedFrame, onUpdateMapperState]);

  // Sync live stream lifecycle
  useEffect(() => {
    if (!mapperActive) {
      stopLiveStream();
      if (
        typeof window !== 'undefined' &&
        typeof window.desktopBridge?.stopNativeMapper === 'function'
      ) {
        void window.desktopBridge.stopNativeMapper();
      }
      return;
    }

    if (!mapperStateRef.current.scanArea) {
      setCaptureError('Defina primeiro a região em "set scan area..." antes de ativar o mapper.');
      onToggleMapperActive(false);
      return;
    }

    setCaptureError(null);
    prevPixelsRef.current = null;

    const initLiveSource = async () => {
      const area = mapperStateRef.current.scanArea!;
      if (
        typeof window !== 'undefined' &&
        typeof window.desktopBridge?.startNativeMapper === 'function'
      ) {
        const started = await window.desktopBridge.startNativeMapper({
          region: area,
          intervalMs: mapperStateRef.current.scanIntervalMs,
          tileSizePx: mapperStateRef.current.tileSizePx,
          sensitivity: mapperStateRef.current.sensitivity,
        });
        if (started) {
          setSourceMode('native');
          return;
        }
      }

      if (testImageRef.current) {
        setSourceMode('image');
        void runSingleScanPass();
        return;
      }

      try {
        const stream = await requestDesktopDisplayStream();
        if (!mapperActiveRef.current) {
          stopMediaStream(stream);
          return;
        }
        const video = liveVideoRef.current;
        if (!video) {
          stopMediaStream(stream);
          return;
        }
        liveStreamRef.current = stream;
        const [track] = stream.getVideoTracks();
        if (track) {
          track.onended = () => {
            stopLiveStream();
            onToggleMapperActive(false);
          };
        }
        video.srcObject = stream;
        await video.play();
        setSourceMode('stream');
      } catch (err) {
        setSourceMode('none');
        setCaptureError(formatCaptureError(err));
        void runSingleScanPass();
      }
    };

    void initLiveSource();
  }, [mapperActive, onToggleMapperActive, runSingleScanPass, stopLiveStream]);

  // Real-time interval loop
  useEffect(() => {
    if (!mapperActive || botPaused) return;
    if (sourceMode !== 'stream' && sourceMode !== 'native' && sourceMode !== 'image') return;

    const interval = Math.max(200, Math.min(2000, mapperState.scanIntervalMs || 500));
    const timer = window.setInterval(() => {
      void runSingleScanPass();
    }, interval);

    return () => window.clearInterval(timer);
  }, [mapperActive, botPaused, sourceMode, mapperState.scanIntervalMs, runSingleScanPass]);

  // Sync full mapper JSON snapshot & translucent Highlight HUD to native shell (.exe/.apk)
  useEffect(() => {
    void syncNativeMapperSnapshot(buildMapperExportJson(mapperState));
    void syncNativeHighlightHud(
      mapperState.highlightHudEnabled,
      mapperState.highlightHudEnabled ? buildHighlightHudItems(mapperState) : []
    );
  }, [mapperState]);

  const handleLoadTestImage = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      testImageRef.current = img;
      setSourceMode('image');
      setCaptureError(null);
      prevPixelsRef.current = null;
      if (!mapperState.scanArea) {
        const c = document.createElement('canvas');
        c.width = Math.min(800, img.naturalWidth || 640);
        c.height = Math.min(480, img.naturalHeight || 360);
        const ctx = c.getContext('2d');
        ctx?.drawImage(img, 0, 0, c.width, c.height);
        const region: RegionCapture = {
          x: 0,
          y: 0,
          width: c.width,
          height: c.height,
          avgHex: '#1e293b',
          thumbnailDataUrl: c.toDataURL('image/png'),
          canvasWidth: c.width,
          canvasHeight: c.height,
        };
        onUpdateMapperState((prev) => ({ ...prev, scanArea: region }));
      }
      URL.revokeObjectURL(url);
      onLog('info', 'Mapper', 'Imagem carregada. Adicionando áreas novas ao mapa acumulado…');
      requestAnimationFrame(() => {
        void runSingleScanPass();
      });
    };
    img.src = url;
    e.target.value = '';
  };

  const handleCopyShortId = async (shortId: string) => {
    try {
      await navigator.clipboard.writeText(shortId);
      setCopiedId(shortId);
      setTimeout(() => setCopiedId(null), 1500);
    } catch {
      // Ignore clipboard failure
    }
  };

  const handleAddManualAsset = (sqm?: { sqmX: number; sqmY: number; z?: number }) => {
    const now = Date.now();
    const tile = Math.max(16, mapperState.tileSizePx || 32);
    const sx = sqm?.sqmX ?? mapperState.playerPos.x;
    const sy = sqm?.sqmY ?? mapperState.playerPos.y;
    const sz = sqm?.z ?? mapperState.playerPos.z;
    onUpdateMapperState((prev) => {
      const seq = Math.max(1, prev.nextAssetSeq || 1);
      const shortId = `A${seq}`;
      const newAsset: MapperAssetRecord = {
        id: `ast-${now.toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
        shortId,
        label: `Asset ${shortId}`,
        category: 'interactable',
        sqmX: sx,
        sqmY: sy,
        z: sz,
        x: Math.max(0, (sx - prev.playerPos.x) * tile + 160),
        y: Math.max(0, (sy - prev.playerPos.y) * tile + 96),
        width: tile,
        height: tile,
        avgHex: '#0f766e',
        thumbnailDataUrl: '',
        isMoving: false,
        isVisible: true,
        seenCount: 1,
        confidence: 100,
        firstSeenMs: now,
        lastSeenMs: now,
        trail: [{ sqmX: sx, sqmY: sy, z: sz, x: 0, y: 0, timestamp: now }],
        scriptAction: 'interact_object',
        actionParam: '',
        linkedElementId: '',
        linkedGameItemId: '',
        notes: '',
      };
      setFocusedItemId(newAsset.id);
      return { ...prev, nextAssetSeq: seq + 1, assets: [newAsset, ...prev.assets] };
    });
    onLog('info', 'Mapper', `Asset manual adicionado em XYZ (${sx}, ${sy}, ${sz}).`);
  };

  const handleAddManualEntity = (sqm?: { sqmX: number; sqmY: number; z?: number }) => {
    const now = Date.now();
    const tile = Math.max(16, mapperState.tileSizePx || 32);
    const sx = sqm?.sqmX ?? mapperState.playerPos.x;
    const sy = sqm?.sqmY ?? mapperState.playerPos.y;
    const sz = sqm?.z ?? mapperState.playerPos.z;
    onUpdateMapperState((prev) => {
      const seq = Math.max(1, prev.nextEntitySeq || 1);
      const shortId = `E${seq}`;
      const newEntity: MapperEntityRecord = {
        id: `ent-${now.toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
        shortId,
        label: `Mob ${shortId}`,
        kind: 'mob',
        sqmX: sx,
        sqmY: sy,
        z: sz,
        x: Math.max(0, (sx - prev.playerPos.x) * tile + 160),
        y: Math.max(0, (sy - prev.playerPos.y) * tile + 96),
        width: tile,
        height: tile,
        avgHex: '#ef4444',
        thumbnailDataUrl: '',
        isMoving: false,
        isVisible: true,
        velocitySqmX: 0,
        velocitySqmY: 0,
        seenCount: 1,
        confidence: 100,
        firstSeenMs: now,
        lastSeenMs: now,
        trail: [{ sqmX: sx, sqmY: sy, z: sz, x: 0, y: 0, timestamp: now }],
        scriptAction: 'attack_mob',
        actionParam: '',
        linkedElementId: '',
        linkedGameItemId: '',
        notes: '',
      };
      setFocusedItemId(newEntity.id);
      return { ...prev, nextEntitySeq: seq + 1, entities: [newEntity, ...prev.entities] };
    });
    onLog('info', 'Mapper', `Entidade manual adicionada em XYZ (${sx}, ${sy}, ${sz}).`);
  };

  const handleToggleSqmWalkable = (sqmX: number, sqmY: number, z: number) => {
    const key = `${sqmX},${sqmY},${z}`;
    setSelectedSqm({ sqmX, sqmY, z });
    onUpdateMapperState((prev) => {
      const existing = prev.sqmTiles[key];
      const nextWalkable = existing ? !existing.walkable : false;
      return {
        ...prev,
        sqmTiles: {
          ...prev.sqmTiles,
          [key]: {
            key,
            sqmX,
            sqmY,
            z,
            walkable: nextWalkable,
            tag: nextWalkable ? 'manual_walkable' : 'manual_blocked',
            lastColorHex: existing?.lastColorHex ?? '#1e293b',
            mappedAtMs: existing?.mappedAtMs ?? Date.now(),
          },
        },
      };
    });
  };

  const handleMovePlayerPos = (dx: number, dy: number, dz = 0) => {
    onUpdateMapperState((prev) => ({
      ...prev,
      playerPos: {
        ...prev.playerPos,
        x: prev.playerPos.x + dx,
        y: prev.playerPos.y + dy,
        z: Math.max(-10, Math.min(10, prev.playerPos.z + dz)),
        facing: dx > 0 ? 'e' : dx < 0 ? 'w' : dy > 0 ? 's' : dy < 0 ? 'n' : prev.playerPos.facing,
        updatedAtMs: Date.now(),
      },
    }));
  };

  const assetCategoryCounts = useMemo(() => {
    const counts: Record<string, number> = {};
    for (const a of mapperState.assets) {
      counts[a.category] = (counts[a.category] ?? 0) + 1;
    }
    return counts;
  }, [mapperState.assets]);

  const filteredAssets = useMemo(() => {
    const q = assetSearch.trim().toLowerCase();
    const list = mapperState.assets.filter((a) => {
      if (assetCategoryFilter !== 'all' && a.category !== assetCategoryFilter) return false;
      if (!q) return true;
      return (
        a.shortId.toLowerCase().includes(q) ||
        a.label.toLowerCase().includes(q) ||
        a.category.toLowerCase().includes(q) ||
        `${a.sqmX},${a.sqmY},${a.z}`.includes(q) ||
        a.actionParam.toLowerCase().includes(q)
      );
    });
    return [...list].sort((a, b) => {
      if (assetSort === 'name') return a.label.localeCompare(b.label);
      if (assetSort === 'category')
        return a.category.localeCompare(b.category) || a.label.localeCompare(b.label);
      if (assetSort === 'sqm') return a.z - b.z || a.sqmY - b.sqmY || a.sqmX - b.sqmX;
      return b.lastSeenMs - a.lastSeenMs;
    });
  }, [mapperState.assets, assetSearch, assetCategoryFilter, assetSort]);

  const entityKindCounts = useMemo(() => {
    const counts: Record<string, number> = {};
    for (const e of mapperState.entities) {
      counts[e.kind] = (counts[e.kind] ?? 0) + 1;
    }
    return counts;
  }, [mapperState.entities]);

  const filteredEntities = useMemo(() => {
    const q = entitySearch.trim().toLowerCase();
    const list = mapperState.entities.filter((e) => {
      if (entityKindFilter === 'moving' && !e.isMoving) return false;
      if (entityKindFilter !== 'all' && entityKindFilter !== 'moving' && e.kind !== entityKindFilter) {
        return false;
      }
      if (!q) return true;
      return (
        e.shortId.toLowerCase().includes(q) ||
        e.label.toLowerCase().includes(q) ||
        e.kind.toLowerCase().includes(q) ||
        `${e.sqmX},${e.sqmY},${e.z}`.includes(q) ||
        e.actionParam.toLowerCase().includes(q)
      );
    });
    return [...list].sort((a, b) => {
      if (entitySort === 'name') return a.label.localeCompare(b.label);
      if (entitySort === 'kind')
        return a.kind.localeCompare(b.kind) || a.label.localeCompare(b.label);
      if (entitySort === 'sqm') return a.z - b.z || a.sqmY - b.sqmY || a.sqmX - b.sqmX;
      return b.lastSeenMs - a.lastSeenMs;
    });
  }, [mapperState.entities, entitySearch, entityKindFilter, entitySort]);

  return (
    <div className="space-y-6">
      <video ref={liveVideoRef} muted playsInline autoPlay className="hidden" />
      <input
        ref={testImageFileRef}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={handleLoadTestImage}
      />

      {/* Section 1: Scan Area & Hotkey Controls */}
      <section className="rounded-lg border border-slate-200 bg-white p-6">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="space-y-4">
            <div className="flex flex-wrap items-center gap-3">
              <label
                htmlFor="mapper-slot-select"
                className="text-xs font-semibold uppercase tracking-wider text-slate-500"
              >
                Aplicativo vinculado
              </label>
              <select
                id="mapper-slot-select"
                value={mapperState.linkedSlotUid}
                onChange={(e) =>
                  onUpdateMapperState((prev) => ({ ...prev, linkedSlotUid: e.target.value }))
                }
                className="h-8 rounded-md border border-slate-300 bg-white px-2.5 text-xs text-slate-800 focus:border-teal-700 focus:outline-none"
              >
                {config.slots.length === 0 ? (
                  <option value="">Nenhum slot configurado</option>
                ) : (
                  config.slots.map((s, idx) => (
                    <option key={s.uid} value={s.uid}>
                      Slot #{idx + 1} — {s.characterName || 'sem nome'}
                      {s.linkedViewportTitle ? ` (${s.linkedViewportTitle})` : ''}
                    </option>
                  ))
                )}
              </select>
            </div>

            <div className="flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={() => setScanModalOpen(true)}
                className="inline-flex h-10 items-center gap-2 whitespace-nowrap shrink-0 rounded-md bg-teal-700 px-4 text-xs font-semibold text-white transition-colors hover:bg-teal-800"
              >
                <Crosshair className="h-4 w-4" />
                set scan area...
              </button>

              {mapperState.scanArea ? (
                <div className="flex items-center gap-2.5 rounded-md border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs">
                  <img
                    src={mapperState.scanArea.thumbnailDataUrl}
                    alt="Scan area preview"
                    className="h-7 w-11 rounded border border-slate-300 object-cover"
                  />
                  <div className="font-mono text-[11px] tabular-nums text-slate-700">
                    x={mapperState.scanArea.x} y={mapperState.scanArea.y} ·{' '}
                    {mapperState.scanArea.width}×{mapperState.scanArea.height}px
                  </div>
                  <button
                    type="button"
                    onClick={() => onUpdateMapperState((prev) => ({ ...prev, scanArea: null }))}
                    className="text-[11px] font-medium text-slate-500 hover:text-red-700"
                  >
                    limpar
                  </button>
                </div>
              ) : (
                <span className="text-xs text-slate-500">Nenhuma área demarcada</span>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={() => {
                  setPendingHotkey(mapperState.toggleHotkey);
                  setHotkeyModalOpen(true);
                }}
                className="inline-flex h-9 items-center gap-1.5 whitespace-nowrap shrink-0 rounded-md border border-slate-300 bg-white px-4 text-xs font-semibold text-slate-800 transition-colors hover:border-teal-700 hover:bg-teal-50/50 hover:text-teal-900"
              >
                <Keyboard className="h-3.5 w-3.5" />
                set start/stop mapper hotkey...
              </button>

              <span className="text-xs text-slate-600">
                Hotkey:{' '}
                <strong className="font-mono font-semibold text-slate-900">
                  {mapperState.toggleHotkey || 'não definida'}
                </strong>
              </span>

              {mapperState.toggleHotkey && (
                <button
                  type="button"
                  onClick={() => onUpdateMapperState((prev) => ({ ...prev, toggleHotkey: '' }))}
                  className="text-xs font-medium text-slate-500 underline-offset-2 hover:text-red-700 hover:underline"
                >
                  limpar
                </button>
              )}
            </div>
          </div>

          <div className="flex flex-col items-end gap-2.5">
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => testImageFileRef.current?.click()}
                className="inline-flex h-9 items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 text-xs font-medium text-slate-700 hover:bg-slate-50"
              >
                <Upload className="h-3.5 w-3.5" />
                Analisar imagem
              </button>
              <button
                type="button"
                onClick={() => onToggleMapperActive()}
                className={`inline-flex h-9 items-center gap-1.5 whitespace-nowrap rounded-md px-4 text-xs font-semibold transition-colors ${
                  mapperActive
                    ? 'bg-rose-700 text-white hover:bg-rose-800'
                    : 'bg-slate-900 text-white hover:bg-slate-800'
                }`}
              >
                {mapperActive ? (
                  <>
                    <Square className="h-3.5 w-3.5 fill-current" />
                    Parar Mapper
                  </>
                ) : (
                  <>
                    <Play className="h-3.5 w-3.5" />
                    Iniciar Mapper
                  </>
                )}
              </button>
            </div>

            <div className="flex items-center gap-3 text-xs text-slate-600">
              <span className="inline-flex items-center gap-1.5">
                <span
                  className={`h-2 w-2 rounded-full ${
                    mapperActive
                      ? botPaused
                        ? 'bg-amber-500'
                        : 'bg-emerald-500'
                      : 'bg-slate-300'
                  }`}
                />
                {mapperActive
                  ? botPaused
                    ? 'Pausado com o bot'
                    : `Escaneando (${scanCount} ciclos)`
                  : 'Mapper desligado'}
              </span>
              <span className="font-mono tabular-nums text-slate-500">
                {Object.keys(mapperState.sqmTiles).length} SQMs · {mapperState.assets.length} assets
                · {mapperState.entities.length} mobs/npcs
              </span>
            </div>
          </div>
        </div>

        <div className="mt-5 flex flex-wrap items-center gap-x-6 gap-y-3 border-t border-slate-100 pt-4 text-xs text-slate-700">
          <div className="flex items-center gap-1.5 font-semibold text-slate-600">
            <SlidersHorizontal className="h-3.5 w-3.5" />
            Parâmetros
          </div>
          <label className="flex items-center gap-2">
            <span>SQM (px)</span>
            <input
              type="number"
              min={16}
              max={64}
              step={4}
              value={mapperState.tileSizePx}
              onChange={(e) =>
                onUpdateMapperState((prev) => ({
                  ...prev,
                  tileSizePx: Math.max(16, Math.min(64, Number(e.target.value) || 32)),
                }))
              }
              className="h-7 w-16 rounded border border-slate-300 px-2 font-mono text-xs tabular-nums focus:border-teal-700 focus:outline-none"
            />
          </label>
          <label className="flex items-center gap-2">
            <span>Intervalo (ms)</span>
            <input
              type="number"
              min={200}
              max={2000}
              step={100}
              value={mapperState.scanIntervalMs}
              onChange={(e) =>
                onUpdateMapperState((prev) => ({
                  ...prev,
                  scanIntervalMs: Math.max(200, Math.min(2000, Number(e.target.value) || 500)),
                }))
              }
              className="h-7 w-20 rounded border border-slate-300 px-2 font-mono text-xs tabular-nums focus:border-teal-700 focus:outline-none"
            />
          </label>
          <label className="flex items-center gap-2">
            <span>Sensibilidade</span>
            <input
              type="range"
              min={10}
              max={90}
              value={mapperState.sensitivity}
              onChange={(e) =>
                onUpdateMapperState((prev) => ({ ...prev, sensitivity: Number(e.target.value) }))
              }
              className="w-24 accent-teal-700"
            />
            <span className="w-7 font-mono tabular-nums text-slate-900">
              {mapperState.sensitivity}%
            </span>
          </label>
          <label className="inline-flex cursor-pointer items-center gap-1.5">
            <input
              type="checkbox"
              checked={mapperState.autoCatalogDrops}
              onChange={(e) =>
                onUpdateMapperState((prev) => ({ ...prev, autoCatalogDrops: e.target.checked }))
              }
              className="h-3.5 w-3.5 rounded border-slate-300 accent-teal-700"
            />
            Catalogar drops/itens
          </label>
          <label className="inline-flex cursor-pointer items-center gap-1.5">
            <input
              type="checkbox"
              checked={mapperState.autoCatalogMoving}
              onChange={(e) =>
                onUpdateMapperState((prev) => ({ ...prev, autoCatalogMoving: e.target.checked }))
              }
              className="h-3.5 w-3.5 rounded border-slate-300 accent-teal-700"
            />
            Rastrear entidades móveis
          </label>
          <button
            type="button"
            onClick={() => {
              onUpdateMapperState((prev) => ({
                ...prev,
                assets: [],
                entities: [],
                sqmTiles: {},
                nextAssetSeq: 1,
                nextEntitySeq: 1,
              }));
              prevPixelsRef.current = null;
              setScanCount(0);
              onLog('info', 'Mapper', 'Catálogo e mapa acumulado limpos.');
            }}
            className="ml-auto text-xs font-medium text-slate-500 hover:text-red-700"
          >
            Limpar mapa e catálogo
          </button>
        </div>

        {captureError && (
          <div className="mt-4 flex items-start gap-2 rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900">
            <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-700" />
            <span>{captureError}</span>
          </div>
        )}
      </section>

      {/* Section 2: Assets Catalogados */}
      <section className="rounded-lg border border-slate-200 bg-white p-6">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold text-slate-900">
              Assets Catalogados ({mapperState.assets.length})
            </h2>
            <p className="mt-0.5 text-xs text-slate-500">
              Cada asset recebe um ID estável (<span className="font-mono">A1, A2…</span>) exibido no HUD translúcido e referenciável nos scripts. Áreas já mapeadas nunca são sobrescritas.
            </p>
          </div>
          <button
            type="button"
            onClick={() => handleAddManualAsset(selectedSqm ?? undefined)}
            className="inline-flex h-8 items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 text-xs font-semibold text-slate-800 hover:border-teal-700 hover:text-teal-900"
          >
            <Plus className="h-3.5 w-3.5" />
            Adicionar asset
          </button>
        </div>

        <div className="mb-4 flex flex-wrap items-center gap-2.5">
          <div className="relative min-w-[200px] flex-1">
            <Search className="pointer-events-none absolute left-2.5 top-2 h-3.5 w-3.5 text-slate-400" />
            <input
              type="text"
              value={assetSearch}
              onChange={(e) => setAssetSearch(e.target.value)}
              placeholder="Buscar por ID (A1), nome, categoria ou XYZ…"
              className="h-8 w-full rounded-md border border-slate-300 pl-8 pr-3 text-xs focus:border-teal-700 focus:outline-none"
            />
          </div>
          <select
            value={assetCategoryFilter}
            onChange={(e) => setAssetCategoryFilter(e.target.value)}
            className="h-8 rounded-md border border-slate-300 bg-white px-2.5 text-xs text-slate-700 focus:border-teal-700 focus:outline-none"
          >
            <option value="all">Todas as categorias ({mapperState.assets.length})</option>
            {MAPPER_ASSET_CATEGORIES.map((c) => (
              <option key={c.value} value={c.value}>
                {c.label} ({assetCategoryCounts[c.value] ?? 0})
              </option>
            ))}
          </select>
          <select
            value={assetSort}
            onChange={(e) => setAssetSort(e.target.value as AssetSortMode)}
            className="h-8 rounded-md border border-slate-300 bg-white px-2.5 text-xs text-slate-700 focus:border-teal-700 focus:outline-none"
          >
            <option value="recent">Mais recentes</option>
            <option value="category">Por categoria (A–Z)</option>
            <option value="name">Por nome (A–Z)</option>
            <option value="sqm">Por posição XYZ</option>
          </select>
        </div>

        {filteredAssets.length === 0 ? (
          <div className="rounded-md border border-dashed border-slate-300 bg-slate-50 py-8 text-center text-xs text-slate-500">
            Nenhum asset catalogado ainda. Ative o mapper ou clique em &quot;Analisar imagem&quot; para detectar objetos, recursos e drops.
          </div>
        ) : (
          <div className="space-y-2.5">
            {filteredAssets.map((asset) => {
              const meta = getAssetCategoryMeta(asset.category);
              const isFocused = focusedItemId === asset.id;
              return (
                <div
                  key={asset.id}
                  className={`flex flex-wrap items-center gap-3 rounded-md border p-3 transition-colors ${
                    isFocused
                      ? 'border-teal-600 bg-teal-50/40'
                      : 'border-slate-200 bg-white hover:border-slate-300'
                  }`}
                >
                  <div
                    className="flex h-14 w-14 shrink-0 items-center justify-center overflow-hidden rounded-md border border-slate-300 bg-slate-900"
                    title={`Cor média ${asset.avgHex}`}
                  >
                    {asset.thumbnailDataUrl ? (
                      <img
                        src={asset.thumbnailDataUrl}
                        alt={asset.label}
                        className="h-full w-full object-cover"
                      />
                    ) : (
                      <span
                        className="h-6 w-6 rounded-full border border-white/70"
                        style={{ backgroundColor: meta.stroke }}
                      />
                    )}
                  </div>

                  <div className="min-w-[200px] flex-1 space-y-1.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() => void handleCopyShortId(asset.shortId)}
                        title="Copiar ID para usar em script"
                        className="inline-flex items-center gap-1 rounded bg-slate-900 px-2 py-0.5 font-mono text-[11px] font-bold text-white hover:bg-teal-700"
                      >
                        {copiedId === asset.shortId ? (
                          <Check className="h-2.5 w-2.5 text-emerald-300" />
                        ) : (
                          <Copy className="h-2.5 w-2.5 opacity-70" />
                        )}
                        {asset.shortId}
                      </button>
                      <input
                        type="text"
                        value={asset.label}
                        onChange={(e) =>
                          onUpdateMapperState((prev) => ({
                            ...prev,
                            assets: prev.assets.map((a) =>
                              a.id === asset.id ? { ...a, label: e.target.value } : a
                            ),
                          }))
                        }
                        className="h-7 w-40 rounded border border-slate-300 px-2 text-xs font-semibold text-slate-900 focus:border-teal-700 focus:outline-none"
                      />
                      <span
                        className={`inline-flex items-center rounded border px-2 py-0.5 text-[10px] font-semibold ${meta.badgeClass}`}
                      >
                        {meta.label}
                      </span>
                      <span className="inline-flex items-center gap-1 font-mono text-[11px] tabular-nums text-slate-700">
                        <MapPin className="h-3 w-3 text-slate-400" />
                        XYZ ({asset.sqmX}, {asset.sqmY}, {asset.z ?? 0})
                      </span>
                      <span className="font-mono text-[10px] tabular-nums text-slate-400">
                        {asset.confidence}% · {asset.seenCount}x
                      </span>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 text-xs">
                      <select
                        value={asset.category}
                        onChange={(e) => {
                          const cat = e.target.value as MapperAssetCategory;
                          const nextMeta = getAssetCategoryMeta(cat);
                          onUpdateMapperState((prev) => ({
                            ...prev,
                            assets: prev.assets.map((a) =>
                              a.id === asset.id
                                ? { ...a, category: cat, scriptAction: nextMeta.defaultAction }
                                : a
                            ),
                          }));
                        }}
                        className="h-7 rounded border border-slate-300 bg-white px-2 text-[11px] text-slate-700"
                      >
                        {MAPPER_ASSET_CATEGORIES.map((c) => (
                          <option key={c.value} value={c.value}>
                            {c.label}
                          </option>
                        ))}
                      </select>

                      <select
                        value={asset.scriptAction}
                        onChange={(e) =>
                          onUpdateMapperState((prev) => ({
                            ...prev,
                            assets: prev.assets.map((a) =>
                              a.id === asset.id
                                ? { ...a, scriptAction: e.target.value as MapperScriptActionType }
                                : a
                            ),
                          }))
                        }
                        className="h-7 rounded border border-slate-300 bg-white px-2 text-[11px] text-slate-700"
                      >
                        {MAPPER_SCRIPT_ACTIONS.map((act) => (
                          <option key={act.value} value={act.value}>
                            {act.label}
                          </option>
                        ))}
                      </select>

                      <input
                        type="text"
                        value={asset.actionParam}
                        onChange={(e) =>
                          onUpdateMapperState((prev) => ({
                            ...prev,
                            assets: prev.assets.map((a) =>
                              a.id === asset.id ? { ...a, actionParam: e.target.value } : a
                            ),
                          }))
                        }
                        placeholder="Parâm. script (hotkey, ferramenta…)"
                        className="h-7 w-48 rounded border border-slate-300 px-2 text-[11px] text-slate-700 focus:border-teal-700 focus:outline-none"
                      />

                      <select
                        value={asset.linkedGameItemId}
                        onChange={(e) =>
                          onUpdateMapperState((prev) => ({
                            ...prev,
                            assets: prev.assets.map((a) =>
                              a.id === asset.id ? { ...a, linkedGameItemId: e.target.value } : a
                            ),
                          }))
                        }
                        className="h-7 max-w-[155px] rounded border border-slate-300 bg-white px-2 text-[11px] text-slate-700"
                      >
                        <option value="">Item CEI (opcional)</option>
                        {config.gameItems.map((it) => (
                          <option key={it.id} value={it.id}>
                            {it.name} ({it.id})
                          </option>
                        ))}
                      </select>

                      <select
                        value={asset.linkedElementId}
                        onChange={(e) =>
                          onUpdateMapperState((prev) => ({
                            ...prev,
                            assets: prev.assets.map((a) =>
                              a.id === asset.id ? { ...a, linkedElementId: e.target.value } : a
                            ),
                          }))
                        }
                        className="h-7 max-w-[155px] rounded border border-slate-300 bg-white px-2 text-[11px] text-slate-700"
                      >
                        <option value="">Elemento CB (opcional)</option>
                        {config.essentialElements.map((el) => (
                          <option key={el.id} value={el.id}>
                            {el.name}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>

                  <div className="flex shrink-0 items-center gap-1">
                    <button
                      type="button"
                      onClick={() => {
                        setFocusedItemId(isFocused ? null : asset.id);
                        setSelectedSqm({ sqmX: asset.sqmX, sqmY: asset.sqmY, z: asset.z ?? 0 });
                      }}
                      title="Destacar no mapa"
                      className={`rounded-md border p-1.5 transition-colors ${
                        isFocused
                          ? 'border-teal-700 bg-teal-700 text-white'
                          : 'border-slate-300 bg-white text-slate-600 hover:bg-slate-50'
                      }`}
                    >
                      <MapPin className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        onUpdateMapperState((prev) => ({
                          ...prev,
                          assets: prev.assets.filter((a) => a.id !== asset.id),
                        }))
                      }
                      title="Remover asset"
                      className="rounded-md border border-slate-300 bg-white p-1.5 text-slate-500 hover:border-red-300 hover:bg-red-50 hover:text-red-700"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Section 3: Mobs e NPCs Catalogados */}
      <section className="rounded-lg border border-slate-200 bg-white p-6">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold text-slate-900">
              Mobs e NPCs Catalogados ({mapperState.entities.length})
            </h2>
            <p className="mt-0.5 text-xs text-slate-500">
              Entidades móveis rastreadas com ID estável (<span className="font-mono">E1, E2…</span>), posição XYZ atualizada e trilha de movimento em tempo real.
            </p>
          </div>
          <button
            type="button"
            onClick={() => handleAddManualEntity(selectedSqm ?? undefined)}
            className="inline-flex h-8 items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 text-xs font-semibold text-slate-800 hover:border-teal-700 hover:text-teal-900"
          >
            <Plus className="h-3.5 w-3.5" />
            Adicionar mob/NPC
          </button>
        </div>

        <div className="mb-4 flex flex-wrap items-center gap-2.5">
          <div className="relative min-w-[200px] flex-1">
            <Search className="pointer-events-none absolute left-2.5 top-2 h-3.5 w-3.5 text-slate-400" />
            <input
              type="text"
              value={entitySearch}
              onChange={(e) => setEntitySearch(e.target.value)}
              placeholder="Buscar por ID (E1), mob, NPC ou XYZ…"
              className="h-8 w-full rounded-md border border-slate-300 pl-8 pr-3 text-xs focus:border-teal-700 focus:outline-none"
            />
          </div>
          <select
            value={entityKindFilter}
            onChange={(e) => setEntityKindFilter(e.target.value)}
            className="h-8 rounded-md border border-slate-300 bg-white px-2.5 text-xs text-slate-700 focus:border-teal-700 focus:outline-none"
          >
            <option value="all">Todos ({mapperState.entities.length})</option>
            <option value="moving">
              Em movimento ({mapperState.entities.filter((e) => e.isMoving).length})
            </option>
            {MAPPER_ENTITY_KINDS.map((k) => (
              <option key={k.value} value={k.value}>
                {k.label} ({entityKindCounts[k.value] ?? 0})
              </option>
            ))}
          </select>
          <select
            value={entitySort}
            onChange={(e) => setEntitySort(e.target.value as EntitySortMode)}
            className="h-8 rounded-md border border-slate-300 bg-white px-2.5 text-xs text-slate-700 focus:border-teal-700 focus:outline-none"
          >
            <option value="recent">Mais recentes</option>
            <option value="kind">Por tipo (A–Z)</option>
            <option value="name">Por nome (A–Z)</option>
            <option value="sqm">Por posição XYZ</option>
          </select>
        </div>

        {filteredEntities.length === 0 ? (
          <div className="rounded-md border border-dashed border-slate-300 bg-slate-50 py-8 text-center text-xs text-slate-500">
            Nenhum mob ou NPC catalogado ainda. Ao ativar o mapper, entidades em movimento são rastreadas automaticamente com seus IDs.
          </div>
        ) : (
          <div className="space-y-2.5">
            {filteredEntities.map((ent) => {
              const meta = getEntityKindMeta(ent.kind);
              const isFocused = focusedItemId === ent.id;
              return (
                <div
                  key={ent.id}
                  className={`flex flex-wrap items-center gap-3 rounded-md border p-3 transition-colors ${
                    isFocused
                      ? 'border-teal-600 bg-teal-50/40'
                      : 'border-slate-200 bg-white hover:border-slate-300'
                  }`}
                >
                  <div
                    className="flex h-14 w-14 shrink-0 items-center justify-center overflow-hidden rounded-md border border-slate-300 bg-slate-900"
                    title={`Cor média ${ent.avgHex}`}
                  >
                    {ent.thumbnailDataUrl ? (
                      <img
                        src={ent.thumbnailDataUrl}
                        alt={ent.label}
                        className="h-full w-full object-cover"
                      />
                    ) : (
                      <span
                        className="h-6 w-6 rounded-full border-2 border-white/80"
                        style={{ backgroundColor: meta.stroke }}
                      />
                    )}
                  </div>

                  <div className="min-w-[200px] flex-1 space-y-1.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() => void handleCopyShortId(ent.shortId)}
                        title="Copiar ID para usar em script"
                        className="inline-flex items-center gap-1 rounded bg-rose-700 px-2 py-0.5 font-mono text-[11px] font-bold text-white hover:bg-rose-800"
                      >
                        {copiedId === ent.shortId ? (
                          <Check className="h-2.5 w-2.5 text-emerald-200" />
                        ) : (
                          <Copy className="h-2.5 w-2.5 opacity-80" />
                        )}
                        {ent.shortId}
                      </button>
                      <input
                        type="text"
                        value={ent.label}
                        onChange={(e) =>
                          onUpdateMapperState((prev) => ({
                            ...prev,
                            entities: prev.entities.map((item) =>
                              item.id === ent.id ? { ...item, label: e.target.value } : item
                            ),
                          }))
                        }
                        className="h-7 w-40 rounded border border-slate-300 px-2 text-xs font-semibold text-slate-900 focus:border-teal-700 focus:outline-none"
                      />
                      <span
                        className={`inline-flex items-center rounded border px-2 py-0.5 text-[10px] font-semibold ${meta.badgeClass}`}
                      >
                        {meta.label}
                      </span>
                      <span className="inline-flex items-center gap-1 font-mono text-[11px] tabular-nums text-slate-700">
                        <MapPin className="h-3 w-3 text-slate-400" />
                        XYZ ({ent.sqmX}, {ent.sqmY}, {ent.z ?? 0})
                      </span>
                      <span className="font-mono text-[10px] tabular-nums text-slate-400">
                        Δ({ent.velocitySqmX},{ent.velocitySqmY}) · trilha {ent.trail.length}
                      </span>
                      {ent.isMoving && (
                        <span className="inline-flex items-center gap-0.5 rounded bg-rose-100 px-1.5 py-0.5 text-[10px] font-semibold text-rose-800">
                          <Move className="h-2.5 w-2.5" /> Em movimento
                        </span>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-2 text-xs">
                      <select
                        value={ent.kind}
                        onChange={(e) => {
                          const kind = e.target.value as MapperEntityKind;
                          const nextMeta = getEntityKindMeta(kind);
                          onUpdateMapperState((prev) => ({
                            ...prev,
                            entities: prev.entities.map((item) =>
                              item.id === ent.id
                                ? { ...item, kind, scriptAction: nextMeta.defaultAction }
                                : item
                            ),
                          }))
                        }}
                        className="h-7 rounded border border-slate-300 bg-white px-2 text-[11px] text-slate-700"
                      >
                        {MAPPER_ENTITY_KINDS.map((k) => (
                          <option key={k.value} value={k.value}>
                            {k.label}
                          </option>
                        ))}
                      </select>

                      <select
                        value={ent.scriptAction}
                        onChange={(e) =>
                          onUpdateMapperState((prev) => ({
                            ...prev,
                            entities: prev.entities.map((item) =>
                              item.id === ent.id
                                ? { ...item, scriptAction: e.target.value as MapperScriptActionType }
                                : item
                            ),
                          }))
                        }
                        className="h-7 rounded border border-slate-300 bg-white px-2 text-[11px] text-slate-700"
                      >
                        {MAPPER_SCRIPT_ACTIONS.map((act) => (
                          <option key={act.value} value={act.value}>
                            {act.label}
                          </option>
                        ))}
                      </select>

                      <input
                        type="text"
                        value={ent.actionParam}
                        onChange={(e) =>
                          onUpdateMapperState((prev) => ({
                            ...prev,
                            entities: prev.entities.map((item) =>
                              item.id === ent.id ? { ...item, actionParam: e.target.value } : item
                            ),
                          }))
                        }
                        placeholder="Parâm. (hotkey ataque, distância…)"
                        className="h-7 w-48 rounded border border-slate-300 px-2 text-[11px] text-slate-700 focus:border-teal-700 focus:outline-none"
                      />

                      <select
                        value={ent.linkedGameItemId}
                        onChange={(e) =>
                          onUpdateMapperState((prev) => ({
                            ...prev,
                            entities: prev.entities.map((item) =>
                              item.id === ent.id
                                ? { ...item, linkedGameItemId: e.target.value }
                                : item
                            ),
                          }))
                        }
                        className="h-7 max-w-[155px] rounded border border-slate-300 bg-white px-2 text-[11px] text-slate-700"
                      >
                        <option value="">Loot CEI (opcional)</option>
                        {config.gameItems.map((it) => (
                          <option key={it.id} value={it.id}>
                            {it.name} ({it.id})
                          </option>
                        ))}
                      </select>

                      <select
                        value={ent.linkedElementId}
                        onChange={(e) =>
                          onUpdateMapperState((prev) => ({
                            ...prev,
                            entities: prev.entities.map((item) =>
                              item.id === ent.id
                                ? { ...item, linkedElementId: e.target.value }
                                : item
                            ),
                          }))
                        }
                        className="h-7 max-w-[155px] rounded border border-slate-300 bg-white px-2 text-[11px] text-slate-700"
                      >
                        <option value="">Elemento CB (opcional)</option>
                        {config.essentialElements.map((el) => (
                          <option key={el.id} value={el.id}>
                            {el.name}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>

                  <div className="flex shrink-0 items-center gap-1">
                    <button
                      type="button"
                      onClick={() => {
                        setFocusedItemId(isFocused ? null : ent.id);
                        setSelectedSqm({ sqmX: ent.sqmX, sqmY: ent.sqmY, z: ent.z ?? 0 });
                      }}
                      title="Destacar no mapa"
                      className={`rounded-md border p-1.5 transition-colors ${
                        isFocused
                          ? 'border-teal-700 bg-teal-700 text-white'
                          : 'border-slate-300 bg-white text-slate-600 hover:bg-slate-50'
                      }`}
                    >
                      <MapPin className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        onUpdateMapperState((prev) => ({
                          ...prev,
                          entities: prev.entities.filter((item) => item.id !== ent.id),
                        }))
                      }
                      title="Remover entidade"
                      className="rounded-md border border-slate-300 bg-white p-1.5 text-slate-500 hover:border-red-300 hover:bg-red-50 hover:text-red-700"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Section 4: Previsualização Interativa do Mapa + Botão ON/OFF Highlight HUD Translúcido */}
      <section className="rounded-lg border border-slate-200 bg-white p-6">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="flex items-center gap-2 text-base font-semibold text-slate-900">
              <Compass className="h-4 w-4 text-teal-700" />
              Pré-visualização Interativa do Mapa (Pan, Zoom & Player em Tempo Real)
            </h2>
            <p className="mt-0.5 text-xs text-slate-500">
              Explore todas as áreas acumuladas sem sobrescrever regiões já mapeadas. Arraste em todas as direções, dê zoom in/out e acompanhe o player em tempo real.
            </p>
          </div>
          {mapperState.scanArea && (
            <button
              type="button"
              onClick={() => void runSingleScanPass()}
              className="inline-flex h-8 items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              <Scan className="h-3.5 w-3.5" />
              Escanear quadro agora
            </button>
          )}
        </div>

        <InteractiveWorldMap
          mapperState={mapperState}
          mapperActive={mapperActive}
          focusedItemId={focusedItemId}
          selectedSqm={selectedSqm}
          onSelectSqm={setSelectedSqm}
          onToggleSqmWalkable={handleToggleSqmWalkable}
          onToggleHighlightHud={() => {
            onUpdateMapperState((prev) => {
              const next = !prev.highlightHudEnabled;
              onLog(
                next ? 'success' : 'info',
                'HUD Highlight',
                next
                  ? 'HUD translúcido ativado com highlight e IDs de todas as estruturas catalogadas.'
                  : 'HUD translúcido desligado.'
              );
              return { ...prev, highlightHudEnabled: next };
            });
          }}
          onMovePlayerPos={handleMovePlayerPos}
          onAddManualAsset={handleAddManualAsset}
          onAddManualEntity={handleAddManualEntity}
        />

        {/* Compact Live Scan Feed underneath for visual verification */}
        {mapperState.scanArea && (
          <div className="mt-5 border-t border-slate-100 pt-4">
            <div className="mb-2 flex items-center justify-between text-[11px] font-medium text-slate-500">
              <span>Leitura ao vivo da scan area (com IDs e highlight)</span>
              <span className="font-mono tabular-nums">
                {sourceMode === 'stream'
                  ? 'AO VIVO'
                  : sourceMode === 'native'
                    ? 'PONTE NATIVA'
                    : sourceMode === 'image'
                      ? 'IMAGEM DE CENA'
                      : 'STANDBY'}
              </span>
            </div>
            <div className="flex items-center justify-center overflow-hidden rounded-md border border-slate-300 bg-slate-950">
              <canvas
                ref={previewCanvasRef}
                className="block h-auto w-auto max-h-[280px] max-w-full"
              />
            </div>
          </div>
        )}
      </section>

      {/* Scan Area Modal */}
      <MapperScanAreaModal
        isOpen={scanModalOpen}
        linkedAppLabel={linkedAppLabel}
        existingRegion={mapperState.scanArea}
        onClose={() => setScanModalOpen(false)}
        onSave={(region) => {
          onUpdateMapperState((prev) => ({ ...prev, scanArea: region }));
          prevPixelsRef.current = null;
          onLog(
            'success',
            'Mapper',
            `Scan area definida: ${region.width}×${region.height}px em (${region.x}, ${region.y}).`
          );
        }}
      />

      {/* Start/Stop Mapper Hotkey Modal */}
      {hotkeyModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-[2px]"
          role="dialog"
          aria-modal="true"
          onClick={(e) => {
            if (e.target === e.currentTarget) setHotkeyModalOpen(false);
          }}
        >
          <div className="w-full max-w-md rounded-lg border border-slate-200 bg-white shadow-xl">
            <div className="flex items-center justify-between border-b border-slate-200 px-5 py-3.5">
              <h3 className="text-sm font-semibold text-slate-900">set start/stop mapper hotkey</h3>
              <button
                type="button"
                onClick={() => setHotkeyModalOpen(false)}
                className="rounded p-1 text-slate-500 hover:bg-slate-100"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="space-y-3 px-5 py-5 text-center">
              <p className="text-xs text-slate-600">
                Pressione a tecla ou combinação desejada para ligar e desligar o Mapper.
              </p>
              <div className="rounded-md border border-dashed border-teal-500 bg-teal-50/50 py-4 font-mono text-lg font-bold text-teal-900">
                {pendingHotkey || 'Aguardando tecla…'}
              </div>
              <p className="text-[11px] text-slate-400">Pressione Esc para cancelar.</p>
            </div>
            <div className="flex items-center justify-end gap-2 border-t border-slate-200 px-5 py-3">
              <button
                type="button"
                onClick={() => setHotkeyModalOpen(false)}
                className="rounded-md px-3.5 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-100"
              >
                Cancelar
              </button>
              <button
                type="button"
                disabled={!pendingHotkey}
                onClick={() => {
                  onUpdateMapperState((prev) => ({ ...prev, toggleHotkey: pendingHotkey }));
                  setHotkeyModalOpen(false);
                  onLog(
                    'info',
                    'Mapper',
                    `Hotkey start/stop mapper definida para "${pendingHotkey}".`
                  );
                }}
                className="rounded-md bg-teal-700 px-4 py-1.5 text-xs font-semibold text-white hover:bg-teal-800 disabled:opacity-45"
              >
                Salvar hotkey
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
