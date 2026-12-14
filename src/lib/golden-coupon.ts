export const GOLDEN_TARGET_QUALIFIED_INVITES = 5;

export interface GoldenReferralCandidate {
  status?: string | null;
}

export function countCompletedReferrals(
  summary:
    | { referrer_referrals?: ReadonlyArray<GoldenReferralCandidate> | null }
    | null
    | undefined
): number {
  const list = summary?.referrer_referrals;
  if (!Array.isArray(list)) return 0;
  let completed = 0;
  for (const item of list) {
    if (item && item.status === "completed") {
      completed += 1;
    }
  }
  return completed;
}

export function hasUnlockedGoldenCoupon(
  summary:
    | { referrer_referrals?: ReadonlyArray<GoldenReferralCandidate> | null }
    | null
    | undefined
): boolean {
  return countCompletedReferrals(summary) >= GOLDEN_TARGET_QUALIFIED_INVITES;
}
