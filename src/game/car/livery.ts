import * as THREE from "three";
import type { P2 } from "./shape";

export interface Theme {
  base: string;
  accent: string;
  accentMetal: number;
  /** warna aksen untuk part 3D */
  partAccent: number;
  partBase: number;
  text: string;
  plate: string;
}

export const HERO: Theme = {
  base: "#18171a",
  accent: "#f5ae2e",
  accentMetal: 0.5,
  partAccent: 0xf0ab35,
  partBase: 0x18171a,
  text: "INSANTAMA",
  plate: "W 1 DODO",
};

type Ctx = CanvasRenderingContext2D;
interface Style { c: string; r: number; m: number; h: number }

function canvas(w: number, h = w): Ctx {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  return c.getContext("2d", { willReadFrequently: false })!;
}

let maskCache: HTMLCanvasElement | null = null;
function ornamentMask(img: HTMLImageElement) {
  if (maskCache) return maskCache;
  const x = canvas(img.naturalWidth, img.naturalHeight);
  x.drawImage(img, 0, 0);
  const d = x.getImageData(0, 0, x.canvas.width, x.canvas.height);
  for (let i = 0; i < d.data.length; i += 4) {
    const l = d.data[i];
    d.data[i] = d.data[i + 1] = d.data[i + 2] = 255;
    d.data[i + 3] = l < 40 ? 0 : Math.min(255, (l - 40) * 1.45);
  }
  x.putImageData(d, 0, 0);
  return (maskCache = x.canvas);
}

function tint(mask: HTMLCanvasElement, css: string) {
  const x = canvas(mask.width, mask.height);
  x.drawImage(mask, 0, 0);
  x.globalCompositeOperation = "source-in";
  x.fillStyle = css;
  x.fillRect(0, 0, mask.width, mask.height);
  return x.canvas;
}

export const FLOURISH: [number, number, number, number] = [60, 318, 566, 434];
export const FLOURISH2: [number, number, number, number] = [634, 318, 560, 434];
export const BAND: [number, number, number, number] = [0, 82, 1248, 168];

/** Ubah kanvas tinggi (abu-abu) menjadi normal map tangent-space. */
function heightToNormal(src: HTMLCanvasElement, size: number, strength: number) {
  const x = canvas(size);
  x.imageSmoothingQuality = "high";
  x.drawImage(src, 0, 0, size, size);
  const d = x.getImageData(0, 0, size, size);
  const h = new Float32Array(size * size);
  for (let i = 0; i < h.length; i++) h[i] = d.data[i * 4] / 255;
  for (let y = 0; y < size; y++) {
    const y0 = Math.max(0, y - 1) * size;
    const y1 = Math.min(size - 1, y + 1) * size;
    for (let i = 0; i < size; i++) {
      const a = h[y * size + Math.max(0, i - 1)];
      const b = h[y * size + Math.min(size - 1, i + 1)];
      const nx = (a - b) * strength;
      const ny = (h[y1 + i] - h[y0 + i]) * strength;
      const l = 1 / Math.sqrt(nx * nx + ny * ny + 1);
      const k = (y * size + i) * 4;
      d.data[k] = (nx * l * 0.5 + 0.5) * 255;
      d.data[k + 1] = (ny * l * 0.5 + 0.5) * 255;
      d.data[k + 2] = (l * 0.5 + 0.5) * 255;
      d.data[k + 3] = 255;
    }
  }
  x.putImageData(d, 0, 0);
  return x.canvas;
}

const texture = (c: HTMLCanvasElement, srgb: boolean, aniso = 8) => {
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  t.anisotropy = aniso;
  return t;
};

export interface LiveryMaps { map: THREE.Texture; orm: THREE.Texture; normal: THREE.Texture | null }

export function paintLivery(img: HTMLImageElement, th: Theme, size: number, withNormal: boolean): LiveryMaps {
  const S = size / 5.2;
  const k = size / 2048;
  const C = canvas(size);
  const M = canvas(size);
  const H = canvas(withNormal ? size : 4);
  const mask = ornamentMask(img);

  const paint: Style = { c: th.base, r: 0.4, m: 0.32, h: 128 };
  const gold: Style = { c: th.accent, r: 0.3, m: th.accentMetal, h: 178 };
  const satin: Style = { c: "#0b0b0d", r: 0.55, m: 0.2, h: 100 };
  const pit: Style = { c: "#030303", r: 0.95, m: 0, h: 60 };
  const gap: Style = { c: "#040405", r: 0.9, m: 0, h: 40 };
  const lens: Style = { c: "#06080c", r: 0.06, m: 0.3, h: 118 };

  const each = (s: Style, fn: (x: Ctx) => void) => {
    const css = [s.c, `rgb(255,${Math.round(s.r * 255)},${Math.round(s.m * 255)})`, `rgb(${s.h},${s.h},${s.h})`];
    [C, M, H].forEach((x, i) => {
      if (i === 2 && !withNormal) return;
      x.fillStyle = x.strokeStyle = css[i];
      x.lineJoin = "miter";
      fn(x);
    });
  };
  const top = (z: number, x: number): P2 => [(z + 2.6) * S, (1.1 - x) * S];
  const side = (z: number, y: number): P2 => [(z + 2.6) * S, 880 * k + (1.25 - y) * S];
  type Map = typeof top;

  const poly = (map: Map, pts: P2[], s: Style, sym = map === top) => {
    for (const f of sym ? [1, -1] : [1])
      each(s, (x) => {
        x.beginPath();
        pts.forEach((p, i) => {
          const q = map(p[0], p[1] * f);
          if (i) x.lineTo(q[0], q[1]);
          else x.moveTo(q[0], q[1]);
        });
        x.closePath();
        x.fill();
      });
  };
  const line = (map: Map, pts: P2[], w: number, s: Style, sym = map === top) => {
    for (const f of sym ? [1, -1] : [1])
      each(s, (x) => {
        x.lineWidth = w * S;
        x.beginPath();
        pts.forEach((p, i) => {
          const q = map(p[0], p[1] * f);
          if (i) x.lineTo(q[0], q[1]);
          else x.moveTo(q[0], q[1]);
        });
        x.stroke();
      });
  };

  const tinted = new Map<Style, HTMLCanvasElement[]>();
  const sheets = (s: Style) => {
    if (!tinted.has(s)) {
      const css = [s.c, `rgb(255,${Math.round(s.r * 255)},${Math.round(s.m * 255)})`, `rgb(${s.h},${s.h},${s.h})`];
      tinted.set(s, css.map((c) => tint(mask, c)));
    }
    return tinted.get(s)!;
  };
  const stamp = (src: [number, number, number, number], q: P2, w: number, h: number, rot: number, fx: number, fy: number, s: Style) => {
    const t = sheets(s);
    [C, M, H].forEach((x, i) => {
      if (i === 2 && !withNormal) return;
      x.save();
      x.translate(q[0], q[1]);
      x.scale(1, fy);
      x.rotate(rot);
      x.scale(fx, 1);
      x.drawImage(t[i], src[0], src[1], src[2], src[3], (-w / 2) * S, (-h / 2) * S, w * S, h * S);
      x.restore();
    });
  };

  // ------------------------------------------------------------ dasar
  each(paint, (x) => x.fillRect(0, 0, size, size));

  // ------------------------------------------------------------ KAP MESIN (tampak atas)
  poly(top, [[1.4, 0], [1.38, 0.13], [1.36, 0.3], [1.02, 0.345], [0.9, 0.2], [0.9, 0]], satin);
  poly(top, [[2.44, 0.315], [2.42, 0.455], [2.2, 0.462], [2.04, 0.5], [1.79, 0.57], [1.68, 0.615], [1.77, 0.52], [1.9, 0.475], [1.935, 0.43], [2.07, 0.405], [2.11, 0.35]], gold);
  poly(top, [[1.45, 0.335], [1.41, 0.45], [1.02, 0.55], [0.8, 0.585], [0.94, 0.46], [1.03, 0.365]], gold);
  line(top, [[2.05, 0], [2.05, 0.12], [1.97, 0.42]], 0.007, gap);
  line(top, [[1.66, 0.62], [1.3, 0.655], [0.85, 0.675], [0.7, 0.72]], 0.007, gap);
  for (const f of [1, -1]) {
    stamp(FLOURISH, top(1.5, 0.535 * f), 0.5, 0.17, -0.02, -1, f, gold);
    stamp(FLOURISH2, top(1.66, 0.79 * f), 0.52, 0.2, 0.16, -1, f, gold);
  }
  // rumah lampu depan
  poly(top, [[2.27, 0.505], [2.18, 0.68], [2.03, 0.86], [1.8, 0.945], [1.76, 0.925], [1.9, 0.74], [2.07, 0.585]], lens);
  line(top, [[2.09, 0.57], [1.9, 0.735], [1.755, 0.93]], 0.016, gold);
  // kisi spakbor depan
  for (let i = 0; i < 4; i++) {
    const z = 1.32 - i * 0.075;
    poly(top, [[z, 0.72], [z - 0.045, 0.725], [z - 0.02, 0.85], [z + 0.02, 0.85]], pit);
  }

  // ------------------------------------------------------------ ATAP & DEK
  line(top, [[-0.52, 0], [-0.52, 0.44], [-0.44, 0.5]], 0.007, gap);
  poly(top, [[-0.84, 0], [-0.84, 0.37], [-1.3, 0.35], [-1.86, 0.32], [-1.94, 0.24], [-1.94, 0]], pit);
  for (const f of [1, -1]) {
    stamp(FLOURISH, top(-1.5, 0.79 * f), 0.98, 0.235, -0.02, 1, f, gold);
  }
  line(top, [[-0.86, 0.735], [-1.3, 0.665], [-1.95, 0.64], [-2.24, 0.66]], 0.013, gold);
  line(top, [[-2.0, 0], [-2.0, 0.46], [-2.12, 0.62], [-2.3, 0.62]], 0.007, gap);
  stamp(BAND, top(-2.14, 0), 0.16, 0.9, 0, 1, 1, { ...paint, h: 128 });

  // ------------------------------------------------------------ SAMPING
  poly(side, [[2.6, 0], [2.6, 0.2], [-2.6, 0.2], [-2.6, 0]], satin);
  line(side, [[0.78, 0.8], [0.8, 0.6], [0.7, 0.3], [0.62, 0.225], [-0.34, 0.225], [-0.38, 0.33]], 0.008, gap);
  line(side, [[-0.42, 0.835], [-0.4, 0.72]], 0.008, gap);
  line(side, [[0.72, 0.665], [0.1, 0.69], [-0.36, 0.735]], 0.005, gap);
  // lubang intake
  poly(side, [[-0.35, 0.715], [-0.53, 0.695], [-0.69, 0.525], [-0.65, 0.37], [-0.46, 0.325], [-0.4, 0.45]], pit);
  // handel pintu
  line(side, [[-0.14, 0.745], [-0.3, 0.755]], 0.026, gap);
  line(side, [[-0.145, 0.7455], [-0.295, 0.7545]], 0.014, satin);
  // ornamen pintu
  stamp(FLOURISH, side(0.3, 0.44), 0.76, 0.37, 0.05, -1, 1, gold);
  // sudut bemper depan
  stamp(FLOURISH2, side(1.93, 0.485), 0.36, 0.25, 0.62, -1, 1, gold);
  line(side, [[1.8, 0.735], [1.98, 0.655], [2.12, 0.6]], 0.02, gold);
  line(side, [[2.17, 0.62], [2.035, 0.47], [2.1, 0.24]], 0.036, gold);
  // spakbor depan ke pintu
  stamp(FLOURISH2, side(0.89, 0.66), 0.17, 0.15, -0.35, -1, 1, gold);
  // garis puncak spakbor belakang
  line(side, [[-0.6, 0.835], [-0.86, 0.9], [-1.3, 0.93], [-1.9, 0.925], [-2.28, 0.88]], 0.014, gold);
  stamp(FLOURISH, side(-2.02, 0.7), 0.46, 0.24, 0.1, 1, 1, gold);
  line(side, [[-1.79, 0.34], [-2.02, 0.42], [-2.28, 0.44]], 0.014, gold);
  line(side, [[-1.8, 0.6], [-2.24, 0.6]], 0.006, gap);
  // garis rok
  line(side, [[0.95, 0.205], [-0.86, 0.205]], 0.01, gold);
  // sirip pilar C
  for (let i = 0; i < 4; i++) line(side, [[-0.62 - i * 0.09, 0.9 + i * 0.008], [-0.7 - i * 0.09, 1.02 - i * 0.022]], 0.022, pit);

  // ------------------------------------------------------------ SAYAP
  const wy = 1390 * k;
  const wh = 160 * k;
  const px = (s: Style, a: number, b: number, w: number, h: number) => each(s, (x) => x.fillRect(a, b, w, h));
  px(paint, 0, wy - 4, size, wh + 8);
  const band = sheets(gold);
  [C, M, H].forEach((x, i) => {
    if (i === 2 && !withNormal) return;
    const w = size / 2;
    const h = 118 * k;
    x.drawImage(band[i], BAND[0], BAND[1], BAND[2], BAND[3], 0, wy + 20 * k, w, h);
    x.save();
    x.translate(size, 0);
    x.scale(-1, 1);
    x.drawImage(band[i], BAND[0], BAND[1], BAND[2], BAND[3], 0, wy + 20 * k, w, h);
    x.restore();
  });
  px(gold, 0, wy + 4 * k, size, 6 * k);
  px(gold, 0, wy + 146 * k, size, 14 * k);

  // ------------------------------------------------------------ TEKS BELAKANG
  px(satin, 0, 1560 * k, 760 * k, 118 * k);
  each(gold, (x) => {
    x.font = `700 ${84 * k}px "Chakra Petch", Arial, sans-serif`;
    x.textAlign = "center";
    x.textBaseline = "middle";
    const n = th.text.length;
    const step = Math.min(78, 700 / n) * k;
    for (let i = 0; i < n; i++) x.fillText(th.text[i], 374 * k + (i - (n - 1) / 2) * step, 1624 * k);
  });
  const white: Style = { c: "#f1f1ee", r: 0.5, m: 0, h: 128 };
  const ink: Style = { c: "#111", r: 0.5, m: 0, h: 150 };
  px(white, 0, 1716 * k, 512 * k, 126 * k);
  each(ink, (x) => {
    x.lineWidth = 4 * k;
    x.strokeRect(8 * k, 1727 * k, 490 * k, 106 * k);
    x.font = `700 ${88 * k}px "Chakra Petch", Arial, sans-serif`;
    x.textAlign = "center";
    x.textBaseline = "middle";
    x.fillText(th.plate, 253 * k, 1784 * k, 460 * k);
  });

  return {
    map: texture(C.canvas, true),
    orm: texture(M.canvas, false),
    normal: withNormal ? texture(heightToNormal(H.canvas, size / 2, 2.4), false) : null,
  };
}

/** Emblem perisai "WIDODO GURU SDIT INSANTAMA" seperti pada gambar referensi. */
export function paintEmblem(img: HTMLImageElement, size = 1024) {
  const u = size / 1024;
  const C = canvas(size);
  const M = canvas(size);
  const mask = ornamentMask(img);
  const shield = (x: Ctx, g: number) => {
    x.beginPath();
    const P: P2[] = [[512, 70 + g], [640, 128 + g * 0.8], [858 - g, 150 + g], [846 - g, 470], [760 - g * 0.8, 720], [512, 968 - g * 1.4], [264 + g * 0.8, 720], [178 + g, 470], [166 + g, 150 + g], [384, 128 + g * 0.8]];
    P.forEach((p, i) => (i ? x.lineTo(p[0] * u, p[1] * u) : x.moveTo(p[0] * u, p[1] * u)));
    x.closePath();
  };
  const both = (c: string, r: number, m: number, fn: (x: Ctx) => void) => {
    C.fillStyle = C.strokeStyle = c;
    M.fillStyle = M.strokeStyle = `rgb(255,${Math.round(r * 255)},${Math.round(m * 255)})`;
    fn(C);
    fn(M);
  };
  const g = C.createLinearGradient(0, 70 * u, 0, 960 * u);
  g.addColorStop(0, "#ffd673");
  g.addColorStop(0.45, "#e9a52f");
  g.addColorStop(1, "#b87a1c");
  M.fillStyle = "rgb(255,120,0)";
  M.fillRect(0, 0, size, size);
  M.fillStyle = "rgb(255,70,130)";
  C.fillStyle = g;
  for (const x of [C, M]) {
    shield(x, 0);
    x.fill();
  }
  both("#0b0b0d", 0.18, 0.4, (x) => {
    shield(x, 40);
    x.fill();
  });
  // ornamen di dalam perisai
  const goldC = tint(mask, "#f5b43c");
  const goldM = tint(mask, "rgb(255,78,120)");
  for (const [x, t] of [[C, goldC], [M, goldM]] as [Ctx, HTMLCanvasElement][]) {
    x.save();
    shield(x, 50);
    x.clip();
    x.translate(610 * u, 330 * u);
    x.rotate(-0.12);
    x.drawImage(t, ...FLOURISH, -290 * u, -260 * u, 620 * u, 470 * u);
    x.restore();
    x.save();
    shield(x, 50);
    x.clip();
    x.translate(500 * u, 760 * u);
    x.rotate(0.1);
    x.drawImage(t, ...FLOURISH2, -300 * u, -210 * u, 600 * u, 430 * u);
    x.restore();
  }
  both("#17171b", 0.12, 0.5, (x) => {
    x.save();
    shield(x, 46);
    x.clip();
    x.beginPath();
    x.moveTo(150 * u, 100 * u);
    x.lineTo(560 * u, 100 * u);
    x.lineTo(300 * u, 470 * u);
    x.lineTo(150 * u, 470 * u);
    x.fill();
    x.restore();
  });
  // pita
  const tail = (x: Ctx, s: number, e: number) => {
    x.beginPath();
    const P: P2[] = [[420, 452], [500, 470], [452, 545], [505, 625], [380, 610]];
    P.forEach(([a, b], i) => {
      const q: P2 = [(512 + s * (a + (i > 0 && i < 4 ? e : 0))) * u, (b + (i === 0 || i === 1 ? -e : i > 2 ? e : 0)) * u];
      if (i) x.lineTo(...q);
      else x.moveTo(...q);
    });
    x.closePath();
    x.fill();
  };
  const body = (x: Ctx, e: number) => {
    x.beginPath();
    x.moveTo((74 - e) * u, (440 - e) * u);
    x.quadraticCurveTo(512 * u, (392 - e) * u, (950 + e) * u, (440 - e) * u);
    x.lineTo((950 + e) * u, (622 + e) * u);
    x.quadraticCurveTo(512 * u, (574 + e) * u, (74 - e) * u, (622 + e) * u);
    x.closePath();
    x.fill();
  };
  both("#f2ae36", 0.28, 0.5, (x) => {
    tail(x, 1, 10);
    tail(x, -1, 10);
  });
  both("#0d0d10", 0.35, 0.3, (x) => {
    tail(x, 1, -6);
    tail(x, -1, -6);
  });
  both("#f5b43c", 0.28, 0.5, (x) => body(x, 0));
  both("#0e0e11", 0.3, 0.3, (x) => body(x, -16));
  both("#ffd36e", 0.4, 0.25, (x) => {
    x.textAlign = "center";
    x.textBaseline = "middle";
    x.font = `700 ${78 * u}px "Chakra Petch", Arial, sans-serif`;
    x.fillText("WIDODO GURU", 512 * u, 468 * u, 780 * u);
    x.font = `700 ${72 * u}px "Chakra Petch", Arial, sans-serif`;
    x.fillText("SDIT INSANTAMA", 512 * u, 546 * u, 820 * u);
  });
  return { map: texture(C.canvas, true, 16), orm: texture(M.canvas, false), canvas: C.canvas };
}
