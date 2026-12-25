import * as THREE from "three";
import { clamp } from "./util";
import { getGlow } from "./car/model";

/** Sistem partikel dengan pool tetap (asap, debu, percikan, konfeti). */
export class Particles {
  points: THREE.Points;
  private n: number;
  private i = 0;
  private p: Float32Array;
  private v: Float32Array;
  private c: Float32Array;
  private base: Float32Array;
  private size: Float32Array;
  private life: Float32Array;
  private meta: Float32Array;
  private mat: THREE.ShaderMaterial;
  private g = new THREE.BufferGeometry();

  constructor(n: number, additive: boolean) {
    this.n = n;
    this.p = new Float32Array(n * 3);
    this.v = new Float32Array(n * 3);
    this.c = new Float32Array(n * 4);
    this.base = new Float32Array(n);
    this.size = new Float32Array(n);
    this.life = new Float32Array(n * 2);
    this.meta = new Float32Array(n * 4);
    this.g.setAttribute("position", new THREE.BufferAttribute(this.p, 3).setUsage(THREE.DynamicDrawUsage));
    this.g.setAttribute("rgba", new THREE.BufferAttribute(this.c, 4).setUsage(THREE.DynamicDrawUsage));
    this.g.setAttribute("size", new THREE.BufferAttribute(this.size, 1).setUsage(THREE.DynamicDrawUsage));
    this.mat = new THREE.ShaderMaterial({
      uniforms: { px: { value: 600 }, m: { value: getGlow() } },
      vertexShader: `attribute vec4 rgba; attribute float size; uniform float px; varying vec4 vC; void main(){ vC = rgba; vec4 v = modelViewMatrix * vec4(position, 1.); gl_Position = projectionMatrix * v; gl_PointSize = rgba.a > 0. ? min(size * px / max(.2, -v.z), 420.) : 0.; }`,
      fragmentShader: additive
        ? `uniform sampler2D m; varying vec4 vC; void main(){ float a = texture2D(m, gl_PointCoord).a * vC.a; gl_FragColor = vec4(vC.rgb * a, a); }`
        : `varying vec4 vC; void main(){ vec2 q = gl_PointCoord - .5; float r = length(q) * 2.; float a = smoothstep(1., .15, r) * vC.a; if (a < .004) discard; gl_FragColor = vec4(vC.rgb, a); }`,
      transparent: true,
      depthWrite: false,
      blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
      toneMapped: false,
    });
    this.points = new THREE.Points(this.g, this.mat);
    this.points.frustumCulled = false;
    this.points.renderOrder = additive ? 9 : 8;
  }

  emit(x: number, y: number, z: number, vx: number, vy: number, vz: number, life: number, s0: number, s1: number, r: number, g: number, b: number, a: number, drag = 1, grav = 0) {
    const i = this.i;
    this.i = (i + 1) % this.n;
    this.p.set([x, y, z], i * 3);
    this.v.set([vx, vy, vz], i * 3);
    this.c.set([r, g, b, a], i * 4);
    this.base[i] = a;
    this.life.set([life, life], i * 2);
    this.meta.set([s0, s1, drag, grav], i * 4);
  }

  update(dt: number, px: number) {
    this.mat.uniforms.px.value = px;
    for (let i = 0; i < this.n; i++) {
      const l = this.life[i * 2];
      if (l <= 0) {
        this.c[i * 4 + 3] = 0;
        continue;
      }
      this.life[i * 2] = l - dt;
      const t = clamp(1 - l / this.life[i * 2 + 1]);
      const k = Math.exp(-this.meta[i * 4 + 2] * dt);
      const j = i * 3;
      this.v[j] *= k;
      this.v[j + 1] = this.v[j + 1] * k - this.meta[i * 4 + 3] * dt;
      this.v[j + 2] *= k;
      this.p[j] += this.v[j] * dt;
      this.p[j + 1] += this.v[j + 1] * dt;
      this.p[j + 2] += this.v[j + 2] * dt;
      this.size[i] = this.meta[i * 4] + (this.meta[i * 4 + 1] - this.meta[i * 4]) * t;
      this.c[i * 4 + 3] = this.base[i] * Math.min(1, t * 22) * (1 - t);
    }
    for (const a of ["position", "rgba", "size"]) (this.g.getAttribute(a) as THREE.BufferAttribute).needsUpdate = true;
  }

  dispose() {
    this.points.removeFromParent();
    this.g.dispose();
    this.mat.dispose();
  }
}

/** Jejak ban pada permukaan jalan. */
export class SkidMarks {
  mesh: THREE.Mesh;
  private n = 700;
  private i = 0;
  private p = new Float32Array(this.n * 12);
  private a = new Float32Array(this.n * 4);
  private last: (number[] | null)[] = [null, null, null, null];
  private g = new THREE.BufferGeometry();
  private m: THREE.ShaderMaterial;

  constructor(color: number) {
    const idx: number[] = [];
    for (let i = 0; i < this.n; i++) {
      const o = i * 4;
      idx.push(o, o + 1, o + 2, o + 1, o + 3, o + 2);
    }
    this.g.setAttribute("position", new THREE.BufferAttribute(this.p, 3).setUsage(THREE.DynamicDrawUsage));
    this.g.setAttribute("al", new THREE.BufferAttribute(this.a, 1).setUsage(THREE.DynamicDrawUsage));
    this.g.setIndex(idx);
    this.m = new THREE.ShaderMaterial({
      uniforms: { c: { value: new THREE.Color(color) } },
      vertexShader: `attribute float al; varying float vA; void main(){ vA = al; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }`,
      fragmentShader: `uniform vec3 c; varying float vA; void main(){ gl_FragColor = vec4(c, vA); }`,
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      polygonOffset: true,
      polygonOffsetFactor: -3,
      polygonOffsetUnits: -3,
    });
    this.mesh = new THREE.Mesh(this.g, this.m);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 1;
  }

  /** rx, rz: arah melebar jejak. */
  add(w: number, x: number, y: number, z: number, rx: number, rz: number, alpha: number) {
    const l = this.last[w];
    if (alpha <= 0.02) {
      this.last[w] = null;
      return;
    }
    if (l) {
      const d = Math.hypot(x - l[0], z - l[2]);
      if (d < 0.4) return;
      if (d < 4) {
        const o = this.i * 12;
        const h = 0.13;
        this.p.set([l[0] - l[3] * h, l[1], l[2] - l[4] * h, l[0] + l[3] * h, l[1], l[2] + l[4] * h, x - rx * h, y, z - rz * h, x + rx * h, y, z + rz * h], o);
        this.a.set([l[5], l[5], alpha, alpha], this.i * 4);
        this.i = (this.i + 1) % this.n;
        (this.g.getAttribute("position") as THREE.BufferAttribute).needsUpdate = true;
        (this.g.getAttribute("al") as THREE.BufferAttribute).needsUpdate = true;
      }
    }
    this.last[w] = [x, y, z, rx, rz, alpha];
  }

  dispose() {
    this.mesh.removeFromParent();
    this.g.dispose();
    this.m.dispose();
  }
}
