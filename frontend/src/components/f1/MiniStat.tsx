// MiniStat — a compact label-over-value pair for dense stat grids (no border).
import { memo, type ReactNode } from "react";
import { cn } from "@/lib/utils";

export interface MiniStatProps {
  label: string;
  value: ReactNode;
  accent?: string;
  align?: "left" | "center" | "right";
  className?: string;
}

export const MiniStat = memo(function MiniStat({
  label,
  value,
  accent,
  align = "left",
  className,
}: MiniStatProps) {
  return (
    <div
      className={cn(
        align === "center" && "text-center",
        align === "right" && "text-right",
        className,
      )}
    >
      <div className="text-[10px] uppercase tracking-wider text-white/55">{label}</div>
      <div className="mono text-sm font-bold" style={accent ? { color: accent } : undefined}>
        {value}
      </div>
    </div>
  );
});
