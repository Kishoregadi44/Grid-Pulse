import type * as React from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { useAppState } from "@/lib/app-state";
import { getCarImage, getDriverImage, getTeamLogo } from "@/lib/assets";
import { TEAMS, isDriverCode, resolveDriverSafe, type DriverCode, type TeamId } from "@/lib/data";
import { fetch2026Overview, getSeason2026Data } from "@/lib/data/season2026";
import { withAlpha } from "@/lib/design-system";

export const Route = createFileRoute("/teams")({
  head: () => ({
    meta: [
      { title: "2026 Teams — Grid Pulse" },
      {
        name: "description",
        content:
          "2026 Formula 1 constructors grid with team logos, side-profile cars, and driver portraits.",
      },
    ],
  }),
  component: TeamsPage,
});

function getTeamLogoTreatment(_teamId: TeamId): {
  className: string;
  style?: React.CSSProperties;
} {
  // All 11 master logos are genuine transparent PNGs — no blend/invert hacks needed.
  return {
    className:
      "h-28 w-36 object-contain opacity-95 drop-shadow-[0_6px_22px_rgba(0,0,0,0.45)] sm:h-36 sm:w-44",
  };
}

function TeamsPage() {
  const { setSelectedDriver } = useAppState();

  const seasonQuery = useQuery({
    queryKey: ["2026", "overview"],
    queryFn: fetch2026Overview,
    initialData: getSeason2026Data,
    staleTime: 60_000,
  });

  const teams = useMemo(
    () => Object.values(seasonQuery.data.constructorAnalytics).sort((a, b) => a.rank - b.rank),
    [seasonQuery.data.constructorAnalytics],
  );

  return (
    <div className="min-h-dvh overflow-x-clip bg-[#060a14] text-white">
      <div className="mx-auto max-w-[1680px] space-y-5 px-3 py-4 sm:px-6 sm:py-5">
        <header className="flex flex-wrap items-center justify-between gap-3">
          <h1 className="text-xl font-bold tracking-tight text-white">Teams</h1>
          <span className="rounded-md border border-white/15 bg-[#0a101d] px-2.5 py-1 font-mono text-[11px] font-semibold text-white/75 tabular-nums">
            Season <span className="text-white">2026</span>
          </span>
        </header>

        {/* Reference 3-column constructor card grid */}
        <section className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
          {teams.map((c) => {
            const team = TEAMS[c.teamId];
            const logo = getTeamLogo(c.teamId);
            const car = getCarImage(c.teamId);
            const uniqueDrivers = Array.from(new Set(c.drivers)).slice(0, 2);
            const logoTreatment = getTeamLogoTreatment(c.teamId);

            return (
              <article
                key={c.teamId}
                className="group relative flex min-h-[256px] flex-col justify-between overflow-hidden rounded-xl border transition-[transform,border-color,box-shadow] duration-300 hover:-translate-y-0.5 hover:shadow-[0_18px_40px_-14px_rgba(0,0,0,0.85)]"
                style={
                  {
                    borderColor: withAlpha(team.color, 0.36),
                    background: `linear-gradient(155deg, ${withAlpha(team.color, 0.42)} 0%, ${withAlpha(team.color, 0.14)} 54%, #070d19 100%)`,
                  } as React.CSSProperties
                }
              >
                {/* Top subtle rim sheen */}
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-x-0 top-0 h-px opacity-60"
                  style={{
                    background: `linear-gradient(90deg, transparent, ${withAlpha(team.accent || team.color, 0.75)}, transparent)`,
                  }}
                />

                {/* Top row: Team Name + Chassis & Overlapping Driver Portraits */}
                <div className="relative z-20 flex items-start justify-between gap-3 p-5 pb-0">
                  <div className="min-w-0">
                    <h2
                      className="truncate text-[21px] font-extrabold leading-tight tracking-tight"
                      style={{ color: team.accent || team.color }}
                    >
                      {team.shortName}
                    </h2>
                    <div className="mt-0.5 text-[13px] font-medium text-white/75">{c.chassis}</div>
                  </div>

                  {/* Overlapping circular driver portraits */}
                  <div className="flex shrink-0 -space-x-2.5">
                    {uniqueDrivers.map((code) => {
                      const drv = resolveDriverSafe(code);
                      const img = getDriverImage(drv.code);
                      return (
                        <Link
                          key={code}
                          to="/driver-stats"
                          search={{ driver: drv.code }}
                          title={drv.fullName}
                          onClick={() => {
                            if (isDriverCode(drv.code)) {
                              setSelectedDriver(drv.code as DriverCode);
                            }
                          }}
                          className="relative h-12 w-12 overflow-hidden rounded-full border-2 transition-[transform,box-shadow] duration-200 hover:z-30 hover:scale-110 hover:shadow-lg focus-visible:z-30 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
                          style={{
                            borderColor: withAlpha(team.accent || team.color, 0.85),
                            background: `linear-gradient(180deg, ${withAlpha(team.color, 0.55)} 0%, #0a101d 100%)`,
                          }}
                        >
                          {img ? (
                            <img
                              src={img}
                              alt={drv.fullName}
                              loading="lazy"
                              className="h-full w-full object-cover object-top"
                            />
                          ) : (
                            <span className="grid h-full w-full place-items-center font-mono text-[10px] font-bold text-white">
                              {drv.code}
                            </span>
                          )}
                        </Link>
                      );
                    })}
                  </div>
                </div>

                {/* Centered background team logo */}
                {logo && (
                  <div className="pointer-events-none absolute inset-x-0 top-10 bottom-12 flex items-center justify-center">
                    <img
                      src={logo}
                      alt=""
                      aria-hidden="true"
                      className={`${logoTreatment.className} transition-transform duration-300 group-hover:scale-105`}
                      style={logoTreatment.style}
                    />
                  </div>
                )}

                {/* Bottom side-profile car render */}
                <div className="relative z-10 mt-12 flex items-end justify-center px-3 pb-3">
                  {car ? (
                    <img
                      src={car}
                      alt={`${team.shortName} ${c.chassis}`}
                      loading="lazy"
                      className="max-h-[92px] w-full object-contain drop-shadow-[0_14px_22px_rgba(0,0,0,0.75)] transition-transform duration-300 group-hover:scale-[1.035] sm:max-h-[108px]"
                    />
                  ) : (
                    <div className="py-8 font-mono text-sm font-bold text-white/40">
                      {c.chassis}
                    </div>
                  )}
                </div>
              </article>
            );
          })}
        </section>
      </div>
    </div>
  );
}
