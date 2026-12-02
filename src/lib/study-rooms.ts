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
