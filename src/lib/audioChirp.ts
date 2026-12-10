/** Gravitational-wave "chirp": h+(t) resampled to audio at a chosen total mass. */
import { cubic } from "./sxsLoader";
import { T_SUN } from "./physicsUnits";

export const AUDIO_RATE = 48000;

/**
 * Renders the strain series (sampled every dtM, in M) to audio samples in physical time for a
 * system of total mass `massSolar`. Output covers the whole simulation: duration = (n-1)·dtM·T☉·mass.
 * Includes a 20 Hz DC-block (removes the waveform's memory offset), edge fades and peak normalisation.
 */
export function renderChirp(hp: ArrayLike<number>, dtM: number, massSolar: number, sr = AUDIO_RATE): Float32Array {
  const src = Float32Array.from(hp as ArrayLike<number> as number[]);
  const n = src.length;
  const secPerSample = dtM * T_SUN * massSolar;
  const total = Math.max(2, Math.ceil((n - 1) * secPerSample * sr) + 1);
  const out = new Float32Array(total);
  for (let j = 0; j < total; j++) out[j] = cubic(src, j / sr / secPerSample, 0, n - 1);

  // one-pole high-pass at 20 Hz
  const a = Math.exp((-2 * Math.PI * 20) / sr);
  let px = out[0], py = 0;
  for (let j = 0; j < total; j++) {
    const x = out[j];
    py = a * (py + x - px);
    px = x;
    out[j] = py;
  }
  let peak = 0;
  for (let j = 0; j < total; j++) peak = Math.max(peak, Math.abs(out[j]));
  const g = peak > 0 ? 0.85 / peak : 0;
  const fin = Math.min(Math.floor(0.005 * sr), total >> 1), fout = Math.min(Math.floor(0.03 * sr), total >> 1);
  for (let j = 0; j < total; j++) {
    let w = g;
    if (j < fin) w *= j / fin;
    if (total - 1 - j < fout) w *= (total - 1 - j) / fout;
    out[j] *= w;
  }
  return out;
}

/** Thin wrapper over one AudioBufferSourceNode that can be (re)started at an offset and rate. */
class ChirpPlayer {
  private ctx: AudioContext | null = null;
  private gain: GainNode | null = null;
  private src: AudioBufferSourceNode | null = null;
  private buffer: AudioBuffer | null = null;
  private startedAt = 0;
  private offset = 0;
  private rate = 1;

  /** Must be called from a user gesture the first time. */
  async unlock() {
    if (!this.ctx) {
      this.ctx = new AudioContext({ sampleRate: AUDIO_RATE });
      this.gain = this.ctx.createGain();
      this.gain.gain.value = 0.6;
      this.gain.connect(this.ctx.destination);
    }
    if (this.ctx.state === "suspended") await this.ctx.resume();
  }
  setSamples(samples: Float32Array) {
    if (!this.ctx) return;
    const b = this.ctx.createBuffer(1, samples.length, AUDIO_RATE);
    b.copyToChannel(Float32Array.from(samples), 0);
    this.buffer = b;
    this.stop();
  }
  get playing() { return this.src !== null; }
  get duration() { return this.buffer?.duration ?? 0; }
  /** Current position in buffer seconds. */
  position() { return this.ctx && this.src ? this.offset + (this.ctx.currentTime - this.startedAt) * this.rate : 0; }
  currentRate() { return this.rate; }
  start(offset: number, rate: number) {
    this.stop();
    if (!this.ctx || !this.gain || !this.buffer || offset >= this.buffer.duration || rate <= 0) return;
    const s = this.ctx.createBufferSource();
    s.buffer = this.buffer;
    s.playbackRate.value = rate;
    s.connect(this.gain);
    s.onended = () => { if (this.src === s) this.src = null; };
    s.start(0, Math.max(0, offset));
    this.src = s; this.startedAt = this.ctx.currentTime; this.offset = Math.max(0, offset); this.rate = rate;
  }
  stop() {
    if (this.src) { this.src.onended = null; try { this.src.stop(); } catch { /* already stopped */ } this.src.disconnect(); this.src = null; }
  }
}
export const chirp = new ChirpPlayer();
