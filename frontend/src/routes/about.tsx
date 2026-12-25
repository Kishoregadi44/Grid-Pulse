import { createFileRoute } from "@tanstack/react-router";
import { PublicSiteLayout } from "@/components/layout/PublicSiteLayout";
import maxHelmetPortrait from "@/assets/editorial/max-verstappen-helmet.jpg?url";

export const Route = createFileRoute("/about")({
  head: () => ({
    meta: [
      { title: "About — Grid Pulse" },
      {
        name: "description",
        content:
          "Grid Pulse was born from a passion for Formula 1 and a curiosity about everything that happens beyond the broadcast.",
      },
    ],
  }),
  component: AboutPage,
});

function AboutPage() {
  return (
    <PublicSiteLayout variant="red">
      {/* Single full-height editorial About section matching reference composition */}
      <section
        className="relative flex min-h-screen items-center overflow-hidden pt-[68px]"
        style={{
          background:
            "linear-gradient(180deg, #e10600 0%, #c80000 50%, #7a0000 100%)",
        }}
      >
        {/* Strictly black-and-white Max Verstappen portrait blended into the red backdrop */}
        <div
          className="pointer-events-none absolute inset-y-0 right-0 w-[92%] sm:w-[66%] md:w-[54%] lg:w-[46%]"
          style={{
            maskImage:
              "linear-gradient(to left, rgba(0,0,0,1) 42%, rgba(0,0,0,0.55) 72%, rgba(0,0,0,0) 100%)",
            WebkitMaskImage:
              "linear-gradient(to left, rgba(0,0,0,1) 42%, rgba(0,0,0,0.55) 72%, rgba(0,0,0,0) 100%)",
          }}
        >
          <img
            src={maxHelmetPortrait}
            alt="Max Verstappen helmet"
            className="h-full w-full object-cover object-[56%_22%] mix-blend-multiply opacity-65 sm:opacity-75"
            style={{
              filter: "grayscale(100%) contrast(1.25) brightness(0.92)",
              maskImage:
                "linear-gradient(to top, rgba(0,0,0,0) 0%, rgba(0,0,0,0.92) 20%, rgba(0,0,0,1) 90%, rgba(0,0,0,0.25) 100%)",
              WebkitMaskImage:
                "linear-gradient(to top, rgba(0,0,0,0) 0%, rgba(0,0,0,0.92) 20%, rgba(0,0,0,1) 90%, rgba(0,0,0,0.25) 100%)",
            }}
          />
        </div>

        <div className="relative z-10 mx-auto w-full max-w-[1380px] px-6 py-16 sm:px-10">
          <div className="max-w-[600px]">
            <h1 className="text-[44px] font-bold tracking-tight text-white sm:text-[52px]">
              About
            </h1>

            <div className="mt-7 space-y-5 text-[16px] font-normal leading-[1.65] text-white sm:text-[17px]">
              <p>
                Grid Pulse was born from a passion for Formula 1 and a curiosity about everything
                that happens beyond the broadcast. Every lap, every strategic decision and every
                fraction of a second tells a story that deserves to be explored.
              </p>
              <p>
                Our goal is to make motorsport data accessible, meaningful and enjoyable. Through
                race replays, telemetry comparisons, championship statistics and technical
                insights, Grid Pulse offers fans a deeper understanding of the sport.
              </p>
              <p>
                Built independently for racing enthusiasts, Grid Pulse is committed to factual,
                unbiased analysis, with no preference for any driver or team.
              </p>
              <p>Join us in exploring the place where racing meets data.</p>
            </div>

            <div className="mt-9 font-['Caveat',cursive] text-[40px] leading-none text-white">
              Grid Pulse
            </div>

            <p className="mt-14 max-w-[520px] text-[12px] italic leading-[1.6] text-white/75">
              Grid Pulse is an unofficial project and is not associated in any way with the
              Formula 1 companies or Max Verstappen. F1, FORMULA ONE, FORMULA 1, FIA FORMULA ONE
              WORLD CHAMPIONSHIP, GRAND PRIX and related marks are trade marks of Formula One
              Licensing B.V.
            </p>
          </div>
        </div>
      </section>
    </PublicSiteLayout>
  );
}
