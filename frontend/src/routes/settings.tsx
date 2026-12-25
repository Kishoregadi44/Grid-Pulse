import { createFileRoute } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import {
  Settings as SettingsIcon,
  Palette,
  Monitor,
  Ruler,
  Zap,
  LineChart,
  Brain,
  Check,
  RotateCcw,
  Database,
} from "lucide-react";
import {
  CartesianGrid,
  Line,
  LineChart as RechartsLineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import { Switch } from "@/components/ui/switch";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { useAppState, type ThemeMode, type UnitSystem } from "@/lib/app-state";
import {
  getAllDriver2026Analytics,
  getModelCalibrationMeta,
  getSeason2026Data,
  getTeam,
  type DriverCode,
} from "@/lib/data";
import { getTeamLogo } from "@/lib/assets";

export const Route = createFileRoute("/settings")({
  head: () => ({
    meta: [
      { title: "Settings — Grid Pulse" },
      {
        name: "description",
        content:
          "Display, units, animation, chart preferences, and 1950–2025 prediction engine status.",
      },
    ],
  }),
  component: SettingsPage,
});

type SettingsCategory = "appearance" | "theme" | "units" | "animation" | "charts" | "prediction";

const CATEGORIES: ReadonlyArray<{
  id: SettingsCategory;
  label: string;
  icon: typeof Palette;
}> = [
  { id: "appearance", label: "Appearance", icon: Palette },
  { id: "theme", label: "Theme", icon: Monitor },
  { id: "units", label: "Units", icon: Ruler },
  { id: "animation", label: "Animation", icon: Zap },
  { id: "charts", label: "Charts", icon: LineChart },
  { id: "prediction", label: "Prediction Engine", icon: Brain },
];

function SettingsPage() {
  const [activeCategory, setActiveCategory] = useState<SettingsCategory>("appearance");
  const [savedNotice, setSavedNotice] = useState(false);
  const modelMeta = getModelCalibrationMeta();
  const drivers2026 = getAllDriver2026Analytics();
  const season = getSeason2026Data();

  const {
    theme,
    setTheme,
    units,
    setUnits,
    highContrast,
    setHighContrast,
    animationsEnabled,
    setAnimationsEnabled,
    chartGrid,
    setChartGrid,
    selectedDriver,
    setSelectedDriver,
    compareDriver,
    setCompareDriver,
    updateState,
    resetState,
  } = useAppState();

  // Strictly enforce A !== B for default comparison drivers
  const safeCompareDriver = useMemo<DriverCode>(() => {
    if (compareDriver !== selectedDriver) return compareDriver;
    const fallback = drivers2026.find((d) => d.code !== selectedDriver)?.code;
    return (fallback ?? (selectedDriver === "VER" ? "NOR" : "VER")) as DriverCode;
  }, [compareDriver, selectedDriver, drivers2026]);

  const handlePrimaryDriverChange = (next: DriverCode) => {
    if (next === safeCompareDriver) {
      setCompareDriver(selectedDriver);
    }
    setSelectedDriver(next);
  };

  const handleCompareDriverChange = (next: DriverCode) => {
    if (next === selectedDriver) {
      setSelectedDriver(safeCompareDriver);
    }
    setCompareDriver(next);
  };

  const primaryAnalytics = drivers2026.find((d) => d.code === selectedDriver) ?? drivers2026[0];
  const compareAnalytics =
    drivers2026.find((d) => d.code === safeCompareDriver) ??
    drivers2026.find((d) => d.code !== primaryAnalytics?.code) ??
    drivers2026[1];

  const previewChartData = useMemo(() => {
    if (!primaryAnalytics || !compareAnalytics) return [];
    return season.rounds.map((r, idx) => ({
      round: `R${r.round}`,
      primaryPts: primaryAnalytics.pointsByRound[idx] ?? 0,
      comparePts: compareAnalytics.pointsByRound[idx] ?? 0,
    }));
  }, [season.rounds, primaryAnalytics, compareAnalytics]);

  const handleSave = () => {
    updateState({});
    setSavedNotice(true);
    toast.success("Preferences saved", {
      description: "Saved to local browser storage.",
    });
    window.setTimeout(() => setSavedNotice(false), 2500);
  };

  const handleReset = () => {
    resetState();
    setSavedNotice(false);
    toast.info("Defaults restored", {
      description: "Preferences reset to default values.",
    });
  };

  return (
    <div className="mx-auto flex h-full w-full max-w-[1400px] flex-col p-4 sm:p-6 lg:p-8">
      <div className="mb-6">
        <h1 className="flex items-center gap-2.5 text-2xl font-bold tracking-tight">
          <SettingsIcon className="h-6 w-6 text-[#e10600]" />
          Platform Settings
        </h1>
        <p className="mt-1 text-sm text-white/55">
          Display, measurement units, telemetry playback, chart defaults, and prediction model
          calibration.
        </p>
      </div>

      <div className="flex min-h-0 flex-1 flex-col gap-6 md:flex-row">
        {/* Settings Sidebar */}
        <div className="flex w-full shrink-0 flex-col gap-4 md:w-60">
          <div>
            <h3 className="mb-2 px-3 text-[10px] font-semibold uppercase tracking-[0.08em] text-white/40">
              Preferences
            </h3>
            <nav className="flex flex-row flex-wrap gap-1 md:flex-col md:gap-0.5">
              {CATEGORIES.map((cat) => {
                const isActive = activeCategory === cat.id;
                return (
                  <button
                    key={cat.id}
                    type="button"
                    onClick={() => setActiveCategory(cat.id)}
                    className={cn(
                      "flex items-center gap-2.5 rounded-r-md border-l-2 px-3 py-2 text-left text-sm font-medium transition-[color,background-color,border-color]",
                      isActive
                        ? "border-[#e10600] bg-white/[0.05] text-white"
                        : "border-transparent text-white/60 hover:bg-white/[0.03] hover:text-white",
                    )}
                  >
                    <cat.icon className={cn("h-4 w-4", isActive && "text-[#e10600]")} />
                    {cat.label}
                  </button>
                );
              })}
            </nav>
          </div>
        </div>

        {/* Settings Content Area */}
        <div className="flex-1 rounded-lg border border-white/[0.08] bg-[#0a101d] p-5 sm:p-6">
          <div className="max-w-2xl">
            <h2 className="mb-5 text-lg font-semibold capitalize">
              {activeCategory === "prediction"
                ? "Prediction Model Engine (1950–2025 Trained)"
                : `${activeCategory} Configuration`}
            </h2>

            <div className="space-y-5">
              {activeCategory === "appearance" && (
                <div className="space-y-3">
                  <ToggleRow
                    id="high-contrast"
                    title="High Contrast Mode"
                    description="Increase hairline border contrast and muted label legibility across every screen."
                    checked={highContrast}
                    onCheckedChange={setHighContrast}
                  />
                </div>
              )}

              {activeCategory === "theme" && (
                <div className="rounded-lg border border-white/[0.06] bg-[#070d19] p-4">
                  <div className="mb-3">
                    <div className="text-sm font-medium">Interface Theme</div>
                    <div className="mt-0.5 text-xs text-white/50">
                      Switches <code className="mono text-white/70">.dark</code> /{" "}
                      <code className="mono text-white/70">.light</code> and{" "}
                      <code className="mono text-white/70">data-theme</code> on the root document.
                    </div>
                  </div>
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    {(
                      [
                        {
                          id: "dark" as ThemeMode,
                          name: "Pit Wall Dark",
                          desc: "Low-glare navy/slate surface tuned for telemetry density.",
                          swatch: "bg-[#060a14] border-white/20",
                        },
                        {
                          id: "light" as ThemeMode,
                          name: "Daylight Telemetry",
                          desc: "High-key slate surface for bright viewing conditions.",
                          swatch: "bg-[#f4f6f9] border-slate-400",
                        },
                      ] as const
                    ).map((opt) => {
                      const active = theme === opt.id;
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => setTheme(opt.id)}
                          className={cn(
                            "flex items-start gap-3 rounded-lg border p-3.5 text-left transition-[color,background-color,border-color]",
                            active
                              ? "border-[#e10600] bg-[#e10600]/10"
                              : "border-white/[0.08] bg-[#0a101d] hover:border-white/20",
                          )}
                        >
                          <span
                            className={cn("mt-0.5 h-7 w-7 shrink-0 rounded border", opt.swatch)}
                          />
                          <div>
                            <div className="flex items-center gap-2 text-sm font-semibold">
                              {opt.name}
                              {active && (
                                <span className="mono rounded bg-[#e10600] px-1.5 py-0.5 text-[9px] font-bold uppercase text-white">
                                  Active
                                </span>
                              )}
                            </div>
                            <div className="mt-0.5 text-xs text-white/55">{opt.desc}</div>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {activeCategory === "units" && (
                <div className="rounded-lg border border-white/[0.06] bg-[#070d19] p-4">
                  <div className="mb-3">
                    <div className="text-sm font-medium">Telemetry Measurement Units</div>
                    <div className="mt-0.5 text-xs text-white/50">
                      Applies to speed, temperature, and circuit distance readouts.
                    </div>
                  </div>
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    {(
                      [
                        {
                          id: "metric" as UnitSystem,
                          name: "Metric (FIA Standard)",
                          badge: "km/h · °C · km",
                          preview: "322 km/h · 34°C",
                        },
                        {
                          id: "imperial" as UnitSystem,
                          name: "Imperial",
                          badge: "mph · °F · mi",
                          preview: "200 mph · 93°F",
                        },
                      ] as const
                    ).map((opt) => {
                      const active = units === opt.id;
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => setUnits(opt.id)}
                          className={cn(
                            "rounded-lg border p-3.5 text-left transition-[color,background-color,border-color]",
                            active
                              ? "border-[#e10600] bg-[#e10600]/10"
                              : "border-white/[0.08] bg-[#0a101d] hover:border-white/20",
                          )}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-sm font-semibold">{opt.name}</span>
                            <span className="mono text-[10px] text-[#00d5ff]">{opt.badge}</span>
                          </div>
                          <div className="mono mt-1.5 text-xs text-white/55">{opt.preview}</div>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {activeCategory === "animation" && (
                <div className="space-y-3">
                  <ToggleRow
                    id="animations-enabled"
                    title="UI & Chart Animations"
                    description="Enable cockpit gauge transitions, map flyTo, and animated chart series."
                    checked={animationsEnabled}
                    onCheckedChange={setAnimationsEnabled}
                  />
                </div>
              )}

              {activeCategory === "charts" && (
                <div className="space-y-4">
                  <ToggleRow
                    id="chart-grid"
                    title="Chart Reference Gridlines"
                    description="Render reference gridlines on telemetry, standings, and stats charts."
                    checked={chartGrid}
                    onCheckedChange={setChartGrid}
                  />

                  <div className="grid grid-cols-1 gap-4 rounded-lg border border-white/[0.06] bg-[#070d19] p-4 sm:grid-cols-2">
                    <div>
                      <label className="mb-1.5 block text-xs font-medium text-white/75">
                        Default Primary Driver (A)
                      </label>
                      <Select
                        value={selectedDriver}
                        onValueChange={(v) => handlePrimaryDriverChange(v as DriverCode)}
                      >
                        <SelectTrigger className="border-white/[0.08] bg-[#0a101d] text-xs">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent className="border-white/[0.08] bg-[#0a101d] text-white">
                          {drivers2026.map((d) => (
                            <SelectItem
                              key={d.code}
                              value={d.code}
                              disabled={d.code === safeCompareDriver}
                            >
                              {d.code} — {d.fullName} ({getTeam(d.teamId).shortName})
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>

                    <div>
                      <label className="mb-1.5 block text-xs font-medium text-white/75">
                        Default Comparison Driver (B)
                      </label>
                      <Select
                        value={safeCompareDriver}
                        onValueChange={(v) => handleCompareDriverChange(v as DriverCode)}
                      >
                        <SelectTrigger className="border-white/[0.08] bg-[#0a101d] text-xs">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent className="border-white/[0.08] bg-[#0a101d] text-white">
                          {drivers2026.map((d) => (
                            <SelectItem
                              key={d.code}
                              value={d.code}
                              disabled={d.code === selectedDriver}
                            >
                              {d.code} — {d.fullName} ({getTeam(d.teamId).shortName})
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>
                  </div>

                  {/* Live Chart Preview verifying A !== B, chartGrid, and animationsEnabled */}
                  {primaryAnalytics && compareAnalytics && (
                    <div className="rounded-lg border border-white/[0.06] bg-[#070d19] p-4">
                      <div className="mb-3 flex flex-wrap items-center justify-between gap-2 text-xs">
                        <span className="font-semibold uppercase tracking-[0.06em] text-white/70">
                          Chart Preview · 2026 Points Progression
                        </span>
                        <div className="flex items-center gap-3">
                          <span className="inline-flex items-center gap-1.5 font-mono text-[11px]">
                            {getTeamLogo(primaryAnalytics.teamId) && (
                              <img
                                src={getTeamLogo(primaryAnalytics.teamId)}
                                alt={getTeam(primaryAnalytics.teamId).shortName}
                                className="h-3.5 w-3.5 object-contain"
                              />
                            )}
                            <span style={{ color: getTeam(primaryAnalytics.teamId).color }}>
                              {primaryAnalytics.code}
                            </span>
                          </span>
                          <span className="text-white/40">vs</span>
                          <span className="inline-flex items-center gap-1.5 font-mono text-[11px]">
                            {getTeamLogo(compareAnalytics.teamId) && (
                              <img
                                src={getTeamLogo(compareAnalytics.teamId)}
                                alt={getTeam(compareAnalytics.teamId).shortName}
                                className="h-3.5 w-3.5 object-contain"
                              />
                            )}
                            <span style={{ color: getTeam(compareAnalytics.teamId).color }}>
                              {compareAnalytics.code}
                            </span>
                          </span>
                        </div>
                      </div>
                      <div className="h-44 w-full">
                        <ResponsiveContainer width="100%" height="100%">
                          <RechartsLineChart data={previewChartData}>
                            {chartGrid && (
                              <CartesianGrid
                                strokeDasharray="3 3"
                                stroke="rgba(255,255,255,0.08)"
                              />
                            )}
                            <XAxis
                              dataKey="round"
                              tick={{ fill: "#94a3b8", fontSize: 10 }}
                              stroke="rgba(255,255,255,0.12)"
                            />
                            <YAxis
                              tick={{ fill: "#94a3b8", fontSize: 10 }}
                              stroke="rgba(255,255,255,0.12)"
                              width={34}
                            />
                            <Tooltip
                              contentStyle={{
                                backgroundColor: "#0a101d",
                                borderColor: "rgba(255,255,255,0.12)",
                                borderRadius: 6,
                                fontSize: 11,
                              }}
                              labelStyle={{ color: "#e2e8f0" }}
                            />
                            <Line
                              type="monotone"
                              dataKey="primaryPts"
                              name={primaryAnalytics.code}
                              stroke={getTeam(primaryAnalytics.teamId).color}
                              strokeWidth={2}
                              dot={false}
                              isAnimationActive={animationsEnabled}
                            />
                            <Line
                              type="monotone"
                              dataKey="comparePts"
                              name={compareAnalytics.code}
                              stroke={getTeam(compareAnalytics.teamId).color}
                              strokeWidth={2}
                              strokeDasharray={
                                primaryAnalytics.teamId === compareAnalytics.teamId
                                  ? "4 3"
                                  : undefined
                              }
                              dot={false}
                              isAnimationActive={animationsEnabled}
                            />
                          </RechartsLineChart>
                        </ResponsiveContainer>
                      </div>
                    </div>
                  )}
                </div>
              )}

              {activeCategory === "prediction" && (
                <div className="rounded-lg border border-white/[0.08] bg-[#070d19] p-4">
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-center gap-2.5">
                      <Database className="h-4 w-4 text-[#00d5ff]" />
                      <div>
                        <div className="text-sm font-semibold text-white">
                          Model Calibration ({modelMeta.modelVersion})
                        </div>
                        <div className="mono mt-0.5 text-xs text-white/55">
                          {modelMeta.trainingYears} ·{" "}
                          {modelMeta.trainingRacesCount.toLocaleString()} races ·{" "}
                          {modelMeta.trainingResultsCount.toLocaleString()} results ·{" "}
                          {modelMeta.pitEfficiencyRowsUsed.toLocaleString()} pit rows
                        </div>
                      </div>
                    </div>
                    <span className="mono rounded border border-[#22c55e]/30 bg-[#22c55e]/10 px-2 py-0.5 text-[10px] font-semibold uppercase text-[#22c55e]">
                      ACTIVE
                    </span>
                  </div>

                  <p className="mt-3 text-xs leading-relaxed text-white/60">
                    Displayed classifications, standings, schedules, and car telemetry are 2026
                    season records only. Historical 1950–2025 Ergast and pit-stop records calibrate
                    the win, overtake, pit-window, and safety-car models.
                  </p>

                  <div className="mt-4 grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                    <div className="rounded border border-white/[0.06] bg-[#0a101d] p-3">
                      <div className="text-[11px] font-semibold uppercase tracking-[0.06em] text-white/75">
                        Win & Podium Probability
                      </div>
                      <div className="mt-1 text-xs text-white/50">
                        Grid-to-finish circuit priors combined with 2026 reliability and form.
                      </div>
                    </div>
                    <div className="rounded border border-white/[0.06] bg-[#0a101d] p-3">
                      <div className="text-[11px] font-semibold uppercase tracking-[0.06em] text-white/75">
                        Overtake & Safety Car Risk
                      </div>
                      <div className="mt-1 text-xs text-white/50">
                        Historical caution/DNF rates, overtaking index, DRS, and tyre age delta.
                      </div>
                    </div>
                    <div className="rounded border border-white/[0.06] bg-[#0a101d] p-3">
                      <div className="text-[11px] font-semibold uppercase tracking-[0.06em] text-white/75">
                        Pit Window & Tyre Efficiency
                      </div>
                      <div className="mt-1 text-xs text-white/50">
                        Calibrated on historical pit durations and stint degradation curves.
                      </div>
                    </div>
                    <div className="rounded border border-white/[0.06] bg-[#0a101d] p-3">
                      <div className="text-[11px] font-semibold uppercase tracking-[0.06em] text-white/75">
                        Expected Season Finish
                      </div>
                      <div className="mt-1 text-xs text-white/50">
                        Projects 2026 points totals against historical championship curves.
                      </div>
                    </div>
                  </div>
                </div>
              )}

              <div className="flex flex-wrap items-center gap-3 border-t border-white/[0.08] pt-5">
                <button
                  type="button"
                  onClick={handleSave}
                  className="inline-flex items-center gap-2 rounded-md bg-[#e10600] px-5 py-2 text-xs font-semibold uppercase tracking-wider text-white transition-colors hover:bg-[#c80500]"
                >
                  {savedNotice ? <Check className="h-3.5 w-3.5" /> : null}
                  {savedNotice ? "Preferences Saved" : "Save Changes"}
                </button>

                <button
                  type="button"
                  onClick={handleReset}
                  className="inline-flex items-center gap-1.5 rounded-md border border-white/[0.10] bg-white/[0.03] px-4 py-2 text-xs font-medium text-white/75 transition-colors hover:bg-white/[0.07] hover:text-white"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  Reset Defaults
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

function ToggleRow({
  id,
  title,
  description,
  checked,
  onCheckedChange,
}: {
  id: string;
  title: string;
  description: string;
  checked: boolean;
  onCheckedChange: (checked: boolean) => void;
}) {
  return (
    <div className="flex items-center justify-between gap-4 rounded-lg border border-white/[0.06] bg-[#070d19] p-4">
      <label htmlFor={id} className="cursor-pointer">
        <div className="text-sm font-medium">{title}</div>
        <div className="mt-0.5 text-xs text-white/50">{description}</div>
      </label>
      <Switch id={id} checked={checked} onCheckedChange={onCheckedChange} />
    </div>
  );
}
