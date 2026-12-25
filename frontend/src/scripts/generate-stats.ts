import fs from "fs";
import path from "path";
import Papa from "papaparse";
import { fileURLToPath } from "url";
import type { TeamId } from "../lib/data/types.ts";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const DATASET_DIR = path.resolve(__dirname, "../../../../F1 dataset updated");
const OUTPUT_FILE = path.resolve(__dirname, "../lib/data/historicalStats.ts");

interface CsvRow {
  [key: string]: string;
}

function readCSV(filename: string): CsvRow[] {
  const filePath = path.join(DATASET_DIR, filename);
  if (!fs.existsSync(filePath)) {
    throw new Error(`Required dataset file not found: ${filePath}`);
  }
  const fileContent = fs.readFileSync(filePath, "utf-8");
  return Papa.parse<CsvRow>(fileContent, { header: true, skipEmptyLines: true }).data;
}

// Pin the 22 active 2026 FIA driver codes to their exact Ergast `driverRef`
// so historical code collisions (e.g. VER = Vergne vs Verstappen, ALB = Albers vs Albon)
// never resolve to the wrong driver.
const PINNED_DRIVER_REFS: Record<string, string> = {
  VER: "max_verstappen",
  NOR: "norris",
  PIA: "piastri",
  LEC: "leclerc",
  HAM: "hamilton",
  RUS: "russell",
  ANT: "antonelli",
  HAD: "hadjar",
  ALO: "alonso",
  STR: "stroll",
  GAS: "gasly",
  COL: "colapinto",
  ALB: "albon",
  SAI: "sainz",
  LAW: "lawson",
  LIN: "arvid_lindblad",
  OCO: "ocon",
  BEA: "bearman",
  HUL: "hulkenberg",
  BOR: "bortoleto",
  PER: "perez",
  BOT: "bottas",
};

// Map each 2026 TeamId to all historical `constructorRef` values that belong to its lineage.
const CONSTRUCTOR_REFS_BY_TEAM: Record<TeamId, readonly string[]> = {
  mcl: ["mclaren"],
  fer: ["ferrari"],
  mer: ["mercedes"],
  rbr: ["red_bull"],
  ast: ["aston_martin"],
  alp: ["alpine"],
  wil: ["williams"],
  rb: ["rb", "alphatauri", "toro_rosso"],
  haas: ["haas"],
  audi: ["audi", "sauber", "bmw_sauber"],
  cad: ["cadillac"],
};

console.log("Loading F1 dataset updated (1950-2026)...");
const seasons = readCSV("seasons.csv");
const drivers = readCSV("drivers.csv");
const constructors = readCSV("constructors.csv");
const races = readCSV("races.csv");
const results = readCSV("results.csv");
const sprintResults = readCSV("sprint_results.csv");
const driverStandings = readCSV("driver_standings.csv");
const constructorStandings = readCSV("constructor_standings.csv");

// Count starts per driverId so non-2026 code collisions (e.g. MSC = Michael vs Mick Schumacher)
// resolve deterministically to the primary career driver.
const startsByDriverId: Record<string, number> = {};
for (const r of results) {
  startsByDriverId[r.driverId] = (startsByDriverId[r.driverId] ?? 0) + 1;
}

console.log("Resolving driver code mappings...");
const driverRefToId: Record<string, string> = {};
for (const d of drivers) {
  if (d.driverRef) {
    driverRefToId[d.driverRef] = d.driverId;
  }
}

const driverCodeMap: Record<string, string> = {};
for (const d of drivers) {
  const code = (d.code ?? "").trim().toUpperCase();
  if (!code || code === "\\N") continue;

  const pinnedRef = PINNED_DRIVER_REFS[code];
  if (pinnedRef) {
    const pinnedId = driverRefToId[pinnedRef];
    if (pinnedId) {
      driverCodeMap[code] = pinnedId;
    }
    continue;
  }

  const existingId = driverCodeMap[code];
  if (!existingId || (startsByDriverId[d.driverId] ?? 0) > (startsByDriverId[existingId] ?? 0)) {
    driverCodeMap[code] = d.driverId;
  }
}

const driverIdToCode: Record<string, string> = {};
for (const [code, id] of Object.entries(driverCodeMap)) {
  driverIdToCode[id] = code;
}

console.log("Resolving constructor lineage mappings...");
const constructorRefToId: Record<string, string> = {};
for (const c of constructors) {
  if (c.constructorRef) {
    constructorRefToId[c.constructorRef] = c.constructorId;
  }
}

const constructorIdToTeam: Record<string, TeamId> = {};
for (const [teamId, refs] of Object.entries(CONSTRUCTOR_REFS_BY_TEAM) as Array<
  [TeamId, readonly string[]]
>) {
  for (const ref of refs) {
    const cid = constructorRefToId[ref];
    if (cid) {
      constructorIdToTeam[cid] = teamId;
    }
  }
}
// Hinwil-operated Alfa Romeo era (2019-2023) maps to Sauber/Audi without claiming 1950-1985 Alfa Romeo SpA stats.
const alfaConstructorId = constructorRefToId["alfa"];

const raceYearById: Record<string, number> = {};
const yearToMaxRound: Record<number, number> = {};
const yearToLastRaceId: Record<number, string> = {};
for (const r of races) {
  const year = parseInt(r.year, 10);
  const round = parseInt(r.round, 10);
  if (!Number.isFinite(year) || !Number.isFinite(round)) continue;
  raceYearById[r.raceId] = year;
  if (yearToMaxRound[year] === undefined || round > yearToMaxRound[year]) {
    yearToMaxRound[year] = round;
    yearToLastRaceId[year] = r.raceId;
  }
}

function resolveTeamForRace(constructorId: string, raceId: string): TeamId | undefined {
  const mapped = constructorIdToTeam[constructorId];
  if (mapped) return mapped;
  if (alfaConstructorId && constructorId === alfaConstructorId) {
    const yr = raceYearById[raceId] ?? 0;
    if (yr >= 2019 && yr <= 2023) return "audi";
  }
  return undefined;
}

// Only treat a season finale as completed if standings actually exist for that final round.
const driverStandingRaceIds = new Set(driverStandings.map((ds) => ds.raceId));
const constructorStandingRaceIds = new Set(constructorStandings.map((cs) => cs.raceId));

const completedDriverFinaleIds = new Set(
  Object.values(yearToLastRaceId).filter((raceId) => driverStandingRaceIds.has(raceId)),
);
const completedConstructorFinaleIds = new Set(
  Object.values(yearToLastRaceId).filter((raceId) => constructorStandingRaceIds.has(raceId)),
);

export interface DriverStats {
  championships: number;
  wins: number;
  podiums: number;
  poles: number;
  fastestLaps: number;
  starts: number;
  points: number;
}

export interface ConstructorStats {
  championships: number;
  wins: number;
  podiums: number;
  poles: number;
  fastestLaps: number;
  starts: number;
  points: number;
}

const driverStats: Record<string, DriverStats> = {};
const constructorStats: Record<string, ConstructorStats> = {};

for (const code of Object.keys(driverCodeMap).sort()) {
  driverStats[code] = {
    championships: 0,
    wins: 0,
    podiums: 0,
    poles: 0,
    fastestLaps: 0,
    starts: 0,
    points: 0,
  };
}
for (const teamId of Object.keys(CONSTRUCTOR_REFS_BY_TEAM)) {
  constructorStats[teamId] = {
    championships: 0,
    wins: 0,
    podiums: 0,
    poles: 0,
    fastestLaps: 0,
    starts: 0,
    points: 0,
  };
}

console.log("Aggregating race results...");
let maxCompletedYear = 1950;
let maxCompletedRound2026 = 0;

for (const r of results) {
  const yr = raceYearById[r.raceId] ?? 0;
  if (yr > maxCompletedYear) maxCompletedYear = yr;
  if (yr === 2026) {
    const raceRow = races.find((race) => race.raceId === r.raceId);
    const rd = raceRow ? parseInt(raceRow.round, 10) : 0;
    if (rd > maxCompletedRound2026) maxCompletedRound2026 = rd;
  }

  const dCode = driverIdToCode[r.driverId];
  const teamId = resolveTeamForRace(r.constructorId, r.raceId);

  const posOrder = parseInt(r.positionOrder, 10);
  const pts = parseFloat(r.points) || 0;
  const isWin = r.positionOrder === "1";
  const isPodium = Number.isFinite(posOrder) && posOrder >= 1 && posOrder <= 3;
  const isPole = r.grid === "1";
  const isFastestLap = r.rank === "1";

  if (dCode && driverStats[dCode]) {
    driverStats[dCode].starts += 1;
    driverStats[dCode].points += pts;
    if (isWin) driverStats[dCode].wins += 1;
    if (isPodium) driverStats[dCode].podiums += 1;
    if (isPole) driverStats[dCode].poles += 1;
    if (isFastestLap) driverStats[dCode].fastestLaps += 1;
  }

  if (teamId && constructorStats[teamId]) {
    constructorStats[teamId].starts += 1;
    constructorStats[teamId].points += pts;
    if (isWin) constructorStats[teamId].wins += 1;
    if (isPodium) constructorStats[teamId].podiums += 1;
    if (isPole) constructorStats[teamId].poles += 1;
    if (isFastestLap) constructorStats[teamId].fastestLaps += 1;
  }
}

for (const sr of sprintResults) {
  const pts = parseFloat(sr.points) || 0;
  if (!pts) continue;
  const dCode = driverIdToCode[sr.driverId];
  const teamId = resolveTeamForRace(sr.constructorId, sr.raceId);
  if (dCode && driverStats[dCode]) {
    driverStats[dCode].points += pts;
  }
  if (teamId && constructorStats[teamId]) {
    constructorStats[teamId].points += pts;
  }
}

for (const stat of Object.values(driverStats)) {
  stat.points = Math.round(stat.points * 10) / 10;
}
for (const stat of Object.values(constructorStats)) {
  stat.points = Math.round(stat.points * 10) / 10;
}

console.log("Aggregating championships...");
for (const ds of driverStandings) {
  if (completedDriverFinaleIds.has(ds.raceId) && ds.position === "1") {
    const dCode = driverIdToCode[ds.driverId];
    if (dCode && driverStats[dCode]) {
      driverStats[dCode].championships += 1;
    }
  }
}
for (const cs of constructorStandings) {
  if (completedConstructorFinaleIds.has(cs.raceId) && cs.position === "1") {
    const teamId = resolveTeamForRace(cs.constructorId, cs.raceId);
    if (teamId && constructorStats[teamId]) {
      constructorStats[teamId].championships += 1;
    }
  }
}

const meta = {
  dataset: "F1 dataset updated (1950-2026)",
  seasonsCount: seasons.length,
  racesCount: races.length,
  latestSeason: maxCompletedYear,
  latestCompletedRound: maxCompletedRound2026,
};

console.log("Writing historicalStats.ts...");
const out = `// Auto-generated by src/scripts/generate-stats.ts
// Do not edit manually.

export interface DriverStats {
  championships: number;
  wins: number;
  podiums: number;
  poles: number;
  fastestLaps: number;
  starts: number;
  points: number;
}

export interface ConstructorStats {
  championships: number;
  wins: number;
  podiums: number;
  poles: number;
  fastestLaps: number;
  starts: number;
  points: number;
}

export interface HistoricalStatsMeta {
  dataset: string;
  seasonsCount: number;
  racesCount: number;
  latestSeason: number;
  latestCompletedRound: number;
}

export const HISTORICAL_STATS_META: HistoricalStatsMeta = ${JSON.stringify(meta, null, 2)};

export const DRIVER_STATS: Record<string, DriverStats> = ${JSON.stringify(driverStats, null, 2)};

export const CONSTRUCTOR_STATS: Record<string, ConstructorStats> = ${JSON.stringify(constructorStats, null, 2)};

export function getDriverCareerStats(code: string): DriverStats | undefined {
  return DRIVER_STATS[code.toUpperCase()];
}

export function getConstructorCareerStats(teamId: string): ConstructorStats | undefined {
  return CONSTRUCTOR_STATS[teamId.toLowerCase()];
}
`;

fs.mkdirSync(path.dirname(OUTPUT_FILE), { recursive: true });
fs.writeFileSync(OUTPUT_FILE, out, "utf-8");
console.log(
  `Successfully wrote stats (${seasons.length} seasons, ${races.length} races) to ${OUTPUT_FILE}`,
);
