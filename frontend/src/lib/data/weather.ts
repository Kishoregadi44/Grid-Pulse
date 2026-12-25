// =============================================================================
// Grid Pulse — Weather Data (Real 2026 TracingInsights Snapshot)
// =============================================================================

import { TrackCondition, WeatherCondition } from "./types";
import type { Weather } from "./types";
import season2026Json from "./generated/season2026.json";

export interface WeatherConditionMeta {
  label: string;
  icon: string;
  wet: boolean;
}

export const WEATHER_CONDITIONS: Record<WeatherCondition, WeatherConditionMeta> = {
  [WeatherCondition.Clear]: { label: "Clear", icon: "sun", wet: false },
  [WeatherCondition.PartlyCloudy]: { label: "Partly Cloudy", icon: "cloud-sun", wet: false },
  [WeatherCondition.Cloudy]: { label: "Cloudy", icon: "cloud", wet: false },
  [WeatherCondition.LightRain]: { label: "Light Rain", icon: "cloud-drizzle", wet: true },
  [WeatherCondition.Rain]: { label: "Rain", icon: "cloud-rain", wet: true },
  [WeatherCondition.Storm]: { label: "Storm", icon: "cloud-lightning", wet: true },
};

interface RawRoundWeather {
  round: number;
  weather: {
    condition: string;
    label: string;
    airTemp: number;
    trackTemp: number;
    humidity: number;
    rainChance: number;
    windSpeed: number;
    windDirection: string;
    trackCondition: string;
  };
}

const rawPayload = season2026Json as { featuredRound?: number; rounds: RawRoundWeather[] };
const featuredRound =
  rawPayload.rounds.find((r) => r.round === (rawPayload.featuredRound ?? 23)) ??
  rawPayload.rounds[rawPayload.rounds.length - 1];
const rw = featuredRound?.weather;

function toWeatherCondition(raw?: string): WeatherCondition {
  switch (raw) {
    case "clear":
      return WeatherCondition.Clear;
    case "cloudy":
      return WeatherCondition.Cloudy;
    case "light-rain":
      return WeatherCondition.LightRain;
    case "rain":
      return WeatherCondition.Rain;
    case "storm":
      return WeatherCondition.Storm;
    default:
      return WeatherCondition.PartlyCloudy;
  }
}

function toTrackCondition(raw?: string): TrackCondition {
  if (raw === "wet") return TrackCondition.Wet;
  if (raw === "damp") return TrackCondition.Damp;
  return TrackCondition.Dry;
}

const resolvedCondition = toWeatherCondition(rw?.condition);

export const CURRENT_WEATHER: Weather = {
  condition: resolvedCondition,
  label: WEATHER_CONDITIONS[resolvedCondition].label,
  airTemp: rw?.airTemp ?? 25,
  trackTemp: rw?.trackTemp ?? 33,
  humidity: rw?.humidity ?? 52,
  rainChance: rw?.rainChance ?? 0,
  windSpeed: rw?.windSpeed ?? 8,
  windDirection: rw?.windDirection ?? "NW",
  trackCondition: toTrackCondition(rw?.trackCondition),
};

export function getWeatherMeta(condition: WeatherCondition): WeatherConditionMeta {
  return WEATHER_CONDITIONS[condition];
}

export function weatherIcon(condition: WeatherCondition): string {
  return WEATHER_CONDITIONS[condition].icon;
}
