import type { Settings } from "./game/game";

export interface Save {
  unlocked: number;
  best: Record<number, number>;
  stars: Record<number, number>;
  settings: Settings;
}

const KEY = "insantama-racing-v1";

const fresh = (): Save => ({
  unlocked: 1,
  best: {},
  stars: {},
  settings: { quality: "auto", sound: true, music: true, autoGas: false, assist: true },
});

export function loadSave(): Save {
  const base = fresh();
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return base;
    const s = JSON.parse(raw) as Partial<Save>;
    return { ...base, ...s, settings: { ...base.settings, ...s.settings } };
  } catch {
    return base;
  }
}

export function writeSave(s: Save) {
  try {
    localStorage.setItem(KEY, JSON.stringify(s));
  } catch {
    /* penyimpanan bisa saja diblokir; permainan tetap jalan */
  }
}

export const starsFor = (pos: number) => Math.max(0, 4 - pos);
