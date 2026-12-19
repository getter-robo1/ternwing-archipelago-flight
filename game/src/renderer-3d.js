// Software 3D renderer on a 2D canvas: painter-sorted flat-shaded
// polygons, fog, and a low-poly archipelago. No engine, no assets,
// every pixel drawn from the world model each frame.

import { basisFromAngles, clamp, cssColor, lerp, localToWorld, mixColor, shadeColor, wrapAngle } from "./math3d.js";
import { BOATS, HOUSES, LIGHTHOUSE, RING_ROUTE, RUNWAY, terrainHeight, TREES } from "./archipelago-world.js";
import { buildAircraftParts } from "./aircraft-model.js";
import { CLOUDS } from "./sky-weather.js";

export function createProjector(camera, width, height) {
  const basis = basisFromAngles(camera.heading, camera.pitch, camera.roll);
  const focal = height * 0.98;
  function toCamera(point) {
    const dx = point[0] - camera.pos[0];
    const dy = point[1] - camera.pos[1];
    const dz = point[2] - camera.pos[2];
    return [
      dx * basis.right[0] + dy * basis.right[1] + dz * basis.right[2],
      dx * basis.up[0] + dy * basis.up[1] + dz * basis.up[2],
      dx * basis.forward[0] + dy * basis.forward[1] + dz * basis.forward[2],
    ];
  }
  function project(point) {
    const c = toCamera(point);
    if (c[2] < 2) return null;
    return {
      x: width / 2 + (c[0] / c[2]) * focal,
      y: height / 2 - (c[1] / c[2]) * focal,
      depth: c[2],
      scale: focal / c[2],
    };
  }
  return { basis, focal, toCamera, project, width, height };
}

function clipNear(points, near = 5) {
  const out = [];
  for (let i = 0; i < points.length; i++) {
    const a = points[i];
    const b = points[(i + 1) % points.length];
    const aIn = a[2] >= near;
    const bIn = b[2] >= near;
    if (aIn) out.push(a);
    if (aIn !== bIn) {
      const t = (near - a[2]) / (b[2] - a[2]);
      out.push([lerp(a[0], b[0], t), lerp(a[1], b[1], t), near]);
    }
  }
  return out;
}

export function renderScene(ctx, view) {
  const { width, height, palette, time } = view;
  const projector = createProjector(view.camera, width, height);
  drawSky(ctx, view, projector);

  const drawables = [];
  const addPoly = (worldPts, color, opts = {}) => {
    const camPts = worldPts.map((p) => projector.toCamera(p));
    const clipped = clipNear(camPts, opts.near ?? 5);
    if (clipped.length < 3) return;
    const depth = clipped.reduce((sum, p) => sum + p[2], 0) / clipped.length;
    if (depth > 15000) return;
    const screen = clipped.map((p) => [
      width / 2 + (p[0] / p[2]) * projector.focal,
      height / 2 - (p[1] / p[2]) * projector.focal,
    ]);
    // Cheap frustum cull: skip polys entirely off one side.
    if (screen.every((p) => p[0] < -80) || screen.every((p) => p[0] > width + 80)) return;
    if (screen.every((p) => p[1] < -80) || screen.every((p) => p[1] > height + 80)) return;
    const fogged = applyFog(color, depth, palette, opts.glow ? 0.25 : 1);
    drawables.push({
      depth,
      draw: () => {
        ctx.beginPath();
        ctx.moveTo(screen[0][0], screen[0][1]);
        for (let i = 1; i < screen.length; i++) ctx.lineTo(screen[i][0], screen[i][1]);
        ctx.closePath();
        ctx.fillStyle = cssColor(fogged, opts.alpha ?? 1);
        ctx.fill();
        if (opts.stroke) {
          ctx.strokeStyle = cssColor(opts.stroke, opts.alpha ?? 1);
          ctx.lineWidth = opts.strokeWidth ?? 1.5;
          ctx.stroke();
        }
      },
    });
  };
  const addBillboard = (worldPos, radius, painter) => {
    const p = projector.project(worldPos);
    if (!p || p.depth > 14000) return;
    drawables.push({ depth: p.depth, draw: () => painter(p.x, p.y, radius * p.scale, p) });
  };

  drawOcean(addPoly, view, projector);
  drawTerrain(addPoly, view);
  drawRunway(addPoly, addBillboard, view);
  drawTrees(addPoly, view);
  drawHouses(addPoly, view);
  drawLighthouse(addPoly, addBillboard, view);
  drawBoats(addPoly, view);
  drawRings(addPoly, view, projector, ctx, drawables);
  drawClouds(addBillboard, view);
  drawVolcanoSmoke(addBillboard, view);
  if (view.crate) drawCrate(addPoly, view.crate);
  if (view.mode !== "cockpit") drawAircraft(addPoly, addBillboard, view);
  drawBirds(addBillboard, view);

  drawables.sort((a, b) => b.depth - a.depth);
  for (const item of drawables) item.draw();

  if (view.mode === "cockpit") drawCockpitNose(ctx, view);
  return projector;
}

function applyFog(color, depth, palette, strength = 1) {
  const f = clamp((depth - 1700) / 9500, 0, 0.72) * strength;
  return mixColor(color, palette.fog, f);
}

function drawSky(ctx, view, projector) {
  const { width, height, palette } = view;
  const grad = ctx.createLinearGradient(0, 0, 0, height);
  grad.addColorStop(0, cssColor(palette.zenith));
  grad.addColorStop(0.52, cssColor(mixColor(palette.zenith, palette.horizon, 0.72)));
  grad.addColorStop(0.72, cssColor(palette.horizon));
  grad.addColorStop(1, cssColor(mixColor(palette.horizon, palette.sea, 0.55)));
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, width, height);

  // Sun disc and halo, placed by azimuth/elevation against the camera.
  const relAz = wrapAngle(palette.sunAzimuth - view.camera.heading);
  if (Math.abs(relAz) < 1.5) {
    const sunX = width / 2 + Math.tan(relAz) * projector.focal;
    const sunY = height / 2 - Math.tan(palette.sunElevation - view.camera.pitch) * projector.focal;
    const halo = ctx.createRadialGradient(sunX, sunY, 4, sunX, sunY, height * 0.19);
    halo.addColorStop(0, cssColor(palette.sun, 0.9));
    halo.addColorStop(0.12, cssColor(palette.sun, 0.2));
    halo.addColorStop(1, cssColor(palette.sun, 0));
    ctx.fillStyle = halo;
    ctx.fillRect(0, 0, width, height);
    ctx.beginPath();
    ctx.arc(sunX, sunY, height * 0.035, 0, Math.PI * 2);
    ctx.fillStyle = cssColor([255, 252, 240], 0.98);
    ctx.fill();
  }
}

function drawOcean(addPoly, view, projector) {
  const { palette, camera, time } = view;
  const extent = 15000;
  const cx = camera.pos[0], cz = camera.pos[2];
  addPoly(
    [[cx - extent, 0, cz - extent], [cx + extent, 0, cz - extent], [cx + extent, 0, cz + extent], [cx - extent, 0, cz + extent]],
    palette.sea,
    { near: 8, glow: true },
  );
  // Sun-glitter lane: short bright strokes on a drifting world grid.
  const step = 340;
  const startX = Math.floor((cx - 4200) / step) * step;
  const startZ = Math.floor((cz - 4200) / step) * step;
  for (let x = startX; x < cx + 4200; x += step) {
    for (let z = startZ; z < cz + 4200; z += step) {
      if (terrainHeight(x, z) > 3) continue;
      const wobble = Math.sin(time * 0.9 + x * 0.01 + z * 0.013) * 26;
      addPoly(
        [[x + wobble, 0.7, z], [x + 95 + wobble, 0.7, z + 7], [x + 95 + wobble, 0.7, z + 16], [x + wobble, 0.7, z + 9]],
        mixColor(palette.sea, [190, 238, 250], 0.5),
        { alpha: 0.1 },
      );
    }
  }
}

const TERRAIN_STOPS = [
  { h: -30, color: [16, 92, 128] },
  { h: -6, color: [38, 150, 168] },
  { h: 1, color: [112, 205, 190] },
  { h: 7, color: [238, 216, 160] },
  { h: 20, color: [116, 184, 96] },
  { h: 70, color: [62, 148, 82] },
  { h: 150, color: [46, 116, 74] },
  { h: 260, color: [110, 104, 92] },
  { h: 380, color: [84, 74, 70] },
  { h: 520, color: [196, 188, 182] },
];

function terrainColor(height) {
  for (let i = 0; i < TERRAIN_STOPS.length - 1; i++) {
    const a = TERRAIN_STOPS[i], b = TERRAIN_STOPS[i + 1];
    if (height >= a.h && height <= b.h) {
      return mixColor(a.color, b.color, (height - a.h) / (b.h - a.h));
    }
  }
  return TERRAIN_STOPS[TERRAIN_STOPS.length - 1].color;
}

function drawTerrain(addPoly, view) {
  const { camera, palette } = view;
  const step = 112;
  const cells = 66;
  const originX = Math.floor(camera.pos[0] / step) * step - (cells / 2) * step;
  const originZ = Math.floor(camera.pos[2] / step) * step - (cells / 2) * step;
  const heights = [];
  for (let j = 0; j <= cells; j++) {
    heights.push([]);
    for (let i = 0; i <= cells; i++) {
      heights[j].push(terrainHeight(originX + i * step, originZ + j * step));
    }
  }
  for (let j = 0; j < cells; j++) {
    for (let i = 0; i < cells; i++) {
      const x = originX + i * step;
      const z = originZ + j * step;
      const h00 = heights[j][i], h10 = heights[j][i + 1];
      const h01 = heights[j + 1][i], h11 = heights[j + 1][i + 1];
      const avg = (h00 + h10 + h01 + h11) / 4;
      if (avg < -18) continue; // deep water is the ocean plane's job
      const slopeShade = clamp(1 + ((h00 + h01) - (h10 + h11)) / 260, 0.68, 1.22);
      const checker = (i + j) % 2 === 0 ? 1 : 0.965;
      const color = shadeColor(terrainColor(avg), slopeShade * checker * palette.light);
      addPoly(
        [[x, h00, z], [x + step, h10, z], [x + step, h11, z + step], [x, h01, z + step]],
        color,
      );
    }
  }
}

function drawRunway(addPoly, addBillboard, view) {
  const y = RUNWAY.elevation + 0.45;
  const w = RUNWAY.halfWidth;
  addPoly([[-w - 16, y - 0.2, RUNWAY.zNorth - 30], [w + 16, y - 0.2, RUNWAY.zNorth - 30],
    [w + 16, y - 0.2, RUNWAY.zSouth + 30], [-w - 16, y - 0.2, RUNWAY.zSouth + 30]], [96, 150, 84]);
  addPoly([[-w, y, RUNWAY.zNorth], [w, y, RUNWAY.zNorth], [w, y, RUNWAY.zSouth], [-w, y, RUNWAY.zSouth]], [52, 58, 66]);
  // Edge stripes, threshold piano keys and centreline dashes.
  for (const side of [-1, 1]) {
    addPoly([[side * (w - 3), y + 0.12, RUNWAY.zNorth + 8], [side * w, y + 0.12, RUNWAY.zNorth + 8],
      [side * w, y + 0.12, RUNWAY.zSouth - 8], [side * (w - 3), y + 0.12, RUNWAY.zSouth - 8]], [240, 244, 240]);
  }
  for (let i = -2; i <= 2; i++) {
    addPoly([[i * 12 - 3.4, y + 0.14, RUNWAY.zNorth + 16], [i * 12 + 3.4, y + 0.14, RUNWAY.zNorth + 16],
      [i * 12 + 3.4, y + 0.14, RUNWAY.zNorth + 74], [i * 12 - 3.4, y + 0.14, RUNWAY.zNorth + 74]], [245, 248, 245]);
    addPoly([[i * 12 - 3.4, y + 0.14, RUNWAY.zSouth - 74], [i * 12 + 3.4, y + 0.14, RUNWAY.zSouth - 74],
      [i * 12 + 3.4, y + 0.14, RUNWAY.zSouth - 16], [i * 12 - 3.4, y + 0.14, RUNWAY.zSouth - 16]], [245, 248, 245]);
  }
  for (let z = RUNWAY.zNorth + 130; z < RUNWAY.zSouth - 110; z += 92) {
    addPoly([[-2.2, y + 0.14, z], [2.2, y + 0.14, z], [2.2, y + 0.14, z + 46], [-2.2, y + 0.14, z + 46]], [250, 226, 130]);
  }
  // Glowing edge lights and red/white PAPI boxes beside the threshold.
  for (let z = RUNWAY.zNorth; z <= RUNWAY.zSouth; z += 104) {
    for (const side of [-1, 1]) {
      addBillboard([side * (w + 7), y + 2.4, z], 2.6, (sx, sy, r) => {
        view.ctx.beginPath();
        view.ctx.arc(sx, sy, Math.max(1.6, r), 0, Math.PI * 2);
        view.ctx.fillStyle = "rgba(255,214,120,0.95)";
        view.ctx.fill();
      });
    }
  }
  for (let i = 0; i < 4; i++) {
    const onGlide = view.aircraft.pos[1] > RUNWAY.elevation + 55;
    addBillboard([-w - 22 - i * 9, y + 3, RUNWAY.zNorth + 210], 3.2, (sx, sy, r) => {
      view.ctx.beginPath();
      view.ctx.arc(sx, sy, Math.max(2, r), 0, Math.PI * 2);
      view.ctx.fillStyle = i < (onGlide ? 2 : 3) ? "rgba(255,240,220,0.98)" : "rgba(255,70,60,0.98)";
      view.ctx.fill();
    });
  }
  // Orange windsock by the hangar, streaming with the weather.
  const sockX = 105, sockZ = 210;
  addPoly([[sockX, y, sockZ], [sockX + 1.6, y, sockZ], [sockX + 1.6, y + 26, sockZ], [sockX, y + 26, sockZ]], [230, 234, 238]);
  const flap = Math.sin(view.time * 3.2) * 2.2;
  addPoly([[sockX + 1, y + 26, sockZ], [sockX + 24, y + 23 + flap, sockZ + 5], [sockX + 24, y + 19 + flap, sockZ + 5], [sockX + 1, y + 21, sockZ]], [248, 122, 44]);
}

function drawTrees(addPoly, view) {
  const cam = view.camera.pos;
  for (const tree of TREES) {
    const dx = tree.x - cam[0], dz = tree.z - cam[2];
    if (dx * dx + dz * dz > 3000 * 3000) continue;
    const s = tree.size;
    if (tree.palm) {
      const leanX = tree.lean * s;
      addPoly([[tree.x - 1.1, tree.y, tree.z], [tree.x + 1.1, tree.y, tree.z],
        [tree.x + leanX + 0.8, tree.y + s, tree.z], [tree.x + leanX - 0.8, tree.y + s, tree.z]], [128, 96, 66]);
      for (let f = 0; f < 5; f++) {
        const a = (f / 5) * Math.PI * 2 + tree.lean * 4;
        const tipX = tree.x + leanX + Math.cos(a) * s * 0.85;
        const tipZ = tree.z + Math.sin(a) * s * 0.85;
        addPoly([[tree.x + leanX, tree.y + s + 2.5, tree.z], [tipX, tree.y + s * 0.72, tipZ],
          [tree.x + leanX + Math.cos(a + 0.5) * s * 0.4, tree.y + s * 0.9, tree.z + Math.sin(a + 0.5) * s * 0.4]], [44, 158, 86]);
      }
    } else {
      addPoly([[tree.x - s * 0.42, tree.y, tree.z], [tree.x + s * 0.42, tree.y, tree.z], [tree.x, tree.y + s * 1.5, tree.z]], [34, 116, 66]);
      addPoly([[tree.x, tree.y, tree.z - s * 0.42], [tree.x, tree.y, tree.z + s * 0.42], [tree.x, tree.y + s * 1.5, tree.z]], [42, 134, 76]);
    }
  }
}

function drawHouses(addPoly, view) {
  const cam = view.camera.pos;
  const roofColors = [[206, 92, 62], [172, 70, 66], [222, 146, 74], [96, 132, 150]];
  for (const house of HOUSES) {
    const dx = house.x - cam[0], dz = house.z - cam[2];
    if (dx * dx + dz * dz > 3600 * 3600) continue;
    const cos = Math.cos(house.rot), sin = Math.sin(house.rot);
    const corner = (lx, ly, lz) => [
      house.x + lx * cos - lz * sin,
      house.y + ly,
      house.z + lx * sin + lz * cos,
    ];
    const w = house.w / 2, d = house.d / 2, h = house.h;
    const wall = house.hangar ? [196, 204, 208] : [244, 232, 206];
    addPoly([corner(-w, 0, -d), corner(w, 0, -d), corner(w, h, -d), corner(-w, h, -d)], wall);
    addPoly([corner(w, 0, -d), corner(w, 0, d), corner(w, h, d), corner(w, h, -d)], shadeColor(wall, 0.86));
    addPoly([corner(-w, 0, d), corner(-w, 0, -d), corner(-w, h, -d), corner(-w, h, d)], shadeColor(wall, 0.94));
    const roof = roofColors[Math.floor(house.roof * roofColors.length) % roofColors.length];
    addPoly([corner(-w - 2, h, -d - 2), corner(0, h + h * 0.55, -d - 2), corner(0, h + h * 0.55, d + 2), corner(-w - 2, h, d + 2)], roof);
    addPoly([corner(0, h + h * 0.55, -d - 2), corner(w + 2, h, -d - 2), corner(w + 2, h, d + 2), corner(0, h + h * 0.55, d + 2)], shadeColor(roof, 0.88));
    if (house.hangar) {
      addPoly([corner(-w * 0.72, 0, -d - 0.4), corner(w * 0.72, 0, -d - 0.4), corner(w * 0.72, h * 0.78, -d - 0.4), corner(-w * 0.72, h * 0.78, -d - 0.4)], [70, 96, 112]);
    }
  }
}

function drawLighthouse(addPoly, addBillboard, view) {
  const baseY = terrainHeight(LIGHTHOUSE.x, LIGHTHOUSE.z);
  const height = 92;
  const segments = 10;
  for (let band = 0; band < 4; band++) {
    const y0 = baseY + (band / 4) * height;
    const y1 = baseY + ((band + 1) / 4) * height;
    const r0 = lerp(17, 10, band / 4);
    const r1 = lerp(17, 10, (band + 1) / 4);
    const color = band % 2 === 0 ? [240, 240, 236] : [216, 70, 58];
    for (let i = 0; i < segments; i++) {
      const a0 = (i / segments) * Math.PI * 2;
      const a1 = ((i + 1) / segments) * Math.PI * 2;
      addPoly([
        [LIGHTHOUSE.x + Math.cos(a0) * r0, y0, LIGHTHOUSE.z + Math.sin(a0) * r0],
        [LIGHTHOUSE.x + Math.cos(a1) * r0, y0, LIGHTHOUSE.z + Math.sin(a1) * r0],
        [LIGHTHOUSE.x + Math.cos(a1) * r1, y1, LIGHTHOUSE.z + Math.sin(a1) * r1],
        [LIGHTHOUSE.x + Math.cos(a0) * r1, y1, LIGHTHOUSE.z + Math.sin(a0) * r1],
      ], shadeColor(color, 0.82 + 0.18 * Math.cos(a0)));
    }
  }
  const lampY = baseY + height + 9;
  addBillboard([LIGHTHOUSE.x, lampY, LIGHTHOUSE.z], 15, (sx, sy, r) => {
    const glow = view.ctx.createRadialGradient(sx, sy, 1, sx, sy, Math.max(8, r * 3.2));
    glow.addColorStop(0, "rgba(255,246,200,0.98)");
    glow.addColorStop(0.25, "rgba(255,224,140,0.55)");
    glow.addColorStop(1, "rgba(255,224,140,0)");
    view.ctx.fillStyle = glow;
    view.ctx.beginPath();
    view.ctx.arc(sx, sy, Math.max(8, r * 3.2), 0, Math.PI * 2);
    view.ctx.fill();
  });
  // Rotating beam, strongest in storm and dusk.
  const beamAngle = view.time * 0.55;
  const beamEnd = [LIGHTHOUSE.x + Math.cos(beamAngle) * 900, lampY - 60, LIGHTHOUSE.z + Math.sin(beamAngle) * 900];
  addPoly([[LIGHTHOUSE.x, lampY + 6, LIGHTHOUSE.z], beamEnd,
    [beamEnd[0], beamEnd[1] - 90, beamEnd[2]], [LIGHTHOUSE.x, lampY - 6, LIGHTHOUSE.z]],
    [255, 240, 190], { alpha: 0.13 + view.storm * 0.12, glow: true });
}

function drawBoats(addPoly, view) {
  for (const boat of BOATS) {
    const bob = Math.sin(view.time * 1.3 + boat.x * 0.01) * 1.1;
    const cos = Math.cos(boat.heading), sin = Math.sin(boat.heading);
    const at = (lx, ly, lz) => [boat.x + lx * cos - lz * sin, ly + bob, boat.z + lx * sin + lz * cos];
    addPoly([at(-7, 1, -26), at(7, 1, -26), at(4.5, 5, 20), at(-4.5, 5, 20)], [150, 84, 58]);
    addPoly([at(0, 5, 2), at(0, 42, 2), at(0, 7, 19)], boat.sail);
    addPoly([at(0, 5, -2), at(0, 34, -2), at(0, 7, -19)], shadeColor(boat.sail, 0.9));
  }
}

function drawRings(addPoly, view, projector, ctx, drawables) {
  const nextIndex = view.missionState?.ringIndex ?? -1;
  const showAll = view.missionState?.mission.id === "rings" || view.mode === "menu";
  if (!showAll) return;
  RING_ROUTE.forEach((ring, index) => {
    if (!showAll && index !== nextIndex) return;
    const isNext = index === nextIndex || (view.mode === "menu" && index === 0);
    const done = index < nextIndex;
    const color = done ? [110, 230, 150] : isNext ? [255, 196, 64] : [92, 220, 235];
    const pulse = isNext ? 1 + Math.sin(view.time * 4) * 0.035 : 1;
    const radius = ring.radius * pulse;
    // Ring faces roughly along the route: use the segment to the next gate.
    const prev = index === 0 ? { x: 0, z: 430 } : RING_ROUTE[index - 1];
    const dirX = ring.x - prev.x, dirZ = ring.z - prev.z;
    const dirLen = Math.hypot(dirX, dirZ) || 1;
    const sideX = dirZ / dirLen, sideZ = -dirX / dirLen;
    const points = [];
    for (let i = 0; i <= 36; i++) {
      const a = (i / 36) * Math.PI * 2;
      points.push([
        ring.x + sideX * Math.cos(a) * radius,
        ring.y + Math.sin(a) * radius,
        ring.z + sideZ * Math.cos(a) * radius,
      ]);
    }
    const centre = projector.project([ring.x, ring.y, ring.z]);
    if (!centre) return;
    drawables.push({
      depth: centre.depth,
      draw: () => {
        const screen = points.map((p) => projector.project(p)).filter(Boolean);
        if (screen.length < 8) return;
        const passes = isNext
          ? [{ w: 15, a: 0.22 }, { w: 7, a: 0.98 }, { w: 2.4, a: 0.95 }]
          : [{ w: 9, a: 0.1 }, { w: 4.5, a: done ? 0.4 : 0.5 }];
        for (const pass of passes) {
          ctx.beginPath();
          screen.forEach((p, i) => (i === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y)));
          ctx.closePath();
          ctx.strokeStyle = cssColor(pass.w < 3 ? [255, 252, 240] : color, pass.a);
          ctx.lineWidth = Math.max(1.2, pass.w * centre.scale * 0.16);
          ctx.stroke();
        }
        if (isNext) {
          // Light pillar so the next gate is findable across the map.
          const foot = projector.project([ring.x, 0, ring.z]);
          if (foot) {
            const grad = ctx.createLinearGradient(0, centre.y, 0, foot.y);
            grad.addColorStop(0, cssColor(color, 0.34));
            grad.addColorStop(1, cssColor(color, 0));
            ctx.fillStyle = grad;
            const halfW = Math.max(3, radius * centre.scale * 0.12);
            ctx.fillRect(centre.x - halfW, centre.y, halfW * 2, Math.max(0, foot.y - centre.y));
          }
        }
      },
    });
  });
}

function drawClouds(addBillboard, view) {
  for (const cloud of CLOUDS) {
    const driftX = ((cloud.x + view.time * (6 + view.storm * 26) + 6500) % 13000) - 6500;
    addBillboard([driftX, cloud.y, cloud.z], cloud.size, (sx, sy, r) => {
      const ctx = view.ctx;
      const base = view.storm > 0.4 ? "rgba(150,162,176," : "rgba(255,255,255,";
      for (let i = 0; i < cloud.puffs; i++) {
        const off = (i - cloud.puffs / 2) * r * 0.25;
        const puffR = r * (0.34 - Math.abs(i - cloud.puffs / 2) * 0.045);
        const grad = ctx.createRadialGradient(sx + off, sy - puffR * 0.35, 1, sx + off, sy, puffR);
        grad.addColorStop(0, `${base}0.62)`);
        grad.addColorStop(0.72, `${base}0.34)`);
        grad.addColorStop(1, `${base}0)`);
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.ellipse(sx + off, sy, puffR, puffR * 0.52, 0, 0, Math.PI * 2);
        ctx.fill();
      }
    });
  }
}

function drawVolcanoSmoke(addBillboard, view) {
  for (let i = 0; i < 7; i++) {
    const rise = ((view.time * 14 + i * 64) % 450);
    addBillboard([-2700 + rise * 0.55, 470 + rise, -2400 + rise * 0.18], 70 + rise * 0.55, (sx, sy, r) => {
      const ctx = view.ctx;
      const grad = ctx.createRadialGradient(sx, sy, 1, sx, sy, Math.max(4, r));
      grad.addColorStop(0, "rgba(235,232,228,0.5)");
      grad.addColorStop(1, "rgba(235,232,228,0)");
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(sx, sy, Math.max(4, r), 0, Math.PI * 2);
      ctx.fill();
    });
  }
}

function drawCrate(addPoly, crate) {
  const s = 5;
  addPoly([[crate.x - s, crate.y - s, crate.z], [crate.x + s, crate.y - s, crate.z],
    [crate.x + s, crate.y + s, crate.z], [crate.x - s, crate.y + s, crate.z]], [176, 128, 72]);
  addPoly([[crate.x - s, crate.y + s, crate.z - s], [crate.x + s, crate.y + s, crate.z - s],
    [crate.x + s, crate.y + s, crate.z + s], [crate.x - s, crate.y + s, crate.z + s]], [206, 156, 92]);
  // Parachute canopy above the falling crate.
  addPoly([[crate.x - 15, crate.y + 24, crate.z], [crate.x, crate.y + 34, crate.z], [crate.x + 15, crate.y + 24, crate.z]], [248, 122, 44]);
}

function drawAircraft(addPoly, addBillboard, view) {
  const aircraft = view.aircraft;
  const basis = basisFromAngles(aircraft.heading, aircraft.pitch, aircraft.roll);
  const parts = buildAircraftParts({
    gearDown: aircraft.gearDown,
    flaps: aircraft.flaps,
    propAngle: aircraft.propAngle,
    damage: aircraft.damage,
    throttle: aircraft.throttle,
  });
  for (const part of parts) {
    const world = part.pts.map((p) => localToWorld(aircraft.pos, basis, p));
    const lit = shadeColor(part.color, view.palette.light * (part.glass ? 1.08 : 1));
    addPoly(world, lit, { alpha: part.alpha ?? 1, glow: part.glow, near: 1.2 });
  }
  // Soft shadow that grows and fades with height: the landing cue.
  const groundY = Math.max(terrainHeight(aircraft.pos[0], aircraft.pos[2]), 0) + 1;
  const heightAbove = aircraft.pos[1] - groundY;
  if (heightAbove < 420) {
    addBillboard([aircraft.pos[0] + 26, groundY, aircraft.pos[2] + 18], 9, (sx, sy, r) => {
      const capped = Math.min(r, 46);
      view.ctx.beginPath();
      view.ctx.ellipse(sx, sy, Math.max(2, capped), Math.max(1, capped * 0.3), 0, 0, Math.PI * 2);
      view.ctx.fillStyle = `rgba(10,30,40,${clamp(0.34 - heightAbove / 1400, 0.04, 0.34)})`;
      view.ctx.fill();
    });
  }
  // Exhaust puffs at high power and smoke when hurt.
  if (aircraft.throttle > 0.55 || aircraft.damage > 55) {
    for (let i = 0; i < 4; i++) {
      const back = 7 + i * 5 + Math.sin(view.time * 9 + i) * 1.4;
      const pos = localToWorld(aircraft.pos, basis, [0.7, -0.5 + i * 0.35, back]);
      addBillboard(pos, 0.24 + i * 0.2, (sx, sy, r) => {
        view.ctx.beginPath();
        view.ctx.arc(sx, sy, Math.max(1, r), 0, Math.PI * 2);
        view.ctx.fillStyle = aircraft.damage > 55 ? "rgba(70,66,64,0.42)" : "rgba(240,244,246,0.16)";
        view.ctx.fill();
      });
    }
  }
}

function drawBirds(addBillboard, view) {
  for (let flock = 0; flock < 3; flock++) {
    const cx = Math.sin(view.time * 0.07 + flock * 2.1) * 1500 + (flock - 1) * 900;
    const cz = -1200 + Math.cos(view.time * 0.055 + flock) * 1100;
    for (let i = 0; i < 6; i++) {
      const bx = cx + (i % 3) * 55 - 55;
      const bz = cz + Math.floor(i / 3) * 70;
      const by = 330 + flock * 60 + Math.sin(view.time * 2 + i) * 7;
      addBillboard([bx, by, bz], 4.2, (sx, sy, r) => {
        const flap = Math.sin(view.time * 9 + i * 1.7) * r * 0.55;
        view.ctx.beginPath();
        view.ctx.moveTo(sx - r, sy - flap);
        view.ctx.quadraticCurveTo(sx - r * 0.4, sy + r * 0.25, sx, sy);
        view.ctx.quadraticCurveTo(sx + r * 0.4, sy + r * 0.25, sx + r, sy - flap);
        view.ctx.strokeStyle = "rgba(30,48,64,0.85)";
        view.ctx.lineWidth = Math.max(1.2, r * 0.16);
        view.ctx.stroke();
      });
    }
  }
}

function drawCockpitNose(ctx, view) {
  const { width, height, aircraft } = view;
  const cx = width / 2;
  const baseY = height * 0.78;
  // Coral cowling hump and the prop blur arc ahead of the windscreen.
  ctx.beginPath();
  ctx.moveTo(cx - width * 0.07, baseY);
  ctx.quadraticCurveTo(cx - width * 0.045, height * 0.665, cx, height * 0.655);
  ctx.quadraticCurveTo(cx + width * 0.045, height * 0.665, cx + width * 0.07, baseY);
  ctx.closePath();
  const grad = ctx.createLinearGradient(0, height * 0.6, 0, baseY);
  grad.addColorStop(0, "#f06a4e");
  grad.addColorStop(1, "#b83c28");
  ctx.fillStyle = grad;
  ctx.fill();
  ctx.beginPath();
  ctx.ellipse(cx, height * 0.6, width * 0.072, height * 0.13, 0, 0, Math.PI * 2);
  ctx.strokeStyle = `rgba(230,240,248,${0.08 + aircraft.throttle * 0.2})`;
  ctx.lineWidth = 8;
  ctx.stroke();
  const a = aircraft.propAngle;
  ctx.beginPath();
  ctx.moveTo(cx + Math.cos(a) * width * 0.07, height * 0.6 + Math.sin(a) * height * 0.128);
  ctx.lineTo(cx - Math.cos(a) * width * 0.07, height * 0.6 - Math.sin(a) * height * 0.128);
  ctx.strokeStyle = "rgba(34,40,50,0.55)";
  ctx.lineWidth = 7;
  ctx.stroke();
}
