import * as THREE from "three";
import { mergeGeometries, toCreasedNormals } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { clamp, lerp, mono, smooth } from "../util";

/**
 * Geometri supercar prosedural. Sumbu: +z depan, +y atas, +x kiri mobil. Satuan meter.
 * Bodi utama dan kabin adalah "loft" dari profil penampang; sisanya panel-panel tambahan.
 */
export type P2 = [number, number];
export type P3 = [number, number, number];

export const WHEEL = { zf: 1.4, zr: -1.34, rf: 0.355, rr: 0.372, af: 0.406, ar: 0.428, xf: 0.845, xr: 0.852, wf: 0.27, wr: 0.33 };

// ---------------------------------------------------------------- material parts
export interface PMat { id: number; c: number; m: number; r: number; e: number }
const pm = (id: number, c: number, m: number, r: number, e = 0): PMat => ({ id, c, m, r, e });
export const MAT = {
  black: pm(0, 0x18171a, 0.35, 0.34),
  satin: pm(1, 0x0c0c0e, 0.25, 0.5),
  carbon: pm(2, 0x17171a, 0.45, 0.4),
  dark: pm(3, 0x030303, 0, 0.9),
  gold: pm(4, 0xf5ae2e, 0.78, 0.24),
  silver: pm(5, 0xb4bac4, 1, 0.26),
  gun: pm(6, 0x646a74, 1, 0.3),
  rubber: pm(7, 0x0e0e0f, 0, 0.88),
  led: pm(8, 0x0a74ff, 0, 1, 1.55),
  lens: pm(9, 0x58b4ff, 0, 0.5, 1.9),
  tail: pm(10, 0xff1408, 0, 0.3, -1),
  leather: pm(11, 0x131214, 0, 0.6),
  seat: pm(12, 0x2a2527, 0, 0.55),
  heat: pm(13, 0x3a2c28, 0.9, 0.35),
};

// ---------------------------------------------------------------- deformasi hidung / ekor
export function warpZ(x: number, z: number) {
  const k = (x / 0.95) * (x / 0.95);
  return z - smooth(0.9, 2.35, z) * 0.34 * k + smooth(-1.5, -2.3, z) * 0.13 * k;
}
export function unwarpZ(x: number, z: number) {
  let q = z;
  for (let i = 0; i < 12; i++) q = z + (q - warpZ(x, q));
  return q;
}

// ---------------------------------------------------------------- stasiun bodi
//  z, xb,yb, xs,ys, xm,ym, xf,yf, xh,yh, yc
const BODY: number[][] = [
  [2.425, 0.7, 0.185, 0.83, 0.245, 0.895, 0.385, 0.86, 0.482, 0.53, 0.482, 0.478],
  [2.385, 0.72, 0.17, 0.86, 0.235, 0.925, 0.395, 0.895, 0.512, 0.55, 0.512, 0.507],
  [2.15, 0.74, 0.145, 0.9, 0.215, 0.962, 0.42, 0.922, 0.585, 0.58, 0.572, 0.556],
  [1.85, 0.76, 0.14, 0.93, 0.205, 0.988, 0.46, 0.925, 0.705, 0.615, 0.66, 0.625],
  [1.55, 0.78, 0.14, 0.95, 0.2, 1.0, 0.5, 0.905, 0.812, 0.63, 0.752, 0.69],
  [1.3, 0.78, 0.14, 0.95, 0.2, 1.0, 0.53, 0.895, 0.842, 0.63, 0.786, 0.734],
  [1.0, 0.78, 0.135, 0.94, 0.19, 0.98, 0.54, 0.88, 0.828, 0.64, 0.8, 0.775],
  [0.7, 0.78, 0.13, 0.93, 0.18, 0.95, 0.54, 0.865, 0.8, 0.65, 0.8, 0.806],
  [0.3, 0.78, 0.13, 0.92, 0.17, 0.925, 0.55, 0.855, 0.8, 0.65, 0.82, 0.835],
  [-0.2, 0.78, 0.13, 0.93, 0.17, 0.93, 0.56, 0.86, 0.825, 0.65, 0.85, 0.857],
  [-0.55, 0.78, 0.13, 0.95, 0.175, 0.955, 0.58, 0.885, 0.865, 0.65, 0.875, 0.872],
  [-0.85, 0.78, 0.135, 0.965, 0.185, 1.01, 0.6, 0.905, 0.915, 0.645, 0.895, 0.885],
  [-1.34, 0.78, 0.14, 0.975, 0.2, 1.035, 0.62, 0.905, 0.96, 0.63, 0.92, 0.9],
  [-1.7, 0.78, 0.16, 0.965, 0.22, 1.022, 0.64, 0.905, 0.96, 0.63, 0.935, 0.92],
  [-2.05, 0.76, 0.2, 0.94, 0.28, 0.99, 0.66, 0.895, 0.945, 0.63, 0.945, 0.937],
  [-2.27, 0.74, 0.26, 0.9, 0.35, 0.955, 0.68, 0.885, 0.925, 0.63, 0.947, 0.945],
  [-2.32, 0.72, 0.275, 0.875, 0.37, 0.925, 0.68, 0.86, 0.895, 0.62, 0.917, 0.917],
];
const BODY_R = [0, 0.03, 0.05, 0.055, 0.07, 0.11, 0];

//  z, xB,yB, xM,yM, xT,yT, yC   (kabin)
const CABIN: number[][] = [
  [1.06, 0.735, 0.765, 0.725, 0.785, 0.7, 0.8, 0.812],
  [0.8, 0.765, 0.775, 0.74, 0.845, 0.665, 0.905, 0.925],
  [0.5, 0.785, 0.785, 0.735, 0.905, 0.625, 1.005, 1.03],
  [0.14, 0.8, 0.8, 0.73, 0.955, 0.58, 1.09, 1.118],
  [-0.1, 0.805, 0.805, 0.725, 0.975, 0.56, 1.125, 1.155],
  [-0.42, 0.805, 0.825, 0.715, 0.985, 0.545, 1.13, 1.165],
  [-0.72, 0.8, 0.855, 0.705, 0.985, 0.535, 1.108, 1.148],
  [-1.02, 0.785, 0.885, 0.69, 0.98, 0.52, 1.06, 1.1],
  [-1.36, 0.765, 0.915, 0.67, 0.965, 0.505, 1.0, 1.035],
  [-1.7, 0.745, 0.925, 0.655, 0.945, 0.495, 0.96, 0.98],
  [-1.98, 0.73, 0.925, 0.64, 0.94, 0.49, 0.945, 0.948],
];
const CABIN_R = [0, 0.05, 0.085, 0];

function columns(tab: number[][]) {
  const rows = [...tab].reverse();
  const zs = rows.map((r) => r[0]);
  return tab[0].slice(1).map((_, i) => mono(zs, rows.map((r) => r[i + 1])));
}
const BC = columns(BODY);
const CC = columns(CABIN);

const bodyCtl = (z: number): P2[] => {
  const v = BC.map((f) => f(z));
  return [[0, v[1]], [v[0], v[1]], [v[2], v[3]], [v[4], v[5]], [v[6], v[7]], [v[8], v[9]], [0, v[10]]];
};
const cabinCtl = (z: number): P2[] => {
  const v = CC.map((f) => f(z));
  return [[v[0], v[1]], [v[2], v[3]], [v[4], v[5]], [0, v[6]]];
};

/** Poligon dengan sudut dibulatkan; jumlah titik selalu sama untuk semua z. */
function rounded(P: P2[], R: number[], seg: number, subs: number[]): P2[] {
  const out: P2[] = [P[0]];
  let prev = P[0];
  const straight = (to: P2, n: number) => {
    for (let s = 1; s <= n; s++) out.push([lerp(prev[0], to[0], s / n), lerp(prev[1], to[1], s / n)]);
    prev = to;
  };
  for (let i = 1; i < P.length - 1; i++) {
    const [a, b, c] = [P[i - 1], P[i], P[i + 1]];
    const la = Math.hypot(a[0] - b[0], a[1] - b[1]) || 1e-6;
    const lc = Math.hypot(c[0] - b[0], c[1] - b[1]) || 1e-6;
    const r = Math.min(R[i], la * 0.45, lc * 0.45);
    const p1: P2 = [b[0] + ((a[0] - b[0]) / la) * r, b[1] + ((a[1] - b[1]) / la) * r];
    const p2: P2 = [b[0] + ((c[0] - b[0]) / lc) * r, b[1] + ((c[1] - b[1]) / lc) * r];
    straight(p1, subs[i - 1]);
    for (let s = 1; s <= seg; s++) {
      const t = s / seg;
      const u = 1 - t;
      out.push([u * u * p1[0] + 2 * u * t * b[0] + t * t * p2[0], u * u * p1[1] + 2 * u * t * b[1] + t * t * p2[1]]);
    }
    prev = p2;
  }
  straight(P[P.length - 1], subs[P.length - 2]);
  return out;
}

const cabinSweep = (x: number, z: number) => z - 0.38 * (x / 0.72) * (x / 0.72) * smooth(0, 1, z);

// ---------------------------------------------------------------- pencarian permukaan
function yOnTop(pr: P2[], x: number) {
  const ax = Math.abs(x);
  for (let i = pr.length - 1; i > 0; i--) {
    const [a, b] = [pr[i], pr[i - 1]];
    if (ax >= a[0] && ax <= b[0] + 1e-6) return lerp(a[1], b[1], clamp((ax - a[0]) / Math.max(1e-6, b[0] - a[0])));
  }
  return pr[pr.length - 1][1];
}
export function topY(x: number, z: number) {
  return yOnTop(rounded(bodyCtl(unwarpZ(x, z)), BODY_R, 4, [1, 1, 1, 1, 1, 1]).slice(-12), x);
}
export function cabinY(x: number, z: number) {
  let q = z;
  for (let i = 0; i < 10; i++) q = z + (q - cabinSweep(x, q));
  return yOnTop(rounded(cabinCtl(q), CABIN_R, 4, [1, 1, 1]).slice(-6), x);
}
export function sideX(y: number, z: number) {
  let zz = z;
  let x = 0.95;
  for (let it = 0; it < 4; it++) {
    zz = unwarpZ(x, z);
    const pr = rounded(bodyCtl(zz), BODY_R, 4, [1, 1, 1, 1, 1, 1]);
    let best = -1;
    for (let i = 5; i < pr.length - 6; i++) {
      const [a, b] = [pr[i], pr[i + 1]];
      if (y >= a[1] && y <= b[1]) best = Math.max(best, lerp(a[0], b[0], (y - a[1]) / Math.max(1e-6, b[1] - a[1])));
    }
    x = best > 0 ? best : y < pr[5][1] ? pr[5][0] : pr[18][0];
  }
  return x;
}

// ---------------------------------------------------------------- pembuat bentuk dasar
export function loft(secs: P3[][], capA = true, capB = true) {
  const v: number[] = [];
  const tri = (a: P3, b: P3, c: P3) => v.push(...a, ...b, ...c);
  const n = secs[0].length;
  for (let i = 0; i < secs.length - 1; i++)
    for (let j = 0; j < n; j++) {
      const k = (j + 1) % n;
      tri(secs[i][j], secs[i + 1][j], secs[i][k]);
      tri(secs[i][k], secs[i + 1][j], secs[i + 1][k]);
    }
  const cap = (s: P3[], flip: boolean) => {
    const c: P3 = [0, 0, 0];
    s.forEach((p) => p.forEach((q, i) => (c[i] += q / s.length)));
    for (let j = 0; j < n; j++) (flip ? tri(c, s[j], s[(j + 1) % n]) : tri(c, s[(j + 1) % n], s[j]));
  };
  if (capA) cap(secs[0], true);
  if (capB) cap(secs[secs.length - 1], false);
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(v, 3));
  return g;
}

type Num = number | ((t: number) => number);
const ev = (f: Num, t: number) => (typeof f === "number" ? f : f(t));

/** Batang berpenampang persegi bersudut tumpul sepanjang lintasan. */
export function bar(path: P3[], w: Num, h: Num, up: P3, ch = 0.3) {
  const pts = path.map((p) => new THREE.Vector3(...p));
  const U = new THREE.Vector3(...up);
  const L = [0];
  for (let i = 1; i < pts.length; i++) L.push(L[i - 1] + pts[i].distanceTo(pts[i - 1]));
  const secs = pts.map((p, i) => {
    const d0 = i > 0 ? p.clone().sub(pts[i - 1]).normalize() : null;
    const d1 = i < pts.length - 1 ? pts[i + 1].clone().sub(p).normalize() : null;
    const t = (d0 ?? d1)!.clone().add((d1 ?? d0)!).normalize();
    const side = t.clone().cross(U).normalize();
    const upv = side.clone().cross(t).normalize();
    const mit = 1 / Math.max(0.5, t.dot((d1 ?? d0)!));
    const u = L[i] / L[L.length - 1];
    const a = ev(w, u) * 0.5 * mit;
    const b = ev(h, u) * 0.5;
    const c = Math.min(a, b) * ch * 2;
    const oct: P2[] = [[a, -b + c], [a, b - c], [a - c, b], [-a + c, b], [-a, b - c], [-a, -b + c], [-a + c, -b], [a - c, -b]];
    return oct.map(([q, r]) => [p.x + side.x * q + upv.x * r, p.y + side.y * q + upv.y * r, p.z + side.z * q + upv.z * r] as P3);
  });
  return loft(secs);
}

/** Bagi lintasan agar mengikuti lengkungan bodi. */
export function dense(path: P3[], step = 0.08): P3[] {
  const out: P3[] = [path[0]];
  for (let i = 1; i < path.length; i++) {
    const [a, b] = [path[i - 1], path[i]];
    const n = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]) / step));
    for (let s = 1; s <= n; s++) out.push([lerp(a[0], b[0], s / n), lerp(a[1], b[1], s / n), lerp(a[2], b[2], s / n)]);
  }
  return out;
}

/** Pelat dari poligon 2D. axis 'x' → poligon (z,y); axis 'z' → poligon (x,y); axis 'y' → poligon (x,z). */
export function plate(poly: P2[], axis: "x" | "y" | "z", a: number, b: number, bev = 0.006) {
  const place = (p: P2, d: number): P3 => (axis === "x" ? [d, p[1], p[0]] : axis === "z" ? [p[0], p[1], d] : [p[0], d, p[1]]);
  const cx = poly.reduce((s, p) => s + p[0], 0) / poly.length;
  const cy = poly.reduce((s, p) => s + p[1], 0) / poly.length;
  const size = Math.max(...poly.map((p) => Math.hypot(p[0] - cx, p[1] - cy)));
  const k = 1 - bev / size;
  const ins = poly.map((p) => [cx + (p[0] - cx) * k, cy + (p[1] - cy) * k] as P2);
  const secs = [ins.map((p) => place(p, a)), poly.map((p) => place(p, a + bev)), poly.map((p) => place(p, b - bev)), ins.map((p) => place(p, b))];
  const g = loft(secs, false, false);
  const v = Array.from(g.getAttribute("position").array as Float32Array);
  const tris = THREE.ShapeUtils.triangulateShape(ins.map((p) => new THREE.Vector2(...p)), []);
  for (const t of tris) {
    for (const i of t) v.push(...place(ins[i], a));
    for (const i of [t[0], t[2], t[1]]) v.push(...place(ins[i], b));
  }
  const o = new THREE.BufferGeometry();
  o.setAttribute("position", new THREE.Float32BufferAttribute(v, 3));
  return o;
}

interface AddOpt { mirror?: boolean; warp?: boolean; crease?: number; keep?: boolean }

export class Parts {
  private list: THREE.BufferGeometry[] = [];

  private push(g: THREE.BufferGeometry, m: PMat) {
    const n = g.getAttribute("position").count;
    const col = new Float32Array(n * 3);
    const mre = new Float32Array(n * 3);
    const id = new Float32Array(n);
    const c = new THREE.Color(m.c);
    for (let i = 0; i < n; i++) {
      col.set([c.r, c.g, c.b], i * 3);
      mre.set([m.m, m.r, m.e], i * 3);
      id[i] = m.id;
    }
    g.setAttribute("color", new THREE.BufferAttribute(col, 3));
    g.setAttribute("mre", new THREE.BufferAttribute(mre, 3));
    g.setAttribute("pid", new THREE.BufferAttribute(id, 1));
    this.list.push(g);
  }

  add(geo: THREE.BufferGeometry, m: PMat, o: AddOpt = {}) {
    let g = geo.index ? geo.toNonIndexed() : geo.clone();
    for (const k of Object.keys(g.attributes)) if (k !== "position" && !(o.keep && k === "normal")) g.deleteAttribute(k);
    if (o.warp) {
      const p = g.getAttribute("position") as THREE.BufferAttribute;
      for (let i = 0; i < p.count; i++) p.setZ(i, warpZ(p.getX(i), p.getZ(i)));
    }
    if (!o.keep) g = toCreasedNormals(g, ((o.crease ?? 34) * Math.PI) / 180);
    if (o.mirror !== false) {
      const q = g.clone();
      for (const k of ["position", "normal"]) {
        const a = q.getAttribute(k) as THREE.BufferAttribute;
        for (let i = 0; i < a.count; i += 3) {
          const v = [0, 1, 2].map((j) => [a.getX(i + j), a.getY(i + j), a.getZ(i + j)]);
          [v[0], v[2], v[1]].forEach((t, j) => a.setXYZ(i + j, -t[0], t[1], t[2]));
        }
      }
      this.push(q, m);
    }
    this.push(g, m);
    return this;
  }

  build() {
    const g = mergeGeometries(this.list)!;
    g.computeBoundingSphere();
    return g;
  }
}

/** Ganti warna aksen untuk mobil lawan, atribut lain dibagi pakai. */
export function recolor(g: THREE.BufferGeometry, map: Partial<Record<number, number>>) {
  const o = new THREE.BufferGeometry();
  for (const k of Object.keys(g.attributes)) o.setAttribute(k, g.attributes[k]);
  const src = g.getAttribute("color") as THREE.BufferAttribute;
  const id = g.getAttribute("pid") as THREE.BufferAttribute;
  const c = new Float32Array(src.array as Float32Array);
  const col = new THREE.Color();
  for (let i = 0; i < id.count; i++) {
    const h = map[id.getX(i)];
    if (h !== undefined) {
      col.set(h);
      c.set([col.r, col.g, col.b], i * 3);
    }
  }
  o.setAttribute("color", new THREE.BufferAttribute(c, 3));
  o.boundingSphere = g.boundingSphere;
  return o;
}

// ---------------------------------------------------------------- tata letak UV livery (kanvas 2048)
export const LAY = { S: 1 / 5.2, sideY: 880 / 2048, wingY: 1390 / 2048, wingH: 160 / 2048, textY: 1564 / 2048, plateY: 1720 / 2048 };
const uvTop = (x: number, _y: number, z: number): P2 => [(z + 2.6) * LAY.S, 1 - (1.1 - x) * LAY.S];
const uvSide = (_x: number, y: number, z: number): P2 => [(z + 2.6) * LAY.S, 1 - (LAY.sideY + (1.25 - y) * LAY.S)];

class Grid {
  pos: number[] = [];
  nor: number[] = [];
  uv: number[] = [];
  idx: number[] = [];

  emit(P: P3[][], N: P3[][], i0: number, i1: number, j0: number, j1: number, uv: (x: number, y: number, z: number) => P2) {
    for (const s of [1, -1]) {
      const base = this.pos.length / 3;
      const w = j1 - j0 + 1;
      for (let i = i0; i <= i1; i++)
        for (let j = j0; j <= j1; j++) {
          const p = P[i][j];
          const n = N[i][j];
          this.pos.push(s * p[0], p[1], p[2]);
          this.nor.push(s * n[0], n[1], n[2]);
          this.uv.push(...uv(s * p[0], p[1], p[2]));
        }
      for (let i = 0; i < i1 - i0; i++)
        for (let j = 0; j < w - 1; j++) {
          const a = base + i * w + j;
          const [b, c, d] = [a + 1, a + w, a + w + 1];
          if (s > 0) this.idx.push(a, c, b, b, c, d);
          else this.idx.push(a, b, c, b, d, c);
        }
    }
  }

  quad(p: P3[], n: P3, uv: P2[]) {
    const b = this.pos.length / 3;
    p.forEach((q, i) => {
      this.pos.push(...q);
      this.nor.push(...n);
      this.uv.push(...uv[i]);
    });
    this.idx.push(b, b + 1, b + 2, b, b + 2, b + 3);
  }

  build() {
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute("normal", new THREE.Float32BufferAttribute(this.nor, 3));
    g.setAttribute("uv", new THREE.Float32BufferAttribute(this.uv, 2));
    g.setIndex(this.idx);
    g.computeBoundingSphere();
    return g;
  }
}

function normals(P: P3[][]): P3[][] {
  const m = P.length;
  const n = P[0].length;
  return P.map((row, i) =>
    row.map((_, j) => {
      const a = P[Math.max(0, i - 1)][j];
      const b = P[Math.min(m - 1, i + 1)][j];
      const c = row[Math.max(0, j - 1)];
      const d = row[Math.min(n - 1, j + 1)];
      const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
      const v = [d[0] - c[0], d[1] - c[1], d[2] - c[2]];
      const r: P3 = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
      if (j === n - 1) r[0] = 0;
      const l = Math.hypot(...r) || 1;
      return [r[0] / l, r[1] / l, r[2] / l] as P3;
    })
  );
}

export interface CarGeo {
  livery: THREE.BufferGeometry;
  parts: THREE.BufferGeometry;
  glass: THREE.BufferGeometry;
  grille: THREE.BufferGeometry;
  emblem: THREE.BufferGeometry;
  wheelF: THREE.BufferGeometry;
  wheelR: THREE.BufferGeometry;
}

export function buildCarGeo(hi: boolean): CarGeo {
  const liv = new Grid();
  const glass = new Grid();
  const mesh = new Grid();
  const parts = new Parts();
  const seg = hi ? 4 : 2;

  // ---- bodi
  const nz = hi ? 74 : 34;
  const subs = hi ? [1, 1, 3, 3, 3, 7] : [1, 1, 1, 1, 1, 3];
  const zl: number[] = [2.425, 2.405, 2.385];
  for (let i = 1; i <= nz; i++) zl.push(lerp(2.385, -2.27, i / nz));
  zl.push(-2.3, -2.32);
  const BP = zl.map((z) => rounded(bodyCtl(z), BODY_R, seg, subs).map(([x, y]) => [x, y, warpZ(x, z)] as P3));
  const BN = normals(BP);
  const jSide = subs[0] + seg + 1 - 1;
  const jTop = subs[0] + subs[1] + subs[2] + subs[3] + seg * 3 + Math.floor(seg / 2);
  const last = BP[0].length - 1;
  liv.emit(BP, BN, 0, zl.length - 1, jSide - seg, jTop, uvSide);
  liv.emit(BP, BN, 0, zl.length - 1, jTop, last, uvTop);

  // ---- tutup depan / belakang: kisi sarang lebah
  const K = hi ? 6 : 3;
  for (const [row, dir, zz] of [[BP[0], 1, 2.425], [BP[BP.length - 1], -1, -2.32]] as [P3[], number, number][]) {
    const G = row.map((p) => Array.from({ length: K + 1 }, (_, k) => {
      const x = (p[0] * k) / K;
      return [x, p[1], warpZ(x, zz)] as P3;
    }));
    const N = G.map((r) => r.map(() => [0, 0, dir] as P3));
    mesh.emit(dir > 0 ? G : [...G].reverse(), N, 0, G.length - 1, 0, K, (x, y) => [x * 9, y * 9]);
  }

  // ---- kabin
  const cz: number[] = [];
  const steps: [number, number, number][] = hi
    ? [[1.06, 0.78, 5], [0.78, 0.13, 12], [0.13, -0.5, 9], [-0.5, -1.98, 18]]
    : [[1.06, 0.78, 2], [0.78, 0.13, 4], [0.13, -0.5, 3], [-0.5, -1.98, 7]];
  const marks: number[] = [];
  for (const [a, b, n] of steps) {
    marks.push(cz.length);
    for (let i = 0; i < n; i++) cz.push(lerp(a, b, i / n));
  }
  cz.push(-1.98);
  marks.push(cz.length - 1);
  const cs = hi ? [3, 3, 7] : [1, 1, 3];
  const CP = cz.map((z) => rounded(cabinCtl(z), CABIN_R, seg, cs).map(([x, y]) => [x, y, cabinSweep(x, z)] as P3));
  const CN = normals(CP);
  const jA = cs[0] + seg + cs[1];
  const jB = jA + seg;
  const jC = CP[0].length - 1;
  const zero = () => [0, 0] as P2;
  // samping
  liv.emit(CP, CN, 0, marks[1], 0, jA, uvSide);
  glass.emit(CP, CN, marks[1], marks[3], 0, jA, zero);
  liv.emit(CP, CN, marks[3], marks[4], 0, jA, uvSide);
  // atas
  glass.emit(CP, CN, 0, marks[2], jB, jC, zero);
  liv.emit(CP, CN, marks[2], marks[4], jB, jC, uvTop);
  // rel emas pilar-A hingga pilar-C
  const rail = new Grid();
  rail.emit(CP, CN, 0, marks[4], jA, jB, zero);
  parts.add(rail.build(), MAT.gold, { mirror: false, keep: true });

  if (hi) {
    // bingkai kaca dan pilar B
    const beltPath = cz.filter((_, i) => i >= marks[1] && i <= marks[3]).map((z) => {
      const p = rounded(cabinCtl(z), CABIN_R, seg, cs)[0];
      return [p[0] + 0.004, p[1] + 0.022, cabinSweep(p[0], z)] as P3;
    });
    parts.add(bar(beltPath, 0.02, 0.022, [1, 0.4, 0]), MAT.satin);
    const bp = rounded(cabinCtl(-0.18), CABIN_R, seg, cs).slice(0, jA + 1).map(([x, y], i) => [x + 0.004, y + 0.002, -0.14 - i * 0.012] as P3);
    parts.add(bar(bp, 0.05, 0.012, [1, 0.3, 0]), MAT.satin);
    // wiper
    parts.add(bar(dense([[0.05, cabinY(0.05, 0.98) + 0.012, 0.98], [0.5, cabinY(0.5, 0.84) + 0.012, 0.84]], 0.1), 0.016, 0.014, [0, 1, 0]), MAT.satin, { mirror: false });
    parts.add(bar(dense([[-0.52, cabinY(-0.52, 0.8) + 0.012, 0.8], [-0.06, cabinY(0.06, 0.99) + 0.012, 0.99]], 0.1), 0.016, 0.014, [0, 1, 0]), MAT.satin, { mirror: false });
  }

  // ---- lantai
  parts.add(plate([[2.2, -0.86], [2.2, 0.86], [-2.1, 0.86], [-2.1, -0.86]].map(([z, x]) => [x, z] as P2), "y", 0.12, 0.16), MAT.dark, { mirror: false, warp: true });

  // ---- spakbor & sepatbor dalam
  const arch = (zc: number, yc: number, R: number, inner: number) => {
    const n = hi ? 26 : 12;
    const A: P3[][] = [];
    for (let i = 0; i <= n; i++) {
      const th = lerp(-0.06, Math.PI + 0.06, i / n);
      const at = (r: number, dx: number): P3 => {
        const y = yc + Math.sin(th) * r;
        const z = zc + Math.cos(th) * r;
        return [sideX(clamp(y, 0.2, 0.93), z) + dx, y, z];
      };
      const o = at(R + 0.062, 0.001);
      const m = at(R + 0.04, 0.02);
      const e = at(R - 0.004, 0.022);
      A.push([o, m, e, [e[0] - 0.05, e[1], e[2]]]);
    }
    const tris: number[] = [];
    for (let i = 0; i < n; i++)
      for (let j = 0; j < 3; j++) {
        const [a, b, c, d] = [A[i][j], A[i][j + 1], A[i + 1][j], A[i + 1][j + 1]];
        tris.push(...a, ...b, ...c, ...b, ...d, ...c);
      }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(tris, 3));
    parts.add(g, MAT.black, { crease: 28 });
    // rongga roda
    const w: number[] = [];
    for (let i = 0; i < n; i++) {
      const t0 = lerp(-0.25, Math.PI + 0.25, i / n);
      const t1 = lerp(-0.25, Math.PI + 0.25, (i + 1) / n);
      const P = (t: number, x: number): P3 => [x, yc + Math.sin(t) * (R - 0.003), zc + Math.cos(t) * (R - 0.003)];
      w.push(...P(t0, inner), ...P(t1, inner), ...P(t0, 0.9), ...P(t1, inner), ...P(t1, 0.9), ...P(t0, 0.9));
      w.push(inner, yc, zc, ...P(t0, inner), ...P(t1, inner));
    }
    const wg = new THREE.BufferGeometry();
    wg.setAttribute("position", new THREE.Float32BufferAttribute(w, 3));
    parts.add(wg, MAT.dark, { crease: 60 });
  };
  arch(WHEEL.zf, WHEEL.rf, WHEEL.af, 0.55);
  arch(WHEEL.zr, WHEEL.rr, WHEEL.ar, 0.52);

  // ================================================================= DEPAN
  const Z: P3 = [0, 0, 1];
  const Y: P3 = [0, 1, 0];
  const X: P3 = [1, 0, 0];
  const wz = { warp: true };
  // pita hidung sewarna bodi
  parts.add(bar(dense([[0, 0.437, 2.432], [0.88, 0.45, 2.425]]), 0.082, 0.05, Z), MAT.black, wz);
  // balok emas lanjutan garis kap mesin
  parts.add(bar(dense([[0.385, 0.496, 2.395], [0.385, 0.47, 2.47], [0.4, 0.36, 2.485], [0.42, 0.33, 2.46]], 0.05), 0.135, 0.03, [0, 0.35, 1]), MAT.gold, wz);
  // splitter karbon
  const spl = [0, 0.2, 0.4, 0.6, 0.8, 0.98].map((x) => [[x, 0.085, 1.95], [x, 0.082, 2.5], [x, 0.1, 2.56], [x, 0.122, 2.5], [x, 0.15, 1.95]] as P3[]);
  parts.add(loft(spl), MAT.carbon, wz);
  // bibir emas splitter dan rangka intake
  parts.add(bar(dense([[0.4, 0.118, 2.572], [0.98, 0.132, 2.565]]), 0.044, 0.035, Z), MAT.gold, wz);
  parts.add(bar(dense([[0.335, 0.3, 2.45], [0.43, 0.175, 2.52], [0.86, 0.165, 2.525], [0.985, 0.215, 2.5]], 0.06), 0.034, 0.05, Z), MAT.gold, wz);
  // bilah hitam intake samping
  parts.add(bar(dense([[0.3, 0.33, 2.43], [0.4, 0.215, 2.47], [0.88, 0.21, 2.47]], 0.07), 0.05, 0.07, Z), MAT.black, wz);
  parts.add(bar(dense([[0.42, 0.392, 2.45], [0.8, 0.4, 2.45], [0.9, 0.33, 2.45], [0.94, 0.2, 2.45]], 0.06), 0.045, 0.07, Z), MAT.black, wz);
  for (const x of [0.54, 0.66, 0.78]) parts.add(bar([[x - 0.03, 0.2, 2.44], [x + 0.02, 0.38, 2.44]], 0.014, 0.06, Z), MAT.satin, wz);
  // intake tengah
  parts.add(bar(dense([[0, 0.3, 2.45], [0.3, 0.3, 2.45]]), 0.02, 0.06, Z), MAT.satin, wz);
  parts.add(bar(dense([[0, 0.205, 2.46], [0.36, 0.215, 2.46]]), 0.045, 0.09, Z), MAT.black, wz);
  for (const x of [0.12, 0.24]) parts.add(bar([[x, 0.12, 2.42], [x + 0.03, 0.22, 2.42]], 0.016, 0.16, Z), MAT.carbon, wz);
  // tanda LED biru
  parts.add(bar(dense([[0.475, 0.408, 2.492], [0.785, 0.42, 2.492], [0.905, 0.235, 2.488]], 0.05), 0.02, 0.02, Z), MAT.led, wz);
  parts.add(bar(dense([[0.86, 0.452, 2.46], [0.955, 0.375, 2.45], [0.945, 0.235, 2.47]], 0.05), 0.017, 0.022, Z), MAT.led, wz);
  // sirip sudut emas
  parts.add(plate([[2.17, 0.078], [2.12, 0.19], [1.91, 0.42], [1.865, 0.43], [1.845, 0.3], [1.85, 0.078]], "x", 0.99, 1.022), MAT.gold);
  parts.add(plate([[2.09, 0.35], [2.06, 0.375], [1.84, 0.5], [1.83, 0.45]], "x", 0.972, 1.03, 0.004), MAT.carbon);
  // LED samping
  parts.add(bar([[sideX(0.56, 2.02) + 0.003, 0.555, 2.03], [sideX(0.58, 1.88) + 0.003, 0.588, 1.88]], 0.016, 0.014, X), MAT.led);
  parts.add(bar([[sideX(0.72, -2.02) + 0.003, 0.72, -2.02], [sideX(0.76, -2.14) + 0.003, 0.765, -2.14]], 0.016, 0.014, X), MAT.led);

  // lampu depan di atas permukaan spakbor
  const S = (x: number, z: number, l: number): P3 => [x, topY(x, z) + l, z];
  const onTop = (p: P2[], l: number, st = 0.05) => dense(p.map(([x, z]) => [x, 0, z] as P3), st).map(([x, , z]) => S(x, z, l));
  parts.add(bar(onTop([[0.545, 2.215], [0.7, 2.13], [0.86, 1.985]], 0.012), 0.02, 0.016, Y), MAT.led);
  parts.add(bar(onTop([[0.7, 2.13], [0.8, 2.105]], 0.012), 0.016, 0.016, Y), MAT.led);
  parts.add(bar(onTop([[0.8, 2.0], [0.895, 1.8]], 0.012), 0.014, 0.014, Y), MAT.led);
  for (const [x, z, r] of [[0.668, 2.075, 0.026], [0.785, 1.962, 0.029]]) {
    const g = new THREE.SphereGeometry(r, hi ? 14 : 8, hi ? 10 : 6);
    g.scale(1, 0.55, 1.15);
    g.translate(...S(x, z, 0.004));
    parts.add(g, MAT.lens, { crease: 80 });
    const ring = new THREE.TorusGeometry(r * 1.32, r * 0.2, 6, hi ? 18 : 8);
    ring.rotateX(-Math.PI / 2);
    ring.translate(...S(x, z, 0.007));
    parts.add(ring, MAT.led, { crease: 60 });
  }

  // scoop kap mesin emas
  const hy = (z: number) => topY(0, z);
  parts.add(loft([
    [[-0.16, hy(1.33) + 0.052, 1.33], [0.16, hy(1.33) + 0.052, 1.33], [0.15, hy(1.33) + 0.072, 1.315], [-0.15, hy(1.33) + 0.072, 1.315]],
    [[-0.2, hy(1.2) + 0.055, 1.2], [0.2, hy(1.2) + 0.055, 1.2], [0.18, hy(1.2) + 0.082, 1.2], [-0.18, hy(1.2) + 0.082, 1.2]],
    [[-0.22, hy(1.0) + 0.012, 1.0], [0.22, hy(1.0) + 0.012, 1.0], [0.2, hy(1.0) + 0.042, 1.0], [-0.2, hy(1.0) + 0.042, 1.0]],
  ]), MAT.gold, { mirror: false });
  parts.add(loft([
    [[-0.13, hy(1.31) - 0.01, 1.31], [0.13, hy(1.31) - 0.01, 1.31], [0.14, hy(1.31) + 0.056, 1.31], [-0.14, hy(1.31) + 0.056, 1.31]],
    [[-0.17, hy(1.0) - 0.02, 1.0], [0.17, hy(1.0) - 0.02, 1.0], [0.19, hy(1.0) + 0.02, 1.0], [-0.19, hy(1.0) + 0.02, 1.0]],
  ]), MAT.dark, { mirror: false });
  if (hi) for (let i = 0; i < 4; i++) parts.add(bar([S(0.24, 1.32 - i * 0.075, 0.008), S(0.4, 1.3 - i * 0.075, 0.008)], 0.03, 0.016, [0, 1, 0.5]), MAT.satin);

  // ================================================================= SAMPING
  // spion
  parts.add(bar([[0.82, 0.8, 0.47], [0.93, 0.872, 0.5]], 0.07, 0.02, Y), MAT.satin);
  parts.add(loft([
    [[0.9, 0.86, 0.6], [0.9, 0.915, 0.57], [0.9, 0.92, 0.44], [0.9, 0.86, 0.43]],
    [[0.98, 0.848, 0.63], [0.98, 0.93, 0.58], [0.98, 0.938, 0.42], [0.98, 0.85, 0.41]],
    [[1.12, 0.872, 0.56], [1.12, 0.915, 0.53], [1.12, 0.92, 0.41], [1.12, 0.87, 0.4]],
  ]), MAT.black, { crease: 20 });
  parts.add(bar([[0.93, 0.85, 0.6], [1.1, 0.872, 0.55]], 0.01, 0.012, Z), MAT.gold);
  // rok samping
  parts.add(bar(dense([[0.94, 0.14, 0.95], [0.985, 0.12, 0.6], [0.985, 0.12, -0.45], [0.965, 0.14, -0.88]], 0.2), 0.12, 0.035, Y), MAT.carbon);
  parts.add(bar(dense([[1.03, 0.115, 0.6], [1.035, 0.115, -0.45]], 0.3), 0.012, 0.02, Y), MAT.gold);
  parts.add(plate([[0.98, 0.085], [0.955, 0.27], [0.9, 0.33], [0.84, 0.3], [0.77, 0.16], [0.58, 0.13], [0.56, 0.085]], "x", 0.985, 1.014), MAT.gold);
  parts.add(plate([[-0.905, 0.1], [-0.89, 0.34], [-0.83, 0.42], [-0.76, 0.38], [-0.62, 0.2], [-0.32, 0.14], [-0.3, 0.09]], "x", 0.99, 1.024), MAT.gold);
  // bilah intake samping
  const side = (p: P2[], l: number, st = 0.05) => dense(p.map(([z, y]) => [0, y, z] as P3), st).map(([, y, z]) => [sideX(y, z) + l, y, z] as P3);
  parts.add(bar(side([[-0.47, 0.835], [-0.66, 0.77], [-0.795, 0.56], [-0.74, 0.36], [-0.79, 0.28]], 0.016), (t) => 0.085 - 0.035 * Math.abs(t - 0.5), 0.045, X), MAT.gold);
  parts.add(bar(side([[-0.36, 0.71], [-0.52, 0.69], [-0.68, 0.52], [-0.64, 0.38], [-0.46, 0.33]], 0.004), 0.02, 0.03, X), MAT.satin);

  // ================================================================= ATAP
  const r0 = (x: number, z: number) => cabinY(x, z);
  const scoop = ([[0.1, 0.215, 0.165, 0.078], [-0.18, 0.21, 0.155, 0.09], [-0.5, 0.17, 0.115, 0.074], [-0.85, 0.1, 0.06, 0.035], [-1.02, 0.05, 0.03, 0.01]] as number[][]).map(
    ([z, a, b, h]) => [[-a, r0(a, z) - 0.02, z], [a, r0(a, z) - 0.02, z], [b, r0(0, z) + h, z - 0.03], [-b, r0(0, z) + h, z - 0.03]] as P3[]
  );
  parts.add(loft(scoop, false), MAT.black, { mirror: false, crease: 24 });
  parts.add(plate([[-0.2, r0(0.2, 0.1)], [0.2, r0(0.2, 0.1)], [0.155, r0(0, 0.1) + 0.07], [-0.155, r0(0, 0.1) + 0.07]], "z", 0.04, 0.06, 0.002), MAT.dark, { mirror: false });
  parts.add(bar([[-0.225, r0(0.22, 0.12) - 0.002, 0.115], [-0.168, r0(0, 0.12) + 0.083, 0.075], [0.168, r0(0, 0.12) + 0.083, 0.075], [0.225, r0(0.22, 0.12) - 0.002, 0.115]], 0.026, 0.05, Z), MAT.gold, { mirror: false });
  parts.add(bar(([[0.168, 0.05, 0.084], [0.157, -0.2, 0.093], [0.117, -0.52, 0.077], [0.062, -0.87, 0.038]] as P3[]).map(([x, z, h]) => [x, r0(0, z) + h, z] as P3), 0.022, 0.012, Y), MAT.gold);
  // chevron emas di puncak kaca depan
  const wsh = (x: number, z: number, l: number): P3 => [x, r0(x, z) + l, z];
  parts.add(bar(dense([wsh(-0.27, 0.135, 0.008), wsh(-0.15, 0.225, 0.008), wsh(0.15, 0.225, 0.008), wsh(0.27, 0.135, 0.008)], 0.05), 0.03, 0.014, Y), MAT.gold, { mirror: false });

  // ================================================================= DEK MESIN
  for (let i = 0; i < 5; i++) {
    const z = -1.0 - i * 0.165;
    const w = 0.33 - i * 0.012;
    parts.add(bar([[0, r0(0, z) + 0.022, z], [w, r0(w, z) + 0.018, z]], 0.1, 0.014, [0, 1, -0.28]), MAT.satin);
  }
  parts.add(bar(dense([wsh(0.375, -0.8, 0.012), wsh(0.36, -1.3, 0.012), wsh(0.33, -1.82, 0.012)], 0.08), 0.03, 0.018, Y), MAT.gold);

  // ================================================================= BELAKANG
  const NZ: P3 = [0, 0, -1];
  // bibir ekor
  parts.add(bar(dense([[0, 0.955, -2.33], [0.86, 0.93, -2.315]]), 0.05, 0.07, [0, 1, -0.3]), MAT.black, wz);
  parts.add(bar(dense([[0, 0.925, -2.365], [0.85, 0.902, -2.35]]), 0.012, 0.016, NZ), MAT.gold, wz);
  // panel lampu
  parts.add(bar(dense([[0, 0.785, -2.325], [0.885, 0.785, -2.325]]), 0.215, 0.03, NZ, 0.2), MAT.satin, wz);
  // LED Y merah
  parts.add(bar(dense([[0.4, 0.79, -2.352], [0.6, 0.79, -2.352], [0.835, 0.858, -2.345]], 0.06), 0.024, 0.02, NZ), MAT.tail, wz);
  parts.add(bar(dense([[0.6, 0.79, -2.352], [0.82, 0.715, -2.345]], 0.06), 0.024, 0.02, NZ), MAT.tail, wz);
  parts.add(bar(dense([[0.7, 0.79, -2.352], [0.87, 0.79, -2.345]], 0.06), 0.016, 0.018, NZ), MAT.tail, wz);
  // bilah bemper
  parts.add(bar(dense([[0, 0.655, -2.35], [0.6, 0.655, -2.35], [0.92, 0.7, -2.32]]), 0.045, 0.09, NZ), MAT.black, wz);
  parts.add(bar(dense([[0.3, 0.4, -2.36], [0.62, 0.42, -2.36], [0.9, 0.5, -2.32]]), 0.09, 0.1, NZ), MAT.black, wz);
  parts.add(bar(dense([[0.6, 0.47, -2.4], [0.68, 0.62, -2.38], [0.9, 0.655, -2.345], [0.915, 0.53, -2.345], [0.66, 0.455, -2.4]], 0.06), 0.018, 0.03, NZ), MAT.gold, wz);
  // knalpot heksagon
  for (const x of [0.135]) {
    const hex = (r: number, z: number) => Array.from({ length: 6 }, (_, i) => [x + Math.cos((i * Math.PI) / 3) * r, 0.555 + Math.sin((i * Math.PI) / 3) * r * 0.86, z] as P3);
    parts.add(loft([hex(0.086, -2.3), hex(0.092, -2.46), hex(0.078, -2.462), hex(0.07, -2.34)], false, true), MAT.heat, { crease: 20 });
    parts.add(loft([hex(0.094, -2.43), hex(0.099, -2.445), hex(0.099, -2.468), hex(0.08, -2.47), hex(0.078, -2.45)], false, false), MAT.gold, { crease: 20 });
    parts.add(loft([hex(0.07, -2.345), hex(0.069, -2.35)]), MAT.dark);
  }
  // difuser
  const dif = [0, 0.3, 0.6, 0.84].map((x) => [[x, 0.13, -1.85], [x, 0.3, -2.42], [x, 0.345, -2.44], [x, 0.36, -2.3], [x, 0.18, -1.85]] as P3[]);
  parts.add(loft(dif), MAT.carbon, wz);
  for (const x of [0.1, 0.3, 0.5]) parts.add(plate([[-1.9, 0.12], [-2.4, 0.13], [-2.52, 0.19], [-2.5, 0.33], [-2.3, 0.35], [-1.9, 0.19]], "x", x - 0.009, x + 0.009, 0.003), MAT.satin);
  parts.add(plate([[-1.92, 0.11], [-2.36, 0.12], [-2.5, 0.2], [-2.46, 0.43], [-2.3, 0.45], [-1.92, 0.22]], "x", 0.7, 0.73), MAT.gold);
  parts.add(bar(dense([[0, 0.345, -2.46], [0.68, 0.345, -2.46]]), 0.014, 0.02, NZ), MAT.gold, wz);
  parts.add(bar([[-0.07, 0.245, -2.4], [0.07, 0.245, -2.4]], 0.05, 0.05, NZ), MAT.tail, { mirror: false });

  // sayap belakang
  const wy = (x: number) => 1.292 - 0.02 * (x / 0.95) * (x / 0.95);
  // sudut serang curam: sisi atas terlihat dari depan, sisi bawah terlihat dari kamera belakang
  const foil: P2[] = [[-1.985, -0.03], [-2.02, -0.004], [-2.1, 0.03], [-2.2, 0.066], [-2.345, 0.12], [-2.352, 0.104], [-2.2, 0.04], [-2.1, 0.004], [-2.02, -0.026]];
  const wn = hi ? 10 : 4;
  const xs = Array.from({ length: wn + 1 }, (_, i) => lerp(-0.95, 0.95, i / wn));
  parts.add(loft(xs.map((x) => foil.map(([z, y]) => [x, wy(x) + y, z] as P3))), MAT.black, { mirror: false });
  const face = (order: number[], up: number) => {
    const n = order.length - 1;
    const W: P3[][] = order.map((k) => xs.map((x) => [x, wy(x) + foil[k][1] + 0.003 * up, foil[k][0] - (up < 0 ? 0.002 : 0)] as P3));
    const uv = (q: P3, t: number): P2 => [(0.95 - q[0]) / 1.9, 1 - (LAY.wingY + t * LAY.wingH)];
    for (let k = 0; k < n; k++)
      for (let i = 0; i < wn; i++) {
        const [a, b, c, d] = [W[k][i], W[k + 1][i], W[k + 1][i + 1], W[k][i + 1]];
        const sl = (b[1] - a[1]) / (a[2] - b[2]);
        const l = Math.hypot(1, sl);
        const nn: P3 = [0, up / l, (up * sl) / l];
        // baris pertama = tepi depan sayap
        const [t0, t1] = up > 0 ? [k / n, (k + 1) / n] : [1 - k / n, 1 - (k + 1) / n];
        if (up > 0) liv.quad([a, d, c, b], nn, [uv(a, t0), uv(d, t0), uv(c, t1), uv(b, t1)]);
        else liv.quad([a, b, c, d], nn, [uv(a, t0), uv(b, t1), uv(c, t1), uv(d, t0)]);
      }
  };
  face([0, 1, 2, 3, 4], 1);
  face([8, 7, 6, 5], -1);
  parts.add(plate([[-1.86, 1.27], [-1.92, 1.33], [-2.34, 1.47], [-2.45, 1.45], [-2.41, 1.22], [-2.3, 1.12], [-2.02, 1.14]], "x", 0.95, 0.972), MAT.gold);
  parts.add(plate([[-1.98, 1.262], [-2.3, 1.36], [-2.36, 1.34], [-2.33, 1.22], [-2.27, 1.19], [-2.06, 1.21]], "x", 0.971, 0.978, 0.002), MAT.black);
  for (const [w, m, o] of [[0.024, MAT.satin, 0], [0.028, MAT.gold, 1]] as [number, PMat, number][]) {
    const a = 0.43 - w / 2;
    if (!o) parts.add(plate([[-1.62, 0.92], [-1.8, 1.1], [-1.97, 1.3], [-2.1, 1.355], [-2.18, 1.31], [-2.02, 1.1], [-1.92, 0.92]], "x", a, a + w), m);
    else parts.add(bar([[0.43, 0.94, -1.6], [0.43, 1.11, -1.785], [0.43, 1.312, -1.965]], 0.03, 0.012, [0, 0.6, 0.7]), m);
  }

  // teks & pelat nomor di belakang
  const rz = (_x: number) => -2.3465;
  const t0 = 1 - LAY.textY;
  const th = 110 / 2048;
  liv.quad([[0.34, 0.735, rz(0.34)], [-0.34, 0.735, rz(0.34)], [-0.34, 0.835, rz(0.34)], [0.34, 0.835, rz(0.34)]], [0, 0, -1], [[0, t0 - th], [748 / 2048, t0 - th], [748 / 2048, t0], [0, t0]]);
  const p0 = 1 - LAY.plateY;
  liv.quad([[0.2, 0.37, -2.475], [-0.2, 0.37, -2.475], [-0.2, 0.465, -2.475], [0.2, 0.465, -2.475]], [0, 0, -1], [[0, p0 - 0.0586], [506 / 2048, p0 - 0.0586], [506 / 2048, p0], [0, p0]]);
  parts.add(plate([[-0.21, 0.36], [0.21, 0.36], [0.21, 0.475], [-0.21, 0.475]], "z", -2.47, -2.4, 0.004), MAT.satin, { mirror: false });

  // ================================================================= INTERIOR
  if (hi) {
    const tub = new THREE.BoxGeometry(1.32, 0.42, 1.28);
    tub.translate(0, 0.6, 0.02);
    parts.add(tub, MAT.leather, { mirror: false });
    parts.add(loft([
      [[-0.66, 0.7, 0.42], [0.66, 0.7, 0.42], [0.66, 0.84, 0.44], [-0.66, 0.84, 0.44]],
      [[-0.66, 0.7, 0.8], [0.66, 0.7, 0.8], [0.62, 0.845, 0.72], [-0.62, 0.845, 0.72]],
    ]), MAT.leather, { mirror: false });
    const seat = (h: number, w: number, z: number, d: number): P3[] => [[0.32 - w, h, z], [0.32 + w, h, z], [0.32 + w * 0.8, h, z - d], [0.32 - w * 0.8, h, z - d]];
    parts.add(loft([seat(0.6, 0.2, -0.12, 0.12), seat(0.85, 0.215, -0.17, 0.12), seat(0.98, 0.15, -0.22, 0.1), seat(1.05, 0.1, -0.25, 0.08)]), MAT.seat, { crease: 25 });
    parts.add(bar([[0.13, 0.7, -0.1], [0.12, 0.86, -0.15], [0.2, 0.99, -0.2], [0.24, 1.05, -0.23]], 0.014, 0.02, Z), MAT.gold);
    parts.add(bar([[0.51, 0.7, -0.1], [0.52, 0.86, -0.15], [0.44, 0.99, -0.2], [0.4, 1.05, -0.23]], 0.014, 0.02, Z), MAT.gold);
    const sw = new THREE.TorusGeometry(0.125, 0.014, 6, 20);
    sw.rotateX(-0.35);
    sw.translate(0.32, 0.87, 0.34);
    parts.add(sw, MAT.satin, { mirror: false, crease: 60 });
  }

  // ================================================================= EMBLEM
  const em = new THREE.PlaneGeometry(0.54, 0.54, 10, 10);
  const ep = em.getAttribute("position") as THREE.BufferAttribute;
  for (let i = 0; i < ep.count; i++) {
    const x = ep.getX(i);
    const z = 1.79 - ep.getY(i);
    ep.setXYZ(i, x, topY(x, z) + 0.004, z);
  }
  em.computeVertexNormals();

  return {
    livery: liv.build(),
    parts: parts.build(),
    glass: glass.build(),
    grille: mesh.build(),
    emblem: em,
    wheelF: buildWheel(WHEEL.rf, WHEEL.wf, hi),
    wheelR: buildWheel(WHEEL.rr, WHEEL.wr, hi),
  };
}

function lathe(pts: P2[], seg: number) {
  const g = new THREE.LatheGeometry(pts.map(([r, a]) => new THREE.Vector2(r, a)), seg);
  g.rotateZ(-Math.PI / 2);
  return g;
}

function buildWheel(R: number, Wd: number, hi: boolean) {
  const p = new Parts();
  const o = { mirror: false } as AddOpt;
  const h = Wd / 2;
  const seg = hi ? 40 : 18;
  const rr = R * 0.735;
  const tread: P2[] = hi
    ? [[R - 0.004, -h + 0.03], [R, -h * 0.55], [R - 0.009, -h * 0.5], [R - 0.009, -h * 0.4], [R, -h * 0.36], [R, h * 0.0 - 0.012], [R - 0.009, -0.008], [R - 0.009, 0.008], [R, 0.012], [R, h * 0.36], [R - 0.009, h * 0.4], [R - 0.009, h * 0.5], [R, h * 0.55], [R - 0.004, h - 0.03]]
    : [[R, -h + 0.03], [R, h - 0.03]];
  p.add(lathe([[rr - 0.01, -h + 0.01], [rr + 0.035, -h - 0.004], [R - 0.022, -h + 0.003], ...tread, [R - 0.022, h - 0.003], [rr + 0.035, h + 0.004], [rr + 0.004, h - 0.012]], seg), MAT.rubber, { ...o, crease: 30 });
  p.add(lathe([[rr + 0.006, h - 0.014], [rr + 0.004, h - 0.001], [rr - 0.012, h - 0.006], [rr - 0.02, h - 0.04], [rr - 0.032, 0], [rr - 0.032, -h + 0.02]], seg), MAT.gun, { ...o, crease: 30 });
  p.add(lathe([[rr - 0.004, h - 0.0005], [rr - 0.013, h - 0.003]], seg), MAT.gold, { ...o, crease: 30 });
  p.add(lathe([[0.01, -0.02], [rr * 0.76, -0.02], [rr * 0.76, 0.01], [0.01, 0.01]], hi ? 28 : 12), MAT.silver, { ...o, crease: 30 });
  p.add(lathe([[0, -h + 0.04], [rr - 0.03, -h + 0.04]], hi ? 20 : 10), MAT.dark, o);
  const at = (r: number, a: number, x: number): P3 => [x, Math.cos(a) * r, Math.sin(a) * r];
  const xo = h - 0.028;
  const X: P3 = [1, 0, 0];
  for (let k = 0; k < 5; k++) {
    const a = (k / 5) * Math.PI * 2;
    p.add(bar([at(0.03, a, xo - 0.03), at(0.15, a, xo - 0.008)], (t) => 0.062 - 0.012 * t, 0.03, X), MAT.gun, o);
    for (const s of [-1, 1]) {
      p.add(bar([at(0.128, a + s * 0.05, xo - 0.01), at(0.18, a + s * 0.135, xo - 0.003), at(rr - 0.008, a + s * 0.235, xo + 0.008)], 0.027, 0.032, X), MAT.silver, o);
      if (hi) p.add(bar([at(0.165, a + s * 0.075, xo + 0.004), at(0.185, a + s * 0.1, xo + 0.008), at(rr - 0.02, a + s * 0.185, xo + 0.02)], 0.011, 0.02, X), MAT.gold, o);
    }
    if (hi) p.add(bar([at(0.06, a, xo + 0.0), at(0.145, a, xo + 0.012)], 0.016, 0.014, X), MAT.gold, o);
  }
  p.add(lathe([[0, xo + 0.008], [0.034, xo + 0.008], [0.042, xo - 0.006], [0.044, xo - 0.04]], hi ? 18 : 8), MAT.satin, { ...o, crease: 25 });
  p.add(lathe([[0.022, xo + 0.0095], [0.031, xo + 0.0095]], hi ? 18 : 8), MAT.led, o);
  return p.build();
}
