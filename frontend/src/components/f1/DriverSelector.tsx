// DriverSelector — a keyboard-accessible driver picker (horizontal strip or
// vertical list). Controlled via `selected` + `onSelect`. Team color marks the
// active driver; portraits load lazily.
import { memo, useCallback } from "react";
import { cn } from "@/lib/utils";
import { getDriverImage } from "@/lib/assets";
import { getTeam, type Driver, type DriverCode } from "@/lib/data";

export interface DriverSelectorProps {
  drivers: readonly Driver[];
  selected: DriverCode;
  onSelect: (code: DriverCode) => void;
  orientation?: "horizontal" | "vertical";
  className?: string;
}

export const DriverSelector = memo(function DriverSelector({
  drivers,
  selected,
  onSelect,
  orientation = "horizontal",
  className,
}: DriverSelectorProps) {
  return (
    <div
      role="listbox"
      aria-label="Select driver"
      aria-orientation={orientation}
      className={cn(
        "flex gap-2",
        orientation === "horizontal" ? "overflow-x-auto" : "flex-col",
        className,
      )}
    >
      {drivers.map((driver) => (
        <DriverOption
          key={driver.code}
          driver={driver}
          active={driver.code === selected}
          onSelect={onSelect}
        />
      ))}
    </div>
  );
});

interface OptionProps {
  driver: Driver;
  active: boolean;
  onSelect: (code: DriverCode) => void;
}

const DriverOption = memo(function DriverOption({ driver, active, onSelect }: OptionProps) {
  const team = getTeam(driver.teamId);
  const portrait = getDriverImage(driver.code);
  const handleClick = useCallback(() => onSelect(driver.code), [driver.code, onSelect]);

  return (
    <button
      type="button"
      role="option"
      aria-selected={active}
      onClick={handleClick}
      className={cn(
        "flex items-center gap-2 rounded-md border px-3 py-1.5 text-left transition-[color,background-color,border-color]",
        "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#e10600]/60",
        active
          ? "border-[#e10600] bg-[#e10600]/10"
          : "border-white/[0.08] bg-white/[0.02] hover:bg-white/[0.05]",
      )}
    >
      <span
        className="grid h-7 w-7 shrink-0 place-items-center overflow-hidden rounded-full"
        style={{ background: team.color }}
      >
        {portrait ? (
          <img
            src={portrait}
            alt=""
            loading="lazy"
            width={28}
            height={28}
            className="h-full w-full object-cover object-top"
          />
        ) : (
          <span className="text-[9px] font-black text-white">{driver.code[0]}</span>
        )}
      </span>
      <span className="leading-tight">
        <span className="block text-xs font-bold">{driver.code}</span>
        <span className="block text-[10px] text-white/55">{team.shortName}</span>
      </span>
    </button>
  );
});
