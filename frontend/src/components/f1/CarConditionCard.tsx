// CarConditionCard — labelled health bars for major car systems (engine,
// gearbox, ERS, etc.). Generic over any list of component readings.
import { memo } from "react";
import { cn } from "@/lib/utils";
import { formatPercent } from "@/lib/format";
import { ProgressBar } from "./ProgressBar";
import { healthColor } from "./theme";

export interface ComponentHealth {
  label: string;
  /** Health, 0–100 %. */
  value: number;
}

export interface CarConditionCardProps {
  components: readonly ComponentHealth[];
  className?: string;
}

export const CarConditionCard = memo(function CarConditionCard({
  components,
  className,
}: CarConditionCardProps) {
  return (
    <div className={cn("space-y-2", className)}>
      {components.map((item) => {
        const color = healthColor(item.value);
        return (
          <div key={item.label} className="flex min-w-0 items-center gap-2 text-xs">
            <span className="w-24 shrink-0 truncate text-white/55">{item.label}</span>
            <ProgressBar
              value={item.value}
              color={color}
              className="min-w-[24px] flex-1"
              aria-label={`${item.label} condition`}
            />
            <span className="mono w-10 shrink-0 text-right font-bold" style={{ color }}>
              {formatPercent(item.value)}
            </span>
          </div>
        );
      })}
    </div>
  );
});
