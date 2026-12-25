import * as THREE from "three";
import { clamp, damp, lerp, smooth, wrapAngle } from "./util";
import type { Assets } from "./assets";
import { LEVELS, type LevelDef } from "./levels";
import { CarModel, type Quality } from "./car/model";
import { HERO } from "./car/livery";
import { World } from "./world";
import { Showroom } from "./showroom";
import { gearbox, NITRO_TOP, Vehicle, type Control } from "./vehicle";
import { Rival, RIVALS } from "./rivals";
import { Particles, SkidMarks } from "./effects";
import { Items } from "./items";
import { Input } from "./input";
import { Sound } from "./audio";

export type Phase = "menu" | "loading" | "intro" | "countdown" | "race" | "finished";

export interface Settings {
  quality: "auto" | Quality;
  sound: boolean;
  music: boolean;
  autoGas: boolean;
  assist: boolean;
}

export interface Standing { name: string; time: number; me: boolean; color: string }
export interface RaceResult { level: number; pos: number; total: number; time: number; bestLap: number; standings: Standing[] }

export interface Hud {
  speed: number;
  gear: number;
  rpm: number;
  nitro: number;
  nitroOn: boolean;
  lap: number;
  laps: number;
  pos: number;
  total: number;
  time: number;
  lapTime: number;
  bestLap: number;
  wrong: boolean;
  drift: boolean;
  dots: { x: number; z: number; color: string; me: boolean }[];
  order: { name: string; color: string; me: boolean }[];
}

export interface GameEvents {
  phase(p: Phase): void;
  count(n: number): void;
  toast(text: string, kind: "info" | "good" | "warn"): void;
  result(r: RaceResult): void;
  pause(): void;
  lost(): void;
}

const IDLE: Control = { steer: 0, throttle: 0, brake: 0, nitro: false, drift: false, analog: false };

export function detectQuality(): Quality {
  const coarse = window.matchMedia("(pointer: coarse)").matches;
  // iPhone dan iPad tidak melaporkan memori; GPU-nya cukup kuat untuk kualitas sedang
  if (/iP(hone|ad|od)|Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1) return "medium";
  const cores = navigator.hardwareConcurrency ?? 4;
  const mem = (navigator as unknown as { deviceMemory?: number }).deviceMemory ?? (coarse ? 4 : 8);
  if (coarse) return cores >= 6 && mem >= 4 ? "medium" : "low";
  return cores >= 6 && mem >= 8 ? "high" : "medium";
}

export class Game {
  phase: Phase = "menu";
  paused = false;
  input = new Input();
  sound = new Sound();
  level: LevelDef = LEVELS[0];
  world: World | null = null;
  showroom: Showroom;
  quality: Quality;
  hud: Hud = { speed: 0, gear: 1, rpm: 0, nitro: 0, nitroOn: false, lap: 1, laps: 1, pos: 6, total: 6, time: 0, lapTime: 0, bestLap: 0, wrong: false, drift: false, dots: [], order: [] };

  private renderer: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private camera = new THREE.PerspectiveCamera(62, 1, 0.25, 1600);
  private hero: CarModel;
  private rivals: Rival[] = [];
  private rivalModels: CarModel[] = [];
  private vehicle: Vehicle | null = null;
  private smoke: Particles;
  private sparks: Particles;
  private skid: SkidMarks | null = null;
  private items: Items | null = null;
  private spot: THREE.SpotLight | null = null;
  private raf = 0;
  private last = 0;
  private w = 1;
  private h = 1;
  private scale = 1;
  private frameAvg = 16;
  private frameN = 0;
  private time = 0;
  private lapStart = 0;
  private bestLap = 0;
  private lapN = 0;
  private phaseT = 0;
  private lastCount = 0;
  private camA = 0;
  private camY = 0;
  private camMode = 0;
  private fov = 62;
  private shake = 0;
  private wrongT = 0;
  private stuckT = 0;
  private driftT = 0;
  private draftT = 0;
  private hudT = 0;
  private emitT = 0;
  private lastPos = 6;
  private confetti = 0;
  /** pergeseran komposisi saat panel hasil tampil (fraksi layar) */
  shift = { x: 0, y: 0 };
  private cur = { x: 0, y: 0 };
  private disposed = false;

  constructor(private canvas: HTMLCanvasElement, private A: Assets, public settings: Settings, private ev: GameEvents) {
    this.quality = settings.quality === "auto" ? detectQuality() : settings.quality;
    const r = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: "high-performance", stencil: false });
    this.renderer = r;
    r.toneMapping = THREE.ACESFilmicToneMapping;
    r.shadowMap.enabled = this.quality !== "low";
    r.shadowMap.type = this.quality === "high" ? THREE.PCFSoftShadowMap : THREE.PCFShadowMap;
    this.hero = new CarModel(A, { hi: true, hero: true, theme: HERO, quality: this.quality, texSize: this.quality === "low" ? 1024 : 2048 });
    this.showroom = new Showroom(r, A, this.quality);
    this.showroom.scene.add(this.hero.root);
    this.smoke = new Particles(this.quality === "low" ? 140 : 320, false);
    this.sparks = new Particles(150, true);
    this.scene.add(this.smoke.points, this.sparks.points);
    this.applySettings(settings);
    this.input.onKey = (c) => this.key(c);
    this.resize();
    window.addEventListener("resize", this.resize);
    canvas.addEventListener("webglcontextlost", this.lost);
    document.addEventListener("visibilitychange", this.vis);
    this.raf = requestAnimationFrame(this.frame);
  }

  // ----------------------------------------------------------------- pengaturan
  applySettings(s: Settings) {
    this.settings = s;
    this.input.autoGas = s.autoGas;
    this.sound.soundOn = s.sound;
    this.sound.musicOn = s.music;
    this.sound.apply();
  }

  private vis = () => {
    if (document.hidden) {
      if (["race", "countdown", "intro"].includes(this.phase) && !this.paused) this.pause();
      this.sound.suspend(true);
    } else this.sound.suspend(false);
  };

  private lost = (e: Event) => {
    e.preventDefault();
    if (!this.disposed) this.ev.lost();
  };

  private resize = () => {
    const p = this.canvas.parentElement ?? document.body;
    this.w = Math.max(1, p.clientWidth);
    this.h = Math.max(1, p.clientHeight);
    // batas ketajaman dan anggaran piksel per kualitas, agar tablet beresolusi tinggi tetap lancar
    const [cap, budget] = { low: [1.3, 0.8e6], medium: [1.75, 2.1e6], high: [2, 4.4e6] }[this.quality];
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, cap, Math.sqrt(budget / (this.w * this.h))) * this.scale);
    this.renderer.setSize(this.w, this.h, false);
  };

  private key(c: string) {
    if (c === "KeyC") this.cycleCamera();
    if (c === "KeyR" && this.phase === "race" && !this.paused) this.recover();
    if ((c === "Escape" || c === "KeyP") && ["race", "countdown", "intro"].includes(this.phase) && !this.paused) this.pause();
    if (c === "Enter" || c === "Space") this.skipIntro();
  }

  cycleCamera() {
    this.camMode = (this.camMode + 1) % 3;
  }

  private setPhase(p: Phase) {
    this.phase = p;
    this.phaseT = 0;
    this.input.captureKeys = p !== "menu";
    this.ev.phase(p);
  }

  // ----------------------------------------------------------------- alur
  toMenu() {
    this.paused = false;
    this.sound.silence();
    this.sound.playMusic(false);
    this.scene.remove(this.hero.root);
    this.showroom.scene.add(this.hero.root);
    this.hero.root.position.set(0, 0, 0);
    this.hero.root.rotation.set(0, 0, 0);
    this.hero.body.rotation.set(0, 0, 0);
    if (this.spot) this.hero.body.remove(this.spot, this.spot.target);
    this.renderer.toneMappingExposure = 1;
    this.setPhase("menu");
  }

  async startLevel(id: number) {
    const def = LEVELS[id - 1];
    this.paused = false;
    this.sound.silence();
    this.sound.playMusic(false);
    this.setPhase("loading");
    await new Promise((r) => setTimeout(r, 60));
    if (this.disposed) return;
    if (!this.world || this.level.id !== id) {
      this.disposeRace();
      this.level = def;
      this.world = new World(this.renderer, this.scene, this.A, def, this.quality);
      const T = this.world.track;
      this.items = new Items(T);
      this.skid = new SkidMarks(def.kind === "snow" ? 0x4d5866 : 0x070708);
      this.scene.add(this.items.group, this.skid.mesh);
      await new Promise((r) => setTimeout(r, 16));
      if (!this.rivalModels.length)
        for (const p of RIVALS) {
          this.rivalModels.push(new CarModel(this.A, { hi: false, hero: false, theme: p.theme, quality: "low", texSize: this.quality === "low" ? 512 : 1024 }));
          await new Promise((r) => setTimeout(r, 0));
        }
      this.rivals = RIVALS.map((p, i) => new Rival(p, this.rivalModels[i], T, def.ai, def.grip, i));
      this.rivals.forEach((r) => this.scene.add(r.model.root));
      this.vehicle = new Vehicle(T, def.grip, { hit: (k, s) => this.onHit(k, s), lap: () => this.onLap() });
    }
    this.renderer.toneMappingExposure = def.exposure;
    this.showroom.scene.remove(this.hero.root);
    this.scene.add(this.hero.root);
    if (def.night > 0.2 && this.quality !== "low") {
      this.spot ??= new THREE.SpotLight(0xd4e8ff, 1, 85, 0.52, 0.75, 1.25);
      this.spot.intensity = 210 * def.night;
      this.spot.position.set(0, 0.9, 2.2);
      this.spot.target.position.set(0, -0.6, 22);
      this.hero.body.add(this.spot, this.spot.target);
    } else if (this.spot) this.hero.body.remove(this.spot, this.spot.target);
    this.reset();
    this.updateRaceVisuals(0.016);
    this.updateCamera(0.016, true);
    this.world.update(0.016, this.camera, this.hero.root.position, this.h);
    try {
      await this.renderer.compileAsync(this.scene, this.camera);
    } catch {
      /* kompilasi akan dilakukan saat render pertama */
    }
    if (this.disposed) return;
    this.last = 0;
    this.sound.playMusic(true);
    this.setPhase("intro");
  }

  restart() {
    void this.startLevel(this.level.id);
  }

  private reset() {
    const T = this.world!.track;
    const v = this.vehicle!;
    this.rivals.forEach((r, i) => r.place(-(6 + i * 7.5), i % 2 ? -3.4 : 3.4));
    const s = -(6 + 5 * 7.5);
    v.place(T.len + s, -3.4);
    v.progress = s;
    v.nitro = 45;
    v.boost = 0;
    v.nitroOn = false;
    this.items?.reset();
    this.time = this.lapStart = this.bestLap = this.lapN = 0;
    this.wrongT = this.stuckT = this.driftT = this.draftT = this.confetti = 0;
    this.lastCount = 0;
    this.lastPos = 6;
    this.camA = v.h;
    this.camY = v.y;
    this.input.reset();
  }

  pause() {
    if (this.paused || this.phase === "menu" || this.phase === "loading") return;
    this.paused = true;
    this.input.reset();
    this.sound.silence();
    this.ev.pause();
  }

  resume() {
    this.paused = false;
    this.last = 0;
  }

  recover() {
    const v = this.vehicle!;
    const pr = v.progress;
    v.place(v.s, clamp(v.d, -4, 4));
    v.progress = pr;
    this.camA = v.h;
    this.ev.toast("Kembali ke lintasan", "info");
  }

  // ----------------------------------------------------------------- kejadian
  private onHit(k: number, side: number) {
    if (this.phase === "menu") return;
    this.sound.hit(k);
    this.shake = Math.min(1, this.shake + k * 0.045);
    const v = this.vehicle!;
    const rx = -Math.cos(v.h) * side;
    const rz = Math.sin(v.h) * side;
    for (let i = 0; i < Math.min(26, 6 + k * 1.6); i++) {
      const f = (Math.random() - 0.5) * 4;
      this.sparks.emit(v.x + rx + Math.sin(v.h) * f, v.y + 0.35 + Math.random() * 0.5, v.z + rz + Math.cos(v.h) * f, v.vx * 0.5 - rx * Math.random() * 5 + (Math.random() - 0.5) * 5, 1.5 + Math.random() * 4, v.vz * 0.5 - rz * Math.random() * 5 + (Math.random() - 0.5) * 5, 0.35 + Math.random() * 0.4, 0.22, 0.05, 1, 0.62, 0.2, 1, 0.6, 11);
    }
    if (k > 6) navigator.vibrate?.(35);
  }

  private onLap() {
    if (this.phase !== "race") return;
    const v = this.vehicle!;
    const n = Math.floor(v.progress / this.world!.track.len);
    if (n <= this.lapN) return;
    if (n >= 1) {
      const t = this.time - this.lapStart;
      if (!this.bestLap || t < this.bestLap) this.bestLap = t;
      this.lapStart = this.time;
    }
    this.lapN = n;
    if (n >= this.level.laps) this.finish();
    else if (n > 0) {
      this.sound.lap();
      this.ev.toast(n === this.level.laps - 1 ? "Putaran terakhir!" : `Putaran ${n + 1}`, "good");
    }
  }

  private finish() {
    const T = this.world!.track;
    const goal = this.level.laps * T.len;
    const list: Standing[] = [{ name: "Kamu", time: this.time, me: true, color: "#f0b43c" }];
    for (const r of this.rivals) {
      const t = r.finish || this.time + Math.max(0.05, (goal - r.progress) / Math.max(24, this.level.ai.top * 0.72));
      list.push({ name: r.prof.name, time: t, me: false, color: r.prof.color });
    }
    list.sort((a, b) => a.time - b.time);
    const pos = list.findIndex((x) => x.me) + 1;
    this.sound.finish(pos <= 3);
    this.confetti = pos <= 3 ? 3.5 : 0;
    this.setPhase("finished");
    this.hud.pos = pos;
    this.ev.result({ level: this.level.id, pos, total: 6, time: this.time, bestLap: this.bestLap, standings: list });
  }

  // ----------------------------------------------------------------- simulasi
  /** @param rdt langkah AI; 0 berarti AI dilewati pada sub-langkah ini */
  private stepSim(dt: number, rdt: number) {
    const v = this.vehicle!;
    const T = this.world!.track;
    const go = this.phase === "race" || this.phase === "finished";
    if (go) this.time += dt;
    const c = this.phase === "race" ? this.input.read() : this.phase === "finished" ? v.auto(0.72) : IDLE;
    if (go) v.step(dt, c, this.settings.assist ? 1 : 0.25);
    if (rdt > 0) {
      const others = [v0(v), ...this.rivals];
      for (const r of this.rivals) {
        r.step(rdt, go, this.time, others, v.progress);
        if (!r.finish && r.progress >= this.level.laps * T.len) r.finish = this.time;
      }
    }
    if (!go) return;
    this.collide(v, dt);

    const it = this.items!.hit(dt, v);
    if (it && this.phase === "race") {
      if (it === "nitro") this.sound.pickup();
      else {
        this.sound.boost();
        this.shake = Math.min(1, this.shake + 0.2);
      }
    }
    if (this.phase !== "race") return;

    // arah salah & macet
    const away = Math.cos(wrapAngle(v.h - v.trackA));
    this.wrongT = away < -0.25 && v.speed > 5 ? this.wrongT + dt : 0;
    this.stuckT = v.speed < 1.6 && c.throttle > 0.5 ? this.stuckT + dt : 0;
    if (this.stuckT > 2.2) {
      this.stuckT = 0;
      this.recover();
    }
    if (v.drifting && Math.abs(v.slip) > 0.16) this.driftT += dt;
    else {
      if (this.driftT > 1.1) this.ev.toast(this.driftT > 2.2 ? "Drift luar biasa!" : "Drift mantap!", "good");
      this.driftT = 0;
    }
  }

  private collide(v: Vehicle, dt: number) {
    const T = this.world!.track;
    let draft = false;
    for (const r of this.rivals) {
      let ds = r.s - v.s;
      if (ds > T.len / 2) ds -= T.len;
      if (ds < -T.len / 2) ds += T.len;
      const dd = r.d - v.d;
      if (ds > 5 && ds < 17 && Math.abs(dd) < 1.7 && v.vf > 28) draft = true;
      if (Math.abs(ds) > 4.55 || Math.abs(dd) > 2.02) continue;
      const ox = 4.55 - Math.abs(ds);
      const oy = 2.02 - Math.abs(dd);
      const p = T.at(v.s);
      const side = Math.sign(dd) || 1;
      if (oy < ox * 0.75) {
        const k = oy * 0.5;
        v.x -= -p.tz * side * k;
        v.z -= p.tx * side * k;
        r.d += side * k;
        const lat = v.vx * -p.tz + v.vz * p.tx;
        const into = Math.max(0, lat * side);
        v.vx -= -p.tz * side * (into * 0.9 + 0.5);
        v.vz -= p.tx * side * (into * 0.9 + 0.5);
        r.bump(-0.4 * into * 0.2, side * (1 + into * 0.6));
        if (into > 1.6) this.onHit(into * 1.4, side);
      } else {
        const f = Math.sign(ds) || 1;
        const rel = (v.vf - r.v) * f;
        v.x -= p.tx * f * ox * 0.5;
        v.z -= p.tz * f * ox * 0.5;
        r.s = T.wrap(r.s + f * ox * 0.5);
        r.progress += f * ox * 0.5;
        if (rel > 0) {
          const dv = rel * 0.62 * f;
          v.vx -= Math.sin(v.h) * dv;
          v.vz -= Math.cos(v.h) * dv;
          r.bump(rel * 0.42 * f, side * 1.4);
          if (rel > 2) this.onHit(rel, side);
        }
      }
    }
    this.draftT = draft ? this.draftT + dt : Math.max(0, this.draftT - dt * 3);
    if (draft && this.draftT > 0.35 && this.phase === "race") {
      v.nitro = Math.min(100, v.nitro + 9 * dt);
      if (v.vf < 66) {
        v.vx += Math.sin(v.h) * 3.6 * dt;
        v.vz += Math.cos(v.h) * 3.6 * dt;
      }
    }
  }

  skipIntro() {
    if (this.phase === "intro") this.phaseT = Math.max(this.phaseT, 3.3);
  }

  // ----------------------------------------------------------------- visual
  private updateRaceVisuals(dt: number) {
    const v = this.vehicle!;
    const m = this.hero;
    const night = this.level.night;
    m.root.position.set(v.x, v.y, v.z);
    m.root.rotation.set(-Math.atan(v.slope), v.h, 0, "YXZ");
    m.body.rotation.set(v.pitch, 0, v.roll);
    m.body.position.y = v.offroad ? (Math.random() - 0.5) * 0.02 : 0;
    m.update(dt, v.vf, -v.steer * lerp(0.5, 0.2, clamp(v.speed / 50)), v.braking, v.nitroOn || v.boost > 0 ? 1 : 0, night);
    for (const r of this.rivals) r.animate(dt, night);

    // partikel dan jejak ban
    this.emitT += dt;
    const moving = v.speed > 3;
    const sl = Math.abs(v.slip);
    const slide = clamp((sl - 0.13) * 5) * (v.speed > 10 ? 1 : 0);
    const lock = v.braking && v.speed > 14 ? 0.5 : 0;
    const launch = this.phase === "race" && v.accel > 9 && v.speed < 16 ? 0.7 : 0;
    const k = v.offroad ? 0 : Math.max(slide, lock, launch);
    const fx = Math.sin(v.h);
    const fz = Math.cos(v.h);
    const rx = -fz;
    const rz = fx;
    const kind = this.level.kind;
    if (this.skid)
      for (let i = 0; i < 2; i++) {
        const s = i ? 1 : -1;
        this.skid.add(i, v.x - fx * 1.34 + rx * 0.86 * s, v.y + 0.022, v.z - fz * 1.34 + rz * 0.86 * s, rx, rz, moving ? (kind === "snow" ? Math.max(0.12, k * 0.5) : k * 0.62) : 0);
      }
    if (this.emitT > (this.quality === "low" ? 0.045 : 0.022)) {
      this.emitT = 0;
      const at = (s: number, back = 1.5): [number, number, number] => [v.x - fx * back + rx * 0.86 * s, v.y + 0.12, v.z - fz * back + rz * 0.86 * s];
      const R = () => Math.random() - 0.5;
      const N = lerp(1, 0.3, night);
      for (const s of [1, -1]) {
        const [a, b, c] = at(s);
        if (k > 0.12) this.smoke.emit(a + R() * 0.3, b + 0.1, c + R() * 0.3, v.vx * 0.74 + R() * 1.8, 0.6 + Math.random() * 1.1, v.vz * 0.74 + R() * 1.8, 0.6 + Math.random() * 0.6, 0.55, 3.1, 0.88 * N, 0.89 * N, 0.92 * N, 0.42 * k, 1.7, -0.5);
        if (v.offroad && moving) {
          const col = { school: [0.45, 0.38, 0.24], beach: [0.86, 0.72, 0.5], volcano: [0.62, 0.5, 0.4], city: [0.4, 0.4, 0.44], snow: [0.96, 0.98, 1] }[kind];
          this.smoke.emit(a + R() * 0.4, b, c + R() * 0.4, v.vx * 0.72 + R() * 3, 1.2 + Math.random() * 2, v.vz * 0.72 + R() * 3, 0.55 + Math.random() * 0.5, 0.45, 2.6, col[0], col[1], col[2], 0.5, 1.5, 1.5);
        } else if ((kind === "snow" || kind === "city" || kind === "volcano") && v.speed > 16) {
          const q = clamp((v.speed - 16) / 40);
          const col = kind === "snow" ? [0.95, 0.97, 1] : kind === "city" ? [0.42, 0.46, 0.58] : [0.72, 0.58, 0.48];
          this.smoke.emit(a + R() * 0.3, b, c + R() * 0.3, v.vx * 0.76 + R() * 2, 0.7 + Math.random(), v.vz * 0.76 + R() * 2, 0.4 + Math.random() * 0.35, 0.35, 2.2, col[0], col[1], col[2], 0.24 * q, 1.8, 0.6);
        }
      }
      if (this.confetti > 0) {
        const pal = [[0.94, 0.7, 0.2], [0.2, 0.6, 1], [0.95, 0.2, 0.2], [1, 1, 1], [0.25, 0.8, 0.45]];
        for (let i = 0; i < 4; i++) {
          const q = pal[Math.floor(Math.random() * 5)];
          this.smoke.emit(v.x + fx * 9 + R() * 16, v.y + 6 + Math.random() * 4, v.z + fz * 9 + R() * 16, v.vx * 0.7 + R() * 3, -0.5, v.vz * 0.7 + R() * 3, 2.2, 0.22, 0.22, q[0], q[1], q[2], 1, 0.2, 2.6);
        }
      }
    }
    this.confetti = Math.max(0, this.confetti - dt);
    const px = (this.h * this.renderer.getPixelRatio()) / (2 * Math.tan((this.camera.fov * Math.PI) / 360));
    this.smoke.update(dt, px);
    this.sparks.update(dt, px);
    this.items!.animate(dt);

    const g = gearbox(v.vf);
    const on = this.phase !== "menu" && this.phase !== "loading" && !this.paused;
    const inp = this.phase === "race" ? this.input.read() : IDLE;
    const rev = this.phase === "countdown" || this.phase === "intro" ? 0.22 + Math.abs(Math.sin(this.phaseT * 3.1)) * 0.3 : g.rpm;
    this.sound.drive(rev, Math.max(inp.throttle, v.nitroOn ? 1 : 0), v.speed, k * (kind === "snow" ? 0.35 : 1), v.nitroOn || v.boost > 0 ? 1 : 0, v.offroad ? clamp(v.speed / 24) : v.onCurb ? 0.35 : 0, on);
  }

  private updateCamera(dt: number, snap = false) {
    const v = this.vehicle!;
    const c = this.camera;
    const asp = this.w / this.h;
    c.aspect = asp;
    const q = clamp(v.speed / NITRO_TOP);
    const kick = v.nitroOn || v.boost > 0 ? 1 : 0;
    let baseFov = 58;
    if (asp < 1) baseFov = clamp((2 * Math.atan(Math.tan(0.5) / asp) * 180) / Math.PI, 58, 84);
    this.fov = damp(this.fov, baseFov + q * q * 11 + kick * 7, snap ? 100 : 4, dt);
    this.shake = damp(this.shake, 0, 5, dt);
    this.camA += wrapAngle(v.h - v.slip * 0.55 - this.camA) * (snap ? 1 : 1 - Math.exp(-6.2 * dt));
    this.camY = snap ? v.y : damp(this.camY, v.y, 12, dt);
    const P = new THREE.Vector3();
    const L = new THREE.Vector3();
    const wide = asp < 1 ? 1.15 : 1;
    const mode = this.phase === "finished" ? 0 : this.camMode;
    const sx = Math.sin(this.camA);
    const sz = Math.cos(this.camA);
    if (mode === 2) {
      const a = Math.sin(v.h);
      const b = Math.cos(v.h);
      P.set(v.x + a * 0.95, v.y + 1.12, v.z + b * 0.95);
      L.set(v.x + a * 14, v.y + 0.85 + v.slope * 13, v.z + b * 14);
    } else {
      const d = (mode === 1 ? 8.6 : 5.75) * wide + q * 1.15 + kick * 0.45;
      const hh = (mode === 1 ? 3.3 : 2.02) * (asp < 1 ? 1.18 : 1);
      P.set(v.x - sx * d, this.camY + hh - v.slope * d * 0.8, v.z - sz * d);
      L.set(v.x + sx * 5.5, this.camY + (mode === 1 ? 0.7 : 0.92) + v.slope * 4.5, v.z + sz * 5.5);
    }
    if (this.phase === "intro" || this.phase === "loading") {
      const t = smooth(0, 3.4, this.phaseT);
      const a = v.h + Math.PI * 0.86 * (1 - t) + Math.PI;
      const d = lerp(6.6, 5.75 * wide, t) * (asp < 1 ? lerp(1.35, 1, t) : 1);
      P.set(v.x + Math.sin(a) * d, v.y + lerp(0.95, 2.02 * (asp < 1 ? 1.18 : 1), t), v.z + Math.cos(a) * d);
      L.lerpVectors(new THREE.Vector3(v.x, v.y + 0.62, v.z), L, t * t);
    } else if (this.phase === "finished") {
      const a = this.camA + Math.PI + this.phaseT * 0.32;
      const d = lerp(6, 8.2, clamp(this.phaseT / 2)) * wide;
      P.set(v.x + Math.sin(a) * d, v.y + 1.75, v.z + Math.cos(a) * d);
      L.set(v.x, v.y + 0.7, v.z);
    }
    const sh = this.shake * 0.16 + q * q * 0.012 + kick * 0.012 + (v.offroad ? 0.02 * q : 0);
    P.x += (Math.random() - 0.5) * sh;
    P.y += (Math.random() - 0.5) * sh;
    P.z += (Math.random() - 0.5) * sh;
    c.position.copy(P);
    c.lookAt(L);
    c.fov = this.fov;
    const done = this.phase === "finished" && this.phaseT > 1.2;
    this.cur.x = snap ? 0 : damp(this.cur.x, done ? this.shift.x : 0, 3.5, dt);
    this.cur.y = snap ? 0 : damp(this.cur.y, done ? this.shift.y : 0, 3.5, dt);
    if (Math.abs(this.cur.x) + Math.abs(this.cur.y) > 0.002) c.setViewOffset(this.w, this.h, -this.cur.x * this.w, -this.cur.y * this.h, this.w, this.h);
    else if (c.view?.enabled) c.clearViewOffset();
    c.updateProjectionMatrix();
    this.hero.showBody(!(mode === 2 && this.phase === "race"));
    // sembunyikan lawan yang menutupi kamera
    for (const r of this.rivals) r.model.root.visible = Math.hypot(r.x - c.position.x, r.z - c.position.z) > (this.phase === "race" ? 3.9 : 2.8);
  }

  private updateHud() {
    const v = this.vehicle!;
    const H = this.hud;
    const g = gearbox(v.vf);
    H.speed = Math.round(v.speed * 4.1);
    H.gear = g.gear;
    H.rpm = damp(H.rpm, g.rpm, 14, 0.016);
    H.nitro = v.nitro;
    H.nitroOn = v.nitroOn;
    H.laps = this.level.laps;
    H.lap = clamp(this.lapN + 1, 1, this.level.laps);
    H.time = this.time;
    H.lapTime = this.time - this.lapStart;
    H.bestLap = this.bestLap;
    H.wrong = this.wrongT > 0.8;
    H.drift = v.drifting;
    const all = [{ name: "Kamu", color: "#f0b43c", me: true, p: v.progress, x: v.x, z: v.z, f: 0 }, ...this.rivals.map((r) => ({ name: r.prof.name, color: r.prof.color, me: false, p: r.progress, x: r.x, z: r.z, f: r.finish }))];
    H.dots = all.map(({ x, z, color, me }) => ({ x, z, color, me }));
    if (this.phase !== "finished") {
      all.sort((a, b) => (a.f && b.f ? a.f - b.f : b.p - a.p));
      H.order = all.map(({ name, color, me }) => ({ name, color, me }));
      H.pos = all.findIndex((x) => x.me) + 1;
      if (this.phase === "race" && this.time > 4 && H.pos < this.lastPos && H.pos === 1) this.ev.toast("Kamu memimpin!", "good");
      this.lastPos = H.pos;
    }
    H.total = all.length;
  }

  // ----------------------------------------------------------------- loop
  private frame = (now: number) => {
    if (this.disposed) return;
    this.raf = requestAnimationFrame(this.frame);
    const raw = this.last ? (now - this.last) / 1000 : 0.016;
    this.last = now;
    const dt = Math.min(0.1, Math.max(0.001, raw));
    this.adapt(raw * 1000);

    if (this.phase === "menu") {
      this.showroom.update(dt, this.w, this.h);
      this.hero.update(dt, 0, Math.sin(now * 0.0004) * 0.22 + 0.12, false, 0, 0);
      this.renderer.render(this.showroom.scene, this.showroom.camera);
      return;
    }
    if (this.phase === "loading" || !this.world) return;
    if (this.paused) return;
    this.phaseT += dt;
    if (this.phase === "intro" && this.phaseT > 3.4) this.setPhase("countdown");
    if (this.phase === "countdown") {
      const n = Math.floor(this.phaseT / 0.85);
      if (n + 1 !== this.lastCount && n < 4) {
        this.lastCount = n + 1;
        this.sound.beep(n === 3);
        this.ev.count(3 - n);
        if (n === 3) this.setPhase("race");
      }
    }
    // bagi waktu frame menjadi sub-langkah sama besar: gerak mulus di layar 60, 90, maupun 120 Hz
    const n = Math.max(1, Math.ceil(dt / 0.0095));
    for (let i = 0; i < n; i++) this.stepSim(dt / n, i === n - 1 ? dt : 0);
    this.updateRaceVisuals(dt);
    this.updateCamera(dt);
    this.hudT += dt;
    this.updateHud();
    const v = this.vehicle!;
    const f = this.tmp.set(v.x + Math.sin(v.h) * 16, v.y, v.z + Math.cos(v.h) * 16);
    this.world.update(dt, this.camera, f, this.h * this.renderer.getPixelRatio() * 0.5);
    this.renderer.render(this.scene, this.camera);
  };
  private tmp = new THREE.Vector3();

  /** Resolusi adaptif: menjaga kelancaran di HP dan tablet. */
  private adapt(ms: number) {
    if (ms > 400 || this.phase === "loading") return;
    this.frameAvg = lerp(this.frameAvg, ms, 0.06);
    if (++this.frameN < 70) return;
    this.frameN = 0;
    let s = this.scale;
    // langkah terakhir untuk perangkat lemah: matikan bayangan dinamis
    if (this.frameAvg > 36 && s <= 0.6 && this.world?.sun.castShadow) this.world.sun.castShadow = false;
    if (this.frameAvg > 25) s = Math.max(0.55, s * 0.86);
    else if (this.frameAvg < 17.6 && s < 1) s = Math.min(1, s * 1.05);
    if (Math.abs(s - this.scale) > 0.02) {
      this.scale = s;
      this.resize();
    }
  }

  private disposeRace() {
    this.world?.dispose();
    this.items?.dispose();
    this.skid?.dispose();
    this.world = null;
    this.items = null;
    this.skid = null;
    this.rivals.forEach((r) => r.model.root.removeFromParent());
  }

  dispose() {
    this.disposed = true;
    cancelAnimationFrame(this.raf);
    window.removeEventListener("resize", this.resize);
    this.canvas.removeEventListener("webglcontextlost", this.lost);
    document.removeEventListener("visibilitychange", this.vis);
    this.disposeRace();
    this.input.dispose();
    this.sound.dispose();
    this.smoke.dispose();
    this.sparks.dispose();
    this.renderer.dispose();
  }
}

/** Pandangan ringkas pemain untuk logika menghindar AI. */
function v0(v: Vehicle) {
  return { progress: v.progress, d: v.d, v: v.vf };
}
