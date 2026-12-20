import {
  MapperAssetCategory,
  MapperAssetRecord,
  MapperConfigState,
  MapperEntityKind,
  MapperEntityRecord,
  MapperPlayerPosition,
  MapperScriptActionType,
  MapperScriptStepAction,
  MapperSqmTile,
} from '../types';
import { rgbToHex } from './screenCapture';

export const MAPPER_SCRIPT_STEP_ACTIONS: Array<{
  value: MapperScriptStepAction;
  label: string;
  hint: string;
}> = [
  { value: 'walk_xyz', label: 'Andar para XYZ', hint: 'Vai até a coordenada registrada pelo mapper' },
  { value: 'click_asset_id', label: 'Clicar em Asset (ID)', hint: 'Ex: A1, A2, A3' },
  { value: 'click_entity_id', label: 'Clicar em Mob/NPC (ID)', hint: 'Ex: E1, E2' },
  { value: 'collect_asset_id', label: 'Coletar Asset/Loot (ID)', hint: 'Ex: A4, A5' },
  {
    value: 'check_inventory_full',
    label: 'Checar Inventory Full',
    hint: 'Verifica inventory position + slots; se cheio vai p/ label',
  },
  { value: 'use_element', label: 'Usar Elemento (CB)', hint: 'Ex: bank position' },
  { value: 'deposit_game_items', label: 'Depositar Itens (CEI)', hint: 'IDs dos itens no banco' },
  { value: 'close_bank_tab', label: 'Fechar Bank Tab', hint: 'Usa bank close button' },
  { value: 'goto_label', label: 'Ir para Label', hint: 'Salta/repete para outra label' },
  { value: 'wait_ms', label: 'Aguardar (ms)', hint: 'Pausa antes da próxima etapa' },
  { value: 'custom', label: 'Ação Customizada', hint: 'Comando ou hotkey livre' },
];

export const MAPPER_ASSET_CATEGORIES: Array<{
  value: MapperAssetCategory;
  label: string;
  defaultAction: MapperScriptActionType;
  badgeClass: string;
  stroke: string;
}> = [
  {
    value: 'tree',
    label: 'Árvore / Madeira',
    defaultAction: 'chop_tree',
    badgeClass: 'bg-emerald-50 text-emerald-800 border-emerald-200',
    stroke: '#10b981',
  },
  {
    value: 'rock',
    label: 'Rocha / Minério',
    defaultAction: 'mine_rock',
    badgeClass: 'bg-slate-100 text-slate-800 border-slate-300',
    stroke: '#64748b',
  },
  {
    value: 'fishing_spot',
    label: 'Fishing Spot / Água',
    defaultAction: 'fish_spot',
    badgeClass: 'bg-sky-50 text-sky-800 border-sky-200',
    stroke: '#0ea5e9',
  },
  {
    value: 'herb',
    label: 'Planta / Coleta',
    defaultAction: 'interact_object',
    badgeClass: 'bg-lime-50 text-lime-800 border-lime-200',
    stroke: '#84cc16',
  },
  {
    value: 'loot_drop',
    label: 'Drop de Criatura',
    defaultAction: 'collect_loot',
    badgeClass: 'bg-amber-50 text-amber-800 border-amber-200',
    stroke: '#f59e0b',
  },
  {
    value: 'ground_item',
    label: 'Item no Chão',
    defaultAction: 'collect_loot',
    badgeClass: 'bg-yellow-50 text-yellow-800 border-yellow-200',
    stroke: '#eab308',
  },
  {
    value: 'interactable',
    label: 'Objeto Interagível',
    defaultAction: 'interact_object',
    badgeClass: 'bg-teal-50 text-teal-800 border-teal-200',
    stroke: '#0f766e',
  },
  {
    value: 'door_portal',
    label: 'Porta / Portal',
    defaultAction: 'interact_object',
    badgeClass: 'bg-indigo-50 text-indigo-800 border-indigo-200',
    stroke: '#6366f1',
  },
  {
    value: 'depot_bank',
    label: 'Depot / Banco',
    defaultAction: 'interact_object',
    badgeClass: 'bg-cyan-50 text-cyan-800 border-cyan-200',
    stroke: '#06b6d4',
  },
  {
    value: 'obstacle',
    label: 'Obstáculo / Parede',
    defaultAction: 'avoid_entity',
    badgeClass: 'bg-stone-100 text-stone-800 border-stone-300',
    stroke: '#78716c',
  },
  {
    value: 'walkable_sqm',
    label: 'SQM Caminhável',
    defaultAction: 'walk_sqm',
    badgeClass: 'bg-teal-50/60 text-teal-700 border-teal-200',
    stroke: '#14b8a6',
  },
  {
    value: 'custom',
    label: 'Personalizado',
    defaultAction: 'custom',
    badgeClass: 'bg-violet-50 text-violet-800 border-violet-200',
    stroke: '#8b5cf6',
  },
];

export const MAPPER_ENTITY_KINDS: Array<{
  value: MapperEntityKind;
  label: string;
  defaultAction: MapperScriptActionType;
  badgeClass: string;
  stroke: string;
}> = [
  {
    value: 'mob',
    label: 'Mob / Criatura',
    defaultAction: 'attack_mob',
    badgeClass: 'bg-rose-50 text-rose-800 border-rose-200',
    stroke: '#ef4444',
  },
  {
    value: 'boss',
    label: 'Boss / Elite',
    defaultAction: 'avoid_entity',
    badgeClass: 'bg-red-100 text-red-900 border-red-300',
    stroke: '#991b1b',
  },
  {
    value: 'npc',
    label: 'NPC',
    defaultAction: 'interact_npc',
    badgeClass: 'bg-blue-50 text-blue-800 border-blue-200',
    stroke: '#2563eb',
  },
  {
    value: 'player',
    label: 'Jogador',
    defaultAction: 'monitor_only',
    badgeClass: 'bg-fuchsia-50 text-fuchsia-800 border-fuchsia-200',
    stroke: '#c026d3',
  },
  {
    value: 'pet',
    label: 'Pet / Summon',
    defaultAction: 'monitor_only',
    badgeClass: 'bg-sky-50 text-sky-800 border-sky-200',
    stroke: '#0284c7',
  },
  {
    value: 'unknown',
    label: 'Entidade Móvel',
    defaultAction: 'monitor_only',
    badgeClass: 'bg-orange-50 text-orange-800 border-orange-200',
    stroke: '#f97316',
  },
];

export const MAPPER_SCRIPT_ACTIONS: Array<{
  value: MapperScriptActionType;
  label: string;
}> = [
  { value: 'walk_sqm', label: 'Circular / Ir para SQM' },
  { value: 'attack_mob', label: 'Atacar Mob' },
  { value: 'interact_npc', label: 'Interagir com NPC' },
  { value: 'collect_loot', label: 'Coletar Loot / Drop' },
  { value: 'chop_tree', label: 'Cortar Árvore' },
  { value: 'mine_rock', label: 'Minerar Rocha' },
  { value: 'fish_spot', label: 'Pescar no Spot' },
  { value: 'interact_object', label: 'Interagir com Objeto' },
  { value: 'avoid_entity', label: 'Evitar / Bloquear SQM' },
  { value: 'follow_entity', label: 'Seguir Alvo' },
  { value: 'monitor_only', label: 'Apenas Monitorar' },
  { value: 'custom', label: 'Ação Customizada' },
];

export function getAssetCategoryMeta(category: MapperAssetCategory) {
  return (
    MAPPER_ASSET_CATEGORIES.find((c) => c.value === category) ??
    MAPPER_ASSET_CATEGORIES[MAPPER_ASSET_CATEGORIES.length - 1]
  );
}

export function getEntityKindMeta(kind: MapperEntityKind) {
  return (
    MAPPER_ENTITY_KINDS.find((k) => k.value === kind) ??
    MAPPER_ENTITY_KINDS[MAPPER_ENTITY_KINDS.length - 1]
  );
}

export function getActionLabel(action: MapperScriptActionType): string {
  return MAPPER_SCRIPT_ACTIONS.find((a) => a.value === action)?.label ?? action;
}

export function hexToRgb(hex: string): { r: number; g: number; b: number } {
  const clean = hex.replace('#', '');
  if (clean.length !== 6) return { r: 128, g: 128, b: 128 };
  return {
    r: parseInt(clean.slice(0, 2), 16) || 0,
    g: parseInt(clean.slice(2, 4), 16) || 0,
    b: parseInt(clean.slice(4, 6), 16) || 0,
  };
}

export function colorDistanceRgb(
  a: { r: number; g: number; b: number },
  b: { r: number; g: number; b: number }
): number {
  const dr = a.r - b.r;
  const dg = a.g - b.g;
  const db = a.b - b.b;
  return Math.sqrt(dr * dr + dg * dg + db * db);
}

/**
 * Classifies a newly detected static tile/object by dominant RGB heuristics.
 * Users can always reclassify manually in the Assets list at any time.
 */
export function inferAssetCategoryFromRgb(
  r: number,
  g: number,
  b: number,
  edgeEnergy: number
): MapperAssetCategory {
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const sat = max === 0 ? 0 : (max - min) / max;

  // Bright gold/yellow compact contrast -> likely loot/drop or ground item
  if (r > 175 && g > 140 && b < 110 && edgeEnergy > 24) {
    return 'loot_drop';
  }
  // Distinct blue/cyan water tones -> fishing spot candidate
  if (b > r + 28 && b > g + 8 && sat > 0.22) {
    return 'fishing_spot';
  }
  // Saturated green foliage -> tree or herb
  if (g > r + 18 && g > b + 16 && sat > 0.2) {
    return edgeEnergy > 32 ? 'tree' : 'herb';
  }
  // Neutral mid/dark high-edge -> rock or obstacle
  if (sat < 0.16 && edgeEnergy > 26) {
    return max < 110 ? 'obstacle' : 'rock';
  }
  // Strong warm accent -> interactable / portal
  if (r > 165 && g < 110 && b < 110) {
    return 'interactable';
  }
  if (b > 155 && r > 110 && g < 120) {
    return 'door_portal';
  }
  return 'interactable';
}

export interface DetectedBlob {
  /** World SQM coordinates (relative to playerPos at scan time) */
  sqmX: number;
  sqmY: number;
  z: number;
  /** Local pixel coordinates inside the scan area */
  x: number;
  y: number;
  width: number;
  height: number;
  avgR: number;
  avgG: number;
  avgB: number;
  avgHex: string;
  edgeEnergy: number;
  motionScore: number;
  thumbnailDataUrl: string;
}

export interface FrameScanResult {
  gridCols: number;
  gridRows: number;
  frameWidth: number;
  frameHeight: number;
  movingBlobs: DetectedBlob[];
  staticBlobs: DetectedBlob[];
  tiles: Record<string, MapperSqmTile>;
  nextPixels: Uint8ClampedArray;
}

function cropCellThumbnail(
  sourceCanvas: HTMLCanvasElement,
  x: number,
  y: number,
  w: number,
  h: number
): string {
  const tw = Math.max(24, Math.min(96, Math.round(w)));
  const th = Math.max(24, Math.min(96, Math.round(h)));
  const thumb = document.createElement('canvas');
  thumb.width = tw;
  thumb.height = th;
  const tctx = thumb.getContext('2d');
  if (!tctx) return '';
  tctx.drawImage(sourceCanvas, x, y, w, h, 0, 0, tw, th);
  return thumb.toDataURL('image/png');
}

/**
 * Analyzes one live frame (cropped to the user's scanArea) by splitting it into SQMs:
 * - Compares against `prevPixels` for temporal motion detection (mobs / NPCs / moving objects)
 * - Measures per-cell edge energy & variance from the median scene color for static assets/drops
 */
export function analyzeFrameForMapper(
  frameCanvas: HTMLCanvasElement,
  prevPixels: Uint8ClampedArray | null,
  tileSizePx: number,
  sensitivity: number, // 10..90 (higher = more sensitive)
  playerPos: MapperPlayerPosition = { x: 0, y: 0, z: 0, updatedAtMs: 0 },
  maxBlobsPerPass = 12
): FrameScanResult {
  const w = frameCanvas.width;
  const h = frameCanvas.height;
  const ctx = frameCanvas.getContext('2d', { willReadFrequently: true });
  const tile = Math.max(16, Math.min(64, Math.round(tileSizePx || 32)));
  const gridCols = Math.max(1, Math.floor(w / tile));
  const gridRows = Math.max(1, Math.floor(h / tile));
  const centerCol = Math.floor(gridCols / 2);
  const centerRow = Math.floor(gridRows / 2);

  if (!ctx || w <= 0 || h <= 0) {
    return {
      gridCols,
      gridRows,
      frameWidth: w,
      frameHeight: h,
      movingBlobs: [],
      staticBlobs: [],
      tiles: {},
      nextPixels: new Uint8ClampedArray(),
    };
  }

  const imageData = ctx.getImageData(0, 0, w, h).data;
  const copyPixels = new Uint8ClampedArray(imageData);

  // Convert sensitivity (10..90) into practical thresholds
  const sensFactor = 1 - Math.max(10, Math.min(90, sensitivity)) / 100; // 0.1..0.9
  const motionThreshold = 12 + sensFactor * 40; // ~16..48
  const staticEdgeThreshold = 14 + sensFactor * 36; // ~17.6..46.4
  const staticDistThreshold = 18 + sensFactor * 48; // ~22.8..61.2

  interface CellStat {
    sqmX: number;
    sqmY: number;
    x: number;
    y: number;
    w: number;
    h: number;
    r: number;
    g: number;
    b: number;
    edgeEnergy: number;
    motionScore: number;
  }

  const cells: CellStat[] = [];
  let sceneR = 0;
  let sceneG = 0;
  let sceneB = 0;

  const stride = Math.max(2, Math.floor(tile / 8));

  for (let row = 0; row < gridRows; row += 1) {
    for (let col = 0; col < gridCols; col += 1) {
      const sx = col * tile;
      const sy = row * tile;
      let rSum = 0;
      let gSum = 0;
      let bSum = 0;
      let edgeSum = 0;
      let motionSum = 0;
      let count = 0;

      for (let py = sy; py < sy + tile && py < h; py += stride) {
        for (let px = sx; px < sx + tile && px < w; px += stride) {
          const idx = (py * w + px) * 4;
          const r = imageData[idx];
          const g = imageData[idx + 1];
          const b = imageData[idx + 2];
          rSum += r;
          gSum += g;
          bSum += b;

          if (px + stride < w) {
            const rightIdx = (py * w + (px + stride)) * 4;
            edgeSum +=
              Math.abs(r - imageData[rightIdx]) +
              Math.abs(g - imageData[rightIdx + 1]) +
              Math.abs(b - imageData[rightIdx + 2]);
          }
          if (py + stride < h) {
            const downIdx = ((py + stride) * w + px) * 4;
            edgeSum +=
              Math.abs(r - imageData[downIdx]) +
              Math.abs(g - imageData[downIdx + 1]) +
              Math.abs(b - imageData[downIdx + 2]);
          }

          if (prevPixels && prevPixels.length === imageData.length) {
            motionSum +=
              (Math.abs(r - prevPixels[idx]) +
                Math.abs(g - prevPixels[idx + 1]) +
                Math.abs(b - prevPixels[idx + 2])) /
              3;
          }

          count += 1;
        }
      }

      if (count === 0) continue;
      const avgR = rSum / count;
      const avgG = gSum / count;
      const avgB = bSum / count;
      sceneR += avgR;
      sceneG += avgG;
      sceneB += avgB;

      cells.push({
        sqmX: col,
        sqmY: row,
        x: sx,
        y: sy,
        w: tile,
        h: tile,
        r: avgR,
        g: avgG,
        b: avgB,
        edgeEnergy: edgeSum / (count * 6),
        motionScore: prevPixels ? motionSum / count : 0,
      });
    }
  }

  const totalCells = Math.max(1, cells.length);
  const bgRgb = { r: sceneR / totalCells, g: sceneG / totalCells, b: sceneB / totalCells };

  const tiles: Record<string, MapperSqmTile> = {};
  const movingCandidates: CellStat[] = [];
  const staticCandidates: Array<CellStat & { score: number }> = [];

  const nowMs = Date.now();
  for (const c of cells) {
    const worldX = playerPos.x + (c.sqmX - centerCol);
    const worldY = playerPos.y + (c.sqmY - centerRow);
    const z = playerPos.z;
    const key = `${worldX},${worldY},${z}`;
    const dist = colorDistanceRgb({ r: c.r, g: c.g, b: c.b }, bgRgb);
    const hex = rgbToHex(c.r, c.g, c.b);
    const isLikelyObstacle = c.edgeEnergy > staticEdgeThreshold * 1.45 && dist > staticDistThreshold * 0.9;

    tiles[key] = {
      key,
      sqmX: worldX,
      sqmY: worldY,
      z,
      walkable: !isLikelyObstacle,
      tag: isLikelyObstacle ? 'obstacle' : 'floor',
      lastColorHex: hex,
      mappedAtMs: nowMs,
    };

    if (prevPixels && c.motionScore >= motionThreshold) {
      movingCandidates.push(c);
    } else if (c.edgeEnergy >= staticEdgeThreshold && dist >= staticDistThreshold) {
      staticCandidates.push({ ...c, score: c.edgeEnergy * 0.65 + dist * 0.35 });
    }
  }

  // Group adjacent moving candidates lightly by taking local peaks (avoid crowding adjacent SQMs)
  const sortMoving = [...movingCandidates].sort((a, b) => b.motionScore - a.motionScore);
  const pickedMoving: CellStat[] = [];
  for (const cand of sortMoving) {
    const tooClose = pickedMoving.some(
      (p) => Math.abs(p.sqmX - cand.sqmX) <= 1 && Math.abs(p.sqmY - cand.sqmY) <= 1
    );
    if (!tooClose) pickedMoving.push(cand);
    if (pickedMoving.length >= maxBlobsPerPass) break;
  }

  const sortStatic = [...staticCandidates].sort((a, b) => b.score - a.score);
  const pickedStatic: CellStat[] = [];
  for (const cand of sortStatic) {
    const nearMoving = pickedMoving.some(
      (m) => Math.abs(m.sqmX - cand.sqmX) <= 0 && Math.abs(m.sqmY - cand.sqmY) <= 0
    );
    if (nearMoving) continue;
    const tooClose = pickedStatic.some(
      (p) => Math.abs(p.sqmX - cand.sqmX) <= 1 && Math.abs(p.sqmY - cand.sqmY) <= 1
    );
    if (!tooClose) pickedStatic.push(cand);
    if (pickedStatic.length >= maxBlobsPerPass) break;
  }

  const toBlob = (c: CellStat): DetectedBlob => ({
    sqmX: playerPos.x + (c.sqmX - centerCol),
    sqmY: playerPos.y + (c.sqmY - centerRow),
    z: playerPos.z,
    x: c.x,
    y: c.y,
    width: c.w,
    height: c.h,
    avgR: c.r,
    avgG: c.g,
    avgB: c.b,
    avgHex: rgbToHex(c.r, c.g, c.b),
    edgeEnergy: Math.round(c.edgeEnergy * 10) / 10,
    motionScore: Math.round(c.motionScore * 10) / 10,
    thumbnailDataUrl: cropCellThumbnail(frameCanvas, c.x, c.y, c.w, c.h),
  });

  return {
    gridCols,
    gridRows,
    frameWidth: w,
    frameHeight: h,
    movingBlobs: pickedMoving.map(toBlob),
    staticBlobs: pickedStatic.map(toBlob),
    tiles,
    nextPixels: copyPixels,
  };
}

/**
 * Merges newly scanned blobs into persistent asset and entity lists using centroid + color tracking.
 * Append-only for static assets: never overwrites or duplicates already-mapped areas/IDs.
 */
export function reconcileMapperDetections(
  prevAssets: MapperAssetRecord[],
  prevEntities: MapperEntityRecord[],
  scan: FrameScanResult,
  options: {
    autoCatalogMoving: boolean;
    autoCatalogDrops: boolean;
    nowMs: number;
    nextAssetSeq: number;
    nextEntitySeq: number;
    existingTiles?: Record<string, MapperSqmTile>;
    maxAssets?: number;
    maxEntities?: number;
  }
): {
  assets: MapperAssetRecord[];
  entities: MapperEntityRecord[];
  nextAssetSeq: number;
  nextEntitySeq: number;
} {
  const maxAssets = options.maxAssets ?? 200;
  const maxEntities = options.maxEntities ?? 120;
  const now = options.nowMs;
  let assetSeq = Math.max(1, options.nextAssetSeq || 1);
  let entitySeq = Math.max(1, options.nextEntitySeq || 1);

  const entities: MapperEntityRecord[] = prevEntities.map((e) => ({
    ...e,
    isVisible: false,
    isMoving: false,
  }));
  const assets: MapperAssetRecord[] = prevAssets.map((a) => ({
    ...a,
    isVisible: false,
    isMoving: false,
  }));

  // 1) Track moving blobs -> entities (mobs/NPCs/moving objects) with stable shortId
  if (options.autoCatalogMoving) {
    for (const blob of scan.movingBlobs) {
      const blobRgb = { r: blob.avgR, g: blob.avgG, b: blob.avgB };
      let bestIdx = -1;
      let bestCost = Infinity;

      for (let i = 0; i < entities.length; i += 1) {
        const ent = entities[i];
        if (ent.z !== blob.z) continue;
        const sqmDist = Math.hypot(ent.sqmX - blob.sqmX, ent.sqmY - blob.sqmY);
        if (sqmDist > 4) continue;
        const cDist = colorDistanceRgb(hexToRgb(ent.avgHex), blobRgb) / 441;
        const cost = sqmDist * 0.75 + cDist * 4;
        if (cost < bestCost) {
          bestCost = cost;
          bestIdx = i;
        }
      }

      if (bestIdx >= 0) {
        const prev = entities[bestIdx];
        const vx = blob.sqmX - prev.sqmX;
        const vy = blob.sqmY - prev.sqmY;
        const moved = vx !== 0 || vy !== 0;
        const nextTrail = [
          ...prev.trail.slice(-19),
          { sqmX: blob.sqmX, sqmY: blob.sqmY, z: blob.z, x: blob.x, y: blob.y, timestamp: now },
        ];
        entities[bestIdx] = {
          ...prev,
          sqmX: blob.sqmX,
          sqmY: blob.sqmY,
          z: blob.z,
          x: blob.x,
          y: blob.y,
          width: blob.width,
          height: blob.height,
          avgHex: blob.avgHex,
          thumbnailDataUrl: blob.thumbnailDataUrl || prev.thumbnailDataUrl,
          isVisible: true,
          isMoving: moved || blob.motionScore > 14,
          velocitySqmX: vx,
          velocitySqmY: vy,
          seenCount: prev.seenCount + 1,
          confidence: Math.min(99, Math.round(55 + blob.motionScore * 0.9)),
          lastSeenMs: now,
          trail: nextTrail,
        };
      } else if (entities.length < maxEntities) {
        const shortId = `E${entitySeq}`;
        entitySeq += 1;
        entities.push({
          id: `ent-${now.toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
          shortId,
          label: `Entidade ${shortId}`,
          kind: blob.avgR > blob.avgB + 25 ? 'mob' : blob.avgB > blob.avgR + 20 ? 'npc' : 'unknown',
          sqmX: blob.sqmX,
          sqmY: blob.sqmY,
          z: blob.z,
          x: blob.x,
          y: blob.y,
          width: blob.width,
          height: blob.height,
          avgHex: blob.avgHex,
          thumbnailDataUrl: blob.thumbnailDataUrl,
          isVisible: true,
          isMoving: true,
          velocitySqmX: 0,
          velocitySqmY: 0,
          seenCount: 1,
          confidence: Math.min(95, Math.round(50 + blob.motionScore * 0.85)),
          firstSeenMs: now,
          lastSeenMs: now,
          trail: [{ sqmX: blob.sqmX, sqmY: blob.sqmY, z: blob.z, x: blob.x, y: blob.y, timestamp: now }],
          scriptAction: blob.avgR > blob.avgB + 25 ? 'attack_mob' : 'monitor_only',
          actionParam: '',
          linkedElementId: '',
          linkedGameItemId: '',
          notes: '',
        });
      }
    }
  }

  // 2) Track static blobs -> assets (append-only: never overwrite already-mapped tiles/IDs)
  for (const blob of scan.staticBlobs) {
    const inferredCategory = inferAssetCategoryFromRgb(
      blob.avgR,
      blob.avgG,
      blob.avgB,
      blob.edgeEnergy
    );
    const isDrop = inferredCategory === 'loot_drop' || inferredCategory === 'ground_item';
    if (!options.autoCatalogDrops && isDrop) {
      continue;
    }

    const existingAtExactTile = assets.findIndex(
      (a) => a.z === blob.z && a.sqmX === blob.sqmX && a.sqmY === blob.sqmY
    );
    if (existingAtExactTile >= 0) {
      // Preserve the mapped record & shortId — just mark visible and increment seenCount
      const prev = assets[existingAtExactTile];
      assets[existingAtExactTile] = {
        ...prev,
        isVisible: true,
        seenCount: prev.seenCount + 1,
        lastSeenMs: now,
      };
      continue;
    }

    // If this exact world tile was already mapped earlier and is NOT a new drop, skip overwriting
    const tileKey = `${blob.sqmX},${blob.sqmY},${blob.z}`;
    if (!isDrop && options.existingTiles && options.existingTiles[tileKey]) {
      continue;
    }

    if (assets.length < maxAssets) {
      const meta = getAssetCategoryMeta(inferredCategory);
      const shortId = `A${assetSeq}`;
      assetSeq += 1;
      assets.push({
        id: `ast-${now.toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
        shortId,
        label: `${meta.label.split(' / ')[0]} ${shortId}`,
        category: inferredCategory,
        sqmX: blob.sqmX,
        sqmY: blob.sqmY,
        z: blob.z,
        x: blob.x,
        y: blob.y,
        width: blob.width,
        height: blob.height,
        avgHex: blob.avgHex,
        thumbnailDataUrl: blob.thumbnailDataUrl,
        isMoving: false,
        isVisible: true,
        seenCount: 1,
        confidence: Math.min(94, Math.round(52 + blob.edgeEnergy * 0.7)),
        firstSeenMs: now,
        lastSeenMs: now,
        trail: [{ sqmX: blob.sqmX, sqmY: blob.sqmY, z: blob.z, x: blob.x, y: blob.y, timestamp: now }],
        scriptAction: meta.defaultAction,
        actionParam: '',
        linkedElementId: '',
        linkedGameItemId: '',
        notes: '',
      });
    }
  }

  return { assets, entities, nextAssetSeq: assetSeq, nextEntitySeq: entitySeq };
}

export function buildHighlightHudItems(state: MapperConfigState) {
  const assetItems = state.assets
    .filter((a) => a.z === state.playerPos.z)
    .map((a) => ({
      shortId: a.shortId,
      label: a.label,
      kind: 'asset' as const,
      category: a.category,
      color: getAssetCategoryMeta(a.category).stroke,
      x: a.x,
      y: a.y,
      width: a.width,
      height: a.height,
      sqmX: a.sqmX,
      sqmY: a.sqmY,
      z: a.z,
    }));
  const entityItems = state.entities
    .filter((e) => e.z === state.playerPos.z)
    .map((e) => ({
      shortId: e.shortId,
      label: e.label,
      kind: 'entity' as const,
      category: e.kind,
      color: getEntityKindMeta(e.kind).stroke,
      x: e.x,
      y: e.y,
      width: e.width,
      height: e.height,
      sqmX: e.sqmX,
      sqmY: e.sqmY,
      z: e.z,
    }));
  return [...assetItems, ...entityItems];
}

export function buildMapperExportJson(state: MapperConfigState): string {
  return JSON.stringify(
    {
      schemaVersion: 2,
      exportedAt: new Date().toISOString(),
      playerPos: state.playerPos,
      highlightHudEnabled: state.highlightHudEnabled,
      scanArea: state.scanArea
        ? {
            x: state.scanArea.x,
            y: state.scanArea.y,
            width: state.scanArea.width,
            height: state.scanArea.height,
            canvasWidth: state.scanArea.canvasWidth,
            canvasHeight: state.scanArea.canvasHeight,
          }
        : null,
      tileSizePx: state.tileSizePx,
      scanIntervalMs: state.scanIntervalMs,
      sensitivity: state.sensitivity,
      assets: state.assets.map(({ thumbnailDataUrl: _thumb, ...rest }) => rest),
      entities: state.entities.map(({ thumbnailDataUrl: _thumb, ...rest }) => rest),
      mappedTileCount: Object.keys(state.sqmTiles).length,
      walkableSqms: Object.values(state.sqmTiles).filter((t) => t.walkable),
      blockedSqms: Object.values(state.sqmTiles).filter((t) => !t.walkable),
      scriptRules: state.scriptRules,
      scriptSteps: state.scriptSteps,
    },
    null,
    2
  );
}
