import * as THREE from "three";
import { damp, lerp, rng } from "./util";
import type { Assets } from "./assets";
import type { Quality } from "./car/model";
import { makeEnvironment, makeSkyDome, sunDirection, type SkyOptions } from "./sky";
import { billboardGeometry, billboardMaterial, schoolSign } from "./world";

/** Halaman sekolah cerah seperti pada gambar referensi, tempat mobil dipajang di menu. */
export class Showroom {
  scene = new THREE.Scene();
  camera = new THREE.PerspectiveCamera(34, 1, 0.1, 400);
  private angle = 0.56;
  private target = 0.56;
  private idle = 0;
  private t = 0;
  private sun: THREE.DirectionalLight;
  /** pergeseran komposisi (fraksi layar) agar mobil tidak tertutup UI */
  shift = { x: 0, y: 0, zoom: 1 };
  private cur = { x: 0, y: 0, zoom: 1 };

  constructor(renderer: THREE.WebGLRenderer, A: Assets, q: Quality) {
    const s = this.scene;
    const rot = -0.07;
    const sky: SkyOptions = { tex: A.tex.sky1, rot, haze: new THREE.Color(0.76, 0.85, 0.94), hazeTop: 0.12, ground: new THREE.Color(0.3, 0.24, 0.17), envGain: 1.05, envBoost: 5 };
    s.environment = makeEnvironment(renderer, sky).texture;
    s.add(makeSkyDome(sky));
    s.fog = new THREE.Fog(new THREE.Color().setRGB(0.76, 0.85, 0.94, THREE.SRGBColorSpace), 45, 260);
    s.add(new THREE.HemisphereLight(0xc6dcff, 0xb39a78, 1.35));
    const dir = sunDirection(0.595, 48, rot);
    this.sun = new THREE.DirectionalLight(0xfff0d4, 3.3);
    this.sun.position.copy(dir).multiplyScalar(60);
    this.sun.castShadow = q !== "low";
    const c = this.sun.shadow.camera;
    c.left = c.bottom = -17;
    c.right = c.top = 17;
    c.near = 5;
    c.far = 120;
    this.sun.shadow.mapSize.setScalar(q === "high" ? 2048 : 1024);
    this.sun.shadow.bias = -0.0005;
    this.sun.shadow.normalBias = 0.03;
    s.add(this.sun);

    // lantai batu krem
    const S = 1024;
    const x = document.createElement("canvas").getContext("2d")!;
    x.canvas.width = x.canvas.height = S;
    const r = rng(12);
    const n = 4;
    const w = S / n;
    for (let i = 0; i < n; i++)
      for (let j = 0; j < n; j++) {
        const v = 0.93 + r() * 0.1;
        x.fillStyle = `rgb(${206 * v},${186 * v},${156 * v})`;
        x.fillRect(i * w, j * w, w, w);
        x.fillStyle = "rgba(255,246,226,.24)";
        x.fillRect(i * w + 3, j * w + 3, w - 6, 5);
      }
    for (let i = 0; i < 9000; i++) {
      x.fillStyle = r() > 0.5 ? "rgba(90,66,42,.09)" : "rgba(255,250,236,.1)";
      x.fillRect(r() * S, r() * S, 1 + r() * 5, 1 + r() * 4);
    }
    x.strokeStyle = "rgba(82,62,42,.9)";
    x.lineWidth = 4;
    for (let i = 0; i <= n; i++) {
      x.beginPath();
      x.moveTo(i * w, 0);
      x.lineTo(i * w, S);
      x.moveTo(0, i * w);
      x.lineTo(S, i * w);
      x.stroke();
    }
    const tile = new THREE.CanvasTexture(x.canvas);
    tile.colorSpace = THREE.SRGBColorSpace;
    tile.wrapS = tile.wrapT = THREE.RepeatWrapping;
    tile.anisotropy = 8;
    const floorG = new THREE.CircleGeometry(24, 64);
    const uv = floorG.getAttribute("uv") as THREE.BufferAttribute;
    const p = floorG.getAttribute("position");
    for (let i = 0; i < uv.count; i++) uv.setXY(i, p.getX(i) / 4.6, p.getY(i) / 4.6);
    const floor = new THREE.Mesh(floorG, new THREE.MeshStandardMaterial({ map: tile, color: 0x9d8f7c, roughness: 0.8, envMapIntensity: 0.35 }));
    floor.rotation.x = -Math.PI / 2;
    floor.rotation.z = 0.35;
    floor.receiveShadow = true;
    s.add(floor);

    // rumput & tembok taman
    const gt = A.tex.grass.clone();
    gt.repeat.set(40, 40);
    gt.needsUpdate = true;
    const lawn = new THREE.Mesh(new THREE.RingGeometry(23.9, 200, 64), new THREE.MeshLambertMaterial({ map: gt, color: 0xd6ecc0 }));
    lawn.rotation.x = -Math.PI / 2;
    lawn.position.y = 0.3;
    s.add(lawn);
    const kerb = new THREE.Mesh(new THREE.CylinderGeometry(24.4, 24.4, 0.9, 72, 1, true), new THREE.MeshLambertMaterial({ color: 0xcbb694, side: THREE.DoubleSide }));
    kerb.position.y = 0.4;
    kerb.receiveShadow = true;
    s.add(kerb);

    // gedung sekolah mengelilingi halaman
    const wall = new THREE.MeshLambertMaterial({ map: A.tex.school, emissive: 0xffffff, emissiveMap: A.tex.school, emissiveIntensity: 0.16 });
    const roof = new THREE.MeshLambertMaterial({ color: 0x9a4a32 });
    const sign = new THREE.MeshBasicMaterial({ map: schoolSign(), color: 0xe4e4e4 });
    for (const [a, len, d] of [[3.66, 62, 50], [2.5, 46, 56], [4.9, 46, 58], [0.6, 60, 60], [1.55, 40, 64], [5.9, 44, 62]]) {
      const g = new THREE.BoxGeometry(len, 13, 12);
      const u = g.getAttribute("uv") as THREE.BufferAttribute;
      const nn = g.getAttribute("normal");
      for (let i = 0; i < u.count; i++) if (Math.abs(nn.getZ(i)) > 0.5) u.setX(i, u.getX(i) * Math.round(len / 20));
      const m = new THREE.Mesh(g, wall);
      m.position.set(Math.sin(a) * d, 6.2, Math.cos(a) * d);
      m.rotation.y = a + Math.PI;
      s.add(m);
      const b = new THREE.Mesh(new THREE.PlaneGeometry(17, 2.1), sign);
      b.position.set(Math.sin(a) * (d - 6.3), 4.55, Math.cos(a) * (d - 6.3));
      b.rotation.y = a + Math.PI;
      s.add(b);
      const t = new THREE.Mesh(new THREE.CylinderGeometry(4.6, 9.6, 3.4, 4, 1), roof);
      t.geometry.rotateY(Math.PI / 4);
      t.scale.set((len + 3) / 13.6, 1, 1.1);
      t.position.set(m.position.x, 14.3, m.position.z);
      t.rotation.y = m.rotation.y;
      s.add(t);
    }

    // pohon & semak
    const put = (tex: THREE.Texture, gw: number, gh: number, uvR: [number, number, number, number], pts: [number, number, number][], tint: number, y: number) => {
      const { m, depth } = billboardMaterial(tex, dir, tint);
      const mesh = new THREE.InstancedMesh(billboardGeometry(gw, gh, uvR), m, pts.length);
      const M = new THREE.Matrix4();
      const col = new THREE.Color();
      pts.forEach(([a, d, k], i) => {
        M.makeScale(k, k, k).setPosition(Math.sin(a) * d, y, Math.cos(a) * d);
        mesh.setMatrixAt(i, M);
        const v = 0.86 + ((i * 7) % 5) * 0.05;
        mesh.setColorAt(i, col.setRGB(v, v, v));
      });
      mesh.castShadow = q !== "low";
      mesh.customDepthMaterial = depth;
      mesh.frustumCulled = false;
      s.add(mesh);
    };
    const trees: [number, number, number][] = [];
    for (let i = 0; i < 21; i++) trees.push([(i / 21) * Math.PI * 2 + (r() - 0.5) * 0.16, 27 + r() * 7, 0.92 + r() * 0.4]);
    trees.push([3.05, 14.5, 0.92], [4.35, 15.5, 1.02]);
    put(A.tex.tree, 7.6, 11.4, [0, 0, 1, 1], trees, 0xffffff, 0.1);
    const bush: [number, number, number][] = [];
    for (let i = 0; i < 74; i++) bush.push([(i / 74) * Math.PI * 2 + r() * 0.05, 25.6 + r() * 1.3, 0.62 + r() * 0.3]);
    put(A.tex.tree, 4.2, 2.6, [0.03, 0.44, 0.97, 0.98], bush, 0xe6f2d8, 0.35);
  }

  drag(dx: number) {
    this.target -= dx * 0.0062;
    this.idle = 0;
  }

  update(dt: number, w: number, h: number) {
    this.t += dt;
    this.idle += dt;
    if (this.idle > 3) this.target += dt * 0.075 * Math.min(1, (this.idle - 3) / 2);
    this.angle = damp(this.angle, this.target, 5, dt);
    for (const k of ["x", "y", "zoom"] as const) this.cur[k] = damp(this.cur[k], this.shift[k], 5, dt);
    const asp = w / h;
    const c = this.camera;
    c.aspect = asp;
    c.fov = 33;
    const need = asp < 1.25 ? lerp(15.2, 7.4, Math.min(1, Math.max(0, (asp - 0.45) / 0.8))) : 6.7;
    const d = need * this.cur.zoom;
    c.position.set(Math.sin(this.angle) * d, 1.32 + d * 0.045 + Math.sin(this.t * 0.3) * 0.05, Math.cos(this.angle) * d);
    c.lookAt(0, 0.62, 0);
    c.setViewOffset(w, h, -this.cur.x * w, -this.cur.y * h, w, h);
    c.updateProjectionMatrix();
  }
}
