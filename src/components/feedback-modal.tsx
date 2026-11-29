"use client";

import { Capacitor } from "@capacitor/core";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { useNotifications } from "@/components/notification-provider";
import { sanitizeMultilineText, sanitizeText } from "@/lib/sanitize";
import {
  DISCORD_INVITE_URL,
  FEEDBACK_FORM_URL,
  SITE_NAME,
  SUPPORT_EMAIL,
} from "@/lib/site-config";
import { supabase } from "@/lib/supabase";

type FeedbackCategory = "bug" | "feature" | "feedback";

const CATEGORY_OPTIONS: { id: FeedbackCategory; label: string }[] = [
  { id: "bug", label: "Bug Report" },
  { id: "feature", label: "Feature Idea" },
  { id: "feedback", label: "Feedback" },
];

export function openFeedbackModal() {
  if (typeof window === "undefined") return;
  window.dispatchEvent(new CustomEvent("open-studytracker-feedback"));
}

export function FeedbackTriggerLink({
  label = "Report a Bug / Feedback",
  className = "hover:text-white",
}: {
  label?: string;
  className?: string;
}) {
  return (
    <button
      type="button"
      onClick={openFeedbackModal}
      className={className}
    >
      {label}
    </button>
  );
}

export default function FeedbackModal({
  open,
  onClose,
}: {
  open: boolean;
  onClose: () => void;
}) {
  if (!open) return null;
  return <FeedbackModalContent onClose={onClose} />;
}

function FeedbackModalContent({ onClose }: { onClose: () => void }) {
  const pathname = usePathname();
  const { toast } = useNotifications();
  const [category, setCategory] = useState<FeedbackCategory>("bug");
  const [message, setMessage] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const [errorText, setErrorText] = useState("");
  const [showEmailFallback, setShowEmailFallback] = useState(false);

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        onClose();
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [onClose]);

  const trimmedLength = sanitizeMultilineText(message, 2000).length;
  const isValid = trimmedLength >= 5;

  const buildMailtoHref = () => {
    const categoryLabel =
      CATEGORY_OPTIONS.find((opt) => opt.id === category)?.label || "Feedback";
    const subject = encodeURIComponent(`[${SITE_NAME} ${categoryLabel}]`);
    const platform = Capacitor.isNativePlatform() ? "Android App" : "Web";
    const bodyText = sanitizeMultilineText(message, 1500);
    const body = encodeURIComponent(
      `${bodyText}\n\n---\nPage: ${pathname || "/"}\nPlatform: ${platform}`
    );
    return `mailto:${SUPPORT_EMAIL}?subject=${subject}&body=${body}`;
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSubmitting) return;

    const cleanedMessage = sanitizeMultilineText(message, 2000);
    if (cleanedMessage.length < 5) {
      setErrorText("Please enter at least 5 characters describing the issue or idea.");
      return;
    }

    setIsSubmitting(true);
    setErrorText("");
    setShowEmailFallback(false);

    try {
      const {
        data: { user },
      } = await supabase.auth.getUser();

      if (!user) {
        setShowEmailFallback(true);
        setErrorText(
          "Sign in to submit directly in-app, or send your report via email below."
        );
        setIsSubmitting(false);
        return;
      }

      const platform = Capacitor.isNativePlatform() ? "android" : "web";
      const safePath = sanitizeText(pathname || "/", 120) || "/";
      const safeUa =
        typeof navigator !== "undefined"
          ? sanitizeText(navigator.userAgent, 240)
          : null;

      const { error } = await supabase.from("user_feedback").insert({
        user_id: user.id,
        user_email: user.email ?? null,
        category,
        message: cleanedMessage,
        page_path: safePath,
        platform,
        user_agent: safeUa,
      });

      if (error) {
        setShowEmailFallback(true);
        setErrorText(
          error.message.includes("rate limit")
            ? error.message
            : "Could not save report in database right now — you can send it via email below."
        );
        setIsSubmitting(false);
        return;
      }

      setSubmitted(true);
      toast.success(
        "Feedback received — thank you!",
        "Your report was sent directly to the developer."
      );
    } catch {
      setShowEmailFallback(true);
      setErrorText(
        "Network issue sending feedback — you can still send it directly via email below."
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div
      onClick={onClose}
      style={{ animation: "st-backdrop-in 180ms ease-out forwards" }}
      className="fixed inset-0 z-[90] flex items-center justify-center bg-black/80 p-3.5 backdrop-blur-md sm:p-5"
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="feedback-modal-title"
        onClick={(e) => e.stopPropagation()}
        style={{ animation: "st-report-in 240ms cubic-bezier(0.16, 1, 0.3, 1) forwards" }}
        className="relative max-h-[90dvh] w-full max-w-md overflow-y-auto rounded-3xl border border-white/[0.12] bg-[#0e0e11] p-5 shadow-[0_28px_90px_-20px_rgba(0,0,0,0.95)] sm:p-6"
      >
        <div className="flex items-start justify-between gap-3">
          <div>
            <p className="text-[10px] font-semibold uppercase tracking-[0.16em] text-emerald-300">
              Beta Feedback
            </p>
            <h2
              id="feedback-modal-title"
              className="mt-1 text-lg font-bold tracking-tight text-white sm:text-xl"
            >
              Report a Bug / Give Feedback
            </h2>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close feedback modal"
            className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full border border-white/10 bg-white/[0.04] text-sm text-white/60 transition hover:border-white/25 hover:text-white"
          >
            &times;
          </button>
        </div>

        {submitted ? (
          <div className="mt-5 space-y-4">
            <div className="rounded-2xl border border-emerald-500/30 bg-emerald-500/10 p-4 text-center">
              <p className="text-sm font-semibold text-emerald-200">
                Report sent! Thank you for helping improve StudyTracker.
              </p>
              <p className="mt-1 text-xs text-emerald-100/70">
                Captured current page (<span className="font-mono">{pathname || "/"}</span>) automatically.
              </p>
            </div>

            <button
              type="button"
              onClick={onClose}
              className="flex h-10 w-full items-center justify-center rounded-xl bg-white px-4 text-xs font-semibold text-black transition hover:bg-white/90 sm:text-sm"
            >
              Done
            </button>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="mt-4 space-y-4">
            <div className="grid grid-cols-3 gap-1.5 rounded-xl border border-white/10 bg-[#141418] p-1">
              {CATEGORY_OPTIONS.map((opt) => {
                const active = category === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setCategory(opt.id)}
                    className={`rounded-lg py-1.5 text-xs font-semibold transition ${
                      active
                        ? "bg-white text-black shadow-sm"
                        : "text-white/60 hover:text-white"
                    }`}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>

            <div>
              <div className="flex items-center justify-between">
                <label
                  htmlFor="feedback-message-input"
                  className="text-xs font-medium text-white/75"
                >
                  What happened or what should we improve?
                </label>
                <span className="font-mono text-[10px] text-white/40 tabular-nums">
                  {trimmedLength}/2000
                </span>
              </div>

              <textarea
                id="feedback-message-input"
                rows={4}
                maxLength={2000}
                value={message}
                onChange={(e) => setMessage(e.target.value)}
                placeholder={
                  category === "bug"
                    ? "Describe what broke and what you expected to happen..."
                    : "Share your idea or feedback..."
                }
                className="mt-1.5 w-full resize-y rounded-xl border border-white/12 bg-[#09090b] px-3.5 py-2.5 text-xs leading-relaxed text-white outline-none placeholder:text-white/35 focus:border-emerald-400/50 sm:text-sm"
              />
            </div>

            {errorText && (
              <p className="text-xs leading-relaxed text-rose-300">
                {errorText}
              </p>
            )}

            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={onClose}
                className="h-10 rounded-xl border border-white/15 px-4 text-xs font-semibold text-white/75 transition hover:border-white/25 hover:text-white"
              >
                Cancel
              </button>

              <button
                type="submit"
                disabled={isSubmitting || !isValid}
                className="h-10 rounded-xl bg-white px-5 text-xs font-semibold text-black transition hover:bg-white/90 disabled:cursor-not-allowed disabled:opacity-45 sm:text-sm"
              >
                {isSubmitting ? "Sending..." : "Send Feedback"}
              </button>
            </div>

            {(showEmailFallback || DISCORD_INVITE_URL || FEEDBACK_FORM_URL) && (
              <div className="flex flex-wrap items-center gap-2 border-t border-white/[0.08] pt-3 text-[11px] text-white/55">
                {showEmailFallback && (
                  <a
                    href={buildMailtoHref()}
                    className="rounded-lg border border-emerald-500/35 bg-emerald-500/15 px-2.5 py-1 font-semibold text-emerald-200 hover:bg-emerald-500/25"
                  >
                    Email Report Directly
                  </a>
                )}
                {DISCORD_INVITE_URL && (
                  <a
                    href={DISCORD_INVITE_URL}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="rounded-lg border border-indigo-400/30 bg-indigo-500/15 px-2.5 py-1 font-medium text-indigo-200 hover:bg-indigo-500/25"
                  >
                    Join Discord
                  </a>
                )}
                {FEEDBACK_FORM_URL && (
                  <a
                    href={FEEDBACK_FORM_URL}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="rounded-lg border border-white/15 bg-white/[0.04] px-2.5 py-1 font-medium text-white/80 hover:bg-white/[0.08]"
                  >
                    Open Feedback Form
                  </a>
                )}
              </div>
            )}
          </form>
        )}
      </div>
    </div>
  );
}
