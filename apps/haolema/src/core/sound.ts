// 轻量级 WebAudio 合成音效引擎，零外部音频资源，Node/无音频环境安全降级。
const MUTE_KEY = "hlm_sound_muted";

class SoundEngine {
  private ctx: AudioContext | null = null;
  private muted = false;

  constructor() {
    try {
      if (typeof window !== "undefined") {
        this.muted = window.localStorage.getItem(MUTE_KEY) === "1";
      }
    } catch {
      this.muted = false;
    }
  }

  isMuted(): boolean {
    return this.muted;
  }

  toggleMute(): boolean {
    this.muted = !this.muted;
    try {
      if (typeof window !== "undefined") {
        window.localStorage.setItem(MUTE_KEY, this.muted ? "1" : "0");
      }
    } catch {
      // ignore storage quota errors
    }
    if (!this.muted) this.playClick();
    return this.muted;
  }

  private getContext(): AudioContext | null {
    if (this.muted || typeof window === "undefined") return null;
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return null;
    if (!this.ctx) {
      try {
        this.ctx = new AudioCtx();
      } catch {
        return null;
      }
    }
    if (this.ctx.state === "suspended") {
      void this.ctx.resume().catch(() => undefined);
    }
    return this.ctx;
  }

  private tone(
    freq: number,
    durationSec: number,
    type: OscillatorType = "sine",
    gainPeak = 0.06,
    delaySec = 0,
    endFreq?: number,
  ): void {
    const ctx = this.getContext();
    if (!ctx) return;
    try {
      const now = ctx.currentTime + delaySec;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(freq, now);
      if (endFreq && endFreq > 0) {
        osc.frequency.exponentialRampToValueAtTime(endFreq, now + durationSec);
      }
      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.linearRampToValueAtTime(gainPeak, now + 0.012);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + durationSec);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + durationSec + 0.02);
    } catch {
      // ignore audio context errors in restricted frames
    }
  }

  playClick(): void {
    this.tone(680, 0.055, "triangle", 0.04, 0, 520);
  }

  playKudos(): void {
    this.tone(587, 0.08, "triangle", 0.05, 0);
    this.tone(880, 0.14, "sine", 0.06, 0.07);
  }

  playWarning(): void {
    this.tone(420, 0.09, "sawtooth", 0.035, 0, 320);
    this.tone(360, 0.12, "sawtooth", 0.035, 0.11, 260);
  }

  playSpin(): void {
    [0, 0.08, 0.17, 0.27, 0.38].forEach((offset, idx) => {
      this.tone(320 + idx * 55, 0.06, "triangle", 0.04, offset);
    });
  }

  playDrop(): void {
    this.tone(260, 0.14, "sine", 0.06, 0, 140);
    this.tone(520, 0.09, "triangle", 0.045, 0.12, 740);
  }

  playBank(): void {
    this.tone(587.33, 0.08, "triangle", 0.05, 0);
    this.tone(880, 0.14, "triangle", 0.055, 0.06);
  }

  playPickup(combo = 1): void {
    const pitch = Math.min(1.6, 1 + Math.max(0, combo - 1) * 0.035);
    this.tone(520 * pitch, 0.055, "triangle", 0.042, 0, 740 * pitch);
  }

  playPowerup(): void {
    [523.25, 659.25, 783.99, 1046.5].forEach((f, idx) => {
      this.tone(f, 0.13, "triangle", 0.05, idx * 0.045);
    });
  }

  playHit(): void {
    this.tone(190, 0.14, "sawtooth", 0.05, 0, 95);
    this.tone(135, 0.16, "square", 0.035, 0.08, 70);
  }

  playWin(tier: "common" | "rare" | "ssr"): void {
    if (tier === "ssr") {
      [523.25, 659.25, 783.99, 1046.5, 1318.5].forEach((f, idx) => {
        this.tone(f, 0.22, "triangle", 0.065, idx * 0.075);
      });
      return;
    }
    if (tier === "rare") {
      [523.25, 659.25, 783.99].forEach((f, idx) => {
        this.tone(f, 0.16, "triangle", 0.055, idx * 0.07);
      });
      return;
    }
    this.tone(440, 0.12, "sine", 0.04, 0);
    this.tone(554.37, 0.14, "sine", 0.04, 0.08);
  }
}

export const soundEngine = new SoundEngine();
