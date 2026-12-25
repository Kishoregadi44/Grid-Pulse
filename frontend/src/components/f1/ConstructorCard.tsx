// ConstructorCard — a single constructors'-championship entry (position, team,
// points, optional gap). Pairs with StandingsTable for the leader spotlight.
import { memo } from "react";
import { cn } from "@/lib/utils";
import { getTeamLogo } from "@/lib/assets";
import type { Team } from "@/lib/data";

export interface ConstructorCardProps {
  team: Team;
  position: number;
  points: number;
  /** Gap to the leader (e.g. "-114" or "—"). */
  gap?: string;
  className?: string;
}

export const ConstructorCard = memo(function ConstructorCard({
  team,
  position,
  points,
  gap,
  className,
}: ConstructorCardProps) {
  const logo = getTeamLogo(team.id);
  return (
    <div
      className={cn(
        "flex items-center gap-4 rounded-md border border-white/10 bg-white/[0.02] p-3",
        className,
      )}
      style={{ borderLeft: `3px solid ${team.color}` }}
    >
      <div className="grid h-12 w-16 shrink-0 place-items-center overflow-hidden rounded-md bg-white/[0.04]">
        {logo ? (
          <img
            src={logo}
            alt={`${team.name} logo`}
            loading="lazy"
            width={64}
            height={48}
            className="h-full w-full object-contain"
          />
        ) : (
          <span className="mono text-lg font-black" style={{ color: team.color }}>
            {team.code}
          </span>
        )}
      </div>
      <div className="min-w-0 flex-1">
        <div className="truncate text-base font-bold">{team.name}</div>
        <div className="mt-1 flex items-baseline gap-2">
          <span className="mono text-3xl font-extrabold">{points}</span>
          <span className="text-[10px] font-semibold text-white/55">PTS</span>
        </div>
      </div>
      <div className="text-right leading-tight">
        <div className="mono text-xl font-black">
          {position}
          {ordinalSuffix(position)}
        </div>
        {gap && <div className="mono text-[11px] text-white/55">{gap}</div>}
      </div>
    </div>
  );
});

/** English ordinal suffix for a position number (1 → "st", 2 → "nd", …). */
function ordinalSuffix(n: number): string {
  const rem100 = n % 100;
  if (rem100 >= 11 && rem100 <= 13) return "TH";
  switch (n % 10) {
    case 1:
      return "ST";
    case 2:
      return "ND";
    case 3:
      return "RD";
    default:
      return "TH";
  }
}
