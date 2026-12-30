/* oxlint-disable one-var */
import {
  LEGACY_PREMIUM_MONTHLY_PRICE_CENTS,
  LEGACY_PREMIUM_PLAN_CODES,
  PREMIUM_PLAN_CODE,
} from "@soundkit/auth/plan-limits";

export type RepricingProrationBehavior =
  | "always_invoice"
  | "create_prorations"
  | "none";

export interface LegacyRepricingCandidate {
  billedAmountCents: number | null;
  plan: string;
  premiumPriceVersionId: string | null;
  referenceId: string;
  status: string;
  stripeSubscriptionId: string | null;
  subscriptionId: string;
  userId: string | null;
}

const LEGACY_CODES = new Set<string>(LEGACY_PREMIUM_PLAN_CODES);

/**
 * Existing $22.99 subscribers are the legacy split-plan cohort plus old
 * single-plan rows that predate price-version tracking. Price-versioned
 * single-plan subscriptions are excluded so a later $22.99 price version is
 * never treated as a legacy cohort.
 */
export const isLegacy2299CohortSubscription = ({
  billedAmountCents,
  plan,
  premiumPriceVersionId,
}: {
  billedAmountCents: number | null;
  plan: string;
  premiumPriceVersionId: string | null;
}) =>
  LEGACY_CODES.has(plan) ||
  (plan === PREMIUM_PLAN_CODE &&
    !premiumPriceVersionId &&
    (billedAmountCents === null ||
      billedAmountCents === LEGACY_PREMIUM_MONTHLY_PRICE_CENTS));

/**
 * Selects only active legacy Premium subscriptions that still bill at the old
 * $22.99 price. New single-plan subscribers (including price-versioned $22.99
 * subscribers created later) are excluded unless their own plan code is a
 * legacy split plan.
 */
export const selectLegacyCohortForRepricing = ({
  candidates,
  subscriptionIds,
  userIds,
}: {
  candidates: LegacyRepricingCandidate[];
  subscriptionIds?: string[];
  userIds?: string[];
}) => {
  const subscriptionIdSet = subscriptionIds ? new Set(subscriptionIds) : null,
    userIdSet = userIds ? new Set(userIds) : null;

  return candidates
    .filter(
      (candidate) =>
        ["active", "trialing"].includes(candidate.status) &&
        isLegacy2299CohortSubscription(candidate) &&
        (!subscriptionIdSet ||
          subscriptionIdSet.has(candidate.subscriptionId)) &&
        (!userIdSet ||
          (candidate.userId !== null && userIdSet.has(candidate.userId)))
    )
    .toSorted((left, right) =>
      left.subscriptionId.localeCompare(right.subscriptionId)
    );
};

export const buildRepricingDryRun = ({
  candidates,
  prorationBehavior,
  targetPriceId,
  targetPriceVersionId,
  targetUnitAmountCents,
}: {
  candidates: LegacyRepricingCandidate[];
  prorationBehavior: RepricingProrationBehavior;
  targetPriceId: string;
  targetPriceVersionId: string;
  targetUnitAmountCents: number;
}) => ({
  candidateCount: candidates.length,
  candidates: candidates.map((candidate) => ({
    currentBilledAmountCents:
      candidate.billedAmountCents ?? LEGACY_PREMIUM_MONTHLY_PRICE_CENTS,
    plan: candidate.plan,
    referenceId: candidate.referenceId,
    stripeSubscriptionId: candidate.stripeSubscriptionId,
    subscriptionId: candidate.subscriptionId,
    targetBilledAmountCents: targetUnitAmountCents,
    targetPriceId,
    targetPriceVersionId,
    userId: candidate.userId,
  })),
  dryRun: true as const,
  prorationBehavior,
});
