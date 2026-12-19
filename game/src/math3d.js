// Small vector and angle helpers shared by physics, camera and renderer.
// World axes: +x east, +y up, +z south. Heading 0 faces north (-z).

export const TAU = Math.PI * 2;
export const DEG = Math.PI / 180;

export function clamp(value, low, high) {
  return value < low ? low : value > high ? high : value;
}

export function lerp(a, b, t) {
  return a + (b - a) * t;
}

export function smoothstep(edge0, edge1, x) {
  const t = clamp((x - edge0) / (edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
}

export function wrapAngle(angle) {
  let a = angle % TAU;
  if (a > Math.PI) a -= TAU;
  if (a < -Math.PI) a += TAU;
  return a;
}

export function headingDegrees(heading) {
  const deg = Math.round(((heading / DEG) % 360 + 360) % 360);
  return deg === 0 ? 360 : deg;
}

export function pad3(value) {
  return String(Math.round(value)).padStart(3, "0");
}

export function add(a, b) {
  return [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
}

export function sub(a, b) {
  return [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
}

export function scale(a, s) {
  return [a[0] * s, a[1] * s, a[2] * s];
}

export function dot(a, b) {
  return a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
}

export function cross(a, b) {
  return [
    a[1] * b[2] - a[2] * b[1],
    a[2] * b[0] - a[0] * b[2],
    a[0] * b[1] - a[1] * b[0],
  ];
}

export function length(a) {
  return Math.hypot(a[0], a[1], a[2]);
}

export function normalize(a) {
  const n = length(a) || 1;
  return [a[0] / n, a[1] / n, a[2] / n];
}

// Orthonormal basis for a heading/pitch/roll attitude. Roll is positive
// when the right wing drops, the way a pilot banks into a right turn.
export function basisFromAngles(heading, pitch, roll) {
  const ch = Math.cos(heading), sh = Math.sin(heading);
  const cp = Math.cos(pitch), sp = Math.sin(pitch);
  const forward = [sh * cp, sp, -ch * cp];
  const flatRight = [ch, 0, sh];
  const flatUp = cross(flatRight, forward);
  const cr = Math.cos(roll), sr = Math.sin(roll);
  const right = [
    flatRight[0] * cr - flatUp[0] * sr,
    flatRight[1] * cr - flatUp[1] * sr,
    flatRight[2] * cr - flatUp[2] * sr,
  ];
  const up = [
    flatRight[0] * sr + flatUp[0] * cr,
    flatRight[1] * sr + flatUp[1] * cr,
    flatRight[2] * sr + flatUp[2] * cr,
  ];
  return { forward, right, up };
}

export function localToWorld(origin, basis, local) {
  return [
    origin[0] + basis.right[0] * local[0] + basis.up[0] * local[1] - basis.forward[0] * local[2],
    origin[1] + basis.right[1] * local[0] + basis.up[1] * local[1] - basis.forward[1] * local[2],
    origin[2] + basis.right[2] * local[0] + basis.up[2] * local[1] - basis.forward[2] * local[2],
  ];
}

// Deterministic hash noise so every pilot flies over the same archipelago.
export function hash2(x, z) {
  let n = Math.sin(x * 127.1 + z * 311.7) * 43758.5453;
  return n - Math.floor(n);
}

export function valueNoise(x, z) {
  const xi = Math.floor(x), zi = Math.floor(z);
  const xf = x - xi, zf = z - zi;
  const u = xf * xf * (3 - 2 * xf);
  const v = zf * zf * (3 - 2 * zf);
  const a = hash2(xi, zi), b = hash2(xi + 1, zi);
  const c = hash2(xi, zi + 1), d = hash2(xi + 1, zi + 1);
  return lerp(lerp(a, b, u), lerp(c, d, u), v);
}

export function fbm(x, z) {
  return (
    valueNoise(x, z) * 0.55 +
    valueNoise(x * 2.13 + 7.3, z * 2.13 + 3.1) * 0.28 +
    valueNoise(x * 4.7 + 13.7, z * 4.7 + 9.2) * 0.17
  );
}

export function seededRandom(seed) {
  let state = seed >>> 0;
  return function nextRandom() {
    state = (state * 1664525 + 1013904223) >>> 0;
    return state / 4294967296;
  };
}

export function mixColor(rgbA, rgbB, t) {
  return [
    Math.round(lerp(rgbA[0], rgbB[0], t)),
    Math.round(lerp(rgbA[1], rgbB[1], t)),
    Math.round(lerp(rgbA[2], rgbB[2], t)),
  ];
}

export function cssColor(rgb, alpha = 1) {
  return `rgba(${rgb[0]},${rgb[1]},${rgb[2]},${alpha})`;
}

export function shadeColor(rgb, factor) {
  return [
    clamp(Math.round(rgb[0] * factor), 0, 255),
    clamp(Math.round(rgb[1] * factor), 0, 255),
    clamp(Math.round(rgb[2] * factor), 0, 255),
  ];
}
