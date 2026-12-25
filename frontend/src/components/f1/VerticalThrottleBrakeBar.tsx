// VerticalThrottleBrakeBar — animated vertical throttle (green) and brake (red)
// bars. Fills animate via CSS height transitions and honor reduced-motion.
import { memo } from "react";
import { cn } from "@/lib/utils";
import { formatPercent } from "@/lib/format";
import { F1_COLORS } from "./theme";

export interface VerticalThrottleBrakeBarProps {
  /** Throttle application, 0–100 %. */
  throttle: number;
  /** Brake application, 0–100 %. */
  brake: number;
  /** Bar height in pixels. */
  height?: number;
  className?: string;
}

export const VerticalThrottleBrakeBar = memo(function VerticalThrottleBrakeBar({
  throttle,
  brake,
  height = 128,
  className,
}: VerticalThrottleBrakeBarProps) {
  return (
    <div className={cn("flex items-end gap-4", className)}>
      <Bar label="THROTTLE" value={throttle} color={F1_COLORS.throttle} height={height} />
      <Bar label="BRAKE" value={brake} color={F1_COLORS.brake} height={height} />
    </div>
  );
});

function Bar({
  label,
  value,
  color,
  height,
}: {
  label: string;
  value: number;
  color: string;
  height: number;
}) {
  const pct = Math.max(0, Math.min(100, value));
  return (
    <div className="flex flex-1 flex-col items-center gap-1">
      <span className="mono text-lg font-black" style={{ color }}>
        {formatPercent(pct)}
      </span>
      <div
        className="relative w-full overflow-hidden rounded-md bg-white/[0.06]"
        style={{ height }}
        role="progressbar"
        aria-label={label}
        aria-valuenow={Math.round(pct)}
        aria-valuemin={0}
        aria-valuemax={100}
      >
        <div
          className="absolute inset-x-0 bottom-0 rounded-md transition-[height] duration-200 ease-out motion-reduce:transition-none"
          style={{ height: `${pct}%`, background: `linear-gradient(180deg, ${color}, ${color}88)` }}
        />
      </div>
      <span className="text-[10px] tracking-widest text-white/55">{label}</span>
    </div>
  );
}
