"use client";

import { useEffect, useId, useState } from "react";
import { useNotifications } from "@/components/notification-provider";
import UserAvatar from "@/components/user-avatar";
import {
  encodeDailyChampionQuote,
  resizeQuoteImageFile,
} from "@/lib/champion-quote";
import { triggerHaptic } from "@/lib/haptics-audio";
import { uploadImageDataUrlToStorage } from "@/lib/media-storage";
import { formatReportDuration } from "@/lib/session-report";
import { supabase } from "@/lib/supabase";

export type ChampionQuotePromptData = {
  username: string;
  avatarUrl: string | null;
  todaySeconds: number;
  leadSeconds: number;
  hasFriends: boolean;
};

export default function ChampionQuotePromptModal({
  prompt,
  userId,
  onClose,
  onSaved,
}: {
  prompt: ChampionQuotePromptData | null;
  userId: string | null;
  onClose: () => void;
  onSaved: () => void;
}) {
  if (!prompt) return null;

  return (
    <ChampionQuotePromptModalContent
      key={`${userId ?? "anon"}_${prompt.todaySeconds}`}
      prompt={prompt}
      userId={userId}
      onClose={onClose}
      onSaved={onSaved}
    />
  );
}

function ChampionQuotePromptModalContent({
  prompt,
  userId,
  onClose,
  onSaved,
}: {
  prompt: ChampionQuotePromptData;
  userId: string | null;
  onClose: () => void;
  onSaved: () => void;
}) {
  const fileInputId = useId();
  const { toast } = useNotifications();
  const [draft, setDraft] = useState("");
  const [imageDraft, setImageDraft] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState("");
  const [isProcessingImage, setIsProcessingImage] = useState(false);
  const [isSaving, setIsSaving] = useState(false);

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !isSaving) {
        onClose();
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [isSaving, onClose]);

  const handlePhotoSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const input = e.currentTarget;
    const file = input.files?.[0];
    if (!file) return;

    setErrorMessage("");
    setIsProcessingImage(true);
    try {
      const resized = await resizeQuoteImageFile(file);
      setImageDraft(resized);
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : "Could not process image."
      );
    } finally {
      input.value = "";
      setIsProcessingImage(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!userId || isSaving || isProcessingImage) return;

    const cleanedText = draft.trim();
    if (!cleanedText) {
      setErrorMessage("Write a short quote before posting.");
      return;
    }

    setErrorMessage("");
    setIsSaving(true);

    try {
      const finalImageUrl = imageDraft
        ? await uploadImageDataUrlToStorage(userId, "quote", imageDraft)
        : null;
      const payloadQuote = encodeDailyChampionQuote(cleanedText, finalImageUrl);
      const { error } = await supabase
        .from("profiles")
        .update({ champion_quote: payloadQuote })
        .eq("user_id", userId);

      if (error) {
        setErrorMessage(error.message);
        toast.error("Could not save champion quote", error.message);
        setIsSaving(false);
        return;
      }

      triggerHaptic("success");
      toast.success(
        "Champion Quote posted! 👑",
        "Showing your quote on Friends."
      );
      setIsSaving(false);
      onSaved();
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : "Could not save champion quote.";
      setErrorMessage(msg);
      toast.error("Could not save champion quote", msg);
      setIsSaving(false);
    }
  };

  return (
    <div
      onClick={() => {
        if (!isSaving) onClose();
      }}
      style={{ animation: "st-backdrop-in 180ms ease-out forwards" }}
      className="fixed inset-0 z-[85] flex items-center justify-center bg-black/80 p-3.5 backdrop-blur-md sm:p-5"
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="champion-quote-prompt-title"
        onClick={(e) => e.stopPropagation()}
        style={{
          animation: "st-report-in 240ms cubic-bezier(0.16, 1, 0.3, 1) forwards",
        }}
        className="relative max-h-[90dvh] w-full max-w-md overflow-y-auto rounded-3xl border border-amber-400/25 bg-[#0e0e11] pb-[max(1rem,env(safe-area-inset-bottom))] shadow-[0_28px_90px_-20px_rgba(0,0,0,0.95)]"
      >
        {/* Top golden ambient glow */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 top-0 h-36 opacity-30"
          style={{
            background:
              "radial-gradient(ellipse at 50% 0%, #fbbf24, transparent 72%)",
          }}
        />
        {/* Crisp 2px top accent line */}
        <div
          aria-hidden="true"
          className="h-[2px] w-full"
          style={{
            background:
              "linear-gradient(90deg, transparent, #fbbf24, #f59e0b, transparent)",
          }}
        />

        <div className="relative p-5 sm:p-6">
          {/* Eyebrow + Close */}
          <div className="flex items-center justify-between gap-3">
            <span className="inline-flex items-center gap-1.5 rounded-full border border-amber-400/35 bg-amber-400/15 px-2.5 py-0.5 text-[10px] font-semibold uppercase tracking-[0.12em] text-amber-200">
              👑 #1 Today · Friends Champion
            </span>

            <button
              type="button"
              disabled={isSaving}
              onClick={onClose}
              aria-label="Close champion quote prompt"
              className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full border border-white/10 bg-white/[0.04] text-sm text-white/60 transition hover:border-white/25 hover:text-white disabled:opacity-40"
            >
              &times;
            </button>
          </div>

          {/* Hero */}
          <div className="mt-4 flex items-center gap-3.5">
            <div className="shrink-0 rounded-full ring-2 ring-amber-400/60 ring-offset-2 ring-offset-[#0e0e11]">
              <UserAvatar
                avatarUrl={prompt.avatarUrl}
                name={prompt.username}
                size="md"
              />
            </div>

            <div className="min-w-0 flex-1">
              <h2
                id="champion-quote-prompt-title"
                className="text-lg font-bold tracking-tight text-white sm:text-xl"
              >
                You&apos;re #1 on Friends Today!
              </h2>
              <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                <span className="rounded-md border border-amber-400/30 bg-amber-400/12 px-2 py-0.5 text-[11px] font-semibold text-amber-200 tabular-nums">
                  {formatReportDuration(prompt.todaySeconds)} today
                </span>
                {prompt.hasFriends && prompt.leadSeconds > 0 && (
                  <span className="rounded-md border border-emerald-400/30 bg-emerald-500/12 px-2 py-0.5 text-[11px] font-semibold text-emerald-200 tabular-nums">
                    +{formatReportDuration(prompt.leadSeconds)} ahead
                  </span>
                )}
              </div>
            </div>
          </div>

          <p className="mt-3 text-xs leading-relaxed text-white/60">
            Claim today&apos;s spotlight on the Friends leaderboard. Write a
            quote and optionally attach a daily picture that resets tomorrow.
          </p>

          {/* Form */}
          <form onSubmit={handleSubmit} className="mt-4 space-y-3">
            <div>
              <div className="relative">
                <textarea
                  value={draft}
                  onChange={(e) => {
                    setDraft(e.target.value);
                    if (errorMessage) setErrorMessage("");
                  }}
                  maxLength={140}
                  rows={3}
                  autoFocus
                  placeholder="Drop today's quote for your friends to see..."
                  className="w-full resize-none rounded-2xl border border-amber-400/25 bg-[#09090b] px-3.5 py-3 text-sm text-white placeholder:text-white/35 outline-none transition focus:border-amber-400/60"
                />
              </div>
              <div className="mt-1 flex items-center justify-between px-1 text-[11px] text-white/40">
                <span>Visible to all your friends today</span>
                <span className="tabular-nums">{draft.trim().length}/140</span>
              </div>
            </div>

            {/* Picture picker */}
            <input
              id={fileInputId}
              type="file"
              accept="image/*"
              disabled={isProcessingImage || isSaving}
              onChange={handlePhotoSelect}
              className="sr-only"
            />

            {imageDraft ? (
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-amber-400/25 bg-[#09090b] p-3">
                <div className="flex min-w-0 items-center gap-3">
                  <div className="inline-flex w-fit shrink-0 overflow-hidden rounded-xl border border-white/15 bg-[#111113]">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={imageDraft}
                      alt="Champion quote attachment preview"
                      className="block h-14 w-auto max-w-24 object-cover"
                    />
                  </div>
                  <div className="min-w-0">
                    <p className="text-xs font-semibold text-amber-200">
                      Quote picture ready
                    </p>
                    <p className="text-[11px] text-white/50">
                      Resets automatically with today&apos;s quote.
                    </p>
                  </div>
                </div>

                <div className="flex shrink-0 items-center gap-1.5">
                  <label
                    htmlFor={fileInputId}
                    className={`inline-flex h-8 cursor-pointer items-center justify-center rounded-lg border border-amber-400/30 bg-amber-400/10 px-2.5 text-[11px] font-medium text-amber-200 transition hover:bg-amber-400/20 ${
                      isProcessingImage || isSaving
                        ? "pointer-events-none opacity-50"
                        : ""
                    }`}
                  >
                    Change
                  </label>
                  <button
                    type="button"
                    disabled={isSaving}
                    onClick={() => setImageDraft(null)}
                    className="h-8 rounded-lg border border-white/12 px-2.5 text-[11px] text-white/65 transition hover:border-rose-400/35 hover:text-rose-300 disabled:opacity-50"
                  >
                    Remove
                  </button>
                </div>
              </div>
            ) : (
              <label
                htmlFor={fileInputId}
                className={`flex cursor-pointer flex-col items-center justify-center gap-1 rounded-2xl border border-dashed border-amber-400/30 bg-amber-400/[0.04] px-4 py-4 text-center transition hover:border-amber-400/55 hover:bg-amber-400/[0.08] ${
                  isProcessingImage || isSaving
                    ? "pointer-events-none opacity-50"
                    : ""
                }`}
              >
                <span className="text-xs font-semibold text-amber-200">
                  {isProcessingImage
                    ? "Processing picture..."
                    : "📷 Pick a picture (optional)"}
                </span>
                <span className="text-[11px] text-white/45">
                  PNG, JPG, WebP or GIF · resets daily with your quote
                </span>
              </label>
            )}

            {errorMessage && (
              <p className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-xs text-rose-300">
                {errorMessage}
              </p>
            )}

            {/* Footer buttons */}
            <div className="flex flex-col-reverse gap-2 pt-1 sm:flex-row sm:items-center sm:justify-end">
              <button
                type="button"
                disabled={isSaving}
                onClick={onClose}
                className="h-10 rounded-xl border border-white/12 px-4 text-xs font-medium text-white/70 transition hover:text-white disabled:opacity-50"
              >
                Maybe later
              </button>
              <button
                type="submit"
                disabled={isSaving || isProcessingImage || !draft.trim()}
                className="h-10 rounded-xl bg-amber-400 px-5 text-xs font-bold text-black shadow-lg shadow-amber-500/20 transition hover:bg-amber-300 disabled:cursor-not-allowed disabled:opacity-45"
              >
                {isSaving ? "Posting..." : "Save & View on Friends →"}
              </button>
            </div>
          </form>
        </div>
      </div>
    </div>
  );
}
