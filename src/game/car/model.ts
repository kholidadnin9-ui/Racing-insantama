import * as THREE from "three";
import { clamp, damp } from "../util";
import type { Assets } from "../assets";
import { buildCarGeo, recolor, WHEEL, MAT, type CarGeo } from "./shape";
import { paintEmblem, paintLivery, type Theme } from "./livery";

export type Quality = "low" | "medium" | "high";

const geoCache = new Map<boolean, CarGeo>();
export function carGeo(hi: boolean) {
  if (!geoCache.has(hi)) geoCache.set(hi, buildCarGeo(hi));
  return geoCache.get(hi)!;
}

// ---------------------------------------------------------------- tekstur kecil yang dibagi pakai
function radial(stops: [number, string][], size = 128) {
  const c = document.createElement("canvas");
  c.width = c.height = size;
  const x = c.getContext("2d")!;
  const g = x.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  stops.forEach(([o, s]) => g.addColorStop(o, s));
  x.fillStyle = g;
  x.fillRect(0, 0, size, size);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
let glowTex: THREE.Texture | null = null;
export const getGlow = () =>
  (glowTex ??= radial([[0, "rgba(255,255,255,1)"], [0.12, "rgba(255,255,255,.62)"], [0.35, "rgba(255,255,255,.17)"], [0.7, "rgba(255,255,255,.035)"], [1, "rgba(255,255,255,0)"]]));

let shadowTex: THREE.Texture | null = null;
function contactShadow() {
  if (shadowTex) return shadowTex;
  const w = 128;
  const h = 256;
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  const x = c.getContext("2d")!;
  const d = x.createImageData(w, h);
  for (let j = 0; j < h; j++)
    for (let i = 0; i < w; i++) {
      const u = Math.abs((i + 0.5) / w - 0.5) * 2.75;
      const v = Math.abs((j + 0.5) / h - 0.5) * 5.7;
      const dx = Math.max(0, u - 0.72);
      const dy = Math.max(0, v - 1.95);
      const a = clamp(1 - Math.hypot(dx, dy) / 0.62);
      d.data[(j * w + i) * 4 + 3] = 235 * a * a * (3 - 2 * a);
    }
  x.putImageData(d, 0, 0);
  shadowTex = new THREE.CanvasTexture(c);
  return shadowTex;
}

let hexTex: THREE.Texture | null = null;
function honeycomb() {
  if (hexTex) return hexTex;
  const c = document.createElement("canvas");
  c.width = 128;
  c.height = 222;
  const x = c.getContext("2d")!;
  x.fillStyle = "#020203";
  x.fillRect(0, 0, 128, 222);
  const hex = (cx: number, cy: number) => {
    x.beginPath();
    for (let i = 0; i < 6; i++) {
      const a = (Math.PI / 3) * i + Math.PI / 6;
      x.lineTo(cx + Math.cos(a) * 73, cy + Math.sin(a) * 73);
    }
    x.closePath();
    x.strokeStyle = "#3a3b40";
    x.lineWidth = 13;
    x.stroke();
  };
  for (const [a, b] of [[0, 0], [128, 0], [64, 111], [0, 222], [128, 222]]) hex(a, b);
  hexTex = new THREE.CanvasTexture(c);
  hexTex.wrapS = hexTex.wrapT = THREE.RepeatWrapping;
  hexTex.repeat.set(3, 1.73);
  hexTex.colorSpace = THREE.SRGBColorSpace;
  hexTex.anisotropy = 4;
  return hexTex;
}

// ---------------------------------------------------------------- material
interface Uni { uBrake: { value: number }; uGlow: { value: number } }

function partsMaterial(u: Uni) {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, side: THREE.DoubleSide, metalness: 1, roughness: 1 });
  m.onBeforeCompile = (s) => {
    s.uniforms.uBrake = u.uBrake;
    s.uniforms.uGlow = u.uGlow;
    s.vertexShader = s.vertexShader
      .replace("#include <common>", "#include <common>\nattribute vec3 mre;\nvarying vec3 vMre;")
      .replace("#include <begin_vertex>", "#include <begin_vertex>\nvMre = mre;");
    s.fragmentShader = s.fragmentShader
      .replace("#include <common>", "#include <common>\nvarying vec3 vMre;\nuniform float uBrake;\nuniform float uGlow;")
      .replace("#include <roughnessmap_fragment>", "float roughnessFactor = vMre.y;")
      .replace("#include <metalnessmap_fragment>", "float metalnessFactor = vMre.x;")
      .replace("#include <emissivemap_fragment>", "totalEmissiveRadiance = diffuseColor.rgb * (vMre.z < 0. ? -vMre.z * uBrake : vMre.z * uGlow);");
  };
  m.customProgramCacheKey = () => "car-parts";
  return m;
}

function liveryMaterial(maps: ReturnType<typeof paintLivery>, q: Quality, hole: boolean) {
  const base = { map: maps.map, roughnessMap: maps.orm, metalnessMap: maps.orm, metalness: 1, roughness: 1 };
  const m =
    q === "low"
      ? new THREE.MeshStandardMaterial(base)
      : new THREE.MeshPhysicalMaterial({ ...base, clearcoat: 1, clearcoatRoughness: 0.045 });
  if (maps.normal) {
    m.normalMap = maps.normal;
    m.normalScale.set(0.75, 0.75);
  }
  const W = WHEEL;
  m.onBeforeCompile = (s) => {
    s.vertexShader = s.vertexShader
      .replace("#include <common>", "#include <common>\nvarying vec3 vLP;")
      .replace("#include <begin_vertex>", "#include <begin_vertex>\nvLP = position;");
    s.fragmentShader = s.fragmentShader
      .replace("#include <common>", "#include <common>\nvarying vec3 vLP;")
      .replace(
        "#include <clipping_planes_fragment>",
        `#include <clipping_planes_fragment>
        if (abs(vLP.x) > .8 && vLP.y < .88) {
          vec2 a = vLP.zy - vec2(${W.zf.toFixed(3)}, ${W.rf.toFixed(3)});
          vec2 b = vLP.zy - vec2(${W.zr.toFixed(3)}, ${W.rr.toFixed(3)});
          if (dot(a, a) < ${(W.af * W.af).toFixed(4)} || dot(b, b) < ${(W.ar * W.ar).toFixed(4)}) discard;
        }
        ${hole ? "if (abs(vLP.x) < .655 && vLP.z > -.6 && vLP.z < .66 && vLP.y > .78 && vLP.y < .9) discard;" : ""}`
      );
  };
  m.customProgramCacheKey = () => `livery-${q === "low"}-${hole}-${!!maps.normal}`;
  return m;
}

let glassHi: THREE.Material | null = null;
let glassLo: THREE.Material | null = null;
let grille: THREE.Material | null = null;
let shadowMat: THREE.Material | null = null;

export interface CarOptions { hi: boolean; hero: boolean; theme: Theme; quality: Quality; texSize: number }

interface Wheel { pivot: THREE.Group; mesh: THREE.Mesh; front: boolean; r: number; side: number }

export class CarModel {
  root = new THREE.Group();
  body = new THREE.Group();
  wheels: Wheel[] = [];
  private uni: Uni = { uBrake: { value: 1.3 }, uGlow: { value: 1 } };
  private flames: THREE.Mesh[] = [];
  private flameMat: THREE.ShaderMaterial | null = null;
  private tailGlow: THREE.Sprite[] = [];
  private fireGlow: THREE.Sprite[] = [];
  private shell: THREE.Object3D[] = [];
  private spin = 0;
  private flameLevel = 0;
  private brakeLevel = 0;
  private disposables: { dispose(): void }[] = [];
  shadow: THREE.Mesh;

  constructor(assets: Assets, o: CarOptions) {
    const G = carGeo(o.hi);
    const maps = paintLivery(assets.img.ornament, o.theme, o.texSize, o.hero && o.quality !== "low");
    const lm = liveryMaterial(maps, o.quality, o.hi);
    const pmat = partsMaterial(this.uni);
    this.disposables.push(lm, pmat, maps.map, maps.orm);
    if (maps.normal) this.disposables.push(maps.normal);

    const swap = { [MAT.gold.id]: o.theme.partAccent, [MAT.black.id]: o.theme.partBase };
    const own = (g: THREE.BufferGeometry) => {
      if (o.hero) return g;
      const c = recolor(g, swap);
      return c;
    };
    const add = (g: THREE.BufferGeometry, m: THREE.Material, cast = true) => {
      const mesh = new THREE.Mesh(g, m);
      mesh.castShadow = cast;
      mesh.receiveShadow = false;
      this.body.add(mesh);
      this.shell.push(mesh);
      return mesh;
    };
    add(G.livery, lm);
    add(own(G.parts), pmat);
    grille ??= new THREE.MeshStandardMaterial({ map: honeycomb(), roughness: 0.55, metalness: 0.4 });
    add(G.grille, grille, false);
    glassHi ??= new THREE.MeshStandardMaterial({ color: 0x0b1218, roughness: 0.03, metalness: 0.35, transparent: true, opacity: 0.62, envMapIntensity: 1.7, depthWrite: false });
    glassLo ??= new THREE.MeshStandardMaterial({ color: 0x070b10, roughness: 0.05, metalness: 0.5, envMapIntensity: 1.3 });
    const gl = add(G.glass, o.hi ? glassHi : glassLo);
    gl.renderOrder = 2;

    if (o.hero) {
      const e = paintEmblem(assets.img.ornament, o.quality === "low" ? 512 : 1024);
      const em = new THREE.MeshStandardMaterial({ map: e.map, roughnessMap: e.orm, metalnessMap: e.orm, metalness: 1, roughness: 1, transparent: true, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
      this.disposables.push(em, e.map, e.orm);
      const m = add(G.emblem, em, false);
      m.renderOrder = 1;
    }

    // roda
    for (const front of [true, false])
      for (const side of [1, -1]) {
        const pivot = new THREE.Group();
        const r = front ? WHEEL.rf : WHEEL.rr;
        pivot.position.set((front ? WHEEL.xf : WHEEL.xr) * side, r, front ? WHEEL.zf : WHEEL.zr);
        const mesh = new THREE.Mesh(own(front ? G.wheelF : G.wheelR), pmat);
        mesh.castShadow = true;
        const flip = new THREE.Group();
        if (side < 0) flip.rotation.y = Math.PI;
        flip.add(mesh);
        pivot.add(flip);
        this.root.add(pivot);
        this.shell.push(pivot);
        this.wheels.push({ pivot, mesh, front, r, side });
      }

    // bayangan kontak
    shadowMat ??= new THREE.MeshBasicMaterial({ map: contactShadow(), transparent: true, depthWrite: false, opacity: 0.82, color: 0x000000, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 });
    this.shadow = new THREE.Mesh(new THREE.PlaneGeometry(2.75, 5.7), shadowMat);
    this.shadow.rotation.x = -Math.PI / 2;
    this.shadow.position.y = 0.02;
    this.shadow.renderOrder = 1;
    this.root.add(this.shadow);

    // pendar lampu
    const spr = (c: number, x: number, y: number, z: number, s: number, op: number) => {
      const m = new THREE.SpriteMaterial({ map: getGlow(), color: c, blending: THREE.AdditiveBlending, transparent: true, depthWrite: false, opacity: op, fog: false });
      this.disposables.push(m);
      const sp = new THREE.Sprite(m);
      sp.position.set(x, y, z);
      sp.scale.setScalar(s);
      sp.renderOrder = 5;
      this.body.add(sp);
      return sp;
    };
    for (const s of [1, -1]) {
      this.tailGlow.push(spr(0xff2a12, 0.66 * s, 0.79, -2.42, 0.95, 0.3));
      if (o.hero) {
        spr(0x2b95ff, 0.73 * s, 0.68, 2.08, 0.72, 0.5);
        spr(0x1b7dff, 0.74 * s, 0.4, 2.36, 0.85, 0.42);
        this.fireGlow.push(spr(0x2f86ff, 0.135 * s, 0.555, -2.6, 1.5, 0));
      }
    }

    // api nitro
    if (o.hero) {
      this.flameMat = new THREE.ShaderMaterial({
        uniforms: { uT: { value: 0 }, uL: { value: 0 } },
        vertexShader: `varying vec2 vUv; varying vec3 vN; varying vec3 vV; void main(){ vUv = uv; vec4 p = modelViewMatrix * vec4(position,1.); vN = normalize(normalMatrix*normal); vV = normalize(-p.xyz); gl_Position = projectionMatrix * p; }`,
        fragmentShader: `uniform float uT; uniform float uL; varying vec2 vUv; varying vec3 vN; varying vec3 vV;
          void main(){ float t = vUv.y; float f = abs(dot(vN, vV)); float flick = .82 + .18*sin(uT*61. + t*23.) ;
          float a = smoothstep(0., .5, f) * pow(t, 1.5) * uL * flick;
          vec3 c = mix(vec3(.12,.32,1.), vec3(.65,.92,1.), smoothstep(.55, 1., t)); c = mix(c, vec3(1.,.72,.3), smoothstep(.45,.1,t)*.55);
          gl_FragColor = vec4(c * a * 2.6, a); }`,
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        side: THREE.DoubleSide,
      });
      const cone = new THREE.CylinderGeometry(0.085, 0.015, 1.7, 14, 6, true);
      cone.translate(0, -0.85, 0);
      cone.rotateX(Math.PI / 2);
      this.disposables.push(this.flameMat, cone);
      for (const x of [0.135, -0.135]) {
        const f = new THREE.Mesh(cone, this.flameMat);
        f.position.set(x, 0.555, -2.44);
        f.visible = false;
        f.renderOrder = 6;
        this.body.add(f);
        this.flames.push(f);
      }
    }
    this.root.add(this.body);
  }

  /** @param v kecepatan maju (m/s), @param steer sudut roda depan (rad) */
  update(dt: number, v: number, steer: number, brake: boolean, nitro: number, night: number) {
    this.spin = (this.spin + (v / 0.36) * dt) % (Math.PI * 2);
    for (const w of this.wheels) {
      w.mesh.rotation.x = this.spin * w.side;
      if (w.front) w.pivot.rotation.y = steer;
    }
    this.brakeLevel = damp(this.brakeLevel, brake ? 1 : 0, 18, dt);
    this.uni.uBrake.value = 0.9 + night * 0.6 + this.brakeLevel * 3.6;
    this.uni.uGlow.value = 1 + night * 0.35 + nitro * 0.5;
    for (const s of this.tailGlow) (s.material as THREE.SpriteMaterial).opacity = 0.14 + night * 0.22 + this.brakeLevel * 0.6;
    this.flameLevel = damp(this.flameLevel, nitro, 12, dt);
    if (this.flameMat) {
      this.flameMat.uniforms.uT.value += dt;
      this.flameMat.uniforms.uL.value = this.flameLevel;
      for (const g of this.fireGlow) (g.material as THREE.SpriteMaterial).opacity = this.flameLevel * (0.62 + Math.random() * 0.25);
      for (const f of this.flames) {
        f.visible = this.flameLevel > 0.02;
        f.scale.set(1, 1, 0.55 + this.flameLevel * 0.75 + Math.random() * 0.22);
      }
    }
  }

  /** Sembunyikan bodi untuk kamera kap mesin; lampu tetap menyala. */
  showBody(on: boolean) {
    for (const o of this.shell) o.visible = on;
  }

  dispose() {
    this.disposables.forEach((d) => d.dispose());
    this.root.removeFromParent();
  }
}
