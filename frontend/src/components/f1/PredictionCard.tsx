// PredictionCard — model win probabilities (team-colored bars) with an optional
// predicted podium and safety-car probability. Consumes joined prediction views.
import { memo } from "react";
import { cn } from "@/lib/utils";
import { formatPercent } from "@/lib/format";
import type { DriverCode, WinPredictionView } from "@/lib/data";
import { ProgressBar } from "./ProgressBar";
import { F1_COLORS } from "./theme";

export interface PredictionCardProps {
  predictions: readonly WinPredictionView[];
  /** Predicted podium, in order — rendered as three tiles. */
  podium?: readonly WinPredictionView[];
  /** Safety-car probability, 0–100 %. */
  safetyCarProbability?: number;
  className?: string;
  compact?: boolean;
  onSelectDriver?: (code: DriverCode) => void;
}

export const PredictionCard = memo(function PredictionCard({
  predictions,
  podium,
  safetyCarProbability,
  className,
  compact = false,
  onSelectDriver,
}: PredictionCardProps) {
  const interactive = Boolean(onSelectDriver);

  return (
    <div className={cn(compact ? "space-y-2" : "space-y-3", className)}>
      <ul className={cn(compact ? "space-y-1 text-[10px]" : "space-y-2 text-xs")}>
        {predictions.map((row, i) => (
          <li
            key={row.code}
            onClick={interactive ? () => onSelectDriver?.(row.code) : undefined}
            className={cn(
              "flex items-center gap-2",
              compact && "rounded px-1 py-0.5",
              interactive && "cursor-pointer transition-colors hover:bg-white/[0.05]",
            )}
          >
            <span className="w-3 font-mono text-[9px] text-white/40 tabular-nums">{i + 1}</span>
            <span
              className="h-2.5 w-0.5 shrink-0 rounded-full"
              style={{ backgroundColor: row.team.color }}
            />
            <span
              className={cn(
                "shrink-0 truncate font-semibold text-white/90",
                compact ? "w-[74px]" : "w-24",
              )}
            >
              {row.driver.lastName}
            </span>
            <ProgressBar
              value={row.probability}
              height={compact ? 4 : 6}
              color={row.team.color}
              className="flex-1"
              aria-label={`${row.driver.fullName} win probability`}
            />
            <span className="w-8 shrink-0 text-right font-mono font-bold text-white tabular-nums">
              {formatPercent(row.probability)}
            </span>
          </li>
        ))}
      </ul>

      {podium && podium.length > 0 && (
        <div>
          <div
            className={cn(
              "text-center font-bold uppercase tracking-widest text-white/45",
              compact ? "mb-1 text-[8px]" : "mb-2 text-[10px]",
            )}
          >
            Predicted Podium
          </div>
          <div className={cn("grid grid-cols-3 text-center", compact ? "gap-1.5" : "gap-2")}>
            {podium.slice(0, 3).map((row, i) => (
              <button
                key={row.code}
                type="button"
                disabled={!interactive}
                onClick={interactive ? () => onSelectDriver?.(row.code) : undefined}
                className={cn(
                  "rounded-md border border-white/[0.08] transition-colors",
                  compact ? "px-1.5 py-1" : "p-2",
                  interactive && "cursor-pointer hover:border-white/25",
                )}
                style={{ background: `${row.team.color}20` }}
              >
                <div
                  className={cn(
                    "font-mono font-black leading-none text-white tabular-nums",
                    compact ? "text-sm" : "text-2xl",
                  )}
                >
                  P{i + 1}
                </div>
                <div
                  className={cn(
                    "font-mono font-bold tracking-wide",
                    compact ? "mt-0.5 text-[9px]" : "mt-1 text-[10px]",
                  )}
                  style={{ color: row.team.color }}
                >
                  {row.code}
                </div>
              </button>
            ))}
          </div>
        </div>
      )}

      {safetyCarProbability != null && (
        <div
          className={cn(
            "flex items-center gap-2 border-t border-white/[0.07]",
            compact ? "pt-1.5 text-[9px]" : "pt-3 text-[11px]",
          )}
        >
          <span className="shrink-0 font-bold uppercase tracking-wider text-white/45">SC Prob</span>
          <ProgressBar
            value={safetyCarProbability}
            height={compact ? 4 : 6}
            color={F1_COLORS.warning}
            className="flex-1"
            aria-label="Safety car probability"
          />
          <span className="font-mono font-bold text-amber-300 tabular-nums">
            {formatPercent(safetyCarProbability)}
          </span>
        </div>
      )}
    </div>
  );
});
