import { createClient, type User } from "@supabase/supabase-js";

export const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!,
  {
    auth: {
      persistSession: true,
      autoRefreshToken: true,
      detectSessionInUrl: true,
    },
  }
);

function readPersistedOfflineUser(): User | null {
  if (typeof window === "undefined") return null;
  try {
    for (let i = 0; i < window.localStorage.length; i += 1) {
      const key = window.localStorage.key(i);
      if (!key || !/^sb-.*-auth-token$/.test(key)) continue;
      const raw = window.localStorage.getItem(key);
      if (!raw) continue;
      const parsed = JSON.parse(raw) as {
        user?: unknown;
        currentSession?: { user?: unknown };
      };
      const candidate =
        (parsed?.user as User | undefined) ??
        (parsed?.currentSession?.user as User | undefined);
      if (
        candidate &&
        typeof candidate === "object" &&
        typeof candidate.id === "string" &&
        candidate.id.length > 0
      ) {
        return candidate;
      }
    }
  } catch {
    // Ignore storage / JSON parse errors
  }
  return null;
}

/**
 * Reads the locally cached Supabase session (< 1ms) before falling back to a
 * network auth.getUser() check or persisted offline token when disconnected.
 * Postgres RLS still verifies the signed JWT on every database request.
 */
export async function getFastSessionUser(): Promise<User | null> {
  const isOffline =
    typeof navigator !== "undefined" && navigator.onLine === false;

  if (isOffline) {
    const offlineUser = readPersistedOfflineUser();
    if (offlineUser) return offlineUser;
    try {
      const {
        data: { session },
      } = await supabase.auth.getSession();
      if (session?.user) return session.user;
    } catch {
      // Ignore network errors while offline
    }
    return null;
  }

  try {
    const {
      data: { session },
    } = await supabase.auth.getSession();
    if (session?.user) {
      return session.user;
    }

    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (user) {
      return user;
    }
  } catch {
    // Network/timeout while online — fall back to local persisted user
  }

  return readPersistedOfflineUser();
}
