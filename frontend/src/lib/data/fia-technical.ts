// =============================================================================
// Grid Pulse — Typed FIA 2026 Technical Data Layer
// =============================================================================
// Wraps official extracted FIA 2026 datasets:
//   - fia_2026_pu_elements.json (21/23 rounds, 462 driver rows, 7 categories)
//   - fia_2026_car_presentations.json (22/23 rounds, 11/11 teams, 432 updates)
//
// Strictly preserves:
//   - Cumulative PU counts as of each report's exact timestamp (NOT end-of-round)
//   - Missing documents (`missing_document`) vs explicit no-upgrade submissions
//   - NO MGU-H, NO inferred replacement counts, wear, health %, or penalties
// =============================================================================

import puRaw from "./generated/fia_2026_pu_elements.json";
import cpRaw from "./generated/fia_2026_car_presentations.json";
import type { DriverCode, TeamId } from "./types";

export const PU_COMPONENTS = ["ICE", "TC", "EXH", "MGU-K", "ES", "PU-CE", "PU-ANC"] as const;
export type PuComponentKey = (typeof PU_COMPONENTS)[number];

export type FiaDocumentStatus = "extracted" | "missing_document";

export interface FiaPuDriverRow {
  carNumber: number;
  car: string | null;
  driver: string;
  driverCode: DriverCode | null;
  counts: Record<PuComponentKey, number>;
  sourceNote?: string;
}

export interface FiaPuRoundReport {
  round: number;
  event: string;
  status: FiaDocumentStatus;
  sourceFile: string | null;
  sourceUrl: string;
  documentNumber: number | null;
  reportDate: string | null;
  reportTime: string | null;
  reportTimestampIso: string | null;
  reportTimestampMs: number | null;
  enclosed: string | null;
  driverCount: number;
  rows: FiaPuDriverRow[];
}

export interface FiaCarPresentationUpdate {
  team: string;
  teamId: TeamId | null;
  page: number;
  itemNumber: number;
  component: string;
  reason: string | null;
  description: string;
  rawText: string;
}

export interface FiaCarPresentationRound {
  round: number;
  event: string;
  status: FiaDocumentStatus;
  sourceFile: string | null;
  sourceUrl: string;
  documentNumber: number | null;
  reportDate: string | null;
  reportTime: string | null;
  reportTimestampIso: string | null;
  reportTimestampMs: number | null;
  enclosed: string | null;
  teamsReported: number;
  noUpdatesSubmitted: string[];
  noUpdatesTeamIds: TeamId[];
  updates: FiaCarPresentationUpdate[];
}

export interface DriverPuEvolutionPoint {
  round: number;
  event: string;
  reportDate: string | null;
  counts: Record<PuComponentKey, number>;
}

const DRIVER_NAME_TO_CODE: Record<string, DriverCode> = {
  "alexander albon": "ALB",
  "arvid lindblad": "LIN",
  "carlos sainz": "SAI",
  "charles leclerc": "LEC",
  "esteban ocon": "OCO",
  "fernando alonso": "ALO",
  "franco colapinto": "COL",
  "gabriel bortoleto": "BOR",
  "george russell": "RUS",
  "isack hadjar": "HAD",
  "kimi antonelli": "ANT",
  "andrea kimi antonelli": "ANT",
  "lance stroll": "STR",
  "lando norris": "NOR",
  "lewis hamilton": "HAM",
  "liam lawson": "LAW",
  "max verstappen": "VER",
  "nico hulkenberg": "HUL",
  "nico hülkenberg": "HUL",
  "oliver bearman": "BEA",
  "oscar piastri": "PIA",
  "pierre gasly": "GAS",
  "rafael câmara": "CAM",
  "rafael camara": "CAM",
  "ryo hirakawa": "HIR",
  "ryō hirakawa": "HIR",
  "sergio perez": "PER",
  "valtteri bottas": "BOT",
  "yuki tsunoda": "TSU",
};

const TEAM_NAME_TO_ID: Record<string, TeamId> = {
  mclaren: "mcl",
  "mercedes-amg petronas f1 team": "mer",
  "oracle red bull racing": "rbr",
  "scuderia ferrari hp": "fer",
  "atlassian williams racing": "wil",
  "visa cash app racing bulls": "rb",
  "aston martin aramco f1 team": "ast",
  "tgr haas f1 team": "haas",
  "audi revolut f1 team": "audi",
  "bwt alpine f1 team": "alp",
  "cadillac f1 team": "cad",
};

function mapDriverCode(name: string): DriverCode | null {
  const norm = name.trim().toLowerCase();
  return DRIVER_NAME_TO_CODE[norm] ?? null;
}

function mapTeamId(name: string): TeamId | null {
  const norm = name.trim().toLowerCase();
  return TEAM_NAME_TO_ID[norm] ?? null;
}

const MONTH_INDEX: Record<string, number> = {
  january: 0,
  february: 1,
  march: 2,
  april: 3,
  may: 4,
  june: 5,
  july: 6,
  august: 7,
  september: 8,
  october: 9,
  november: 10,
  december: 11,
};

function parseFiaReportTimestamp(
  dateStr: string | null,
  timeStr: string | null,
): { iso: string | null; ms: number | null } {
  if (!dateStr) return { iso: null, ms: null };
  const dm = /^(\d{1,2})\s+([A-Za-z]+)\s+(\d{4})$/.exec(dateStr.trim());
  if (!dm) return { iso: null, ms: null };
  const day = Number(dm[1]);
  const month = MONTH_INDEX[dm[2].toLowerCase()];
  const year = Number(dm[3]);
  if (month === undefined) return { iso: null, ms: null };
  const tm = timeStr ? /^(\d{2}):(\d{2})$/.exec(timeStr.trim()) : null;
  const hour = tm ? Number(tm[1]) : 0;
  const minute = tm ? Number(tm[2]) : 0;
  const ms = Date.UTC(year, month, day, hour, minute, 0);
  return { iso: new Date(ms).toISOString(), ms };
}

interface RawPuJson {
  extracted_rounds: number;
  missing_rounds: Array<{ round: number; event: string; reason: string }>;
  rounds: Array<{
    round: number;
    event: string;
    status: FiaDocumentStatus;
    source_file: string | null;
    source_url: string;
    document_number: number | null;
    report_date: string | null;
    report_time: string | null;
    enclosed: string | null;
    driver_count: number;
    rows: Array<{
      car_number: number;
      car: string | null;
      driver: string;
      ICE: number;
      TC: number;
      EXH: number;
      "MGU-K": number;
      ES: number;
      "PU-CE": number;
      "PU-ANC": number;
      source_note?: string;
    }>;
  }>;
}

interface RawCpJson {
  extracted_rounds: number;
  total_updates: number;
  missing_rounds: Array<{ round: number; event: string; reason: string }>;
  rounds: Array<{
    round: number;
    event: string;
    status: FiaDocumentStatus;
    source_file: string | null;
    source_url: string;
    document_number: number | null;
    report_date: string | null;
    report_time: string | null;
    enclosed: string | null;
    teams_reported: number;
    no_updates_submitted: string[];
    updates: Array<{
      team: string;
      page: number;
      item_number: number;
      component: string;
      reason: string | null;
      description: string;
      raw_text: string;
    }>;
  }>;
}

const rawPu = puRaw as unknown as RawPuJson;
const rawCp = cpRaw as unknown as RawCpJson;

export const FIA_PU_ROUNDS: readonly FiaPuRoundReport[] = rawPu.rounds.map((r) => {
  const ts = parseFiaReportTimestamp(r.report_date, r.report_time);
  return {
    round: r.round,
    event: r.event,
    status: r.status,
    sourceFile: r.source_file,
    sourceUrl: r.source_url,
    documentNumber: r.document_number,
    reportDate: r.report_date,
    reportTime: r.report_time,
    reportTimestampIso: ts.iso,
    reportTimestampMs: ts.ms,
    enclosed: r.enclosed,
    driverCount: r.driver_count,
    rows: r.rows.map((row) => ({
      carNumber: row.car_number,
      car: row.car,
      driver: row.driver,
      driverCode: mapDriverCode(row.driver),
      counts: {
        ICE: row.ICE,
        TC: row.TC,
        EXH: row.EXH,
        "MGU-K": row["MGU-K"],
        ES: row.ES,
        "PU-CE": row["PU-CE"],
        "PU-ANC": row["PU-ANC"],
      },
      sourceNote: row.source_note,
    })),
  };
});

export const FIA_CAR_PRESENTATION_ROUNDS: readonly FiaCarPresentationRound[] = rawCp.rounds.map(
  (r) => {
    const ts = parseFiaReportTimestamp(r.report_date, r.report_time);
    return {
      round: r.round,
      event: r.event,
      status: r.status,
      sourceFile: r.source_file,
      sourceUrl: r.source_url,
      documentNumber: r.document_number,
      reportDate: r.report_date,
      reportTime: r.report_time,
      reportTimestampIso: ts.iso,
      reportTimestampMs: ts.ms,
      enclosed: r.enclosed,
      teamsReported: r.teams_reported,
      noUpdatesSubmitted: r.no_updates_submitted,
      noUpdatesTeamIds: r.no_updates_submitted
        .map(mapTeamId)
        .filter((id): id is TeamId => id !== null),
      updates: r.updates.map((u) => ({
        team: u.team,
        teamId: mapTeamId(u.team),
        page: u.page,
        itemNumber: u.item_number,
        component: u.component,
        reason: u.reason,
        description: u.description,
        rawText: u.raw_text,
      })),
    };
  },
);

export const FIA_PU_SUMMARY = {
  extractedRounds: rawPu.extracted_rounds,
  totalRounds: 23,
  missingRounds: rawPu.missing_rounds,
};

export const FIA_CP_SUMMARY = {
  extractedRounds: rawCp.extracted_rounds,
  totalRounds: 23,
  totalUpdates: rawCp.total_updates,
  missingRounds: rawCp.missing_rounds,
};

/**
 * Returns the latest available FIA PU snapshot with round <= maxRound AND
 * (when replayUtcMs is provided) reportTimestampMs <= replayUtcMs.
 * Strictly prevents future-round and future-timestamp leakage.
 */
export function getPuReportAtOrBeforeRound(
  maxRound: number,
  replayUtcMs?: number | null,
): {
  exact: FiaPuRoundReport | null;
  effective: FiaPuRoundReport | null;
} {
  const exact = FIA_PU_ROUNDS.find((r) => r.round === maxRound) ?? null;
  const priors = FIA_PU_ROUNDS.filter((r) => {
    if (r.round > maxRound || r.status !== "extracted") return false;
    if (
      replayUtcMs != null &&
      Number.isFinite(replayUtcMs) &&
      r.reportTimestampMs != null &&
      r.reportTimestampMs > replayUtcMs
    ) {
      return false;
    }
    return true;
  });
  const effective = priors.length > 0 ? priors[priors.length - 1] : null;
  return { exact, effective };
}

/**
 * Returns a driver's cumulative PU usage row as of round <= maxRound & report timestamp <= replayUtcMs.
 */
export function getDriverPuUsageUpToRound(
  driverCode: string,
  maxRound: number,
  replayUtcMs?: number | null,
): {
  exactRoundStatus: FiaDocumentStatus;
  report: FiaPuRoundReport | null;
  row: FiaPuDriverRow | null;
} {
  const upper = driverCode.trim().toUpperCase();
  const { exact, effective } = getPuReportAtOrBeforeRound(maxRound, replayUtcMs);
  const exactRoundStatus: FiaDocumentStatus = exact?.status ?? "missing_document";
  if (!effective) {
    return { exactRoundStatus, report: null, row: null };
  }
  const row = effective.rows.find((r) => r.driverCode === upper) ?? null;
  return { exactRoundStatus, report: effective, row };
}

/**
 * Returns a driver's round-by-round cumulative PU element evolution across extracted reports.
 */
export function getDriverPuEvolution(driverCode: string, maxRound = 23): DriverPuEvolutionPoint[] {
  const upper = driverCode.trim().toUpperCase();
  const out: DriverPuEvolutionPoint[] = [];
  for (const r of FIA_PU_ROUNDS) {
    if (r.round > maxRound || r.status !== "extracted") continue;
    const row = r.rows.find((x) => x.driverCode === upper);
    if (!row) continue;
    out.push({
      round: r.round,
      event: r.event,
      reportDate: r.reportDate,
      counts: row.counts,
    });
  }
  return out;
}

/**
 * Returns team-specific FIA car presentation submission history across all 23 rounds,
 * strictly separating `missing_document`, explicit `no_update`, and `has_updates`.
 */
export function getTeamUpgradeHistory(teamId: TeamId): Array<{
  round: number;
  event: string;
  reportDate: string | null;
  reportTime: string | null;
  sourceUrl: string;
  status: "has_updates" | "no_update" | "missing_document";
  updates: FiaCarPresentationUpdate[];
}> {
  return FIA_CAR_PRESENTATION_ROUNDS.map((r) => {
    if (r.status === "missing_document") {
      return {
        round: r.round,
        event: r.event,
        reportDate: null,
        reportTime: null,
        sourceUrl: r.sourceUrl,
        status: "missing_document" as const,
        updates: [],
      };
    }
    const teamUpdates = r.updates.filter((u) => u.teamId === teamId);
    if (teamUpdates.length > 0) {
      return {
        round: r.round,
        event: r.event,
        reportDate: r.reportDate,
        reportTime: r.reportTime,
        sourceUrl: r.sourceUrl,
        status: "has_updates" as const,
        updates: teamUpdates,
      };
    }
    return {
      round: r.round,
      event: r.event,
      reportDate: r.reportDate,
      reportTime: r.reportTime,
      sourceUrl: r.sourceUrl,
      status: "no_update" as const,
      updates: [],
    };
  });
}

export function getUpgradeCountsByRound(): Array<{
  round: number;
  label: string;
  event: string;
  status: FiaDocumentStatus;
  updates: number;
  noUpdatesTeams: number;
  reportDate: string | null;
}> {
  return FIA_CAR_PRESENTATION_ROUNDS.map((r) => ({
    round: r.round,
    label: `R${String(r.round).padStart(2, "0")}`,
    event: r.event,
    status: r.status,
    updates: r.updates.length,
    noUpdatesTeams: r.noUpdatesSubmitted.length,
    reportDate: r.reportDate,
  }));
}

export function getUpgradeCountsByTeam(): Array<{
  teamId: TeamId;
  updates: number;
  roundsWithUpdates: number;
  noUpdateRounds: number;
}> {
  const counts = new Map<TeamId, { updates: number; rounds: Set<number>; noUpd: number }>();
  for (const id of Object.values(TEAM_NAME_TO_ID)) {
    counts.set(id, { updates: 0, rounds: new Set(), noUpd: 0 });
  }
  for (const r of FIA_CAR_PRESENTATION_ROUNDS) {
    if (r.status !== "extracted") continue;
    for (const id of r.noUpdatesTeamIds) {
      const entry = counts.get(id);
      if (entry) entry.noUpd += 1;
    }
    for (const u of r.updates) {
      if (!u.teamId) continue;
      const entry = counts.get(u.teamId);
      if (entry) {
        entry.updates += 1;
        entry.rounds.add(r.round);
      }
    }
  }
  return Array.from(counts.entries())
    .map(([teamId, v]) => ({
      teamId,
      updates: v.updates,
      roundsWithUpdates: v.rounds.size,
      noUpdateRounds: v.noUpd,
    }))
    .sort((a, b) => b.updates - a.updates);
}
