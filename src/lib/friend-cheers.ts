import { supabase } from "@/lib/supabase";

export type FriendCheerPreset = {
  emoji: string;
  message: string;
};

export const FRIEND_CHEER_PRESETS: FriendCheerPreset[] = [
  { emoji: "🔥", message: "Keep going!" },
  { emoji: "👏", message: "Great session!" },
  { emoji: "⚡", message: "Unstoppable!" },
  { emoji: "📚", message: "You got this!" },
];

const CHEER_COOLDOWN_MS = 60 * 1000;
const CHEER_COOLDOWN_PREFIX = "studytracker_cheer_sent_v1_";

export function getCheerCooldownRemainingSec(recipientId: string): number {
  if (typeof window === "undefined") return 0;
  try {
    const raw = window.localStorage.getItem(
      `${CHEER_COOLDOWN_PREFIX}${recipientId}`
    );
    if (!raw) return 0;
    const diff = CHEER_COOLDOWN_MS - (Date.now() - Number(raw));
    return diff > 0 ? Math.ceil(diff / 1000) : 0;
  } catch {
    return 0;
  }
}

function recordCheerSent(recipientId: string): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(
      `${CHEER_COOLDOWN_PREFIX}${recipientId}`,
      String(Date.now())
    );
  } catch {
    // Ignore storage errors
  }
}

export async function sendFriendCheer({
  senderId,
  recipientId,
  emoji,
  message,
  subject,
}: {
  senderId: string;
  recipientId: string;
  emoji: string;
  message: string;
  subject?: string | null;
}): Promise<{ ok: boolean; setupRequired?: boolean; error?: string }> {
  const remaining = getCheerCooldownRemainingSec(recipientId);
  if (remaining > 0) {
    return {
      ok: false,
      error: `Please wait ${remaining}s before cheering this friend again.`,
    };
  }

  const { error } = await supabase.from("friend_cheers").insert({
    sender_id: senderId,
    recipient_id: recipientId,
    emoji: emoji.slice(0, 8),
    message: message.slice(0, 120),
    subject: subject ? subject.slice(0, 80) : null,
  });

  if (error) {
    const lower = error.message.toLowerCase();
    if (
      error.code === "42P01" ||
      lower.includes("friend_cheers") ||
      lower.includes("does not exist")
    ) {
      return {
        ok: false,
        setupRequired: true,
        error: "Friend cheers SQL migration hasn't been run in Supabase yet.",
      };
    }
    return { ok: false, error: error.message };
  }

  recordCheerSent(recipientId);
  return { ok: true };
}
