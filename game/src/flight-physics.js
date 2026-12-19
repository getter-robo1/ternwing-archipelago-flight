// Arcade-but-honest flight model: throttle makes speed, speed makes lift,
// bank makes turns, and the ground always has the last word.

import { basisFromAngles, clamp, wrapAngle, DEG } from "./math3d.js";
import { isOverRunway, terrainHeight, RUNWAY, WORLD_RADIUS } from "./archipelago-world.js";

export const STALL_SPEED = 26; // metres per second, about 50 knots
export const MAX_SPEED = 92;

export function createAircraftState(spawn) {
  return {
    pos: [...spawn.pos],
    heading: spawn.heading || 0,
    pitch: spawn.pitch || 0,
    roll: 0,
    speed: spawn.speed || 0,
    throttle: spawn.throttle || 0,
    verticalSpeed: 0,
    fuel: spawn.fuel ?? 100,
    damage: 0,
    gearDown: spawn.gearDown ?? true,
    flaps: 0,
    onGround: spawn.onGround ?? false,
    crashed: false,
    landed: false,
    stallWarning: false,
    propAngle: 0,
    gForce: 1,
    windGust: 0,
    message: "",
    messageTimer: 0,
  };
}

export function airspeedKnots(state) {
  return state.speed * 1.944;
}

export function altitudeFeet(state) {
  return Math.max(0, state.pos[1]) * 3.281;
}

function say(state, text) {
  state.message = text;
  state.messageTimer = 3.2;
}

// input: { pitch, roll, rudder, throttleDelta, brake } each in -1..1.
// weather: { windX, windZ, gust } in metres per second.
export function stepFlight(state, input, dt, weather, events) {
  if (state.crashed) return;
  const wasAirborne = !state.onGround;

  state.throttle = clamp(state.throttle + input.throttleDelta * dt * 0.55, 0, 1);
  if (state.fuel <= 0) state.throttle = 0;
  state.fuel = Math.max(0, state.fuel - dt * (0.16 + state.throttle * 0.85));

  const authority = clamp(state.speed / 46, 0.18, 1.15);
  if (!state.onGround) {
    state.roll = clamp(state.roll + input.roll * dt * 1.9 * authority, -1.25, 1.25);
    if (Math.abs(input.roll) < 0.05) state.roll -= state.roll * dt * 1.15;
    state.pitch = clamp(state.pitch + input.pitch * dt * 0.85 * authority, -0.72, 0.62);
    if (Math.abs(input.pitch) < 0.05) state.pitch -= state.pitch * dt * 0.32;
    // Banked lift turns the nose; rudder trims and helps on the ground.
    const turnRate = Math.tan(state.roll) * 9.81 / Math.max(24, state.speed);
    state.heading = wrapAngle(state.heading + (turnRate + input.rudder * 0.16) * dt);
  } else {
    state.roll -= state.roll * dt * 6;
    state.pitch = clamp(state.pitch + input.pitch * dt * 0.5, -0.04, 0.34);
    if (state.speed > 4) {
      state.heading = wrapAngle(state.heading + input.rudder * dt * clamp(state.speed / 22, 0, 1) * 0.55);
    }
  }

  // Energy: engine pushes, drag and climbing bleed speed, diving buys it back.
  const flapDrag = state.flaps * 2.2;
  const gearDrag = state.gearDown ? 1.4 : 0;
  const engine = state.throttle * 13.2;
  const drag = 0.00135 * state.speed * state.speed + flapDrag + gearDrag;
  const gravityAlongPath = -Math.sin(state.pitch) * 9.81;
  state.speed = clamp(state.speed + (engine - drag + gravityAlongPath) * dt, 0, MAX_SPEED);
  if (state.onGround) {
    const rolling = input.brake ? 13 : 1.6;
    state.speed = Math.max(0, state.speed - rolling * dt * (state.throttle > 0.25 ? 0.25 : 1));
  }
  state.propAngle += dt * (4 + state.throttle * 46);

  const liftSpeed = STALL_SPEED - state.flaps * 5;
  state.stallWarning = !state.onGround && state.speed < liftSpeed + 4;
  const basis = basisFromAngles(state.heading, state.pitch, state.roll);
  const sink = state.onGround ? 0 : clamp((liftSpeed - state.speed) * 0.55, 0, 15);
  const gust = weather.gust * Math.sin(performance.now() * 0.0011 + state.pos[0] * 0.001);
  state.windGust = gust;

  const vx = basis.forward[0] * state.speed + weather.windX;
  const vz = basis.forward[2] * state.speed + weather.windZ;
  let vy = basis.forward[1] * state.speed - sink + gust * 0.35;
  if (state.onGround) vy = Math.max(0, vy);

  const prevY = state.pos[1];
  state.pos[0] += vx * dt;
  state.pos[2] += vz * dt;
  state.pos[1] += vy * dt;
  state.verticalSpeed = dt > 0 ? (state.pos[1] - prevY) / dt : 0;
  state.gForce = 1 / Math.max(0.35, Math.cos(state.roll)) + Math.abs(input.pitch) * 0.4;

  const ground = Math.max(terrainHeight(state.pos[0], state.pos[2]), 0);
  const clearance = state.pos[1] - ground;

  if (state.onGround && state.speed > liftSpeed + 6 && state.pitch > 0.05) {
    state.onGround = false;
    state.landed = false;
    say(state, "Airborne — climb away, gear up with G");
    events.push("takeoff");
  }

  if (!state.onGround && clearance <= 2.2) {
    touchDown(state, ground, events);
  } else if (state.onGround) {
    state.pos[1] = ground + 2.2;
    if (!isOverRunway(state.pos[0], state.pos[2], 6) && state.speed > 17) {
      state.damage = clamp(state.damage + dt * 9, 0, 100);
      if (state.damage >= 100) crash(state, "The rough ground tore the gear away.", events);
    }
  }

  const distHome = Math.hypot(state.pos[0], state.pos[2]);
  if (distHome > WORLD_RADIUS) {
    say(state, "Chart edge — turn back toward the archipelago");
    state.heading = wrapAngle(state.heading + Math.sign(wrapAngle(Math.atan2(-state.pos[0], state.pos[2]) - state.heading)) * dt * 0.25);
  }
  if (state.messageTimer > 0) state.messageTimer -= dt;
  if (wasAirborne && state.fuel > 0 && state.fuel < 12 && Math.random() < dt * 0.2) {
    say(state, "Fuel low — plan the landing now");
  }
}

function touchDown(state, ground, events) {
  const descent = -state.verticalSpeed;
  const overStrip = isOverRunway(state.pos[0], state.pos[2], 4);
  const aligned = Math.abs(Math.sin(state.heading)) < 0.34;
  state.pos[1] = ground + 2.2;

  if (!state.gearDown) {
    state.damage = clamp(state.damage + 55, 0, 100);
    if (descent > 7 || state.damage >= 100) return crash(state, "Belly landing — the prop dug in and stopped her.", events);
    state.onGround = true;
    state.landed = true;
    say(state, "Belly landing! She will fly again, barely.");
    events.push("belly-landing");
    return;
  }
  if (descent > 11) return crash(state, "Too steep — the gear folded on impact.", events);
  if (Math.abs(state.roll) > 0.55) return crash(state, "A wingtip caught the ground.", events);
  if (ground <= 0.5 && !overStrip) return crash(state, "Ditched in the sea. The boats are coming.", events);
  if (!overStrip && descent > 6) return crash(state, "Rough-field landing broke her back.", events);

  state.onGround = true;
  state.landed = true;
  state.pitch = Math.min(state.pitch, 0.03);
  if (descent > 5.5) {
    state.damage = clamp(state.damage + 26, 0, 100);
    say(state, "Heavy arrival — check the gear legs");
  } else if (overStrip && aligned && descent < 2.2) {
    say(state, "Greased it. The village kids are cheering.");
  } else if (overStrip) {
    say(state, "Down on the strip. Brake with B or Space.");
  } else {
    say(state, "Down in one piece, off the strip.");
  }
  events.push("landing");
}

function crash(state, reason, events) {
  state.crashed = true;
  state.speed = 0;
  state.throttle = 0;
  state.damage = 100;
  state.crashReason = reason;
  events.push("crash");
}

export function landingScore(state) {
  // Judged the moment the wheels settle: descent, alignment, centreline.
  const descent = Math.max(0, -state.verticalSpeed);
  const centre = Math.abs(state.pos[0] - RUNWAY.x);
  const aligned = Math.abs(Math.sin(state.heading));
  let score = 1000;
  score -= descent * 85;
  score -= centre * 7;
  score -= aligned * 420;
  score -= state.damage * 4;
  if (!state.gearDown) score -= 380;
  return Math.max(0, Math.round(score));
}

export function toggleGear(state) {
  if (state.onGround) {
    say(state, "Gear stays down on the ground");
    return;
  }
  state.gearDown = !state.gearDown;
  say(state, state.gearDown ? "Gear down — three greens" : "Gear up — clean and quick");
}

export function cycleFlaps(state) {
  state.flaps = state.flaps >= 1 ? 0 : state.flaps + 0.5;
  say(state, state.flaps === 0 ? "Flaps up" : `Flaps ${state.flaps * 100}% — slower, steeper approach`);
}

export function pitchDegrees(state) {
  return state.pitch / DEG;
}
