import { useEffect, useMemo, useRef } from "react";
import type { Game } from "../game/game";
import { Track } from "../game/track";
import { formatTime } from "../game/util";
import * as I from "./icons";

/** Panel balapan. Angka diperbarui langsung ke DOM agar React tidak merender ulang tiap frame. */
export function Hud({ game, touch, onPause }: { game: Game; touch: boolean; onPause: () => void }) {
  const root = useRef<HTMLDivElement>(null);
  const level = game.level;
  const map = useMemo(() => new Track(level, 5).svg(100, 9), [level]);

  useEffect(() => {
    const el = root.current!;
    const q = (n: string) => el.querySelector<HTMLElement>(`[data-h="${n}"]`)!;
    const N = { pos: q("pos"), lap: q("lap"), time: q("time"), best: q("best"), speed: q("speed"), gear: q("gear"), rpm: q("rpm"), nitro: q("nitro"), wrong: q("wrong"), lines: q("lines"), list: q("list") };
    const dots = Array.from(el.querySelectorAll<SVGCircleElement>("[data-dot]"));
    const rows = Array.from(N.list.children) as HTMLElement[];
    const cache = new Map<HTMLElement, string>();
    const put = (n: HTMLElement, t: string) => {
      if (cache.get(n) !== t) {
        cache.set(n, t);
        n.textContent = t;
      }
    };
    let raf = 0;
    let f = 0;
    const tick = () => {
      raf = requestAnimationFrame(tick);
      const h = game.hud;
      put(N.speed, String(h.speed));
      put(N.time, formatTime(h.time || 0.001));
      put(N.gear, h.gear < 0 ? "R" : String(h.gear));
      N.rpm.style.setProperty("--v", (h.rpm * 100).toFixed(1));
      N.nitro.style.setProperty("--v", h.nitro.toFixed(1));
      N.nitro.style.filter = h.nitroOn ? "brightness(1.5)" : "";
      const fast = Math.max(0, (h.speed - 205) / 110) + (h.nitroOn ? 0.45 : 0);
      N.lines.style.opacity = Math.min(1, fast).toFixed(2);
      if (fast > 0) N.lines.style.transform = `rotate(${(Math.random() * 7).toFixed(1)}deg) scale(1.5)`;
      if (f++ % 6) return;
      el.parentElement?.style.setProperty("--nitro", `${h.nitro.toFixed(0)}%`);
      put(N.pos, String(h.pos));
      put(N.lap, `${h.lap}/${h.laps}`);
      put(N.best, h.bestLap ? formatTime(h.bestLap) : "");
      N.wrong.style.display = h.wrong ? "" : "none";
      h.dots.forEach((d, i) => {
        const [x, y] = map.map(d.x, d.z);
        dots[i]?.setAttribute("cx", x.toFixed(1));
        dots[i]?.setAttribute("cy", y.toFixed(1));
      });
      h.order.forEach((o, i) => {
        const r = rows[i];
        if (!r) return;
        put(r.children[2] as HTMLElement, o.name);
        (r.children[1] as HTMLElement).style.background = o.color;
        r.style.color = o.me ? "var(--color-gold)" : "";
      });
    };
    tick();
    return () => cancelAnimationFrame(raf);
  }, [game, map]);

  return (
    <div ref={root} className="pointer-events-none absolute inset-0 tabular-nums">
      <div data-h="lines" className="lines absolute inset-0 opacity-0" />

      {/* posisi */}
      <div className="absolute top-[max(.75rem,env(safe-area-inset-top))] left-[max(.75rem,env(safe-area-inset-left))] w-36 sm:w-40">
        <div className="cut-r flex items-end gap-1 bg-ink/80 py-1 pr-6 pl-3 tall:w-24 tall:pr-2 tall:md:w-auto">
          <span data-h="pos" className="text-5xl leading-none font-bold italic text-gold short:text-4xl sm:text-6xl">6</span>
          <span className="pb-0.5 text-lg font-semibold text-ivory/80">/6</span>
        </div>
        {touch && <Cluster compact />}
        <ol data-h="list" className="mt-1.5 hidden w-36 space-y-px text-sm font-semibold md:block short:hidden">
          {Array.from({ length: 6 }, (_, i) => (
            <li key={i} className="flex items-center gap-2 bg-ink/80 px-2 py-0.5">
              <span className="w-3 text-ivory/70">{i + 1}</span>
              <span className="h-3 w-1" />
              <span />
            </li>
          ))}
        </ol>
      </div>

      {/* putaran & waktu */}
      <div className="absolute top-[max(.75rem,env(safe-area-inset-top))] left-1/2 -translate-x-1/2 tall:left-[7.1rem] tall:translate-x-0 tall:md:left-1/2 tall:md:-translate-x-1/2">
        <div className="cut flex items-center gap-3 bg-ink/80 px-6 py-1.5 text-center sm:gap-5 sm:px-8">
          <div className="leading-tight">
            <div className="text-xs text-ash">Putaran</div>
            <div data-h="lap" className="text-lg font-bold sm:text-xl">1/2</div>
          </div>
          <div className="min-w-20 leading-tight sm:min-w-24">
            <div className="text-xs text-ash">Waktu</div>
            <div data-h="time" className="text-lg font-bold sm:text-xl">0:00.00</div>
          </div>
        </div>
        <div data-h="best" className="mt-1 text-center text-sm font-semibold text-ivory [text-shadow:0_1px_4px_#000] empty:hidden before:content-['Terbaik_']" />
      </div>

      {/* peta & tombol */}
      <div className="absolute top-[max(.75rem,env(safe-area-inset-top))] right-[max(.75rem,env(safe-area-inset-right))] flex flex-row-reverse items-start gap-2 tall:flex-col tall:items-end">
        <div className="pointer-events-auto flex flex-col gap-2">
          <button onClick={onPause} aria-label="Jeda" className="grid size-11 place-items-center bg-ink/80 text-ivory hover:bg-gold hover:text-ink">
            <I.Pause className="size-5" />
          </button>
          <button onClick={() => game.cycleCamera()} aria-label="Ganti kamera" className="grid size-11 place-items-center bg-ink/80 text-ivory hover:bg-gold hover:text-ink">
            <I.Camera className="size-5" />
          </button>
        </div>
        <svg viewBox="0 0 100 100" className="size-24 bg-ink/65 sm:size-32 md:size-36 short:size-24" aria-hidden="true">
          <path d={map.path} fill="none" stroke="#0c0c0e" strokeWidth="7" strokeLinejoin="round" />
          <path d={map.path} fill="none" stroke="#f5f0e4" strokeWidth="3.2" strokeLinejoin="round" />
          {[0, 1, 2, 3, 4, 5].map((i) => {
            const me = i === 0;
            const c = ["#f0b43c", "#ff4a3d", "#ffffff", "#4d9bff", "#43d684", "#ff9a3a"][i];
            return <circle key={i} data-dot r={me ? 5 : 3.4} fill={c} stroke="#0c0c0e" strokeWidth="1.4" style={{ order: me ? 9 : 0 }} />;
          })}
        </svg>
      </div>

      {!touch && (
        <div className="absolute right-[max(1rem,env(safe-area-inset-right))] bottom-[max(1rem,env(safe-area-inset-bottom))] w-64">
          <Cluster />
        </div>
      )}

      <div data-h="wrong" style={{ display: "none" }} className="cut absolute top-[32%] left-1/2 -translate-x-1/2 bg-flag px-8 py-2 text-center text-xl font-bold whitespace-nowrap sm:text-2xl">
        Salah arah, putar balik!
      </div>
    </div>
  );
}

/** Gigi, kecepatan, putaran mesin, dan isi nitro. */
function Cluster({ compact }: { compact?: boolean }) {
  return (
    <div className={`bg-ink/80 ${compact ? "cut-r mt-1 pt-1 pr-5 pb-2 pl-3" : "cut-l pt-1.5 pr-3 pb-2.5 pl-6"}`} style={{ ["--c" as string]: compact ? "14px" : "18px" }}>
      <div className="flex items-end justify-end gap-2">
        <span data-h="gear" className={`mr-auto grid place-items-center bg-gold leading-none font-bold text-ink ${compact ? "mb-0.5 size-6 text-base" : "mb-1 size-7 text-lg"}`}>1</span>
        <span data-h="speed" className={`${compact ? "text-3xl" : "text-6xl"} leading-none font-bold italic`}>0</span>
        <span className="pb-0.5 text-sm text-ash">km/j</span>
      </div>
      <div className={`relative mt-1.5 bg-ivory/15 ${compact ? "h-1.5" : "h-2.5"}`}>
        <div data-h="rpm" className="meter absolute inset-0 bg-linear-to-r from-ivory from-40% via-gold via-75% to-flag" />
        <div className="ticks absolute inset-0" />
      </div>
      <div className="mt-1.5 flex items-center gap-1.5">
        <I.Bolt className="size-4 text-led" />
        <div className={`relative flex-1 bg-ivory/15 ${compact ? "h-2" : "h-2.5"}`}>
          <div data-h="nitro" className="meter absolute inset-0 bg-led" />
        </div>
      </div>
    </div>
  );
}
