import * as React from "react";
import { Link, useLocation } from "@tanstack/react-router";
import { Search, Moon, Sun, Flag } from "lucide-react";
import {
  Breadcrumb,
  BreadcrumbItem,
  BreadcrumbLink,
  BreadcrumbList,
  BreadcrumbPage,
  BreadcrumbSeparator,
} from "@/components/ui/breadcrumb";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Button } from "@/components/ui/button";
import { SidebarTrigger } from "@/components/ui/sidebar";
import { ACTIVE_SEASON_YEAR, useAppState } from "@/lib/app-state";
import { getCountryFlag } from "@/lib/assets";
import { getCircuit, RACE_CALENDAR, SessionType } from "@/lib/data";
import { SearchDialog } from "./SearchDialog";
import { NotificationPanel } from "./NotificationPanel";

const ROUND_SELECTOR_ROUTES = new Set([
  "/live-timing",
  "/live-race",
  "/driver-monitor",
  "/telemetry",
]);
const SESSION_SELECTOR_ROUTES = new Set(["/driver-monitor", "/telemetry"]);

function formatSegment(segment: string): string {
  return segment
    .split("-")
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(" ");
}

export function TopBar() {
  const [searchOpen, setSearchOpen] = React.useState(false);
  const { selectedRound, setSelectedRound, sessionType, setSessionType, theme, toggleTheme } =
    useAppState();
  const location = useLocation();

  // Global Cmd+K / Ctrl+K shortcut to open quick search
  React.useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        setSearchOpen((prev) => !prev);
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, []);

  const normalizedPath = location.pathname.replace(/\/+$/, "") || "/";
  const paths = normalizedPath.split("/").filter(Boolean);
  const breadcrumbs =
    paths.length === 0 ? ["Home"] : ["Home", ...paths.map((p) => formatSegment(p))];

  const activeRound =
    RACE_CALENDAR.find((round) => round.round === selectedRound) ?? RACE_CALENDAR[0];
  const activeCountryCode = activeRound ? getCircuit(activeRound.circuitId)?.countryCode : "";
  const activeFlagUrl = activeRound ? getCountryFlag(activeRound.circuitId) : undefined;
  const showRoundSelector = ROUND_SELECTOR_ROUTES.has(normalizedPath);
  const showSessionSelector = SESSION_SELECTOR_ROUTES.has(normalizedPath);

  return (
    <header className="sticky top-0 z-40 flex min-h-14 shrink-0 flex-wrap items-center justify-between gap-2 border-b border-white/[0.08] bg-[#060a14]/95 px-3 py-2 backdrop-blur sm:h-14 sm:flex-nowrap sm:py-0 md:gap-3 md:px-5">
      <div className="flex min-w-0 flex-1 items-center gap-2 md:gap-3">
        <SidebarTrigger className="shrink-0 text-white/70 hover:bg-white/10 hover:text-white" />
        <Breadcrumb className="min-w-0">
          <BreadcrumbList className="flex-nowrap overflow-hidden whitespace-nowrap">
            {breadcrumbs.map((crumb, idx) => {
              const isLast = idx === breadcrumbs.length - 1;
              return (
                <React.Fragment key={crumb}>
                  <BreadcrumbItem className={isLast ? "min-w-0" : "hidden min-w-0 sm:inline-flex"}>
                    {isLast ? (
                      <BreadcrumbPage className="truncate text-[13px] font-semibold text-white">
                        {crumb}
                      </BreadcrumbPage>
                    ) : (
                      <BreadcrumbLink asChild>
                        <Link
                          to="/"
                          className="shrink-0 text-[13px] text-white/50 transition-colors hover:text-white"
                        >
                          {crumb}
                        </Link>
                      </BreadcrumbLink>
                    )}
                  </BreadcrumbItem>
                  {!isLast && (
                    <BreadcrumbSeparator className="hidden shrink-0 text-white/25 sm:inline-flex" />
                  )}
                </React.Fragment>
              );
            })}
          </BreadcrumbList>
        </Breadcrumb>
      </div>

      {/* On narrow <sm session screens, round + session selectors sit cleanly in a wrapped full-width row */}
      <div className="flex min-w-0 shrink-0 items-center gap-1.5 sm:gap-2">
        {/* Search Trigger */}
        <Button
          variant="outline"
          aria-label="Search drivers, teams, circuits, and pages (Cmd+K)"
          className="relative h-8 w-8 justify-center border-white/[0.08] bg-[#0a101d] px-0 text-xs text-white/55 hover:bg-[#151922] hover:text-white lg:w-44 lg:justify-start lg:px-2.5 lg:pr-11 xl:w-52"
          onClick={() => setSearchOpen(true)}
        >
          <Search className="h-3.5 w-3.5 shrink-0 lg:mr-2" />
          <span className="hidden truncate lg:inline">Search...</span>
          <kbd className="pointer-events-none absolute right-1.5 top-1.5 hidden h-5 select-none items-center gap-0.5 rounded border border-white/[0.08] bg-white/[0.04] px-1.5 font-mono text-[10px] font-medium text-white/55 lg:flex">
            <span>⌘</span>K
          </kbd>
        </Button>
        <SearchDialog open={searchOpen} onOpenChange={setSearchOpen} />

        {/* Active Season Year (2026 only) */}
        <span className="hidden rounded border border-white/[0.08] bg-white/[0.03] px-1.5 py-0.5 font-mono text-[10px] font-medium text-white/55 lg:inline-flex">
          {ACTIVE_SEASON_YEAR}
        </span>

        {/* Desktop/Tablet Round & Session selectors (>= sm) */}
        {showRoundSelector && (
          <div className="hidden sm:block">
            <RoundSelect
              selectedRound={selectedRound}
              setSelectedRound={setSelectedRound}
              activeRound={activeRound}
              activeCountryCode={activeCountryCode}
              activeFlagUrl={activeFlagUrl}
            />
          </div>
        )}

        {showSessionSelector && (
          <div className="hidden sm:block">
            <SessionSelect sessionType={sessionType} setSessionType={setSessionType} />
          </div>
        )}

        {/* Theme Toggle */}
        <Button
          variant="ghost"
          size="icon"
          aria-label={theme === "dark" ? "Switch to light mode" : "Switch to dark mode"}
          title={
            theme === "dark" ? "Theme: Dark (switch to Light)" : "Theme: Light (switch to Dark)"
          }
          className="h-8 w-8 shrink-0 border border-white/[0.08] bg-[#0a101d] hover:bg-[#151922]"
          onClick={toggleTheme}
        >
          {theme === "dark" ? (
            <Moon className="h-3.5 w-3.5" />
          ) : (
            <Sun className="h-3.5 w-3.5 text-[#eab308]" />
          )}
        </Button>

        <NotificationPanel />
      </div>

      {/* Mobile (<sm) second row for session page Round / Session selectors so nothing clips at 375px */}
      {(showRoundSelector || showSessionSelector) && (
        <div className="flex w-full items-center gap-2 border-t border-white/[0.06] pt-2 sm:hidden">
          {showRoundSelector && (
            <div className="min-w-0 flex-1">
              <RoundSelect
                selectedRound={selectedRound}
                setSelectedRound={setSelectedRound}
                activeRound={activeRound}
                activeCountryCode={activeCountryCode}
                activeFlagUrl={activeFlagUrl}
                fullWidth
              />
            </div>
          )}
          {showSessionSelector && (
            <SessionSelect sessionType={sessionType} setSessionType={setSessionType} />
          )}
        </div>
      )}
    </header>
  );
}

function RoundSelect({
  selectedRound,
  setSelectedRound,
  activeRound,
  activeCountryCode,
  activeFlagUrl,
  fullWidth = false,
}: {
  selectedRound: number;
  setSelectedRound: (round: number) => void;
  activeRound: (typeof RACE_CALENDAR)[number] | undefined;
  activeCountryCode: string | undefined;
  activeFlagUrl: string | undefined;
  fullWidth?: boolean;
}) {
  return (
    <Select
      value={String(selectedRound)}
      onValueChange={(value) => setSelectedRound(Number(value))}
    >
      <SelectTrigger
        aria-label="Select 2026 Grand Prix round"
        className={
          fullWidth
            ? "h-8 w-full border-white/[0.08] bg-[#0a101d] px-2.5 text-xs font-medium"
            : "h-8 w-[144px] border-white/[0.08] bg-[#0a101d] px-2.5 text-xs font-medium md:w-[152px] lg:w-[195px] xl:w-[220px]"
        }
      >
        <span className="flex min-w-0 flex-1 items-center gap-1.5 truncate">
          {activeFlagUrl ? (
            <img
              src={activeFlagUrl}
              alt={activeCountryCode || "Flag"}
              className="h-3 w-4 shrink-0 rounded-[2px] object-cover ring-1 ring-white/10"
            />
          ) : (
            <Flag className="h-3.5 w-3.5 shrink-0 text-[#e10600]" />
          )}
          <SelectValue placeholder="2026 Round">
            {activeRound ? (
              <span className="flex min-w-0 items-center gap-1.5 truncate">
                <span className="mono shrink-0 text-[11px] font-semibold text-white/50">
                  R{String(activeRound.round).padStart(2, "0")}
                </span>
                {activeCountryCode && (
                  <span className="mono hidden shrink-0 text-[10px] text-white/45 lg:inline">
                    {activeCountryCode}
                  </span>
                )}
                <span className="truncate font-semibold">
                  {activeRound.name.replace(" Grand Prix", " GP")}
                </span>
              </span>
            ) : (
              "2026 Round"
            )}
          </SelectValue>
        </span>
      </SelectTrigger>
      <SelectContent className="max-h-80 border-white/[0.08] bg-[#0a101d] text-white">
        {RACE_CALENDAR.map((round) => {
          const countryCode = getCircuit(round.circuitId)?.countryCode;
          const flagUrl = getCountryFlag(round.circuitId);
          return (
            <SelectItem key={round.round} value={String(round.round)}>
              <span className="flex items-center gap-2 text-xs">
                {flagUrl ? (
                  <img
                    src={flagUrl}
                    alt={countryCode || "Flag"}
                    className="h-3 w-4 shrink-0 rounded-[2px] object-cover ring-1 ring-white/10"
                  />
                ) : (
                  <Flag className="h-3 w-3 shrink-0 text-white/40" />
                )}
                <span className="mono text-[11px] font-semibold text-white/50">
                  R{String(round.round).padStart(2, "0")}
                </span>
                {countryCode && (
                  <span className="mono text-[10px] text-white/45">{countryCode}</span>
                )}
                <span className="truncate font-medium">
                  {round.name.replace(" Grand Prix", " GP")}
                </span>
              </span>
            </SelectItem>
          );
        })}
      </SelectContent>
    </Select>
  );
}

function SessionSelect({
  sessionType,
  setSessionType,
}: {
  sessionType: SessionType;
  setSessionType: (s: SessionType) => void;
}) {
  React.useEffect(() => {
    if (sessionType !== SessionType.Race) {
      setSessionType(SessionType.Race);
    }
  }, [sessionType, setSessionType]);

  return (
    <Select
      value={SessionType.Race}
      onValueChange={(value) => {
        if (value === SessionType.Race) setSessionType(SessionType.Race);
      }}
    >
      <SelectTrigger
        aria-label="Select session type"
        className="h-8 w-[88px] border-white/[0.08] bg-[#0a101d] px-2.5 text-[11px] font-semibold uppercase tracking-wider text-white lg:w-[104px]"
      >
        <SelectValue placeholder="Race">Race</SelectValue>
      </SelectTrigger>
      <SelectContent className="border-white/[0.08] bg-[#0a101d] text-white">
        <SelectItem value={SessionType.Race}>Race</SelectItem>
      </SelectContent>
    </Select>
  );
}
