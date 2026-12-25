// =============================================================================
// Grid Pulse — Championship Standings (Real 2026 Data)
// =============================================================================

import type { ConstructorStanding, DriverCode, DriverStanding, TeamId } from "./types";
import season2026Json from "./generated/season2026.json";

interface Raw2026Payload {
  driverStandings: Array<{
    position: number;
    code: string;
    points: number;
    wins: number;
    podiums: number;
  }>;
  constructorStandings: Array<{
    position: number;
    teamId: string;
    points: number;
    wins: number;
  }>;
}

const raw2026 = season2026Json as Raw2026Payload;

function rankByPoints<T extends { points: number; position: number }>(rows: T[]): T[] {
  return [...rows]
    .sort((a, b) => b.points - a.points)
    .map((row, index) => ({ ...row, position: index + 1 }));
}

export const DRIVER_STANDINGS: readonly DriverStanding[] = rankByPoints(
  raw2026.driverStandings.map((row) => ({
    position: row.position,
    code: row.code as DriverCode,
    points: row.points,
    wins: row.wins,
    podiums: row.podiums,
  })),
);

export const CONSTRUCTOR_STANDINGS: readonly ConstructorStanding[] = rankByPoints(
  raw2026.constructorStandings.map((row) => ({
    position: row.position,
    teamId: row.teamId as TeamId,
    points: row.points,
    wins: row.wins,
  })),
);

export function getDriverStanding(code: DriverStanding["code"]): DriverStanding | undefined {
  return DRIVER_STANDINGS.find((row) => row.code === code);
}

export function getConstructorStanding(
  teamId: ConstructorStanding["teamId"],
): ConstructorStanding | undefined {
  return CONSTRUCTOR_STANDINGS.find((row) => row.teamId === teamId);
}
