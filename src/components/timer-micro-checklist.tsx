"use client";

import { memo, useCallback, useEffect, useState } from "react";
import { CLOUD_PREFS_HYDRATED_EVENT } from "@/lib/cloud-prefs-sync";
import { triggerHaptic } from "@/lib/haptics-audio";
import {
  loadTimerChecklistMap,
  saveTimerChecklistMap,
  TIMER_CHECKLIST_UPDATED_EVENT,
  type TimerChecklistMap,
} from "@/lib/timer-checklist";

const TimerMicroChecklist = memo(function TimerMicroChecklist({
  userId,
  subject,
}: {
  userId: string | null;
  subject: string;
}) {
  const [checklistMap, setChecklistMap] = useState<TimerChecklistMap>({});
  const [draftText, setDraftText] = useState("");
  const [expanded, setExpanded] = useState(true);

  const reloadChecklist = useCallback(() => {
    setChecklistMap(loadTimerChecklistMap(userId));
  }, [userId]);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      reloadChecklist();
    }, 0);

    const handleSync = () => reloadChecklist();
    window.addEventListener(TIMER_CHECKLIST_UPDATED_EVENT, handleSync);
    window.addEventListener(CLOUD_PREFS_HYDRATED_EVENT, handleSync);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener(TIMER_CHECKLIST_UPDATED_EVENT, handleSync);
      window.removeEventListener(CLOUD_PREFS_HYDRATED_EVENT, handleSync);
    };
  }, [reloadChecklist]);

  const trimmedSubject = subject.trim();
  if (!trimmedSubject) return null;

  const items = checklistMap[trimmedSubject] ?? [];
  const doneCount = items.filter((item) => item.done).length;

  const persistForSubject = (nextItems: typeof items) => {
    const nextMap: TimerChecklistMap = { ...checklistMap };
    if (nextItems.length === 0) {
      delete nextMap[trimmedSubject];
    } else {
      nextMap[trimmedSubject] = nextItems;
    }
    setChecklistMap(nextMap);
    saveTimerChecklistMap(userId, nextMap);
  };

  const handleAdd = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = draftText.replace(/\s+/g, " ").trim().slice(0, 100);
    if (!cleaned || items.length >= 8) return;
    triggerHaptic("light");
    const nextItem = {
      id: `chk_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      text: cleaned,
      done: false,
    };
    persistForSubject([...items, nextItem]);
    setDraftText("");
    setExpanded(true);
  };

  const handleToggle = (id: string) => {
    triggerHaptic("light");
    persistForSubject(
      items.map((item) =>
        item.id === id ? { ...item, done: !item.done } : item
      )
    );
  };

  const handleRemove = (id: string) => {
    persistForSubject(items.filter((item) => item.id !== id));
  };

  const handleClearDone = () => {
    triggerHaptic("light");
    persistForSubject(items.filter((item) => !item.done));
  };

  return (
    <div className="mx-auto mt-3 max-w-lg rounded-2xl border border-white/[0.08] bg-[#09090b]/85 px-3.5 py-2.5">
      <div className="flex items-center justify-between gap-2">
        <button
          type="button"
          onClick={() => setExpanded((prev) => !prev)}
          className="flex items-center gap-2 text-left text-xs font-semibold text-white/80 transition hover:text-white"
        >
          <span aria-hidden="true">☑️</span>
          <span>Session Checklist</span>
          {items.length > 0 && (
            <span className="rounded-full border border-white/12 bg-white/[0.05] px-1.5 py-0.5 text-[10px] font-medium text-white/60 tabular-nums">
              {doneCount}/{items.length}
            </span>
          )}
        </button>

        <div className="flex items-center gap-2">
          {doneCount > 0 && (
            <button
              type="button"
              onClick={handleClearDone}
              className="text-[11px] font-medium text-emerald-300/80 transition hover:text-emerald-200"
            >
              Clear done
            </button>
          )}
          <button
            type="button"
            onClick={() => setExpanded((prev) => !prev)}
            className="text-[11px] text-white/45 hover:text-white/75"
          >
            {expanded ? "Hide" : "Show"}
          </button>
        </div>
      </div>

      {expanded && (
        <div className="mt-2.5 space-y-1.5">
          {items.map((item) => (
            <div
              key={item.id}
              className="flex items-center justify-between gap-2 rounded-xl border border-white/[0.06] bg-[#111113] px-2.5 py-1.5"
            >
              <button
                type="button"
                onClick={() => handleToggle(item.id)}
                className="flex min-w-0 flex-1 items-center gap-2 text-left"
              >
                <span
                  className={`flex h-4 w-4 shrink-0 items-center justify-center rounded border text-[10px] font-bold transition ${
                    item.done
                      ? "border-emerald-400 bg-emerald-400 text-black"
                      : "border-white/25 bg-transparent text-transparent"
                  }`}
                >
                  ✓
                </span>
                <span
                  className={`truncate text-xs ${
                    item.done
                      ? "text-white/40 line-through"
                      : "text-white/85"
                  }`}
                >
                  {item.text}
                </span>
              </button>

              <button
                type="button"
                aria-label="Delete checklist item"
                onClick={() => handleRemove(item.id)}
                className="shrink-0 px-1 text-xs text-white/35 transition hover:text-rose-300"
              >
                ×
              </button>
            </div>
          ))}

          {items.length < 8 && (
            <form onSubmit={handleAdd} className="flex items-center gap-1.5 pt-0.5">
              <input
                type="text"
                value={draftText}
                onChange={(e) => setDraftText(e.target.value)}
                maxLength={100}
                placeholder={`Add quick step for ${trimmedSubject}...`}
                className="h-8 min-w-0 flex-1 rounded-xl border border-white/10 bg-[#111113] px-2.5 text-xs text-white placeholder-white/35 outline-none focus:border-white/25"
              />
              <button
                type="submit"
                disabled={!draftText.trim()}
                className="h-8 shrink-0 rounded-xl border border-white/15 bg-white/[0.06] px-2.5 text-xs font-semibold text-white/85 transition hover:bg-white/12 disabled:opacity-35"
              >
                Add
              </button>
            </form>
          )}
        </div>
      )}
    </div>
  );
});

export default TimerMicroChecklist;
