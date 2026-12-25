// TyreWearCard — four-corner tyre visualization showing temperature, wear and
// pressure per corner, plus compound, age and remaining life. Replaces the
// simplistic single-tyre graphic on the Driver Monitor.
import { memo } from "react";
import { cn } from "@/lib/utils";
import { formatPercent, formatTemp } from "@/lib/format";
import { getTyre, type TyreCompound } from "@/lib/data";
import { healthColor } from "./theme";
import { TyreIndicator } from "./TyreIndicator";

export type TyreCorner = "FL" | "FR" | "RL" | "RR";

export interface TyreCornerData {
  position: TyreCorner;
  /** Wear consumed, 0–100 %. */
  wear: number;
  /** Surface temperature, °C. */
  temp: number;
  /** Pressure, PSI. */
  pressure: number;
}

export interface TyreWearCardProps {
  compound: TyreCompound;
  corners: readonly TyreCornerData[];
  /** Tyre age in laps. */
  age?: number;
  /** Estimated remaining life, 0–100 %. */
  remainingLife?: number;
  units?: "metric" | "imperial";
  className?: string;
}

const CORNER_ORDER: TyreCorner[] = ["FL", "FR", "RL", "RR"];

function displayTyreTemp(celsius: number, units: "metric" | "imperial"): string {
  if (units === "imperial") return `${Math.round((celsius * 9) / 5 + 32)}°F`;
  return formatTemp(celsius);
}

export const TyreWearCard = memo(function TyreWearCard({
  compound,
  corners,
  age,
  remainingLife,
  units = "metric",
  className,
}: TyreWearCardProps) {
  const tyre = getTyre(compound);
  const byPosition = new Map(corners.map((c) => [c.position, c]));

  return (
    <div className={cn("space-y-3", className)}>
      <div className="flex items-center justify-between text-xs">
        <div className="flex items-center gap-2">
          <TyreIndicator compound={compound} size={22} />
          <span className="font-bold" style={{ color: tyre.color }}>
            {tyre.label.toUpperCase()}
          </span>
        </div>
        {age != null && <span className="mono text-white/70">{age} LAPS</span>}
        {remainingLife != null && (
          <span className="mono font-bold" style={{ color: healthColor(remainingLife) }}>
            {formatPercent(remainingLife)} LIFE
          </span>
        )}
      </div>

      <div className="grid grid-cols-2 gap-2">
        {CORNER_ORDER.map((pos) => {
          const data = byPosition.get(pos);
          return (
            <div key={pos} className="rounded-md border border-white/10 bg-white/[0.02] p-2">
              <div className="mb-1 flex items-center justify-between">
                <span className="mono text-[10px] font-bold text-white/55">{pos}</span>
                <span
                  className="h-6 w-6 rounded-full border-[3px]"
                  style={{ borderColor: data ? healthColor(100 - data.wear) : "#333" }}
                  aria-hidden="true"
                />
              </div>
              {data ? (
                <dl className="space-y-0.5 text-[10px]">
                  <Metric label="TEMP" value={displayTyreTemp(data.temp, units)} color="#00d5ff" />
                  <Metric
                    label="WEAR"
                    value={formatPercent(data.wear)}
                    color={healthColor(100 - data.wear)}
                  />
                  <Metric label="PSI" value={data.pressure.toFixed(1)} />
                </dl>
              ) : (
                <div className="text-[10px] text-white/30">—</div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
});

function Metric({ label, value, color }: { label: string; value: string; color?: string }) {
  return (
    <div className="flex items-center justify-between">
      <dt className="text-white/45">{label}</dt>
      <dd className="mono font-bold" style={color ? { color } : undefined}>
        {value}
      </dd>
    </div>
  );
}
