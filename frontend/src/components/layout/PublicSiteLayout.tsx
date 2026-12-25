import { Link, useLocation } from "@tanstack/react-router";
import { ArrowUpRight, Menu, X } from "lucide-react";
import { useEffect, useState, type ReactNode } from "react";

interface PublicSiteLayoutProps {
  children: ReactNode;
}

const NAV_ITEMS = [
  { label: "Home", to: "/" as const },
  { label: "About", to: "/about" as const },
  { label: "Dashboard", to: "/dashboard" as const },
] as const;

export function PublicSiteLayout({ children }: PublicSiteLayoutProps) {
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

  return (
    <div className="min-h-screen bg-[#050608] text-white selection:bg-[#e10600] selection:text-white">
      <header
        className={`fixed inset-x-0 top-0 z-50 transition-[background-color,border-color,backdrop-filter] duration-300 ${
          scrolled || mobileOpen
            ? "border-b border-white/[0.08] bg-[#06070a]/90 backdrop-blur-xl"
            : "border-b border-transparent bg-transparent"
        }`}
      >
        <div className="mx-auto flex h-16 max-w-7xl items-center justify-between px-5 sm:px-8">
          <Link to="/" className="group flex items-center gap-2.5">
            <span className="grid h-8 w-8 place-items-center bg-[#e10600] font-mono text-sm font-black text-white transition-transform duration-200 group-hover:scale-105">
              G
            </span>
            <span className="font-['Barlow_Condensed',Inter,sans-serif] text-xl font-extrabold uppercase tracking-[0.12em]">
              Grid <span className="text-[#e10600]">Pulse</span>
            </span>
          </Link>

          <nav className="hidden items-center gap-8 md:flex" aria-label="Primary">
            {NAV_ITEMS.map((item) => {
              const active = pathname === item.to;
              return (
                <Link
                  key={item.to}
                  to={item.to}
                  className={`relative text-[12px] font-semibold uppercase tracking-[0.16em] transition-colors ${
                    active ? "text-white" : "text-white/60 hover:text-white"
                  }`}
                >
                  {item.label}
                  {active && (
                    <span className="absolute inset-x-0 -bottom-1.5 h-[2px] bg-[#e10600]" />
                  )}
                </Link>
              );
            })}
            <Link
              to="/dashboard"
              className="inline-flex items-center gap-1.5 border border-[#e10600] bg-[#e10600] px-4 py-2 text-[11px] font-bold uppercase tracking-[0.14em] text-white transition-colors hover:bg-[#ff1c16]"
            >
              Launch Dashboard
              <ArrowUpRight className="h-3.5 w-3.5" />
            </Link>
          </nav>

          <button
            type="button"
            onClick={() => setMobileOpen((v) => !v)}
            aria-label={mobileOpen ? "Close navigation menu" : "Open navigation menu"}
            className="grid h-9 w-9 place-items-center border border-white/15 text-white md:hidden"
          >
            {mobileOpen ? <X className="h-4 w-4" /> : <Menu className="h-4 w-4" />}
          </button>
        </div>

        {mobileOpen && (
          <div className="border-t border-white/[0.08] bg-[#06070a]/95 px-5 py-4 backdrop-blur-xl md:hidden">
            <nav className="flex flex-col gap-3" aria-label="Mobile primary">
              {NAV_ITEMS.map((item) => {
                const active = pathname === item.to;
                return (
                  <Link
                    key={item.to}
                    to={item.to}
                    className={`border-l-2 px-3 py-2 text-xs font-semibold uppercase tracking-[0.14em] ${
                      active
                        ? "border-[#e10600] bg-white/[0.05] text-white"
                        : "border-transparent text-white/65 hover:text-white"
                    }`}
                  >
                    {item.label}
                  </Link>
                );
              })}
            </nav>
          </div>
        )}
      </header>

      <main>{children}</main>

      <footer className="border-t border-white/[0.08] bg-[#040507]">
        <div className="mx-auto max-w-7xl px-5 py-12 sm:px-8">
          <div className="flex flex-col justify-between gap-8 md:flex-row md:items-end">
            <div className="space-y-3">
              <div className="flex items-center gap-2.5">
                <span className="grid h-7 w-7 place-items-center bg-[#e10600] font-mono text-xs font-black text-white">
                  G
                </span>
                <span className="font-['Barlow_Condensed',Inter,sans-serif] text-lg font-extrabold uppercase tracking-[0.12em]">
                  Grid <span className="text-[#e10600]">Pulse</span>
                </span>
              </div>
              <p className="max-w-md text-xs leading-relaxed text-white/45">
                Independent fan-developed Formula 1 analytics platform. Not affiliated with,
                endorsed by, or connected to Formula 1, the Formula One Group, the FIA, or any
                constructor.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-6 text-[11px] font-semibold uppercase tracking-[0.14em] text-white/55">
              <Link to="/" className="transition-colors hover:text-white">
                Home
              </Link>
              <Link to="/about" className="transition-colors hover:text-white">
                About
              </Link>
              <Link to="/dashboard" className="transition-colors hover:text-white">
                Dashboard
              </Link>
              <a
                href="https://github.com/Kishoregadi44/Grid-Pulse"
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1 transition-colors hover:text-white"
              >
                GitHub
                <ArrowUpRight className="h-3 w-3" />
              </a>
            </div>
          </div>

          <div className="mt-8 flex flex-col justify-between gap-2 border-t border-white/[0.06] pt-6 font-mono text-[10px] uppercase tracking-[0.12em] text-white/35 sm:flex-row">
            <span>Beyond the Lap. Into the Data.</span>
            <span>Open-source code under MIT License</span>
          </div>
        </div>
      </footer>
    </div>
  );
}
