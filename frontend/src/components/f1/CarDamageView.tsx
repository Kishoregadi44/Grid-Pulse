// CarDamageView — a schematic top-view F1 car whose components are tinted by
// their health (green→yellow→red). Replaces the placeholder damage rectangle.
import { memo } from "react";
import { cn } from "@/lib/utils";
import { formatPercent } from "@/lib/format";
import { healthColor } from "./theme";

export interface CarDamage {
  frontWing: number;
  rearWing: number;
  floor: number;
  sidepods: number;
  diffuser: number;
}

export interface CarDamageViewProps {
  damage: CarDamage;
  /** Livery color used for undamaged bodywork tint. */
  liveryColor?: string;
  className?: string;
}

const PART_LABELS: Record<keyof CarDamage, string> = {
  frontWing: "Front Wing",
  rearWing: "Rear Wing",
  floor: "Floor",
  sidepods: "Sidepods",
  diffuser: "Diffuser",
};

export const CarDamageView = memo(function CarDamageView({
  damage,
  liveryColor = "#3671c6",
  className,
}: CarDamageViewProps) {
  const fill = (part: keyof CarDamage) =>
    damage[part] >= 99 ? liveryColor : healthColor(damage[part]);
  return (
    <div className={cn("flex items-center gap-4", className)}>
      <svg
        viewBox="0 0 120 200"
        className="h-40 w-auto shrink-0"
        role="img"
        aria-label="Car damage top view"
      >
        {/* Front wing */}
        <rect x="20" y="8" width="80" height="12" rx="3" fill={fill("frontWing")} opacity="0.9" />
        {/* Nose */}
        <path d="M54 20 L66 20 L62 46 L58 46 Z" fill={liveryColor} opacity="0.7" />
        {/* Sidepods */}
        <rect x="24" y="70" width="18" height="60" rx="6" fill={fill("sidepods")} opacity="0.9" />
        <rect x="78" y="70" width="18" height="60" rx="6" fill={fill("sidepods")} opacity="0.9" />
        {/* Floor */}
        <rect x="44" y="52" width="32" height="96" rx="8" fill={fill("floor")} opacity="0.85" />
        {/* Diffuser */}
        <rect x="40" y="150" width="40" height="14" rx="3" fill={fill("diffuser")} opacity="0.9" />
        {/* Rear wing */}
        <rect x="26" y="176" width="68" height="14" rx="3" fill={fill("rearWing")} opacity="0.9" />
        {/* Wheels */}
        {[
          [14, 34],
          [90, 34],
          [14, 150],
          [90, 150],
        ].map(([x, y], i) => (
          <rect key={i} x={x} y={y} width="16" height="30" rx="4" fill="#1a1a1a" stroke="#333" />
        ))}
      </svg>

      <dl className="flex-1 space-y-1 text-xs">
        {(Object.keys(PART_LABELS) as (keyof CarDamage)[]).map((part) => {
          const value = damage[part];
          return (
            <div key={part} className="flex items-center justify-between">
              <dt className="text-white/55">{PART_LABELS[part]}</dt>
              <dd
                className="mono font-bold"
                style={{ color: value >= 99 ? "#22c55e" : healthColor(value) }}
              >
                {formatPercent(value)}
              </dd>
            </div>
          );
        })}
      </dl>
    </div>
  );
});
