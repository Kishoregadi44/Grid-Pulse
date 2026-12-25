import { useId, useMemo, useState } from "react";
import {
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip as ChartTooltip,
  XAxis,
  YAxis,
} from "recharts";
import { Panel } from "./Panel";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
import { Switch } from "@/components/ui/switch";
import { getDashboardDetails } from "@/lib/data/dashboard-details";
import { getSeason2026Data } from "@/lib/data/season2026";
import { TEAMS, type DriverCode, type TeamId } from "@/lib/data";
import { getDriverImage, getTeamLogo } from "@/lib/assets";

type QualifyingMode = "Combined" | "Qualifying" | "Sprint Qualifying";
const modes: QualifyingMode[] = ["Combined", "Qualifying", "Sprint Qualifying"];
const season = getSeason2026Data();
const events = season.rounds.flatMap((round) => {
  const details = getDashboardDetails(round.round);
  return ([true, false] as const).flatMap((sprint) => {
    const rows = sprint ? details.sprintQualifying : details.qualifying;
    if (!rows.length) return [];
    return [
      {
        key: `R${round.round}${sprint ? "(SQ)" : ""}`,
        name: round.name,
        sprint,
        rows,
        classification: sprint ? round.sprintClassification : round.classification,
      },
    ];
  });
});
type QualifyingEvent = (typeof events)[number];
interface GapPoint {
  event: string;
  race: string;
  sprint: boolean;
  gap: number;
  timeA: string;
  timeB: string;
}
interface PairGaps {
  teamId: TeamId;
  a: DriverCode;
  b: DriverCode;
  points: GapPoint[];
}
const signed = (value: number) => `${value > 0 ? "+" : ""}${value.toFixed(3)}s`;
const position = (gap: number) => Math.max(0, Math.min(100, 50 + gap * 25));
const tint = (color: string, opacity: number) =>
  `color-mix(in srgb, ${color} ${opacity}%, transparent)`;
function accepts(event: QualifyingEvent, mode: QualifyingMode) {
  return mode === "Combined" || event.sprint === (mode === "Sprint Qualifying");
}

function SessionTabs({
  value,
  onChange,
  label,
}: {
  value: QualifyingMode;
  onChange: (mode: QualifyingMode) => void;
  label: string;
}) {
  const id = useId();
  return (
    <div
      role="tablist"
      aria-label={label}
      className="inline-flex max-w-full flex-nowrap overflow-x-auto rounded-lg bg-white/5 p-1"
    >
      {modes.map((mode, index) => (
        <button
          key={mode}
          id={`${id}-${index}`}
          type="button"
          role="tab"
          aria-selected={value === mode}
          tabIndex={value === mode ? 0 : -1}
          onClick={() => onChange(mode)}
          onKeyDown={(event) => {
            let next = index;
            if (event.key === "ArrowRight") next = (index + 1) % modes.length;
            else if (event.key === "ArrowLeft") next = (index + modes.length - 1) % modes.length;
            else if (event.key === "Home") next = 0;
            else if (event.key === "End") next = modes.length - 1;
            else return;
            event.preventDefault();
            onChange(modes[next]);
            document.getElementById(`${id}-${next}`)?.focus();
          }}
          className={`whitespace-nowrap rounded-md px-3 py-1 text-sm font-medium transition-colors ${value === mode ? "bg-[#080a0e] text-white shadow" : "text-white/55 hover:text-white"}`}
        >
          {mode}
        </button>
      ))}
    </div>
  );
}

function PairPlot({ pair, highlight }: { pair: PairGaps; highlight: boolean }) {
  const team = TEAMS[pair.teamId];
  const mean = pair.points.reduce((sum, point) => sum + point.gap, 0) / pair.points.length;
  const countA = pair.points.filter((point) => point.gap < 0).length;
  const countB = pair.points.filter((point) => point.gap > 0).length;
  const latest = pair.points[pair.points.length - 1].event;
  const side = (code: DriverCode, wins: number, average: number, reverse: boolean) => (
    <div className={`flex items-center gap-2 ${reverse ? "flex-row-reverse" : ""}`}>
      <div className="flex flex-col items-center">
        <div className="text-lg font-bold">{wins}</div>
        <span
          title="Mean qualifying gap"
          className={`inline-flex w-14 justify-center rounded-full px-1.5 text-[10px] font-extrabold tabular-nums ${average <= 0 ? "bg-green-500/20 text-green-400" : "bg-red-500/20 text-red-400"}`}
        >
          {signed(average)}
        </span>
      </div>
      <div
        className="h-10 w-10 overflow-hidden rounded-full border-2 pt-1"
        style={{ borderColor: team.color, background: tint(team.color, 20) }}
      >
        <img
          src={getDriverImage(code)}
          alt={season.driverAnalytics[code]?.lastName ?? code}
          className="h-full w-full object-cover"
          loading="lazy"
        />
      </div>
      <strong className="text-sm" style={{ color: team.color }}>
        {code}
      </strong>
    </div>
  );
  return (
    <div className="mb-3 rounded-lg p-4" style={{ background: tint(team.color, 6) }}>
      <div className="relative mb-3 flex items-center justify-between">
        {side(pair.a, countA, mean, false)}
        <img
          src={getTeamLogo(pair.teamId)}
          alt={team.shortName}
          className="absolute left-1/2 hidden h-10 w-[72px] -translate-x-1/2 object-contain sm:block"
        />
        {side(pair.b, countB, -mean, true)}
      </div>
      <div
        className="relative h-12 rounded-md px-1"
        aria-label={`${pair.a} versus ${pair.b} qualifying gaps`}
      >
        <div className="absolute inset-0 overflow-hidden rounded-md" aria-hidden="true">
          <div
            className="absolute inset-y-0 left-[12.5%] right-[12.5%]"
            style={{ background: tint(team.color, 12) }}
          />
          {[false, true].map((right) => (
            <div
              key={String(right)}
              className={`absolute inset-y-0 w-[12.5%] ${right ? "right-0" : "left-0"}`}
              style={{
                background: `repeating-linear-gradient(${right ? -45 : 45}deg,rgba(255,255,255,.03),rgba(255,255,255,.03) 2px,rgba(255,255,255,.06) 2px,rgba(255,255,255,.06) 4px)`,
              }}
            />
          ))}
        </div>
        {[-1.5, -1, -0.5, 0, 0.5, 1, 1.5].map((tick) => (
          <div
            key={tick}
            className="absolute inset-y-0 w-px -translate-x-1/2"
            style={{
              left: `${position(tick)}%`,
              background: tick === 0 ? "#ffffff33" : "#ffffff10",
            }}
            aria-hidden="true"
          />
        ))}
        <div
          className="absolute inset-y-0 w-0.5 -translate-x-1/2"
          style={{ left: `${position(mean)}%`, background: tint(team.color, 60) }}
          aria-hidden="true"
        />
        {pair.points.map((point) => (
          <Tooltip key={point.event}>
            <TooltipTrigger asChild>
              <button
                type="button"
                aria-label={`${point.event} ${pair.a} minus ${pair.b}: ${signed(point.gap)}`}
                className="absolute top-1/2 z-10 h-2.5 w-2.5 -translate-x-1/2 -translate-y-1/2 rounded-full transition-transform duration-200 hover:scale-150 focus-visible:scale-150 focus-visible:outline-2 focus-visible:outline-white"
                style={{
                  left: `${position(point.gap)}%`,
                  background: tint(team.color, highlight && point.event !== latest ? 25 : 90),
                  boxShadow:
                    highlight && point.event === latest ? "0 0 0 2px white" : "0 1px 3px #0008",
                }}
              />
            </TooltipTrigger>
            <TooltipContent className="border border-white/15 bg-[#0d1525] text-white">
              <p className="font-semibold">
                {point.event} · {point.race}
              </p>
              <p>{point.sprint ? "Sprint Qualifying" : "Qualifying"}</p>
              <p>
                {pair.a}: {point.timeA} · {pair.b}: {point.timeB}
              </p>
              <p>
                {pair.a} − {pair.b}: {signed(point.gap)}
              </p>
            </TooltipContent>
          </Tooltip>
        ))}
      </div>
      <div className="relative mt-1 h-4 text-[10px] text-white/50" aria-hidden="true">
        {[-1.5, -1, -0.5, 0, 0.5, 1, 1.5].map((tick) => (
          <span
            key={tick}
            className="absolute -translate-x-1/2"
            style={{ left: `${position(tick)}%` }}
          >
            {tick === 0 ? "0" : `${Math.abs(tick).toFixed(1)}s`}
          </span>
        ))}
      </div>
    </div>
  );
}

export function QualifyingComparisons() {
  const [gapMode, setGapMode] = useState<QualifyingMode>("Combined");
  const [poleMode, setPoleMode] = useState<QualifyingMode>("Combined");
  const [highlight, setHighlight] = useState(false);
  const pairGaps = useMemo(() => {
    const pairs = new Map<string, PairGaps>();
    for (const event of events.filter((event) => accepts(event, gapMode))) {
      const timed = event.rows.filter(
        (row) => row.bestSec !== null && Number.isFinite(row.bestSec) && row.bestSec > 0,
      );
      for (let i = 0; i < timed.length; i++) {
        for (let j = i + 1; j < timed.length; j++) {
          const members = [timed[i], timed[j]].sort((a, b) => a.code.localeCompare(b.code));
          const [a, b] = members;
          const teamId = event.classification.find((row) => row.code === a.code)?.teamId;
          if (!teamId || teamId !== event.classification.find((row) => row.code === b.code)?.teamId)
            continue;
          const key = `${teamId}:${a.code}:${b.code}`;
          const pair = pairs.get(key) ?? { teamId, a: a.code, b: b.code, points: [] };
          pair.points.push({
            event: event.key,
            race: event.name,
            sprint: event.sprint,
            gap: a.bestSec! - b.bestSec!,
            timeA: a.bestTime,
            timeB: b.bestTime,
          });
          pairs.set(key, pair);
        }
      }
    }
    return [...pairs.values()].sort(
      (a, b) =>
        Math.abs(a.points.reduce((n, p) => n + p.gap, 0) / a.points.length) -
        Math.abs(b.points.reduce((n, p) => n + p.gap, 0) / b.points.length),
    );
  }, [gapMode]);
  const poleData = useMemo(
    () =>
      events
        .filter((event) => accepts(event, poleMode))
        .flatMap((event) => {
          const pole = event.rows.find((row) => row.position === 1)?.bestSec;
          if (pole === null || pole === undefined || !Number.isFinite(pole)) return [];
          const values: Record<string, number | string | null> = { event: event.key };
          for (const team of Object.values(TEAMS)) {
            const times = event.rows
              .filter((row) =>
                event.classification.some(
                  (driver) => driver.code === row.code && driver.teamId === team.id,
                ),
              )
              .flatMap((row) =>
                row.bestSec !== null && Number.isFinite(row.bestSec) && row.bestSec > 0
                  ? [row.bestSec]
                  : [],
              );
            values[team.id] = times.length ? Number((Math.min(...times) - pole).toFixed(3)) : null;
          }
          return [values];
        }),
    [poleMode],
  );
  return (
    <>
      <Panel title="Teammate Qualifying Gaps">
        <p className="-mt-2 mb-4 text-xs text-white/55">
          Each dot compares teammates’ fastest valid laps across qualifying phases. Only sessions
          where both drivers recorded a valid time are included.
        </p>
        <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
          <SessionTabs value={gapMode} onChange={setGapMode} label="Teammate qualifying sessions" />
          <label className="flex items-center gap-2 text-xs text-white/55">
            Highlight last quali
            <Switch
              checked={highlight}
              onCheckedChange={setHighlight}
              aria-label="Highlight last qualifying session"
              className="h-4 w-7 [&>span]:h-3 [&>span]:w-3 [&>span[data-state=checked]]:translate-x-3"
            />
          </label>
        </div>
        <TooltipProvider delayDuration={100}>
          {pairGaps.map((pair) => (
            <PairPlot
              key={`${pair.teamId}:${pair.a}:${pair.b}`}
              pair={pair}
              highlight={highlight}
            />
          ))}
        </TooltipProvider>
      </Panel>
      <Panel title="Team Gap to Pole">
        <p className="-mt-2 mb-4 text-xs text-white/55">
          Each team's fastest qualifying lap compared with the pole sitter's fastest valid lap,
          across regular and sprint qualifying.
        </p>
        <div className="mb-3">
          <SessionTabs
            value={poleMode}
            onChange={setPoleMode}
            label="Pole gap qualifying sessions"
          />
        </div>
        <div className="h-[400px] w-full min-w-0">
          <ResponsiveContainer width="100%" height="100%">
            <LineChart
              data={poleData}
              margin={{ top: 12, right: 46, bottom: 48, left: 0 }}
              accessibilityLayer
            >
              <CartesianGrid vertical={false} stroke="#ffffff10" />
              <XAxis
                dataKey="event"
                angle={-45}
                textAnchor="end"
                interval={0}
                tick={{ fontSize: 10, fontWeight: 600, fill: "#94a3b8" }}
                tickLine={false}
              />
              <YAxis
                width={46}
                tickFormatter={(value: number) => `${value > 0 ? "+" : ""}${value.toFixed(1)}s`}
                tick={{ fontSize: 10, fill: "#94a3b8" }}
                axisLine={false}
                tickLine={false}
                domain={["auto", "auto"]}
              />
              <ChartTooltip formatter={(value: number) => signed(value)} />
              {Object.values(TEAMS).map((team) => (
                <Line
                  key={team.id}
                  dataKey={team.id}
                  name={team.shortName}
                  stroke={team.color}
                  strokeWidth={2}
                  connectNulls={false}
                  isAnimationActive={false}
                  dot={({ cx, cy, index }: { cx?: number; cy?: number; index?: number }) =>
                    index === poleData.length - 1 && cx !== undefined && cy !== undefined ? (
                      <image
                        key={team.id}
                        href={getTeamLogo(team.id)}
                        x={cx + 4}
                        y={cy - 11}
                        width={40}
                        height={22}
                        aria-label={team.shortName}
                      />
                    ) : (
                      <g key={`${team.id}-${index}`} />
                    )
                  }
                />
              ))}
            </LineChart>
          </ResponsiveContainer>
        </div>
      </Panel>
    </>
  );
}
