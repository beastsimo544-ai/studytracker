import { isProfileRowPro } from "@/lib/billing";
import {
  normalizeStudyField,
  validateAndNormalizeResourceUrl,
  type ResourcePlatform,
  type StudyFieldId,
} from "@/lib/course-hub-math";
import { sanitizeText } from "@/lib/sanitize";
import { supabase } from "@/lib/supabase";

export * from "@/lib/course-hub-math";

export const COURSE_PROFILE_UPDATED_EVENT =
  "studytracker:course-profile-updated";

export type UserCourseProfile = {
  studyField: StudyFieldId | null;
  studyMajor: string | null;
  notionUrl: string | null;
};

export type CourseResourceItem = {
  id: number;
  userId: string;
  authorUsername: string;
  authorAvatarUrl: string | null;
  authorIsPro: boolean;
  studyField: StudyFieldId;
  subject: string;
  title: string;
  description: string;
  url: string;
  platform: ResourcePlatform;
  upvotesCount: number;
  hasUpvoted: boolean;
  createdAt: string;
};

export type CourseClassmate = {
  userId: string;
  username: string;
  avatarUrl: string | null;
  studyMajor: string | null;
  notionUrl: string | null;
  isPro: boolean;
  isStudyingNow: boolean;
  studyingSubject: string | null;
};

const COURSE_PROFILE_CACHE_PREFIX = "studytracker_course_profile_v1_";
const MAX_LIVE_SESSION_MS = 6 * 60 * 60 * 1000;

function isMissingSchemaError(
  error: { code?: string; message?: string } | null | undefined
): boolean {
  if (!error) return false;
  const code = String(error.code || "");
  const msg = String(error.message || "").toLowerCase();
  return (
    code === "42703" ||
    code === "42P01" ||
    code === "PGRST204" ||
    code === "PGRST205" ||
    msg.includes("does not exist") ||
    msg.includes("schema cache") ||
    msg.includes("could not find")
  );
}

export function loadLocalCourseProfile(userId: string): UserCourseProfile {
  if (typeof window === "undefined" || !userId) {
    return { studyField: null, studyMajor: null, notionUrl: null };
  }
  try {
    const raw = window.localStorage.getItem(
      `${COURSE_PROFILE_CACHE_PREFIX}${userId}`
    );
    if (!raw) return { studyField: null, studyMajor: null, notionUrl: null };
    const parsed = JSON.parse(raw) as Partial<UserCourseProfile>;
    return {
      studyField: normalizeStudyField(parsed.studyField),
      studyMajor:
        typeof parsed.studyMajor === "string" && parsed.studyMajor.trim()
          ? parsed.studyMajor.trim().slice(0, 60)
          : null,
      notionUrl:
        typeof parsed.notionUrl === "string" && parsed.notionUrl.trim()
          ? parsed.notionUrl.trim().slice(0, 500)
          : null,
    };
  } catch {
    return { studyField: null, studyMajor: null, notionUrl: null };
  }
}

export function saveLocalCourseProfile(
  userId: string,
  profile: UserCourseProfile
): void {
  if (typeof window === "undefined" || !userId) return;
  try {
    window.localStorage.setItem(
      `${COURSE_PROFILE_CACHE_PREFIX}${userId}`,
      JSON.stringify(profile)
    );
  } catch {
    // Ignore storage quota errors
  }
}

export function dispatchCourseProfileUpdated(
  userId: string,
  profile: UserCourseProfile
): void {
  if (typeof window === "undefined") return;
  window.dispatchEvent(
    new CustomEvent(COURSE_PROFILE_UPDATED_EVENT, {
      detail: { userId, ...profile },
    })
  );
}

export async function loadUserCourseProfile(
  userId: string
): Promise<UserCourseProfile> {
  const local = loadLocalCourseProfile(userId);
  if (!userId) return local;

  try {
    const { data, error } = await supabase
      .from("profiles")
      .select("study_field, study_major, notion_url")
      .eq("user_id", userId)
      .maybeSingle();

    if (error || !data) {
      return local;
    }

    const row = data as {
      study_field?: string | null;
      study_major?: string | null;
      notion_url?: string | null;
    };
    const resolved: UserCourseProfile = {
      studyField: normalizeStudyField(row.study_field) ?? local.studyField,
      studyMajor:
        typeof row.study_major === "string" && row.study_major.trim()
          ? row.study_major.trim().slice(0, 60)
          : row.study_major === null
            ? null
            : local.studyMajor,
      notionUrl:
        typeof row.notion_url === "string" && row.notion_url.trim()
          ? row.notion_url.trim().slice(0, 500)
          : row.notion_url === null
            ? null
            : local.notionUrl,
    };
    saveLocalCourseProfile(userId, resolved);
    return resolved;
  } catch {
    return local;
  }
}

export async function saveUserCourseProfile(
  userId: string,
  input: {
    studyField: StudyFieldId | null;
    studyMajor: string | null;
    notionUrl: string | null;
  }
): Promise<{
  ok: boolean;
  profile: UserCourseProfile;
  error?: string;
  schemaMissing?: boolean;
}> {
  const cleanField = normalizeStudyField(input.studyField);
  const cleanMajor = input.studyMajor
    ? sanitizeText(input.studyMajor, 60) || null
    : null;

  let cleanNotionUrl: string | null = null;
  const rawNotion = (input.notionUrl || "").trim();
  if (rawNotion) {
    const validated = validateAndNormalizeResourceUrl(rawNotion);
    if (!validated.ok) {
      return {
        ok: false,
        profile: loadLocalCourseProfile(userId),
        error: validated.error,
      };
    }
    cleanNotionUrl = validated.url;
  }

  const nextProfile: UserCourseProfile = {
    studyField: cleanField,
    studyMajor: cleanMajor,
    notionUrl: cleanNotionUrl,
  };

  saveLocalCourseProfile(userId, nextProfile);
  dispatchCourseProfileUpdated(userId, nextProfile);

  const { error } = await supabase
    .from("profiles")
    .update({
      study_field: cleanField,
      study_major: cleanMajor,
      notion_url: cleanNotionUrl,
    })
    .eq("user_id", userId);

  if (error) {
    if (isMissingSchemaError(error)) {
      return {
        ok: false,
        profile: nextProfile,
        schemaMissing: true,
        error:
          "Saved locally — run the latest Course Hub SQL migration in Supabase to sync across devices.",
      };
    }
    return {
      ok: false,
      profile: nextProfile,
      error: error.message,
    };
  }

  return { ok: true, profile: nextProfile };
}

export async function fetchCourseResources(options: {
  studyField?: StudyFieldId | null;
  userId?: string | null;
  limit?: number;
}): Promise<{
  resources: CourseResourceItem[];
  setupRequired: boolean;
}> {
  const limit = Math.max(1, Math.min(options.limit ?? 80, 150));

  let query = supabase
    .from("course_resources")
    .select(
      "id, user_id, study_field, subject, title, description, url, platform, upvotes_count, created_at"
    )
    .order("upvotes_count", { ascending: false })
    .order("created_at", { ascending: false })
    .limit(limit);

  if (options.studyField) {
    query = query.eq("study_field", options.studyField);
  }

  const { data: rows, error } = await query;

  if (error) {
    if (isMissingSchemaError(error)) {
      return { resources: [], setupRequired: true };
    }
    return { resources: [], setupRequired: false };
  }

  const rawList = (rows || []) as Array<{
    id: number;
    user_id: string;
    study_field: string;
    subject: string | null;
    title: string;
    description: string | null;
    url: string;
    platform: string | null;
    upvotes_count: number | null;
    created_at: string;
  }>;

  if (rawList.length === 0) {
    return { resources: [], setupRequired: false };
  }

  const authorIds = Array.from(new Set(rawList.map((r) => r.user_id)));
  const resourceIds = rawList.map((r) => r.id);

  const [profilesRes, upvotesRes] = await Promise.all([
    supabase
      .from("profiles")
      .select("user_id, username, avatar_url, plan, is_comped, premium_expires_at")
      .in("user_id", authorIds),
    options.userId
      ? supabase
          .from("course_resource_upvotes")
          .select("resource_id")
          .eq("user_id", options.userId)
          .in("resource_id", resourceIds)
      : Promise.resolve({ data: [], error: null }),
  ]);

  const profileMap = new Map<
    string,
    { username: string; avatarUrl: string | null; isPro: boolean }
  >();
  if (!profilesRes.error && Array.isArray(profilesRes.data)) {
    for (const p of profilesRes.data as Array<{
      user_id: string;
      username: string | null;
      avatar_url?: string | null;
      plan?: string | null;
      is_comped?: boolean | null;
      premium_expires_at?: string | null;
    }>) {
      profileMap.set(p.user_id, {
        username: (p.username || "").trim() || "student",
        avatarUrl: p.avatar_url ?? null,
        isPro: isProfileRowPro(p),
      });
    }
  }

  const upvotedSet = new Set<number>();
  if (!upvotesRes.error && Array.isArray(upvotesRes.data)) {
    for (const row of upvotesRes.data as Array<{ resource_id: number }>) {
      upvotedSet.add(Number(row.resource_id));
    }
  }

  const resources: CourseResourceItem[] = [];
  for (const row of rawList) {
    const validated = validateAndNormalizeResourceUrl(row.url);
    if (!validated.ok) continue;

    const author = profileMap.get(row.user_id);
    const field = normalizeStudyField(row.study_field) ?? "other";
    const resolvedPlatform = validated.platform;

    resources.push({
      id: Number(row.id),
      userId: row.user_id,
      authorUsername: author?.username || "student",
      authorAvatarUrl: author?.avatarUrl ?? null,
      authorIsPro: author?.isPro ?? false,
      studyField: field,
      subject: sanitizeText(row.subject || "", 60),
      title: sanitizeText(row.title || "", 120),
      description: sanitizeText(row.description || "", 280),
      url: validated.url,
      platform: resolvedPlatform,
      upvotesCount: Math.max(0, Number(row.upvotes_count) || 0),
      hasUpvoted: upvotedSet.has(Number(row.id)),
      createdAt: row.created_at,
    });
  }

  return { resources, setupRequired: false };
}

export async function createCourseResource(
  userId: string,
  input: {
    studyField: StudyFieldId;
    subject: string;
    title: string;
    description: string;
    url: string;
  }
): Promise<{ ok: boolean; error?: string; setupRequired?: boolean }> {
  const cleanField = normalizeStudyField(input.studyField);
  if (!cleanField) {
    return { ok: false, error: "Please choose a course field." };
  }

  const cleanTitle = sanitizeText(input.title, 120);
  if (cleanTitle.length < 2) {
    return {
      ok: false,
      error: "Please enter a short descriptive title (at least 2 characters).",
    };
  }

  const validated = validateAndNormalizeResourceUrl(input.url);
  if (!validated.ok) {
    return { ok: false, error: validated.error };
  }

  const cleanSubject = sanitizeText(input.subject, 60);
  const cleanDescription = sanitizeText(input.description, 280);

  const { error } = await supabase.from("course_resources").insert({
    user_id: userId,
    study_field: cleanField,
    subject: cleanSubject,
    title: cleanTitle,
    description: cleanDescription,
    url: validated.url,
    platform: validated.platform,
  });

  if (error) {
    if (isMissingSchemaError(error)) {
      return {
        ok: false,
        setupRequired: true,
        error:
          "Course Hub database table is not installed yet. Run the migration SQL first.",
      };
    }
    return { ok: false, error: error.message };
  }

  return { ok: true };
}

export async function deleteCourseResource(
  resourceId: number
): Promise<{ ok: boolean; error?: string }> {
  const { error } = await supabase
    .from("course_resources")
    .delete()
    .eq("id", resourceId);

  if (error) {
    return { ok: false, error: error.message };
  }
  return { ok: true };
}

export async function toggleCourseResourceUpvote(
  resourceId: number,
  userId: string,
  currentlyUpvoted: boolean
): Promise<{ ok: boolean; error?: string }> {
  if (currentlyUpvoted) {
    const { error } = await supabase
      .from("course_resource_upvotes")
      .delete()
      .eq("resource_id", resourceId)
      .eq("user_id", userId);
    return error ? { ok: false, error: error.message } : { ok: true };
  }

  const { error } = await supabase.from("course_resource_upvotes").insert({
    resource_id: resourceId,
    user_id: userId,
  });
  if (error && error.code === "23505") {
    return { ok: true };
  }
  return error ? { ok: false, error: error.message } : { ok: true };
}

export async function fetchClassmatesByField(
  studyField: StudyFieldId,
  excludeUserId: string
): Promise<{ classmates: CourseClassmate[]; setupRequired: boolean }> {
  const { data, error } = await supabase
    .from("profiles")
    .select(
      "user_id, username, avatar_url, study_major, notion_url, studying_subject, studying_started_at, plan, is_comped, premium_expires_at"
    )
    .eq("study_field", studyField)
    .neq("user_id", excludeUserId)
    .limit(24);

  if (error) {
    if (isMissingSchemaError(error)) {
      return { classmates: [], setupRequired: true };
    }
    return { classmates: [], setupRequired: false };
  }

  const nowMs = Date.now();
  const classmates: CourseClassmate[] = [];

  for (const row of (data || []) as Array<{
    user_id: string;
    username: string | null;
    avatar_url?: string | null;
    study_major?: string | null;
    notion_url?: string | null;
    studying_subject?: string | null;
    studying_started_at?: string | null;
    plan?: string | null;
    is_comped?: boolean | null;
    premium_expires_at?: string | null;
  }>) {
    const username = (row.username || "").trim();
    if (!username) continue;

    let isStudyingNow = false;
    let studyingSubject: string | null = null;
    if (row.studying_subject && row.studying_started_at) {
      const startedMs = Date.parse(row.studying_started_at);
      if (
        Number.isFinite(startedMs) &&
        nowMs - startedMs >= -300_000 &&
        nowMs - startedMs <= MAX_LIVE_SESSION_MS
      ) {
        isStudyingNow = true;
        studyingSubject = row.studying_subject;
      }
    }

    const notionCheck = row.notion_url
      ? validateAndNormalizeResourceUrl(row.notion_url)
      : null;

    classmates.push({
      userId: row.user_id,
      username,
      avatarUrl: row.avatar_url ?? null,
      studyMajor:
        typeof row.study_major === "string" && row.study_major.trim()
          ? row.study_major.trim()
          : null,
      notionUrl: notionCheck?.ok ? notionCheck.url : null,
      isPro: isProfileRowPro(row),
      isStudyingNow,
      studyingSubject,
    });
  }

  classmates.sort((a, b) => {
    if (a.isStudyingNow !== b.isStudyingNow) {
      return a.isStudyingNow ? -1 : 1;
    }
    if (Boolean(a.notionUrl) !== Boolean(b.notionUrl)) {
      return a.notionUrl ? -1 : 1;
    }
    return a.username.localeCompare(b.username);
  });

  return { classmates, setupRequired: false };
}
