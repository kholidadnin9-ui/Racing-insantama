import { clamp, lerp } from "./util";
import type { LevelDef } from "./levels";

/**
 * Lintasan tertutup yang disampel merata. Untuk arah maju t = (tx, tz),
 * sisi kanan adalah R = (-tz, tx). Offset lateral d > 0 berarti ke kanan.
 */
export class Track {
  n: number;
  len: number;
  step: number;
  half: number;
  wall: number;
  x: Float32Array;
  y: Float32Array;
  z: Float32Array;
  tx: Float32Array;
  tz: Float32Array;
  /** sudut arah */
  a: Float32Array;
  /** kelengkungan bertanda (positif = belok kiri) */
  k: Float32Array;
  slope: Float32Array;

  constructor(def: Pick<LevelDef, "points" | "half" | "wall">, spacing = 2.5) {
    this.half = def.half;
    this.wall = def.wall;
    const P = def.points;
    const m = P.length;
    const raw: number[][] = [];
    const sub = 60;
    for (let i = 0; i < m; i++) {
      const p0 = P[(i + m - 1) % m];
      const p1 = P[i];
      const p2 = P[(i + 1) % m];
      const p3 = P[(i + 2) % m];
      const dist = (a: number[], b: number[]) => Math.max(1e-3, Math.sqrt(Math.hypot(a[0] - b[0], a[1] - b[1])));
      const t0 = 0;
      const t1 = t0 + dist(p0, p1);
      const t2 = t1 + dist(p1, p2);
      const t3 = t2 + dist(p2, p3);
      for (let j = 0; j < sub; j++) {
        const t = lerp(t1, t2, j / sub);
        const q = [0, 1, 2].map((c) => {
          const A1 = ((t1 - t) / (t1 - t0)) * p0[c] + ((t - t0) / (t1 - t0)) * p1[c];
          const A2 = ((t2 - t) / (t2 - t1)) * p1[c] + ((t - t1) / (t2 - t1)) * p2[c];
          const A3 = ((t3 - t) / (t3 - t2)) * p2[c] + ((t - t2) / (t3 - t2)) * p3[c];
          const B1 = ((t2 - t) / (t2 - t0)) * A1 + ((t - t0) / (t2 - t0)) * A2;
          const B2 = ((t3 - t) / (t3 - t1)) * A2 + ((t - t1) / (t3 - t1)) * A3;
          return ((t2 - t) / (t2 - t1)) * B1 + ((t - t1) / (t2 - t1)) * B2;
        });
        raw.push(q);
      }
    }
    const R = raw.length;
    const cum = [0];
    for (let i = 1; i <= R; i++) {
      const a = raw[i - 1];
      const b = raw[i % R];
      cum.push(cum[i - 1] + Math.hypot(b[0] - a[0], b[1] - a[1]));
    }
    this.len = cum[R];
    this.n = Math.round(this.len / spacing);
    this.step = this.len / this.n;
    const n = this.n;
    const F = () => new Float32Array(n);
    [this.x, this.y, this.z, this.tx, this.tz, this.a, this.k, this.slope] = [F(), F(), F(), F(), F(), F(), F(), F()];
    // sampel 0 diletakkan di garis start (titik kontrol ke-1)
    const s0 = cum[sub];
    let j = 0;
    for (let i = 0; i < n; i++) {
      let s = (s0 + i * this.step) % this.len;
      if (i === 0 || s < cum[j]) j = 0;
      while (cum[j + 1] <= s) j++;
      const f = (s - cum[j]) / (cum[j + 1] - cum[j]);
      const a = raw[j % R];
      const b = raw[(j + 1) % R];
      this.x[i] = lerp(a[0], b[0], f);
      this.z[i] = lerp(a[1], b[1], f);
      this.y[i] = lerp(a[2], b[2], f);
    }
    // haluskan posisi sedikit agar kelengkungan kontinu
    for (let it = 0; it < 6; it++)
      for (const v of [this.x, this.y, this.z]) {
        const c = v.slice();
        for (let i = 0; i < n; i++) v[i] = c[i] * 0.5 + (c[(i + n - 1) % n] + c[(i + 1) % n]) * 0.25;
      }
    for (let i = 0; i < n; i++) {
      const p = (i + n - 1) % n;
      const q = (i + 1) % n;
      const dx = this.x[q] - this.x[p];
      const dz = this.z[q] - this.z[p];
      const l = Math.hypot(dx, dz);
      this.tx[i] = dx / l;
      this.tz[i] = dz / l;
      this.a[i] = Math.atan2(dx, dz);
      this.slope[i] = (this.y[q] - this.y[p]) / l;
    }
    for (let i = 0; i < n; i++) {
      let d = this.a[(i + 1) % n] - this.a[(i + n - 1) % n];
      if (d > Math.PI) d -= Math.PI * 2;
      if (d < -Math.PI) d += Math.PI * 2;
      this.k[i] = d / (2 * this.step);
    }
    const kc = this.k.slice();
    for (let i = 0; i < n; i++) {
      let s = 0;
      for (let q = -3; q <= 3; q++) s += kc[(i + q + n) % n];
      this.k[i] = s / 7;
    }
  }

  wrap(s: number) {
    return ((s % this.len) + this.len) % this.len;
  }

  /** Posisi terinterpolasi pada jarak s dan offset lateral d. */
  at(s: number, d = 0) {
    const f = this.wrap(s) / this.step;
    const i = Math.floor(f) % this.n;
    const q = (i + 1) % this.n;
    const t = f - Math.floor(f);
    let tx = lerp(this.tx[i], this.tx[q], t);
    let tz = lerp(this.tz[i], this.tz[q], t);
    const l = Math.hypot(tx, tz);
    tx /= l;
    tz /= l;
    return {
      x: lerp(this.x[i], this.x[q], t) - tz * d,
      y: lerp(this.y[i], this.y[q], t),
      z: lerp(this.z[i], this.z[q], t) + tx * d,
      tx,
      tz,
      a: Math.atan2(tx, tz),
      k: lerp(this.k[i], this.k[q], t),
      slope: lerp(this.slope[i], this.slope[q], t),
      i,
    };
  }

  /** Proyeksi titik ke lintasan; hint mempercepat pencarian. */
  project(x: number, z: number, hint = -1) {
    let best = 1e12;
    let bi = 0;
    const n = this.n;
    const test = (i: number) => {
      const dx = x - this.x[i];
      const dz = z - this.z[i];
      const d = dx * dx + dz * dz;
      if (d < best) {
        best = d;
        bi = i;
      }
    };
    if (hint < 0) for (let i = 0; i < n; i++) test(i);
    else for (let q = -12; q <= 12; q++) test((hint + q + n) % n);
    const dx = x - this.x[bi];
    const dz = z - this.z[bi];
    const along = clamp(dx * this.tx[bi] + dz * this.tz[bi], -this.step, this.step);
    const s = this.wrap(bi * this.step + along);
    const p = this.at(s);
    const d = (x - p.x) * -p.tz + (z - p.z) * p.tx;
    return { i: bi, s, d, y: p.y, a: p.a, k: p.k, slope: p.slope, tx: p.tx, tz: p.tz };
  }

  distanceTo(x: number, z: number, stride = 2) {
    let best = 1e12;
    for (let i = 0; i < this.n; i += stride) {
      const dx = x - this.x[i];
      const dz = z - this.z[i];
      const d = dx * dx + dz * dz;
      if (d < best) best = d;
    }
    return Math.sqrt(best);
  }

  bounds() {
    let [a, b, c, d] = [1e9, -1e9, 1e9, -1e9];
    for (let i = 0; i < this.n; i++) {
      a = Math.min(a, this.x[i]);
      b = Math.max(b, this.x[i]);
      c = Math.min(c, this.z[i]);
      d = Math.max(d, this.z[i]);
    }
    return { x0: a, x1: b, z0: c, z1: d };
  }

  /** Path SVG (sumbu x dibalik agar sesuai tampilan dari atas). */
  svg(size = 100, pad = 8) {
    const b = this.bounds();
    const w = b.x1 - b.x0;
    const h = b.z1 - b.z0;
    const k = (size - pad * 2) / Math.max(w, h);
    const ox = pad + (size - pad * 2 - w * k) / 2;
    const oy = pad + (size - pad * 2 - h * k) / 2;
    const map = (x: number, z: number): [number, number] => [ox + (b.x1 - x) * k, oy + (b.z1 - z) * k];
    let p = "";
    for (let i = 0; i < this.n; i += 3) {
      const [a, c] = map(this.x[i], this.z[i]);
      p += `${i ? "L" : "M"}${a.toFixed(1)} ${c.toFixed(1)}`;
    }
    return { path: p + "Z", map };
  }
}
