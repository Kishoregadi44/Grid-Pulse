import * as React from "react";
import { Link, useLocation } from "@tanstack/react-router";
import gpLogoRed from "@/assets/brand/gp-logo-red.png?url";
import {
  Home,
  Flag,
  CalendarDays,
  Trophy,
  Award,
  Shield,
  Users,
  CarFront,
  BarChart3,
  Gauge,
  Activity,
  Gamepad2,
  Settings,
} from "lucide-react";

import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupContent,
  SidebarGroupLabel,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  useSidebar,
} from "@/components/ui/sidebar";

interface NavItem {
  title: string;
  url: string;
  icon: React.ComponentType<{ className?: string }>;
  matchPaths?: readonly string[];
}

const SEASON_2026_ITEMS: readonly NavItem[] = [
  { title: "Overview", url: "/dashboard", icon: Home },
  {
    title: "Live Timing",
    url: "/live-timing",
    icon: Flag,
    matchPaths: ["/live-timing", "/live-race"],
  },
  { title: "Schedule", url: "/schedule", icon: CalendarDays },
  { title: "Results", url: "/results", icon: Trophy },
  { title: "Driver Standings", url: "/driver-standings", icon: Award },
  { title: "Constructor Standings", url: "/constructor-standings", icon: Shield },
  { title: "Drivers", url: "/drivers", icon: Users },
  { title: "Teams", url: "/teams", icon: CarFront },
  { title: "Driver Stats", url: "/driver-stats", icon: BarChart3 },
  { title: "Head To Head", url: "/head-to-head", icon: Users },
  { title: "Pit Stops", url: "/pit-stops", icon: Gauge },
  { title: "Technical", url: "/technical", icon: Settings },
  { title: "Game", url: "/game", icon: Gamepad2 },
];

const TELEMETRY_ENGINE_ITEMS: readonly NavItem[] = [
  { title: "Driver Monitor", url: "/driver-monitor", icon: Gauge },
  { title: "Telemetry", url: "/telemetry", icon: Activity },
];

export function AppSidebar() {
  const location = useLocation();
  const { state } = useSidebar();
  const collapsed = state === "collapsed";

  const renderGroup = (label: string, items: readonly NavItem[]) => (
    <SidebarGroup>
      <SidebarGroupLabel className="mb-1 mt-2 text-[10px] font-semibold uppercase tracking-[0.08em] text-white/40">
        {!collapsed && label}
      </SidebarGroupLabel>
      <SidebarGroupContent>
        <SidebarMenu>
          {items.map((item) => {
            const isActive = item.matchPaths
              ? item.matchPaths.includes(location.pathname)
              : location.pathname === item.url;
            return (
              <SidebarMenuItem key={item.title}>
                <SidebarMenuButton
                  asChild
                  isActive={isActive}
                  tooltip={item.title}
                  className={`h-9 rounded-none rounded-r-md border-l-2 transition-[color,background-color,border-color] ${
                    isActive
                      ? "border-[#e10600] bg-white/[0.05] font-semibold text-white"
                      : "border-transparent text-white/60 hover:bg-white/[0.03] hover:text-white"
                  }`}
                >
                  <Link to={item.url as "/"}>
                    <item.icon className={`h-4 w-4 ${isActive ? "text-[#e10600]" : ""}`} />
                    <span>{item.title}</span>
                  </Link>
                </SidebarMenuButton>
              </SidebarMenuItem>
            );
          })}
        </SidebarMenu>
      </SidebarGroupContent>
    </SidebarGroup>
  );

  return (
    <Sidebar collapsible="icon" className="border-r border-white/[0.08] bg-[#080a0e]">
      <SidebarHeader className="flex h-14 items-center justify-center border-b border-white/[0.08] px-4">
        <Link to="/dashboard" className="flex w-full items-center gap-2.5 overflow-hidden">
          <img
            src={gpLogoRed}
            alt="Grid Pulse"
            className="h-7 w-auto shrink-0 object-contain"
          />
          {!collapsed && (
            <div className="flex items-baseline gap-1 whitespace-nowrap">
              <span className="text-[13px] font-bold tracking-tight">GRID</span>
              <span className="text-[13px] font-bold tracking-tight text-[#e10600]">PULSE</span>
            </div>
          )}
        </Link>
      </SidebarHeader>

      <SidebarContent className="dark-scroll">
        {renderGroup("Season 2026", SEASON_2026_ITEMS)}
        {renderGroup("Telemetry", TELEMETRY_ENGINE_ITEMS)}
      </SidebarContent>

      <SidebarFooter className="border-t border-white/[0.08] p-3">
        <SidebarMenu>
          <SidebarMenuItem>
            <SidebarMenuButton
              asChild
              isActive={location.pathname === "/settings"}
              tooltip="Settings"
              className={`h-9 rounded-none rounded-r-md border-l-2 transition-[color,background-color,border-color] ${
                location.pathname === "/settings"
                  ? "border-[#e10600] bg-white/[0.05] font-semibold text-white"
                  : "border-transparent text-white/60 hover:bg-white/[0.03] hover:text-white"
              }`}
            >
              <Link to="/settings">
                <Settings
                  className={`h-4 w-4 ${location.pathname === "/settings" ? "text-[#e10600]" : ""}`}
                />
                <span>Settings</span>
              </Link>
            </SidebarMenuButton>
          </SidebarMenuItem>
        </SidebarMenu>
      </SidebarFooter>
    </Sidebar>
  );
}
