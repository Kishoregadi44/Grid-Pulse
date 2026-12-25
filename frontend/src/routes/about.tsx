import { createFileRoute, Link } from "@tanstack/react-router";
import { ArrowUpRight } from "lucide-react";
import { useEffect, useState } from "react";
import { PublicSiteLayout } from "@/components/layout/PublicSiteLayout";
import maxHelmetPortrait from "@/assets/editorial/max-verstappen-helmet.jpg?url";

export const Route = createFileRoute("/about")({
  head: () => ({
    meta: [
      { title: "About — Grid Pulse" },
      {
        name: "description",
        content:
          "Built for the love of racing — the engineering, data architecture, and vision behind Grid Pulse.",
      },
    ],
  }),
  component: AboutPage,
});

function AboutPage() {
  const [scrollY, setScrollY] = useState(0);

  useEffect(() => {
    const onScroll = () => setScrollY(window.scrollY);
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  const portraitShift = Math.min(scrollY * 0.1, 64);

  return (
    <PublicSiteLayout>
      {/* HERO: Deep racing-red & black with Max Verstappen helmet portrait blended on right */}
      <section className="relative flex min-h-screen items-center overflow-hidden bg-[#1a0203] pt-16">
        {/* Deep racing-red & maroon radial background */}
        <div
          className="pointer-events-none absolute inset-0"
          style={{
            background:
              "radial-gradient(circle at 22% 45%, #7d0505 0%, #3a0305 42%, #070507 88%)",
          }}
        />

        {/* Exact attached Max Verstappen helmet portrait — seamless right-side blend, no card */}
        <div
          className="pointer-events-none absolute inset-y-0 right-0 w-full md:w-[62%] lg:w-[58%]"
          style={{ transform: `translate3d(0, ${portraitShift}px, 0)` }}
        >
          <img
            src={maxHelmetPortrait}
            alt="Max Verstappen racing helmet"
            className="h-full w-full object-cover object-[58%_22%] opacity-85 md:opacity-95"
            style={{
              maskImage:
                "linear-gradient(to left, rgba(0,0,0,0.95) 45%, rgba(0,0,0,0.45) 75%, rgba(0,0,0,0) 100%)",
              WebkitMaskImage:
                "linear-gradient(to left, rgba(0,0,0,0.95) 45%, rgba(0,0,0,0.45) 75%, rgba(0,0,0,0) 100%)",
            }}
          />
          {/* Controlled dark/red overlays so visor & lion graphics remain crisp and foreground text pops */}
          <div
            className="absolute inset-0"
            style={{
              background:
                "linear-gradient(to right, rgba(20,2,3,0.95) 0%, rgba(20,2,3,0.5) 38%, rgba(10,2,3,0.22) 100%)",
            }}
          />
          <div
            className="absolute inset-0"
            style={{
              background:
                "linear-gradient(to top, #050608 0%, rgba(5,6,8,0.35) 20%, transparent 55%)",
            }}
          />
        </div>

        {/* Left editorial typography */}
        <div className="relative z-10 mx-auto w-full max-w-7xl px-5 py-24 sm:px-8">
          <div className="max-w-2xl">
            <p className="mb-5 border-l-2 border-[#e10600] pl-3 font-mono text-[11px] font-semibold uppercase tracking-[0.22em] text-white/80">
              About Grid Pulse
            </p>
            <h1 className="font-['Barlow_Condensed',Inter,sans-serif] text-[clamp(3.6rem,8.5vw,7.5rem)] font-black uppercase leading-[0.87] tracking-[-0.02em] text-white drop-shadow-[0_6px_28px_rgba(0,0,0,0.7)]">
              Built for the
              <br />
              <span className="text-[#e10600]">Love</span> of
              <br />
              Racing.
            </h1>
            <p className="mt-7 max-w-lg text-base leading-relaxed text-white/80 sm:text-lg">
              Grid Pulse transforms raw timing feeds, telemetry samples, and technical submissions
              into a clear, synchronized motorsport experience.
            </p>
            <div className="mt-9 flex flex-wrap items-center gap-4">
              <Link
                to="/dashboard"
                className="inline-flex items-center gap-2 bg-[#e10600] px-7 py-3.5 text-xs font-extrabold uppercase tracking-[0.16em] text-white transition-colors hover:bg-[#ff1c16]"
              >
                Open Dashboard
                <ArrowUpRight className="h-4 w-4" />
              </Link>
              <a
                href="https://github.com/Kishoregadi44/Grid-Pulse"
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-2 border border-white/25 bg-black/30 px-6 py-3.5 text-xs font-bold uppercase tracking-[0.16em] text-white backdrop-blur-sm transition-colors hover:border-white"
              >
                View on GitHub
                <ArrowUpRight className="h-3.5 w-3.5" />
              </a>
            </div>
          </div>
        </div>
      </section>

      {/* EDITORIAL STORY: RED-TO-BLACK TRANSITION */}
      <section className="border-t border-white/[0.08] bg-gradient-to-b from-[#050608] via-[#090a0f] to-[#050608] py-24 sm:py-32">
        <div className="mx-auto max-w-7xl px-5 sm:px-8">
          <div className="grid gap-16 lg:grid-cols-2">
            <div>
              <p className="font-mono text-[11px] font-semibold uppercase tracking-[0.2em] text-[#e10600]">
                01 / Purpose
              </p>
              <h2 className="mt-3 font-['Barlow_Condensed',Inter,sans-serif] text-4xl font-black uppercase leading-[0.94] text-white sm:text-5xl">
                Understanding Every Tenth Beyond the Broadcast.
              </h2>
            </div>
            <div className="space-y-5 text-sm leading-relaxed text-white/70 sm:text-base">
              <p>
                Watching a Formula 1 race live shows the result of hundreds of decisions happening
                at 300 km/h. Grid Pulse was built to slow those moments down and connect them to
                real evidence: synchronized X/Y track positions, throttle and brake traces, speed
                traps, stint strategies, and official FIA technical updates.
              </p>
              <p>
                Every chart and timing view follows one strict rule: preserve real measurements,
                clearly distinguish derived metrics from feed values, and never fabricate missing
                telemetry.
              </p>
            </div>
          </div>

          <div className="my-20 h-px bg-white/[0.08]" />

          <div className="grid gap-16 lg:grid-cols-2">
            <div>
              <p className="font-mono text-[11px] font-semibold uppercase tracking-[0.2em] text-[#e10600]">
                02 / Engineering
              </p>
              <h2 className="mt-3 font-['Barlow_Condensed',Inter,sans-serif] text-4xl font-black uppercase leading-[0.94] text-white sm:text-5xl">
                Static-First Speed. Zero Compromised Resolution.
              </h2>
            </div>
            <div className="space-y-5 text-sm leading-relaxed text-white/70 sm:text-base">
              <p>
                Built with React, TypeScript, TanStack Start, Recharts, MapLibre GL, and Python
                ETL pipelines, Grid Pulse serves all 544 compressed replay archives (~7.58 Hz
                genuine sampling) directly from Cloudflare Workers Static Assets with client-side
                <code className="mx-1 rounded bg-white/[0.08] px-1.5 py-0.5 font-mono text-xs text-white">
                  DecompressionStream(&quot;gzip&quot;)
                </code>
                decoding and immutable edge caching.
              </p>
              <p>
                One canonical <code className="rounded bg-white/[0.08] px-1.5 py-0.5 font-mono text-xs text-white">replayTimeMs</code>{" "}
                clock keeps classification, telemetry, track markers, race control, weather, and
                pit stops aligned whether playing forward or seeking across a race distance.
              </p>
            </div>
          </div>

          <div className="my-20 h-px bg-white/[0.08]" />

          <div className="grid gap-16 lg:grid-cols-2">
            <div>
              <p className="font-mono text-[11px] font-semibold uppercase tracking-[0.2em] text-[#e10600]">
                03 / Next Horizon — v2
              </p>
              <h2 className="mt-3 font-['Barlow_Condensed',Inter,sans-serif] text-4xl font-black uppercase leading-[0.94] text-white sm:text-5xl">
                Toward Automated Live Archives.
              </h2>
            </div>
            <div className="space-y-5 text-sm leading-relaxed text-white/70 sm:text-base">
              <p>
                Grid Pulse v1.0 focuses on complete, verified 2026 replay archives paired with
                1950–2025 historical context. Planned v2 milestones include automated live-session
                discovery, continuous ingestion pipelines, persistent race archiving, and automatic
                replay cache compilation after every Grand Prix.
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* DATA SOURCES & DISCLAIMER */}
      <section className="border-t border-white/[0.08] bg-[#040507] py-20">
        <div className="mx-auto max-w-7xl px-5 sm:px-8">
          <div className="grid gap-12 lg:grid-cols-2">
            <div>
              <p className="font-mono text-[11px] font-semibold uppercase tracking-[0.2em] text-white/45">
                Data Sources & Acknowledgements
              </p>
              <ul className="mt-5 space-y-2.5 text-sm text-white/70">
                <li>• TracingInsights 2026 — Community telemetry & timing archive</li>
                <li>• OpenF1 — Public historical pit-stop and speed-trap data</li>
                <li>• FIA Documents — Official PU element & car presentation reports</li>
                <li>• flag-icons (MIT) & bacinger/f1-circuits GeoJSON</li>
              </ul>
            </div>
            <div>
              <p className="font-mono text-[11px] font-semibold uppercase tracking-[0.2em] text-white/45">
                Independent Fan Project Disclaimer
              </p>
              <p className="mt-5 text-sm leading-relaxed text-white/60">
                Grid Pulse is an independent, non-commercial, fan-developed project. It is not
                affiliated with, endorsed by, or sponsored by Max Verstappen, Red Bull Racing,
                Formula 1, the Formula One Group, the FIA, or any constructor or sponsor.
              </p>
              <p className="mt-4 font-mono text-[11px] uppercase tracking-[0.12em] text-white/40">
                Portrait shown editorially as supplied by the project owner.
              </p>
            </div>
          </div>
        </div>
      </section>
    </PublicSiteLayout>
  );
}
