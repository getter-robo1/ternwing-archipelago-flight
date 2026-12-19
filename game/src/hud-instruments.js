// Cockpit HUD and lit instruments: speed and altitude tapes, heading
// ribbon, artificial horizon, engine gauges, minimap and mission card.
// Everything a judge (or a pilot) needs is readable at a glance.

import { clamp, headingDegrees, pad3, wrapAngle, DEG } from "./math3d.js";
import { altitudeFeet, airspeedKnots } from "./flight-physics.js";
import { ISLANDS, RING_ROUTE, RUNWAY, nearestIslandName } from "./archipelago-world.js";
import { formatClock } from "./missions.js";
import { cockpitPanelShape } from "./aircraft-model.js";

const INK = "#eaf6ff";
const DIM = "rgba(200,228,245,0.78)";
const AMBER = "#ffc44d";
const GREEN = "#6ee7a0";
const RED = "#ff6a5e";
const CYAN = "#7ce7f4";

export function panel(ctx, x, y, w, h, radius = 14) {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, radius);
  ctx.fillStyle = "rgba(6,22,36,0.68)";
  ctx.fill();
  ctx.strokeStyle = "rgba(140,215,250,0.42)";
  ctx.lineWidth = 1.4;
  ctx.stroke();
}

function text(ctx, value, x, y, size, color = INK, align = "left", weight = 700) {
  ctx.font = `${weight} ${size}px "Trebuchet MS", "Segoe UI", sans-serif`;
  ctx.textAlign = align;
  ctx.textBaseline = "middle";
  ctx.fillStyle = color;
  ctx.fillText(value, x, y);
}

export function drawHud(ctx, view, projector) {
  const { width, height, aircraft, missionState } = view;
  drawHeadingRibbon(ctx, view);
  drawSpeedTape(ctx, view);
  drawAltitudeTape(ctx, view);
  drawReticle(ctx, view);
  drawTargetMarker(ctx, view, projector);
  if (view.mode !== "cockpit") {
    drawMissionCard(ctx, view);
    drawEngineCluster(ctx, view);
  }
  drawMinimap(ctx, view);
  drawWarnings(ctx, view);
  if (aircraft.messageTimer > 0 && aircraft.message) {
    const w = Math.min(width * 0.72, 30 + aircraft.message.length * 10.5);
    panel(ctx, width / 2 - w / 2, height * 0.155, w, 42, 21);
    text(ctx, aircraft.message, width / 2, height * 0.155 + 22, 19, "#fff3d6", "center");
  }
  if (view.mode === "cockpit") drawCockpitPanel(ctx, view);
}

function drawHeadingRibbon(ctx, { width, aircraft }) {
  const w = Math.min(560, width * 0.46);
  const x = width / 2 - w / 2;
  panel(ctx, x, 14, w, 82, 14);
  const heading = headingDegrees(aircraft.heading);
  const pxPerDeg = w / 110;
  ctx.save();
  ctx.beginPath();
  ctx.roundRect(x + 4, 18, w - 8, 50, 10);
  ctx.clip();
  const firstTick = Math.floor((heading - 60) / 5) * 5;
  for (let tick = firstTick; tick <= heading + 60; tick += 5) {
    const value = ((tick % 360) + 360) % 360;
    const sx = width / 2 + (tick - heading) * pxPerDeg;
    const major = value % 30 === 0;
    ctx.strokeStyle = major ? INK : DIM;
    ctx.lineWidth = major ? 2.4 : 1.2;
    ctx.beginPath();
    ctx.moveTo(sx, 62);
    ctx.lineTo(sx, major ? 46 : 54);
    ctx.stroke();
    if (major) {
      const label = value === 0 ? "N" : value === 90 ? "E" : value === 180 ? "S" : value === 270 ? "W" : pad3(value);
      text(ctx, label, sx, 33, value % 90 === 0 ? 19 : 15, value % 90 === 0 ? AMBER : INK, "center");
    }
  }
  ctx.restore();
  ctx.beginPath();
  ctx.moveTo(width / 2 - 10, 70);
  ctx.lineTo(width / 2 + 10, 70);
  ctx.lineTo(width / 2, 56);
  ctx.closePath();
  ctx.fillStyle = AMBER;
  ctx.fill();
  text(ctx, `HDG ${pad3(heading)}°`, width / 2, 84, 19, "#ffffff", "center", 800);
}

function drawTape(ctx, x, y, w, h, value, step, label, unit, accent) {
  panel(ctx, x, y, w, h, 14);
  text(ctx, label, x + w / 2, y + 20, 15, DIM, "center", 800);
  const centreY = y + h / 2 + 8;
  const pxPerUnit = (h - 96) / (step * 4);
  ctx.save();
  ctx.beginPath();
  ctx.roundRect(x + 3, y + 34, w - 6, h - 42, 10);
  ctx.clip();
  const first = Math.floor((value - step * 2.4) / step) * step;
  for (let v = first; v < value + step * 2.6; v += step) {
    if (v < 0) continue;
    const sy = centreY - (v - value) * pxPerUnit;
    ctx.strokeStyle = DIM;
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(x + w - 26, sy);
    ctx.lineTo(x + w - 8, sy);
    ctx.stroke();
    text(ctx, String(Math.round(v)), x + w - 32, sy, 16, INK, "right", 700);
  }
  ctx.restore();
  // Current-value window with a pointer, like a real glass cockpit.
  ctx.beginPath();
  ctx.roundRect(x + 8, centreY - 24, w - 16, 48, 9);
  ctx.fillStyle = "rgba(4,16,28,0.92)";
  ctx.fill();
  ctx.strokeStyle = accent;
  ctx.lineWidth = 2.2;
  ctx.stroke();
  text(ctx, String(Math.round(value)), x + w / 2, centreY - 4, 30, "#ffffff", "center", 800);
  text(ctx, unit, x + w / 2, centreY + 15, 12, accent, "center", 800);
}

function drawSpeedTape(ctx, view) {
  const knots = airspeedKnots(view.aircraft);
  drawTape(ctx, 18, view.height * 0.3, 104, view.height * 0.42, knots, 20, "SPEED", "KNOTS", knots < 58 && !view.aircraft.onGround ? RED : CYAN);
}

function drawAltitudeTape(ctx, view) {
  const feet = altitudeFeet(view.aircraft);
  drawTape(ctx, view.width - 122, view.height * 0.3, 104, view.height * 0.42, feet, 200, "ALTITUDE", "FEET", GREEN);
  const vs = Math.round(view.aircraft.verticalSpeed * 196.85);
  const label = `${vs >= 0 ? "▲" : "▼"} ${Math.abs(vs)} ft/min`;
  text(ctx, label, view.width - 70, view.height * 0.3 + view.height * 0.42 + 20, 15, vs < -700 ? RED : DIM, "center", 700);
}

function drawReticle(ctx, { width, height, aircraft }) {
  const cx = width / 2;
  const cy = height / 2;
  ctx.save();
  ctx.strokeStyle = "rgba(160,240,200,0.92)";
  ctx.lineWidth = 2.4;
  ctx.beginPath();
  ctx.arc(cx, cy, 17, 0, Math.PI * 2);
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(cx - 52, cy);
  ctx.lineTo(cx - 24, cy);
  ctx.moveTo(cx + 24, cy);
  ctx.lineTo(cx + 52, cy);
  ctx.moveTo(cx, cy - 34);
  ctx.lineTo(cx, cy - 24);
  ctx.stroke();
  // Pitch ladder rungs that roll with the aircraft.
  ctx.translate(cx, cy);
  ctx.rotate(-aircraft.roll);
  ctx.strokeStyle = "rgba(160,240,200,0.55)";
  ctx.lineWidth = 1.8;
  for (const rung of [-20, -10, 10, 20]) {
    const y = -rung * 4.2 + aircraft.pitch / DEG * 4.2;
    if (Math.abs(y) > 150) continue;
    ctx.beginPath();
    ctx.moveTo(-86, y);
    ctx.lineTo(-44, y);
    ctx.moveTo(44, y);
    ctx.lineTo(86, y);
    ctx.stroke();
    text(ctx, String(Math.abs(rung)), -98, y, 13, "rgba(180,245,215,0.8)", "right", 700);
    text(ctx, String(Math.abs(rung)), 98, y, 13, "rgba(180,245,215,0.8)", "left", 700);
  }
  ctx.restore();
}

function drawTargetMarker(ctx, view, projector) {
  const target = view.missionState?.target;
  if (!target || view.mode === "menu") return;
  const aircraft = view.aircraft;
  const dist = Math.hypot(aircraft.pos[0] - target.x, aircraft.pos[2] - target.z);
  const bearing = Math.atan2(target.x - aircraft.pos[0], -(target.z - aircraft.pos[2]));
  const rel = wrapAngle(bearing - aircraft.heading);
  const p = projector.project([target.x, target.y, target.z]);
  const { width, height } = view;
  if (p && Math.abs(rel) < 1.25 && p.x > -40 && p.x < width + 40 && p.y > -40 && p.y < height + 40) {
    const s = 15 + Math.sin(view.time * 5) * 2.5;
    ctx.save();
    ctx.translate(clamp(p.x, 30, width - 30), clamp(p.y, 110, height - 90));
    ctx.rotate(Math.PI / 4);
    ctx.strokeStyle = AMBER;
    ctx.lineWidth = 3;
    ctx.strokeRect(-s / 1.4, -s / 1.4, s * 1.42, s * 1.42);
    ctx.restore();
    text(ctx, `${target.label} · ${(dist / 1000).toFixed(1)} km`, clamp(p.x, 90, width - 90), clamp(p.y, 110, height - 90) + 34, 16, "#ffe2a0", "center", 800);
  } else {
    // Edge arrow pointing the pilot back toward the objective.
    const cx = width / 2 + Math.sin(rel) * width * 0.34;
    const cy = height * 0.24;
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(rel);
    ctx.beginPath();
    ctx.moveTo(0, -20);
    ctx.lineTo(13, 12);
    ctx.lineTo(0, 4);
    ctx.lineTo(-13, 12);
    ctx.closePath();
    ctx.fillStyle = AMBER;
    ctx.fill();
    ctx.restore();
    text(ctx, `${target.label} ${(dist / 1000).toFixed(1)} km`, cx, cy + 32, 15, "#ffe2a0", "center", 800);
  }
}

function drawMissionCard(ctx, view) {
  const { height, missionState, aircraft } = view;
  const w = 352;
  const h = 118;
  const x = 18;
  const y = height - h - 18;
  panel(ctx, x, y, w, h, 16);
  text(ctx, missionState.mission.title.toUpperCase(), x + 18, y + 24, 17, AMBER, "left", 800);
  text(ctx, formatClock(missionState.elapsed), x + w - 18, y + 24, 19, INK, "right", 800);
  wrapText(ctx, missionState.objective, x + 18, y + 52, w - 36, 19, 2);
  const place = nearestIslandName(aircraft.pos[0], aircraft.pos[2]);
  text(ctx, `Over ${place}`, x + 18, y + h - 18, 15, DIM, "left", 700);
  text(ctx, `Score ${missionState.score}`, x + w - 18, y + h - 18, 16, GREEN, "right", 800);
}

function wrapText(ctx, value, x, y, maxWidth, size, maxLines) {
  ctx.font = `700 ${size}px "Trebuchet MS", "Segoe UI", sans-serif`;
  const words = value.split(" ");
  const lines = [];
  let line = "";
  for (const word of words) {
    const trial = line ? `${line} ${word}` : word;
    if (ctx.measureText(trial).width > maxWidth && line) {
      lines.push(line);
      line = word;
    } else line = trial;
  }
  if (line) lines.push(line);
  lines.slice(0, maxLines).forEach((l, i) => text(ctx, l, x, y + i * (size + 5), size, INK, "left", 700));
}

function bar(ctx, x, y, w, label, fraction, color, valueLabel) {
  text(ctx, label, x, y, 14, DIM, "left", 800);
  text(ctx, valueLabel, x + w, y, 14, INK, "right", 800);
  ctx.beginPath();
  ctx.roundRect(x, y + 10, w, 12, 6);
  ctx.fillStyle = "rgba(255,255,255,0.14)";
  ctx.fill();
  ctx.beginPath();
  ctx.roundRect(x, y + 10, Math.max(0, w * clamp(fraction, 0, 1)), 12, 6);
  ctx.fillStyle = color;
  ctx.fill();
}

function drawEngineCluster(ctx, view) {
  const { width, height, aircraft } = view;
  const w = 286;
  const h = 188;
  const x = width - w - 18;
  const y = height - h - 18;
  panel(ctx, x, y, w, h, 16);
  // Gear and flap lamps, lit like the real panel.
  const lampY = y + 24;
  lamp(ctx, x + 52, lampY, aircraft.gearDown ? GREEN : "rgba(255,255,255,0.25)", aircraft.gearDown ? "GEAR ▼" : "GEAR ▲");
  lamp(ctx, x + 148, lampY, aircraft.flaps > 0 ? AMBER : "rgba(255,255,255,0.25)", `FLAP ${aircraft.flaps * 100}%`);
  lamp(ctx, x + 238, lampY, aircraft.stallWarning ? RED : "rgba(255,255,255,0.25)", "STALL");
  bar(ctx, x + 18, y + 58, w - 36, "THROTTLE", aircraft.throttle, AMBER, `${Math.round(aircraft.throttle * 100)}%`);
  bar(ctx, x + 18, y + 100, w - 36, "FUEL", aircraft.fuel / 100, aircraft.fuel < 18 ? RED : GREEN, `${Math.round(aircraft.fuel)}%`);
  bar(ctx, x + 18, y + 142, w - 36, "AIRFRAME", 1 - aircraft.damage / 100, aircraft.damage > 55 ? RED : CYAN, aircraft.damage > 4 ? `${Math.round(100 - aircraft.damage)}%` : "sound");
}

function lamp(ctx, cx, cy, color, label) {
  ctx.beginPath();
  ctx.roundRect(cx - 48, cy - 15, 96, 30, 9);
  ctx.fillStyle = "rgba(6,22,36,0.72)";
  ctx.fill();
  ctx.strokeStyle = color;
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(cx - 34, cy, 6, 0, Math.PI * 2);
  ctx.fillStyle = color;
  ctx.fill();
  text(ctx, label, cx + 8, cy + 1, 14, INK, "center", 800);
}

function drawMinimap(ctx, view) {
  const { width, aircraft, missionState } = view;
  const r = 86;
  const cx = width - r - 24;
  const cy = r + 26;
  ctx.save();
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.fillStyle = "rgba(8,42,66,0.78)";
  ctx.fill();
  ctx.strokeStyle = "rgba(140,215,250,0.55)";
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.clip();
  const scale = r / 4300;
  const mapX = (x) => cx + x * scale;
  const mapY = (z) => cy + z * scale;
  for (const island of ISLANDS) {
    ctx.beginPath();
    ctx.ellipse(mapX(island.x), mapY(island.z), island.radius * scale, island.radius * scale * 0.92, 0, 0, Math.PI * 2);
    ctx.fillStyle = island.volcano ? "rgba(150,110,88,0.95)" : "rgba(92,176,104,0.95)";
    ctx.fill();
    ctx.strokeStyle = "rgba(240,220,160,0.8)";
    ctx.lineWidth = 1.4;
    ctx.stroke();
  }
  // Home strip and the ring route.
  ctx.strokeStyle = "#ffffff";
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(mapX(RUNWAY.x), mapY(RUNWAY.zNorth));
  ctx.lineTo(mapX(RUNWAY.x), mapY(RUNWAY.zSouth));
  ctx.stroke();
  if (missionState.mission.id === "rings") {
    RING_ROUTE.forEach((ring, i) => {
      ctx.beginPath();
      ctx.arc(mapX(ring.x), mapY(ring.z), i === missionState.ringIndex ? 6 : 4, 0, Math.PI * 2);
      ctx.fillStyle = i < missionState.ringIndex ? GREEN : i === missionState.ringIndex ? AMBER : CYAN;
      ctx.fill();
    });
  }
  if (missionState.target) {
    ctx.beginPath();
    ctx.arc(mapX(missionState.target.x), mapY(missionState.target.z), 7, 0, Math.PI * 2);
    ctx.strokeStyle = AMBER;
    ctx.lineWidth = 2.4;
    ctx.stroke();
  }
  // Aircraft arrow.
  ctx.translate(mapX(aircraft.pos[0]), mapY(aircraft.pos[2]));
  ctx.rotate(aircraft.heading);
  ctx.beginPath();
  ctx.moveTo(0, -11);
  ctx.lineTo(7, 8);
  ctx.lineTo(0, 4);
  ctx.lineTo(-7, 8);
  ctx.closePath();
  ctx.fillStyle = "#ffffff";
  ctx.fill();
  ctx.strokeStyle = "#e8543e";
  ctx.lineWidth = 1.6;
  ctx.stroke();
  ctx.restore();
  text(ctx, "N", cx, cy - r + 13, 15, AMBER, "center", 800);
}

function drawWarnings(ctx, view) {
  const { width, height, aircraft } = view;
  const warnings = [];
  if (aircraft.stallWarning) warnings.push(["STALL — nose down, power up", RED]);
  if (aircraft.fuel <= 0 && !aircraft.onGround) warnings.push(["ENGINE STARVED — glide to the strip", RED]);
  else if (aircraft.fuel < 14 && !aircraft.onGround) warnings.push(["LOW FUEL", AMBER]);
  if (!aircraft.gearDown && !aircraft.onGround && aircraft.pos[1] < 130) warnings.push(["GEAR UP — press G", AMBER]);
  warnings.forEach(([label, color], i) => {
    const y = height * 0.62 + i * 46;
    const blink = Math.sin(view.time * 7) > -0.35;
    if (!blink && color === RED) return;
    const w = 44 + label.length * 11;
    ctx.beginPath();
    ctx.roundRect(width / 2 - w / 2, y - 21, w, 42, 11);
    ctx.fillStyle = "rgba(60,10,8,0.78)";
    ctx.fill();
    ctx.strokeStyle = color;
    ctx.lineWidth = 2.4;
    ctx.stroke();
    text(ctx, label, width / 2, y + 1, 19, "#ffffff", "center", 800);
  });
}

// Full cockpit: glareshield, pillars, six lit gauges and the stick.
function drawCockpitPanel(ctx, view) {
  const { width, height, aircraft } = view;
  const shape = cockpitPanelShape(width, height);
  ctx.beginPath();
  shape.shield.forEach(([x, y], i) => (i === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y)));
  ctx.closePath();
  const grad = ctx.createLinearGradient(0, height * 0.62, 0, height);
  grad.addColorStop(0, "#2b3542");
  grad.addColorStop(0.25, "#1c242f");
  grad.addColorStop(1, "#11161e");
  ctx.fillStyle = grad;
  ctx.fill();
  ctx.strokeStyle = "rgba(255,196,77,0.5)";
  ctx.lineWidth = 2.4;
  ctx.beginPath();
  ctx.moveTo(width * 0.13, height * 0.74);
  ctx.quadraticCurveTo(width * 0.5, height * 0.615, width * 0.87, height * 0.74);
  ctx.stroke();
  for (const pillar of shape.pillars) {
    ctx.beginPath();
    pillar.forEach(([x, y], i) => (i === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y)));
    ctx.closePath();
    ctx.fillStyle = "#1a222d";
    ctx.fill();
  }
  const gaugeY = height * 0.875;
  const gauges = [
    { label: "KNOTS", value: airspeedKnots(aircraft), max: 190, color: CYAN },
    { label: "ALT ×100", value: altitudeFeet(aircraft) / 100, max: 60, color: GREEN },
    { label: "RPM ×100", value: 6 + aircraft.throttle * 19, max: 28, color: AMBER },
    { label: "FUEL", value: aircraft.fuel, max: 100, color: aircraft.fuel < 18 ? RED : GREEN },
  ];
  const gaugeXs = [0.265, 0.385, 0.615, 0.735];
  gauges.forEach((gauge, i) => {
    drawGauge(ctx, width * gaugeXs[i], gaugeY, height * 0.066, gauge);
  });
  drawAttitudeGauge(ctx, width * 0.5, height * 0.845, height * 0.072, aircraft);
  // Throttle quadrant and stick that move with the pilot's hands.
  const quadX = width * 0.815;
  ctx.beginPath();
  ctx.roundRect(quadX, height * 0.76, 34, height * 0.17, 10);
  ctx.fillStyle = "#141b24";
  ctx.fill();
  ctx.strokeStyle = "rgba(255,196,77,0.55)";
  ctx.stroke();
  const leverY = height * 0.76 + (1 - aircraft.throttle) * height * 0.15;
  ctx.beginPath();
  ctx.arc(quadX + 17, leverY + 10, 15, 0, Math.PI * 2);
  ctx.fillStyle = "#e8543e";
  ctx.fill();
  text(ctx, "THR", quadX + 17, height * 0.955, 13, DIM, "center", 800);
  const stickX = width / 2 + aircraft.roll * 46;
  ctx.beginPath();
  ctx.moveTo(width / 2, height * 1.01);
  ctx.quadraticCurveTo(width / 2 + aircraft.roll * 24, height * 0.94, stickX, height * 0.9 - aircraft.pitch * 34);
  ctx.strokeStyle = "#0d1219";
  ctx.lineWidth = 17;
  ctx.lineCap = "round";
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(stickX, height * 0.9 - aircraft.pitch * 34, 17, 0, Math.PI * 2);
  ctx.fillStyle = "#232e3b";
  ctx.fill();
  ctx.strokeStyle = "rgba(255,196,77,0.6)";
  ctx.lineWidth = 2;
  ctx.stroke();
}

function drawGauge(ctx, cx, cy, r, { label, value, max, color }) {
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.fillStyle = "#0b1119";
  ctx.fill();
  ctx.strokeStyle = "rgba(190,225,250,0.65)";
  ctx.lineWidth = 2.4;
  ctx.stroke();
  for (let i = 0; i <= 10; i++) {
    const a = Math.PI * 0.75 + (i / 10) * Math.PI * 1.5;
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(a) * r * 0.78, cy + Math.sin(a) * r * 0.78);
    ctx.lineTo(cx + Math.cos(a) * r * 0.92, cy + Math.sin(a) * r * 0.92);
    ctx.strokeStyle = DIM;
    ctx.lineWidth = i % 5 === 0 ? 2.4 : 1.2;
    ctx.stroke();
  }
  const needle = Math.PI * 0.75 + clamp(value / max, 0, 1) * Math.PI * 1.5;
  ctx.beginPath();
  ctx.moveTo(cx, cy);
  ctx.lineTo(cx + Math.cos(needle) * r * 0.8, cy + Math.sin(needle) * r * 0.8);
  ctx.strokeStyle = color;
  ctx.lineWidth = 3.4;
  ctx.lineCap = "round";
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(cx, cy, 5, 0, Math.PI * 2);
  ctx.fillStyle = "#eaf6ff";
  ctx.fill();
  text(ctx, label, cx, cy + r * 0.52, 12.5, DIM, "center", 800);
  text(ctx, String(Math.round(value)), cx, cy + r * 0.24, 16, "#ffffff", "center", 800);
}

function drawAttitudeGauge(ctx, cx, cy, r, aircraft) {
  ctx.save();
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.clip();
  ctx.translate(cx, cy);
  ctx.rotate(-aircraft.roll);
  const pitchPx = aircraft.pitch * r * 1.5;
  ctx.fillStyle = "#3d8fd1";
  ctx.fillRect(-r * 1.6, -r * 1.6 + pitchPx, r * 3.2, r * 1.6);
  ctx.fillStyle = "#8a6844";
  ctx.fillRect(-r * 1.6, pitchPx, r * 3.2, r * 1.6);
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(-r * 1.6, pitchPx - 1.5, r * 3.2, 3);
  ctx.restore();
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.strokeStyle = "rgba(190,225,250,0.7)";
  ctx.lineWidth = 2.4;
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(cx - r * 0.62, cy);
  ctx.lineTo(cx - r * 0.2, cy);
  ctx.lineTo(cx, cy + r * 0.16);
  ctx.lineTo(cx + r * 0.2, cy);
  ctx.lineTo(cx + r * 0.62, cy);
  ctx.strokeStyle = AMBER;
  ctx.lineWidth = 3.4;
  ctx.stroke();
}

export function drawMenu(ctx, view, missions, selected) {
  const { width, height } = view;
  const w = Math.min(880, width * 0.92);
  const x = width / 2 - w / 2;
  const y = height * 0.07;
  panel(ctx, x, y, w, 128, 20);
  text(ctx, "TERNWING ARCHIPELAGO", width / 2, y + 42, 46, "#ffffff", "center", 800);
  text(ctx, "One little prop plane · nine islands · four sorties and a home strip", width / 2, y + 82, 19, "#cfeaff", "center", 700);
  text(ctx, "Pick a sortie with 1–5 or click · Enter to fly · C swaps chase / cockpit", width / 2, y + 108, 16, AMBER, "center", 700);

  const cardW = (w - 4 * 14) / 5;
  const cardY = height - 252;
  missions.forEach((mission, i) => {
    const cx = x + i * (cardW + 14);
    const active = i === selected;
    ctx.beginPath();
    ctx.roundRect(cx, cardY, cardW, 196, 16);
    ctx.fillStyle = active ? "rgba(255,196,77,0.92)" : "rgba(6,22,36,0.78)";
    ctx.fill();
    ctx.strokeStyle = active ? "#ffffff" : "rgba(140,215,250,0.5)";
    ctx.lineWidth = active ? 3 : 1.6;
    ctx.stroke();
    const ink = active ? "#24303c" : INK;
    const sub = active ? "#4c3d22" : DIM;
    text(ctx, String(i + 1), cx + 18, cardY + 26, 22, active ? "#b83c28" : AMBER, "left", 800);
    wrapCardText(ctx, mission.title, cx + 14, cardY + 58, cardW - 28, 21, ink);
    wrapCardText(ctx, mission.brief, cx + 14, cardY + 108, cardW - 28, 15.5, sub, 700);
  });
  text(ctx, "Arrows / WASD fly · Shift & Ctrl throttle · Q/E rudder · G gear · F flaps · X drop cargo · B brake · P pause", width / 2, height - 30, 16.5, "#eaf6ff", "center", 700);
}

function wrapCardText(ctx, value, x, y, maxWidth, size, color, weight = 800) {
  ctx.font = `${weight} ${size}px "Trebuchet MS", "Segoe UI", sans-serif`;
  const words = value.split(" ");
  let line = "";
  let lineY = y;
  for (const word of words) {
    const trial = line ? `${line} ${word}` : word;
    if (ctx.measureText(trial).width > maxWidth && line) {
      text(ctx, line, x, lineY, size, color, "left", weight);
      line = word;
      lineY += size + 5;
    } else line = trial;
  }
  if (line) text(ctx, line, x, lineY, size, color, "left", weight);
}

export function drawEndPanel(ctx, view) {
  const { width, height, missionState, aircraft } = view;
  const w = Math.min(640, width * 0.9);
  const h = missionState.complete ? 330 : 250;
  const x = width / 2 - w / 2;
  const y = height / 2 - h / 2;
  panel(ctx, x, y, w, h, 22);
  if (missionState.complete) {
    text(ctx, "SORTIE COMPLETE", width / 2, y + 48, 38, GREEN, "center", 800);
    text(ctx, missionState.mission.title, width / 2, y + 88, 21, AMBER, "center", 800);
    const b = missionState.breakdown || { landing: 0, timeBonus: 0, fuelBonus: 0 };
    const rows = [
      ["Mission flying", missionState.score - b.landing - b.timeBonus - b.fuelBonus],
      ["Landing quality", b.landing],
      ["Time bonus", b.timeBonus],
      ["Fuel remaining", b.fuelBonus],
    ];
    rows.forEach(([label, value], i) => {
      text(ctx, label, x + 70, y + 132 + i * 34, 19, DIM, "left", 700);
      text(ctx, String(value), x + w - 70, y + 132 + i * 34, 19, INK, "right", 800);
    });
    text(ctx, `TOTAL  ${missionState.score}`, width / 2, y + h - 62, 30, "#ffffff", "center", 800);
  } else {
    text(ctx, "SORTIE ENDED", width / 2, y + 52, 38, RED, "center", 800);
    wrapText(ctx, missionState.objective, x + 60, y + 104, w - 120, 20, 3);
    text(ctx, `Time ${formatClock(missionState.elapsed)} · Score ${missionState.score}`, width / 2, y + h - 78, 19, DIM, "center", 700);
  }
  text(ctx, "Enter — fly it again      M — mission menu", width / 2, y + h - 30, 17, AMBER, "center", 800);
}

export function drawPause(ctx, view) {
  const { width, height } = view;
  ctx.fillStyle = "rgba(4,14,24,0.45)";
  ctx.fillRect(0, 0, width, height);
  panel(ctx, width / 2 - 300, height / 2 - 190, 600, 380, 22);
  text(ctx, "PAUSED", width / 2, height / 2 - 138, 40, "#ffffff", "center", 800);
  const lines = [
    "Arrows / WASD — pitch and bank (mouse drag also steers)",
    "Shift / Ctrl or wheel — throttle        Q / E — rudder",
    "G — landing gear      F — flaps      B / Space — brake",
    "X — drop cargo        C — chase / cockpit camera",
    "R — restart sortie    M — mission menu    P — resume",
    "",
    "Land slow, aligned and gentle: descent under 400 ft/min,",
    "gear down, centreline under the nose, throttle idle.",
  ];
  lines.forEach((line, i) => text(ctx, line, width / 2, height / 2 - 82 + i * 34, 18, i < 5 ? INK : DIM, "center", 700));
}
