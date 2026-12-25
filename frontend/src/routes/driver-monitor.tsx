import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useMemo, useState } from "react";
import {
  AlertCircle,
  ChevronRight,
  CloudRain,
  Cpu,
  Droplets,
  ExternalLink,
  Gauge,
  MapPin,
  Radio,
  Square,
  Thermometer,
  Volume2,
  VolumeX,
  Wind,
  Play,
} from "lucide-react";
import {
  CockpitTelemetryGauge,
  DriverSelector,
  LapComparison,
  Panel,
  SectorComparison,
  type SectorRow,
} from "@/components/f1";
import { ReplayTransportBar } from "@/components/f1/ReplayTransportBar";
import { getCarImage, getCountryFlag, getDriverImage, getTeamLogo } from "@/lib/assets";
import { useAppState, type UnitSystem } from "@/lib/app-state";
import {
  getCircuit,
  getRound2026,
  getTeam,
  getTyre,
  isCircuitId,
  resolveDriverCareerLocal,
  resolveDriverSafe,
  TyreCompound,
  type ChannelPoint,
  type DriverCode,
} from "@/lib/data";
import { F1_COLORS, SEMANTIC_COLORS, teamGradient, withAlpha } from "@/lib/design-system";
import {
  computeRotatedBounds,
  findIndexLE,
  mapRawXYWithRotatedBounds,
  samplePositionAt,
  sampleTelemetryAt,
  type ReplayLapRow,
} from "@/lib/replay-clock";
import { useReplay } from "@/lib/replay-provider";
import { PU_COMPONENTS, getDriverPuUsageUpToRound } from "@/lib/data/fia-technical";
import driverCircuitStatsRaw from "@/lib/data/generated/driverCircuitStats.json";
import { cn } from "@/lib/utils";

type CircuitHistoryEntry = {
  starts: number;
  wins: number;
  podiums: number;
  bestFinish: number | null;
  bestGrid: number | null;
  points: number;
};

const DRIVER_CIRCUIT_STATS = driverCircuitStatsRaw as Record<
  string,
  Record<string, CircuitHistoryEntry>
>;

export const Route = createFileRoute("/driver-monitor")({
  head: () => ({
    meta: [
      { title: "Driver Monitor — Grid Pulse 2026" },
      {
        name: "description",
        content:
          "Synchronized 2026 driver replay telemetry: live cockpit gauge, track position, real team radio playback, lap/sector timing, and honest feed availability.",
      },
    ],
  }),
  component: DriverMonitor,
});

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

function ordinal(pos: number): string {
  const mod100 = pos % 100;
  if (mod100 >= 11 && mod100 <= 13) return `${pos}TH`;
  switch (pos % 10) {
    case 1:
      return `${pos}ST`;
    case 2:
      return `${pos}ND`;
    case 3:
      return `${pos}RD`;
    default:
      return `${pos}TH`;
  }
}

function lapToMs(lap: string): number {
  const match = /^(\d+):(\d{2})\.(\d{3})$/.exec(lap);
  if (!match) return Number.POSITIVE_INFINITY;
  const [, minutes, seconds, millis] = match;
  return Number(minutes) * 60000 + Number(seconds) * 1000 + Number(millis);
}

function formatLapDelta(lastLap: string, bestLap: string): string {
  const lastMs = lapToMs(lastLap);
  const bestMs = lapToMs(bestLap);
  if (!Number.isFinite(lastMs) || !Number.isFinite(bestMs)) return "—";
  const diffSec = (lastMs - bestMs) / 1000;
  const sign = diffSec > 0 ? "+" : diffSec < 0 ? "-" : "";
  return `${sign}${Math.abs(diffSec).toFixed(3)}`;
}

function convertSpeed(kmh: number, units: UnitSystem): number {
  return units === "imperial" ? Math.round(kmh * 0.621371) : Math.round(kmh);
}

function formatSpeedUnit(kmh: number, units: UnitSystem): string {
  if (units === "imperial") return `${Math.round(kmh * 0.621371)} mph`;
  return `${Math.round(kmh)} km/h`;
}

function formatTempUnit(celsius: number, units: UnitSystem): string {
  if (units === "imperial") return `${Math.round((celsius * 9) / 5 + 32)}°F`;
  return `${Math.round(celsius)}°C`;
}

function formatWindUnit(kmh: number, dir: string, units: UnitSystem): string {
  if (units === "imperial") return `${Math.round(kmh * 0.621371)} mph ${dir}`;
  return `${Math.round(kmh)} km/h ${dir}`;
}

interface StintSegment {
  compound: string;
  startLap: number;
  endLap: number;
  lapCount: number;
  isCurrent: boolean;
}

function buildStintsUpTo(
  laps: ReplayLapRow[] | undefined,
  effectiveTimeMs: number,
): StintSegment[] {
  if (!laps || laps.length === 0) return [];
  const visible = laps.filter((l) => l.startMs <= effectiveTimeMs);
  if (visible.length === 0) return [];

  const segments: StintSegment[] = [];
  for (const row of visible) {
    const comp = (row.compound || "M").toUpperCase();
    const prev = segments[segments.length - 1];
    const startedNewStint = !prev || prev.compound !== comp || row.life === 1;
    if (startedNewStint) {
      segments.push({
        compound: comp,
        startLap: row.lap,
        endLap: row.lap,
        lapCount: 1,
        isCurrent: false,
      });
    } else {
      prev.endLap = row.lap;
      prev.lapCount += 1;
    }
  }
  if (segments.length > 0) {
    segments[segments.length - 1].isCurrent = true;
  }
  return segments;
}

const TRACE_WINDOW_MS = 90_000;

function DriverMonitor() {
  const { selectedDriver, setSelectedDriver, units, animationsEnabled } = useAppState();
  const {
    roundNum,
    replayBundle,
    timelineLoading,
    timelineError,
    positionsBundle,
    telemetryBundle,
    telemetryLoading,
    derived,
    displayDerived,
    effectiveTimeMs,
    displayTimeMs,
    viewMode,
    totalLaps,
    posCursorRef,
    telCursorRef,
    seekToLap,
    registerTelemetryDrivers,
    registerRadioFilter,
    radioVolume,
    radioMuted,
    setRadioVolume,
    setRadioMuted,
    playRadioClip,
    stopRadio,
    playingRadioId,
    radioError,
  } = useReplay();

  const [failedClipIds, setFailedClipIds] = useState<Record<string, boolean>>({});

  // Register selected driver for on-demand ~7.58Hz telemetry & radio auto-trigger
  useEffect(() => {
    const code = selectedDriver?.trim().toUpperCase();
    if (!code) return;
    registerTelemetryDrivers("driver-monitor", [code]);
    registerRadioFilter("driver-monitor", code);
    return () => {
      registerTelemetryDrivers("driver-monitor", []);
      registerRadioFilter("driver-monitor", null);
    };
  }, [selectedDriver, registerTelemetryDrivers, registerRadioFilter]);

  // Track which clip triggered radioError so we show clean per-clip unavailable state
  useEffect(() => {
    if (radioError && playingRadioId) {
      setFailedClipIds((prev) => ({ ...prev, [playingRadioId]: true }));
    }
  }, [radioError, playingRadioId]);

  const roundMeta = useMemo(() => getRound2026(roundNum), [roundNum]);
  const liveCircuit = useMemo(
    () =>
      getCircuit(
        replayBundle?.circuitId && isCircuitId(replayBundle.circuitId)
          ? replayBundle.circuitId
          : roundMeta.circuitId,
      ),
    [replayBundle?.circuitId, roundMeta.circuitId],
  );

  // Ordered drivers from current replay snapshot (zero future leakage), fallback to round classification
  const orderedDriverCodes = useMemo<DriverCode[]>(() => {
    if (derived && derived.rows.length > 0) {
      return derived.rows.map((r) => resolveDriverSafe(r.code).code);
    }
    if (replayBundle && replayBundle.drivers.length > 0) {
      return [...replayBundle.drivers]
        .sort((a, b) => a.gridPos - b.gridPos)
        .map((d) => resolveDriverSafe(d.code).code);
    }
    return roundMeta.classification.map((r) => resolveDriverSafe(r.code).code);
  }, [derived, replayBundle, roundMeta.classification]);

  const orderedDrivers = useMemo(
    () => orderedDriverCodes.map((code) => resolveDriverSafe(code)),
    [orderedDriverCodes],
  );

  // Active replay row for selected driver (smooth for track pos/events; ~1Hz display for numbers)
  const driverRow = useMemo(() => {
    const src = displayDerived ?? derived;
    if (!src || src.rows.length === 0) return null;
    const upper = selectedDriver.toUpperCase();
    return src.rows.find((r) => r.code.toUpperCase() === upper) ?? src.rows[0];
  }, [displayDerived, derived, selectedDriver]);

  const activeCode = (driverRow?.code ?? selectedDriver).toUpperCase();
  const driver = resolveDriverSafe(activeCode);
  const team = getTeam(driver.teamId);
  const portrait = getDriverImage(driver.code);
  const carImg = getCarImage(team.id);
  const teamLogo = getTeamLogo(team.id);
  const driverFlag = getCountryFlag(driver.countryCode);
  const circuitFlag = getCountryFlag(liveCircuit.id);
  const careerStat = useMemo(() => resolveDriverCareerLocal(driver.code), [driver.code]);
  const circuitHistory = useMemo<CircuitHistoryEntry | null>(() => {
    const codeKey = driver.code.toUpperCase();
    const circuitKey = liveCircuit.id.toLowerCase();
    return DRIVER_CIRCUIT_STATS[codeKey]?.[circuitKey] ?? null;
  }, [driver.code, liveCircuit.id]);
  const careerYearsLabel =
    careerStat?.firstYear && careerStat?.lastYear
      ? `${careerStat.firstYear}–${careerStat.lastYear}`
      : "Career";

  // Ahead / Behind / Rival rows strictly at effectiveTimeMs
  const { aheadRow, behindRow, rivalRow } = useMemo(() => {
    if (!derived || !driverRow) {
      return { aheadRow: undefined, behindRow: undefined, rivalRow: undefined };
    }
    const idx = derived.rows.findIndex((r) => r.code === driverRow.code);
    const ahead = idx > 0 ? derived.rows[idx - 1] : undefined;
    const behind = idx >= 0 && idx < derived.rows.length - 1 ? derived.rows[idx + 1] : undefined;
    const rival = ahead ?? behind;
    return { aheadRow: ahead, behindRow: behind, rivalRow: rival };
  }, [derived, driverRow]);

  // Genuine ~7.58Hz telemetry stream synced strictly to effectiveTimeMs (smooth gauge/map)
  const telemetryStream = telemetryBundle?.drivers?.[activeCode];
  const liveSample = useMemo(
    () => sampleTelemetryAt(telemetryStream, effectiveTimeMs, telCursorRef.current),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [telemetryStream, effectiveTimeMs],
  );
  // Readable ~1Hz sample for fast-changing numeric badges (THR/BRK text)
  const displaySample = useMemo(
    () => sampleTelemetryAt(telemetryStream, displayTimeMs),
    [telemetryStream, displayTimeMs],
  );

  // Track position strictly at effectiveTimeMs (prefer telemetry X/Y, fallback to positionsBundle)
  const rotatedBounds = useMemo(
    () => computeRotatedBounds(replayBundle?.trackOutline ?? null),
    [replayBundle?.trackOutline],
  );

  const trackPointPct = useMemo(() => {
    if (!rotatedBounds) return null;
    if (liveSample && (liveSample.x !== 0 || liveSample.y !== 0)) {
      return mapRawXYWithRotatedBounds(liveSample.x, liveSample.y, rotatedBounds);
    }
    const posStream = positionsBundle?.drivers?.[activeCode];
    const sampled = samplePositionAt(posStream, activeCode, effectiveTimeMs, posCursorRef.current);
    if (!sampled) return null;
    return mapRawXYWithRotatedBounds(sampled.x, sampled.y, rotatedBounds);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rotatedBounds, liveSample, positionsBundle, activeCode, effectiveTimeMs]);

  const trackPolyline = useMemo(() => {
    if (!rotatedBounds) return "";
    return rotatedBounds.pointsPct.map((p) => `${p.x.toFixed(2)},${p.y.toFixed(2)}`).join(" ");
  }, [rotatedBounds]);

  // Rolling historical speed & throttle trace strictly <= effectiveTimeMs (no future leakage)
  const { tracePoints, windowTopSpeed, windowAvgSpeed } = useMemo(() => {
    if (!telemetryStream || !telemetryStream.available || telemetryStream.t.length === 0) {
      return { tracePoints: [] as ChannelPoint[], windowTopSpeed: null, windowAvgSpeed: null };
    }
    const endIdx = findIndexLE(
      telemetryStream.t,
      effectiveTimeMs,
      telCursorRef.current[activeCode] ?? 0,
    );
    if (endIdx < 0 || telemetryStream.t[endIdx] > effectiveTimeMs) {
      return { tracePoints: [] as ChannelPoint[], windowTopSpeed: null, windowAvgSpeed: null };
    }
    const minT = Math.max(0, effectiveTimeMs - TRACE_WINDOW_MS);
    let startIdx = endIdx;
    while (startIdx > 0 && telemetryStream.t[startIdx - 1] >= minT) {
      startIdx--;
    }

    const totalCount = endIdx - startIdx + 1;
    const stride = Math.max(1, Math.floor(totalCount / 140));
    const pts: ChannelPoint[] = [];
    let maxS = 0;
    let sumS = 0;
    let countS = 0;

    for (let i = startIdx; i <= endIdx; i += stride) {
      const spd = telemetryStream.s[i] ?? 0;
      const thr = telemetryStream.th[i] ?? 0;
      const relSec = Math.max(0, (telemetryStream.t[i] - minT) / 1000);
      pts.push({
        x: Math.round(relSec),
        a: convertSpeed(spd, units),
        b: thr,
      });
      if (spd > maxS) maxS = spd;
      sumS += spd;
      countS += 1;
    }

    return {
      tracePoints: pts,
      windowTopSpeed: countS > 0 ? maxS : null,
      windowAvgSpeed: countS > 0 ? Math.round(sumS / countS) : null,
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [telemetryStream, effectiveTimeMs, activeCode, units]);

  // Driver's timeline laps for seek-only lap selector & stint history (stints strictly <= effectiveTimeMs)
  const driverTimeline = useMemo(
    () => replayBundle?.drivers.find((d) => d.code.toUpperCase() === activeCode),
    [replayBundle?.drivers, activeCode],
  );

  const visibleStints = useMemo(
    () => buildStintsUpTo(driverTimeline?.laps, effectiveTimeMs),
    [driverTimeline?.laps, effectiveTimeMs],
  );

  const visibleDriverPitStops = useMemo(() => {
    if (!derived) return [];
    return derived.visiblePitStops.filter((p) => p.code.toUpperCase() === activeCode);
  }, [derived, activeCode]);

  // Real Team Radio strictly <= effectiveTimeMs, filtered to selected driver
  const driverRadioClips = useMemo(() => {
    if (!derived) return [];
    return derived.visibleTeamRadio.filter((clip) => clip.code.toUpperCase() === activeCode);
  }, [derived, activeCode]);

  const isDriverRadioPlaying = useMemo(
    () => Boolean(playingRadioId && driverRadioClips.some((c) => c.id === playingRadioId)),
    [playingRadioId, driverRadioClips],
  );

  // Sectors synced strictly to effectiveTimeMs
  const sectorRows: SectorRow[] = useMemo(() => {
    if (!driverRow) return [];
    return [
      { label: "S1", timeA: driverRow.sector1, timeB: rivalRow?.sector1 },
      { label: "S2", timeA: driverRow.sector2, timeB: rivalRow?.sector2 },
      { label: "S3", timeA: driverRow.sector3, timeB: rivalRow?.sector3 },
    ];
  }, [driverRow, rivalRow]);

  // Measured speed traps (OpenF1 /v1/laps) gated strictly by trap/lap completion timestamps (zero future leakage)
  const activeLapTraps = useMemo(() => {
    const laps = driverTimeline?.laps;
    if (!laps || laps.length === 0 || !driverRow) return null;
    const completed = laps.filter((l) => l.endMs <= displayTimeMs);
    const active = laps.find((l) => l.startMs <= displayTimeMs && displayTimeMs < l.endMs);
    const lastCompleted = completed.at(-1) ?? null;
    const i1 =
      active && active.s1Ms !== null && active.s1Ms <= displayTimeMs
        ? (active.i1Spd ?? null)
        : (lastCompleted?.i1Spd ?? null);
    const i2 =
      active && active.s2Ms !== null && active.s2Ms <= displayTimeMs
        ? (active.i2Spd ?? null)
        : (lastCompleted?.i2Spd ?? null);
    const st = lastCompleted?.stSpd ?? null;
    if (st === null && i1 === null && i2 === null) return null;
    return {
      lap: lastCompleted?.lap ?? active?.lap ?? driverRow.activeLap,
      st,
      i1,
      i2,
    };
  }, [driverTimeline?.laps, driverRow, displayTimeMs]);

  // Selected driver's official FIA cumulative PU usage gated by actual report timestamp <= replayUtcMs
  const driverPuUsage = useMemo(() => {
    const t0Ms = replayBundle?.t0Iso ? Date.parse(replayBundle.t0Iso) : Number.NaN;
    const replayUtcMs = Number.isFinite(t0Ms)
      ? t0Ms + (replayBundle?.sessionStartSec ?? 0) * 1000 + effectiveTimeMs
      : null;
    return getDriverPuUsageUpToRound(activeCode, roundNum, replayUtcMs);
  }, [activeCode, roundNum, replayBundle?.t0Iso, replayBundle?.sessionStartSec, effectiveTimeMs]);

  const handleSelectDriver = (code: DriverCode) => {
    // Switching driver preserves replayTimeMs and isPlaying seamlessly
    setSelectedDriver(code);
  };

  if (timelineLoading && !replayBundle) {
    return (
      <div className="min-h-dvh bg-[#060a14] pb-24 text-white">
        <div className="mx-auto max-w-[1800px] p-6">
          <Panel title="DRIVER MONITOR" className="border-white/[0.08] bg-[#0a101d]">
            <div className="py-12 text-center text-sm text-white/60">
              Loading Round {roundNum} replay timeline…
            </div>
          </Panel>
        </div>
        <ReplayTransportBar />
      </div>
    );
  }

  if (timelineError || !driverRow) {
    return (
      <div className="min-h-dvh bg-[#060a14] pb-24 text-white">
        <div className="mx-auto max-w-[1800px] p-6">
          <Panel title="DRIVER MONITOR" className="border-white/[0.08] bg-[#0a101d]">
            <div className="flex flex-col items-center justify-center gap-2 py-12 text-center text-sm text-white/60">
              <AlertCircle className="h-5 w-5 text-amber-400" />
              <span>
                {timelineError
                  ? timelineError.message
                  : `No replay data available for Round ${roundNum}.`}
              </span>
            </div>
          </Panel>
        </div>
        <ReplayTransportBar />
      </div>
    );
  }

  const tyreCompound = parseTyreCompound(driverRow.tyre);
  const tyreMeta = getTyre(tyreCompound);
  const deltaToBest = formatLapDelta(driverRow.lastLap, driverRow.bestLap);
  const activeLapNumber = driverRow.activeLap;

  const stateBadge = driverRow.retired
    ? { label: "OUT / DNF", color: SEMANTIC_COLORS.danger }
    : driverRow.inPit
      ? { label: "IN PIT", color: SEMANTIC_COLORS.warning }
      : { label: "ON TRACK", color: F1_COLORS.telemetry };

  const activeSpeedConverted = liveSample ? convertSpeed(liveSample.speed, units) : 0;
  const activeThrottle = liveSample?.throttle ?? 0;
  const activeBrake = liveSample?.brake ?? 0;
  const activeGear = liveSample?.gear ?? 0;
  const activeRpm = liveSample?.rpm ?? 0;
  const displayThrottle = displaySample?.throttle ?? 0;
  const displayBrake = displaySample?.brake ?? 0;
  const liveWeather = derived?.weather ?? null;

  return (
    <div className="min-h-dvh overflow-x-clip bg-[#060a14] pb-28 text-white sm:pb-24">
      <div className="mx-auto max-w-[1800px] space-y-4 p-3 sm:p-4 md:p-6">
        {/* Top Row: Driver Overview / Live Cockpit Gauge / Real Tyre & Stint Status */}
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
          {/* DRIVER OVERVIEW */}
          <Panel
            title="DRIVER OVERVIEW"
            className="border-white/[0.08] bg-[#0a101d] lg:col-span-3"
            action={
              <span
                className="rounded border px-2 py-0.5 text-[10px] font-bold"
                style={{
                  color: stateBadge.color,
                  borderColor: withAlpha(stateBadge.color, 0.4),
                  background: withAlpha(stateBadge.color, 0.14),
                }}
              >
                {stateBadge.label}
              </span>
            }
          >
            <div className="flex gap-3">
              <div
                className="relative h-36 w-24 shrink-0 overflow-hidden rounded-md border border-white/10"
                style={{
                  background: teamGradient(team.id),
                  borderLeft: `3px solid ${team.color}`,
                }}
              >
                {portrait ? (
                  <img
                    src={portrait}
                    alt={driver.fullName}
                    className="h-full w-full object-cover object-top"
                    loading="lazy"
                    width={512}
                    height={640}
                  />
                ) : (
                  <div className="mono grid h-full w-full place-items-center text-2xl font-black text-white/70">
                    {driver.code}
                  </div>
                )}
              </div>

              <div className="min-w-0 flex-1">
                <div className="flex items-start gap-1.5 text-base font-extrabold leading-tight">
                  <span className="line-clamp-2">{driver.fullName}</span>
                  {driverFlag ? (
                    <img
                      src={driverFlag}
                      alt={driver.countryCode}
                      title={driver.countryCode}
                      className="ml-auto mt-0.5 h-3.5 w-5 shrink-0 rounded-[2px] border border-white/15 object-cover"
                    />
                  ) : (
                    <span className="mono ml-auto shrink-0 rounded border border-white/[0.08] bg-white/[0.03] px-1.5 py-0.5 text-[10px] font-semibold text-white/60">
                      {driver.countryCode}
                    </span>
                  )}
                </div>

                <div className="mt-1 flex items-center gap-1.5 text-xs text-white/65">
                  {teamLogo ? (
                    <img
                      src={teamLogo}
                      alt={team.shortName}
                      className="h-4 w-4 shrink-0 rounded-sm object-contain"
                      loading="lazy"
                    />
                  ) : (
                    <span
                      className="mono inline-grid h-4 w-4 shrink-0 place-items-center rounded-sm border border-white/15 bg-white/[0.06] text-[8px] font-bold uppercase text-white/75"
                      aria-hidden="true"
                    >
                      {team.shortName.slice(0, 1)}
                    </span>
                  )}
                  <span className="truncate">{team.shortName}</span>
                </div>

                <div className="mt-3 flex items-center gap-2">
                  <span
                    className="mono grid h-10 w-10 place-items-center rounded border text-lg font-black"
                    style={{
                      borderColor: withAlpha(team.color, 0.55),
                      background: withAlpha(team.color, 0.16),
                    }}
                  >
                    #{driver.number}
                  </span>
                  <div>
                    <div className="text-[10px] uppercase tracking-wider text-white/45">
                      Position
                    </div>
                    <div className="mono text-xl font-black leading-none">
                      {ordinal(driverRow.pos)}
                    </div>
                  </div>
                </div>

                <div className="mt-3 flex items-center justify-between border-t border-white/[0.06] pt-2 text-[10px] uppercase tracking-wider text-white/45">
                  <span>Gap to Leader</span>
                  <span className="mono text-white/80">{driverRow.gap}</span>
                </div>
              </div>
            </div>

            {/* Historical career record — strictly separated from live/replay state */}
            <div className="mt-3 rounded border border-white/[0.07] bg-[#070d19] p-2.5">
              <div className="mb-1.5 flex items-center justify-between gap-2">
                <span className="text-[9px] font-semibold uppercase tracking-wider text-white/45">
                  Historical ({careerYearsLabel})
                </span>
                <span className="rounded border border-white/10 bg-white/[0.04] px-1.5 py-0.5 text-[8px] font-semibold uppercase tracking-wider text-white/50">
                  Career
                </span>
              </div>
              <div className="grid grid-cols-4 gap-1.5 text-center">
                <div>
                  <div className="text-[9px] uppercase text-white/40">Starts</div>
                  <div className="mono text-xs font-bold text-white/90">
                    {careerStat ? careerStat.starts : "—"}
                  </div>
                </div>
                <div>
                  <div className="text-[9px] uppercase text-white/40">Wins</div>
                  <div className="mono text-xs font-bold text-white/90">
                    {careerStat ? careerStat.wins : "—"}
                  </div>
                </div>
                <div>
                  <div className="text-[9px] uppercase text-white/40">Podiums</div>
                  <div className="mono text-xs font-bold text-white/90">
                    {careerStat ? careerStat.podiums : "—"}
                  </div>
                </div>
                <div>
                  <div className="text-[9px] uppercase text-white/40">Poles</div>
                  <div className="mono text-xs font-bold text-white/90">
                    {careerStat ? careerStat.poles : "—"}
                  </div>
                </div>
              </div>
              <div className="mt-2 border-t border-white/[0.06] pt-2">
                <div className="mb-1 flex items-center justify-between gap-2 text-[9px]">
                  <span className="truncate font-semibold uppercase tracking-wider text-white/50">
                    At {liveCircuit.locality} (1950–2025)
                  </span>
                  {circuitHistory ? (
                    <span className="mono shrink-0 text-white/50">
                      {circuitHistory.starts} {circuitHistory.starts === 1 ? "start" : "starts"}
                    </span>
                  ) : (
                    <span className="mono shrink-0 text-white/35">No prior start</span>
                  )}
                </div>
                {circuitHistory ? (
                  <div className="grid grid-cols-5 gap-1 text-center">
                    <div>
                      <div className="text-[8px] uppercase text-white/40">Wins</div>
                      <div className="mono text-[11px] font-bold text-white/90">
                        {circuitHistory.wins}
                      </div>
                    </div>
                    <div>
                      <div className="text-[8px] uppercase text-white/40">Pods</div>
                      <div className="mono text-[11px] font-bold text-white/90">
                        {circuitHistory.podiums}
                      </div>
                    </div>
                    <div>
                      <div className="text-[8px] uppercase text-white/40">Best</div>
                      <div className="mono text-[11px] font-bold text-emerald-300">
                        {circuitHistory.bestFinish !== null ? `P${circuitHistory.bestFinish}` : "—"}
                      </div>
                    </div>
                    <div>
                      <div className="text-[8px] uppercase text-white/40">Grid</div>
                      <div className="mono text-[11px] font-bold text-white/90">
                        {circuitHistory.bestGrid !== null ? `P${circuitHistory.bestGrid}` : "—"}
                      </div>
                    </div>
                    <div>
                      <div className="text-[8px] uppercase text-white/40">Pts</div>
                      <div className="mono text-[11px] font-bold text-sky-300">
                        {circuitHistory.points}
                      </div>
                    </div>
                  </div>
                ) : null}
              </div>
            </div>
          </Panel>

          {/* COCKPIT TELEMETRY GAUGE (Synced to effectiveTimeMs) */}
          <Panel
            title={`COCKPIT TELEMETRY · ${liveCircuit.locality.toUpperCase()}`}
            icon={<Gauge className="h-3.5 w-3.5 text-[#e10600]" />}
            action={
              <div className="flex items-center gap-2">
                {circuitFlag && (
                  <img
                    src={circuitFlag}
                    alt={liveCircuit.country}
                    className="h-3 w-4 rounded-[1px] border border-white/15 object-cover"
                  />
                )}
                <span className="mono text-[10px] font-bold text-white/65">
                  TOP {windowTopSpeed !== null ? formatSpeedUnit(windowTopSpeed, units) : "—"} · AVG{" "}
                  {windowAvgSpeed !== null ? formatSpeedUnit(windowAvgSpeed, units) : "—"}
                </span>
              </div>
            }
            className="border-white/[0.08] bg-[#0a101d] lg:col-span-5"
          >
            <CockpitTelemetryGauge
              speed={activeSpeedConverted}
              unitLabel={units === "imperial" ? "MPH" : "KM/H"}
              gear={activeGear}
              rpm={activeRpm}
              throttle={activeThrottle}
              brake={activeBrake}
              lap={activeLapNumber}
              totalLaps={totalLaps}
              animationsEnabled={animationsEnabled}
            />

            <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-white/[0.08] pt-3 text-xs">
              <div className="flex flex-wrap items-center gap-2">
                <span className="mono rounded border border-white/[0.08] bg-[#070d19] px-2 py-0.5 text-[10px] font-semibold text-white/75">
                  THR:{" "}
                  <strong className="text-[#22c55e]">
                    {displaySample ? `${Math.round(displayThrottle)}%` : "—"}
                  </strong>
                </span>
                <span className="mono rounded border border-white/[0.08] bg-[#070d19] px-2 py-0.5 text-[10px] font-semibold text-white/75">
                  BRK:{" "}
                  <strong className={displayBrake > 0 ? "text-[#ef4444]" : "text-white/55"}>
                    {displaySample ? (displayBrake > 0 ? "ON" : "OFF") : "—"}
                  </strong>
                </span>
                <span
                  className="mono rounded border border-white/[0.08] bg-[#070d19] px-2 py-0.5 text-[10px] font-semibold text-white/75"
                  title="Measured official speed traps (OpenF1 /v1/laps), distinct from telemetry top speed"
                >
                  ST:{" "}
                  <strong className="text-sky-300">
                    {activeLapTraps?.st != null ? formatSpeedUnit(activeLapTraps.st, units) : "—"}
                  </strong>
                  <span className="mx-1 text-white/25">·</span>I1:{" "}
                  <strong className="text-white/90">
                    {activeLapTraps?.i1 != null ? convertSpeed(activeLapTraps.i1, units) : "—"}
                  </strong>
                  <span className="mx-1 text-white/25">·</span>I2:{" "}
                  <strong className="text-white/90">
                    {activeLapTraps?.i2 != null ? convertSpeed(activeLapTraps.i2, units) : "—"}
                  </strong>
                </span>
              </div>

              {/* Seek-only lap selector (never overrides master play/pause clock) */}
              {viewMode !== "live" && driverTimeline && driverTimeline.laps.length > 0 && (
                <label className="flex items-center gap-1.5 text-[10px] uppercase tracking-wider text-white/50">
                  <span>Seek Lap</span>
                  <select
                    value={activeLapNumber}
                    onChange={(e) => seekToLap(Number(e.target.value), activeCode)}
                    aria-label="Seek replay to lap start"
                    className="mono rounded border border-white/[0.12] bg-[#070d19] px-2 py-1 text-[11px] text-white [color-scheme:dark]"
                  >
                    {driverTimeline.laps.map((l) => (
                      <option key={l.lap} value={l.lap}>
                        Lap {l.lap}
                      </option>
                    ))}
                  </select>
                </label>
              )}
            </div>

            {telemetryLoading && !liveSample && (
              <div className="mt-2 text-[10px] text-white/45">Loading telemetry stream…</div>
            )}
          </Panel>

          {/* TYRE & STINT STATUS (Honest feed audit: compound + stint age + pit stops only) */}
          <Panel
            title="TYRE & STINT STATUS"
            action={
              <span
                className="grid h-5 w-5 place-items-center rounded-full text-[10px] font-black"
                style={{ background: tyreMeta.color, color: tyreMeta.textColor }}
                title={tyreMeta.label}
              >
                {tyreMeta.letter}
              </span>
            }
            className="border-white/[0.08] bg-[#0a101d] lg:col-span-4"
          >
            <div className="grid grid-cols-3 gap-2">
              <div className="rounded border border-white/[0.07] bg-[#070d19] p-2.5">
                <div className="text-[9px] uppercase tracking-wider text-white/45">Compound</div>
                <div className="mono mt-1 text-sm font-black" style={{ color: tyreMeta.color }}>
                  {tyreMeta.label.toUpperCase()}
                </div>
              </div>
              <div className="rounded border border-white/[0.07] bg-[#070d19] p-2.5">
                <div className="text-[9px] uppercase tracking-wider text-white/45">Stint Age</div>
                <div className="mono mt-1 text-sm font-black">
                  {driverRow.tyreAge}{" "}
                  <span className="text-[10px] font-normal text-white/50">LAPS</span>
                </div>
              </div>
              <div className="rounded border border-white/[0.07] bg-[#070d19] p-2.5">
                <div className="text-[9px] uppercase tracking-wider text-white/45">Pit Stops</div>
                <div className="mono mt-1 text-sm font-black">{driverRow.pitStops}</div>
              </div>
            </div>

            {visibleStints.length > 0 && (
              <div className="mt-3">
                <div className="mb-1.5 text-[10px] uppercase tracking-wider text-white/45">
                  Stints Completed / Active
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {visibleStints.map((seg, i) => {
                    const meta = getTyre(parseTyreCompound(seg.compound));
                    return (
                      <span
                        key={`${seg.startLap}-${i}`}
                        className={cn(
                          "mono inline-flex items-center gap-1 rounded border px-2 py-0.5 text-[10px] font-semibold",
                          seg.isCurrent
                            ? "border-white/25 bg-white/[0.08] text-white"
                            : "border-white/[0.08] bg-[#070d19] text-white/70",
                        )}
                      >
                        <span
                          className="inline-block h-2 w-2 rounded-full"
                          style={{ background: meta.color }}
                        />
                        {meta.letter} · L{seg.startLap}–{seg.endLap} ({seg.lapCount}L)
                      </span>
                    );
                  })}
                </div>
              </div>
            )}

            {carImg && (
              <div className="mt-3 flex items-center justify-center rounded border border-white/[0.06] bg-[#070d19] px-3 py-2">
                <img
                  src={carImg}
                  alt={team.shortName}
                  className="h-14 w-auto object-contain opacity-90"
                  loading="lazy"
                />
              </div>
            )}
          </Panel>
        </div>

        {/* Middle Row: Lap Times & Gaps / Sectors / Rolling Speed & Throttle Trace / Live Track Pos */}
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-12">
          <Panel
            title="LAP TIMES & GAPS"
            className="border-white/[0.08] bg-[#0a101d] lg:col-span-3"
          >
            <dl className="space-y-2 text-xs">
              <div className="flex justify-between">
                <dt className="text-white/55">LAST LAP</dt>
                <dd className="mono font-bold text-[#a855f7]">{driverRow.lastLap}</dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-white/55">BEST LAP</dt>
                <dd className="mono font-bold">{driverRow.bestLap}</dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-white/55">DELTA TO BEST</dt>
                <dd className="mono font-bold text-[#ffd60a]">{deltaToBest}</dd>
              </div>
              <div className="flex justify-between border-t border-white/[0.08] pt-2">
                <dt className="text-white/55">GAP TO LEADER</dt>
                <dd className="mono font-bold">{driverRow.gap}</dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-white/55">AHEAD</dt>
                <dd className="mono font-bold text-[#e10600]">
                  {aheadRow ? `${driverRow.interval} (${aheadRow.code})` : "LEADER"}
                </dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-white/55">BEHIND</dt>
                <dd className="mono font-bold text-[#ff8700]">
                  {behindRow ? `${behindRow.interval} (${behindRow.code})` : "—"}
                </dd>
              </div>
              <div className="flex justify-between border-t border-white/[0.08] pt-2">
                <dt className="text-white/55">LAPS COMPLETED</dt>
                <dd className="mono font-bold">
                  {driverRow.lapsCompleted} / {totalLaps}
                </dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-white/55">GRID → NOW</dt>
                <dd className="mono font-bold">
                  P{driverRow.gridPos} → P{driverRow.pos}
                </dd>
              </div>
            </dl>
          </Panel>

          <Panel
            title={
              rivalRow
                ? `SECTOR TIMING (${driver.code} vs ${rivalRow.code})`
                : `SECTOR TIMING (${driver.code})`
            }
            className="border-white/[0.08] bg-[#0a101d] lg:col-span-3"
          >
            <SectorComparison sectors={sectorRows} labelA={driver.code} labelB={rivalRow?.code} />
            {visibleDriverPitStops.length > 0 && (
              <div className="mt-3 border-t border-white/[0.08] pt-2">
                <div className="mb-1 text-[10px] uppercase tracking-wider text-white/45">
                  Pit Stops So Far
                </div>
                <div className="space-y-1">
                  {visibleDriverPitStops.map((ps) => (
                    <div
                      key={ps.id}
                      className="mono flex items-center justify-between text-[11px] text-white/75"
                    >
                      <span>
                        Stop #{ps.stopNumber} · Lap {ps.lap}
                      </span>
                      <span className="text-white/55">
                        {ps.pitLaneSec !== null ? `${ps.pitLaneSec.toFixed(1)}s lane` : "—"}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </Panel>

          <Panel
            title={`ROLLING TRACE · 90S (${units === "imperial" ? "MPH" : "KM/H"} / THR %)`}
            className="border-white/[0.08] bg-[#0a101d] lg:col-span-3"
          >
            {tracePoints.length > 1 ? (
              <LapComparison
                data={tracePoints}
                labelA={units === "imperial" ? "MPH" : "KM/H"}
                labelB="THR %"
                colorA={team.color}
                colorB={SEMANTIC_COLORS.success}
                height={152}
              />
            ) : (
              <div className="grid h-[152px] place-items-center text-center text-xs text-white/45">
                {telemetryLoading
                  ? "Loading telemetry trace…"
                  : "Waiting for telemetry samples at current clock…"}
              </div>
            )}
          </Panel>

          <Panel
            title="TRACK POSITION"
            icon={<MapPin className="h-3.5 w-3.5 text-sky-400" />}
            className="border-white/[0.08] bg-[#0a101d] lg:col-span-3"
          >
            {trackPolyline ? (
              <div className="relative h-[152px] w-full rounded border border-white/[0.06] bg-[#070d19]">
                <svg
                  viewBox="0 0 100 100"
                  className="h-full w-full"
                  aria-label="Track position map"
                >
                  <polyline
                    points={trackPolyline}
                    fill="none"
                    stroke="rgba(255,255,255,0.18)"
                    strokeWidth="2.4"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                  {trackPointPct && (
                    <>
                      <circle
                        cx={trackPointPct.xPct}
                        cy={trackPointPct.yPct}
                        r="4.2"
                        fill={withAlpha(team.color, 0.35)}
                      />
                      <circle
                        cx={trackPointPct.xPct}
                        cy={trackPointPct.yPct}
                        r="2.4"
                        fill={team.color}
                        stroke="#ffffff"
                        strokeWidth="0.8"
                      />
                    </>
                  )}
                </svg>
                <div className="mono absolute bottom-1.5 right-2 rounded bg-black/55 px-1.5 py-0.5 text-[9px] text-white/70">
                  {driver.code} · P{driverRow.pos}
                </div>
              </div>
            ) : (
              <div className="grid h-[152px] place-items-center text-xs text-white/45">
                Track outline unavailable for this round.
              </div>
            )}
          </Panel>
        </div>

        {/* Balanced 3-Column Real Data Row: Team Radio | FIA PU Usage | Weather & Track */}
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
          <Panel
            title={`TEAM RADIO · ${driver.code}`}
            icon={<Radio className="h-3.5 w-3.5 text-sky-400" />}
            action={
              <div className="flex items-center gap-2 rounded border border-white/[0.08] bg-[#070d19] px-2 py-1">
                <button
                  type="button"
                  onClick={() => setRadioMuted(!radioMuted)}
                  className="text-white/70 transition-colors hover:text-white"
                  aria-label={radioMuted ? "Unmute team radio" : "Mute team radio"}
                >
                  {radioMuted || radioVolume === 0 ? (
                    <VolumeX className="h-3.5 w-3.5 text-white/40" />
                  ) : (
                    <Volume2 className="h-3.5 w-3.5 text-sky-400" />
                  )}
                </button>
                <input
                  type="range"
                  min={0}
                  max={2}
                  step={0.05}
                  value={radioMuted ? 0 : radioVolume}
                  onChange={(e) => setRadioVolume(Number(e.target.value))}
                  aria-label="Team radio volume boost"
                  className="h-1 w-16 cursor-pointer appearance-none rounded-full bg-white/15 accent-sky-400"
                />
                <span className="mono w-8 text-right text-[10px] text-white/60 tabular-nums">
                  {radioMuted ? "0%" : `${Math.round(radioVolume * 100)}%`}
                </span>
              </div>
            }
            className="border-white/[0.08] bg-[#0a101d] lg:col-span-5"
          >
            {driverRadioClips.length === 0 ? (
              <div className="py-5 text-center text-xs text-white/45">
                No team radio messages received for {driver.code} up to this point in the replay.
              </div>
            ) : (
              <div className="dark-scroll max-h-48 space-y-2 overflow-y-auto pr-1">
                {driverRadioClips.map((clip) => {
                  const isPlayingThis = playingRadioId === clip.id;
                  const hasAudio = Boolean(clip.audioUrl && clip.audioUrl.trim());
                  const unavailable = !hasAudio || Boolean(failedClipIds[clip.id]);

                  return (
                    <div
                      key={clip.id}
                      className={cn(
                        "flex flex-wrap items-center justify-between gap-2 rounded border px-3 py-2 text-xs transition-colors",
                        isPlayingThis
                          ? "border-sky-500/50 bg-sky-500/10"
                          : "border-white/[0.07] bg-[#070d19]",
                      )}
                    >
                      <div className="flex min-w-0 items-center gap-2.5">
                        {teamLogo ? (
                          <img
                            src={teamLogo}
                            alt={team.shortName}
                            className="h-3.5 w-3.5 shrink-0 object-contain"
                            loading="lazy"
                          />
                        ) : null}
                        <span className="mono font-bold text-white">{clip.code}</span>
                        <span className="mono text-[11px] text-white/55">{clip.timeLabel}</span>
                      </div>

                      <div className="flex items-center gap-2">
                        {unavailable ? (
                          <span className="rounded border border-white/10 bg-white/[0.04] px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-white/45">
                            Audio unavailable
                          </span>
                        ) : (
                          <button
                            type="button"
                            onClick={() =>
                              isPlayingThis
                                ? stopRadio()
                                : playRadioClip(clip, { auto: false, toggleIfSame: true })
                            }
                            className={cn(
                              "inline-flex items-center gap-1 rounded border px-2.5 py-1 text-[10px] font-bold uppercase tracking-wider transition-colors",
                              isPlayingThis
                                ? "border-sky-400/60 bg-sky-500/20 text-sky-200 hover:bg-sky-500/30"
                                : "border-white/15 bg-white/[0.05] text-white/85 hover:bg-white/10",
                            )}
                          >
                            {isPlayingThis ? (
                              <>
                                <Square className="h-2.5 w-2.5 fill-current" />
                                Stop
                              </>
                            ) : (
                              <>
                                <Play className="h-2.5 w-2.5 fill-current" />
                                Play
                              </>
                            )}
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </Panel>

          <Panel
            title={`PU COMPONENTS USED (FIA) · ${driver.code}`}
            icon={<Cpu className="h-3.5 w-3.5 text-[#e10600]" />}
            action={
              driverPuUsage.report ? (
                <a
                  href={driverPuUsage.report.sourceUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="mono inline-flex items-center gap-1 text-[10px] font-semibold text-sky-300 hover:text-sky-200"
                >
                  R{String(driverPuUsage.report.round).padStart(2, "0")} ·{" "}
                  {driverPuUsage.report.reportDate ?? "—"}
                  <ExternalLink className="h-2.5 w-2.5" />
                </a>
              ) : (
                <span className="mono text-[10px] font-semibold text-amber-300">
                  Missing document
                </span>
              )
            }
            className="border-white/[0.08] bg-[#0a101d] lg:col-span-4"
          >
            {driverPuUsage.row && driverPuUsage.report ? (
              <div className="space-y-2">
                {driverPuUsage.exactRoundStatus === "missing_document" && (
                  <div className="rounded border border-amber-500/30 bg-amber-500/10 px-2.5 py-1.5 text-[10px] text-amber-200">
                    R{String(roundNum).padStart(2, "0")} missing — showing prior R
                    {String(driverPuUsage.report.round).padStart(2, "0")} snapshot.
                  </div>
                )}
                <div className="grid grid-cols-4 gap-1.5">
                  {PU_COMPONENTS.map((comp) => {
                    const val = driverPuUsage.row!.counts[comp];
                    return (
                      <div
                        key={comp}
                        className="rounded border border-white/[0.07] bg-[#070d19] px-2 py-2 text-center"
                      >
                        <div className="font-mono text-[8.5px] font-bold uppercase text-white/45">
                          {comp}
                        </div>
                        <div
                          className={cn(
                            "mono mt-0.5 text-base font-black tabular-nums",
                            val >= 6 ? "text-red-300" : val >= 4 ? "text-amber-300" : "text-white",
                          )}
                        >
                          {val}
                        </div>
                      </div>
                    );
                  })}
                </div>
                <div className="text-[9.5px] text-white/40">
                  Cumulative as of {driverPuUsage.report.reportDate}{" "}
                  {driverPuUsage.report.reportTime ?? ""}.
                </div>
              </div>
            ) : (
              <div className="py-5 text-center text-xs text-amber-200/80">
                No FIA PU usage report available at or before R{String(roundNum).padStart(2, "0")}.
              </div>
            )}
          </Panel>

          <Panel
            title="WEATHER & TRACK"
            action={
              liveWeather ? (
                <span
                  className={cn(
                    "inline-flex items-center gap-1 rounded border px-1.5 py-0.5 mono text-[10px] font-bold",
                    liveWeather.rainfall > 0
                      ? "border-sky-400/40 bg-sky-500/20 text-sky-300"
                      : "border-emerald-500/30 bg-emerald-500/10 text-[#22c55e]",
                  )}
                >
                  {liveWeather.rainfall > 0 && <CloudRain className="h-3 w-3" />}
                  {liveWeather.rainfall > 0 ? "WET / RAIN" : "DRY"}
                </span>
              ) : (
                <span className="mono text-[10px] font-bold text-white/40">—</span>
              )
            }
            className="border-white/[0.08] bg-[#0a101d] lg:col-span-3"
          >
            {liveWeather ? (
              <dl className="space-y-2 text-xs">
                <div className="flex items-center justify-between">
                  <dt className="flex items-center gap-1.5 text-white/55">
                    <Thermometer className="h-3.5 w-3.5 text-sky-400" />
                    Air Temp
                  </dt>
                  <dd className="mono font-bold">{formatTempUnit(liveWeather.airTemp, units)}</dd>
                </div>
                <div className="flex items-center justify-between">
                  <dt className="flex items-center gap-1.5 text-white/55">
                    <Thermometer className="h-3.5 w-3.5 text-[#ff8700]" />
                    Track Temp
                  </dt>
                  <dd className="mono font-bold">{formatTempUnit(liveWeather.trackTemp, units)}</dd>
                </div>
                <div className="flex items-center justify-between">
                  <dt className="flex items-center gap-1.5 text-white/55">
                    <Droplets className="h-3.5 w-3.5 text-[#00d5ff]" />
                    Humidity
                  </dt>
                  <dd className="mono font-bold">{Math.round(liveWeather.humidity)}%</dd>
                </div>
                <div className="flex items-center justify-between">
                  <dt className="flex items-center gap-1.5 text-white/55">
                    <CloudRain className="h-3.5 w-3.5 text-[#00d5ff]" />
                    Rainfall
                  </dt>
                  <dd
                    className={cn(
                      "mono font-bold",
                      liveWeather.rainfall > 0 ? "text-sky-300" : "text-white",
                    )}
                  >
                    {liveWeather.rainfall > 0 ? "WET / RAIN" : "No"}
                  </dd>
                </div>
                <div className="flex items-center justify-between">
                  <dt className="flex items-center gap-1.5 text-white/55">
                    <Wind className="h-3.5 w-3.5 text-white/60" />
                    Wind
                  </dt>
                  <dd className="mono font-bold">
                    {formatWindUnit(liveWeather.windSpeed, liveWeather.windDirection, units)}
                  </dd>
                </div>
              </dl>
            ) : (
              <div className="py-6 text-center text-xs text-white/45">
                Weather telemetry unavailable for this timestamp.
              </div>
            )}
          </Panel>
        </div>

        {/* Full 2026 Grid Driver Selector */}
        <Panel
          title="DRIVER SELECTOR (2026 GRID)"
          icon={<ChevronRight className="h-3.5 w-3.5 text-[#e10600]" />}
          action={
            <span className="mono text-[10px] text-white/55">
              SELECTED: <strong className="text-white">{driver.code}</strong> · P{driverRow.pos}
            </span>
          }
          className="border-white/[0.08] bg-[#0a101d]"
        >
          <DriverSelector
            drivers={orderedDrivers}
            selected={driver.code}
            onSelect={handleSelectDriver}
            orientation="horizontal"
            className="pb-1"
          />
        </Panel>
      </div>

      <ReplayTransportBar />
    </div>
  );
}
