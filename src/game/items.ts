import * as THREE from "three";
import type { Track } from "./track";
import type { Vehicle } from "./vehicle";
import { glowMaterial } from "./world";

interface Token { s: number; d: number; cool: number; x: number; y: number; z: number }
interface Pad { s: number; d: number; cool: number }

/** Tabung nitro melayang dan panel akselerasi di permukaan jalan. */
export class Items {
  group = new THREE.Group();
  private tokens: Token[] = [];
  private pads: Pad[] = [];
  private mesh: THREE.InstancedMesh;
  private glow: THREE.InstancedMesh;
  private padMat: THREE.ShaderMaterial;
  private t = 0;
  private M = new THREE.Matrix4();
  private Q = new THREE.Quaternion();
  private P = new THREE.Vector3();
  private S = new THREE.Vector3();
  private E = new THREE.Euler();

  constructor(private track: Track) {
    const L = track.len;
    const groups = Math.max(5, Math.round(L / 190));
    for (let g = 0; g < groups; g++) {
      const s = 110 + (g / groups) * (L - 60);
      const lane = [-3.6, 3.6, 0][g % 3];
      for (let i = 0; i < 3; i++) {
        const q = track.at(s + i * 9, lane);
        this.tokens.push({ s: track.wrap(s + i * 9), d: lane, cool: 0, x: q.x, y: q.y, z: q.z });
      }
    }
    // panel akselerasi hanya di ruas yang cukup lurus
    for (let s = 60; s < L - 150 && this.pads.length < 6; s += 12) {
      const flat = [0, 15, 30, 45, 60, 75].every((q) => Math.abs(track.at(s + q).k) < 0.006);
      if (flat && this.pads.every((p) => Math.abs(p.s - s) > 170)) this.pads.push({ s, d: this.pads.length % 2 ? 2.6 : -2.6, cool: 0 });
    }
    // tabung: badan biru metalik, pita putih, leher dan katup emas
    const prof: [number, number, number][] = [
      [0, -0.52, 0x0b3a8a], [0.2, -0.52, 0x0b3a8a], [0.25, -0.46, 0x1466e0], [0.25, -0.12, 0x1466e0], [0.253, -0.12, 0xf4f6fa], [0.253, 0.04, 0xf4f6fa],
      [0.25, 0.04, 0x1466e0], [0.25, 0.22, 0x1466e0], [0.19, 0.36, 0x1466e0], [0.09, 0.42, 0xe9a834], [0.09, 0.52, 0xe9a834], [0.14, 0.53, 0xe9a834], [0.14, 0.6, 0xe9a834], [0, 0.61, 0xe9a834],
    ];
    const can = new THREE.LatheGeometry(prof.map(([a, b]) => new THREE.Vector2(a, b)), 18);
    const cc = new Float32Array(can.getAttribute("position").count * 3);
    const tmp = new THREE.Color();
    for (let i = 0; i < cc.length / 3; i++) {
      tmp.set(prof[i % prof.length][2]);
      cc.set([tmp.r, tmp.g, tmp.b], i * 3);
    }
    can.setAttribute("color", new THREE.BufferAttribute(cc, 3));
    this.mesh = new THREE.InstancedMesh(can, new THREE.MeshStandardMaterial({ vertexColors: true, metalness: 0.55, roughness: 0.24, emissive: 0x0a3cff, emissiveIntensity: 0.16, envMapIntensity: 1.3 }), this.tokens.length);
    const pg = new THREE.PlaneGeometry(1, 1);
    pg.setAttribute("tint", new THREE.InstancedBufferAttribute(new Float32Array(this.tokens.length * 3).map((_, i) => [0.05, 0.24, 0.62][i % 3]), 3));
    this.glow = new THREE.InstancedMesh(pg, glowMaterial(), this.tokens.length);
    for (const m of [this.mesh, this.glow]) m.frustumCulled = false;
    this.glow.renderOrder = 5;

    const pos: number[] = [];
    const uv: number[] = [];
    const idx: number[] = [];
    for (const p of this.pads) {
      const n = 4;
      for (let i = 0; i <= n; i++) {
        const s = p.s - 4 + (i / n) * 8;
        for (const [k, u] of [[-1.7, 0], [1.7, 1]]) {
          const q = track.at(s, p.d + k);
          pos.push(q.x, q.y + 0.03, q.z);
          uv.push(u, i / n);
        }
        if (i < n) {
          const o = pos.length / 3 - 2;
          idx.push(o, o + 1, o + 2, o + 1, o + 3, o + 2);
        }
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
    g.setIndex(idx);
    this.padMat = new THREE.ShaderMaterial({
      uniforms: { t: { value: 0 } },
      vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }`,
      fragmentShader: `uniform float t; varying vec2 vUv; void main(){ float x = abs(vUv.x - .5) * 2.; float f = fract(vUv.y * 4. + x * .55 - t * 2.4); float a = smoothstep(.0, .06, f) * smoothstep(.52, .46, f); float e = smoothstep(1., .94, x); float b = step(.93, x) * .8;
        vec3 c = mix(vec3(1., .66, .12), vec3(1., .9, .5), a); gl_FragColor = vec4(c, (a * .85 * e + b + .13) * smoothstep(0., .06, vUv.y) * smoothstep(1., .94, vUv.y)); }`,
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      polygonOffset: true,
      polygonOffsetFactor: -4,
      polygonOffsetUnits: -4,
    });
    const pad = new THREE.Mesh(g, this.padMat);
    pad.renderOrder = 1;
    pad.frustumCulled = false;
    this.group.add(this.mesh, this.glow, pad);
  }

  reset() {
    this.tokens.forEach((q) => (q.cool = 0));
    this.pads.forEach((q) => (q.cool = 0));
  }

  /** Mengembalikan jenis item yang diambil pada langkah ini. */
  hit(dt: number, v: Vehicle): "nitro" | "boost" | null {
    let r: "nitro" | "boost" | null = null;
    for (const q of this.tokens) {
      if (q.cool > 0) {
        q.cool -= dt;
        continue;
      }
      if (Math.abs(q.x - v.x) < 2.3 && Math.abs(q.z - v.z) < 2.3) {
        q.cool = 9;
        v.nitro = Math.min(100, v.nitro + 18);
        r = "nitro";
      }
    }
    for (const p of this.pads) {
      p.cool -= dt;
      if (p.cool <= 0 && Math.abs(v.d - p.d) < 2.2) {
        let ds = Math.abs(p.s - v.s);
        ds = Math.min(ds, this.track.len - ds);
        if (ds < 4 && v.vf > 5) {
          p.cool = 1.5;
          v.boost = 1.15;
          const k = Math.min(76, v.vf + 9) / Math.max(1, v.vf);
          v.vx *= k;
          v.vz *= k;
          r = "boost";
        }
      }
    }
    return r;
  }

  animate(dt: number) {
    this.t += dt;
    this.padMat.uniforms.t.value = this.t;
    this.tokens.forEach((q, i) => {
      const k = q.cool > 0 ? Math.max(0.0001, Math.min(1, (0.5 - q.cool) * 2)) : 1;
      const y = q.y + 1 + Math.sin(this.t * 2.4 + i) * 0.12;
      this.E.set(0.32, this.t * 2.2 + i * 0.6, 0);
      this.M.compose(this.P.set(q.x, y, q.z), this.Q.setFromEuler(this.E), this.S.setScalar(k * 1.05));
      this.mesh.setMatrixAt(i, this.M);
      this.M.makeScale(k * 3, k * 3, k * 3).setPosition(q.x, y, q.z);
      this.glow.setMatrixAt(i, this.M);
    });
    this.mesh.instanceMatrix.needsUpdate = true;
    this.glow.instanceMatrix.needsUpdate = true;
  }

  dispose() {
    this.group.removeFromParent();
    this.group.traverse((o) => {
      const m = o as THREE.Mesh;
      m.geometry?.dispose();
      (m.material as THREE.Material | undefined)?.dispose();
    });
  }
}
