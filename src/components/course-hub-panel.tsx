"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import { useNotifications } from "@/components/notification-provider";
import { ProBadge } from "@/components/pro-gate-badge";
import UserAvatar from "@/components/user-avatar";
import {
  COURSE_PROFILE_UPDATED_EVENT,
  STUDY_FIELDS,
  createCourseResource,
  deleteCourseResource,
  fetchClassmatesByField,
  fetchCourseResources,
  formatCourseLabel,
  getResourcePlatformMeta,
  getStudyFieldMeta,
  loadUserCourseProfile,
  saveUserCourseProfile,
  toggleCourseResourceUpvote,
  validateAndNormalizeResourceUrl,
  type CourseClassmate,
  type CourseResourceItem,
  type StudyFieldId,
} from "@/lib/course-hub";

export default function CourseHubPanel({
  userId,
  isAdmin = false,
  friendUserIds,
  pendingUserIds,
  onSendFriendRequest,
}: {
  userId: string;
  isAdmin?: boolean;
  friendUserIds: Set<string>;
  pendingUserIds: Set<string>;
  onSendFriendRequest: (targetUserId: string) => Promise<void>;
}) {
  const { toast } = useNotifications();

  const [myField, setMyField] = useState<StudyFieldId | null>(null);
  const [myMajor, setMyMajor] = useState("");
  const [myNotionUrl, setMyNotionUrl] = useState("");
  const [isEditingCourse, setIsEditingCourse] = useState(false);
  const [isSavingCourse, setIsSavingCourse] = useState(false);

  const [filterScope, setFilterScope] = useState<"mine" | "all" | StudyFieldId>(
    "all"
  );
  const [searchQuery, setSearchQuery] = useState("");
  const [sortBy, setSortBy] = useState<"top" | "newest">("top");

  const [resources, setResources] = useState<CourseResourceItem[]>([]);
  const [classmates, setClassmates] = useState<CourseClassmate[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [setupRequired, setSetupRequired] = useState(false);

  const [showShareForm, setShowShareForm] = useState(false);
  const [shareField, setShareField] = useState<StudyFieldId>("computer_science");
  const [shareSubject, setShareSubject] = useState("");
  const [shareTitle, setShareTitle] = useState("");
  const [shareDescription, setShareDescription] = useState("");
  const [shareUrl, setShareUrl] = useState("");
  const [isSubmittingShare, setIsSubmittingShare] = useState(false);
  const [sendingRequestIds, setSendingRequestIds] = useState<Set<string>>(
    () => new Set()
  );

  const loadData = useCallback(
    async (fieldOverride?: StudyFieldId | null) => {
      if (!userId) return;
      setIsLoading(true);
      try {
        const courseProfile =
          fieldOverride !== undefined
            ? {
                studyField: fieldOverride,
                studyMajor: null,
                notionUrl: null,
              }
            : await loadUserCourseProfile(userId);

        if (fieldOverride === undefined) {
          setMyField(courseProfile.studyField);
          setMyMajor(courseProfile.studyMajor || "");
          setMyNotionUrl(courseProfile.notionUrl || "");
          if (courseProfile.studyField) {
            setFilterScope((prev) =>
              prev === "all" ? "mine" : prev
            );
            setShareField(courseProfile.studyField);
          } else {
            setIsEditingCourse(true);
          }
        }

        const effectiveField =
          fieldOverride !== undefined ? fieldOverride : courseProfile.studyField;

        const [resResult, matesResult] = await Promise.all([
          fetchCourseResources({ userId }),
          effectiveField
            ? fetchClassmatesByField(effectiveField, userId)
            : Promise.resolve({ classmates: [], setupRequired: false }),
        ]);

        setResources(resResult.resources);
        setSetupRequired(resResult.setupRequired || matesResult.setupRequired);
        setClassmates(matesResult.classmates);
      } finally {
        setIsLoading(false);
      }
    },
    [userId]
  );

  useEffect(() => {
    const timer = window.setTimeout(() => {
      void loadData();
    }, 0);
    return () => {
      window.clearTimeout(timer);
    };
  }, [loadData]);

  useEffect(() => {
    const handleUpdated = (event: Event) => {
      const custom = event as CustomEvent<{
        userId?: string;
        studyField?: StudyFieldId | null;
        studyMajor?: string | null;
        notionUrl?: string | null;
      }>;
      if (custom.detail?.userId && custom.detail.userId !== userId) return;
      if ("studyField" in (custom.detail || {})) {
        const nextField = custom.detail.studyField ?? null;
        setMyField(nextField);
        if (nextField) setShareField(nextField);
      }
      if ("studyMajor" in (custom.detail || {})) {
        setMyMajor(custom.detail.studyMajor || "");
      }
      if ("notionUrl" in (custom.detail || {})) {
        setMyNotionUrl(custom.detail.notionUrl || "");
      }
    };
    window.addEventListener(COURSE_PROFILE_UPDATED_EVENT, handleUpdated);
    return () => {
      window.removeEventListener(COURSE_PROFILE_UPDATED_EVENT, handleUpdated);
    };
  }, [userId]);

  const handleSaveMyCourse = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSavingCourse) return;
    setIsSavingCourse(true);
    const res = await saveUserCourseProfile(userId, {
      studyField: myField,
      studyMajor: myMajor,
      notionUrl: myNotionUrl,
    });
    setIsSavingCourse(false);

    if (!res.ok) {
      if (res.schemaMissing) {
        toast.info("Saved locally", res.error);
        setSetupRequired(true);
      } else {
        toast.error("Could not save course settings", res.error || "");
      }
      return;
    }

    setMyField(res.profile.studyField);
    setMyMajor(res.profile.studyMajor || "");
    setMyNotionUrl(res.profile.notionUrl || "");
    if (res.profile.studyField) {
      setFilterScope("mine");
      setShareField(res.profile.studyField);
    }
    setIsEditingCourse(false);
    toast.success("Course saved!", "Matched you with same-course students & notes.");
    await loadData(res.profile.studyField);
  };

  const handleSubmitResource = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSubmittingShare) return;
    setIsSubmittingShare(true);
    const res = await createCourseResource(userId, {
      studyField: shareField,
      subject: shareSubject,
      title: shareTitle,
      description: shareDescription,
      url: shareUrl,
    });
    setIsSubmittingShare(false);

    if (!res.ok) {
      if (res.setupRequired) setSetupRequired(true);
      toast.error("Could not share resource", res.error || "");
      return;
    }

    setShareTitle("");
    setShareSubject("");
    setShareDescription("");
    setShareUrl("");
    setShowShareForm(false);
    toast.success(
      "Resource shared!",
      "Students in this course can now open your notes."
    );
    await loadData();
  };

  const handleToggleUpvote = async (item: CourseResourceItem) => {
    const nextUpvoted = !item.hasUpvoted;
    const nextCount = Math.max(0, item.upvotesCount + (nextUpvoted ? 1 : -1));
    setResources((prev) =>
      prev.map((r) =>
        r.id === item.id
          ? { ...r, hasUpvoted: nextUpvoted, upvotesCount: nextCount }
          : r
      )
    );

    const res = await toggleCourseResourceUpvote(item.id, userId, item.hasUpvoted);
    if (!res.ok) {
      setResources((prev) =>
        prev.map((r) => (r.id === item.id ? item : r))
      );
      toast.error("Could not update vote", res.error || "");
    }
  };

  const handleDeleteResource = async (resourceId: number) => {
    const prevList = resources;
    setResources((prev) => prev.filter((r) => r.id !== resourceId));
    const res = await deleteCourseResource(resourceId);
    if (!res.ok) {
      setResources(prevList);
      toast.error("Could not remove resource", res.error || "");
    } else {
      toast.success("Resource removed");
    }
  };

  const myFieldMeta = getStudyFieldMeta(myField);
  const myCourseLabel = formatCourseLabel(myField, myMajor);
  const liveNotionPreview = useMemo(() => {
    if (!shareUrl.trim()) return null;
    const check = validateAndNormalizeResourceUrl(shareUrl);
    return check.ok ? check : null;
  }, [shareUrl]);

  const filteredResources = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const list = resources.filter((item) => {
      if (filterScope === "mine" && myField && item.studyField !== myField) {
        return false;
      }
      if (
        filterScope !== "mine" &&
        filterScope !== "all" &&
        item.studyField !== filterScope
      ) {
        return false;
      }
      if (!q) return true;
      return (
        item.title.toLowerCase().includes(q) ||
        item.subject.toLowerCase().includes(q) ||
        item.description.toLowerCase().includes(q) ||
        item.authorUsername.toLowerCase().includes(q)
      );
    });

    return [...list].sort((a, b) => {
      if (sortBy === "newest") {
        return Date.parse(b.createdAt) - Date.parse(a.createdAt);
      }
      if (b.upvotesCount !== a.upvotesCount) {
        return b.upvotesCount - a.upvotesCount;
      }
      return Date.parse(b.createdAt) - Date.parse(a.createdAt);
    });
  }, [filterScope, myField, resources, searchQuery, sortBy]);

  return (
    <section className="mt-5 space-y-5 sm:mt-7">
      {setupRequired && (
        <div className="rounded-2xl border border-amber-500/35 bg-amber-500/10 p-4 sm:p-5">
          <h2 className="text-sm font-semibold text-amber-200 sm:text-base">
            One-time Course Hub SQL Setup Needed
          </h2>
          <p className="mt-1 text-xs leading-relaxed text-white/80">
            Run{" "}
            <code>supabase/migrations/20261218_course_hub_and_resources.sql</code>{" "}
            once in your <strong>Supabase Dashboard → SQL Editor</strong> to
            activate shared Notion notes, upvotes, and course classmate matching.
          </p>
        </div>
      )}

      {/* YOUR COURSE & NOTION LINK CARD */}
      <div className="rounded-2xl border border-white/[0.08] bg-[#111113] p-4 sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-sm font-semibold text-white sm:text-base">
                Your Course &amp; Notes Hub
              </h2>
              {myFieldMeta && (
                <span
                  className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${myFieldMeta.badgeClass}`}
                >
                  <span aria-hidden="true">{myFieldMeta.emoji}</span>
                  <span>{myCourseLabel}</span>
                </span>
              )}
            </div>
            <p className="mt-0.5 text-xs text-white/50">
              {myFieldMeta
                ? "Matched with students & shared Notion/PDF summaries in your field."
                : "Select what you study to unlock classmate discovery and course-filtered Notion packs."}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {myNotionUrl && (() => {
              const check = validateAndNormalizeResourceUrl(myNotionUrl);
              if (!check.ok) return null;
              const pMeta = getResourcePlatformMeta(check.platform);
              return (
                <a
                  href={check.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className={`inline-flex h-8 items-center gap-1.5 rounded-lg border px-3 text-xs font-semibold transition hover:brightness-110 ${pMeta.badgeClass}`}
                >
                  <span aria-hidden="true">{pMeta.emoji}</span>
                  <span>My {pMeta.label} ↗</span>
                </a>
              );
            })()}
            <button
              type="button"
              onClick={() => setIsEditingCourse((prev) => !prev)}
              className="h-8 rounded-lg border border-white/15 bg-[#09090b] px-3 text-xs font-medium text-white/85 transition hover:border-white/30 hover:text-white"
            >
              {isEditingCourse ? "Close" : myFieldMeta ? "Edit Course" : "Pick Course"}
            </button>
          </div>
        </div>

        {isEditingCourse && (
          <form
            onSubmit={handleSaveMyCourse}
            className="mt-4 space-y-3 border-t border-white/[0.08] pt-4"
          >
            <div>
              <label className="text-[11px] font-medium text-white/70">
                Field of Study
              </label>
              <div className="mt-1.5 flex flex-wrap gap-1.5">
                {STUDY_FIELDS.map((field) => {
                  const active = myField === field.id;
                  return (
                    <button
                      key={field.id}
                      type="button"
                      onClick={() =>
                        setMyField((prev) =>
                          prev === field.id ? null : field.id
                        )
                      }
                      className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 text-[11px] font-medium transition ${
                        active
                          ? "border-emerald-400/55 bg-emerald-500/20 text-emerald-100"
                          : "border-white/12 bg-[#09090b] text-white/65 hover:border-white/25 hover:text-white"
                      }`}
                    >
                      <span aria-hidden="true">{field.emoji}</span>
                      <span>{field.shortLabel}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
              <input
                type="text"
                value={myMajor}
                onChange={(e) => setMyMajor(e.target.value)}
                maxLength={60}
                placeholder="Specific Major / Year (e.g. 2nd Year Medicine)"
                className="h-9 rounded-lg border border-white/10 bg-[#09090b] px-3 text-xs text-white outline-none placeholder:text-white/30 focus:border-white/25"
              />
              <input
                type="url"
                value={myNotionUrl}
                onChange={(e) => setMyNotionUrl(e.target.value)}
                maxLength={500}
                placeholder="Pinned Notion or Drive link (https://...)"
                className="h-9 rounded-lg border border-white/10 bg-[#09090b] px-3 text-xs text-white outline-none placeholder:text-white/30 focus:border-white/25"
              />
            </div>

            <div className="flex justify-end">
              <button
                type="submit"
                disabled={isSavingCourse}
                className="h-9 rounded-lg bg-white px-4 text-xs font-semibold text-black transition hover:bg-white/90 disabled:opacity-50"
              >
                {isSavingCourse ? "Saving..." : "Save Course & Link"}
              </button>
            </div>
          </form>
        )}
      </div>

      {/* SAME-COURSE CLASSMATES */}
      {myFieldMeta && classmates.length > 0 && (
        <div className="rounded-2xl border border-white/[0.08] bg-[#111113] p-4 sm:p-5">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-semibold text-white sm:text-base">
                {myFieldMeta.emoji} Classmates in {myFieldMeta.shortLabel}
              </h2>
              <p className="mt-0.5 text-xs text-white/50">
                Students studying the same field ({classmates.length})
              </p>
            </div>
          </div>

          <div className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
            {classmates.slice(0, 9).map((mate) => {
              const isFriend = friendUserIds.has(mate.userId);
              const isPending = pendingUserIds.has(mate.userId);
              const isSending = sendingRequestIds.has(mate.userId);
              const profileHref = `/profile?u=${encodeURIComponent(mate.username)}`;

              return (
                <div
                  key={mate.userId}
                  className="flex items-center justify-between gap-2.5 rounded-xl border border-white/[0.08] bg-[#09090b] px-3 py-2.5"
                >
                  <Link
                    href={profileHref}
                    className="flex min-w-0 flex-1 items-center gap-2.5"
                  >
                    <div className="relative shrink-0">
                      <UserAvatar
                        avatarUrl={mate.avatarUrl}
                        name={mate.username}
                        size="xs"
                      />
                      {mate.isStudyingNow && (
                        <span
                          aria-hidden="true"
                          className="absolute -bottom-0.5 -right-0.5 h-2.5 w-2.5 rounded-full border-2 border-[#09090b] bg-emerald-400"
                        />
                      )}
                    </div>

                    <div className="min-w-0">
                      <div className="flex items-center gap-1">
                        <span className="truncate text-xs font-semibold text-white">
                          @{mate.username}
                        </span>
                        {mate.isPro && <ProBadge size="xs" />}
                      </div>
                      <p className="truncate text-[10.5px] text-white/45">
                        {mate.isStudyingNow && mate.studyingSubject
                          ? `Studying ${mate.studyingSubject}`
                          : mate.studyMajor || myFieldMeta.shortLabel}
                      </p>
                    </div>
                  </Link>

                  <div className="flex shrink-0 items-center gap-1.5">
                    {mate.notionUrl && (
                      <a
                        href={mate.notionUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        title="Open classmate's Notion / Study Notes"
                        className="inline-flex h-7 items-center rounded-lg border border-white/15 bg-white/[0.05] px-2 text-[10px] font-medium text-white/85 hover:border-white/30"
                      >
                        📓
                      </a>
                    )}
                    {isFriend ? (
                      <span className="rounded-lg bg-emerald-500/15 px-2 py-1 text-[10px] font-medium text-emerald-300">
                        Friend
                      </span>
                    ) : isPending ? (
                      <span className="rounded-lg bg-white/[0.06] px-2 py-1 text-[10px] font-medium text-white/50">
                        Pending
                      </span>
                    ) : (
                      <button
                        type="button"
                        disabled={isSending}
                        onClick={async () => {
                          setSendingRequestIds((prev) =>
                            new Set(prev).add(mate.userId)
                          );
                          await onSendFriendRequest(mate.userId);
                          setSendingRequestIds((prev) => {
                            const next = new Set(prev);
                            next.delete(mate.userId);
                            return next;
                          });
                        }}
                        className="h-7 rounded-lg bg-white px-2.5 text-[10px] font-semibold text-black transition hover:bg-white/90 disabled:opacity-50"
                      >
                        {isSending ? "..." : "+ Add"}
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* SHARED NOTION, PDF & COURSE RESOURCES VAULT */}
      <div className="rounded-2xl border border-white/[0.08] bg-[#111113] p-4 sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-sm font-semibold text-white sm:text-base">
              Shared Notion Notes &amp; PDFs
            </h2>
            <p className="mt-0.5 text-xs text-white/50">
              Share your Notion hub, Google Drive PDFs, or summaries to help students in the same course.
            </p>
          </div>

          <button
            type="button"
            onClick={() => setShowShareForm((prev) => !prev)}
            className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-white px-3.5 text-xs font-semibold text-black transition hover:bg-white/90"
          >
            <span>{showShareForm ? "Cancel" : "+ Share Notion / Resource"}</span>
          </button>
        </div>

        {showShareForm && (
          <form
            onSubmit={handleSubmitResource}
            className="mt-4 space-y-3 rounded-xl border border-white/[0.08] bg-[#09090b] p-3.5 sm:p-4"
          >
            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
              <div>
                <label className="text-[11px] font-medium text-white/70">
                  Course Field
                </label>
                <select
                  value={shareField}
                  onChange={(e) =>
                    setShareField(e.target.value as StudyFieldId)
                  }
                  className="mt-1 h-9 w-full rounded-lg border border-white/10 bg-[#111113] px-3 text-xs text-white outline-none focus:border-white/25"
                >
                  {STUDY_FIELDS.map((f) => (
                    <option key={f.id} value={f.id}>
                      {f.emoji} {f.label}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="text-[11px] font-medium text-white/70">
                  Subject / Module (optional)
                </label>
                <input
                  type="text"
                  value={shareSubject}
                  onChange={(e) => setShareSubject(e.target.value)}
                  maxLength={60}
                  placeholder="e.g. Anatomie S2, Algorithms, UML"
                  className="mt-1 h-9 w-full rounded-lg border border-white/10 bg-[#111113] px-3 text-xs text-white outline-none placeholder:text-white/30 focus:border-white/25"
                />
              </div>
            </div>

            <div>
              <label className="text-[11px] font-medium text-white/70">
                Title
              </label>
              <input
                type="text"
                required
                value={shareTitle}
                onChange={(e) => setShareTitle(e.target.value)}
                maxLength={120}
                placeholder="e.g. Full S4 Notion Hub — Summaries, Anki & Past Exams"
                className="mt-1 h-9 w-full rounded-lg border border-white/10 bg-[#111113] px-3 text-xs text-white outline-none placeholder:text-white/30 focus:border-white/25"
              />
            </div>

            <div>
              <div className="flex items-center justify-between gap-2">
                <label className="text-[11px] font-medium text-white/70">
                  Notion / Google Drive / PDF Link (https://)
                </label>
                {liveNotionPreview && (() => {
                  const pMeta = getResourcePlatformMeta(
                    liveNotionPreview.platform
                  );
                  return (
                    <span
                      className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-medium ${pMeta.badgeClass}`}
                    >
                      <span>{pMeta.emoji}</span>
                      <span>
                        {pMeta.label} · {liveNotionPreview.hostname}
                      </span>
                    </span>
                  );
                })()}
              </div>
              <input
                type="url"
                required
                value={shareUrl}
                onChange={(e) => setShareUrl(e.target.value)}
                maxLength={500}
                placeholder="https://www.notion.so/... or https://drive.google.com/..."
                className="mt-1 h-9 w-full rounded-lg border border-white/10 bg-[#111113] px-3 text-xs text-white outline-none placeholder:text-white/30 focus:border-white/25"
              />
            </div>

            <div>
              <label className="text-[11px] font-medium text-white/70">
                What&apos;s inside? (optional)
              </label>
              <input
                type="text"
                value={shareDescription}
                onChange={(e) => setShareDescription(e.target.value)}
                maxLength={280}
                placeholder="Chapter summaries, solved exercises, cheatsheets..."
                className="mt-1 h-9 w-full rounded-lg border border-white/10 bg-[#111113] px-3 text-xs text-white outline-none placeholder:text-white/30 focus:border-white/25"
              />
            </div>

            <div className="flex justify-end">
              <button
                type="submit"
                disabled={isSubmittingShare}
                className="h-9 rounded-lg bg-emerald-400 px-4 text-xs font-semibold text-black transition hover:bg-emerald-300 disabled:opacity-50"
              >
                {isSubmittingShare ? "Publishing..." : "Publish Resource"}
              </button>
            </div>
          </form>
        )}

        {/* FILTERS & SEARCH */}
        <div className="mt-4 flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex flex-wrap items-center gap-1.5">
            {myFieldMeta && (
              <button
                type="button"
                onClick={() => setFilterScope("mine")}
                className={`rounded-lg px-2.5 py-1 text-[11px] font-semibold transition ${
                  filterScope === "mine"
                    ? "bg-white text-black"
                    : "border border-white/10 bg-[#09090b] text-white/65 hover:text-white"
                }`}
              >
                {myFieldMeta.emoji} My Course
              </button>
            )}
            <button
              type="button"
              onClick={() => setFilterScope("all")}
              className={`rounded-lg px-2.5 py-1 text-[11px] font-semibold transition ${
                filterScope === "all"
                  ? "bg-white text-black"
                  : "border border-white/10 bg-[#09090b] text-white/65 hover:text-white"
              }`}
            >
              All Fields
            </button>
            <select
              value={
                filterScope === "mine" || filterScope === "all"
                  ? ""
                  : filterScope
              }
              onChange={(e) => {
                const v = e.target.value;
                setFilterScope(v ? (v as StudyFieldId) : "all");
              }}
              aria-label="Filter by course field"
              className="h-7 rounded-lg border border-white/10 bg-[#09090b] px-2 text-[11px] text-white/75 outline-none"
            >
              <option value="">Browse by field...</option>
              {STUDY_FIELDS.map((f) => (
                <option key={f.id} value={f.id}>
                  {f.emoji} {f.shortLabel}
                </option>
              ))}
            </select>
          </div>

          <div className="flex items-center gap-2">
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search notes, module, @user..."
              className="h-8 min-w-0 flex-1 rounded-lg border border-white/10 bg-[#09090b] px-3 text-xs text-white outline-none placeholder:text-white/35 focus:border-white/25 sm:w-52 sm:flex-none"
            />
            <div className="inline-flex shrink-0 rounded-lg border border-white/10 bg-[#09090b] p-0.5 text-[11px]">
              <button
                type="button"
                onClick={() => setSortBy("top")}
                className={`rounded-md px-2 py-0.5 font-medium ${
                  sortBy === "top" ? "bg-white text-black" : "text-white/60"
                }`}
              >
                Top
              </button>
              <button
                type="button"
                onClick={() => setSortBy("newest")}
                className={`rounded-md px-2 py-0.5 font-medium ${
                  sortBy === "newest" ? "bg-white text-black" : "text-white/60"
                }`}
              >
                New
              </button>
            </div>
          </div>
        </div>

        {/* RESOURCE LIST */}
        {isLoading ? (
          <p className="mt-4 text-xs text-white/45">
            Loading course resources...
          </p>
        ) : filteredResources.length === 0 ? (
          <div className="mt-4 rounded-xl border border-dashed border-white/12 bg-[#09090b]/70 p-6 text-center">
            <p className="text-xs font-semibold text-white/80 sm:text-sm">
              No shared resources here yet
            </p>
            <p className="mt-1 text-xs text-white/45">
              Be the first to share a Notion page, Google Drive PDF, or summary pack!
            </p>
          </div>
        ) : (
          <div className="mt-4 space-y-2.5">
            {filteredResources.map((item) => {
              const pMeta = getResourcePlatformMeta(item.platform);
              const fMeta = getStudyFieldMeta(item.studyField);
              const canDelete = item.userId === userId || isAdmin;
              let domainHost = "";
              try {
                domainHost = new URL(item.url).hostname.replace(/^www\./, "");
              } catch {
                domainHost = "";
              }

              return (
                <div
                  key={item.id}
                  className="flex flex-col justify-between gap-3 rounded-xl border border-white/[0.08] bg-[#09090b] p-3.5 sm:flex-row sm:items-center"
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span
                        className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-semibold ${pMeta.badgeClass}`}
                      >
                        <span aria-hidden="true">{pMeta.emoji}</span>
                        <span>{pMeta.label}</span>
                      </span>
                      {fMeta && (
                        <span
                          className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-medium ${fMeta.badgeClass}`}
                        >
                          <span aria-hidden="true">{fMeta.emoji}</span>
                          <span>{fMeta.shortLabel}</span>
                        </span>
                      )}
                      {item.subject && (
                        <span className="rounded-full border border-white/10 bg-white/[0.04] px-2 py-0.5 text-[10px] font-medium text-white/75">
                          {item.subject}
                        </span>
                      )}
                    </div>

                    <h3 className="mt-1.5 text-sm font-semibold text-white">
                      {item.title}
                    </h3>
                    {item.description && (
                      <p className="mt-0.5 text-xs leading-relaxed text-white/60">
                        {item.description}
                      </p>
                    )}

                    <div className="mt-2 flex flex-wrap items-center gap-2 text-[11px] text-white/45">
                      <Link
                        href={`/profile?u=${encodeURIComponent(item.authorUsername)}`}
                        className="inline-flex items-center gap-1 font-medium text-white/75 hover:underline"
                      >
                        <span>@{item.authorUsername}</span>
                        {item.authorIsPro && <ProBadge size="xs" />}
                      </Link>
                      {domainHost && (
                        <>
                          <span>&middot;</span>
                          <span className="font-mono text-[10px] text-white/40">
                            {domainHost}
                          </span>
                        </>
                      )}
                    </div>
                  </div>

                  <div className="flex shrink-0 items-center gap-2">
                    <button
                      type="button"
                      onClick={() => void handleToggleUpvote(item)}
                      className={`inline-flex h-8 items-center gap-1 rounded-lg border px-2.5 text-xs font-semibold tabular-nums transition ${
                        item.hasUpvoted
                          ? "border-emerald-400/50 bg-emerald-500/20 text-emerald-200"
                          : "border-white/12 bg-[#111113] text-white/75 hover:border-white/30 hover:text-white"
                      }`}
                    >
                      <span aria-hidden="true">▲</span>
                      <span>{item.upvotesCount}</span>
                    </button>

                    <a
                      href={item.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex h-8 items-center rounded-lg bg-white px-3 text-xs font-semibold text-black transition hover:bg-white/90"
                    >
                      Open ↗
                    </a>

                    {canDelete && (
                      <button
                        type="button"
                        aria-label={`Delete ${item.title}`}
                        title="Delete resource"
                        onClick={() => void handleDeleteResource(item.id)}
                        className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-white/10 text-xs text-white/45 transition hover:border-rose-500/35 hover:text-rose-300"
                      >
                        ✕
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </section>
  );
}
