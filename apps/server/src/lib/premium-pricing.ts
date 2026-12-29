/* oxlint-disable one-var, sort-vars */
import {
  CREATOR_ALLOCATION_CAP_CENTS,
  CREATOR_ALLOCATION_FLOOR_CENTS,
  CREATOR_SHARE_BASIS_POINTS,
  LEGACY_PREMIUM_MONTHLY_PRICE_CENTS,
  PREMIUM_MONTHLY_PRICE_CENTS,
  PREMIUM_PLAN_CODE,
} from "@soundkit/auth/plan-limits";

export {
  getActivePremiumPriceVersion,
  loadCheckoutPremiumPriceId,
} from "@soundkit/auth/premium-pricing";

export {
  CREATOR_ALLOCATION_CAP_CENTS,
  CREATOR_ALLOCATION_FLOOR_CENTS,
  CREATOR_SHARE_BASIS_POINTS,
  LEGACY_PREMIUM_MONTHLY_PRICE_CENTS,
  PREMIUM_MONTHLY_PRICE_CENTS,
  PREMIUM_PLAN_CODE,
} from "@soundkit/auth/plan-limits";

export interface CreatorPoolAllocationConfig {
  creatorAllocationCapCents?: number;
  creatorAllocationFloorCents?: number;
  creatorShareBasisPoints?: number;
}

/**
 * Creator pool share = share% of the amount actually billed, clamped to the
 * configured floor and cap. At 20%: $14.99 -> 300c, $22.99 -> 460c.
 */
export const calculateCreatorAllocationCents = ({
  billedAmountCents,
  creatorAllocationCapCents = CREATOR_ALLOCATION_CAP_CENTS,
  creatorAllocationFloorCents = CREATOR_ALLOCATION_FLOOR_CENTS,
  creatorShareBasisPoints = CREATOR_SHARE_BASIS_POINTS,
}: CreatorPoolAllocationConfig & {
  billedAmountCents: number;
}) => {
  if (!(Number.isFinite(billedAmountCents) && billedAmountCents > 0)) {
    return 0;
  }

  const safeBasisPoints = Number.isFinite(creatorShareBasisPoints)
      ? Math.max(0, creatorShareBasisPoints)
      : CREATOR_SHARE_BASIS_POINTS,
    rawShareCents = Math.round(
      (billedAmountCents * safeBasisPoints) / 10_000
    ),
    floorCents = Math.max(0, creatorAllocationFloorCents),
    capCents = Math.max(floorCents, creatorAllocationCapCents);

  return Math.max(floorCents, Math.min(capCents, rawShareCents));
};

/**
 * Billed amount always comes from the subscription's stored price/version.
 * Legacy subscriptions predate price-version tracking and were billed $22.99;
 * new single-plan subscriptions fall back to the active version or $14.99.
 */
export const resolveSubscriptionBilledAmountCents = ({
  activePremiumPriceVersionCents,
  billedAmountCents,
  planCatalogMonthlyPriceCents,
  planCode,
  priceVersionUnitAmountCents,
}: {
  activePremiumPriceVersionCents?: number | null;
  billedAmountCents?: number | null;
  planCatalogMonthlyPriceCents?: number | null;
  planCode: string;
  priceVersionUnitAmountCents?: number | null;
}) => {
  // A stored billed amount is authoritative even when zero (for example a
  // complimentary admin grant or a 100% promotion).
  if (billedAmountCents !== null && billedAmountCents !== undefined) {
    return Number.isFinite(billedAmountCents)
      ? Math.max(0, billedAmountCents)
      : 0;
  }

  for (const candidate of [
    priceVersionUnitAmountCents,
    planCatalogMonthlyPriceCents,
  ]) {
    if (Number.isFinite(candidate) && (candidate ?? 0) > 0) {
      return Number(candidate);
    }
  }

  if (planCode === PREMIUM_PLAN_CODE) {
    return Number.isFinite(activePremiumPriceVersionCents) &&
      (activePremiumPriceVersionCents ?? 0) > 0
      ? Number(activePremiumPriceVersionCents)
      : PREMIUM_MONTHLY_PRICE_CENTS;
  }

  return LEGACY_PREMIUM_MONTHLY_PRICE_CENTS;
};
