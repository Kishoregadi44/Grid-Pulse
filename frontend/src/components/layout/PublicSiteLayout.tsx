import { Link, useLocation } from "@tanstack/react-router";
import { Menu, X } from "lucide-react";
import { useEffect, useState, type ReactNode } from "react";
import gpLogoBlack from "@/assets/brand/gp-logo-black.png?url";
import gpLogoWhite from "@/assets/brand/gp-logo-white.png?url";
import gpLogoRed from "@/assets/brand/gp-logo-red.png?url";

interface PublicSiteLayoutProps {
  children: ReactNode;
  variant?: "dark" | "red";
}

const DASHBOARD_COL_1 = [
  { label: "Overview", to: "/dashboard" },
  { label: "Schedule", to: "/schedule" },
  { label: "Driver Standings", to: "/driver-standings" },
  { label: "Drivers", to: "/drivers" },
  { label: "Driver Stats", to: "/driver-stats" },
  { label: "Pit Stops", to: "/pit-stops" },
  { label: "Driver Monitor", to: "/driver-monitor" },
  { label: "Reaction Game", to: "/game" },
] as const;

const DASHBOARD_COL_2 = [
  { label: "Live Timing", to: "/live-timing" },
  { label: "Results", to: "/results" },
  { label: "Constructor Standings", to: "/constructor-standings" },
  { label: "Teams", to: "/teams" },
  { label: "Head To Head", to: "/head-to-head" },
  { label: "Technical", to: "/technical" },
  { label: "Telemetry", to: "/telemetry" },
] as const;

export function PublicSiteLayout({ children, variant = "dark" }: PublicSiteLayoutProps) {
  const { pathname } = useLocation();
  const [scrolled, setScrolled] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 32);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  useEffect(() => {
    setMobileOpen(false);
  }, [pathname]);

  const isRed = variant === "red";

  return (
    <div
      className={`min-h-screen font-sans text-white selection:bg-white selection:text-[#b80000] ${
        isRed ? "bg-[#b00000]" : "bg-[#111216]"
      }`}
    >
      {/* Shared Navbar: Brand left | HOME, POSTS, ABOUT, DASHBOARD */}
      <header
        className={`fixed inset-x-0 top-0 z-50 transition-[background-color,border-color,backdrop-filter] duration-300 ${
          scrolled || mobileOpen
            ? "border-b border-white/[0.08] bg-[#111216]/95 backdrop-blur-md"
            : "border-b border-transparent bg-transparent"
        }`}
      >
        <div className="mx-auto flex h-[68px] max-w-[1380px] items-center justify-between px-6 sm:px-10">
          <Link to="/" className="flex items-center gap-2.5">
            <img
              src={isRed && !scrolled ? gpLogoBlack : gpLogoRed}
              alt="Grid Pulse logo"
              className="h-8 w-auto object-contain"
            />
            <span className="text-[16px] font-bold tracking-tight text-white">Grid Pulse</span>
          </Link>

          <nav className="hidden items-center gap-7 md:flex" aria-label="Primary">
            {[
              { label: "HOME", to: "/" },
              { label: "POSTS", to: "/posts" },
              { label: "ABOUT", to: "/about" },
            ].map((item) => {
              const active = pathname === item.to;
              return (
                <Link
                  key={item.to}
                  to={item.to as "/"}
                  className={`relative text-[12px] font-semibold uppercase tracking-[0.08em] transition-colors ${
                    active ? "text-white" : "text-white/80 hover:text-white"
                  }`}
                >
                  {item.label}
                  {active && (
                    <span
                      className={`absolute inset-x-0 -bottom-1.5 h-[2px] ${
                        isRed && !scrolled ? "bg-white" : "bg-[#e10600]"
                      }`}
                    />
                  )}
                </Link>
              );
            })}
            <Link
              to="/dashboard"
              className={`inline-flex items-center rounded-full px-5 py-2 text-[11px] font-bold uppercase tracking-[0.08em] transition-colors ${
                isRed && !scrolled
                  ? "bg-white text-[#b80000] hover:bg-white/90"
                  : "bg-[#e10600] text-white hover:bg-[#ff1b15]"
              }`}
            >
              DASHBOARD
            </Link>
          </nav>

          <button
            type="button"
            onClick={() => setMobileOpen((v) => !v)}
            aria-label={mobileOpen ? "Close menu" : "Open menu"}
            className="grid h-9 w-9 place-items-center rounded border border-white/25 text-white md:hidden"
          >
            {mobileOpen ? <X className="h-4 w-4" /> : <Menu className="h-4 w-4" />}
          </button>
        </div>

        {mobileOpen && (
          <div className="border-t border-white/[0.08] bg-[#111216]/98 px-6 py-4 md:hidden">
            <nav className="flex flex-col gap-2" aria-label="Mobile navigation">
              <Link to="/" className="py-2 text-xs font-semibold uppercase tracking-[0.1em] text-white/85">
                Home
              </Link>
              <Link to="/posts" className="py-2 text-xs font-semibold uppercase tracking-[0.1em] text-white/85">
                Posts
              </Link>
              <Link to="/about" className="py-2 text-xs font-semibold uppercase tracking-[0.1em] text-white/85">
                About
              </Link>
              <Link
                to="/dashboard"
                className="mt-2 inline-flex items-center justify-center rounded-full bg-[#e10600] px-5 py-2.5 text-xs font-bold uppercase tracking-[0.1em] text-white"
              >
                Dashboard
              </Link>
            </nav>
          </div>
        )}
      </header>

      <main>{children}</main>

      {/* Reference-style Dark Charcoal Footer */}
      <footer className="border-t border-white/[0.06] bg-[#16171d] text-white">
        <div className="mx-auto max-w-[1380px] px-6 py-16 sm:px-10">
          <div className="grid gap-10 md:grid-cols-2 lg:grid-cols-[1.5fr_0.75fr_0.9fr_0.9fr_0.9fr]">
            <div className="space-y-4">
              <Link to="/" className="flex items-center gap-2.5">
                <img src={gpLogoWhite} alt="Grid Pulse logo" className="h-7 w-auto object-contain" />
                <span className="text-[15px] font-bold tracking-tight">Grid Pulse</span>
              </Link>
              <p className="max-w-xs text-[12px] leading-relaxed text-white/45">
                An independent fan project, without affiliation, approval or endorsement from the
                Formula 1 companies. Formula One Licensing B.V. owns the F1™, Formula One™, Formula
                1™, FIA Formula One World Championship™ and Grand Prix™ trade marks and associated
                marks.
              </p>
            </div>

            <div>
              <h3 className="mb-4 text-[11px] font-medium uppercase tracking-[0.1em] text-white/40">
                Navigation
              </h3>
              <ul className="space-y-2.5 text-[13px] text-white/75">
                <li><Link to="/" className="hover:text-white">Home</Link></li>
                <li><Link to="/posts" className="hover:text-white">Posts</Link></li>
                <li><Link to="/about" className="hover:text-white">About</Link></li>
                <li><Link to="/dashboard" className="hover:text-white">Dashboard</Link></li>
              </ul>
            </div>

            <div>
              <h3 className="mb-4 text-[11px] font-medium uppercase tracking-[0.1em] text-white/40">
                Dashboard
              </h3>
              <ul className="space-y-2.5 text-[13px] text-white/75">
                {DASHBOARD_COL_1.map((item) => (
                  <li key={item.to}>
                    <Link to={item.to as "/dashboard"} className="hover:text-white">{item.label}</Link>
                  </li>
                ))}
              </ul>
            </div>

            <div>
              <h3 className="mb-4 text-[11px] font-medium uppercase tracking-[0.1em] text-transparent">
                More
              </h3>
              <ul className="space-y-2.5 text-[13px] text-white/75">
                {DASHBOARD_COL_2.map((item) => (
                  <li key={item.to}>
                    <Link to={item.to as "/dashboard"} className="hover:text-white">{item.label}</Link>
                  </li>
                ))}
              </ul>
            </div>

            <div>
              <h3 className="mb-4 text-[11px] font-medium uppercase tracking-[0.1em] text-white/40">
                Resources & Legal
              </h3>
              <ul className="space-y-2.5 text-[13px] text-white/75">
                <li><a href="https://github.com/Kishoregadi44/Grid-Pulse" target="_blank" rel="noreferrer" className="hover:text-white">GitHub</a></li>
                <li><a href="https://github.com/TracingInsights/2026" target="_blank" rel="noreferrer" className="hover:text-white">TracingInsights</a></li>
                <li><a href="https://openf1.org" target="_blank" rel="noreferrer" className="hover:text-white">OpenF1 API</a></li>
                <li><a href="https://www.fia.com/documents" target="_blank" rel="noreferrer" className="hover:text-white">FIA Documents</a></li>
                <li><a href="https://github.com/Kishoregadi44/Grid-Pulse/blob/main/LICENSE" target="_blank" rel="noreferrer" className="hover:text-white">MIT License</a></li>
                <li><a href="https://github.com/Kishoregadi44/Grid-Pulse/blob/main/THIRD_PARTY_NOTICES.md" target="_blank" rel="noreferrer" className="hover:text-white">Third-Party Notices</a></li>
              </ul>
            </div>
          </div>
        </div>
      </footer>
    </div>
  );
}
