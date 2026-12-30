/**
 * Lightweight zero-asset Web Audio tactile sound engine for the 3A Bunker.
 * Muted by default until toggled on by user.
 */
export class BunkerSoundEngine {
  private ctx: AudioContext | null = null;
  private muted = (() => { try { return window.localStorage.getItem("oh_haolema_sound") !== "on"; } catch { return true; } })();
  private droneOsc: OscillatorNode | null = null;
  private droneGain: GainNode | null = null;

  isMuted(): boolean {
    return this.muted;
  }

  toggleMute(): boolean {
    this.muted = !this.muted;
    try { window.localStorage.setItem("oh_haolema_sound", this.muted ? "off" : "on"); } catch { /* ignore */ }
    if (this.muted) {
      this.stopDrone();
    } else {
      this.playClick();
      this.startDrone(110);
    }
    return this.muted;
  }

  private startDrone(freq: number): void {
    if (this.muted || typeof window === "undefined") return;
    try {
      const AC = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AC) return;
      if (!this.ctx) this.ctx = new AC();
      if (this.ctx.state === "suspended") void this.ctx.resume();
      if (!this.droneOsc) {
        this.droneOsc = this.ctx.createOscillator();
        this.droneGain = this.ctx.createGain();
        this.droneOsc.type = "sine";
        this.droneOsc.frequency.value = freq;
        this.droneGain.gain.value = 0.008;
        this.droneOsc.connect(this.droneGain);
        this.droneGain.connect(this.ctx.destination);
        this.droneOsc.start();
      }
    } catch {
      // ignore audio errors
    }
  }

  private stopDrone(): void {
    try {
      this.droneOsc?.stop();
      this.droneOsc?.disconnect();
      this.droneGain?.disconnect();
    } catch {
      // ignore
    }
    this.droneOsc = null;
    this.droneGain = null;
  }

  setAmbientTheme(theme: "warm" | "cool" | "cavern"): void {
    if (this.muted || !this.ctx || !this.droneOsc) return;
    const freq = theme === "cool" ? 96 : theme === "cavern" ? 78 : 116;
    try {
      this.droneOsc.frequency.setTargetAtTime(freq, this.ctx.currentTime, 0.35);
    } catch {
      // ignore
    }
  }

  private tone(freq: number, dur: number, type: OscillatorType = "triangle", gain = 0.055, delay = 0): void {
    if (this.muted || typeof window === "undefined") return;
    try {
      const AC = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AC) return;
      if (!this.ctx) this.ctx = new AC();
      if (this.ctx.state === "suspended") void this.ctx.resume();
      const now = this.ctx.currentTime + delay;
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(freq, now);
      g.gain.setValueAtTime(gain, now);
      g.gain.exponentialRampToValueAtTime(0.0008, now + dur);
      osc.connect(g);
      g.connect(this.ctx.destination);
      osc.start(now);
      osc.stop(now + dur + 0.01);
    } catch {
      // ignore audio errors
    }
  }

  playClick(): void {
    this.tone(460, 0.045, "triangle", 0.048, 0);
    this.tone(920, 0.03, "sine", 0.022, 0.014);
  }

  playTabSwitch(): void {
    this.tone(580, 0.04, "sine", 0.032, 0);
    this.tone(740, 0.05, "triangle", 0.028, 0.024);
  }

  playCoin(): void {
    this.tone(784, 0.07, "triangle", 0.055, 0);
    this.tone(1175, 0.14, "sine", 0.05, 0.065);
  }

  playUpgrade(): void {
    [392, 523, 659, 784, 1046].forEach((f, idx) => this.tone(f, 0.12, idx === 4 ? "sine" : "triangle", idx === 4 ? 0.048 : 0.055, idx * 0.052));
  }

  playEvolution(): void {
    [392, 494, 587, 784, 988, 1175, 1568].forEach((f, idx) =>
      this.tone(f, 0.18, idx >= 4 ? "sine" : "triangle", 0.056 - idx * 0.003, idx * 0.058),
    );
  }

  playDig(): void {
    this.tone(150, 0.12, "sawtooth", 0.05, 0);
    this.tone(110, 0.16, "sawtooth", 0.05, 0.09);
    this.tone(523, 0.15, "triangle", 0.055, 0.2);
    this.tone(784, 0.18, "triangle", 0.055, 0.28);
  }

  playSteam(): void {
    this.tone(260, 0.08, "sine", 0.04, 0);
    this.tone(620, 0.12, "triangle", 0.045, 0.06);
  }

  playMeow(): void {
    this.tone(700, 0.08, "sine", 0.05, 0);
    this.tone(920, 0.09, "sine", 0.045, 0.06);
    this.tone(620, 0.11, "sine", 0.04, 0.12);
  }

  playElevatorDing(): void {
    this.tone(988, 0.16, "sine", 0.036, 0);
    this.tone(1480, 0.24, "sine", 0.028, 0.04);
  }

  playFever(): void {
    [440, 554, 659, 880, 1108].forEach((f, idx) => this.tone(f, 0.14, "triangle", 0.06, idx * 0.055));
  }

  playAlchemy(): void {
    [330, 440, 587, 784, 1046].forEach((f, idx) => this.tone(f, 0.12, "sine", 0.05, idx * 0.05));
  }

  playComboHit(combo: number): void {
    const scale = [523, 587, 659, 784, 880, 1046, 1175, 1318, 1568];
    const idx = Math.max(0, Math.min(scale.length - 1, combo - 1));
    const f = scale[idx];
    this.tone(f, 0.08, "triangle", 0.06, 0);
    if (combo >= 5) {
      this.tone(f * 1.5, 0.09, "sine", 0.036, 0.03);
    }
  }

  playDrillFinish(isHighGrade: boolean): void {
    const notes = isHighGrade ? [523, 659, 784, 1046, 1318, 1568] : [392, 494, 587, 784];
    notes.forEach((f, idx) => this.tone(f, 0.16, idx >= notes.length - 2 ? "sine" : "triangle", 0.055, idx * 0.055));
  }
}

/** 移动端触觉反馈（桌面/不支持时静默）。 */
export function vibrate(pattern: number | number[] = 15): void {
  try { navigator.vibrate?.(pattern); } catch { /* ignore */ }
}
