// ProgressBar — a thin horizontal meter used for probabilities, wear, health.
import { memo } from "react";
import { cn } from "@/lib/utils";

export interface ProgressBarProps {
  /** Fill fraction, 0–100. Clamped for safety. */
  value: number;
  color?: string;
  /** Track height in pixels. */
  height?: number;
  /** Optional gradient end color (creates a left→right gradient fill). */
  gradientTo?: string;
  className?: string;
  "aria-label"?: string;
}

export const ProgressBar = memo(function ProgressBar({
  value,
  color = "#ff1e1e",
  height = 6,
  gradientTo,
  className,
  "aria-label": ariaLabel,
}: ProgressBarProps) {
  const pct = Math.max(0, Math.min(100, value));
  const background = gradientTo ? `linear-gradient(90deg, ${color}, ${gradientTo})` : color;
  return (
    <div
      className={cn("overflow-hidden rounded-full bg-white/10", className)}
      style={{ height }}
      role="progressbar"
      aria-valuenow={Math.round(pct)}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-label={ariaLabel}
    >
      <div
        className="h-full rounded-full transition-[width] duration-500 ease-out"
        style={{ width: `${pct}%`, background }}
      />
    </div>
  );
});
