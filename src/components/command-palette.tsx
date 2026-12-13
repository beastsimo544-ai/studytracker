"use client";

import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import { openFeedbackModal } from "@/components/feedback-modal";
import { useNotifications } from "@/components/notification-provider";
import { openShortcutsModal } from "@/lib/ui-events";
import { triggerHaptic } from "@/lib/haptics-audio";
import { getFastSessionUser, supabase } from "@/lib/supabase";

type PaletteItem = {
  id: string;
  label: string;
  subtitle: string;
  icon: string;
  keywords: string;
  action: () => void;
};

type CachedSubject = { name: string };

function readCachedSubjects(userId: string): string[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.sessionStorage.getItem(`studytracker_dash_v1_${userId}`);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as { availableSubjects?: unknown };
    if (Array.isArray(parsed?.availableSubjects)) {
      return parsed.availableSubjects.filter(
        (s): s is string => typeof s === "string"
      );
    }
  } catch {
    // Ignore cache errors
  }
  return [];
}

export default function CommandPalette({
  open,
  onClose,
}: {
  open: boolean;
  onClose: () => void;
}) {
  if (!open) return null;
  return <CommandPaletteContent onClose={onClose} />;
}

function CommandPaletteContent({ onClose }: { onClose: () => void }) {
  const router = useRouter();
  const { allNotificationsMuted, toggleAllNotificationsMuted } =
    useNotifications();
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [query, setQuery] = useState("");
  const [selectedIndex, setSelectedIndex] = useState(0);
  const [subjects, setSubjects] = useState<string[]>([]);

  useEffect(() => {
    inputRef.current?.focus();
    let active = true;

    const loadSubjects = async () => {
      const user = await getFastSessionUser();
      if (!user || !active) return;

      const cached = readCachedSubjects(user.id);
      if (cached.length > 0) {
        setSubjects(cached);
        return;
      }

      const { data } = await supabase
        .from("subjects")
        .select("name")
        .eq("user_id", user.id)
        .order("created_at", { ascending: true });

      if (active && Array.isArray(data)) {
        setSubjects(
          (data as CachedSubject[])
            .map((row) => row.name)
            .filter((n): n is string => Boolean(n))
        );
      }
    };

    void loadSubjects();
    return () => {
      active = false;
    };
  }, []);

  const items = useMemo<PaletteItem[]>(() => {
    const go = (href: string) => {
      triggerHaptic("light");
      onClose();
      router.push(href);
    };

    const navItems: PaletteItem[] = [
      {
        id: "nav_timer",
        label: "Open Study Timer",
        subtitle: "Stopwatch & Pomodoro focus timer",
        icon: "⏱️",
        keywords: "timer stopwatch pomodoro focus start",
        action: () => go("/timer"),
      },
      {
        id: "action_focus",
        label: "Launch Focus Mode",
        subtitle: "Distraction-free fullscreen timer",
        icon: "🎯",
        keywords: "focus mode zen minimal fullscreen",
        action: () => go("/timer?focus=1"),
      },
      {
        id: "nav_dashboard",
        label: "Dashboard",
        subtitle: "Overview, exam readiness & charts",
        icon: "📊",
        keywords: "dashboard analytics stats exams calendar",
        action: () => go("/dashboard"),
      },
      {
        id: "nav_friends",
        label: "Friends & Leaderboards",
        subtitle: "Daily, weekly, avg rank, rooms & challenges",
        icon: "👥",
        keywords: "friends leaderboard rank groups rooms challenges",
        action: () => go("/friends"),
      },
      {
        id: "nav_invite",
        label: "Invite & Free Pro Rewards",
        subtitle: "Activate free Pro month, invite friends & Golden STUDY1 coupon",
        icon: "🎁",
        keywords: "invite referral free month trial coupon study1 golden",
        action: () => go("/invite"),
      },
      {
        id: "nav_global",
        label: "Global Daily Rank",
        subtitle: "See worldwide student leaderboard today",
        icon: "🌍",
        keywords: "global rank world leaderboard",
        action: () => go("/friends?tab=global"),
      },
      {
        id: "nav_history",
        label: "Study History & Journal",
        subtitle: "Filter past sessions, reflection tags & export",
        icon: "📓",
        keywords: "history sessions log manual export csv tags",
        action: () => go("/history"),
      },
      {
        id: "nav_subjects",
        label: "Manage Subjects",
        subtitle: "Create subjects & customize colors",
        icon: "📚",
        keywords: "subjects courses colors manage",
        action: () => go("/subject"),
      },
      {
        id: "nav_profile",
        label: "My Profile",
        subtitle: "Stats, quotes, effects & achievements",
        icon: "🪪",
        keywords: "profile quote achievements card",
        action: () => go("/profile"),
      },
      {
        id: "nav_settings",
        label: "Settings",
        subtitle: "Goals, reminders, haptics, distractions & billing",
        icon: "⚙️",
        keywords: "settings preferences notifications distractions haptics sound",
        action: () => go("/settings"),
      },
      {
        id: "nav_pricing",
        label: "StudyTracker Pro",
        subtitle: "Plans, free trial & Pro features",
        icon: "✨",
        keywords: "pricing pro upgrade trial",
        action: () => go("/pricing"),
      },
      {
        id: "action_toggle_notifications",
        label: allNotificationsMuted
          ? "Turn On All Notifications"
          : "Turn Off All Notifications",
        subtitle: allNotificationsMuted
          ? "Re-enable reminders, alerts & pop-ups"
          : "Silence all reminders, alerts & pop-ups",
        icon: allNotificationsMuted ? "🔔" : "🔕",
        keywords: "notifications mute silent dnd do not disturb alerts off on",
        action: () => {
          triggerHaptic("light");
          toggleAllNotificationsMuted();
          onClose();
        },
      },
      {
        id: "action_shortcuts",
        label: "Keyboard Shortcuts (?)",
        subtitle: "View navigation & timer hotkeys",
        icon: "⌨️",
        keywords: "shortcuts keys hotkeys vim navigation help",
        action: () => {
          onClose();
          openShortcutsModal();
        },
      },
      {
        id: "action_feedback",
        label: "Report a Bug / Feedback",
        subtitle: "Send product feedback directly",
        icon: "💬",
        keywords: "feedback bug support contact",
        action: () => {
          onClose();
          openFeedbackModal();
        },
      },
    ];

    const subjectItems: PaletteItem[] = subjects.map((name) => ({
      id: `sub_${name}`,
      label: `Study ${name}`,
      subtitle: "Jump straight to Timer with subject selected",
      icon: "▶️",
      keywords: `study subject timer ${name.toLowerCase()}`,
      action: () => go(`/timer?subject=${encodeURIComponent(name)}`),
    }));

    return [...subjectItems, ...navItems];
  }, [
    subjects,
    onClose,
    router,
    allNotificationsMuted,
    toggleAllNotificationsMuted,
  ]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return items.slice(0, 10);
    return items
      .filter(
        (item) =>
          item.label.toLowerCase().includes(q) ||
          item.subtitle.toLowerCase().includes(q) ||
          item.keywords.includes(q)
      )
      .slice(0, 12);
  }, [items, query]);

  const clampedIndex =
    filtered.length > 0 ? Math.min(selectedIndex, filtered.length - 1) : 0;

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        onClose();
      } else if (event.key === "ArrowDown") {
        event.preventDefault();
        setSelectedIndex((prev) =>
          filtered.length === 0 ? 0 : (prev + 1) % filtered.length
        );
      } else if (event.key === "ArrowUp") {
        event.preventDefault();
        setSelectedIndex((prev) =>
          filtered.length === 0
            ? 0
            : (prev - 1 + filtered.length) % filtered.length
        );
      } else if (event.key === "Enter" && filtered[clampedIndex]) {
        event.preventDefault();
        filtered[clampedIndex].action();
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [filtered, clampedIndex, onClose]);

  return (
    <div
      onClick={onClose}
      className="fixed inset-0 z-[92] flex items-start justify-center bg-black/75 p-4 pt-16 backdrop-blur-sm sm:pt-24"
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Quick command palette"
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-lg overflow-hidden rounded-2xl border border-white/15 bg-[#111114] shadow-[0_28px_90px_-18px_rgba(0,0,0,0.95)]"
      >
        <div className="flex items-center gap-2.5 border-b border-white/[0.08] px-4 py-3">
          <span className="text-sm text-white/45" aria-hidden="true">
            ⌘
          </span>
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setSelectedIndex(0);
            }}
            placeholder="Jump to page, subject, or action..."
            className="w-full bg-transparent text-sm text-white placeholder-white/40 outline-none"
          />
          <button
            type="button"
            onClick={onClose}
            className="rounded-md border border-white/12 px-1.5 py-0.5 text-[10px] font-medium text-white/50 hover:text-white"
          >
            ESC
          </button>
        </div>

        <div className="max-h-80 overflow-y-auto p-1.5">
          {filtered.length === 0 ? (
            <p className="px-3 py-6 text-center text-xs text-white/45">
              No matching pages or subjects.
            </p>
          ) : (
            filtered.map((item, idx) => {
              const active = idx === clampedIndex;
              return (
                <button
                  key={item.id}
                  type="button"
                  onMouseEnter={() => setSelectedIndex(idx)}
                  onClick={item.action}
                  className={`flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left transition ${
                    active ? "bg-white/10 text-white" : "text-white/80 hover:bg-white/[0.05]"
                  }`}
                >
                  <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-white/10 bg-[#09090b] text-sm">
                    {item.icon}
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-medium">{item.label}</p>
                    <p className="truncate text-[11px] text-white/45">
                      {item.subtitle}
                    </p>
                  </div>
                  {active && (
                    <span className="shrink-0 text-[10px] font-medium text-white/45">
                      ↵
                    </span>
                  )}
                </button>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
}
