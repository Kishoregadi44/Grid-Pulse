import raw from "./generated/dashboardDetails2026.json";
import { getRound2026, getRoundStandingsSnapshot } from "./season2026";
import type { TimelineLapDriverRow } from "./season2026";
import type { DriverCode, TeamId } from "./types";

export const CONTROL_CATEGORIES = [
  "All",
  "Stewards",
  "Track Limits",
  "Flags",
  "Track Status",
  "Pit Lane",
  "Infos",
] as const;
export type ControlCategory = (typeof CONTROL_CATEGORIES)[number];
export interface ControlEvent {
  id: string;
  time: string;
  timestamp: string;
  sessionTimeSec: number | null;
  message: string;
  flag: string;
  category: Exclude<ControlCategory, "All">;
}
export interface ScheduleSession {
  name: string;
  startUtc: string;
  trackOffset: string;
  source: string;
}
export interface QualifyingEntry {
  code: DriverCode;
  position: number;
  bestTime: string;
  bestSec: number | null;
  qSegment: number;
}
export interface RoundDetails {
  raceControl: ControlEvent[];
  sessions: ScheduleSession[];
  qualifying: QualifyingEntry[];
  sprintQualifying: QualifyingEntry[];
  pitStops: Array<{
    lap: number;
    code: DriverCode;
    stopNumber: number;
    durationSec: number | null;
    sessionTimeSec: number;
    compoundFrom: string;
    compoundTo: string;
  }>;
  trackStatus: { Time?: number[]; Status?: string[]; Message?: string[] };
  sessionStartTimeSec: number | null;
}
const details = raw as unknown as { rounds: Record<string, RoundDetails> };
export function getDashboardDetails(round: number): RoundDetails {
  return details.rounds[String(round)];
}

/** Current sprint points belong in the pre-race total; inactive season drivers stay visible. */
export function championshipAtLap(
  round: number,
  rows: readonly TimelineLapDriverRow[],
  final: boolean,
) {
  const current = getRound2026(round);
  const previous =
    round > 1
      ? getRoundStandingsSnapshot(round - 1)
      : { driverStandings: [], constructorStandings: [] };
  const scoring = [25, 18, 15, 12, 10, 8, 6, 4, 2, 1];
  const drivers = current.driverStandingsAfterRound
    .map((d) => {
      const prior = previous.driverStandings.find((p) => p.code === d.code);
      const row = rows.find((r) => r.code === d.code);
      const sprintGain = d.sprintPoints - (prior?.sprintPoints ?? 0);
      const liveGain = final
        ? d.racePoints - (prior?.racePoints ?? 0)
        : row && row.state !== "out"
          ? (scoring[row.pos - 1] ?? 0)
          : 0;
      return {
        code: d.code,
        points: final ? d.points : (prior?.points ?? 0) + sprintGain + liveGain,
        liveGain,
        wins: (prior?.wins ?? 0) + (row?.pos === 1 ? 1 : 0),
      };
    })
    .sort((a, b) => b.points - a.points || b.wins - a.wins);
  const teams = current.constructorStandingsAfterRound
    .map((t) => {
      const prior = previous.constructorStandings.find((p) => p.teamId === t.teamId);
      const liveGain = final
        ? t.racePoints - (prior?.racePoints ?? 0)
        : drivers.reduce(
            (sum, d) =>
              sum +
              (current.classification.find((c) => c.code === d.code)?.teamId === t.teamId
                ? d.liveGain
                : 0),
            0,
          );
      return {
        teamId: t.teamId as TeamId,
        points: final
          ? t.points
          : (prior?.points ?? 0) + t.sprintPoints - (prior?.sprintPoints ?? 0) + liveGain,
        liveGain,
      };
    })
    .sort((a, b) => b.points - a.points);
  return { drivers, teams };
}
