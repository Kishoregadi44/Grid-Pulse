import * as React from "react";
import { SidebarProvider, SidebarInset } from "@/components/ui/sidebar";
import { useAppState } from "@/lib/app-state";
import { AppSidebar } from "./AppSidebar";
import { TopBar } from "./TopBar";

export function AppShell({ children }: { children: React.ReactNode }) {
  const { theme, highContrast, animationsEnabled } = useAppState();

  return (
    <SidebarProvider defaultOpen={true}>
      <div
        data-theme={theme}
        data-contrast={highContrast ? "high" : "normal"}
        data-animations={animationsEnabled ? "enabled" : "disabled"}
        className="flex min-h-screen w-full min-w-0 bg-[#080a0e] text-white"
      >
        <AppSidebar />
        <SidebarInset className="flex min-w-0 flex-1 flex-col bg-transparent">
          <TopBar />
          <div className="min-w-0 flex-1 overflow-x-hidden">{children}</div>
        </SidebarInset>
      </div>
    </SidebarProvider>
  );
}
