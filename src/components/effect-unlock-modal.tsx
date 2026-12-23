"use client";

import { useEffect, useMemo, useState } from "react";
import NameplateEffect, {
  getNameplateAvatarRingClass,
  getNameplateBorderClass,
} from "@/components/nameplate-effect";
import ProfileEffectOverlay, {
  ProfileEffectPill,
} from "@/components/profile-effect-overlay";
import UserAvatar from "@/components/user-avatar";
import {
  getEffectsTabHref,
  type PendingEffectUnlockItem,
} from "@/lib/effect-unlock-queue";
import { triggerHaptic } from "@/lib/haptics-audio";
import {
  getNameplateEffectById,
  type NameplateEffectDefinition,
} from "@/lib/nameplate-effects";
import {
  getProfileEffectById,
  type ProfileEffectDefinition,
} from "@/lib/profile-effects";

type ResolvedUnlockEntry =
  | {
      item: PendingEffectUnlockItem;
      kind: "profile";
      effect: ProfileEffectDefinition;
    }
  | {
      item: PendingEffectUnlockItem;
      kind: "nameplate";
      effect: NameplateEffectDefinition;
    };

export default function EffectUnlockModal({
  items,
  username,
  avatarUrl,
  onClose,
  onOpenEffects,
}: {
  items: PendingEffectUnlockItem[];
  username: string;
  avatarUrl: string | null;
  onClose: () => void;
  onOpenEffects: (href: string) => void;
}) {
  const resolved = useMemo<ResolvedUnlockEntry[]>(() => {
    const out: ResolvedUnlockEntry[] = [];
    for (const item of items) {
      if (item.kind === "profile") {
        const effect = getProfileEffectById(item.effectId);
        if (effect) out.push({ item, kind: "profile", effect });
      } else {
        const effect = getNameplateEffectById(item.effectId);
        if (effect) out.push({ item, kind: "nameplate", effect });
      }
    }
    return out;
  }, [items]);

  const [selectedIndex, setSelectedIndex] = useState(0);

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        onClose();
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [onClose]);

  if (resolved.length === 0) return null;

  const safeIndex = Math.min(Math.max(0, selectedIndex), resolved.length - 1);
  const active = resolved[safeIndex];
  const accentHex = active.effect.accentHex;
  const cleanUsername = (username || "student").replace(/^@+/, "") || "student";
  const categoryLabel =
    active.kind === "nameplate"
      ? `Tier ${active.effect.tier} Nameplate`
      : active.effect.category === "challenge"
        ? "Challenge Effect"
        : "Profile Effect";

  return (
    <div
      onClick={onClose}
      style={{ animation: "st-backdrop-in 180ms ease-out forwards" }}
      className="fixed inset-0 z-[86] flex items-center justify-center bg-black/80 p-3.5 backdrop-blur-md sm:p-5"
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="effect-unlock-modal-title"
        onClick={(e) => e.stopPropagation()}
        style={{
          animation: "st-report-in 240ms cubic-bezier(0.16, 1, 0.3, 1) forwards",
        }}
        className="relative max-h-[90dvh] w-full max-w-md overflow-y-auto rounded-3xl border border-white/[0.14] bg-[#0e0e11] pb-[max(1rem,env(safe-area-inset-bottom))] shadow-[0_28px_90px_-20px_rgba(0,0,0,0.95)]"
      >
        {/* Top tinted ambient glow */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 top-0 h-36 opacity-30 transition-all duration-300"
          style={{
            background: `radial-gradient(ellipse at 50% 0%, ${accentHex}, transparent 72%)`,
          }}
        />
        {/* Crisp 2px top accent line */}
        <div
          aria-hidden="true"
          className="h-[2px] w-full transition-all duration-300"
          style={{
            background: `linear-gradient(90deg, transparent, ${accentHex}, transparent)`,
          }}
        />

        <div className="relative p-5 sm:p-6">
          {/* Eyebrow + Close */}
          <div className="flex items-center justify-between gap-3">
            <span
              className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[10px] font-semibold uppercase tracking-[0.12em] ${active.effect.badgeClass}`}
            >
              ✨{" "}
              {resolved.length > 1
                ? `${resolved.length} New Effects Unlocked`
                : "New Effect Unlocked"}
            </span>

            <button
              type="button"
              onClick={onClose}
              aria-label="Close effect unlock preview"
              className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full border border-white/10 bg-white/[0.04] text-sm text-white/60 transition hover:border-white/25 hover:text-white"
            >
              &times;
            </button>
          </div>

          {/* Multi-unlock switcher */}
          {resolved.length > 1 && (
            <div className="mt-3 flex flex-wrap items-center gap-1.5">
              {resolved.map((entry, idx) => {
                const isSelected = idx === safeIndex;
                return (
                  <button
                    key={`${entry.kind}:${entry.effect.id}`}
                    type="button"
                    onClick={() => {
                      triggerHaptic("light");
                      setSelectedIndex(idx);
                    }}
                    className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-[11px] font-medium transition ${
                      isSelected
                        ? entry.effect.badgeClass
                        : "border-white/10 bg-white/[0.03] text-white/60 hover:border-white/25 hover:text-white"
                    }`}
                  >
                    <span aria-hidden="true">{entry.effect.icon}</span>
                    <span>{entry.effect.name}</span>
                  </button>
                );
              })}
            </div>
          )}

          {/* Live Animated Preview Stage */}
          <div className="mt-4">
            {active.kind === "profile" ? (
              <div
                className={`relative overflow-hidden rounded-2xl border bg-[#0b0b0e] p-4 shadow-xl ${active.effect.borderClass}`}
              >
                <ProfileEffectOverlay
                  effectId={active.effect.id}
                  intensity="strong"
                  ignoreGlobalDisable
                />
                <div className="relative z-10 flex items-center gap-3.5">
                  <UserAvatar
                    avatarUrl={avatarUrl}
                    name={cleanUsername}
                    size="md"
                    effectId={active.effect.id}
                    ignoreGlobalDisable
                  />
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="truncate font-mono text-sm font-bold text-white">
                        @{cleanUsername}
                      </span>
                      <ProfileEffectPill
                        effectId={active.effect.id}
                        ignoreGlobalDisable
                      />
                    </div>
                    <p className="mt-1 text-[11px] text-white/55">
                      Live Preview · Profile &amp; Friends cards
                    </p>
                  </div>
                </div>
              </div>
            ) : (
              <div
                className={`relative overflow-hidden rounded-2xl border bg-[#09090b] px-4 py-3.5 shadow-xl ${getNameplateBorderClass(active.effect.id)}`}
              >
                <NameplateEffect
                  effectId={active.effect.id}
                  variant="card"
                  ignoreGlobalDisable
                />
                <div className="relative z-10 flex items-center justify-between gap-3">
                  <div className="flex min-w-0 items-center gap-3">
                    <div
                      className={`relative shrink-0 rounded-full ${getNameplateAvatarRingClass(active.effect.id)}`}
                    >
                      <UserAvatar
                        avatarUrl={avatarUrl}
                        name={cleanUsername}
                        size="sm"
                      />
                      <span
                        aria-hidden="true"
                        className="absolute -bottom-0.5 -right-0.5 h-2.5 w-2.5 rounded-full border-2 border-[#09090b] bg-emerald-400"
                      />
                    </div>
                    <div className="min-w-0">
                      <p className="truncate font-mono text-sm font-bold text-white">
                        @{cleanUsername}
                      </p>
                      <p className="mt-0.5 truncate text-[10px] font-medium text-white/70">
                        Tier {active.effect.tier}/10 · {active.effect.themeTag}
                      </p>
                    </div>
                  </div>
                  <span className="shrink-0 font-mono text-xs font-semibold tabular-nums text-emerald-300">
                    1h 24m
                  </span>
                </div>
                <p className="relative z-10 mt-2 text-[10px] text-white/45">
                  Live Preview · Friends Leaderboard &amp; Studying Now
                </p>
              </div>
            )}
          </div>

          {/* Details Block */}
          <div className="mt-4">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xl" aria-hidden="true">
                {active.effect.icon}
              </span>
              <h2
                id="effect-unlock-modal-title"
                className="text-lg font-bold tracking-tight text-white sm:text-xl"
              >
                {active.effect.name}
              </h2>
              <span
                className={`rounded-md border px-2 py-0.5 text-[10px] font-semibold ${active.effect.badgeClass}`}
              >
                {categoryLabel}
              </span>
            </div>

            <p className="mt-1.5 text-xs leading-relaxed text-white/65">
              {active.effect.description}
            </p>
            <p className="mt-2 text-[11px] text-white/45">
              Unlocked by:{" "}
              <span className="font-medium text-white/75">
                {active.item.unlockedByLabel}
              </span>
            </p>
          </div>

          {/* Footer Actions */}
          <div className="mt-5 flex flex-col-reverse gap-2 sm:flex-row sm:items-center sm:justify-end">
            <button
              type="button"
              onClick={onClose}
              className="h-10 rounded-xl border border-white/12 px-4 text-xs font-medium text-white/70 transition hover:text-white"
            >
              Later
            </button>
            <button
              type="button"
              onClick={() => {
                triggerHaptic("light");
                onOpenEffects(getEffectsTabHref(active.item.kind));
              }}
              className="h-10 rounded-xl bg-white px-5 text-xs font-bold text-black shadow-lg transition hover:bg-white/90"
            >
              Open Effects Tab →
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
