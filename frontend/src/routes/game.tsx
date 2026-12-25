import { createFileRoute } from "@tanstack/react-router";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Activity, Award, RotateCcw, Timer, Trash2, Volume2, VolumeX, Zap } from "lucide-react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/game")({
  head: () => ({
    meta: [
      { title: "F1 Reaction Test — Grid Pulse" },
      {
        name: "description",
        content:
          "Interactive five-light Formula 1 start reaction test with Space/tap controls, jump-start detection, audio cues, and persisted reaction-time history.",
      },
    ],
  }),
  component: ReactionGamePage,
});

type GamePhase = "idle" | "lights_on" | "holding" | "go" | "result" | "jump_start";

interface ReactionAttempt {
  id: number;
  ms: number;
  timestamp: string;
}

interface StoredStats {
  attempts: ReactionAttempt[];
  bestMs: number | null;
  totalValid: number;
  lastMs: number | null;
  muted: boolean;
}

const STORAGE_KEY = "rap-f1-reaction-test-v1";
const MAX_HISTORY = 10;
const BOTTAS_BENCHMARK_MS = 201;

const LIGHT_INTERVAL_MS = 1000;
const HOLD_MIN_MS = 400;
const HOLD_MAX_MS = 3200;

const DARK_GLASS_TOOLTIP_STYLE: React.CSSProperties = {
  backgroundColor: "rgba(7, 13, 25, 0.92)",
  border: "1px solid rgba(255, 255, 255, 0.14)",
  borderRadius: "8px",
  backdropFilter: "blur(10px)",
  boxShadow: "0 12px 28px rgba(0, 0, 0, 0.45)",
  color: "#f8fafc",
  fontSize: 11,
  padding: "8px 10px",
};

const EMPTY_STATS: StoredStats = {
  attempts: [],
  bestMs: null,
  totalValid: 0,
  lastMs: null,
  muted: false,
};

function loadInitialStats(): StoredStats {
  if (typeof window === "undefined") return EMPTY_STATS;
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return EMPTY_STATS;
    const parsed = JSON.parse(raw) as Partial<StoredStats>;
    const attempts = Array.isArray(parsed.attempts)
      ? parsed.attempts
          .filter(
            (a): a is ReactionAttempt =>
              typeof a === "object" &&
              a !== null &&
              typeof a.ms === "number" &&
              Number.isFinite(a.ms) &&
              a.ms > 0,
          )
          .slice(-MAX_HISTORY)
      : [];
    return {
      attempts,
      bestMs: typeof parsed.bestMs === "number" && parsed.bestMs > 0 ? parsed.bestMs : null,
      totalValid:
        typeof parsed.totalValid === "number" && parsed.totalValid >= 0
          ? parsed.totalValid
          : attempts.length,
      lastMs: typeof parsed.lastMs === "number" && parsed.lastMs > 0 ? parsed.lastMs : null,
      muted: Boolean(parsed.muted),
    };
  } catch {
    return EMPTY_STATS;
  }
}

function getTier(ms: number): {
  label: "Excellent" | "Good" | "Average" | "Slow";
  color: string;
  badgeClass: string;
} {
  if (ms < 220) {
    return {
      label: "Excellent",
      color: "#22c55e",
      badgeClass: "border-emerald-400/45 bg-emerald-500/15 text-emerald-300",
    };
  }
  if (ms < 290) {
    return {
      label: "Good",
      color: "#00d5ff",
      badgeClass: "border-cyan-400/45 bg-cyan-500/15 text-cyan-300",
    };
  }
  if (ms < 380) {
    return {
      label: "Average",
      color: "#eab308",
      badgeClass: "border-amber-400/45 bg-amber-500/15 text-amber-300",
    };
  }
  return {
    label: "Slow",
    color: "#ef4444",
    badgeClass: "border-red-400/45 bg-red-500/15 text-red-300",
  };
}

function formatVsBottas(ms: number): { label: string; colorClass: string } {
  const diffMs = ms - BOTTAS_BENCHMARK_MS;
  if (diffMs === 0) {
    return {
      label: "MATCHED BOTTAS",
      colorClass: "border-emerald-400/50 bg-emerald-500/20 text-emerald-200",
    };
  }
  const absSec = (Math.abs(diffMs) / 1000).toFixed(3);
  if (diffMs < 0) {
    return {
      label: `−${absSec}s vs Bottas`,
      colorClass: "border-emerald-400/45 bg-emerald-500/15 text-emerald-300",
    };
  }
  return {
    label: `+${absSec}s vs Bottas`,
    colorClass: "border-amber-400/45 bg-amber-500/15 text-amber-300",
  };
}

function formatSec(ms: number): string {
  return `${(ms / 1000).toFixed(3)}s`;
}

const TARGET_LABEL = "0.201s";

function ReactionGamePage() {
  const [phase, setPhase] = useState<GamePhase>("idle");
  const [lightsLit, setLightsLit] = useState(0);
  const [currentResultMs, setCurrentResultMs] = useState<number | null>(null);
  const [confirmReset, setConfirmReset] = useState(false);
  const [stats, setStats] = useState<StoredStats>(EMPTY_STATS);
  const [statsHydrated, setStatsHydrated] = useState(false);

  const phaseRef = useRef<GamePhase>("idle");
  const goTimeRef = useRef<number | null>(null);
  const timersRef = useRef<number[]>([]);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const mutedRef = useRef<boolean>(false);
  const attemptSeqRef = useRef<number>(1);

  useEffect(() => {
    const loaded = loadInitialStats();
    setStats(loaded);
    mutedRef.current = loaded.muted;
    attemptSeqRef.current = loaded.attempts.reduce((max, a) => Math.max(max, a.id), 0) + 1;
    setStatsHydrated(true);
  }, []);

  useEffect(() => {
    phaseRef.current = phase;
  }, [phase]);

  useEffect(() => {
    mutedRef.current = stats.muted;
    if (!statsHydrated || typeof window === "undefined") return;
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(stats));
    } catch {
      // Ignore storage quota errors
    }
  }, [stats, statsHydrated]);

  const clearAllTimers = useCallback(() => {
    for (const id of timersRef.current) {
      window.clearTimeout(id);
    }
    timersRef.current = [];
  }, []);

  useEffect(() => clearAllTimers, [clearAllTimers]);

  const getAudioCtx = useCallback((): AudioContext | null => {
    if (mutedRef.current || typeof window === "undefined") return null;
    try {
      const AudioCtor =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtor) return null;
      if (!audioCtxRef.current) {
        audioCtxRef.current = new AudioCtor();
      }
      if (audioCtxRef.current.state === "suspended") {
        void audioCtxRef.current.resume();
      }
      return audioCtxRef.current;
    } catch {
      return null;
    }
  }, []);

  const playTone = useCallback(
    (freq: number, durationSec: number, type: OscillatorType = "sine", gainPeak = 0.08) => {
      const ctx = getAudioCtx();
      if (!ctx) return;
      try {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = type;
        osc.frequency.value = freq;
        const now = ctx.currentTime;
        gain.gain.setValueAtTime(0.0001, now);
        gain.gain.exponentialRampToValueAtTime(gainPeak, now + 0.01);
        gain.gain.exponentialRampToValueAtTime(0.0001, now + durationSec);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(now);
        osc.stop(now + durationSec + 0.02);
      } catch {
        // Ignore audio errors
      }
    },
    [getAudioCtx],
  );

  const startSequence = useCallback(() => {
    clearAllTimers();
    setConfirmReset(false);
    setCurrentResultMs(null);
    setLightsLit(0);
    goTimeRef.current = null;
    setPhase("lights_on");
    phaseRef.current = "lights_on";

    // Schedule 5 red lights in sequence
    for (let i = 1; i <= 5; i += 1) {
      const tid = window.setTimeout(() => {
        setLightsLit(i);
        playTone(440 + i * 25, 0.14, "triangle", 0.075);

        if (i === 5) {
          setPhase("holding");
          phaseRef.current = "holding";
          const holdDelay = Math.round(HOLD_MIN_MS + Math.random() * (HOLD_MAX_MS - HOLD_MIN_MS));
          const goTid = window.setTimeout(() => {
            setLightsLit(0);
            goTimeRef.current = performance.now();
            setPhase("go");
            phaseRef.current = "go";
            playTone(980, 0.22, "sine", 0.1);
          }, holdDelay);
          timersRef.current.push(goTid);
        }
      }, i * LIGHT_INTERVAL_MS);
      timersRef.current.push(tid);
    }
  }, [clearAllTimers, playTone]);

  const handleTrigger = useCallback(() => {
    const p = phaseRef.current;

    if (p === "idle" || p === "result" || p === "jump_start") {
      startSequence();
      return;
    }

    if (p === "lights_on" || p === "holding") {
      clearAllTimers();
      setLightsLit(0);
      goTimeRef.current = null;
      setCurrentResultMs(null);
      setPhase("jump_start");
      phaseRef.current = "jump_start";
      playTone(155, 0.34, "sawtooth", 0.07);
      return;
    }

    if (p === "go") {
      const startTs = goTimeRef.current;
      if (startTs === null) return;
      const reactionMs = Math.max(1, Math.round(performance.now() - startTs));
      goTimeRef.current = null;
      setCurrentResultMs(reactionMs);
      setPhase("result");
      phaseRef.current = "result";

      const seq = attemptSeqRef.current++;
      const nowLabel = new Date().toLocaleTimeString([], {
        hour: "2-digit",
        minute: "2-digit",
        second: "2-digit",
      });
      setStats((prev) => {
        const nextAttempts = [
          ...prev.attempts,
          { id: seq, ms: reactionMs, timestamp: nowLabel },
        ].slice(-MAX_HISTORY);
        return {
          ...prev,
          attempts: nextAttempts,
          bestMs: prev.bestMs === null ? reactionMs : Math.min(prev.bestMs, reactionMs),
          totalValid: prev.totalValid + 1,
          lastMs: reactionMs,
        };
      });
    }
  }, [clearAllTimers, playTone, startSequence]);

  // Desktop keyboard control: Space = Start / React / Retry (ignore key repeat)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.code !== "Space" && e.key !== " ") return;
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.tagName === "SELECT" ||
          target.isContentEditable)
      ) {
        return;
      }
      e.preventDefault();
      if (e.repeat) return;
      handleTrigger();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [handleTrigger]);

  const toggleMute = () => {
    setStats((prev) => ({ ...prev, muted: !prev.muted }));
  };

  const confirmResetHistory = () => {
    setStats((prev) => ({
      ...prev,
      attempts: [],
      bestMs: null,
      totalValid: 0,
      lastMs: null,
    }));
    setCurrentResultMs(null);
    setConfirmReset(false);
    if (phase === "result" || phase === "jump_start") {
      setPhase("idle");
      phaseRef.current = "idle";
    }
  };

  const averageMs = useMemo(() => {
    if (stats.attempts.length === 0) return null;
    const sum = stats.attempts.reduce((acc, a) => acc + a.ms, 0);
    return Math.round(sum / stats.attempts.length);
  }, [stats.attempts]);

  const chartData = useMemo(
    () =>
      stats.attempts.map((a, idx) => ({
        label: `#${idx + 1}`,
        ms: a.ms,
        sec: formatSec(a.ms),
        timestamp: a.timestamp,
        color: getTier(a.ms).color,
      })),
    [stats.attempts],
  );

  const activeTier = currentResultMs !== null ? getTier(currentResultMs) : null;

  const statusHeading = useMemo(() => {
    if (phase === "idle") return "Press Space or tap to start";
    if (phase === "lights_on") return `Lights illuminating (${lightsLit}/5)`;
    if (phase === "holding") return "Hold steady — wait for lights out";
    if (phase === "go") return "LIGHTS OUT — REACT NOW";
    if (phase === "jump_start") return "JUMP START";
    return currentResultMs !== null ? formatSec(currentResultMs) : "—";
  }, [phase, lightsLit, currentResultMs]);

  const actionButtonLabel =
    phase === "idle"
      ? "START"
      : phase === "lights_on" || phase === "holding"
        ? "WAIT..."
        : phase === "go"
          ? "REACT!"
          : "RETRY";

  return (
    <div className="min-h-dvh overflow-x-clip bg-[#060a14] text-white">
      <div className="mx-auto max-w-[1280px] space-y-5 p-3 sm:p-5 md:p-6">
        {/* Header */}
        <header className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <Zap className="h-5 w-5 text-[#e10600]" aria-hidden="true" />
            <div>
              <h1 className="text-xl font-bold tracking-tight text-white">F1 Reaction Test</h1>
              <p className="text-xs text-white/50">
                Five-light race start reflex test · Space or tap
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={toggleMute}
              aria-label={stats.muted ? "Unmute sound effects" : "Mute sound effects"}
              className="inline-flex items-center gap-1.5 rounded-md border border-white/[0.1] bg-[#0a101d] px-3 py-1.5 text-xs font-semibold text-white/80 transition-colors hover:border-white/25 hover:text-white"
            >
              {stats.muted ? (
                <>
                  <VolumeX className="h-3.5 w-3.5 text-white/50" />
                  <span>Muted</span>
                </>
              ) : (
                <>
                  <Volume2 className="h-3.5 w-3.5 text-emerald-400" />
                  <span>Sound On</span>
                </>
              )}
            </button>
          </div>
        </header>

        {/* Main Interactive Start-Light Gantry Card */}
        <section
          role="button"
          tabIndex={0}
          aria-label="F1 start lights reaction trigger"
          onClick={handleTrigger}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              handleTrigger();
            }
          }}
          className={cn(
            "relative flex cursor-pointer select-none flex-col items-center justify-center overflow-hidden rounded-2xl border bg-[#0a101d] px-4 py-8 text-center transition-[border-color,background-color] sm:px-8 sm:py-12",
            phase === "go"
              ? "border-emerald-400/60 bg-[#071510]"
              : phase === "jump_start"
                ? "border-red-500/65 bg-[#19080c]"
                : "border-white/[0.08] hover:border-white/[0.18]",
          )}
        >
          {/* Physical Start-Light Gantry Housing */}
          <div className="flex w-full max-w-[620px] items-center justify-center gap-2.5 rounded-2xl border border-white/[0.1] bg-[#05080f] px-3 py-4 shadow-[inset_0_2px_16px_rgba(0,0,0,0.85)] sm:gap-5 sm:px-6 sm:py-6">
            {[1, 2, 3, 4, 5].map((pod) => {
              const isLit = lightsLit >= pod;
              return (
                <div
                  key={pod}
                  className="flex flex-col gap-2 rounded-xl border border-white/[0.08] bg-[#0c111b] p-2 shadow-[0_6px_18px_rgba(0,0,0,0.6)] sm:gap-2.5 sm:p-2.5"
                >
                  {/* Top unlit/housing dummy lens row for authentic gantry look */}
                  {[0, 1].map((top) => (
                    <span
                      key={`t-${top}`}
                      className="block h-7 w-7 rounded-full border border-white/[0.06] bg-[#141821] sm:h-10 sm:w-10"
                    />
                  ))}
                  {/* Bottom active red start lenses */}
                  {[0, 1].map((bot) => (
                    <span
                      key={`b-${bot}`}
                      className={cn(
                        "block h-7 w-7 rounded-full border transition-[background-color,box-shadow,border-color] duration-75 sm:h-10 sm:w-10",
                        isLit
                          ? "border-red-400/80 bg-[#ff1e1e] shadow-[0_0_24px_rgba(255,30,30,0.9),0_0_8px_rgba(255,140,140,0.85)_inset]"
                          : "border-white/[0.06] bg-[#1b0b0d]",
                      )}
                    />
                  ))}
                </div>
              );
            })}
          </div>

          {/* Primary Readout */}
          <div className="mt-7 flex flex-col items-center gap-2">
            <div
              className={cn(
                "font-mono text-3xl font-black tracking-tight tabular-nums sm:text-5xl",
                phase === "go"
                  ? "text-emerald-400"
                  : phase === "jump_start"
                    ? "text-[#ef4444]"
                    : phase === "result"
                      ? "text-white"
                      : "text-xl text-white/85 sm:text-2xl",
              )}
            >
              {statusHeading}
            </div>

            {phase === "result" && currentResultMs !== null && activeTier && (
              <div className="flex flex-wrap items-center justify-center gap-2.5 text-xs">
                <span className="font-mono text-white/60 tabular-nums">{currentResultMs} ms</span>
                <span
                  className={cn(
                    "rounded-full border px-2.5 py-0.5 font-semibold",
                    activeTier.badgeClass,
                  )}
                >
                  {activeTier.label}
                </span>
                <span
                  className={cn(
                    "rounded-full border px-2.5 py-0.5 font-mono font-bold tabular-nums",
                    formatVsBottas(currentResultMs).colorClass,
                  )}
                >
                  {formatVsBottas(currentResultMs).label}
                </span>
              </div>
            )}

            {phase === "jump_start" && (
              <p className="max-w-md text-xs text-red-200/80">
                Released before lights out — attempt not recorded. Press{" "}
                <kbd className="rounded border border-white/20 bg-white/10 px-1.5 py-0.5 font-mono text-[10px]">
                  Space
                </kbd>{" "}
                or tap to retry.
              </p>
            )}

            {(phase === "idle" || phase === "lights_on" || phase === "holding") && (
              <p className="text-xs text-white/45">
                Desktop:{" "}
                <kbd className="rounded border border-white/15 bg-white/[0.06] px-1.5 py-0.5 font-mono text-[10px] text-white/80">
                  Space
                </kbd>{" "}
                to start, react, and retry · Mobile: tap anywhere on the gantry
              </p>
            )}
          </div>

          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              handleTrigger();
            }}
            className={cn(
              "mt-6 inline-flex min-w-[148px] items-center justify-center gap-2 rounded-lg border px-6 py-2.5 font-mono text-xs font-bold tracking-widest uppercase transition-colors",
              phase === "go"
                ? "border-emerald-400 bg-emerald-500/20 text-emerald-200 hover:bg-emerald-500/30"
                : phase === "jump_start"
                  ? "border-red-400/60 bg-red-500/20 text-red-200 hover:bg-red-500/30"
                  : phase === "lights_on" || phase === "holding"
                    ? "border-white/15 bg-white/[0.04] text-white/50"
                    : "border-[#e10600]/65 bg-[#e10600]/20 text-white hover:bg-[#e10600]/30",
            )}
          >
            {phase === "result" || phase === "jump_start" ? (
              <RotateCcw className="h-3.5 w-3.5" />
            ) : (
              <Timer className="h-3.5 w-3.5" />
            )}
            <span>{actionButtonLabel}</span>
          </button>
        </section>

        {/* Prominent Bottas 0.201s Story Callout */}
        <section className="flex flex-col gap-3 rounded-xl border border-[#e10600]/30 border-l-2 border-l-[#e10600] bg-gradient-to-r from-[#e10600]/[0.08] via-[#0a101d] to-[#0a101d] px-5 py-4 sm:flex-row sm:items-center sm:justify-between sm:gap-6">
          <div className="min-w-0 flex-1">
            <h2 className="text-lg font-extrabold italic leading-tight tracking-tight text-white">
              The famous {TARGET_LABEL}
            </h2>
            <p className="mt-1.5 text-xs leading-relaxed text-white/75 sm:text-[13px]">
              At the 2017 Austrian Grand Prix, Valtteri Bottas got away so fast that rivals thought
              he had jumped the start. The FIA looked at the data, found he had reacted in 0.201
              seconds, and let his win stand. His time was measured from lights out to the car
              moving; yours here is from lights out to your tap.
            </p>
          </div>
          <div className="flex shrink-0 items-center gap-3 self-start rounded-lg border border-[#e10600]/35 bg-[#070d19]/90 px-4 py-2.5 sm:flex-col sm:items-end sm:gap-0.5 sm:self-center sm:text-right">
            <span className="font-mono text-2xl font-black leading-none tracking-tight text-white tabular-nums">
              {TARGET_LABEL}
            </span>
            <span className="text-[10px] font-semibold uppercase tracking-wider text-[#fca5a5]">
              Bottas · 2017 AUT
            </span>
          </div>
        </section>

        {/* Main Comparison Row: BOTTAS TARGET 0.201s | YOUR BEST | YOUR AVERAGE | LAST */}
        <section className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          {[
            {
              label: "BOTTAS TARGET",
              value: TARGET_LABEL,
              sub: "Valtteri Bottas · 2017 Austrian GP",
              icon: Zap,
              accent: "#e10600",
              highlight: true,
            },
            {
              label: "YOUR BEST",
              value: stats.bestMs !== null ? formatSec(stats.bestMs) : "—",
              sub:
                stats.bestMs !== null ? formatVsBottas(stats.bestMs).label : "No attempt saved yet",
              icon: Award,
              accent: "#22c55e",
              highlight: false,
            },
            {
              label: "YOUR AVERAGE",
              value: averageMs !== null ? formatSec(averageMs) : "—",
              sub: averageMs !== null ? formatVsBottas(averageMs).label : "Rolling last 10 valid",
              icon: Activity,
              accent: "#eab308",
              highlight: false,
            },
            {
              label: "LAST",
              value: stats.lastMs !== null ? formatSec(stats.lastMs) : "—",
              sub:
                stats.lastMs !== null
                  ? formatVsBottas(stats.lastMs).label
                  : `${stats.totalValid} valid attempts`,
              icon: Timer,
              accent: "#00d5ff",
              highlight: false,
            },
          ].map((kpi) => (
            <div
              key={kpi.label}
              className={cn(
                "rounded-xl border p-4",
                kpi.highlight
                  ? "border-[#e10600]/45 bg-[#120b14]"
                  : "border-white/[0.08] bg-[#0a101d]",
              )}
            >
              <div className="flex items-center justify-between">
                <span
                  className={cn(
                    "text-[10px] font-bold uppercase tracking-wider",
                    kpi.highlight ? "text-[#fca5a5]" : "text-white/50",
                  )}
                >
                  {kpi.label}
                </span>
                <kpi.icon className="h-3.5 w-3.5" style={{ color: kpi.accent }} />
              </div>
              <div className="mt-2 font-mono text-2xl font-black text-white tabular-nums">
                {kpi.value}
              </div>
              <div className="mt-0.5 font-mono text-[10px] text-white/55">{kpi.sub}</div>
            </div>
          ))}
        </section>

        {/* Bottom Grid: History Chart + Recent Attempts Table + Benchmark Info */}
        <section className="grid grid-cols-1 gap-4 lg:grid-cols-12">
          {/* Reaction History Chart */}
          <div className="rounded-xl border border-white/[0.08] bg-[#0a101d] p-4 lg:col-span-7">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-sm font-bold text-white">Recent Reaction History</h2>
              <span className="font-mono text-[10px] text-white/45">
                Last {chartData.length}/{MAX_HISTORY} valid attempts
              </span>
            </div>
            <div className="h-[220px]">
              {chartData.length > 0 ? (
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={chartData} margin={{ top: 10, right: 12, left: -12, bottom: 0 }}>
                    <CartesianGrid
                      vertical={false}
                      stroke="rgba(255,255,255,0.06)"
                      strokeDasharray="3 3"
                    />
                    <XAxis
                      dataKey="label"
                      tick={{ fill: "#94a3b8", fontSize: 10 }}
                      axisLine={{ stroke: "rgba(255,255,255,0.08)" }}
                      tickLine={false}
                    />
                    <YAxis
                      tick={{ fill: "#94a3b8", fontSize: 10 }}
                      axisLine={false}
                      tickLine={false}
                      unit="ms"
                    />
                    <ReferenceLine
                      y={BOTTAS_BENCHMARK_MS}
                      stroke="#e10600"
                      strokeDasharray="4 4"
                      label={{
                        value: "0.201s",
                        position: "insideTopRight",
                        fill: "#fca5a5",
                        fontSize: 10,
                      }}
                    />
                    <Tooltip
                      cursor={{ fill: "rgba(255,255,255,0.05)" }}
                      content={({ active, payload }) => {
                        if (!active || !payload?.length) return null;
                        const d = payload[0]?.payload as {
                          label: string;
                          ms: number;
                          sec: string;
                          timestamp: string;
                          color: string;
                        };
                        return (
                          <div style={DARK_GLASS_TOOLTIP_STYLE}>
                            <div className="mb-1 flex items-center gap-1.5 font-mono font-bold text-[#f8fafc]">
                              <span
                                className="inline-block h-2 w-2 rounded-full"
                                style={{ backgroundColor: d.color }}
                              />
                              <span>Attempt {d.label}</span>
                            </div>
                            <div className="font-mono text-[#cbd5e1]">
                              Reaction:{" "}
                              <strong className="text-[#f8fafc]">
                                {d.sec} ({d.ms} ms)
                              </strong>
                            </div>
                            <div className="font-mono text-[10px] text-[#cbd5e1]">
                              {formatVsBottas(d.ms).label}
                            </div>
                            <div className="font-mono text-[10px] text-[#94a3b8]">
                              {d.timestamp}
                            </div>
                          </div>
                        );
                      }}
                    />
                    <Bar dataKey="ms" radius={[4, 4, 0, 0]} isAnimationActive={false}>
                      {chartData.map((entry) => (
                        <Cell key={entry.label} fill={entry.color} />
                      ))}
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              ) : (
                <div className="grid h-full place-items-center rounded-lg border border-dashed border-white/10 bg-[#070d19] text-xs text-white/45">
                  Complete your first start to see your reaction trend.
                </div>
              )}
            </div>
          </div>

          {/* Recent Attempts + Benchmark Card */}
          <div className="flex flex-col gap-4 lg:col-span-5">
            <div className="flex flex-1 flex-col rounded-xl border border-white/[0.08] bg-[#0a101d] p-4">
              <div className="mb-2.5 flex items-center justify-between gap-2">
                <h2 className="text-sm font-bold text-white">Attempt Log</h2>
                {stats.attempts.length > 0 &&
                  (confirmReset ? (
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={confirmResetHistory}
                        className="rounded border border-red-500/50 bg-red-500/20 px-2 py-0.5 text-[10px] font-bold text-red-200 hover:bg-red-500/30"
                      >
                        Confirm Reset
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmReset(false)}
                        className="rounded border border-white/15 bg-white/[0.05] px-2 py-0.5 text-[10px] font-semibold text-white/70 hover:text-white"
                      >
                        Cancel
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setConfirmReset(true)}
                      className="inline-flex items-center gap-1 rounded border border-white/10 bg-[#070d19] px-2 py-0.5 text-[10px] font-semibold text-white/60 hover:border-red-500/40 hover:text-red-300"
                    >
                      <Trash2 className="h-3 w-3" />
                      Reset History
                    </button>
                  ))}
              </div>

              <div className="dark-scroll max-h-[168px] overflow-y-auto">
                {stats.attempts.length === 0 ? (
                  <div className="py-6 text-center text-xs text-white/40">
                    No valid attempts saved yet.
                  </div>
                ) : (
                  <ul className="divide-y divide-white/[0.05]">
                    {[...stats.attempts].reverse().map((a, revIdx) => {
                      const tier = getTier(a.ms);
                      const isBest = stats.bestMs === a.ms;
                      return (
                        <li
                          key={a.id}
                          className="flex items-center justify-between gap-2 py-1.5 text-xs"
                        >
                          <div className="flex items-center gap-2">
                            <span className="font-mono text-[10px] text-white/40">
                              #{stats.attempts.length - revIdx}
                            </span>
                            <span className="font-mono font-bold text-white tabular-nums">
                              {formatSec(a.ms)}
                            </span>
                            {isBest && (
                              <span className="rounded bg-emerald-500/15 px-1.5 py-0.5 text-[9px] font-bold text-emerald-300">
                                PB
                              </span>
                            )}
                          </div>
                          <div className="flex items-center gap-2">
                            <span
                              className={cn(
                                "rounded-full border px-1.5 py-0.5 text-[9px] font-semibold",
                                tier.badgeClass,
                              )}
                            >
                              {tier.label}
                            </span>
                            <span className="font-mono text-[10px] text-white/40">
                              {a.timestamp}
                            </span>
                          </div>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </div>
            </div>

            {/* Valid Attempts Summary Card */}
            <div className="rounded-xl border border-white/[0.08] bg-[#0a101d] px-4 py-3">
              <div className="flex items-center justify-between text-xs">
                <span className="font-semibold text-white/75">Valid Attempts Recorded</span>
                <span className="font-mono font-bold text-white tabular-nums">
                  {stats.totalValid}
                </span>
              </div>
              <p className="mt-1 text-[10px] text-white/40">
                Jump starts are excluded. Performance tiers (Excellent / Good / Average / Slow) are
                informal feedback labels, not an official FIA classification.
              </p>
            </div>
          </div>
        </section>
      </div>
    </div>
  );
}
