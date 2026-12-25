import * as React from "react";
import {
  Bell,
  AlertTriangle,
  Flag,
  Timer,
  CloudRain,
  Wrench,
  CheckCheck,
  Trash2,
  RotateCcw,
} from "lucide-react";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Button } from "@/components/ui/button";
import { useAppState } from "@/lib/app-state";
import { MessageTone, getRoundRaceControlLog, getRound, type RaceControlMessage } from "@/lib/data";
import { cn } from "@/lib/utils";

type NotificationCategory = "flag" | "timing" | "weather" | "strategy";
type NotificationFilter = "all" | "unread" | NotificationCategory;

interface NotificationItem {
  id: string;
  title: string;
  desc: string;
  category: NotificationCategory;
  time: string;
  tone: MessageTone;
}

function classifyRcmMessage(entry: RaceControlMessage): {
  title: string;
  category: NotificationCategory;
} {
  const upper = entry.message.toUpperCase();
  if (upper.includes("RAIN") || upper.includes("WET") || upper.includes("WEATHER")) {
    return { title: "Track Weather", category: "weather" };
  }
  if (upper.includes("PIT") || upper.includes("TYRE") || upper.includes("TIRE")) {
    return { title: "Pit & Strategy", category: "strategy" };
  }
  if (
    upper.includes("SAFETY CAR") ||
    upper.includes("VSC") ||
    upper.includes("RED FLAG") ||
    upper.includes("YELLOW") ||
    upper.includes("PENALTY") ||
    upper.includes("INCIDENT") ||
    upper.includes("TRACK LIMITS")
  ) {
    return { title: "Race Control Alert", category: "flag" };
  }
  if (upper.includes("FASTEST") || upper.includes("LAP") || upper.includes("DRS")) {
    return { title: "Timing & DRS", category: "timing" };
  }
  return {
    title: entry.tone === MessageTone.Warning ? "Race Control Warning" : "Race Control",
    category: entry.tone === MessageTone.Warning ? "flag" : "timing",
  };
}

function getNotificationIcon(item: NotificationItem): React.ReactNode {
  if (item.category === "weather") return <CloudRain className="h-3.5 w-3.5 text-[#00d5ff]" />;
  if (item.category === "strategy") return <Wrench className="h-3.5 w-3.5 text-[#22c55e]" />;
  if (item.category === "flag") {
    return item.tone === MessageTone.Warning ? (
      <AlertTriangle className="h-3.5 w-3.5 text-[#f97316]" />
    ) : (
      <Flag className="h-3.5 w-3.5 text-[#eab308]" />
    );
  }
  return <Timer className="h-3.5 w-3.5 text-[#a855f7]" />;
}

const FILTER_OPTIONS: ReadonlyArray<{ id: NotificationFilter; label: string }> = [
  { id: "all", label: "All" },
  { id: "unread", label: "Unread" },
  { id: "flag", label: "Flags" },
  { id: "strategy", label: "Strategy" },
];

export function NotificationPanel() {
  const { selectedRound } = useAppState();
  const activeRound = getRound(selectedRound);

  const sourceNotifications = React.useMemo<NotificationItem[]>(
    () =>
      getRoundRaceControlLog(selectedRound).map((entry, idx) => {
        const meta = classifyRcmMessage(entry);
        return {
          id: `${selectedRound}-${idx}-${entry.time}`,
          title: meta.title,
          desc: entry.message,
          category: meta.category,
          time: entry.time,
          tone: entry.tone,
        };
      }),
    [selectedRound],
  );

  const [readIds, setReadIds] = React.useState<Set<string>>(() => new Set());
  const [cleared, setCleared] = React.useState(false);
  const [filter, setFilter] = React.useState<NotificationFilter>("all");

  React.useEffect(() => {
    setCleared(false);
    setReadIds(new Set());
  }, [selectedRound]);

  const notifications = React.useMemo(
    () => (cleared ? [] : sourceNotifications),
    [cleared, sourceNotifications],
  );
  const unreadCount = notifications.filter((n) => !readIds.has(n.id)).length;

  const visibleNotifications = React.useMemo(() => {
    if (filter === "all") return notifications;
    if (filter === "unread") return notifications.filter((n) => !readIds.has(n.id));
    return notifications.filter((n) => n.category === filter);
  }, [notifications, filter, readIds]);

  const markRead = (id: string) => {
    setReadIds((prev) => {
      const next = new Set(prev);
      next.add(id);
      return next;
    });
  };

  const markAllRead = () => {
    setReadIds(new Set(notifications.map((n) => n.id)));
  };

  const clearAll = () => {
    setCleared(true);
  };

  const restoreAlerts = () => {
    setCleared(false);
    setReadIds(new Set());
    setFilter("all");
  };

  return (
    <Popover>
      <PopoverTrigger asChild>
        <Button
          variant="ghost"
          size="icon"
          aria-label={`Race Control notifications (${unreadCount} unread)`}
          className="relative h-8 w-8 shrink-0 border border-white/[0.08] bg-[#101319] hover:bg-[#151922]"
        >
          <Bell className="h-3.5 w-3.5" />
          {unreadCount > 0 && (
            <span className="absolute right-1.5 top-1.5 h-1.5 w-1.5 rounded-full bg-[#e10600]" />
          )}
        </Button>
      </PopoverTrigger>
      <PopoverContent
        className="mr-4 mt-2 w-80 border-white/[0.08] bg-[#101319] p-0 text-white sm:w-96"
        align="end"
      >
        <div className="flex items-center justify-between border-b border-white/[0.08] px-4 py-2.5">
          <div className="flex items-center gap-2">
            <span className="text-xs font-semibold uppercase tracking-[0.06em]">Race Control</span>
            <span className="mono rounded bg-white/[0.06] px-1.5 py-0.5 text-[10px] text-white/60">
              {unreadCount > 0 ? `${unreadCount} New` : "Caught up"}
            </span>
          </div>
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={markAllRead}
              disabled={unreadCount === 0}
              className="inline-flex items-center gap-1 rounded px-2 py-1 text-[10px] font-semibold text-white/60 transition-colors hover:bg-white/[0.06] hover:text-white disabled:pointer-events-none disabled:opacity-35"
              title="Mark all as read"
            >
              <CheckCheck className="h-3 w-3" />
              Read all
            </button>
            <button
              type="button"
              onClick={clearAll}
              disabled={notifications.length === 0}
              className="inline-flex items-center gap-1 rounded px-2 py-1 text-[10px] font-semibold text-white/60 transition-colors hover:bg-white/[0.06] hover:text-[#e10600] disabled:pointer-events-none disabled:opacity-35"
              title="Clear all notifications"
            >
              <Trash2 className="h-3 w-3" />
              Clear
            </button>
          </div>
        </div>

        {/* Context strip */}
        {activeRound && (
          <div className="flex items-center justify-between border-b border-white/[0.06] bg-[#0c0e12] px-4 py-1.5 text-[10px] text-white/50">
            <span className="mono truncate font-medium">
              2026 R{String(activeRound.round).padStart(2, "0")} · {activeRound.name}
            </span>
            <span className="mono uppercase text-white/45">FIA RCM</span>
          </div>
        )}

        {/* Filter Pills */}
        <div className="flex items-center gap-1 border-b border-white/[0.06] px-3 py-1.5">
          {FILTER_OPTIONS.map((opt) => (
            <button
              key={opt.id}
              type="button"
              onClick={() => setFilter(opt.id)}
              className={cn(
                "rounded px-2 py-1 text-[10px] font-semibold uppercase tracking-wider transition-colors",
                filter === opt.id
                  ? "bg-[#e10600]/15 text-[#e10600]"
                  : "text-white/50 hover:bg-white/[0.05] hover:text-white",
              )}
            >
              {opt.label}
            </button>
          ))}
        </div>

        <div className="max-h-[300px] overflow-y-auto">
          {visibleNotifications.length === 0 ? (
            <div className="flex flex-col items-center justify-center gap-2 px-4 py-8 text-center">
              <p className="text-xs text-white/50">
                {sourceNotifications.length === 0
                  ? "No Race Control messages recorded for this session."
                  : cleared
                    ? "Race Control alerts cleared."
                    : "No alerts match this filter."}
              </p>
              {cleared && sourceNotifications.length > 0 && (
                <button
                  type="button"
                  onClick={restoreAlerts}
                  className="inline-flex items-center gap-1.5 rounded border border-white/[0.08] bg-white/[0.04] px-2.5 py-1 text-[11px] font-medium text-white/80 hover:bg-white/[0.08]"
                >
                  <RotateCcw className="h-3 w-3" />
                  Restore 2026 RCM log
                </button>
              )}
            </div>
          ) : (
            visibleNotifications.map((n) => {
              const isRead = readIds.has(n.id);
              return (
                <button
                  key={n.id}
                  type="button"
                  onClick={() => markRead(n.id)}
                  className={cn(
                    "flex w-full items-start gap-3 border-b border-white/[0.05] p-3 text-left transition-colors last:border-0 hover:bg-white/[0.04]",
                    isRead && "opacity-55",
                  )}
                >
                  <div className="mt-0.5 shrink-0 rounded border border-white/[0.08] bg-[#0c0e12] p-1.5">
                    {getNotificationIcon(n)}
                  </div>
                  <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="flex items-center gap-1.5 text-xs font-semibold leading-none">
                        {!isRead && <span className="h-1.5 w-1.5 rounded-full bg-[#e10600]" />}
                        {n.title}
                      </span>
                      <span className="mono text-[10px] leading-none text-white/40">{n.time}</span>
                    </div>
                    <span className="text-xs leading-snug text-white/65">{n.desc}</span>
                  </div>
                </button>
              );
            })
          )}
        </div>
      </PopoverContent>
    </Popover>
  );
}
