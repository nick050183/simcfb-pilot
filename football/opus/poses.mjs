// OPUS SPRITES -- the animation library. Each pose is a function of (frame, variant, build) returning rig data (rig.mjs).
// Variants are styles a player keeps for the whole play; frames animate. Everything is single-player: placement, timing and
// the simulator's contacts say who is tackling whom.
export const TAU = Math.PI * 2, sm = t => t * t * (3 - 2 * t);

/** One leg's foot through a run cycle: q in [0,1); stance for the first `st` of it. Returns [forward, height]. */
export function foot(q, stride, st = 0.38, lift = 0.36) {
  q = ((q % 1) + 1) % 1;
  if (q < st) return [stride * (0.5 - q / st), 0.07];
  const u = (q - st) / (1 - st), s = sm(u);
  return [stride * (-0.5 + s), 0.07 + lift * Math.sin(Math.PI * u) * (u < 0.5 ? 1 : 0.85)];
}
/** The pelvis dips over a planted foot and rises in flight (two steps per cycle). */
export function bob(ph, st) {
  let c = 0;
  for (const off of [0, 0.5]) { const q = ((ph + off) % 1 + 1) % 1; if (q < st) c = Math.max(c, 1 - Math.abs(q - st / 2) / (st / 2)); }
  return c;
}
export function runPose(f, frames, style, carry) {
  const ph = f / frames, st = style.st;
  const [lf, lh] = foot(ph, style.stride, st, style.lift), [rf, rh] = foot(ph + 0.5, style.stride, st, style.lift);
  const c = bob(ph, st);
  const pose = {
    hip: [0, 0.04, style.h - (style.bounce ?? 0.055) * c + 0.02 * (1 - c)], lean: style.lean, twist: 0.2 * Math.sin(TAU * ph) * style.twist, roll: 0.04 * Math.sin(TAU * ph),
    head: [style.lean * 0.7 + (style.headUp || 0), -0.12 * Math.sin(TAU * ph) * style.twist + (style.look || 0)],
    feet: { L: [-0.12, lf, lh], R: [0.12, rf, rh] },
    toes: { L: [-0.1, 1, 0], R: [0.1, 1, 0] },
    knees: { L: [-0.05, 1, 0.2], R: [0.05, 1, 0.2] },
    hands: {}, elbows: {},
  };
  for (const [s, off] of [['L', 0], ['R', 0.5]]) {
    const sw = Math.sin(TAU * (ph + off)), sign = s === 'L' ? -1 : 1;     // the arm swings with the opposite leg
    pose.hands[s] = [sign * (0.15 + style.wide), 0.1 + 0.26 * sw * style.arm, -0.36 + 0.1 * Math.abs(sw) + (sw > 0 ? 0.08 * sw : 0) + (style.handZ || 0)];
    pose.elbows[s] = [sign * (style.elbowOut ?? 0.5), -1, -0.3];
  }
  if (carry) { pose.ball = 'tuckR'; pose.bakeBall = true; pose.twist *= 0.5; }
  return pose;
}
export const RUN_STYLES = [
  { h: 0.9, lean: 0.3, stride: 1.25, st: 0.36, lift: 0.36, twist: 1, arm: 1, wide: 0 },
  { h: 0.86, lean: 0.42, stride: 1.1, st: 0.38, lift: 0.3, twist: 0.8, arm: 0.85, wide: -0.02 },
  { h: 0.92, lean: 0.22, stride: 1.35, st: 0.34, lift: 0.4, twist: 1.2, arm: 1.15, wide: 0.04 },
];

export const POSES = {
  stand: { frames: 1, variants: 3, mirrorable: true, uses: 'Wait, watch, dead ball, huddle',
    make: (f, v) => [
      { hip: [0, 0, 0.9], lean: 0.08, feet: { L: [-0.2, -0.02, 0.07], R: [0.2, 0.04, 0.07] }, hands: { L: [-0.36, 0.02, -0.55], R: [0.36, 0.04, -0.55] }, head: [0.05, 0] },
      { hip: [0, 0, 0.91], lean: 0.02, feet: { L: [-0.22, 0, 0.07], R: [0.22, 0.02, 0.07] }, hands: { L: [-0.34, -0.02, -0.4], R: [0.34, -0.02, -0.4] }, elbows: { L: [-1, -0.2, 0], R: [1, -0.2, 0] }, head: [0, 0.2] },
      { hip: [0.03, 0, 0.9], lean: 0.1, roll: -0.05, feet: { L: [-0.16, 0.1, 0.07], R: [0.24, -0.06, 0.07] }, hands: { L: [-0.3, 0.1, -0.5], R: [0.34, 0.02, -0.56] }, head: [0.1, -0.15] },
    ][v] },
  set: { frames: 1, variants: 2, mirrorable: true, uses: 'Pre-snap two-point: backs, receivers, linebackers, secondary',
    make: (f, v) => v === 0
      ? { hip: [0, -0.1, 0.72], lean: 0.62, feet: { L: [-0.24, 0.02, 0.07], R: [0.24, 0.1, 0.07] }, knees: { L: [-0.2, 1, 0], R: [0.2, 1, 0] }, hands: { L: [-0.2, 0.44, -0.44], R: [0.2, 0.44, -0.44] }, head: [0.55, 0] }
      : { hip: [0, -0.08, 0.76], lean: 0.45, feet: { L: [-0.26, 0.05, 0.07], R: [0.26, 0.05, 0.07] }, knees: { L: [-0.25, 1, 0], R: [0.25, 1, 0] }, hands: { L: [-0.2, 0.34, -0.22], R: [0.2, 0.34, -0.22] }, head: [0.4, 0] } },
  stance: { frames: 1, variants: 3, mirrorable: true, uses: 'Linemen: three-point, four-point, two-point',
    make: (f, v) => [
      { hip: [0, -0.18, 0.6], lean: 1.2, feet: { L: [-0.24, -0.02, 0.07], R: [0.22, -0.22, 0.07] }, knees: { L: [-0.2, 1, 0], R: [0.2, 1, 0] },
        hands: { R: [0.1, 0.62, -0.02], L: [-0.2, 0.26, -0.34] }, elbows: { R: [0.3, 0, -1], L: [-1, 0, -0.5] }, head: [0.95, 0] },
      { hip: [0, -0.2, 0.58], lean: 1.28, feet: { L: [-0.26, -0.1, 0.07], R: [0.26, -0.1, 0.07] }, knees: { L: [-0.2, 1, 0], R: [0.2, 1, 0] },
        hands: { R: [0.14, 0.6, 0.02], L: [-0.14, 0.6, 0.02] }, elbows: { R: [0.3, 0, -1], L: [-0.3, 0, -1] }, head: [1.0, 0] },
      { hip: [0, -0.12, 0.74], lean: 0.5, feet: { L: [-0.27, -0.06, 0.07], R: [0.27, 0.02, 0.07] }, knees: { L: [-0.3, 1, 0], R: [0.3, 1, 0] },
        hands: { L: [-0.16, 0.36, -0.14], R: [0.16, 0.36, -0.14] }, elbows: { L: [-1, -0.3, -0.5], R: [1, -0.3, -0.5] }, head: [0.35, 0] },
    ][v] },
  run: { frames: 8, variants: 3, mirrorable: true, fps: 16, uses: 'Pursuit, routes, blocking in space, coverage',
    make: (f, v) => runPose(f, 8, RUN_STYLES[v], false) },
  sprint: { frames: 8, variants: 2, mirrorable: true, fps: 16, uses: 'The ball carrier: the ball tucked, one arm pumping',
    make: (f, v) => runPose(f, 8, v ? { ...RUN_STYLES[1], lean: 0.46 } : RUN_STYLES[0], true) },
  backpedal: { frames: 6, variants: 1, mirrorable: true, fps: 10, uses: 'Coverage drop, QB drop, walking back',
    make: f => {
      const ph = f / 6, [lf, lh] = foot(1 - ph, 0.55, 0.5, 0.13), [rf, rh] = foot(1 - ph + 0.5, 0.55, 0.5, 0.13);
      return { hip: [0, -0.05, 0.8 - 0.02 * Math.abs(Math.sin(TAU * ph))], lean: 0.4, head: [0.3, 0],
        feet: { L: [-0.17, lf, lh], R: [0.17, rf, rh] }, knees: { L: [-0.2, 1, 0], R: [0.2, 1, 0] },
        hands: { L: [-0.22, 0.2 + 0.1 * Math.sin(TAU * ph), -0.4], R: [0.22, 0.2 - 0.1 * Math.sin(TAU * ph), -0.4] } };
    } },
  shuffle: { frames: 6, variants: 1, mirrorable: true, fps: 10, uses: 'Lateral steps: coverage, pursuit angles, pass rush reset',
    make: f => {
      const ph = f / 6, open = 0.5 + 0.22 * Math.cos(TAU * ph), lift = Math.max(0, Math.sin(TAU * ph)) * 0.12;
      return { hip: [0.05 * Math.sin(TAU * ph), 0, 0.78], lean: 0.42, head: [0.3, 0],
        feet: { L: [-open / 2, 0.02, 0.07 + lift], R: [open / 2, -0.02, 0.07] }, knees: { L: [-0.4, 1, 0], R: [0.4, 1, 0] },
        hands: { L: [-0.24, 0.3, -0.3], R: [0.24, 0.3, -0.3] } };
    } },
  push: { frames: 4, variants: 3, mirrorable: true, fps: 10, uses: 'Drive block, holding the point, pass rush in contact, pile',
    make: (f, v) => {
      const ph = f / 4, st = [0.5, 0.42, 0.55][v], [lf, lh] = foot(ph, 0.5, st, 0.14), [rf, rh] = foot(ph + 0.5, 0.5, st, 0.14);
      const lean = [0.8, 0.95, 0.62][v], h = [0.72, 0.66, 0.78][v];
      return { hip: [0, -0.1, h - 0.015 * Math.abs(Math.sin(TAU * ph))], lean, head: [lean * 0.75, 0], roll: [0, 0, 0.06][v],
        feet: { L: [-0.22, lf - 0.2, lh], R: [0.22, rf - 0.2, rh] }, knees: { L: [-0.2, 1, 0], R: [0.2, 1, 0] },
        hands: { L: [-0.18, 0.44, -0.2 + 0.03 * Math.sin(TAU * ph)], R: [0.18, 0.44, -0.2 - 0.03 * Math.sin(TAU * ph)] },
        elbows: { L: [-1, -0.2, -0.6], R: [1, -0.2, -0.6] } };
    } },
  passset: { frames: 4, variants: 1, mirrorable: true, fps: 8, uses: 'Pass protection: kick-slide, hands up',
    make: f => {
      const ph = f / 4, open = 0.62 + 0.14 * Math.cos(TAU * ph);
      return { hip: [0, -0.08 - 0.05 * ph, 0.76], lean: 0.4, head: [0.3, 0],
        feet: { L: [-open / 2, -0.05, 0.07 + 0.08 * Math.max(0, Math.sin(TAU * ph))], R: [open / 2, -0.12, 0.07] }, knees: { L: [-0.4, 1, 0], R: [0.4, 1, 0] },
        hands: { L: [-0.15, 0.4, -0.1], R: [0.15, 0.4, -0.1] }, elbows: { L: [-1, -0.3, -0.5], R: [1, -0.3, -0.5] } };
    } },
  shove: { frames: 1, variants: 1, mirrorable: true, uses: 'Two-hand shove, shed, jam',
    make: () => ({ hip: [0, -0.08, 0.78], lean: 0.45, head: [0.3, 0], feet: { L: [-0.24, 0.1, 0.07], R: [0.22, -0.3, 0.07] },
      hands: { L: [-0.14, 0.64, -0.02], R: [0.14, 0.64, -0.02] }, elbows: { L: [-1, 0, -0.3], R: [1, 0, -0.3] } }) },
  reach: { frames: 1, variants: 1, mirrorable: false, uses: 'Grab, handoff, contest, offer a hand',
    make: () => ({ hip: [0, 0, 0.84], lean: 0.32, head: [0.2, 0], feet: { L: [-0.2, 0.12, 0.07], R: [0.22, -0.12, 0.07] },
      hands: { L: [-0.18, 0.5, -0.3], R: [0.2, 0.52, -0.26] } }) },
  wrap: { frames: 2, variants: 1, mirrorable: true, fps: 8, uses: 'Tackle: arms around the carrier, then drive',
    make: f => ({ hip: [0, -0.12, 0.72], lean: 0.78, head: [0.45, 0.25], feet: { L: [-0.26, 0.1, 0.07], R: [0.2, -0.36, 0.07] },
      knees: { L: [-0.2, 1, 0], R: [0.2, 1, 0] },
      hands: f ? { L: [-0.06, 0.42, -0.3], R: [0.1, 0.4, -0.28] } : { L: [-0.34, 0.44, -0.24], R: [0.34, 0.44, -0.24] },
      elbows: { L: [-1, 0, 0.1], R: [1, 0, 0.1] } }) },
  dive: { frames: 2, variants: 2, mirrorable: false, fps: 8, uses: 'Diving tackle, lunge, dive for the pylon',
    make: (f, v) => ({ hip: [0, 0, 0.9], lean: 0.1, head: [0.2, 0], feet: { L: [-0.14, -0.25, 0.07], R: [0.14, -0.1, 0.2] },
      hands: v ? { L: [-0.2, 0.32, 0.3], R: [0.18, 0.4, 0.26] } : { L: [-0.16, 0.2, 0.55], R: [0.16, 0.2, 0.55] },
      body: f ? { pitch: -1.4, roll: v ? 0.25 : 0, center: true, ground: 0.14 } : { pitch: -0.95, roll: v ? 0.15 : 0, center: true, ground: 0.3 } }) },
  falling: { frames: 1, variants: 2, mirrorable: true, uses: 'Losing balance: backward (driven back) or forward (tripped)',
    make: (f, v) => v === 0
      ? { hip: [0, 0, 0.82], lean: -0.2, head: [0.4, 0.2], feet: { L: [-0.22, 0.3, 0.07], R: [0.22, 0.1, 0.3] }, hands: { L: [-0.46, 0.1, 0.05], R: [0.46, 0.14, -0.05] }, body: { pitch: 0.55, center: true, ground: 0.07 } }
      : { hip: [0, 0, 0.84], lean: 0.4, head: [0.2, 0], feet: { L: [-0.2, -0.3, 0.3], R: [0.2, 0, 0.07] }, hands: { L: [-0.3, 0.42, -0.3], R: [0.32, 0.4, -0.25] }, body: { pitch: -0.7, center: true, ground: 0.07 } } },
  down: { frames: 1, variants: 3, mirrorable: true, uses: 'On the ground: face down, on the back, on the side',
    make: (f, v) => [
      { hip: [0, 0, 0.9], lean: 0.05, head: [-0.35, 0.3], feet: { L: [-0.2, -0.05, 0.07], R: [0.18, 0.1, 0.25] }, hands: { L: [-0.34, 0.3, 0.2], R: [0.3, 0.1, -0.35] }, body: { pitch: -1.52, center: true, ground: 0.12 } },
      { hip: [0, 0, 0.9], lean: 0.05, head: [0.3, 0], feet: { L: [-0.24, 0.05, 0.25], R: [0.2, 0.05, 0.07] }, hands: { L: [-0.46, 0.05, 0.1], R: [0.4, 0.2, -0.2] }, body: { pitch: 1.5, center: true, ground: 0.12 } },
      { hip: [0, 0, 0.9], lean: 0.25, head: [0.2, 0], feet: { L: [-0.16, 0.2, 0.2], R: [0.16, -0.05, 0.07] }, hands: { L: [-0.2, 0.4, -0.4], R: [0.3, 0.25, -0.2] }, body: { roll: 1.45, center: true, ground: 0.13 } },
    ][v] },
  throw: { frames: 4, variants: 1, mirrorable: true, fps: 10, loop: false, uses: 'Pass: set, wind up, release, follow through; also pitch',
    make: f => [
      { hip: [0, 0, 0.88], lean: 0.12, twist: -0.25, head: [0.1, 0.25], feet: { L: [-0.2, 0.18, 0.07], R: [0.22, -0.12, 0.07] }, hands: { L: [0.02, 0.3, -0.22], R: [0.12, 0.26, -0.18] }, ball: 'both', bakeBall: true },
      { hip: [0, -0.04, 0.88], lean: -0.05, twist: -0.6, head: [0, 0.55], feet: { L: [-0.22, 0.3, 0.1], R: [0.22, -0.18, 0.07] }, hands: { L: [-0.14, 0.42, -0.06], R: [0.34, -0.26, 0.14] }, elbows: { R: [1, -0.3, -0.2] }, ball: 'R', bakeBall: true },
      { hip: [0, 0.06, 0.88], lean: 0.18, twist: 0.35, head: [0.1, 0.1], feet: { L: [-0.22, 0.34, 0.07], R: [0.2, -0.26, 0.1] }, hands: { L: [-0.34, 0.02, -0.34], R: [0.22, 0.34, 0.22] }, elbows: { R: [1, 0, 0.3] }, ball: 'R', bakeBall: true },
      { hip: [0, 0.12, 0.84], lean: 0.42, twist: 0.5, head: [0.3, 0], feet: { L: [-0.2, 0.34, 0.07], R: [0.14, -0.2, 0.2] }, hands: { L: [-0.3, -0.05, -0.4], R: [-0.08, 0.4, -0.42] } },
    ][f] },
  catch: { frames: 2, variants: 1, mirrorable: false, fps: 8, loop: false, uses: 'Hands up for the ball, then secure it',
    make: f => f === 0
      ? { hip: [0, 0, 0.9], lean: -0.05, head: [0.45, 0], feet: { L: [-0.16, 0.14, 0.07], R: [0.18, -0.16, 0.12] }, hands: { L: [-0.1, 0.3, 0.3], R: [0.1, 0.3, 0.3] }, elbows: { L: [-1, -0.2, -0.4], R: [1, -0.2, -0.4] } }
      : { hip: [0, 0, 0.88], lean: 0.2, head: [0.2, 0], feet: { L: [-0.16, 0.14, 0.07], R: [0.18, -0.16, 0.07] }, hands: { L: [-0.02, 0.28, -0.3], R: [0.1, 0.28, -0.28] }, ball: 'tuckR', bakeBall: true } },
  // THE LOB: a taller, slower motion. He sits back on the rear leg, the ball comes up and over the top with the arm near
  // vertical, the release point high and the follow-through up and out; eyes up the field.
  lob: { frames: 4, variants: 1, mirrorable: true, fps: 8, loop: false, uses: 'Lofted pass: over the top, hangs in the air',
    make: f => [
      { hip: [0, -0.02, 0.88], lean: 0.08, twist: -0.3, head: [0.25, 0.3], feet: { L: [-0.2, 0.2, 0.07], R: [0.22, -0.14, 0.07] }, hands: { L: [0.02, 0.3, -0.12], R: [0.12, 0.26, -0.08] }, ball: 'both', bakeBall: true },
      { hip: [0, -0.1, 0.86], lean: -0.2, twist: -0.7, head: [0.35, 0.6], feet: { L: [-0.22, 0.32, 0.12], R: [0.22, -0.22, 0.07] }, hands: { L: [-0.1, 0.46, 0.14], R: [0.3, -0.3, 0.3] }, elbows: { R: [1, -0.4, 0.1] }, ball: 'R', bakeBall: true },
      { hip: [0, 0.02, 0.88], lean: 0.02, twist: 0.25, head: [0.4, 0.1], feet: { L: [-0.22, 0.34, 0.07], R: [0.2, -0.24, 0.1] }, hands: { L: [-0.34, 0.04, -0.3], R: [0.14, 0.2, 0.56] }, elbows: { R: [1, -0.2, 0.4] }, ball: 'R', bakeBall: true },
      { hip: [0, 0.08, 0.87], lean: 0.2, twist: 0.4, head: [0.4, 0], feet: { L: [-0.2, 0.34, 0.07], R: [0.14, -0.18, 0.18] }, hands: { L: [-0.32, -0.02, -0.4], R: [0.02, 0.5, 0.2] } },
    ][f] },
  // THE BULLET: compact. The ball never drops below the ear, a short stride, the hips fire, the arm whips through low and
  // across the body, and the whole body goes with it.
  zip: { frames: 3, variants: 1, mirrorable: true, fps: 14, loop: false, uses: 'Bullet pass: short arm, all hips, on a line',
    make: f => [
      { hip: [0, -0.02, 0.86], lean: 0.1, twist: -0.45, head: [0.1, 0.45], feet: { L: [-0.22, 0.24, 0.1], R: [0.22, -0.14, 0.07] }, hands: { L: [-0.06, 0.4, -0.08], R: [0.3, -0.1, 0.12] }, elbows: { R: [1, -0.3, -0.1] }, ball: 'R', bakeBall: true },
      { hip: [0, 0.1, 0.84], lean: 0.3, twist: 0.3, head: [0.1, 0.05], feet: { L: [-0.22, 0.42, 0.07], R: [0.2, -0.26, 0.12] }, hands: { L: [-0.36, 0.0, -0.3], R: [0.2, 0.5, 0.1] }, elbows: { R: [1, 0, 0.1] }, ball: 'R', bakeBall: true },
      { hip: [0, 0.18, 0.8], lean: 0.6, twist: 0.6, head: [0.35, -0.05], feet: { L: [-0.2, 0.42, 0.07], R: [0.1, -0.1, 0.3] }, hands: { L: [-0.34, -0.08, -0.4], R: [-0.24, 0.38, -0.46] } },
    ][f] },
  // MOSSED: he goes up and takes it at the top of his jump, over the man, arms fully extended overhead, then comes down
  // with it pulled into the chest.
  highpoint: { frames: 3, variants: 1, mirrorable: true, fps: 7, loop: false, uses: 'Catch at the high point, over a defender (jump ball)',
    make: f => [
      { hip: [0, 0, 0.74], lean: 0.18, head: [0.6, 0], feet: { L: [-0.18, 0.08, 0.07], R: [0.18, -0.06, 0.07] }, knees: { L: [-0.2, 1, 0], R: [0.2, 1, 0] }, hands: { L: [-0.18, 0.2, 0.2], R: [0.18, 0.2, 0.2] }, elbows: { L: [-1, -0.2, -0.3], R: [1, -0.2, -0.3] } },
      { hip: [0, 0, 0.92], lean: -0.08, head: [0.85, 0], feet: { L: [-0.14, -0.1, 0.22], R: [0.16, 0.06, 0.12] }, knees: { L: [-0.1, 1, 0], R: [0.1, 1, 0] }, hands: { L: [-0.07, 0.16, 0.66], R: [0.07, 0.16, 0.66] }, elbows: { L: [-1, 0, 0], R: [1, 0, 0] }, ball: [0, 0.24, 0.66], bakeBall: true, body: { lift: 0.38 } },
      { hip: [0, 0, 0.86], lean: 0.12, head: [0.3, 0], feet: { L: [-0.18, 0.1, 0.12], R: [0.18, -0.06, 0.07] }, hands: { L: [-0.04, 0.3, -0.1], R: [0.08, 0.3, -0.08] }, ball: 'both', bakeBall: true, body: { lift: 0.12 } },
    ][f] },
  // BACK SHOULDER: he throttles down, turns his head and shoulders back to the ball coming in behind him on the boundary
  // side, and takes it over that shoulder as the corner runs by.
  backshoulder: { frames: 2, variants: 1, mirrorable: true, fps: 7, loop: false, uses: 'Back-shoulder catch: turned back to a ball behind him (boundary on his right)',
    make: f => f === 0
      ? { hip: [0, -0.06, 0.8], lean: -0.05, twist: -0.85, roll: 0.1, head: [0.3, -1.0], feet: { L: [-0.22, 0.28, 0.07], R: [0.22, -0.08, 0.07] }, knees: { L: [-0.2, 1, 0], R: [0.2, 1, 0] },
          hands: { L: [0.04, -0.12, 0.32], R: [0.34, -0.2, 0.26] }, elbows: { L: [-1, 0.3, -0.3], R: [1, 0.3, -0.3] } }
      : { hip: [0, -0.1, 0.8], lean: 0.15, twist: -0.6, head: [0.2, -0.6], feet: { L: [-0.24, 0.26, 0.07], R: [0.2, -0.12, 0.07] }, knees: { L: [-0.2, 1, 0], R: [0.2, 1, 0] },
          hands: { L: [0.06, 0.24, -0.16] }, ball: 'tuckR', bakeBall: true } },
  // THE LEAD CATCH: a ball out in front, taken at full extension without breaking stride, then tucked on the run.
  reachcatch: { frames: 2, variants: 1, mirrorable: true, fps: 8, loop: false, uses: 'Catch in stride at full extension (a lead ball)',
    make: f => f === 0
      ? { hip: [0, 0.04, 0.88], lean: 0.5, head: [0.6, 0], feet: { L: [-0.12, 0.62, 0.1], R: [0.12, -0.58, 0.28] }, toes: { R: [0.1, 1, 0] }, knees: { L: [-0.05, 1, 0.2], R: [0.05, 1, 0.2] },
          hands: { L: [-0.08, 0.64, 0.06], R: [0.08, 0.64, 0.08] }, elbows: { L: [-1, -0.2, -0.4], R: [1, -0.2, -0.4] }, ball: [0, 0.72, 0.08], bakeBall: true }
      : { ...runPose(2, 8, RUN_STYLES[0], true), lean: 0.4 } },
  // THE BREAKUP: the defender's arm comes through the catch point, swiping down across the receiver's hands.
  swat: { frames: 2, variants: 1, mirrorable: true, fps: 8, loop: false, uses: 'Pass breakup: arm through the catch point',
    make: f => f === 0
      ? { hip: [0, 0, 0.88], lean: 0.12, roll: -0.3, twist: 0.2, head: [0.55, 0.3], feet: { L: [-0.22, 0.2, 0.07], R: [0.2, -0.3, 0.2] }, hands: { L: [-0.36, 0.1, -0.3], R: [0.46, 0.3, 0.44] }, elbows: { R: [1, -0.4, 0] } }
      : { hip: [0, 0.06, 0.82], lean: 0.55, roll: 0.15, twist: -0.3, head: [0.35, 0.1], feet: { L: [-0.22, 0.36, 0.07], R: [0.16, -0.24, 0.24] }, hands: { L: [-0.4, 0.0, -0.36], R: [-0.3, 0.46, -0.24] }, elbows: { R: [1, 0, -0.3] } } },
  carry: { frames: 1, variants: 1, mirrorable: true, uses: 'Holding the ball: QB at the mesh, after the catch, gathering',
    make: () => ({ hip: [0, 0, 0.88], lean: 0.18, head: [0.1, 0], feet: { L: [-0.2, 0.06, 0.07], R: [0.2, -0.06, 0.07] }, hands: { L: [-0.3, 0.1, -0.5] }, ball: 'tuckR', bakeBall: true }) },
  juke: { frames: 2, variants: 1, mirrorable: true, fps: 10, uses: 'The carrier plants and cuts',
    make: f => f === 0
      ? { hip: [-0.1, 0, 0.78], lean: 0.32, roll: -0.32, head: [0.2, 0.3], feet: { L: [-0.62, 0.05, 0.07], R: [0.1, 0.1, 0.18] }, knees: { L: [-0.6, 1, 0], R: [0.2, 1, 0] }, hands: { L: [-0.46, 0.15, -0.2] }, ball: 'tuckR', bakeBall: true }
      : { hip: [0.12, 0.05, 0.82], lean: 0.36, roll: 0.25, head: [0.2, -0.2], feet: { L: [-0.3, -0.2, 0.2], R: [0.42, 0.15, 0.07] }, knees: { L: [-0.2, 1, 0], R: [0.5, 1, 0] }, hands: { L: [-0.4, 0.3, -0.2] }, ball: 'tuckR', bakeBall: true } },
  // THE SPIN: plant the outside foot, drop the hips, turn the back to the tackler with both arms over the ball, swing the
  // free leg around, come out low and accelerating. The pivot foot stays nailed to the turf through the turn.
  spin: { frames: 6, variants: 1, mirrorable: true, fps: 14, loop: false, uses: 'Spin move out of a tackle (the tackler on his left)',
    make: f => {
      const yaw = [0, -1.0, -2.2, -3.5, -4.9, -6.28][f];
      const cover = f >= 1 && f <= 4;                                                // both arms over the ball, back to the man
      // the free leg stays under him and comes around close behind the pivot foot (a tight turn, not a leg flung out)
      const free = [[0.24, -0.2, 0.07], [0.22, -0.28, 0.16], [0.14, -0.3, 0.2], [0.1, -0.24, 0.18], [0.16, -0.16, 0.12], [0.2, -0.42, 0.22]][f];
      return { hip: [0.02, 0, [0.84, 0.82, 0.83, 0.83, 0.83, 0.86][f]], lean: [0.24, 0.34, 0.34, 0.32, 0.34, 0.45][f], roll: [0.04, 0.1, 0.12, 0.1, 0.06, 0][f],
        head: [0.25, [0.3, 0.5, 0.7, 0.4, 0.2, 0][f]],
        feet: { L: [-0.16, 0.16, 0.07], R: free }, knees: { L: [-0.15, 1, 0.1], R: [0.15, 1, 0.1] },
        hands: cover ? { L: [0.1, 0.24, -0.22] } : f === 5 ? { L: [-0.28, 0.4, -0.2] } : { L: [-0.36, 0.22, -0.26] },
        elbows: { L: cover ? [-0.6, 0.5, -0.4] : [-1, -0.3, -0.3] },
        ball: 'tuckR', bakeBall: true, body: { yaw, pivot: [-0.16, 0.16, 0] } };
    } },
  // THE STIFF ARM: cock the free hand, punch it into the tackler's facemask and lock the elbow, then lean away from him
  // and keep the legs running with the ball tucked on the far side.
  stiffarm: { frames: 3, variants: 1, mirrorable: true, fps: 8, loop: false, uses: 'Stiff arm: the free arm locked out at a tackler on his left',
    make: f => {
      const ph = f / 3, [lf, lh] = foot(ph, 0.9, 0.42, 0.26), [rf, rh] = foot(ph + 0.5, 0.9, 0.42, 0.26);
      return { hip: [0.06 * f, 0.02, 0.84 - 0.02 * f], lean: 0.34, roll: [0.1, 0.26, 0.34][f], twist: [0.2, 0.34, 0.3][f],
        head: [0.2, [0.45, 0.35, 0.2][f]],
        feet: { L: [-0.14, lf, lh], R: [0.14, rf, rh] }, knees: { L: [-0.05, 1, 0.2], R: [0.05, 1, 0.2] },
        hands: { L: [[-0.4, 0.14, -0.06], [-0.82, 0.16, -0.08], [-0.82, 0.08, -0.14]][f] },
        elbows: { L: [[-0.6, -1, -0.6], [0, -1, -0.4], [0, -1, -0.4]][f] },
        ball: 'tuckR', bakeBall: true };
    } },
  drive: { frames: 4, variants: 1, mirrorable: true, fps: 10, uses: 'The carrier in contact: legs churning, ball tucked, free arm fighting',
    make: f => {
      const ph = f / 4, [lf, lh] = foot(ph, 0.55, 0.5, 0.15), [rf, rh] = foot(ph + 0.5, 0.55, 0.5, 0.15);
      return { hip: [0, -0.06, 0.76 - 0.015 * Math.abs(Math.sin(TAU * ph))], lean: 0.62, head: [0.4, 0.1], feet: { L: [-0.2, lf - 0.15, lh], R: [0.2, rf - 0.15, rh] },
        knees: { L: [-0.2, 1, 0], R: [0.2, 1, 0] }, hands: { L: [-0.28, 0.46, -0.12 + 0.04 * Math.sin(TAU * ph)] }, elbows: { L: [-1, -0.2, -0.4] }, ball: 'tuckR', bakeBall: true };
    } },
  stumble: { frames: 1, variants: 1, mirrorable: true, uses: 'Off balance, broken tackle, a late shove',
    make: () => ({ hip: [0.06, 0, 0.8], lean: 0.4, roll: -0.3, head: [0.1, 0.4], feet: { L: [-0.04, 0.2, 0.07], R: [0.3, -0.25, 0.22] },
      hands: { L: [-0.56, 0.2, 0.08], R: [0.3, 0.3, -0.38] } }) },
  tired: { frames: 1, variants: 1, mirrorable: false, uses: 'Hands on knees after the whistle',
    make: () => ({ hip: [0, -0.1, 0.8], lean: 0.95, head: [0.5, 0], feet: { L: [-0.24, 0.08, 0.07], R: [0.24, 0.08, 0.07] }, knees: { L: [-0.2, 1, 0], R: [0.2, 1, 0] },
      hands: { L: [-0.18, 0.5, -0.5], R: [0.18, 0.5, -0.5] } }) },
  signal: { frames: 1, variants: 2, mirrorable: true, uses: 'Touchdown, celebrate, call for the ball',
    make: (f, v) => ({ hip: [0, 0, 0.92], lean: -0.05, head: [0.3, 0], feet: { L: [-0.2, 0.04, 0.07], R: [0.2, -0.04, 0.07] },
      hands: v ? { L: [-0.34, 0.05, 0.62], R: [0.34, 0.05, 0.62] } : { L: [-0.3, 0.1, -0.5], R: [0.12, 0.08, 0.66] }, ball: v ? null : 'L', bakeBall: !v }) },
  rise: { frames: 3, variants: 1, mirrorable: true, fps: 5, loop: false, uses: 'Getting up: a knee, a hand, then up',
    make: f => [
      { hip: [0, -0.1, 0.48], lean: 0.75, head: [0.3, 0], feet: { L: [-0.2, 0.32, 0.07], R: [0.2, -0.45, 0.14] }, knees: { R: [0.1, 0.4, -1] }, hands: { L: [-0.24, 0.5, -0.45], R: [0.24, 0.5, -0.45] } },
      { hip: [0, -0.05, 0.64], lean: 0.6, head: [0.2, 0], feet: { L: [-0.2, 0.3, 0.07], R: [0.2, -0.25, 0.07] }, hands: { L: [-0.2, 0.44, -0.5], R: [0.26, 0.2, -0.45] } },
      { hip: [0, 0, 0.82], lean: 0.25, head: [0.1, 0], feet: { L: [-0.2, 0.1, 0.07], R: [0.2, -0.08, 0.07] }, hands: { L: [-0.32, 0.1, -0.5], R: [0.32, 0.08, -0.5] } },
    ][f] },
};
