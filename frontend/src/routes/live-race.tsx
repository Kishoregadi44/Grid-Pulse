import { createFileRoute, Navigate, redirect } from "@tanstack/react-router";

export const Route = createFileRoute("/live-race")({
  beforeLoad: () => {
    throw redirect({ to: "/live-timing" });
  },
  component: LiveRaceRedirect,
});

function LiveRaceRedirect() {
  return <Navigate to="/live-timing" />;
}
