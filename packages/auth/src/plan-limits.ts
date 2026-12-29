export const PREMIUM_PLAN_CODE = "soundkit_premium";
export const LEGACY_PREMIUM_PLAN_CODES = [
  "soundkit_premium_artist",
  "soundkit_premium_fan",
  "artist_premium",
  "listener_premium",
] as const;
export const LEGACY_TEAM_PREMIUM_PLAN_CODES = [
  "artist_team",
  "fan_family",
] as const;
// Plans whose active subscriptions fund the monthly creator pool.
export const FUNDED_PREMIUM_PLAN_CODES = [
  PREMIUM_PLAN_CODE,
  ...LEGACY_PREMIUM_PLAN_CODES,
] as const;
export const PREMIUM_PLAN_CODES = new Set<string>([
  ...FUNDED_PREMIUM_PLAN_CODES,
  ...LEGACY_TEAM_PREMIUM_PLAN_CODES,
]);
export const PREMIUM_INCLUDED_SEATS = 5;
export const LEGACY_TEAM_PLAN_SEATS = 5;
export const PREMIUM_MONTHLY_PRICE_CENTS = 1499;
export const LEGACY_PREMIUM_MONTHLY_PRICE_CENTS = 2299;
export const CREATOR_SHARE_BASIS_POINTS = 2000;
export const CREATOR_ALLOCATION_FLOOR_CENTS = 250;
export const CREATOR_ALLOCATION_CAP_CENTS = 500;

/**
 * Premium access is tied to an active subscription, not to one Stripe price
 * version or display name. New and legacy plan codes are both recognized.
 */
export const isPremiumPlanCode = (plan: string | null | undefined) =>
  Boolean(
    plan &&
      (PREMIUM_PLAN_CODES.has(plan) ||
        plan.toLowerCase().startsWith("soundkit_premium_"))
  );
