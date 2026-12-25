import { createFileRoute, Link } from "@tanstack/react-router";
import { ArrowRight } from "lucide-react";
import { useEffect, useState } from "react";
import { PublicSiteLayout } from "@/components/layout/PublicSiteLayout";
import type { NewsArticle } from "./posts";

const heroModules = import.meta.glob("../assets/hero/*.{png,jpg,jpeg,webp}", {
  eager: true,
  query: "?url",
  import: "default",
}) as Record<string, string>;

const HERO_IMAGES = Object.keys(heroModules)
  .sort()
  .map((k) => heroModules[k]);

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "Grid Pulse — Formula 1. Beyond the Lap." },
      {
        name: "description",
        content:
          "Explore the world of Formula 1 through race timing, synchronized replays, telemetry and motorsport analytics. All in one platform.",
      },
    ],
  }),
  component: PublicHomePage,
});

const FEATURES = [
  { title: "Race Replay & Timing", desc: "Replay completed Grands Prix with synchronized timing, gaps, tyres, flags and moving track maps.", to: "/live-timing" },
  { title: "Driver Monitor", desc: "Follow speed, RPM, gear, throttle, brake, speed traps and power-unit usage aligned to race time.", to: "/driver-monitor" },
  { title: "Telemetry Comparison", desc: "Compare two drivers side by side across rolling traces, speed deltas and sector splits.", to: "/telemetry" },
  { title: "Circuit Schedule", desc: "Explore every circuit on an interactive globe with geographic track outlines.", to: "/schedule" },
  { title: "Standings & Head-to-Head", desc: "Track championship evolution, teammate battles, driver stats and constructor results.", to: "/driver-standings" },
  { title: "Technical & Strategy", desc: "Analyze pit stops, tyre stints, FIA technical upgrades and reaction-time reflexes.", to: "/technical" },
] as const;

function formatDate(iso: string): string {
  try {
    return new Date(iso).toLocaleDateString("en-GB", {
      day: "2-digit",
      month: "long",
      year: "numeric",
    });
  } catch {
    return iso.slice(0, 10);
  }
}

function PublicHomePage() {
  const [slideIndex, setSlideIndex] = useState(0);
  const [articles, setArticles] = useState<NewsArticle[]>([]);

  // Randomize initial hero photograph on each visit & rotate every 8 seconds
  useEffect(() => {
    if (HERO_IMAGES.length === 0) return;
    setSlideIndex(Math.floor(Math.random() * HERO_IMAGES.length));

    const reduced = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    if (reduced || HERO_IMAGES.length < 2) return;

    const timer = window.setInterval(() => {
      setSlideIndex((prev) => (prev + 1) % HERO_IMAGES.length);
    }, 8000);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    fetch("/api/news")
      .then((r) => (r.ok ? r.json() : fetch("/static-api/news.json").then((s) => (s.ok ? s.json() : { articles: [] }))))
      .then((d: { articles?: NewsArticle[] }) => setArticles((d.articles ?? []).slice(0, 6)))
      .catch(() => setArticles([]));
  }, []);

  return (
    <PublicSiteLayout>
      {/* 1. FULL-SCREEN CINEMATIC PHOTOGRAPHIC HERO (10 rotating photos, 8s crossfade) */}
      <section className="relative flex min-h-screen items-center overflow-hidden bg-[#0c0d11] pt-[68px]">
        <div className="pointer-events-none absolute inset-0 overflow-hidden">
          {HERO_IMAGES.map((src, idx) => {
            const active = idx === slideIndex;
            return (
              <img
                key={src}
                src={src}
                alt=""
                loading={idx === 0 || active ? "eager" : "lazy"}
                className={`absolute inset-0 h-full w-full object-cover object-center transition-opacity duration-[1600ms] ease-in-out ${
                  active ? "opacity-100 motion-safe:scale-105" : "opacity-0 scale-100"
                }`}
                style={{
                  transitionProperty: "opacity, transform",
                  transitionDuration: active ? "1600ms, 9000ms" : "1600ms, 0ms",
                }}
              />
            );
          })}
          {/* Consistent dark cinematic gradient overlays for crisp white text readability */}
          <div
            className="absolute inset-0"
            style={{
              background:
                "linear-gradient(to right, rgba(10,11,15,0.88) 0%, rgba(10,11,15,0.62) 48%, rgba(10,11,15,0.34) 100%)",
            }}
          />
          <div
            className="absolute inset-0"
            style={{
              background:
                "linear-gradient(to top, rgba(17,18,22,1) 0%, rgba(17,18,22,0.12) 28%, rgba(120,8,8,0.22) 100%)",
            }}
          />
        </div>

        {/* Stationary Hero Typography */}
        <div className="relative z-10 mx-auto w-full max-w-[1380px] px-6 py-24 sm:px-10">
          <div className="max-w-[580px]">
            <h1 className="text-[44px] font-bold leading-[1.08] tracking-tight text-white sm:text-[58px] lg:text-[64px]">
              Formula 1.
              <br />
              Beyond the Lap.
            </h1>
            <p className="mt-5 max-w-[500px] text-[16px] leading-[1.6] text-white/85 sm:text-[18px]">
              Explore the world of Formula 1 through race timing, synchronized replays, telemetry
              and motorsport analytics. All in one platform.
            </p>
            <div className="mt-8 flex flex-wrap items-center gap-3.5">
              <Link
                to="/dashboard"
                className="inline-flex items-center gap-2 rounded-full bg-[#e10600] px-7 py-3 text-[12px] font-bold uppercase tracking-[0.08em] text-white transition-colors hover:bg-[#ff1b15]"
              >
                LAUNCH DASHBOARD
                <ArrowRight className="h-3.5 w-3.5" />
              </Link>
              <a
                href="#features"
                className="inline-flex items-center rounded-full border border-white/55 px-7 py-3 text-[12px] font-bold uppercase tracking-[0.08em] text-white transition-colors hover:border-white hover:bg-white/10"
              >
                EXPLORE FEATURES
              </a>
            </div>
          </div>
        </div>
      </section>

      {/* 2. CONCISE FEATURE OVERVIEW */}
      <section id="features" className="border-t border-white/[0.06] bg-[#111216] py-20 sm:py-24">
        <div className="mx-auto max-w-[1380px] px-6 sm:px-10">
          <h2 className="text-3xl font-bold tracking-tight text-white sm:text-4xl">
            Features
          </h2>
          <div className="mt-10 grid gap-x-8 gap-y-8 sm:grid-cols-2 lg:grid-cols-3">
            {FEATURES.map((f) => (
              <Link
                key={f.to}
                to={f.to as "/dashboard"}
                className="group border-t border-white/[0.1] pt-5 transition-colors hover:border-[#e10600]"
              >
                <div className="flex items-center justify-between">
                  <h3 className="text-lg font-bold text-white transition-colors group-hover:text-[#e10600]">
                    {f.title}
                  </h3>
                  <ArrowRight className="h-4 w-4 text-white/30 transition-transform group-hover:translate-x-1 group-hover:text-[#e10600]" />
                </div>
                <p className="mt-2.5 text-sm leading-relaxed text-white/60">{f.desc}</p>
              </Link>
            ))}
          </div>
        </div>
      </section>

      {/* 3. LATEST POSTS (6 real articles, 3-column desktop grid) */}
      <section className="border-t border-white/[0.06] bg-[#111216] pb-24 pt-6 sm:pb-28">
        <div className="mx-auto max-w-[1380px] px-6 sm:px-10">
          <div className="flex items-center gap-4">
            <h2 className="text-3xl font-bold tracking-tight text-white">Latest Posts</h2>
            <Link
              to="/posts"
              className="rounded-full border border-white/20 px-3.5 py-1 text-xs font-medium text-white/80 transition-colors hover:border-white hover:text-white"
            >
              All →
            </Link>
          </div>

          {articles.length === 0 ? (
            <p className="mt-8 text-sm text-white/50">
              Latest motorsport news will appear here shortly.
            </p>
          ) : (
            <div className="mt-8 grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
              {articles.map((article) => (
                <a
                  key={article.url}
                  href={article.url}
                  target="_blank"
                  rel="noreferrer"
                  className="group overflow-hidden rounded-xl border border-white/[0.07] bg-[#161820] transition-colors hover:border-white/20"
                >
                  <div className="aspect-video w-full overflow-hidden bg-[#0c0e13]">
                    {article.image ? (
                      <img
                        src={article.image}
                        alt={article.title}
                        loading="lazy"
                        className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-105"
                      />
                    ) : (
                      <div className="grid h-full w-full place-items-center font-mono text-xs uppercase tracking-[0.18em] text-white/25">
                        {article.publisher}
                      </div>
                    )}
                  </div>
                  <div className="p-5">
                    <h3 className="line-clamp-2 text-[17px] font-bold leading-snug text-white transition-colors group-hover:text-[#e10600]">
                      {article.title}
                    </h3>
                    <div className="mt-3 flex items-center justify-between text-xs">
                      <span className="font-medium text-[#e10600]">{article.publisher}</span>
                      <span className="text-white/45">{formatDate(article.publishedAt)}</span>
                    </div>
                  </div>
                </a>
              ))}
            </div>
          )}
        </div>
      </section>
    </PublicSiteLayout>
  );
}
