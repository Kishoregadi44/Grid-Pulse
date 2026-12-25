// TeamCard — constructor identity: logo, car render, name, power unit and base.
import { memo } from "react";
import { cn } from "@/lib/utils";
import { getCarImage, getTeamLogo } from "@/lib/assets";
import type { Team } from "@/lib/data";

export interface TeamCardProps {
  team: Team;
  /** Show the top-view car render alongside the logo. */
  showCar?: boolean;
  className?: string;
}

export const TeamCard = memo(function TeamCard({ team, showCar = true, className }: TeamCardProps) {
  const logo = getTeamLogo(team.id);
  const car = getCarImage(team.id);
  return (
    <div
      className={cn(
        "flex items-center gap-4 rounded-md border border-white/10 bg-white/[0.02] p-3",
        className,
      )}
      style={{ borderLeft: `3px solid ${team.color}` }}
    >
      <div className="grid h-14 w-14 shrink-0 place-items-center overflow-hidden rounded-md bg-white/[0.04]">
        {logo ? (
          <img
            src={logo}
            alt={`${team.name} logo`}
            loading="lazy"
            width={56}
            height={56}
            className="h-full w-full object-contain"
          />
        ) : (
          <span className="mono text-xs font-black" style={{ color: team.color }}>
            {team.code}
          </span>
        )}
      </div>
      <div className="min-w-0 flex-1 leading-tight">
        <div className="truncate text-sm font-bold">{team.name}</div>
        <div className="text-[11px] text-white/55">{team.powerUnit}</div>
        <div className="text-[10px] text-white/40">{team.base}</div>
      </div>
      {showCar && car && (
        <img
          src={car}
          alt={`${team.shortName} car`}
          loading="lazy"
          width={120}
          height={40}
          className="hidden h-10 w-auto object-contain sm:block"
        />
      )}
    </div>
  );
});
