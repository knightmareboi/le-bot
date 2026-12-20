import { CharacterSlot, DrawnDurationRecord } from '../types';

const TWENTY_FOUR_HOURS_MS = 24 * 60 * 60 * 1000;

export function formatMinutesToLabel(totalMinutes: number): string {
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;
  if (minutes === 0) {
    return `${hours}h 00m`;
  }
  return `${hours}h ${String(minutes).padStart(2, '0')}m`;
}

export function formatSecondsClock(totalSeconds: number): string {
  const clamped = Math.max(0, Math.floor(totalSeconds));
  const h = Math.floor(clamped / 3600);
  const m = Math.floor((clamped % 3600) / 60);
  const s = clamped % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

export function formatSecondsHHMM(totalSeconds: number): string {
  const clamped = Math.max(0, Math.floor(totalSeconds));
  if (clamped === 0) return '00:00';
  const totalMinutes = Math.ceil(clamped / 60);
  const h = Math.floor(totalMinutes / 60);
  const m = totalMinutes % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

export function nowTimeLabel(): string {
  const d = new Date();
  return [d.getHours(), d.getMinutes(), d.getSeconds()]
    .map((n) => String(n).padStart(2, '0'))
    .join(':');
}

/**
 * Draws a randomized duration in minutes between minHours and maxHours (inclusive),
 * avoiding values already drawn within the last 24 simulated hours whenever possible.
 */
export function drawUniqueDurationMinutes(
  minHoursRaw: number,
  maxHoursRaw: number,
  history: DrawnDurationRecord[],
  simClockMs: number
): { minutes: number; historyPruned: DrawnDurationRecord[]; exhaustedPool: boolean } {
  const minH = Math.max(1, Math.min(9, Math.floor(minHoursRaw)));
  const maxH = Math.max(minH, Math.min(9, Math.floor(maxHoursRaw)));

  const minMinutes = minH * 60;
  const maxMinutes = maxH * 60;

  const historyPruned = history.filter((item) => simClockMs - item.timestampMs < TWENTY_FOUR_HOURS_MS);
  const usedMinutes = new Set(historyPruned.map((item) => item.minutes));
  const totalOptions = maxMinutes - minMinutes + 1;

  if (usedMinutes.size >= totalOptions) {
    // Pool completely exhausted inside 24h window: draw freely from range
    const fallback = minMinutes + Math.floor(Math.random() * totalOptions);
    return { minutes: fallback, historyPruned, exhaustedPool: true };
  }

  let candidate = minMinutes;
  let safetyCounter = 0;
  do {
    candidate = minMinutes + Math.floor(Math.random() * totalOptions);
    safetyCounter += 1;
  } while (usedMinutes.has(candidate) && safetyCounter < 500);

  if (usedMinutes.has(candidate)) {
    for (let m = minMinutes; m <= maxMinutes; m += 1) {
      if (!usedMinutes.has(m)) {
        candidate = m;
        break;
      }
    }
  }

  return { minutes: candidate, historyPruned, exhaustedPool: false };
}

/**
 * Returns eligible slots for the next turn, enforcing:
 * - Only slots with takeTurnsEnabled checked
 * - Excludes any slot that executed a session in the last 2 consecutive turns
 * Falls back to relaxing cooldown if fewer than 1 eligible slot remains.
 */
export function getEligibleNextSlots(
  slots: CharacterSlot[],
  recentTurnSlotUids: string[]
): { eligible: CharacterSlot[]; cooldownUids: string[]; relaxedCooldown: boolean } {
  const enabledSlots = slots.filter((s) => s.takeTurnsEnabled);
  const cooldownUids = recentTurnSlotUids.slice(-2);

  if (enabledSlots.length === 0) {
    return { eligible: [], cooldownUids, relaxedCooldown: false };
  }

  const strictEligible = enabledSlots.filter((s) => !cooldownUids.includes(s.uid));
  if (strictEligible.length > 0) {
    return { eligible: strictEligible, cooldownUids, relaxedCooldown: false };
  }

  // If user unchecked too many slots leaving only cooldown slots, avoid immediate back-to-back repeat first
  const lastOnly = recentTurnSlotUids.length > 0 ? [recentTurnSlotUids[recentTurnSlotUids.length - 1]] : [];
  const relaxedEligible = enabledSlots.filter((s) => !lastOnly.includes(s.uid));
  if (relaxedEligible.length > 0) {
    return { eligible: relaxedEligible, cooldownUids, relaxedCooldown: true };
  }

  return { eligible: enabledSlots, cooldownUids, relaxedCooldown: true };
}
