import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ZoomIn,
  ZoomOut,
  LocateFixed,
  Eye,
  EyeOff,
  ArrowUp,
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  Layers,
} from 'lucide-react';
import { MapperAssetRecord, MapperConfigState, MapperEntityRecord } from '../types';
import { getAssetCategoryMeta, getEntityKindMeta } from '../utils/mapperVision';

interface InteractiveWorldMapProps {
  mapperState: MapperConfigState;
  mapperActive: boolean;
  focusedItemId: string | null;
  selectedSqm: { sqmX: number; sqmY: number; z: number } | null;
  onSelectSqm: (sqm: { sqmX: number; sqmY: number; z: number }) => void;
  onToggleSqmWalkable: (sqmX: number, sqmY: number, z: number) => void;
  onToggleHighlightHud: () => void;
  onMovePlayerPos: (dx: number, dy: number, dz?: number) => void;
  onAddManualAsset: (sqm: { sqmX: number; sqmY: number; z: number }) => void;
  onAddManualEntity: (sqm: { sqmX: number; sqmY: number; z: number }) => void;
}

const MIN_ZOOM = 0.45;
const MAX_ZOOM = 3.5;

export const InteractiveWorldMap: React.FC<InteractiveWorldMapProps> = ({
  mapperState,
  mapperActive,
  focusedItemId,
  selectedSqm,
  onSelectSqm,
  onToggleSqmWalkable,
  onToggleHighlightHud,
  onMovePlayerPos,
  onAddManualAsset,
  onAddManualEntity,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [zoom, setZoom] = useState(1.25);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [isDragging, setIsDragging] = useState(false);
  const dragStartRef = useRef<{ x: number; y: number; panX: number; panY: number; moved: boolean } | null>(
    null
  );
  const [canvasSize, setCanvasSize] = useState({ width: 880, height: 390 });
  const [pulsePhase, setPulsePhase] = useState(0);

  const activeZ = mapperState.playerPos.z;
  const tilePx = 28 * zoom;

  // Responsive container resize
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const updateSize = () => {
      const rect = el.getBoundingClientRect();
      if (rect.width > 120) {
        setCanvasSize({ width: Math.round(rect.width), height: 400 });
      }
    };
    updateSize();
    const ro = new ResizeObserver(updateSize);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // Gentle pulse for real-time player marker while mapper is active
  useEffect(() => {
    if (!mapperActive && !mapperState.highlightHudEnabled) return;
    const id = window.setInterval(() => {
      setPulsePhase((p) => (p + 1) % 20);
    }, 180);
    return () => window.clearInterval(id);
  }, [mapperActive, mapperState.highlightHudEnabled]);

  const centerOnPlayer = useCallback(() => {
    setPan({ x: 0, y: 0 });
  }, []);

  const worldToScreen = useCallback(
    (wx: number, wy: number) => {
      const cx = canvasSize.width / 2 + pan.x;
      const cy = canvasSize.height / 2 + pan.y;
      return {
        sx: cx + (wx - mapperState.playerPos.x) * tilePx,
        sy: cy + (wy - mapperState.playerPos.y) * tilePx,
      };
    },
    [canvasSize.width, canvasSize.height, pan.x, pan.y, mapperState.playerPos.x, mapperState.playerPos.y, tilePx]
  );

  const screenToWorld = useCallback(
    (sx: number, sy: number) => {
      const cx = canvasSize.width / 2 + pan.x;
      const cy = canvasSize.height / 2 + pan.y;
      return {
        wx: Math.round((sx - cx) / tilePx + mapperState.playerPos.x),
        wy: Math.round((sy - cy) / tilePx + mapperState.playerPos.y),
      };
    },
    [canvasSize.width, canvasSize.height, pan.x, pan.y, mapperState.playerPos.x, mapperState.playerPos.y, tilePx]
  );

  // Render full accumulated world map for floor activeZ
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = canvasSize.width * dpr;
    canvas.height = canvasSize.height * dpr;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.save();
    ctx.scale(dpr, dpr);

    // Unexplored fog background
    ctx.fillStyle = '#0b1220';
    ctx.fillRect(0, 0, canvasSize.width, canvasSize.height);

    // Subtle world grid lines
    const topLeft = screenToWorld(0, 0);
    const botRight = screenToWorld(canvasSize.width, canvasSize.height);
    const minX = topLeft.wx - 1;
    const maxX = botRight.wx + 1;
    const minY = topLeft.wy - 1;
    const maxY = botRight.wy + 1;

    ctx.strokeStyle = 'rgba(148, 163, 184, 0.08)';
    ctx.lineWidth = 1;
    for (let wx = minX; wx <= maxX; wx += 1) {
      const { sx } = worldToScreen(wx, 0);
      ctx.beginPath();
      ctx.moveTo(sx - tilePx / 2, 0);
      ctx.lineTo(sx - tilePx / 2, canvasSize.height);
      ctx.stroke();
    }
    for (let wy = minY; wy <= maxY; wy += 1) {
      const { sy } = worldToScreen(0, wy);
      ctx.beginPath();
      ctx.moveTo(0, sy - tilePx / 2);
      ctx.lineTo(canvasSize.width, sy - tilePx / 2);
      ctx.stroke();
    }

    // Draw mapped tiles (append-only accumulated map)
    for (const tile of Object.values(mapperState.sqmTiles)) {
      if ((tile.z ?? 0) !== activeZ) continue;
      if (tile.sqmX < minX || tile.sqmX > maxX || tile.sqmY < minY || tile.sqmY > maxY) continue;
      const { sx, sy } = worldToScreen(tile.sqmX, tile.sqmY);
      const x = sx - tilePx / 2;
      const y = sy - tilePx / 2;

      ctx.fillStyle = tile.walkable ? tile.lastColorHex || '#1e293b' : '#334155';
      ctx.globalAlpha = tile.walkable ? 0.92 : 0.72;
      ctx.fillRect(x + 0.5, y + 0.5, tilePx - 1, tilePx - 1);
      ctx.globalAlpha = 1;

      if (!tile.walkable) {
        ctx.strokeStyle = 'rgba(248, 113, 113, 0.45)';
        ctx.lineWidth = 1;
        ctx.strokeRect(x + 1.5, y + 1.5, tilePx - 3, tilePx - 3);
      }
    }

    // Draw coordinate tick numbers every 5 SQMs when zoomed sufficiently
    if (tilePx >= 16) {
      ctx.fillStyle = 'rgba(148, 163, 184, 0.45)';
      ctx.font = '500 9px "JetBrains Mono", monospace';
      for (let wx = minX; wx <= maxX; wx += 1) {
        if (wx % 5 !== 0) continue;
        const { sx } = worldToScreen(wx, 0);
        ctx.fillText(String(wx), sx - 6, 12);
      }
      for (let wy = minY; wy <= maxY; wy += 1) {
        if (wy % 5 !== 0) continue;
        const { sy } = worldToScreen(0, wy);
        ctx.fillText(String(wy), 6, sy + 3);
      }
    }

    // Selected SQM highlight
    if (selectedSqm && selectedSqm.z === activeZ) {
      const { sx, sy } = worldToScreen(selectedSqm.sqmX, selectedSqm.sqmY);
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 2;
      ctx.strokeRect(sx - tilePx / 2, sy - tilePx / 2, tilePx, tilePx);
    }

    // Helper for crisp translucent HUD tag
    const drawHighlightBadge = (
      text: string,
      cx: number,
      cy: number,
      color: string,
      isFocused: boolean
    ) => {
      const pad = isFocused ? 4 : 2;
      const box = tilePx + pad * 2;
      ctx.save();
      ctx.fillStyle = `${color}2b`; // translucent fill
      ctx.strokeStyle = color;
      ctx.lineWidth = isFocused ? 3 : 2;
      ctx.fillRect(cx - box / 2, cy - box / 2, box, box);
      ctx.strokeRect(cx - box / 2, cy - box / 2, box, box);

      ctx.font = '700 10px "JetBrains Mono", monospace';
      const tw = ctx.measureText(text).width;
      const lx = cx - tw / 2 - 4;
      const ly = cy - box / 2 - 14;
      ctx.fillStyle = color;
      ctx.fillRect(lx, ly, tw + 8, 13);
      ctx.fillStyle = '#ffffff';
      ctx.fillText(text, lx + 4, ly + 10);
      ctx.restore();
    };

    // Draw cataloged assets on active floor Z
    const assetsOnFloor = mapperState.assets.filter((a) => (a.z ?? 0) === activeZ);
    assetsOnFloor.forEach((asset: MapperAssetRecord) => {
      const { sx, sy } = worldToScreen(asset.sqmX, asset.sqmY);
      const meta = getAssetCategoryMeta(asset.category);
      const isFocused = focusedItemId === asset.id;

      if (mapperState.highlightHudEnabled) {
        drawHighlightBadge(asset.shortId || 'A?', sx, sy, meta.stroke, isFocused);
      } else {
        ctx.save();
        ctx.fillStyle = meta.stroke;
        ctx.strokeStyle = isFocused ? '#ffffff' : 'rgba(255,255,255,0.85)';
        ctx.lineWidth = isFocused ? 2.5 : 1.25;
        ctx.beginPath();
        ctx.arc(sx, sy, Math.max(4, tilePx * 0.3), 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();

        if (tilePx >= 24 || isFocused) {
          ctx.font = '700 9px "JetBrains Mono", monospace';
          ctx.fillStyle = '#ffffff';
          ctx.textAlign = 'center';
          ctx.fillText(asset.shortId || 'A', sx, sy - tilePx * 0.36);
          ctx.textAlign = 'left';
        }
        ctx.restore();
      }
    });

    // Draw cataloged entities (mobs/NPCs) & movement trails on active floor Z
    const entitiesOnFloor = mapperState.entities.filter((e) => (e.z ?? 0) === activeZ);
    entitiesOnFloor.forEach((ent: MapperEntityRecord) => {
      const meta = getEntityKindMeta(ent.kind);
      const isFocused = focusedItemId === ent.id;

      // Movement trail
      if (ent.trail.length > 1) {
        ctx.save();
        ctx.strokeStyle = meta.stroke;
        ctx.globalAlpha = 0.65;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ent.trail.forEach((pt, idx) => {
          const { sx: tx, sy: ty } = worldToScreen(pt.sqmX, pt.sqmY);
          if (idx === 0) ctx.moveTo(tx, ty);
          else ctx.lineTo(tx, ty);
        });
        ctx.stroke();
        ctx.restore();
      }

      const { sx, sy } = worldToScreen(ent.sqmX, ent.sqmY);
      if (mapperState.highlightHudEnabled) {
        drawHighlightBadge(ent.shortId || 'E?', sx, sy, meta.stroke, isFocused);
      } else {
        ctx.save();
        ctx.fillStyle = meta.stroke;
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = isFocused ? 3 : 1.75;
        ctx.beginPath();
        ctx.arc(sx, sy, Math.max(5, tilePx * 0.36), 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();

        if (tilePx >= 22 || isFocused) {
          ctx.font = '700 9px "JetBrains Mono", monospace';
          ctx.fillStyle = '#ffffff';
          ctx.textAlign = 'center';
          ctx.fillText(ent.shortId || 'E', sx, sy + tilePx * 0.56);
          ctx.textAlign = 'left';
        }
        ctx.restore();
      }
    });

    // Draw real-time player marker
    const playerScreen = worldToScreen(mapperState.playerPos.x, mapperState.playerPos.y);
    const pulseRadius = Math.max(8, tilePx * 0.45) + (pulsePhase % 10) * 1.1;
    ctx.save();
    ctx.strokeStyle = 'rgba(45, 212, 191, 0.55)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(playerScreen.sx, playerScreen.sy, pulseRadius, 0, Math.PI * 2);
    ctx.stroke();

    ctx.fillStyle = '#14b8a6';
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.arc(playerScreen.sx, playerScreen.sy, Math.max(6, tilePx * 0.32), 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    ctx.font = '700 10px "JetBrains Mono", monospace';
    const pTag = `PLAYER (${mapperState.playerPos.x},${mapperState.playerPos.y},${mapperState.playerPos.z})`;
    const pw = ctx.measureText(pTag).width;
    ctx.fillStyle = 'rgba(13, 148, 136, 0.92)';
    ctx.fillRect(playerScreen.sx - pw / 2 - 5, playerScreen.sy - tilePx * 0.72 - 14, pw + 10, 15);
    ctx.fillStyle = '#ffffff';
    ctx.fillText(pTag, playerScreen.sx - pw / 2, playerScreen.sy - tilePx * 0.72 - 3);
    ctx.restore();

    ctx.restore();
  }, [
    canvasSize,
    mapperState.sqmTiles,
    mapperState.assets,
    mapperState.entities,
    mapperState.playerPos,
    mapperState.highlightHudEnabled,
    activeZ,
    tilePx,
    focusedItemId,
    selectedSqm,
    pulsePhase,
    worldToScreen,
    screenToWorld,
  ]);

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    (e.target as HTMLCanvasElement).setPointerCapture(e.pointerId);
    setIsDragging(true);
    dragStartRef.current = {
      x: e.clientX,
      y: e.clientY,
      panX: pan.x,
      panY: pan.y,
      moved: false,
    };
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!isDragging || !dragStartRef.current) return;
    const dx = e.clientX - dragStartRef.current.x;
    const dy = e.clientY - dragStartRef.current.y;
    if (Math.hypot(dx, dy) > 4) {
      dragStartRef.current.moved = true;
    }
    setPan({ x: dragStartRef.current.panX + dx, y: dragStartRef.current.panY + dy });
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const start = dragStartRef.current;
    setIsDragging(false);
    dragStartRef.current = null;
    if (start && !start.moved) {
      const bounds = (e.target as HTMLCanvasElement).getBoundingClientRect();
      const { wx, wy } = screenToWorld(e.clientX - bounds.left, e.clientY - bounds.top);
      onSelectSqm({ sqmX: wx, sqmY: wy, z: activeZ });
    }
  };

  const handleDoubleClick = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const bounds = (e.target as HTMLCanvasElement).getBoundingClientRect();
    const { wx, wy } = screenToWorld(e.clientX - bounds.left, e.clientY - bounds.top);
    onToggleSqmWalkable(wx, wy, activeZ);
  };

  const handleWheel = (e: React.WheelEvent<HTMLCanvasElement>) => {
    e.preventDefault();
    const factor = e.deltaY < 0 ? 1.15 : 0.87;
    setZoom((z) => Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, Math.round(z * factor * 100) / 100)));
  };

  const mappedOnFloor = Object.values(mapperState.sqmTiles).filter(
    (t) => (t.z ?? 0) === activeZ
  ).length;

  return (
    <div className="space-y-3">
      {/* Toolbar: Zoom, Pan reset, Player XYZ/Z control */}
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() => setZoom((z) => Math.min(MAX_ZOOM, Math.round((z + 0.25) * 100) / 100))}
            className="inline-flex h-8 items-center gap-1 rounded-md border border-slate-300 bg-white px-2.5 font-medium text-slate-700 hover:bg-slate-50"
            title="Zoom in"
          >
            <ZoomIn className="h-3.5 w-3.5" />
            Zoom +
          </button>
          <button
            type="button"
            onClick={() => setZoom((z) => Math.max(MIN_ZOOM, Math.round((z - 0.25) * 100) / 100))}
            className="inline-flex h-8 items-center gap-1 rounded-md border border-slate-300 bg-white px-2.5 font-medium text-slate-700 hover:bg-slate-50"
            title="Zoom out"
          >
            <ZoomOut className="h-3.5 w-3.5" />
            Zoom −
          </button>
          <button
            type="button"
            onClick={centerOnPlayer}
            className="inline-flex h-8 items-center gap-1 rounded-md border border-slate-300 bg-white px-2.5 font-medium text-slate-700 hover:bg-slate-50"
            title="Centralizar no Player"
          >
            <LocateFixed className="h-3.5 w-3.5" />
            Centralizar Player
          </button>
          <span className="ml-1 font-mono text-[11px] tabular-nums text-slate-500">
            {Math.round(zoom * 100)}% · {mappedOnFloor} SQMs mapeados (Z={activeZ})
          </span>
        </div>

        {/* Manual Player Position / Floor Z adjustment */}
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="text-[11px] font-medium text-slate-500">Posição Player:</span>
          <div className="inline-flex items-center rounded-md border border-slate-300 bg-white">
            <button
              type="button"
              onClick={() => onMovePlayerPos(-1, 0)}
              className="p-1.5 text-slate-600 hover:bg-slate-100"
              title="Mover Oeste (-X)"
            >
              <ArrowLeft className="h-3 w-3" />
            </button>
            <button
              type="button"
              onClick={() => onMovePlayerPos(0, -1)}
              className="p-1.5 text-slate-600 hover:bg-slate-100"
              title="Mover Norte (-Y)"
            >
              <ArrowUp className="h-3 w-3" />
            </button>
            <button
              type="button"
              onClick={() => onMovePlayerPos(0, 1)}
              className="p-1.5 text-slate-600 hover:bg-slate-100"
              title="Mover Sul (+Y)"
            >
              <ArrowDown className="h-3 w-3" />
            </button>
            <button
              type="button"
              onClick={() => onMovePlayerPos(1, 0)}
              className="p-1.5 text-slate-600 hover:bg-slate-100"
              title="Mover Leste (+X)"
            >
              <ArrowRight className="h-3 w-3" />
            </button>
          </div>
          <div className="inline-flex items-center gap-1 rounded-md border border-slate-300 bg-white px-2 py-1 font-mono text-[11px] text-slate-800">
            <Layers className="h-3 w-3 text-slate-500" />
            <button
              type="button"
              onClick={() => onMovePlayerPos(0, 0, -1)}
              className="px-1 hover:text-teal-700"
              title="Descer andar (-Z)"
            >
              −
            </button>
            <span>Z:{activeZ}</span>
            <button
              type="button"
              onClick={() => onMovePlayerPos(0, 0, 1)}
              className="px-1 hover:text-teal-700"
              title="Subir andar (+Z)"
            >
              +
            </button>
          </div>
          <span className="font-mono text-[11px] font-semibold tabular-nums text-teal-800">
            XYZ ({mapperState.playerPos.x}, {mapperState.playerPos.y}, {mapperState.playerPos.z})
          </span>
        </div>
      </div>

      {/* Interactive Pan/Zoom World Map Canvas */}
      <div
        ref={containerRef}
        className={`relative overflow-hidden rounded-md border ${
          mapperState.highlightHudEnabled
            ? 'border-teal-500 ring-2 ring-teal-500/25'
            : 'border-slate-300'
        } bg-slate-950`}
      >
        <canvas
          ref={canvasRef}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onPointerCancel={handlePointerUp}
          onDoubleClick={handleDoubleClick}
          onWheel={handleWheel}
          style={{ width: `${canvasSize.width}px`, height: `${canvasSize.height}px` }}
          className={`block touch-none select-none ${isDragging ? 'cursor-grabbing' : 'cursor-grab'}`}
        />

        {mapperState.highlightHudEnabled && (
          <div className="pointer-events-none absolute left-3 top-3 rounded border border-emerald-400/70 bg-slate-950/75 px-2.5 py-1 font-mono text-[11px] font-semibold text-emerald-300 backdrop-blur-[2px]">
            HUD HIGHLIGHT ATIVO · IDs sobrepostos em tempo real
          </div>
        )}

        <div className="pointer-events-none absolute bottom-2 right-3 rounded bg-slate-950/70 px-2 py-0.5 text-[10px] text-slate-300">
          Arraste para explorar · Scroll para zoom · Clique p/ selecionar SQM · Duplo clique p/ bloquear/liberar
        </div>
      </div>

      {/* Directly below the preview: ON/OFF Highlight HUD button + selected SQM actions */}
      <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
        <div className="flex flex-wrap items-center gap-3">
          <button
            type="button"
            onClick={onToggleHighlightHud}
            className={`inline-flex h-10 items-center gap-2 rounded-md px-4 text-xs font-semibold transition-colors ${
              mapperState.highlightHudEnabled
                ? 'bg-emerald-600 text-white hover:bg-emerald-700'
                : 'border border-slate-300 bg-white text-slate-800 hover:border-teal-700 hover:text-teal-900'
            }`}
          >
            {mapperState.highlightHudEnabled ? (
              <>
                <Eye className="h-4 w-4" />
                Highlight HUD: ON
              </>
            ) : (
              <>
                <EyeOff className="h-4 w-4" />
                Highlight HUD: OFF
              </>
            )}
          </button>
          <span className="text-xs text-slate-600">
            {mapperState.highlightHudEnabled
              ? 'HUD translúcido forçado com highlight e IDs de todos os assets, mobs, NPCs, bancos, árvores, rochas e fishing spots até desligar.'
              : 'Ative para destacar todas as estruturas catalogadas e seus IDs com HUD translúcido em tempo real.'}
          </span>
        </div>

        {selectedSqm && (
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <span className="font-mono text-[11px] font-semibold text-slate-700">
              SQM ({selectedSqm.sqmX}, {selectedSqm.sqmY}, {selectedSqm.z})
            </span>
            <button
              type="button"
              onClick={() => onToggleSqmWalkable(selectedSqm.sqmX, selectedSqm.sqmY, selectedSqm.z)}
              className="rounded border border-slate-300 bg-white px-2.5 py-1 font-medium text-slate-700 hover:bg-slate-50"
            >
              Alternar caminhável
            </button>
            <button
              type="button"
              onClick={() => onAddManualAsset(selectedSqm)}
              className="rounded border border-slate-300 bg-white px-2.5 py-1 font-medium text-slate-700 hover:bg-slate-50"
            >
              + Asset aqui
            </button>
            <button
              type="button"
              onClick={() => onAddManualEntity(selectedSqm)}
              className="rounded border border-slate-300 bg-white px-2.5 py-1 font-medium text-slate-700 hover:bg-slate-50"
            >
              + Mob/NPC aqui
            </button>
          </div>
        )}
      </div>
    </div>
  );
};
