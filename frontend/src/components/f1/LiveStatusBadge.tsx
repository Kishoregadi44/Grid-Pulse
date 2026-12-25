// LiveStatusBadge — the pulsing "● LIVE" indicator used in panel headers.
import { memo } from "react";
import { cn } from "@/lib/utils";

export interface LiveStatusBadgeProps {
  /** Text shown next to the dot. */
  label?: string;
  /** When false, the dot stops pulsing and dims (e.g. session not live). */
  active?: boolean;
  className?: string;
}

/** Small, reusable live indicator. Uses the shared `live-dot` CSS utility. */
export const LiveStatusBadge = memo(function LiveStatusBadge({
  label = "LIVE",
  active = true,
  className,
}: LiveStatusBadgeProps) {
  return (
    <span
      className={cn(
        "flex items-center gap-1.5 text-[10px] font-bold tracking-widest",
        active ? "text-[#ff1e1e]" : "text-white/40",
        className,
      )}
      role="status"
      aria-live="polite"
    >
      <span
        className={cn("live-dot", !active && "opacity-40 [animation:none]")}
        aria-hidden="true"
      />
      {label}
    </span>
  );
});
