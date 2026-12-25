import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useMemo, useRef, useState } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { ScheduleGlobeMap, type ScheduleMapPin } from "@/components/f1/ScheduleGlobeMap";
import { getCountryFlag } from "@/lib/assets";
import { useAppState } from "@/lib/app-state";
import { getCircuit, getSeason2026Data } from "@/lib/data";
import { cn } from "@/lib/utils";
import type { TrackOutlineData } from "@/lib/data/season2026";

export const Route = createFileRoute("/schedule")({
  head: () => ({
    meta: [
      { title: "2026 F1 Schedule — Grid Pulse" },
      {
        name: "description",
        content:
          "Interactive 2026 Formula 1 world calendar globe with smooth circuit fly-to and outline overlays.",
      },
    ],
  }),
  component: SchedulePage,
});

function TrackSilhouette({
  outline,
  className,
}: {
  outline?: TrackOutlineData | null;
  className?: string;
}) {
  const pathD = useMemo(() => {
    const pts = outline?.points;
    if (!pts || pts.length < 4) return "";
    const rad = ((outline?.rotation ?? 0) * Math.PI) / 180;
    const cos = Math.cos(rad);
    const sin = Math.sin(rad);
    const rot = pts.map((p) => ({ x: p.x * cos - p.y * sin, y: p.x * sin + p.y * cos }));
    let minX = Infinity;
    let maxX = -Infinity;
    let minY = Infinity;
    let maxY = -Infinity;
    for (const p of rot) {
      if (p.x < minX) minX = p.x;
      if (p.x > maxX) maxX = p.x;
      if (p.y < minY) minY = p.y;
      if (p.y > maxY) maxY = p.y;
    }
    const cx = (minX + maxX) / 2;
    const cy = (minY + maxY) / 2;
    const scale = 38 / Math.max(1, Math.max(maxX - minX, maxY - minY));
    return (
      rot
        .map((p, i) => {
          const x = 24 + (p.x - cx) * scale;
          const y = 24 - (p.y - cy) * scale;
          return `${i === 0 ? "M" : "L"}${x.toFixed(1)},${y.toFixed(1)}`;
        })
        .join(" ") + " Z"
    );
  }, [outline]);

  if (!pathD) return null;
  return (
    <svg viewBox="0 0 48 48" className={cn("h-10 w-10 shrink-0", className)} aria-hidden="true">
      <path
        d={pathD}
        fill="none"
        stroke="rgba(255,255,255,0.82)"
        strokeWidth="2.1"
        strokeLinejoin="round"
      />
    </svg>
  );
}

function SchedulePage() {
  const { selectedRound, setSelectedRound, theme, animationsEnabled } = useAppState();
  const rounds = useMemo(() => getSeason2026Data().rounds, []);
  const [focusMode, setFocusMode] = useState<"globe" | "circuit">("globe");
  const stripRef = useRef<HTMLDivElement | null>(null);

  const pins = useMemo<ScheduleMapPin[]>(
    () =>
      rounds.map((r) => {
        const c = getCircuit(r.circuitId);
        return {
          round: r.round,
          name: r.name,
          circuitId: r.circuitId,
          circuitName: c.name,
          locality: c.locality,
          countryCode: c.countryCode,
          lat: c.lat,
          lng: c.lng,
          hasSprint: r.hasSprint,
          status: r.status,
          dateRange: r.dateRange,
          winnerCode: r.winnerCode,
        };
      }),
    [rounds],
  );

  // Auto-scroll selected race card into view inside the bottom carousel
  useEffect(() => {
    const strip = stripRef.current;
    if (!strip) return;
    const activeEl = strip.querySelector<HTMLElement>(`[data-round-card="${selectedRound}"]`);
    activeEl?.scrollIntoView({
      behavior: animationsEnabled ? "smooth" : "auto",
      inline: "center",
      block: "nearest",
    });
  }, [animationsEnabled, selectedRound]);

  const handleSelectRound = (round: number) => {
    setSelectedRound(round);
    setFocusMode("circuit");
  };

  const scrollStrip = (dir: -1 | 1) => {
    stripRef.current?.scrollBy({ left: dir * 320, behavior: "smooth" });
  };

  return (
    <div className="relative h-[calc(100dvh-3.5rem)] w-full overflow-hidden bg-[#02050d]">
      {/* Full-bleed MapLibre globe / circuit view */}
      <ScheduleGlobeMap
        pins={pins}
        selectedRound={selectedRound}
        focusMode={focusMode}
        onSelectRound={handleSelectRound}
        onReturnToGlobe={() => setFocusMode("globe")}
        theme={theme === "light" ? "light" : "dark"}
        animationsEnabled={animationsEnabled}
        className="h-full w-full"
      />

      {/* Compact docked bottom horizontal race carousel */}
      <div className="pointer-events-none absolute bottom-2.5 left-0 right-0 z-20 px-2.5 sm:bottom-3 sm:px-4">
        <div className="pointer-events-auto mx-auto flex max-w-[1440px] flex-col gap-1.5">
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => scrollStrip(-1)}
              aria-label="Scroll schedule left"
              className="grid h-7 w-7 place-items-center rounded-md border border-white/15 bg-[#060d1f]/85 text-white/75 backdrop-blur hover:bg-white/10 hover:text-white"
            >
              <ChevronLeft className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={() => scrollStrip(1)}
              aria-label="Scroll schedule right"
              className="grid h-7 w-7 place-items-center rounded-md border border-white/15 bg-[#060d1f]/85 text-white/75 backdrop-blur hover:bg-white/10 hover:text-white"
            >
              <ChevronRight className="h-4 w-4" />
            </button>
          </div>

          <div
            ref={stripRef}
            className="dark-scroll flex snap-x snap-mandatory gap-2 overflow-x-auto pb-1 sm:gap-2.5"
          >
            {rounds.map((r) => {
              const c = getCircuit(r.circuitId);
              const flagUrl = getCountryFlag(r.circuitId) ?? getCountryFlag(c.countryCode);
              const isSelected = r.round === selectedRound;
              const isCompleted = r.status.toLowerCase().includes("complet");
              return (
                <button
                  key={r.round}
                  type="button"
                  data-round-card={r.round}
                  onClick={() => handleSelectRound(r.round)}
                  className={cn(
                    "flex min-w-[180px] shrink-0 snap-center items-center justify-between gap-2 rounded-lg border px-2.5 py-2 text-left backdrop-blur-md transition-colors sm:min-w-[225px] sm:gap-2.5 sm:px-3 sm:py-2.5",
                    isSelected
                      ? "border-white/85 bg-[#0b1326]/95 shadow-[0_0_0_1px_rgba(255,255,255,0.2)]"
                      : "border-white/10 bg-[#060d1f]/80 hover:border-white/25 hover:bg-[#0a1328]/90",
                  )}
                >
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-1">
                      <span className="rounded bg-white/10 px-1.5 py-0.5 font-mono text-[9px] font-bold text-white/85">
                        R{r.round}
                      </span>
                      {r.hasSprint && (
                        <span className="rounded bg-purple-500/25 px-1.5 py-0.5 text-[8px] font-bold uppercase text-purple-300">
                          Sprint
                        </span>
                      )}
                      {isCompleted && (
                        <span className="rounded bg-emerald-500/20 px-1.5 py-0.5 text-[8px] font-bold uppercase text-emerald-300">
                          Done
                        </span>
                      )}
                    </div>
                    <div className="flex items-center gap-1.5">
                      {flagUrl ? (
                        <img
                          src={flagUrl}
                          alt={c.countryCode}
                          className="h-3 w-4.5 shrink-0 rounded-[2px] border border-white/15 object-cover"
                          loading="lazy"
                        />
                      ) : (
                        <span className="rounded border border-white/15 bg-white/[0.06] px-1 font-mono text-[8px] font-bold text-white/75">
                          {c.countryCode}
                        </span>
                      )}
                      <span className="truncate text-[12px] font-bold text-white sm:text-[13px]">
                        {c.country}
                      </span>
                    </div>
                    <div className="font-mono text-[10px] text-white/55">{r.dateRange}</div>
                  </div>
                  <TrackSilhouette outline={r.trackOutline} className="h-8 w-8 sm:h-10 sm:w-10" />
                </button>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
}
