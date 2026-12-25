import { useMemo, useState } from "react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { ExternalLink, FileText, Wrench, Cpu } from "lucide-react";
import { getDriverImage, getTeamLogo } from "@/lib/assets";
import { resolveDriverSafe, TEAMS, type TeamId } from "@/lib/data";
import {
  FIA_CAR_PRESENTATION_ROUNDS,
  FIA_CP_SUMMARY,
  FIA_PU_ROUNDS,
  FIA_PU_SUMMARY,
  PU_COMPONENTS,
  getDriverPuEvolution,
  getUpgradeCountsByRound,
  getUpgradeCountsByTeam,
  type PuComponentKey,
} from "@/lib/data/fia-technical";
import { cn } from "@/lib/utils";

const DARK_GLASS_TOOLTIP: React.CSSProperties = {
  backgroundColor: "rgba(7, 13, 25, 0.94)",
  border: "1px solid rgba(255, 255, 255, 0.14)",
  borderRadius: "8px",
  backdropFilter: "blur(10px)",
  boxShadow: "0 12px 28px rgba(0, 0, 0, 0.45)",
  color: "#f8fafc",
  fontSize: 11,
  padding: "8px 10px",
};

const COMP_COLORS: Record<PuComponentKey, string> = {
  ICE: "#e10600",
  TC: "#ff8000",
  EXH: "#eab308",
  "MGU-K": "#22c55e",
  ES: "#00d5ff",
  "PU-CE": "#a855f7",
  "PU-ANC": "#94a3b8",
};

export function FiaPuElementsSection() {
  const [selectedRound, setSelectedRound] = useState<number>(23);
  const [evolutionDriver, setEvolutionDriver] = useState<string>("VER");

  const report = useMemo(
    () =>
      FIA_PU_ROUNDS.find((r) => r.round === selectedRound) ??
      FIA_PU_ROUNDS[FIA_PU_ROUNDS.length - 1],
    [selectedRound],
  );

  const evolutionData = useMemo(() => {
    return getDriverPuEvolution(evolutionDriver, 23).map((pt) => ({
      round: `R${String(pt.round).padStart(2, "0")}`,
      event: pt.event,
      reportDate: pt.reportDate,
      ...pt.counts,
    }));
  }, [evolutionDriver]);

  const driverOptions = useMemo(() => {
    const map = new Map<string, string>();
    for (const r of FIA_PU_ROUNDS) {
      for (const row of r.rows) {
        if (row.driverCode && !map.has(row.driverCode)) {
          map.set(row.driverCode, `${row.driverCode} · ${row.driver}`);
        }
      }
    }
    return Array.from(map.entries()).sort((a, b) => a[0].localeCompare(b[0]));
  }, []);

  return (
    <div className="space-y-4">
      {/* Header & Round Picker */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-white/[0.08] bg-[#0a101d] p-4">
        <div className="flex items-center gap-2.5">
          <Cpu className="h-4.5 w-4.5 text-[#e10600]" />
          <div>
            <h2 className="text-sm font-bold text-white">FIA PU Elements Used per Driver</h2>
            <p className="text-[11px] text-white/50">
              Cumulative counts as of report timestamp · 7 active 2026 categories (no MGU-H) ·
              {` ${FIA_PU_SUMMARY.extractedRounds}/${FIA_PU_SUMMARY.totalRounds}`} rounds extracted
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <label className="flex items-center gap-1.5 text-[11px] text-white/60">
            <span className="font-semibold uppercase tracking-wider text-white/45">Round</span>
            <select
              value={selectedRound}
              onChange={(e) => setSelectedRound(Number(e.target.value))}
              className="rounded-md border border-white/15 bg-[#070d19] px-2.5 py-1.5 font-mono text-xs font-semibold text-white outline-none [color-scheme:dark]"
            >
              {FIA_PU_ROUNDS.map((r) => (
                <option key={r.round} value={r.round} className="bg-[#0a101d] text-white">
                  R{String(r.round).padStart(2, "0")} · {r.event.replace(" Grand Prix", "")}
                  {r.status === "missing_document" ? " (Missing doc)" : ""}
                </option>
              ))}
            </select>
          </label>

          {report.status === "extracted" && (
            <a
              href={report.sourceUrl}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1.5 rounded-md border border-white/15 bg-[#070d19] px-2.5 py-1.5 text-[11px] font-semibold text-sky-300 transition-colors hover:border-sky-400/50 hover:bg-sky-500/10"
            >
              <FileText className="h-3.5 w-3.5" />
              FIA Doc {report.documentNumber ?? ""}
              <ExternalLink className="h-3 w-3" />
            </a>
          )}
        </div>
      </div>

      {/* Report Metadata / Missing Document Notice */}
      {report.status === "missing_document" ? (
        <div className="rounded-xl border border-amber-500/35 bg-amber-500/10 p-6 text-center">
          <div className="font-mono text-xs font-bold uppercase tracking-wider text-amber-300">
            Missing Document — R{String(report.round).padStart(2, "0")} {report.event}
          </div>
          <p className="mt-1.5 text-xs text-amber-100/80">
            No FIA cumulative PU usage PDF was published at the standard decision-document URL for
            this round (HTTP 404). Missing documents are never replaced with zero counts or inferred
            values.
          </p>
        </div>
      ) : (
        <div className="rounded-xl border border-white/[0.08] bg-[#0a101d] p-4">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2 text-[11px] text-white/55">
            <span>
              Report date:{" "}
              <strong className="font-mono text-white/85">
                {report.reportDate ?? "—"} {report.reportTime ?? ""}
              </strong>{" "}
              · Cumulative up to report time (not end-of-round)
            </span>
            <span className="font-mono text-white/50">{report.driverCount} drivers</span>
          </div>

          <div className="dark-scroll overflow-x-auto">
            <table className="w-full min-w-[680px] border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-white/[0.08] text-[10px] font-bold uppercase tracking-wider text-white/45">
                  <th className="px-2 py-2 text-center">#</th>
                  <th className="px-2 py-2">Driver</th>
                  {PU_COMPONENTS.map((c) => (
                    <th key={c} className="px-2 py-2 text-center font-mono">
                      {c}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-white/[0.04]">
                {report.rows.map((row) => {
                  const drv = row.driverCode ? resolveDriverSafe(row.driverCode) : null;
                  const team = drv ? TEAMS[drv.teamId] : null;
                  const logo = drv ? getTeamLogo(drv.teamId) : undefined;
                  const face = drv ? getDriverImage(drv.code) : undefined;
                  return (
                    <tr
                      key={`${report.round}-${row.carNumber}-${row.driver}`}
                      className="transition-colors hover:bg-white/[0.03]"
                    >
                      <td className="px-2 py-2 text-center font-mono text-[11px] text-white/50">
                        {row.carNumber}
                      </td>
                      <td className="px-2 py-2">
                        <div className="flex items-center gap-2">
                          <span
                            className="h-4 w-0.5 shrink-0 rounded-full"
                            style={{ backgroundColor: team?.color ?? "#64748b" }}
                          />
                          {face && (
                            <img
                              src={face}
                              alt=""
                              className="h-5 w-5 rounded-full object-cover object-top"
                              loading="lazy"
                            />
                          )}
                          {logo && (
                            <img
                              src={logo}
                              alt=""
                              className="h-3.5 w-3.5 object-contain"
                              loading="lazy"
                            />
                          )}
                          <span className="font-semibold text-white">{row.driver}</span>
                          {row.driverCode && (
                            <span className="font-mono text-[10px] text-white/40">
                              {row.driverCode}
                            </span>
                          )}
                        </div>
                      </td>
                      {PU_COMPONENTS.map((comp) => {
                        const val = row.counts[comp];
                        return (
                          <td key={comp} className="px-2 py-2 text-center font-mono tabular-nums">
                            <span
                              className={cn(
                                "inline-flex min-w-[26px] justify-center rounded px-1.5 py-0.5 text-[11px] font-bold",
                                val >= 6
                                  ? "bg-red-500/20 text-red-300"
                                  : val >= 4
                                    ? "bg-amber-500/15 text-amber-300"
                                    : "bg-white/[0.05] text-white/85",
                              )}
                            >
                              {val}
                            </span>
                          </td>
                        );
                      })}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Round-by-Round Cumulative Evolution Chart */}
      <div className="rounded-xl border border-white/[0.08] bg-[#0a101d] p-4">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-bold text-white">Round-by-Round PU Evolution</h3>
            <p className="text-[11px] text-white/50">
              Official cumulative snapshot counts across extracted FIA reports
            </p>
          </div>
          <select
            value={evolutionDriver}
            onChange={(e) => setEvolutionDriver(e.target.value)}
            aria-label="Select driver for PU evolution"
            className="rounded-md border border-white/15 bg-[#070d19] px-2.5 py-1.5 font-mono text-xs font-semibold text-white outline-none [color-scheme:dark]"
          >
            {driverOptions.map(([code, label]) => (
              <option key={code} value={code} className="bg-[#0a101d] text-white">
                {label}
              </option>
            ))}
          </select>
        </div>

        <div className="h-[280px]">
          <ResponsiveContainer width="100%" height="100%">
            <LineChart data={evolutionData} margin={{ top: 10, right: 16, left: -12, bottom: 0 }}>
              <CartesianGrid stroke="rgba(255,255,255,0.06)" strokeDasharray="3 3" />
              <XAxis
                dataKey="round"
                tick={{ fill: "#94a3b8", fontSize: 10 }}
                axisLine={{ stroke: "rgba(255,255,255,0.08)" }}
                tickLine={false}
              />
              <YAxis
                allowDecimals={false}
                tick={{ fill: "#94a3b8", fontSize: 10 }}
                axisLine={false}
                tickLine={false}
              />
              <Tooltip
                contentStyle={DARK_GLASS_TOOLTIP}
                labelStyle={{ color: "#cbd5e1", fontWeight: 700, marginBottom: 4 }}
                itemStyle={{ color: "#f8fafc", padding: "1px 0" }}
              />
              {PU_COMPONENTS.map((comp) => (
                <Line
                  key={comp}
                  type="stepAfter"
                  dataKey={comp}
                  name={comp}
                  stroke={COMP_COLORS[comp]}
                  strokeWidth={2}
                  dot={{ r: 2.5 }}
                  isAnimationActive={false}
                />
              ))}
            </LineChart>
          </ResponsiveContainer>
        </div>

        <div className="mt-2 flex flex-wrap justify-center gap-3 text-[10px]">
          {PU_COMPONENTS.map((comp) => (
            <span key={comp} className="flex items-center gap-1.5 text-white/75">
              <span
                className="inline-block h-2 w-2 rounded-full"
                style={{ backgroundColor: COMP_COLORS[comp] }}
              />
              <span className="font-mono">{comp}</span>
            </span>
          ))}
        </div>
      </div>
    </div>
  );
}

export function FiaCarUpgradesSection() {
  const [roundFilter, setRoundFilter] = useState<string>("all");
  const [teamFilter, setTeamFilter] = useState<string>("all");

  const byRound = useMemo(() => getUpgradeCountsByRound(), []);
  const byTeam = useMemo(() => getUpgradeCountsByTeam(), []);

  const filteredRounds = useMemo(() => {
    return FIA_CAR_PRESENTATION_ROUNDS.filter((r) => {
      if (roundFilter !== "all" && r.round !== Number(roundFilter)) return false;
      return true;
    });
  }, [roundFilter]);

  return (
    <div className="space-y-4">
      {/* Header & Summary */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-white/[0.08] bg-[#0a101d] p-4">
        <div className="flex items-center gap-2.5">
          <Wrench className="h-4.5 w-4.5 text-[#00d5ff]" />
          <div>
            <h2 className="text-sm font-bold text-white">FIA Car Presentation Submissions</h2>
            <p className="text-[11px] text-white/50">
              {FIA_CP_SUMMARY.extractedRounds}/{FIA_CP_SUMMARY.totalRounds} rounds extracted ·{" "}
              {FIA_CP_SUMMARY.totalUpdates} declared upgrades · R16 Bahrain missing document
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            value={roundFilter}
            onChange={(e) => setRoundFilter(e.target.value)}
            aria-label="Filter upgrades by round"
            className="rounded-md border border-white/15 bg-[#070d19] px-2.5 py-1.5 font-mono text-xs text-white outline-none [color-scheme:dark]"
          >
            <option value="all" className="bg-[#0a101d]">
              All 23 Rounds
            </option>
            {FIA_CAR_PRESENTATION_ROUNDS.map((r) => (
              <option key={r.round} value={String(r.round)} className="bg-[#0a101d]">
                R{String(r.round).padStart(2, "0")} · {r.event.replace(" Grand Prix", "")}
                {r.status === "missing_document" ? " (Missing doc)" : ` (${r.updates.length})`}
              </option>
            ))}
          </select>

          <select
            value={teamFilter}
            onChange={(e) => setTeamFilter(e.target.value)}
            aria-label="Filter upgrades by team"
            className="rounded-md border border-white/15 bg-[#070d19] px-2.5 py-1.5 text-xs text-white outline-none [color-scheme:dark]"
          >
            <option value="all" className="bg-[#0a101d]">
              All 11 Teams
            </option>
            {(Object.keys(TEAMS) as TeamId[]).map((tid) => (
              <option key={tid} value={tid} className="bg-[#0a101d]">
                {TEAMS[tid].shortName}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Distribution Charts */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <div className="rounded-xl border border-white/[0.08] bg-[#0a101d] p-4">
          <h3 className="mb-2 text-xs font-bold uppercase tracking-wider text-white/75">
            Declared Upgrades by Round
          </h3>
          <div className="h-[220px]">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={byRound} margin={{ top: 8, right: 8, left: -16, bottom: 0 }}>
                <CartesianGrid vertical={false} stroke="rgba(255,255,255,0.06)" />
                <XAxis
                  dataKey="label"
                  tick={{ fill: "#94a3b8", fontSize: 9 }}
                  axisLine={{ stroke: "rgba(255,255,255,0.08)" }}
                  tickLine={false}
                />
                <YAxis
                  allowDecimals={false}
                  tick={{ fill: "#94a3b8", fontSize: 10 }}
                  axisLine={false}
                  tickLine={false}
                />
                <Tooltip
                  cursor={{ fill: "rgba(255,255,255,0.05)" }}
                  content={({ active, payload }) => {
                    if (!active || !payload?.length) return null;
                    const d = payload[0]?.payload as (typeof byRound)[number];
                    return (
                      <div style={DARK_GLASS_TOOLTIP}>
                        <div className="font-bold text-[#f8fafc]">
                          {d.label} · {d.event}
                        </div>
                        {d.status === "missing_document" ? (
                          <div className="text-amber-300">Missing FIA document</div>
                        ) : (
                          <>
                            <div className="font-mono text-[#cbd5e1]">
                              Updates: <strong className="text-[#f8fafc]">{d.updates}</strong>
                            </div>
                            <div className="font-mono text-[#cbd5e1]">
                              No-update teams:{" "}
                              <strong className="text-[#f8fafc]">{d.noUpdatesTeams}</strong>
                            </div>
                          </>
                        )}
                      </div>
                    );
                  }}
                />
                <Bar dataKey="updates" radius={[3, 3, 0, 0]} isAnimationActive={false}>
                  {byRound.map((entry) => (
                    <Cell
                      key={entry.label}
                      fill={entry.status === "missing_document" ? "#475569" : "#00d5ff"}
                    />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="rounded-xl border border-white/[0.08] bg-[#0a101d] p-4">
          <h3 className="mb-2 text-xs font-bold uppercase tracking-wider text-white/75">
            Declared Upgrades by Team
          </h3>
          <div className="h-[220px]">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={byTeam.map((t) => ({
                  ...t,
                  name: TEAMS[t.teamId].shortName,
                  color: TEAMS[t.teamId].color,
                }))}
                margin={{ top: 8, right: 8, left: -16, bottom: 0 }}
              >
                <CartesianGrid vertical={false} stroke="rgba(255,255,255,0.06)" />
                <XAxis
                  dataKey="name"
                  tick={{ fill: "#94a3b8", fontSize: 9 }}
                  axisLine={{ stroke: "rgba(255,255,255,0.08)" }}
                  tickLine={false}
                />
                <YAxis
                  allowDecimals={false}
                  tick={{ fill: "#94a3b8", fontSize: 10 }}
                  axisLine={false}
                  tickLine={false}
                />
                <Tooltip
                  cursor={{ fill: "rgba(255,255,255,0.05)" }}
                  contentStyle={DARK_GLASS_TOOLTIP}
                  labelStyle={{ color: "#cbd5e1", fontWeight: 700, marginBottom: 4 }}
                  itemStyle={{ color: "#f8fafc" }}
                />
                <Bar
                  dataKey="updates"
                  name="Declared Updates"
                  radius={[3, 3, 0, 0]}
                  isAnimationActive={false}
                >
                  {byTeam.map((entry) => (
                    <Cell key={entry.teamId} fill={TEAMS[entry.teamId].color} />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      {/* Upgrades Log */}
      <div className="space-y-3">
        {filteredRounds.map((r) => {
          const teamUpdates =
            teamFilter === "all" ? r.updates : r.updates.filter((u) => u.teamId === teamFilter);
          const teamNoUpd =
            teamFilter === "all"
              ? r.noUpdatesSubmitted
              : r.noUpdatesTeamIds.includes(teamFilter as TeamId)
                ? [TEAMS[teamFilter as TeamId].shortName]
                : [];

          return (
            <div key={r.round} className="rounded-xl border border-white/[0.08] bg-[#0a101d] p-4">
              <div className="mb-2 flex flex-wrap items-center justify-between gap-2 border-b border-white/[0.06] pb-2">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="rounded bg-white/[0.07] px-1.5 py-0.5 font-mono text-[10px] font-bold text-white/80">
                    R{String(r.round).padStart(2, "0")}
                  </span>
                  <h3 className="text-sm font-bold text-white">{r.event}</h3>
                  {r.status === "missing_document" ? (
                    <span className="rounded border border-amber-500/40 bg-amber-500/15 px-2 py-0.5 text-[10px] font-semibold text-amber-300">
                      Missing Document
                    </span>
                  ) : (
                    <span className="font-mono text-[10px] text-white/50">
                      {r.reportDate} {r.reportTime} · {teamUpdates.length} update
                      {teamUpdates.length === 1 ? "" : "s"}
                    </span>
                  )}
                </div>

                {r.status === "extracted" && (
                  <a
                    href={r.sourceUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 text-[10px] font-semibold text-sky-300 hover:text-sky-200"
                  >
                    FIA PDF <ExternalLink className="h-3 w-3" />
                  </a>
                )}
              </div>

              {r.status === "missing_document" ? (
                <p className="text-xs text-amber-200/75">
                  No FIA Car Presentation Submissions PDF available at the standard URL for this
                  round (HTTP 404).
                </p>
              ) : (
                <div className="space-y-2">
                  {teamNoUpd.length > 0 && (
                    <div className="text-[11px] text-white/50">
                      <span className="font-semibold text-white/65">
                        Explicit no updates submitted:
                      </span>{" "}
                      {teamNoUpd.join(" · ")}
                    </div>
                  )}

                  {teamUpdates.length > 0 && (
                    <div className="grid grid-cols-1 gap-2 md:grid-cols-2">
                      {teamUpdates.map((u, idx) => {
                        const t = u.teamId ? TEAMS[u.teamId] : null;
                        const logo = u.teamId ? getTeamLogo(u.teamId) : undefined;
                        return (
                          <div
                            key={`${r.round}-${u.team}-${u.itemNumber}-${idx}`}
                            className="rounded-lg border border-white/[0.06] bg-[#070d19] p-3 text-xs"
                          >
                            <div className="mb-1 flex items-center justify-between gap-2">
                              <div className="flex min-w-0 items-center gap-1.5">
                                {logo && (
                                  <img
                                    src={logo}
                                    alt=""
                                    className="h-3.5 w-3.5 shrink-0 object-contain"
                                    loading="lazy"
                                  />
                                )}
                                <span
                                  className="truncate font-bold"
                                  style={{ color: t?.accent || t?.color || "#f8fafc" }}
                                >
                                  {t?.shortName ?? u.team}
                                </span>
                              </div>
                              {u.reason && (
                                <span className="shrink-0 rounded bg-white/[0.06] px-1.5 py-0.5 text-[9px] text-white/65">
                                  {u.reason}
                                </span>
                              )}
                            </div>
                            <div className="font-semibold text-white">{u.component}</div>
                            <p className="mt-1 line-clamp-3 text-[11px] leading-relaxed text-white/60">
                              {u.description}
                            </p>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
