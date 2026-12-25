import { useCallback, useEffect, useRef, useState } from "react";
import { loadAssets, type Assets } from "./game/assets";
import { Game, type Phase, type RaceResult, type Settings } from "./game/game";
import { LEVELS } from "./game/levels";
import { loadSave, starsFor, writeSave } from "./store";
import { Hud } from "./ui/Hud";
import { TouchControls } from "./ui/Touch";
import { HelpDialog, Levels, Loading, Menu, PauseDialog, Primary, Results, SettingsDialog } from "./ui/Screens";
import * as I from "./ui/icons";

type Screen = "menu" | "levels" | "race";

const TIPS = [
  "Rem sebelum tikungan, lalu gas lagi saat keluar.",
  "Tahan Drift sambil belok untuk mengisi nitro.",
  "Ikuti mobil di depan dari dekat supaya nitro cepat penuh.",
  "Simpan nitro untuk jalan lurus.",
];

function useTouch() {
  const [t, set] = useState(() => window.matchMedia("(pointer: coarse)").matches);
  useEffect(() => {
    const on = (e: PointerEvent) => e.pointerType === "touch" && set(true);
    const key = (e: KeyboardEvent) => /^(Arrow|Key[WASD])/.test(e.code) && set(false);
    window.addEventListener("pointerdown", on);
    window.addEventListener("keydown", key);
    return () => {
      window.removeEventListener("pointerdown", on);
      window.removeEventListener("keydown", key);
    };
  }, []);
  return t;
}

function toggleFullscreen(force?: boolean) {
  const d = document;
  const on = !!d.fullscreenElement;
  if (on && !force) void d.exitFullscreen?.();
  else if (!on)
    d.documentElement
      .requestFullscreen?.()
      .then(() => (screen.orientation as unknown as { lock?: (o: string) => Promise<void> }).lock?.("landscape"))
      .catch(() => {});
}

/** Petunjuk singkat untuk balapan pertama; hilang begitu mobil melaju. */
function FirstHint({ game, touch }: { game: Game; touch: boolean }) {
  const [show, set] = useState(true);
  useEffect(() => {
    const id = window.setInterval(() => game.hud.speed > 70 && set(false), 250);
    return () => window.clearInterval(id);
  }, [game]);
  if (!show || game.settings.autoGas) return null;
  return (
    <p className="pointer-events-none absolute inset-x-0 top-[46%] text-center">
      <span className="cut inline-block bg-ink/85 px-7 py-2 text-lg font-semibold sm:text-xl">
        {touch ? (
          "Dorong joystick ke atas untuk gas"
        ) : (
          <>
            Tekan <I.Arrow to="up" className="size-5" /> untuk gas, <I.Arrow to="left" className="size-5" /> <I.Arrow to="right" className="size-5" /> untuk belok
          </>
        )}
      </span>
    </p>
  );
}

export default function App() {
  const [assets, setAssets] = useState<Assets | null>(null);
  const [progress, setProgress] = useState(0);
  const [error, setError] = useState("");
  const [save, setSave] = useState(loadSave);
  const [game, setGame] = useState<Game | null>(null);
  const [screen, setScreen] = useState<Screen>("menu");
  const [phase, setPhase] = useState<Phase>("menu");
  const [dialog, setDialog] = useState<"settings" | "help" | null>(null);
  const [paused, setPaused] = useState(false);
  const [count, setCount] = useState<{ n: number; k: number } | null>(null);
  const [toast, setToast] = useState<{ t: string; kind: string; k: number } | null>(null);
  const [result, setResult] = useState<{ r: RaceResult; record: boolean } | null>(null);
  const [tip, setTip] = useState(0);
  const [goal, setGoal] = useState(1);
  const canvas = useRef<HTMLCanvasElement>(null);
  const saveRef = useRef(save);
  const touch = useTouch();
  const quality = save.settings.quality;

  const commit = useCallback((s: typeof save) => {
    saveRef.current = s;
    setSave(s);
    writeSave(s);
  }, []);

  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        const a = await loadAssets((p) => alive && setProgress(p * 0.9));
        if (alive) setAssets(a);
      } catch {
        if (alive) setError("Gambar permainan gagal dimuat. Muat ulang halaman untuk mencoba lagi.");
      }
    })();
    return () => {
      alive = false;
    };
  }, []);

  // satu instance Game per kualitas grafis
  useEffect(() => {
    if (!assets || !canvas.current) return;
    let g: Game;
    const el = canvas.current;
    const id = window.setTimeout(() => {
      try {
        g = new Game(el, assets, saveRef.current.settings, {
          phase: (p) => {
            setPhase(p);
            if (p === "loading") {
              setToast(null);
              setCount(null);
            }
            if (p === "race") window.setTimeout(() => setCount(null), 900);
          },
          count: (n) => setCount({ n, k: Date.now() }),
          toast: (t, kind) => setToast({ t, kind, k: Date.now() }),
          pause: () => setPaused(true),
          lost: () => setError("Grafis di perangkat ini terhenti. Muat ulang halaman, lalu pilih kualitas Rendah di Pengaturan bila terjadi lagi."),
          result: (r) => {
            const s = saveRef.current;
            const record = !s.best[r.level] || r.time < s.best[r.level];
            commit({
              ...s,
              unlocked: r.pos <= 3 ? Math.max(s.unlocked, Math.min(5, r.level + 1)) : s.unlocked,
              stars: { ...s.stars, [r.level]: Math.max(s.stars[r.level] ?? 0, starsFor(r.pos)) },
              best: record ? { ...s.best, [r.level]: r.time } : s.best,
            });
            window.setTimeout(() => setResult({ r, record: record && r.pos <= 3 }), 1500);
          },
        });
      } catch {
        setError("Perangkat atau browser ini belum mendukung grafis 3D (WebGL). Coba buka lewat Chrome, Edge, atau Safari terbaru.");
        return;
      }
      setProgress(1);
      setGame(g);
    }, 30);
    return () => {
      window.clearTimeout(id);
      g?.dispose();
      setGame(null);
    };
  }, [assets, quality, commit]);

  // komposisi mobil di menu mengikuti bentuk layar
  useEffect(() => {
    if (!game) return;
    const fit = () => {
      const tall = window.innerHeight > window.innerWidth;
      const w = window.innerWidth;
      const mid = (panel: number) => panel / (2 * w);
      game.shift = tall ? { x: 0, y: -0.3 } : { x: mid(Math.min(640, w * 0.64)), y: 0.02 };
      game.showroom.shift = tall ? { x: 0, y: -0.25, zoom: 1 } : { x: mid(Math.min(592, w * 0.54)) - 0.012, y: 0.02, zoom: w / window.innerHeight > 1.6 ? 1.04 : 1.3 };
    };
    fit();
    window.addEventListener("resize", fit);
    return () => window.removeEventListener("resize", fit);
  }, [game]);

  const play = (id: number) => {
    if (!game || id > save.unlocked) return;
    game.sound.unlock();
    game.sound.click();
    if (touch) toggleFullscreen(true);
    setResult(null);
    setPaused(false);
    setCount(null);
    setTip((t) => (t + 1) % TIPS.length);
    setGoal(id);
    setScreen("race");
    void game.startLevel(id);
  };
  const menu = () => {
    game?.toMenu();
    setResult(null);
    setPaused(false);
    setCount(null);
    setScreen("menu");
  };
  const tap = (f: () => void) => () => {
    game?.sound.unlock();
    game?.sound.click();
    f();
  };
  const changeSettings = (s: Settings) => {
    commit({ ...saveRef.current, settings: s });
    if (s.quality === quality) game?.applySettings(s);
  };
  const resume = () => {
    setPaused(false);
    game?.resume();
  };

  // putar mobil di showroom dengan menggeser
  const drag = useRef<number | null>(null);

  const racing = screen === "race";
  const live = racing && (phase === "race" || phase === "countdown" || phase === "intro");

  return (
    <main className="app">
      <div
        className="absolute inset-0"
        style={{ touchAction: "none" }}
        onPointerDown={(e) => {
          if (!racing) drag.current = e.clientX;
          else game?.skipIntro();
        }}
        onPointerMove={(e) => {
          if (drag.current === null || !game) return;
          game.showroom.drag(e.clientX - drag.current);
          drag.current = e.clientX;
        }}
        onPointerUp={() => (drag.current = null)}
        onPointerCancel={() => (drag.current = null)}
        onPointerLeave={() => (drag.current = null)}
      >
        <canvas key={quality} ref={canvas} className="block h-full w-full" aria-label="Arena balap 3D" />
      </div>

      {error ? (
        <div className="absolute inset-0 grid place-items-center bg-ink p-8 text-center">
          <div className="max-w-md">
            <p className="text-xl">{error}</p>
            <Primary onClick={() => location.reload()} className="mt-6">Muat ulang</Primary>
          </div>
        </div>
      ) : !game ? (
        <Loading p={progress} title="Insantama Racing" note="Menyiapkan mobil dan lintasan." />
      ) : (
        <>
          {screen === "menu" && (
            <>
              <Menu save={save} onPlay={() => play(Math.min(5, save.unlocked))} onLevels={tap(() => setScreen("levels"))} onSettings={tap(() => setDialog("settings"))} onHelp={tap(() => setDialog("help"))} />
              <div className="absolute top-[max(.75rem,env(safe-area-inset-top))] right-[max(.75rem,env(safe-area-inset-right))] flex gap-2">
                <button
                  onClick={() => {
                    const on = !(save.settings.sound || save.settings.music);
                    changeSettings({ ...save.settings, sound: on, music: on });
                  }}
                  aria-label={save.settings.sound || save.settings.music ? "Matikan suara" : "Nyalakan suara"}
                  className="grid size-12 place-items-center bg-ink/80 hover:bg-gold hover:text-ink"
                >
                  <I.Speaker off={!(save.settings.sound || save.settings.music)} />
                </button>
                {document.fullscreenEnabled && (
                  <button onClick={() => toggleFullscreen()} aria-label="Layar penuh" className="grid size-12 place-items-center bg-ink/80 hover:bg-gold hover:text-ink">
                    <I.Expand />
                  </button>
                )}
              </div>
            </>
          )}
          {screen === "levels" && <Levels save={save} onBack={tap(() => setScreen("menu"))} onPlay={play} />}

          {racing && phase === "loading" && <Loading title={LEVELS[goal - 1].name} note={touch && window.innerHeight > window.innerWidth ? "Putar HP mendatar supaya pandangan lebih luas." : TIPS[tip]} />}
          {live && <Hud key={game.level.id} game={game} touch={touch} onPause={() => game.pause()} />}
          {live && touch && !paused && phase !== "intro" && <TouchControls game={game} />}
          {racing && phase === "intro" && (
            <div className="slide-in pointer-events-none absolute bottom-[14%] left-0 bg-ink/85 py-3 pr-12 pl-6 cut-r tall:bottom-[28%]">
              <p className="text-3xl leading-none font-bold italic sm:text-5xl">{game.level.name}</p>
              <p className="mt-1 text-lg text-gold">
                {game.level.place}, {game.level.laps} putaran
              </p>
            </div>
          )}
          {live && phase !== "intro" && !paused && Object.keys(save.stars).length === 0 && <FirstHint game={game} touch={touch} />}
          {live && count && (
            <div key={count.k} className="pop pointer-events-none absolute inset-x-0 top-[20%] text-center text-[clamp(6rem,24vmin,14rem)] leading-none font-bold text-gold italic [text-shadow:0_6px_0_#0c0c0e,0_0_40px_rgba(0,0,0,.5)]">
              {count.n || "Gas!"}
            </div>
          )}
          {racing && toast && phase === "race" && !paused && (
            <div key={toast.k} className="toast pointer-events-none absolute inset-x-0 top-[23%] flex justify-center">
              <span className={`cut px-7 py-1.5 text-lg font-bold sm:text-xl ${toast.kind === "good" ? "bg-gold text-ink" : "bg-ink/85 text-ivory"}`}>{toast.t}</span>
            </div>
          )}
          {racing && result && <Results r={result.r} record={result.record} onNext={() => play(result.r.level + 1)} onRetry={() => play(result.r.level)} onMenu={tap(menu)} />}
          {racing && paused && !dialog && (
            <PauseDialog
              onResume={tap(resume)}
              onRestart={tap(() => {
                setPaused(false);
                setCount(null);
                game.restart();
              })}
              onSettings={tap(() => setDialog("settings"))}
              onQuit={tap(menu)}
            />
          )}
          {dialog === "settings" && <SettingsDialog s={save.settings} inRace={racing} set={changeSettings} onClose={() => setDialog(null)} />}
          {dialog === "help" && <HelpDialog touch={touch} onClose={() => setDialog(null)} />}
        </>
      )}
    </main>
  );
}
