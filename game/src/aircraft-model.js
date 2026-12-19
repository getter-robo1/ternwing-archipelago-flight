// The little Ternwing herself: a cream-and-coral prop plane built from
// flat-shaded polygons. Local axes: +x right wing, +y up, +z toward tail.

const CREAM = [246, 236, 214];
const CORAL = [232, 84, 62];
const TEAL = [24, 122, 134];
const DARK = [38, 44, 54];
const GLASS = [126, 206, 232];
const TYRE = [26, 28, 32];

function quad(parts, a, b, c, d, color, opts = {}) {
  parts.push({ pts: [a, b, c, d], color, ...opts });
}

function tri(parts, a, b, c, color, opts = {}) {
  parts.push({ pts: [a, b, c], color, ...opts });
}

// One tapered fuselage segment between two stations, as an 8-sided tube
// approximated by four visible slabs (top, two sides, belly).
function fuselageSegment(parts, z0, w0, h0, z1, w1, h1, color) {
  const ring = (z, w, h) => [
    [-w, h * 0.55, z], [w, h * 0.55, z], [w, -h * 0.45, z], [-w, -h * 0.45, z],
  ];
  const a = ring(z0, w0, h0);
  const b = ring(z1, w1, h1);
  quad(parts, a[0], a[1], b[1], b[0], color);
  quad(parts, a[1], a[2], b[2], b[1], shade(color, 0.88));
  quad(parts, a[2], a[3], b[3], b[2], shade(color, 0.72));
  quad(parts, a[3], a[0], b[0], b[3], shade(color, 0.95));
}

function shade(rgb, f) {
  return rgb.map((v) => Math.max(0, Math.min(255, Math.round(v * f))));
}

export function buildAircraftParts({ gearDown, flaps, propAngle, damage, throttle }) {
  const parts = [];

  // Fuselage: cowling, cabin, tapering tail cone.
  fuselageSegment(parts, -5.4, 0.72, 1.5, -3.4, 1.05, 2.0, CORAL);
  fuselageSegment(parts, -3.4, 1.05, 2.0, 0.6, 1.12, 2.15, CREAM);
  fuselageSegment(parts, 0.6, 1.12, 2.15, 3.4, 0.62, 1.35, CREAM);
  fuselageSegment(parts, 3.4, 0.62, 1.35, 5.6, 0.3, 0.8, CORAL);
  // Coral cheatline along the cabin sides.
  quad(parts, [1.13, 0.1, -3.2], [1.13, -0.28, -3.2], [0.64, -0.1, 3.3], [0.64, 0.22, 3.3], CORAL);
  quad(parts, [-1.13, -0.28, -3.2], [-1.13, 0.1, -3.2], [-0.64, 0.22, 3.3], [-0.64, -0.1, 3.3], CORAL);

  // Canopy glass with a cream frame spine.
  quad(parts, [-0.82, 1.02, -2.5], [0.82, 1.02, -2.5], [0.72, 1.62, -0.7], [-0.72, 1.62, -0.7], GLASS, { glass: true });
  quad(parts, [-0.72, 1.62, -0.7], [0.72, 1.62, -0.7], [0.6, 1.3, 0.9], [-0.6, 1.3, 0.9], shade(GLASS, 0.9), { glass: true });
  quad(parts, [0.82, 1.02, -2.5], [0.95, 0.55, -2.2], [0.72, 0.75, 0.7], [0.6, 1.3, 0.9], shade(GLASS, 0.82), { glass: true });
  quad(parts, [-0.95, 0.55, -2.2], [-0.82, 1.02, -2.5], [-0.6, 1.3, 0.9], [-0.72, 0.75, 0.7], shade(GLASS, 0.82), { glass: true });
  quad(parts, [-0.14, 1.66, -0.7], [0.14, 1.66, -0.7], [0.12, 1.34, 0.9], [-0.12, 1.34, 0.9], CREAM);

  // Main wing: teal tops, coral tips, flap and aileron hints.
  const wingY = 0.92;
  const flapDrop = flaps * 0.5;
  for (const side of [1, -1]) {
    const root = 0.9 * side, tip = 7.6 * side;
    quad(parts, [root, wingY, -1.7], [tip, wingY + 0.55, -1.15], [tip, wingY + 0.55, 0.55], [root, wingY, 0.75], TEAL);
    quad(parts, [root, wingY - 0.16, 0.75], [tip, wingY + 0.39, 0.55], [tip, wingY + 0.55, 0.55], [root, wingY, 0.75], shade(TEAL, 0.7));
    quad(parts, [6.3 * side, wingY + 0.47, -1.24], [tip, wingY + 0.55, -1.15], [tip, wingY + 0.55, 0.55], [6.3 * side, wingY + 0.47, 0.58], CORAL);
    // Flap trailing edge, drooping with the flap lever.
    quad(parts, [1.1 * side, wingY - 0.05, 0.75], [4.4 * side, wingY + 0.24, 0.62],
      [4.4 * side, wingY + 0.24 - flapDrop, 1.45], [1.1 * side, wingY - 0.05 - flapDrop, 1.55], shade(TEAL, 0.82));
    // Wing strut down to the fuselage.
    quad(parts, [3.4 * side, wingY + 0.18, -0.6], [3.55 * side, wingY + 0.18, -0.35],
      [0.95 * side, -0.55, -0.5], [0.85 * side, -0.55, -0.75], DARK);
    // Navigation light: green starboard, red port, lit and glowing.
    const lamp = side > 0 ? [80, 255, 150] : [255, 90, 80];
    tri(parts, [tip, wingY + 0.55, -0.3], [tip + 0.34 * side, wingY + 0.42, 0.05], [tip, wingY + 0.55, 0.4], lamp, { glow: true });
  }

  // Tail feathers with a coral rudder and a white flash.
  quad(parts, [-3.1, 0.62, 4.5], [3.1, 0.62, 4.5], [3.1, 0.62, 5.9], [-3.1, 0.62, 5.9], TEAL);
  quad(parts, [-0.09, 0.7, 3.9], [0.09, 0.7, 3.9], [0.09, 2.75, 5.2], [-0.09, 2.75, 5.2], CORAL);
  quad(parts, [0.1, 0.75, 4.6], [0.1, 2.6, 5.25], [0.1, 2.75, 5.85], [0.1, 0.75, 5.95], shade(CORAL, 0.92));
  quad(parts, [-0.1, 2.6, 5.25], [-0.1, 0.75, 4.6], [-0.1, 0.75, 5.95], [-0.1, 2.75, 5.85], shade(CORAL, 0.92));
  tri(parts, [0.11, 1.9, 5.0], [0.11, 2.45, 5.5], [0.11, 1.55, 5.7], CREAM);
  tri(parts, [-0.11, 2.45, 5.5], [-0.11, 1.9, 5.0], [-0.11, 1.55, 5.7], CREAM);

  // Propeller: spinner, two blades and a translucent blur disc at power.
  const blur = 0.1 + throttle * 0.22;
  const disc = [];
  for (let i = 0; i < 18; i++) {
    const a = (i / 18) * Math.PI * 2;
    disc.push([Math.cos(a) * 2.45, 0.15 + Math.sin(a) * 2.45, -5.62]);
  }
  parts.push({ pts: disc, color: [220, 235, 245], alpha: blur, glow: true });
  for (const flip of [0, Math.PI]) {
    const a = propAngle + flip;
    const dx = Math.cos(a), dy = Math.sin(a);
    const px = -dy * 0.17, py = dx * 0.17;
    quad(parts,
      [px, 0.15 + py, -5.68], [-px, 0.15 - py, -5.68],
      [dx * 2.4 - px * 0.5, 0.15 + dy * 2.4 - py * 0.5, -5.68],
      [dx * 2.4 + px * 0.5, 0.15 + dy * 2.4 + py * 0.5, -5.68], DARK);
    quad(parts,
      [dx * 2.02 + px * 0.6, 0.15 + dy * 2.02 + py * 0.6, -5.69],
      [dx * 2.02 - px * 0.6, 0.15 + dy * 2.02 - py * 0.6, -5.69],
      [dx * 2.4 - px * 0.5, 0.15 + dy * 2.4 - py * 0.5, -5.69],
      [dx * 2.4 + px * 0.5, 0.15 + dy * 2.4 + py * 0.5, -5.69], [250, 205, 80]);
  }
  tri(parts, [-0.42, -0.2, -5.55], [0.42, -0.2, -5.55], [0, 0.18, -6.35], CORAL);
  tri(parts, [-0.42, 0.55, -5.55], [0, 0.18, -6.35], [0.42, 0.55, -5.55], shade(CORAL, 1.12));

  // Fixed-looking gear that folds away: legs, spats and wheels.
  if (gearDown) {
    for (const side of [1, -1]) {
      quad(parts, [0.75 * side, -0.7, -1.9], [1.55 * side, -2.15, -1.75], [1.72 * side, -2.15, -1.35], [0.9 * side, -0.7, -1.4], DARK);
      quad(parts, [1.28 * side, -2.62, -2.05], [1.86 * side, -2.62, -2.05], [1.86 * side, -1.78, -1.15], [1.28 * side, -1.78, -1.15], CORAL);
      quad(parts, [1.42 * side, -2.85, -1.95], [1.74 * side, -2.85, -1.95], [1.74 * side, -2.2, -1.25], [1.42 * side, -2.2, -1.25], TYRE);
    }
    quad(parts, [-0.12, -0.35, 5.2], [0.12, -0.35, 5.2], [0.1, -1.05, 5.6], [-0.1, -1.05, 5.6], TYRE);
  }

  if (damage > 45) {
    // A scorched, torn wing panel tells the story without a word.
    quad(parts, [2.2, wingY + 0.06, -1.35], [4.1, wingY + 0.2, -1.2], [3.7, wingY + 0.2, 0.2], [2.5, wingY + 0.06, 0.35], [52, 48, 46]);
  }
  return parts;
}

// Cockpit interior seen from the pilot seat: glareshield, panel and stick.
// Drawn in screen space by the HUD, shaped here so the model owns its look.
export function cockpitPanelShape(width, height) {
  return {
    shield: [
      [width * 0.1, height], [width * 0.16, height * 0.8], [width * 0.36, height * 0.735],
      [width * 0.64, height * 0.735], [width * 0.84, height * 0.8], [width * 0.9, height],
    ],
    pillars: [
      [[width * 0.085, height], [width * 0.115, height * 0.36], [width * 0.15, height * 0.33], [width * 0.145, height]],
      [[width * 0.915, height], [width * 0.885, height * 0.36], [width * 0.85, height * 0.33], [width * 0.855, height]],
    ],
  };
}
