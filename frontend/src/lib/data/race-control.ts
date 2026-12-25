// =============================================================================
// Grid Pulse — Race Control & Historical-Trained Predictions
// =============================================================================
// Race Control feed is sourced from real 2026 `rcm.json`, while Win
// Predictions, Overtake Battles, and Safety Car Probability are powered by
// `predictions2026.json` (calibrated strictly on 1950–2025 historical data).
// =============================================================================

import { MessageTone } from "./types";
import type { DriverCode, OvertakeBattle, RaceControlMessage, WinPrediction } from "./types";
import season2026Json from "./generated/season2026.json";
import predictions2026Json from "./generated/predictions2026.json";

interface RawRcmEntry {
  time: string;
  message: string;
  tone: string;
}

interface RawRound {
  round: number;
  raceControlLog: RawRcmEntry[];
}

const raw2026 = season2026Json as {
  featuredRound?: number;
  rounds: RawRound[];
};

const featuredRoundNum = raw2026.featuredRound ?? 23;
const featuredRound =
  raw2026.rounds.find((r) => r.round === featuredRoundNum) ??
  raw2026.rounds[raw2026.rounds.length - 1];

function toTone(raw: string): MessageTone {
  if (raw === "warning") return MessageTone.Warning;
  if (raw === "positive") return MessageTone.Positive;
  return MessageTone.Info;
}

export const RACE_CONTROL_LOG: readonly RaceControlMessage[] = (
  featuredRound?.raceControlLog ?? []
).map((entry) => ({
  time: entry.time,
  message: entry.message,
  tone: toTone(entry.tone),
}));

interface RawPredictionRound {
  safetyCarProbability: number;
  winPredictions: Array<{ code: string; probability: number; normalizedTop5Probability?: number }>;
  overtakeBattles: Array<{ attacker: string; defender: string; probability: number }>;
}

const rawPreds = predictions2026Json as {
  rounds: Record<string, RawPredictionRound>;
};

const featuredPred = rawPreds.rounds[String(featuredRoundNum)] ?? Object.values(rawPreds.rounds)[0];

export const WIN_PREDICTIONS: readonly WinPrediction[] = (featuredPred?.winPredictions ?? [])
  .slice(0, 5)
  .map((row) => ({
    code: row.code as DriverCode,
    probability: row.normalizedTop5Probability ?? row.probability,
  }));

export const OVERTAKE_BATTLES: readonly OvertakeBattle[] = (
  featuredPred?.overtakeBattles ?? []
).map((row) => ({
  attacker: row.attacker as DriverCode,
  defender: row.defender as DriverCode,
  probability: row.probability,
}));

export const SAFETY_CAR_PROBABILITY: number = featuredPred?.safetyCarProbability ?? 27;
