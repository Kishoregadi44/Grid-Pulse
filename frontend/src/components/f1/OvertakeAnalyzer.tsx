// OvertakeAnalyzer — live wheel-to-wheel battles with an estimated overtake
// probability bar per battle. Consumes joined overtake-battle views.
import { memo } from "react";
import { cn } from "@/lib/utils";
import { formatPercent } from "@/lib/format";
import type { DriverCode, OvertakeBattleView } from "@/lib/data";
import { ProgressBar } from "./ProgressBar";
import { F1_COLORS } from "./theme";

export interface OvertakeAnalyzerProps {
  battles: readonly OvertakeBattleView[];
  className?: string;
  compact?: boolean;
  /** Optional gap label per battle, keyed `${attacker}-${defender}`. */
  gapLabels?: Record<string, string>;
  /** Optional tyre age delta (defenderAge - attackerAge; positive = attacker fresher). */
  tyreDeltas?: Record<string, number>;
  emptyMessage?: string;
  onSelectBattle?: (attacker: DriverCode, defender: DriverCode) => void;
}

export const OvertakeAnalyzer = memo(function OvertakeAnalyzer({
  battles,
  className,
  compact = false,
  gapLabels,
  tyreDeltas,
  emptyMessage = "No close wheel-to-wheel battles right now",
  onSelectBattle,
}: OvertakeAnalyzerProps) {
  if (battles.length === 0) {
    return (
      <div
        className={cn(
          "grid h-full min-h-[100px] place-items-center text-center text-[10px] text-white/40",
          className,
        )}
      >
        {emptyMessage}
      </div>
    );
  }

  return (
    <div className={cn(compact ? "space-y-1.5" : "space-y-3", className)}>
      <div className="flex items-center justify-between text-[9px] font-bold uppercase tracking-wider text-white/40">
        <span>Battle</span>
        <span>Overtake Chance</span>
      </div>
      <ul className={cn(compact ? "space-y-1.5 text-[11px]" : "space-y-3 text-xs")}>
        {battles.map((battle) => {
          const key = `${battle.attacker}-${battle.defender}`;
          const gapText = gapLabels?.[key];
          const tyreDelta = tyreDeltas?.[key];
          const interactive = Boolean(onSelectBattle);

          return (
            <li
              key={key}
              onClick={
                interactive ? () => onSelectBattle?.(battle.attacker, battle.defender) : undefined
              }
              className={cn(
                compact
                  ? "space-y-1 rounded border border-white/[0.05] bg-[#070d19]/90 px-2 py-1.5"
                  : "space-y-1",
                interactive &&
                  "cursor-pointer transition-colors hover:border-white/[0.14] hover:bg-white/[0.04]",
              )}
            >
              <div className="flex items-center justify-between gap-2">
                <div className="flex min-w-0 items-center gap-1.5">
                  <span className="font-mono font-bold tracking-wide">
                    <span style={{ color: battle.attackerTeam.color }}>{battle.attacker}</span>
                    <span className="mx-1 text-white/35" aria-hidden="true">
                      →
                    </span>
                    <span style={{ color: battle.defenderTeam.color }}>{battle.defender}</span>
                  </span>
                  {gapText && (
                    <span className="rounded bg-white/[0.06] px-1 py-0.5 font-mono text-[8px] font-semibold text-white/65 tabular-nums">
                      {gapText}
                    </span>
                  )}
                  {tyreDelta != null && tyreDelta !== 0 && (
                    <span
                      className={cn(
                        "font-mono text-[8px] font-bold tabular-nums",
                        tyreDelta > 0 ? "text-emerald-400/90" : "text-amber-400/80",
                      )}
                      title={`Tyre age delta: ${tyreDelta > 0 ? `attacker ${tyreDelta}L fresher` : `defender ${Math.abs(tyreDelta)}L fresher`}`}
                    >
                      {tyreDelta > 0 ? `+${tyreDelta}L` : `${tyreDelta}L`}
                    </span>
                  )}
                </div>
                <span className="shrink-0 font-mono text-[10px] font-bold text-white tabular-nums">
                  {formatPercent(battle.probability)}
                </span>
              </div>
              <ProgressBar
                value={battle.probability}
                height={compact ? 4 : 6}
                color={F1_COLORS.throttle}
                gradientTo="#a3e635"
                aria-label={`${battle.attacker} overtaking ${battle.defender}`}
              />
            </li>
          );
        })}
      </ul>
    </div>
  );
});
