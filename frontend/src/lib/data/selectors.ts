// =============================================================================
// Grid Pulse — Derived Selectors (Real 2026 Season Data)
// =============================================================================

import { DRIVERS } from "./drivers";
import { TEAMS } from "./teams";
import { CONSTRUCTOR_STANDINGS, DRIVER_STANDINGS } from "./standings";
import { LIVE_TIMING } from "./timing";
import { OVERTAKE_BATTLES, WIN_PREDICTIONS } from "./race-control";
import season2026Json from "./generated/season2026.json";
import type {
  ConstructorStanding,
  Driver,
  DriverCode,
  DriverStanding,
  OvertakeBattle,
  Team,
  TeamId,
  TimingRow,
  WinPrediction,
} from "./types";

export interface DriverStandingView extends DriverStanding {
  driver: Driver;
  team: Team;
}

export interface ConstructorStandingView extends ConstructorStanding {
  team: Team;
}

export interface TimingView extends TimingRow {
  driver: Driver;
  team: Team;
}

export interface WinPredictionView extends WinPrediction {
  driver: Driver;
  team: Team;
}

export interface OvertakeBattleView extends OvertakeBattle {
  attackerDriver: Driver;
  defenderDriver: Driver;
  attackerTeam: Team;
  defenderTeam: Team;
}

export function resolveDriverSafe(code: string): Driver {
  const known = DRIVERS[code as DriverCode];
  if (known) return known;
  const analytics = (
    season2026Json as {
      driverAnalytics?: Record<
        string,
        {
          firstName?: string;
          lastName?: string;
          fullName?: string;
          number?: number;
          teamId?: TeamId;
        }
      >;
    }
  ).driverAnalytics?.[code];
  return {
    code: code as DriverCode,
    firstName: analytics?.firstName ?? code,
    lastName: analytics?.lastName ?? code,
    fullName: analytics?.fullName ?? code,
    number: analytics?.number ?? 0,
    teamId: analytics?.teamId ?? "haas",
    nationality: "—",
    country: "—",
    countryCode: "FIA",
    flag: "🏁",
  };
}

export const driverStandingsView: readonly DriverStandingView[] = DRIVER_STANDINGS.map((row) => {
  const driver = resolveDriverSafe(row.code);
  return { ...row, driver, team: TEAMS[driver.teamId] };
});

export const constructorStandingsView: readonly ConstructorStandingView[] =
  CONSTRUCTOR_STANDINGS.map((row) => ({ ...row, team: TEAMS[row.teamId] }));

export const timingView: readonly TimingView[] = LIVE_TIMING.map((row) => {
  const driver = resolveDriverSafe(row.code);
  return { ...row, driver, team: TEAMS[driver.teamId] };
});

export const winPredictionsView: readonly WinPredictionView[] = WIN_PREDICTIONS.map((row) => {
  const driver = resolveDriverSafe(row.code);
  return { ...row, driver, team: TEAMS[driver.teamId] };
});

export const overtakeBattlesView: readonly OvertakeBattleView[] = OVERTAKE_BATTLES.map((row) => {
  const attackerDriver = resolveDriverSafe(row.attacker);
  const defenderDriver = resolveDriverSafe(row.defender);
  return {
    ...row,
    attackerDriver,
    defenderDriver,
    attackerTeam: TEAMS[attackerDriver.teamId],
    defenderTeam: TEAMS[defenderDriver.teamId],
  };
});

export function gapToLeader(standings: readonly { points: number }[], index: number): number {
  if (standings.length === 0) return 0;
  return standings[0].points - standings[index].points;
}

export const CHAMPIONSHIP_LEADER: DriverStandingView = driverStandingsView[0];
export const CONSTRUCTOR_LEADER: ConstructorStandingView = constructorStandingsView[0];
export const DRIVER_TITLE_GAP: number = gapToLeader(DRIVER_STANDINGS, 1);
export const CONSTRUCTOR_TITLE_GAP: number =
  CONSTRUCTOR_STANDINGS.length > 1
    ? CONSTRUCTOR_STANDINGS[0].points - CONSTRUCTOR_STANDINGS[1].points
    : 0;

export interface SeasonHighlight {
  label: string;
  value: string;
  holderCode: DriverCode;
  holderName: string;
}

const rawHighlights = (
  season2026Json as {
    highlights: Array<{ label: string; value: string; holderCode: string }>;
  }
).highlights;

export const SEASON_HIGHLIGHTS: readonly SeasonHighlight[] = rawHighlights.map((h) => {
  const code = h.holderCode as DriverCode;
  return {
    label: h.label,
    value: h.value,
    holderCode: code,
    holderName: DRIVERS[code]?.fullName ?? code,
  };
});
