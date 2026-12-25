import { createFileRoute, Link } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Flag, Gauge, Layers, Play, Timer, Trophy } from "lucide-react";
import { AnalyticsTable, Panel, type AnalyticsColumn } from "@/components/f1";
import { useAppState } from "@/lib/app-state";
import { getCountryFlag, getTeamLogo } from "@/lib/assets";
import { TEAMS, getCircuit, resolveDriverSafe, type TeamId } from "@/lib/data";
import {
  fetch2026Overview,
  getSeason2026Data,
  type FastestLapRecordRow,
  type Round2026Summary,
} from "@/lib/data/season2026";
import { lapTimeToMs } from "@/lib/format";

export const Route = createFileRoute("/results")({
  head: () => ({
    meta: [
      { title: "2026 Results — Grid Pulse" },
      {
        name: "description",
        content:
          "2026 Formula 1 season results, highlights, Grand Prix classifications, driver round matrix, and fastest laps vs track records.",
      },
    ],
  }),
  component: ResultsPage,
});

type MatrixMode = "position" | "points";

function roundPoints(round: Round2026Summary, code: string, sprint = false) {
  const prior = getSeason2026Data()
    .rounds.find((r) => r.round === round.round - 1)
    ?.driverStandingsAfterRound.find((d) => d.code === code);
  const current = round.driverStandingsAfterRound.find((d) => d.code === code);
  const key = sprint ? "sprintPoints" : "racePoints";
  return (current?.[key] ?? prior?.[key] ?? 0) - (prior?.[key] ?? 0);
}

function TeamLogoBadge({ teamId }: { teamId: TeamId }) {
  const team = TEAMS[teamId];
  const logo = getTeamLogo(teamId);
  if (logo) {
    return (
      <img
        src={logo}
        alt={team.shortName}
        loading="lazy"
        className="h-4 w-4 shrink-0 object-contain"
      />
    );
  }
  return (
    <span className="mono inline-flex h-4 w-4 shrink-0 items-center justify-center rounded bg-white/10 text-[9px] font-bold text-white/75">
      {team.code.slice(0, 2)}
    </span>
  );
}

function CountryFlagIcon({ circuitId, label }: { circuitId: string; label: string }) {
  const flagUrl = getCountryFlag(circuitId);
  if (!flagUrl) {
    return (
      <span className="mono rounded bg-white/[0.06] px-1.5 py-0.5 text-[10px] font-semibold text-white/65">
        {label}
      </span>
    );
  }
  return (
    <img
      src={flagUrl}
      alt={label}
      loading="lazy"
      className="h-3.5 w-5 shrink-0 rounded-[2px] object-cover ring-1 ring-white/15"
    />
  );
}

function DriverCell({ code }: { code: string | null }) {
  if (!code) return <span className="text-white/30">—</span>;
  const d = resolveDriverSafe(code);
  return (
    <span className="inline-flex items-center gap-1.5" title={d.fullName}>
      <TeamLogoBadge teamId={d.teamId} />
      <span className="font-semibold text-white">{d.lastName}</span>
    </span>
  );
}

function ResultsPage() {
  const { selectedRound, setSelectedRound, setSelectedDriver } = useAppState();
  const [matrixMode, setMatrixMode] = useState<MatrixMode>("position");

  const seasonQuery = useQuery({
    queryKey: ["2026", "overview"],
    queryFn: fetch2026Overview,
    initialData: getSeason2026Data,
    staleTime: 60_000,
  });

  const season = seasonQuery.data;
  const rounds = season.rounds;

  const inspectedRound = useMemo(
    () => rounds.find((r) => r.round === selectedRound) ?? rounds[rounds.length - 1],
    [rounds, selectedRound],
  );

  // Driver Points & Positions matrix across all completed 2026 rounds
  const driverMatrixRows = useMemo(() => {
    return season.driverStandings.map((ds) => {
      const d = resolveDriverSafe(ds.code);
      const t = TEAMS[d.teamId];
      const cells = rounds.map((r) => {
        const raceRow = r.classification.find((c) => c.code === ds.code);

        const racePts = roundPoints(r, ds.code);
        const sprintPts = roundPoints(r, ds.code, true);
        return {
          round: r.round,
          pos: raceRow ? (raceRow.state === "out" ? "DNF" : `P${raceRow.position}`) : "—",
          posNum: raceRow ? (raceRow.state === "out" ? 99 : raceRow.position) : null,
          points: racePts + sprintPts,
        };
      });
      return { driver: d, team: t, totalPoints: ds.points, cells };
    });
  }, [season.driverStandings, rounds]);

  const roundResultColumns: AnalyticsColumn<Round2026Summary>[] = useMemo(
    () => [
      {
        header: "RND",
        accessor: (r) => (
          <span className="mono text-white/60">R{String(r.round).padStart(2, "0")}</span>
        ),
        sortable: true,
        sortValue: (r) => r.round,
        width: "56px",
      },
      {
        header: "GRAND PRIX",
        accessor: (r) => {
          const c = getCircuit(r.circuitId);
          return (
            <div className="flex items-center gap-2">
              <CountryFlagIcon circuitId={r.circuitId} label={c.countryCode} />
              <span className="font-bold text-white">{r.name}</span>
              {r.hasSprint && (
                <span className="rounded bg-[#eab308]/20 px-1.5 py-0.5 text-[9px] font-bold uppercase text-[#eab308]">
                  Sprint
                </span>
              )}
            </div>
          );
        },
        sortable: true,
        sortValue: (r) => r.name,
      },
      { header: "DATE", accessor: "dateRange", sortable: true, mono: true },
      {
        header: "SPRINT POLE",
        accessor: (r) => <DriverCell code={r.sprintPoleCode} />,
      },
      {
        header: "SPRINT WINNER",
        accessor: (r) => <DriverCell code={r.sprintWinnerCode} />,
      },
      {
        header: "POLEMAN",
        accessor: (r) => <DriverCell code={r.poleCode} />,
        sortable: true,
        sortValue: (r) => r.poleCode ?? "",
      },
      {
        header: "RACE WINNER",
        accessor: (r) => <DriverCell code={r.winnerCode} />,
        sortable: true,
        sortValue: (r) => r.winnerCode ?? "",
      },
      {
        header: "MARGIN",
        accessor: (r) => (r.winningMarginSec != null ? `+${r.winningMarginSec.toFixed(3)}s` : "—"),
        align: "right",
        sortable: true,
        sortValue: (r) => r.winningMarginSec ?? 999,
        mono: true,
      },
      {
        header: "REPLAY",
        accessor: (r) => (
          <Link
            to="/live-timing"
            onClick={(e) => {
              e.stopPropagation();
              setSelectedRound(r.round);
            }}
            aria-label={`Open replay for Round ${r.round} ${r.name}`}
            className="inline-flex items-center gap-1 rounded border border-white/[0.10] bg-white/[0.03] px-2 py-1 text-[10px] font-semibold uppercase tracking-wider text-white/75 transition-colors hover:border-[#e10600] hover:bg-[#e10600]/15 hover:text-white"
          >
            <Play className="h-2.5 w-2.5" aria-hidden="true" />
            Replay
          </Link>
        ),
        align: "right",
        width: "84px",
      },
    ],
    [setSelectedRound],
  );

  const fastestLapColumns: AnalyticsColumn<FastestLapRecordRow>[] = useMemo(
    () => [
      {
        header: "ROUND",
        accessor: (row) => {
          const c = getCircuit(row.circuitId);
          return (
            <span className="inline-flex items-center gap-2 font-semibold text-white">
              <CountryFlagIcon circuitId={row.circuitId} label={c.countryCode} />
              <span className="mono text-white/55">R{String(row.round).padStart(2, "0")}</span>
              <span>{row.raceName.replace(" Grand Prix", "")}</span>
            </span>
          );
        },
        sortable: true,
        sortValue: (row) => row.round,
      },
      {
        header: "DRIVER",
        accessor: (row) => <DriverCell code={row.driverCode} />,
        sortable: true,
        sortValue: (row) => row.driverCode,
      },
      {
        header: "LAP",
        accessor: (row) => row.lapNumber ?? "—",
        align: "right",
        sortable: true,
        sortValue: (row) => row.lapNumber ?? 0,
        mono: true,
      },
      {
        header: "2026 FASTEST LAP",
        accessor: (row) => <span className="font-bold text-[#a855f7]">{row.fastestLap}</span>,
        align: "right",
        sortable: true,
        sortValue: (row) => row.fastestLapSec,
        mono: true,
      },
      {
        header: "TRACK RECORD",
        accessor: (row) => {
          const c = getCircuit(row.circuitId);
          return `${c.lapRecord} (${c.lapRecordYear})`;
        },
        align: "right",
        mono: true,
      },
      {
        header: "VS RECORD",
        accessor: (row) => {
          const recMs = lapTimeToMs(getCircuit(row.circuitId).lapRecord);
          if (!Number.isFinite(recMs)) return "—";
          const delta = row.fastestLapSec - recMs / 1000;
          const color = delta <= 0 ? "text-[#22c55e]" : "text-white/70";
          return (
            <span className={color}>
              {delta > 0 ? "+" : ""}
              {delta.toFixed(3)}s
            </span>
          );
        },
        align: "right",
        sortable: true,
        sortValue: (row) => {
          const recMs = lapTimeToMs(getCircuit(row.circuitId).lapRecord);
          return Number.isFinite(recMs) ? row.fastestLapSec - recMs / 1000 : 999;
        },
        mono: true,
      },
    ],
    [],
  );

  return (
    <div className="min-h-dvh bg-[#060a14] text-white">
      <div className="reference-dashboard mx-auto max-w-[1800px] space-y-4 p-3 sm:p-4 md:p-6">
        <header className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <Trophy className="h-4 w-4 text-[#e10600]" aria-hidden="true" />
            <h1 className="text-xl font-bold tracking-tight text-white">2026 F1 Season Results</h1>
            <span className="mono rounded border border-white/[0.08] bg-[#0a101d] px-2 py-0.5 text-[11px] font-semibold text-white/65">
              {rounds.length} Rounds
            </span>
          </div>
          <Link
            to="/schedule"
            className="rounded-md border border-white/[0.08] bg-[#0a101d] px-3 py-1.5 text-[11px] font-semibold uppercase tracking-[0.06em] text-white/80 transition-colors hover:border-white/25 hover:text-white"
          >
            Calendar Map
          </Link>
        </header>

        {/* 9 Season Highlight Tiles */}
        <section
          aria-label="2026 Season Highlights"
          className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3"
        >
          {season.bentoHighlights.map((card) => {
            const holder = resolveDriverSafe(card.holderCode);
            const teamId = card.teamId ?? holder.teamId;
            const team = TEAMS[teamId];
            const subjectName = card.teamId ? team.shortName : holder.fullName;
            const detailText =
              card.detail && card.detail !== subjectName
                ? `${subjectName} · ${card.detail}`
                : subjectName;
            return (
              <div
                key={card.id}
                className="rounded-lg border border-white/[0.08] border-l-2 bg-[#0a101d] px-4 py-3"
                style={{ borderLeftColor: team.color }}
              >
                <div className="text-[11px] font-semibold uppercase tracking-[0.06em] text-white/55">
                  {card.label}
                </div>
                <div className="mono mt-1 text-2xl font-bold text-white">{card.value}</div>
                <div className="mt-1.5 flex items-center gap-2 text-xs text-white/75">
                  <TeamLogoBadge teamId={teamId} />
                  <span className="truncate font-medium">{detailText}</span>
                </div>
              </div>
            );
          })}
        </section>

        {/* Grand Prix Results Table */}
        <Panel
          title={`GRAND PRIX RESULTS (${rounds.length} ROUNDS)`}
          icon={<Flag className="h-3.5 w-3.5 text-[#e10600]" />}
          className="bg-[#0a101d]"
          action={
            <span className="hidden text-[11px] text-white/50 sm:inline">
              Click a row to inspect round classification
            </span>
          }
        >
          <AnalyticsTable
            data={rounds}
            columns={roundResultColumns}
            getRowKey={(r) => r.round}
            initialSort={{ columnIndex: 0, direction: "asc" }}
            onRowClick={(r) => setSelectedRound(r.round)}
            isRowSelected={(r) => r.round === inspectedRound?.round}
            className="dark-scroll bg-[#070d19] [&_table]:text-[11px] [&_th]:px-1.5 [&_th]:py-2 [&_td]:px-1.5 [&_td]:py-2"
          />
        </Panel>

        {/* Selected Round Full Classification */}
        {inspectedRound && (
          <Panel
            title={`R${String(inspectedRound.round).padStart(2, "0")} CLASSIFICATION · ${inspectedRound.name.toUpperCase()}`}
            icon={<Gauge className="h-3.5 w-3.5 text-[#00d5ff]" />}
            className="bg-[#0a101d]"
            action={
              <Link
                to="/live-timing"
                onClick={() => setSelectedRound(inspectedRound.round)}
                className="inline-flex items-center gap-1.5 rounded border border-white/[0.12] px-2.5 py-1 text-[10px] font-bold uppercase tracking-wider text-white/80 transition-colors hover:border-[#e10600] hover:text-white"
              >
                <Play className="h-2.5 w-2.5" aria-hidden="true" />
                Open Replay
              </Link>
            }
          >
            <div className="dark-scroll overflow-x-auto">
              <table className="w-full text-xs">
                <thead className="border-b border-white/[0.08] text-[10px] font-semibold uppercase tracking-[0.06em] text-white/50">
                  <tr>
                    <th className="py-2 pl-2 text-left">POS</th>
                    <th className="px-2 py-2 text-left">DRIVER</th>
                    <th className="px-2 py-2 text-left">TEAM</th>
                    <th className="px-2 py-2 text-right">GRID</th>
                    <th className="px-2 py-2 text-right">+/-</th>
                    <th className="px-2 py-2 text-right">LAPS</th>
                    <th className="px-2 py-2 text-right">GAP</th>
                    <th className="px-2 py-2 text-right">BEST LAP</th>
                    <th className="px-2 py-2 text-right">PITS</th>
                    <th className="px-2 py-2 text-right">PTS</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/[0.05]">
                  {inspectedRound.classification.map((row) => {
                    const drv = resolveDriverSafe(row.code);
                    const team = TEAMS[drv.teamId];
                    const pts = roundPoints(inspectedRound, row.code);
                    return (
                      <tr key={row.code} className="transition-colors hover:bg-white/[0.03]">
                        <td
                          className="mono py-2 pl-2 font-bold"
                          style={{ borderLeft: `2px solid ${team.color}` }}
                        >
                          {row.state === "out" ? "NC" : row.position}
                        </td>
                        <td className="whitespace-nowrap px-2 py-2">
                          <Link
                            to="/driver-stats"
                            search={{ driver: drv.code }}
                            onClick={() => setSelectedDriver(drv.code)}
                            className="inline-flex items-center gap-1.5 font-semibold text-white transition-colors hover:text-[#e10600]"
                          >
                            <CountryFlagIcon circuitId={drv.countryCode} label={drv.countryCode} />
                            <span>{drv.fullName}</span>
                          </Link>
                        </td>
                        <td className="whitespace-nowrap px-2 py-2 text-white/75">
                          <span className="inline-flex items-center gap-1.5">
                            <TeamLogoBadge teamId={drv.teamId} />
                            <span>{team.shortName}</span>
                          </span>
                        </td>
                        <td className="mono px-2 py-2 text-right text-white/60">P{row.grid}</td>
                        <td
                          className={`mono px-2 py-2 text-right font-semibold ${
                            row.positionsGained > 0
                              ? "text-[#22c55e]"
                              : row.positionsGained < 0
                                ? "text-[#ef4444]"
                                : "text-white/40"
                          }`}
                        >
                          {row.positionsGained > 0
                            ? `+${row.positionsGained}`
                            : row.positionsGained}
                        </td>
                        <td className="mono px-2 py-2 text-right text-white/75">
                          {row.lapsCompleted}
                        </td>
                        <td className="mono whitespace-nowrap px-2 py-2 text-right text-white/75">
                          {row.gap}
                        </td>
                        <td className="mono whitespace-nowrap px-2 py-2 text-right text-[#a855f7]">
                          {row.bestLap}
                        </td>
                        <td className="mono px-2 py-2 text-right text-white/60">{row.pitStops}</td>
                        <td className="mono px-2 py-2 text-right font-bold text-white">{pts}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </Panel>
        )}

        {/* Driver Points & Positions Matrix */}
        <Panel
          title="DRIVER POINTS & POSITIONS BY ROUND"
          icon={<Layers className="h-3.5 w-3.5 text-[#eab308]" />}
          className="bg-[#0a101d]"
          action={
            <div className="flex items-center gap-1 rounded-md border border-white/[0.08] bg-[#060a14] p-0.5 text-[10px] font-bold">
              <button
                type="button"
                onClick={() => setMatrixMode("position")}
                className={`rounded px-2 py-1 uppercase transition-colors ${
                  matrixMode === "position"
                    ? "bg-[#e10600] text-white"
                    : "text-white/55 hover:text-white"
                }`}
              >
                Positions
              </button>
              <button
                type="button"
                onClick={() => setMatrixMode("points")}
                className={`rounded px-2 py-1 uppercase transition-colors ${
                  matrixMode === "points"
                    ? "bg-[#e10600] text-white"
                    : "text-white/55 hover:text-white"
                }`}
              >
                Points
              </button>
            </div>
          }
        >
          <div className="dark-scroll overflow-x-auto">
            <table className="w-full border-collapse text-[11px]">
              <thead className="border-b border-white/[0.08] text-[9px] font-semibold uppercase tracking-[0.06em] text-white/50">
                <tr>
                  <th className="sticky left-0 z-10 bg-[#0a101d] px-2 py-2 text-left">DRIVER</th>
                  {rounds.map((r) => {
                    const c = getCircuit(r.circuitId);
                    return (
                      <th key={r.round} className="mono px-1.5 py-2 text-center" title={r.name}>
                        <span className="inline-flex flex-col items-center gap-0.5">
                          <CountryFlagIcon circuitId={r.circuitId} label={c.countryCode} />
                          <span>R{r.round}</span>
                        </span>
                      </th>
                    );
                  })}
                  <th className="px-2 py-2 text-right">PTS</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/[0.05]">
                {driverMatrixRows.map((row) => (
                  <tr key={row.driver.code} className="transition-colors hover:bg-white/[0.03]">
                    <td className="sticky left-0 z-10 whitespace-nowrap bg-[#0a101d] px-2 py-1.5 font-semibold">
                      <Link
                        to="/driver-stats"
                        search={{ driver: row.driver.code }}
                        onClick={() => setSelectedDriver(row.driver.code)}
                        className="inline-flex items-center gap-1.5 transition-colors hover:text-[#e10600]"
                      >
                        <TeamLogoBadge teamId={row.driver.teamId} />
                        <span className="mono">{row.driver.code}</span>
                      </Link>
                    </td>
                    {row.cells.map((cell) => {
                      const badgeClass =
                        cell.posNum === 1
                          ? "bg-[#eab308]/25 text-[#eab308]"
                          : cell.posNum === 2
                            ? "bg-white/20 text-white"
                            : cell.posNum === 3
                              ? "bg-[#ff8700]/20 text-[#ff8700]"
                              : cell.posNum != null && cell.posNum <= 10
                                ? "bg-[#22c55e]/15 text-[#22c55e]"
                                : cell.posNum === 99
                                  ? "bg-[#ef4444]/15 text-[#ef4444]"
                                  : "text-white/45";
                      return (
                        <td key={cell.round} className="px-1 py-1 text-center">
                          <span
                            className={`mono inline-block min-w-[30px] rounded px-1 py-0.5 text-[10px] font-bold ${badgeClass}`}
                          >
                            {matrixMode === "position"
                              ? cell.pos
                              : cell.points > 0
                                ? cell.points
                                : "—"}
                          </span>
                        </td>
                      );
                    })}
                    <td className="mono px-2 py-1.5 text-right font-bold text-white">
                      {row.totalPoints}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Panel>

        {/* Fastest Laps vs Track Records */}
        <Panel
          title="FASTEST LAPS VS TRACK RECORDS"
          icon={<Timer className="h-3.5 w-3.5 text-[#a855f7]" />}
          className="bg-[#0a101d]"
        >
          <AnalyticsTable
            data={season.fastestLapsTable}
            columns={fastestLapColumns}
            getRowKey={(row) => `${row.round}-${row.driverCode}`}
            initialSort={{ columnIndex: 0, direction: "asc" }}
            className="dark-scroll bg-[#070d19] [&_th]:px-3 [&_th]:py-2.5 [&_td]:px-3 [&_td]:py-2.5"
          />
        </Panel>
      </div>
    </div>
  );
}
