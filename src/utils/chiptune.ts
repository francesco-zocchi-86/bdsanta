/**
 * Zero-dependency Web Audio API 8-bit chiptune synthesizer & retro SFX engine.
 * Safe for iOS Safari / Chrome mobile (always started on user gesture, clean teardown).
 */

type ChiptuneTrack = 'hex-calm' | 'arcade-pulse';

function getAudioCtxCtor(): typeof AudioContext | null {
  if (typeof window === 'undefined') return null;
  const win = window as Window & { webkitAudioContext?: typeof AudioContext };
  return window.AudioContext ?? win.webkitAudioContext ?? null;
}

const TRACKS: Record<ChiptuneTrack, { bpm: number; lead: number[]; bass: number[] }> = {
  'hex-calm': {
    bpm: 112,
    // Gentle pentatonic/dorian retro loop (MIDI notes, 0 = rest)
    lead: [64, 0, 67, 71, 74, 0, 71, 67, 69, 0, 71, 74, 76, 0, 74, 71],
    bass: [45, 45, 52, 45, 43, 43, 50, 43, 41, 41, 48, 41, 43, 43, 50, 47],
  },
  'arcade-pulse': {
    bpm: 132,
    lead: [69, 72, 76, 0, 79, 76, 72, 74, 76, 0, 72, 69, 67, 69, 72, 0],
    bass: [45, 0, 45, 52, 43, 0, 43, 50, 41, 0, 41, 48, 40, 43, 47, 52],
  },
};

function midiToHz(midi: number): number {
  return 440 * Math.pow(2, (midi - 69) / 12);
}

export class ChiptuneSynth {
  private ctx: AudioContext | null = null;
  private timerId: number | null = null;
  private step = 0;
  private playing = false;

  private ensureContext(): AudioContext | null {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') {
        void this.ctx.resume().catch(() => {});
      }
      return this.ctx;
    }
    const Ctor = getAudioCtxCtor();
    if (!Ctor) return null;
    try {
      this.ctx = new Ctor();
      if (this.ctx.state === 'suspended') {
        void this.ctx.resume().catch(() => {});
      }
      return this.ctx;
    } catch {
      return null;
    }
  }

  private playTone(
    freq: number,
    durationSec: number,
    type: OscillatorType,
    volume: number,
    delaySec = 0,
  ): void {
    const ctx = this.ensureContext();
    if (!ctx || freq <= 0) return;

    const now = ctx.currentTime + delaySec;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);

    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(volume, now + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + durationSec);

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + durationSec + 0.02);
  }

  public startMusic(track: ChiptuneTrack = 'hex-calm'): void {
    this.stopMusic();
    const ctx = this.ensureContext();
    if (!ctx) return;

    const def = TRACKS[track];
    const stepMs = Math.round((60 / def.bpm / 2) * 1000);
    this.step = 0;
    this.playing = true;

    const tick = () => {
      if (!this.playing) return;
      const idx = this.step % def.lead.length;
      const leadNote = def.lead[idx];
      const bassNote = def.bass[idx];
      if (leadNote > 0) {
        this.playTone(midiToHz(leadNote), (stepMs / 1000) * 0.88, 'square', 0.032);
      }
      if (bassNote > 0) {
        this.playTone(midiToHz(bassNote), (stepMs / 1000) * 0.92, 'triangle', 0.055);
      }
      this.step += 1;
    };

    tick();
    this.timerId = window.setInterval(tick, stepMs);
  }

  public stopMusic(): void {
    this.playing = false;
    if (this.timerId !== null) {
      window.clearInterval(this.timerId);
      this.timerId = null;
    }
  }

  public playBlip(high = false): void {
    this.playTone(high ? 880 : 587.33, 0.075, 'square', 0.045);
  }

  public playShoot(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'square';
    osc.frequency.setValueAtTime(920, now);
    osc.frequency.exponentialRampToValueAtTime(220, now + 0.09);
    gain.gain.setValueAtTime(0.04, now);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.095);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.1);
  }

  public playHit(): void {
    this.playTone(180, 0.11, 'sawtooth', 0.05);
  }

  public playWin(): void {
    const notes = [523.25, 659.25, 783.99, 1046.5];
    notes.forEach((hz, i) => {
      this.playTone(hz, 0.16, 'square', 0.045, i * 0.09);
    });
  }

  public dispose(): void {
    this.stopMusic();
    if (this.ctx) {
      const c = this.ctx;
      this.ctx = null;
      void c.close().catch(() => {});
    }
  }
}
