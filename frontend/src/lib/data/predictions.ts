// =============================================================================
// Grid Pulse — Historical-Trained (1950–2025) Prediction Layer
// =============================================================================
// All predictive metrics (Win/Podium probabilities, Overtake Battle forecasts,
// Safety Car incidence, Pit Windows, and Expected vs Actual Season Points)
// are produced by `backend/ml/predictor.py` calibrated strictly on 1950–2025
// historical races + the Pit Stop Efficiency dataset in `f1_analytics.db`.
// =============================================================================

import { getAnalyticsApiBaseUrl } from "./analytics";
import type { CircuitId, DriverCode, TeamId } from "./types";
import predictions2026Json from "./generated/predictions2026.json";

export interface RoundWinPrediction {
  code: DriverCode;
  teamId: TeamId;
  grid: number;
  probability: number;
  podiumProbability: number;
  expectedFinish: number;
  expectedPoints: number;
  normalizedTop5Probability?: number;
}

export interface RoundOvertakeBattlePrediction {
  attacker: DriverCode;
  defender: DriverCode;
  probability: number;
  gapSec: number;
  tyreAgeDelta: number;
  circuitOvertakeIndex: number;
}

export interface PitWindowForecast {
  optimalWindowStartLap: number;
  optimalWindowEndLap: number;
  expectedStops: number;
  avgHistoricalPitSec: number;
  expectedDegPctPerLap: number;
  undercutGainSec: number;
}

export interface CircuitHistoricalProfile {
  historicalRacesCount: number;
  poleWinRatePct: number;
  incidentDnfRatePct: number;
  overtakeIndex: number;
  avgHistoricalPitSec: number;
}

export interface Round2026Prediction {
  round: number;
  raceName: string;
  circuitId: CircuitId;
  safetyCarProbability: number;
  winPredictions: RoundWinPrediction[];
  overtakeBattles: RoundOvertakeBattlePrediction[];
  pitWindow: PitWindowForecast;
  circuitHistoricalProfile: CircuitHistoricalProfile;
}

export interface DriverSeasonPrediction {
  code: DriverCode;
  actualRank: number;
  predictedRank: number;
  actualPoints: number;
  expectedPoints: number;
  deltaPoints: number;
}

export interface ConstructorSeasonPrediction {
  teamId: TeamId;
  actualRank: number;
  predictedRank: number;
  actualPoints: number;
  expectedPoints: number;
  deltaPoints: number;
}

export interface ModelCalibrationMeta {
  modelVersion: string;
  trainingYears: string;
  trainingRacesCount: number;
  trainingResultsCount: number;
  pitEfficiencyRowsUsed: number;
}

export interface Predictions2026Dataset extends ModelCalibrationMeta {
  teamHistoricalPitSec: Record<string, number>;
  driverSeasonPredictions: DriverSeasonPrediction[];
  constructorSeasonPredictions: ConstructorSeasonPrediction[];
  rounds: Record<string, Round2026Prediction>;
}

const PREDICTIONS_2026 = predictions2026Json as unknown as Predictions2026Dataset;

export function getPredictions2026Data(): Predictions2026Dataset {
  return PREDICTIONS_2026;
}

export function getModelCalibrationMeta(): ModelCalibrationMeta {
  return {
    modelVersion: PREDICTIONS_2026.modelVersion,
    trainingYears: PREDICTIONS_2026.trainingYears,
    trainingRacesCount: PREDICTIONS_2026.trainingRacesCount,
    trainingResultsCount: PREDICTIONS_2026.trainingResultsCount,
    pitEfficiencyRowsUsed: PREDICTIONS_2026.pitEfficiencyRowsUsed,
  };
}

export function getRoundPredictions(roundNum: number): Round2026Prediction {
  return (
    PREDICTIONS_2026.rounds[String(roundNum)] ??
    PREDICTIONS_2026.rounds["22"] ??
    Object.values(PREDICTIONS_2026.rounds)[0]
  );
}

export function getDriverSeasonPrediction(code: DriverCode): DriverSeasonPrediction | undefined {
  return PREDICTIONS_2026.driverSeasonPredictions.find((d) => d.code === code);
}

export function getConstructorSeasonPrediction(
  teamId: TeamId,
): ConstructorSeasonPrediction | undefined {
  return PREDICTIONS_2026.constructorSeasonPredictions.find((c) => c.teamId === teamId);
}

export async function fetchPredictions2026(): Promise<Predictions2026Dataset> {
  const baseUrl = getAnalyticsApiBaseUrl();
  if (!baseUrl) return PREDICTIONS_2026;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 3000);
  try {
    const res = await fetch(`${baseUrl}/api/v1/predictions`, {
      method: "GET",
      headers: { Accept: "application/json" },
      signal: controller.signal,
    });
    if (!res.ok) return PREDICTIONS_2026;
    return (await res.json()) as Predictions2026Dataset;
  } catch {
    return PREDICTIONS_2026;
  } finally {
    clearTimeout(timer);
  }
}

export async function fetchRoundPredictions(roundNum: number): Promise<Round2026Prediction> {
  const baseUrl = getAnalyticsApiBaseUrl();
  if (!baseUrl) return getRoundPredictions(roundNum);
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 3000);
  try {
    const res = await fetch(`${baseUrl}/api/v1/predictions/${roundNum}`, {
      method: "GET",
      headers: { Accept: "application/json" },
      signal: controller.signal,
    });
    if (!res.ok) return getRoundPredictions(roundNum);
    const body = (await res.json()) as { roundPrediction?: Round2026Prediction };
    return body.roundPrediction ?? getRoundPredictions(roundNum);
  } catch {
    return getRoundPredictions(roundNum);
  } finally {
    clearTimeout(timer);
  }
}
