import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Activity, ArrowLeftRight, Check, Download, Gauge, Thermometer, Wind } from "lucide-react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Line,
  LineChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { Panel } from "@/components/f1";
import { ReplayTransportBar } from "@/components/f1/ReplayTransportBar";
import {
  TyreCompound,
  fetch2026Round,
  getCircuit,
  getRound2026,
  getTeam,
  getTyre,
  resolveDriverSafe,
  type DriverCode,
} from "@/lib/data";
import { getCountryFlag, getDriverImage, getTeamLogo } from "@/lib/assets";
import { F1_COLORS, withAlpha } from "@/lib/design-system";
import { useAppState, type UnitSystem } from "@/lib/app-state";
import { useReplay } from "@/lib/replay-provider";
import {
  computeRotatedBounds,
  findIndexLE,
  mapRawXYWithRotatedBounds,
  samplePositionAt,
  sampleTelemetryAt,
  type DerivedLeaderboardRow,
  type ReplayDriverTelemetry,
} from "@/lib/replay-clock";

export const Route = createFileRoute("/telemetry")({
  head: () => ({
    meta: [
      { title: "Telemetry — Grid Pulse 2026" },
      {
        name: "description",
        content:
          "Synchronized 2026 Formula 1 full-race replay telemetry: timestamp-aligned Driver A/B comparison across speed, throttle, brake, gear, RPM, DRS, GPS XY position, sectors, and weather.",
      },
    ],
  }),
  component: Telemetry,
});

type ChannelKey = "speed" | "throttle" | "brake" | "gear" | "rpm" | "abMax";

interface ChannelConfig {
  key: ChannelKey;
  short: string;
  label: string;
  color: string;
}

const CHANNEL_CONFIGS: readonly ChannelConfig[] = [
  { key: "speed", short: "SPD", label: "Speed", color: F1_COLORS.telemetry },
  { key: "throttle", short: "THR", label: "Throttle", color: F1_COLORS.throttle },
  { key: "brake", short: "BRK", label: "Brake", color: F1_COLORS.brake },
  { key: "gear", short: "GER", label: "Gear", color: F1_COLORS.warning },
  { key: "rpm", short: "RPM", label: "RPM", color: "#c084fc" },
  { key: "abMax", short: "MAX", label: "A/B Max Speed Envelope", color: F1_COLORS.fastest },
];

const WINDOW_OPTIONS = [
  { label: "60s", ms: 60_000 },
  { label: "90s", ms: 90_000 },
] as const;

const MAX_CHART_POINTS = 320;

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

const DARK_GLASS_LABEL_STYLE: React.CSSProperties = {
  color: "#cbd5e1",
  fontWeight: 700,
  marginBottom: 4,
};

const DARK_GLASS_ITEM_STYLE: React.CSSProperties = {
  color: "#f8fafc",
  padding: "1px 0",
};

function parseTyreCompound(code: string): TyreCompound {
  switch ((code || "").toUpperCase()) {
    case "S":
    case "SOFT":
      return TyreCompound.Soft;
    case "H":
    case "HARD":
      return TyreCompound.Hard;
    case "I":
    case "INTERMEDIATE":
      return TyreCompound.Intermediate;
    case "W":
    case "WET":
      return TyreCompound.Wet;
    default:
      return TyreCompound.Medium;
  }
}

function convertSpeed(kmh: number, units: UnitSystem): number {
  return units === "imperial" ? Math.round(kmh * 0.621371) : Math.round(kmh);
}

function speedUnitLabel(units: UnitSystem): string {
  return units === "imperial" ? "mph" : "km/h";
}

function convertTemp(celsius: number, units: UnitSystem): number {
  return units === "imperial" ? Math.round((celsius * 9) / 5 + 32) : Math.round(celsius * 10) / 10;
}

function tempUnitLabel(units: UnitSystem): string {
  return units === "imperial" ? "°F" : "°C";
}

function normalizeBrakePct(rawBrake: number): number {
  if (!Number.isFinite(rawBrake) || rawBrake <= 0) return 0;
  // TracingInsights/2026 encodes brake either as boolean 0/1 or percentage 0..100
  return rawBrake <= 1 ? 100 : Math.min(100, Math.round(rawBrake));
}

function speedToHeatColor(speedKmh: number, minSpeed: number, maxSpeed: number): string {
  const span = Math.max(1, maxSpeed - minSpeed);
  const t = Math.max(0, Math.min(1, (speedKmh - minSpeed) / span));
  if (t < 0.5) {
    const k = t * 2;
    const r = Math.round(59 + k * (250 - 59));
    const g = Math.round(130 + k * (204 - 130));
    const b = Math.round(246 + k * (21 - 246));
    return `rgb(${r}, ${g}, ${b})`;
  }
  const k = (t - 0.5) * 2;
  const r = Math.round(250 + k * (239 - 250));
  const g = Math.round(204 + k * (68 - 204));
  const b = Math.round(21 + k * (68 - 21));
  return `rgb(${r}, ${g}, ${b})`;
}

interface AlignedTracePoint {
  tMs: number;
  relSec: number;
  timeLabel: string;
  primarySpeed: number;
  compareSpeed: number;
  abMaxSpeed: number;
  speedDelta: number;
  primaryThrottle: number;
  compareThrottle: number;
  primaryBrake: number;
  compareBrake: number;
  primaryGear: number;
  compareGear: number;
  primaryRpm: number;
  compareRpm: number;
  primaryDrs: number;
  compareDrs: number;
  primaryX: number;
  primaryY: number;
  primarySpeedRaw: number;
}

function buildAlignedWindowTrace(
  streamA: ReplayDriverTelemetry | undefined,
  streamB: ReplayDriverTelemetry | undefined,
  effectiveTimeMs: number,
  windowMs: number,
  units: UnitSystem,
  formatClock: (ms: number) => string,
): AlignedTracePoint[] {
  const primaryAvailable = streamA && streamA.available && streamA.t.length > 0;
  const compareAvailable = streamB && streamB.available && streamB.t.length > 0;
  if (!primaryAvailable && !compareAvailable) return [];

  const anchor = primaryAvailable ? streamA : streamB!;
  const endIdx = findIndexLE(anchor.t, effectiveTimeMs, Math.max(0, anchor.t.length - 1));
  if (endIdx < 0) return [];

  const windowStartMs = Math.max(0, effectiveTimeMs - windowMs);
  let startIdx = findIndexLE(anchor.t, windowStartMs, 0);
  if (startIdx < 0) startIdx = 0;
  if (anchor.t[startIdx] < windowStartMs && startIdx < endIdx) {
    startIdx += 1;
  }

  // Strictly enforce t <= effectiveTimeMs (zero future-state leakage)
  if (anchor.t[startIdx] > effectiveTimeMs) return [];

  const totalCount = endIdx - startIdx + 1;
  const step = totalCount > MAX_CHART_POINTS ? Math.ceil(totalCount / MAX_CHART_POINTS) : 1;

  const indices: number[] = [];
  for (let i = startIdx; i <= endIdx; i += step) {
    if (anchor.t[i] <= effectiveTimeMs) indices.push(i);
  }
  if (
    indices.length > 0 &&
    indices[indices.length - 1] !== endIdx &&
    anchor.t[endIdx] <= effectiveTimeMs
  ) {
    indices.push(endIdx);
  }

  const points: AlignedTracePoint[] = [];
  let cursorA = 0;
  let cursorB = 0;

  for (const idx of indices) {
    const tMs = anchor.t[idx];
    const iA = primaryAvailable ? findIndexLE(streamA.t, tMs, cursorA) : -1;
    const iB = compareAvailable ? findIndexLE(streamB.t, tMs, cursorB) : -1;
    if (iA >= 0) cursorA = iA;
    if (iB >= 0) cursorB = iB;

    const pRawSpd = iA >= 0 ? (streamA!.s[iA] ?? 0) : 0;
    const cRawSpd = iB >= 0 ? (streamB!.s[iB] ?? 0) : 0;
    const pSpd = convertSpeed(pRawSpd, units);
    const cSpd = convertSpeed(cRawSpd, units);

    points.push({
      tMs,
      relSec: Math.round((tMs - effectiveTimeMs) / 100) / 10,
      timeLabel: formatClock(tMs),
      primarySpeed: pSpd,
      compareSpeed: cSpd,
      abMaxSpeed: Math.max(pSpd, cSpd),
      speedDelta: pSpd - cSpd,
      primaryThrottle: iA >= 0 ? Math.round(streamA!.th[iA] ?? 0) : 0,
      compareThrottle: iB >= 0 ? Math.round(streamB!.th[iB] ?? 0) : 0,
      primaryBrake: iA >= 0 ? normalizeBrakePct(streamA!.br[iA] ?? 0) : 0,
      compareBrake: iB >= 0 ? normalizeBrakePct(streamB!.br[iB] ?? 0) : 0,
      primaryGear: iA >= 0 ? (streamA!.g[iA] ?? 0) : 0,
      compareGear: iB >= 0 ? (streamB!.g[iB] ?? 0) : 0,
      primaryRpm: iA >= 0 ? Math.round(streamA!.r[iA] ?? 0) : 0,
      compareRpm: iB >= 0 ? Math.round(streamB!.r[iB] ?? 0) : 0,
      primaryDrs: iA >= 0 && (streamA!.drs[iA] ?? 0) > 0 ? 100 : 0,
      compareDrs: iB >= 0 && (streamB!.drs[iB] ?? 0) > 0 ? 100 : 0,
      primaryX: iA >= 0 ? (streamA!.x[iA] ?? 0) : 0,
      primaryY: iA >= 0 ? (streamA!.y[iA] ?? 0) : 0,
      primarySpeedRaw: pRawSpd,
    });
  }

  return points;
}

function triggerFileDownload(filename: string, content: string, mimeType: string): void {
  if (typeof window === "undefined" || typeof document === "undefined") return;
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  URL.revokeObjectURL(url);
}

function Telemetry() {
  const {
    selectedRound,
    sessionType,
    selectedDriver,
    setSelectedDriver,
    compareDriver,
    setCompareDriver,
    units,
    chartGrid,
    animationsEnabled,
  } = useAppState();

  const {
    roundNum,
    replayBundle,
    positionsBundle,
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
    seekToLap,
    registerTelemetryDrivers,
    formatReplayClock,
  } = useReplay();

  const [selectionMode, setSelectionMode] = useState<"primary" | "compare">("primary");
  const [windowMs, setWindowMs] = useState<number>(60_000);
  const [exportFormat, setExportFormat] = useState<"csv" | "json">("csv");
  const [channels, setChannels] = useState<Record<ChannelKey, boolean>>({
    speed: true,
    throttle: true,
    brake: true,
    gear: true,
    rpm: true,
    abMax: false,
  });

  const { data: roundData } = useQuery({
    queryKey: ["round-2026", selectedRound, sessionType],
    queryFn: () => fetch2026Round(selectedRound, sessionType),
    initialData: () => getRound2026(selectedRound),
    staleTime: 60_000,
  });

  // Ensure A !== B even if hydrated state had identical codes
  const primaryCode: DriverCode = useMemo(() => {
    const match = roundData.classification.find((r) => r.code === selectedDriver);
    return (match ?? roundData.classification[0]).code;
  }, [roundData.classification, selectedDriver]);

  const compareCode: DriverCode = useMemo(() => {
    if (compareDriver !== primaryCode) {
      const match = roundData.classification.find((r) => r.code === compareDriver);
      if (match) return match.code;
    }
    const fallback = roundData.classification.find((r) => r.code !== primaryCode);
    return (fallback ?? roundData.classification[1] ?? roundData.classification[0]).code;
  }, [roundData.classification, compareDriver, primaryCode]);

  const primaryRow = useMemo(
    () =>
      roundData.classification.find((row) => row.code === primaryCode) ??
      roundData.classification[0],
    [roundData.classification, primaryCode],
  );
  const compareRow = useMemo(
    () =>
      roundData.classification.find((row) => row.code === compareCode) ??
      roundData.classification[1] ??
      roundData.classification[0],
    [roundData.classification, compareCode],
  );

  // Register active Driver A & Driver B with the shared ReplayProvider
  useEffect(() => {
    registerTelemetryDrivers("telemetry", [primaryCode, compareCode]);
    return () => {
      registerTelemetryDrivers("telemetry", []);
    };
  }, [primaryCode, compareCode, registerTelemetryDrivers]);

  const primary = resolveDriverSafe(primaryCode);
  const compare = resolveDriverSafe(compareCode);
  const primaryTeam = getTeam(primaryRow.teamId);
  const compareTeam = getTeam(compareRow.teamId);
  const primaryLogo = getTeamLogo(primaryRow.teamId);
  const compareLogo = getTeamLogo(compareRow.teamId);
  const primaryPortrait = getDriverImage(primary.code);
  const comparePortrait = getDriverImage(compare.code);

  const primaryColor = F1_COLORS.telemetry; // #00d5ff
  const compareColor = F1_COLORS.rival; // #ff8000

  const circuit = getCircuit(roundData.circuitId);
  const circuitFlag = getCountryFlag(roundData.circuitId);

  // Derived leaderboard rows strictly at ~1Hz displayDerived (smooth clock powers chart/track)
  const derivedByCode = useMemo(() => {
    const map = new Map<string, DerivedLeaderboardRow>();
    const src = displayDerived ?? derived;
    if (src) {
      for (const r of src.rows) map.set(r.code, r);
    }
    return map;
  }, [displayDerived, derived]);

  const primaryLiveRow = derivedByCode.get(primary.code);
  const compareLiveRow = derivedByCode.get(compare.code);

  // Measured speed traps (OpenF1 /v1/laps) gated strictly by trap/lap completion timestamps (zero future leakage)
  const measuredTrapsA = useMemo(() => {
    const laps = replayBundle?.drivers.find((d) => d.code === primary.code)?.laps;
    if (!laps || laps.length === 0) return null;
    const lastCompleted = laps.filter((l) => l.endMs <= displayTimeMs).at(-1) ?? null;
    const active = laps.find((l) => l.startMs <= displayTimeMs && displayTimeMs < l.endMs);
    const i1 =
      active && active.s1Ms !== null && active.s1Ms <= displayTimeMs
        ? (active.i1Spd ?? null)
        : (lastCompleted?.i1Spd ?? null);
    const i2 =
      active && active.s2Ms !== null && active.s2Ms <= displayTimeMs
        ? (active.i2Spd ?? null)
        : (lastCompleted?.i2Spd ?? null);
    const st = lastCompleted?.stSpd ?? null;
    return st !== null || i1 !== null || i2 !== null
      ? { lap: lastCompleted?.lap ?? active?.lap ?? 1, st, i1, i2 }
      : null;
  }, [replayBundle, primary.code, displayTimeMs]);

  const measuredTrapsB = useMemo(() => {
    const laps = replayBundle?.drivers.find((d) => d.code === compare.code)?.laps;
    if (!laps || laps.length === 0) return null;
    const lastCompleted = laps.filter((l) => l.endMs <= displayTimeMs).at(-1) ?? null;
    const active = laps.find((l) => l.startMs <= displayTimeMs && displayTimeMs < l.endMs);
    const i1 =
      active && active.s1Ms !== null && active.s1Ms <= displayTimeMs
        ? (active.i1Spd ?? null)
        : (lastCompleted?.i1Spd ?? null);
    const i2 =
      active && active.s2Ms !== null && active.s2Ms <= displayTimeMs
        ? (active.i2Spd ?? null)
        : (lastCompleted?.i2Spd ?? null);
    const st = lastCompleted?.stSpd ?? null;
    return st !== null || i1 !== null || i2 !== null
      ? { lap: lastCompleted?.lap ?? active?.lap ?? 1, st, i1, i2 }
      : null;
  }, [replayBundle, compare.code, displayTimeMs]);

  // Available laps for Driver A (for seek-only lap selector)
  const availableLaps = useMemo(() => {
    const drvTimeline = replayBundle?.drivers.find((d) => d.code === primary.code);
    if (drvTimeline && drvTimeline.laps.length > 0) {
      return drvTimeline.laps.map((l) => l.lap);
    }
    const maxL = Math.max(1, totalLaps || roundData.totalLaps || 1);
    return Array.from({ length: maxL }, (_, i) => i + 1);
  }, [replayBundle, primary.code, totalLaps, roundData.totalLaps]);

  // Real ~7.58 Hz replay telemetry streams for A & B
  const streamA = telemetryBundle?.drivers?.[primary.code];
  const streamB = telemetryBundle?.drivers?.[compare.code];

  const hasStreamA = Boolean(streamA?.available && streamA.t.length > 0);
  const hasStreamB = Boolean(streamB?.available && streamB.t.length > 0);

  // Exact-timestamp instantaneous readings at T = effectiveTimeMs (smooth track/chart)
  const nowA = useMemo(
    () => sampleTelemetryAt(streamA, effectiveTimeMs, telCursorRef.current),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [streamA, effectiveTimeMs],
  );
  const nowB = useMemo(
    () => sampleTelemetryAt(streamB, effectiveTimeMs, telCursorRef.current),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [streamB, effectiveTimeMs],
  );
  // Readable ~1Hz sampled readings for fast-changing numeric cards
  const displayNowA = useMemo(
    () => sampleTelemetryAt(streamA, displayTimeMs),
    [streamA, displayTimeMs],
  );
  const displayNowB = useMemo(
    () => sampleTelemetryAt(streamB, displayTimeMs),
    [streamB, displayTimeMs],
  );

  // Rolling window ending strictly at T = effectiveTimeMs, aligned A/B by timestamp
  const alignedTrace = useMemo(
    () =>
      buildAlignedWindowTrace(
        streamA,
        streamB,
        effectiveTimeMs,
        windowMs,
        units,
        formatReplayClock,
      ),
    [streamA, streamB, effectiveTimeMs, windowMs, units, formatReplayClock],
  );

  const windowStats = useMemo(() => {
    const calc = (
      arr: AlignedTracePoint[],
      spdKey: "primarySpeed" | "compareSpeed",
      thrKey: "primaryThrottle" | "compareThrottle",
      brkKey: "primaryBrake" | "compareBrake",
      rpmKey: "primaryRpm" | "compareRpm",
      drsKey: "primaryDrs" | "compareDrs",
      available: boolean,
    ) => {
      if (!available || arr.length === 0) {
        return {
          top: null as number | null,
          avg: null as number | null,
          min: null as number | null,
          fullThrottlePct: null as number | null,
          brakingPct: null as number | null,
          drsPct: null as number | null,
          maxRpm: null as number | null,
        };
      }
      const spds = arr.map((p) => p[spdKey]);
      const avg = Math.round((spds.reduce((s, n) => s + n, 0) / spds.length) * 10) / 10;
      const fullThrottlePct = Math.round(
        (arr.filter((p) => p[thrKey] >= 95).length / arr.length) * 100,
      );
      const brakingPct = Math.round((arr.filter((p) => p[brkKey] > 0).length / arr.length) * 100);
      const drsPct = Math.round((arr.filter((p) => p[drsKey] > 0).length / arr.length) * 100);
      const maxRpm = Math.max(...arr.map((p) => p[rpmKey]));
      return {
        top: Math.max(...spds),
        avg,
        min: Math.min(...spds),
        fullThrottlePct,
        brakingPct,
        drsPct,
        maxRpm,
      };
    };
    return {
      a: calc(
        alignedTrace,
        "primarySpeed",
        "primaryThrottle",
        "primaryBrake",
        "primaryRpm",
        "primaryDrs",
        hasStreamA,
      ),
      b: calc(
        alignedTrace,
        "compareSpeed",
        "compareThrottle",
        "compareBrake",
        "compareRpm",
        "compareDrs",
        hasStreamB,
      ),
    };
  }, [alignedTrace, hasStreamA, hasStreamB]);

  // Track geometry & live moving dots strictly <= effectiveTimeMs
  const activeOutline = replayBundle?.trackOutline ?? roundData.trackOutline ?? null;
  const rotatedBounds = useMemo(() => computeRotatedBounds(activeOutline), [activeOutline]);

  const outlinePath = useMemo(() => {
    if (!rotatedBounds || rotatedBounds.pointsPct.length < 2) return null;
    return (
      rotatedBounds.pointsPct
        .map((p, idx) => `${idx === 0 ? "M" : "L"} ${p.x.toFixed(2)} ${p.y.toFixed(2)}`)
        .join(" ") + " Z"
    );
  }, [rotatedBounds]);

  const projectedTrailA = useMemo(() => {
    if (!rotatedBounds || !hasStreamA || alignedTrace.length === 0) return [];
    const out: Array<{ x: number; y: number; speedRaw: number; tMs: number }> = [];
    for (const pt of alignedTrace) {
      if (pt.primaryX === 0 && pt.primaryY === 0) continue;
      const mapped = mapRawXYWithRotatedBounds(pt.primaryX, pt.primaryY, rotatedBounds);
      out.push({ x: mapped.xPct, y: mapped.yPct, speedRaw: pt.primarySpeedRaw, tMs: pt.tMs });
    }
    return out;
  }, [rotatedBounds, hasStreamA, alignedTrace]);

  const minRawSpeed = useMemo(
    () => (projectedTrailA.length > 0 ? Math.min(...projectedTrailA.map((s) => s.speedRaw)) : 0),
    [projectedTrailA],
  );
  const maxRawSpeed = useMemo(
    () => (projectedTrailA.length > 0 ? Math.max(...projectedTrailA.map((s) => s.speedRaw)) : 320),
    [projectedTrailA],
  );

  // Car marker positions at exact timestamp T
  const liveTrackDots = useMemo(() => {
    if (!rotatedBounds) return [];
    const dots: Array<{
      code: string;
      x: number;
      y: number;
      role: "primary" | "compare" | "field";
    }> = [];

    const seen = new Set<string>();
    const pushDot = (code: string, role: "primary" | "compare" | "field") => {
      if (seen.has(code)) return;
      const pos = samplePositionAt(
        positionsBundle?.drivers?.[code],
        code,
        effectiveTimeMs,
        posCursorRef.current,
      );
      if (pos) {
        const mapped = mapRawXYWithRotatedBounds(pos.x, pos.y, rotatedBounds);
        dots.push({ code, x: mapped.xPct, y: mapped.yPct, role });
        seen.add(code);
        return;
      }
      // Fallback to telemetry stream XY strictly at T for A/B only
      if (role === "primary" && nowA && (nowA.x !== 0 || nowA.y !== 0)) {
        const mapped = mapRawXYWithRotatedBounds(nowA.x, nowA.y, rotatedBounds);
        dots.push({ code, x: mapped.xPct, y: mapped.yPct, role });
        seen.add(code);
      } else if (role === "compare" && nowB && (nowB.x !== 0 || nowB.y !== 0)) {
        const mapped = mapRawXYWithRotatedBounds(nowB.x, nowB.y, rotatedBounds);
        dots.push({ code, x: mapped.xPct, y: mapped.yPct, role });
        seen.add(code);
      }
    };

    if (positionsBundle?.drivers) {
      for (const code of Object.keys(positionsBundle.drivers)) {
        if (code !== primary.code && code !== compare.code) {
          pushDot(code, "field");
        }
      }
    }
    pushDot(compare.code, "compare");
    pushDot(primary.code, "primary");
    return dots;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rotatedBounds, positionsBundle, effectiveTimeMs, primary.code, compare.code, nowA, nowB]);

  // Tyre stint comparison strictly from derived.rows (at T <= effectiveTimeMs)
  const stintComparisonData = useMemo(() => {
    const sourceRows = derived?.rows ?? [];
    if (sourceRows.length === 0) return [];
    const featured = new Set<string>([primary.code, compare.code]);
    const pool = sourceRows.slice(0, 8);
    const extras = sourceRows.filter(
      (r) => featured.has(r.code) && !pool.some((p) => p.code === r.code),
    );
    return [...pool, ...extras].map((row) => {
      const comp = parseTyreCompound(row.tyre);
      return {
        code: row.code,
        tyreAge: row.tyreAge,
        pitStops: row.pitStops,
        color:
          row.code === primary.code
            ? primaryColor
            : row.code === compare.code
              ? compareColor
              : getTyre(comp).color,
        compoundLabel: getTyre(comp).label,
      };
    });
  }, [derived, primary.code, compare.code, primaryColor, compareColor]);

  // Last pit lap strictly <= effectiveTimeMs
  const primaryLastPitLap = useMemo(() => {
    const stops = derived?.visiblePitStops ?? [];
    const match = stops.find((ps) => ps.code === primary.code);
    return match ? match.lap : null;
  }, [derived, primary.code]);

  const compareLastPitLap = useMemo(() => {
    const stops = derived?.visiblePitStops ?? [];
    const match = stops.find((ps) => ps.code === compare.code);
    return match ? match.lap : null;
  }, [derived, compare.code]);

  const primaryCompound = parseTyreCompound(primaryLiveRow?.tyre ?? primaryRow.tyre);
  const compareCompound = parseTyreCompound(compareLiveRow?.tyre ?? compareRow.tyre);
  const primaryTyre = getTyre(primaryCompound);
  const compareTyre = getTyre(compareCompound);

  const spdUnit = speedUnitLabel(units);
  const tempUnit = tempUnitLabel(units);

  // Weather strictly synced to T from replayBundle.weather
  const liveWeather = derived?.weather ?? null;
  const airTempDisplay = liveWeather ? convertTemp(liveWeather.airTemp, units) : null;
  const trackTempDisplay = liveWeather ? convertTemp(liveWeather.trackTemp, units) : null;

  // Driver switching with clean auto-swap to prevent A === B (preserves replayTimeMs & isPlaying!)
  const selectPrimaryDriver = (code: DriverCode) => {
    if (code === compareCode) {
      setSelectedDriver(compareCode);
      setCompareDriver(primaryCode);
      return;
    }
    setSelectedDriver(code);
  };

  const selectCompareDriver = (code: DriverCode) => {
    if (code === primaryCode) {
      setSelectedDriver(compareCode);
      setCompareDriver(primaryCode);
      return;
    }
    setCompareDriver(code);
  };

  const handleDriverListPick = (code: DriverCode) => {
    if (selectionMode === "primary") selectPrimaryDriver(code);
    else selectCompareDriver(code);
  };

  const handleSwapDrivers = () => {
    setSelectedDriver(compareCode);
    setCompareDriver(primaryCode);
  };

  const toggleChannel = (key: ChannelKey) => {
    setChannels((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const handleExport = () => {
    const enabledKeys = CHANNEL_CONFIGS.filter((c) => channels[c.key]).map((c) => c.key);
    const exportRows = alignedTrace.map((pt) => {
      const row: Record<string, number | string> = {
        time_ms: pt.tMs,
        time_clock: pt.timeLabel,
        x_coord: pt.primaryX,
        y_coord: pt.primaryY,
      };
      if (channels.speed) {
        row[`${primary.code}_speed_${spdUnit}`] = pt.primarySpeed;
        row[`${compare.code}_speed_${spdUnit}`] = pt.compareSpeed;
        row[`delta_speed_${spdUnit}`] = pt.speedDelta;
      }
      if (channels.abMax) row[`ab_max_speed_${spdUnit}`] = pt.abMaxSpeed;
      if (channels.throttle) {
        row[`${primary.code}_throttle_pct`] = pt.primaryThrottle;
        row[`${compare.code}_throttle_pct`] = pt.compareThrottle;
      }
      if (channels.brake) {
        row[`${primary.code}_brake_pct`] = pt.primaryBrake;
        row[`${compare.code}_brake_pct`] = pt.compareBrake;
      }
      if (channels.gear) {
        row[`${primary.code}_gear`] = pt.primaryGear;
        row[`${compare.code}_gear`] = pt.compareGear;
      }
      if (channels.rpm) {
        row[`${primary.code}_rpm`] = pt.primaryRpm;
        row[`${compare.code}_rpm`] = pt.compareRpm;
      }
      return row;
    });

    const baseName = `telemetry-2026-R${roundNum}-${primary.code}-vs-${compare.code}-T${Math.round(effectiveTimeMs / 1000)}s`;

    if (exportFormat === "json") {
      const payload = {
        exportedAt: new Date().toISOString(),
        source: "TracingInsights/2026",
        round: roundNum,
        circuit: circuit.name,
        session: sessionType,
        replayTimeMs: effectiveTimeMs,
        windowMs,
        units,
        primaryDriver: { code: primary.code, name: primary.fullName, team: primaryTeam.name },
        compareDriver: { code: compare.code, name: compare.fullName, team: compareTeam.name },
        activeChannels: enabledKeys,
        samples: exportRows,
      };
      triggerFileDownload(`${baseName}.json`, JSON.stringify(payload, null, 2), "application/json");
      return;
    }

    const headers = exportRows.length > 0 ? Object.keys(exportRows[0]) : ["time_ms"];
    const csvLines = [
      headers.join(","),
      ...exportRows.map((row) => headers.map((h) => String(row[h] ?? "")).join(",")),
    ];
    triggerFileDownload(`${baseName}.csv`, csvLines.join("\n"), "text/csv;charset=utf-8;");
  };

  const activeChannelLegend = [
    ...(channels.speed
      ? [
          { label: `${primary.code} Speed`, color: primaryColor },
          { label: `${compare.code} Speed`, color: compareColor },
        ]
      : []),
    ...(channels.abMax ? [{ label: "A/B Max Speed Envelope", color: F1_COLORS.fastest }] : []),
    ...(channels.throttle ? [{ label: "Throttle", color: F1_COLORS.throttle }] : []),
    ...(channels.brake ? [{ label: "Brake", color: F1_COLORS.brake }] : []),
    ...(channels.gear ? [{ label: "Gear", color: F1_COLORS.warning }] : []),
    ...(channels.rpm ? [{ label: "RPM", color: "#c084fc" }] : []),
  ];

  const liveSpeedA = displayNowA && hasStreamA ? convertSpeed(displayNowA.speed, units) : null;
  const liveSpeedB = displayNowB && hasStreamB ? convertSpeed(displayNowB.speed, units) : null;
  const liveDelta = liveSpeedA !== null && liveSpeedB !== null ? liveSpeedA - liveSpeedB : null;

  return (
    <div className="min-h-dvh overflow-x-clip bg-[#060a14] pb-36 text-white sm:pb-28 md:pb-24">
      <div className="mx-auto max-w-[1800px] space-y-4 p-3 sm:p-4 md:p-6">
        {/* Top Session Strip */}
        <header className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-white/[0.08] bg-[#0a101d] px-3 py-2.5 sm:px-4 sm:py-3">
          <div className="flex min-w-0 items-center gap-3">
            {circuitFlag ? (
              <img
                src={circuitFlag}
                alt={circuit.countryCode}
                className="h-5 w-7 shrink-0 rounded-[2px] border border-white/15 object-cover"
              />
            ) : null}
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2 text-xs font-black tracking-wide uppercase">
                <span className="truncate">{replayBundle?.raceName ?? roundData.name}</span>
                <span className="rounded border border-[#00d5ff]/30 bg-[#00d5ff]/10 px-1.5 py-0.5 font-mono text-[9px] text-[#00d5ff]">
                  R{roundNum} · 2026
                </span>
                {viewMode === "live" ? (
                  <span className="rounded border border-emerald-500/40 bg-emerald-500/15 px-1.5 py-0.5 font-mono text-[9px] text-emerald-400">
                    LIVE
                  </span>
                ) : (
                  <span className="rounded border border-blue-500/35 bg-blue-500/15 px-1.5 py-0.5 font-mono text-[9px] text-blue-300">
                    REPLAY · T {formatReplayClock(effectiveTimeMs)}
                  </span>
                )}
                {liveWeather && liveWeather.rainfall > 0 ? (
                  <span className="rounded border border-sky-400/50 bg-sky-500/20 px-1.5 py-0.5 font-mono text-[9px] font-bold text-sky-300">
                    WET / RAIN
                  </span>
                ) : null}
              </div>
              <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-white/50">
                <span>{circuit.name}</span>
                <span>·</span>
                <span>
                  Lap{" "}
                  <span className="font-mono font-bold text-white/80">
                    {activeLap}/{totalLaps || roundData.totalLaps}
                  </span>
                </span>
                {derived?.trackStatus ? (
                  <span className="rounded border border-white/10 bg-[#070d19] px-1.5 py-0.5 font-mono text-[9px] text-white/75">
                    {derived.trackStatus.label}
                  </span>
                ) : null}
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {/* Lap Seek Selector (SEEK-ONLY, never starts/stops playback) */}
            {viewMode !== "live" ? (
              <label className="flex items-center gap-1.5 rounded-lg border border-white/[0.1] bg-[#070d19] px-2.5 py-1.5 text-[10px]">
                <span className="font-bold uppercase tracking-wider text-white/50">Seek Lap</span>
                <select
                  value={Math.min(
                    Math.max(1, activeLap),
                    availableLaps[availableLaps.length - 1] ?? 1,
                  )}
                  onChange={(e) => seekToLap(Number(e.target.value), primary.code)}
                  aria-label="Seek to lap"
                  className="bg-transparent font-mono font-bold text-white outline-none"
                >
                  {availableLaps.map((lap) => (
                    <option key={lap} value={lap} className="bg-[#0a101d] text-white">
                      L{lap}
                    </option>
                  ))}
                </select>
              </label>
            ) : null}

            {/* Rolling Window Selector */}
            <div className="flex items-center gap-1 rounded-lg border border-white/[0.1] bg-[#070d19] p-0.5 text-[10px]">
              <span className="px-2 font-bold uppercase tracking-wider text-white/45">Window</span>
              {WINDOW_OPTIONS.map((opt) => (
                <button
                  key={opt.ms}
                  type="button"
                  onClick={() => setWindowMs(opt.ms)}
                  className={`rounded px-2 py-1 font-mono font-bold transition-colors ${
                    windowMs === opt.ms
                      ? "bg-[#00d5ff]/20 text-[#00d5ff]"
                      : "text-white/55 hover:text-white"
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>
        </header>

        <div className="grid grid-cols-1 gap-4 lg:grid-cols-[276px_1fr]">
          {/* Sidebar */}
          <aside className="space-y-4">
            <Panel
              title="COMPARE DRIVERS"
              className="border-white/[0.08] bg-[#0a101d]"
              action={
                <button
                  type="button"
                  onClick={handleSwapDrivers}
                  title="Swap Driver A and Driver B"
                  className="inline-flex items-center gap-1 rounded border border-white/15 bg-[#070d19] px-1.5 py-0.5 text-[10px] font-bold text-white/75 hover:bg-white/10"
                >
                  <ArrowLeftRight className="h-3 w-3" /> SWAP
                </button>
              }
            >
              {/* Explicit Dropdowns with duplicate option disabled + auto-swap */}
              <div className="mb-2.5 grid grid-cols-2 gap-1.5 text-[10px]">
                <label className="flex flex-col gap-1">
                  <span className="text-[9px] font-bold tracking-wider text-[#00d5ff]">
                    DRIVER A
                  </span>
                  <select
                    value={primary.code}
                    onChange={(e) => selectPrimaryDriver(e.target.value as DriverCode)}
                    aria-label="Primary driver A"
                    className="rounded border border-[#00d5ff]/40 bg-[#070d19] px-1.5 py-1.5 font-mono font-bold text-white outline-none"
                  >
                    {roundData.classification.map((row) => (
                      <option
                        key={row.code}
                        value={row.code}
                        disabled={row.code === compare.code}
                        className="bg-[#0a101d] text-white"
                      >
                        {row.code}
                        {row.code === compare.code ? " (B)" : ""}
                      </option>
                    ))}
                  </select>
                </label>

                <label className="flex flex-col gap-1">
                  <span className="text-[9px] font-bold tracking-wider text-[#ff8000]">
                    DRIVER B
                  </span>
                  <select
                    value={compare.code}
                    onChange={(e) => selectCompareDriver(e.target.value as DriverCode)}
                    aria-label="Compare driver B"
                    className="rounded border border-[#ff8000]/40 bg-[#070d19] px-1.5 py-1.5 font-mono font-bold text-white outline-none"
                  >
                    {roundData.classification.map((row) => (
                      <option
                        key={row.code}
                        value={row.code}
                        disabled={row.code === primary.code}
                        className="bg-[#0a101d] text-white"
                      >
                        {row.code}
                        {row.code === primary.code ? " (A)" : ""}
                      </option>
                    ))}
                  </select>
                </label>
              </div>

              {/* Quick Slot Toggle */}
              <div className="mb-2 grid grid-cols-2 gap-1.5 text-[10px]">
                <button
                  type="button"
                  onClick={() => setSelectionMode("primary")}
                  className={`rounded border px-2 py-1 text-left transition-colors ${
                    selectionMode === "primary"
                      ? "border-[#00d5ff] bg-[#00d5ff]/15 text-white"
                      : "border-white/[0.08] bg-[#070d19] text-white/60 hover:bg-white/5"
                  }`}
                >
                  Pick A ({primary.code})
                </button>
                <button
                  type="button"
                  onClick={() => setSelectionMode("compare")}
                  className={`rounded border px-2 py-1 text-left transition-colors ${
                    selectionMode === "compare"
                      ? "border-[#ff8000] bg-[#ff8000]/15 text-white"
                      : "border-white/[0.08] bg-[#070d19] text-white/60 hover:bg-white/5"
                  }`}
                >
                  Pick B ({compare.code})
                </button>
              </div>

              <ul className="dark-scroll max-h-[300px] space-y-1 overflow-y-auto pr-1">
                {roundData.classification.map((row) => {
                  const isPrimary = row.code === primary.code;
                  const isCompare = row.code === compare.code;
                  const drv = resolveDriverSafe(row.code);
                  const team = getTeam(row.teamId);
                  const portrait = getDriverImage(row.code);
                  const livePos = derivedByCode.get(row.code)?.pos;
                  return (
                    <li key={row.code}>
                      <button
                        type="button"
                        onClick={() => handleDriverListPick(row.code)}
                        className={`flex w-full items-center gap-2 rounded px-2 py-1.5 text-left text-xs transition-colors ${
                          isPrimary
                            ? "border border-[#00d5ff]/50 bg-[#00d5ff]/15"
                            : isCompare
                              ? "border border-[#ff8000]/50 bg-[#ff8000]/15"
                              : "border border-transparent hover:bg-white/5"
                        }`}
                      >
                        <span className="font-mono w-5 text-[10px] text-white/45">
                          {livePos ?? "—"}
                        </span>
                        <span
                          className="grid h-6 w-6 shrink-0 place-items-center overflow-hidden rounded-full"
                          style={{ background: team.color }}
                        >
                          {portrait ? (
                            <img
                              src={portrait}
                              alt=""
                              loading="lazy"
                              width={24}
                              height={24}
                              className="h-full w-full object-cover object-top"
                            />
                          ) : (
                            <span className="text-[9px] font-black">{row.code[0]}</span>
                          )}
                        </span>
                        <span className="font-mono font-bold">{row.code}</span>
                        <span className="truncate text-white/55">{drv.lastName}</span>
                        {isPrimary && (
                          <span className="ml-auto rounded bg-[#00d5ff]/25 px-1 font-mono text-[9px] font-bold text-[#00d5ff]">
                            A
                          </span>
                        )}
                        {isCompare && (
                          <span className="ml-auto rounded bg-[#ff8000]/25 px-1 font-mono text-[9px] font-bold text-[#ff8000]">
                            B
                          </span>
                        )}
                      </button>
                    </li>
                  );
                })}
              </ul>
            </Panel>

            <Panel title="DATA CHANNELS" className="border-white/[0.08] bg-[#0a101d]">
              <ul className="space-y-1.5 text-xs">
                {CHANNEL_CONFIGS.map((ch) => {
                  const on = channels[ch.key];
                  return (
                    <li key={ch.key}>
                      <button
                        type="button"
                        role="checkbox"
                        aria-checked={on}
                        onClick={() => toggleChannel(ch.key)}
                        className="flex w-full items-center justify-between rounded px-1 py-1 text-left transition-colors hover:bg-white/5"
                      >
                        <span className="flex items-center gap-2">
                          <span
                            className="grid h-5 w-7 place-items-center rounded text-[9px] font-bold"
                            style={{
                              background: on ? withAlpha(ch.color, 0.2) : "rgba(255,255,255,0.06)",
                              color: on ? ch.color : "rgba(255,255,255,0.5)",
                            }}
                          >
                            {ch.short}
                          </span>
                          <span className={on ? "text-white" : "text-white/50"}>{ch.label}</span>
                        </span>
                        <span
                          className={`grid h-4 w-4 place-items-center rounded ${
                            on ? "bg-[#e10600] text-white" : "border border-white/20"
                          }`}
                        >
                          {on && <Check className="h-3 w-3" />}
                        </span>
                      </button>
                    </li>
                  );
                })}
                {/* Supported real channels only */}
              </ul>

              <div className="mt-3 flex items-center gap-1.5 text-[10px]">
                <span className="text-white/45">FORMAT</span>
                {(["csv", "json"] as const).map((fmt) => (
                  <button
                    key={fmt}
                    type="button"
                    onClick={() => setExportFormat(fmt)}
                    className={`flex-1 rounded border py-1 font-bold uppercase transition-colors ${
                      exportFormat === fmt
                        ? "border-[#e10600]/60 bg-[#e10600]/15 text-white"
                        : "border-white/[0.08] bg-[#070d19] text-white/55 hover:bg-white/5"
                    }`}
                  >
                    {fmt}
                  </button>
                ))}
              </div>

              <button
                type="button"
                onClick={handleExport}
                disabled={alignedTrace.length === 0}
                className="mt-2 flex w-full items-center justify-center gap-2 rounded border border-white/[0.12] bg-[#070d19] py-2 text-[11px] font-bold tracking-widest transition-colors hover:border-[#e10600]/50 hover:bg-[#e10600]/10 disabled:cursor-not-allowed disabled:opacity-40"
              >
                <Download className="h-3.5 w-3.5" /> EXPORT WINDOW
              </button>
            </Panel>
          </aside>

          {/* Main Telemetry Grid */}
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
            {/* Synchronized Instantaneous Comparison Card (at exact T = effectiveTimeMs) */}
            <Panel
              title="TIMESTAMP-ALIGNED READOUT"
              className="border-white/[0.08] bg-[#0a101d] lg:col-span-3"
              action={
                <span className="font-mono text-[10px] text-white/55">
                  T = {formatReplayClock(effectiveTimeMs)}
                  {telemetryLoading ? " · loading stream…" : ""}
                </span>
              }
            >
              <div className="grid grid-cols-1 gap-3 md:grid-cols-[1fr_auto_1fr]">
                {/* Driver A Card */}
                <div className="flex items-center gap-3 rounded-lg border border-[#00d5ff]/25 bg-[#070d19] p-3">
                  <div
                    className="grid h-11 w-11 shrink-0 place-items-center overflow-hidden rounded-full border border-[#00d5ff]/50"
                    style={{ background: primaryTeam.color }}
                  >
                    {primaryPortrait ? (
                      <img
                        src={primaryPortrait}
                        alt={primary.fullName}
                        className="h-full w-full object-cover object-top"
                      />
                    ) : (
                      <span className="text-xs font-black">{primary.code}</span>
                    )}
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                      <span className="font-mono text-sm font-black text-[#00d5ff]">
                        {primary.code}
                      </span>
                      <span className="truncate text-xs font-semibold text-white/85">
                        {primary.fullName}
                      </span>
                      {primaryLogo ? (
                        <img
                          src={primaryLogo}
                          alt=""
                          className="h-3.5 w-3.5 object-contain opacity-80"
                        />
                      ) : null}
                    </div>
                    <div className="mt-1 flex flex-wrap gap-x-3 gap-y-0.5 font-mono text-[11px] text-white/65">
                      <span>P{primaryLiveRow?.pos ?? "—"}</span>
                      <span>
                        SPD{" "}
                        <strong className="text-white">
                          {liveSpeedA !== null ? `${liveSpeedA} ${spdUnit}` : "—"}
                        </strong>
                      </span>
                      <span>
                        THR{" "}
                        <strong className="text-emerald-400">
                          {displayNowA && hasStreamA ? `${Math.round(displayNowA.throttle)}%` : "—"}
                        </strong>
                      </span>
                      <span>
                        BRK{" "}
                        <strong className="text-red-400">
                          {displayNowA && hasStreamA
                            ? normalizeBrakePct(displayNowA.brake) > 0
                              ? "ON"
                              : "OFF"
                            : "—"}
                        </strong>
                      </span>
                      <span>
                        G
                        <strong className="text-amber-300">
                          {displayNowA && hasStreamA ? displayNowA.gear : "—"}
                        </strong>
                      </span>
                      <span>
                        RPM{" "}
                        <strong className="text-purple-300">
                          {displayNowA && hasStreamA ? displayNowA.rpm.toLocaleString() : "—"}
                        </strong>
                      </span>
                    </div>
                  </div>
                </div>

                {/* Live Delta Pill */}
                <div className="flex flex-col items-center justify-center rounded-lg border border-white/[0.08] bg-[#070d19] px-4 py-2 text-center">
                  <div className="text-[9px] font-bold uppercase tracking-wider text-white/45">
                    A − B Speed
                  </div>
                  <div
                    className={`font-mono text-lg font-black tabular-nums ${
                      liveDelta === null
                        ? "text-white/40"
                        : liveDelta > 0
                          ? "text-[#00d5ff]"
                          : liveDelta < 0
                            ? "text-[#ff8000]"
                            : "text-white"
                    }`}
                  >
                    {liveDelta === null
                      ? "—"
                      : `${liveDelta > 0 ? "+" : ""}${liveDelta} ${spdUnit}`}
                  </div>
                  <div className="text-[9px] font-mono text-white/45">
                    S1 {primaryLiveRow?.sector1 ?? "—"} / {compareLiveRow?.sector1 ?? "—"}
                  </div>
                </div>

                {/* Driver B Card */}
                <div className="flex items-center gap-3 rounded-lg border border-[#ff8000]/25 bg-[#070d19] p-3">
                  <div
                    className="grid h-11 w-11 shrink-0 place-items-center overflow-hidden rounded-full border border-[#ff8000]/50"
                    style={{ background: compareTeam.color }}
                  >
                    {comparePortrait ? (
                      <img
                        src={comparePortrait}
                        alt={compare.fullName}
                        className="h-full w-full object-cover object-top"
                      />
                    ) : (
                      <span className="text-xs font-black">{compare.code}</span>
                    )}
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                      <span className="font-mono text-sm font-black text-[#ff8000]">
                        {compare.code}
                      </span>
                      <span className="truncate text-xs font-semibold text-white/85">
                        {compare.fullName}
                      </span>
                      {compareLogo ? (
                        <img
                          src={compareLogo}
                          alt=""
                          className="h-3.5 w-3.5 object-contain opacity-80"
                        />
                      ) : null}
                    </div>
                    <div className="mt-1 flex flex-wrap gap-x-3 gap-y-0.5 font-mono text-[11px] text-white/65">
                      <span>P{compareLiveRow?.pos ?? "—"}</span>
                      <span>
                        SPD{" "}
                        <strong className="text-white">
                          {liveSpeedB !== null ? `${liveSpeedB} ${spdUnit}` : "—"}
                        </strong>
                      </span>
                      <span>
                        THR{" "}
                        <strong className="text-emerald-400">
                          {displayNowB && hasStreamB ? `${Math.round(displayNowB.throttle)}%` : "—"}
                        </strong>
                      </span>
                      <span>
                        BRK{" "}
                        <strong className="text-red-400">
                          {displayNowB && hasStreamB
                            ? normalizeBrakePct(displayNowB.brake) > 0
                              ? "ON"
                              : "OFF"
                            : "—"}
                        </strong>
                      </span>
                      <span>
                        G
                        <strong className="text-amber-300">
                          {displayNowB && hasStreamB ? displayNowB.gear : "—"}
                        </strong>
                      </span>
                      <span>
                        RPM{" "}
                        <strong className="text-purple-300">
                          {displayNowB && hasStreamB ? displayNowB.rpm.toLocaleString() : "—"}
                        </strong>
                      </span>
                    </div>
                  </div>
                </div>
              </div>
            </Panel>

            {/* Real GPS X/Y Track Map & Rolling Speed Heatmap */}
            <Panel
              title="GPS XY TRACK POSITION & SPEED TRAIL"
              className="border-white/[0.08] bg-[#0a101d]"
              action={
                <span className="font-mono text-[10px] text-white/55">
                  {circuit.locality.toUpperCase()} · {circuit.countryCode}
                </span>
              }
            >
              <div className="relative h-48 overflow-hidden rounded-md border border-white/[0.08] bg-[#070d19]">
                {outlinePath ? (
                  <svg viewBox="0 0 100 100" className="h-full w-full">
                    <path
                      d={outlinePath}
                      fill="none"
                      stroke="rgba(255,255,255,0.14)"
                      strokeWidth="2.4"
                      strokeLinejoin="round"
                    />
                    {projectedTrailA.slice(1).map((pt, i) => {
                      const prev = projectedTrailA[i];
                      return (
                        <line
                          key={pt.tMs}
                          x1={prev.x}
                          y1={prev.y}
                          x2={pt.x}
                          y2={pt.y}
                          stroke={speedToHeatColor(pt.speedRaw, minRawSpeed, maxRawSpeed)}
                          strokeWidth="1.6"
                          strokeLinecap="round"
                        />
                      );
                    })}
                    {liveTrackDots.map((dot) => {
                      if (dot.role === "field") {
                        return (
                          <circle
                            key={dot.code}
                            cx={dot.x}
                            cy={dot.y}
                            r="1.1"
                            fill="rgba(255,255,255,0.32)"
                          />
                        );
                      }
                      const fill = dot.role === "primary" ? primaryColor : compareColor;
                      return (
                        <g key={dot.code}>
                          <circle
                            cx={dot.x}
                            cy={dot.y}
                            r="2.9"
                            fill={fill}
                            stroke="#060a14"
                            strokeWidth="0.9"
                          />
                          <text
                            x={dot.x}
                            y={dot.y - 3.6}
                            textAnchor="middle"
                            fill={fill}
                            fontSize="3.4"
                            fontWeight="700"
                            fontFamily="JetBrains Mono, monospace"
                          >
                            {dot.code}
                          </text>
                        </g>
                      );
                    })}
                  </svg>
                ) : (
                  <div className="grid h-full place-items-center text-xs text-white/45">
                    Track outline unavailable for R{roundNum}
                  </div>
                )}
              </div>

              <div className="mt-2 flex items-center gap-2 text-[10px]">
                <span className="text-white/55">{primary.code} TRAIL</span>
                <div className="h-1.5 flex-1 rounded-full bg-gradient-to-r from-[#3b82f6] via-[#facc15] to-[#ef4444]" />
              </div>

              <dl className="mt-3 space-y-1 text-xs">
                <div className="flex justify-between border-t border-white/5 pt-1">
                  <dt className="text-white/55">WINDOW TOP SPD</dt>
                  <dd className="flex gap-3 font-mono">
                    <span style={{ color: primaryColor }}>
                      {windowStats.a.top !== null ? `${windowStats.a.top} ${spdUnit}` : "—"}
                    </span>
                    <span style={{ color: compareColor }}>
                      {windowStats.b.top !== null ? `${windowStats.b.top} ${spdUnit}` : "—"}
                    </span>
                  </dd>
                </div>
                <div className="flex justify-between border-t border-white/5 pt-1">
                  <dt className="text-white/55">WINDOW AVG SPD</dt>
                  <dd className="flex gap-3 font-mono">
                    <span style={{ color: primaryColor }}>
                      {windowStats.a.avg !== null ? `${windowStats.a.avg} ${spdUnit}` : "—"}
                    </span>
                    <span style={{ color: compareColor }}>
                      {windowStats.b.avg !== null ? `${windowStats.b.avg} ${spdUnit}` : "—"}
                    </span>
                  </dd>
                </div>
                <div className="flex justify-between border-t border-white/5 pt-1">
                  <dt className="text-white/55">WINDOW MIN SPD</dt>
                  <dd className="flex gap-3 font-mono">
                    <span style={{ color: primaryColor }}>
                      {windowStats.a.min !== null ? `${windowStats.a.min} ${spdUnit}` : "—"}
                    </span>
                    <span style={{ color: compareColor }}>
                      {windowStats.b.min !== null ? `${windowStats.b.min} ${spdUnit}` : "—"}
                    </span>
                  </dd>
                </div>
              </dl>
            </Panel>

            {/* Live Sectors & Lap Timing (strictly completed <= T) */}
            <Panel
              title="SECTORS & LAP TIMES (TO T)"
              className="border-white/[0.08] bg-[#0a101d]"
              action={<Activity className="h-3.5 w-3.5 text-[#00d5ff]" />}
            >
              <div className="space-y-2.5 text-xs">
                <div className="grid grid-cols-3 gap-2 rounded-md border border-white/[0.06] bg-[#070d19] p-2 text-[10px] font-bold uppercase tracking-wider text-white/45">
                  <span>Metric</span>
                  <span style={{ color: primaryColor }}>{primary.code}</span>
                  <span style={{ color: compareColor }}>{compare.code}</span>
                </div>
                {[
                  {
                    label: "LAST LAP",
                    a: primaryLiveRow?.lastLap ?? "—",
                    b: compareLiveRow?.lastLap ?? "—",
                  },
                  {
                    label: "BEST LAP",
                    a: primaryLiveRow?.bestLap ?? "—",
                    b: compareLiveRow?.bestLap ?? "—",
                  },
                  {
                    label: "SECTOR 1",
                    a: primaryLiveRow?.sector1 ?? "—",
                    b: compareLiveRow?.sector1 ?? "—",
                  },
                  {
                    label: "SECTOR 2",
                    a: primaryLiveRow?.sector2 ?? "—",
                    b: compareLiveRow?.sector2 ?? "—",
                  },
                  {
                    label: "SECTOR 3",
                    a: primaryLiveRow?.sector3 ?? "—",
                    b: compareLiveRow?.sector3 ?? "—",
                  },
                  {
                    label: "GAP TO LEADER",
                    a: primaryLiveRow?.gap ?? "—",
                    b: compareLiveRow?.gap ?? "—",
                  },
                  {
                    label: "LAPS DONE",
                    a: primaryLiveRow ? String(primaryLiveRow.lapsCompleted) : "—",
                    b: compareLiveRow ? String(compareLiveRow.lapsCompleted) : "—",
                  },
                  {
                    label: "TRAP ST",
                    a:
                      measuredTrapsA?.st != null
                        ? `${convertSpeed(measuredTrapsA.st, units)} ${spdUnit}`
                        : "—",
                    b:
                      measuredTrapsB?.st != null
                        ? `${convertSpeed(measuredTrapsB.st, units)} ${spdUnit}`
                        : "—",
                  },
                  {
                    label: "TRAP I1 / I2",
                    a:
                      measuredTrapsA?.i1 != null || measuredTrapsA?.i2 != null
                        ? `${measuredTrapsA?.i1 != null ? convertSpeed(measuredTrapsA.i1, units) : "—"} / ${measuredTrapsA?.i2 != null ? convertSpeed(measuredTrapsA.i2, units) : "—"}`
                        : "—",
                    b:
                      measuredTrapsB?.i1 != null || measuredTrapsB?.i2 != null
                        ? `${measuredTrapsB?.i1 != null ? convertSpeed(measuredTrapsB.i1, units) : "—"} / ${measuredTrapsB?.i2 != null ? convertSpeed(measuredTrapsB.i2, units) : "—"}`
                        : "—",
                  },
                ].map((item) => (
                  <div
                    key={item.label}
                    className="grid grid-cols-3 items-center gap-2 border-b border-white/[0.05] px-2 pb-1.5"
                  >
                    <span className="text-[10px] text-white/55">{item.label}</span>
                    <span className="whitespace-nowrap font-mono font-bold text-white/90">
                      {item.a}
                    </span>
                    <span className="whitespace-nowrap font-mono font-bold text-white/90">
                      {item.b}
                    </span>
                  </div>
                ))}
              </div>
            </Panel>

            {/* Tyre Stint & Pit Status (strictly <= T) */}
            <Panel
              title="TYRE STINT & PIT STATUS (TO T)"
              className="border-white/[0.08] bg-[#0a101d]"
              action={
                <span className="font-mono text-[10px] font-bold text-white/65">
                  {primary.code} ({primaryTyre.letter}) vs {compare.code} ({compareTyre.letter})
                </span>
              }
            >
              <div className="mb-2 grid grid-cols-3 gap-2 text-xs">
                <div>
                  <div className="text-[10px] text-white/55">COMPOUND</div>
                  <div className="font-bold" style={{ color: primaryTyre.color }}>
                    {primaryLiveRow ? primaryTyre.label.toUpperCase() : "—"}
                  </div>
                </div>
                <div>
                  <div className="text-[10px] text-white/55">STINT AGE</div>
                  <div className="font-mono font-bold">
                    {primaryLiveRow ? `${primaryLiveRow.tyreAge} L` : "—"}
                  </div>
                </div>
                <div>
                  <div className="text-[10px] text-white/55">PIT STOPS</div>
                  <div className="font-mono font-bold">
                    {primaryLiveRow ? primaryLiveRow.pitStops : "—"}
                  </div>
                </div>
              </div>
              <div className="h-36">
                {stintComparisonData.length > 0 ? (
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={stintComparisonData}>
                      {chartGrid && (
                        <CartesianGrid stroke="rgba(255,255,255,0.06)" strokeDasharray="3 3" />
                      )}
                      <XAxis dataKey="code" tick={{ fill: "#888", fontSize: 10 }} />
                      <YAxis hide />
                      <Tooltip
                        cursor={{ fill: "rgba(255,255,255,0.05)" }}
                        content={({ active, payload }) => {
                          if (!active || !payload?.length) return null;
                          const entry = payload[0]?.payload as
                            | {
                                code?: string;
                                tyreAge?: number;
                                pitStops?: number;
                                compoundLabel?: string;
                                color?: string;
                              }
                            | undefined;
                          if (!entry) return null;
                          return (
                            <div style={DARK_GLASS_TOOLTIP_STYLE}>
                              <div className="mb-1 flex items-center gap-1.5 font-mono text-[11px] font-bold text-[#f8fafc]">
                                <span
                                  className="inline-block h-2 w-2 rounded-full"
                                  style={{ backgroundColor: entry.color ?? "#cbd5e1" }}
                                />
                                <span>{entry.code}</span>
                                <span className="font-normal text-[#94a3b8]">
                                  · {entry.compoundLabel ?? "—"}
                                </span>
                              </div>
                              <div className="flex justify-between gap-4 font-mono text-[11px] text-[#cbd5e1]">
                                <span>Stint age</span>
                                <span className="font-bold text-[#f8fafc]">
                                  {entry.tyreAge ?? 0} {entry.tyreAge === 1 ? "lap" : "laps"}
                                </span>
                              </div>
                              <div className="flex justify-between gap-4 font-mono text-[11px] text-[#cbd5e1]">
                                <span>Pit stops</span>
                                <span className="font-bold text-[#f8fafc]">
                                  {entry.pitStops ?? 0}
                                </span>
                              </div>
                            </div>
                          );
                        }}
                      />
                      <Bar
                        dataKey="tyreAge"
                        radius={[3, 3, 0, 0]}
                        isAnimationActive={animationsEnabled}
                      >
                        {stintComparisonData.map((entry) => (
                          <Cell key={entry.code} fill={entry.color} />
                        ))}
                      </Bar>
                    </BarChart>
                  </ResponsiveContainer>
                ) : (
                  <div className="grid h-full place-items-center rounded border border-dashed border-white/10 text-xs text-white/45">
                    Waiting for replay timeline…
                  </div>
                )}
              </div>
              <div className="mt-2 grid grid-cols-2 gap-2 border-t border-white/[0.06] pt-2 text-xs">
                <div>
                  <div className="text-[10px] text-white/55">{primary.code} LAST PIT</div>
                  <div className="font-mono font-bold text-[#00d5ff]">
                    {primaryLastPitLap !== null ? `LAP ${primaryLastPitLap}` : "—"}
                  </div>
                </div>
                <div>
                  <div className="text-[10px] text-white/55">{compare.code} LAST PIT</div>
                  <div className="font-mono font-bold text-[#ff8000]">
                    {compareLastPitLap !== null ? `LAP ${compareLastPitLap}` : "—"}
                  </div>
                </div>
              </div>
            </Panel>

            {/* Rolling Time-Aligned Telemetry Channels Chart */}
            <Panel
              title="SYNCHRONIZED ROLLING TELEMETRY CHANNELS"
              className="border-white/[0.08] bg-[#0a101d] lg:col-span-2"
              action={
                <span className="font-mono text-[10px] text-white/55">
                  {primary.code} ({primaryTeam.shortName}) vs {compare.code} (
                  {compareTeam.shortName}) · Last {Math.round(windowMs / 1000)}s to T
                </span>
              }
            >
              <div className="h-60">
                {activeChannelLegend.length > 0 && alignedTrace.length > 0 ? (
                  <ResponsiveContainer width="100%" height="100%">
                    <LineChart data={alignedTrace}>
                      {chartGrid && (
                        <CartesianGrid stroke="rgba(255,255,255,0.06)" strokeDasharray="3 3" />
                      )}
                      <XAxis
                        dataKey="timeLabel"
                        tick={{ fill: "#8892a8", fontSize: 10 }}
                        minTickGap={32}
                      />
                      <YAxis yAxisId="speed" hide domain={[0, 380]} />
                      <YAxis yAxisId="pct" hide domain={[0, 100]} />
                      <YAxis yAxisId="gear" hide domain={[0, 9]} />
                      <YAxis yAxisId="rpm" hide domain={[3000, 14000]} />
                      <Tooltip
                        contentStyle={DARK_GLASS_TOOLTIP_STYLE}
                        labelStyle={DARK_GLASS_LABEL_STYLE}
                        itemStyle={DARK_GLASS_ITEM_STYLE}
                        cursor={{ stroke: "rgba(255,255,255,0.2)", strokeDasharray: "3 3" }}
                      />

                      {channels.speed && hasStreamA && (
                        <Line
                          yAxisId="speed"
                          dot={false}
                          dataKey="primarySpeed"
                          name={`${primary.code} Speed (${spdUnit})`}
                          stroke={primaryColor}
                          strokeWidth={1.8}
                          isAnimationActive={false}
                        />
                      )}
                      {channels.speed && hasStreamB && (
                        <Line
                          yAxisId="speed"
                          dot={false}
                          dataKey="compareSpeed"
                          name={`${compare.code} Speed (${spdUnit})`}
                          stroke={compareColor}
                          strokeWidth={1.6}
                          strokeDasharray="4 2"
                          isAnimationActive={false}
                        />
                      )}
                      {channels.abMax && (
                        <Line
                          yAxisId="speed"
                          dot={false}
                          dataKey="abMaxSpeed"
                          name={`A/B Max Speed Envelope (${spdUnit})`}
                          stroke={F1_COLORS.fastest}
                          strokeWidth={1.4}
                          strokeDasharray="5 3"
                          isAnimationActive={false}
                        />
                      )}
                      {channels.throttle && hasStreamA && (
                        <Line
                          yAxisId="pct"
                          dot={false}
                          dataKey="primaryThrottle"
                          name={`${primary.code} Throttle (%)`}
                          stroke={F1_COLORS.throttle}
                          strokeWidth={1.4}
                          isAnimationActive={false}
                        />
                      )}
                      {channels.throttle && hasStreamB && (
                        <Line
                          yAxisId="pct"
                          dot={false}
                          dataKey="compareThrottle"
                          name={`${compare.code} Throttle (%)`}
                          stroke={F1_COLORS.throttle}
                          strokeWidth={1.1}
                          strokeDasharray="4 2"
                          isAnimationActive={false}
                        />
                      )}
                      {channels.brake && hasStreamA && (
                        <Line
                          yAxisId="pct"
                          type="stepAfter"
                          dot={false}
                          dataKey="primaryBrake"
                          name={`${primary.code} Brake (%)`}
                          stroke={F1_COLORS.brake}
                          strokeWidth={1.4}
                          isAnimationActive={false}
                        />
                      )}
                      {channels.brake && hasStreamB && (
                        <Line
                          yAxisId="pct"
                          type="stepAfter"
                          dot={false}
                          dataKey="compareBrake"
                          name={`${compare.code} Brake (%)`}
                          stroke={F1_COLORS.brake}
                          strokeWidth={1.1}
                          strokeDasharray="4 2"
                          isAnimationActive={false}
                        />
                      )}
                      {channels.gear && hasStreamA && (
                        <Line
                          yAxisId="gear"
                          type="stepAfter"
                          dot={false}
                          dataKey="primaryGear"
                          name={`${primary.code} Gear`}
                          stroke={F1_COLORS.warning}
                          strokeWidth={1.4}
                          isAnimationActive={false}
                        />
                      )}
                      {channels.gear && hasStreamB && (
                        <Line
                          yAxisId="gear"
                          type="stepAfter"
                          dot={false}
                          dataKey="compareGear"
                          name={`${compare.code} Gear`}
                          stroke={F1_COLORS.warning}
                          strokeWidth={1.1}
                          strokeDasharray="4 2"
                          isAnimationActive={false}
                        />
                      )}
                      {channels.rpm && hasStreamA && (
                        <Line
                          yAxisId="rpm"
                          dot={false}
                          dataKey="primaryRpm"
                          name={`${primary.code} RPM`}
                          stroke="#c084fc"
                          strokeWidth={1.3}
                          isAnimationActive={false}
                        />
                      )}
                      {channels.rpm && hasStreamB && (
                        <Line
                          yAxisId="rpm"
                          dot={false}
                          dataKey="compareRpm"
                          name={`${compare.code} RPM`}
                          stroke="#c084fc"
                          strokeWidth={1.0}
                          strokeDasharray="4 2"
                          isAnimationActive={false}
                        />
                      )}
                    </LineChart>
                  </ResponsiveContainer>
                ) : (
                  <div className="grid h-full place-items-center rounded border border-dashed border-white/10 bg-[#070d19] text-xs text-white/45">
                    {telemetryLoading
                      ? "Loading real ~7.58 Hz telemetry stream…"
                      : "No TracingInsights/2026 telemetry samples in this window yet."}
                  </div>
                )}
              </div>
              <div className="mt-2 flex flex-wrap justify-center gap-4 text-[10px]">
                {activeChannelLegend.map((item) => (
                  <span key={item.label} className="flex items-center gap-1.5 text-white/80">
                    <span className="h-2 w-3 rounded-sm" style={{ background: item.color }} />
                    {item.label}
                  </span>
                ))}
              </div>
            </Panel>

            {/* Powertrain & Pedal Duty Cycle (computed strictly inside rolling window) */}
            <Panel
              title="WINDOW DUTY CYCLE"
              className="border-white/[0.08] bg-[#0a101d]"
              action={<Gauge className="h-3.5 w-3.5 text-emerald-400" />}
            >
              <div className="space-y-2.5 text-xs">
                {/* Side-by-side header */}
                <div className="grid grid-cols-[1fr_1fr] gap-2 border-b border-white/[0.08] pb-1.5 font-mono text-[10px] font-bold">
                  <span className="flex items-center gap-1.5" style={{ color: primaryColor }}>
                    <span
                      className="inline-block h-1.5 w-1.5 rounded-full"
                      style={{ backgroundColor: primaryColor }}
                    />
                    {primary.code} (A)
                  </span>
                  <span
                    className="flex items-center justify-end gap-1.5"
                    style={{ color: compareColor }}
                  >
                    {compare.code} (B)
                    <span
                      className="inline-block h-1.5 w-1.5 rounded-full"
                      style={{ backgroundColor: compareColor }}
                    />
                  </span>
                </div>

                {[
                  {
                    label: "FULL THROTTLE",
                    aText:
                      windowStats.a.fullThrottlePct !== null
                        ? `${windowStats.a.fullThrottlePct}%`
                        : "—",
                    bText:
                      windowStats.b.fullThrottlePct !== null
                        ? `${windowStats.b.fullThrottlePct}%`
                        : "—",
                    aPct: windowStats.a.fullThrottlePct ?? 0,
                    bPct: windowStats.b.fullThrottlePct ?? 0,
                  },
                  {
                    label: "BRAKING DUTY",
                    aText: windowStats.a.brakingPct !== null ? `${windowStats.a.brakingPct}%` : "—",
                    bText: windowStats.b.brakingPct !== null ? `${windowStats.b.brakingPct}%` : "—",
                    aPct: windowStats.a.brakingPct ?? 0,
                    bPct: windowStats.b.brakingPct ?? 0,
                  },
                  {
                    label: "PEAK RPM",
                    aText:
                      windowStats.a.maxRpm !== null ? windowStats.a.maxRpm.toLocaleString() : "—",
                    bText:
                      windowStats.b.maxRpm !== null ? windowStats.b.maxRpm.toLocaleString() : "—",
                    aPct:
                      windowStats.a.maxRpm !== null
                        ? Math.min(100, Math.round((windowStats.a.maxRpm / 14000) * 100))
                        : 0,
                    bPct:
                      windowStats.b.maxRpm !== null
                        ? Math.min(100, Math.round((windowStats.b.maxRpm / 14000) * 100))
                        : 0,
                  },
                ].map((metric) => (
                  <div key={metric.label} className="space-y-1">
                    <div className="grid grid-cols-[1fr_auto_1fr] items-baseline gap-2">
                      <span
                        className="font-mono text-sm font-black tabular-nums"
                        style={{ color: primaryColor }}
                      >
                        {metric.aText}
                      </span>
                      <span className="text-[9px] font-bold tracking-wider text-white/50">
                        {metric.label}
                      </span>
                      <span
                        className="text-right font-mono text-sm font-black tabular-nums"
                        style={{ color: compareColor }}
                      >
                        {metric.bText}
                      </span>
                    </div>
                    <div className="grid grid-cols-2 gap-1">
                      <div className="flex h-1.5 justify-end overflow-hidden rounded-full bg-white/[0.08]">
                        <div
                          className="h-full rounded-full transition-[width] duration-150"
                          style={{ width: `${metric.aPct}%`, backgroundColor: primaryColor }}
                        />
                      </div>
                      <div className="flex h-1.5 justify-start overflow-hidden rounded-full bg-white/[0.08]">
                        <div
                          className="h-full rounded-full transition-[width] duration-150"
                          style={{ width: `${metric.bPct}%`, backgroundColor: compareColor }}
                        />
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </Panel>

            {/* Real Weather Telemetry (synced to T from replayBundle.weather) */}
            <Panel
              title="TRACK WEATHER (SYNCED TO T)"
              className="border-white/[0.08] bg-[#0a101d]"
              action={<Thermometer className="h-3.5 w-3.5 text-[#e10600]" />}
            >
              <div className="grid grid-cols-2 gap-2.5 text-xs">
                <div className="rounded-md border border-white/[0.06] bg-[#070d19] p-2.5">
                  <div className="text-[10px] text-[#ef4444]">TRACK TEMP</div>
                  <div className="mt-0.5 font-mono text-base font-black">
                    {trackTempDisplay !== null ? `${trackTempDisplay}${tempUnit}` : "—"}
                  </div>
                </div>
                <div className="rounded-md border border-white/[0.06] bg-[#070d19] p-2.5">
                  <div className="text-[10px] text-[#facc15]">AIR TEMP</div>
                  <div className="mt-0.5 font-mono text-base font-black">
                    {airTempDisplay !== null ? `${airTempDisplay}${tempUnit}` : "—"}
                  </div>
                </div>
                <div className="rounded-md border border-white/[0.06] bg-[#070d19] p-2.5">
                  <div className="text-[10px] text-[#3b82f6]">HUMIDITY</div>
                  <div className="mt-0.5 font-mono text-sm font-bold">
                    {liveWeather ? `${liveWeather.humidity}%` : "—"}
                  </div>
                </div>
                <div className="rounded-md border border-white/[0.06] bg-[#070d19] p-2.5">
                  <div className="flex items-center gap-1 text-[10px] text-white/55">
                    <Wind className="h-3 w-3" /> WIND
                  </div>
                  <div className="mt-0.5 font-mono text-sm font-bold">
                    {liveWeather
                      ? `${liveWeather.windSpeed} km/h ${liveWeather.windDirection || ""}`
                      : "—"}
                  </div>
                </div>
              </div>
              <div className="mt-2.5 flex items-center justify-between border-t border-white/[0.08] pt-2 text-xs">
                <span className="text-white/55">RAINFALL</span>
                <span
                  className={
                    liveWeather && liveWeather.rainfall > 0
                      ? "rounded border border-sky-400/50 bg-sky-500/20 px-1.5 py-0.5 font-mono text-[10px] font-bold text-sky-300"
                      : "font-mono font-bold text-[#22c55e]"
                  }
                >
                  {liveWeather ? (liveWeather.rainfall > 0 ? "WET / RAIN" : "DRY") : "—"}
                </span>
              </div>
            </Panel>

            {/* Real Speed Delta & RPM Micro-Charts */}
            <Panel
              title="SPEED DELTA & ENGINE RPM"
              className="border-white/[0.08] bg-[#0a101d] lg:col-span-2"
            >
              <div className="space-y-3">
                <div>
                  <div className="mb-1 text-[10px] text-white/55">
                    SPEED DELTA (A − B, {spdUnit})
                  </div>
                  <div className="h-16 rounded border border-white/[0.05] bg-[#070d19] px-1">
                    {alignedTrace.length > 0 && hasStreamA && hasStreamB ? (
                      <ResponsiveContainer width="100%" height="100%">
                        <LineChart data={alignedTrace}>
                          <XAxis dataKey="timeLabel" hide />
                          <YAxis hide domain={["auto", "auto"]} />
                          <Tooltip
                            contentStyle={{
                              ...DARK_GLASS_TOOLTIP_STYLE,
                              fontSize: 10,
                              padding: "6px 8px",
                            }}
                            labelStyle={DARK_GLASS_LABEL_STYLE}
                            itemStyle={DARK_GLASS_ITEM_STYLE}
                            cursor={{ stroke: "rgba(255,255,255,0.2)", strokeDasharray: "2 2" }}
                          />
                          <ReferenceLine
                            y={0}
                            stroke="rgba(255,255,255,0.25)"
                            strokeDasharray="2 2"
                          />
                          <Line
                            dot={false}
                            dataKey="speedDelta"
                            name={`${primary.code} − ${compare.code}`}
                            stroke={primaryColor}
                            strokeWidth={1.3}
                            isAnimationActive={false}
                          />
                        </LineChart>
                      </ResponsiveContainer>
                    ) : (
                      <div className="grid h-full place-items-center text-[10px] text-white/40">
                        —
                      </div>
                    )}
                  </div>
                </div>

                <div>
                  <div className="mb-1 text-[10px] text-white/55">ENGINE RPM</div>
                  <div className="h-16 rounded border border-white/[0.05] bg-[#070d19] px-1">
                    {alignedTrace.length > 0 ? (
                      <ResponsiveContainer width="100%" height="100%">
                        <LineChart data={alignedTrace}>
                          <XAxis dataKey="timeLabel" hide />
                          <YAxis hide domain={["auto", "auto"]} />
                          <Tooltip
                            contentStyle={{
                              ...DARK_GLASS_TOOLTIP_STYLE,
                              fontSize: 10,
                              padding: "6px 8px",
                            }}
                            labelStyle={DARK_GLASS_LABEL_STYLE}
                            itemStyle={DARK_GLASS_ITEM_STYLE}
                            cursor={{ stroke: "rgba(255,255,255,0.2)", strokeDasharray: "2 2" }}
                          />
                          {hasStreamA && (
                            <Line
                              dot={false}
                              dataKey="primaryRpm"
                              name={primary.code}
                              stroke={primaryColor}
                              strokeWidth={1.2}
                              isAnimationActive={false}
                            />
                          )}
                          {hasStreamB && (
                            <Line
                              dot={false}
                              dataKey="compareRpm"
                              name={compare.code}
                              stroke={compareColor}
                              strokeWidth={1.2}
                              isAnimationActive={false}
                            />
                          )}
                        </LineChart>
                      </ResponsiveContainer>
                    ) : (
                      <div className="grid h-full place-items-center text-[10px] text-white/40">
                        —
                      </div>
                    )}
                  </div>
                </div>
              </div>
            </Panel>
          </div>
        </div>
      </div>

      {/* Shared bottom replay transport bar (auto-hidden when viewMode === "live") */}
      <ReplayTransportBar />
    </div>
  );
}
