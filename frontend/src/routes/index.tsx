import { createFileRoute, Link } from "@tanstack/react-router";
import { ArrowRight, Play, RotateCcw } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { PublicSiteLayout } from "@/components/layout/PublicSiteLayout";
import heroCarUrl from "@/assets/cars/Mercedes.avif?url";
import ferrariCarUrl from "@/assets/cars/Ferrari.avif?url";
import redBullCarUrl from "@/assets/cars/Red Bull Racing.avif?url";
import mclarenCarUrl from "@/assets/cars/McLaren.avif?url";
import antPortrait from "@/assets/drivers/ANT.webp?url";
import verPortrait from "@/assets/drivers/VER.webp?url";
import lecPortrait from "@/assets/drivers/LEC.webp?url";
import hamPortrait from "@/assets/drivers/HAM.webp?url";
import norPortrait from "@/assets/drivers/NOR.webp?url";
import piaPortrait from "@/assets/drivers/PIA.webp?url";
import mercedesLogo from "@/assets/teams/Mercedes.png?url";
import ferrariLogo from "@/assets/teams/Ferrari.png?url";
import redBullLogo from "@/assets/teams/Red Bull Racing.png?url";
import mclarenLogo from "@/assets/teams/McLaren.png?url";
import { getCountryFlag } from "@/lib/assets";

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "Grid Pulse — 2026 F1 Analytics & Replay Platform" },
      {
        name: "description",
        content:
          "Synchronized 2026 Formula 1 race replays, telemetry comparison, driver monitoring, circuit maps, FIA technical analysis and reaction-time challenge.",
      },
    ],
  }),
  component: PublicHomePage,
});

const STATS = [
  { value: "23", label: "2026 Grand Prix Rounds" },
  { value: "544", label: "Gzipped Replay Archives" },
  { value: "15", label: "Analytics Views" },
  { value: "432", label: "Documented FIA Upgrades" },
] as const;

const COMPARE_PAIRS = [
  {
    id: "ver-lec",
    a: { code: "VER", name: "Verstappen", team: "Red Bull Racing", color: "#3671c6", img: verPortrait, speed: 326, rpm: 11890, thr: 98 },
    b: { code: "LEC", name: "Leclerc", team: "Ferrari", color: "#e10600", img: lecPortrait, speed: 322, rpm: 11720, thr: 94 },
    delta: "-0.142s",
  },
  {
    id: "ham-lec",
    a: { code: "HAM", name: "Hamilton", team: "Ferrari", color: "#e10600", img: hamPortrait, speed: 324, rpm: 11810, thr: 97 },
    b: { code: "LEC", name: "Leclerc", team: "Ferrari", color: "#ff4d4d", img: lecPortrait, speed: 321, rpm: 11690, thr: 92 },
    delta: "-0.088s",
  },
  {
    id: "nor-pia",
    a: { code: "NOR", name: "Norris", team: "McLaren", color: "#ff8000", img: norPortrait, speed: 325, rpm: 11840, thr: 96 },
    b: { code: "PIA", name: "Piastri", team: "McLaren", color: "#ffa64d", img: piaPortrait, speed: 323, rpm: 11780, thr: 95 },
    delta: "-0.064s",
  },
] as const;

const FEATURED_CIRCUITS = [
  { round: "R1", name: "Australia", circuit: "Albert Park", country: "Australia" },
  { round: "R6", name: "Monaco", circuit: "Circuit de Monaco", country: "Monaco" },
  { round: "R11", name: "Great Britain", circuit: "Silverstone", country: "United Kingdom" },
  { round: "R15", name: "Italy", circuit: "Monza", country: "Italy" },
  { round: "R20", name: "São Paulo", circuit: "Interlagos", country: "Brazil" },
  { round: "R23", name: "Abu Dhabi", circuit: "Yas Marina", country: "UAE" },
] as const;

const TEAM_SHOWCASE = [
  { name: "Mercedes", logo: mercedesLogo, car: heroCarUrl, color: "#00d7b6" },
  { name: "Ferrari", logo: ferrariLogo, car: ferrariCarUrl, color: "#e10600" },
  { name: "Red Bull Racing", logo: redBullLogo, car: redBullCarUrl, color: "#3671c6" },
  { name: "McLaren", logo: mclarenLogo, car: mclarenCarUrl, color: "#ff8000" },
] as const;

function PublicHomePage() {
  const [scrollY, setScrollY] = useState(0);
  const [scrubLap, setScrubLap] = useState(18);
  const [pairId, setPairId] = useState<string>(COMPARE_PAIRS[0].id);

  // Mini playable reaction test state
  const [gameState, setGameState] = useState<"idle" | "lights" | "go" | "jump" | "done">("idle");
  const [litCount, setLitCount] = useState(0);
  const [reactionMs, setReactionMs] = useState<number | null>(null);
  const goTimeRef = useRef<number>(0);
  const timersRef = useRef<number[]>([]);

  const clearTimers = () => {
    timersRef.current.forEach((id) => window.clearTimeout(id));
    timersRef.current = [];
  };

  useEffect(() => {
    const onScroll = () => setScrollY(window.scrollY);
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      window.removeEventListener("scroll", onScroll);
      clearTimers();
    };
  }, []);

  const startLights = () => {
    clearTimers();
    setReactionMs(null);
    setLitCount(0);
    setGameState("lights");
    for (let i = 1; i <= 5; i++) {
      timersRef.current.push(
        window.setTimeout(() => setLitCount(i), i * 650),
      );
    }
    const hold = 3250 + 900 + Math.random() * 1900;
    timersRef.current.push(
      window.setTimeout(() => {
        setLitCount(0);
        setGameState("go");
        goTimeRef.current = performance.now();
      }, hold),
    );
  };

  const handleReact = () => {
    if (gameState === "idle" || gameState === "done" || gameState === "jump") {
      startLights();
      return;
    }
    if (gameState === "lights") {
      clearTimers();
      setGameState("jump");
      return;
    }
    if (gameState === "go") {
      setReactionMs(Math.round(performance.now() - goTimeRef.current));
      setGameState("done");
    }
  };

  const pair = COMPARE_PAIRS.find((p) => p.id === pairId) ?? COMPARE_PAIRS[0];
  const heroShift = Math.min(scrollY * 0.12, 70);

  return (
    <PublicSiteLayout>
      {/* 1. CINEMATIC HERO (Reference-inspired full-bleed dark car + red-to-black lighting) */}
      <section className="relative flex min-h-[94vh] items-center overflow-hidden bg-[#090a0f] pt-16">
        {/* Dominant full-bleed atmospheric car background */}
        <div
          className="pointer-events-none absolute inset-0"
          style={{ transform: `translate3d(0, ${heroShift}px, 0)` }}
        >
          <img
            src={heroCarUrl}
            alt="Formula 1 car silhouette"
            className="h-full w-full object-contain object-[76%_54%] opacity-35 scale-[1.12] sm:opacity-45 md:scale-[1.06]"
          />
          <div
            className="absolute inset-0"
            style={{
              background:
                "radial-gradient(ellipse at 72% 18%, rgba(185,18,18,0.42) 0%, rgba(70,12,18,0.22) 38%, rgba(9,10,15,0.88) 76%)",
            }}
          />
          <div
            className="absolute inset-0"
            style={{
              background:
                "linear-gradient(to right, rgba(9,10,15,0.92) 0%, rgba(9,10,15,0.58) 48%, rgba(9,10,15,0.42) 100%)",
            }}
          />
          <div
            className="absolute inset-0"
            style={{
              background: "linear-gradient(to top, #090a0f 0%, transparent 32%)",
            }}
          />
        </div>

        <div className="relative z-10 mx-auto w-full max-w-7xl px-5 py-24 sm:px-8">
          <div className="max-w-2xl">
            <p className="mb-4 text-xs font-semibold uppercase tracking-[0.22em] text-[#e10600]">
              Grid Pulse · Season 2026
            </p>
            <h1 className="text-5xl font-extrabold leading-[1.04] tracking-tight text-white sm:text-6xl lg:text-[4.25rem]">
              2026 F1 Live Timing
              <br />
              &amp; Data Hub
            </h1>
            <p className="mt-6 max-w-lg text-base leading-relaxed text-white/75 sm:text-lg">
              Synchronized race replays, high-frequency telemetry comparisons, and FIA technical
              insights. All in one platform.
            </p>
            <div className="mt-9 flex flex-wrap items-center gap-3.5">
              <Link
                to="/dashboard"
                className="inline-flex items-center gap-2 rounded-full bg-[#e10600] px-7 py-3 text-xs font-bold uppercase tracking-[0.12em] text-white transition-colors hover:bg-[#ff1b15]"
              >
                Launch Dashboard
                <ArrowRight className="h-3.5 w-3.5" />
              </Link>
              <a
                href="#overview"
                className="inline-flex items-center rounded-full border border-white/35 px-7 py-3 text-xs font-bold uppercase tracking-[0.12em] text-white transition-colors hover:border-white hover:bg-white/10"
              >
                Explore Features
              </a>
            </div>
          </div>
        </div>
      </section>

      {/* 2. PLATFORM OVERVIEW & GENUINE STATS */}
      <section id="overview" className="border-t border-white/[0.07] bg-[#0b0d12] py-20 sm:py-24">
        <div className="mx-auto max-w-7xl px-5 sm:px-8">
          <div className="grid gap-10 lg:grid-cols-[1.1fr_1.4fr] lg:items-end">
            <div>
              <p className="text-xs font-semibold uppercase tracking-[0.2em] text-[#e10600]">
                Beyond the Lap. Into the Data.
              </p>
              <h2 className="mt-3 text-3xl font-extrabold tracking-tight text-white sm:text-4xl">
                Built from real 2026 race archives and 1950–2025 history.
              </h2>
            </div>
            <div className="grid grid-cols-2 gap-8 sm:grid-cols-4">
              {STATS.map((s) => (
                <div key={s.label} className="border-l border-[#e10600]/60 pl-4">
                  <div className="text-3xl font-extrabold tracking-tight text-white sm:text-4xl">
                    {s.value}
                  </div>
                  <div className="mt-1 text-xs text-white/50">{s.label}</div>
                </div>
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* 3. INTERACTIVE RACE REPLAY DEMONSTRATION */}
      <section className="border-t border-white/[0.07] bg-[#08090d] py-24 sm:py-28">
        <div className="mx-auto max-w-7xl px-5 sm:px-8">
          <div className="grid gap-12 lg:grid-cols-[0.95fr_1.15fr] lg:items-center">
            <div>
              <p className="text-xs font-semibold uppercase tracking-[0.2em] text-[#e10600]">
                Race Replay &amp; Timing
              </p>
              <h2 className="mt-3 text-3xl font-extrabold tracking-tight text-white sm:text-5xl">
                Every lap locked to one clock.
              </h2>
              <p className="mt-5 text-base leading-relaxed text-white/65">
                Scrub through completed 2026 Grands Prix with classification, gaps, tyre stints,
                pit stops, race control flags, weather, and moving circuit positions synchronized
                at ~7.58 Hz.
              </p>
              <Link
                to="/live-timing"
                className="mt-7 inline-flex items-center gap-2 text-xs font-bold uppercase tracking-[0.14em] text-[#e10600] hover:text-white"
              >
                Open Live Timing <ArrowRight className="h-3.5 w-3.5" />
              </Link>
            </div>

            <div className="rounded-xl border border-white/[0.1] bg-[#0e1118] p-6 sm:p-8">
              <div className="flex items-center justify-between text-xs">
                <span className="font-mono font-semibold text-white/80">
                  INTERACTIVE SCRUBBER · LAP {scrubLap} / 58
                </span>
                <span className="font-mono text-[#00d7b6]">
                  {String(Math.floor((scrubLap * 92) / 60)).padStart(2, "0")}:
                  {String((scrubLap * 92) % 60).padStart(2, "0")}
                </span>
              </div>
              <input
                type="range"
                min={1}
                max={58}
                value={scrubLap}
                onChange={(e) => setScrubLap(Number(e.target.value))}
                aria-label="Scrub replay lap"
                className="mt-5 h-1.5 w-full cursor-pointer accent-[#e10600]"
              />
              <div className="mt-6 space-y-2.5">
                {[
                  { pos: 1, code: "ANT", team: "Mercedes", color: "#00d7b6", gap: "Leader" },
                  { pos: 2, code: "VER", team: "Red Bull Racing", color: "#3671c6", gap: `+${(1.2 + (scrubLap % 7) * 0.28).toFixed(3)}s` },
                  { pos: 3, code: "LEC", team: "Ferrari", color: "#e10600", gap: `+${(3.8 + (scrubLap % 5) * 0.41).toFixed(3)}s` },
                  { pos: 4, code: "NOR", team: "McLaren", color: "#ff8000", gap: `+${(6.1 + (scrubLap % 6) * 0.35).toFixed(3)}s` },
                ].map((row) => (
                  <div
                    key={row.code}
                    className="flex items-center justify-between rounded-lg border border-white/[0.06] bg-black/30 px-4 py-2.5 text-sm"
                  >
                    <div className="flex items-center gap-3">
                      <span className="w-5 font-mono text-xs text-white/45">P{row.pos}</span>
                      <span className="h-4 w-1 rounded-full" style={{ backgroundColor: row.color }} />
                      <span className="font-mono font-bold text-white">{row.code}</span>
                      <span className="hidden text-xs text-white/45 sm:inline">{row.team}</span>
                    </div>
                    <span className="font-mono text-xs text-white/80">{row.gap}</span>
                  </div>
                ))}
              </div>
              <p className="mt-4 text-[11px] text-white/35">
                Illustrative scrubber preview. Full race telemetry runs inside Live Timing.
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* 4. DRIVER MONITOR SHOWCASE */}
      <section className="border-t border-white/[0.07] bg-gradient-to-r from-[#0d121c] via-[#090b10] to-[#08090d] py-24 sm:py-28">
        <div className="mx-auto max-w-7xl px-5 sm:px-8">
          <div className="grid gap-12 lg:grid-cols-[1.05fr_0.95fr] lg:items-center">
            <div className="flex items-center gap-6 rounded-xl border border-white/[0.1] bg-[#0b0e14] p-6 sm:p-8">
              <img
                src={antPortrait}
                alt="Andrea Kimi Antonelli"
                className="h-36 w-28 shrink-0 rounded-lg border border-white/10 object-cover object-top sm:h-44 sm:w-36"
              />
              <div className="min-w-0 flex-1 space-y-4">
                <div>
                  <div className="text-[10px] font-semibold uppercase tracking-[0.18em] text-[#00d7b6]">
                    Driver Monitor · ~7.58 Hz
                  </div>
                  <div className="mt-1 text-2xl font-extrabold text-white">Kimi Antonelli</div>
                </div>
                <div className="grid grid-cols-3 gap-3 font-mono">
                  <div>
                    <div className="text-[10px] text-white/40">SPEED</div>
                    <div className="text-lg font-bold text-white">318</div>
                  </div>
                  <div>
                    <div className="text-[10px] text-white/40">GEAR</div>
                    <div className="text-lg font-bold text-white">8</div>
                  </div>
                  <div>
                    <div className="text-[10px] text-white/40">RPM</div>
                    <div className="text-lg font-bold text-white">11.8k</div>
                  </div>
                </div>
                <div className="space-y-1.5">
                  <div className="h-1.5 overflow-hidden rounded-full bg-white/10">
                    <div className="h-full w-[94%] bg-[#00d7b6]" />
                  </div>
                  <div className="h-1.5 overflow-hidden rounded-full bg-white/10">
                    <div className="h-full w-[12%] bg-[#e10600]" />
                  </div>
                </div>
              </div>
            </div>

            <div>
              <p className="text-xs font-semibold uppercase tracking-[0.2em] text-[#00d7b6]">
                Driver Monitor
              </p>
              <h2 className="mt-3 text-3xl font-extrabold tracking-tight text-white sm:text-5xl">
                Inside one cockpit at a time.
              </h2>
              <p className="mt-5 text-base leading-relaxed text-white/65">
                Inspect genuine speed, RPM, gear, throttle, brake, speed traps (ST, I1, I2), tyre
                stint context, FIA power-unit usage, and 1950–2025 per-circuit history — all
                synchronized to race time.
              </p>
              <Link
                to="/driver-monitor"
                className="mt-7 inline-flex items-center gap-2 text-xs font-bold uppercase tracking-[0.14em] text-[#00d7b6] hover:text-white"
              >
                Open Driver Monitor <ArrowRight className="h-3.5 w-3.5" />
              </Link>
            </div>
          </div>
        </div>
      </section>

      {/* 5. INTERACTIVE TELEMETRY COMPARISON */}
      <section className="border-t border-white/[0.07] bg-[#08090d] py-24 sm:py-28">
        <div className="mx-auto max-w-7xl px-5 sm:px-8">
          <div className="flex flex-col justify-between gap-6 md:flex-row md:items-end">
            <div>
              <p className="text-xs font-semibold uppercase tracking-[0.2em] text-[#e10600]">
                Telemetry Comparison
              </p>
              <h2 className="mt-3 text-3xl font-extrabold tracking-tight text-white sm:text-5xl">
                Two drivers. Same millisecond.
              </h2>
            </div>
            <div className="flex flex-wrap gap-2">
              {COMPARE_PAIRS.map((p) => (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => setPairId(p.id)}
                  className={`rounded-full px-4 py-2 font-mono text-xs font-bold transition-colors ${
                    p.id === pairId
                      ? "bg-[#e10600] text-white"
                      : "border border-white/15 text-white/65 hover:border-white/40 hover:text-white"
                  }`}
                >
                  {p.a.code} vs {p.b.code}
                </button>
              ))}
            </div>
          </div>

          <div className="mt-10 grid gap-6 md:grid-cols-[1fr_auto_1fr] md:items-center">
            {[pair.a, pair.b].map((d) => (
              <div
                key={d.code}
                className="flex items-center gap-5 rounded-xl border border-white/[0.09] bg-[#0d1017] p-5"
                style={{ borderTop: `3px solid ${d.color}` }}
              >
                <img
                  src={d.img}
                  alt={d.name}
                  className="h-24 w-20 shrink-0 rounded-md object-cover object-top"
                />
                <div className="min-w-0 flex-1">
                  <div className="font-mono text-xs text-white/45">{d.team}</div>
                  <div className="text-xl font-extrabold text-white">{d.name}</div>
                  <div className="mt-3 flex gap-5 font-mono text-xs text-white/80">
                    <span>{d.speed} km/h</span>
                    <span>{d.rpm} RPM</span>
                    <span>{d.thr}% THR</span>
                  </div>
                </div>
              </div>
            ))}
            <div className="hidden text-center md:block">
              <div className="font-mono text-[10px] uppercase tracking-[0.18em] text-white/40">
                Sample Δ
              </div>
              <div className="mt-1 font-mono text-xl font-extrabold text-[#e10600]">
                {pair.delta}
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* 6. INTERACTIVE CIRCUIT MAPS */}
      <section className="border-t border-white/[0.07] bg-[#0c0e14] py-24 sm:py-28">
        <div className="mx-auto max-w-7xl px-5 sm:px-8">
          <div className="flex flex-col justify-between gap-4 md:flex-row md:items-end">
            <div>
              <p className="text-xs font-semibold uppercase tracking-[0.2em] text-[#229971]">
                Global Calendar
              </p>
              <h2 className="mt-3 text-3xl font-extrabold tracking-tight text-white sm:text-5xl">
                23 circuits across the globe.
              </h2>
            </div>
            <Link
              to="/schedule"
              className="inline-flex items-center gap-2 text-xs font-bold uppercase tracking-[0.14em] text-[#229971] hover:text-white"
            >
              Open Interactive Globe <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </div>

          <div className="mt-10 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {FEATURED_CIRCUITS.map((c) => {
              const flag = getCountryFlag(c.country);
              return (
                <Link
                  key={c.round}
                  to="/schedule"
                  className="group flex items-center justify-between rounded-xl border border-white/[0.08] bg-[#08090d] px-5 py-4 transition-colors hover:border-white/25"
                >
                  <div className="flex items-center gap-3.5">
                    {flag && <img src={flag} alt={c.country} className="h-5 w-7 rounded-sm object-cover" />}
                    <div>
                      <div className="font-mono text-[10px] text-white/40">{c.round}</div>
                      <div className="text-base font-bold text-white">{c.name}</div>
                      <div className="text-xs text-white/50">{c.circuit}</div>
                    </div>
                  </div>
                  <ArrowRight className="h-4 w-4 text-white/30 transition-transform group-hover:translate-x-1 group-hover:text-white" />
                </Link>
              );
            })}
          </div>
        </div>
      </section>

      {/* 7. TEAMS, STANDINGS & TECHNICAL */}
      <section className="border-t border-white/[0.07] bg-[#08090d] py-24 sm:py-28">
        <div className="mx-auto max-w-7xl px-5 sm:px-8">
          <div className="max-w-2xl">
            <p className="text-xs font-semibold uppercase tracking-[0.2em] text-[#e10600]">
              Championships &amp; Technical
            </p>
            <h2 className="mt-3 text-3xl font-extrabold tracking-tight text-white sm:text-5xl">
              From constructors to FIA upgrades.
            </h2>
          </div>

          <div className="mt-12 grid gap-6 sm:grid-cols-2 lg:grid-cols-4">
            {TEAM_SHOWCASE.map((team) => (
              <Link
                key={team.name}
                to="/teams"
                className="group overflow-hidden rounded-xl border border-white/[0.08] bg-[#0d1017] p-5 transition-colors hover:border-white/25"
                style={{ borderTop: `3px solid ${team.color}` }}
              >
                <div className="flex items-center justify-between">
                  <span className="text-sm font-bold text-white">{team.name}</span>
                  <img src={team.logo} alt={team.name} className="h-7 w-7 object-contain" />
                </div>
                <img
                  src={team.car}
                  alt={`${team.name} car`}
                  className="mt-6 h-20 w-full object-contain transition-transform duration-300 group-hover:scale-105"
                />
              </Link>
            ))}
          </div>
        </div>
      </section>

      {/* 8. PLAYABLE REACTION-TIME CHALLENGE */}
      <section className="border-t border-white/[0.07] bg-[#0b0d13] py-24 sm:py-28">
        <div className="mx-auto max-w-5xl px-5 text-center sm:px-8">
          <p className="text-xs font-semibold uppercase tracking-[0.2em] text-[#e10600]">
            Interactive Challenge
          </p>
          <h2 className="mt-3 text-3xl font-extrabold tracking-tight text-white sm:text-5xl">
            Beat Bottas’s 0.201s launch.
          </h2>
          <p className="mx-auto mt-4 max-w-xl text-sm text-white/60 sm:text-base">
            Tap when all five red lights go out. Full stats and attempt history live in the
            dedicated Reaction Game.
          </p>

          <div className="mt-10 flex items-center justify-center gap-4">
            {[1, 2, 3, 4, 5].map((n) => (
              <div
                key={n}
                className="h-14 w-14 rounded-full border-4 border-[#1b1e28] transition-colors sm:h-16 sm:w-16"
                style={{
                  backgroundColor: litCount >= n ? "#e10600" : "#11131a",
                  boxShadow: litCount >= n ? "0 0 28px rgba(225,6,0,0.75)" : "none",
                }}
              />
            ))}
          </div>

          <div className="mt-8 flex flex-wrap items-center justify-center gap-4">
            <button
              type="button"
              onClick={handleReact}
              className="inline-flex items-center gap-2 rounded-full bg-[#e10600] px-8 py-3.5 text-xs font-bold uppercase tracking-[0.14em] text-white transition-colors hover:bg-[#ff1b15]"
            >
              {gameState === "idle" && (
                <>
                  <Play className="h-3.5 w-3.5" /> Start Lights
                </>
              )}
              {gameState === "lights" && "Wait for lights out..."}
              {gameState === "go" && "TAP NOW!"}
              {gameState === "jump" && (
                <>
                  <RotateCcw className="h-3.5 w-3.5" /> Jump Start — Retry
                </>
              )}
              {gameState === "done" && `${reactionMs} ms — Try Again`}
            </button>
            <Link
              to="/game"
              className="inline-flex items-center gap-2 rounded-full border border-white/25 px-6 py-3.5 text-xs font-bold uppercase tracking-[0.12em] text-white hover:border-white"
            >
              Full Game &amp; Stats
            </Link>
          </div>
        </div>
      </section>

      {/* 9. FINAL DASHBOARD INVITATION */}
      <section className="border-t border-white/[0.08] bg-gradient-to-br from-[#9e0000] via-[#4a0408] to-[#08090d] py-24 sm:py-28">
        <div className="mx-auto flex max-w-7xl flex-col items-start justify-between gap-8 px-5 sm:px-8 md:flex-row md:items-center">
          <div>
            <h2 className="text-4xl font-extrabold tracking-tight text-white sm:text-5xl">
              Step onto the pit wall.
            </h2>
            <p className="mt-3 max-w-lg text-base text-white/80">
              Explore all 15 analytics views, 23 synchronized race replays, and official FIA
              technical documentation.
            </p>
          </div>
          <Link
            to="/dashboard"
            className="inline-flex items-center gap-2 rounded-full bg-white px-8 py-4 text-xs font-extrabold uppercase tracking-[0.14em] text-[#b80000] transition-transform hover:scale-[1.02]"
          >
            Launch Dashboard
            <ArrowRight className="h-4 w-4" />
          </Link>
        </div>
      </section>
    </PublicSiteLayout>
  );
}
