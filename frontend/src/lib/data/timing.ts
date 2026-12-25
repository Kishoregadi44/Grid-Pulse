// =============================================================================
// Grid Pulse — Race Classification & Timing (Real 2026 Data)
// =============================================================================

import { CarState, TyreCompound } from "./types";
import type { DriverCode, TimingRow } from "./types";
import season2026Json from "./generated/season2026.json";

interface RawTimingRow {
  position: number;
  code: string;
  gap: string;
  interval: string;
  tyre: string;
  tyreAge: number;
  pitStops: number;
  lastLap: string;
  bestLap: string;
  sector1: string;
  sector2: string;
  sector3: string;
  drs: boolean;
  state: string;
}

interface RawRound {
  round: number;
  classification: RawTimingRow[];
  fastestLap?: { code: string; time: string } | null;
  totalPitStops?: number;
}

const rawPayload = season2026Json as {
  featuredRound?: number;
  rounds: RawRound[];
};

const featuredRound =
  rawPayload.rounds.find((r) => r.round === (rawPayload.featuredRound ?? 23)) ??
  rawPayload.rounds[rawPayload.rounds.length - 1];

function toTyreCompound(raw: string): TyreCompound {
  switch (raw.toUpperCase()) {
    case "S":
      return TyreCompound.Soft;
    case "H":
      return TyreCompound.Hard;
    case "I":
      return TyreCompound.Intermediate;
    case "W":
      return TyreCompound.Wet;
    default:
      return TyreCompound.Medium;
  }
}

function toCarState(raw: string): CarState {
  if (raw === "pit") return CarState.InPit;
  if (raw === "out") return CarState.Out;
  return CarState.Running;
}

export const LIVE_TIMING: readonly TimingRow[] = (featuredRound?.classification ?? []).map(
  (row) => ({
    position: row.position,
    code: row.code as DriverCode,
    gap: row.gap,
    interval: row.interval,
    tyre: toTyreCompound(row.tyre),
    tyreAge: row.tyreAge,
    pitStops: row.pitStops,
    lastLap: row.lastLap,
    bestLap: row.bestLap,
    sector1: row.sector1,
    sector2: row.sector2,
    sector3: row.sector3,
    drs: row.drs,
    state: toCarState(row.state),
  }),
);

export const FASTEST_LAP: { code: TimingRow["code"]; time: string } = featuredRound?.fastestLap
  ? { code: featuredRound.fastestLap.code as DriverCode, time: featuredRound.fastestLap.time }
  : { code: LIVE_TIMING[0]?.code ?? "ANT", time: LIVE_TIMING[0]?.bestLap ?? "—" };

export const TOTAL_PIT_STOPS: number =
  featuredRound?.totalPitStops ?? LIVE_TIMING.reduce((sum, row) => sum + row.pitStops, 0);
