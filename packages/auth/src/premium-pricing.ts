import { createDb, isDatabaseConfigured } from "@soundkit/db";
import { subscription } from "@soundkit/db/schema/auth";
import { planCatalog, premiumPriceVersions } from "@soundkit/db/schema/plans";
import { env } from "@soundkit/env/server";
import { eq } from "drizzle-orm";

import { PREMIUM_PLAN_CODE } from "./plan-limits";

export type PremiumPriceVersion = typeof premiumPriceVersions.$inferSelect;

const getEnvValue = (key: string) =>
    (env as unknown as Record<string, string | undefined>)[key]?.trim() ?? "",
  usablePriceId = (priceId: string | null | undefined) =>
    priceId && !priceId.startsWith("price_dev_") ? priceId : "";

/** Pure active-version selection used by both checkout and tests. */
export const selectActivePremiumPriceVersion = <
  T extends {
    effectiveFrom: Date;
    effectiveTo: Date | null;
    isActive: boolean;
    planCode: string;
  },
>(
  versions: readonly T[],
  now = new Date()
) =>
  versions
    .filter(
      (version) =>
        version.isActive &&
        version.planCode === PREMIUM_PLAN_CODE &&
        version.effectiveFrom <= now &&
        (!version.effectiveTo || version.effectiveTo > now)
    )
    .toSorted(
      (left, right) => right.effectiveFrom.getTime() - left.effectiveFrom.getTime()
    )[0] ?? null;

export interface StripeSubscriptionPriceSnapshot {
  priceId: string;
  unitAmountCents: number | null;
}

/** Extracts the billed recurring price from a Stripe subscription payload. */
export const extractStripeSubscriptionPrice = (
  stripeSubscription: unknown
): StripeSubscriptionPriceSnapshot | null => {
  const data = (
      stripeSubscription as {
        items?: { data?: unknown[] };
      } | null
    )?.items?.data,
    first = data?.[0] as
      | {
          price?: { amount?: unknown; id?: unknown; unit_amount?: unknown };
          plan?: { amount?: unknown; id?: unknown; unit_amount?: unknown };
        }
      | undefined,
    price = first?.price ?? first?.plan;

  if (typeof price?.id !== "string" || !price.id) {
    return null;
  }

  const amount =
    typeof price.unit_amount === "number"
      ? price.unit_amount
      : typeof price.amount === "number"
        ? price.amount
        : null;

  return { priceId: price.id, unitAmountCents: amount };
};

type PricePersistenceDb = ReturnType<typeof createDb>;

export interface SubscriptionPriceAssignment {
  billedAmountCents: number | null;
  premiumPriceVersionId: string | null;
}

/**
 * Persists the subscription's own price version and billed amount. Existing
 * subscriptions are only touched when their own Stripe subscription changes,
 * so a new price version affects new subscriptions without repricing others.
 */
export const persistSubscriptionPremiumPrice = async ({
  db = createDb(),
  stripeSubscription,
  subscriptionId,
}: {
  db?: PricePersistenceDb;
  stripeSubscription: unknown;
  subscriptionId: string;
}): Promise<SubscriptionPriceAssignment | null> => {
  const snapshot = extractStripeSubscriptionPrice(stripeSubscription);
  if (!snapshot || !subscriptionId) {
    return null;
  }

  let version: {
    id: string;
    stripePriceId: string;
    unitAmountCents: number;
  } | null = null;
  try {
    const [row] = await db
      .select({
        id: premiumPriceVersions.id,
        stripePriceId: premiumPriceVersions.stripePriceId,
        unitAmountCents: premiumPriceVersions.unitAmountCents,
      })
      .from(premiumPriceVersions)
      .where(eq(premiumPriceVersions.stripePriceId, snapshot.priceId))
      .limit(1);
    version = row ?? null;
  } catch {
    version = null;
  }

  const assignment: SubscriptionPriceAssignment = {
    billedAmountCents:
      snapshot.unitAmountCents ?? version?.unitAmountCents ?? null,
    premiumPriceVersionId: version?.id ?? null,
  };

  try {
    await db
      .update(subscription)
      .set(assignment)
      .where(eq(subscription.id, subscriptionId));
  } catch (error) {
    console.warn("Subscription price persistence failed", {
      error: error instanceof Error ? error.message : String(error),
      subscriptionId,
    });
  }

  return assignment;
};

/**
 * Returns the currently effective price version for the single Premium plan.
 * Effective dates make future price changes a data/config update rather than
 * a code deploy.
 */
export const getActivePremiumPriceVersion = async (
  now = new Date()
): Promise<PremiumPriceVersion | null> => {
  if (!isDatabaseConfigured()) {
    return null;
  }

  try {
    const versions = await createDb()
      .select()
      .from(premiumPriceVersions)
      .where(eq(premiumPriceVersions.planCode, PREMIUM_PLAN_CODE));

    return selectActivePremiumPriceVersion(versions, now);
  } catch {
    return null;
  }
};

/** Resolves the Stripe Price ID used for new Premium checkouts. */
export const loadCheckoutPremiumPriceId = async (
  now = new Date()
): Promise<string> => {
  const version = await getActivePremiumPriceVersion(now);
  if (usablePriceId(version?.stripePriceId)) {
    return version?.stripePriceId ?? "";
  }

  const envPriceId = usablePriceId(
    getEnvValue("STRIPE_SOUNDKIT_PREMIUM_MONTHLY_PRICE_ID")
  );
  if (envPriceId) {
    return envPriceId;
  }

  if (!isDatabaseConfigured()) {
    return "";
  }

  try {
    const [catalog] = await createDb()
      .select({ stripeMonthlyPriceId: planCatalog.stripeMonthlyPriceId })
      .from(planCatalog)
      .where(eq(planCatalog.code, PREMIUM_PLAN_CODE))
      .limit(1);

    return usablePriceId(catalog?.stripeMonthlyPriceId);
  } catch {
    return "";
  }
};
