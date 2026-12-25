import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { LEVELS } from "../game/levels";
import { Track } from "../game/track";
import { formatTime } from "../game/util";
import type { RaceResult, Settings } from "../game/game";
import { starsFor, type Save } from "../store";
import ornament from "../assets/ornament.webp";
import lv1 from "../assets/lv1.webp";
import lv2 from "../assets/lv2.webp";
import lv3 from "../assets/lv3.webp";
import lv4 from "../assets/lv4.webp";
import lv5 from "../assets/lv5.webp";
import * as I from "./icons";

const SHOTS = [lv1, lv2, lv3, lv4, lv5];

// ---------------------------------------------------------------- tombol
export function Primary({ children, onClick, auto, className = "" }: { children: ReactNode; onClick: () => void; auto?: boolean; className?: string }) {
  return (
    <button autoFocus={auto} onClick={onClick} className={`cut min-h-13 bg-gold px-8 text-lg font-bold text-ink transition-colors hover:bg-[#ffd06a] active:bg-gold-deep ${className}`}>
      {children}
    </button>
  );
}
export function Secondary({ children, onClick, className = "" }: { children: ReactNode; onClick: () => void; className?: string }) {
  return (
    <button onClick={onClick} className={`cut min-h-12 bg-ivory/12 px-7 text-base font-semibold text-ivory transition-colors hover:bg-ivory/25 active:bg-ivory/35 ${className}`}>
      {children}
    </button>
  );
}

/** Panel hitam-emas miring; di layar tegak berubah menjadi panel bawah. */
function Livery({ children, wide }: { children: ReactNode; wide?: boolean }) {
  return (
    <div className={`slide-in absolute inset-y-0 left-0 ${wide ? "w-[min(40rem,64vw)]" : "w-[min(37rem,54vw)]"} tall:inset-x-0 tall:top-auto tall:bottom-0 tall:w-full ${wide ? "tall:max-h-[82%]" : ""} flex tall:block`}>
      <div className="livery absolute inset-0" />
      <div className="livery absolute inset-0">
        <div
          className="batik absolute -right-6 -bottom-10 h-[74%] w-[92%] opacity-[.13] tall:-top-4 tall:-right-10 tall:h-[88%] tall:w-[70%]"
          style={{ ["--orn" as string]: `url(${ornament})`, maskSize: "225% auto", WebkitMaskSize: "225% auto", maskPosition: "0% 100%", WebkitMaskPosition: "0% 100%" }}
        />
      </div>
      <div className="livery-edge absolute inset-0" />
      <div className="relative flex w-full flex-col overflow-y-auto py-6 pr-28 pl-[max(1.5rem,env(safe-area-inset-left))] md:pl-14 tall:max-h-[82dvh] tall:px-6 tall:pt-16 tall:pb-[max(1.5rem,env(safe-area-inset-bottom))] short:py-2.5 short:pr-20">
        <div className="my-auto">{children}</div>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------- pemuatan
/** Tanpa nilai p, bilah bergerak terus (dipakai saat membangun lintasan). */
export function Loading({ p, title, note }: { p?: number; title: string; note: string }) {
  return (
    <div className="absolute inset-0 grid place-items-center bg-ink p-6">
      <div className="w-full max-w-md">
        <p className="text-4xl leading-none font-bold italic sm:text-5xl">{title}</p>
        <div className="cut mt-5 h-3 bg-ivory/15" style={{ ["--c" as string]: "6px" }} role="progressbar" aria-valuenow={p === undefined ? undefined : Math.round(p * 100)} aria-valuemin={0} aria-valuemax={100}>
          {p === undefined ? <div className="sweep h-full w-2/5 bg-gold" /> : <div className="h-full bg-gold transition-[width] duration-200" style={{ width: `${p * 100}%` }} />}
        </div>
        <p className="mt-3 text-base text-ash">{note}</p>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------- menu
export function Menu({ save, onPlay, onLevels, onSettings, onHelp }: { save: Save; onPlay: () => void; onLevels: () => void; onSettings: () => void; onHelp: () => void }) {
  const next = LEVELS[Math.min(save.unlocked, 5) - 1];
  return (
    <Livery>
      <h1 className="text-[clamp(2.9rem,7.2vw,6rem)] leading-[.86] font-bold tracking-tight italic tall:text-[clamp(3rem,15vw,5.5rem)] short:text-5xl">
        <span className="block text-gold">Insantama</span>
        <span className="block">Racing</span>
      </h1>
      <p className="mt-4 max-w-[24rem] text-lg leading-snug text-ivory/85 short:mt-2 short:text-base">Lima sirkuit, dari halaman sekolah sampai puncak bersalju Papua.</p>
      <div className="mt-7 flex max-w-sm flex-col gap-2.5 short:mt-3 short:gap-2 tall:mt-5 tall:max-w-none">
        <Primary auto onClick={onPlay} className="py-2 text-left">
          <span className="block leading-tight">Mulai balapan</span>
          <span className="block text-sm leading-tight font-semibold">
            Level {next.id}, {next.name}
          </span>
        </Primary>
        <Secondary onClick={onLevels} className="text-left">Pilih level</Secondary>
        <div className="grid grid-cols-2 gap-2.5">
          <Secondary onClick={onHelp} className="px-3 whitespace-nowrap short:px-2 short:text-sm">Cara main</Secondary>
          <Secondary onClick={onSettings} className="px-3 whitespace-nowrap short:px-2 short:text-sm">Pengaturan</Secondary>
        </div>
      </div>
    </Livery>
  );
}

// ---------------------------------------------------------------- pilih level
export function Levels({ save, onBack, onPlay }: { save: Save; onBack: () => void; onPlay: (id: number) => void }) {
  const [sel, setSel] = useState(Math.min(save.unlocked, 5));
  const maps = useMemo(() => LEVELS.map((l) => new Track(l, 6).svg(100, 7).path), []);
  const total = Object.values(save.stars).reduce((a, b) => a + b, 0);
  const list = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      const d = e.code === "ArrowRight" || e.code === "ArrowDown" ? 1 : e.code === "ArrowLeft" || e.code === "ArrowUp" ? -1 : 0;
      if (!d) return;
      e.preventDefault();
      setSel((s) => {
        const n = Math.min(5, Math.max(1, s + d));
        list.current?.querySelectorAll<HTMLElement>("[data-lv]")[n - 1]?.focus();
        return n;
      });
    };
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  }, []);
  return (
    <div className="absolute inset-0 flex flex-col bg-ink pt-[env(safe-area-inset-top)] pb-[env(safe-area-inset-bottom)]">
      <header className="flex items-center gap-3 px-3 py-2 sm:px-6 sm:py-4 short:py-1">
        <button onClick={onBack} aria-label="Kembali" className="grid size-12 place-items-center hover:text-gold">
          <I.Back className="size-7" />
        </button>
        <h2 className="text-2xl font-bold italic sm:text-4xl">Pilih level</h2>
        <p className="ml-auto flex items-center gap-1.5 text-lg font-bold">
          <I.Star on className="size-6" />
          {total}
          <span className="text-ash">/15</span>
        </p>
      </header>
      <div ref={list} className="flex min-h-0 flex-1 gap-1.5 overflow-hidden px-2 pb-2 sm:px-6 sm:pb-6 tall:flex-col">
        {LEVELS.map((l, i) => {
          const open = l.id <= save.unlocked;
          const on = sel === l.id;
          return (
            <div
              key={l.id}
              className={`group relative min-h-0 min-w-0 overflow-hidden transition-[flex-grow] duration-300 ease-out ${on ? "grow-[3.4]" : "grow"} shrink basis-0 [clip-path:polygon(26px_0,100%_0,calc(100%-26px)_100%,0_100%)] [&:not(:first-child)]:-ml-5 tall:[&:not(:first-child)]:ml-0 tall:[clip-path:polygon(0_0,100%_0,calc(100%-22px)_100%,0_100%)]`}
            >
              <img src={SHOTS[i]} alt="" className={`absolute inset-0 h-full w-full object-cover object-[50%_62%] transition duration-300 ${open ? "" : "grayscale"} ${on ? "" : "brightness-[.62] group-hover:brightness-90"}`} />
              <div className="absolute inset-0 bg-linear-to-t from-ink from-8% via-ink/70 via-38% to-transparent to-72% tall:bg-linear-to-r tall:from-ink tall:via-ink/75 tall:via-60%" />
              <button data-lv onClick={() => (on && open ? onPlay(l.id) : setSel(l.id))} aria-pressed={on} aria-label={`Level ${l.id} ${l.name}${open ? "" : ", terkunci"}`} className="absolute inset-0" />
              <div className="pointer-events-none absolute inset-x-0 bottom-0 flex flex-col items-start p-3 pl-7 sm:p-5 sm:pl-9 tall:inset-y-0 tall:justify-center tall:p-3 tall:pl-4 short:p-2 short:pl-7">
                <div className="flex items-baseline gap-2">
                  <span className="text-5xl leading-none font-bold text-gold italic sm:text-7xl short:text-4xl tall:text-5xl">{l.id}</span>
                  {!open && <I.Lock className="size-6 text-ivory" />}
                </div>
                <h3 className={`mt-1 leading-tight font-bold ${on ? "text-2xl sm:text-3xl short:text-xl" : "hidden text-lg lg:block tall:block"}`}>{l.name}</h3>
                {on ? (
                  <>
                    <p className="max-w-[26rem] text-base text-ivory/90 short:hidden tall:pr-16">
                      {l.place}. {l.blurb}
                    </p>
                    <div className="mt-2 flex flex-wrap items-center gap-x-5 gap-y-1 text-sm font-semibold sm:text-base">
                      <span className="flex">{[1, 2, 3].map((n) => <I.Star key={n} on={(save.stars[l.id] ?? 0) >= n} />)}</span>
                      <span>{l.difficulty}</span>
                      <span>{l.laps} putaran</span>
                      {save.best[l.id] && <span className="tabular-nums">Rekor {formatTime(save.best[l.id])}</span>}
                    </div>
                    {open ? (
                      <Primary onClick={() => onPlay(l.id)} className="pointer-events-auto mt-3 short:mt-1.5 short:min-h-11 tall:mt-2 tall:min-h-11">Balap di sini</Primary>
                    ) : (
                      <p className="mt-3 text-base font-semibold text-gold">Finis 3 besar di level {l.id - 1} untuk membuka.</p>
                    )}
                  </>
                ) : null}
              </div>
              {on && (
                <svg viewBox="0 0 100 100" className="pointer-events-none absolute top-3 right-5 size-24 sm:size-40 short:size-24 tall:top-auto tall:right-6 tall:bottom-3 tall:size-24" aria-hidden="true">
                  <path d={maps[i]} fill="none" stroke="#0c0c0e" strokeOpacity=".75" strokeWidth="8" strokeLinejoin="round" />
                  <path d={maps[i]} fill="none" stroke="#f0b43c" strokeWidth="3.4" strokeLinejoin="round" />
                </svg>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}

// ---------------------------------------------------------------- dialog
function Dialog({ title, children, onClose }: { title: string; children: ReactNode; onClose?: () => void }) {
  useEffect(() => {
    const k = (e: KeyboardEvent) => e.code === "Escape" && onClose?.();
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  }, [onClose]);
  return (
    <div className="absolute inset-0 z-20 grid place-items-center bg-ink/70 p-3" role="dialog" aria-modal="true" aria-label={title}>
      <div className="max-h-full w-full max-w-lg overflow-y-auto border-t-4 border-gold bg-coal p-5 sm:p-7 short:max-w-2xl short:p-4">
        <h2 className="mb-4 text-3xl font-bold italic short:mb-2 short:text-2xl">{title}</h2>
        {children}
      </div>
    </div>
  );
}

function Toggle({ label, note, on, set }: { label: string; note?: string; on: boolean; set: (v: boolean) => void }) {
  return (
    <button role="switch" aria-checked={on} onClick={() => set(!on)} className="flex min-h-13 w-full items-center gap-4 py-2 text-left">
      <span className="flex-1">
        <span className="block text-lg leading-tight font-semibold">{label}</span>
        {note && <span className="block text-sm text-ash">{note}</span>}
      </span>
      <span className={`cut relative h-7 w-14 transition-colors ${on ? "bg-gold" : "bg-ivory/20"}`} style={{ ["--c" as string]: "7px" }}>
        <span className={`cut absolute inset-y-1 w-6 transition-[left] ${on ? "left-7 bg-ink" : "left-1 bg-ivory"}`} style={{ ["--c" as string]: "5px" }} />
      </span>
    </button>
  );
}

export function SettingsDialog({ s, inRace, set, onClose }: { s: Settings; inRace: boolean; set: (s: Settings) => void; onClose: () => void }) {
  const Q: [Settings["quality"], string][] = [["auto", "Otomatis"], ["low", "Rendah"], ["medium", "Sedang"], ["high", "Tinggi"]];
  return (
    <Dialog title="Pengaturan" onClose={onClose}>
      <div className="divide-y divide-ivory/12 short:grid short:grid-cols-2 short:gap-x-8 short:divide-y-0">
        <Toggle label="Efek suara" on={s.sound} set={(sound) => set({ ...s, sound })} />
        <Toggle label="Musik" on={s.music} set={(music) => set({ ...s, music })} />
        <Toggle label="Gas otomatis" note="Mobil melaju sendiri, kamu tinggal menyetir." on={s.autoGas} set={(autoGas) => set({ ...s, autoGas })} />
        <Toggle label="Bantuan setir" note="Mobil dibantu tetap searah lintasan." on={s.assist} set={(assist) => set({ ...s, assist })} />
        <fieldset disabled={inRace} className="py-3 disabled:opacity-50 short:col-span-2 short:py-1">
          <legend className="text-lg font-semibold">Kualitas grafis</legend>
          <div className="mt-1 grid grid-cols-4 gap-1">
            {Q.map(([k, n]) => (
              <button key={k} aria-pressed={s.quality === k} onClick={() => set({ ...s, quality: k })} className={`min-h-11 text-sm font-semibold sm:text-base ${s.quality === k ? "bg-gold text-ink" : "bg-ivory/10 hover:bg-ivory/20"}`}>
                {n}
              </button>
            ))}
          </div>
          {inRace && <p className="mt-1 text-sm text-ash">Kualitas bisa diubah dari menu utama.</p>}
        </fieldset>
      </div>
      <Primary onClick={onClose} className="mt-4 w-full short:mt-2">Selesai</Primary>
    </Dialog>
  );
}

const Kbd = ({ children }: { children: ReactNode }) => <kbd className="inline-block min-w-8 border-b-2 border-gold bg-ink px-2 py-0.5 text-center font-sans text-base font-bold whitespace-nowrap">{children}</kbd>;

export function HelpDialog({ touch, onClose }: { touch: boolean; onClose: () => void }) {
  const [tab, setTab] = useState<"touch" | "key">(touch ? "touch" : "key");
  const rows: [ReactNode, string][] =
    tab === "touch"
      ? [
          ["Joystick kiri / kanan", "Belok"],
          ["Joystick atas / bawah", "Gas dan rem"],
          ["Tombol Gas, Rem", "Alternatif di sisi kanan layar"],
          ["Tombol Nitro", "Tambah kecepatan"],
          ["Tombol Drift", "Tahan sambil belok, nitro terisi"],
        ]
      : [
          [<><Kbd><I.Arrow to="left" /></Kbd> <Kbd><I.Arrow to="right" /></Kbd> atau <Kbd>A</Kbd> <Kbd>D</Kbd></>, "Belok"],
          [<><Kbd><I.Arrow to="up" /></Kbd> <Kbd><I.Arrow to="down" /></Kbd> atau <Kbd>W</Kbd> <Kbd>S</Kbd></>, "Gas dan rem"],
          [<Kbd>Shift</Kbd>, "Nitro"],
          [<Kbd>Spasi</Kbd>, "Drift, nitro ikut terisi"],
          [<><Kbd>C</Kbd> <Kbd>R</Kbd> <Kbd>P</Kbd></>, "Kamera, kembali ke lintasan, jeda"],
        ];
  return (
    <Dialog title="Cara main" onClose={onClose}>
      <div className="mb-3 grid grid-cols-2 gap-1">
        {([["touch", "HP dan tablet"], ["key", "Laptop"]] as const).map(([k, n]) => (
          <button key={k} aria-pressed={tab === k} onClick={() => setTab(k)} className={`min-h-11 text-base font-semibold ${tab === k ? "bg-gold text-ink" : "bg-ivory/10 hover:bg-ivory/20"}`}>
            {n}
          </button>
        ))}
      </div>
      <dl className="divide-y divide-ivory/12">
        {rows.map(([a, b], i) => (
          <div key={i} className="grid grid-cols-2 items-center gap-4 py-2 text-base short:py-1">
            <dt className="font-semibold">{a}</dt>
            <dd className="text-ivory/80">{b}</dd>
          </div>
        ))}
      </dl>
      <p className="mt-3 text-base text-ivory/85 short:mt-1">Ambil tabung biru untuk mengisi nitro dan lewati panah emas untuk melesat. Finis 3 besar membuka level berikutnya.</p>
      <Primary onClick={onClose} className="mt-4 w-full short:mt-2">Mengerti</Primary>
    </Dialog>
  );
}

export function PauseDialog({ onResume, onRestart, onSettings, onQuit }: { onResume: () => void; onRestart: () => void; onSettings: () => void; onQuit: () => void }) {
  return (
    <Dialog title="Jeda" onClose={onResume}>
      <div className="flex flex-col gap-2.5 short:grid short:grid-cols-2">
        <Primary auto onClick={onResume}>Lanjut balapan</Primary>
        <Secondary onClick={onRestart}>Ulangi dari awal</Secondary>
        <Secondary onClick={onSettings}>Pengaturan</Secondary>
        <Secondary onClick={onQuit}>Keluar ke menu</Secondary>
      </div>
    </Dialog>
  );
}

// ---------------------------------------------------------------- hasil
export function Results({ r, record, onNext, onRetry, onMenu }: { r: RaceResult; record: boolean; onNext: () => void; onRetry: () => void; onMenu: () => void }) {
  const st = starsFor(r.pos);
  const win = r.pos <= 3;
  const lead = r.standings[0].time;
  const title = r.pos === 1 ? "Juara 1!" : win ? `Finis ke-${r.pos}` : `Posisi ${r.pos}`;
  const last = r.level === 5;
  return (
    <Livery wide>
      <h2 className="text-6xl leading-none font-bold text-gold italic sm:text-7xl short:text-3xl tall:text-5xl">{title}</h2>
      <p className="mt-2 text-lg leading-snug short:mt-0.5 short:text-sm short:leading-tight">
        {win ? (last ? "Semua sirkuit sudah kamu taklukkan. Hebat!" : `Level ${r.level + 1} terbuka: ${LEVELS[r.level].name}.`) : "Finis 3 besar untuk lanjut. Coba simpan nitro untuk jalan lurus."}
      </p>
      <div className="mt-3 flex flex-wrap items-center gap-x-7 gap-y-2 short:mt-1">
        <span className="flex gap-1" aria-label={`${st} dari 3 bintang`}>
          {[1, 2, 3].map((n) => (
            <span key={n} className={st >= n ? "star" : ""} style={{ animationDelay: `${0.25 + n * 0.16}s` }}>
              <I.Star on={st >= n} className="size-10 short:size-6" />
            </span>
          ))}
        </span>
        <span className="text-lg font-bold tabular-nums short:text-base">
          {formatTime(r.time)}
          {record && <span className="ml-2 text-gold">Rekor baru!</span>}
        </span>
        {r.bestLap > 0 && <span className="text-base text-ivory/80 tabular-nums short:hidden">Putaran tercepat {formatTime(r.bestLap)}</span>}
      </div>
      <ol className="mt-4 max-w-md text-base font-semibold tabular-nums short:mt-1.5 short:grid short:max-w-lg short:grid-cols-2 short:gap-x-5 short:text-sm tall:max-w-none">
        {r.standings.map((s, i) => (
          <li key={s.name} className={`flex items-center gap-3 border-b border-ivory/12 py-1.5 short:py-0.5 ${s.me ? "text-gold" : ""}`}>
            <span className="w-4">{i + 1}</span>
            <span className="h-4 w-1.5" style={{ background: s.color }} />
            <span className="flex-1">{s.name}</span>
            <span>{i === 0 ? formatTime(s.time) : `+${(s.time - lead).toFixed(2)}`}</span>
          </li>
        ))}
      </ol>
      <div className="mt-5 flex max-w-md flex-wrap gap-2.5 short:mt-2 short:flex-nowrap short:gap-1.5 short:[&>button]:min-h-11 short:[&>button]:px-4 short:[&>button]:text-base short:[&>button]:whitespace-nowrap tall:max-w-none">
        {win && !last && <Primary auto onClick={onNext} className="grow">Level berikutnya</Primary>}
        {win && !last ? <Secondary onClick={onRetry} className="grow">Ulangi</Secondary> : <Primary auto onClick={onRetry} className="grow">Balapan lagi</Primary>}
        <Secondary onClick={onMenu} className="grow">Menu</Secondary>
      </div>
    </Livery>
  );
}
