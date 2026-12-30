import { PREMIUM_PLAN_CODE } from "@soundkit/auth/plan-limits";

export { isPremiumPlanCode } from "@soundkit/auth/plan-limits";

// Only the single Premium plan can be purchased. Legacy split plans remain
// recognizable for existing subscriptions and entitlements, but are hidden
// from checkout and the pricing catalog.
export const CONFIGURED_PAID_PLAN_CODES = new Set([PREMIUM_PLAN_CODE]),
  FREE_PLAN_CODES = new Set(["artist_free", "fan_free"]);
