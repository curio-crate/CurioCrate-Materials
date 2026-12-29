/*
 * Optional lab sound, synthesized with the Web Audio API (no audio files to download, nothing from another site).
 * Off until the person turns it on. A quiet room tone, small sounds for each action, and a chime for milestones.
 */
type Cue = "click" | "lid" | "pour" | "drop" | "slide" | "switch" | "tick" | "glow" | "success" | "achievement" | "error";

export class LabAudio {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private ambience: { stop: () => void } | null = null;
  enabled = false;

  /** Must be called from a click or key press (browsers only allow sound after a person acts). */
  async enable() {
    if (typeof window === "undefined") return;
    this.ctx ??= new AudioContext();
    if (this.ctx.state === "suspended") await this.ctx.resume();
    if (!this.master) {
      this.master = this.ctx.createGain();
      this.master.gain.value = 0.55;
      this.master.connect(this.ctx.destination);
    }
    this.enabled = true;
    this.startAmbience();
  }

  disable() {
    this.enabled = false;
    this.ambience?.stop();
    this.ambience = null;
  }

  private noise(seconds: number) {
    const ctx = this.ctx!;
    const buf = ctx.createBuffer(1, Math.max(1, Math.floor(ctx.sampleRate * seconds)), ctx.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    const src = ctx.createBufferSource();
    src.buffer = buf;
    return src;
  }

  /** A low, filtered room hum with a slow shimmer: the lab at night. */
  private startAmbience() {
    if (!this.ctx || !this.master || this.ambience) return;
    const ctx = this.ctx;
    const out = ctx.createGain();
    out.gain.value = 0;
    out.gain.linearRampToValueAtTime(0.16, ctx.currentTime + 2.5);
    out.connect(this.master);
    const hum = this.noise(4);
    hum.loop = true;
    const lp = ctx.createBiquadFilter();
    lp.type = "lowpass";
    lp.frequency.value = 220;
    hum.connect(lp).connect(out);
    const pad = [110, 164.81, 220].map((f, i) => {
      const o = ctx.createOscillator();
      o.type = "sine";
      o.frequency.value = f;
      const g = ctx.createGain();
      g.gain.value = 0.05 / (i + 1);
      const lfo = ctx.createOscillator();
      lfo.frequency.value = 0.07 + i * 0.03;
      const lg = ctx.createGain();
      lg.gain.value = 0.02 / (i + 1);
      lfo.connect(lg).connect(g.gain);
      o.connect(g).connect(out);
      o.start();
      lfo.start();
      return [o, lfo];
    });
    hum.start();
    this.ambience = {
      stop: () => {
        out.gain.cancelScheduledValues(ctx.currentTime);
        out.gain.linearRampToValueAtTime(0, ctx.currentTime + 0.6);
        setTimeout(() => {
          hum.stop();
          pad.flat().forEach((o) => o.stop());
          out.disconnect();
        }, 700);
      },
    };
  }

  private tone(freq: number, start: number, dur: number, type: OscillatorType = "sine", vol = 0.2, slideTo?: number) {
    const ctx = this.ctx!;
    const o = ctx.createOscillator();
    o.type = type;
    o.frequency.setValueAtTime(freq, start);
    if (slideTo) o.frequency.exponentialRampToValueAtTime(slideTo, start + dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, start);
    g.gain.exponentialRampToValueAtTime(vol, start + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0001, start + dur);
    o.connect(g).connect(this.master!);
    o.start(start);
    o.stop(start + dur + 0.05);
  }

  private hiss(start: number, dur: number, freq: number, vol: number) {
    const ctx = this.ctx!;
    const n = this.noise(dur);
    const bp = ctx.createBiquadFilter();
    bp.type = "bandpass";
    bp.frequency.value = freq;
    bp.Q.value = 0.9;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, start);
    g.gain.exponentialRampToValueAtTime(vol, start + 0.08);
    g.gain.exponentialRampToValueAtTime(0.0001, start + dur);
    n.connect(bp).connect(g).connect(this.master!);
    n.start(start);
  }

  play(cue: Cue) {
    if (!this.enabled || !this.ctx || !this.master) return;
    const t = this.ctx.currentTime;
    switch (cue) {
      case "click":
        this.tone(1400, t, 0.05, "triangle", 0.06);
        break;
      case "switch":
        this.tone(900, t, 0.03, "square", 0.05);
        this.tone(420, t + 0.03, 0.06, "triangle", 0.06);
        break;
      case "lid":
        this.hiss(t, 0.5, 600, 0.12);
        this.tone(140, t + 0.05, 0.5, "sine", 0.18, 90);
        break;
      case "pour":
        this.hiss(t, 0.9, 1800, 0.09);
        this.hiss(t + 0.1, 0.7, 900, 0.06);
        break;
      case "drop":
        this.tone(1300, t, 0.09, "sine", 0.16, 520);
        break;
      case "slide":
        this.hiss(t, 0.35, 400, 0.08);
        break;
      case "tick":
        this.tone(2200, t, 0.02, "sine", 0.035);
        break;
      case "glow":
        [523.25, 659.25, 783.99].forEach((f, i) => this.tone(f, t + i * 0.09, 1.4, "sine", 0.06));
        break;
      case "success":
        [659.25, 987.77].forEach((f, i) => this.tone(f, t + i * 0.11, 0.5, "triangle", 0.1));
        break;
      case "achievement":
        [523.25, 659.25, 783.99, 1046.5].forEach((f, i) => this.tone(f, t + i * 0.1, 0.8, "triangle", 0.1));
        break;
      case "error":
        this.tone(220, t, 0.18, "triangle", 0.12, 180);
        break;
    }
  }
}
