import { createFileRoute, Link } from "@tanstack/react-router";
import {
  Activity,
  ArrowDown,
  ArrowRight,
  ArrowUpRight,
  Flag,
  Gamepad2,
  Gauge,
  Map as MapIcon,
  Trophy,
  Wrench,
} from "lucide-react";
import { useEffect, useState } from "react";
import { PublicSiteLayout } from "@/components/layout/PublicSiteLayout";
import { getCarImage } from "@/lib/assets";

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "Grid Pulse — Beyond the Finish Line" },
      {
        name: "description",
        content:
          "Formula 1 analytics platform featuring ~7.58 Hz synchronized race replays, telemetry comparison, championship intelligence, circuit maps and FIA technical visualizations.",
      },
    ],
  }),
  component: PublicHomePage,
});

interface FeatureItem {
  id: string;
  eyebrow: string;
  title: string;
  description: string;
  metricLabel: string;
  metricValue: string;
  to: string;
  cta: string;
  icon: typeof Flag;
  accent: string;
  tracePoints: string;
}

const FEATURES: readonly FeatureItem[] = [
  {
    id: "replay",
    eyebrow: "01 / SYNCHRONIZED CLOCK",
    title: "Race Replay & Timing",
    description:
      "One canonical replay timestamp drives classification, gaps, intervals, tyre stints, pit stops, race control, weather, and live car positions together.",
    metricLabel: "Cached Rounds",
    metricValue: "23 / 23",
    to: "/live-timing",
    cta: "Open Live Timing",
    icon: Flag,
    accent: "#e10600",
    tracePoints: "0,72 45,68 80,44 120,52 165,24 210,30 250,62 295,28 340,18 390,42",
  },
  {
    id: "monitor",
    eyebrow: "02 / SINGLE-CAR FOCUS",
    title: "Driver Monitor",
    description:
      "Track speed, RPM, gear, throttle, brake, speed traps (ST, I1, I2), tyre stint context, and FIA power-unit usage aligned strictly to race time.",
    metricLabel: "Telemetry Rate",
    metricValue: "~7.58 Hz",
    to: "/driver-monitor",
    cta: "Open Driver Monitor",
    icon: Gauge,
    accent: "#00d7b6",
    tracePoints: "0,65 40,42 85,20 130,36 175,18 220,58 260,30 310,16 355,48 390,26",
  },
  {
    id: "telemetry",
    eyebrow: "03 / HEAD-TO-HEAD DATA",
    title: "Telemetry Comparison",
    description:
      "Compare any two drivers timestamp-for-timestamp across rolling traces, speed deltas, engine RPM, GPS speed trails, and stint status.",
    metricLabel: "Replay Archives",
    metricValue: "544 Files",
    to: "/telemetry",
    cta: "Open Telemetry",
    icon: Activity,
    accent: "#3671c6",
    tracePoints: "0,58 55,22 100,48 150,18 195,44 240,26 285,62 335,24 390,36",
  },
  {
    id: "circuits",
    eyebrow: "04 / GEOGRAPHIC INTELLIGENCE",
    title: "Interactive Circuit Maps",
    description:
      "Explore every 2026 Grand Prix venue on an interactive MapLibre globe with geographically anchored circuit outlines and weekend schedules.",
    metricLabel: "Season Venues",
    metricValue: "23 Circuits",
    to: "/schedule",
    cta: "Open Schedule",
    icon: MapIcon,
    accent: "#229971",
    tracePoints: "0,52 60,52 95,28 155,28 190,64 250,64 285,22 340,22 390,46",
  },
  {
    id: "standings",
    eyebrow: "05 / CHAMPIONSHIP & HISTORY",
    title: "Standings & Analytics",
    description:
      "Dive into driver and constructor evolution charts, teammate qualifying and race head-to-head splits, pit-stop analysis, and 1950–2025 historical context.",
    metricLabel: "Historical Span",
    metricValue: "1950–2026",
    to: "/driver-standings",
    cta: "Open Standings",
    icon: Trophy,
    accent: "#ff8000",
    tracePoints: "0,78 65,68 130,58 195,48 260,34 325,22 390,14",
  },
  {
    id: "technical",
    eyebrow: "06 / ENGINEERING BLUEPRINT",
    title: "FIA Technical & Upgrades",
    description:
      "Inspect an interactive F1 car diagram highlighting documented power-unit elements and technical upgrades sourced from official FIA reports.",
    metricLabel: "Tracked Upgrades",
    metricValue: "432 Unique",
    to: "/technical",
    cta: "Open Technical",
    icon: Wrench,
    accent: "#f5f7fa",
    tracePoints: "0,64 70,56 140,42 210,38 280,26 350,22 390,16",
  },
  {
    id: "game",
    eyebrow: "07 / REACTION CHALLENGE",
    title: "F1 Start-Light Game",
    description:
      "Test your launch reflexes against five sequential red lights with randomized hold, jump-start detection, local history, and Bottas’s 0.201s benchmark.",
    metricLabel: "Target Benchmark",
    metricValue: "0.201 s",
    to: "/game",
    cta: "Play Reaction Test",
    icon: Gamepad2,
    accent: "#e10600",
    tracePoints: "0,70 110,70 120,16 145,16 155,70 250,70 260,24 285,24 295,70 390,70",
  },
];

const PROJECT_STATS = [
  { value: "23", label: "2026 Grand Prix Rounds" },
  { value: "544", label: "Compressed Replay Caches" },
  { value: "15", label: "Analytics Dashboard Views" },
  { value: "432", label: "Documented FIA Upgrades" },
] as const;

function PublicHomePage() {
  const [activeId, setActiveId] = useState<string>(FEATURES[0].id);
  const [scrollY, setScrollY] = useState(0);
  const activeFeature = FEATURES.find((f) => f.id === activeId) ?? FEATURES[0];
  const heroCar = getCarImage("red-bull") ?? getCarImage("ferrari") ?? getCarImage("mercedes");

  useEffect(() => {
    const onScroll = () => setScrollY(window.scrollY);
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  const parallaxOffset = Math.min(scrollY * 0.14, 90);

  return (
    <PublicSiteLayout>
      {/* HERO */}
      <section className="relative flex min-h-screen items-center overflow-hidden bg-[#050608] pt-16">
        {/* Starting-grid / technical backdrop */}
        <div
          className="pointer-events-none absolute inset-0 opacity-40"
          style={{
            backgroundImage:
              "linear-gradient(to right, rgba(255,255,255,0.04) 1px, transparent 1px), linear-gradient(to bottom, rgba(255,255,255,0.03) 1px, transparent 1px)",
            backgroundSize: "72px 72px",
          }}
        />
        <div
          className="pointer-events-none absolute inset-0"
          style={{
            background:
              "radial-gradient(circle at 72% 48%, rgba(225,6,0,0.22) 0%, rgba(120,0,0,0.09) 34%, transparent 66%)",
          }}
        />

        {/* Hero car layer with subtle parallax */}
        {heroCar && (
          <img
            src={heroCar}
            alt="Formula 1 car profile"
            aria-hidden="true"
            className="pointer-events-none absolute -right-12 bottom-10 hidden w-[64%] max-w-[920px] select-none object-contain opacity-90 drop-shadow-[0_32px_60px_rgba(0,0,0,0.85)] lg:block"
            style={{
              transform: `translate3d(0, ${parallaxOffset}px, 0)`,
              maskImage: "linear-gradient(to left, rgba(0,0,0,1) 68%, rgba(0,0,0,0) 100%)",
              WebkitMaskImage: "linear-gradient(to left, rgba(0,0,0,1) 68%, rgba(0,0,0,0) 100%)",
            }}
          />
        )}

        {/* Racing kerb edge accent */}
        <div className="pointer-events-none absolute bottom-0 left-0 right-0 h-[3px] bg-gradient-to-r from-[#e10600] via-[#e10600]/60 to-transparent" />

        <div className="relative z-10 mx-auto w-full max-w-7xl px-5 py-20 sm:px-8">
          <div className="max-w-3xl">
            <div className="mb-6 inline-flex items-center gap-3 border-l-2 border-[#e10600] pl-3 font-mono text-[11px] font-semibold uppercase tracking-[0.2em] text-white/75">
              <span>Formula 1 Analytics Platform</span>
              <span className="h-1 w-1 rounded-full bg-[#e10600]" />
              <span>Season 2026</span>
            </div>

            <h1 className="font-['Barlow_Condensed',Inter,sans-serif] text-[clamp(3.6rem,9.5vw,8rem)] font-black uppercase leading-[0.88] tracking-[-0.02em] text-white">
              Beyond the
              <br />
              <span className="text-[#e10600]">Finish</span> Line.
            </h1>

            <p className="mt-7 max-w-xl text-base leading-relaxed text-white/70 sm:text-lg">
              Timestamp-synchronized race replays, high-frequency telemetry comparisons, FIA
              technical upgrade tracking, and historical championship intelligence — built for
              people who read every tenth.
            </p>

            <div className="mt-10 flex flex-wrap items-center gap-4">
              <Link
                to="/dashboard"
                className="group inline-flex items-center gap-2.5 bg-[#e10600] px-7 py-3.5 text-xs font-extrabold uppercase tracking-[0.16em] text-white transition-colors hover:bg-[#ff1b15]"
              >
                Launch Dashboard
                <ArrowUpRight className="h-4 w-4 transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5" />
              </Link>
              <a
                href="#features"
                className="inline-flex items-center gap-2 border border-white/20 bg-white/[0.03] px-6 py-3.5 text-xs font-bold uppercase tracking-[0.16em] text-white/85 transition-colors hover:border-white/50 hover:text-white"
              >
                Explore
                <ArrowDown className="h-3.5 w-3.5" />
              </a>
            </div>
          </div>

          {/* Verified platform metrics strip */}
          <div className="mt-20 grid grid-cols-2 gap-6 border-t border-white/[0.1] pt-8 sm:grid-cols-4">
            {PROJECT_STATS.map((stat) => (
              <div key={stat.label}>
                <div className="font-['Barlow_Condensed',Inter,sans-serif] text-4xl font-extrabold tracking-tight text-white sm:text-5xl">
                  {stat.value}
                </div>
                <div className="mt-1 font-mono text-[10px] uppercase tracking-[0.16em] text-white/45">
                  {stat.label}
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* INTERACTIVE FEATURE SHOWCASE */}
      <section
        id="features"
        className="relative border-t border-white/[0.08] bg-[#080a0e] py-24 sm:py-32"
      >
        <div className="mx-auto max-w-7xl px-5 sm:px-8">
          <div className="flex flex-col justify-between gap-6 border-b border-white/[0.08] pb-10 lg:flex-row lg:items-end">
            <div>
              <p className="font-mono text-[11px] font-semibold uppercase tracking-[0.2em] text-[#e10600]">
                Interactive Platform
              </p>
              <h2 className="mt-2 font-['Barlow_Condensed',Inter,sans-serif] text-5xl font-black uppercase leading-[0.92] tracking-tight text-white sm:text-6xl">
                Every Channel.
                <br />
                One Replay Clock.
              </h2>
            </div>
            <p className="max-w-md text-sm leading-relaxed text-white/60">
              Completed 2026 Grand Prix archives run from a single synchronized timestamp engine.
              Automated live-session ingestion is planned for v2.
            </p>
          </div>

          <div className="mt-12 grid gap-10 lg:grid-cols-[minmax(0,0.9fr)_minmax(0,1.1fr)] lg:items-start">
            {/* Feature selector list */}
            <div className="divide-y divide-white/[0.07] border-y border-white/[0.07]">
              {FEATURES.map((item) => {
                const Icon = item.icon;
                const active = item.id === activeId;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setActiveId(item.id)}
                    className={`group flex w-full items-center justify-between gap-4 py-5 text-left transition-colors ${
                      active ? "text-white" : "text-white/50 hover:text-white/85"
                    }`}
                  >
                    <div className="flex items-center gap-4">
                      <span
                        className="h-8 w-[3px] shrink-0 transition-colors"
                        style={{ backgroundColor: active ? item.accent : "transparent" }}
                      />
                      <Icon className="h-4 w-4 shrink-0" />
                      <div>
                        <div className="font-mono text-[9px] uppercase tracking-[0.18em] text-white/40">
                          {item.eyebrow}
                        </div>
                        <div className="font-['Barlow_Condensed',Inter,sans-serif] text-2xl font-bold uppercase tracking-wide">
                          {item.title}
                        </div>
                      </div>
                    </div>
                    <ArrowRight
                      className={`h-4 w-4 shrink-0 transition-transform ${
                        active ? "translate-x-0 text-[#e10600]" : "-translate-x-1 opacity-0 group-hover:translate-x-0 group-hover:opacity-60"
                      }`}
                    />
                  </button>
                );
              })}
            </div>

            {/* Active feature editorial preview */}
            <div className="border border-white/[0.1] bg-[#0b0e14] p-7 sm:p-10">
              <div className="flex items-center justify-between gap-4">
                <span className="font-mono text-[10px] font-semibold uppercase tracking-[0.2em] text-[#e10600]">
                  {activeFeature.eyebrow}
                </span>
                <span className="font-mono text-[10px] uppercase tracking-[0.16em] text-white/40">
                  {activeFeature.metricLabel}
                </span>
              </div>

              <div className="mt-4 flex flex-wrap items-baseline justify-between gap-4">
                <h3 className="font-['Barlow_Condensed',Inter,sans-serif] text-4xl font-black uppercase tracking-tight text-white sm:text-5xl">
                  {activeFeature.title}
                </h3>
                <span
                  className="font-mono text-2xl font-bold"
                  style={{ color: activeFeature.accent }}
                >
                  {activeFeature.metricValue}
                </span>
              </div>

              <p className="mt-5 max-w-xl text-sm leading-relaxed text-white/70 sm:text-base">
                {activeFeature.description}
              </p>

              {/* Lightweight animated SVG telemetry trace */}
              <div className="mt-8 border border-white/[0.06] bg-[#06080d] p-5">
                <div className="mb-3 flex items-center justify-between font-mono text-[10px] uppercase tracking-[0.16em] text-white/40">
                  <span>Signal Preview · {activeFeature.title}</span>
                  <span className="inline-flex items-center gap-1.5 text-white/65">
                    <span
                      className="h-1.5 w-1.5 rounded-full"
                      style={{ backgroundColor: activeFeature.accent }}
                    />
                    SYNCED
                  </span>
                </div>
                <svg viewBox="0 0 390 88" className="h-24 w-full" role="img" aria-label={activeFeature.title}>
                  <defs>
                    <linearGradient id={`grad-${activeFeature.id}`} x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor={activeFeature.accent} stopOpacity="0.28" />
                      <stop offset="100%" stopColor={activeFeature.accent} stopOpacity="0" />
                    </linearGradient>
                  </defs>
                  <line x1="0" y1="22" x2="390" y2="22" stroke="rgba(255,255,255,0.06)" strokeDasharray="3 5" />
                  <line x1="0" y1="44" x2="390" y2="44" stroke="rgba(255,255,255,0.06)" strokeDasharray="3 5" />
                  <line x1="0" y1="66" x2="390" y2="66" stroke="rgba(255,255,255,0.06)" strokeDasharray="3 5" />
                  <polygon
                    points={`${activeFeature.tracePoints} 390,88 0,88`}
                    fill={`url(#grad-${activeFeature.id})`}
                  />
                  <polyline
                    points={activeFeature.tracePoints}
                    fill="none"
                    stroke={activeFeature.accent}
                    strokeWidth="2.5"
                    strokeLinejoin="round"
                    strokeLinecap="round"
                  />
                </svg>
              </div>

              <div className="mt-8 flex flex-wrap items-center gap-4">
                <Link
                  to={activeFeature.to as "/dashboard"}
                  className="inline-flex items-center gap-2 bg-white px-5 py-2.5 text-xs font-extrabold uppercase tracking-[0.14em] text-[#06070a] transition-colors hover:bg-[#e10600] hover:text-white"
                >
                  {activeFeature.cta}
                  <ArrowUpRight className="h-3.5 w-3.5" />
                </Link>
                <Link
                  to="/about"
                  className="text-xs font-semibold uppercase tracking-[0.14em] text-white/55 transition-colors hover:text-white"
                >
                  How it’s built →
                </Link>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* EDITORIAL CALLOUT + FINAL CTA */}
      <section className="relative overflow-hidden border-t border-white/[0.08] bg-gradient-to-br from-[#2a0303] via-[#09090d] to-[#050608] py-24 sm:py-32">
        <div className="mx-auto flex max-w-7xl flex-col items-start justify-between gap-10 px-5 sm:px-8 lg:flex-row lg:items-end">
          <div className="max-w-2xl">
            <p className="font-mono text-[11px] font-semibold uppercase tracking-[0.2em] text-[#e10600]">
              Ready on the Grid
            </p>
            <h2 className="mt-3 font-['Barlow_Condensed',Inter,sans-serif] text-5xl font-black uppercase leading-[0.9] tracking-tight text-white sm:text-7xl">
              Step Inside
              <br />
              The Pit Wall.
            </h2>
            <p className="mt-5 max-w-lg text-sm leading-relaxed text-white/65 sm:text-base">
              Launch the complete 15-page Grid Pulse analytics dashboard to inspect every lap,
              stint, pit stop, and FIA technical submission from the 2026 season.
            </p>
          </div>
          <div className="flex flex-wrap gap-4">
            <Link
              to="/dashboard"
              className="inline-flex items-center gap-2.5 bg-[#e10600] px-8 py-4 text-xs font-extrabold uppercase tracking-[0.16em] text-white transition-colors hover:bg-[#ff1b15]"
            >
              Launch Dashboard
              <ArrowUpRight className="h-4 w-4" />
            </Link>
            <Link
              to="/about"
              className="inline-flex items-center gap-2 border border-white/25 px-7 py-4 text-xs font-bold uppercase tracking-[0.16em] text-white transition-colors hover:border-white"
            >
              About Grid Pulse
            </Link>
          </div>
        </div>
      </section>
    </PublicSiteLayout>
  );
}
