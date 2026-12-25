import { clamp } from "./util";
import type { Control } from "./vehicle";

export class Input {
  private keys = new Set<string>();
  touch = { x: 0, y: 0, gas: false, brake: false, nitro: false, drift: false };
  autoGas = false;
  onKey: (code: string) => void = () => {};

  private down = (e: KeyboardEvent) => {
    const t = e.target as HTMLElement | null;
    if (t && /INPUT|SELECT|TEXTAREA/.test(t.tagName)) return;
    if (["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", "Space"].includes(e.code) && this.captureKeys) e.preventDefault();
    if (!e.repeat) this.onKey(e.code);
    this.keys.add(e.code);
  };
  private up = (e: KeyboardEvent) => this.keys.delete(e.code);
  private blur = () => this.reset();
  captureKeys = false;

  constructor() {
    window.addEventListener("keydown", this.down);
    window.addEventListener("keyup", this.up);
    window.addEventListener("blur", this.blur);
  }

  reset() {
    this.keys.clear();
    this.touch = { x: 0, y: 0, gas: false, brake: false, nitro: false, drift: false };
  }

  private k(...c: string[]) {
    return c.some((x) => this.keys.has(x));
  }

  read(): Control {
    const t = this.touch;
    let steer = (this.k("ArrowRight", "KeyD") ? 1 : 0) - (this.k("ArrowLeft", "KeyA") ? 1 : 0);
    let throttle = this.k("ArrowUp", "KeyW") ? 1 : 0;
    let brake = this.k("ArrowDown", "KeyS") ? 1 : 0;
    let nitro = this.k("ShiftLeft", "ShiftRight", "KeyN");
    let drift = this.k("Space");
    let analog = false;

    if (Math.abs(t.x) > 0.06) {
      const a = (Math.abs(t.x) - 0.06) / 0.94;
      steer = Math.sign(t.x) * Math.pow(a, 1.3);
      analog = true;
    }
    if (t.gas || t.y > 0.32) throttle = 1;
    if (t.brake || t.y < -0.45) brake = 1;
    nitro ||= t.nitro;
    drift ||= t.drift;

    const pads = typeof navigator.getGamepads === "function" ? navigator.getGamepads() : [];
    for (const p of pads) {
      if (!p || !p.connected || p.axes.length < 2) continue;
      const x = p.axes[0];
      if (Math.abs(x) > 0.12) {
        steer = clamp(Math.sign(x) * Math.pow((Math.abs(x) - 0.12) / 0.88, 1.3), -1, 1);
        analog = true;
      }
      const b = (i: number) => p.buttons[i]?.value ?? 0;
      if (b(7) > 0.05) throttle = Math.max(throttle, b(7));
      if (b(6) > 0.05) brake = Math.max(brake, b(6));
      nitro ||= b(0) > 0.5;
      drift ||= b(1) > 0.5 || b(2) > 0.5;
      break;
    }
    if (this.autoGas && brake < 0.1) throttle = Math.max(throttle, 1);
    if (brake > 0.1 && !t.gas) throttle = 0;
    return { steer, throttle, brake, nitro, drift, analog };
  }

  dispose() {
    window.removeEventListener("keydown", this.down);
    window.removeEventListener("keyup", this.up);
    window.removeEventListener("blur", this.blur);
  }
}
