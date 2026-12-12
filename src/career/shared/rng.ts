/**
 * The only source of randomness in the simulation. Carried in sim state so that
 * a seed reproduces a byte-identical frame sequence.
 *
 * mulberry32 — small, fast, good enough distribution for gameplay.
 */

export interface Rng {
  /** Current uint32 Mulberry state, when the implementation exposes it. */
  readonly state?: () => number;
  /** Uniform in [0, 1). */
  next(): number;
  /** Uniform in [min, max). */
  range(min: number, max: number): number;
  /** Inclusive integer in [min, max]. */
  int(min: number, max: number): number;
  /** Standard normal, mean 0 / sd 1. */
  gaussian(): number;
  /** True with the given probability. */
  chance(p: number): boolean;
}

export function createRng(seed: number): Rng {
  // Force the seed into a uint32 so non-integer or negative seeds still work.
  let state = seed >>> 0;

  const next = (): number => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };

  return {
    state: () => state,
    next,
    range: (min, max) => min + next() * (max - min),
    int: (min, max) => Math.floor(min + next() * (max - min + 1)),
    // Box-Muller. Both uniforms are drawn every call so the draw count stays
    // constant per call — caching the second sample would make call ordering
    // matter in ways that are easy to break.
    gaussian: () => {
      const u1 = Math.max(next(), Number.MIN_VALUE);
      const u2 = next();
      return Math.sqrt(-2 * Math.log(u1)) * Math.cos(2 * Math.PI * u2);
    },
    chance: (p) => next() < p,
  };
}

/**
 * ADDRESSED ROLLS: a uniform in [0, 1) that is a pure function of WHAT is being
 * rolled, not of how many rolls came before it.
 *
 * `rng` hands out numbers in turn, so any change anywhere in a play -- a corner 25
 * yards from the ball making one extra decision -- shifts every later roll by one
 * and re-rolls every tackle after it. Measured on the GPU (neural-lab-v5
 * probe_branch): nudging a defender 20+ yd from the runner for 0.1 s moved the
 * play's yards by a median 12 yd and never left them unchanged. One defender's
 * choice could not be told apart from the dice.
 *
 * An addressed roll is `rngKeyed(rngTickKey(seed, tick, stage), who, kind)`: plays
 * are exactly as random as before, but a roll only changes when the thing it
 * decides changes. Mirrored bit for bit by `ipRngTickKey` / `ipRngKeyed` in
 * experiments/gpu-native/gpu/kernels.py -- 32-bit unsigned arithmetic, which is
 * why every multiply is `Math.imul` and every result is `>>> 0`.
 */
function mix32(h: number): number {
  h ^= h >>> 16;
  h = Math.imul(h, 0x7feb352d);
  h ^= h >>> 15;
  h = Math.imul(h, 0x846ca68b);
  h ^= h >>> 16;
  return h >>> 0;
}

/** The key for one tick of one stage of a play. */
export function rngTickKey(seed: number, tick: number, stage: number): number {
  return mix32(mix32((seed ^ 0x9e3779b9) >>> 0) ^
    ((Math.imul(tick, 0x85ebca6b) + Math.imul(stage, 0xc2b2ae35)) >>> 0));
}

/** The roll for `index` (a body, or a roll's order within the stage) and `kind`. */
export function rngKeyed(tickKey: number, index: number, kind: number): number {
  return mix32(tickKey ^
    ((Math.imul(index, 0x27d4eb2f) + Math.imul(kind, 0x165667b1) + 0x632be5ab) >>> 0)) / 4294967296;
}

/** Stages, shared with the GPU: engagement (noise kind 1, shed kind 2), tackle. */
export const RNG_STAGE_ENGAGEMENT = 1;
export const RNG_STAGE_TACKLE = 3;
/** Reads: the run/pass diagnosis (kind 0) and the block misread (kind 1). */
export const RNG_STAGE_READ = 4;
/** Decisions: the softmax ballot (kind 0) and noticing an interrupt (kind 1). */
export const RNG_STAGE_DECIDE = 5;
