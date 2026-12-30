/* eslint-disable one-var, sort-vars, complexity, unicorn/max-nested-calls, no-nested-ternary, unicorn/no-nested-ternary */
import { OpenAPIHono, createRoute } from "@hono/zod-openapi";
import {
  LEGACY_PREMIUM_PLAN_CODES,
  PREMIUM_PLAN_CODES,
  PREMIUM_PLAN_CODE,
} from "@soundkit/auth/plan-limits";
import { getActivePremiumPriceVersion } from "@soundkit/auth/premium-pricing";
import { createDb, isDatabaseConfigured } from "@soundkit/db";
import {
  onboardingProgress,
  sellerAccounts,
  userNotifications,
  userProfiles,
} from "@soundkit/db/schema/app";
import { member, subscription, user } from "@soundkit/db/schema/auth";
import { platformFees, transactions } from "@soundkit/db/schema/payments";
import {
  planCatalog,
  premiumPriceVersions,
  subscriptionEntitlements,
} from "@soundkit/db/schema/plans";
import { env } from "@soundkit/env/server";
import { getPreferredRecipientName } from "@soundkit/transactional/recipient-name";
import { and, desc, eq, ilike, inArray, or, sql } from "drizzle-orm";
import * as HttpStatusCodes from "stoker/http-status-codes";
import jsonContent from "stoker/openapi/helpers/json-content";
import jsonContentRequired from "stoker/openapi/helpers/json-content-required";

import { isAdminUser } from "@/lib/admin";
import { PREMIUM_PLAN_ENTITLEMENTS } from "@/lib/billing";
import { enqueueTransactionalEmail } from "@/lib/email-delivery";
import {
  ensurePremiumPriceVersion,
  updatePlanCatalogPremiumPrice,
} from "@/lib/premium-price-versions";
import {
  buildRepricingDryRun,
  selectLegacyCohortForRepricing,
} from "@/lib/premium-repricing";
import {
  adminFinanceSummarySchema,
  adminImportStripePlanBodySchema,
  adminPaymentsOverviewSchema,
  adminSyncStripePlansBodySchema,
  adminSyncStripePlansResponseSchema,
  messageResponseSchema,
} from "@/lib/schemas";
import {
  archiveStripePromotionCode,
  createStripeCoupon,
  createStripeWebhookEndpoint,
  createStripeProduct,
  createStripePromotionCode,
  createStripeRecurringPrice,
  listStripePromotionCodes,
  listStripePrices,
  listStripePricesByLookupKey,
  listStripeProducts,
  listStripeWebhookEndpoints,
  retrieveStripePrice,
  retrieveStripeSubscription,
  updateStripeSubscriptionPrice,
} from "@/lib/stripe";
import type {
  StripeListResponse,
  StripePriceSummary,
  StripeProductSummary,
  StripeWebhookEndpointSummary,
} from "@/lib/stripe";
import type { AppEnv } from "@/lib/types";

const app = new OpenAPIHono<AppEnv>(),
  getEnvValue = (key: string) =>
    (env as unknown as Record<string, string | undefined>)[key]?.trim() ?? "",
  isDevPlaceholderPriceId = (priceId: string | null | undefined) =>
    Boolean(priceId?.startsWith("price_dev_")),
  isUsableStripePriceId = (priceId: string | null | undefined) =>
    Boolean(priceId && !priceId.startsWith("price_dev_")),
  planEnvKeys: Record<
    string,
    { annual: string | null; monthly: string | null }
  > = {
    soundkit_premium: {
      annual: null,
      monthly: "STRIPE_SOUNDKIT_PREMIUM_MONTHLY_PRICE_ID",
    },
  };

interface DefaultPlanItem {
  annualPriceCents: number | null;
  audience: "all" | "artist" | "fan";
  code: string;
  entitlements: Record<string, boolean | number | string>;
  isActive: boolean;
  maxSeats: number;
  monthlyPriceCents: number;
  name: string;
  stripeAnnualPriceId: string;
  stripeMonthlyPriceId: string;
}

const DEFAULT_PLANS: DefaultPlanItem[] = [
    {
      annualPriceCents: null,
      audience: "artist",
      code: "artist_free",
      entitlements: {},
      isActive: true,
      maxSeats: 1,
      monthlyPriceCents: 0,
      name: "SoundKit Free Artist",
      stripeAnnualPriceId: "",
      stripeMonthlyPriceId: "",
    },
    {
      annualPriceCents: null,
      audience: "all",
      code: PREMIUM_PLAN_CODE,
      entitlements: PREMIUM_PLAN_ENTITLEMENTS,
      isActive: true,
      maxSeats: 5,
      monthlyPriceCents: 1499,
      name: "SoundKit Premium",
      stripeAnnualPriceId: "",
      stripeMonthlyPriceId: "",
    },
    {
      annualPriceCents: null,
      audience: "fan",
      code: "fan_free",
      entitlements: {},
      isActive: true,
      maxSeats: 1,
      monthlyPriceCents: 0,
      name: "SoundKit Free Fan",
      stripeAnnualPriceId: "",
      stripeMonthlyPriceId: "",
    },
  ],
  ensureDefaultPlansSeeded = async () => {
    if (!isDatabaseConfigured()) {
      return;
    }
    const db = createDb();
    await db
      .delete(planCatalog)
      .where(inArray(planCatalog.code, ["artist_team", "fan_family"]));
    await db
      .update(planCatalog)
      .set({ isActive: false })
      .where(
        inArray(planCatalog.code, [
          "soundkit_premium_artist",
          "soundkit_premium_fan",
        ])
      );
    for (const plan of DEFAULT_PLANS) {
      await db
        .insert(planCatalog)
        .values(plan)
        .onConflictDoUpdate({
          set: {
            annualPriceCents: plan.annualPriceCents,
            audience: plan.audience,
            entitlements: plan.entitlements,
            isActive: true,
            maxSeats: plan.maxSeats,
            monthlyPriceCents: plan.monthlyPriceCents,
            name: plan.name,
          },
          target: planCatalog.code,
        });
    }
  },
  productIdFromPrice = (price: StripePriceSummary) =>
    typeof price.product === "string" ? price.product : price.product.id,
  productNameFromPrice = (price: StripePriceSummary) =>
    typeof price.product === "string" ? "Stripe product" : price.product.name,
  serializeStripePrice = (price: StripePriceSummary) => ({
    active: price.active,
    currency: price.currency.toUpperCase(),
    id: price.id,
    interval: price.recurring?.interval ?? null,
    lookupKey: price.lookup_key ?? null,
    planCode: price.metadata?.soundkit_plan_code ?? null,
    productId: productIdFromPrice(price),
    productName: productNameFromPrice(price),
    unitAmount: price.unit_amount ?? null,
  });

export interface StripePriceOption {
  currency: string;
  id: string;
  interval: string | null;
  planCode: string | null;
  productName: string;
  unitAmount: number | null;
}

const serializePlan = (plan: typeof planCatalog.$inferSelect) => {
    const envKeys = planEnvKeys[plan.code] ?? { annual: null, monthly: null };

    return {
      annualPriceCents: plan.annualPriceCents,
      audience: plan.audience,
      code: plan.code,
      envAnnualKey: envKeys.annual,
      envAnnualPriceId: envKeys.annual
        ? getEnvValue(envKeys.annual)
        : plan.stripeAnnualPriceId,
      envMonthlyKey: envKeys.monthly,
      envMonthlyPriceId: envKeys.monthly
        ? getEnvValue(envKeys.monthly)
        : plan.stripeMonthlyPriceId,
      isActive: plan.isActive,
      maxSeats: plan.maxSeats,
      monthlyPriceCents: plan.monthlyPriceCents,
      name: plan.name,
      stripeAnnualPriceId: plan.stripeAnnualPriceId,
      stripeMonthlyPriceId: plan.stripeMonthlyPriceId,
    };
  },
  normalizeProductName = (name: string) =>
    name.trim().toLowerCase().replaceAll(/\s+/gu, " "),
  findProductForPlan = (
    products: StripeProductSummary[],
    plan: typeof planCatalog.$inferSelect
  ) =>
    products.find(
      (product) => product.metadata?.soundkit_plan_code === plan.code
    ) ??
    products.find(
      (product) =>
        normalizeProductName(product.name) === normalizeProductName(plan.name)
    ),
  validateStripePriceImport = async ({
    annualPriceId,
    monthlyPriceId,
  }: {
    annualPriceId: string | null;
    monthlyPriceId: string | null;
  }) => {
    if (!(monthlyPriceId || annualPriceId)) {
      return "Add at least one Stripe price ID.";
    }

    if (getEnvValue("STRIPE_SECRET_KEY")) {
      const [monthlyPrice, annualPrice] = await Promise.all([
        monthlyPriceId ? retrieveStripePrice(monthlyPriceId) : null,
        annualPriceId ? retrieveStripePrice(annualPriceId) : null,
      ]);

      if (monthlyPriceId && monthlyPrice?.recurring?.interval !== "month") {
        return "The monthly Stripe price ID must be a monthly price.";
      }

      if (annualPriceId && annualPrice?.recurring?.interval !== "year") {
        return "The annual Stripe price ID must be a yearly price.";
      }
    }

    return null;
  },
  discardMismatchedPriceIds = async ({
    annualPriceCents,
    annualPriceId,
    monthlyPriceCents,
    monthlyPriceId,
  }: {
    annualPriceCents: number | null;
    annualPriceId: string | null;
    monthlyPriceCents: number;
    monthlyPriceId: string | null;
  }) => {
    const [monthlyPrice, annualPrice] = await Promise.all([
      monthlyPriceId && !isDevPlaceholderPriceId(monthlyPriceId)
        ? retrieveStripePrice(monthlyPriceId)
        : null,
      annualPriceId && !isDevPlaceholderPriceId(annualPriceId)
        ? retrieveStripePrice(annualPriceId)
        : null,
    ]);

    return {
      annualPriceId:
        annualPriceCents && annualPrice?.unit_amount === annualPriceCents
          ? annualPriceId
          : null,
      monthlyPriceId:
        monthlyPrice?.unit_amount === monthlyPriceCents ? monthlyPriceId : null,
    };
  },
  resolvePlanStripeIds = async ({
    hasStripe,
    plan,
    products,
    stripePrices,
  }: {
    hasStripe: boolean;
    plan: typeof planCatalog.$inferSelect;
    products: StripeProductSummary[];
    stripePrices: StripePriceSummary[];
  }) => {
    let monthlyPriceId = plan.stripeMonthlyPriceId,
      annualPriceId = plan.stripeAnnualPriceId,
      productId: string | null = null;

    if (!hasStripe) {
      return {
        annualPriceId: plan.annualPriceCents
          ? annualPriceId || `price_dev_${plan.code}_annual`
          : null,
        created: Boolean(
          (plan.annualPriceCents &&
            annualPriceId !== plan.stripeAnnualPriceId) ||
          (plan.monthlyPriceCents > 0 &&
            monthlyPriceId !== plan.stripeMonthlyPriceId)
        ),
        monthlyPriceId:
          plan.monthlyPriceCents > 0
            ? monthlyPriceId || `price_dev_${plan.code}_monthly`
            : null,
        productId: `prod_dev_${plan.code}`,
      };
    }

    try {
      ({ annualPriceId, monthlyPriceId } = await discardMismatchedPriceIds({
        annualPriceCents: plan.annualPriceCents,
        annualPriceId,
        monthlyPriceCents: plan.monthlyPriceCents,
        monthlyPriceId,
      }));

      const existingProduct = findProductForPlan(products, plan),
        product =
          existingProduct ??
          (await createStripeProduct({ code: plan.code, name: plan.name }));

      if (product) {
        productId = product.id;

        if (!monthlyPriceId && plan.monthlyPriceCents > 0) {
          const matchedMonthly = stripePrices.find(
            (p) =>
              p.active &&
              (typeof p.product === "string"
                ? p.product === product.id
                : p.product.id === product.id) &&
              p.recurring?.interval === "month" &&
              p.currency === "usd" &&
              p.unit_amount === plan.monthlyPriceCents
          );

          if (matchedMonthly) {
            monthlyPriceId = matchedMonthly.id;
          } else {
            const monthlyLookupKey = `${plan.code}_month_${plan.monthlyPriceCents}`,
              byLookup = await listStripePricesByLookupKey(monthlyLookupKey)
                .then((response) =>
                  response?.data.find(
                    (candidate) =>
                      candidate.active &&
                      (typeof candidate.product === "string"
                        ? candidate.product === product.id
                        : candidate.product.id === product.id) &&
                      candidate.recurring?.interval === "month" &&
                      candidate.currency === "usd" &&
                      candidate.unit_amount === plan.monthlyPriceCents
                  )
                )
                .catch(() => null);
            if (byLookup) {
              monthlyPriceId = byLookup.id;
            } else {
              const createdPrice = await createStripeRecurringPrice({
                amountCents: plan.monthlyPriceCents,
                code: plan.code,
                interval: "month",
                lookupKey: monthlyLookupKey,
                productId: product.id,
                transferLookupKey: false,
              });
              monthlyPriceId = createdPrice?.id ?? null;
            }
          }
        }

        if (!annualPriceId && plan.annualPriceCents) {
          const matchedAnnual = stripePrices.find(
            (p) =>
              p.active &&
              (typeof p.product === "string"
                ? p.product === product.id
                : p.product.id === product.id) &&
              p.recurring?.interval === "year" &&
              p.currency === "usd" &&
              p.unit_amount === plan.annualPriceCents
          );

          if (matchedAnnual) {
            annualPriceId = matchedAnnual.id;
          } else {
            const annualLookupKey = `${plan.code}_year_${plan.annualPriceCents}`,
              byLookup = await listStripePricesByLookupKey(annualLookupKey)
                .then((response) =>
                  response?.data.find(
                    (candidate) =>
                      candidate.active &&
                      (typeof candidate.product === "string"
                        ? candidate.product === product.id
                        : candidate.product.id === product.id) &&
                      candidate.recurring?.interval === "year" &&
                      candidate.currency === "usd" &&
                      candidate.unit_amount === plan.annualPriceCents
                  )
                )
                .catch(() => null);
            if (byLookup) {
              annualPriceId = byLookup.id;
            } else {
              const createdPrice = await createStripeRecurringPrice({
                amountCents: plan.annualPriceCents,
                code: plan.code,
                interval: "year",
                lookupKey: annualLookupKey,
                productId: product.id,
                transferLookupKey: false,
              });
              annualPriceId = createdPrice?.id ?? null;
            }
          }
        }
      }
    } catch (error) {
      console.error("Stripe live sync failed", error);
    }

    return {
      annualPriceId,
      created: Boolean(
        (plan.annualPriceCents && annualPriceId !== plan.stripeAnnualPriceId) ||
        (plan.monthlyPriceCents > 0 &&
          monthlyPriceId !== plan.stripeMonthlyPriceId)
      ),
      monthlyPriceId,
      productId,
    };
  },
  ensureStripeWebhookEndpoints = async ({
    hasStripe,
  }: {
    hasStripe: boolean;
  }) => {
    const apiUrl = getEnvValue("BETTER_AUTH_URL").replace(/\/$/u, ""),
      desired = [
        {
          connect: false,
          enabledEvents: [
            "checkout.session.completed",
            "customer.subscription.created",
            "customer.subscription.updated",
            "customer.subscription.deleted",
          ],
          key: "better_auth",
          secretConfigured: Boolean(
            getEnvValue("STRIPE_BETTER_AUTH_WEBHOOK_SECRET")
          ),
          url: `${apiUrl}/auth/stripe/webhook`,
        },
        {
          connect: false,
          enabledEvents: [
            "checkout.session.completed",
            "checkout.session.async_payment_succeeded",
            "checkout.session.async_payment_failed",
            "invoice.payment_failed",
            "customer.subscription.created",
            "customer.subscription.updated",
            "customer.subscription.deleted",
            "charge.dispute.created",
            "charge.refunded",
            "charge.refund.updated",
            "refund.created",
            "refund.updated",
            "refund.failed",
          ],
          key: "commerce",
          secretConfigured: Boolean(
            getEnvValue("STRIPE_COMMERCE_WEBHOOK_SECRET")
          ),
          url: `${apiUrl}/v1/webhooks/stripe-commerce`,
        },
        {
          connect: true,
          enabledEvents: [
            "account.updated",
            "account.application.authorized",
            "account.application.deauthorized",
            "capability.updated",
            "charge.refunded",
            "charge.refund.updated",
            "refund.created",
            "refund.updated",
            "refund.failed",
          ],
          key: "connect",
          secretConfigured: Boolean(
            getEnvValue("STRIPE_CONNECT_WEBHOOK_SECRET")
          ),
          url: `${apiUrl}/v1/webhooks/stripe-commerce`,
        },
      ] as const;

    if (!hasStripe) {
      return desired.map((endpoint) => ({
        connect: endpoint.connect,
        id: null,
        secret: null,
        secretConfigured: endpoint.secretConfigured,
        status: "skipped" as const,
        url: endpoint.url,
      }));
    }

    let existing: StripeWebhookEndpointSummary[] = [];
    try {
      const endpointList = await listStripeWebhookEndpoints();
      existing = endpointList?.data ?? [];
    } catch (error) {
      console.error("Stripe webhook endpoint listing failed", error);
    }
    const results = [];
    for (const endpoint of desired) {
      const match = existing.find(
        (candidate) =>
          candidate.url === endpoint.url &&
          Boolean(candidate.connect) === endpoint.connect
      );
      if (match) {
        results.push({
          connect: endpoint.connect,
          id: match.id,
          secret: null,
          secretConfigured: endpoint.secretConfigured,
          status:
            match.status === "enabled"
              ? ("enabled" as const)
              : ("missing" as const),
          url: endpoint.url,
        });
        continue;
      }

      try {
        const created = await createStripeWebhookEndpoint({
          connect: endpoint.connect,
          enabledEvents: [...endpoint.enabledEvents],
          url: endpoint.url,
        });
        results.push({
          connect: endpoint.connect,
          id: created?.id ?? null,
          secret: created?.secret ?? null,
          secretConfigured: endpoint.secretConfigured,
          status:
            created?.status === "enabled"
              ? ("created" as const)
              : ("missing" as const),
          url: endpoint.url,
        });
      } catch (error) {
        console.error(`Stripe ${endpoint.key} webhook setup failed`, error);
        results.push({
          connect: endpoint.connect,
          id: null,
          secret: null,
          secretConfigured: endpoint.secretConfigured,
          status: "missing" as const,
          url: endpoint.url,
        });
      }
    }
    return results;
  },
  loadPaymentOverview = async () => {
    await ensureDefaultPlansSeeded();

    if (!isDatabaseConfigured()) {
      return {
        configuredCheckoutPlans: 0,
        planCount: 0,
        plans: [],
        recentTransactions: [],
        stripeConfigured: Boolean(getEnvValue("STRIPE_SECRET_KEY")),
        stripePrices: [],
        totals: {
          grossRevenueCents: 0,
          platformFeeCents: 0,
          successfulTransactions: 0,
        },
      };
    }

    const db = createDb(),
      [
        plans,
        [transactionSummary],
        [feeSummary],
        [sellerSummary],
        recentTransactions,
        stripePrices,
      ] = await Promise.all([
        db
          .select()
          .from(planCatalog)
          .where(
            inArray(
              planCatalog.code,
              DEFAULT_PLANS.map((plan) => plan.code)
            )
          )
          .orderBy(planCatalog.audience, planCatalog.code),
        db
          .select({
            amountCents: sql<number>`coalesce(sum(${transactions.amountCents}), 0)`,
            count: sql<number>`count(*)`,
          })
          .from(transactions)
          .where(eq(transactions.status, "succeeded")),
        db
          .select({
            amountCents: sql<number>`coalesce(sum(${platformFees.amountCents}), 0)`,
          })
          .from(platformFees),
        db
          .select({
            active: sql<number>`count(*) filter (where ${sellerAccounts.chargesEnabled} = true and ${sellerAccounts.payoutsEnabled} = true)::int`,
            pending: sql<number>`count(*) filter (where ${sellerAccounts.chargesEnabled} = false or ${sellerAccounts.payoutsEnabled} = false)::int`,
            total: sql<number>`count(*)::int`,
          })
          .from(sellerAccounts),
        db
          .select({
            amountCents: transactions.amountCents,
            createdAt: transactions.createdAt,
            currency: transactions.currency,
            id: transactions.id,
            platformFeeCents: transactions.platformFeeCents,
            status: transactions.status,
            transactionType: transactions.transactionType,
          })
          .from(transactions)
          .orderBy(desc(transactions.createdAt))
          .limit(12),
        listStripePrices().catch(() => null),
      ]),
      serializedPlans = plans.map(serializePlan),
      priceList = stripePrices?.data?.map(serializeStripePrice) ?? [];

    return {
      configuredCheckoutPlans: serializedPlans.filter(
        (plan) =>
          isUsableStripePriceId(plan.envMonthlyPriceId) ||
          isUsableStripePriceId(plan.stripeMonthlyPriceId)
      ).length,
      connectStats: {
        activeCount: Number(sellerSummary?.active ?? 0),
        pendingCount: Number(sellerSummary?.pending ?? 0),
        totalAccounts: Number(sellerSummary?.total ?? 0),
      },
      planCount: plans.length,
      plans: serializedPlans,
      recentTransactions: recentTransactions.map((transaction) => ({
        ...transaction,
        createdAt: transaction.createdAt.toISOString(),
      })),
      stripeConfigured: true,
      stripePrices: priceList,
      totals: {
        grossRevenueCents: Number(transactionSummary?.amountCents ?? 0),
        platformFeeCents: Number(feeSummary?.amountCents ?? 0),
        successfulTransactions: Number(transactionSummary?.count ?? 0),
      },
    };
  };

app.get("/payments/users", async (c) => {
  if (!isAdminUser(c.get("user"))) {
    return c.json(
      { message: "Admin access is required." },
      HttpStatusCodes.FORBIDDEN
    );
  }
  if (!isDatabaseConfigured()) {
    const createdAt = new Date().toISOString();
    return c.json(
      {
        users: [
          {
            accountType: "artist",
            banned: false,
            createdAt,
            creatorEligibility: null,
            email: "cg@rocktownlabs.com",
            id: "test-admin-user",
            name: "SoundKit Admin",
            premiumPlan: "artist_premium",
            premiumStatus: "active",
            role: "admin",
            username: "soundkit-admin",
          },
          {
            accountType: "artist",
            banned: false,
            createdAt,
            creatorEligibility: null,
            email: "artist@example.com",
            id: "test-artist-user",
            name: "Demo Artist",
            premiumPlan: null,
            premiumStatus: null,
            role: "user",
            username: "demo-artist",
          },
        ],
      },
      HttpStatusCodes.OK
    );
  }

  const query = c.req.query("q")?.trim() ?? "",
    searchTerm = `%${query}%`,
    db = createDb(),
    users = await db
      .select({
        accountType: userProfiles.accountType,
        banned: user.banned,
        createdAt: user.createdAt,
        creatorEligibility: onboardingProgress.creatorEligibility,
        email: user.email,
        id: user.id,
        name: user.name,
        role: user.role,
        username: userProfiles.username,
      })
      .from(user)
      .leftJoin(userProfiles, eq(userProfiles.userId, user.id))
      .leftJoin(onboardingProgress, eq(onboardingProgress.userId, user.id))
      .where(
        query
          ? or(
              ilike(user.email, searchTerm),
              ilike(user.name, searchTerm),
              ilike(userProfiles.username, searchTerm)
            )
          : undefined
      )
      .orderBy(desc(user.createdAt))
      .limit(100),
    userIds = users.map((item) => item.id),
    activeSubscriptions = userIds.length
      ? await db
          .select({
            plan: subscription.plan,
            referenceId: subscription.referenceId,
            status: subscription.status,
          })
          .from(subscription)
          .where(
            and(
              inArray(subscription.referenceId, userIds),
              inArray(subscription.status, ["active", "trialing"])
            )
          )
      : [],
    premiumByUser = new Map(
      activeSubscriptions.map((item) => [item.referenceId, item])
    );

  return c.json(
    {
      users: users.map((item) => ({
        ...item,
        createdAt: item.createdAt.toISOString(),
        premiumPlan: premiumByUser.get(item.id)?.plan ?? null,
        premiumStatus: premiumByUser.get(item.id)?.status ?? null,
      })),
    },
    HttpStatusCodes.OK
  );
});

app.openapi(
  createRoute({
    method: "get",
    path: "/summary",
    responses: {
      [HttpStatusCodes.OK]: jsonContent(
        adminFinanceSummarySchema,
        "Finance summary"
      ),
      [HttpStatusCodes.FORBIDDEN]: jsonContent(
        messageResponseSchema,
        "Admin required"
      ),
    },
    tags: ["Admin Finance"],
  }),
  async (c) => {
    if (!isAdminUser(c.get("user"))) {
      return c.json(
        { message: "Admin access is required." },
        HttpStatusCodes.FORBIDDEN
      );
    }

    if (!isDatabaseConfigured()) {
      return c.json(
        {
          platformFeeCents: 0,
          successfulTransactionCents: 0,
          transactionCount: 0,
        },
        HttpStatusCodes.OK
      );
    }

    const db = createDb(),
      [transactionSummary] = await db
        .select({
          amountCents: sql<number>`coalesce(sum(${transactions.amountCents}), 0)`,
          count: sql<number>`count(*)`,
        })
        .from(transactions)
        .where(eq(transactions.status, "succeeded")),
      [feeSummary] = await db
        .select({
          amountCents: sql<number>`coalesce(sum(${platformFees.amountCents}), 0)`,
        })
        .from(platformFees);

    return c.json(
      {
        platformFeeCents: Number(feeSummary?.amountCents ?? 0),
        successfulTransactionCents: Number(
          transactionSummary?.amountCents ?? 0
        ),
        transactionCount: Number(transactionSummary?.count ?? 0),
      },
      HttpStatusCodes.OK
    );
  }
);

app.openapi(
  createRoute({
    method: "get",
    path: "/payments",
    responses: {
      [HttpStatusCodes.OK]: jsonContent(
        adminPaymentsOverviewSchema,
        "Payment operations overview"
      ),
      [HttpStatusCodes.FORBIDDEN]: jsonContent(
        messageResponseSchema,
        "Admin required"
      ),
    },
    tags: ["Admin Finance"],
  }),
  async (c) => {
    if (!isAdminUser(c.get("user"))) {
      return c.json(
        { message: "Admin access is required." },
        HttpStatusCodes.FORBIDDEN
      );
    }

    return c.json(await loadPaymentOverview(), HttpStatusCodes.OK);
  }
);

app.openapi(
  createRoute({
    method: "post",
    path: "/payments/sync-plans",
    request: {
      body: jsonContent(
        adminSyncStripePlansBodySchema,
        "Optional plan codes to sync"
      ),
    },
    responses: {
      [HttpStatusCodes.OK]: jsonContent(
        adminSyncStripePlansResponseSchema,
        "Sync outcome per plan"
      ),
      [HttpStatusCodes.FORBIDDEN]: jsonContent(
        messageResponseSchema,
        "Admin required"
      ),
    },
    tags: ["Admin Finance"],
  }),
  async (c) => {
    const adminUser = c.get("user");
    if (!isAdminUser(adminUser)) {
      return c.json(
        { message: "Admin access is required." },
        HttpStatusCodes.FORBIDDEN
      );
    }

    await ensureDefaultPlansSeeded();

    if (!isDatabaseConfigured()) {
      return c.json(
        {
          message: "Database is required to sync Stripe plans.",
          results: [],
          webhookEndpoints: [],
        },
        HttpStatusCodes.OK
      );
    }

    const body = (await c.req.json().catch(() => ({}))) as {
        planCodes?: string[];
        syncWebhooks?: boolean;
      },
      db = createDb(),
      hasStripe = Boolean(getEnvValue("STRIPE_SECRET_KEY")),
      plans =
        body.planCodes && body.planCodes.length > 0
          ? await db
              .select()
              .from(planCatalog)
              .where(inArray(planCatalog.code, body.planCodes))
          : await db
              .select()
              .from(planCatalog)
              .where(eq(planCatalog.isActive, true));

    let priceList: StripeListResponse<StripePriceSummary> | null = null,
      productList: StripeListResponse<StripeProductSummary> | null = null,
      stripeError: string | null = null;

    if (hasStripe) {
      try {
        [productList, priceList] = await Promise.all([
          listStripeProducts(),
          listStripePrices(),
        ]);
      } catch (error) {
        stripeError = error instanceof Error ? error.message : String(error);
        console.error("Stripe sync initial list failed", error);
      }
    }

    const products = productList?.data ?? [],
      stripePrices = priceList?.data ?? [],
      results = [];
    let syncedPremiumPriceVersion: {
      stripePriceId: string;
      unitAmountCents: number;
    } | null = null;

    for (const plan of plans) {
      const { annualPriceId, created, monthlyPriceId, productId } =
        await resolvePlanStripeIds({
          hasStripe,
          plan,
          products,
          stripePrices,
        });

      if (!(monthlyPriceId || annualPriceId)) {
        results.push({
          annualPriceId,
          code: plan.code,
          monthlyPriceId,
          productId,
          status: "skipped" as const,
        });
        continue;
      }

      await db
        .update(planCatalog)
        .set({
          stripeAnnualPriceId: annualPriceId,
          stripeMonthlyPriceId: monthlyPriceId,
        })
        .where(eq(planCatalog.code, plan.code));

      if (
        plan.code === PREMIUM_PLAN_CODE &&
        monthlyPriceId &&
        isUsableStripePriceId(monthlyPriceId)
      ) {
        const version = await ensurePremiumPriceVersion({
          createdByUserId: adminUser?.id ?? null,
          db,
          effectiveFrom: new Date(),
          stripePriceId: monthlyPriceId,
          unitAmountCents: plan.monthlyPriceCents,
        });
        if (version) {
          syncedPremiumPriceVersion = {
            stripePriceId: version.stripePriceId,
            unitAmountCents: version.unitAmountCents,
          };
          await updatePlanCatalogPremiumPrice({
            db,
            monthlyPriceCents: version.unitAmountCents,
            stripeMonthlyPriceId: version.stripePriceId,
          });
        }
      }

      results.push({
        annualPriceId,
        code: plan.code,
        monthlyPriceId,
        productId,
        status: created ? ("created" as const) : ("matched" as const),
      });
    }

    const webhookEndpoints =
        body.syncWebhooks === false
          ? []
          : await ensureStripeWebhookEndpoints({ hasStripe }),
      createdCount = results.filter((r) => r.status === "created").length,
      matchedCount = results.filter((r) => r.status === "matched").length,
      premiumPriceNote = syncedPremiumPriceVersion
        ? ` Premium price version is active at $${(syncedPremiumPriceVersion.unitAmountCents / 100).toFixed(2)}/month.`
        : "",
      message = stripeError
        ? `Stripe API note: ${stripeError}`
        : createdCount > 0
          ? `Created & synced ${createdCount} plan${createdCount === 1 ? "" : "s"} to Stripe.${premiumPriceNote}`
          : matchedCount > 0
            ? `Synced ${matchedCount} plan${matchedCount === 1 ? "" : "s"} with Stripe.${premiumPriceNote}`
            : `Stripe catalog sync completed.${premiumPriceNote}`;

    return c.json({ message, results, webhookEndpoints }, HttpStatusCodes.OK);
  }
);

app.openapi(
  createRoute({
    method: "post",
    path: "/payments/import-plan",
    request: {
      body: jsonContentRequired(
        adminImportStripePlanBodySchema,
        "Imported Stripe price IDs"
      ),
    },
    responses: {
      [HttpStatusCodes.OK]: jsonContent(
        adminPaymentsOverviewSchema,
        "Updated payment operations overview"
      ),
      [HttpStatusCodes.BAD_REQUEST]: jsonContent(
        messageResponseSchema,
        "Invalid Stripe price"
      ),
      [HttpStatusCodes.FORBIDDEN]: jsonContent(
        messageResponseSchema,
        "Admin required"
      ),
    },
    tags: ["Admin Finance"],
  }),
  async (c) => {
    if (!isAdminUser(c.get("user"))) {
      return c.json(
        { message: "Admin access is required." },
        HttpStatusCodes.FORBIDDEN
      );
    }

    const adminUser = c.get("user"),
      body = c.req.valid("json"),
      monthlyPriceId = body.monthlyPriceId?.trim() || null,
      annualPriceId = body.annualPriceId?.trim() || null,
      validationMessage = await validateStripePriceImport({
        annualPriceId,
        monthlyPriceId,
      });

    if (validationMessage) {
      return c.json(
        { message: validationMessage },
        HttpStatusCodes.BAD_REQUEST
      );
    }

    if (isDatabaseConfigured()) {
      const db = createDb(),
        [existingPlan] = await db
          .select()
          .from(planCatalog)
          .where(eq(planCatalog.code, body.code))
          .limit(1),
        importedPrice =
          body.code === PREMIUM_PLAN_CODE && monthlyPriceId
            ? await retrieveStripePrice(monthlyPriceId).catch(() => null)
            : null,
        importedAmount =
          typeof importedPrice?.unit_amount === "number" &&
          importedPrice.unit_amount > 0
            ? importedPrice.unit_amount
            : (existingPlan?.monthlyPriceCents ?? 1499);

      await db
        .update(planCatalog)
        .set({
          ...(annualPriceId ? { stripeAnnualPriceId: annualPriceId } : {}),
          ...(monthlyPriceId ? { stripeMonthlyPriceId: monthlyPriceId } : {}),
          ...(body.code === PREMIUM_PLAN_CODE
            ? {
                annualPriceCents: null,
                monthlyPriceCents: importedAmount,
                stripeAnnualPriceId: null,
              }
            : {}),
        })
        .where(eq(planCatalog.code, body.code));

      if (
        body.code === PREMIUM_PLAN_CODE &&
        monthlyPriceId &&
        isUsableStripePriceId(monthlyPriceId)
      ) {
        await ensurePremiumPriceVersion({
          createdByUserId: adminUser?.id ?? null,
          db,
          effectiveFrom: new Date(),
          stripePriceId: monthlyPriceId,
          unitAmountCents: importedAmount,
        });
      }
    }

    return c.json(await loadPaymentOverview(), HttpStatusCodes.OK);
  }
);

app.get("/payments/coupons", async (c) => {
  if (!isAdminUser(c.get("user"))) {
    return c.json(
      { message: "Admin access is required." },
      HttpStatusCodes.FORBIDDEN
    );
  }

  if (!getEnvValue("STRIPE_SECRET_KEY")) {
    return c.json(
      {
        coupons: [],
        message: "STRIPE_SECRET_KEY is required to list Stripe coupons.",
        stripeConfigured: false,
      },
      HttpStatusCodes.OK
    );
  }

  const stripeCoupons = await listStripePromotionCodes().catch(() => null);

  if (!stripeCoupons) {
    return c.json(
      {
        coupons: [],
        message: "Unable to load Stripe coupons.",
        stripeConfigured: false,
      },
      HttpStatusCodes.OK
    );
  }

  return c.json(
    {
      coupons: stripeCoupons.data.map((promotionCode) => ({
        active: promotionCode.active,
        code: promotionCode.code,
        coupon:
          typeof promotionCode.promotion.coupon === "string"
            ? {
                duration: "once" as const,
                id: promotionCode.promotion.coupon,
                name: promotionCode.code,
              }
            : promotionCode.promotion.coupon,
        id: promotionCode.id,
        max_redemptions: promotionCode.max_redemptions ?? null,
        times_redeemed: promotionCode.times_redeemed,
      })),
      stripeConfigured: true,
    },
    HttpStatusCodes.OK
  );
});

app.post("/payments/coupons", async (c) => {
  if (!isAdminUser(c.get("user"))) {
    return c.json(
      { message: "Admin access is required." },
      HttpStatusCodes.FORBIDDEN
    );
  }

  const body = (await c.req.json().catch(() => ({}))) as {
    amountOff?: number;
    appliesToProducts?: string[];
    currency?: string;
    duration?: "once" | "repeating" | "forever";
    durationInMonths?: number;
    code?: string;
    maxRedemptions?: number;
    metadata?: Record<string, string>;
    name?: string;
    percentOff?: number;
    redeemBy?: number;
  };

  if (!(body.name?.trim() && body.code?.trim())) {
    return c.json(
      { message: "Coupon name and promo code are required." },
      HttpStatusCodes.BAD_REQUEST
    );
  }
  if (
    !Number.isFinite(body.percentOff) ||
    (body.percentOff ?? 0) <= 0 ||
    (body.percentOff ?? 0) > 100
  ) {
    return c.json(
      { message: "Percentage discount must be between 1 and 100." },
      HttpStatusCodes.BAD_REQUEST
    );
  }
  if (
    body.maxRedemptions !== undefined &&
    (!Number.isInteger(body.maxRedemptions) || body.maxRedemptions <= 0)
  ) {
    return c.json(
      { message: "Maximum redemptions must be a positive whole number." },
      HttpStatusCodes.BAD_REQUEST
    );
  }

  if (!getEnvValue("STRIPE_SECRET_KEY")) {
    return c.json(
      { message: "STRIPE_SECRET_KEY is required to create Stripe coupons." },
      HttpStatusCodes.SERVICE_UNAVAILABLE
    );
  }

  const createdCoupon = await createStripeCoupon({
    amountOff: body.amountOff,
    appliesToProducts: body.appliesToProducts,
    currency: body.currency ?? "usd",
    duration: body.duration ?? "once",
    durationInMonths: body.durationInMonths,
    metadata: body.metadata,
    name: body.name.trim(),
    percentOff: body.percentOff,
    redeemBy: body.redeemBy,
  }).catch(() => null);

  if (!createdCoupon) {
    return c.json(
      { message: "Stripe coupon creation failed." },
      HttpStatusCodes.SERVICE_UNAVAILABLE
    );
  }

  const promotionCode = await createStripePromotionCode({
    code: body.code.trim().toUpperCase(),
    couponId: createdCoupon.id,
    maxRedemptions: body.maxRedemptions,
  }).catch(() => null);

  if (!promotionCode) {
    return c.json(
      {
        message:
          "Coupon was created, but its promotion code could not be created.",
      },
      HttpStatusCodes.SERVICE_UNAVAILABLE
    );
  }

  return c.json(
    {
      coupon: promotionCode,
      message: `Promo code ${promotionCode.code} created successfully.`,
    },
    HttpStatusCodes.OK
  );
});

app.delete("/payments/coupons/:id", async (c) => {
  if (!isAdminUser(c.get("user"))) {
    return c.json(
      { message: "Admin access is required." },
      HttpStatusCodes.FORBIDDEN
    );
  }

  const couponId = c.req.param("id");
  if (!couponId) {
    return c.json(
      { message: "Coupon ID is required." },
      HttpStatusCodes.BAD_REQUEST
    );
  }

  if (!getEnvValue("STRIPE_SECRET_KEY")) {
    return c.json(
      { message: "STRIPE_SECRET_KEY is required to delete Stripe coupons." },
      HttpStatusCodes.SERVICE_UNAVAILABLE
    );
  }

  const deletedCoupon = await archiveStripePromotionCode(couponId).catch(
    () => null
  );

  if (!deletedCoupon) {
    return c.json(
      { message: "Stripe coupon deletion failed." },
      HttpStatusCodes.SERVICE_UNAVAILABLE
    );
  }

  return c.json(
    { id: couponId, message: `Promotion code ${couponId} archived.` },
    HttpStatusCodes.OK
  );
});

app.post("/payments/grant-premium", async (c) => {
  if (!isAdminUser(c.get("user"))) {
    return c.json(
      { message: "Admin access is required." },
      HttpStatusCodes.FORBIDDEN
    );
  }

  if (!isDatabaseConfigured()) {
    return c.json(
      { message: "Database is required to grant premium access." },
      HttpStatusCodes.SERVICE_UNAVAILABLE
    );
  }

  const body = (await c.req.json().catch(() => ({}))) as {
      planCode?: string;
      userIds?: string[];
    },
    requestedPlanCode = body.planCode?.trim() || PREMIUM_PLAN_CODE;
  if (
    requestedPlanCode !== PREMIUM_PLAN_CODE &&
    !LEGACY_PREMIUM_PLAN_CODES.includes(
      requestedPlanCode as (typeof LEGACY_PREMIUM_PLAN_CODES)[number]
    )
  ) {
    return c.json(
      { message: "Select the SoundKit Premium plan." },
      HttpStatusCodes.BAD_REQUEST
    );
  }
  const planCode = PREMIUM_PLAN_CODE;
  const userIds = [...new Set(body.userIds)].slice(0, 50);
  if (userIds.length === 0) {
    return c.json(
      { message: "Select at least one user." },
      HttpStatusCodes.BAD_REQUEST
    );
  }

  await ensureDefaultPlansSeeded();
  const db = createDb(),
    targets = await db
      .select({
        accountType: userProfiles.accountType,
        email: user.email,
        id: user.id,
        name: user.name,
        username: userProfiles.username,
      })
      .from(user)
      .leftJoin(userProfiles, eq(userProfiles.userId, user.id))
      .where(inArray(user.id, userIds));
  if (targets.length !== userIds.length) {
    return c.json(
      { message: "One or more selected users could not be found." },
      HttpStatusCodes.NOT_FOUND
    );
  }

  const [plan] = await db
      .select({
        entitlements: planCatalog.entitlements,
        name: planCatalog.name,
      })
      .from(planCatalog)
      .where(eq(planCatalog.code, planCode))
      .limit(1),
    now = new Date(),
    periodEnd = new Date(now);
  periodEnd.setFullYear(periodEnd.getFullYear() + 1);

  for (const target of targets) {
    await db
      .update(subscription)
      .set({ endedAt: now, status: "ended" })
      .where(
        and(
          eq(subscription.referenceId, target.id),
          inArray(subscription.plan, [...PREMIUM_PLAN_CODES])
        )
      );
    const [existing] = await db
        .select({ id: subscription.id })
        .from(subscription)
        .where(
          and(
            eq(subscription.referenceId, target.id),
            eq(subscription.plan, planCode)
          )
        )
        .limit(1),
      subscriptionId = existing?.id ?? crypto.randomUUID();
    await (existing
      ? db
          .update(subscription)
          .set({
            billedAmountCents: 0,
            billingInterval: "year",
            cancelAt: null,
            cancelAtPeriodEnd: false,
            canceledAt: null,
            endedAt: null,
            periodEnd,
            periodStart: now,
            premiumPriceVersionId: null,
            status: "active",
          })
          .where(eq(subscription.id, existing.id))
      : db.insert(subscription).values({
          billedAmountCents: 0,
          billingInterval: "year",
          cancelAtPeriodEnd: false,
          id: subscriptionId,
          periodEnd,
          periodStart: now,
          plan: planCode,
          premiumPriceVersionId: null,
          referenceId: target.id,
          seats: 1,
          status: "active",
        }));

    await db
      .delete(subscriptionEntitlements)
      .where(eq(subscriptionEntitlements.subscriptionId, subscriptionId));
    await db.insert(subscriptionEntitlements).values(
      Object.entries({
        is_premium: true,
        premium_access: true,
        ...plan?.entitlements,
      }).map(([key, value]) => ({
        entitlementKey: key,
        entitlementValue: String(value),
        id: crypto.randomUUID(),
        subscriptionId,
      }))
    );
    const premiumLandingPath =
      target.accountType === "artist" ? "/dashboard/career/payments" : "/";
    await db
      .insert(userNotifications)
      .values({
        id: `premium_grant:${subscriptionId}:${now.toISOString()}`,
        link: premiumLandingPath,
        message: `You've been selected for ${plan?.name ?? "SoundKit Premium"}. Welcome to Premium!`,
        title: "Welcome to SoundKit Premium",
        type: "premium_granted",
        userId: target.id,
      })
      .onConflictDoNothing();
    await enqueueTransactionalEmail({
      actionPath: premiumLandingPath,
      idempotencyKey: `premium_grant:${subscriptionId}:${now.toISOString()}`,
      payload: {
        body: `You've been selected to receive ${plan?.name ?? "SoundKit Premium"}. Your Premium access is active now and will remain available for one year.`,
        ctaLabel: "Explore Premium",
        eyebrow: "SoundKit Premium",
        footerNote:
          "This account-access email was sent because a SoundKit administrator granted Premium to your account.",
        heading: "Welcome to SoundKit Premium",
        previewText: "Your complimentary SoundKit Premium access is active.",
        subject: "You've been selected for SoundKit Premium",
      },
      queue: c.env.EMAIL_DELIVERY_QUEUE,
      recipientEmail: target.email,
      recipientName: getPreferredRecipientName({
        email: target.email,
        name: target.name,
        username: target.username,
      }),
      template: "welcome_premium",
      userId: target.id,
    });
  }

  return c.json(
    {
      grantedCount: targets.length,
      message: `Premium access granted to ${targets.length} user${targets.length === 1 ? "" : "s"}.`,
      planCode,
      users: targets,
    },
    HttpStatusCodes.OK
  );
});

app.post("/payments/premium-price-versions", async (c) => {
  const adminUser = c.get("user");
  if (!isAdminUser(adminUser)) {
    return c.json(
      { message: "Admin access is required." },
      HttpStatusCodes.FORBIDDEN
    );
  }
  if (!isDatabaseConfigured()) {
    return c.json(
      { message: "Database is required to create a price version." },
      HttpStatusCodes.SERVICE_UNAVAILABLE
    );
  }

  const body = (await c.req.json().catch(() => ({}))) as {
      effectiveFrom?: string;
      metadata?: Record<string, unknown>;
      stripePriceId?: string;
      unitAmountCents?: number;
    },
    db = createDb(),
    hasStripe = Boolean(getEnvValue("STRIPE_SECRET_KEY"));

  let stripePriceId = body.stripePriceId?.trim() ?? "",
    unitAmountCents =
      typeof body.unitAmountCents === "number" &&
      Number.isInteger(body.unitAmountCents) &&
      body.unitAmountCents > 0
        ? body.unitAmountCents
        : null;

  if (!stripePriceId && !unitAmountCents) {
    return c.json(
      { message: "Provide a Stripe price ID or a positive unit amount." },
      HttpStatusCodes.BAD_REQUEST
    );
  }

  if (!stripePriceId && !hasStripe) {
    return c.json(
      {
        message:
          "STRIPE_SECRET_KEY is required to create a new Premium Stripe price.",
      },
      HttpStatusCodes.SERVICE_UNAVAILABLE
    );
  }

  if (!stripePriceId && unitAmountCents) {
    try {
      const [productList, priceList] = await Promise.all([
          listStripeProducts(),
          listStripePrices(),
        ]),
        products = productList?.data ?? [],
        product =
          products.find(
            (candidate) =>
              candidate.metadata?.soundkit_plan_code === PREMIUM_PLAN_CODE
          ) ??
          products.find(
            (candidate) =>
              normalizeProductName(candidate.name) ===
              normalizeProductName("SoundKit Premium")
          ) ??
          (await createStripeProduct({
            code: PREMIUM_PLAN_CODE,
            name: "SoundKit Premium",
          }));

      if (!product) {
        return c.json(
          { message: "Unable to find or create the Premium Stripe product." },
          HttpStatusCodes.SERVICE_UNAVAILABLE
        );
      }

      const lookupKey = `${PREMIUM_PLAN_CODE}_month_${unitAmountCents}`,
        matchesPrice = (price: StripePriceSummary) =>
          price.active &&
          (typeof price.product === "string"
            ? price.product === product.id
            : price.product.id === product.id) &&
          price.recurring?.interval === "month" &&
          price.currency.toLowerCase() === "usd" &&
          price.unit_amount === unitAmountCents;
      let matched = (priceList?.data ?? []).find(matchesPrice) ?? null;
      if (!matched) {
        const lookupList = await listStripePricesByLookupKey(lookupKey).catch(
          () => null
        );
        matched = lookupList?.data.find(matchesPrice) ?? null;
      }
      stripePriceId = matched?.id ?? "";

      if (!stripePriceId) {
        const created = await createStripeRecurringPrice({
          amountCents: unitAmountCents,
          code: PREMIUM_PLAN_CODE,
          interval: "month",
          lookupKey,
          productId: product.id,
          transferLookupKey: false,
        });
        stripePriceId = created?.id ?? "";
      }
    } catch (error) {
      console.error("Stripe Premium price creation failed", error);
    }

    if (!stripePriceId) {
      return c.json(
        { message: "Unable to create a new Premium Stripe price." },
        HttpStatusCodes.SERVICE_UNAVAILABLE
      );
    }
  }

  if (stripePriceId) {
    if (hasStripe) {
      const price = await retrieveStripePrice(stripePriceId).catch(() => null);
      if (
        !price ||
        !price.active ||
        price.currency.toLowerCase() !== "usd" ||
        typeof price.unit_amount !== "number" ||
        price.unit_amount <= 0 ||
        price.recurring?.interval !== "month"
      ) {
        return c.json(
          { message: "The Stripe price must be an active monthly USD price." },
          HttpStatusCodes.BAD_REQUEST
        );
      }
      if (unitAmountCents && unitAmountCents !== price.unit_amount) {
        return c.json(
          { message: "unitAmountCents does not match the Stripe price." },
          HttpStatusCodes.BAD_REQUEST
        );
      }
      unitAmountCents = price.unit_amount;
    } else if (!unitAmountCents) {
      return c.json(
        {
          message: "unitAmountCents is required when Stripe is not configured.",
        },
        HttpStatusCodes.BAD_REQUEST
      );
    }
  }

  if (!unitAmountCents) {
    return c.json(
      { message: "A positive unit amount is required." },
      HttpStatusCodes.BAD_REQUEST
    );
  }

  const effectiveFrom = body.effectiveFrom
    ? new Date(body.effectiveFrom)
    : new Date();
  if (Number.isNaN(effectiveFrom.getTime())) {
    return c.json(
      { message: "effectiveFrom must be a valid ISO date." },
      HttpStatusCodes.BAD_REQUEST
    );
  }

  const version = await ensurePremiumPriceVersion({
    createdByUserId: adminUser?.id ?? null,
    db,
    effectiveFrom,
    metadata: body.metadata ?? null,
    stripePriceId,
    unitAmountCents,
  });
  if (!version) {
    return c.json(
      { message: "Unable to record the Premium price version." },
      HttpStatusCodes.SERVICE_UNAVAILABLE
    );
  }

  if (version.effectiveFrom <= new Date()) {
    await updatePlanCatalogPremiumPrice({
      db,
      monthlyPriceCents: version.unitAmountCents,
      stripeMonthlyPriceId: version.stripePriceId,
    });
  }

  return c.json(
    {
      message: `Premium price version recorded at ${version.unitAmountCents} cents/month.`,
      premiumPriceVersion: version,
      stripePriceId: version.stripePriceId,
      unitAmountCents: version.unitAmountCents,
    },
    HttpStatusCodes.CREATED
  );
});

app.post("/payments/reprice-legacy-premium", async (c) => {
  const adminUser = c.get("user");
  if (!isAdminUser(adminUser)) {
    return c.json(
      { message: "Admin access is required." },
      HttpStatusCodes.FORBIDDEN
    );
  }
  if (!isDatabaseConfigured()) {
    return c.json(
      { message: "Database is required to reprice Premium subscriptions." },
      HttpStatusCodes.SERVICE_UNAVAILABLE
    );
  }

  const body = (await c.req.json().catch(() => ({}))) as {
      dryRun?: boolean;
      prorationBehavior?: string;
      subscriptionIds?: string[];
      targetPriceVersionId?: string;
      userIds?: string[];
    },
    db = createDb(),
    prorationBehavior =
      body.prorationBehavior === "always_invoice" ||
      body.prorationBehavior === "create_prorations" ||
      body.prorationBehavior === "none"
        ? body.prorationBehavior
        : "create_prorations",
    dryRun = body.dryRun !== false,
    selectedTargetVersions = body.targetPriceVersionId
      ? await db
          .select()
          .from(premiumPriceVersions)
          .where(eq(premiumPriceVersions.id, body.targetPriceVersionId))
          .limit(1)
      : [],
    selectedTargetVersion = selectedTargetVersions.at(0),
    fallbackTargetVersion = body.targetPriceVersionId
      ? null
      : await getActivePremiumPriceVersion(new Date()),
    targetVersion = selectedTargetVersion ?? fallbackTargetVersion;

  if (
    !targetVersion ||
    targetVersion.planCode !== PREMIUM_PLAN_CODE ||
    !isUsableStripePriceId(targetVersion.stripePriceId)
  ) {
    return c.json(
      { message: "No active, usable Premium price version is configured." },
      HttpStatusCodes.BAD_REQUEST
    );
  }

  const rows = await db
      .select({
        billedAmountCents: subscription.billedAmountCents,
        plan: subscription.plan,
        premiumPriceVersionId: subscription.premiumPriceVersionId,
        referenceId: subscription.referenceId,
        status: subscription.status,
        stripeSubscriptionId: subscription.stripeSubscriptionId,
        subscriptionId: subscription.id,
        userId: sql<string | null>`coalesce(${user.id}, ${member.userId})`,
      })
      .from(subscription)
      .leftJoin(user, eq(user.id, subscription.referenceId))
      .leftJoin(
        member,
        and(
          eq(member.organizationId, subscription.referenceId),
          eq(member.role, "owner")
        )
      )
      .where(inArray(subscription.status, ["active", "trialing"])),
    candidates = selectLegacyCohortForRepricing({
      candidates: rows,
      subscriptionIds: body.subscriptionIds,
      userIds: body.userIds,
    });

  if (dryRun) {
    return c.json(
      buildRepricingDryRun({
        candidates,
        prorationBehavior,
        targetPriceId: targetVersion.stripePriceId,
        targetPriceVersionId: targetVersion.id,
        targetUnitAmountCents: targetVersion.unitAmountCents,
      }),
      HttpStatusCodes.OK
    );
  }

  const hasStripe = Boolean(getEnvValue("STRIPE_SECRET_KEY")),
    results: {
      error?: string;
      status: "failed" | "skipped" | "updated";
      stripeUpdated?: boolean;
      subscriptionId: string;
    }[] = [];
  let updatedCount = 0;

  for (const candidate of candidates) {
    if (candidate.stripeSubscriptionId && !hasStripe) {
      results.push({
        status: "skipped",
        subscriptionId: candidate.subscriptionId,
      });
      continue;
    }

    if (candidate.stripeSubscriptionId) {
      try {
        const stripeSubscription = await retrieveStripeSubscription(
            candidate.stripeSubscriptionId
          ),
          item = stripeSubscription?.items?.data?.[0];
        if (!item) {
          throw new Error("Stripe subscription item is missing.");
        }
        await updateStripeSubscriptionPrice({
          idempotencyKey: `premium-reprice:${candidate.subscriptionId}:${targetVersion.id}:${prorationBehavior}`,
          priceId: targetVersion.stripePriceId,
          prorationBehavior,
          subscriptionId: candidate.stripeSubscriptionId,
          subscriptionItemId: item.id,
        });
      } catch (error) {
        const message =
          error instanceof Error ? error.message : "Stripe update failed.";
        results.push({
          error: message,
          status: "failed",
          subscriptionId: candidate.subscriptionId,
        });
        continue;
      }
    }

    await db
      .update(subscription)
      .set({
        billedAmountCents: targetVersion.unitAmountCents,
        plan: PREMIUM_PLAN_CODE,
        premiumPriceVersionId: targetVersion.id,
        updatedAt: new Date(),
      })
      .where(eq(subscription.id, candidate.subscriptionId));
    updatedCount += 1;
    results.push({
      status: "updated",
      stripeUpdated: Boolean(candidate.stripeSubscriptionId),
      subscriptionId: candidate.subscriptionId,
    });
  }

  return c.json(
    {
      candidateCount: candidates.length,
      dryRun: false,
      message: `Moved ${updatedCount} Premium subscription${updatedCount === 1 ? "" : "s"} to ${targetVersion.unitAmountCents} cents/month.`,
      prorationBehavior,
      results,
      targetBilledAmountCents: targetVersion.unitAmountCents,
      targetPriceId: targetVersion.stripePriceId,
      targetPriceVersionId: targetVersion.id,
      updatedCount,
    },
    HttpStatusCodes.OK
  );
});

export default app;
