// DriverCard — driver portrait + identity + team livery. Three density variants
// cover the home leader card, driver monitor header and dense list rows.
import { memo } from "react";
import { cn } from "@/lib/utils";
import { getDriverImage } from "@/lib/assets";
import { getTeam, type Driver, type Team } from "@/lib/data";

export type DriverCardVariant = "full" | "compact" | "row";

export interface DriverCardProps {
  driver: Driver;
  /** Team override; defaults to the driver's constructor. */
  team?: Team;
  /** Optional classification position shown as a badge. */
  position?: number;
  variant?: DriverCardVariant;
  className?: string;
}

export const DriverCard = memo(function DriverCard({
  driver,
  team,
  position,
  variant = "full",
  className,
}: DriverCardProps) {
  const resolvedTeam = team ?? getTeam(driver.teamId);
  const portrait = getDriverImage(driver.code);

  const portraitSize =
    variant === "full" ? "h-28 w-24" : variant === "compact" ? "h-16 w-14" : "h-9 w-9";

  return (
    <div className={cn("flex items-center gap-3", variant === "row" && "gap-2", className)}>
      <div
        className={cn("relative shrink-0 overflow-hidden rounded-md", portraitSize)}
        style={{ borderLeft: `3px solid ${resolvedTeam.color}` }}
      >
        {portrait ? (
          <img
            src={portrait}
            alt={driver.fullName}
            loading="lazy"
            width={96}
            height={120}
            className="h-full w-full object-cover object-top"
          />
        ) : (
          <div className="grid h-full w-full place-items-center bg-white/[0.04]">
            <span className="mono text-xs font-black text-white/70">{driver.code}</span>
          </div>
        )}
      </div>

      <div className="min-w-0 flex-1 leading-tight">
        <div className="flex items-center gap-1.5">
          {position != null && (
            <span className="mono text-[11px] font-black text-white/45">P{position}</span>
          )}
          <span className={cn("truncate font-bold", variant === "full" ? "text-lg" : "text-sm")}>
            {variant === "row" ? driver.code : driver.fullName}
          </span>
          <span className="mono ml-auto shrink-0 text-[10px] font-semibold text-white/45">
            {driver.countryCode}
          </span>
        </div>
        <div className="flex items-center gap-1.5 text-xs text-white/55">
          <span
            className="inline-block h-2 w-2 rounded-full"
            style={{ background: resolvedTeam.color }}
            aria-hidden="true"
          />
          <span className="truncate">{resolvedTeam.shortName}</span>
          <span className="mono ml-auto text-white/45">#{driver.number}</span>
        </div>
      </div>
    </div>
  );
});
