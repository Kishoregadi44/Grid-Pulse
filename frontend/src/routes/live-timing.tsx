import { createFileRoute } from "@tanstack/react-router";
import { useCallback, useEffect, useMemo, useState } from "react";
import {
  Activity,
  CloudRain,
  Droplets,
  Flag,
  LayoutGrid,
  Play,
  Radio,
  Thermometer,
  Timer,
  TrendingUp,
  Trophy,
  Volume2,
  Wind,
} from "lucide-react";
import { LiveTelemetryCard } from "@/components/f1/LiveTelemetryCard";
import { LiveTrackVectorMap, type LiveTrackMarker } from "@/components/f1/LiveTrackVectorMap";
import { ReplayTransportBar } from "@/components/f1/ReplayTransportBar";
import { OvertakeAnalyzer, PredictionCard, TyreIndicator } from "@/components/f1";
import { getCountryFlag, getDriverImage, getTeamLogo } from "@/lib/assets";
import {
  getCircuit,
  getRound2026,
  getRoundPredictions,
  getTeam,
  resolveDriverSafe,
  TyreCompound,
  type DriverCode,
  type OvertakeBattleView,
  type WinPredictionView,
} from "@/lib/data";
import { championshipAtLap } from "@/lib/data/dashboard-details";
import {
  samplePositionAt,
  sampleTelemetryAt,
  type DerivedLeaderboardRow,
  type InterpolatedTelemetry,
  type ReplayDriverTimeline,
  type ReplayLapRow,
} from "@/lib/replay-clock";
import { useReplay } from "@/lib/replay-provider";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/live-timing")({
  head: () => ({
    meta: [
      { title: "Live Timing — Grid Pulse 2026" },
      {
        name: "description",
        content:
          "Timestamp-driven 2026 Formula 1 live timing replay, ~8Hz telemetry gauges, live track map, team radio, pit stops, and race control.",
      },
    ],
  }),
  component: LiveTiming,
});

const RC_CATEGORIES = [
  "All",
  "Flags",
  "Pit Lane",
  "Stewards",
  "Infos",
  "Track Status",
  "Track Limits",
] as const;

type RcFilter = (typeof RC_CATEGORIES)[number];

function compoundToEnum(c: string): TyreCompound {
  const u = (c || "M").toUpperCase();
  if (u.startsWith("S")) return TyreCompound.Soft;
  if (u.startsWith("H")) return TyreCompound.Hard;
  if (u.startsWith("I")) return TyreCompound.Intermediate;
  if (u.startsWith("W")) return TyreCompound.Wet;
  return TyreCompound.Medium;
}

function compoundColorHex(c: string): string {
  const u = (c || "M").toUpperCase();
  if (u.startsWith("S")) return "#ef4444";
  if (u.startsWith("H")) return "#e2e8f0";
  if (u.startsWith("I")) return "#22c55e";
  if (u.startsWith("W")) return "#3b82f6";
  return "#eab308";
}

function compoundTextColor(c: string): string {
  const u = (c || "M").toUpperCase();
  if (u.startsWith("S") || u.startsWith("W")) return "#ffffff";
  return "#020617";
}

function compoundPaceFactor(c: string): number {
  const u = (c || "M").toUpperCase();
  if (u.startsWith("S")) return 1.0;
  if (u.startsWith("M")) return 0.55;
  if (u.startsWith("I")) return 0.25;
  return 0.0;
}

interface DriverStintSegment {
  compound: string;
  startLap: number;
  endLap: number;
  lapCount: number;
  startLife: number;
  endLife: number;
  isCurrent: boolean;
}

function buildDriverStintsUpTo(
  laps: ReplayLapRow[] | undefined,
  effectiveTimeMs: number,
  isFinal: boolean,
): DriverStintSegment[] {
  if (!laps || laps.length === 0) return [];
  const visible = isFinal
    ? laps
    : laps.filter((l, idx) => l.startMs <= effectiveTimeMs || (effectiveTimeMs <= 0 && idx === 0));
  if (visible.length === 0) return [];

  const stints: DriverStintSegment[] = [];
  for (let i = 0; i < visible.length; i++) {
    const curr = visible[i];
    const prev = i > 0 ? visible[i - 1] : null;
    const comp = (curr.compound || "M").toUpperCase().slice(0, 1);
    const prevComp = prev ? (prev.compound || "M").toUpperCase().slice(0, 1) : "";
    // Split on compound change, gap in laps, pit in/out boundaries, or tyre-life reset (e.g. S -> S)
    const sameStint =
      prev !== null &&
      prevComp === comp &&
      curr.lap === prev.lap + 1 &&
      prev.pinMs === null &&
      curr.poutMs === null &&
      curr.life >= prev.life;

    if (!sameStint) {
      stints.push({
        compound: comp,
        startLap: curr.lap,
        endLap: curr.lap,
        lapCount: 1,
        startLife: curr.life,
        endLife: curr.life,
        isCurrent: false,
      });
    } else {
      const last = stints[stints.length - 1];
      last.endLap = curr.lap;
      last.lapCount += 1;
      last.endLife = curr.life;
    }
  }
  if (stints.length > 0 && !isFinal) {
    stints[stints.length - 1].isCurrent = true;
  }
  return stints;
}

function statusPillStyle(status: string | undefined): { bg: string; text: string; dot: string } {
  switch (status) {
    case "2":
      return {
        bg: "bg-yellow-500/15 border-yellow-400/35",
        text: "text-yellow-300",
        dot: "bg-yellow-400",
      };
    case "4":
      return {
        bg: "bg-amber-500/20 border-amber-400/40",
        text: "text-amber-300",
        dot: "bg-amber-400",
      };
    case "5":
      return { bg: "bg-red-500/20 border-red-400/45", text: "text-red-300", dot: "bg-red-500" };
    case "6":
    case "7":
      return {
        bg: "bg-orange-500/20 border-orange-400/40",
        text: "text-orange-300",
        dot: "bg-orange-400",
      };
    default:
      return {
        bg: "bg-emerald-500/15 border-emerald-400/30",
        text: "text-emerald-300",
        dot: "bg-emerald-400",
      };
  }
}

function flagColorHex(status: string | undefined): string {
  switch (status) {
    case "2":
      return "#facc15";
    case "4":
    case "6":
    case "7":
      return "#fb923c";
    case "5":
      return "#ef4444";
    default:
      return "#38bdf8";
  }
}

function formatSectorDelta(
  sec: number | null,
  bestOverall: number | null,
  fallback: string,
): { text: string; cls: string } {
  if (!fallback || fallback === "—") return { text: "—", cls: "text-white/30" };
  if (sec !== null && bestOverall !== null && Math.abs(sec - bestOverall) < 0.002) {
    return { text: fallback, cls: "text-purple-400 font-semibold" };
  }
  return { text: fallback, cls: "text-amber-300/85" };
}

function driverSurname(code: string): string {
  const info = resolveDriverSafe(code);
  return info.lastName || code;
}

function LiveTiming() {
  const {
    roundNum,
    replayBundle,
    timelineLoading,
    timelineError,
    positionsBundle,
    positionsLoading,
    telemetryBundle,
    telemetryLoading,
    derived,
    displayDerived,
    effectiveTimeMs,
    displayTimeMs,
    viewMode,
    activeLap,
    totalLaps,
    posCursorRef,
    telCursorRef,
    setViewMode,
    registerTelemetryDrivers,
    playRadioClip,
    playingRadioId,
    formatReplayClock,
  } = useReplay();
  const roundMeta = getRound2026(roundNum);
  const circuit = getCircuit(roundMeta.circuitId);

  // UI view toggles
  const [boardTab, setBoardTab] = useState<"timing" | "stints">("timing");
  const [compactRows, setCompactRows] = useState(false);
  const [champTab, setChampTab] = useState<"drivers" | "teams">("drivers");
  const [predMode, setPredMode] = useState<"live" | "prior">("live");
  const [rcFilter, setRcFilter] = useState<RcFilter>("All");
  const [selectedDrivers, setSelectedDrivers] = useState<DriverCode[]>([]);
  const [hoveredStint, setHoveredStint] = useState<{
    x: number;
    y: number;
    code: string;
    stintNumber: number;
    compoundName: string;
    compoundColor: string;
    startLap: number;
    endLap: number;
    lapCount: number;
    startLife: number;
    isCurrent: boolean;
    pitInfo: string;
  } | null>(null);

  // Reset selected drivers when changing Grand Prix
  useEffect(() => {
    setSelectedDrivers([]);
  }, [roundNum]);

  // Register selected drivers with the shared telemetry loader
  useEffect(() => {
    registerTelemetryDrivers("live-timing", selectedDrivers);
    return () => registerTelemetryDrivers("live-timing", []);
  }, [selectedDrivers, registerTelemetryDrivers]);

  const toggleSelectDriver = useCallback((code: DriverCode) => {
    setSelectedDrivers((prev) => {
      if (prev.includes(code)) return prev.filter((c) => c !== code);
      if (prev.length >= 2) return [prev[1], code];
      return [...prev, code];
    });
  }, []);

  const selectBattlePair = useCallback((attacker: DriverCode, defender: DriverCode) => {
    setSelectedDrivers([attacker, defender]);
  }, []);

  // Fast driver timeline lookup for complete tyre/stint history
  const driverTimelineMap = useMemo(() => {
    const map = new Map<string, ReplayDriverTimeline>();
    if (!replayBundle) return map;
    for (const d of replayBundle.drivers) {
      map.set(d.code, d);
    }
    return map;
  }, [replayBundle]);

  const roundPrediction = useMemo(() => getRoundPredictions(roundNum), [roundNum]);

  // Precompute complete ordered stint history up to effectiveTimeMs for every driver
  const stintsByDriver = useMemo(() => {
    const out = new Map<string, DriverStintSegment[]>();
    if (!derived) return out;
    const isFinal = viewMode === "final";
    for (const row of derived.rows) {
      const timeline = driverTimelineMap.get(row.code);
      out.set(row.code, buildDriverStintsUpTo(timeline?.laps, effectiveTimeMs, isFinal));
    }
    return out;
  }, [derived, driverTimelineMap, effectiveTimeMs, viewMode]);

  // Resolve real ~8Hz car positions at effectiveTimeMs
  const trackMarkers = useMemo<LiveTrackMarker[]>(() => {
    if (!positionsBundle?.available || !derived) return [];
    const leaderCode = derived.rows[0]?.code;
    const markers: LiveTrackMarker[] = [];
    for (const row of derived.rows) {
      if (row.retired) continue;
      const stream = positionsBundle.drivers[row.code];
      const pt = samplePositionAt(stream, row.code, effectiveTimeMs, posCursorRef.current);
      if (!pt) continue;
      const drv = resolveDriverSafe(row.code);
      const team = getTeam(drv.teamId);
      const isSelected = selectedDrivers.includes(row.code as DriverCode);
      markers.push({
        code: row.code as DriverCode,
        name: drv.lastName,
        teamName: team.name,
        position: row.pos,
        x: pt.x,
        y: pt.y,
        color: team.color,
        emphasis: isSelected ? "selected" : row.code === leaderCode ? "leader" : undefined,
      });
    }
    // Render selected drivers on top
    markers.sort((a, b) => {
      const score = (m: LiveTrackMarker) =>
        m.emphasis === "selected" ? 2 : m.emphasis === "leader" ? 1 : 0;
      return score(a) - score(b);
    });
    return markers;
  }, [derived, effectiveTimeMs, positionsBundle, selectedDrivers, posCursorRef]);

  // Resolve real ~8Hz telemetry for selected drivers at effectiveTimeMs
  const liveTelemetryMap = useMemo<Record<string, InterpolatedTelemetry | null>>(() => {
    const out: Record<string, InterpolatedTelemetry | null> = {};
    if (!telemetryBundle || viewMode !== "replay") return out;
    for (const code of selectedDrivers) {
      out[code] = sampleTelemetryAt(
        telemetryBundle.drivers[code],
        effectiveTimeMs,
        telCursorRef.current,
      );
    }
    return out;
  }, [effectiveTimeMs, selectedDrivers, telemetryBundle, viewMode, telCursorRef]);

  const activeSampleRateHz = useMemo(() => {
    const firstCode = selectedDrivers[0];
    if (!firstCode || !telemetryBundle) return undefined;
    return telemetryBundle.drivers[firstCode]?.sampleRateHz || undefined;
  }, [selectedDrivers, telemetryBundle]);

  // Synchronized Race Control with category filter
  const filteredRaceControl = useMemo(() => {
    const list = derived?.visibleRaceControl ?? [];
    if (rcFilter === "All") return list;
    return list.filter((m) => m.category === rcFilter);
  }, [derived, rcFilter]);

  // Live Championship standings at current derived state
  const liveStandings = useMemo(() => {
    const rows = (derived?.rows ?? []).map((r) => ({
      pos: r.pos,
      code: r.code as DriverCode,
      gridPos: r.gridPos,
      positionsGained: r.positionsGained,
      gap: r.gap,
      interval: r.interval,
      lastLap: r.lastLap,
      bestLap: r.bestLap,
      sector1: r.sector1,
      sector2: r.sector2,
      sector3: r.sector3,
      tyre: r.tyre,
      tyreAge: r.tyreAge,
      pitStops: r.pitStops,
      state: r.retired ? "out" : r.inPit ? "pit" : "running",
      lapsCompleted: r.lapsCompleted,
      sessionTimeSec: null,
    }));
    return championshipAtLap(roundNum, rows, viewMode === "final");
  }, [derived, roundNum, viewMode]);

  // Two-driver inline comparison helper (~1Hz display throttle for readable live gap)
  const pairCompare = useMemo(() => {
    const src = displayDerived ?? derived;
    if (selectedDrivers.length !== 2 || !src) return null;
    const rA = src.rows.find((r) => r.code === selectedDrivers[0]);
    const rB = src.rows.find((r) => r.code === selectedDrivers[1]);
    if (!rA || !rB) return null;
    const lapDiff = Math.abs(rA.lapsCompleted - rB.lapsCompleted);
    const gapDiff =
      rA.gapSec !== null && rB.gapSec !== null ? Math.abs(rB.gapSec - rA.gapSec) : null;
    const gapLabel =
      gapDiff !== null ? `${gapDiff.toFixed(3)}s` : lapDiff > 0 ? `+${lapDiff} L` : "—";

    // Pair last 4 completed laps by lap number
    const mapA = new Map(rA.recentLaps.map((l) => [l.lap, l]));
    const mapB = new Map(rB.recentLaps.map((l) => [l.lap, l]));
    const lapNums = Array.from(new Set([...mapA.keys(), ...mapB.keys()]))
      .sort((a, b) => a - b)
      .slice(-4);
    const cols = lapNums.map((ln) => {
      const la = mapA.get(ln);
      const lb = mapB.get(ln);
      const delta = la?.lapSec && lb?.lapSec ? lb.lapSec - la.lapSec : null;
      return { lap: ln, a: la?.lastLap || "—", b: lb?.lastLap || "—", delta };
    });
    return { rA, rB, gapDiff, gapLabel, cols };
  }, [displayDerived, derived, selectedDrivers]);

  // Pit stop max duration for proportional horizontal bar
  const maxPitLaneSec = useMemo(() => {
    const vals = (derived?.visiblePitStops ?? []).map((p) => p.pitLaneSec ?? 0);
    return Math.max(25, ...vals);
  }, [derived]);

  // Measured Speed Trap rankings (OpenF1 /v1/laps st_speed strictly up to displayTimeMs)
  const speedTrapRankings = useMemo(() => {
    if (!replayBundle) return [];
    const list: Array<{
      code: string;
      st: number;
      i1: number | null;
      i2: number | null;
      lap: number;
    }> = [];
    for (const d of replayBundle.drivers) {
      let bestSt = -1;
      let bestI1: number | null = null;
      let bestI2: number | null = null;
      let bestLap = 0;
      for (const l of d.laps) {
        if (l.endMs > displayTimeMs && viewMode !== "final") break;
        if (l.stSpd != null && l.stSpd > bestSt) {
          bestSt = l.stSpd;
          bestI1 = l.i1Spd ?? null;
          bestI2 = l.i2Spd ?? null;
          bestLap = l.lap;
        }
      }
      if (bestSt > 0) {
        list.push({ code: d.code, st: bestSt, i1: bestI1, i2: bestI2, lap: bestLap });
      }
    }
    return list.sort((a, b) => b.st - a.st).slice(0, 8);
  }, [replayBundle, displayTimeMs, viewMode]);

  const statusMeta = statusPillStyle(derived?.trackStatus?.status);
  const weather = derived?.weather;
  const isWet = (weather?.rainfall ?? 0) > 0;
  const circuitFlag = getCountryFlag(roundMeta.circuitId);

  // Lap ruler marks for Stints timeline header
  const stintRulerTicks = useMemo(() => {
    const raw = [
      1,
      Math.max(2, Math.round(totalLaps * 0.25)),
      Math.max(3, Math.round(totalLaps * 0.5)),
      Math.max(4, Math.round(totalLaps * 0.75)),
      totalLaps,
    ];
    return Array.from(new Set(raw)).sort((a, b) => a - b);
  }, [totalLaps]);

  // Overtake Analyzer — real-time battles from live intervals/tyres/pace with model fallback
  const overtakeInfo = useMemo<{
    battles: OvertakeBattleView[];
    gapLabels: Record<string, string>;
    tyreDeltas: Record<string, number>;
    source: "LIVE" | "MODEL";
  }>(() => {
    const gapLabels: Record<string, string> = {};
    const tyreDeltas: Record<string, number> = {};
    const circuitOvertake = roundPrediction.circuitHistoricalProfile?.overtakeIndex ?? 3.0;
    const circuitBoost = Math.max(-8, Math.min(10, (circuitOvertake - 3.0) * 4));

    if (viewMode === "replay" && derived && derived.rows.length > 1) {
      const candidates: Array<{
        view: OvertakeBattleView;
        gapSec: number;
        tyreDelta: number;
      }> = [];

      for (let i = 1; i < derived.rows.length; i++) {
        const atk = derived.rows[i];
        const def = derived.rows[i - 1];
        if (atk.retired || def.retired || atk.inPit || def.inPit) continue;
        if (atk.lapsCompleted === 0 || atk.lapsCompleted !== def.lapsCompleted) continue;
        if (atk.gapSec === null || def.gapSec === null) continue;

        const gapSec = Math.max(0, atk.gapSec - def.gapSec);
        if (gapSec > 2.2) continue;

        const tyreDelta = def.tyreAge - atk.tyreAge;
        const compBonus = (compoundPaceFactor(atk.tyre) - compoundPaceFactor(def.tyre)) * 12;
        const atkLast = atk.recentLaps[atk.recentLaps.length - 1]?.lapSec ?? null;
        const defLast = def.recentLaps[def.recentLaps.length - 1]?.lapSec ?? null;
        const paceBonus =
          atkLast !== null && defLast !== null
            ? Math.max(-14, Math.min(18, (defLast - atkLast) * 16))
            : 0;
        const gapBase = gapSec <= 0.6 ? 68 : gapSec <= 1.2 ? 52 : gapSec <= 1.7 ? 36 : 24;
        const prob = Math.round(
          Math.max(
            8,
            Math.min(92, gapBase + tyreDelta * 1.4 + compBonus + paceBonus + circuitBoost),
          ),
        );

        const attackerDriver = resolveDriverSafe(atk.code);
        const defenderDriver = resolveDriverSafe(def.code);
        candidates.push({
          view: {
            attacker: atk.code as DriverCode,
            defender: def.code as DriverCode,
            probability: prob,
            attackerDriver,
            defenderDriver,
            attackerTeam: getTeam(attackerDriver.teamId),
            defenderTeam: getTeam(defenderDriver.teamId),
          },
          gapSec,
          tyreDelta,
        });
      }

      if (candidates.length > 0) {
        candidates.sort((a, b) => b.view.probability - a.view.probability || a.gapSec - b.gapSec);
        const top = candidates.slice(0, 4);
        for (const item of top) {
          const k = `${item.view.attacker}-${item.view.defender}`;
          gapLabels[k] = `${item.gapSec.toFixed(2)}s`;
          tyreDeltas[k] = item.tyreDelta;
        }
        return {
          battles: top.map((c) => c.view),
          gapLabels,
          tyreDeltas,
          source: "LIVE",
        };
      }
    }

    // Fallback to historical-calibrated round model battles (e.g. Lap 0 start or Final mode)
    const modelTop = roundPrediction.overtakeBattles.slice(0, 4).map((b) => {
      const attackerDriver = resolveDriverSafe(b.attacker);
      const defenderDriver = resolveDriverSafe(b.defender);
      const k = `${b.attacker}-${b.defender}`;
      gapLabels[k] = `${b.gapSec.toFixed(2)}s`;
      tyreDeltas[k] = b.tyreAgeDelta;
      return {
        attacker: b.attacker,
        defender: b.defender,
        probability: b.probability,
        attackerDriver,
        defenderDriver,
        attackerTeam: getTeam(attackerDriver.teamId),
        defenderTeam: getTeam(defenderDriver.teamId),
      };
    });
    return { battles: modelTop, gapLabels, tyreDeltas, source: "MODEL" };
  }, [derived, roundPrediction, viewMode]);

  // Race Prediction — 1950-2025 ML prior OR live-weighted by current replay progress & gap
  const predictionInfo = useMemo<{
    top5: WinPredictionView[];
    podium: WinPredictionView[];
    scProb: number;
    isLiveAdjusted: boolean;
  }>(() => {
    const priorMap = new Map(roundPrediction.winPredictions.map((p) => [p.code, p.probability]));
    const scBase = roundPrediction.safetyCarProbability;
    const leaderLaps = derived?.rows[0]?.lapsCompleted ?? 0;
    const useLive = predMode === "live" && viewMode === "replay" && leaderLaps > 0 && derived;

    if (useLive && derived) {
      const progress = Math.max(0.02, Math.min(1, leaderLaps / Math.max(1, totalLaps)));
      const decay = 18 - progress * 12; // tightens sharply toward chequered flag
      const scored = derived.rows
        .filter((r) => !r.retired && r.lapsCompleted >= leaderLaps - 1)
        .map((r) => {
          const prior = Math.max(1, priorMap.get(r.code as DriverCode) ?? 2);
          const gap = r.gapSec ?? (r.pos - 1) * 4;
          const posLikelihood = Math.exp(-gap / Math.max(4, decay)) * Math.pow(0.88, r.pos - 1);
          const rawWeight = (1 - progress * 0.72) * (prior / 45) + progress * 0.85 * posLikelihood;
          return { code: r.code as DriverCode, weight: Math.max(0.0001, rawWeight) };
        });

      const totalW = scored.reduce((s, x) => s + x.weight, 0) || 1;
      const top5: WinPredictionView[] = scored
        .sort((a, b) => b.weight - a.weight)
        .slice(0, 5)
        .map((x) => {
          const driver = resolveDriverSafe(x.code);
          return {
            code: x.code,
            probability: Math.max(1, Math.round((x.weight / totalW) * 100)),
            driver,
            team: getTeam(driver.teamId),
          };
        });

      const activeSc = ["4", "6", "7"].includes(derived.trackStatus?.status ?? "");
      const scRemaining = activeSc ? 95 : Math.max(3, Math.round(scBase * (1 - progress * 0.7)));

      return { top5, podium: top5.slice(0, 3), scProb: scRemaining, isLiveAdjusted: true };
    }

    const priorTop5: WinPredictionView[] = roundPrediction.winPredictions.slice(0, 5).map((p) => {
      const driver = resolveDriverSafe(p.code);
      return {
        code: p.code,
        probability: p.probability,
        driver,
        team: getTeam(driver.teamId),
      };
    });
    return {
      top5: priorTop5,
      podium: priorTop5.slice(0, 3),
      scProb: scBase,
      isLiveAdjusted: false,
    };
  }, [derived, predMode, roundPrediction, totalLaps, viewMode]);

  return (
    <div className="flex min-h-[calc(100vh-3.5rem)] flex-col overflow-x-clip bg-[#060a14] text-white">
      {/* Main scrollable content (page owns outer scroll — no double scrollbars) */}
      <div className="min-w-0 flex-1 space-y-2.5 px-2.5 pb-32 pt-2.5 sm:px-4 sm:pb-24">
        {/* Compact Session Header Bar */}
        <header className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-white/[0.08] bg-[#0a101d] px-3 py-2">
          <div className="flex min-w-0 flex-wrap items-center gap-2 sm:gap-2.5">
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                {circuitFlag && (
                  <img
                    src={circuitFlag}
                    alt={circuit.country}
                    className="h-3.5 w-5 shrink-0 rounded-[2px] object-cover ring-1 ring-white/15"
                  />
                )}
                <h1 className="truncate text-[14px] font-bold tracking-tight text-white sm:text-[15px]">
                  {replayBundle?.raceName ?? roundMeta.name}
                </h1>
                <span className="font-mono text-[11px] font-semibold text-white/60 tabular-nums">
                  {formatReplayClock(displayTimeMs)}
                </span>
                <span
                  className={cn(
                    "inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider",
                    statusMeta.bg,
                    statusMeta.text,
                  )}
                >
                  <span className={cn("h-1.5 w-1.5 rounded-full", statusMeta.dot)} />
                  {derived?.trackStatus?.label ?? (viewMode === "final" ? "FINAL" : "TRACK CLEAR")}
                </span>
              </div>
              <div className="text-[9px] font-semibold uppercase tracking-widest text-white/40">
                RACE · R{String(roundNum).padStart(2, "0")}
              </div>
            </div>

            <div className="flex items-center gap-1 rounded-md border border-white/10 bg-black/30 p-0.5">
              <button
                type="button"
                onClick={() => setViewMode("replay")}
                className={cn(
                  "rounded px-2 py-1 text-[10px] font-bold uppercase tracking-wider transition-colors",
                  viewMode === "replay"
                    ? "bg-red-600 text-white"
                    : "text-white/55 hover:text-white",
                )}
              >
                Replay
              </button>
              <button
                type="button"
                onClick={() => setViewMode("final")}
                className={cn(
                  "rounded px-2 py-1 text-[10px] font-bold uppercase tracking-wider transition-colors",
                  viewMode === "final"
                    ? "bg-white/15 text-white"
                    : "text-white/55 hover:text-white",
                )}
              >
                Final
              </button>
            </div>
          </div>

          {/* Compact Laps & Weather Strip */}
          <div className="flex flex-wrap items-center gap-2 text-[10px]">
            <div className="rounded border border-white/10 bg-[#070d19] px-2.5 py-1">
              <div className="text-[8px] font-bold uppercase tracking-widest text-white/40">
                Laps
              </div>
              <div className="font-mono text-[12px] font-bold text-white tabular-nums">
                {activeLap} / {totalLaps}
              </div>
            </div>
            {weather && (
              <div className="flex flex-wrap items-center gap-2.5 rounded border border-white/10 bg-[#070d19] px-2.5 py-1 font-mono tabular-nums sm:gap-3">
                <span className="flex items-center gap-1 text-white/80">
                  <Thermometer className="h-3 w-3 text-sky-400" />
                  <span className="text-[8px] uppercase text-white/40">AIR</span>
                  {weather.airTemp.toFixed(1)}°C
                </span>
                <span className="flex items-center gap-1 text-white/80">
                  <Thermometer className="h-3 w-3 text-orange-400" />
                  <span className="text-[8px] uppercase text-white/40">TRK</span>
                  {weather.trackTemp.toFixed(1)}°C
                </span>
                <span className="hidden items-center gap-1 text-white/80 sm:flex">
                  <Droplets className="h-3 w-3 text-cyan-400" />
                  {weather.humidity}%
                </span>
                <span className="hidden items-center gap-1 text-white/80 md:flex">
                  <Wind className="h-3 w-3 text-white/50" />
                  {weather.windSpeed.toFixed(1)}{" "}
                  <span className="text-[9px] text-white/45">{weather.windDirection}</span>
                </span>
                <span
                  className={cn(
                    "inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-wider",
                    isWet ? "border border-sky-400/45 bg-sky-500/20 text-sky-200" : "text-white/55",
                  )}
                >
                  <CloudRain
                    className={cn("h-3 w-3", isWet ? "text-sky-300" : "text-blue-400/60")}
                  />
                  {isWet ? "WET / RAIN" : "DRY"}
                </span>
              </div>
            )}
          </div>
        </header>

        {timelineError && (
          <div className="rounded-lg border border-red-500/35 bg-red-500/10 px-3 py-2 text-xs text-red-200">
            Could not load replay data from the local API.
          </div>
        )}

        {/* Dense 2-column feature grid — Track Map prominent on right */}
        <div className="grid min-w-0 grid-cols-1 gap-2.5 xl:grid-cols-[minmax(0,1.25fr)_minmax(420px,1.05fr)]">
          {/* LEFT: Leaderboard + inline 2-driver bottom comparison + Overtake/Prediction row */}
          <div className="flex min-w-0 flex-col gap-2.5">
            <section className="flex min-w-0 flex-col rounded-lg border border-white/[0.08] bg-[#0a101d]">
              <header className="flex flex-wrap items-center justify-between gap-2 border-b border-white/[0.07] px-3 py-2">
                <div className="flex items-center gap-2">
                  <LayoutGrid className="h-3.5 w-3.5 text-white/70" />
                  <h2 className="text-[12px] font-semibold text-white">Leaderboard</h2>
                </div>
                <div className="flex items-center gap-1.5">
                  <div className="flex rounded-md border border-white/10 bg-black/30 p-0.5 text-[10px]">
                    <button
                      type="button"
                      onClick={() => setBoardTab("timing")}
                      className={cn(
                        "rounded px-2.5 py-0.5 font-semibold transition-colors",
                        boardTab === "timing"
                          ? "bg-white/15 text-white"
                          : "text-white/50 hover:text-white",
                      )}
                    >
                      Timing
                    </button>
                    <button
                      type="button"
                      onClick={() => setBoardTab("stints")}
                      className={cn(
                        "rounded px-2.5 py-0.5 font-semibold transition-colors",
                        boardTab === "stints"
                          ? "bg-white/15 text-white"
                          : "text-white/50 hover:text-white",
                      )}
                    >
                      Stints
                    </button>
                  </div>
                  <button
                    type="button"
                    onClick={() => setCompactRows((v) => !v)}
                    className="rounded border border-white/10 bg-black/30 px-2 py-0.5 text-[10px] font-semibold text-white/65 transition-colors hover:text-white"
                  >
                    {compactRows ? "Default" : "Compact"}
                  </button>
                </div>
              </header>

              <div className="dark-scroll w-full min-w-0 overflow-x-auto">
                <table className="w-full min-w-[680px] border-collapse text-left">
                  <thead>
                    <tr className="border-b border-white/[0.06] text-[9px] font-bold uppercase tracking-wider text-white/40">
                      <th className="w-9 px-2 py-1.5 text-center">POS</th>
                      <th className="px-2 py-1.5">DRIVER</th>
                      {boardTab === "timing" ? (
                        <>
                          <th className="px-2 py-1.5 text-right">GAP</th>
                          <th className="px-2 py-1.5 text-right">INT</th>
                          <th className="px-2 py-1.5 text-right">LAST</th>
                          <th className="px-2 py-1.5 text-right">BEST</th>
                          <th className="px-2 py-1.5 text-center">S1 / S2 / S3</th>
                          <th className="w-10 px-1.5 py-1.5 text-center">LAP</th>
                          <th className="w-9 px-1.5 py-1.5 text-center">PIT</th>
                          <th className="w-14 px-2 py-1.5 text-center">TYRE</th>
                        </>
                      ) : (
                        <>
                          <th className="w-16 px-2 py-1.5 text-right">GAP</th>
                          <th className="w-14 px-2 py-1.5 text-right">INT</th>
                          <th className="w-10 px-1.5 py-1.5 text-center">LAP</th>
                          <th className="w-9 px-1.5 py-1.5 text-center">PIT</th>
                          <th className="w-14 px-1.5 py-1.5 text-center">TYRE</th>
                          <th className="px-2 py-1.5">
                            <div className="flex items-center justify-between gap-2">
                              <span>STINT &amp; TYRE HISTORY</span>
                              <span className="hidden items-center gap-3 font-mono text-[8px] font-semibold text-white/35 sm:flex">
                                {stintRulerTicks.map((tk) => (
                                  <span key={tk}>L{tk}</span>
                                ))}
                              </span>
                            </div>
                          </th>
                        </>
                      )}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-white/[0.04]">
                    {timelineLoading ? (
                      <tr>
                        <td colSpan={10} className="px-4 py-10 text-center text-xs text-white/45">
                          Loading replay timeline…
                        </td>
                      </tr>
                    ) : (
                      ((displayDerived ?? derived)?.rows ?? []).map(
                        (row: DerivedLeaderboardRow) => {
                          const drv = resolveDriverSafe(row.code);
                          const team = getTeam(drv.teamId);
                          const logo = getTeamLogo(drv.teamId);
                          const isSel = selectedDrivers.includes(row.code as DriverCode);
                          const boardSrc = displayDerived ?? derived;
                          const s1 = formatSectorDelta(
                            row.s1Sec,
                            boardSrc?.overallBestS1 ?? null,
                            row.sector1,
                          );
                          const s2 = formatSectorDelta(
                            row.s2Sec,
                            boardSrc?.overallBestS2 ?? null,
                            row.sector2,
                          );
                          const s3 = formatSectorDelta(
                            row.s3Sec,
                            boardSrc?.overallBestS3 ?? null,
                            row.sector3,
                          );
                          const isOverallBest =
                            row.bestSec !== null &&
                            boardSrc?.overallBestLap !== null &&
                            Math.abs(row.bestSec - (boardSrc?.overallBestLap ?? -1)) < 0.002;
                          const stints =
                            boardTab === "stints" ? (stintsByDriver.get(row.code) ?? []) : [];

                          return (
                            <tr
                              key={row.code}
                              onClick={() => toggleSelectDriver(row.code as DriverCode)}
                              className={cn(
                                "cursor-pointer transition-colors hover:bg-white/[0.045]",
                                isSel && "bg-sky-500/[0.12] ring-1 ring-inset ring-sky-400/45",
                                row.retired && "opacity-45",
                                compactRows ? "h-[24px]" : "h-[30px]",
                              )}
                            >
                              <td className="px-2 text-center font-mono text-[11px] font-bold text-white/90 tabular-nums">
                                {row.pos}
                              </td>
                              <td className="px-2">
                                <div className="flex items-center gap-1.5">
                                  <span
                                    className="h-3.5 w-0.5 rounded-full"
                                    style={{ backgroundColor: team.color }}
                                  />
                                  {logo ? (
                                    <img
                                      src={logo}
                                      alt={team.name}
                                      className="h-3.5 w-3.5 rounded-sm object-contain opacity-90"
                                    />
                                  ) : null}
                                  <span className="font-mono text-[11px] font-bold tracking-wide text-white">
                                    {row.code}
                                  </span>
                                  {row.positionsGained !== 0 && (
                                    <span
                                      className={cn(
                                        "font-mono text-[9px] font-bold tabular-nums",
                                        row.positionsGained > 0
                                          ? "text-emerald-400"
                                          : "text-red-400",
                                      )}
                                    >
                                      {row.positionsGained > 0
                                        ? `▲${row.positionsGained}`
                                        : `▼${Math.abs(row.positionsGained)}`}
                                    </span>
                                  )}
                                  {row.inPit && (
                                    <span className="rounded bg-sky-500/20 px-1 py-0.5 text-[8px] font-bold text-sky-300">
                                      PIT
                                    </span>
                                  )}
                                </div>
                              </td>
                              {boardTab === "timing" ? (
                                <>
                                  <td className="px-2 text-right font-mono text-[10px] text-white/80 tabular-nums">
                                    {row.gap}
                                  </td>
                                  <td className="px-2 text-right font-mono text-[10px] text-white/55 tabular-nums">
                                    {row.interval}
                                  </td>
                                  <td className="px-2 text-right font-mono text-[10px] text-white/85 tabular-nums">
                                    {row.lastLap}
                                  </td>
                                  <td
                                    className={cn(
                                      "px-2 text-right font-mono text-[10px] tabular-nums",
                                      isOverallBest ? "font-bold text-purple-400" : "text-white/65",
                                    )}
                                  >
                                    {row.bestLap}
                                  </td>
                                  <td className="px-2 text-center font-mono text-[9px] tabular-nums">
                                    <span className={s1.cls}>{s1.text}</span>
                                    <span className="mx-1 text-white/20">·</span>
                                    <span className={s2.cls}>{s2.text}</span>
                                    <span className="mx-1 text-white/20">·</span>
                                    <span className={s3.cls}>{s3.text}</span>
                                  </td>
                                  <td className="px-1.5 text-center font-mono text-[10px] text-white/60 tabular-nums">
                                    {row.lapsCompleted}
                                  </td>
                                  <td className="px-1.5 text-center font-mono text-[10px] text-white/55 tabular-nums">
                                    {row.pitStops || "—"}
                                  </td>
                                  <td className="px-2">
                                    <div className="flex items-center justify-center gap-1">
                                      <TyreIndicator
                                        compound={compoundToEnum(row.tyre)}
                                        size={16}
                                      />
                                      <span className="font-mono text-[9px] text-white/60 tabular-nums">
                                        {row.tyreAge}
                                      </span>
                                    </div>
                                  </td>
                                </>
                              ) : (
                                <>
                                  <td className="px-2 text-right font-mono text-[10px] text-white/80 tabular-nums">
                                    {row.gap}
                                  </td>
                                  <td className="px-2 text-right font-mono text-[10px] text-white/55 tabular-nums">
                                    {row.interval}
                                  </td>
                                  <td className="px-1.5 text-center font-mono text-[10px] text-white/60 tabular-nums">
                                    {row.lapsCompleted}
                                  </td>
                                  <td className="px-1.5 text-center font-mono text-[10px] text-white/55 tabular-nums">
                                    {row.pitStops || "—"}
                                  </td>
                                  <td className="px-1.5">
                                    <div className="flex items-center justify-center gap-1">
                                      <TyreIndicator
                                        compound={compoundToEnum(row.tyre)}
                                        size={15}
                                      />
                                      <span className="font-mono text-[9px] text-white/65 tabular-nums">
                                        {row.tyreAge}
                                      </span>
                                    </div>
                                  </td>
                                  <td className="min-w-[260px] px-2 py-1">
                                    <div className="relative flex h-[22px] w-full items-center overflow-hidden rounded-[3px] bg-white/[0.04]">
                                      {/* Proportional quarter-race grid lines */}
                                      <span
                                        aria-hidden="true"
                                        className="pointer-events-none absolute inset-y-0 left-1/4 w-px bg-white/[0.06]"
                                      />
                                      <span
                                        aria-hidden="true"
                                        className="pointer-events-none absolute inset-y-0 left-1/2 w-px bg-white/[0.07]"
                                      />
                                      <span
                                        aria-hidden="true"
                                        className="pointer-events-none absolute inset-y-0 left-3/4 w-px bg-white/[0.06]"
                                      />

                                      {stints.map((st, idx) => {
                                        const leftPct =
                                          ((st.startLap - 1) / Math.max(1, totalLaps)) * 100;
                                        const widthPct = Math.max(
                                          2.0,
                                          (st.lapCount / Math.max(1, totalLaps)) * 100,
                                        );
                                        const bg = compoundColorHex(st.compound);
                                        const fg = compoundTextColor(st.compound);
                                        const showRange = widthPct >= 26;
                                        const showCount = widthPct >= 7;
                                        const isStriped = st.isCurrent;
                                        const compName =
                                          st.compound === "S"
                                            ? "Soft"
                                            : st.compound === "H"
                                              ? "Hard"
                                              : st.compound === "I"
                                                ? "Intermediate"
                                                : st.compound === "W"
                                                  ? "Wet"
                                                  : "Medium";
                                        const pitInfo =
                                          idx === 0
                                            ? "Starting set"
                                            : `Pit stop #${idx} before L${st.startLap}`;
                                        return (
                                          <div
                                            key={`${st.startLap}-${idx}`}
                                            onMouseEnter={(e) =>
                                              setHoveredStint({
                                                x: e.clientX,
                                                y: e.clientY,
                                                code: row.code,
                                                stintNumber: idx + 1,
                                                compoundName: compName,
                                                compoundColor: bg,
                                                startLap: st.startLap,
                                                endLap: st.endLap,
                                                lapCount: st.lapCount,
                                                startLife: st.startLife,
                                                isCurrent: st.isCurrent,
                                                pitInfo,
                                              })
                                            }
                                            onMouseMove={(e) =>
                                              setHoveredStint((prev) =>
                                                prev
                                                  ? { ...prev, x: e.clientX, y: e.clientY }
                                                  : null,
                                              )
                                            }
                                            onMouseLeave={() => setHoveredStint(null)}
                                            className={cn(
                                              "absolute inset-y-[3px] flex items-center justify-end overflow-hidden rounded-[2px] px-1.5 transition-[width,opacity] duration-150 ease-linear hover:opacity-95",
                                              idx > 0 && "border-l-2 border-[#060a14]",
                                            )}
                                            style={{
                                              left: `${Math.min(99, leftPct)}%`,
                                              width: `${Math.min(100 - leftPct, widthPct)}%`,
                                              backgroundColor: bg,
                                              backgroundImage: isStriped
                                                ? "repeating-linear-gradient(-45deg, rgba(0,0,0,0.16) 0px, rgba(0,0,0,0.16) 3px, transparent 3px, transparent 6px)"
                                                : undefined,
                                            }}
                                          >
                                            {showRange && (
                                              <span
                                                className="mr-auto truncate font-mono text-[8px] font-bold leading-none opacity-85 tabular-nums"
                                                style={{ color: fg }}
                                              >
                                                L{st.startLap}–{st.endLap}
                                              </span>
                                            )}
                                            {showCount && (
                                              <span
                                                className="shrink-0 font-mono text-[8.5px] font-black leading-none tabular-nums"
                                                style={{ color: fg }}
                                              >
                                                {st.lapCount}L
                                              </span>
                                            )}
                                          </div>
                                        );
                                      })}
                                    </div>
                                  </td>
                                </>
                              )}
                            </tr>
                          );
                        },
                      )
                    )}
                  </tbody>
                </table>
              </div>

              {/* Inline compact 2-driver gap & last-4-laps comparison bar */}
              {pairCompare && (
                <div className="border-t border-sky-400/25 bg-[#071122] px-3 py-2">
                  <div className="mb-1.5 flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span className="rounded bg-white/10 px-1.5 py-0.5 font-mono text-[10px] font-bold">
                        P{pairCompare.rA.pos} {pairCompare.rA.code}
                      </span>
                      <span className="text-[11px] font-semibold text-white/85">
                        {driverSurname(pairCompare.rA.code)}
                      </span>
                    </div>
                    <div className="text-center">
                      <div className="text-[8px] font-bold uppercase tracking-widest text-white/40">
                        Live Gap
                      </div>
                      <div className="font-mono text-[14px] font-black text-amber-300 tabular-nums">
                        {pairCompare.gapLabel}
                      </div>
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="text-[11px] font-semibold text-white/85">
                        {driverSurname(pairCompare.rB.code)}
                      </span>
                      <span className="rounded bg-white/10 px-1.5 py-0.5 font-mono text-[10px] font-bold">
                        P{pairCompare.rB.pos} {pairCompare.rB.code}
                      </span>
                    </div>
                  </div>
                  <div className="grid grid-cols-4 gap-1.5 text-center font-mono text-[9px] tabular-nums">
                    {pairCompare.cols.map((c) => (
                      <div
                        key={c.lap}
                        className="rounded border border-white/[0.06] bg-black/30 px-1.5 py-1"
                      >
                        <div className="text-[8px] font-bold text-white/40">LAP {c.lap}</div>
                        <div className="text-white/90">{c.a}</div>
                        <div
                          className={cn(
                            "font-bold",
                            c.delta === null
                              ? "text-white/40"
                              : c.delta <= 0
                                ? "text-emerald-400"
                                : "text-red-400",
                          )}
                        >
                          {c.delta === null
                            ? "—"
                            : `${c.delta >= 0 ? "+" : ""}${c.delta.toFixed(3)}`}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </section>

            {/* Compact restored Overtake Analyzer + Race Prediction row */}
            <div className="grid gap-2.5 sm:grid-cols-2">
              <section className="flex h-[240px] flex-col rounded-lg border border-white/[0.08] bg-[#0a101d]">
                <header className="flex items-center justify-between border-b border-white/[0.07] px-3 py-1.5">
                  <div className="flex items-center gap-1.5">
                    <Activity className="h-3.5 w-3.5 text-emerald-400/90" />
                    <h2 className="text-[12px] font-semibold text-white">Overtake Analyzer</h2>
                  </div>
                  <span
                    className={cn(
                      "rounded border px-1.5 py-[1px] font-mono text-[8px] font-bold uppercase tracking-wider",
                      overtakeInfo.source === "LIVE"
                        ? "border-emerald-400/35 bg-emerald-500/15 text-emerald-300"
                        : "border-white/15 bg-white/[0.05] text-white/55",
                    )}
                  >
                    {overtakeInfo.source}
                  </span>
                </header>
                <div className="dark-scroll flex-1 overflow-y-auto px-3 py-2">
                  <OvertakeAnalyzer
                    compact
                    battles={overtakeInfo.battles}
                    gapLabels={overtakeInfo.gapLabels}
                    tyreDeltas={overtakeInfo.tyreDeltas}
                    onSelectBattle={selectBattlePair}
                    emptyMessage="No cars within DRS / battle window at this timestamp"
                  />
                </div>
              </section>

              <section className="flex h-[240px] flex-col rounded-lg border border-white/[0.08] bg-[#0a101d]">
                <header className="flex items-center justify-between border-b border-white/[0.07] px-3 py-1.5">
                  <div className="flex items-center gap-1.5">
                    <TrendingUp className="h-3.5 w-3.5 text-sky-400/90" />
                    <h2 className="text-[12px] font-semibold text-white">Race Prediction</h2>
                  </div>
                  <div className="flex rounded border border-white/10 bg-black/30 p-0.5 text-[9px]">
                    <button
                      type="button"
                      onClick={() => setPredMode("live")}
                      className={cn(
                        "rounded px-1.5 py-0.5 font-semibold transition-colors",
                        predMode === "live" ? "bg-white/15 text-white" : "text-white/45",
                      )}
                    >
                      Live
                    </button>
                    <button
                      type="button"
                      onClick={() => setPredMode("prior")}
                      className={cn(
                        "rounded px-1.5 py-0.5 font-semibold transition-colors",
                        predMode === "prior" ? "bg-white/15 text-white" : "text-white/45",
                      )}
                    >
                      Prior
                    </button>
                  </div>
                </header>
                <div className="dark-scroll flex-1 overflow-y-auto px-3 py-2">
                  <PredictionCard
                    compact
                    predictions={predictionInfo.top5}
                    podium={predictionInfo.podium}
                    safetyCarProbability={predictionInfo.scProb}
                    onSelectDriver={toggleSelectDriver}
                  />
                </div>
              </section>
            </div>
          </div>

          {/* RIGHT: Dense bounded feature cards */}
          <div className="flex min-w-0 flex-col gap-2.5">
            {/* Track Map Card — primary right-column centerpiece */}
            <section className="flex h-[320px] flex-col overflow-hidden rounded-lg border border-white/[0.08] bg-[#0a101d] sm:h-[360px] lg:h-[380px]">
              <header className="flex items-center justify-between border-b border-white/[0.07] px-3 py-1.5">
                <div className="flex items-center gap-1.5">
                  {circuitFlag && (
                    <img
                      src={circuitFlag}
                      alt={circuit.country}
                      className="h-3 w-4 rounded-[2px] object-cover ring-1 ring-white/15"
                    />
                  )}
                  <span className="text-[12px] font-semibold text-white">Track Map</span>
                </div>
                <span className="font-mono text-[9px] text-white/45 tabular-nums">
                  {positionsBundle?.available
                    ? `${positionsBundle.driverCount} cars · ${positionsBundle.sampleRateHz.toFixed(1)}Hz`
                    : circuit.name}
                </span>
              </header>
              <div className="min-h-0 flex-1">
                <LiveTrackVectorMap
                  outline={replayBundle?.trackOutline ?? roundMeta.trackOutline ?? null}
                  circuitName={circuit.name}
                  markers={trackMarkers}
                  flagColor={flagColorHex(derived?.trackStatus?.status)}
                  isLoadingPositions={positionsLoading && !positionsBundle}
                  onSelectDriver={toggleSelectDriver}
                  followCode={selectedDrivers[0] ?? null}
                />
              </div>
            </section>

            {/* Live Championship + Telemetry side by side */}
            <div className="grid gap-2.5 sm:grid-cols-2">
              <section className="flex h-[236px] flex-col rounded-lg border border-white/[0.08] bg-[#0a101d]">
                <header className="flex items-center justify-between border-b border-white/[0.07] px-3 py-1.5">
                  <div className="flex items-center gap-1.5">
                    <Trophy className="h-3.5 w-3.5 text-white/70" />
                    <h2 className="text-[12px] font-semibold text-white">Championship</h2>
                  </div>
                  <div className="flex rounded border border-white/10 bg-black/30 p-0.5 text-[9px]">
                    <button
                      type="button"
                      onClick={() => setChampTab("drivers")}
                      className={cn(
                        "rounded px-1.5 py-0.5 font-semibold",
                        champTab === "drivers" ? "bg-white/15 text-white" : "text-white/45",
                      )}
                    >
                      Drivers
                    </button>
                    <button
                      type="button"
                      onClick={() => setChampTab("teams")}
                      className={cn(
                        "rounded px-1.5 py-0.5 font-semibold",
                        champTab === "teams" ? "bg-white/15 text-white" : "text-white/45",
                      )}
                    >
                      Teams
                    </button>
                  </div>
                </header>
                <div className="dark-scroll flex-1 overflow-y-auto px-2 py-1">
                  {champTab === "drivers"
                    ? liveStandings.drivers.slice(0, 8).map((d, i) => {
                        const drvInfo = resolveDriverSafe(d.code);
                        const team = getTeam(drvInfo.teamId);
                        const logo = getTeamLogo(drvInfo.teamId);
                        return (
                          <div
                            key={d.code}
                            className="flex items-center justify-between border-b border-white/[0.04] py-1 text-[10px] last:border-0"
                          >
                            <div className="flex min-w-0 items-center gap-1.5">
                              <span className="w-3.5 shrink-0 font-mono text-white/45">
                                {i + 1}
                              </span>
                              {logo ? (
                                <img
                                  src={logo}
                                  alt={team.name}
                                  className="h-3.5 w-3.5 shrink-0 rounded-sm object-contain opacity-90"
                                />
                              ) : (
                                <span
                                  className="h-2.5 w-0.5 shrink-0 rounded-full"
                                  style={{ backgroundColor: team.color }}
                                />
                              )}
                              <span className="truncate font-semibold text-white/90">
                                {driverSurname(d.code)}
                              </span>
                            </div>
                            <div className="flex shrink-0 items-center gap-1.5 font-mono tabular-nums">
                              {d.liveGain > 0 && (
                                <span className="rounded bg-emerald-500/15 px-1 text-[8px] font-bold text-emerald-400">
                                  +{d.liveGain}
                                </span>
                              )}
                              <span className="w-7 text-right font-bold text-white">
                                {d.points}
                              </span>
                            </div>
                          </div>
                        );
                      })
                    : liveStandings.teams.slice(0, 8).map((t, i) => {
                        const team = getTeam(t.teamId);
                        const logo = getTeamLogo(t.teamId);
                        return (
                          <div
                            key={t.teamId}
                            className="flex items-center justify-between border-b border-white/[0.04] py-1 text-[10px] last:border-0"
                          >
                            <div className="flex min-w-0 items-center gap-1.5">
                              <span className="w-3.5 shrink-0 font-mono text-white/45">
                                {i + 1}
                              </span>
                              {logo ? (
                                <img
                                  src={logo}
                                  alt={team.name}
                                  className="h-3.5 w-3.5 shrink-0 rounded-sm object-contain opacity-90"
                                />
                              ) : (
                                <span
                                  className="h-2.5 w-0.5 shrink-0 rounded-full"
                                  style={{ backgroundColor: team.color }}
                                />
                              )}
                              <span className="truncate font-semibold text-white/90">
                                {team.name}
                              </span>
                            </div>
                            <div className="flex shrink-0 items-center gap-1.5 font-mono tabular-nums">
                              {t.liveGain > 0 && (
                                <span className="rounded bg-emerald-500/15 px-1 text-[8px] font-bold text-emerald-400">
                                  +{t.liveGain}
                                </span>
                              )}
                              <span className="w-7 text-right font-bold text-white">
                                {t.points}
                              </span>
                            </div>
                          </div>
                        );
                      })}
                </div>
              </section>

              <LiveTelemetryCard
                selectedDrivers={selectedDrivers}
                onRemoveDriver={(code) =>
                  setSelectedDrivers((prev) => prev.filter((c) => c !== code))
                }
                telemetryByDriver={liveTelemetryMap}
                isReplayActive={viewMode === "replay"}
                isLoading={telemetryLoading}
                sampleRateHz={activeSampleRateHz}
              />
            </div>

            {/* Team Radio + Pit Stops compact row */}
            <div className="grid gap-2.5 sm:grid-cols-2">
              {/* Team Radio: avatar/portrait + surname + timestamp + circular play button ONLY */}
              <section className="flex h-[200px] flex-col rounded-lg border border-white/[0.08] bg-[#0a101d]/95">
                <header className="flex items-center gap-1.5 border-b border-white/[0.07] px-3 py-1.5">
                  <Radio className="h-3.5 w-3.5 text-white/70" />
                  <h2 className="text-[12px] font-semibold text-white">Team Radio</h2>
                </header>
                <div className="dark-scroll flex-1 overflow-y-auto px-2 py-1">
                  {(derived?.visibleTeamRadio ?? []).length === 0 ? (
                    <div className="grid h-full place-items-center text-[10px] text-white/40">
                      No radio messages yet
                    </div>
                  ) : (
                    (derived?.visibleTeamRadio ?? []).map((clip) => {
                      const portrait = getDriverImage(clip.code as DriverCode);
                      const team = getTeam(resolveDriverSafe(clip.code).teamId);
                      const active = playingRadioId === clip.id;
                      return (
                        <div
                          key={clip.id}
                          className="flex items-center justify-between gap-2 border-b border-white/[0.04] py-1.5 last:border-0"
                        >
                          <div className="flex min-w-0 items-center gap-2">
                            {portrait ? (
                              <img
                                src={portrait}
                                alt={driverSurname(clip.code)}
                                className="h-6 w-6 rounded-full object-cover ring-1"
                                style={{ borderColor: team.color }}
                              />
                            ) : (
                              <span
                                className="grid h-6 w-6 shrink-0 place-items-center rounded-full text-[8px] font-bold text-white"
                                style={{ backgroundColor: team.color }}
                              >
                                {clip.code}
                              </span>
                            )}
                            <div className="min-w-0 leading-tight">
                              <div className="truncate text-[11px] font-semibold text-white">
                                {driverSurname(clip.code)}
                              </div>
                              <div className="font-mono text-[9px] text-white/45 tabular-nums">
                                {clip.timeLabel}
                              </div>
                            </div>
                          </div>
                          <button
                            type="button"
                            onClick={() => playRadioClip(clip)}
                            className={cn(
                              "grid h-6 w-6 shrink-0 place-items-center rounded-full border transition-colors",
                              active
                                ? "border-emerald-400 bg-emerald-500/20 text-emerald-300"
                                : "border-white/15 bg-white/[0.06] text-white/80 hover:bg-white/15",
                            )}
                            aria-label={active ? "Pause radio" : "Play radio"}
                          >
                            {active ? (
                              <Volume2 className="h-3 w-3" />
                            ) : (
                              <Play className="h-3 w-3 translate-x-[0.5px]" />
                            )}
                          </button>
                        </div>
                      );
                    })
                  )}
                </div>
              </section>

              {/* Pit Stops: Driver | Lap | # | Stop (stationary) | Pit lane (pin → pout) */}
              <section className="flex h-[200px] flex-col rounded-lg border border-white/[0.08] bg-[#0a101d]">
                <header className="flex items-center gap-1.5 border-b border-white/[0.07] px-3 py-1.5">
                  <Timer className="h-3.5 w-3.5 text-white/70" />
                  <h2 className="text-[12px] font-semibold text-white">Pit Stops</h2>
                </header>
                <div className="dark-scroll flex-1 overflow-y-auto px-2 py-1">
                  <div className="grid grid-cols-[minmax(0,1fr)_24px_24px_34px_minmax(0,1.2fr)] gap-1 border-b border-white/[0.06] pb-1 text-[8px] font-bold uppercase tracking-wider text-white/40">
                    <span>Driver</span>
                    <span className="text-center">Lap</span>
                    <span className="text-center">#</span>
                    <span
                      className="text-center"
                      title="Genuine stationary pit-box service duration (OpenF1)"
                    >
                      Stop
                    </span>
                    <span className="text-right" title="Pit entry to pit exit elapsed transit">
                      Pit lane
                    </span>
                  </div>
                  {(derived?.visiblePitStops ?? []).length === 0 ? (
                    <div className="grid h-[120px] place-items-center text-[10px] text-white/40">
                      No pit stops yet
                    </div>
                  ) : (
                    (derived?.visiblePitStops ?? []).map((ps) => {
                      const team = getTeam(resolveDriverSafe(ps.code).teamId);
                      const logo = getTeamLogo(resolveDriverSafe(ps.code).teamId);
                      const pct = ps.pitLaneSec
                        ? Math.min(100, (ps.pitLaneSec / maxPitLaneSec) * 100)
                        : 0;
                      return (
                        <div
                          key={ps.id}
                          className="grid grid-cols-[minmax(0,1fr)_24px_24px_34px_minmax(0,1.2fr)] items-center gap-1 border-b border-white/[0.04] py-1.5 text-[10px] last:border-0"
                        >
                          <div className="flex min-w-0 items-center gap-1.5">
                            {logo ? (
                              <img
                                src={logo}
                                alt={team.name}
                                className="h-3.5 w-3.5 rounded-sm object-contain"
                              />
                            ) : (
                              <span
                                className="h-2 w-2 rounded-full"
                                style={{ backgroundColor: team.color }}
                              />
                            )}
                            <span className="font-mono font-bold text-white">{ps.code}</span>
                          </div>
                          <span className="text-center font-mono text-white/75 tabular-nums">
                            {ps.lap}
                          </span>
                          <span className="text-center font-mono text-white/55 tabular-nums">
                            #{ps.stopNumber}
                          </span>
                          <span
                            className={cn(
                              "text-center font-mono text-[9.5px] font-bold tabular-nums",
                              ps.stopSec != null
                                ? ps.stopSec <= 2.6
                                  ? "text-emerald-400"
                                  : ps.stopSec <= 3.5
                                    ? "text-amber-300"
                                    : "text-white/85"
                                : "text-white/35",
                            )}
                            title={
                              ps.stopSec != null
                                ? `Stationary pit-box service: ${ps.stopSec.toFixed(3)}s`
                                : "Stationary stop duration unavailable for this stop"
                            }
                          >
                            {ps.stopSec != null ? `${ps.stopSec.toFixed(1)}s` : "—"}
                          </span>
                          <div className="space-y-0.5 text-right">
                            <div className="font-mono text-[9px] font-semibold text-white/85 tabular-nums">
                              {ps.pitLaneSec !== null ? `${ps.pitLaneSec.toFixed(3)}s` : "—"}
                            </div>
                            <div className="h-1 w-full overflow-hidden rounded-full bg-white/[0.08]">
                              <div
                                className="h-full rounded-full bg-slate-400"
                                style={{ width: `${pct}%` }}
                              />
                            </div>
                          </div>
                        </div>
                      );
                    })
                  )}
                </div>
              </section>
            </div>

            {/* Race Control (full synced dataset with reference category filters) */}
            <section className="flex h-[220px] flex-col rounded-lg border border-white/[0.08] bg-[#0a101d]/95">
              <header className="flex flex-wrap items-center justify-between gap-1.5 border-b border-white/[0.07] px-3 py-1.5">
                <div className="flex items-center gap-1.5">
                  <Flag className="h-3.5 w-3.5 text-white/70" />
                  <h2 className="text-[12px] font-semibold text-white">Race Control</h2>
                </div>
                <div className="flex flex-wrap items-center gap-1">
                  {RC_CATEGORIES.map((cat) => (
                    <button
                      key={cat}
                      type="button"
                      onClick={() => setRcFilter(cat)}
                      className={cn(
                        "rounded px-1.5 py-0.5 text-[9px] font-semibold transition-colors",
                        rcFilter === cat
                          ? "bg-white/15 text-white"
                          : "text-white/45 hover:bg-white/[0.06] hover:text-white/80",
                      )}
                    >
                      {cat}
                    </button>
                  ))}
                </div>
              </header>
              <div className="dark-scroll flex-1 overflow-y-auto px-3 py-1.5">
                {filteredRaceControl.length === 0 ? (
                  <div className="grid h-full place-items-center text-[10px] text-white/40">
                    No matching messages at {formatReplayClock(effectiveTimeMs)}
                  </div>
                ) : (
                  filteredRaceControl.map((msg) => (
                    <div
                      key={msg.id}
                      className="flex items-start gap-2 border-b border-white/[0.04] py-1.5 text-[10px] last:border-0"
                    >
                      <span className="shrink-0 font-mono text-[9px] text-white/40 tabular-nums">
                        {msg.timeLabel}
                      </span>
                      <span
                        className={cn(
                          "mt-0.5 h-1.5 w-1.5 shrink-0 rounded-full",
                          msg.tone === "warning"
                            ? "bg-amber-400"
                            : msg.tone === "positive"
                              ? "bg-emerald-400"
                              : "bg-sky-400",
                        )}
                      />
                      <span className="leading-snug text-white/85">{msg.message}</span>
                    </div>
                  ))
                )}
              </div>
            </section>

            {/* Measured Speed Trap Rankings (OpenF1 /v1/laps st_speed — distinct from telemetry peak) */}
            <section className="flex h-[184px] flex-col rounded-lg border border-white/[0.08] bg-[#0a101d]/95">
              <header className="flex items-center justify-between border-b border-white/[0.07] px-3 py-1.5">
                <div className="flex items-center gap-1.5">
                  <Activity className="h-3.5 w-3.5 text-sky-400" />
                  <h2 className="text-[12px] font-semibold text-white">Speed Trap</h2>
                </div>
                <span className="font-mono text-[9px] text-white/40">Measured ST · km/h</span>
              </header>
              <div className="dark-scroll flex-1 overflow-y-auto px-3 py-1">
                {speedTrapRankings.length === 0 ? (
                  <div className="grid h-full place-items-center text-[10px] text-white/40">
                    No measured speed-trap readings yet
                  </div>
                ) : (
                  <div className="grid grid-cols-1 gap-x-4 sm:grid-cols-2">
                    {speedTrapRankings.map((item, idx) => {
                      const drv = resolveDriverSafe(item.code);
                      const logo = getTeamLogo(drv.teamId);
                      return (
                        <div
                          key={item.code}
                          className="flex items-center justify-between border-b border-white/[0.04] py-1 text-[10px] last:border-0"
                        >
                          <div className="flex min-w-0 items-center gap-1.5">
                            <span className="w-3.5 shrink-0 font-mono text-white/40">
                              {idx + 1}
                            </span>
                            {logo && (
                              <img
                                src={logo}
                                alt=""
                                className="h-3.5 w-3.5 shrink-0 object-contain"
                              />
                            )}
                            <span className="font-mono font-bold text-white">{item.code}</span>
                            <span className="font-mono text-[9px] text-white/35">L{item.lap}</span>
                          </div>
                          <div className="flex shrink-0 items-center gap-2 font-mono tabular-nums">
                            <span
                              className={cn(
                                "font-bold",
                                idx === 0 ? "text-purple-400" : "text-sky-300",
                              )}
                            >
                              {item.st}
                            </span>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </section>
          </div>
        </div>
      </div>

      {hoveredStint && (
        <div
          className="pointer-events-none fixed z-50 min-w-[190px] rounded-lg border border-white/[0.14] bg-[#070d19]/92 px-3 py-2 text-[11px] text-[#f8fafc] shadow-[0_12px_28px_rgba(0,0,0,0.45)] backdrop-blur-md"
          style={{
            left: Math.min(
              hoveredStint.x + 14,
              (typeof window !== "undefined" ? window.innerWidth : 1200) - 210,
            ),
            top: Math.max(12, hoveredStint.y - 84),
          }}
        >
          <div className="mb-1 flex items-center justify-between gap-3 border-b border-white/[0.08] pb-1">
            <span className="font-mono font-bold text-[#f8fafc]">
              {hoveredStint.code} · Stint {hoveredStint.stintNumber}
            </span>
            {hoveredStint.isCurrent && (
              <span className="rounded bg-white/10 px-1 py-0.5 font-mono text-[8px] font-bold uppercase text-white/80">
                Active
              </span>
            )}
          </div>
          <div className="space-y-0.5 font-mono text-[10px] text-[#cbd5e1]">
            <div className="flex items-center justify-between gap-4">
              <span className="flex items-center gap-1.5">
                <span
                  className="inline-block h-2 w-2 rounded-full"
                  style={{ backgroundColor: hoveredStint.compoundColor }}
                />
                {hoveredStint.compoundName}
              </span>
              <span className="font-bold text-[#f8fafc]">
                L{hoveredStint.startLap}–L{hoveredStint.endLap}
              </span>
            </div>
            <div className="flex items-center justify-between gap-4">
              <span className="text-white/50">Length</span>
              <span className="font-bold text-[#f8fafc]">{hoveredStint.lapCount} laps</span>
            </div>
            <div className="flex items-center justify-between gap-4">
              <span className="text-white/50">Transition</span>
              <span className="text-[#f8fafc]">{hoveredStint.pitInfo}</span>
            </div>
            {hoveredStint.startLife > 1 && (
              <div className="flex items-center justify-between gap-4">
                <span className="text-white/50">Set age</span>
                <span className="text-[#f8fafc]">Started {hoveredStint.startLife}L used</span>
              </div>
            )}
          </div>
        </div>
      )}

      <ReplayTransportBar />
    </div>
  );
}
