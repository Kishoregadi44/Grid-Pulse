import { Link, useLocation } from "@tanstack/react-router";
import { Menu, X } from "lucide-react";
import { useEffect, useState, type ReactNode } from "react";

interface PublicSiteLayoutProps {
  children: ReactNode;
  variant?: "dark" | "red";
}

const DASHBOARD_LINKS_COL_1 = [
  { label: "Overview", to: "/dashboard" },
  { label: "Schedule", to: "/schedule" },
  { label: "Driver Standings", to: "/driver-standings" },
  { label: "Drivers", to: "/drivers" },
  { label: "Driver Stats", to: "/driver-stats" },
  { label: "Pit Stops", to: "/pit-stops" },
  { label: "Driver Monitor", to: "/driver-monitor" },
  { label: "Reaction Game", to: "/game" },
] as const;

const DASHBOARD_LINKS_COL_2 = [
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
    const onScroll = () => setScrolled(window.scrollY > 36);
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
      className={`min-h-screen text-white selection:bg-white selection:text-[#b80000] ${
        isRed ? "bg-[#a80000]" : "bg-[#090a0e]"
      }`}
    >
      {/* STRICT NAVBAR: Brand left, Home, About, ONE Dashboard button */}
      <header
        className={`fixed inset-x-0 top-0 z-50 transition-[background-color,border-color,backdrop-filter] duration-300 ${
          scrolled || mobileOpen
            ? "border-b border-white/[0.1] bg-[#0b0c10]/92 backdrop-blur-xl"
            : "border-b border-transparent bg-transparent"
        }`}
      >
        <div className="mx-auto flex h-16 max-w-7xl items-center justify-between px-5 sm:px-8">
          <Link to="/" className="group flex items-center gap-2.5">
            <span
              className={`grid h-8 w-8 place-items-center rounded font-mono text-sm font-black transition-transform duration-200 group-hover:scale-105 ${
                isRed && !scrolled ? "bg-white text-[#b80000]" : "bg-[#e10600] text-white"
              }`}
            >
              G
            </span>
            <span className="text-[17px] font-extrabold tracking-tight text-white">
              Grid Pulse
            </span>
          </Link>

          <nav className="hidden items-center gap-7 md:flex" aria-label="Primary">
            <Link
              to="/"
              className={`relative text-[12px] font-semibold uppercase tracking-[0.12em] transition-colors ${
                pathname === "/" ? "text-white" : "text-white/75 hover:text-white"
              }`}
            >
              Home
              {pathname === "/" && (
                <span className="absolute inset-x-0 -bottom-1.5 h-[2px] bg-[#e10600]" />
              )}
            </Link>
            <Link
              to="/about"
              className={`relative text-[12px] font-semibold uppercase tracking-[0.12em] transition-colors ${
                pathname === "/about" ? "text-white" : "text-white/75 hover:text-white"
              }`}
            >
              About
              {pathname === "/about" && (
                <span
                  className={`absolute inset-x-0 -bottom-1.5 h-[2px] ${
                    isRed && !scrolled ? "bg-white" : "bg-[#e10600]"
                  }`}
                />
              )}
            </Link>
            <Link
              to="/dashboard"
              className={`inline-flex items-center rounded-full px-5 py-2 text-[11px] font-bold uppercase tracking-[0.12em] transition-colors ${
                isRed && !scrolled
                  ? "bg-white text-[#b80000] hover:bg-white/90"
                  : "bg-[#e10600] text-white hover:bg-[#ff1b15]"
              }`}
            >
              Dashboard
            </Link>
          </nav>

          <button
            type="button"
            onClick={() => setMobileOpen((v) => !v)}
            aria-label={mobileOpen ? "Close menu" : "Open menu"}
            className="grid h-9 w-9 place-items-center rounded border border-white/20 text-white md:hidden"
          >
            {mobileOpen ? <X className="h-4 w-4" /> : <Menu className="h-4 w-4" />}
          </button>
        </div>

        {mobileOpen && (
          <div className="border-t border-white/[0.1] bg-[#0b0c10]/95 px-5 py-4 backdrop-blur-xl md:hidden">
            <nav className="flex flex-col gap-2" aria-label="Mobile navigation">
              <Link
                to="/"
                className="rounded px-3 py-2 text-xs font-semibold uppercase tracking-[0.12em] text-white/85 hover:bg-white/5"
              >
                Home
              </Link>
              <Link
                to="/about"
                className="rounded px-3 py-2 text-xs font-semibold uppercase tracking-[0.12em] text-white/85 hover:bg-white/5"
              >
                About
              </Link>
              <Link
                to="/dashboard"
                className="mt-1 inline-flex items-center justify-center rounded-full bg-[#e10600] px-4 py-2.5 text-xs font-bold uppercase tracking-[0.12em] text-white"
              >
                Dashboard
              </Link>
            </nav>
          </div>
        )}
      </header>

      <main>{children}</main>

      {/* COMPREHENSIVE FOOTER (inspired by reference) */}
      <footer className="border-t border-white/[0.08] bg-[#111216] text-white">
        <div className="mx-auto max-w-7xl px-5 py-14 sm:px-8">
          <div className="grid gap-10 md:grid-cols-2 lg:grid-cols-[1.4fr_0.75fr_0.85fr_0.95fr_0.95fr]">
            {/* Branding & Disclaimer */}
            <div className="space-y-3.5">
              <Link to="/" className="flex items-center gap-2.5">
                <span className="grid h-7 w-7 place-items-center rounded bg-[#e10600] font-mono text-xs font-black text-white">
                  G
                </span>
                <span className="text-base font-extrabold tracking-tight">Grid Pulse</span>
              </Link>
              <p className="max-w-xs text-[12px] leading-relaxed text-white/45">
                An independent fan project, without affiliation, approval or endorsement from the
                Formula 1 companies. Formula One Licensing B.V. owns the F1, Formula One, Formula
                1, FIA Formula One World Championship and Grand Prix trademarks and associated
                marks.
              </p>
            </div>

            {/* Public Navigation */}
            <div>
              <h3 className="mb-3.5 text-[11px] font-semibold uppercase tracking-[0.14em] text-white/40">
                Navigation
              </h3>
              <ul className="space-y-2 text-[13px] text-white/75">
                <li>
                  <Link to="/" className="transition-colors hover:text-white">
                    Home
                  </Link>
                </li>
                <li>
                  <Link to="/about" className="transition-colors hover:text-white">
                    About
                  </Link>
                </li>
                <li>
                  <Link to="/dashboard" className="transition-colors hover:text-white">
                    Dashboard
                  </Link>
                </li>
                <li>
                  <a
                    href="https://github.com/Kishoregadi44/Grid-Pulse"
                    target="_blank"
                    rel="noreferrer"
                    className="transition-colors hover:text-white"
                  >
                    GitHub Repository
                  </a>
                </li>
              </ul>
            </div>

            {/* Dashboard Links Col 1 */}
            <div>
              <h3 className="mb-3.5 text-[11px] font-semibold uppercase tracking-[0.14em] text-white/40">
                Dashboard
              </h3>
              <ul className="space-y-2 text-[13px] text-white/75">
                {DASHBOARD_LINKS_COL_1.map((item) => (
                  <li key={item.to}>
                    <Link to={item.to as "/dashboard"} className="transition-colors hover:text-white">
                      {item.label}
                    </Link>
                  </li>
                ))}
              </ul>
            </div>

            {/* Dashboard Links Col 2 */}
            <div>
              <h3 className="mb-3.5 text-[11px] font-semibold uppercase tracking-[0.14em] text-transparent">
                Analytics
              </h3>
              <ul className="space-y-2 text-[13px] text-white/75">
                {DASHBOARD_LINKS_COL_2.map((item) => (
                  <li key={item.to}>
                    <Link to={item.to as "/dashboard"} className="transition-colors hover:text-white">
                      {item.label}
                    </Link>
                  </li>
                ))}
              </ul>
            </div>

            {/* Data Sources & Legal */}
            <div>
              <h3 className="mb-3.5 text-[11px] font-semibold uppercase tracking-[0.14em] text-white/40">
                Data & Legal
              </h3>
              <ul className="space-y-2 text-[13px] text-white/75">
                <li>
                  <a
                    href="https://github.com/TracingInsights/2026"
                    target="_blank"
                    rel="noreferrer"
                    className="transition-colors hover:text-white"
                  >
                    TracingInsights 2026
                  </a>
                </li>
                <li>
                  <a
                    href="https://openf1.org"
                    target="_blank"
                    rel="noreferrer"
                    className="transition-colors hover:text-white"
                  >
                    OpenF1 API
                  </a>
                </li>
                <li>
                  <a
                    href="https://www.fia.com/documents"
                    target="_blank"
                    rel="noreferrer"
                    className="transition-colors hover:text-white"
                  >
                    FIA Documents
                  </a>
                </li>
                <li>
                  <a
                    href="https://github.com/Kishoregadi44/Grid-Pulse/blob/main/LICENSE"
                    target="_blank"
                    rel="noreferrer"
                    className="transition-colors hover:text-white"
                  >
                    MIT License
                  </a>
                </li>
                <li>
                  <a
                    href="https://github.com/Kishoregadi44/Grid-Pulse/blob/main/THIRD_PARTY_NOTICES.md"
                    target="_blank"
                    rel="noreferrer"
                    className="transition-colors hover:text-white"
                  >
                    Third-Party Notices
                  </a>
                </li>
              </ul>
            </div>
          </div>

          <div className="mt-12 flex flex-col justify-between gap-2 border-t border-white/[0.07] pt-6 text-[11px] text-white/35 sm:flex-row">
            <span>Beyond the Lap. Into the Data.</span>
            <span>Grid Pulse · Independent Open-Source Motorsport Platform</span>
          </div>
        </div>
      </footer>
    </div>
  );
}
