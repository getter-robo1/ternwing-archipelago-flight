// Procedural cockpit audio: engine growl, wind rush, ring chimes and
// the soft thump of a good landing. No audio files, all WebAudio.

export class FlightAudio {
  constructor() {
    this.ctx = null;
    this.master = null;
    this.engineOsc = null;
    this.engineGain = null;
    this.windGain = null;
    this.muted = false;
  }

  ensureStarted() {
    if (this.ctx) {
      if (this.ctx.state === "suspended") this.ctx.resume();
      return;
    }
    const AudioCtor = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtor) return;
    this.ctx = new AudioCtor();
    this.master = this.ctx.createGain();
    this.master.gain.value = 0.5;
    this.master.connect(this.ctx.destination);

    // Engine: two detuned saws through a low-pass, pitch follows throttle.
    this.engineOsc = this.ctx.createOscillator();
    this.engineOsc.type = "sawtooth";
    const sub = this.ctx.createOscillator();
    sub.type = "square";
    const filter = this.ctx.createBiquadFilter();
    filter.type = "lowpass";
    filter.frequency.value = 420;
    this.engineGain = this.ctx.createGain();
    this.engineGain.gain.value = 0;
    this.engineOsc.connect(filter);
    sub.connect(filter);
    filter.connect(this.engineGain);
    this.engineGain.connect(this.master);
    this.engineOsc.start();
    sub.start();
    this.subOsc = sub;

    // Wind: looping filtered noise whose gain follows airspeed.
    const noise = this.ctx.createBufferSource();
    const buffer = this.ctx.createBuffer(1, this.ctx.sampleRate * 2, this.ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    noise.buffer = buffer;
    noise.loop = true;
    const windFilter = this.ctx.createBiquadFilter();
    windFilter.type = "bandpass";
    windFilter.frequency.value = 900;
    this.windGain = this.ctx.createGain();
    this.windGain.gain.value = 0;
    noise.connect(windFilter);
    windFilter.connect(this.windGain);
    this.windGain.connect(this.master);
    noise.start();
  }

  update(aircraft, flying) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    const rpm = flying ? 42 + aircraft.throttle * 96 : 0;
    this.engineOsc.frequency.setTargetAtTime(rpm, t, 0.08);
    this.subOsc.frequency.setTargetAtTime(rpm * 0.5, t, 0.08);
    this.engineGain.gain.setTargetAtTime(flying ? 0.05 + aircraft.throttle * 0.11 : 0, t, 0.1);
    const wind = flying && !aircraft.onGround ? Math.min(0.16, aircraft.speed / 620) : 0;
    this.windGain.gain.setTargetAtTime(wind, t, 0.15);
  }

  blip(frequency, duration = 0.16, type = "sine", gain = 0.16, when = 0) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime + when;
    const osc = this.ctx.createOscillator();
    const env = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(frequency, t);
    env.gain.setValueAtTime(gain, t);
    env.gain.exponentialRampToValueAtTime(0.0001, t + duration);
    osc.connect(env);
    env.connect(this.master);
    osc.start(t);
    osc.stop(t + duration + 0.02);
  }

  playEvent(event) {
    if (!this.ctx) return;
    if (event === "ring") {
      this.blip(880, 0.18);
      this.blip(1318, 0.26, "sine", 0.14, 0.09);
    } else if (event === "landing") {
      this.blip(96, 0.32, "triangle", 0.3);
      this.blip(660, 0.2, "sine", 0.1, 0.14);
    } else if (event === "takeoff") {
      this.blip(523, 0.16);
      this.blip(784, 0.22, "sine", 0.12, 0.1);
    } else if (event === "crash") {
      this.blip(58, 0.7, "sawtooth", 0.34);
      this.blip(41, 0.9, "triangle", 0.3, 0.05);
    } else if (event === "cargo-delivered" || event === "lighthouse") {
      [659, 880, 1174].forEach((f, i) => this.blip(f, 0.24, "sine", 0.14, i * 0.11));
    } else if (event === "cargo-missed" || event === "belly-landing") {
      this.blip(220, 0.34, "triangle", 0.18);
      this.blip(165, 0.4, "triangle", 0.16, 0.13);
    }
  }

  toggleMute() {
    this.muted = !this.muted;
    if (this.master) this.master.gain.value = this.muted ? 0 : 0.5;
    return this.muted;
  }
}
