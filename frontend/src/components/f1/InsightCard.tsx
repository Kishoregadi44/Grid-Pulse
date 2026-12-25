import type { ReactNode } from "react";
import { Info } from "lucide-react";
import { cn } from "@/lib/utils";
import { F1_COLORS } from "./theme";
import { SEMANTIC_COLORS } from "@/lib/design-system";

export type InsightTone = "info" | "positive" | "warning" | "racing";

export interface InsightCardProps {
  title?: string;
  tone?: InsightTone;
  icon?: ReactNode;
  children: ReactNode;
  className?: string;
}

const TONE_ACCENT: Record<InsightTone, string> = {
  info: F1_COLORS.telemetry,
  positive: SEMANTIC_COLORS.success,
  warning: SEMANTIC_COLORS.warning,
  racing: F1_COLORS.racingRed,
};

export function InsightCard({ title, tone = "info", icon, children, className }: InsightCardProps) {
  const accent = TONE_ACCENT[tone];

  return (
    <div
      className={cn(
        "rounded-lg border border-white/[0.08] border-l-2 bg-[#101319] px-3.5 py-3 transition-colors",
        className,
      )}
      style={{ borderLeftColor: accent }}
    >
      <div className="flex items-start gap-2.5">
        <div className="mt-0.5 shrink-0" style={{ color: accent }}>
          {icon ?? <Info className="h-4 w-4" aria-hidden="true" />}
        </div>
        <div className="min-w-0 flex-1">
          {title && (
            <div
              className="mb-0.5 text-[11px] font-semibold uppercase tracking-[0.06em]"
              style={{ color: accent }}
            >
              {title}
            </div>
          )}
          <div className="text-xs leading-relaxed text-white/85">{children}</div>
        </div>
      </div>
    </div>
  );
}
