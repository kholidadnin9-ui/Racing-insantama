import { clamp } from "./util";

/** Semua suara disintesis langsung dengan WebAudio, tanpa berkas audio. */
export class Sound {
  private ctx: AudioContext | null = null;
  private master!: GainNode;
  private sfx!: GainNode;
  private music!: GainNode;
  private noise!: AudioBuffer;
  private eng: { o: OscillatorNode[]; f: BiquadFilterNode; g: GainNode } | null = null;
  private loops: Record<string, { g: GainNode; f: BiquadFilterNode }> = {};
  private timer = 0;
  private step = 0;
  private next = 0;
  private playing = false;
  soundOn = true;
  musicOn = true;

  /** Harus dipanggil dari gestur pengguna (aturan browser HP). */
  unlock() {
    if (!this.ctx) {
      const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AC) return;
      try {
        this.build(new AC());
      } catch {
        this.ctx = null;
        return;
      }
    }
    if (this.ctx?.state === "suspended") void this.ctx.resume();
  }

  private build(c: AudioContext) {
    this.ctx = c;
    const comp = c.createDynamicsCompressor();
    comp.threshold.value = -16;
    comp.connect(c.destination);
    this.master = c.createGain();
    this.master.gain.value = 0.85;
    this.master.connect(comp);
    this.sfx = c.createGain();
    this.music = c.createGain();
    this.sfx.connect(this.master);
    this.music.connect(this.master);
    this.noise = c.createBuffer(1, c.sampleRate * 2, c.sampleRate);
    const d = this.noise.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;

    // mesin
    const g = c.createGain();
    g.gain.value = 0;
    const f = c.createBiquadFilter();
    f.type = "lowpass";
    f.Q.value = 1.4;
    const sh = c.createWaveShaper();
    const curve = new Float32Array(257);
    for (let i = 0; i < 257; i++) curve[i] = Math.tanh(((i - 128) / 128) * 2.6);
    sh.curve = curve;
    const mix = c.createGain();
    mix.gain.value = 0.34;
    const o = (["sawtooth", "square", "sawtooth"] as OscillatorType[]).map((t) => {
      const q = c.createOscillator();
      q.type = t;
      q.frequency.value = 60;
      q.connect(mix);
      q.start();
      return q;
    });
    mix.connect(sh).connect(f).connect(g).connect(this.sfx);
    this.eng = { o, f, g };

    const loop = (name: string, type: BiquadFilterType, freq: number, q: number) => {
      const s = c.createBufferSource();
      s.buffer = this.noise;
      s.loop = true;
      const bf = c.createBiquadFilter();
      bf.type = type;
      bf.frequency.value = freq;
      bf.Q.value = q;
      const gg = c.createGain();
      gg.gain.value = 0;
      s.connect(bf).connect(gg).connect(this.sfx);
      s.start();
      this.loops[name] = { g: gg, f: bf };
    };
    loop("skid", "bandpass", 1150, 5);
    loop("wind", "lowpass", 480, 0.4);
    loop("nitro", "bandpass", 700, 0.7);
    loop("dirt", "lowpass", 260, 1.2);
    this.apply();
  }

  apply() {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    this.sfx.gain.setTargetAtTime(this.soundOn ? 0.9 : 0, t, 0.05);
    this.music.gain.setTargetAtTime(this.musicOn ? 0.3 : 0, t, 0.08);
  }

  drive(rpm: number, load: number, v: number, skid: number, nitro: number, dirt: number, on: boolean) {
    if (!this.ctx || !this.eng) return;
    const t = this.ctx.currentTime;
    const set = (p: AudioParam, x: number, k = 0.04) => p.setTargetAtTime(x, t, k);
    const f = 46 + rpm * 148;
    set(this.eng.o[0].frequency, f);
    set(this.eng.o[1].frequency, f * 0.5);
    set(this.eng.o[2].frequency, f * 1.507);
    set(this.eng.f.frequency, 320 + rpm * 1700 + load * 1300);
    set(this.eng.g.gain, on ? 0.075 + load * 0.075 + rpm * 0.03 : 0, 0.06);
    set(this.loops.skid.g.gain, on ? clamp(skid) * 0.24 : 0);
    set(this.loops.skid.f.frequency, 950 + v * 7);
    set(this.loops.wind.g.gain, on ? clamp(v / 78) ** 2 * 0.3 : 0, 0.1);
    set(this.loops.nitro.g.gain, on ? nitro * 0.34 : 0, 0.05);
    set(this.loops.nitro.f.frequency, 520 + nitro * 700, 0.2);
    set(this.loops.dirt.g.gain, on ? dirt * 0.5 : 0);
  }

  silence() {
    this.drive(0, 0, 0, 0, 0, 0, false);
  }

  private tone(freq: number, dur: number, type: OscillatorType, vol: number, at = 0, to?: number, dest = this.sfx) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime + at;
    const o = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    o.type = type;
    o.frequency.setValueAtTime(freq, t);
    if (to) o.frequency.exponentialRampToValueAtTime(to, t + dur);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g).connect(dest);
    o.start(t);
    o.stop(t + dur + 0.05);
  }

  private burst(freq: number, dur: number, vol: number, type: BiquadFilterType = "lowpass", at = 0, dest = this.sfx) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime + at;
    const s = this.ctx.createBufferSource();
    s.buffer = this.noise;
    const f = this.ctx.createBiquadFilter();
    f.type = type;
    f.frequency.value = freq;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    s.connect(f).connect(g).connect(dest);
    s.start(t, Math.random());
    s.stop(t + dur + 0.05);
  }

  beep(go: boolean) {
    this.tone(go ? 1046 : 523, go ? 0.75 : 0.22, "square", 0.16);
    this.tone(go ? 1568 : 784, go ? 0.75 : 0.22, "sine", 0.12);
  }
  click() {
    this.tone(660, 0.06, "square", 0.07);
    this.tone(990, 0.09, "sine", 0.07, 0.03);
  }
  pickup() {
    [784, 1175, 1568].forEach((f, i) => this.tone(f, 0.2, "triangle", 0.2, i * 0.055));
  }
  boost() {
    this.tone(180, 0.5, "sawtooth", 0.14, 0, 720);
    this.burst(1800, 0.5, 0.18, "bandpass");
  }
  hit(k: number) {
    const v = clamp(k / 16, 0.15, 1);
    this.burst(420, 0.32, 0.65 * v);
    this.burst(3200, 0.14, 0.22 * v, "highpass");
    this.tone(120, 0.26, "sine", 0.5 * v, 0, 42);
  }
  lap() {
    [659, 880, 1318].forEach((f, i) => this.tone(f, 0.26, "triangle", 0.18, i * 0.09));
  }
  finish(win: boolean) {
    const n = win ? [523, 659, 784, 1046, 784, 1046, 1318] : [523, 494, 440, 392];
    n.forEach((f, i) => {
      this.tone(f, 0.42, "triangle", 0.22, i * 0.14);
      this.tone(f / 2, 0.42, "square", 0.06, i * 0.14);
    });
  }

  // ------------------------------------------------------------ musik: drum elektronik + bilah gamelan (pelog)
  playMusic(on: boolean) {
    this.playing = on;
    window.clearInterval(this.timer);
    if (!on || !this.ctx) return;
    this.next = this.ctx.currentTime + 0.1;
    this.step = 0;
    this.timer = window.setInterval(() => this.schedule(), 60);
  }

  private bell(f: number, at: number, vol: number) {
    const c = this.ctx!;
    const t = at;
    const o = c.createOscillator();
    const m = c.createOscillator();
    const mg = c.createGain();
    const g = c.createGain();
    o.frequency.value = f;
    m.frequency.value = f * 2.76;
    mg.gain.setValueAtTime(f * 1.5, t);
    mg.gain.exponentialRampToValueAtTime(1, t + 0.4);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + 0.006);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.85);
    m.connect(mg).connect(o.frequency);
    o.connect(g).connect(this.music);
    o.start(t);
    m.start(t);
    o.stop(t + 0.9);
    m.stop(t + 0.9);
  }

  private schedule() {
    const c = this.ctx;
    if (!c || !this.playing || c.state !== "running") return;
    if (this.next < c.currentTime - 0.3) this.next = c.currentTime + 0.05;
    const S = 60 / 134 / 4;
    const root = 146.83;
    const pelog = [0, 1, 3, 7, 8, 12, 13, 15];
    const hz = (n: number) => root * Math.pow(2, n / 12);
    const mel = [0, -1, 3, -1, 2, 1, -1, 0, 4, -1, 3, -1, 2, -1, 1, -1, 5, -1, 4, 3, -1, 3, 2, -1, 1, -1, 2, -1, 0, -1, -1, -1];
    const bass = [0, 0, 8, 7];
    while (this.next < c.currentTime + 0.22) {
      const i = this.step;
      const at = this.next - c.currentTime;
      const bar = Math.floor(i / 16) % 8;
      const q = i % 16;
      if (q % 4 === 0) this.tone(150, 0.2, "sine", 0.95, at, 44, this.music);
      if (q === 4 || q === 12) this.burst(1900, 0.16, 0.42, "bandpass", at, this.music);
      if (q % 2 === 0) this.burst(8200, 0.045, q % 4 === 2 ? 0.26 : 0.13, "highpass", at, this.music);
      const b = hz(bass[bar % 4] - 12);
      if (q % 2 === 0 && q !== 0) this.tone(q % 8 === 6 ? b * 1.5 : b, S * 1.7, "sawtooth", 0.17, at, undefined, this.music);
      const n = mel[i % 32];
      if (n >= 0 && bar >= 2) this.bell(hz(pelog[n] + 12), this.next, 0.24);
      if (bar >= 4 && q % 4 === 2) this.bell(hz(pelog[(i * 3) % 5] + 24), this.next, 0.1);
      this.step++;
      this.next += S;
    }
  }

  suspend(on: boolean) {
    if (!this.ctx) return;
    if (on) void this.ctx.suspend();
    else void this.ctx.resume();
  }

  dispose() {
    window.clearInterval(this.timer);
    void this.ctx?.close();
    this.ctx = null;
  }
}
