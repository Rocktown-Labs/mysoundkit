import { env } from "@soundkit/env/server";

import {
  LEGACY_PREMIUM_PLAN_CODES,
  PREMIUM_PLAN_CODE,
} from "./plan-limits";
import {
  getActivePremiumPriceVersion,
  loadCheckoutPremiumPriceId,
} from "./premium-pricing";

const getEnvValue = (key: string) =>
  (env as unknown as Record<string, string | undefined>)[key]?.trim() ?? "";

/**
 * Checkout exposes one Premium plan for both fans and artists. Only the
 * currently effective price version (or the production env fallback before a
 * version row is seeded) is returned; legacy split, Team, family, founding,
 * and annual offers are intentionally omitted.
 */
export const createStripePlans = async () => {
  const priceId = await loadCheckoutPremiumPriceId();
  if (!priceId) {
    return [];
  }

  return [
    {
      group: "premium",
      limits: { communities: 1, members: 5 },
      name: PREMIUM_PLAN_CODE,
      priceId,
    },
  ];
};

/** Used by tests and diagnostics without exposing legacy checkout plans. */
export const getKnownLegacyPremiumPlanCodes = () => [
  ...LEGACY_PREMIUM_PLAN_CODES,
];

export const hasConfiguredPremiumPrice = async () =>
  Boolean(await loadCheckoutPremiumPriceId());

export const getCurrentPremiumPriceVersion = getActivePremiumPriceVersion;

export const premiumPriceEnvKey = "STRIPE_SOUNDKIT_PREMIUM_MONTHLY_PRICE_ID";

export const configuredPremiumEnvPriceId = () =>
  getEnvValue(premiumPriceEnvKey);

/** @deprecated The single plan is not annual. Kept for type compatibility. */
export const premiumAnnualPriceId = "";
