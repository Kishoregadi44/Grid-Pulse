import { createFileRoute } from "@tanstack/react-router";
import { PublicSiteLayout } from "@/components/layout/PublicSiteLayout";
import maxVerstappenInk from "@/assets/editorial/max-verstappen-ink.png?url";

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
      {/* Navbar -> Single full-height editorial About section -> Dark Footer */}
      <section
        className="relative flex min-h-screen items-center overflow-hidden pt-[68px]"
        style={{
          background:
            "linear-gradient(180deg, #e10600 0%, #c60000 54%, #760000 100%)",
        }}
      >
        {/* Transparent black-ink Max Verstappen illustration — red gradient shines right through */}
        <div className="pointer-events-none absolute inset-y-0 right-0 flex items-end justify-end overflow-hidden md:w-[52%] lg:w-[48%]">
          <img
            src={maxVerstappenInk}
            alt="Max Verstappen helmet and racing suit illustration"
            className="h-[72%] w-auto max-w-none translate-x-[12%] object-contain object-bottom opacity-[0.22] sm:h-[82%] sm:translate-x-[6%] sm:opacity-[0.3] md:h-[90%] md:translate-x-0 md:opacity-[0.72] lg:h-[94%]"
            style={{
              maskImage:
                "linear-gradient(to left, rgba(0,0,0,1) 62%, rgba(0,0,0,0.45) 86%, rgba(0,0,0,0) 100%)",
              WebkitMaskImage:
                "linear-gradient(to left, rgba(0,0,0,1) 62%, rgba(0,0,0,0.45) 86%, rgba(0,0,0,0) 100%)",
            }}
          />
        </div>

        <div className="relative z-10 mx-auto w-full max-w-[1380px] px-6 py-16 sm:px-10">
          <div className="max-w-[590px]">
            <h1 className="font-['Playfair_Display',Georgia,serif] text-[56px] font-semibold italic leading-none tracking-tight text-white sm:text-[72px]">
              About.
            </h1>

            <div className="mt-8 space-y-5 text-[16px] font-normal leading-[1.68] text-white sm:text-[17px]">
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

            <div className="mt-9 font-['Caveat',cursive] text-[42px] leading-none text-white">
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
