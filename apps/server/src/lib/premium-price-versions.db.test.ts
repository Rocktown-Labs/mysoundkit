/* eslint-disable one-var, sort-vars */
/* oxlint-disable node/no-top-level-await, prefer-named-capture-group, promise/avoid-new, unicorn/no-await-expression-member */

import { createStripePlans } from "@soundkit/auth/plans";
import {
  getActivePremiumPriceVersion,
  persistSubscriptionPremiumPrice,
} from "@soundkit/auth/premium-pricing";
import type { createDb } from "@soundkit/db";
import { subscription, user } from "@soundkit/db/schema/auth";
import { planCatalog, premiumPriceVersions } from "@soundkit/db/schema/plans";
import { eq, like } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import {
  ensurePremiumPriceVersion,
  updatePlanCatalogPremiumPrice,
} from "@/lib/premium-price-versions";

const DATABASE_URL =
  process.env.SOUNDKIT_TEST_DATABASE_URL ??
  "postgres://soundkit_test:soundkit_test@127.0.0.1:5432/soundkit_test?sslmode=disable";
const PREFIX = "db-test-pv",
  OLD_PRICE_ID = "price_db_test_pv_2299",
  NEW_PRICE_ID = "price_db_test_pv_1499",
  OLD_EFFECTIVE = new Date("2026-01-01T00:00:00.000Z"),
  NEW_EFFECTIVE = new Date("2026-06-01T00:00:00.000Z"),
  OLD_SUB_ID = `${PREFIX}-sub-old`,
  NEW_SUB_ID = `${PREFIX}-sub-new`,
  OLD_USER_ID = `${PREFIX}-user-old`,
  NEW_USER_ID = `${PREFIX}-user-new`,
  probeDatabase = async (url: string) => {
    if (process.env.SOUNDKIT_DISABLE_DB_TESTS === "true") {
      return false;
    }

    const match = /^postgres:\/\/(?:[^:]+:[^@]+@)?([^:/]+):(\d+)/u.exec(url);
    if (!match) {
      return false;
    }

    const [, host, port] = match;
    try {
      const { default: net } = await import("node:net");
      return await new Promise<boolean>((resolve) => {
        const socket = net.connect(Number(port), host, () => {
          socket.destroy();
          resolve(true);
        });
        socket.setTimeout(3000, () => {
          socket.destroy();
          resolve(false);
        });
        socket.on("error", () => {
          socket.destroy();
          resolve(false);
        });
      });
    } catch {
      return false;
    }
  };

const dbConnected = await probeDatabase(DATABASE_URL);
process.env.DATABASE_URL = DATABASE_URL;

describe.skipIf(!dbConnected)("versioned Premium pricing", () => {
  let db: ReturnType<typeof createDb>;
  let oldVersionId = "";
  let newVersionId = "";
  let originalEnvPriceId: string | undefined;

  const cleanup = async () => {
    await db.delete(subscription).where(like(subscription.id, `${PREFIX}%`));
    await db.delete(user).where(like(user.id, `${PREFIX}%`));
    await db
      .delete(premiumPriceVersions)
      .where(like(premiumPriceVersions.stripePriceId, "price_db_test_pv_%"));
    await db
      .delete(planCatalog)
      .where(eq(planCatalog.code, "soundkit_premium"));
  };

  beforeAll(async () => {
    originalEnvPriceId = process.env.STRIPE_SOUNDKIT_PREMIUM_MONTHLY_PRICE_ID;
    delete process.env.STRIPE_SOUNDKIT_PREMIUM_MONTHLY_PRICE_ID;

    const dbModule = await import("@soundkit/db");
    db = dbModule.createDb();
    await cleanup();

    const oldVersion = await ensurePremiumPriceVersion({
      db,
      effectiveFrom: OLD_EFFECTIVE,
      stripePriceId: OLD_PRICE_ID,
      unitAmountCents: 2299,
    });
    oldVersionId = oldVersion?.id ?? "";

    await db.insert(user).values([
      { email: `${OLD_USER_ID}@test.dev`, id: OLD_USER_ID, name: "Old Sub" },
      { email: `${NEW_USER_ID}@test.dev`, id: NEW_USER_ID, name: "New Sub" },
    ]);
    await db.insert(subscription).values({
      billedAmountCents: 2299,
      id: OLD_SUB_ID,
      plan: "soundkit_premium",
      premiumPriceVersionId: oldVersionId,
      referenceId: OLD_USER_ID,
      status: "active",
    });
  });

  afterAll(async () => {
    await cleanup();
    if (originalEnvPriceId === undefined) {
      delete process.env.STRIPE_SOUNDKIT_PREMIUM_MONTHLY_PRICE_ID;
    } else {
      process.env.STRIPE_SOUNDKIT_PREMIUM_MONTHLY_PRICE_ID = originalEnvPriceId;
    }
  });

  it("records effective-dated versions and closes the prior version", async () => {
    expect(oldVersionId).not.toBe("");

    const newVersion = await ensurePremiumPriceVersion({
      db,
      effectiveFrom: NEW_EFFECTIVE,
      stripePriceId: NEW_PRICE_ID,
      unitAmountCents: 1499,
    });
    newVersionId = newVersion?.id ?? "";
    expect(newVersionId).not.toBe("");
    expect(newVersion).toMatchObject({
      effectiveFrom: NEW_EFFECTIVE,
      effectiveTo: null,
      isActive: true,
      planCode: "soundkit_premium",
      stripePriceId: NEW_PRICE_ID,
      unitAmountCents: 1499,
    });

    expect(
      (await getActivePremiumPriceVersion(new Date("2026-03-01T00:00:00Z")))?.id
    ).toBe(oldVersionId);
    expect(
      (await getActivePremiumPriceVersion(new Date("2026-07-01T00:00:00Z")))?.id
    ).toBe(newVersionId);

    const [oldRow] = await db
      .select()
      .from(premiumPriceVersions)
      .where(eq(premiumPriceVersions.id, oldVersionId));
    expect(oldRow).toMatchObject({
      effectiveTo: NEW_EFFECTIVE,
      stripePriceId: OLD_PRICE_ID,
      unitAmountCents: 2299,
    });

    const idempotent = await ensurePremiumPriceVersion({
      db,
      effectiveFrom: new Date("2026-08-01T00:00:00.000Z"),
      stripePriceId: NEW_PRICE_ID,
      unitAmountCents: 1499,
    });
    expect(idempotent?.id).toBe(newVersionId);
    expect(idempotent?.effectiveFrom).toEqual(NEW_EFFECTIVE);
  });

  it("keeps effective-dated versions non-overlapping when one is inserted earlier", async () => {
    const FUTURE_PRICE_ID = "price_db_test_pv_future_2027",
      BETWEEN_PRICE_ID = "price_db_test_pv_between_2026",
      future = await ensurePremiumPriceVersion({
        db,
        effectiveFrom: new Date("2027-01-01T00:00:00.000Z"),
        stripePriceId: FUTURE_PRICE_ID,
        unitAmountCents: 1899,
      }),
      between = await ensurePremiumPriceVersion({
        db,
        effectiveFrom: new Date("2026-03-01T00:00:00.000Z"),
        stripePriceId: BETWEEN_PRICE_ID,
        unitAmountCents: 1699,
      });

    expect(future).toMatchObject({
      effectiveFrom: new Date("2027-01-01T00:00:00.000Z"),
      effectiveTo: null,
      stripePriceId: FUTURE_PRICE_ID,
    });
    expect(between).toMatchObject({
      effectiveFrom: new Date("2026-03-01T00:00:00.000Z"),
      effectiveTo: new Date("2026-06-01T00:00:00.000Z"),
      stripePriceId: BETWEEN_PRICE_ID,
    });
    expect(
      (await getActivePremiumPriceVersion(new Date("2026-02-01T00:00:00Z")))?.id
    ).toBe(oldVersionId);
    expect(
      (await getActivePremiumPriceVersion(new Date("2026-04-01T00:00:00Z")))
        ?.stripePriceId
    ).toBe(BETWEEN_PRICE_ID);
    expect(
      (await getActivePremiumPriceVersion(new Date("2026-07-01T00:00:00Z")))?.id
    ).toBe(newVersionId);
    expect(
      (await getActivePremiumPriceVersion(new Date("2027-06-01T00:00:00Z")))
        ?.stripePriceId
    ).toBe(FUTURE_PRICE_ID);
  });

  it("assigns a new price version only to new subscriptions", async () => {
    // The new subscriber row is created by Better Auth before the Stripe hook
    // persists its price snapshot.
    await db.insert(subscription).values({
      billedAmountCents: null,
      id: NEW_SUB_ID,
      plan: "soundkit_premium",
      premiumPriceVersionId: null,
      referenceId: NEW_USER_ID,
      status: "active",
    });

    const oldBefore = await db
        .select({
          billedAmountCents: subscription.billedAmountCents,
          premiumPriceVersionId: subscription.premiumPriceVersionId,
        })
        .from(subscription)
        .where(eq(subscription.id, OLD_SUB_ID)),
      persisted = await persistSubscriptionPremiumPrice({
        db,
        stripeSubscription: {
          items: {
            data: [{ price: { id: NEW_PRICE_ID, unit_amount: 1499 } }],
          },
        },
        subscriptionId: NEW_SUB_ID,
      });

    expect(persisted).toEqual({
      billedAmountCents: 1499,
      premiumPriceVersionId: newVersionId,
    });

    const [newRow] = await db
        .select({
          billedAmountCents: subscription.billedAmountCents,
          premiumPriceVersionId: subscription.premiumPriceVersionId,
        })
        .from(subscription)
        .where(eq(subscription.id, NEW_SUB_ID)),
      oldAfter = await db
        .select({
          billedAmountCents: subscription.billedAmountCents,
          premiumPriceVersionId: subscription.premiumPriceVersionId,
        })
        .from(subscription)
        .where(eq(subscription.id, OLD_SUB_ID));
    expect(newRow).toEqual({
      billedAmountCents: 1499,
      premiumPriceVersionId: newVersionId,
    });
    expect(oldAfter).toEqual(oldBefore);
    expect(oldAfter[0]).toEqual({
      billedAmountCents: 2299,
      premiumPriceVersionId: oldVersionId,
    });
  });

  it("parses legacy Stripe amount snapshots and ignores invalid payloads", async () => {
    expect(
      await persistSubscriptionPremiumPrice({
        db,
        stripeSubscription: {
          items: {
            data: [{ plan: { amount: 2299, id: OLD_PRICE_ID } }],
          },
        },
        subscriptionId: OLD_SUB_ID,
      })
    ).toEqual({
      billedAmountCents: 2299,
      premiumPriceVersionId: oldVersionId,
    });
    expect(
      await persistSubscriptionPremiumPrice({
        db,
        stripeSubscription: { items: { data: [] } },
        subscriptionId: NEW_SUB_ID,
      })
    ).toBeNull();

    const [newRow] = await db
      .select({
        billedAmountCents: subscription.billedAmountCents,
        premiumPriceVersionId: subscription.premiumPriceVersionId,
      })
      .from(subscription)
      .where(eq(subscription.id, NEW_SUB_ID));
    expect(newRow).toEqual({
      billedAmountCents: 1499,
      premiumPriceVersionId: newVersionId,
    });
  });

  it("offers only the single soundkit_premium plan at checkout", async () => {
    const plans = await createStripePlans();

    expect(plans).toEqual([
      {
        group: "premium",
        limits: { communities: 1, members: 5 },
        name: "soundkit_premium",
        priceId: NEW_PRICE_ID,
      },
    ]);
    expect(
      plans.some(
        (plan) =>
          plan.name === "soundkit_premium_artist" ||
          plan.name === "soundkit_premium_fan" ||
          plan.name === "artist_team" ||
          plan.name === "fan_family"
      )
    ).toBe(false);
  });

  it("updates the public catalog to the current price and Stripe price id", async () => {
    await db.insert(planCatalog).values({
      annualPriceCents: 22_990,
      audience: "all",
      code: "soundkit_premium",
      entitlements: { isPremium: true },
      isActive: true,
      maxSeats: 5,
      monthlyPriceCents: 2299,
      name: "SoundKit Premium",
      stripeAnnualPriceId: "price_db_test_pv_annual",
      stripeMonthlyPriceId: OLD_PRICE_ID,
    });

    await updatePlanCatalogPremiumPrice({
      db,
      monthlyPriceCents: 1499,
      stripeMonthlyPriceId: NEW_PRICE_ID,
    });

    const [row] = await db
      .select()
      .from(planCatalog)
      .where(eq(planCatalog.code, "soundkit_premium"));
    expect(row).toMatchObject({
      annualPriceCents: null,
      monthlyPriceCents: 1499,
      stripeAnnualPriceId: null,
      stripeMonthlyPriceId: NEW_PRICE_ID,
    });
  });
});
