// =============================================================================
// Grid Pulse — Session Manager (Real 2026 Featured Event)
// =============================================================================

import { CURRENT_ROUND } from "./calendar";
import { SessionType, TrackFlag } from "./types";
import type { SessionState, WeekendSession } from "./types";
import season2026Json from "./generated/season2026.json";

interface RawRound {
  round: number;
  totalLaps: number;
  hasSprint?: boolean;
  dateRange?: string;
}

const rawPayload = season2026Json as { featuredRound?: number; rounds: RawRound[] };
const featured = rawPayload.rounds.find((r) => r.round === CURRENT_ROUND.round);
const totalLaps = featured?.totalLaps ?? 58;

export const CURRENT_SESSION: SessionState = {
  type: SessionType.Race,
  label: "RACE",
  circuitId: CURRENT_ROUND.circuitId,
  round: CURRENT_ROUND.round,
  lap: totalLaps,
  totalLaps,
  flag: TrackFlag.Chequered,
  safetyCar: false,
  virtualSafetyCar: false,
  localTime: "17:00:00",
};

const STANDARD_WEEKEND_SCHEDULE: readonly WeekendSession[] = [
  { type: SessionType.Practice, label: "PRACTICE 1", day: "FRI", time: "12:30" },
  { type: SessionType.Practice, label: "PRACTICE 2", day: "FRI", time: "16:00" },
  { type: SessionType.Practice, label: "PRACTICE 3", day: "SAT", time: "11:30" },
  { type: SessionType.Qualifying, label: "QUALIFYING", day: "SAT", time: "15:00" },
  { type: SessionType.Race, label: "RACE", day: "SUN", time: "15:00" },
];

const SPRINT_WEEKEND_SCHEDULE: readonly WeekendSession[] = [
  { type: SessionType.Practice, label: "PRACTICE 1", day: "FRI", time: "12:30" },
  { type: SessionType.Qualifying, label: "SPRINT QUALIFYING", day: "FRI", time: "16:30" },
  { type: SessionType.Sprint, label: "SPRINT", day: "SAT", time: "12:00" },
  { type: SessionType.Qualifying, label: "QUALIFYING", day: "SAT", time: "16:00" },
  { type: SessionType.Race, label: "RACE", day: "SUN", time: "15:00" },
];

export function getWeekendSchedule(roundNum: number): readonly WeekendSession[] {
  const roundObj = rawPayload.rounds.find((r) => r.round === roundNum);
  return roundObj?.hasSprint ? SPRINT_WEEKEND_SCHEDULE : STANDARD_WEEKEND_SCHEDULE;
}

export const WEEKEND_SCHEDULE: readonly WeekendSession[] = getWeekendSchedule(CURRENT_ROUND.round);

export const SESSION_PROGRESS: number = CURRENT_SESSION.lap / CURRENT_SESSION.totalLaps;

export function isUnderCaution(session: SessionState = CURRENT_SESSION): boolean {
  return (
    session.safetyCar ||
    session.virtualSafetyCar ||
    session.flag === TrackFlag.Yellow ||
    session.flag === TrackFlag.Red
  );
}
