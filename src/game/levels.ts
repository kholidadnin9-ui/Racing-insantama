import type { AssetName } from "./assets";

export type SceneryKind = "school" | "beach" | "volcano" | "city" | "snow";

export interface LevelDef {
  id: number;
  name: string;
  place: string;
  blurb: string;
  difficulty: string;
  laps: number;
  kind: SceneryKind;
  /** titik kontrol [x, z, y] */
  points: [number, number, number][];
  half: number;
  wall: number;
  grip: number;
  sky: { tex: AssetName; sunU: number; sunElev: number; rot: number; hazeTop: number };
  haze: [number, number, number];
  fog: [number, number];
  sun: { color: number; power: number };
  hemi: { sky: number; ground: number; power: number };
  env: { gain: number; boost: number; ground: [number, number, number] };
  exposure: number;
  night: number;
  ground: { a: AssetName; b: AssetName; tile: number; tint: number; tintB: number };
  backdrop: { tex: AssetName; height: number; base: number; repeat: number; tint: [number, number, number]; haze: number } | null;
  curb: [number, number];
  roadTint: number;
  wet: number;
  ai: { top: number; lat: number; accel: number; rubber: number };
  weather: "none" | "dust" | "snow";
}

export const LEVELS: LevelDef[] = [
  {
    id: 1,
    name: "Sirkuit Insantama",
    place: "Taman Sekolah",
    blurb: "Lintasan lebar di sekitar sekolah. Cocok untuk belajar menikung.",
    difficulty: "Mudah",
    laps: 2,
    kind: "school",
    points: [
      [0, -95, 0], [0, -20, 0], [0, 65, 0], [10, 140, 0.8], [58, 192, 2], [126, 192, 3], [168, 142, 3.4], [166, 78, 2.6],
      [200, 22, 1.6], [258, -8, 1], [276, -70, 0.6], [236, -124, 0.4], [164, -136, 0.2], [96, -166, 0], [32, -160, 0],
    ],
    half: 8.5,
    wall: 13,
    grip: 1,
    sky: { tex: "sky1", sunU: 0.595, sunElev: 48, rot: 0.12, hazeTop: 0.1 },
    haze: [0.74, 0.83, 0.92],
    fog: [140, 720],
    sun: { color: 0xfff1d6, power: 3.3 },
    hemi: { sky: 0xbcd8ff, ground: 0x7d8a5a, power: 1.25 },
    env: { gain: 1.2, boost: 5, ground: [0.2, 0.24, 0.14] },
    exposure: 1,
    night: 0,
    ground: { a: "grass", b: "ash", tile: 9, tint: 0xd6ecc0, tintB: 0xcfd0a0 },
    backdrop: { tex: "hills", height: 0.105, base: -0.012, repeat: 6, tint: [1.05, 1.08, 1.1], haze: 0.42 },
    curb: [0xd8261c, 0xf4f4f0],
    roadTint: 0xffffff,
    wet: 0,
    ai: { top: 45, lat: 20, accel: 9.5, rubber: 0.13 },
    weather: "none",
  },
  {
    id: 2,
    name: "Pesisir Mandalika",
    place: "Lombok",
    blurb: "Tikungan panjang di tepi laut saat matahari mulai turun.",
    difficulty: "Sedang",
    laps: 3,
    kind: "beach",
    points: [
      [0, -120, 0], [0, -35, 0], [0, 65, 0], [-6, 160, 0.4], [-52, 226, 0.8], [-132, 240, 1.2], [-196, 198, 1.6], [-204, 126, 1.8],
      [-160, 70, 1.6], [-154, 6, 1.4], [-200, -46, 1.6], [-218, -116, 1.4], [-176, -178, 0.8], [-100, -196, 0.3], [-30, -178, 0],
    ],
    half: 8,
    wall: 12.5,
    grip: 1,
    sky: { tex: "sky2", sunU: 0.638, sunElev: 13, rot: 0.32, hazeTop: 0.06 },
    haze: [0.86, 0.86, 0.82],
    fog: [160, 860],
    sun: { color: 0xffcf96, power: 3.5 },
    hemi: { sky: 0xc4dcfa, ground: 0xd8bc90, power: 2.1 },
    env: { gain: 1.1, boost: 3, ground: [0.4, 0.32, 0.22] },
    exposure: 1,
    night: 0,
    ground: { a: "sand", b: "grass", tile: 11, tint: 0xffe6c0, tintB: 0xd9e6b0 },
    backdrop: { tex: "hills", height: 0.12, base: -0.014, repeat: 6, tint: [1.1, 1.02, 0.96], haze: 0.5 },
    curb: [0x1478c8, 0xf6f4ea],
    roadTint: 0xfff4e4,
    wet: 0,
    ai: { top: 50, lat: 22.4, accel: 10.5, rubber: 0.11 },
    weather: "none",
  },
  {
    id: 3,
    name: "Savana Bromo",
    place: "Jawa Timur",
    blurb: "Naik turun lautan pasir di kaki gunung berapi saat fajar.",
    difficulty: "Menantang",
    laps: 3,
    kind: "volcano",
    points: [
      [0, -110, 0], [0, -20, 0], [0, 80, 1.5], [26, 156, 4], [98, 184, 7], [152, 138, 8], [146, 68, 6], [186, 16, 4.5],
      [252, 26, 5.5], [306, 76, 8], [372, 62, 9], [396, -12, 7], [352, -78, 4], [276, -92, 2], [212, -134, 2.5], [138, -190, 3], [58, -196, 1.5], [10, -168, 0.2],
    ],
    half: 8,
    wall: 12.5,
    grip: 0.95,
    sky: { tex: "sky3", sunU: 0.608, sunElev: 11, rot: -0.02, hazeTop: 0.08 },
    haze: [0.8, 0.62, 0.6],
    fog: [90, 620],
    sun: { color: 0xffb27c, power: 3.4 },
    hemi: { sky: 0xd2bfe6, ground: 0xa07c62, power: 2.5 },
    env: { gain: 1.15, boost: 2.5, ground: [0.26, 0.18, 0.14] },
    exposure: 1.05,
    night: 0.25,
    ground: { a: "ash", b: "sand", tile: 10, tint: 0xf4dcc4, tintB: 0xd8b69a },
    backdrop: { tex: "bromo", height: 0.2, base: -0.03, repeat: 4, tint: [1.15, 0.98, 0.96], haze: 0.34 },
    curb: [0xe08a1e, 0x1c1a1a],
    roadTint: 0xf6e4da,
    wet: 0,
    ai: { top: 53, lat: 24.2, accel: 12, rubber: 0.085 },
    weather: "dust",
  },
  {
    id: 4,
    name: "Jakarta Malam",
    place: "Ibu Kota",
    blurb: "Jalan basah, tikungan siku, dan lampu gedung pencakar langit.",
    difficulty: "Sulit",
    laps: 3,
    kind: "city",
    points: [
      [0, -130, 0], [0, -30, 0], [0, 80, 0], [0, 160, 0], [30, 214, 0], [96, 228, 0], [172, 226, 0], [222, 192, 0],
      [232, 126, 0], [270, 80, 0], [340, 70, 0], [380, 26, 0], [378, -48, 0], [334, -92, 0], [258, -98, 0], [212, -138, 0], [168, -190, 0], [92, -206, 0], [26, -194, 0],
    ],
    half: 8,
    wall: 10.4,
    grip: 0.94,
    sky: { tex: "sky4", sunU: 0.1, sunElev: 52, rot: 0, hazeTop: 0.16 },
    haze: [0.085, 0.09, 0.17],
    fog: [90, 640],
    sun: { color: 0x8ea8e8, power: 0.75 },
    hemi: { sky: 0x6474b4, ground: 0x4a3f3a, power: 1.7 },
    env: { gain: 0.9, boost: 2, ground: [0.03, 0.03, 0.045] },
    exposure: 1.15,
    night: 1,
    ground: { a: "paver", b: "asphalt", tile: 7, tint: 0xa9adc0, tintB: 0x8a90a8 },
    backdrop: null,
    curb: [0xe9a72f, 0x17171a],
    roadTint: 0xb9bfd2,
    wet: 1,
    ai: { top: 56.5, lat: 26.2, accel: 13, rubber: 0.075 },
    weather: "none",
  },
  {
    id: 5,
    name: "Puncak Jaya",
    place: "Papua",
    blurb: "Jalan licin bersalju dengan tikungan rapat. Ujian terakhir sang juara.",
    difficulty: "Juara",
    laps: 3,
    kind: "snow",
    points: [
      [0, -120, 0], [0, -30, 0], [0, 70, 2], [-24, 150, 6], [-96, 178, 10], [-150, 132, 13], [-138, 60, 14], [-176, 4, 16],
      [-244, 12, 19], [-280, 76, 21], [-262, 150, 20], [-296, 214, 18], [-372, 216, 16], [-412, 150, 15], [-398, 68, 14], [-366, -4, 12],
      [-386, -84, 10], [-344, -150, 8], [-262, -150, 6], [-196, -112, 4.5], [-122, -132, 2.5], [-72, -186, 1], [-18, -180, 0],
    ],
    half: 7.8,
    wall: 11.6,
    grip: 0.78,
    sky: { tex: "sky5", sunU: 0.62, sunElev: 24, rot: 0.2, hazeTop: 0.14 },
    haze: [0.82, 0.88, 0.95],
    fog: [70, 520],
    sun: { color: 0xffe9d2, power: 2.6 },
    hemi: { sky: 0xc4dcff, ground: 0xb4c4dc, power: 1.7 },
    env: { gain: 1.25, boost: 3, ground: [0.62, 0.68, 0.78] },
    exposure: 0.95,
    night: 0.15,
    ground: { a: "snow", b: "rock", tile: 12, tint: 0xf3f8ff, tintB: 0xb9bcc6 },
    backdrop: { tex: "peaks", height: 0.21, base: -0.03, repeat: 4, tint: [1.02, 1.05, 1.1], haze: 0.36 },
    curb: [0xd8261c, 0xf6f8fb],
    roadTint: 0xdfe8f4,
    wet: 0.35,
    ai: { top: 58, lat: 27.5, accel: 13, rubber: 0.065 },
    weather: "snow",
  },
];
