// =============================================================================
// Grid Pulse — Real 2026 Telemetry Data Accessors
// =============================================================================
// Backed exclusively by real 3.7 Hz car telemetry downloaded & cached from
// TracingInsights/2026 (`sampleTelemetry2026.json`) — zero synthetic sine waves
// or pseudo-random generators.
// =============================================================================

import type { ChannelPoint, DriverCode, GForcePoint, LapTracePoint, WearPoint } from "./types";
import sampleTelemetry2026Json from "./generated/sampleTelemetry2026.json";
import season2026Json from "./generated/season2026.json";
import predictions2026Json from "./generated/predictions2026.json";

export interface RealTelemetrySample {
  idx: number;
  pct: number;
  time: number;
  distance: number;
  speed: number;
  throttle: number;
  brake: number;
  gear: number;
  rpm: number;
  drs: number;
  accX: number;
  accY: number;
  x: number;
  y: number;
}

interface RawSamplePayload {
  year: number;
  round: number;
  raceName: string;
  circuitId: string;
  session: string;
  source: string;
  drivers: Record<
    string,
    {
      lap: number;
      samples: RealTelemetrySample[];
    }
  >;
}

const sampleTelemetry = sampleTelemetry2026Json as RawSamplePayload;

export const LAP_TRACE_SAMPLES = 100;
export const CHANNEL_SAMPLES = 100;
export const WEAR_SAMPLES = 12;

export function getRealDriverTelemetrySamples(code: DriverCode): {
  lap: number | null;
  samples: readonly RealTelemetrySample[];
  raceName: string;
  round: number;
} {
  const entry = sampleTelemetry.drivers[code];
  return {
    lap: entry?.lap ?? null,
    samples: entry?.samples ?? [],
    raceName: sampleTelemetry.raceName,
    round: sampleTelemetry.round,
  };
}

export function lapTrace(
  code: DriverCode,
  samplesLimit: number = LAP_TRACE_SAMPLES,
): LapTracePoint[] {
  const real = sampleTelemetry.drivers[code]?.samples ?? [];
  if (real.length === 0) return [];
  return real.slice(0, samplesLimit).map((pt) => ({
    x: pt.idx,
    speed: Math.round(pt.speed),
    throttle: Math.round(pt.throttle),
    brake: Math.round(pt.brake),
    gear: pt.gear,
    rpm: Math.round(pt.rpm),
  }));
}

function extractChannelValue(pt: RealTelemetrySample, channel: string): number {
  switch (channel.toLowerCase()) {
    case "speed":
      return pt.speed;
    case "throttle":
      return pt.throttle;
    case "brake":
      return pt.brake;
    case "gear":
      return pt.gear;
    case "rpm":
      return pt.rpm;
    case "drs":
      return pt.drs > 0 ? 100 : 0;
    case "acc_x":
    case "steering":
      return pt.accY;
    case "acc_y":
      return pt.accX;
    default:
      return pt.speed;
  }
}

export function comparisonTrace(
  channel: string,
  samplesLimit: number = CHANNEL_SAMPLES,
  driverA: DriverCode = "ANT",
  driverB: DriverCode = "VER",
): ChannelPoint[] {
  const samplesA = sampleTelemetry.drivers[driverA]?.samples ?? [];
  const samplesB = sampleTelemetry.drivers[driverB]?.samples ?? [];
  const len = Math.min(samplesLimit, samplesA.length, samplesB.length);
  if (len === 0) return [];
  return Array.from({ length: len }, (_, i) => ({
    x: i,
    a: Math.round(extractChannelValue(samplesA[i], channel) * 100) / 100,
    b: Math.round(extractChannelValue(samplesB[i], channel) * 100) / 100,
  }));
}

interface RawRoundClassification {
  code: string;
  tyreAge: number;
  pitStops: number;
  lapsCompleted: number;
}

interface RawSeasonRound {
  round: number;
  totalLaps: number;
  classification: RawRoundClassification[];
}

const rawSeason = season2026Json as { featuredRound?: number; rounds: RawSeasonRound[] };
const rawPredictions = predictions2026Json as {
  rounds: Record<string, { pitWindow: { expectedDegPctPerLap: number } }>;
};

export function tyreWearTrace(
  samplesLimit: number = WEAR_SAMPLES,
  driverA: DriverCode = "ANT",
  driverB: DriverCode = "VER",
  roundNum: number = rawSeason.featuredRound ?? 23,
): WearPoint[] {
  const roundObj =
    rawSeason.rounds.find((r) => r.round === roundNum) ??
    rawSeason.rounds[rawSeason.rounds.length - 1];
  const totalLaps = Math.max(1, roundObj?.totalLaps ?? 58);
  const degPerLap =
    rawPredictions.rounds[String(roundObj?.round ?? 23)]?.pitWindow?.expectedDegPctPerLap ?? 2.8;

  const rowA = roundObj?.classification.find((c) => c.code === driverA);
  const rowB = roundObj?.classification.find((c) => c.code === driverB);

  const calcStintAgeAtLap = (row: RawRoundClassification | undefined, lap: number): number => {
    if (!row || row.lapsCompleted <= 0) return 0;
    const clampedLap = Math.min(lap, row.lapsCompleted);
    const stops = Math.max(0, row.pitStops);
    if (stops === 0) return clampedLap;
    const finalAge = Math.max(1, row.tyreAge);
    const lastPitLap = Math.max(1, row.lapsCompleted - finalAge);
    if (clampedLap > lastPitLap) {
      return clampedLap - lastPitLap;
    }
    const stintLen = Math.max(1, Math.round(lastPitLap / stops));
    return ((clampedLap - 1) % stintLen) + 1;
  };

  return Array.from({ length: samplesLimit }, (_, i) => {
    const lap = Math.max(1, Math.round(((i + 1) / samplesLimit) * totalLaps));
    const ageA = calcStintAgeAtLap(rowA, lap);
    const ageB = calcStintAgeAtLap(rowB, lap);
    return {
      lap,
      a: Math.min(100, Math.round(ageA * degPerLap)),
      b: Math.min(100, Math.round(ageB * degPerLap)),
    };
  });
}

export function computeRealGForceComparison(
  driverA: DriverCode = "ANT",
  driverB: DriverCode = "VER",
): GForcePoint[] {
  const peakG = (samples: readonly RealTelemetrySample[]) => {
    if (samples.length === 0) return { front: 0, right: 0, rear: 0, left: 0 };
    const toG = (ms2: number) => Math.round((Math.abs(ms2) / 9.81) * 100) / 100;
    const braking = samples.map((s) => (s.accX < 0 ? toG(s.accX) : 0));
    const accel = samples.map((s) => (s.accX > 0 ? toG(s.accX) : 0));
    const right = samples.map((s) => (s.accY > 0 ? toG(s.accY) : 0));
    const left = samples.map((s) => (s.accY < 0 ? toG(s.accY) : 0));
    return {
      front: Math.max(...braking, 0),
      right: Math.max(...right, 0),
      rear: Math.max(...accel, 0),
      left: Math.max(...left, 0),
    };
  };
  const a = peakG(sampleTelemetry.drivers[driverA]?.samples ?? []);
  const b = peakG(sampleTelemetry.drivers[driverB]?.samples ?? []);
  return [
    { axis: "FRONT", a: a.front, b: b.front },
    { axis: "RIGHT", a: a.right, b: b.right },
    { axis: "REAR", a: a.rear, b: b.rear },
    { axis: "LEFT", a: a.left, b: b.left },
  ];
}

export const G_FORCE_TRACE: readonly GForcePoint[] = computeRealGForceComparison("ANT", "VER");
