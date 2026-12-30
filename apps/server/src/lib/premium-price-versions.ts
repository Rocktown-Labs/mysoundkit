/* oxlint-disable one-var */
import type { createDb } from "@soundkit/db";
import { planCatalog, premiumPriceVersions } from "@soundkit/db/schema/plans";
import { and, asc, eq, gt, isNull, lte, or } from "drizzle-orm";

type SoundKitDb = ReturnType<typeof createDb>;

export interface PremiumPriceVersionInput {
  createdByUserId?: string | null;
  db: SoundKitDb;
  effectiveFrom: Date;
  metadata?: Record<string, unknown> | null;
  planCode?: string;
  stripePriceId: string;
  unitAmountCents: number;
}

/**
 * Records a new immutable price version. Existing versions are never deleted or
 * repriced; currently active versions are closed at the new effective date so
 * new checkouts only see the new Stripe Price ID. Subscriptions keep the price
 * version they were created on until an explicit admin migration runs.
 */
export const ensurePremiumPriceVersion = async ({
  createdByUserId,
  db,
  effectiveFrom,
  metadata,
  planCode = "soundkit_premium",
  stripePriceId,
  unitAmountCents,
}: PremiumPriceVersionInput) => {
  const [existing] = await db
    .select()
    .from(premiumPriceVersions)
    .where(eq(premiumPriceVersions.stripePriceId, stripePriceId))
    .limit(1);

  if (existing) {
    return existing;
  }

  const activeVersion = eq(premiumPriceVersions.isActive, true),
    openAtEffectiveDate = or(
      isNull(premiumPriceVersions.effectiveTo),
      gt(premiumPriceVersions.effectiveTo, effectiveFrom)
    ),
    samePlan = eq(premiumPriceVersions.planCode, planCode),
    startedAtOrBefore = lte(premiumPriceVersions.effectiveFrom, effectiveFrom);

  await db
    .update(premiumPriceVersions)
    .set({
      effectiveTo: effectiveFrom,
      updatedAt: effectiveFrom,
    })
    .where(
      and(samePlan, activeVersion, startedAtOrBefore, openAtEffectiveDate)
    );

  const [nextVersion] = await db
      .select({ effectiveFrom: premiumPriceVersions.effectiveFrom })
      .from(premiumPriceVersions)
      .where(
        and(
          samePlan,
          activeVersion,
          gt(premiumPriceVersions.effectiveFrom, effectiveFrom),
          openAtEffectiveDate
        )
      )
      .orderBy(asc(premiumPriceVersions.effectiveFrom))
      .limit(1),
    id = crypto.randomUUID();

  await db
    .insert(premiumPriceVersions)
    .values({
      billingInterval: "month",
      createdByUserId: createdByUserId ?? null,
      currency: "USD",
      effectiveFrom,
      effectiveTo: nextVersion?.effectiveFrom ?? null,
      id,
      isActive: true,
      metadata: metadata ?? null,
      planCode,
      stripePriceId,
      unitAmountCents,
    })
    .onConflictDoNothing();

  const [persisted] = await db
    .select()
    .from(premiumPriceVersions)
    .where(eq(premiumPriceVersions.stripePriceId, stripePriceId))
    .limit(1);

  if (persisted) {
    return persisted;
  }

  return null;
};

export const updatePlanCatalogPremiumPrice = async ({
  db,
  monthlyPriceCents,
  stripeMonthlyPriceId,
}: {
  db: SoundKitDb;
  monthlyPriceCents: number;
  stripeMonthlyPriceId: string;
}) => {
  await db
    .update(planCatalog)
    .set({
      annualPriceCents: null,
      monthlyPriceCents,
      stripeAnnualPriceId: null,
      stripeMonthlyPriceId,
    })
    .where(eq(planCatalog.code, "soundkit_premium"));
};
