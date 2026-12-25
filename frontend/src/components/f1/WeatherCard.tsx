// WeatherCard — current conditions with an icon that changes automatically from
// the weather condition, plus air/track temp, humidity, wind and rain chance.
import { memo } from "react";
import {
  Cloud,
  CloudDrizzle,
  CloudLightning,
  CloudRain,
  CloudSun,
  Sun,
  Droplets,
  Thermometer,
  Wind,
  type LucideIcon,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { formatPercent, formatTemp, formatWind } from "@/lib/format";
import { WeatherCondition, type Weather } from "@/lib/data";

/** Condition → Lucide icon. Full coverage of the WeatherCondition enum. */
const CONDITION_ICON: Record<WeatherCondition, LucideIcon> = {
  [WeatherCondition.Clear]: Sun,
  [WeatherCondition.PartlyCloudy]: CloudSun,
  [WeatherCondition.Cloudy]: Cloud,
  [WeatherCondition.LightRain]: CloudDrizzle,
  [WeatherCondition.Rain]: CloudRain,
  [WeatherCondition.Storm]: CloudLightning,
};

export interface WeatherCardProps {
  weather: Weather;
  /** Compact hides the detail grid (used in tight headers). */
  compact?: boolean;
  units?: "metric" | "imperial";
  className?: string;
}

function displayTemp(celsius: number, units: "metric" | "imperial"): string {
  if (units === "imperial") return `${Math.round((celsius * 9) / 5 + 32)}°F`;
  return formatTemp(celsius);
}

function displayWind(kmh: number, dir: string, units: "metric" | "imperial"): string {
  if (units === "imperial") return `${Math.round(kmh * 0.621371)} mph ${dir}`;
  return formatWind(kmh, dir);
}

export const WeatherCard = memo(function WeatherCard({
  weather,
  compact = false,
  units = "metric",
  className,
}: WeatherCardProps) {
  const Icon = CONDITION_ICON[weather.condition];
  return (
    <div className={className}>
      <div className="flex items-start gap-4">
        <Icon className="mt-1 h-12 w-12 text-white/70" aria-hidden="true" />
        <div>
          <div className="mono text-3xl font-extrabold">{displayTemp(weather.airTemp, units)}</div>
          <div className="text-[11px] text-white/55">{weather.label}</div>
        </div>
      </div>
      {!compact && (
        <dl className="mt-4 space-y-1 text-xs">
          <Row
            icon={<Thermometer className="h-3.5 w-3.5 text-[#ff8700]" />}
            label="Track Temp"
            value={displayTemp(weather.trackTemp, units)}
          />
          <Row
            icon={<Droplets className="h-3.5 w-3.5 text-[#00d5ff]" />}
            label="Humidity"
            value={formatPercent(weather.humidity)}
          />
          <Row
            icon={<CloudRain className="h-3.5 w-3.5 text-[#00d5ff]" />}
            label="Rain Chance"
            value={formatPercent(weather.rainChance)}
          />
          <Row
            icon={<Wind className="h-3.5 w-3.5 text-white/60" />}
            label="Wind"
            value={displayWind(weather.windSpeed, weather.windDirection, units)}
          />
        </dl>
      )}
    </div>
  );
});

function Row({ icon, label, value }: { icon: React.ReactNode; label: string; value: string }) {
  return (
    <div className="flex items-center justify-between">
      <dt className="flex items-center gap-1.5 text-white/55">
        {icon}
        {label}
      </dt>
      <dd className="mono font-semibold">{value}</dd>
    </div>
  );
}
