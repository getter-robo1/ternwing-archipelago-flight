// Four sorties with different goals, plus free flight. Each mission is a
// small state machine the HUD can explain in one line.

import { CARGO_TARGET, LIGHTHOUSE, RING_ROUTE, RUNWAY } from "./archipelago-world.js";
import { landingScore } from "./flight-physics.js";

export const MISSIONS = [
  {
    id: "free",
    title: "Free Flight",
    brief: "Take off from Tern Island and explore the archipelago.",
    detail: "No clock, no score. Land whenever the light looks good.",
    timeOfDay: 0.38,
    storm: 0,
    spawn: { pos: [0, RUNWAY.elevation + 2.2, 430], heading: 0, speed: 0, throttle: 0, onGround: true, fuel: 100 },
  },
  {
    id: "rings",
    title: "Ring Run",
    brief: "Thread all 8 sky rings, then land back on the strip.",
    detail: "Bank early, keep the throttle honest, watch the fuel.",
    timeOfDay: 0.34,
    storm: 0,
    spawn: { pos: [0, RUNWAY.elevation + 2.2, 430], heading: 0, speed: 0, throttle: 0, onGround: true, fuel: 82 },
  },
  {
    id: "cargo",
    title: "Cargo Drop",
    brief: "Drop the crate on the Palm Cay dock target, then land home.",
    detail: "Press X to release. Low and slow drops true; high drops drift.",
    timeOfDay: 0.46,
    storm: 0.15,
    spawn: { pos: [0, 320, -700], heading: 0.5, speed: 58, throttle: 0.72, gearDown: false, fuel: 76 },
  },
  {
    id: "sunset",
    title: "Sunset Landing",
    brief: "Bring her home down the strip before the light goes.",
    detail: "Gear down, flaps out, 65 knots over the fence. Grease it.",
    timeOfDay: 0.82,
    storm: 0,
    spawn: { pos: [420, 300, -2100], heading: 3.02, speed: 52, throttle: 0.42, gearDown: false, fuel: 34 },
  },
  {
    id: "storm",
    title: "Storm Rescue",
    brief: "Reach the Far Lantern light in the squall, then land home.",
    detail: "Gusts will shove you sideways. Fuel is tight on purpose.",
    timeOfDay: 0.58,
    storm: 1,
    spawn: { pos: [0, RUNWAY.elevation + 2.2, 430], heading: 0, speed: 0, throttle: 0, onGround: true, fuel: 58 },
  },
];

export function createMissionState(mission) {
  return {
    mission,
    startedAt: 0,
    elapsed: 0,
    ringIndex: 0,
    ringsHit: 0,
    cargo: mission.id === "cargo" ? "aboard" : "none",
    crate: null,
    reachedLight: false,
    complete: false,
    failed: false,
    score: 0,
    objective: mission.brief,
    target: firstTarget(mission),
  };
}

function firstTarget(mission) {
  if (mission.id === "rings") return { ...RING_ROUTE[0], label: "Ring 1" };
  if (mission.id === "cargo") return { x: CARGO_TARGET.x, y: 60, z: CARGO_TARGET.z, label: "Drop target" };
  if (mission.id === "storm") return { x: LIGHTHOUSE.x, y: 220, z: LIGHTHOUSE.z, label: "Far Lantern" };
  return { x: RUNWAY.x, y: RUNWAY.elevation, z: -80, label: "Home strip" };
}

export function updateMission(mstate, aircraft, dt, events) {
  if (mstate.complete || mstate.failed) return;
  mstate.elapsed += dt;
  const id = mstate.mission.id;

  if (aircraft.crashed) {
    mstate.failed = true;
    mstate.objective = aircraft.crashReason || "The sortie ended early.";
    return;
  }

  if (id === "rings") updateRingRun(mstate, aircraft, events);
  else if (id === "cargo") updateCargo(mstate, aircraft, dt, events);
  else if (id === "storm") updateStorm(mstate, aircraft, events);
  else if (id === "sunset") updateSunset(mstate, aircraft, events);

  if (aircraft.landed && aircraft.speed < 3 && objectiveDone(mstate)) {
    finishMission(mstate, aircraft);
  }
}

function objectiveDone(mstate) {
  const id = mstate.mission.id;
  if (id === "rings") return mstate.ringIndex >= RING_ROUTE.length;
  if (id === "cargo") return mstate.cargo === "delivered" || mstate.cargo === "missed";
  if (id === "storm") return mstate.reachedLight;
  if (id === "sunset") return true;
  return false;
}

function updateRingRun(mstate, aircraft, events) {
  const ring = RING_ROUTE[mstate.ringIndex];
  if (!ring) {
    mstate.objective = "All rings threaded — land on the home strip";
    mstate.target = { x: RUNWAY.x, y: RUNWAY.elevation, z: -80, label: "Home strip" };
    return;
  }
  mstate.target = { ...ring, label: `Ring ${mstate.ringIndex + 1} of ${RING_ROUTE.length}` };
  mstate.objective = `Thread ring ${mstate.ringIndex + 1} of ${RING_ROUTE.length}`;
  const dist = Math.hypot(aircraft.pos[0] - ring.x, aircraft.pos[1] - ring.y, aircraft.pos[2] - ring.z);
  if (dist < ring.radius) {
    mstate.ringIndex += 1;
    mstate.ringsHit += 1;
    mstate.score += 350;
    events.push("ring");
    aircraft.message = mstate.ringIndex >= RING_ROUTE.length ? "Last ring! Bring her home" : `Ring ${mstate.ringIndex} clear — next gate lit`;
    aircraft.messageTimer = 3;
  }
}

function updateCargo(mstate, aircraft, dt, events) {
  if (mstate.cargo === "aboard") {
    mstate.objective = "Drop the crate on the Palm Cay dock (X)";
    mstate.target = { x: CARGO_TARGET.x, y: 60, z: CARGO_TARGET.z, label: "Drop target" };
  } else if (mstate.cargo === "falling" && mstate.crate) {
    const crate = mstate.crate;
    crate.vy -= 9.81 * dt;
    crate.x += crate.vx * dt;
    crate.z += crate.vz * dt;
    crate.y += crate.vy * dt;
    if (crate.y <= 26) {
      const miss = Math.hypot(crate.x - CARGO_TARGET.x, crate.z - CARGO_TARGET.z);
      if (miss < CARGO_TARGET.radius) {
        mstate.cargo = "delivered";
        mstate.score += Math.max(250, 900 - Math.round(miss * 4));
        aircraft.message = "Crate on the dock — the islanders wave thanks";
        events.push("cargo-delivered");
      } else {
        mstate.cargo = "missed";
        aircraft.message = "Crate splashed wide of the dock";
        events.push("cargo-missed");
      }
      aircraft.messageTimer = 3.4;
    }
  } else {
    mstate.objective = "Cargo away — land back on the home strip";
    mstate.target = { x: RUNWAY.x, y: RUNWAY.elevation, z: -80, label: "Home strip" };
  }
}

export function dropCargo(mstate, aircraft) {
  if (mstate.cargo !== "aboard" || aircraft.onGround) return false;
  mstate.cargo = "falling";
  mstate.crate = {
    x: aircraft.pos[0],
    y: aircraft.pos[1] - 4,
    z: aircraft.pos[2],
    vx: Math.sin(aircraft.heading) * aircraft.speed * 0.92,
    vz: -Math.cos(aircraft.heading) * aircraft.speed * 0.92,
    vy: aircraft.verticalSpeed,
  };
  return true;
}

function updateStorm(mstate, aircraft, events) {
  if (!mstate.reachedLight) {
    mstate.objective = "Fight the squall to the Far Lantern light";
    mstate.target = { x: LIGHTHOUSE.x, y: 220, z: LIGHTHOUSE.z, label: "Far Lantern" };
    const dist = Math.hypot(aircraft.pos[0] - LIGHTHOUSE.x, aircraft.pos[2] - LIGHTHOUSE.z);
    if (dist < 420 && !aircraft.onGround) {
      mstate.reachedLight = true;
      mstate.score += 800;
      aircraft.message = "Keeper sighted, supplies away — now get home";
      aircraft.messageTimer = 3.4;
      events.push("lighthouse");
    }
  } else {
    mstate.objective = "Rescue done — land home before the fuel does";
    mstate.target = { x: RUNWAY.x, y: RUNWAY.elevation, z: -80, label: "Home strip" };
  }
}

function updateSunset(mstate, aircraft) {
  mstate.objective = "Land on the strip in the last of the light";
  mstate.target = { x: RUNWAY.x, y: RUNWAY.elevation, z: -80, label: "Home strip" };
  if (aircraft.pos[1] < 170 && !aircraft.gearDown && !aircraft.onGround) {
    aircraft.message = "Gear check — press G before the fence";
    aircraft.messageTimer = Math.max(aircraft.messageTimer, 1.2);
  }
}

function finishMission(mstate, aircraft) {
  mstate.complete = true;
  const landing = landingScore(aircraft);
  const timeBonus = Math.max(0, 600 - Math.round(mstate.elapsed * 1.6));
  const fuelBonus = Math.round(aircraft.fuel * 4);
  mstate.score += landing + timeBonus + fuelBonus;
  mstate.breakdown = { landing, timeBonus, fuelBonus };
  mstate.objective = "Sortie complete — parked, chocks in, kettle on";
}

export function formatClock(seconds) {
  const m = Math.floor(seconds / 60);
  const s = Math.floor(seconds % 60);
  return `${m}:${String(s).padStart(2, "0")}`;
}
