// TyreIndicator — the circular compound badge (S/M/H/I/W) with optional age.
// Colors and letters come from the data-layer tyre metadata (getTyre).
import { memo } from "react";
import { cn } from "@/lib/utils";
import { getTyre, type TyreCompound } from "@/lib/data";

export interface TyreIndicatorProps {
  compound: TyreCompound;
  /** Tyre age in laps, shown beside the badge when provided. */
  age?: number;
  /** Badge diameter in pixels. */
  size?: number;
  showAge?: boolean;
  className?: string;
}

export const TyreIndicator = memo(function TyreIndicator({
  compound,
  age,
  size = 20,
  showAge = false,
  className,
}: TyreIndicatorProps) {
  const tyre = getTyre(compound);
  return (
    <span className={cn("inline-flex items-center gap-1.5", className)}>
      <span
        className="inline-grid place-items-center rounded-full font-black"
        style={{
          width: size,
          height: size,
          background: tyre.color,
          color: tyre.textColor,
          fontSize: size * 0.5,
        }}
        title={tyre.label}
        aria-label={`${tyre.label} tyre`}
      >
        {tyre.letter}
      </span>
      {showAge && age != null && <span className="mono text-[11px] text-white/70">{age}L</span>}
    </span>
  );
});
