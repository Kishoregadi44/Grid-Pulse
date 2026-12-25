import { createFileRoute, Link } from "@tanstack/react-router";
import { ArrowRight } from "lucide-react";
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
          "Built for fans who love Formula 1 and the data behind every lap — the story, engineering, and vision of Grid Pulse.",
      },
    ],
  }),
  component: AboutPage,
});

const JOURNEY_STEPS = [
  {
    phase: "01",
    title: "The Spark",
    text: "Started as a personal desire to look beyond broadcast timing graphics and see how every overtake, undercut, and strategy call actually unfolded on track.",
  },
  {
    phase: "02",
    title: "Real Data Foundation",
    text: "Combined historical championship archives (1950–2025) with real 2026 telemetry, pit-stop durations, speed traps, and official FIA technical submissions.",
  },
  {
    phase: "03",
    title: "Synchronized Race Replay",
    text: "Built a single master replay clock so classification, gaps, tyre stints, telemetry traces, weather, and moving circuit positions stay locked together in time.",
  },
  {
    phase: "04",
    title: "Static-First Public Release",
    text: "Packaged all 23 completed 2026 rounds into fast, compressed replay archives served globally at the edge — making Grid Pulse open, accessible, and fast.",
  },
] as const;

function AboutPage() {
  const [scrollY, setScrollY] = useState(0);

  useEffect(() => {
    const onScroll = () => setScrollY(window.scrollY);
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  const portraitShift = Math.min(scrollY * 0.08, 48);

  return (
    <PublicSiteLayout variant="red">
      {/* HERO: DOMINANT RACING-RED BACKGROUND + STRICTLY BLACK & WHITE MAX VERSTAPPEN */}
      <section
        className="relative flex min-h-screen items-center overflow-hidden pt-16"
        style={{
          background:
            "radial-gradient(circle at 28% 42%, #e60000 0%, #c10000 42%, #7d0000 100%)",
        }}
      >
        {/* Strictly monochrome Max Verstappen portrait blended into the red backdrop via multiply */}
        <div
          className="pointer-events-none absolute inset-y-0 right-[-2%] w-[88%] sm:w-[68%] md:w-[56%] lg:w-[50%]"
          style={{
            transform: `translate3d(0, ${portraitShift}px, 0)`,
            maskImage:
              "linear-gradient(to left, rgba(0,0,0,1) 48%, rgba(0,0,0,0.65) 72%, rgba(0,0,0,0) 100%)",
            WebkitMaskImage:
              "linear-gradient(to left, rgba(0,0,0,1) 48%, rgba(0,0,0,0.65) 72%, rgba(0,0,0,0) 100%)",
          }}
        >
          <img
            src={maxHelmetPortrait}
            alt="Max Verstappen racing helmet monochrome portrait"
            className="h-full w-full object-cover object-[56%_20%] mix-blend-multiply opacity-70 sm:opacity-80"
            style={{
              filter: "grayscale(100%) contrast(1.22) brightness(0.95)",
              maskImage:
                "linear-gradient(to top, rgba(0,0,0,0) 0%, rgba(0,0,0,0.95) 22%, rgba(0,0,0,1) 92%, rgba(0,0,0,0.3) 100%)",
              WebkitMaskImage:
                "linear-gradient(to top, rgba(0,0,0,0) 0%, rgba(0,0,0,0.95) 22%, rgba(0,0,0,1) 92%, rgba(0,0,0,0.3) 100%)",
            }}
          />
        </div>

        {/* Left white editorial content — ZERO red-highlighted words */}
        <div className="relative z-10 mx-auto w-full max-w-7xl px-5 py-20 sm:px-8">
          <div className="max-w-xl">
            <h1 className="text-5xl font-extrabold tracking-tight text-white sm:text-6xl lg:text-7xl">
              About
            </h1>

            <div className="mt-8 space-y-5 text-[16px] leading-[1.7] text-white/95 sm:text-[17px]">
              <p>
                Grid Pulse is built out of a deep passion for Formula 1 and the data hidden behind
                every lap. What happens on television is only a fraction of the story — the rest
                lives inside telemetry traces, tyre life curves, pit-lane decisions, and tiny
                differences measured in thousandths of a second.
              </p>
              <p>
                The goal is simple: keep everything factual, unbiased, and faithful to the real
                numbers. No favorite driver, no favorite team — just clean motorsport analytics
                designed to help fans understand and enjoy racing more deeply.
              </p>
              <p>
                Join this journey where data meets passion, and every Grand Prix tells a richer
                story.
              </p>
            </div>

            <div className="mt-10 font-serif text-3xl italic tracking-wide text-white/95">
              Grid Pulse
            </div>

            <p className="mt-12 max-w-lg text-[11px] italic leading-relaxed text-white/75">
              Grid Pulse is an unofficial, independent project and is not associated in any way
              with Max Verstappen, Formula 1, or any racing team. F1, FORMULA ONE, FORMULA 1, FIA
              FORMULA ONE WORLD CHAMPIONSHIP, GRAND PRIX and related marks are trademarks of
              Formula One Licensing B.V.
            </p>
          </div>
        </div>
      </section>

      {/* SECTION 2: BEYOND THE BROADCAST (BLACK EDITORIAL BAND) */}
      <section className="bg-[#08090d] py-24 sm:py-32">
        <div className="mx-auto max-w-7xl px-5 sm:px-8">
          <div className="grid gap-14 lg:grid-cols-[0.9fr_1.1fr] lg:items-start">
            <div>
              <p className="text-xs font-semibold uppercase tracking-[0.2em] text-white/45">
                Understanding Racing
              </p>
              <h2 className="mt-3 text-4xl font-extrabold leading-[1.08] tracking-tight text-white sm:text-5xl">
                Beyond the broadcast graphic.
              </h2>
            </div>
            <div className="space-y-6 text-base leading-[1.75] text-white/70">
              <p>
                A single lap can swing because a driver braked five metres later into Turn 1, held
                full throttle through a sweeping corner, or pitted one lap earlier to catch fresh
                air. Broadcast graphics give you the headline; Grid Pulse lets you replay the
                moment and see why it happened.
              </p>
              <p>
                Every chart, stint bar, and replay marker is grounded in real measurements. When a
                sensor or timing feed does not provide a value, we leave it blank rather than
                inventing an estimate. Trust matters more than filling every box.
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* SECTION 3: PROJECT JOURNEY TIMELINE */}
      <section className="border-t border-white/[0.08] bg-[#0e0f14] py-24 sm:py-32">
        <div className="mx-auto max-w-7xl px-5 sm:px-8">
          <div className="max-w-2xl">
            <p className="text-xs font-semibold uppercase tracking-[0.2em] text-white/45">
              Development Journey
            </p>
            <h2 className="mt-3 text-4xl font-extrabold tracking-tight text-white sm:text-5xl">
              Built lap by lap.
            </h2>
          </div>

          <div className="mt-14 grid gap-10 md:grid-cols-2 lg:grid-cols-4">
            {JOURNEY_STEPS.map((step) => (
              <div key={step.phase} className="border-t-2 border-[#e10600] pt-5">
                <div className="font-mono text-xs font-bold tracking-[0.18em] text-white/45">
                  {step.phase}
                </div>
                <h3 className="mt-2 text-xl font-bold text-white">{step.title}</h3>
                <p className="mt-3 text-sm leading-relaxed text-white/65">{step.text}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* SECTION 4: ENGINEERING & FUTURE VISION */}
      <section className="border-t border-white/[0.08] bg-[#08090d] py-24 sm:py-32">
        <div className="mx-auto max-w-7xl px-5 sm:px-8">
          <div className="grid gap-16 lg:grid-cols-2">
            <div>
              <p className="text-xs font-semibold uppercase tracking-[0.2em] text-white/45">
                Data Accuracy & Craft
              </p>
              <h2 className="mt-3 text-3xl font-extrabold tracking-tight text-white sm:text-4xl">
                Synchronized timing, honestly presented.
              </h2>
              <p className="mt-5 text-base leading-[1.75] text-white/70">
                Behind the scenes, Grid Pulse synchronizes race classification, car positions,
                throttle and brake traces, speed traps, tyre stints, race control flags, and
                weather onto one continuous timeline — separating stationary pit-box stops from
                pit-lane transit so strategy comparisons stay accurate.
              </p>
            </div>
            <div>
              <p className="text-xs font-semibold uppercase tracking-[0.2em] text-white/45">
                Looking Ahead
              </p>
              <h2 className="mt-3 text-3xl font-extrabold tracking-tight text-white sm:text-4xl">
                Toward live automated race archives.
              </h2>
              <p className="mt-5 text-base leading-[1.75] text-white/70">
                The next chapter focuses on automatic race discovery, live session ingestion, and
                permanent archive generation right after the chequered flag — keeping the platform
                fast, open, and faithful to the sport.
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* SECTION 5: FINAL INVITATION */}
      <section
        className="py-24 sm:py-28"
        style={{
          background: "linear-gradient(135deg, #c80000 0%, #8a0000 60%, #4d0000 100%)",
        }}
      >
        <div className="mx-auto flex max-w-7xl flex-col items-start justify-between gap-8 px-5 sm:px-8 md:flex-row md:items-center">
          <div>
            <h2 className="text-4xl font-extrabold tracking-tight text-white sm:text-5xl">
              Explore the data yourself.
            </h2>
            <p className="mt-3 max-w-lg text-base text-white/85">
              Open the full Grid Pulse dashboard to replay races, compare telemetry, and study the
              entire 2026 season.
            </p>
          </div>
          <Link
            to="/dashboard"
            className="inline-flex items-center gap-2 rounded-full bg-white px-7 py-3.5 text-xs font-extrabold uppercase tracking-[0.14em] text-[#b80000] transition-transform hover:scale-[1.02]"
          >
            Open Dashboard
            <ArrowRight className="h-4 w-4" />
          </Link>
        </div>
      </section>
    </PublicSiteLayout>
  );
}
