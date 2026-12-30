/* eslint-disable one-var, sort-vars */
/* oxlint-disable node/no-top-level-await, node/callback-return, prefer-named-capture-group, promise/avoid-new, unicorn/no-await-expression-member */

import { OpenAPIHono } from "@hono/zod-openapi";
import { getActivePremiumPriceVersion } from "@soundkit/auth/premium-pricing";
import type { createDb } from "@soundkit/db";
import { subscription, user } from "@soundkit/db/schema/auth";
import { planCatalog, premiumPriceVersions } from "@soundkit/db/schema/plans";
import { eq, like } from "drizzle-orm";
import {
  afterAll,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";

import type { AppEnv, AuthenticatedUser } from "@/lib/types";
import adminFinanceRoutes from "@/routes/admin-finance";

const stripeMocks = vi.hoisted(() => ({
  createStripeProduct: vi.fn(),
  createStripeRecurringPrice: vi.fn(),
  listStripePrices: vi.fn(),
  listStripePricesByLookupKey: vi.fn(),
  listStripeProducts: vi.fn(),
  retrieveStripePrice: vi.fn(),
  retrieveStripeSubscription: vi.fn(),
  updateStripeSubscriptionPrice: vi.fn(),
}));
vi.mock("@/lib/stripe", async (original) => ({
  ...(await original<Record<string, unknown>>()),
  ...stripeMocks,
}));

const DATABASE_URL =
  process.env.SOUNDKIT_TEST_DATABASE_URL ??
  "postgres://soundkit_test:soundkit_test@127.0.0.1:5432/soundkit_test?sslmode=disable";
const PREFIX = "db-test-admin-premium",
  TARGET_VERSION_ID = `${PREFIX}-pv-1499`,
  TARGET_PRICE_ID = "price_db_test_admin_1499",
  OLD_VERSION_ID = `${PREFIX}-pv-2299`,
  OLD_PRICE_ID = "price_db_test_admin_2299",
  FUTURE_PRICE_ID = "price_db_test_admin_future",
  SYNC_PRICE_ID = "price_db_test_admin_sync_1499",
  ONE_TIME_PRICE_ID = "price_db_test_admin_one_time",
  ADMIN_USER: AuthenticatedUser = {
    banned: false,
    email: "db-test-admin-premium-admin@test.dev",
    id: `${PREFIX}-admin`,
    name: "Admin",
    role: "admin",
  },
  NON_ADMIN_USER: AuthenticatedUser = {
    banned: false,
    email: "db-test-admin-premium-user@test.dev",
    id: `${PREFIX}-user`,
    name: "Not Admin",
    role: "user",
  },
  USER_IDS = [
    `${PREFIX}-admin`,
    `${PREFIX}-legacy-split`,
    `${PREFIX}-legacy-old`,
    `${PREFIX}-legacy-trialing`,
    `${PREFIX}-new-1499`,
    `${PREFIX}-versioned-2299`,
    `${PREFIX}-canceled-legacy`,
  ],
  SUB_IDS = {
    canceled: `${PREFIX}-sub-canceled-legacy`,
    legacyOld: `${PREFIX}-sub-legacy-old`,
    legacySplit: `${PREFIX}-sub-legacy-split`,
    legacyTrialing: `${PREFIX}-sub-legacy-trialing`,
    new1499: `${PREFIX}-sub-new-1499`,
    versioned2299: `${PREFIX}-sub-versioned-2299`,
  },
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

const appFor = (currentUser: AuthenticatedUser | null) => {
  const app = new OpenAPIHono<AppEnv>();
  app.use("*", async (c, next) => {
    c.set("user", currentUser);
    c.set("session", null);
    await next();
  });
  app.route("/v1/admin/finance", adminFinanceRoutes);
  return app;
};

const postJson = (body: unknown): RequestInit => ({
  body: JSON.stringify(body),
  headers: { "content-type": "application/json" },
  method: "POST",
});

describe.skipIf(!dbConnected)("admin Premium pricing and repricing", () => {
  let db: ReturnType<typeof createDb>;
  let originalStripeKey: string | undefined;

  const cleanup = async () => {
    await db.delete(subscription).where(like(subscription.id, `${PREFIX}%`));
    await db.delete(user).where(like(user.id, `${PREFIX}%`));
    await db
      .delete(premiumPriceVersions)
      .where(like(premiumPriceVersions.stripePriceId, "price_db_test_admin_%"));
    await db
      .delete(planCatalog)
      .where(eq(planCatalog.code, "soundkit_premium"));
  };

  beforeAll(async () => {
    originalStripeKey = process.env.STRIPE_SECRET_KEY;
    const dbModule = await import("@soundkit/db");
    db = dbModule.createDb();
    await cleanup();

    await db.insert(premiumPriceVersions).values([
      {
        effectiveFrom: new Date("2025-01-01T00:00:00.000Z"),
        effectiveTo: new Date("2026-01-01T00:00:00.000Z"),
        id: OLD_VERSION_ID,
        isActive: false,
        planCode: "soundkit_premium",
        stripePriceId: OLD_PRICE_ID,
        unitAmountCents: 2299,
      },
      {
        effectiveFrom: new Date("2026-01-01T00:00:00.000Z"),
        effectiveTo: null,
        id: TARGET_VERSION_ID,
        isActive: true,
        planCode: "soundkit_premium",
        stripePriceId: TARGET_PRICE_ID,
        unitAmountCents: 1499,
      },
    ]);

    await db.insert(user).values(
      USER_IDS.map((id) => ({
        email: `${id}@test.dev`,
        id,
        name: id,
      }))
    );

    await db.insert(subscription).values([
      {
        billedAmountCents: 2299,
        id: SUB_IDS.legacySplit,
        plan: "soundkit_premium_artist",
        premiumPriceVersionId: null,
        referenceId: `${PREFIX}-legacy-split`,
        status: "active",
        stripeSubscriptionId: "sub_stripe_legacy_split",
      },
      {
        billedAmountCents: 2299,
        id: SUB_IDS.legacyOld,
        plan: "soundkit_premium",
        premiumPriceVersionId: null,
        referenceId: `${PREFIX}-legacy-old`,
        status: "active",
        stripeSubscriptionId: "sub_stripe_legacy_old",
      },
      {
        billedAmountCents: null,
        id: SUB_IDS.legacyTrialing,
        plan: "soundkit_premium_fan",
        premiumPriceVersionId: null,
        referenceId: `${PREFIX}-legacy-trialing`,
        status: "trialing",
        stripeSubscriptionId: "sub_stripe_legacy_trialing",
      },
      {
        billedAmountCents: 1499,
        id: SUB_IDS.new1499,
        plan: "soundkit_premium",
        premiumPriceVersionId: TARGET_VERSION_ID,
        referenceId: `${PREFIX}-new-1499`,
        status: "active",
        stripeSubscriptionId: "sub_stripe_new_1499",
      },
      {
        billedAmountCents: 2299,
        id: SUB_IDS.versioned2299,
        plan: "soundkit_premium",
        premiumPriceVersionId: OLD_VERSION_ID,
        referenceId: `${PREFIX}-versioned-2299`,
        status: "active",
        stripeSubscriptionId: "sub_stripe_versioned_2299",
      },
      {
        billedAmountCents: 2299,
        id: SUB_IDS.canceled,
        plan: "soundkit_premium_artist",
        premiumPriceVersionId: null,
        referenceId: `${PREFIX}-canceled-legacy`,
        status: "canceled",
        stripeSubscriptionId: "sub_stripe_canceled_legacy",
      },
    ]);
  });

  beforeEach(() => {
    process.env.STRIPE_SECRET_KEY = "sk_test_db_admin_premium";
    for (const mock of Object.values(stripeMocks)) {
      mock.mockReset();
    }
    stripeMocks.retrieveStripeSubscription.mockImplementation(
      (subscriptionId: string) =>
        Promise.resolve({
          id: subscriptionId,
          items: {
            data: [{ id: `si_${subscriptionId}` }],
          },
        })
    );
    stripeMocks.updateStripeSubscriptionPrice.mockResolvedValue({
      id: "sub_updated",
    });
    stripeMocks.listStripePricesByLookupKey.mockResolvedValue({
      data: [],
      has_more: false,
    });
    stripeMocks.retrieveStripePrice.mockImplementation((priceId: string) =>
      Promise.resolve({
        active: true,
        currency: "usd",
        id: priceId,
        product: "prod_test_premium",
        recurring: { interval: "month" },
        unit_amount: 1699,
      })
    );
  });

  afterAll(async () => {
    await cleanup();
    if (originalStripeKey === undefined) {
      delete process.env.STRIPE_SECRET_KEY;
    } else {
      process.env.STRIPE_SECRET_KEY = originalStripeKey;
    }
  });

  it("rejects non-admin callers before any Stripe or database mutation", async () => {
    const responses = await Promise.all([
      appFor(NON_ADMIN_USER).request(
        "/v1/admin/finance/payments/premium-price-versions",
        postJson({
          effectiveFrom: "2035-01-01T00:00:00.000Z",
          stripePriceId: FUTURE_PRICE_ID,
          unitAmountCents: 1699,
        })
      ),
      appFor(NON_ADMIN_USER).request(
        "/v1/admin/finance/payments/reprice-legacy-premium",
        postJson({ dryRun: false })
      ),
      appFor(null).request(
        "/v1/admin/finance/payments/reprice-legacy-premium",
        postJson({})
      ),
    ]);

    for (const response of responses) {
      expect(response.status).toBe(403);
    }
    expect(stripeMocks.updateStripeSubscriptionPrice).not.toHaveBeenCalled();
    expect(stripeMocks.retrieveStripeSubscription).not.toHaveBeenCalled();
  });

  it("defaults repricing to an unchanged dry run for the $22.99 cohort", async () => {
    const response = await appFor(ADMIN_USER).request(
        "/v1/admin/finance/payments/reprice-legacy-premium",
        postJson({ userIds: USER_IDS })
      ),
      body = (await response.json()) as {
        candidateCount: number;
        candidates: {
          currentBilledAmountCents: number;
          subscriptionId: string;
          targetBilledAmountCents: number;
          targetPriceId: string;
          targetPriceVersionId: string;
        }[];
        dryRun: boolean;
      };

    expect(response.status).toBe(200);
    expect(body.dryRun).toBe(true);
    expect(body.candidateCount).toBe(3);
    expect(
      body.candidates.every(
        (row) =>
          row.targetPriceId === TARGET_PRICE_ID &&
          row.targetPriceVersionId === TARGET_VERSION_ID
      )
    ).toBe(true);
    expect(body.candidates.map((row) => row.subscriptionId).toSorted()).toEqual(
      [
        SUB_IDS.legacyOld,
        SUB_IDS.legacySplit,
        SUB_IDS.legacyTrialing,
      ].toSorted()
    );
    expect(
      body.candidates.every(
        (row) =>
          row.currentBilledAmountCents === 2299 &&
          row.targetBilledAmountCents === 1499
      )
    ).toBe(true);
    expect(stripeMocks.retrieveStripeSubscription).not.toHaveBeenCalled();
    expect(stripeMocks.updateStripeSubscriptionPrice).not.toHaveBeenCalled();

    const [legacySplit] = await db
      .select({
        billedAmountCents: subscription.billedAmountCents,
        plan: subscription.plan,
        premiumPriceVersionId: subscription.premiumPriceVersionId,
      })
      .from(subscription)
      .where(eq(subscription.id, SUB_IDS.legacySplit));
    expect(legacySplit).toEqual({
      billedAmountCents: 2299,
      plan: "soundkit_premium_artist",
      premiumPriceVersionId: null,
    });
  });

  it("moves only the legacy cohort when an explicit live run is requested", async () => {
    const response = await appFor(ADMIN_USER).request(
        "/v1/admin/finance/payments/reprice-legacy-premium",
        postJson({
          dryRun: false,
          prorationBehavior: "create_prorations",
          userIds: USER_IDS,
        })
      ),
      body = (await response.json()) as {
        candidateCount: number;
        dryRun: boolean;
        results: {
          status: string;
          stripeUpdated: boolean;
          subscriptionId: string;
        }[];
        updatedCount: number;
      };

    expect(response.status).toBe(200);
    expect(body).toMatchObject({
      candidateCount: 3,
      dryRun: false,
      updatedCount: 3,
    });
    expect(body.results).toHaveLength(3);
    expect(body.results.every((row) => row.status === "updated")).toBe(true);

    expect(stripeMocks.retrieveStripeSubscription).toHaveBeenCalledTimes(3);
    expect(stripeMocks.updateStripeSubscriptionPrice).toHaveBeenCalledTimes(3);
    expect(stripeMocks.updateStripeSubscriptionPrice).toHaveBeenCalledWith({
      idempotencyKey: `premium-reprice:${SUB_IDS.legacySplit}:${TARGET_VERSION_ID}:create_prorations`,
      priceId: TARGET_PRICE_ID,
      prorationBehavior: "create_prorations",
      subscriptionId: "sub_stripe_legacy_split",
      subscriptionItemId: "si_sub_stripe_legacy_split",
    });

    const rows = await db
        .select({
          billedAmountCents: subscription.billedAmountCents,
          id: subscription.id,
          plan: subscription.plan,
          premiumPriceVersionId: subscription.premiumPriceVersionId,
        })
        .from(subscription)
        .where(like(subscription.id, `${PREFIX}%`)),
      byId = new Map(rows.map((row) => [row.id, row]));

    for (const id of [
      SUB_IDS.legacySplit,
      SUB_IDS.legacyOld,
      SUB_IDS.legacyTrialing,
    ]) {
      expect(byId.get(id)).toMatchObject({
        billedAmountCents: 1499,
        plan: "soundkit_premium",
        premiumPriceVersionId: TARGET_VERSION_ID,
      });
    }
    expect(byId.get(SUB_IDS.new1499)).toMatchObject({
      billedAmountCents: 1499,
      plan: "soundkit_premium",
      premiumPriceVersionId: TARGET_VERSION_ID,
    });
    expect(byId.get(SUB_IDS.versioned2299)).toMatchObject({
      billedAmountCents: 2299,
      plan: "soundkit_premium",
      premiumPriceVersionId: OLD_VERSION_ID,
    });
    expect(byId.get(SUB_IDS.canceled)).toMatchObject({
      billedAmountCents: 2299,
      plan: "soundkit_premium_artist",
      premiumPriceVersionId: null,
    });
  });

  it("records an effective-dated price version through the admin endpoint", async () => {
    const effectiveFrom = "2035-01-01T00:00:00.000Z",
      response = await appFor(ADMIN_USER).request(
        "/v1/admin/finance/payments/premium-price-versions",
        postJson({
          effectiveFrom,
          stripePriceId: FUTURE_PRICE_ID,
          unitAmountCents: 1699,
        })
      ),
      body = (await response.json()) as {
        premiumPriceVersion: {
          effectiveFrom: string;
          effectiveTo: string | null;
          stripePriceId: string;
          unitAmountCents: number;
        };
        stripePriceId: string;
      };

    expect(response.status).toBe(201);
    expect(body.premiumPriceVersion).toMatchObject({
      effectiveFrom: "2035-01-01T00:00:00.000Z",
      effectiveTo: null,
      stripePriceId: FUTURE_PRICE_ID,
      unitAmountCents: 1699,
    });
    expect(body.stripePriceId).toBe(FUTURE_PRICE_ID);

    expect(
      (await getActivePremiumPriceVersion(new Date("2031-01-01T00:00:00Z")))?.id
    ).toBe(TARGET_VERSION_ID);
    expect(
      (await getActivePremiumPriceVersion(new Date("2036-01-01T00:00:00Z")))
        ?.stripePriceId
    ).toBe(FUTURE_PRICE_ID);

    const [targetVersion] = await db
      .select({ effectiveTo: premiumPriceVersions.effectiveTo })
      .from(premiumPriceVersions)
      .where(eq(premiumPriceVersions.id, TARGET_VERSION_ID));
    expect(targetVersion?.effectiveTo).toEqual(new Date(effectiveFrom));
  });

  it("rejects a mismatched Stripe price amount before recording a version", async () => {
    await db
      .delete(premiumPriceVersions)
      .where(eq(premiumPriceVersions.stripePriceId, FUTURE_PRICE_ID));
    const response = await appFor(ADMIN_USER).request(
        "/v1/admin/finance/payments/premium-price-versions",
        postJson({
          effectiveFrom: "2035-01-01T00:00:00.000Z",
          stripePriceId: FUTURE_PRICE_ID,
          unitAmountCents: 1499,
        })
      ),
      body = (await response.json()) as { message: string };

    expect(response.status).toBe(400);
    expect(body.message).toContain("does not match");
    const rows = await db
      .select()
      .from(premiumPriceVersions)
      .where(eq(premiumPriceVersions.stripePriceId, FUTURE_PRICE_ID));
    expect(rows).toHaveLength(0);
  });

  it("rejects a one-time Stripe price before recording a version", async () => {
    stripeMocks.retrieveStripePrice.mockResolvedValueOnce({
      active: true,
      currency: "usd",
      id: ONE_TIME_PRICE_ID,
      product: "prod_test_premium",
      recurring: null,
      unit_amount: 1499,
    });
    const response = await appFor(ADMIN_USER).request(
        "/v1/admin/finance/payments/premium-price-versions",
        postJson({
          stripePriceId: ONE_TIME_PRICE_ID,
          unitAmountCents: 1499,
        })
      ),
      body = (await response.json()) as { message: string };

    expect(response.status).toBe(400);
    expect(body.message).toContain("active monthly USD price");
    const rows = await db
      .select()
      .from(premiumPriceVersions)
      .where(eq(premiumPriceVersions.stripePriceId, ONE_TIME_PRICE_ID));
    expect(rows).toHaveLength(0);
  });

  it("rejects non-admin Stripe catalog sync calls", async () => {
    const response = await appFor(NON_ADMIN_USER).request(
        "/v1/admin/finance/payments/sync-plans",
        postJson({ syncWebhooks: false })
      ),
      body = (await response.json()) as { message: string };

    expect(response.status).toBe(403);
    expect(body.message).toContain("Admin access is required");
    expect(stripeMocks.listStripePrices).not.toHaveBeenCalled();
    expect(stripeMocks.createStripeRecurringPrice).not.toHaveBeenCalled();
  });

  it("creates the Stripe $14.99 price and records the price version from admin sync", async () => {
    stripeMocks.listStripeProducts.mockResolvedValue({
      data: [
        {
          active: true,
          id: "prod_db_test_legacy_artist",
          metadata: { soundkit_plan_code: "soundkit_premium_artist" },
          name: "SoundKit Premium Artist",
        },
      ],
      has_more: false,
    });
    stripeMocks.listStripePrices.mockResolvedValue({
      data: [
        {
          active: true,
          currency: "usd",
          id: "price_db_test_legacy_2299",
          product: "prod_db_test_legacy_artist",
          recurring: { interval: "month" },
          unit_amount: 2299,
        },
      ],
      has_more: false,
    });
    stripeMocks.createStripeProduct.mockImplementation(
      ({ code, name }: { code: string; name: string }) =>
        Promise.resolve({
          active: true,
          id: `prod_db_test_admin_${code}`,
          metadata: { soundkit_plan_code: code },
          name,
        })
    );
    stripeMocks.createStripeRecurringPrice.mockImplementation(
      ({
        amountCents,
        code,
        interval,
        lookupKey,
        productId,
      }: {
        amountCents: number;
        code: string;
        interval: string;
        lookupKey?: string | null;
        productId: string;
      }) =>
        Promise.resolve({
          active: true,
          currency: "usd",
          id: SYNC_PRICE_ID,
          lookup_key: lookupKey,
          metadata: { soundkit_plan_code: code },
          product: productId,
          recurring: { interval },
          unit_amount: amountCents,
        })
    );

    try {
      const response = await appFor(ADMIN_USER).request(
          "/v1/admin/finance/payments/sync-plans",
          postJson({ syncWebhooks: false })
        ),
        body = (await response.json()) as {
          message: string;
          results: {
            code: string;
            monthlyPriceId: string | null;
            productId: string | null;
            status: string;
          }[];
        };

      expect(response.status).toBe(200);
      expect(stripeMocks.createStripeProduct).toHaveBeenCalledWith({
        code: "soundkit_premium",
        name: "SoundKit Premium",
      });
      expect(stripeMocks.createStripeRecurringPrice).toHaveBeenCalledWith(
        expect.objectContaining({
          amountCents: 1499,
          code: "soundkit_premium",
          interval: "month",
          lookupKey: "soundkit_premium_month_1499",
          productId: "prod_db_test_admin_soundkit_premium",
          transferLookupKey: false,
        })
      );
      expect(
        body.results.find((result) => result.code === "soundkit_premium")
      ).toMatchObject({
        monthlyPriceId: SYNC_PRICE_ID,
        productId: "prod_db_test_admin_soundkit_premium",
        status: "created",
      });
      expect(body.message).toContain("$14.99/month");

      const activeVersion = await getActivePremiumPriceVersion(new Date());
      expect(activeVersion).toMatchObject({
        stripePriceId: SYNC_PRICE_ID,
        unitAmountCents: 1499,
      });

      const [catalogPlan] = await db
        .select()
        .from(planCatalog)
        .where(eq(planCatalog.code, "soundkit_premium"));
      expect(catalogPlan).toMatchObject({
        annualPriceCents: null,
        monthlyPriceCents: 1499,
        stripeAnnualPriceId: null,
        stripeMonthlyPriceId: SYNC_PRICE_ID,
      });

      stripeMocks.retrieveStripePrice.mockResolvedValue({
        active: true,
        currency: "usd",
        id: SYNC_PRICE_ID,
        product: "prod_db_test_admin_soundkit_premium",
        recurring: { interval: "month" },
        unit_amount: 1499,
      });
      stripeMocks.createStripeRecurringPrice.mockClear();

      const secondResponse = await appFor(ADMIN_USER).request(
          "/v1/admin/finance/payments/sync-plans",
          postJson({ syncWebhooks: false })
        ),
        secondBody = (await secondResponse.json()) as {
          message: string;
          results: {
            code: string;
            monthlyPriceId: string | null;
            status: string;
          }[];
        };

      expect(secondResponse.status).toBe(200);
      expect(stripeMocks.createStripeRecurringPrice).not.toHaveBeenCalled();
      expect(
        secondBody.results.find((result) => result.code === "soundkit_premium")
      ).toMatchObject({
        monthlyPriceId: SYNC_PRICE_ID,
        status: "matched",
      });
      expect(secondBody.message).toContain("$14.99/month");

      const versions = await db
        .select()
        .from(premiumPriceVersions)
        .where(eq(premiumPriceVersions.stripePriceId, SYNC_PRICE_ID));
      expect(versions).toHaveLength(1);
    } finally {
      await db
        .delete(premiumPriceVersions)
        .where(eq(premiumPriceVersions.stripePriceId, SYNC_PRICE_ID));
      await db
        .update(premiumPriceVersions)
        .set({ effectiveTo: null, isActive: true })
        .where(eq(premiumPriceVersions.id, TARGET_VERSION_ID));
      await db
        .delete(planCatalog)
        .where(eq(planCatalog.code, "soundkit_premium"));
    }
  });
});
