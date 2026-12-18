import {
  encodeDailyChampionQuote,
  parseDailyChampionQuote,
} from "@/lib/champion-quote";
import {
  encodeProfileEffectBundle,
  parseProfileEffectBundle,
} from "@/lib/profile-effects";
import { supabase } from "@/lib/supabase";

export const MEDIA_BUCKET = "user-media";
const MIGRATED_SESSION_PREFIX = "studytracker_media_migrated_v1_";

function dataUrlToBlob(
  dataUrl: string
): { blob: Blob; ext: string; mime: string } | null {
  const match = dataUrl.match(/^data:(image\/[a-z0-9.+-]+);base64,([\s\S]+)$/i);
  if (!match) return null;

  const mime = match[1].toLowerCase();
  const base64 = match[2];
  let ext = "webp";
  if (mime.includes("gif")) ext = "gif";
  else if (mime.includes("png")) ext = "png";
  else if (mime.includes("jpeg") || mime.includes("jpg")) ext = "jpg";

  try {
    const binary = atob(base64);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i += 1) {
      bytes[i] = binary.charCodeAt(i);
    }
    return {
      blob: new Blob([bytes], { type: mime }),
      ext,
      mime,
    };
  } catch {
    return null;
  }
}

/**
 * Uploads a client-compressed `data:image/...` URL to the public `user-media`
 * Supabase Storage bucket with 1-year CDN/browser caching.
 * Falls back gracefully to the original `imageUrl` if the bucket isn't ready yet.
 */
export async function uploadImageDataUrlToStorage(
  userId: string,
  category: "avatar" | "quote" | "effect",
  imageUrl: string
): Promise<string> {
  if (typeof window === "undefined" || !userId || !imageUrl.startsWith("data:image/")) {
    return imageUrl;
  }

  const parsed = dataUrlToBlob(imageUrl);
  if (!parsed) return imageUrl;

  const filePath = `${userId}/${category}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}.${parsed.ext}`;

  try {
    const { error } = await supabase.storage
      .from(MEDIA_BUCKET)
      .upload(filePath, parsed.blob, {
        contentType: parsed.mime,
        cacheControl: "31536000",
        upsert: true,
      });

    if (error) {
      return imageUrl;
    }

    const { data } = supabase.storage.from(MEDIA_BUCKET).getPublicUrl(filePath);
    if (data?.publicUrl && data.publicUrl.startsWith("https://")) {
      return data.publicUrl;
    }
    return imageUrl;
  } catch {
    return imageUrl;
  }
}

/**
 * Lazily migrates the signed-in user's own legacy Base64 images in `profiles`
 * into Supabase Storage and clears expired champion quote blobs so Postgres stays tiny.
 */
export async function migrateOwnBase64MediaToStorage(
  userId: string
): Promise<void> {
  if (typeof window === "undefined" || !userId) return;

  const flagKey = `${MIGRATED_SESSION_PREFIX}${userId}`;
  try {
    if (window.sessionStorage.getItem(flagKey) === "1") return;
    window.sessionStorage.setItem(flagKey, "1");
  } catch {
    // Continue even if sessionStorage is restricted
  }

  await new Promise((resolve) => window.setTimeout(resolve, 4000));

  try {
    const { data, error } = await supabase
      .from("profiles")
      .select("avatar_url, champion_quote, profile_effect")
      .eq("user_id", userId)
      .maybeSingle();

    if (error || !data) return;

    const updates: Record<string, string | null> = {};

    const rawAvatar =
      typeof data.avatar_url === "string" ? data.avatar_url : null;
    if (rawAvatar && rawAvatar.startsWith("data:image/")) {
      const uploaded = await uploadImageDataUrlToStorage(
        userId,
        "avatar",
        rawAvatar
      );
      if (uploaded.startsWith("https://")) {
        updates.avatar_url = uploaded;
      }
    }

    const rawQuote =
      typeof data.champion_quote === "string" ? data.champion_quote : null;
    if (rawQuote && rawQuote.trim().length > 0) {
      const parsedToday = parseDailyChampionQuote(rawQuote, true);
      if (!parsedToday.text) {
        // Quote belongs to a previous day -> purge stale blob immediately
        updates.champion_quote = null;
      } else if (
        parsedToday.imageUrl &&
        parsedToday.imageUrl.startsWith("data:image/")
      ) {
        const uploadedQuoteImg = await uploadImageDataUrlToStorage(
          userId,
          "quote",
          parsedToday.imageUrl
        );
        if (uploadedQuoteImg.startsWith("https://")) {
          updates.champion_quote = encodeDailyChampionQuote(
            parsedToday.text,
            uploadedQuoteImg
          );
        }
      }
    }

    const rawEffect =
      typeof data.profile_effect === "string" ? data.profile_effect : null;
    if (rawEffect && rawEffect.includes("data:image/")) {
      const bundle = parseProfileEffectBundle(rawEffect);
      if (
        bundle.customGifUrl &&
        bundle.customGifUrl.startsWith("data:image/")
      ) {
        const uploadedEffect = await uploadImageDataUrlToStorage(
          userId,
          "effect",
          bundle.customGifUrl
        );
        if (uploadedEffect.startsWith("https://")) {
          updates.profile_effect = encodeProfileEffectBundle(
            bundle.effectPref,
            uploadedEffect,
            bundle.profileQuote,
            {
              pref: bundle.nameplatePref,
              resolvedId: bundle.resolvedNameplateId,
            }
          );
        }
      }
    }

    if (Object.keys(updates).length > 0) {
      await supabase.from("profiles").update(updates).eq("user_id", userId);
    }
  } catch {
    // Non-critical background optimization
  }
}
