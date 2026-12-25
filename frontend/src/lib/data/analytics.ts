// =============================================================================
// Grid Pulse — Phase 5 Historical & Pit Stop Analytics Data Layer
// =============================================================================
// Connects to the Python analytics REST API when `VITE_ANALYTICS_API_URL` is
// configured and reachable, and falls back seamlessly to the pre-aggregated
// 1950–2026 JSON artifacts in `src/lib/data/generated/` for SSR & static builds.
// =============================================================================

import type { TeamId } from "./types";
import overviewJson from "./generated/overview.json";
import seasonsJson from "./generated/seasons.json";
import driverCareerJson from "./generated/driverCareer.json";
import constructorCareerJson from "./generated/constructorCareer.json";
import pitEfficiencyJson from "./generated/pitEfficiency.json";
import seasonPointsJson from "./generated/seasonPoints.json";

export type EraId = "classic" | "modern-na" | "turbo-hybrid" | "ground-effect" | "2026-regs";
export type EraFilter = "all" | EraId;

export interface EraSummary {
  id: EraId;
  label: string;
  fromYear: number;
  toYear: number;
  seasonsCount: number;
  racesCount: number;
  completedRaces: number;
}

export interface FastestPitStopRecord {
  season: number;
  round: number;
  raceName: string;
  driverId: number;
  driverCode: string;
  driverName: string;
  constructorId: number;
  constructorName: string;
  teamId: TeamId | null;
  color: string;
  durationSec: number;
}

export interface DriverCareerStat {
  driverId: number;
  driverRef: string;
  code: string;
  fullName: string;
  nationality: string;
  championships: number;
  wins: number;
  podiums: number;
  poles: number;
  fastestLaps: number;
  starts: number;
  points: number;
  winRate: number;
  podiumRate: number;
  firstYear: number | null;
  lastYear: number | null;
  primaryConstructor: string | null;
  primaryTeamId: TeamId | null;
  teamColor: string;
  eras: EraId[];
  seasons: number[];
}

export interface ConstructorCareerStat {
  constructorId: number;
  constructorRef: string;
  name: string;
  nationality: string;
  teamId: TeamId | null;
  color: string;
  championships: number;
  wins: number;
  podiums: number;
  poles: number;
  fastestLaps: number;
  starts: number;
  points: number;
  winRate: number;
  firstYear: number | null;
  lastYear: number | null;
  eras: EraId[];
  seasons: number[];
}

export interface AnalyticsOverview {
  dataset: string;
  pitDataset: string;
  totalSeasons: number;
  totalRaces: number;
  completedRaces: number;
  totalDrivers: number;
  totalConstructors: number;
  totalPitStops: number;
  firstSeason: number;
  latestSeason: number;
  latestCompletedRound: number;
  eras: EraSummary[];
  fastestPitStop: FastestPitStopRecord | null;
  topChampions: DriverCareerStat[];
  topConstructors: ConstructorCareerStat[];
}

export interface SeasonDriverLeader {
  driverId: number;
  code: string;
  name: string;
  points: number;
  wins: number;
  constructorName: string;
  teamId: TeamId | null;
  color: string;
}

export interface SeasonConstructorLeader {
  constructorId: number;
  constructorRef: string;
  name: string;
  points: number;
  wins: number;
  teamId: TeamId | null;
  color: string;
}

export interface SeasonSummary {
  year: number;
  era: EraId;
  scheduledRaces: number;
  completedRaces: number;
  isComplete: boolean;
  driverChampion: SeasonDriverLeader | null;
  constructorChampion: SeasonConstructorLeader | null;
  leaderDriver: SeasonDriverLeader | null;
  leaderConstructor: SeasonConstructorLeader | null;
  totalWins: number;
  totalPodiums: number;
  avgCleanPitSec: number | null;
  fastestPitSec: number | null;
  fastestPitDriver: string | null;
  fastestPitConstructor: string | null;
}

export interface SeasonRoundMeta {
  round: number;
  raceId: number;
  raceName: string;
  shortName: string;
  date: string;
}

export interface SeasonDriverProgression {
  driverId: number;
  code: string;
  fullName: string;
  constructorName: string;
  teamId: TeamId | null;
  color: string;
  finalPoints: number;
  finalPosition: number;
  pointsByRound: number[];
}

export interface SeasonConstructorProgression {
  constructorId: number;
  name: string;
  teamId: TeamId | null;
  color: string;
  finalPoints: number;
  finalPosition: number;
  pointsByRound: number[];
}

export interface SeasonPointsProgression {
  year: number;
  rounds: SeasonRoundMeta[];
  drivers: SeasonDriverProgression[];
  constructors: SeasonConstructorProgression[];
}

export interface PitEfficiencyConstructorSummary {
  constructorId: number;
  constructorRef: string;
  constructorName: string;
  teamId: TeamId | null;
  color: string;
  totalStops: number;
  cleanStops: number;
  avgPitSec: number;
  medianPitSec: number;
  fastestPitSec: number;
  efficiencyScore: number;
}

export interface PitEfficiencySeasonConstructor extends PitEfficiencyConstructorSummary {
  season: number;
  era: EraId;
}

export interface PitEfficiencyDataset {
  overallByConstructor: PitEfficiencyConstructorSummary[];
  bySeasonConstructor: PitEfficiencySeasonConstructor[];
  fastestStops: FastestPitStopRecord[];
}

export interface PitEfficiencyResponse {
  overallByConstructor: PitEfficiencyConstructorSummary[];
  bySeasonConstructor: PitEfficiencySeasonConstructor[];
  fastestStops: FastestPitStopRecord[];
  summary: {
    totalStops: number;
    cleanStops: number;
    avgPitSec: number | null;
    fastestPitSec: number | null;
  };
}

export interface SeasonsAnalyticsResponse {
  seasons: SeasonSummary[];
  total: number;
  progression: SeasonPointsProgression | null;
}

export interface DriversAnalyticsResponse {
  drivers: DriverCareerStat[];
  total: number;
  limit: number;
  offset: number;
}

export interface ConstructorsAnalyticsResponse {
  constructors: ConstructorCareerStat[];
  total: number;
  limit: number;
  offset: number;
}

export interface HeadToHeadComparison {
  driverA: DriverCareerStat;
  driverB: DriverCareerStat;
  season: number | null;
  sharedRaces: number;
  raceFinishAheadA: number;
  raceFinishAheadB: number;
  sharedWinsA: number;
  sharedWinsB: number;
  qualifyingAheadA: number;
  qualifyingAheadB: number;
  pointsDelta: number;
  winsDelta: number;
  podiumsDelta: number;
  championshipsDelta: number;
}

export const ERA_OPTIONS: readonly {
  id: EraFilter;
  label: string;
  fromYear: number;
  toYear: number;
}[] = [
  { id: "all", label: "All Eras (1950–2026)", fromYear: 1950, toYear: 2026 },
  { id: "2026-regs", label: "2026 Regs", fromYear: 2026, toYear: 2026 },
  { id: "ground-effect", label: "Ground Effect (2022–2025)", fromYear: 2022, toYear: 2025 },
  { id: "turbo-hybrid", label: "Turbo-Hybrid (2014–2021)", fromYear: 2014, toYear: 2021 },
  { id: "modern-na", label: "Turbo / V10 / V8 (1983–2013)", fromYear: 1983, toYear: 2013 },
  { id: "classic", label: "Classic Era (1950–1982)", fromYear: 1950, toYear: 1982 },
];

const OVERVIEW_DATA = overviewJson as AnalyticsOverview;
const SEASONS_DATA = seasonsJson as SeasonSummary[];
const DRIVERS_DATA = driverCareerJson as DriverCareerStat[];
const CONSTRUCTORS_DATA = constructorCareerJson as ConstructorCareerStat[];
const PIT_EFFICIENCY_DATA = pitEfficiencyJson as PitEfficiencyDataset;
const SEASON_POINTS_DATA = seasonPointsJson as Record<string, SeasonPointsProgression>;

export function getAnalyticsApiBaseUrl(): string | null {
  const raw = import.meta.env?.VITE_ANALYTICS_API_URL;
  if (typeof raw !== "string") return null;
  const trimmed = raw.trim().replace(/\/+$/, "");
  return trimmed.length > 0 ? trimmed : null;
}

async function fetchFromBackend<T>(
  path: string,
  params?: Record<string, string | number | undefined | null>,
): Promise<T | null> {
  const baseUrl = getAnalyticsApiBaseUrl();
  const staticPath = `/static-api${path}.json`;

  if (!baseUrl) {
    if (typeof window === "undefined") return null;
    try {
      const res = await fetch(staticPath, {
        method: "GET",
        headers: { Accept: "application/json" },
      });
      if (!res.ok) return null;
      return (await res.json()) as T;
    } catch {
      return null;
    }
  }

  const url = new URL(`${baseUrl}${path}`);
  if (params) {
    for (const [key, val] of Object.entries(params)) {
      if (val !== undefined && val !== null && val !== "") {
        url.searchParams.set(key, String(val));
      }
    }
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 2500);
  try {
    const res = await fetch(url.toString(), {
      method: "GET",
      headers: { Accept: "application/json" },
      signal: controller.signal,
    });
    if (!res.ok) return null;
    return (await res.json()) as T;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

export function getOverviewSnapshot(): AnalyticsOverview {
  return OVERVIEW_DATA;
}

export function getSeasonsSnapshot(params?: {
  year?: number;
  era?: EraFilter;
  fromYear?: number;
  toYear?: number;
}): SeasonsAnalyticsResponse {
  let filtered = SEASONS_DATA;
  if (params?.year !== undefined) {
    filtered = filtered.filter((s) => s.year === params.year);
  }
  if (params?.era && params.era !== "all") {
    filtered = filtered.filter((s) => s.era === params.era);
  }
  if (params?.fromYear !== undefined) {
    filtered = filtered.filter((s) => s.year >= params.fromYear!);
  }
  if (params?.toYear !== undefined) {
    filtered = filtered.filter((s) => s.year <= params.toYear!);
  }

  const progression =
    params?.year !== undefined ? (SEASON_POINTS_DATA[String(params.year)] ?? null) : null;

  return {
    seasons: filtered,
    total: filtered.length,
    progression,
  };
}

export function getSeasonProgression(year: number): SeasonPointsProgression | null {
  return SEASON_POINTS_DATA[String(year)] ?? null;
}

export interface SeasonProgressionChartRow {
  round: number;
  raceName: string;
  shortName: string;
  [seriesKey: string]: string | number;
}

export function buildSeasonProgressionChartData(
  progression: SeasonPointsProgression | null,
  mode: "drivers" | "constructors" = "drivers",
  topN = 6,
): SeasonProgressionChartRow[] {
  if (!progression || progression.rounds.length === 0) return [];
  const entries =
    mode === "drivers"
      ? progression.drivers.slice(0, topN).map((d) => ({
          key: d.code || d.fullName,
          pointsByRound: d.pointsByRound,
        }))
      : progression.constructors.slice(0, topN).map((c) => ({
          key: c.name,
          pointsByRound: c.pointsByRound,
        }));

  return progression.rounds.map((r, idx) => {
    const row: SeasonProgressionChartRow = {
      round: r.round,
      raceName: r.raceName,
      shortName: r.shortName,
    };
    for (const entry of entries) {
      row[entry.key] = entry.pointsByRound[idx] ?? 0;
    }
    return row;
  });
}

export function filterDriversLocal(params?: {
  search?: string;
  era?: EraFilter;
  season?: number;
  teamId?: string;
  limit?: number;
  offset?: number;
}): DriversAnalyticsResponse {
  let filtered = DRIVERS_DATA;
  if (params?.search) {
    const q = params.search.trim().toLowerCase();
    filtered = filtered.filter(
      (d) =>
        d.fullName.toLowerCase().includes(q) ||
        d.code.toLowerCase().includes(q) ||
        d.driverRef.toLowerCase().includes(q) ||
        d.nationality.toLowerCase().includes(q),
    );
  }
  if (params?.era && params.era !== "all") {
    filtered = filtered.filter((d) => d.eras.includes(params.era as EraId));
  }
  if (params?.season !== undefined) {
    filtered = filtered.filter((d) => d.seasons.includes(params.season!));
  }
  if (params?.teamId) {
    const tid = params.teamId.trim().toLowerCase();
    filtered = filtered.filter((d) => (d.primaryTeamId ?? "").toLowerCase() === tid);
  }

  const offset = params?.offset ?? 0;
  const limit = params?.limit ?? 100;
  return {
    drivers: filtered.slice(offset, offset + limit),
    total: filtered.length,
    limit,
    offset,
  };
}

export function filterConstructorsLocal(params?: {
  search?: string;
  era?: EraFilter;
  season?: number;
  teamId?: string;
  limit?: number;
  offset?: number;
}): ConstructorsAnalyticsResponse {
  let filtered = CONSTRUCTORS_DATA;
  if (params?.search) {
    const q = params.search.trim().toLowerCase();
    filtered = filtered.filter(
      (c) =>
        c.name.toLowerCase().includes(q) ||
        c.constructorRef.toLowerCase().includes(q) ||
        c.nationality.toLowerCase().includes(q),
    );
  }
  if (params?.era && params.era !== "all") {
    filtered = filtered.filter((c) => c.eras.includes(params.era as EraId));
  }
  if (params?.season !== undefined) {
    filtered = filtered.filter((c) => c.seasons.includes(params.season!));
  }
  if (params?.teamId) {
    const tid = params.teamId.trim().toLowerCase();
    filtered = filtered.filter((c) => (c.teamId ?? "").toLowerCase() === tid);
  }

  const offset = params?.offset ?? 0;
  const limit = params?.limit ?? 100;
  return {
    constructors: filtered.slice(offset, offset + limit),
    total: filtered.length,
    limit,
    offset,
  };
}

export function getPitEfficiencySnapshot(params?: {
  season?: number;
  era?: EraFilter;
  constructor?: string;
  limit?: number;
}): PitEfficiencyResponse {
  let bySeason = PIT_EFFICIENCY_DATA.bySeasonConstructor;
  let fastest = PIT_EFFICIENCY_DATA.fastestStops;

  if (params?.season !== undefined) {
    bySeason = bySeason.filter((r) => r.season === params.season);
    fastest = fastest.filter((r) => r.season === params.season);
  } else if (params?.era && params.era !== "all") {
    bySeason = bySeason.filter((r) => r.era === params.era);
    const eraMeta = ERA_OPTIONS.find((e) => e.id === params.era);
    if (eraMeta) {
      fastest = fastest.filter((r) => r.season >= eraMeta.fromYear && r.season <= eraMeta.toYear);
    }
  }

  if (params?.constructor) {
    const q = params.constructor.trim().toLowerCase();
    bySeason = bySeason.filter(
      (r) =>
        r.constructorName.toLowerCase().includes(q) ||
        r.constructorRef.toLowerCase() === q ||
        (r.teamId ?? "").toLowerCase() === q,
    );
    fastest = fastest.filter(
      (r) => r.constructorName.toLowerCase().includes(q) || (r.teamId ?? "").toLowerCase() === q,
    );
  }

  let overall: PitEfficiencyConstructorSummary[];
  if (
    params?.season !== undefined ||
    (params?.era && params.era !== "all") ||
    params?.constructor
  ) {
    const grouped = new Map<number, PitEfficiencySeasonConstructor[]>();
    for (const row of bySeason) {
      const list = grouped.get(row.constructorId) ?? [];
      list.push(row);
      grouped.set(row.constructorId, list);
    }
    overall = [];
    for (const rows of grouped.values()) {
      const totalStops = rows.reduce((acc, r) => acc + r.totalStops, 0);
      const cleanStops = rows.reduce((acc, r) => acc + r.cleanStops, 0);
      if (cleanStops === 0) continue;
      const avgPitSec = rows.reduce((acc, r) => acc + r.avgPitSec * r.cleanStops, 0) / cleanStops;
      const fastestPitSec = Math.min(...rows.map((r) => r.fastestPitSec));
      const sortedMedians = [...rows].map((r) => r.medianPitSec).sort((a, b) => a - b);
      const medianPitSec = sortedMedians[Math.floor(sortedMedians.length / 2)] ?? avgPitSec;
      const efficiencyScore =
        rows.reduce((acc, r) => acc + r.efficiencyScore * r.cleanStops, 0) / cleanStops;
      const rep = rows[0];
      overall.push({
        constructorId: rep.constructorId,
        constructorRef: rep.constructorRef,
        constructorName: rep.constructorName,
        teamId: rep.teamId,
        color: rep.color,
        totalStops,
        cleanStops,
        avgPitSec: Math.round(avgPitSec * 1000) / 1000,
        medianPitSec: Math.round(medianPitSec * 1000) / 1000,
        fastestPitSec: Math.round(fastestPitSec * 1000) / 1000,
        efficiencyScore: Math.round(efficiencyScore * 10) / 10,
      });
    }
    overall.sort((a, b) => a.avgPitSec - b.avgPitSec);
  } else {
    overall = PIT_EFFICIENCY_DATA.overallByConstructor;
  }

  const limit = params?.limit ?? 50;
  const totalStops = overall.reduce((acc, r) => acc + r.totalStops, 0);
  const cleanStops = overall.reduce((acc, r) => acc + r.cleanStops, 0);
  const avgPitSec =
    cleanStops > 0
      ? Math.round(
          (overall.reduce((acc, r) => acc + r.avgPitSec * r.cleanStops, 0) / cleanStops) * 1000,
        ) / 1000
      : null;
  const fastestPitSec =
    overall.length > 0 ? Math.min(...overall.map((r) => r.fastestPitSec)) : null;

  return {
    overallByConstructor: overall.slice(0, limit),
    bySeasonConstructor: bySeason.slice(0, limit),
    fastestStops: fastest.slice(0, limit),
    summary: {
      totalStops,
      cleanStops,
      avgPitSec,
      fastestPitSec,
    },
  };
}

export function resolveDriverCareerLocal(identifier: string): DriverCareerStat | null {
  const trimmed = identifier.trim();
  if (!trimmed) return null;
  if (/^\d+$/.test(trimmed)) {
    const id = Number(trimmed);
    return DRIVERS_DATA.find((d) => d.driverId === id) ?? null;
  }
  const lower = trimmed.toLowerCase();
  const byRef = DRIVERS_DATA.find((d) => d.driverRef.toLowerCase() === lower);
  if (byRef) return byRef;
  const upper = trimmed.toUpperCase();
  const byCode = DRIVERS_DATA.find((d) => d.code.toUpperCase() === upper);
  if (byCode) return byCode;
  return DRIVERS_DATA.find((d) => d.fullName.toLowerCase().includes(lower)) ?? null;
}

export function computeLocalHeadToHead(
  driverAId: string,
  driverBId: string,
  season?: number,
): HeadToHeadComparison | null {
  const driverA = resolveDriverCareerLocal(driverAId);
  const driverB = resolveDriverCareerLocal(driverBId);
  if (!driverA || !driverB) return null;

  const seasonsB = new Set(driverB.seasons);
  const sharedSeasons = driverA.seasons.filter((y) =>
    season !== undefined ? y === season && seasonsB.has(y) : seasonsB.has(y),
  );
  const estimatedSharedRaces = sharedSeasons.reduce((acc, yr) => {
    const s = SEASONS_DATA.find((x) => x.year === yr);
    return acc + (s?.completedRaces ?? 0);
  }, 0);

  return {
    driverA,
    driverB,
    season: season ?? null,
    sharedRaces: estimatedSharedRaces,
    raceFinishAheadA: 0,
    raceFinishAheadB: 0,
    sharedWinsA: 0,
    sharedWinsB: 0,
    qualifyingAheadA: 0,
    qualifyingAheadB: 0,
    pointsDelta: Math.round((driverA.points - driverB.points) * 10) / 10,
    winsDelta: driverA.wins - driverB.wins,
    podiumsDelta: driverA.podiums - driverB.podiums,
    championshipsDelta: driverA.championships - driverB.championships,
  };
}

export async function fetchAnalyticsOverview(): Promise<AnalyticsOverview> {
  const remote = await fetchFromBackend<AnalyticsOverview>("/api/v1/analytics/overview");
  return remote ?? getOverviewSnapshot();
}

export async function fetchSeasonsAnalytics(params?: {
  year?: number;
  era?: EraFilter;
  fromYear?: number;
  toYear?: number;
}): Promise<SeasonsAnalyticsResponse> {
  const remote = await fetchFromBackend<SeasonsAnalyticsResponse>("/api/v1/analytics/seasons", {
    year: params?.year,
    era: params?.era,
    from_year: params?.fromYear,
    to_year: params?.toYear,
  });
  return remote ?? getSeasonsSnapshot(params);
}

export async function fetchDriverCareerStats(params?: {
  search?: string;
  era?: EraFilter;
  season?: number;
  teamId?: string;
  limit?: number;
  offset?: number;
}): Promise<DriversAnalyticsResponse> {
  const remote = await fetchFromBackend<DriversAnalyticsResponse>("/api/v1/analytics/drivers", {
    search: params?.search,
    era: params?.era,
    season: params?.season,
    team_id: params?.teamId,
    limit: params?.limit,
    offset: params?.offset,
  });
  return remote ?? filterDriversLocal(params);
}

export async function fetchConstructorCareerStats(params?: {
  search?: string;
  era?: EraFilter;
  season?: number;
  teamId?: string;
  limit?: number;
  offset?: number;
}): Promise<ConstructorsAnalyticsResponse> {
  const remote = await fetchFromBackend<ConstructorsAnalyticsResponse>(
    "/api/v1/analytics/constructors",
    {
      search: params?.search,
      era: params?.era,
      season: params?.season,
      team_id: params?.teamId,
      limit: params?.limit,
      offset: params?.offset,
    },
  );
  return remote ?? filterConstructorsLocal(params);
}

export async function fetchPitEfficiency(params?: {
  season?: number;
  era?: EraFilter;
  constructor?: string;
  limit?: number;
}): Promise<PitEfficiencyResponse> {
  const remote = await fetchFromBackend<PitEfficiencyResponse>("/api/v1/analytics/pit-stops", {
    season: params?.season,
    era: params?.era,
    constructor: params?.constructor,
    limit: params?.limit,
  });
  return remote ?? getPitEfficiencySnapshot(params);
}

export async function fetchHeadToHead(params: {
  driverA: string;
  driverB: string;
  season?: number;
}): Promise<HeadToHeadComparison | null> {
  const remote = await fetchFromBackend<HeadToHeadComparison>("/api/v1/analytics/head-to-head", {
    driver_a: params.driverA,
    driver_b: params.driverB,
    season: params.season,
  });
  return remote ?? computeLocalHeadToHead(params.driverA, params.driverB, params.season);
}

export function serializeAnalyticsCsv(rows: readonly Record<string, unknown>[]): string {
  if (rows.length === 0) return "";
  const headers = Object.keys(rows[0]);
  const escapeCell = (val: unknown): string => {
    const str = Array.isArray(val) ? val.join(";") : val == null ? "" : String(val);
    if (/[",\n\r]/.test(str)) {
      return `"${str.replace(/"/g, '""')}"`;
    }
    return str;
  };
  const lines = [headers.join(",")];
  for (const row of rows) {
    lines.push(headers.map((h) => escapeCell(row[h])).join(","));
  }
  return lines.join("\n");
}
