import { createAuth } from "@soundkit/auth";
import {
  PREMIUM_INCLUDED_SEATS,
  PREMIUM_MONTHLY_PRICE_CENTS,
  PREMIUM_PLAN_CODE,
} from "@soundkit/auth/plan-limits";
import { createDb, isDatabaseConfigured } from "@soundkit/db";
import { planCatalog } from "@soundkit/db/schema/plans";
import { eq } from "drizzle-orm";

import { CONFIGURED_PAID_PLAN_CODES, FREE_PLAN_CODES } from "@/lib/plan-codes";
import { billableSeatsForCheckout } from "@/lib/plan-seats";

export const PREMIUM_PLAN_ENTITLEMENTS = {
  canCreateLiveBattles: true,
  canHostLiveStreams: true,
  canOperatePaidCommunity: true,
  canReceivePayouts: true,
  canSellProducts: true,
  canViewLiveBattles: true,
  canVoteLiveBattles: true,
  canWatchCreatorStreams: true,
  canWatchVod: true,
  isPremium: true,
} as const;

const FALLBACK_PLANS = [
  {
    annualPriceCents: null,
    audience: "artist" as const,
    code: "artist_free",
    entitlements: {},
    isActive: true,
    maxSeats: 1,
    monthlyPriceCents: 0,
    name: "SoundKit Free Artist",
    stripeAnnualPriceId: null,
    stripeMonthlyPriceId: null,
  },
  {
    annualPriceCents: null,
    audience: "all" as const,
    code: PREMIUM_PLAN_CODE,
    entitlements: PREMIUM_PLAN_ENTITLEMENTS,
    isActive: true,
    maxSeats: PREMIUM_INCLUDED_SEATS,
    monthlyPriceCents: PREMIUM_MONTHLY_PRICE_CENTS,
    name: "SoundKit Premium",
    stripeAnnualPriceId: null,
    stripeMonthlyPriceId: null,
  },
  {
    annualPriceCents: null,
    audience: "fan" as const,
    code: "fan_free",
    entitlements: {},
    isActive: true,
    maxSeats: 1,
    monthlyPriceCents: 0,
    name: "SoundKit Free Fan",
    stripeAnnualPriceId: null,
    stripeMonthlyPriceId: null,
  },
] as const;

export const isFreePlan = (planCode: string) => FREE_PLAN_CODES.has(planCode);

export const getConfiguredPlanCodes = () => CONFIGURED_PAID_PLAN_CODES;

export const createPlanCheckout = async ({
  cancelUrl,
  customerType = "organization",
  planCode,
  referenceId,
  request,
  seats,
  successUrl,
}: {
  cancelUrl: string;
  customerType?: "organization" | "user";
  planCode: string;
  referenceId: string;
  request: Request;
  seats?: number;
  successUrl: string;
}) => {
  if (isFreePlan(planCode)) {
    return {
      checkoutUrl: null,
      requiresCheckout: false,
      setupRequired: false,
    };
  }

  if (!getConfiguredPlanCodes().has(planCode)) {
    return {
      checkoutUrl: null,
      requiresCheckout: false,
      setupRequired: true,
    };
  }

  const auth = createAuth();

  if (!("upgradeSubscription" in auth.api)) {
    return {
      checkoutUrl: null,
      requiresCheckout: true,
      setupRequired: true,
    };
  }

  try {
    const upgradeSubscription = auth.api.upgradeSubscription as (input: {
        body: {
          cancelUrl: string;
          customerType: "organization" | "user";
          disableRedirect: boolean;
          plan: string;
          referenceId: string;
          seats?: number;
          successUrl: string;
        };
        headers: Headers;
      }) => Promise<unknown>,
      result = await upgradeSubscription({
        body: {
          cancelUrl,
          customerType,
          disableRedirect: true,
          plan: planCode,
          referenceId,
          seats: billableSeatsForCheckout({ planCode, seats }),
          successUrl,
        },
        headers: request.headers,
      }),
      url =
        typeof result === "object" &&
        result !== null &&
        "url" in result &&
        typeof result.url === "string"
          ? result.url
          : null;

    return {
      checkoutUrl: url,
      requiresCheckout: Boolean(url),
      setupRequired: !url,
    };
  } catch {
    return {
      checkoutUrl: null,
      requiresCheckout: true,
      setupRequired: true,
    };
  }
};

export const getPlanRows = async () => {
  if (!isDatabaseConfigured()) {
    return [];
  }

  const db = createDb(),
    rows = await db.select().from(planCatalog);

  if (rows.length === 0) {
    return [...FALLBACK_PLANS];
  }

  const allowedRows = rows.filter(
      (plan) =>
        FREE_PLAN_CODES.has(plan.code) ||
        CONFIGURED_PAID_PLAN_CODES.has(plan.code)
    ),
    rowsByCode = new Map(allowedRows.map((plan) => [plan.code, plan]));

  return FALLBACK_PLANS.map(
    (fallback) => rowsByCode.get(fallback.code) ?? fallback
  );
};

export const getPlanByCode = async (code: string) => {
  if (!isDatabaseConfigured()) {
    return null;
  }

  const db = createDb(),
    [plan] = await db
      .select()
      .from(planCatalog)
      .where(eq(planCatalog.code, code))
      .limit(1);

  return plan ?? null;
};
