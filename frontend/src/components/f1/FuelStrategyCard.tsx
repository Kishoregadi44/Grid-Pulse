// FuelStrategyCard — fuel remaining, estimated laps left, consumption, mix and
// pit-stop count, with a segmented fuel-level bar.
import { memo } from "react";
import { cn } from "@/lib/utils";
import { Fuel } from "lucide-react";
import { MiniStat } from "./MiniStat";

export type FuelMix = "LEAN" | "STANDARD" | "RICH";

/** Fuel telemetry payload — maps directly to a future car-data source. */
export interface FuelStrategyState {
  /** Fuel remaining, litres. */
  remainingL: number;
  /** Full-tank capacity, litres — scales the level bar. */
  capacityL?: number;
  /** Estimated laps of fuel remaining. */
  lapsLeft: number;
  /** Consumption, litres per lap. */
  consumptionL: number;
  mix: FuelMix;
  pitStops: number;
}

export interface FuelStrategyCardProps extends FuelStrategyState {
  /** Number of segments in the level bar. */
  segments?: number;
  units?: "metric" | "imperial";
  className?: string;
}

export const FuelStrategyCard = memo(function FuelStrategyCard({
  remainingL,
  capacityL = 110,
  lapsLeft,
  consumptionL,
  mix,
  pitStops,
  segments = 14,
  units = "metric",
  className,
}: FuelStrategyCardProps) {
  const filled = Math.round((Math.max(0, Math.min(remainingL, capacityL)) / capacityL) * segments);
  const remainingDisplay =
    units === "imperial"
      ? `${(remainingL * 0.264172).toFixed(1)} gal`
      : `${remainingL.toFixed(1)} L`;
  const consumptionDisplay =
    units === "imperial"
      ? `${(consumptionL * 0.264172).toFixed(2)} gal/LAP`
      : `${consumptionL.toFixed(2)} L/LAP`;
  return (
    <div className={cn("space-y-3", className)}>
      <div className="flex items-center gap-3">
        <Fuel className="h-8 w-8 text-[#ffd60a]" aria-hidden="true" />
        <div className="grid flex-1 grid-cols-2 gap-2">
          <MiniStat label="Fuel Remaining" value={remainingDisplay} />
          <MiniStat label="Est. Laps Left" value={`${lapsLeft} LAPS`} />
        </div>
      </div>

      <div className="flex items-center gap-2" aria-label={`Fuel level ${filled} of ${segments}`}>
        <span className="text-[10px] text-white/45">E</span>
        <div className="flex h-3 flex-1 gap-0.5">
          {Array.from({ length: segments }).map((_, i) => (
            <span
              key={i}
              className="flex-1 rounded-sm"
              style={{ background: i < filled ? "#ffd60a" : "#222" }}
            />
          ))}
        </div>
        <span className="text-[10px] text-white/45">F</span>
      </div>

      <div className="grid grid-cols-3 gap-3">
        <MiniStat label="Fuel Mix" value={mix} className="min-w-0" />
        <MiniStat label="Cons. / Lap" value={consumptionDisplay} className="min-w-0" />
        <MiniStat label="Stops" value={pitStops} className="min-w-0" />
      </div>
    </div>
  );
});
