"use client";

import { useSyncExternalStore } from "react";

export { starsFor } from "./game/scoring";

export interface Progress {
  version: 1;
  /** level id -> best star count (1..3). Missing = not completed. */
  stars: Record<number, number>;
  /** level id -> fewest moves used in a completed run. */
  moves: Record<number, number>;
  muted?: boolean;
}

const KEY = "gravity-lab:progress:v1";
const EMPTY: Progress = { version: 1, stars: {}, moves: {} };

let cache: Progress = EMPTY;
let loaded = false;
const listeners = new Set<() => void>();

function sanitize(raw: unknown): Progress {
  const out: Progress = { version: 1, stars: {}, moves: {} };
  if (!raw || typeof raw !== "object") return out;
  const r = raw as Partial<Progress>;
  for (const [k, v] of Object.entries(r.stars ?? {})) {
    const id = Number(k);
    if (Number.isInteger(id) && typeof v === "number" && v >= 1 && v <= 3) out.stars[id] = Math.floor(v);
  }
  for (const [k, v] of Object.entries(r.moves ?? {})) {
    const id = Number(k);
    if (Number.isInteger(id) && typeof v === "number" && v >= 0 && v < 1000) out.moves[id] = Math.floor(v);
  }
  return out;
}

function read(): Progress {
  try {
    const s = window.localStorage.getItem(KEY);
    return s ? sanitize(JSON.parse(s)) : EMPTY;
  } catch {
    return EMPTY; // storage blocked or corrupt JSON: start fresh rather than crash
  }
}

function ensureLoaded() {
  if (loaded || typeof window === "undefined") return;
  loaded = true;
  cache = read();
  window.addEventListener("storage", (e) => {
    if (e.key === KEY || e.key === null) {
      cache = read();
      listeners.forEach((l) => l());
    }
  });
}

function emit(next: Progress) {
  cache = next;
  try {
    window.localStorage.setItem(KEY, JSON.stringify(next));
  } catch {
    /* quota / private mode: progress still lives in memory for this session */
  }
  listeners.forEach((l) => l());
}

export function recordResult(levelId: number, stars: number, moves: number) {
  ensureLoaded();
  const prevStars = cache.stars[levelId] ?? 0;
  const prevMoves = cache.moves[levelId];
  emit({
    ...cache,
    stars: { ...cache.stars, [levelId]: Math.max(prevStars, stars) },
    moves: { ...cache.moves, [levelId]: prevMoves === undefined ? moves : Math.min(prevMoves, moves) },
  });
}

export function resetProgress() {
  ensureLoaded();
  emit(EMPTY);
}

function subscribe(cb: () => void) {
  ensureLoaded();
  listeners.add(cb);
  return () => {
    listeners.delete(cb);
  };
}

function getSnapshot() {
  ensureLoaded();
  return cache;
}

export function useProgress(): Progress {
  return useSyncExternalStore(subscribe, getSnapshot, () => EMPTY);
}

export function isUnlocked(p: Progress, levelId: number) {
  return levelId === 1 || (p.stars[levelId - 1] ?? 0) > 0;
}
