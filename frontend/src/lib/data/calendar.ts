// =============================================================================
// Grid Pulse — 2026 Race Calendar (Real TracingInsights/2026)
// =============================================================================

import { RaceStatus } from "./types";
import type { CalendarRound, CircuitId } from "./types";
import season2026Json from "./generated/season2026.json";

interface RawRound2026 {
  round: number;
  circuitId: string;
  name: string;
  date: string;
  dateRange: string;
  status: string;
  hasSprint: boolean;
}

const raw2026 = season2026Json as {
  featuredRound?: number;
  nextRaceTarget?: {
    round: number;
    name: string;
    dateIso: string;
    dateRange: string;
    circuitId: CircuitId;
  };
  rounds: RawRound2026[];
};

export const NEXT_RACE_TARGET = raw2026.nextRaceTarget ?? {
  round: 1,
  name: "Bahrain Grand Prix 2027",
  dateIso: "2027-03-14T17:30:00Z",
  dateRange: "Mar 12 – 14",
  circuitId: "bahrain" as CircuitId,
};

export const RACE_CALENDAR: readonly CalendarRound[] = raw2026.rounds.map((r) => ({
  round: r.round,
  circuitId: r.circuitId as CircuitId,
  name: r.name,
  date: r.date,
  dateRange: r.dateRange,
  status: r.status === "upcoming" ? RaceStatus.Upcoming : RaceStatus.Completed,
  hasSprint: r.hasSprint,
}));

export const ROUND_COUNT: number = RACE_CALENDAR.length;

const featuredRoundNum = raw2026.featuredRound ?? 23;

export const CURRENT_ROUND: CalendarRound =
  RACE_CALENDAR.find((round) => round.round === featuredRoundNum) ??
  RACE_CALENDAR[RACE_CALENDAR.length - 1];

export const NEXT_ROUND: CalendarRound = RACE_CALENDAR[RACE_CALENDAR.length - 1] ?? CURRENT_ROUND;

export function getRound(round: number): CalendarRound | undefined {
  return RACE_CALENDAR.find((entry) => entry.round === round);
}

export function getRoundsByStatus(status: RaceStatus): CalendarRound[] {
  return RACE_CALENDAR.filter((entry) => entry.status === status);
}
