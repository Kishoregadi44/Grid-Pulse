// TeamRadioVisualizer — an audio-style bar meter indicating live team radio.
// Bar heights are deterministic (SSR-safe); when active the bars shimmer via a
// staggered pulse that respects reduced-motion.
import { memo } from "react";
import { cn } from "@/lib/utils";

export interface TeamRadioVisualizerProps {
  /** When true, the meter animates and shows an ACTIVE label. */
  active?: boolean;
  /** Number of bars. */
  bars?: number;
  className?: string;
}

/** Deterministic bar height (%) from index — stable across SSR/CSR. */
function barHeight(i: number): number {
  return 25 + Math.abs(Math.sin(i * 1.7)) * 70;
}

export const TeamRadioVisualizer = memo(function TeamRadioVisualizer({
  active = false,
  bars = 30,
  className,
}: TeamRadioVisualizerProps) {
  return (
    <div className={cn("space-y-1", className)}>
      <div
        className="flex h-5 items-end gap-0.5"
        role="img"
        aria-label={active ? "Team radio active" : "Team radio idle"}
      >
        {Array.from({ length: bars }).map((_, i) => (
          <span
            key={i}
            className={cn(
              "w-1 rounded-sm bg-[#22c55e]/70",
              active && "animate-pulse motion-reduce:animate-none",
            )}
            style={{ height: `${barHeight(i)}%`, animationDelay: `${(i % 6) * 90}ms` }}
          />
        ))}
      </div>
      <div
        className={cn(
          "text-right text-[10px] font-bold",
          active ? "text-[#22c55e]" : "text-white/40",
        )}
      >
        {active ? "ACTIVE" : "IDLE"}
      </div>
    </div>
  );
});
