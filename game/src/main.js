// Ternwing Archipelago: game loop, cameras, mission flow and the menu
// fly-past. Physics, rendering, HUD, input and audio live in their own
// modules; this file only conducts them.

import { clamp, lerp, wrapAngle } from "./math3d.js";
import { createAircraftState, cycleFlaps, stepFlight, toggleGear } from "./flight-physics.js";
import { MISSIONS, createMissionState, dropCargo, updateMission } from "./missions.js";
import { renderScene } from "./renderer-3d.js";
import { drawEndPanel, drawHud, drawMenu, drawPause } from "./hud-instruments.js";
import { PilotInput } from "./input-controls.js";
import { FlightAudio } from "./audio-engine.js";
import { drawRainStreaks, skyPalette, weatherFor } from "./sky-weather.js";

const canvas = document.getElementById("sky-canvas");
const ctx = canvas.getContext("2d");
document.getElementById("boot-note")?.classList.add("hidden");

const game = {
  screen: "menu", // menu | flying | paused | ended
  selected: 1,
  missionState: null,
  aircraft: null,
  cameraMode: "chase", // chase | cockpit
  camera: { pos: [0, 420, 900], heading: 0, pitch: -0.08, roll: 0 },
  camHeading: 0,
  camPitch: 0,
  time: 0,
  timeOfDay: 0.36,
  storm: 0,
  shot: new URLSearchParams(location.search).get("shot"),
  audio: new FlightAudio(),
};

function resizeCanvas() {
  const dpr = Math.min(1.6, window.devicePixelRatio || 1);
  canvas.width = Math.round(window.innerWidth * dpr);
  canvas.height = Math.round(window.innerHeight * dpr);
}
window.addEventListener("resize", resizeCanvas);
resizeCanvas();

function startMission(index) {
  const mission = MISSIONS[index];
  game.selected = index;
  game.missionState = createMissionState(mission);
  game.aircraft = createAircraftState(mission.spawn);
  game.timeOfDay = mission.timeOfDay;
  game.storm = mission.storm;
  game.cameraMode = "chase";
  game.camHeading = game.aircraft.heading;
  game.camPitch = game.aircraft.pitch;
  game.screen = "flying";
  game.aircraft.message = mission.brief;
  game.aircraft.messageTimer = 4.2;
  updateCamera(1);
}

function showMenu() {
  game.screen = "menu";
  const mission = MISSIONS[game.selected];
  game.missionState = createMissionState(mission);
  game.aircraft = createAircraftState({ pos: [0, 390, -1500], heading: 1.2, speed: 60, throttle: 0.72, gearDown: false });
  game.timeOfDay = mission.timeOfDay;
  game.storm = mission.storm;
}

// Deterministic showcase scenes (?shot=cover|cockpit|rings|storm) so the
// game's own screenshots can be taken of real renders at known moments.
function setupShot(name) {
  const scenes = {
    cover: { mission: 1, pos: [70, 238, -90], heading: -0.05, pitch: 0.03, roll: -0.16, speed: 55, throttle: 0.8, gearDown: false, ringIndex: 0, time: 12.4 },
    cockpit: { mission: 3, pos: [10, 138, -1010], heading: Math.PI - 0.01, pitch: -0.08, roll: 0.02, speed: 34, throttle: 0.4, gearDown: true, flaps: 1, camera: "cockpit", time: 30.2 },
    rings: { mission: 1, pos: [-1380, 452, -1980], heading: -0.92, pitch: 0.05, roll: 0.58, speed: 57, throttle: 0.86, gearDown: false, ringIndex: 2, time: 48.7 },
    storm: { mission: 4, pos: [250, 285, -2820], heading: 0.5, pitch: 0.02, roll: -0.3, speed: 52, throttle: 0.92, gearDown: false, fuel: 31, reachedLight: false, time: 66.3 },
  };
  const scene = scenes[name] || scenes.cover;
  startMission(scene.mission);
  const a = game.aircraft;
  a.pos = [...scene.pos];
  a.heading = scene.heading;
  a.pitch = scene.pitch;
  a.roll = scene.roll;
  a.speed = scene.speed;
  a.throttle = scene.throttle;
  a.gearDown = scene.gearDown;
  a.flaps = scene.flaps || 0;
  a.fuel = scene.fuel ?? a.fuel;
  a.onGround = false;
  a.propAngle = 0.7;
  a.message = "";
  a.messageTimer = 0;
  a.verticalSpeed = scene.pitch * scene.speed;
  if (scene.ringIndex !== undefined) {
    game.missionState.ringIndex = scene.ringIndex;
    game.missionState.ringsHit = scene.ringIndex;
    game.missionState.score = scene.ringIndex * 350;
  }
  game.missionState.elapsed = scene.time;
  updateMission(game.missionState, a, 0, []);
  game.time = scene.time;
  game.cameraMode = scene.camera || "chase";
  game.camHeading = a.heading;
  game.camPitch = a.pitch;
  updateCamera(1);
  game.screen = "shot";
}

function updateCamera(snap = 0) {
  const a = game.aircraft;
  if (!a) return;
  const blend = snap ? 1 : 0.085;
  game.camHeading += wrapAngle(a.heading - game.camHeading) * (snap ? 1 : 0.11);
  game.camPitch = lerp(game.camPitch, a.pitch, snap ? 1 : 0.09);

  if (game.cameraMode === "cockpit" && game.screen !== "menu") {
    const forward = [Math.sin(a.heading) * Math.cos(a.pitch), Math.sin(a.pitch), -Math.cos(a.heading) * Math.cos(a.pitch)];
    game.camera = {
      pos: [a.pos[0] + forward[0] * 1.2, a.pos[1] + 1.55, a.pos[2] + forward[2] * 1.2],
      heading: a.heading,
      pitch: a.pitch - 0.075,
      roll: a.roll * 0.92,
    };
    return;
  }
  const distance = game.screen === "menu" ? 44 : 31;
  const height = game.screen === "menu" ? 13 : 9.5;
  const heading = game.camHeading;
  const pitch = game.camPitch * 0.55;
  const back = [Math.sin(heading) * Math.cos(pitch), Math.sin(pitch), -Math.cos(heading) * Math.cos(pitch)];
  const target = [
    a.pos[0] - back[0] * distance,
    a.pos[1] - back[1] * distance + height,
    a.pos[2] - back[2] * distance,
  ];
  const pos = snap
    ? target
    : game.camera.pos.map((v, i) => lerp(v, target[i], blend + 0.05));
  game.camera = { pos, heading, pitch: pitch - 0.055, roll: a.roll * 0.38 };
}

function menuFlyPast(dt) {
  // The menu backdrop is the real game: the Ternwing circles Tern Island
  // over the strip, rings lit, village below.
  const a = game.aircraft;
  const angle = game.time * 0.055;
  const radius = 1550;
  a.pos = [Math.sin(angle) * radius, 395 + Math.sin(game.time * 0.3) * 26, Math.cos(angle) * radius - 250];
  a.heading = wrapAngle(Math.PI / 2 - angle);
  a.roll = -0.34;
  a.pitch = 0.02;
  a.propAngle += dt * 38;
  game.camHeading = a.heading;
  game.camPitch = 0;
  updateCamera(0);
}

const input = new PilotInput(canvas, (code, event) => {
  game.audio.ensureStarted();
  if (game.screen === "menu") {
    if (code.startsWith("Digit")) {
      const index = Number(code.slice(5)) - 1;
      if (index >= 0 && index < MISSIONS.length) {
        game.selected = index;
        showMenu();
      }
    } else if (code === "Enter" || code === "Space") {
      startMission(game.selected);
    } else if (code === "PointerDown" && event) {
      menuClick(event);
    }
    return;
  }
  if (code === "KeyP" || code === "Escape") {
    game.screen = game.screen === "paused" ? "flying" : "paused";
    return;
  }
  if (code === "KeyM") return showMenu();
  if (code === "KeyR") return startMission(game.selected);
  if (game.screen === "ended" && code === "Enter") return startMission(game.selected);
  if (game.screen !== "flying") return;
  if (code === "KeyC") {
    game.cameraMode = game.cameraMode === "chase" ? "cockpit" : "chase";
    game.aircraft.message = game.cameraMode === "cockpit" ? "Cockpit view — instruments lit" : "Chase view";
    game.aircraft.messageTimer = 1.8;
    updateCamera(1);
  } else if (code === "KeyG") toggleGear(game.aircraft);
  else if (code === "KeyF") cycleFlaps(game.aircraft);
  else if (code === "KeyX") {
    if (dropCargo(game.missionState, game.aircraft)) {
      game.aircraft.message = "Crate away — watch the parachute";
      game.aircraft.messageTimer = 2.6;
    }
  } else if (code === "KeyN") {
    const muted = game.audio.toggleMute();
    game.aircraft.message = muted ? "Sound off (N)" : "Sound on (N)";
    game.aircraft.messageTimer = 1.6;
  }
});

function menuClick(event) {
  const rect = canvas.getBoundingClientRect();
  const x = ((event.clientX - rect.left) / rect.width) * canvas.width;
  const y = ((event.clientY - rect.top) / rect.height) * canvas.height;
  const w = Math.min(880, canvas.width * 0.92);
  const left = canvas.width / 2 - w / 2;
  const cardW = (w - 4 * 14) / 5;
  const cardY = canvas.height - 252;
  if (y < cardY || y > cardY + 196) return;
  const index = Math.floor((x - left) / (cardW + 14));
  if (index < 0 || index >= MISSIONS.length) return;
  if (index === game.selected) startMission(index);
  else {
    game.selected = index;
    showMenu();
  }
}

let lastTimestamp = performance.now();
function frame(now) {
  const dt = clamp((now - lastTimestamp) / 1000, 0, 0.05);
  lastTimestamp = now;

  if (game.screen === "menu") {
    game.time += dt;
    menuFlyPast(dt);
  } else if (game.screen === "flying") {
    game.time += dt;
    game.timeOfDay = clamp(game.timeOfDay + dt * 0.0016, 0, 1);
    const events = [];
    const weather = weatherFor(game.storm, game.time);
    stepFlight(game.aircraft, input.sample(), dt, weather, events);
    updateMission(game.missionState, game.aircraft, dt, events);
    for (const event of events) game.audio.playEvent(event);
    updateCamera(0);
    if (game.missionState.complete || game.missionState.failed) {
      game.screen = "ended";
    }
  } else if (game.screen === "ended") {
    game.time += dt * 0.25;
    game.aircraft.propAngle += dt * (game.aircraft.crashed ? 0 : 5);
  }
  game.audio.update(game.aircraft, game.screen === "flying");

  const palette = skyPalette(game.timeOfDay, game.storm);
  const view = {
    ctx,
    width: canvas.width,
    height: canvas.height,
    aircraft: game.aircraft,
    missionState: game.missionState,
    camera: game.camera,
    palette,
    time: game.time,
    storm: game.storm,
    mode: game.screen === "menu" ? "menu" : game.cameraMode,
    crate: game.missionState?.cargo === "falling" ? game.missionState.crate : null,
  };
  const projector = renderScene(ctx, view);
  if (game.storm > 0 && game.screen !== "menu") {
    drawRainStreaks(ctx, canvas.width, canvas.height, game.storm, game.time);
  }
  if (game.screen === "menu") {
    drawMenu(ctx, view, MISSIONS, game.selected);
  } else {
    drawHud(ctx, view, projector);
    if (game.screen === "paused") drawPause(ctx, view);
    if (game.screen === "ended") drawEndPanel(ctx, view);
  }
  requestAnimationFrame(frame);
}

if (game.shot) setupShot(game.shot);
else showMenu();
requestAnimationFrame(frame);
