import * as React from "react";
import { useNavigate } from "@tanstack/react-router";
import {
  CommandDialog,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from "@/components/ui/command";
import { CarFront, Compass, Flag, User, Users } from "lucide-react";
import { useAppState } from "@/lib/app-state";
import {
  DRIVERS,
  getAllDriver2026Analytics,
  getCircuit,
  getDriversByTeam,
  getTeam,
  RACE_CALENDAR,
  RaceStatus,
  TEAM_LIST,
  type DriverCode,
} from "@/lib/data";

const QUICK_PAGES = [
  { label: "Home Dashboard", to: "/" },
  { label: "Live Timing", to: "/live-timing" },
  { label: "2026 Schedule", to: "/schedule" },
  { label: "2026 Results & Records", to: "/results" },
  { label: "Driver Standings", to: "/driver-standings" },
  { label: "Constructor Standings", to: "/constructor-standings" },
  { label: "2026 Drivers Grid", to: "/drivers" },
  { label: "2026 Teams Grid", to: "/teams" },
  { label: "Driver Stats Explorer", to: "/driver-stats" },
  { label: "Head To Head", to: "/head-to-head" },
  { label: "Pit Stops", to: "/pit-stops" },
  { label: "Technical Updates, PU Elements & Destructors", to: "/technical" },
  { label: "Driver Monitor (Cockpit)", to: "/driver-monitor" },
  { label: "Telemetry Workbench", to: "/telemetry" },
  { label: "Platform Settings", to: "/settings" },
] as const;

export function SearchDialog({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const navigate = useNavigate();
  const { setSelectedDriver, setSelectedRound } = useAppState();

  const closeAndRun = (action: () => void) => {
    action();
    onOpenChange(false);
  };

  // Real 2026 starters (22 regular grid + reserve starters TSU/CAM/HIR) with real 2026 numbers
  const drivers2026 = React.useMemo(() => {
    return getAllDriver2026Analytics().map((entry) => {
      const base = DRIVERS[entry.code as DriverCode];
      const team = getTeam(entry.teamId);
      return {
        code: entry.code,
        fullName: entry.fullName,
        number: entry.number,
        countryCode: base?.countryCode ?? "FIA",
        teamShortName: team?.shortName ?? entry.teamId.toUpperCase(),
        teamColor: team?.color ?? "#94a3b8",
      };
    });
  }, []);

  // Show only circuits on the 2026 calendar
  const calendar2026Circuits = React.useMemo(() => {
    const seen = new Set<string>();
    return RACE_CALENDAR.flatMap((round) => {
      if (seen.has(round.circuitId)) return [];
      seen.add(round.circuitId);
      const circuit = getCircuit(round.circuitId);
      return circuit ? [{ circuit, round }] : [];
    });
  }, []);

  return (
    <CommandDialog open={open} onOpenChange={onOpenChange}>
      <CommandInput placeholder="Search 2026 drivers, teams, circuits, races, or pages..." />
      <CommandList>
        <CommandEmpty>No matching 2026 F1 results found.</CommandEmpty>

        <CommandGroup heading="Pages">
          {QUICK_PAGES.map((page) => (
            <CommandItem
              key={page.to}
              value={`page ${page.label} ${page.to}`}
              onSelect={() =>
                closeAndRun(() => {
                  void navigate({ to: page.to as "/" });
                })
              }
            >
              <Compass className="mr-2 h-4 w-4 text-white/55" />
              <span>{page.label}</span>
              <span className="mono ml-auto text-[10px] text-white/40">{page.to}</span>
            </CommandItem>
          ))}
        </CommandGroup>

        <CommandGroup heading="2026 Drivers">
          {drivers2026.map((driver) => (
            <CommandItem
              key={driver.code}
              value={`${driver.fullName} ${driver.code} ${driver.teamShortName} ${driver.number} ${driver.countryCode}`}
              onSelect={() =>
                closeAndRun(() => {
                  setSelectedDriver(driver.code);
                  void navigate({ to: "/driver-stats" as "/" });
                })
              }
            >
              <User className="mr-2 h-4 w-4 shrink-0" style={{ color: driver.teamColor }} />
              <span className="mono mr-2 text-[10px] font-semibold text-white/45">
                {driver.countryCode}
              </span>
              <span className="font-medium">{driver.fullName}</span>
              <span className="mono ml-2 text-xs text-white/45">
                #{driver.number} · {driver.code}
              </span>
              <span className="ml-auto text-xs text-white/50">{driver.teamShortName}</span>
            </CommandItem>
          ))}
        </CommandGroup>

        <CommandGroup heading="2026 Teams">
          {TEAM_LIST.map((team) => (
            <CommandItem
              key={team.id}
              value={`${team.name} ${team.shortName} ${team.code} ${team.powerUnit}`}
              onSelect={() =>
                closeAndRun(() => {
                  const leadDriver = getDriversByTeam(team.id)[0];
                  if (leadDriver) {
                    setSelectedDriver(leadDriver.code);
                  }
                  void navigate({ to: "/teams" as "/" });
                })
              }
            >
              <Users className="mr-2 h-4 w-4 shrink-0" style={{ color: team.color }} />
              <span className="font-medium">{team.name}</span>
              <span className="ml-auto text-xs text-white/45">{team.powerUnit}</span>
            </CommandItem>
          ))}
        </CommandGroup>

        <CommandGroup heading="2026 Circuits">
          {calendar2026Circuits.map(({ circuit, round }) => (
            <CommandItem
              key={circuit.id}
              value={`${circuit.name} ${circuit.locality} ${circuit.country} ${circuit.countryCode}`}
              onSelect={() =>
                closeAndRun(() => {
                  setSelectedRound(round.round);
                  void navigate({ to: "/schedule" as "/" });
                })
              }
            >
              <Flag className="mr-2 h-4 w-4 shrink-0 text-white/55" />
              <span className="mono mr-2 text-[10px] font-semibold text-white/45">
                {circuit.countryCode}
              </span>
              <span className="font-medium">{circuit.name}</span>
              <span className="ml-auto text-xs text-white/45">
                {circuit.locality}, {circuit.country}
              </span>
            </CommandItem>
          ))}
        </CommandGroup>

        <CommandGroup heading="2026 Grand Prix Rounds">
          {RACE_CALENDAR.map((round) => (
            <CommandItem
              key={round.round}
              value={`Round ${round.round} ${round.name} ${round.dateRange}`}
              onSelect={() =>
                closeAndRun(() => {
                  setSelectedRound(round.round);
                  void navigate({
                    to: (round.status === RaceStatus.Live ? "/live-timing" : "/results") as "/",
                  });
                })
              }
            >
              <CarFront className="mr-2 h-4 w-4 shrink-0 text-[#e10600]" />
              <span className="mono mr-2 text-xs text-white/45">
                R{String(round.round).padStart(2, "0")}
              </span>
              <span className="font-medium">{round.name}</span>
              <span className="ml-auto flex items-center gap-2 text-xs text-white/45">
                {round.status === RaceStatus.Live && (
                  <span className="mono rounded bg-[#e10600]/15 px-1.5 py-0.5 text-[10px] font-semibold text-[#e10600]">
                    LIVE
                  </span>
                )}
                <span className="mono">{round.dateRange}</span>
              </span>
            </CommandItem>
          ))}
        </CommandGroup>
      </CommandList>
    </CommandDialog>
  );
}
