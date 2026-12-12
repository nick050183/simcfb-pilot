import { createRng, type Rng } from './shared/rng';

/** Stable FNV-1a event hashing keeps UI iteration order out of Career outcomes. */
export function deriveSeed(...parts: readonly (string | number)[]): number {
  let hash = 0x811c9dc5;
  for (const character of parts.join('|')) {
    hash ^= character.charCodeAt(0);
    hash = Math.imul(hash, 0x01000193);
  }
  return hash >>> 0;
}

export function eventRng(...parts: readonly (string | number)[]): Rng {
  return createRng(deriveSeed(...parts));
}

export function integer(rng: Rng, min: number, max: number): number {
  return Math.floor(rng.range(min, max + 1));
}

export function pick<T>(rng: Rng, values: readonly T[]): T {
  if (values.length === 0) throw new Error('Cannot pick from an empty collection');
  return values[Math.min(values.length - 1, Math.floor(rng.next() * values.length))] as T;
}

export function weightedPick<T>(rng: Rng, values: readonly T[], weight: (value: T) => number): T {
  const total = values.reduce((sum, value) => sum + Math.max(0, weight(value)), 0);
  if (total <= 0) return pick(rng, values);
  let cursor = rng.range(0, total);
  for (const value of values) {
    cursor -= Math.max(0, weight(value));
    if (cursor <= 0) return value;
  }
  return values[values.length - 1] as T;
}

