import { clamp, damp, wrapAngle } from "./util";
import type { Track } from "./track";
import type { LevelDef } from "./levels";
import type { Theme } from "./car/livery";
import type { CarModel } from "./car/model";

export interface RivalProfile { name: string; color: string; theme: Theme; pace: number }

const T = (base: string, pb: number, accent: string, pa: number, text: string, plate: string, metal = 0.35): Theme => ({
  base, partBase: pb, accent, partAccent: pa, accentMetal: metal, text, plate,
});

export const RIVALS: RivalProfile[] = [
  { name: "Bima", color: "#ff4a3d", pace: 1.0, theme: T("#a80f16", 0xa80f16, "#f3f3ee", 0xf3f3ee, "BIMA", "B 21 MA") },
  { name: "Ayu", color: "#ffffff", pace: 0.985, theme: T("#dfe4ea", 0xdfe4ea, "#e0368c", 0xe0368c, "AYU", "L 4 YU") },
  { name: "Rangga", color: "#4d9bff", pace: 0.97, theme: T("#0b3f9c", 0x0b3f9c, "#ffd12e", 0xffd12e, "RANGGA", "D 7 RGA") },
  { name: "Sari", color: "#43d684", pace: 0.955, theme: T("#0b6a3b", 0x0b6a3b, "#e8f5d2", 0xe8f5d2, "SARI", "AB 5 RI") },
  { name: "Dimas", color: "#ff9a3a", pace: 0.94, theme: T("#dd5f0c", 0xdd5f0c, "#141416", 0x141416, "DIMAS", "N 1 DMS") },
];

/** Pembalap lawan bergerak pada koordinat lintasan (s, d) sehingga stabil dan ringan. */
export class Rival {
  s = 0;
  d = 0;
  v = 0;
  progress = 0;
  finish = 0;
  braking = false;
  private lane: number;
  private vd = 0;
  private head = 0;
  private steer = 0;
  private bumpV = 0;
  private wobble: number;
  roll = 0;

  constructor(public prof: RivalProfile, public model: CarModel, private track: Track, private ai: LevelDef["ai"], private grip: number, idx: number) {
    this.lane = [-0.5, 0.45, -0.1, 0.7, -0.75][idx % 5];
    this.wobble = idx * 1.7;
  }

  place(s: number, d: number) {
    this.s = this.track.wrap(s);
    this.d = d;
    this.v = this.vd = this.bumpV = 0;
    this.progress = s;
    this.finish = 0;
    this.head = 0;
    this.sync(0, 0);
  }

  bump(dv: number, side: number) {
    this.v = Math.max(4, this.v + dv);
    this.bumpV = clamp(this.bumpV + side, -7, 7);
  }

  step(dt: number, go: boolean, t: number, others: { progress: number; d: number; v: number }[], playerProgress: number) {
    const T = this.track;
    const { ai } = this;
    let target = 0;
    if (go) {
      const lat = ai.lat * this.grip * (0.96 + this.prof.pace * 0.06);
      target = ai.top * this.prof.pace;
      for (let q = 0; q < this.v * 1.3 + 14; q += 7) {
        const k = Math.abs(T.at(this.s + q).k);
        const c = Math.sqrt(lat / Math.max(k, 0.0004));
        target = Math.min(target, Math.sqrt(c * c + 2 * 17 * Math.max(0, q - 3)));
      }
      // penyeimbang jarak agar balapan tetap seru
      const gap = this.progress - playerProgress;
      const rb = clamp(-gap / 160, -1, 1);
      target *= 1 + rb * ai.rubber * (rb < 0 ? 1.15 : 0.75);
      target *= 0.985 + Math.sin(t * 0.37 + this.wobble * 2.1) * 0.02;
    }

    const k = T.at(this.s + 14 + this.v * 0.35).k;
    let want = clamp(this.lane * 3.6 + clamp(-k * 95, -1, 1) * (T.half * 0.42), -T.half + 1.6, T.half - 1.6);
    for (const o of others) {
      if ((o as unknown) === this) continue;
      const ds = o.progress - this.progress;
      const dd = o.d - this.d;
      if (ds > -5.2 && ds < 9 + Math.max(0, this.v - o.v) * 1.3 && Math.abs(dd) < 2.7) {
        const side = dd > 0 || (Math.abs(dd) < 0.05 && this.lane < 0) ? -1 : 1;
        let q = o.d + side * 3;
        if (Math.abs(q) > T.half - 1) q = o.d - side * 3;
        want = q;
        if (ds > 0 && ds < 7.5 && Math.abs(dd) < 1.9) target = Math.min(target, Math.max(6, o.v - 0.6));
      }
    }
    want = clamp(want, -T.half + 1.1, T.half - 1.1);

    this.braking = target < this.v - 1.5;
    const a = target > this.v ? ai.accel * (1 - Math.pow(this.v / (ai.top * 1.15), 2) * 0.7) : -24;
    this.v = a > 0 ? Math.min(target, this.v + a * dt) : Math.max(target, this.v + a * dt);
    const vdT = clamp((want - this.d) * 1.5, -1, 1) * Math.min(4.6, this.v * 0.17);
    this.vd = damp(this.vd, vdT, 4.5, dt);
    this.bumpV = damp(this.bumpV, 0, 4, dt);
    this.d = clamp(this.d + (this.vd + this.bumpV) * dt, -T.wall + 1.2, T.wall - 1.2);
    // jarak nyata di tikungan sisi dalam / luar
    const k0 = T.at(this.s).k;
    const ds = (this.v * dt) / Math.max(0.6, 1 + k0 * this.d);
    this.s = T.wrap(this.s + ds);
    this.progress += ds;
    this.sync(dt, k0);
  }

  private sync(dt: number, k: number) {
    const p = this.track.at(this.s, this.d);
    const m = this.model;
    const off = this.v > 2 ? -Math.atan2(this.vd + this.bumpV * 0.4, this.v) : 0;
    this.head = dt ? damp(this.head, off, 8, dt) : off;
    m.root.position.set(p.x, p.y + (Math.abs(this.d) > this.track.half ? 0.03 : 0), p.z);
    m.root.rotation.set(-Math.atan(p.slope), wrapAngle(p.a + this.head), 0, "YXZ");
    this.steer = clamp(k * 2.9 - (this.vd / Math.max(8, this.v)) * 1.4, -0.45, 0.45);
    this.roll = damp(this.roll, clamp(k * this.v * this.v * 0.0021, -0.06, 0.06), 5, dt || 0.001);
    m.body.rotation.z = this.roll;
  }

  animate(dt: number, night: number) {
    this.model.update(dt, this.v, this.steer, this.braking, 0, night);
  }

  get x() {
    return this.model.root.position.x;
  }
  get z() {
    return this.model.root.position.z;
  }
}
