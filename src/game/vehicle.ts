import { clamp, damp, lerp, wrapAngle } from "./util";
import type { Track } from "./track";

export interface Control {
  steer: number;
  throttle: number;
  brake: number;
  nitro: boolean;
  drift: boolean;
  /** true bila sumbernya analog (joystick / gamepad) */
  analog: boolean;
}

export const TOP = 60;
export const NITRO_TOP = 76;

export interface VehicleEvents {
  hit(strength: number, side: number): void;
  lap(): void;
}

/** Fisika arcade: kecepatan dipecah menjadi komponen maju dan samping. */
export class Vehicle {
  x = 0;
  y = 0;
  z = 0;
  h = 0;
  vx = 0;
  vz = 0;
  /** kecepatan maju dan samping (m/s) */
  vf = 0;
  vr = 0;
  yaw = 0;
  steer = 0;
  nitro = 45;
  nitroOn = false;
  drifting = false;
  slip = 0;
  offroad = false;
  onCurb = false;
  boost = 0;
  braking = false;
  accel = 0;
  // proyeksi ke lintasan
  i = -1;
  s = 0;
  d = 0;
  progress = 0;
  trackA = 0;
  slope = 0;
  // animasi bodi
  pitch = 0;
  roll = 0;
  private wallCool = 0;

  constructor(private track: Track, private grip: number, private ev: VehicleEvents) {}

  place(s: number, d: number) {
    const p = this.track.at(s, d);
    [this.x, this.y, this.z, this.h] = [p.x, p.y, p.z, p.a];
    this.vx = this.vz = this.vf = this.vr = this.yaw = this.steer = this.slip = 0;
    const q = this.track.project(p.x, p.z);
    this.i = q.i;
    this.s = q.s;
    this.d = q.d;
    this.trackA = q.a;
  }

  get speed() {
    return Math.hypot(this.vx, this.vz);
  }

  step(dt: number, c: Control, assist: number) {
    const T = this.track;
    const rate = c.analog ? 11 : Math.abs(c.steer) > 0.01 && c.steer * this.steer >= 0 ? 4.6 : 8.5;
    this.steer += clamp(c.steer - this.steer, -rate * dt, rate * dt);

    let fx = Math.sin(this.h);
    let fz = Math.cos(this.h);
    let vf = this.vx * fx + this.vz * fz;
    const v0 = vf;

    // permukaan
    const edge = Math.abs(this.d);
    this.onCurb = edge > T.half - 0.4 && edge < T.half + 1.2;
    this.offroad = edge > T.half + 1.5;
    const gripK = this.grip * (this.offroad ? 0.68 : 1);

    // nitro
    const wantNitro = c.nitro && this.nitro > 0 && c.brake < 0.3 && vf > 4;
    this.nitroOn = wantNitro && (this.nitroOn || this.nitro > 6);
    if (this.nitroOn) this.nitro = Math.max(0, this.nitro - 27 * dt);
    else this.nitro = Math.min(100, this.nitro + 2.4 * dt);
    this.boost = Math.max(0, this.boost - dt);

    // mesin dan rem
    const power = this.nitroOn || this.boost > 0;
    const top = power ? NITRO_TOP : TOP;
    const thr = this.nitroOn ? 1 : c.throttle;
    this.braking = false;
    if (thr > 0 && vf < top) {
      const A = power ? 27 : 16.5;
      vf += A * thr * Math.max(0.05, 1 - Math.pow(Math.max(0, vf) / top, 1.7)) * dt * (0.55 + 0.45 * Math.min(1, gripK));
    }
    if (c.brake > 0) {
      if (vf > 0.6) {
        this.braking = true;
        vf = Math.max(0, vf - 34 * c.brake * dt * (0.5 + 0.5 * gripK));
      } else if (thr < 0.1) vf = Math.max(-11, vf - 9 * c.brake * dt);
    }
    if (thr < 0.05 && c.brake < 0.05) vf -= Math.sign(vf) * Math.min(Math.abs(vf), (2.6 + Math.abs(vf) * 0.05) * dt);
    if (vf > top) vf = Math.max(top, vf - 9 * dt);
    if (this.offroad && vf > 25) vf -= (vf - 25) * 1.9 * dt;
    vf -= this.slope * 6.5 * dt * Math.sign(vf || 1);

    // belok
    const av = Math.abs(vf);
    this.drifting = c.drift && av > 13 && Math.abs(this.steer) > 0.12;
    const latG = 31 * gripK * (this.drifting ? 1.3 : 1);
    const maxYaw = Math.min(av / 7.2, latG / Math.max(av, 1), 2.1);
    let target = -this.steer * maxYaw * (vf < -0.3 ? -1 : 1);
    if (assist > 0 && av > 8) {
      // bantuan setir: menyelaraskan hidung mobil dengan arah lintasan
      const ahead = T.at(this.s + 4 + av * 0.24);
      const e = wrapAngle(ahead.a - this.h);
      if (Math.abs(e) < 1.4) target += clamp(e * 2.3, -0.6, 0.6) * assist * (1 - Math.min(1, Math.abs(this.steer) * 1.25));
    }
    this.yaw = damp(this.yaw, target, this.drifting ? 6.5 : 10, dt);
    this.h = wrapAngle(this.h + this.yaw * dt);

    // pecah ulang kecepatan pada arah baru
    this.vx += fx * (vf - v0);
    this.vz += fz * (vf - v0);
    fx = Math.sin(this.h);
    fz = Math.cos(this.h);
    const rx = -fz;
    const rz = fx;
    let nf = this.vx * fx + this.vz * fz;
    let nr = this.vx * rx + this.vz * rz;
    const G = (this.drifting ? 2.5 : 7.4) * (0.45 + 0.55 * gripK);
    const before = Math.hypot(nf, nr);
    const r1 = nr * Math.exp(-G * dt);
    const lost = Math.abs(nr) - Math.abs(r1);
    nr = r1;
    if (Math.abs(nf) > 1) nf = Math.sign(nf) * Math.max(0, Math.sqrt(Math.max(0, before * before - nr * nr)) - lost * (this.drifting ? 0.24 : 0.16));
    this.vf = nf;
    this.vr = nr;
    this.vx = fx * nf + rx * nr;
    this.vz = fz * nf + rz * nr;
    this.slip = av > 6 ? Math.atan2(nr, Math.max(4, Math.abs(nf))) : 0;
    if (this.drifting && Math.abs(this.slip) > 0.14) this.nitro = Math.min(100, this.nitro + 15 * dt);

    this.x += this.vx * dt;
    this.z += this.vz * dt;

    // proyeksi & dinding
    let p = T.project(this.x, this.z, this.i);
    const lim = T.wall - 1.08;
    if (Math.abs(p.d) > lim) {
      const sd = Math.sign(p.d);
      const Rx = -p.tz * sd;
      const Rz = p.tx * sd;
      const over = Math.abs(p.d) - lim;
      this.x -= Rx * over;
      this.z -= Rz * over;
      const vn = this.vx * Rx + this.vz * Rz;
      if (vn > 0) {
        this.vx -= Rx * vn * 1.32;
        this.vz -= Rz * vn * 1.32;
        const k = 1 - Math.min(0.42, vn * 0.022) - 0.35 * dt;
        this.vx *= k;
        this.vz *= k;
        const dirSign = Math.cos(wrapAngle(this.h - p.a)) >= 0 ? 0 : Math.PI;
        this.h = wrapAngle(this.h + wrapAngle(p.a + dirSign - this.h) * Math.min(1, 0.06 + vn * 0.012));
        if (vn > 1.6 && this.wallCool <= 0) {
          this.ev.hit(vn, sd);
          this.wallCool = 0.22;
        }
      }
      p = T.project(this.x, this.z, p.i);
    }
    this.wallCool -= dt;

    let ds = p.s - this.s;
    if (ds > T.len / 2) ds -= T.len;
    if (ds < -T.len / 2) ds += T.len;
    const lapBefore = Math.floor(this.progress / T.len);
    this.progress += ds;
    if (Math.floor(this.progress / T.len) > lapBefore && ds > 0) this.ev.lap();
    this.i = p.i;
    this.s = p.s;
    this.d = p.d;
    this.trackA = p.a;
    this.slope = p.slope * Math.cos(wrapAngle(this.h - p.a));
    const bump = this.offroad ? Math.sin(this.s * 1.9) * 0.035 * Math.min(1, av / 14) : this.onCurb ? Math.sin(this.s * 2.6) * 0.016 * Math.min(1, av / 14) : 0;
    this.y = p.y + (edge > T.half ? 0.03 : 0) + bump;

    // animasi bodi
    this.accel = damp(this.accel, clamp((nf - v0) / dt, -40, 30), 9, dt);
    this.pitch = damp(this.pitch, -this.accel * 0.00125, 8, dt);
    this.roll = damp(this.roll, clamp(this.yaw * av * 0.0021, -0.075, 0.075), 7, dt);
  }

  /** Kendali otomatis (setelah finis atau untuk pengujian). */
  auto(limit = 1): Control {
    const T = this.track;
    const v = Math.max(6, this.vf);
    const p = T.at(this.s + 7 + v * 0.42);
    let km = 0;
    for (let q = 0; q < v * 1.35 + 12; q += 6) {
      const k = Math.abs(T.at(this.s + q).k);
      const allowed = Math.sqrt((25 * this.grip) / Math.max(k, 0.0004));
      const reach = Math.sqrt(allowed * allowed + 2 * 22 * Math.max(0, q - 4));
      km = Math.max(km, 1 / reach);
    }
    const tv = Math.min(TOP * limit, 1 / Math.max(km, 1e-3));
    const lat = clamp(-p.k * 130, -1, 1) * (T.half - 3);
    const tx = p.x - -p.tz * lat * -1;
    const tz = p.z + p.tx * -lat * -1;
    const e = wrapAngle(Math.atan2(tx - this.x, tz - this.z) - this.h);
    return { steer: clamp(-e * 2.6, -1, 1), throttle: this.vf < tv ? 1 : 0, brake: this.vf > tv + 2 ? 0.8 : 0, nitro: false, drift: false, analog: true };
  }
}

/** Interpolasi gigi & rpm palsu untuk suara dan panel. */
export function gearbox(v: number) {
  const marks = [0, 11, 21, 32, 43, 54, 80];
  const a = Math.max(0, v);
  let g = 1;
  while (g < 6 && a > marks[g]) g++;
  const lo = marks[g - 1] * 0.72;
  const t = clamp((a - lo) / (marks[g] - lo));
  return { gear: v < -0.5 ? -1 : g, rpm: lerp(0.2, 1, t) };
}
