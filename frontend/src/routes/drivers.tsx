import type * as React from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { BarChart3, HelpCircle, Search, X } from "lucide-react";
import { useAppState } from "@/lib/app-state";
import { getDriverImage, getTeamLogo } from "@/lib/assets";
import { TEAMS, isDriverCode, type DriverCode, type TeamId } from "@/lib/data";
import {
  fetch2026Overview,
  getSeason2026Data,
  type Driver2026Analytics,
} from "@/lib/data/season2026";
import { withAlpha } from "@/lib/design-system";

export const Route = createFileRoute("/drivers")({
  head: () => ({
    meta: [
      { title: "2026 Drivers — Grid Pulse" },
      {
        name: "description",
        content:
          "2026 Formula 1 driver grid with Season Performance Score (SPS) and Teammate Score (TMS).",
      },
    ],
  }),
  component: DriversPage,
});

const GRADE_STYLES: Record<Driver2026Analytics["spsGrade"], string> = {
  S: "bg-[#eab308]/20 text-[#fde047] border-[#eab308]/45",
  A: "bg-[#22c55e]/20 text-[#4ade80] border-[#22c55e]/45",
  B: "bg-[#00d5ff]/20 text-[#67e8f9] border-[#00d5ff]/45",
  C: "bg-slate-400/20 text-slate-200 border-slate-400/35",
  D: "bg-[#ff8700]/20 text-[#fdba74] border-[#ff8700]/45",
  F: "bg-[#ef4444]/20 text-[#fca5a5] border-[#ef4444]/45",
};

function getWatermarkTreatment(_teamId: TeamId): {
  className: string;
  style?: React.CSSProperties;
} {
  // All 11 master logos are genuine transparent PNGs — no blend/invert hacks needed.
  return {
    className: "h-36 w-40 object-contain opacity-45 drop-shadow-[0_6px_16px_rgba(0,0,0,0.45)]",
  };
}

function DriversPage() {
  const { setSelectedDriver } = useAppState();
  const [search, setSearch] = useState("");
  const [teamFilter, setTeamFilter] = useState<string>("all");
  const [showMethodology, setShowMethodology] = useState(false);

  useEffect(() => {
    if (!showMethodology) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setShowMethodology(false);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [showMethodology]);

  const seasonQuery = useQuery({
    queryKey: ["2026", "overview"],
    queryFn: fetch2026Overview,
    initialData: getSeason2026Data,
    staleTime: 60_000,
  });

  const drivers = useMemo(() => {
    const list = Object.values(seasonQuery.data.driverAnalytics).sort((a, b) => a.rank - b.rank);
    const q = search.trim().toLowerCase();
    return list.filter((d) => {
      if (teamFilter !== "all" && d.teamId !== teamFilter) return false;
      if (!q) return true;
      const teamName = TEAMS[d.teamId]?.name.toLowerCase() ?? "";
      return (
        d.fullName.toLowerCase().includes(q) ||
        d.code.toLowerCase().includes(q) ||
        teamName.includes(q)
      );
    });
  }, [seasonQuery.data.driverAnalytics, search, teamFilter]);

  return (
    <div className="min-h-dvh overflow-x-clip bg-[#060a14] text-white">
      <div className="mx-auto max-w-[1680px] space-y-5 px-3 py-4 sm:px-6 sm:py-5">
        <header className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <h1 className="text-xl font-bold tracking-tight text-white">Drivers</h1>
            <span className="rounded-md border border-white/10 bg-[#0a101d] px-2 py-0.5 font-mono text-[11px] font-semibold text-white/65 tabular-nums">
              {drivers.length}
            </span>
          </div>

          <div className="flex w-full flex-wrap items-center gap-2 sm:w-auto">
            <div className="relative w-full sm:w-auto">
              <Search
                className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-white/40"
                aria-hidden="true"
              />
              <input
                type="search"
                aria-label="Search 2026 drivers"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search driver or team..."
                className="w-full rounded-md border border-white/10 bg-[#0a101d] py-1.5 pl-8 pr-3 text-xs text-white placeholder:text-white/40 focus:border-white/30 focus:outline-none sm:w-56"
              />
            </div>

            <select
              aria-label="Filter drivers by constructor"
              value={teamFilter}
              onChange={(e) => setTeamFilter(e.target.value)}
              className="rounded-md border border-white/10 bg-[#0a101d] px-2.5 py-1.5 text-xs font-semibold text-white focus:border-white/30 focus:outline-none"
            >
              <option value="all" className="bg-[#0a101d] text-white">
                All Constructors
              </option>
              {Object.values(TEAMS).map((t) => (
                <option key={t.id} value={t.id} className="bg-[#0a101d] text-white">
                  {t.shortName}
                </option>
              ))}
            </select>

            <button
              type="button"
              onClick={() => setShowMethodology(true)}
              className="inline-flex items-center gap-1.5 rounded-md border border-white/10 bg-[#0a101d] px-2.5 py-1.5 text-xs font-medium text-white/80 transition-colors hover:border-white/25 hover:text-white"
            >
              <HelpCircle className="h-3.5 w-3.5 text-slate-400" aria-hidden="true" />
              How scores work?
            </button>

            <span className="rounded-md border border-white/15 bg-[#0a101d] px-2.5 py-1.5 font-mono text-[11px] font-semibold text-white/75 tabular-nums">
              Season <span className="text-white">2026</span>
            </span>
          </div>
        </header>

        {/* Reference 3-Column Driver Visual Card Grid */}
        {drivers.length === 0 ? (
          <div className="rounded-xl border border-white/[0.08] bg-[#0a101d] p-12 text-center text-sm text-white/55">
            No 2026 drivers match your search criteria.
          </div>
        ) : (
          <section className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
            {drivers.map((d) => {
              const team = TEAMS[d.teamId as TeamId];
              const portrait = getDriverImage(d.code);
              const logo = getTeamLogo(d.teamId as TeamId);
              const watermark = getWatermarkTreatment(d.teamId as TeamId);

              return (
                <Link
                  key={d.code}
                  to="/driver-stats"
                  search={{ driver: d.code }}
                  onClick={() => {
                    if (isDriverCode(d.code)) {
                      setSelectedDriver(d.code as DriverCode);
                    }
                  }}
                  className="group relative flex min-h-[208px] flex-col justify-between overflow-hidden rounded-xl border transition-[transform,border-color,box-shadow] duration-300 hover:-translate-y-0.5 hover:shadow-[0_18px_40px_-14px_rgba(0,0,0,0.85)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
                  style={
                    {
                      borderColor: withAlpha(team.color, 0.36),
                      background: `linear-gradient(145deg, ${withAlpha(team.color, 0.44)} 0%, ${withAlpha(team.color, 0.16)} 56%, #070d19 100%)`,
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

                  {/* Subtle large team logo watermark behind portrait */}
                  {logo && (
                    <div className="pointer-events-none absolute right-[10%] top-1 bottom-9 flex items-center justify-center">
                      <img
                        src={logo}
                        alt=""
                        aria-hidden="true"
                        className={`${watermark.className} transition-transform duration-300 group-hover:scale-105`}
                        style={watermark.style}
                      />
                    </div>
                  )}

                  {/* Main card body: identity + bold number on left, crisp portrait on right */}
                  <div className="relative z-10 flex flex-1 items-end justify-between gap-2 px-5 pt-4">
                    <div className="flex min-w-0 flex-1 flex-col self-start pb-4">
                      <div className="flex items-center gap-2">
                        <h2
                          className="truncate text-[22px] font-extrabold leading-tight tracking-tight"
                          style={{ color: team.accent || team.color }}
                        >
                          {d.lastName}
                        </h2>
                        {d.isRookie && (
                          <span className="shrink-0 rounded bg-white/15 px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-wider text-white">
                            Rookie
                          </span>
                        )}
                      </div>
                      <p className="mt-0.5 truncate text-[13px] font-medium text-white/80">
                        {team.shortName}
                      </p>

                      {/* Bold racing number matching reference style */}
                      <div
                        className="mt-3 select-none font-mono text-[42px] font-black leading-none tracking-tight tabular-nums"
                        style={{
                          color: "transparent",
                          WebkitTextStroke: `1.5px ${withAlpha(team.accent || "#ffffff", 0.9)}`,
                        }}
                      >
                        {d.number || "—"}
                      </div>
                    </div>

                    {/* Large crisp driver portrait */}
                    <div className="relative h-[140px] w-[124px] shrink-0 self-end sm:h-[156px] sm:w-[142px]">
                      {portrait ? (
                        <img
                          src={portrait}
                          alt={d.fullName}
                          loading="lazy"
                          className="h-full w-full object-contain object-bottom drop-shadow-[0_10px_22px_rgba(0,0,0,0.65)] transition-transform duration-300 group-hover:scale-[1.04]"
                        />
                      ) : (
                        <div className="grid h-full w-full place-items-center">
                          <span className="font-mono text-2xl font-black text-white/60">
                            {d.code}
                          </span>
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Minimal SPS & TMS footer bar matching reference */}
                  <div className="relative z-20 flex items-center gap-5 border-t border-white/[0.09] bg-[#060a14]/75 px-5 py-2.5 backdrop-blur-[2px]">
                    <div className="flex items-center gap-2">
                      <span className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                        SPS
                      </span>
                      <span className="font-mono text-[13px] font-bold text-white tabular-nums">
                        {d.sps.toFixed(1)}
                      </span>
                      <span
                        className={`inline-flex h-5 w-5 items-center justify-center rounded-full border font-mono text-[10px] font-bold ${GRADE_STYLES[d.spsGrade]}`}
                      >
                        {d.spsGrade}
                      </span>
                    </div>

                    <div className="flex items-center gap-2">
                      <span className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                        TMS
                      </span>
                      <span className="font-mono text-[13px] font-bold text-white tabular-nums">
                        {d.tms.toFixed(1)}
                      </span>
                      <span
                        className={`inline-flex h-5 w-5 items-center justify-center rounded-full border font-mono text-[10px] font-bold ${GRADE_STYLES[d.tmsGrade]}`}
                      >
                        {d.tmsGrade}
                      </span>
                    </div>
                  </div>
                </Link>
              );
            })}
          </section>
        )}

        {/* Methodology Modal */}
        {showMethodology && (
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="scores-methodology-title"
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
            onClick={() => setShowMethodology(false)}
          >
            <div
              className="w-full max-w-lg rounded-xl border border-white/15 bg-[#0a101d] p-6 shadow-2xl"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-start justify-between gap-4">
                <div className="flex items-center gap-2">
                  <BarChart3 className="h-4 w-4 text-[#00d5ff]" aria-hidden="true" />
                  <h2 id="scores-methodology-title" className="text-base font-bold text-white">
                    Driver Score Methodology (2026)
                  </h2>
                </div>
                <button
                  type="button"
                  aria-label="Close methodology dialog"
                  onClick={() => setShowMethodology(false)}
                  className="rounded-md p-1 text-white/60 transition-colors hover:bg-white/10 hover:text-white"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              <div className="mt-4 space-y-3 text-xs leading-relaxed text-slate-300">
                <div className="border-l-2 border-[#e10600] pl-3">
                  <div className="font-bold uppercase tracking-wider text-white">
                    SPS — Season Performance Score (0–100)
                  </div>
                  <p className="mt-1">
                    Measures overall 2026 championship output from race classifications: points
                    scoring efficiency, win &amp; podium conversion, qualifying pace, positions
                    gained, and finish consistency.
                  </p>
                </div>

                <div className="border-l-2 border-[#00d5ff] pl-3">
                  <div className="font-bold uppercase tracking-wider text-white">
                    TMS — Teammate Score (0–100)
                  </div>
                  <p className="mt-1">
                    Isolates performance inside identical machinery via head-to-head race finishes,
                    qualifying battles, team points share %, and average points margin vs teammate.
                  </p>
                </div>

                <div className="border-l-2 border-[#eab308] pl-3">
                  <div className="font-bold uppercase tracking-wider text-white">Grade Scale</div>
                  <p className="mt-1 font-mono text-slate-200">
                    S (85+) · A (72–84) · B (58–71) · C (44–57) · D (30–43) · F (&lt;30)
                  </p>
                </div>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
