// Sky, sun and weather. One palette drives sky, fog, sea and terrain
// tint, so morning, sunset and squall each read as a single place.

import { clamp, lerp, mixColor, seededRandom } from "./math3d.js";

// timeOfDay: 0 dawn, 0.4 mid-morning, 0.82 sunset, 1 dusk.
export function skyPalette(timeOfDay, storm) {
  const stops = [
    { t: 0.0, zenith: [64, 110, 168], horizon: [255, 196, 150], sun: [255, 214, 160], fog: [226, 199, 178], sea: [28, 108, 138], light: 0.86 },
    { t: 0.38, zenith: [42, 128, 205], horizon: [188, 232, 248], sun: [255, 250, 225], fog: [196, 228, 242], sea: [18, 116, 158], light: 1.05 },
    { t: 0.62, zenith: [54, 116, 190], horizon: [214, 230, 240], sun: [255, 240, 205], fog: [205, 224, 236], sea: [20, 108, 148], light: 1.0 },
    { t: 0.82, zenith: [58, 74, 150], horizon: [255, 150, 92], sun: [255, 168, 92], fog: [238, 176, 140], sea: [36, 92, 138], light: 0.92 },
    { t: 1.0, zenith: [22, 34, 78], horizon: [150, 102, 118], sun: [255, 140, 96], fog: [128, 104, 124], sea: [20, 62, 102], light: 0.74 },
  ];
  let a = stops[0], b = stops[stops.length - 1];
  for (let i = 0; i < stops.length - 1; i++) {
    if (timeOfDay >= stops[i].t && timeOfDay <= stops[i + 1].t) {
      a = stops[i];
      b = stops[i + 1];
      break;
    }
  }
  const f = clamp((timeOfDay - a.t) / Math.max(0.0001, b.t - a.t), 0, 1);
  const palette = {
    zenith: mixColor(a.zenith, b.zenith, f),
    horizon: mixColor(a.horizon, b.horizon, f),
    sun: mixColor(a.sun, b.sun, f),
    fog: mixColor(a.fog, b.fog, f),
    sea: mixColor(a.sea, b.sea, f),
    light: lerp(a.light, b.light, f),
    sunAzimuth: lerp(-1.15, 2.25, timeOfDay),
    sunElevation: Math.sin(clamp(timeOfDay, 0.02, 0.98) * Math.PI) * 0.82 + 0.06,
  };
  if (storm > 0) {
    const grey = [96, 112, 126];
    palette.zenith = mixColor(palette.zenith, [52, 68, 88], storm * 0.82);
    palette.horizon = mixColor(palette.horizon, grey, storm * 0.78);
    palette.fog = mixColor(palette.fog, [128, 142, 152], storm * 0.8);
    palette.sea = mixColor(palette.sea, [24, 78, 102], storm * 0.6);
    palette.light *= 1 - storm * 0.28;
  }
  return palette;
}

export function weatherFor(storm, elapsed) {
  return {
    windX: storm * 7 + Math.sin(elapsed * 0.05) * 1.5,
    windZ: storm * -4,
    gust: storm * 6.5,
    rain: storm,
  };
}

// A fixed field of cumulus puffs the renderer projects as billboards.
export const CLOUDS = buildClouds();
function buildClouds() {
  const rand = seededRandom(4242);
  const clouds = [];
  for (let i = 0; i < 90; i++) {
    clouds.push({
      x: (rand() - 0.5) * 13000,
      y: 840 + rand() * 560,
      z: (rand() - 0.5) * 13000,
      size: 210 + rand() * 380,
      puffs: 4 + Math.floor(rand() * 4),
      seed: rand() * 100,
    });
  }
  return clouds;
}

export function drawRainStreaks(ctx, width, height, amount, time) {
  if (amount <= 0.03) return;
  ctx.save();
  ctx.strokeStyle = `rgba(210,230,245,${0.24 * amount})`;
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  const count = Math.floor(150 * amount);
  for (let i = 0; i < count; i++) {
    const seed = i * 137.5;
    const x = ((seed + time * 620) % (width + 120)) - 60;
    const y = ((seed * 2.7 + time * 980) % (height + 80)) - 40;
    ctx.moveTo(x, y);
    ctx.lineTo(x - 9, y + 30);
  }
  ctx.stroke();
  ctx.restore();
}
