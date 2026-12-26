import { supabase } from "@/lib/supabase";

export type StudyRoomPhase = "idle" | "focus" | "break";

export interface StudyRoomMember {
  user_id: string;
  username: string;
  avatar_url: string | null;
  profile_effect: string | null;
  is_pro: boolean;
  subject: string | null;
  joined_at: string;
  last_seen_at: string;
  is_host: boolean;
  is_self: boolean;
}

export interface StudyRoomState {
  id: string;
  code: string;
  name: string;
  host_id: string;
  is_host: boolean;
  is_public: boolean;
  phase: StudyRoomPhase;
  focus_minutes: number;
  break_minutes: number;
  phase_started_at: string | null;
  phase_ends_at: string | null;
  server_now: string;
  members: StudyRoomMember[];
}

export interface PublicStudyRoomSummary {
  id: string;
  code: string;
  name: string;
  phase: StudyRoomPhase;
  focus_minutes: number;
  break_minutes: number;
  phase_ends_at: string | null;
  host_username: string;
  member_count: number;
}

function isRpcMissing(message: string): boolean {
  const lower = message.toLowerCase();
  return (
    lower.includes("could not find the function") ||
    lower.includes("does not exist") ||
    lower.includes("schema cache") ||
    lower.includes("42883") ||
    lower.includes("study_rooms")
  );
}

export async function listPublicStudyRooms(): Promise<{
  ok: boolean;
  rooms: PublicStudyRoomSummary[];
  schemaMissing?: boolean;
  error?: string;
}> {
  try {
    const { data, error } = await supabase.rpc("list_public_study_rooms");
    if (error) {
      return {
        ok: false,
        rooms: [],
        schemaMissing: isRpcMissing(error.message),
        error: error.message,
      };
    }
    const payload = data as {
      ok?: boolean;
      rooms?: PublicStudyRoomSummary[];
      error?: string;
    } | null;
    if (!payload?.ok) {
      return {
        ok: false,
        rooms: [],
        error: payload?.error || "Could not load study rooms.",
      };
    }
    return {
      ok: true,
      rooms: Array.isArray(payload.rooms) ? payload.rooms : [],
    };
  } catch {
    return { ok: false, rooms: [], error: "Network error loading study rooms." };
  }
}

export async function createStudyRoom(options: {
  name: string;
  isPublic: boolean;
  focusMinutes: number;
  breakMinutes: number;
  subject?: string;
}): Promise<{
  ok: boolean;
  room?: StudyRoomState;
  schemaMissing?: boolean;
  error?: string;
}> {
  try {
    const { data, error } = await supabase.rpc("create_study_room", {
      p_name: options.name,
      p_is_public: options.isPublic,
      p_focus_minutes: options.focusMinutes,
      p_break_minutes: options.breakMinutes,
      p_subject: options.subject?.trim() || null,
    });
    if (error) {
      return {
        ok: false,
        schemaMissing: isRpcMissing(error.message),
        error: error.message,
      };
    }
    const payload = data as {
      ok?: boolean;
      room?: StudyRoomState;
      error?: string;
    } | null;
    if (!payload?.ok || !payload.room) {
      return {
        ok: false,
        error: payload?.error || "Could not create study room.",
      };
    }
    return { ok: true, room: payload.room };
  } catch {
    return { ok: false, error: "Network error creating room." };
  }
}

export async function joinStudyRoom(
  code: string,
  subject?: string
): Promise<{
  ok: boolean;
  room?: StudyRoomState;
  schemaMissing?: boolean;
  error?: string;
}> {
  try {
    const { data, error } = await supabase.rpc("join_study_room", {
      p_code: code.trim().toUpperCase(),
      p_subject: subject?.trim() || null,
    });
    if (error) {
      return {
        ok: false,
        schemaMissing: isRpcMissing(error.message),
        error: error.message,
      };
    }
    const payload = data as {
      ok?: boolean;
      room?: StudyRoomState;
      error?: string;
    } | null;
    if (!payload?.ok || !payload.room) {
      return {
        ok: false,
        error: payload?.error || "Could not join study room.",
      };
    }
    return { ok: true, room: payload.room };
  } catch {
    return { ok: false, error: "Network error joining room." };
  }
}

export async function fetchStudyRoomState(
  roomId: string,
  viewerId: string
): Promise<{
  ok: boolean;
  room?: StudyRoomState;
  error?: string;
}> {
  try {
    const fiveMinAgoIso = new Date(Date.now() - 5 * 60 * 1000).toISOString();
    const [roomRes, membersRes] = await Promise.all([
      supabase
        .from("study_rooms")
        .select(
          "id, code, name, host_id, is_public, phase, focus_minutes, break_minutes, phase_started_at, phase_ends_at"
        )
        .eq("id", roomId)
        .maybeSingle(),
      supabase
        .from("study_room_members")
        .select("user_id, subject, joined_at, last_seen_at")
        .eq("room_id", roomId)
        .gte("last_seen_at", fiveMinAgoIso)
        .order("joined_at", { ascending: true }),
    ]);

    if (roomRes.error) {
      return { ok: false, error: roomRes.error.message };
    }
    if (!roomRes.data) {
      return { ok: false, error: "Room closed." };
    }

    const memberRows = Array.isArray(membersRes.data) ? membersRes.data : [];
    const memberIds = Array.from(
      new Set(
        memberRows
          .map((m) => (m as { user_id?: string }).user_id)
          .filter((id): id is string => Boolean(id))
      )
    );

    const profileById = new Map<
      string,
      {
        username?: string | null;
        avatar_url?: string | null;
        profile_effect?: string | null;
        plan?: string | null;
        is_comped?: boolean | null;
        premium_expires_at?: string | null;
      }
    >();

    if (memberIds.length > 0) {
      const profilesRes = await supabase
        .from("profiles")
        .select(
          "user_id, username, avatar_url, profile_effect, plan, is_comped, premium_expires_at"
        )
        .in("user_id", memberIds);

      if (!profilesRes.error && Array.isArray(profilesRes.data)) {
        for (const p of profilesRes.data as Array<{
          user_id: string;
          username?: string | null;
          avatar_url?: string | null;
          profile_effect?: string | null;
          plan?: string | null;
          is_comped?: boolean | null;
          premium_expires_at?: string | null;
        }>) {
          profileById.set(p.user_id, p);
        }
      }
    }

    const room = roomRes.data as {
      id: string;
      code: string;
      name: string;
      host_id: string;
      is_public: boolean;
      phase: StudyRoomPhase;
      focus_minutes: number;
      break_minutes: number;
      phase_started_at: string | null;
      phase_ends_at: string | null;
    };

    const nowMs = Date.now();
    const members: StudyRoomMember[] = memberRows.map((raw) => {
      const m = raw as {
        user_id: string;
        subject: string | null;
        joined_at: string;
        last_seen_at: string;
      };
      const p = profileById.get(m.user_id);
      const expMs = p?.premium_expires_at ? Date.parse(p.premium_expires_at) : NaN;
      const isPro = Boolean(
        p &&
          (p.plan === "pro" ||
            p.is_comped ||
            (Number.isFinite(expMs) && expMs > nowMs))
      );
      const cleanName = typeof p?.username === "string" ? p.username.trim() : "";
      return {
        user_id: m.user_id,
        username: cleanName || `student_${m.user_id.slice(0, 4)}`,
        avatar_url: p?.avatar_url ?? null,
        profile_effect: p?.profile_effect ?? null,
        is_pro: isPro,
        subject: m.subject ?? null,
        joined_at: m.joined_at,
        last_seen_at: m.last_seen_at,
        is_host: m.user_id === room.host_id,
        is_self: m.user_id === viewerId,
      };
    });

    return {
      ok: true,
      room: {
        id: room.id,
        code: room.code,
        name: room.name,
        host_id: room.host_id,
        is_host: room.host_id === viewerId,
        is_public: Boolean(room.is_public),
        phase: room.phase,
        focus_minutes: room.focus_minutes,
        break_minutes: room.break_minutes,
        phase_started_at: room.phase_started_at ?? null,
        phase_ends_at: room.phase_ends_at ?? null,
        server_now: new Date(nowMs).toISOString(),
        members,
      },
    };
  } catch {
    return { ok: false, error: "Network error loading room." };
  }
}

export async function heartbeatStudyRoom(
  roomId: string,
  subject?: string | null
): Promise<{
  ok: boolean;
  room?: StudyRoomState;
  error?: string;
}> {
  try {
    const { data, error } = await supabase.rpc("heartbeat_study_room", {
      p_room_id: roomId,
      p_subject: subject !== undefined ? subject?.trim() || "" : null,
    });
    if (error) {
      return { ok: false, error: error.message };
    }
    const payload = data as {
      ok?: boolean;
      room?: StudyRoomState;
      error?: string;
    } | null;
    if (!payload?.ok || !payload.room) {
      return { ok: false, error: payload?.error || "Room unavailable." };
    }
    return { ok: true, room: payload.room };
  } catch {
    return { ok: false, error: "Network error syncing room." };
  }
}

export async function leaveStudyRoom(roomId: string): Promise<void> {
  try {
    await supabase.rpc("leave_study_room", { p_room_id: roomId });
  } catch {
    // Ignore errors on leave
  }
}

export async function controlStudyRoomTimer(
  roomId: string,
  action: "start_focus" | "start_break" | "reset",
  focusMinutes?: number,
  breakMinutes?: number
): Promise<{
  ok: boolean;
  room?: StudyRoomState;
  error?: string;
}> {
  try {
    const { data, error } = await supabase.rpc("control_study_room_timer", {
      p_room_id: roomId,
      p_action: action,
      p_focus_minutes: focusMinutes ?? null,
      p_break_minutes: breakMinutes ?? null,
    });
    if (error) {
      return { ok: false, error: error.message };
    }
    const payload = data as {
      ok?: boolean;
      room?: StudyRoomState;
      error?: string;
    } | null;
    if (!payload?.ok || !payload.room) {
      return { ok: false, error: payload?.error || "Could not update timer." };
    }
    return { ok: true, room: payload.room };
  } catch {
    return { ok: false, error: "Network error controlling timer." };
  }
}
