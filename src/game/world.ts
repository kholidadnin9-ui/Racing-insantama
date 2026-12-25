import * as THREE from "three";
import { fbm, lerp, noise2, rng, smooth } from "./util";
import type { Assets } from "./assets";
import type { LevelDef } from "./levels";
import { Track } from "./track";
import { makeEnvironment, makeSkyDome, sunDirection, type SkyOptions } from "./sky";
import { getGlow, type Quality } from "./car/model";

type V3 = [number, number, number];
type V2 = [number, number];

// ================================================================= util geometri
class Batch {
  pos: number[] = [];
  nor: number[] = [];
  col: number[] = [];
  uv: number[] = [];

  tri(a: V3, b: V3, c: V3, n: V3, col: THREE.Color, uv: V2[] = [[0, 0], [0, 0], [0, 0]]) {
    this.pos.push(...a, ...b, ...c);
    for (let i = 0; i < 3; i++) {
      this.nor.push(...n);
      this.col.push(col.r, col.g, col.b);
      this.uv.push(...uv[i]);
    }
  }

  quad(a: V3, b: V3, c: V3, d: V3, col: THREE.Color, uv: V2[] = [[0, 0], [1, 0], [1, 1], [0, 1]]) {
    const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
    const v = [d[0] - a[0], d[1] - a[1], d[2] - a[2]];
    const n: V3 = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
    const l = Math.hypot(...n) || 1;
    const m: V3 = [n[0] / l, n[1] / l, n[2] / l];
    this.tri(a, b, c, m, col, [uv[0], uv[1], uv[2]]);
    this.tri(a, c, d, m, col, [uv[0], uv[2], uv[3]]);
  }

  geo(g: THREE.BufferGeometry, m: THREE.Matrix4, color: number) {
    const q = (g.index ? g.toNonIndexed() : g.clone()).applyMatrix4(m);
    const c = new THREE.Color(color);
    const p = q.getAttribute("position");
    const n = q.getAttribute("normal");
    for (let i = 0; i < p.count; i++) {
      this.pos.push(p.getX(i), p.getY(i), p.getZ(i));
      this.nor.push(n.getX(i), n.getY(i), n.getZ(i));
      this.col.push(c.r, c.g, c.b);
      this.uv.push(0, 0);
    }
  }

  box(x: number, y: number, z: number, sx: number, sy: number, sz: number, ry: number, color: number, tilt = 0) {
    const m = new THREE.Matrix4().compose(
      new THREE.Vector3(x, y, z),
      new THREE.Quaternion().setFromEuler(new THREE.Euler(tilt, ry, 0, "YXZ")),
      new THREE.Vector3(sx, sy, sz)
    );
    this.geo(UNIT_BOX, m, color);
  }

  build() {
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute("normal", new THREE.Float32BufferAttribute(this.nor, 3));
    g.setAttribute("color", new THREE.Float32BufferAttribute(this.col, 3));
    g.setAttribute("uv", new THREE.Float32BufferAttribute(this.uv, 2));
    return g;
  }

  get empty() {
    return this.pos.length === 0;
  }
}
const UNIT_BOX = new THREE.BoxGeometry(1, 1, 1);
const WHITE = new THREE.Color(1, 1, 1);

function canvas(w: number, h: number) {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  return c.getContext("2d")!;
}
function toTex(x: CanvasRenderingContext2D, srgb = true, repeat = true) {
  const t = new THREE.CanvasTexture(x.canvas);
  t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  t.anisotropy = 8;
  if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}
const FONT = (w: number, px: number) => `${w} ${px}px "Chakra Petch", Arial, sans-serif`;

// ================================================================= tekstur prosedural
const WALL_PANELS: [string, string, string][] = [
  ["SDIT INSANTAMA", "#101012", "#f0b43c"],
  ["WIDODO RACING", "#f0b43c", "#141414"],
  ["JUJUR", "#f4f4f0", "#c81e1e"],
  ["DISIPLIN", "#0f4fa8", "#ffffff"],
  ["RAJIN BELAJAR", "#141414", "#5cc0ff"],
  ["PANTANG MENYERAH", "#c81e1e", "#ffffff"],
  ["SALING HORMAT", "#f4f4f0", "#0f4fa8"],
  ["INSANTAMA GT", "#101012", "#ffffff"],
];

function wallTexture() {
  const x = canvas(2048, 128);
  WALL_PANELS.forEach(([t, bg, fg], i) => {
    x.fillStyle = bg;
    x.fillRect(i * 256, 0, 256, 128);
    x.fillStyle = "rgba(0,0,0,.35)";
    x.fillRect(i * 256, 0, 3, 128);
    x.fillStyle = fg;
    x.fillRect(i * 256 + 14, 100, 228, 5);
    x.font = FONT(700, 44);
    x.textAlign = "center";
    x.textBaseline = "middle";
    x.fillText(t, i * 256 + 128, 58, 226);
  });
  const g = x.createLinearGradient(0, 0, 0, 128);
  g.addColorStop(0, "rgba(255,255,255,.14)");
  g.addColorStop(0.5, "rgba(0,0,0,0)");
  g.addColorStop(1, "rgba(0,0,0,.42)");
  x.fillStyle = g;
  x.fillRect(0, 0, 2048, 128);
  return toTex(x);
}

function roadTexture(img: HTMLImageElement, half: number, d: LevelDef) {
  const S = 1024;
  const x = canvas(S, S);
  const m = S / (half * 2);
  const v = S / 16;
  for (let i = 0; i < 2; i++) for (let j = 0; j < 2; j++) x.drawImage(img, i * 512, j * 512, 512, 512);
  const r = rng(d.id * 77);
  // redam kontras butiran aspal agar halus dilihat dari dekat
  x.fillStyle = "rgba(84,85,88,.46)";
  x.fillRect(0, 0, S, S);
  // tambalan dan noda
  for (let i = 0; i < 16; i++) {
    x.fillStyle = r() > 0.5 ? "rgba(0,0,0,.07)" : "rgba(255,255,255,.035)";
    x.fillRect(r() * S, r() * S, 40 + r() * 220, 60 + r() * 260);
  }
  // jejak karet jalur balap
  for (const [c, w, a] of [[0.33, 0.13, 0.2], [0.67, 0.13, 0.2], [0.5, 0.3, 0.1]]) {
    const g = x.createLinearGradient((c - w) * S, 0, (c + w) * S, 0);
    g.addColorStop(0, "rgba(8,8,10,0)");
    g.addColorStop(0.5, `rgba(8,8,10,${a})`);
    g.addColorStop(1, "rgba(8,8,10,0)");
    x.fillStyle = g;
    x.fillRect((c - w) * S, 0, w * 2 * S, S);
  }
  // marka
  const worn = (px: number, py: number, w: number, h: number, c: string) => {
    x.fillStyle = c;
    x.fillRect(px, py, w, h);
    x.globalCompositeOperation = "source-atop";
    x.fillStyle = "rgba(40,40,42,.35)";
    for (let i = 0; i < (w * h) / 90; i++) x.fillRect(px + r() * w, py + r() * h, 1 + r() * 3, 1 + r() * 3);
    x.globalCompositeOperation = "source-over";
  };
  const edge = d.kind === "city" || d.kind === "volcano" ? "#e3b04a" : "#e9e9e4";
  worn(0.32 * m, 0, 0.2 * m, S, edge);
  worn(S - 0.52 * m, 0, 0.2 * m, S, edge);
  for (const y of [0, 8]) worn(S / 2 - 0.08 * m, (y + 1) * v, 0.16 * m, 3.2 * v, "#dedfda");
  if (d.kind === "snow" || d.kind === "volcano" || d.kind === "beach") {
    const c = d.kind === "snow" ? "240,246,255" : d.kind === "beach" ? "214,186,146" : "142,116,94";
    for (let i = 0; i < 1500; i++) {
      const e = Math.pow(r(), d.kind === "snow" ? 1.7 : 3) * 0.42;
      const px = (r() > 0.5 ? e : 1 - e) * S;
      const py = r() * S;
      const q = 6 + r() * 30;
      x.fillStyle = `rgba(${c},${(d.kind === "snow" ? 0.15 : 0.1) * (1 - e * 1.7)})`;
      for (const o of [0, S, -S]) {
        x.beginPath();
        x.ellipse(px, py + o, q * 0.6, q * 1.9, 0, 0, 7);
        x.fill();
      }
    }
  }
  return toTex(x);
}

/** Normal map halus dari kecerahan gambar. */
function normalFrom(img: CanvasImageSource, size: number, k: number) {
  const x = canvas(size, size);
  x.drawImage(img, 0, 0, size, size);
  const d = x.getImageData(0, 0, size, size);
  const h = new Float32Array(size * size);
  for (let i = 0; i < h.length; i++) h[i] = (d.data[i * 4] + d.data[i * 4 + 1] + d.data[i * 4 + 2]) / 765;
  for (let y = 0; y < size; y++)
    for (let i = 0; i < size; i++) {
      const q = (a: number, b: number) => h[((b + size) % size) * size + ((a + size) % size)];
      const nx = (q(i - 1, y) - q(i + 1, y)) * k;
      const ny = (q(i, y + 1) - q(i, y - 1)) * k;
      const l = 1 / Math.hypot(nx, ny, 1);
      const o = (y * size + i) * 4;
      d.data[o] = (nx * l * 0.5 + 0.5) * 255;
      d.data[o + 1] = (ny * l * 0.5 + 0.5) * 255;
      d.data[o + 2] = (l * 0.5 + 0.5) * 255;
      d.data[o + 3] = 255;
    }
  x.putImageData(d, 0, 0);
  return toTex(x, false);
}

function noiseTexture(size: number, lo: number, hi: number, scale: number, seed: number) {
  const x = canvas(size, size);
  const d = x.createImageData(size, size);
  for (let j = 0; j < size; j++)
    for (let i = 0; i < size; i++) {
      const u = i / size;
      const v = j / size;
      const f = (a: number, b: number) => fbm(a * scale + seed, b * scale + seed, 4);
      const n = lerp(lerp(f(u, v), f(u - 1, v), u), lerp(f(u, v - 1), f(u - 1, v - 1), u), v);
      const w = lerp(lo, hi, smooth(0.36, 0.62, n)) * 255;
      d.data.set([w, w, w, 255], (j * size + i) * 4);
    }
  x.putImageData(d, 0, 0);
  return toTex(x, false);
}

function bannerTexture(title: string, sub: string) {
  const x = canvas(1024, 128);
  x.fillStyle = "#0d0d10";
  x.fillRect(0, 0, 1024, 128);
  for (let i = 0; i < 64; i++)
    for (let j = 0; j < 2; j++) {
      x.fillStyle = (i + j) % 2 ? "#f3f3ee" : "#0d0d10";
      x.fillRect(i * 16, j * 9, 16, 9);
      x.fillRect(i * 16, 110 + j * 9, 16, 9);
    }
  x.fillStyle = "#f0b43c";
  x.textAlign = "center";
  x.textBaseline = "middle";
  x.font = FONT(700, 62);
  x.fillText(title, 512, 58, 940);
  x.fillStyle = "#e8e8e4";
  x.font = FONT(700, 20);
  x.fillText(sub, 512, 97, 900);
  return toTex(x, true, false);
}

/** Papan nama sekolah: hijau tua dengan huruf emas. */
export function schoolSign() {
  const x = canvas(1024, 128);
  x.fillStyle = "#0e4a33";
  x.fillRect(0, 0, 1024, 128);
  x.strokeStyle = "#f0b43c";
  x.lineWidth = 7;
  x.strokeRect(9, 9, 1006, 110);
  x.fillStyle = "#ffd36e";
  x.textAlign = "center";
  x.textBaseline = "middle";
  x.font = FONT(700, 86);
  x.fillText("SDIT INSANTAMA", 512, 69, 940);
  return toTex(x, true, false);
}

function chevronTexture() {
  const x = canvas(256, 128);
  x.fillStyle = "#c81e1e";
  x.fillRect(0, 0, 256, 128);
  x.fillStyle = "#fbfbf6";
  for (let i = 0; i < 3; i++) {
    const o = 22 + i * 78;
    x.beginPath();
    [[o, 14], [o + 30, 14], [o + 66, 64], [o + 30, 114], [o, 114], [o + 36, 64]].forEach(([a, b], k) => (k ? x.lineTo(a, b) : x.moveTo(a, b)));
    x.fill();
  }
  x.strokeStyle = "#fbfbf6";
  x.lineWidth = 6;
  x.strokeRect(3, 3, 250, 122);
  return toTex(x, true, false);
}

function windowTexture(seed: number) {
  const x = canvas(256, 512);
  const e = canvas(256, 512);
  const r = rng(seed);
  x.fillStyle = "#1c2233";
  x.fillRect(0, 0, 256, 512);
  e.fillStyle = "#0a0d1a";
  e.fillRect(0, 0, 256, 512);
  const pal = ["#ffd9a0", "#fff0d2", "#cfe4ff", "#ffc47a", "#9cc8ff"];
  for (let j = 0; j < 32; j++) {
    const floor = r();
    for (let i = 0; i < 12; i++) {
      const a = i * 21.33 + 3;
      const b = j * 16 + 3;
      x.fillStyle = "#0c1220";
      x.fillRect(a, b, 14, 9);
      if (r() < (floor > 0.8 ? 0.8 : 0.26)) {
        e.globalAlpha = 0.16 + r() * r() * 0.8;
        e.fillStyle = pal[Math.floor(r() * pal.length)];
        e.fillRect(a, b, 14, 9);
        e.globalAlpha = 1;
      }
    }
  }
  return { map: toTex(x), em: toTex(e) };
}

function neonAtlas() {
  const S: [string, string, string][] = [
    ["AYO BELAJAR", "#0a1230", "#56c8ff"], ["INSANTAMA", "#140a02", "#ffb636"], ["BATIK NUSANTARA", "#2a0620", "#ff5fb0"], ["JAKARTA", "#04140c", "#59ffa0"],
    ["ROTI & SUSU", "#240808", "#ff6a4a"], ["TOKO BUKU", "#0a0a26", "#a08cff"], ["WIDODO GT", "#101014", "#ffd36a"], ["GAS POL!", "#001a24", "#37e6ff"],
  ];
  const x = canvas(1024, 1024);
  S.forEach(([t, bg, fg], i) => {
    const ox = (i % 2) * 512;
    const oy = Math.floor(i / 2) * 256;
    x.fillStyle = bg;
    x.fillRect(ox, oy, 512, 256);
    x.strokeStyle = fg;
    x.lineWidth = 8;
    x.strokeRect(ox + 18, oy + 18, 476, 220);
    x.shadowColor = fg;
    x.shadowBlur = 26;
    x.fillStyle = fg;
    x.textAlign = "center";
    x.textBaseline = "middle";
    x.font = FONT(700, 88);
    x.fillText(t, ox + 256, oy + 132, 420);
    x.shadowBlur = 0;
  });
  return toTex(x, true, false);
}

// ================================================================= material papan (billboard)
const BILL = `
  #ifdef USE_INSTANCING
    vec3 ip = (modelMatrix * instanceMatrix * vec4(0., 0., 0., 1.)).xyz;
    vec3 fd = uSun.w > .5 ? uSun.xyz : cameraPosition - ip;
    vec2 ff = normalize(fd.xz + vec2(1e-4));
    transformed = vec3(position.x * ff.y, position.y, -position.x * ff.x);
  #endif`;

export function billboardMaterial(map: THREE.Texture, sun: THREE.Vector3, tint: number) {
  const m = new THREE.MeshLambertMaterial({ map, alphaTest: 0.42, color: tint, side: THREE.FrontSide });
  const patch = (mat: THREE.Material, w: number, key: string) => {
    mat.onBeforeCompile = (s) => {
      s.uniforms.uSun = { value: new THREE.Vector4(sun.x, sun.y, sun.z, w) };
      s.vertexShader = s.vertexShader
        .replace("#include <common>", "#include <common>\nuniform vec4 uSun;")
        .replace("#include <begin_vertex>", `#include <begin_vertex>\n${BILL}`);
    };
    mat.customProgramCacheKey = () => key;
  };
  patch(m, 0, "bill");
  const depth = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, map, alphaTest: 0.42, side: THREE.DoubleSide });
  patch(depth, 1, "bill-depth");
  return { m, depth };
}

export function billboardGeometry(w: number, h: number, uv: [number, number, number, number]) {
  const g = new THREE.PlaneGeometry(w, h);
  g.translate(0, h / 2, 0);
  const n = g.getAttribute("normal") as THREE.BufferAttribute;
  for (let i = 0; i < n.count; i++) n.setXYZ(i, 0, 1, 0);
  const u = g.getAttribute("uv") as THREE.BufferAttribute;
  for (let i = 0; i < u.count; i++) u.setXY(i, lerp(uv[0], uv[2], u.getX(i)), lerp(uv[1], uv[3], u.getY(i)));
  return g;
}

/** Titik cahaya additif yang selalu menghadap kamera. */
export function glowMaterial() {
  return new THREE.ShaderMaterial({
    uniforms: { m: { value: getGlow() }, far: { value: 420 } },
    vertexShader: `attribute vec3 tint; varying vec2 vUv; varying vec3 vC; uniform float far; void main(){ vUv = uv; vec4 c = modelViewMatrix * instanceMatrix * vec4(0.,0.,0.,1.); float s = length(instanceMatrix[0].xyz); vC = tint * smoothstep(far, far*.3, -c.z); c.xy += position.xy * s; gl_Position = projectionMatrix * c; }`,
    fragmentShader: `uniform sampler2D m; varying vec2 vUv; varying vec3 vC; void main(){ float a = texture2D(m, vUv).a; gl_FragColor = vec4(vC * a, a); }`,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
}

interface Zone { x: number; z: number; r: number }

// ================================================================= DUNIA
export class World {
  group = new THREE.Group();
  track: Track;
  def: LevelDef;
  sun: THREE.DirectionalLight;
  sunDir: THREE.Vector3;
  haze: THREE.Color;
  private envRT: THREE.WebGLRenderTarget;
  private skyGroup = new THREE.Group();
  private zones: Zone[] = [];
  private q: Quality;
  private A: Assets;
  private r: () => number;
  private water: THREE.MeshStandardMaterial | null = null;
  private flag: THREE.Mesh | null = null;
  private weather: THREE.Points | null = null;
  private t = 0;
  private sy: Float32Array;

  constructor(renderer: THREE.WebGLRenderer, scene: THREE.Scene, assets: Assets, def: LevelDef, quality: Quality) {
    this.A = assets;
    this.def = def;
    this.q = quality;
    this.r = rng(def.id * 9173 + 5);
    this.track = new Track(def);
    this.sy = this.track.y;
    this.haze = new THREE.Color().setRGB(...def.haze, THREE.SRGBColorSpace);

    // ---- langit, kabut, cahaya
    const sky: SkyOptions = {
      tex: assets.tex[def.sky.tex],
      rot: def.sky.rot,
      haze: new THREE.Color(...def.haze),
      hazeTop: def.sky.hazeTop,
      ground: new THREE.Color(...def.env.ground),
      envGain: def.env.gain,
      envBoost: def.env.boost,
    };
    this.sunDir = sunDirection(def.sky.sunU, def.sky.sunElev, def.sky.rot);
    this.skyGroup.add(makeSkyDome(sky));
    if (def.backdrop) this.skyGroup.add(this.backdrop(def.backdrop));
    this.group.add(this.skyGroup);
    this.envRT = makeEnvironment(renderer, sky, def.kind === "city" ? (s) => this.cityEnv(s) : undefined);
    scene.environment = this.envRT.texture;
    scene.fog = new THREE.Fog(this.haze, def.fog[0], def.fog[1]);
    renderer.toneMappingExposure = def.exposure;

    this.group.add(new THREE.HemisphereLight(def.hemi.sky, def.hemi.ground, def.hemi.power));
    this.sun = new THREE.DirectionalLight(def.sun.color, def.sun.power);
    this.sun.castShadow = quality !== "low";
    const sh = this.sun.shadow;
    const ext = quality === "high" ? 46 : 34;
    sh.camera.left = sh.camera.bottom = -ext;
    sh.camera.right = sh.camera.top = ext;
    sh.camera.near = 10;
    sh.camera.far = 260;
    sh.mapSize.setScalar(quality === "high" ? 2048 : 1024);
    sh.bias = -0.0006;
    sh.normalBias = 0.05;
    this.group.add(this.sun, this.sun.target);

    this.buildRoad();
    this.buildTerrain();
    this.buildWalls();
    this.buildStart();
    const k = def.kind;
    if (k === "school") this.school();
    else if (k === "beach") this.beach();
    else if (k === "volcano") this.volcano();
    else if (k === "city") this.city();
    else this.snow();
    if (def.weather !== "none") this.buildWeather();
    scene.add(this.group);
  }

  // ----------------------------------------------------------------- latar jauh
  private backdrop(b: NonNullable<LevelDef["backdrop"]>) {
    const seg = 96;
    const pos: number[] = [];
    const uv: number[] = [];
    const idx: number[] = [];
    for (let i = 0; i <= seg; i++) {
      const a = (i / seg) * Math.PI * 2;
      for (const v of [0, 1]) {
        pos.push(Math.cos(a), lerp(b.base, b.height, v), Math.sin(a));
        uv.push((i / seg) * b.repeat, v);
      }
      if (i < seg) {
        const o = i * 2;
        idx.push(o, o + 1, o + 2, o + 1, o + 3, o + 2);
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
    g.setIndex(idx);
    const h = this.def.haze;
    const m = new THREE.ShaderMaterial({
      uniforms: { m: { value: this.A.tex[b.tex] }, tint: { value: new THREE.Vector3(...b.tint) }, haze: { value: new THREE.Vector3(...h) }, k: { value: b.haze } },
      vertexShader: `varying vec2 vUv; void main(){ vUv = uv; vec4 p = projectionMatrix * mat4(mat3(modelViewMatrix)) * vec4(position, 1.); gl_Position = p.xyww; }`,
      fragmentShader: `uniform sampler2D m; uniform vec3 tint; uniform vec3 haze; uniform float k; varying vec2 vUv;
        void main(){ vec4 c = texture2D(m, vUv); vec3 q = pow(c.rgb, vec3(1./2.2)) * tint; float f = mix(1., k, smoothstep(0., .62, vUv.y)); gl_FragColor = vec4(mix(q, haze, f), c.a); }`,
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      toneMapped: false,
    });
    const mesh = new THREE.Mesh(g, m);
    mesh.frustumCulled = false;
    mesh.renderOrder = -9;
    return mesh;
  }

  /** Lampu kota buatan agar jalan basah dan bodi mobil punya pantulan. */
  private cityEnv(s: THREE.Scene) {
    const r = rng(44);
    const pal = [0xffb45a, 0x5ab4ff, 0xff5fa8, 0xffe0b0, 0x59ffc0, 0xffffff];
    for (let i = 0; i < 64; i++) {
      const a = r() * Math.PI * 2;
      const c = new THREE.Color(pal[Math.floor(r() * pal.length)]).multiplyScalar(1.6 + r() * 4.5);
      const h = 4 + r() * 17;
      const m = new THREE.Mesh(new THREE.BoxGeometry(1 + r() * 3.5, h, 0.4), new THREE.MeshBasicMaterial({ color: c, toneMapped: false }));
      m.position.set(Math.cos(a) * 38, h / 2 + r() * 3, Math.sin(a) * 38);
      m.lookAt(0, m.position.y, 0);
      s.add(m);
    }
    for (let i = 0; i < 10; i++) {
      const a = (i / 10) * Math.PI * 2;
      const m = new THREE.Mesh(new THREE.BoxGeometry(5, 0.3, 1.2), new THREE.MeshBasicMaterial({ color: new THREE.Color(9, 6.6, 4), toneMapped: false }));
      m.position.set(Math.cos(a) * 16, 13, Math.sin(a) * 16);
      s.add(m);
    }
  }

  // ----------------------------------------------------------------- tinggi tanah
  private dist = 0;
  height(x: number, z: number) {
    const T = this.track;
    let best = 1e12;
    let sw = 0;
    let sy = 0;
    for (let i = 0; i < T.n; i += 3) {
      const dx = x - T.x[i];
      const dz = z - T.z[i];
      const d2 = dx * dx + dz * dz;
      if (d2 < best) best = d2;
      const w = 1 / (d2 * d2 + 4);
      sw += w;
      sy += w * this.sy[i];
    }
    const d = Math.sqrt(best);
    this.dist = d;
    const ty = sy / sw;
    const near = ty - 0.22;
    const t = smooth(T.wall + 3, T.wall + 46, d);
    if (t <= 0) return near;
    const n = fbm(x / 78 + 31, z / 78 + 11, 4);
    const far = smooth(70, 270, d);
    let b = ty;
    switch (this.def.kind) {
      case "school":
        b = ty + (n - 0.42) * 9 + far * fbm(x / 130, z / 130 + 5, 3) * 26;
        break;
      case "beach": {
        const sea = smooth(34, 92, x);
        b = lerp(ty + (n - 0.45) * 7 + far * fbm(x / 120 + 3, z / 120, 3) * 34, -9, sea);
        break;
      }
      case "volcano":
        b = ty + (n - 0.45) * 15 + far * Math.pow(fbm(x / 110 + 9, z / 110, 4), 1.5) * 74;
        break;
      case "city":
        b = ty - 0.02;
        break;
      case "snow":
        b = ty + (n - 0.46) * 40 + far * Math.pow(fbm(x / 95 + 2, z / 95, 4), 1.4) * 120;
        break;
    }
    return lerp(near, b, t);
  }

  private groundMat: THREE.MeshLambertMaterial | null = null;
  private groundMaterial() {
    if (this.groundMat) return this.groundMat;
    const G = this.def.ground;
    const m = new THREE.MeshLambertMaterial({ map: this.A.tex[G.a], vertexColors: true });
    const tA = new THREE.Color(G.tint);
    const tB = new THREE.Color(G.tintB);
    m.onBeforeCompile = (s) => {
      s.uniforms.map2 = { value: this.A.tex[G.b] };
      s.uniforms.tA = { value: tA };
      s.uniforms.tB = { value: tB };
      s.vertexShader = s.vertexShader
        .replace("#include <common>", "#include <common>\nattribute float mixv;\nvarying float vMix;")
        .replace("#include <begin_vertex>", "#include <begin_vertex>\nvMix = mixv;");
      s.fragmentShader = s.fragmentShader
        .replace("#include <common>", "#include <common>\nvarying float vMix;\nuniform sampler2D map2;\nuniform vec3 tA;\nuniform vec3 tB;")
        .replace(
          "#include <map_fragment>",
          `vec3 ga = texture2D(map, vMapUv).rgb; vec3 gc = texture2D(map, vMapUv * .19 + .31).rgb;
           ga = mix(ga, gc, .42) * tA; vec3 gb = texture2D(map2, vMapUv * .73).rgb * tB;
           diffuseColor.rgb *= mix(ga, gb, smoothstep(.36, .64, vMix + (gc.g - .4) * .35));`
        );
    };
    m.customProgramCacheKey = () => "ground2";
    this.groundMat = m;
    return m;
  }

  private mixAt(x: number, z: number, y: number, slope: number, d: number) {
    const n = fbm(x / 34 + 3, z / 34 + 8, 3);
    switch (this.def.kind) {
      case "school":
        return smooth(0.6, 0.75, n) * 0.8;
      case "beach":
        return x > 30 ? 0 : smooth(22, 75, d) * smooth(0.3, 0.55, n) + smooth(4, 14, y);
      case "volcano":
        return smooth(0.42, 0.7, n) * 0.9;
      case "city":
        return d < this.track.wall + 14 ? 0 : 0.9;
      default:
        return smooth(0.5, 0.95, slope) + smooth(0.68, 0.8, n) * 0.35;
    }
  }

  private shade(x: number, z: number, y: number) {
    const v = 0.86 + noise2(x / 21, z / 21) * 0.24;
    if (this.def.kind === "beach") {
      const wet = smooth(0.1, -1.7, y) * smooth(24, 40, x);
      return v * lerp(1, 0.52, wet);
    }
    return v;
  }

  private buildTerrain() {
    const b = this.track.bounds();
    const M = 300;
    const cell = this.q === "low" ? 9 : 6.5;
    const nx = Math.ceil((b.x1 - b.x0 + M * 2) / cell);
    const nz = Math.ceil((b.z1 - b.z0 + M * 2) / cell);
    const X0 = b.x0 - M;
    const Z0 = b.z0 - M;
    const W = nx + 1;
    const pos = new Float32Array(W * (nz + 1) * 3);
    const uv = new Float32Array(W * (nz + 1) * 2);
    const D = new Float32Array(W * (nz + 1));
    const tile = this.def.ground.tile;
    for (let j = 0; j <= nz; j++)
      for (let i = 0; i <= nx; i++) {
        const x = X0 + i * cell;
        const z = Z0 + j * cell;
        const k = j * W + i;
        pos.set([x, this.height(x, z), z], k * 3);
        D[k] = this.dist;
        uv.set([x / tile, z / tile], k * 2);
      }
    const idx = new Uint32Array(nx * nz * 6);
    let o = 0;
    for (let j = 0; j < nz; j++)
      for (let i = 0; i < nx; i++) {
        const a = j * W + i;
        idx.set([a, a + W, a + 1, a + 1, a + W, a + W + 1], o);
        o += 6;
      }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    g.setAttribute("uv", new THREE.BufferAttribute(uv, 2));
    g.setIndex(new THREE.BufferAttribute(idx, 1));
    g.computeVertexNormals();
    const nor = g.getAttribute("normal");
    const col = new Float32Array(D.length * 3);
    const mix = new Float32Array(D.length);
    for (let k = 0; k < D.length; k++) {
      const [x, y, z] = [pos[k * 3], pos[k * 3 + 1], pos[k * 3 + 2]];
      const ny = nor.getY(k);
      mix[k] = this.mixAt(x, z, y, Math.sqrt(Math.max(0, 1 - ny * ny)) / Math.max(0.05, ny), D[k]);
      const v = this.shade(x, z, y);
      col.set([v, v, v], k * 3);
    }
    g.setAttribute("color", new THREE.BufferAttribute(col, 3));
    g.setAttribute("mixv", new THREE.BufferAttribute(mix, 1));
    const mesh = new THREE.Mesh(g, this.groundMaterial());
    mesh.receiveShadow = true;
    this.group.add(mesh);
  }

  // ----------------------------------------------------------------- jalan
  /** Pita sepanjang lintasan dengan kolom offset lateral dan tinggi. */
  private strip(cols: [number, number][], uv: (s: number, d: number, x: number, z: number, j: number) => V2) {
    const T = this.track;
    const n = T.n;
    const w = cols.length;
    const pos = new Float32Array((n + 1) * w * 3);
    const nor = new Float32Array((n + 1) * w * 3);
    const uvs = new Float32Array((n + 1) * w * 2);
    const idx: number[] = [];
    for (let i = 0; i <= n; i++) {
      const q = i % n;
      const sl = T.slope[q];
      const l = 1 / Math.hypot(sl, 1);
      for (let j = 0; j < w; j++) {
        const [d, h] = cols[j];
        const x = T.x[q] - T.tz[q] * d;
        const z = T.z[q] + T.tx[q] * d;
        const k = i * w + j;
        pos.set([x, T.y[q] + h, z], k * 3);
        nor.set([-sl * T.tx[q] * l, l, -sl * T.tz[q] * l], k * 3);
        uvs.set(uv(i * T.step, d, x, z, j), k * 2);
      }
      if (i < n) for (let j = 0; j < w - 1; j++) {
        const a = i * w + j;
        idx.push(a, a + 1, a + w, a + 1, a + w + 1, a + w);
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    g.setAttribute("normal", new THREE.BufferAttribute(nor, 3));
    g.setAttribute("uv", new THREE.BufferAttribute(uvs, 2));
    g.setIndex(idx);
    return g;
  }

  private buildRoad() {
    const T = this.track;
    const d = this.def;
    const h = T.half;
    const reps = Math.round(T.len / 16);
    const g = this.strip([[-h, 0], [-h / 3, 0], [h / 3, 0], [h, 0]], (s, q) => [(q + h) / (2 * h), (s / T.len) * reps]);
    const tex = roadTexture(this.A.img.asphalt, h, d);
    const m = new THREE.MeshStandardMaterial({
      map: tex,
      color: d.roadTint,
      roughness: d.wet > 0.5 ? 1 : lerp(0.93, 0.6, d.wet),
      metalness: 0,
      envMapIntensity: d.wet > 0.5 ? 0.6 : 0.75,
    });
    if (this.q !== "low") {
      m.normalMap = normalFrom(this.A.img.asphalt, 512, d.wet > 0.5 ? 0.5 : 1.7);
      m.normalMap.repeat.set(2, 2);
    }
    if (d.wet > 0.5) m.roughnessMap = noiseTexture(256, 0.17, 0.72, 7, 3);
    const road = new THREE.Mesh(g, m);
    road.receiveShadow = true;
    this.group.add(road);

    // curb
    const B = new Batch();
    const [c0, c1] = d.curb.map((c) => new THREE.Color(c));
    const plain = new THREE.Color(d.kind === "snow" ? 0xd8dee8 : d.kind === "city" ? 0x55586a : 0x9a9a96);
    const mark = (i: number) => {
      let q = 0;
      for (let o = -5; o <= 5; o++) q = Math.max(q, Math.abs(T.k[(i + o + T.n) % T.n]));
      return q > 0.0085;
    };
    for (let i = 0; i < T.n; i++) {
      const j = (i + 1) % T.n;
      const curved = mark(i);
      const c = curved ? (i % 2 ? c0 : c1) : plain;
      for (const s of [1, -1]) {
        const P = (q: number, o: number, y: number): V3 => [T.x[q] - T.tz[q] * o * s, T.y[q] + y, T.z[q] + T.tx[q] * o * s];
        const [a, b, e, f] = [P(i, h - 0.02, 0.012), P(i, h + 1.15, curved ? 0.075 : 0.03), P(j, h + 1.15, curved ? 0.075 : 0.03), P(j, h - 0.02, 0.012)];
        if (s > 0) B.quad(a, b, e, f, c);
        else B.quad(f, e, b, a, c);
      }
    }
    const curb = new THREE.Mesh(B.build(), new THREE.MeshLambertMaterial({ vertexColors: true }));
    curb.receiveShadow = true;
    this.group.add(curb);

    // bahu jalan
    const tile = d.ground.tile;
    for (const s of [1, -1]) {
      const cols: [number, number][] = [[h + 1.1, 0.02], [T.wall + 0.5, 0.0], [T.wall + 3.5, -0.1], [T.wall + 9, -0.75]];
      const sg = this.strip(s > 0 ? cols : cols.map(([a, b]) => [-a, b] as [number, number]).reverse(), (_s, _d, x, z) => [x / tile, z / tile]);
      const p = sg.getAttribute("position");
      const col = new Float32Array(p.count * 3);
      const mix = new Float32Array(p.count);
      for (let i = 0; i < p.count; i++) {
        const v = this.shade(p.getX(i), p.getZ(i), p.getY(i));
        col.set([v, v, v], i * 3);
        mix[i] = this.mixAt(p.getX(i), p.getZ(i), 0, 0, T.wall);
      }
      sg.setAttribute("color", new THREE.BufferAttribute(col, 3));
      sg.setAttribute("mixv", new THREE.BufferAttribute(mix, 1));
      const sm = new THREE.Mesh(sg, this.groundMaterial());
      sm.receiveShadow = true;
      this.group.add(sm);
    }
  }

  // ----------------------------------------------------------------- pembatas
  private buildWalls() {
    const T = this.track;
    const night = this.def.night;
    const B = new Batch();
    const N = new Batch();
    const H = 1.02;
    const per = Math.round(T.len / 32);
    const grey = new THREE.Color(this.def.kind === "snow" ? 0xe8eef6 : 0xb8b8b4);
    for (let i = 0; i < T.n; i++) {
      const j = (i + 1) % T.n;
      const u0 = ((i * T.step) / T.len) * per;
      const u1 = (((i + 1) * T.step) / T.len) * per;
      for (const s of [1, -1]) {
        const P = (q: number, o: number, y: number): V3 => [T.x[q] - T.tz[q] * o * s, T.y[q] + y, T.z[q] + T.tx[q] * o * s];
        const w = T.wall;
        const [a, b] = s > 0 ? [j, i] : [i, j];
        const [ua, ub] = s > 0 ? [-u1, -u0] : [u0, u1];
        B.quad(P(a, w, -0.1), P(b, w, -0.1), P(b, w + 0.06, H), P(a, w + 0.06, H), WHITE, [[ua, 0], [ub, 0], [ub, 1], [ua, 1]]);
        N.quad(P(a, w + 0.06, H), P(b, w + 0.06, H), P(b, w + 0.36, H), P(a, w + 0.36, H), grey);
        N.quad(P(b, w + 0.42, -0.6), P(a, w + 0.42, -0.6), P(a, w + 0.36, H), P(b, w + 0.36, H), grey);
      }
    }
    const tex = wallTexture();
    const m = new THREE.MeshLambertMaterial({ map: tex, side: THREE.DoubleSide });
    if (night > 0.5) {
      m.emissive.set(0xffffff);
      m.emissiveMap = tex;
      m.emissiveIntensity = 0.42;
    }
    const wall = new THREE.Mesh(B.build(), m);
    wall.receiveShadow = true;
    this.group.add(wall);
    const back = new THREE.Mesh(N.build(), new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide }));
    back.castShadow = this.q === "high";
    this.group.add(back);

    // papan panah tikungan
    const C = new Batch();
    let i = 0;
    while (i < T.n) {
      if (Math.abs(T.k[i]) > 0.0135) {
        let e = i;
        while (e < T.n && Math.abs(T.k[e]) > 0.0135) e++;
        const sg = Math.sign(T.k[Math.floor((i + e) / 2) % T.n]);
        const step = Math.max(4, Math.round(9 / T.step));
        for (let q = i; q <= e; q += step) {
          const k = q % T.n;
          // sisi luar: belok kiri (k>0) → kanan (+)
          const o = (T.wall + 0.7) * sg;
          const c = [T.x[k] - T.tz[k] * o, T.y[k], T.z[k] + T.tx[k] * o];
          const tw = 1.5;
          const P = (a: number, y: number): V3 => [c[0] + T.tx[k] * a * tw, c[1] + y, c[2] + T.tz[k] * a * tw];
          // panah menunjuk searah laju lintasan
          if (sg > 0) C.quad(P(1, 1.15), P(-1, 1.15), P(-1, 2.6), P(1, 2.6), WHITE, [[1, 0], [0, 0], [0, 1], [1, 1]]);
          else C.quad(P(-1, 1.15), P(1, 1.15), P(1, 2.6), P(-1, 2.6), WHITE, [[0, 0], [1, 0], [1, 1], [0, 1]]);
        }
        i = e + 1;
      } else i++;
    }
    if (!C.empty) {
      const ct = chevronTexture();
      const cm = new THREE.MeshLambertMaterial({ map: ct, side: THREE.DoubleSide, emissive: 0xffffff, emissiveMap: ct, emissiveIntensity: 0.12 + night * 0.6 });
      this.group.add(new THREE.Mesh(C.build(), cm));
    }
  }

  private props = new Batch();

  private gantry(s: number, title: string, sub: string) {
    const T = this.track;
    const p = T.at(s);
    const w = T.wall + 0.9;
    const P = (d: number, y: number, f: number): V3 => [p.x - p.tz * d + p.tx * f, p.y + y, p.z + p.tx * d + p.tz * f];
    for (const q of [1, -1]) {
      for (const f of [-0.45, 0.45]) {
        const c = P(w * q, 3.6, f);
        this.props.box(c[0], c[1], c[2], 0.24, 7.4, 0.24, p.a, 0x1a1a1e);
      }
      for (let i = 0; i < 6; i++) {
        const c = P(w * q, 0.8 + i * 1.15, 0);
        this.props.box(c[0], c[1], c[2], 0.14, 0.12, 1.1, p.a, 0xe0a436, i % 2 ? 0.8 : -0.8);
      }
    }
    const c = P(0, 6.55, 0);
    this.props.box(c[0], c[1], c[2], w * 2, 1.75, 0.9, p.a, 0x121215);
    const B = new Batch();
    const y0 = 5.75;
    const y1 = 7.35;
    B.quad(P(-w, y0, -0.47), P(w, y0, -0.47), P(w, y1, -0.47), P(-w, y1, -0.47), WHITE);
    B.quad(P(w, y0, 0.47), P(-w, y0, 0.47), P(-w, y1, 0.47), P(w, y1, 0.47), WHITE);
    const t = bannerTexture(title, sub);
    const m = new THREE.MeshLambertMaterial({ map: t, side: THREE.DoubleSide, emissive: 0xffffff, emissiveMap: t, emissiveIntensity: 0.15 + this.def.night * 0.6 });
    const mesh = new THREE.Mesh(B.build(), m);
    this.group.add(mesh);
  }

  private stands = new Batch();
  /** Tribun penonton menghadap lintasan. */
  private stand(s: number, side: number, len: number, off = 5) {
    const T = this.track;
    const p = T.at(s);
    const w = (T.wall + off) * side;
    const P = (d: number, y: number, f: number): V3 => [p.x - p.tz * d + p.tx * f, p.y + y, p.z + p.tx * d + p.tz * f];
    const o = (q: number) => w + q * side;
    const L = len / 2;
    const reps = len / 21;
    const f0 = side > 0 ? L : -L;
    this.stands.quad(P(o(0), 1.3, f0), P(o(0), 1.3, -f0), P(o(9), 7, -f0), P(o(9), 7, f0), WHITE, [[0, 0], [reps, 0], [reps, 0.72], [0, 0.72]]);
    const at = (d: number, y: number, f: number, sx: number, sy: number, sz: number, c: number) => {
      const q = P(o(d), y, f);
      this.props.box(q[0], q[1], q[2], sx, sy, sz, p.a, c);
    };
    at(0, 0.6, 0, 0.3, 1.5, len, 0x17171b);
    at(9.2, 3.5, 0, 0.4, 7.2, len, 0x2a2a31);
    for (const e of [-L, L]) {
      at(4.6, 2, e, 9.2, 4, 0.3, 0x1f1f25);
      at(4.6, 4.05, e, 9.3, 0.18, 0.42, 0xe0a436);
    }
    // atap
    at(4.4, 10.1, 0, 11.6, 0.22, len + 2, 0x9a9da6);
    at(-1.4, 9.95, 0, 0.25, 0.6, len + 2, 0xe0a436);
    for (let e = -L; e <= L + 0.1; e += len / 4) at(9, 8.5, e, 0.26, 3.4, 0.26, 0x2a2a30);
    this.zones.push({ x: P(o(5), 0, 0)[0], z: P(o(5), 0, 0)[2], r: L + 3 });
  }

  private buildStart() {
    const T = this.track;
    const d = this.def;
    // garis start kotak-kotak + slot grid
    const x = canvas(512, 64);
    for (let i = 0; i < 32; i++)
      for (let j = 0; j < 4; j++) {
        x.fillStyle = (i + j) % 2 ? "#f2f2ee" : "#101012";
        x.fillRect(i * 16, j * 16, 16, 16);
      }
    const L = new Batch();
    const p = T.at(0);
    const P = (dd: number, f: number, y = 0.02): V3 => {
      const q = T.at(f, dd);
      return [q.x, q.y + y, q.z];
    };
    L.quad(P(-T.half, -0.9), P(T.half, -0.9), P(T.half, 0.9), P(-T.half, 0.9), WHITE);
    const lm = new THREE.MeshLambertMaterial({ map: toTex(x, true, false), polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2, side: THREE.DoubleSide });
    const line = new THREE.Mesh(L.build(), lm);
    line.receiveShadow = true;
    this.group.add(line);
    const G = new Batch();
    for (let i = 0; i < 6; i++) {
      const f = -(6 + i * 7.5) + 2.9;
      const dd = i % 2 ? -3.4 : 3.4;
      G.quad(P(dd - 1.3, f), P(dd + 1.3, f), P(dd + 1.3, f + 0.16), P(dd - 1.3, f + 0.16), WHITE);
      for (const e of [-1.3, 1.18]) G.quad(P(dd + e, f - 1.4), P(dd + e + 0.12, f - 1.4), P(dd + e + 0.12, f), P(dd + e, f), WHITE);
    }
    this.group.add(new THREE.Mesh(G.build(), new THREE.MeshLambertMaterial({ color: 0xf2f2ee, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2, side: THREE.DoubleSide })));
    void p;
    this.gantry(0, "INSANTAMA RACING", `${d.name.toUpperCase()}  •  WIDODO GURU SDIT INSANTAMA`);
    this.gantry(T.len * 0.52, "AYO, SEMANGAT!", "SETENGAH PUTARAN LAGI");

    this.stand(26, 1, 46);
    if (d.kind !== "beach") this.stand(26, -1, 46);
    if (d.kind === "school" || d.kind === "city") this.stand(T.len * 0.52 + 30, 1, 34);
  }

  private finishProps() {
    if (!this.props.empty) {
      const m = new THREE.Mesh(this.props.build(), new THREE.MeshLambertMaterial({ vertexColors: true }));
      m.castShadow = this.q !== "low";
      m.receiveShadow = true;
      this.group.add(m);
    }
    if (!this.stands.empty) {
      const n = this.def.night > 0.5;
      const m = new THREE.Mesh(
        this.stands.build(),
        new THREE.MeshLambertMaterial({ map: this.A.tex.crowd, side: THREE.DoubleSide, ...(n ? { emissive: 0xffffff, emissiveMap: this.A.tex.crowd, emissiveIntensity: 0.3 } : {}) })
      );
      this.group.add(m);
    }
  }

  // ----------------------------------------------------------------- penempatan
  private free(x: number, z: number, r: number) {
    for (const q of this.zones) if (Math.hypot(q.x - x, q.z - z) < q.r + r) return false;
    return true;
  }

  private scatter(count: number, min: number, max: number, pow: number, ok?: (x: number, z: number, y: number) => boolean) {
    const T = this.track;
    const out: { x: number; y: number; z: number; r: number }[] = [];
    let guard = count * 8;
    while (out.length < count && guard-- > 0) {
      const s = this.r() * T.len;
      const d = (T.wall + min + Math.pow(this.r(), pow) * (max - min)) * (this.r() > 0.5 ? 1 : -1);
      const p = T.at(s, d);
      if (T.distanceTo(p.x, p.z, 3) < T.wall + min - 0.4) continue;
      if (!this.free(p.x, p.z, 1.5)) continue;
      const y = this.height(p.x, p.z);
      if (ok && !ok(p.x, p.z, y)) continue;
      out.push({ x: p.x, y, z: p.z, r: this.r() });
    }
    return out;
  }

  private billboards(tex: THREE.Texture, w: number, h: number, uv: [number, number, number, number], pts: { x: number; y: number; z: number; r: number }[], smin: number, smax: number, tint = 0xffffff, sink = 0.15, shadow = true) {
    if (!pts.length) return;
    const { m, depth } = billboardMaterial(tex, this.sunDir, tint);
    const g = billboardGeometry(w, h, uv);
    const mesh = new THREE.InstancedMesh(g, m, pts.length);
    const M = new THREE.Matrix4();
    const c = new THREE.Color();
    pts.forEach((p, i) => {
      const s = lerp(smin, smax, p.r);
      const flat = 0.9 + ((p.r * 7.13) % 1) * 0.25;
      M.makeScale(s * flat, s, s * flat).setPosition(p.x, p.y - sink * s, p.z);
      mesh.setMatrixAt(i, M);
      const v = 0.8 + ((p.r * 13.7) % 1) * 0.3;
      mesh.setColorAt(i, c.setRGB(v * (0.94 + ((p.r * 3.3) % 1) * 0.12), v, v * 0.96));
    });
    mesh.frustumCulled = false;
    mesh.castShadow = shadow && this.q !== "low";
    mesh.customDepthMaterial = depth;
    this.group.add(mesh);
  }

  private n(hi: number, mid: number, lo: number) {
    return this.q === "high" ? hi : this.q === "medium" ? mid : lo;
  }

  private rocks(count: number, min: number, max: number, smin: number, smax: number, color: number) {
    const g = new THREE.IcosahedronGeometry(1, 1);
    const p = g.getAttribute("position") as THREE.BufferAttribute;
    for (let i = 0; i < p.count; i++) {
      const [x, y, z] = [p.getX(i), p.getY(i), p.getZ(i)];
      const k = 0.72 + noise2(x * 2.1 + 9, y * 2.1 + z * 1.7 + 4) * 0.6;
      p.setXYZ(i, x * k * 1.25, y * k * 0.78, z * k);
    }
    g.computeVertexNormals();
    const pts = this.scatter(count, min, max, 1.6);
    const mesh = new THREE.InstancedMesh(g, new THREE.MeshLambertMaterial({ color, map: this.A.tex.rock }), pts.length);
    const M = new THREE.Matrix4();
    pts.forEach((q, i) => {
      const s = lerp(smin, smax, q.r * q.r);
      M.compose(new THREE.Vector3(q.x, q.y + s * 0.15, q.z), new THREE.Quaternion().setFromEuler(new THREE.Euler(q.r * 0.6, q.r * 40, 0)), new THREE.Vector3(s, s, s));
      mesh.setMatrixAt(i, M);
    });
    mesh.castShadow = this.q !== "low";
    mesh.receiveShadow = true;
    mesh.frustumCulled = false;
    this.group.add(mesh);
  }

  // ----------------------------------------------------------------- LEVEL 1
  private school() {
    const T = this.track;
    const F = new Batch();
    const G = new Batch();
    const facade = (s: number, side: number, off: number, len: number, tall: number) => {
      const p = T.at(s, (T.wall + off) * side);
      if (T.distanceTo(p.x, p.z) < T.wall + 16) return;
      const y = this.height(p.x, p.z);
      const P = (f: number, d: number, h: number): V3 => [p.x + p.tx * f - p.tz * d * side, y - 1.2 + h, p.z + p.tz * f + p.tx * d * side];
      const L = len / 2;
      const f0 = side > 0 ? L : -L;
      const reps = Math.max(1, Math.round(len / 22));
      const uv: V2[] = [[0, 0], [reps, 0], [reps, 1], [0, 1]];
      F.quad(P(f0, 0, 0), P(-f0, 0, 0), P(-f0, 0, tall), P(f0, 0, tall), WHITE, uv);
      F.quad(P(-f0, 14, 0), P(f0, 14, 0), P(f0, 14, tall), P(-f0, 14, tall), WHITE, uv);
      F.quad(P(-f0, 0, 0), P(-f0, 14, 0), P(-f0, 14, tall), P(-f0, 0, tall), WHITE, [[0, 0], [0.6, 0], [0.6, 1], [0, 1]]);
      F.quad(P(f0, 14, 0), P(f0, 0, 0), P(f0, 0, tall), P(f0, 14, tall), WHITE, [[0, 0], [0.6, 0], [0.6, 1], [0, 1]]);
      G.quad(P(f0 * 0.42, -0.35, tall - 3.6), P(-f0 * 0.42, -0.35, tall - 3.6), P(-f0 * 0.42, -0.35, tall - 0.5), P(f0 * 0.42, -0.35, tall - 0.5), WHITE);
      // atap limasan
      const e = 1.6;
      const roof = new THREE.Color(0x9a4a32);
      const [a, b, c, d] = [P(f0 + Math.sign(f0) * e, -e, tall), P(-f0 - Math.sign(f0) * e, -e, tall), P(-f0 - Math.sign(f0) * e, 14 + e, tall), P(f0 + Math.sign(f0) * e, 14 + e, tall)];
      const r1 = P(f0 * 0.72, 7, tall + 4.2);
      const r2 = P(-f0 * 0.72, 7, tall + 4.2);
      const R = this.roofs;
      R.quad(a, b, r2, r1, roof);
      R.quad(c, d, r1, r2, roof);
      R.quad(b, c, r2, r2, roof);
      R.quad(d, a, r1, r1, roof);
      this.zones.push({ x: P(0, 7, 0)[0], z: P(0, 7, 0)[2], r: L * 0.92 });
    };
    facade(70, -1, 34, 66, 12.5);
    facade(T.len * 0.93, 1, 30, 60, 12.5);
    facade(T.len * 0.2, -1, 36, 56, 12.5);
    facade(T.len * 0.42, -1, 34, 62, 12.5);
    facade(T.len * 0.63, 1, 40, 52, 12.5);
    facade(T.len * 0.78, 1, 30, 60, 12.5);
    this.mosque(T.at(T.len * 0.3, T.wall + 46));
    this.group.add(this.shadowed(new THREE.Mesh(F.build(), new THREE.MeshLambertMaterial({ map: this.A.tex.school }))));
    this.group.add(this.shadowed(new THREE.Mesh(this.roofs.build(), new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide }))));
    this.group.add(new THREE.Mesh(G.build(), new THREE.MeshLambertMaterial({ map: schoolSign(), side: THREE.DoubleSide })));
    this.flagpole(T.at(52, -(T.wall + 2.4)));

    this.billboards(this.A.tex.tree, 7.4, 11.1, [0, 0, 1, 1], this.scatter(this.n(330, 210, 110), 3.4, 150, 1.9), 0.8, 1.55);
    this.billboards(this.A.tex.tree, 4.2, 2.6, [0.03, 0.44, 0.97, 0.98], this.scatter(this.n(240, 130, 50), 1.6, 26, 2), 0.6, 1.15, 0xe6f2d8, 0.12, false);
    this.finishProps();
  }

  private roofs = new Batch();
  private shadowed(m: THREE.Mesh) {
    m.castShadow = this.q !== "low";
    m.receiveShadow = true;
    return m;
  }

  private mosque(p: { x: number; z: number; a: number }) {
    const y = this.height(p.x, p.z) - 1;
    const b = this.props;
    const cs = Math.cos(p.a);
    const sn = Math.sin(p.a);
    const at = (a: number, c: number): [number, number] => [p.x + a * cs + c * sn, p.z - a * sn + c * cs];
    const box = (a: number, c: number, h: number, sx: number, sy: number, sz: number, col: number) => {
      const [x, z] = at(a, c);
      b.box(x, y + h, z, sx, sy, sz, p.a, col);
    };
    box(0, 0, 4.5, 22, 9, 22, 0xf3efe4);
    box(0, 0, 9.3, 23.4, 0.7, 23.4, 0x2f8a5b);
    box(0, 0, 11, 11, 3, 11, 0xf3efe4);
    for (let i = -2; i <= 2; i++) for (const s of [1, -1]) {
      box(i * 4, s * 11.05, 4, 1.9, 5, 0.2, 0x2a6f8a);
      box(s * 11.05, i * 4, 4, 0.2, 5, 1.9, 0x2a6f8a);
    }
    const dome = new THREE.LatheGeometry([[0, 7.4], [0.16, 6.2], [0.5, 5.6], [2.2, 4.8], [4.2, 3.3], [5, 1.6], [4.7, 0]].reverse().map(([r, h]) => new THREE.Vector2(r, h)), 24);
    b.geo(dome, new THREE.Matrix4().makeTranslation(p.x, y + 12.4, p.z), 0xe3b04a);
    for (const [a, c] of [[14, 14], [-14, 14]]) {
      const [x, z] = at(a, c);
      b.geo(new THREE.CylinderGeometry(1.2, 1.6, 24, 12), new THREE.Matrix4().makeTranslation(x, y + 12, z), 0xf3efe4);
      b.geo(new THREE.CylinderGeometry(1.9, 1.9, 0.8, 12), new THREE.Matrix4().makeTranslation(x, y + 19, z), 0x2f8a5b);
      const md = dome.clone().scale(0.34, 0.42, 0.34);
      b.geo(md, new THREE.Matrix4().makeTranslation(x, y + 24, z), 0xe3b04a);
    }
    this.zones.push({ x: p.x, z: p.z, r: 21 });
  }

  private flagpole(p: { x: number; z: number; a: number }) {
    const y = this.height(p.x, p.z);
    this.props.box(p.x, y + 5.5, p.z, 0.12, 11, 0.12, 0, 0xe8e8ea);
    const x = canvas(64, 64);
    x.fillStyle = "#d3161c";
    x.fillRect(0, 0, 64, 32);
    x.fillStyle = "#fafafa";
    x.fillRect(0, 32, 64, 32);
    const g = new THREE.PlaneGeometry(3.6, 2.4, 14, 4);
    g.translate(1.85, 0, 0);
    this.flag = new THREE.Mesh(g, new THREE.MeshLambertMaterial({ map: toTex(x, true, false), side: THREE.DoubleSide }));
    this.flag.position.set(p.x, y + 9.7, p.z);
    this.flag.rotation.y = p.a + 0.4;
    this.flag.userData.base = (g.getAttribute("position").array as Float32Array).slice();
    this.group.add(this.flag);
  }

  // ----------------------------------------------------------------- LEVEL 2
  private beach() {
    const T = this.track;
    // laut
    const wn = noiseTexture(256, 0.2, 0.8, 9, 6);
    const nrm = normalFrom(wn.image as HTMLCanvasElement, 256, 3.2);
    nrm.repeat.set(170, 170);
    this.water = new THREE.MeshStandardMaterial({ color: 0x0e6f86, roughness: 0.16, metalness: 0.12, normalMap: nrm, envMapIntensity: 1.15 });
    this.water.normalScale.set(0.55, 0.55);
    const sea = new THREE.Mesh(new THREE.PlaneGeometry(2600, 2600), this.water);
    sea.rotation.x = -Math.PI / 2;
    sea.position.set(1330 + 30, -1.55, 0);
    this.group.add(sea);
    // busa di garis pantai
    const x = canvas(256, 64);
    const r = rng(8);
    for (let i = 0; i < 520; i++) {
      const e = r();
      x.fillStyle = `rgba(255,255,255,${0.06 + 0.24 * (1 - Math.abs(e - 0.5) * 2)})`;
      x.beginPath();
      x.ellipse(r() * 256, 8 + e * 48, 3 + r() * 16, 1 + r() * 4, 0, 0, 7);
      x.fill();
    }
    const F = new Batch();
    const zs = -520;
    for (let i = 0; i < 100; i++) {
      const z0 = zs + i * 12;
      const line = (z: number) => {
        let q = 30;
        while (q < 110 && this.height(q, z) > -1.5) q += 0.8;
        return q;
      };
      const a = line(z0);
      const b = line(z0 + 12);
      if (a > 108 || b > 108) continue;
      F.quad([a - 2.2, -1.42, z0], [a - 2.2 + (b - a), -1.42, z0 + 12], [b + 3, -1.42, z0 + 12], [a + 3, -1.42, z0], WHITE, [[i * 0.5, 0], [i * 0.5 + 0.5, 0], [i * 0.5 + 0.5, 1], [i * 0.5, 1]]);
    }
    const foam = new THREE.Mesh(F.build(), new THREE.MeshLambertMaterial({ map: toTex(x), transparent: true, depthWrite: false, side: THREE.DoubleSide }));
    this.group.add(foam);

    // payung pantai & gazebo
    const cols = [0xe63b2e, 0xf2b632, 0x1f8fd6, 0xf5f3ea, 0x2fa56a];
    const cone = new THREE.ConeGeometry(1.7, 0.75, 10);
    for (let i = 0; i < 34; i++) {
      const z = -190 + this.r() * 400;
      const px = 19 + this.r() * 16;
      if (T.distanceTo(px, z) < T.wall + 4) continue;
      const y = this.height(px, z);
      this.props.box(px, y + 1.1, z, 0.07, 2.4, 0.07, 0, 0xefe9da);
      this.props.geo(cone, new THREE.Matrix4().makeRotationZ(0.12).setPosition(px, y + 2.45, z), cols[i % 5]);
      this.props.box(px + 1.3, y + 0.24, z, 0.7, 0.12, 2, 0.3, cols[(i + 2) % 5]);
    }
    const thatch = new THREE.ConeGeometry(4.6, 2.9, 4);
    thatch.rotateY(Math.PI / 4);
    for (const q of this.scatter(9, 9, 34, 1, (_x, _z, y) => y > -0.6)) {
      const a = q.r * 6;
      for (const [i, j] of [[2, 2], [2, -2], [-2, 2], [-2, -2]]) this.props.box(q.x + i * Math.cos(a) + j * Math.sin(a), q.y + 1.5, q.z - i * Math.sin(a) + j * Math.cos(a), 0.2, 3.2, 0.2, a, 0x6b4a2c);
      this.props.box(q.x, q.y + 0.5, q.z, 4.6, 0.25, 4.6, a, 0x8a6238);
      this.props.geo(thatch, new THREE.Matrix4().makeRotationY(a).setPosition(q.x, q.y + 4.3, q.z), 0xb08a4e);
      this.zones.push({ x: q.x, z: q.z, r: 4 });
    }
    // perahu layar
    for (let i = 0; i < 8; i++) {
      const bx = 130 + this.r() * 170;
      const bz = -260 + i * 78 + this.r() * 30;
      const a = this.r() * 6;
      this.props.box(bx, -1, bz, 1.5, 1, 7, a, 0xf2efe6);
      this.props.box(bx, 3.6, bz, 0.14, 8.5, 0.14, a, 0x5a4028);
      const c = new THREE.Color(cols[i % 5]);
      const P = (f: number, h: number): V3 => [bx + Math.sin(a) * f, h, bz + Math.cos(a) * f];
      this.roofs.quad(P(0.2, 0.2), P(3.4, 0.3), P(0.3, 7.6), P(0.3, 7.6), c);
      this.roofs.quad(P(-0.2, 0.2), P(-2.6, 0.3), P(-0.2, 6.4), P(-0.2, 6.4), new THREE.Color(0xf6f3ea));
    }
    this.group.add(new THREE.Mesh(this.roofs.build(), new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide })));

    this.billboards(this.A.tex.palm, 6.4, 11.4, [0, 0, 1, 1], this.scatter(this.n(330, 210, 120), 2.8, 130, 1.8, (x, _z, y) => y > -0.7 && x < 52), 0.8, 1.35, 0xffffff, 0.35);
    this.billboards(this.A.tex.tree, 4.2, 2.6, [0.03, 0.44, 0.97, 0.98], this.scatter(this.n(150, 80, 30), 8, 70, 1.4, (x) => x < 8), 0.7, 1.5, 0xe2dfb8, 0.12, false);
    this.finishProps();
  }

  // ----------------------------------------------------------------- LEVEL 3
  private volcano() {
    this.rocks(this.n(260, 170, 80), 1.4, 120, 0.4, 3.6, 0xb89a86);
    this.billboards(this.A.tex.tree, 4.2, 2.6, [0.03, 0.44, 0.97, 0.98], this.scatter(this.n(420, 240, 100), 1.4, 90, 1.7), 0.35, 1.05, 0xf0c08a, 0.1, false);
    this.billboards(this.A.tex.pine, 5.2, 9.2, [0.05, 0.03, 0.95, 0.97], this.scatter(this.n(70, 40, 18), 26, 160, 1.2), 0.8, 1.3, 0x8f8a70);
    // tenda dan jip wisata
    const cols = [0xd96a2a, 0x2f7f9a, 0xe0b23c, 0x9a2f2f];
    for (const q of this.scatter(14, 5, 26, 1.2)) {
      const a = q.r * 6;
      const c = cols[Math.floor(q.r * 4)];
      if (q.r > 0.5) {
        const t = new THREE.ConeGeometry(2.4, 2.1, 4);
        this.props.geo(t, new THREE.Matrix4().makeRotationY(a).setPosition(q.x, q.y + 0.95, q.z), c);
      } else {
        this.props.box(q.x, q.y + 0.85, q.z, 1.8, 0.8, 4, a, c);
        this.props.box(q.x - Math.sin(a) * 0.5, q.y + 1.55, q.z - Math.cos(a) * 0.5, 1.7, 0.8, 2.3, a, 0x23262a);
        for (const [i, j] of [[0.85, 1.3], [-0.85, 1.3], [0.85, -1.3], [-0.85, -1.3]])
          this.props.geo(new THREE.CylinderGeometry(0.45, 0.45, 0.3, 12).rotateZ(Math.PI / 2), new THREE.Matrix4().makeRotationY(a).setPosition(q.x + i * Math.cos(a) + j * Math.sin(a), q.y + 0.42, q.z - i * Math.sin(a) + j * Math.cos(a)), 0x111111);
      }
    }
    this.finishProps();
  }

  // ----------------------------------------------------------------- LEVEL 4
  private city() {
    const T = this.track;
    const lampPts: { p: ReturnType<Track["at"]>; side: number }[] = [];
    const gap = 27;
    for (let s = 6; s < T.len - 8; s += gap) lampPts.push({ p: T.at(s), side: Math.floor(s / gap) % 2 ? 1 : -1 });
    const glows: { x: number; y: number; z: number; s: number; c: THREE.Color }[] = [];
    const pools = new Batch();
    for (const { p, side } of lampPts) {
      const w = (T.wall + 0.9) * side;
      const X = (d: number): [number, number] => [p.x - p.tz * d, p.z + p.tx * d];
      const [px, pz] = X(w);
      this.props.box(px, p.y + 4, pz, 0.16, 8.4, 0.16, p.a, 0x3a3d48);
      const [ax, az] = X(w - 1.5 * side);
      this.props.box(ax, p.y + 8.1, az, 3.2, 0.12, 0.14, p.a, 0x3a3d48);
      const [hx, hz] = X(w - 2.9 * side);
      this.props.box(hx, p.y + 8.05, hz, 0.9, 0.12, 0.34, p.a, 0xfff2d8);
      const c = new THREE.Color(1, 0.74, 0.42);
      glows.push({ x: hx, y: p.y + 7.95, z: hz, s: 5.2, c: c.clone().multiplyScalar(0.85) });
      const [cx, cz] = X(w - 5.2 * side);
      const R = 9.5;
      pools.quad([cx - R, p.y + 0.035, cz + R], [cx + R, p.y + 0.035, cz + R], [cx + R, p.y + 0.035, cz - R], [cx - R, p.y + 0.035, cz - R], c);
    }
    const pm = new THREE.MeshBasicMaterial({ map: getGlow(), vertexColors: true, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, opacity: 0.33, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 });
    const pool = new THREE.Mesh(pools.build(), pm);
    pool.renderOrder = 1;
    this.group.add(pool);

    // gedung
    // Monas menjadi titik pandang di ujung lurusan start
    this.monas({ x: 14, z: 326 });
    for (let z = 238; z < 310; z += 12) this.zones.push({ x: 8, z, r: 19 });
    const variants: [number, number, number][] = [[20, 46, 20], [24, 78, 22], [18, 30, 24], [28, 112, 26], [22, 60, 18]];
    const spots: { x: number; z: number; a: number; v: number; r: number }[] = [];
    const tryPut = (s: number, side: number, off: number, v: number) => {
      const w = variants[v];
      const p = T.at(s, (T.wall + off + w[2] / 2) * side);
      const rad = Math.hypot(w[0], w[2]) / 2;
      if (T.distanceTo(p.x, p.z, 2) < T.wall + rad * 0.8 + 3) return;
      if (!this.free(p.x, p.z, rad * 0.72)) return;
      this.zones.push({ x: p.x, z: p.z, r: rad * 0.72 });
      spots.push({ x: p.x, z: p.z, a: p.a, v, r: this.r() });
    };
    for (const [off, step] of [[9, 25], [42, 31], [84, 40]] as [number, number][])
      for (let s = 0; s < T.len; s += step) for (const side of [1, -1]) tryPut(s + this.r() * 6, side, off + this.r() * 5, Math.floor(this.r() * 5));
    const tx = [windowTexture(1), windowTexture(2)];
    variants.forEach((v, vi) => {
      const list = spots.filter((q) => q.v === vi);
      if (!list.length) return;
      const g = new THREE.BoxGeometry(v[0], v[1], v[2]);
      g.translate(0, v[1] / 2, 0);
      const uv = g.getAttribute("uv") as THREE.BufferAttribute;
      const n = g.getAttribute("normal");
      for (let i = 0; i < uv.count; i++) {
        const w = Math.abs(n.getX(i)) > 0.5 ? v[2] : v[0];
        if (Math.abs(n.getY(i)) > 0.5) uv.setXY(i, 0.01, 0.005);
        else uv.setXY(i, uv.getX(i) * Math.max(1, Math.round(w / 9)), (uv.getY(i) * Math.round(v[1] / 2.7)) / 32);
      }
      const t = tx[vi % 2];
      const m = new THREE.MeshLambertMaterial({ map: t.map, emissive: 0xffffff, emissiveMap: t.em, emissiveIntensity: 1.15 });
      const mesh = new THREE.InstancedMesh(g, m, list.length);
      const M = new THREE.Matrix4();
      const c = new THREE.Color();
      list.forEach((q, i) => {
        M.makeRotationY(q.a).scale(new THREE.Vector3(1, 0.8 + q.r * 0.5, 1)).setPosition(q.x, -0.4, q.z);
        mesh.setMatrixAt(i, M);
        mesh.setColorAt(i, c.setHSL(0.6 + q.r * 0.08, 0.2, 0.55 + q.r * 0.3));
        if (v[1] > 50) glows.push({ x: q.x, y: v[1] * (0.8 + q.r * 0.5) + 1, z: q.z, s: 6, c: new THREE.Color(0.9, 0.12, 0.08) });
      });
      mesh.frustumCulled = false;
      this.group.add(mesh);
    });

    // papan neon
    const N = new Batch();
    let k = 0;
    for (let s = 40; s < T.len - 30; s += 62) {
      const side = k % 2 ? 1 : -1;
      const p = T.at(s, (T.wall + 5) * side);
      if (T.distanceTo(p.x, p.z) < T.wall + 3.5) { k++; continue; }
      const i = k % 8;
      const [u, v] = [(i % 2) * 0.5, 1 - Math.floor(i / 2) * 0.25];
      const uv: V2[] = [[u, v - 0.25], [u + 0.5, v - 0.25], [u + 0.5, v], [u, v]];
      // menghadap pengemudi yang datang
      const an = p.a + 0.42 * side;
      const [rx, rz] = [-Math.cos(an), Math.sin(an)];
      const y = 5.2;
      const w = 4.6;
      N.quad([p.x - rx * w, y, p.z - rz * w], [p.x + rx * w, y, p.z + rz * w], [p.x + rx * w, y + 4.6, p.z + rz * w], [p.x - rx * w, y + 4.6, p.z - rz * w], WHITE, uv);
      this.props.box(p.x + p.tx * 0.3, 2.6, p.z + p.tz * 0.3, 0.4, 5.4, 0.4, p.a, 0x23252e);
      const cl = [new THREE.Color(0.2, 0.55, 1), new THREE.Color(1, 0.6, 0.12), new THREE.Color(1, 0.2, 0.55), new THREE.Color(0.2, 1, 0.5)][k % 4];
      glows.push({ x: p.x, y: y + 2.3, z: p.z, s: 13, c: cl.multiplyScalar(0.2) });
      k++;
    }
    this.group.add(new THREE.Mesh(N.build(), new THREE.MeshBasicMaterial({ map: neonAtlas(), side: THREE.DoubleSide, toneMapped: false })));

    // garis lampu di atas pembatas
    const E = new Batch();
    for (let i = 0; i < T.n; i++) {
      const j = (i + 1) % T.n;
      for (const s of [1, -1]) {
        const P = (q: number, o: number, h: number): V3 => [T.x[q] - T.tz[q] * o * s, T.y[q] + h, T.z[q] + T.tx[q] * o * s];
        E.quad(P(i, T.wall + 0.05, 1.03), P(j, T.wall + 0.05, 1.03), P(j, T.wall + 0.05, 1.11), P(i, T.wall + 0.05, 1.11), s > 0 ? new THREE.Color(0.1, 0.5, 1) : new THREE.Color(1, 0.6, 0.12));
      }
    }
    this.group.add(new THREE.Mesh(E.build(), new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide, toneMapped: false })));
    this.billboards(this.A.tex.tree, 6.4, 9.6, [0, 0, 1, 1], this.scatter(this.n(90, 50, 24), 2.4, 12, 1.2), 0.6, 0.9, 0x9aa6c8);
    this.addGlows(glows);
    this.finishProps();
  }

  private addGlows(list: { x: number; y: number; z: number; s: number; c: THREE.Color }[]) {
    const g = new THREE.PlaneGeometry(1, 1);
    const tint = new Float32Array(list.length * 3);
    const mesh = new THREE.InstancedMesh(g, glowMaterial(), list.length);
    const M = new THREE.Matrix4();
    list.forEach((q, i) => {
      M.makeScale(q.s, q.s, q.s).setPosition(q.x, q.y, q.z);
      mesh.setMatrixAt(i, M);
      tint.set([q.c.r, q.c.g, q.c.b], i * 3);
    });
    g.setAttribute("tint", new THREE.InstancedBufferAttribute(tint, 3));
    mesh.frustumCulled = false;
    mesh.renderOrder = 4;
    this.group.add(mesh);
  }

  private monas(p: { x: number; z: number }) {
    const B = new Batch();
    const y = -0.3;
    const w = 0xf4ead6;
    const box = (h: number, sx: number, sy: number) => B.box(p.x, y + h, p.z, sx, sy, sx, 0.4, w);
    box(0.7, 44, 1.6);
    box(2, 34, 1.2);
    const cup = new THREE.CylinderGeometry(17, 7.5, 6, 4);
    cup.rotateY(Math.PI / 4 + 0.4);
    B.geo(cup, new THREE.Matrix4().makeTranslation(p.x, y + 10.5, p.z), w);
    box(5.2, 9, 5.4);
    const ob = new THREE.CylinderGeometry(1.5, 4.2, 62, 4);
    ob.rotateY(Math.PI / 4 + 0.4);
    B.geo(ob, new THREE.Matrix4().makeTranslation(p.x, y + 44, p.z), w);
    box(75.6, 7, 1.6);
    const m = new THREE.Mesh(B.build(), new THREE.MeshLambertMaterial({ vertexColors: true, emissive: 0xffc98a, emissiveIntensity: 0.42 }));
    this.group.add(m);
    const flame = new THREE.LatheGeometry([[0, 0], [2.6, 0.5], [3.5, 2.6], [2.9, 5], [1.6, 7.2], [0.6, 9], [0, 10.4]].map(([a, b]) => new THREE.Vector2(a, b)), 12);
    const f = new THREE.Mesh(flame, new THREE.MeshStandardMaterial({ color: 0xffb52e, metalness: 1, roughness: 0.25, emissive: 0xff9a1a, emissiveIntensity: 0.9 }));
    f.position.set(p.x, y + 76.3, p.z);
    this.group.add(f);
    this.zones.push({ x: p.x, z: p.z, r: 32 });
    this.addGlows([{ x: p.x, y: 81, z: p.z, s: 34, c: new THREE.Color(1, 0.62, 0.2).multiplyScalar(0.7) }]);
  }

  // ----------------------------------------------------------------- LEVEL 5
  private snow() {
    this.billboards(this.A.tex.pine, 5.4, 9.6, [0.05, 0.03, 0.95, 0.97], this.scatter(this.n(430, 280, 150), 2.6, 130, 1.8), 0.75, 1.6, 0xffffff, 0.12);
    this.rocks(this.n(130, 90, 44), 1.6, 110, 0.5, 4.2, 0xe4eaf4);
    // tiang penanda jalur salju
    const T = this.track;
    for (let s = 0; s < T.len; s += 14)
      for (const q of [1, -1]) {
        const p = T.at(s, (T.wall + 1.1) * q);
        this.props.box(p.x, p.y + 1.25, p.z, 0.1, 2.6, 0.1, 0, 0xe87a1c);
        this.props.box(p.x, p.y + 2.35, p.z, 0.13, 0.3, 0.13, 0, 0x141414);
      }
    this.finishProps();
  }

  // ----------------------------------------------------------------- cuaca
  private buildWeather() {
    const snow = this.def.weather === "snow";
    const n = snow ? this.n(2600, 1500, 700) : this.n(700, 400, 180);
    const p = new Float32Array(n * 3);
    const r = rng(3);
    for (let i = 0; i < n * 3; i++) p[i] = r();
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(p, 3));
    const m = new THREE.ShaderMaterial({
      uniforms: { t: { value: 0 }, c: { value: new THREE.Vector3() }, px: { value: 1 }, m: { value: getGlow() }, col: { value: new THREE.Color(snow ? 0xffffff : 0xe8c4a0) }, op: { value: snow ? 0.95 : 0.26 }, sz: { value: snow ? 0.17 : 0.5 } },
      vertexShader: `uniform float t; uniform vec3 c; uniform float px; uniform float sz; varying float vA;
        void main(){ vec3 b = vec3(46., 24., 46.); vec3 q = position * b; q.x += t * ${snow ? "2.6" : "7."} + sin(t * .7 + position.y * 40.) * 1.1; q.y -= t * ${snow ? "(3.4 + position.x * 2.)" : "(.2 + position.x * .4)"}; q.z += t * ${snow ? "1.2" : "2.5"} + cos(t * .6 + position.x * 40.);
        vec3 w = mod(q - c, b) - b * .5 + c; w.y += 5.; vec4 v = viewMatrix * vec4(w, 1.); gl_Position = projectionMatrix * v; float d = -v.z; vA = smoothstep(23., 12., d) * smoothstep(.6, 2.4, d); gl_PointSize = min(sz * px / max(d, .3) * (.6 + position.z * .8), 40.); }`,
      fragmentShader: `uniform sampler2D m; uniform vec3 col; uniform float op; varying float vA; void main(){ float a = smoothstep(.0, .5, texture2D(m, gl_PointCoord).a) * vA * op; gl_FragColor = vec4(col, a); }`,
      transparent: true,
      depthWrite: false,
      toneMapped: false,
    });
    this.weather = new THREE.Points(g, m);
    this.weather.frustumCulled = false;
    this.weather.renderOrder = 7;
    this.group.add(this.weather);
  }

  update(dt: number, cam: THREE.PerspectiveCamera, focus: THREE.Vector3, viewH: number) {
    this.t += dt;
    this.sun.target.position.copy(focus);
    this.sun.position.copy(this.sunDir).multiplyScalar(120).add(focus);
    if (this.water?.normalMap) this.water.normalMap.offset.set(this.t * 0.02, this.t * 0.05);
    if (this.weather) {
      const u = (this.weather.material as THREE.ShaderMaterial).uniforms;
      u.t.value = this.t;
      u.c.value.copy(cam.position);
      u.px.value = viewH / Math.tan((cam.fov * Math.PI) / 360);
    }
    if (this.flag) {
      const b = this.flag.userData.base as Float32Array;
      const p = this.flag.geometry.getAttribute("position") as THREE.BufferAttribute;
      for (let i = 0; i < p.count; i++) {
        const x = b[i * 3];
        p.setZ(i, Math.sin(x * 2.1 - this.t * 6) * 0.17 * x * 0.5);
        p.setY(i, b[i * 3 + 1] - x * 0.05 + Math.sin(x * 1.4 - this.t * 4) * 0.05);
      }
      p.needsUpdate = true;
    }
  }

  dispose() {
    this.group.removeFromParent();
    this.group.traverse((o) => {
      const m = o as THREE.Mesh;
      if (m.geometry && m.geometry !== UNIT_BOX) m.geometry.dispose();
      const mats = m.material ? (Array.isArray(m.material) ? m.material : [m.material]) : [];
      const shared = new Set<THREE.Texture>([...Object.values(this.A.tex), getGlow()]);
      for (const k of mats) {
        for (const v of Object.values(k)) if (v instanceof THREE.Texture && !shared.has(v)) v.dispose();
        k.dispose();
      }
      if ((o as THREE.InstancedMesh).isInstancedMesh) (o as THREE.InstancedMesh).dispose();
    });
    this.sun.shadow.map?.dispose();
    this.envRT.dispose();
  }
}
