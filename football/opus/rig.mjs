// OPUS SPRITES -- the skeleton. Units are yards. Body-local frame: x = the player's right, y = forward, z = up, origin on
// the turf under the pelvis. A pose is data (see poses.mjs); solve() turns it into joint positions for one build.

export const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
export const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const mul = (a, s) => [a[0] * s, a[1] * s, a[2] * s];
export const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const len = a => Math.hypot(a[0], a[1], a[2]);
export const norm = a => { const l = len(a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
export const mix = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
export const clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v));

/** Rotate v about a unit axis by angle (Rodrigues). */
export function rot(v, axis, angle) {
  const c = Math.cos(angle), s = Math.sin(angle), k = axis;
  return add(add(mul(v, c), mul(cross(k, v), s)), mul(k, dot(k, v) * (1 - c)));
}

/** The three builds. Lengths are yards for a 6'2" player; the factors reshape him without changing his joints' logic. */
export const BUILDS = {
  lineman: { id: 'lineman', height: 0.99, width: 1.20, girth: 1.26, belly: 1.45, pads: 1.12, limb: 1.18 },
  medium:  { id: 'medium',  height: 1.00, width: 1.00, girth: 1.00, belly: 1.00, pads: 1.00, limb: 1.00 },
  lean:    { id: 'lean',    height: 1.03, width: 0.90, girth: 0.86, belly: 0.86, pads: 0.92, limb: 0.86 },
};

const L = { thigh: 0.475, shin: 0.465, upper: 0.305, fore: 0.285, spine: 0.57, hipHalf: 0.105, shoulderHalf: 0.25, neck: 0.065, head: 0.17 };

/** Two-bone IK: the middle joint for a limb from a to target with lengths l1, l2, bending toward `pole`. */
export function ik(a, target, l1, l2, pole) {
  const raw = sub(target, a), d = clamp(len(raw), 0.02, l1 + l2 - 0.0005), axis = norm(raw), end = add(a, mul(axis, d));
  let bend = sub(pole, mul(axis, dot(pole, axis)));
  if (len(bend) < 1e-4) bend = sub([0, 0, 1], mul(axis, axis[2]));
  bend = norm(bend);
  const along = (l1 * l1 - l2 * l2 + d * d) / (2 * d), h = Math.sqrt(Math.max(0, l1 * l1 - along * along));
  return [add(add(a, mul(axis, along)), mul(bend, h)), end];
}

/**
 * Solve a pose for a build. Pose fields (all optional; see poses.mjs):
 *   hip:[x,y,z]     pelvis center, root frame
 *   lean, twist, roll   torso pitch forward, yaw left(+), roll right-shoulder-down(+), radians
 *   head:[pitch,yaw]    relative to the torso; +pitch looks up, +yaw looks left
 *   feet:{L,R}      ankle targets, root frame; knees:{L,R} pole vectors (default forward)
 *   hands:{L,R}     wrist targets in the TORSO frame, relative to the point between the shoulders
 *   elbows:{L,R}    pole vectors in the torso frame (default out, back, down)
 *   ball: 'R' | 'L' | 'tuckR' | 'tuckL' | 'both' | [x,y,z] torso frame | null; bakeBall: draw it in the sprite
 *   body:{pitch,roll,yaw,lift,pivot:[x,y,z]}   rigid turn of the whole figure (dives, falls, the ground)
 */
export function solve(pose, build = BUILDS.medium) {
  const H = build.height, W = build.width;
  const hip = pose.hip ? [pose.hip[0] * W, pose.hip[1], pose.hip[2] * H] : [0, 0, 0.93 * H];
  // torso basis: start upright, pitch forward about x, yaw about z, roll about the torso's forward
  let ex = [1, 0, 0], ey = [0, 1, 0], ez = [0, 0, 1];
  const turn = (axis, a) => { ex = rot(ex, axis, a); ey = rot(ey, axis, a); ez = rot(ez, axis, a); };
  if (pose.twist) turn([0, 0, 1], pose.twist);
  if (pose.lean) turn(ex, -pose.lean);           // +lean = forward (a +angle about x would tip the torso back)
  if (pose.roll) turn(ey, pose.roll);
  const T = (v, o) => add(o, add(add(mul(ex, v[0]), mul(ey, v[1])), mul(ez, v[2])));
  const j = { pelvis: hip, basis: { ex, ey, ez } };
  j.chest = T([0, 0, L.spine * 0.72 * H], hip);
  j.neck = T([0, 0, L.spine * H], hip);
  const sh = L.shoulderHalf * W * build.pads;
  j.RShoulder = T([sh, 0, -0.035], j.neck); j.LShoulder = T([-sh, 0, -0.035], j.neck);
  j.RHip = add(hip, mul(ex, L.hipHalf * W)); j.LHip = add(hip, mul(ex, -L.hipHalf * W));
  // head: pitched and turned relative to the torso
  const [hp, hy] = pose.head || [0, 0];
  let hx = ex, hyv = ey, hz = ez;
  if (hy) { hx = rot(hx, hz, hy); hyv = rot(hyv, hz, hy); }
  if (hp) { hyv = rot(hyv, hx, hp); hz = rot(hz, hx, hp); }
  j.head = add(add(j.neck, mul(hz, L.neck + L.head * 0.78)), mul(hyv, 0.02));
  j.headBasis = { ex: hx, ey: hyv, ez: hz };
  // legs
  const feet = pose.feet || { L: [-0.15, 0, 0.07], R: [0.15, 0, 0.07] };
  for (const s of ['L', 'R']) {
    const sign = s === 'L' ? -1 : 1, f = feet[s];
    const target = [f[0] * W, f[1], f[2]];
    const pole = (pose.knees && pose.knees[s]) || [sign * 0.12, 1, 0.1];
    [j[s + 'Knee'], j[s + 'Ankle']] = ik(j[s + 'Hip'], target, L.thigh * H, L.shin * H, pole);
    const toe = pose.toes && pose.toes[s] ? pose.toes[s] : norm([sign * 0.18, 1, 0]);
    j[s + 'Toe'] = add(j[s + 'Ankle'], mul(norm([toe[0], toe[1], 0]), 0.16));
  }
  // arms: targets in the torso frame, relative to the point between the shoulders
  const top = mix(j.RShoulder, j.LShoulder, 0.5);
  const tuck = { R: [0.2, 0.13, -0.29], L: [-0.2, 0.13, -0.29] };
  let ball = null;
  let ballAxis = norm(add(ey, mul(ez, 0.1)));
  if (pose.ball === 'tuckR' || pose.ball === 'tuckL') {
    // "high and tight": against the ribs under the arm, nose up and forward in the hand, the forearm along the outside
    const s = pose.ball === 'tuckR' ? 'R' : 'L', sign = s === 'R' ? 1 : -1;
    ball = T([sign * 0.25 * W, 0.1, -0.23], top);
    ballAxis = norm(add(add(ey, mul(ez, 0.45)), mul(ex, -sign * 0.12)));
    pose = { ...pose, hands: { ...(pose.hands || {}), [s]: [sign * 0.22, 0.25, -0.18] },
      elbows: { ...(pose.elbows || {}), [s]: [sign * 0.6, -0.6, -0.5] } };
  }
  const hands = pose.hands || { L: [-0.3, 0.05, -0.55], R: [0.3, 0.05, -0.55] };
  for (const s of ['L', 'R']) {
    const sign = s === 'L' ? -1 : 1, h = hands[s] || tuck[s];
    const target = T([h[0] * W, h[1], h[2]], top);
    const pl = (pose.elbows && pose.elbows[s]) || [sign * 0.8, -0.5, -0.4];
    const pole = add(add(mul(ex, pl[0]), mul(ey, pl[1])), mul(ez, pl[2]));
    [j[s + 'Elbow'], j[s + 'Hand']] = ik(j[s + 'Shoulder'], target, L.upper * H, L.fore * H, pole);
  }
  if (pose.ball === 'R' || pose.ball === 'L') ball = add(j[pose.ball + 'Hand'], mul(ey, 0.07));
  else if (pose.ball === 'both') ball = add(mix(j.RHand, j.LHand, 0.5), mul(ey, 0.06));
  else if (Array.isArray(pose.ball)) ball = T(pose.ball, top);
  if (ball) { j.ball = ball; j.ballAxis = ballAxis; j.bakeBall = !!pose.bakeBall; }
  // the whole figure turned as one (dives, falls, lying down)
  if (pose.body) {
    const b = pose.body, pivot = b.pivot || [0, 0, 0];
    const turnPoint = p => {
      let q = sub(p, pivot);
      if (b.yaw) q = rot(q, [0, 0, 1], b.yaw);
      if (b.pitch) q = rot(q, [1, 0, 0], b.pitch);
      if (b.roll) q = rot(q, [0, 1, 0], b.roll);
      return add(add(q, pivot), [0, b.fwd || 0, b.lift || 0]);
    };
    const turnVec = v => { let q = v; if (b.yaw) q = rot(q, [0, 0, 1], b.yaw); if (b.pitch) q = rot(q, [1, 0, 0], b.pitch); if (b.roll) q = rot(q, [0, 1, 0], b.roll); return q; };
    if (j.ballAxis) j.ballAxis = turnVec(j.ballAxis);
    for (const k of Object.keys(j)) if (Array.isArray(j[k]) && k !== 'ballAxis') j[k] = turnPoint(j[k]);
    for (const key of ['basis', 'headBasis']) j[key] = { ex: turnVec(j[key].ex), ey: turnVec(j[key].ey), ez: turnVec(j[key].ez) };
    // `center`: slide the figure so the pelvis is over the root (the simulator's spot is the body, not the feet)
    if (b.center) { const px = j.pelvis[0], py = j.pelvis[1]; for (const k of Object.keys(j)) if (Array.isArray(j[k]) && k !== 'ballAxis') j[k] = [j[k][0] - px, j[k][1] - py, j[k][2]]; }
    // `ground`: set the lowest joint on the turf (a body lying down or diving low), whatever the turn did to it
    if (b.ground !== undefined) {
      let low = Infinity; for (const k of Object.keys(j)) if (Array.isArray(j[k]) && k !== 'ball' && k !== 'ballAxis') low = Math.min(low, j[k][2]);
      const lift = b.ground - low; for (const k of Object.keys(j)) if (Array.isArray(j[k]) && k !== 'ballAxis') j[k] = [j[k][0], j[k][1], j[k][2] + lift];
    }
  }
  j.lengths = L;
  return j;
}
