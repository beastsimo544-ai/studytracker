"use client";

import { useEffect, useMemo, useState } from "react";
import {
  normalizeSiteRuleKey,
  POPULAR_SITE_PRESETS,
  removeCategoryOverride,
  resetAllCategoryOverrides,
  resolveOverrideCategory,
  saveCategoryOverride,
  SCREEN_TIME_OVERRIDES_UPDATED_EVENT,
  loadCategoryOverrides,
  type ScreenTimeCategory,
} from "@/lib/screen-time";

const CATEGORY_OPTIONS: {
  value: ScreenTimeCategory;
  label: string;
  activeClass: string;
}[] = [
  {
    value: "distracting",
    label: "Distracting",
    activeClass: "border-red-500/45 bg-red-500/20 text-red-200",
  },
  {
    value: "study",
    label: "Study / Allow",
    activeClass: "border-emerald-500/45 bg-emerald-500/20 text-emerald-200",
  },
  {
    value: "neutral",
    label: "Neutral",
    activeClass: "border-white/30 bg-white/15 text-white",
  },
];

const SHORT_CATEGORY_OPTIONS: {
  value: ScreenTimeCategory;
  label: string;
  activeClass: string;
}[] = [
  {
    value: "distracting",
    label: "Distracting",
    activeClass: "border-red-500/45 bg-red-500/20 text-red-200",
  },
  {
    value: "study",
    label: "Study",
    activeClass: "border-emerald-500/45 bg-emerald-500/20 text-emerald-200",
  },
  {
    value: "neutral",
    label: "Neutral",
    activeClass: "border-white/30 bg-white/15 text-white",
  },
];

export default function DistractionSitesManager({
  compact = false,
  onOverridesChange,
}: {
  compact?: boolean;
  onOverridesChange?: (next: Record<string, ScreenTimeCategory>) => void;
}) {
  const [overrides, setOverrides] = useState<Record<string, ScreenTimeCategory>>(
    () => loadCategoryOverrides()
  );
  const [siteInput, setSiteInput] = useState("");
  const [siteCategory, setSiteCategory] =
    useState<ScreenTimeCategory>("distracting");
  const [feedbackMsg, setFeedbackMsg] = useState("");

  useEffect(() => {
    const syncFromStorage = () => {
      setOverrides(loadCategoryOverrides());
    };

    const handleCustomUpdate = (event: Event) => {
      const custom = event as CustomEvent<Record<string, ScreenTimeCategory>>;
      if (custom.detail && typeof custom.detail === "object") {
        setOverrides(custom.detail);
      } else {
        syncFromStorage();
      }
    };

    const handleStorage = (event: StorageEvent) => {
      if (event.key === "studytracker_screentime_overrides") {
        syncFromStorage();
      }
    };

    window.addEventListener(
      SCREEN_TIME_OVERRIDES_UPDATED_EVENT,
      handleCustomUpdate
    );
    window.addEventListener("storage", handleStorage);
    return () => {
      window.removeEventListener(
        SCREEN_TIME_OVERRIDES_UPDATED_EVENT,
        handleCustomUpdate
      );
      window.removeEventListener("storage", handleStorage);
    };
  }, []);

  const applyAndNotify = (next: Record<string, ScreenTimeCategory>) => {
    setOverrides(next);
    onOverridesChange?.(next);
  };

  const handleSetRule = (
    siteId: string,
    siteName: string,
    category: ScreenTimeCategory
  ) => {
    const next = saveCategoryOverride(siteId, category);
    applyAndNotify(next);
    const label =
      category === "study"
        ? "Study / Allowed"
        : category === "neutral"
          ? "Neutral"
          : "Distracting";
    setFeedbackMsg(`${siteName} marked as ${label}.`);
  };

  const handleAddCustomSite = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = normalizeSiteRuleKey(siteInput);
    if (!cleaned || cleaned.length < 2) {
      setFeedbackMsg("Enter a domain or app name (e.g. youtube.com or chess.com).");
      return;
    }

    const next = saveCategoryOverride(cleaned, siteCategory);
    applyAndNotify(next);
    setSiteInput("");
    const label =
      siteCategory === "study"
        ? "Study / Allowed"
        : siteCategory === "neutral"
          ? "Neutral"
          : "Distracting";
    setFeedbackMsg(`Saved rule: ${cleaned} -> ${label}.`);
  };

  const handleRemoveRule = (ruleKey: string) => {
    const next = removeCategoryOverride(ruleKey);
    applyAndNotify(next);
    setFeedbackMsg(`Reset ${ruleKey} back to default classification.`);
  };

  const handleResetAll = () => {
    const next = resetAllCategoryOverrides();
    applyAndNotify(next);
    setFeedbackMsg("All custom site rules reset to defaults.");
  };

  const presetNameById = useMemo(() => {
    const map = new Map<string, string>();
    POPULAR_SITE_PRESETS.forEach((preset) => map.set(preset.id, preset.name));
    return map;
  }, []);

  const customRuleEntries = useMemo(
    () =>
      Object.entries(overrides).sort(([a], [b]) => a.localeCompare(b)),
    [overrides]
  );

  const visiblePresets = compact
    ? POPULAR_SITE_PRESETS.slice(0, 6)
    : POPULAR_SITE_PRESETS;

  return (
    <div className="space-y-4">
      <div className="rounded-xl border border-emerald-500/25 bg-emerald-500/[0.06] px-3.5 py-2.5 text-xs text-white/80">
        <strong className="text-emerald-300">Studying on YouTube or another site?</strong>{" "}
        Mark any site as <strong>Study</strong> so it won&apos;t count as a distraction or get blocked during your Focus Timer, or add your own distracting sites below.
      </div>

      {/* Add Custom Site / App Rule */}
      <form
        onSubmit={handleAddCustomSite}
        className="grid grid-cols-1 gap-2 sm:grid-cols-[1fr_auto_auto]"
      >
        <input
          type="text"
          value={siteInput}
          onChange={(e) => {
            setSiteInput(e.target.value);
            if (feedbackMsg) setFeedbackMsg("");
          }}
          placeholder="Add site or app (e.g. youtube.com, hianime.to, chess.com)"
          aria-label="Site domain or app name"
          className="h-9 min-w-0 rounded-xl border border-white/10 bg-[#09090b] px-3 text-xs text-white outline-none placeholder:text-white/35 focus:border-white/30"
        />

        <select
          value={siteCategory}
          onChange={(e) =>
            setSiteCategory(e.target.value as ScreenTimeCategory)
          }
          aria-label="Site category"
          className="h-9 rounded-xl border border-white/10 bg-[#09090b] px-3 text-xs text-white outline-none focus:border-white/30"
        >
          {CATEGORY_OPTIONS.map((opt) => (
            <option
              key={opt.value}
              value={opt.value}
              className="bg-[#09090b] text-white"
            >
              {opt.label}
            </option>
          ))}
        </select>

        <button
          type="submit"
          className="h-9 shrink-0 rounded-xl bg-white px-4 text-xs font-semibold text-black transition hover:bg-white/90"
        >
          Add Rule
        </button>
      </form>

      {feedbackMsg && (
        <p className="text-[11px] font-medium text-emerald-300">
          {feedbackMsg}
        </p>
      )}

      {/* Quick Presets (YouTube + Popular Sites) */}
      <div>
        <div className="flex items-center justify-between gap-2">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-white/50">
            Quick Site Rules
          </p>
          {customRuleEntries.length > 0 && (
            <button
              type="button"
              onClick={handleResetAll}
              className="text-[11px] text-white/45 transition hover:text-white"
            >
              Reset all
            </button>
          )}
        </div>

        <div className="mt-2 grid grid-cols-1 gap-2 sm:grid-cols-2">
          {visiblePresets.map((preset) => {
            const overrideCat = resolveOverrideCategory(
              preset.id,
              preset.name,
              overrides
            );
            const activeCategory = overrideCat ?? preset.defaultCategory;
            const isCustomized = overrideCat !== null;

            return (
              <div
                key={preset.id}
                className={`flex flex-wrap items-center justify-between gap-2 rounded-xl border px-3 py-2 ${
                  isCustomized
                    ? "border-white/20 bg-[#09090b]"
                    : "border-white/[0.07] bg-[#09090b]/70"
                }`}
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5">
                    <span className="truncate text-xs font-semibold text-white">
                      {preset.name}
                    </span>
                    <span className="truncate font-mono text-[10px] text-white/40">
                      {preset.id}
                    </span>
                  </div>
                  {preset.hint && (
                    <p className="mt-0.5 text-[10px] text-white/45">
                      {preset.hint}
                    </p>
                  )}
                </div>

                <div className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-white/10 bg-[#111113] p-0.5">
                  {SHORT_CATEGORY_OPTIONS.map((opt) => {
                    const active = activeCategory === opt.value;
                    return (
                      <button
                        key={opt.value}
                        type="button"
                        onClick={() =>
                          handleSetRule(preset.id, preset.name, opt.value)
                        }
                        className={`rounded-md border px-2 py-0.5 text-[10px] font-semibold transition ${
                          active
                            ? opt.activeClass
                            : "border-transparent text-white/50 hover:text-white"
                        }`}
                      >
                        {opt.label}
                      </button>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Custom & Active Rules Summary */}
      {customRuleEntries.length > 0 && (
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-wider text-white/50">
            Your Custom Overrides ({customRuleEntries.length})
          </p>

          <div className="mt-2 flex flex-wrap gap-1.5">
            {customRuleEntries.map(([ruleKey, cat]) => {
              const style =
                cat === "study"
                  ? "border-emerald-500/35 bg-emerald-500/15 text-emerald-200"
                  : cat === "neutral"
                    ? "border-white/20 bg-white/10 text-white/85"
                    : "border-red-500/35 bg-red-500/15 text-red-200";
              const nextCat: ScreenTimeCategory =
                cat === "distracting"
                  ? "study"
                  : cat === "study"
                    ? "neutral"
                    : "distracting";

              return (
                <div
                  key={ruleKey}
                  className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] ${style}`}
                >
                  <button
                    type="button"
                    onClick={() =>
                      handleSetRule(
                        ruleKey,
                        presetNameById.get(ruleKey) ?? ruleKey,
                        nextCat
                      )
                    }
                    title="Click to cycle category"
                    className="font-mono font-medium hover:underline"
                  >
                    {ruleKey}
                  </button>
                  <span className="opacity-70">
                    · {cat === "study" ? "Study" : cat === "neutral" ? "Neutral" : "Distracting"}
                  </span>
                  <button
                    type="button"
                    onClick={() => handleRemoveRule(ruleKey)}
                    aria-label={`Remove rule for ${ruleKey}`}
                    className="ml-0.5 rounded-full px-1 text-white/65 transition hover:bg-black/25 hover:text-white"
                  >
                    &times;
                  </button>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
