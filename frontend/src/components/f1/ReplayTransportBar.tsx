import { useMemo, useState } from "react";
import { Pause, Play, RotateCcw, Volume2, VolumeX } from "lucide-react";
import { SPEED_OPTIONS, useReplay } from "@/lib/replay-provider";
import { cn } from "@/lib/utils";

function bandStyle(status: string): { bg: string; border: string; label: string } | null {
  switch (status) {
    case "2":
      return {
        bg: "rgba(250, 204, 21, 0.28)",
        border: "rgba(250, 204, 21, 0.7)",
        label: "Yellow Flag",
      };
    case "4":
      return {
        bg: "rgba(245, 158, 11, 0.34)",
        border: "rgba(245, 158, 11, 0.85)",
        label: "Safety Car",
      };
    case "5":
      return {
        bg: "rgba(239, 68, 68, 0.38)",
        border: "rgba(239, 68, 68, 0.9)",
        label: "Red Flag",
      };
    case "6":
    case "7":
      return {
        bg: "rgba(251, 146, 60, 0.32)",
        border: "rgba(251, 146, 60, 0.8)",
        label: status === "7" ? "VSC Ending" : "Virtual Safety Car",
      };
    default:
      return null;
  }
}

interface TimelineBand {
  id: string;
  leftPct: number;
  widthPct: number;
  bg: string;
  border: string;
  label: string;
  timeRange: string;
  tMs: number;
}

interface TimelineMarker {
  id: string;
  pct: number;
  color: string;
  label: string;
  timeLabel: string;
  tMs: number;
}

export function ReplayTransportBar() {
  const {
    replayBundle,
    effectiveTimeMs,
    raceDurationMs,
    isPlaying,
    playbackSpeed,
    viewMode,
    showFlagsOnBar,
    setShowFlagsOnBar,
    togglePlay,
    setPlaybackSpeed,
    setViewMode,
    seekToMs,
    radioVolume,
    radioMuted,
    setRadioVolume,
    setRadioMuted,
    formatReplayClock,
  } = useReplay();

  const [hoveredTip, setHoveredTip] = useState<{
    pct: number;
    title: string;
    time: string;
    color: string;
  } | null>(null);

  // Build real event bands strictly from replayBundle.trackStatus ranges
  const eventBands = useMemo<TimelineBand[]>(() => {
    if (!replayBundle || !showFlagsOnBar || raceDurationMs <= 0) return [];
    const statuses = replayBundle.trackStatus
      .filter((ts) => ts.tMs >= 0 && ts.tMs <= raceDurationMs)
      .slice()
      .sort((a, b) => a.tMs - b.tMs);

    const bands: TimelineBand[] = [];
    for (let i = 0; i < statuses.length; i++) {
      const curr = statuses[i];
      const st = bandStyle(curr.status);
      if (!st) continue;
      const nextMs = i + 1 < statuses.length ? statuses[i + 1].tMs : raceDurationMs;
      const endMs = Math.max(curr.tMs, Math.min(raceDurationMs, nextMs));
      const leftPct = (curr.tMs / raceDurationMs) * 100;
      const rawWidth = ((endMs - curr.tMs) / raceDurationMs) * 100;
      const widthPct = Math.max(0.55, Math.min(100 - leftPct, rawWidth));
      bands.push({
        id: `band-${i}-${curr.tMs}`,
        leftPct,
        widthPct,
        bg: st.bg,
        border: st.border,
        label: curr.label || st.label,
        timeRange: `${formatReplayClock(curr.tMs)} – ${formatReplayClock(endMs)}`,
        tMs: curr.tMs,
      });
    }
    return bands;
  }, [raceDurationMs, replayBundle, showFlagsOnBar, formatReplayClock]);

  // Small markers strictly for real key race-control events (red/SC/VSC/chequered)
  const eventMarkers = useMemo<TimelineMarker[]>(() => {
    if (!replayBundle || !showFlagsOnBar || raceDurationMs <= 0) return [];
    const markers: TimelineMarker[] = [];
    const seen = new Set<string>();
    for (const rc of replayBundle.raceControl) {
      if (rc.tMs < 0 || rc.tMs > raceDurationMs) continue;
      const flag = (rc.flag || "").toUpperCase();
      const msg = (rc.message || "").toUpperCase();
      let color: string | null = null;
      if (flag.includes("RED") || msg.includes("RED FLAG")) color = "#ef4444";
      else if (msg.includes("SAFETY CAR DEPLOYED")) color = "#f59e0b";
      else if (msg.includes("VIRTUAL SAFETY CAR DEPLOYED")) color = "#fb923c";
      else if (flag.includes("CHEQUERED")) color = "#e2e8f0";
      if (!color) continue;

      const bucket = `${Math.round(rc.tMs / 10000)}-${color}`;
      if (seen.has(bucket)) continue;
      seen.add(bucket);
      markers.push({
        id: `rc-${rc.id}`,
        pct: (rc.tMs / raceDurationMs) * 100,
        color,
        label: rc.message,
        timeLabel: formatReplayClock(rc.tMs),
        tMs: rc.tMs,
      });
    }
    return markers;
  }, [raceDurationMs, replayBundle, showFlagsOnBar, formatReplayClock]);

  const progressPct = raceDurationMs > 0 ? (effectiveTimeMs / raceDurationMs) * 100 : 0;

  // Suppress replay transport controls during live sessions
  if (viewMode === "live") {
    return null;
  }

  return (
    <footer className="fixed bottom-0 left-0 right-0 z-30 border-t border-white/[0.08] bg-[#080d1a]/95 px-2.5 py-1.5 backdrop-blur-md sm:px-4 sm:py-2">
      <div className="mx-auto flex flex-wrap items-center gap-x-2.5 gap-y-1.5 sm:gap-3">
        {/* Play / Pause & Restart */}
        <div className="flex shrink-0 items-center gap-1.5">
          <button
            type="button"
            onClick={togglePlay}
            className="grid h-7 w-7 place-items-center rounded-full bg-blue-600 text-white transition-colors hover:bg-blue-500 sm:h-8 sm:w-8"
            aria-label={isPlaying ? "Pause replay" : "Play replay"}
          >
            {isPlaying ? (
              <Pause className="h-3.5 w-3.5" />
            ) : (
              <Play className="h-3.5 w-3.5 translate-x-[0.5px]" />
            )}
          </button>
          <button
            type="button"
            onClick={() => {
              setViewMode("replay");
              seekToMs(0);
            }}
            className="grid h-6 w-6 place-items-center rounded-full border border-white/10 text-white/60 transition-colors hover:bg-white/10 hover:text-white sm:h-7 sm:w-7"
            title="Restart replay"
            aria-label="Restart replay"
          >
            <RotateCcw className="h-3 w-3" />
          </button>
        </div>

        {/* Scrubber + Color-Coded Event Bands + Race-Control Markers + Clock */}
        <div className="flex min-w-[160px] flex-1 flex-col gap-0.5 sm:gap-1">
          <div className="flex items-center justify-between gap-2 text-[9px] font-bold uppercase tracking-wider">
            <span className="truncate text-blue-400">Session Replay</span>
            <div className="flex shrink-0 items-center gap-2 font-mono text-white/60 tabular-nums sm:gap-3">
              <button
                type="button"
                onClick={() => setShowFlagsOnBar((v) => !v)}
                className={cn(
                  "text-[8px] font-bold uppercase tracking-wider transition-colors",
                  showFlagsOnBar ? "text-amber-300" : "text-white/35 hover:text-white/60",
                )}
              >
                Flags {showFlagsOnBar ? "On" : "Off"}
              </button>
              <span className="text-[9px] sm:text-[10px]">
                {formatReplayClock(effectiveTimeMs)} / {formatReplayClock(raceDurationMs)}
              </span>
            </div>
          </div>

          <div className="relative flex h-5 items-center" onMouseLeave={() => setHoveredTip(null)}>
            {/* Base track + progress fill */}
            <div className="pointer-events-none absolute inset-x-0 h-2 overflow-hidden rounded-full bg-white/[0.10]">
              {/* Real trackStatus event bands */}
              {eventBands.map((band) => (
                <span
                  key={band.id}
                  className="pointer-events-auto absolute inset-y-0 z-10 cursor-pointer border-x"
                  style={{
                    left: `${band.leftPct}%`,
                    width: `${band.widthPct}%`,
                    backgroundColor: band.bg,
                    borderColor: band.border,
                  }}
                  title={`${band.label} (${band.timeRange})`}
                  onMouseEnter={() =>
                    setHoveredTip({
                      pct: band.leftPct + band.widthPct / 2,
                      title: band.label,
                      time: band.timeRange,
                      color: band.border,
                    })
                  }
                  onClick={() => {
                    setViewMode("replay");
                    seekToMs(band.tMs);
                  }}
                />
              ))}
              {/* Elapsed progress tint */}
              <span
                className="pointer-events-none absolute inset-y-0 left-0 bg-blue-500/45"
                style={{ width: `${Math.max(0, Math.min(100, progressPct))}%` }}
              />
            </div>

            {/* Key Race Control Markers */}
            {eventMarkers.map((mk) => (
              <span
                key={mk.id}
                className="pointer-events-auto absolute top-0.5 z-20 h-1.5 w-1.5 -translate-x-1/2 cursor-pointer rounded-full ring-1 ring-[#080d1a]"
                style={{ left: `${mk.pct}%`, backgroundColor: mk.color }}
                title={`${mk.label} (${mk.timeLabel})`}
                onMouseEnter={() =>
                  setHoveredTip({
                    pct: mk.pct,
                    title: mk.label,
                    time: mk.timeLabel,
                    color: mk.color,
                  })
                }
                onClick={() => {
                  setViewMode("replay");
                  seekToMs(mk.tMs);
                }}
              />
            ))}

            {/* Range scrubber input */}
            <input
              type="range"
              min={0}
              max={raceDurationMs}
              step={250}
              value={effectiveTimeMs}
              onChange={(e) => {
                setViewMode("replay");
                seekToMs(Number(e.target.value));
              }}
              aria-label="Replay timeline scrubber"
              className="relative z-10 h-2 w-full cursor-pointer appearance-none rounded-full bg-transparent accent-blue-500"
            />

            {/* Lightweight hover tooltip */}
            {hoveredTip && (
              <div
                className="pointer-events-none absolute bottom-6 z-40 max-w-[240px] -translate-x-1/2 rounded border border-white/15 bg-[#0a101d]/95 px-2 py-1 text-[10px] shadow-lg backdrop-blur"
                style={{ left: `${Math.max(10, Math.min(90, hoveredTip.pct))}%` }}
              >
                <div className="flex items-center gap-1.5 font-semibold text-white">
                  <span
                    className="h-1.5 w-1.5 shrink-0 rounded-full"
                    style={{ backgroundColor: hoveredTip.color }}
                  />
                  <span className="truncate">{hoveredTip.title}</span>
                </div>
                <div className="font-mono text-[9px] text-white/55 tabular-nums">
                  {hoveredTip.time}
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Speed selector pills (1x, 2x, 5x, 10x, 20x, 30x) */}
        <div className="flex shrink-0 items-center gap-0.5 rounded-md border border-white/10 bg-black/40 p-0.5 sm:gap-1">
          {SPEED_OPTIONS.map((spd) => (
            <button
              key={spd}
              type="button"
              onClick={() => setPlaybackSpeed(spd)}
              className={cn(
                "rounded px-1.5 py-0.5 font-mono text-[9px] font-bold transition-colors sm:text-[10px]",
                playbackSpeed === spd ? "bg-blue-600 text-white" : "text-white/50 hover:text-white",
              )}
            >
              {spd}x
            </button>
          ))}
        </div>

        {/* Compact Shared Radio Mute / Volume Boost Control */}
        <div className="hidden shrink-0 items-center gap-1.5 rounded-md border border-white/10 bg-black/40 px-2 py-1 sm:flex">
          <button
            type="button"
            onClick={() => setRadioMuted(!radioMuted)}
            className={cn(
              "transition-colors",
              radioMuted || radioVolume === 0
                ? "text-white/40 hover:text-white/75"
                : "text-sky-400 hover:text-sky-300",
            )}
            title={radioMuted ? "Unmute team radio" : "Mute team radio"}
            aria-label={radioMuted ? "Unmute team radio" : "Mute team radio"}
          >
            {radioMuted || radioVolume === 0 ? (
              <VolumeX className="h-3.5 w-3.5" />
            ) : (
              <Volume2 className="h-3.5 w-3.5" />
            )}
          </button>
          <input
            type="range"
            min={0}
            max={2}
            step={0.05}
            value={radioMuted ? 0 : radioVolume}
            onChange={(e) => setRadioVolume(Number(e.target.value))}
            aria-label="Team radio volume"
            className="h-1 w-14 cursor-pointer appearance-none rounded-full bg-white/15 accent-sky-400"
          />
          <span className="w-8 text-right font-mono text-[9px] text-white/55 tabular-nums">
            {radioMuted ? "0%" : `${Math.round(radioVolume * 100)}%`}
          </span>
        </div>

        {/* Mobile compact radio mute toggle (keeps 375px layout clean) */}
        <button
          type="button"
          onClick={() => setRadioMuted(!radioMuted)}
          className={cn(
            "grid h-7 w-7 shrink-0 place-items-center rounded-md border border-white/10 bg-black/40 transition-colors sm:hidden",
            radioMuted || radioVolume === 0 ? "text-white/40" : "text-sky-400",
          )}
          title={radioMuted ? "Unmute team radio" : "Mute team radio"}
          aria-label={radioMuted ? "Unmute team radio" : "Mute team radio"}
        >
          {radioMuted || radioVolume === 0 ? (
            <VolumeX className="h-3.5 w-3.5" />
          ) : (
            <Volume2 className="h-3.5 w-3.5" />
          )}
        </button>
      </div>
    </footer>
  );
}
