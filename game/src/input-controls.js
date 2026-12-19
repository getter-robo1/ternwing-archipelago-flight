// Keyboard and mouse pilot input. Held keys are sampled each frame;
// one-shot actions (gear, flaps, camera…) queue up for the game loop.

export class PilotInput {
  constructor(canvas, onAction) {
    this.keys = new Set();
    this.onAction = onAction;
    this.mouseSteer = { active: false, pitch: 0, roll: 0 };
    this.wheelThrottle = 0;

    window.addEventListener("keydown", (event) => {
      const code = event.code;
      if (["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", "Space"].includes(code)) {
        event.preventDefault();
      }
      if (!event.repeat) this.onAction(code);
      this.keys.add(code);
    });
    window.addEventListener("keyup", (event) => this.keys.delete(event.code));
    window.addEventListener("blur", () => this.keys.clear());

    canvas.addEventListener("pointerdown", (event) => {
      this.mouseSteer.active = true;
      this.mouseSteer.startX = event.clientX;
      this.mouseSteer.startY = event.clientY;
      canvas.setPointerCapture(event.pointerId);
      this.onAction("PointerDown", event);
    });
    canvas.addEventListener("pointermove", (event) => {
      if (!this.mouseSteer.active) return;
      this.mouseSteer.roll = clampInput((event.clientX - this.mouseSteer.startX) / 190);
      this.mouseSteer.pitch = clampInput((this.mouseSteer.startY - event.clientY) / 170);
    });
    const release = () => {
      this.mouseSteer.active = false;
      this.mouseSteer.pitch = 0;
      this.mouseSteer.roll = 0;
    };
    canvas.addEventListener("pointerup", release);
    canvas.addEventListener("pointercancel", release);
    canvas.addEventListener("wheel", (event) => {
      event.preventDefault();
      this.wheelThrottle += event.deltaY < 0 ? 0.09 : -0.09;
    }, { passive: false });
  }

  held(...codes) {
    return codes.some((code) => this.keys.has(code));
  }

  sample() {
    let pitch = 0;
    let roll = 0;
    // Pull back (Down / S) climbs, like a real stick.
    if (this.held("ArrowDown", "KeyS")) pitch += 1;
    if (this.held("ArrowUp", "KeyW")) pitch -= 1;
    if (this.held("ArrowRight", "KeyD")) roll += 1;
    if (this.held("ArrowLeft", "KeyA")) roll -= 1;
    pitch += this.mouseSteer.pitch;
    roll += this.mouseSteer.roll;

    let throttleDelta = 0;
    if (this.held("ShiftLeft", "ShiftRight")) throttleDelta += 1;
    if (this.held("ControlLeft", "ControlRight")) throttleDelta -= 1;
    throttleDelta += this.wheelThrottle * 6;
    this.wheelThrottle = 0;

    let rudder = 0;
    if (this.held("KeyE")) rudder += 1;
    if (this.held("KeyQ")) rudder -= 1;

    return {
      pitch: clampInput(pitch),
      roll: clampInput(roll),
      rudder,
      throttleDelta,
      brake: this.held("KeyB", "Space"),
    };
  }
}

function clampInput(value) {
  return Math.max(-1, Math.min(1, value));
}
