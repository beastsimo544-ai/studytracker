"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useNotifications } from "@/components/notification-provider";
import { ProBadge } from "@/components/pro-gate-badge";
import UserAvatar from "@/components/user-avatar";
import {
  getProfileEffectById,
  parseProfileEffectBundle,
} from "@/lib/profile-effects";
import { playSubtleCue, triggerHaptic } from "@/lib/haptics-audio";
import {
  loadSavedSoundscapeMode,
  saveSoundscapeMode,
  soundscapeEngine,
  type SoundscapeMode,
} from "@/lib/focus-soundscapes";
import {
  controlStudyRoomTimer,
  createStudyRoom,
  fetchStudyRoomState,
  heartbeatStudyRoom,
  joinStudyRoom,
  leaveStudyRoom,
  listPublicStudyRooms,
  type PublicStudyRoomSummary,
  type StudyRoomState,
} from "@/lib/study-rooms";
import { markSessionsCacheDirty } from "@/lib/local-study-cache";
import {
  enqueueOfflineSession,
  isLikelyNetworkError,
} from "@/lib/offline-session-queue";
import { splitSessionByLocalDay } from "@/lib/session-day-split";
import { SITE_URL } from "@/lib/site-config";
import { supabase } from "@/lib/supabase";

const ROOM_PRESETS = [
  { label: "25 / 5", focus: 25, breakMin: 5 },
  { label: "50 / 10", focus: 50, breakMin: 10 },
  { label: "45 / 15", focus: 45, breakMin: 15 },
] as const;

function formatMmSs(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(totalSeconds));
  const h = Math.floor(safe / 3600);
  const m = Math.floor((safe % 3600) / 60);
  const s = safe % 60;
  if (h > 0) {
    return `${h}:${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
  }
  return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
}

export default function StudyRoomsPanel({
  currentUserId,
  initialRoomCode,
}: {
  currentUserId: string | null;
  initialRoomCode?: string | null;
}) {
  const { toast, checkNewAchievements } = useNotifications();
  const [publicRooms, setPublicRooms] = useState<PublicStudyRoomSummary[]>([]);
  const [isLoadingRooms, setIsLoadingRooms] = useState(true);
  const [schemaMissing, setSchemaMissing] = useState(false);

  // Lobby form states
  const [joinCodeInput, setJoinCodeInput] = useState("");
  const [roomNameInput, setRoomNameInput] = useState("");
  const [isPublicRoom, setIsPublicRoom] = useState(true);
  const [presetIdx, setPresetIdx] = useState(0);
  const [mySubjectInput, setMySubjectInput] = useState("");
  const [isBusy, setIsBusy] = useState(false);

  // Active room state
  const [activeRoom, setActiveRoom] = useState<StudyRoomState | null>(null);
  const [serverOffsetMs, setServerOffsetMs] = useState(0);
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [hasFinishedFocusBlock, setHasFinishedFocusBlock] = useState(false);
  const [isSavingBlock, setIsSavingBlock] = useState(false);
  const activeRoomIdRef = useRef<string | null>(null);
  const autoJoinedCodeRef = useRef<string | null>(null);
  const completedPhaseKeyRef = useRef<string | null>(null);
  const roomChannelRef = useRef<ReturnType<typeof supabase.channel> | null>(null);
  const [floatingReactions, setFloatingReactions] = useState<
    Array<{ id: string; emoji: string; username: string }>
  >([]);
  const [roomVibe, setRoomVibe] = useState<SoundscapeMode>(() =>
    loadSavedSoundscapeMode()
  );

  const pushFloatingReaction = useCallback((emoji: string, username: string) => {
    const id = `${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    setFloatingReactions((prev) => [...prev.slice(-7), { id, emoji, username }]);
    window.setTimeout(() => {
      setFloatingReactions((prev) => prev.filter((item) => item.id !== id));
    }, 4000);
  }, []);

  const sendRoomReaction = useCallback(
    (emoji: string) => {
      if (!activeRoom || !currentUserId) return;
      triggerHaptic("light");
      playSubtleCue("cheer");
      const me = activeRoom.members.find((m) => m.user_id === currentUserId);
      const myName = me?.username || "you";
      pushFloatingReaction(emoji, myName);
      const channel = roomChannelRef.current;
      if (channel) {
        void channel.send({
          type: "broadcast",
          event: "reaction",
          payload: { emoji, username: myName },
        });
      }
    },
    [activeRoom, currentUserId, pushFloatingReaction]
  );

  const handleSelectRoomVibe = useCallback((mode: SoundscapeMode) => {
    setRoomVibe(mode);
    saveSoundscapeMode(mode);
    soundscapeEngine.setMode(mode);
    triggerHaptic("light");
  }, []);

  useEffect(() => {
    activeRoomIdRef.current = activeRoom?.id ?? null;
  }, [activeRoom]);

  const applyRoomUpdate = useCallback((nextRoom: StudyRoomState) => {
    const serverMs = Date.parse(nextRoom.server_now);
    const localNow = Date.now();
    if (Number.isFinite(serverMs)) {
      setServerOffsetMs(serverMs - localNow);
    }
    setNowMs(localNow);
    setActiveRoom(nextRoom);
    if (nextRoom.phase !== "focus") {
      setHasFinishedFocusBlock(false);
    }
  }, []);

  const refreshPublicRooms = useCallback(async () => {
    if (!currentUserId) return;
    const res = await listPublicStudyRooms();
    if (res.ok) {
      setPublicRooms(res.rooms);
      setSchemaMissing(false);
    } else if (res.schemaMissing) {
      setSchemaMissing(true);
    }
    setIsLoadingRooms(false);
  }, [currentUserId]);

  useEffect(() => {
    if (!currentUserId) return;
    let active = true;
    const init = async () => {
      await Promise.resolve();
      if (!active) return;
      await refreshPublicRooms();
    };
    void init();

    const lobbyInterval = window.setInterval(() => {
      if (!activeRoomIdRef.current && document.visibilityState === "visible") {
        void refreshPublicRooms();
      }
    }, 60000);

    return () => {
      active = false;
      window.clearInterval(lobbyInterval);
    };
  }, [currentUserId, refreshPublicRooms]);

  // Auto-join from invite URL (?tab=rooms&room=CODE)
  useEffect(() => {
    if (!currentUserId || !initialRoomCode || activeRoom) return;
    const cleaned = initialRoomCode.trim().toUpperCase();
    if (!cleaned || autoJoinedCodeRef.current === cleaned) return;
    autoJoinedCodeRef.current = cleaned;

    const autoJoin = async () => {
      await Promise.resolve();
      setJoinCodeInput(cleaned);
      const res = await joinStudyRoom(cleaned, mySubjectInput || undefined);
      if (res.ok && res.room) {
        applyRoomUpdate(res.room);
        toast.success(`Joined room ${res.room.name}!`);
      }
    };
    void autoJoin();
  }, [currentUserId, initialRoomCode, activeRoom, mySubjectInput, applyRoomUpdate, toast]);

  // Active room countdown ticker (pauses when tab is hidden)
  useEffect(() => {
    if (!activeRoom) return;
    const interval = window.setInterval(() => {
      if (document.visibilityState === "visible") {
        setNowMs(Date.now());
      }
    }, 500);
    return () => window.clearInterval(interval);
  }, [activeRoom]);

  // Heartbeat & Realtime sync while inside a room
  useEffect(() => {
    if (!activeRoom?.id || !currentUserId) return;
    const roomId = activeRoom.id;
    let isPulling = false;
    let refreshTimer: number | null = null;
    let cancelled = false;

    const sendHeartbeat = async () => {
      if (isPulling || cancelled) return;
      isPulling = true;
      try {
        const res = await heartbeatStudyRoom(roomId);
        if (!cancelled && res.ok && res.room) {
          applyRoomUpdate(res.room);
        }
      } finally {
        isPulling = false;
      }
    };

    const refreshReadOnly = async () => {
      if (isPulling || cancelled) return;
      isPulling = true;
      try {
        const res = await fetchStudyRoomState(roomId, currentUserId);
        if (!cancelled && res.ok && res.room) {
          applyRoomUpdate(res.room);
        }
      } finally {
        isPulling = false;
      }
    };

    const scheduleReadOnlyRefresh = () => {
      if (refreshTimer !== null) {
        window.clearTimeout(refreshTimer);
      }
      refreshTimer = window.setTimeout(() => {
        refreshTimer = null;
        void refreshReadOnly();
      }, 1500);
    };

    const hbInterval = window.setInterval(() => {
      if (document.visibilityState === "visible") {
        void sendHeartbeat();
      }
    }, 90000);

    const channel = supabase
      .channel(`study-room-${roomId}`)
      .on(
        "postgres_changes",
        {
          event: "UPDATE",
          schema: "public",
          table: "study_rooms",
          filter: `id=eq.${roomId}`,
        },
        () => {
          scheduleReadOnlyRefresh();
        }
      )
      .on(
        "postgres_changes",
        {
          event: "INSERT",
          schema: "public",
          table: "study_room_members",
          filter: `room_id=eq.${roomId}`,
        },
        () => {
          scheduleReadOnlyRefresh();
        }
      )
      .on(
        "postgres_changes",
        {
          event: "DELETE",
          schema: "public",
          table: "study_room_members",
          filter: `room_id=eq.${roomId}`,
        },
        () => {
          scheduleReadOnlyRefresh();
        }
      )
      .on("broadcast", { event: "reaction" }, ({ payload }) => {
        const emoji = typeof payload?.emoji === "string" ? payload.emoji.slice(0, 8) : "";
        const username =
          typeof payload?.username === "string" ? payload.username.slice(0, 28) : "student";
        if (emoji) {
          pushFloatingReaction(emoji, username);
        }
      })
      .subscribe();

    roomChannelRef.current = channel;

    return () => {
      cancelled = true;
      if (refreshTimer !== null) {
        window.clearTimeout(refreshTimer);
      }
      window.clearInterval(hbInterval);
      if (roomChannelRef.current === channel) {
        roomChannelRef.current = null;
      }
      supabase.removeChannel(channel);
    };
  }, [activeRoom?.id, currentUserId, applyRoomUpdate, pushFloatingReaction]);

  const remainingSeconds = useMemo(() => {
    if (!activeRoom) return 0;
    if (activeRoom.phase === "idle" || !activeRoom.phase_ends_at) {
      return activeRoom.focus_minutes * 60;
    }
    const endMs = Date.parse(activeRoom.phase_ends_at);
    if (Number.isNaN(endMs)) return 0;
    const alignedNow = nowMs + serverOffsetMs;
    return Math.max(0, Math.ceil((endMs - alignedNow) / 1000));
  }, [activeRoom, nowMs, serverOffsetMs]);

  useEffect(() => {
    if (!activeRoom || activeRoom.phase !== "focus" || !activeRoom.phase_ends_at) {
      return;
    }
    const key = `${activeRoom.id}:${activeRoom.phase_ends_at}`;
    if (remainingSeconds === 0 && completedPhaseKeyRef.current !== key) {
      completedPhaseKeyRef.current = key;
      void Promise.resolve().then(() => {
        setHasFinishedFocusBlock(true);
        triggerHaptic("success");
        playSubtleCue("complete");
        toast.achievement(
          "🍅 Room Focus Block Complete!",
          `Log ${activeRoom.focus_minutes}m to your study history below.`
        );
      });
    }
  }, [activeRoom, remainingSeconds, toast]);

  const handleCreateRoom = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isBusy) return;
    const preset = ROOM_PRESETS[presetIdx] ?? ROOM_PRESETS[0];
    setIsBusy(true);
    const res = await createStudyRoom({
      name: roomNameInput.trim() || "Deep Focus Room",
      isPublic: isPublicRoom,
      focusMinutes: preset.focus,
      breakMinutes: preset.breakMin,
      subject: mySubjectInput.trim() || undefined,
    });
    setIsBusy(false);

    if (!res.ok || !res.room) {
      if (res.schemaMissing) setSchemaMissing(true);
      toast.error("Could not create study room", res.error);
      return;
    }

    setRoomNameInput("");
    applyRoomUpdate(res.room);
    toast.success("Study room created!", `Share code: ${res.room.code}`);
  };

  const handleJoinRoom = async (codeToJoin: string) => {
    const cleaned = codeToJoin.trim().toUpperCase();
    if (!cleaned || isBusy) return;
    setIsBusy(true);
    const res = await joinStudyRoom(cleaned, mySubjectInput.trim() || undefined);
    setIsBusy(false);

    if (!res.ok || !res.room) {
      if (res.schemaMissing) setSchemaMissing(true);
      toast.error("Could not join room", res.error);
      return;
    }

    setJoinCodeInput("");
    applyRoomUpdate(res.room);
    toast.success(`Joined ${res.room.name}!`);
  };

  const handleLeaveRoom = async () => {
    if (!activeRoom) return;
    const id = activeRoom.id;
    setActiveRoom(null);
    setHasFinishedFocusBlock(false);
    await leaveStudyRoom(id);
    await refreshPublicRooms();
    toast.info("Left study room");
  };

  const handleControlTimer = async (
    action: "start_focus" | "start_break" | "reset"
  ) => {
    if (!activeRoom || !activeRoom.is_host) return;
    const res = await controlStudyRoomTimer(activeRoom.id, action);
    if (!res.ok || !res.room) {
      toast.error("Could not update room timer", res.error);
      return;
    }
    if (action === "start_focus") {
      setHasFinishedFocusBlock(false);
    }
    applyRoomUpdate(res.room);
  };

  const handleUpdateSubject = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeRoom) return;
    const res = await heartbeatStudyRoom(activeRoom.id, mySubjectInput.trim());
    if (res.ok && res.room) {
      applyRoomUpdate(res.room);
      toast.success("Studying status updated!");
    }
  };

  const handleLogCompletedBlock = async () => {
    if (!activeRoom || !currentUserId || isSavingBlock) return;
    const subjectName = mySubjectInput.trim() || "Focus Room Study";
    const durationSecs = activeRoom.focus_minutes * 60;
    const finishMs = Date.now();
    const noteLabel = `Synced Study Room: ${activeRoom.name}`;
    setIsSavingBlock(true);

    const daySlices = splitSessionByLocalDay({
      totalSeconds: durationSecs,
      fallbackStartMs: finishMs - durationSecs * 1000,
      finishMs,
    });
    const slicesToSave =
      daySlices.length > 0
        ? daySlices
        : [
            {
              durationSeconds: durationSecs,
              createdAtIso: new Date(finishMs).toISOString(),
            },
          ];

    let insertRes = await supabase.from("study_sessions").insert(
      slicesToSave.map((slice) => ({
        user_id: currentUserId,
        subject: subjectName,
        duration: slice.durationSeconds,
        note: noteLabel,
        created_at: slice.createdAtIso,
      }))
    );

    if (insertRes.error && insertRes.error.message.includes("note")) {
      insertRes = await supabase.from("study_sessions").insert(
        slicesToSave.map((slice) => ({
          user_id: currentUserId,
          subject: subjectName,
          duration: slice.durationSeconds,
          created_at: slice.createdAtIso,
        }))
      );
    }

    setIsSavingBlock(false);
    if (insertRes.error) {
      if (isLikelyNetworkError(insertRes.error)) {
        for (const slice of slicesToSave) {
          enqueueOfflineSession({
            user_id: currentUserId,
            subject: subjectName,
            duration: slice.durationSeconds,
            note: noteLabel,
            created_at: slice.createdAtIso,
          });
        }
        setHasFinishedFocusBlock(false);
        toast.info(
          "Saved offline",
          `${subjectName} · ${activeRoom.focus_minutes}m queued and will sync automatically.`
        );
        return;
      }
      toast.error("Could not save session", insertRes.error.message);
      return;
    }

    try {
      markSessionsCacheDirty(currentUserId);
      sessionStorage.removeItem(`studytracker_dash_cache_v1_${currentUserId}`);
      sessionStorage.removeItem(`studytracker_history_v1_${currentUserId}`);
      sessionStorage.removeItem(
        `studytracker_friends_cache_v1_${currentUserId}`
      );
    } catch {
      // Ignore storage errors
    }

    setHasFinishedFocusBlock(false);
    toast.success(
      "Study block saved!",
      `${subjectName} · ${activeRoom.focus_minutes}m logged.`
    );
    await checkNewAchievements();
  };

  if (schemaMissing) {
    return (
      <section className="mt-5 rounded-2xl border border-amber-500/30 bg-amber-500/10 p-5 sm:mt-7">
        <h2 className="text-base font-semibold text-amber-200">
          Shared Study Rooms Migration Pending
        </h2>
        <p className="mt-1.5 text-xs leading-relaxed text-amber-100/80 sm:text-sm">
          Run{" "}
          <code className="font-mono text-[11px]">
            supabase/migrations/20261202_study_rooms.sql
          </code>{" "}
          in your <strong>Supabase Dashboard &rarr; SQL Editor</strong>, then
          refresh to create and join live synced Pomodoro rooms.
        </p>
        <button
          type="button"
          onClick={() => void refreshPublicRooms()}
          className="mt-3 h-9 rounded-xl bg-white px-4 text-xs font-semibold text-black transition hover:bg-white/90"
        >
          Refresh
        </button>
      </section>
    );
  }

  if (activeRoom) {
    const inviteUrl = `${SITE_URL}/friends?tab=rooms&room=${encodeURIComponent(activeRoom.code)}`;
    const phaseLabel =
      activeRoom.phase === "focus"
        ? "Focus Session Live"
        : activeRoom.phase === "break"
          ? "Break Time"
          : "Waiting in Lobby";

    return (
      <section className="mt-5 space-y-4 sm:mt-7">
        {/* ROOM TIMER HERO */}
        <div className="rounded-2xl border border-emerald-500/30 bg-[#111113] p-5 sm:p-6">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-lg font-bold text-white sm:text-xl">
                  {activeRoom.name}
                </h2>
                <span className="rounded-full border border-emerald-400/35 bg-emerald-500/15 px-2.5 py-0.5 font-mono text-[11px] font-bold text-emerald-200">
                  {activeRoom.code}
                </span>
                <span className="rounded-full border border-white/15 bg-white/[0.05] px-2.5 py-0.5 text-[11px] font-medium text-white/75">
                  {activeRoom.focus_minutes}m / {activeRoom.break_minutes}m
                </span>
              </div>
              <p className="mt-1 text-xs text-white/55">
                🔒 Sync-Lock Library &middot; {phaseLabel} &middot;{" "}
                {activeRoom.members.length}{" "}
                {activeRoom.members.length === 1 ? "student" : "students"} in sync
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <div className="inline-flex items-center gap-1 rounded-xl border border-white/12 bg-[#09090b] p-0.5">
                {(["🔥", "💪", "☕", "🎉"] as const).map((emoji) => (
                  <button
                    key={emoji}
                    type="button"
                    aria-label={`Send ${emoji} reaction`}
                    onClick={() => sendRoomReaction(emoji)}
                    className="flex h-7 w-7 items-center justify-center rounded-lg text-sm transition hover:bg-white/10 active:scale-90"
                  >
                    {emoji}
                  </button>
                ))}
              </div>
              <button
                type="button"
                onClick={async () => {
                  try {
                    await navigator.clipboard.writeText(inviteUrl);
                    toast.success("Room invite link copied!", inviteUrl);
                  } catch {
                    toast.error("Could not copy link");
                  }
                }}
                className="h-8 rounded-xl border border-white/15 bg-[#09090b] px-3 text-xs font-medium text-white/85 transition hover:border-white/30 hover:text-white"
              >
                Copy Invite Link
              </button>
              <button
                type="button"
                onClick={() => void handleLeaveRoom()}
                className="h-8 rounded-xl border border-rose-500/30 bg-rose-500/10 px-3 text-xs font-medium text-rose-200 transition hover:bg-rose-500/20"
              >
                Leave Room
              </button>
            </div>
          </div>

          {floatingReactions.length > 0 && (
            <div className="mt-3 flex flex-wrap items-center justify-center gap-1.5">
              {floatingReactions.map((rx) => (
                <span
                  key={rx.id}
                  className="inline-flex items-center gap-1 rounded-full border border-emerald-400/35 bg-emerald-500/15 px-2.5 py-0.5 text-[11px] font-medium text-emerald-100 animate-pulse"
                >
                  <span>{rx.emoji}</span>
                  <span>@{rx.username}</span>
                </span>
              ))}
            </div>
          )}

          {activeRoom.phase === "focus" && (
            <div className="mt-3 rounded-xl border border-emerald-400/20 bg-emerald-500/[0.06] px-3 py-2 text-center text-[11px] font-medium text-emerald-200/90">
              🟢 {activeRoom.members.length}{" "}
              {activeRoom.members.length === 1 ? "student" : "students"} locked in together ·{" "}
              {activeRoom.members.length * activeRoom.focus_minutes} collective focus min this block
            </div>
          )}

          <div className="py-7 text-center">
            <p
              className={`text-xs font-semibold tracking-widest uppercase ${
                activeRoom.phase === "break"
                  ? "text-emerald-300"
                  : activeRoom.phase === "focus"
                    ? "text-amber-300"
                    : "text-white/45"
              }`}
            >
              {activeRoom.phase === "focus"
                ? "🔥 Synced Focus Block"
                : activeRoom.phase === "break"
                  ? "☕ Synced Break"
                  : "⏸ Ready to Start"}
            </p>
            <p className="mt-2 font-mono text-5xl font-bold tracking-tight text-white tabular-nums sm:text-6xl">
              {formatMmSs(remainingSeconds)}
            </p>
            {activeRoom.phase !== "idle" && (
              <div className="mx-auto mt-4 h-1.5 w-full max-w-xs overflow-hidden rounded-full bg-white/10">
                <div
                  className={`h-full rounded-full transition-all duration-500 ${
                    activeRoom.phase === "break"
                      ? "bg-teal-400"
                      : "bg-emerald-400"
                  }`}
                  style={{
                    width: `${(() => {
                      const totalSecs = Math.max(
                        60,
                        (activeRoom.phase === "break"
                          ? activeRoom.break_minutes
                          : activeRoom.focus_minutes) * 60
                      );
                      return Math.min(
                        100,
                        Math.max(
                          2,
                          Math.round(((totalSecs - remainingSeconds) / totalSecs) * 100)
                        )
                      );
                    })()}%`,
                  }}
                />
              </div>
            )}
          </div>

          {hasFinishedFocusBlock && (
            <div className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-emerald-400/40 bg-emerald-500/15 p-3.5 text-xs">
              <span className="font-semibold text-emerald-100">
                🎉 Synced {activeRoom.focus_minutes}m focus block finished! Save it
                to your Study History?
              </span>
              <button
                type="button"
                disabled={isSavingBlock}
                onClick={() => void handleLogCompletedBlock()}
                className="h-8 rounded-lg bg-white px-3.5 text-xs font-semibold text-black transition hover:bg-white/90 disabled:opacity-50"
              >
                {isSavingBlock ? "Saving..." : `Log ${activeRoom.focus_minutes}m Session`}
              </button>
            </div>
          )}

          {activeRoom.is_host ? (
            <div className="flex flex-wrap items-center justify-center gap-2 border-t border-white/[0.08] pt-4">
              <button
                type="button"
                onClick={() => void handleControlTimer("start_focus")}
                className="h-10 rounded-xl bg-white px-4 text-xs font-semibold text-black transition hover:bg-white/90 sm:text-sm"
              >
                ▶ Start {activeRoom.focus_minutes}m Focus
              </button>
              <button
                type="button"
                onClick={() => void handleControlTimer("start_break")}
                className="h-10 rounded-xl border border-emerald-500/35 bg-emerald-500/15 px-4 text-xs font-semibold text-emerald-200 transition hover:bg-emerald-500/25 sm:text-sm"
              >
                ☕ Start {activeRoom.break_minutes}m Break
              </button>
              <button
                type="button"
                onClick={() => void handleControlTimer("reset")}
                className="h-10 rounded-xl border border-white/15 px-4 text-xs font-medium text-white/75 transition hover:text-white sm:text-sm"
              >
                Reset
              </button>
            </div>
          ) : (
            <p className="border-t border-white/[0.08] pt-3 text-center text-xs text-white/50">
              Synced to the room host&apos;s timer — stay locked in together!
            </p>
          )}

          {/* Room Vibe Soundscape Quick-Strip (local audio, zero DB writes) */}
          <div className="mt-4 flex flex-wrap items-center justify-center gap-1.5 border-t border-white/[0.06] pt-3">
            <span className="mr-1 text-[10px] font-semibold uppercase tracking-wider text-white/40">
              Vibe
            </span>
            {(
              [
                { id: "off", label: "Off", emoji: "🔇" },
                { id: "rain", label: "Rain", emoji: "🌧️" },
                { id: "lofi", label: "Lo-Fi", emoji: "🎹" },
                { id: "brown", label: "Brown", emoji: "🌊" },
                { id: "library", label: "Library", emoji: "📚" },
                { id: "fireplace", label: "Cozy", emoji: "🔥" },
              ] as Array<{ id: SoundscapeMode; label: string; emoji: string }>
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => handleSelectRoomVibe(opt.id)}
                className={`inline-flex h-7 items-center gap-1 rounded-full border px-2.5 text-[11px] font-medium transition ${
                  roomVibe === opt.id
                    ? "border-emerald-400/50 bg-emerald-500/15 text-emerald-200"
                    : "border-white/10 bg-[#09090b] text-white/55 hover:border-white/25 hover:text-white/85"
                }`}
              >
                <span>{opt.emoji}</span>
                <span>{opt.label}</span>
              </button>
            ))}
          </div>
        </div>

        {/* MY CURRENT SUBJECT */}
        <form
          onSubmit={handleUpdateSubject}
          className="flex flex-wrap items-center gap-2 rounded-2xl border border-white/[0.08] bg-[#111113] p-4"
        >
          <input
            type="text"
            value={mySubjectInput}
            onChange={(e) => setMySubjectInput(e.target.value)}
            maxLength={60}
            placeholder="What are you studying? (e.g. Organic Chemistry)"
            className="h-9 min-w-[200px] flex-1 rounded-xl border border-white/10 bg-[#09090b] px-3 text-xs text-white outline-none focus:border-white/25 sm:text-sm"
          />
          <button
            type="submit"
            className="h-9 rounded-xl border border-white/15 bg-white/[0.06] px-3.5 text-xs font-semibold text-white transition hover:bg-white/[0.12]"
          >
            Update Subject
          </button>
        </form>

        {/* LIVE PARTICIPANTS */}
        <div className="rounded-2xl border border-white/[0.08] bg-[#111113] p-4 sm:p-5">
          <h3 className="text-sm font-semibold text-white">
            Students in Room ({activeRoom.members.length})
          </h3>
          <div className="mt-3 grid gap-2.5 sm:grid-cols-2">
            {activeRoom.members.map((m) => {
              const bundle = parseProfileEffectBundle(m.profile_effect);
              const effect = getProfileEffectById(
                bundle.effectPref === "none" || bundle.effectPref === "auto"
                  ? null
                  : bundle.effectPref
              );
              return (
                <div
                  key={m.user_id}
                  className="flex items-center gap-3 rounded-xl border border-white/[0.08] bg-[#09090b] p-3"
                >
                  <UserAvatar
                    avatarUrl={m.avatar_url}
                    name={m.username}
                    size="sm"
                    effectId={effect?.id ?? null}
                  />
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="truncate font-mono text-xs font-bold text-white sm:text-sm">
                        @{m.username}
                      </span>
                      {m.is_pro && <ProBadge size="xs" />}
                      {m.is_host && (
                        <span className="rounded-full border border-amber-400/35 bg-amber-400/15 px-1.5 py-0 text-[9px] font-bold text-amber-200 uppercase">
                          Host
                        </span>
                      )}
                      {m.is_self && (
                        <span className="rounded-full bg-white/15 px-1.5 py-0 text-[9px] font-semibold text-white">
                          You
                        </span>
                      )}
                    </div>
                    <p className="mt-0.5 truncate text-[11px] text-white/55">
                      {m.subject ? `Studying ${m.subject}` : "Locked in"}
                    </p>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </section>
    );
  }

  return (
    <section className="mt-5 space-y-4 sm:mt-7">
      {/* JOIN BY CODE + CREATE ROOM */}
      <div className="grid gap-4 lg:grid-cols-2">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void handleJoinRoom(joinCodeInput);
          }}
          className="rounded-2xl border border-white/[0.08] bg-[#111113] p-4 sm:p-5"
        >
          <h2 className="text-base font-bold text-white">Join a Study Room</h2>
          <p className="mt-0.5 text-xs text-white/55">
            Enter a 6-character room invite code to sync timers with friends.
          </p>

          <div className="mt-3 flex items-center gap-2">
            <input
              type="text"
              value={joinCodeInput}
              onChange={(e) =>
                setJoinCodeInput(e.target.value.toUpperCase().replace(/\s+/g, ""))
              }
              maxLength={8}
              placeholder="e.g. X7K9M2"
              className="h-10 min-w-0 flex-1 rounded-xl border border-white/10 bg-[#09090b] px-3.5 font-mono text-sm uppercase tracking-widest text-white outline-none focus:border-white/25"
            />
            <button
              type="submit"
              disabled={isBusy || !joinCodeInput.trim()}
              className="h-10 shrink-0 rounded-xl bg-white px-4 text-xs font-semibold text-black transition hover:bg-white/90 disabled:opacity-45 sm:text-sm"
            >
              Join
            </button>
          </div>
        </form>

        <form
          onSubmit={handleCreateRoom}
          className="rounded-2xl border border-white/[0.08] bg-[#111113] p-4 sm:p-5"
        >
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-base font-bold text-white">
              Create Synced Room
            </h2>
            <div className="inline-flex rounded-lg border border-white/10 bg-[#09090b] p-0.5 text-[11px]">
              <button
                type="button"
                onClick={() => setIsPublicRoom(true)}
                className={`rounded-md px-2.5 py-1 font-medium transition ${
                  isPublicRoom ? "bg-white text-black" : "text-white/60"
                }`}
              >
                Public
              </button>
              <button
                type="button"
                onClick={() => setIsPublicRoom(false)}
                className={`rounded-md px-2.5 py-1 font-medium transition ${
                  !isPublicRoom ? "bg-white text-black" : "text-white/60"
                }`}
              >
                Private
              </button>
            </div>
          </div>

          <div className="mt-3 grid gap-2.5 sm:grid-cols-2">
            <input
              type="text"
              value={roomNameInput}
              onChange={(e) => setRoomNameInput(e.target.value)}
              maxLength={60}
              placeholder="Room name (e.g. Late Night Grind)"
              className="h-10 rounded-xl border border-white/10 bg-[#09090b] px-3 text-xs text-white outline-none focus:border-white/25 sm:text-sm"
            />
            <input
              type="text"
              value={mySubjectInput}
              onChange={(e) => setMySubjectInput(e.target.value)}
              maxLength={60}
              placeholder="Your subject (optional)"
              className="h-10 rounded-xl border border-white/10 bg-[#09090b] px-3 text-xs text-white outline-none focus:border-white/25 sm:text-sm"
            />
          </div>

          <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-1.5">
              {ROOM_PRESETS.map((p, idx) => (
                <button
                  key={p.label}
                  type="button"
                  onClick={() => setPresetIdx(idx)}
                  className={`h-8 rounded-lg border px-2.5 text-xs font-semibold transition ${
                    presetIdx === idx
                      ? "border-emerald-400/45 bg-emerald-500/15 text-emerald-200"
                      : "border-white/10 bg-[#09090b] text-white/65 hover:text-white"
                  }`}
                >
                  {p.label}
                </button>
              ))}
            </div>

            <button
              type="submit"
              disabled={isBusy}
              className="h-9 rounded-xl bg-white px-4 text-xs font-semibold text-black transition hover:bg-white/90 disabled:opacity-50"
            >
              {isBusy ? "Creating..." : "+ Start Room"}
            </button>
          </div>
        </form>
      </div>

      {/* PUBLIC STUDY ROOMS LIST */}
      <div className="rounded-2xl border border-white/[0.08] bg-[#111113] p-4 sm:p-5">
        <div className="flex items-center justify-between gap-2">
          <div>
            <h3 className="text-base font-semibold text-white">
              Live Public Study Rooms
            </h3>
            <p className="text-xs text-white/50">
              Jump into an active Pomodoro session with other StudyTracker
              students.
            </p>
          </div>
          <button
            type="button"
            onClick={() => void refreshPublicRooms()}
            className="h-8 rounded-lg border border-white/15 bg-[#09090b] px-3 text-xs font-medium text-white/80 transition hover:border-white/30"
          >
            Refresh
          </button>
        </div>

        <div className="mt-3.5 space-y-2.5">
          {isLoadingRooms ? (
            <p className="text-xs text-white/45">Loading active rooms...</p>
          ) : publicRooms.length === 0 ? (
            <p className="rounded-xl border border-white/[0.06] bg-[#09090b] p-4 text-center text-xs text-white/50">
              No active public rooms right now — create one above to study with
              others!
            </p>
          ) : (
            publicRooms.map((room) => (
              <div
                key={room.id}
                className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-white/[0.08] bg-[#09090b] px-4 py-3"
              >
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <p className="truncate text-sm font-semibold text-white">
                      {room.name}
                    </p>
                    <span className="rounded-full border border-white/12 bg-white/[0.05] px-2 py-0.5 text-[10px] font-medium text-white/70">
                      {room.focus_minutes}m / {room.break_minutes}m
                    </span>
                    {room.phase === "focus" && (
                      <span className="rounded-full border border-emerald-500/35 bg-emerald-500/15 px-2 py-0.5 text-[10px] font-semibold text-emerald-300">
                        🔥 Focusing
                      </span>
                    )}
                  </div>
                  <p className="mt-0.5 text-[11px] text-white/50">
                    Hosted by @{room.host_username} &middot; {room.member_count}{" "}
                    {room.member_count === 1 ? "student" : "students"}
                  </p>
                </div>

                <button
                  type="button"
                  disabled={isBusy}
                  onClick={() => void handleJoinRoom(room.code)}
                  className="h-8 shrink-0 rounded-lg bg-white px-3.5 text-xs font-semibold text-black transition hover:bg-white/90 disabled:opacity-50"
                >
                  Join Room
                </button>
              </div>
            ))
          )}
        </div>
      </div>
    </section>
  );
}
