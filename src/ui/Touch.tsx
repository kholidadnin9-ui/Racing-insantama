import { useEffect, useRef, useState, type PointerEvent as PE, type ReactNode } from "react";
import type { Game } from "../game/game";
import * as I from "./icons";

/** Joystick mengambang: muncul di titik sentuhan pertama pada area kiri layar. */
function Joystick({ game }: { game: Game }) {
  const zone = useRef<HTMLDivElement>(null);
  const base = useRef<HTMLDivElement>(null);
  const knob = useRef<HTMLDivElement>(null);
  const id = useRef<number | null>(null);
  // jangkauan tuas lebih besar di tablet
  const [R] = useState(() => (Math.min(window.innerWidth, window.innerHeight) >= 600 ? 74 : 58));
  const org = useRef({ x: 0, y: 0 });

  const move = (e: PE) => {
    if (id.current !== e.pointerId) return;
    const r = zone.current!.getBoundingClientRect();
    let dx = e.clientX - r.left - org.current.x;
    let dy = e.clientY - r.top - org.current.y;
    const l = Math.hypot(dx, dy);
    if (l > R) {
      dx *= R / l;
      dy *= R / l;
    }
    game.input.touch.x = dx / R;
    game.input.touch.y = -dy / R;
    knob.current!.style.transform = `translate(${dx}px, ${dy}px)`;
  };
  const down = (e: PE) => {
    if (id.current !== null) return;
    e.preventDefault();
    id.current = e.pointerId;
    zone.current!.setPointerCapture(e.pointerId);
    const r = zone.current!.getBoundingClientRect();
    const m = R + 12;
    const x = Math.min(r.width - m, Math.max(m, e.clientX - r.left));
    const y = Math.min(r.height - m, Math.max(m, e.clientY - r.top));
    org.current = { x, y };
    const b = base.current!;
    b.style.left = `${x}px`;
    b.style.top = `${y}px`;
    b.style.bottom = "auto";
    b.dataset.on = "1";
    move(e);
  };
  const up = (e: PE) => {
    if (id.current !== e.pointerId) return;
    id.current = null;
    game.input.touch.x = game.input.touch.y = 0;
    knob.current!.style.transform = "";
    const b = base.current!;
    b.style.left = b.style.top = b.style.bottom = "";
    b.dataset.on = "0";
  };

  return (
    <div
      ref={zone}
      data-testid="joystick"
      className="pad pointer-events-auto absolute bottom-0 left-0 h-[72%] w-[44%] tall:h-[46%] tall:w-1/2"
      onPointerDown={down}
      onPointerMove={move}
      onPointerUp={up}
      onPointerCancel={up}
    >
      <div
        ref={base}
        style={{ width: R * 2.32, height: R * 2.32 }}
        className="absolute bottom-[calc(1.1rem+env(safe-area-inset-bottom))] left-[calc(5.4rem+env(safe-area-inset-left))] md:left-[calc(7rem+env(safe-area-inset-left))] short:left-[calc(5.4rem+env(safe-area-inset-left))] -translate-x-1/2 opacity-75 data-[on='1']:-translate-y-1/2 data-[on='1']:opacity-100 tall:bottom-[calc(2.4rem+env(safe-area-inset-bottom))]"
      >
        <svg viewBox="0 0 134 134" className="absolute inset-0" aria-hidden="true">
          <circle cx="67" cy="67" r="64" fill="rgba(12,12,14,.55)" stroke="#f0b43c" strokeWidth="2.5" />
          <circle cx="67" cy="67" r="42" fill="none" stroke="rgba(245,240,228,.22)" strokeWidth="1.5" />
          <g fill="#f0b43c">
            <path d="M67 9l8 10H59zM67 125l8-10H59zM9 67l10-8v16zM125 67l-10-8v16z" />
          </g>
        </svg>
        <div ref={knob} className="absolute inset-[28%] rounded-full border-2 border-gold bg-coal shadow-[inset_0_6px_10px_rgba(255,255,255,.16),0_6px_14px_rgba(0,0,0,.6)]">
          <div className="absolute inset-[22%] rounded-full border-2 border-led/80 shadow-[0_0_12px_rgba(73,168,255,.7)]" />
        </div>
      </div>
    </div>
  );
}

type Key = "gas" | "brake" | "nitro" | "drift";
function Pedal({ game, k, label, className, children }: { game: Game; k: Key; label: string; className: string; children?: ReactNode }) {
  const set = (on: boolean) => (e: PE<HTMLButtonElement>) => {
    e.preventDefault();
    if (on) e.currentTarget.setPointerCapture(e.pointerId);
    game.input.touch[k] = on;
    e.currentTarget.dataset.on = on ? "1" : "0";
  };
  return (
    <button
      type="button"
      tabIndex={-1}
      data-testid={`pedal-${k}`}
      className={`pad pedal pointer-events-auto flex flex-col items-center justify-center gap-0.5 font-bold ${className}`}
      onPointerDown={set(true)}
      onPointerUp={set(false)}
      onPointerCancel={set(false)}
      onLostPointerCapture={set(false)}
      onContextMenu={(e) => e.preventDefault()}
    >
      {children}
      {label}
    </button>
  );
}

export function TouchControls({ game }: { game: Game }) {
  useEffect(() => () => game.input.reset(), [game]);
  return (
    <div className="pointer-events-none absolute inset-0 text-sm">
      <Joystick game={game} />
      <div className="absolute right-[calc(1rem+env(safe-area-inset-right))] bottom-[calc(1rem+env(safe-area-inset-bottom))] grid origin-bottom-right grid-cols-[4.6rem_5.6rem] items-end gap-2.5 md:scale-125 short:scale-100 tall:bottom-[calc(2rem+env(safe-area-inset-bottom))]">
        <Pedal game={game} k="drift" label="Drift" className="cut h-15 bg-ink/75 text-ivory" />
        <Pedal game={game} k="nitro" label="Nitro" className="cut h-17 bg-[linear-gradient(to_top,#1b7be0_var(--nitro,0%),#0b2a4e_var(--nitro,0%))] text-white">
          <I.Bolt className="size-6" />
        </Pedal>
        <Pedal game={game} k="brake" label="Rem" className="cut h-21 bg-flag/90 text-base text-white" />
        <Pedal game={game} k="gas" label="Gas" className="cut h-28 bg-gold text-xl text-ink" />
      </div>
    </div>
  );
}
