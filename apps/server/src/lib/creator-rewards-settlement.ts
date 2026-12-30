/* eslint-disable one-var, sort-vars */
/* oxlint-disable complexity, sort-keys, unicorn/max-nested-calls, unicorn/no-await-expression-member */
import { FUNDED_PREMIUM_PLAN_CODES } from "@soundkit/auth/plan-limits";
import { getActivePremiumPriceVersion } from "@soundkit/auth/premium-pricing";
import { createDb, isDatabaseConfigured } from "@soundkit/db";
import {
  accountingPeriods,
  creatorEarnings,
  rewardConfigurationVersions,
  rewardUnits,
  subscriptionRewardAllocations,
} from "@soundkit/db/schema/app";
import {
  member,
  subscription,
  user as authUser,
} from "@soundkit/db/schema/auth";
import { planCatalog, premiumPriceVersions } from "@soundkit/db/schema/plans";
import {
  and,
  asc,
  eq,
  gt,
  inArray,
  isNotNull,
  isNull,
  lte,
  ne,
  or,
  sql,
} from "drizzle-orm";

import type { EmailDeliveryQueueMessage } from "@/lib/email-delivery";
import { enqueueForRecipient, getUserRecipient } from "@/lib/email-events";
import {
  calculateCreatorAllocationCents,
  CREATOR_ALLOCATION_CAP_CENTS,
  CREATOR_ALLOCATION_FLOOR_CENTS,
  CREATOR_SHARE_BASIS_POINTS,
  resolveSubscriptionBilledAmountCents,
} from "@/lib/premium-pricing";
import { isSellerEnabled } from "@/lib/seller";
import { logInfo, logWarn } from "@/middleware/structured-logging";
import { scheduleDuePayoutRuns } from "@/workflows/payout-run";

type SoundKitDb = ReturnType<typeof createDb>;

const PAYOUT_MINIMUM_CENTS = 2500,
  HALFWAY_THRESHOLD_CENTS = Math.floor(PAYOUT_MINIMUM_CENTS / 2),
  SETTLEMENT_BATCH_LIMIT = 200;

export interface SettlementResult {
  allocationsCreated: number;
  allocationsUpdated: number;
  closedPeriods: number;
  earningsRows: number;
  emailsSent: number;
  payoutRunsScheduled: number;
  periodId: string | null;
  poolCents: number;
  skipped: boolean;
}

interface MonthlyPeriodRow {
  endsAt: Date;
  id: string;
  startsAt: Date;
  status: typeof accountingPeriods.$inferSelect.status;
}

interface RewardConfig {
  creatorAllocationCapCents: number;
  creatorAllocationFloorCents: number;
  creatorShareBasisPoints: number;
  id: string;
}

interface PeriodSettlement {
  allocationsCreated: number;
  allocationsUpdated: number;
  earningsRows: number;
  emailsSent: number;
  poolCents: number;
}

const monthWindow = (now: Date) => ({
  endsAt: new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 1)),
  startsAt: new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1)),
});

const selectMonthlyPeriod = async (
  db: SoundKitDb,
  startsAt: Date,
  endsAt: Date
) => {
  const [row] = await db
    .select({
      endsAt: accountingPeriods.endsAt,
      id: accountingPeriods.id,
      startsAt: accountingPeriods.startsAt,
      status: accountingPeriods.status,
    })
    .from(accountingPeriods)
    .where(
      and(
        eq(accountingPeriods.periodType, "monthly"),
        eq(accountingPeriods.startsAt, startsAt),
        eq(accountingPeriods.endsAt, endsAt)
      )
    )
    .limit(1);

  return row ?? null;
};

export const getOrCreateMonthlyPeriod = async (
  db: SoundKitDb,
  now: Date
): Promise<null | string> => {
  const { endsAt, startsAt } = monthWindow(now),
    existing = await selectMonthlyPeriod(db, startsAt, endsAt);

  if (existing) {
    return existing.id;
  }

  const id = crypto.randomUUID();
  await db
    .insert(accountingPeriods)
    .values({
      configurationVersionId: null,
      currency: "USD",
      endsAt,
      id,
      periodType: "monthly",
      startsAt,
      status: "open",
    })
    .onConflictDoNothing();

  // onConflictDoNothing leaves the generated id unused when another worker or
  // an earlier run already created this month's period. Always re-select the
  // persisted row so allocations land on the real period.
  const persisted = await selectMonthlyPeriod(db, startsAt, endsAt);
  return persisted?.id ?? null;
};

const getActiveRewardConfig = async (
  db: SoundKitDb,
  at: Date
): Promise<null | RewardConfig> => {
  const [config] = await db
    .select({
      creatorAllocationCapCents:
        rewardConfigurationVersions.creatorAllocationCapCents,
      creatorAllocationFloorCents:
        rewardConfigurationVersions.creatorAllocationFloorCents,
      creatorShareBasisPoints:
        rewardConfigurationVersions.creatorShareBasisPoints,
      id: rewardConfigurationVersions.id,
    })
    .from(rewardConfigurationVersions)
    .where(
      and(
        lte(rewardConfigurationVersions.effectiveFrom, at),
        or(
          isNull(rewardConfigurationVersions.effectiveTo),
          gt(rewardConfigurationVersions.effectiveTo, at)
        )
      )
    )
    .orderBy(sql`${rewardConfigurationVersions.effectiveFrom} desc`)
    .limit(1);

  return config
    ? {
        creatorAllocationCapCents:
          config.creatorAllocationCapCents ?? CREATOR_ALLOCATION_CAP_CENTS,
        creatorAllocationFloorCents:
          config.creatorAllocationFloorCents ?? CREATOR_ALLOCATION_FLOOR_CENTS,
        creatorShareBasisPoints:
          config.creatorShareBasisPoints ?? CREATOR_SHARE_BASIS_POINTS,
        id: config.id,
      }
    : null;
};

/**
 * Funds every active Premium subscription for the period using keyset
 * pagination (ordered by subscription.id) so the pool never stops at 200
 * subscribers. While the period is open, funded allocations are refreshed if
 * a subscription's billed price changes; non-funded/refunded rows are left
 * untouched.
 */
const settleAllocations = async ({
  config,
  db,
  now,
  period,
}: {
  config: RewardConfig;
  db: SoundKitDb;
  now: Date;
  period: MonthlyPeriodRow;
}) => {
  const activePriceVersion = await getActivePremiumPriceVersion(
      period.endsAt < now ? period.endsAt : now
    ),
    activePremiumPriceVersionCents =
      activePriceVersion?.unitAmountCents ?? null;
  let allocationsCreated = 0,
    allocationsUpdated = 0,
    cursor: null | string = null;

  for (;;) {
    const batch = await db
      .select({
        billedAmountCents: subscription.billedAmountCents,
        plan: subscription.plan,
        planCatalogMonthlyPriceCents: planCatalog.monthlyPriceCents,
        priceVersionUnitAmountCents: premiumPriceVersions.unitAmountCents,
        periodStart: subscription.periodStart,
        subId: subscription.id,
        userId: sql<string | null>`coalesce(${authUser.id}, ${member.userId})`,
      })
      .from(subscription)
      .leftJoin(authUser, eq(authUser.id, subscription.referenceId))
      .leftJoin(
        member,
        and(
          eq(member.organizationId, subscription.referenceId),
          eq(member.role, "owner")
        )
      )
      .leftJoin(
        premiumPriceVersions,
        eq(premiumPriceVersions.id, subscription.premiumPriceVersionId)
      )
      .leftJoin(planCatalog, eq(planCatalog.code, subscription.plan))
      .where(
        and(
          eq(subscription.status, "active"),
          inArray(subscription.plan, [...FUNDED_PREMIUM_PLAN_CODES]),
          sql`coalesce(${authUser.id}, ${member.userId}) is not null`,
          cursor ? gt(subscription.id, cursor) : undefined
        )
      )
      .orderBy(asc(subscription.id))
      .limit(SETTLEMENT_BATCH_LIMIT);

    if (batch.length === 0) {
      break;
    }

    const batchSubscriptionIds = batch.map((row) => row.subId),
      existingRows = await db
        .select({
          allocationStatus: subscriptionRewardAllocations.allocationStatus,
          id: subscriptionRewardAllocations.id,
          subscriptionId: subscriptionRewardAllocations.subscriptionId,
        })
        .from(subscriptionRewardAllocations)
        .where(
          and(
            eq(subscriptionRewardAllocations.accountingPeriodId, period.id),
            inArray(
              subscriptionRewardAllocations.subscriptionId,
              batchSubscriptionIds
            )
          )
        ),
      existingBySubscriptionId = new Map(
        existingRows
          .filter((row) => row.subscriptionId !== null)
          .map((row) => [row.subscriptionId as string, row])
      ),
      freshRows: (typeof subscriptionRewardAllocations.$inferInsert)[] = [];

    for (const row of batch) {
      if (!row.userId) {
        continue;
      }

      const grossSubscriptionAmountCents = resolveSubscriptionBilledAmountCents(
          {
            activePremiumPriceVersionCents,
            billedAmountCents: row.billedAmountCents,
            planCatalogMonthlyPriceCents: row.planCatalogMonthlyPriceCents,
            planCode: row.plan,
            priceVersionUnitAmountCents: row.priceVersionUnitAmountCents,
          }
        ),
        creatorAllocationCents = calculateCreatorAllocationCents({
          billedAmountCents: grossSubscriptionAmountCents,
          creatorAllocationCapCents: config.creatorAllocationCapCents,
          creatorAllocationFloorCents: config.creatorAllocationFloorCents,
          creatorShareBasisPoints: config.creatorShareBasisPoints,
        }),
        existing = existingBySubscriptionId.get(row.subId);

      if (existing) {
        if (existing.allocationStatus !== "funded") {
          continue;
        }
        const updated = await db
          .update(subscriptionRewardAllocations)
          .set({
            configurationVersionId: config.id,
            creatorAllocationCents,
            grossSubscriptionAmountCents,
          })
          .where(
            and(
              eq(subscriptionRewardAllocations.id, existing.id),
              eq(subscriptionRewardAllocations.allocationStatus, "funded")
            )
          )
          .returning({ id: subscriptionRewardAllocations.id });
        allocationsUpdated += updated.length;
        continue;
      }

      freshRows.push({
        accountingPeriodId: period.id,
        allocationStatus: "funded" as const,
        configurationVersionId: config.id,
        createdAt: now,
        creatorAllocationCents,
        currency: "USD",
        fundedAt: now,
        grossSubscriptionAmountCents,
        id: crypto.randomUUID(),
        subscriptionId: row.subId,
        subscriptionPeriodEnd: null,
        subscriptionPeriodStart: row.periodStart ?? now,
        userId: row.userId,
      });
    }

    if (freshRows.length > 0) {
      const freshSubscriptionIds = freshRows
          .map((row) => row.subscriptionId)
          .filter((id): id is string => typeof id === "string"),
        existingSubscriptionRows =
          freshSubscriptionIds.length > 0
            ? await db
                .select({ id: subscription.id })
                .from(subscription)
                .where(inArray(subscription.id, freshSubscriptionIds))
            : [],
        existingSubscriptionIds = new Set(
          existingSubscriptionRows.map((row) => row.id)
        ),
        safeRows = freshRows.filter((row) => {
          const { subscriptionId } = row;
          return (
            typeof subscriptionId !== "string" ||
            existingSubscriptionIds.has(subscriptionId)
          );
        });

      if (safeRows.length > 0) {
        const inserted = await db
          .insert(subscriptionRewardAllocations)
          .values(safeRows)
          .onConflictDoNothing()
          .returning({ id: subscriptionRewardAllocations.id });
        allocationsCreated += inserted.length;
      }
    }

    cursor = batch.at(-1)?.subId ?? null;
    if (batch.length < SETTLEMENT_BATCH_LIMIT || !cursor) {
      break;
    }
  }

  return { allocationsCreated, allocationsUpdated };
};

/**
 * Recomputes artist shares from the full pool and qualified units. While a
 * period is open, "held" earnings are upserted so later runs reflect growing
 * subscriptions/plays. Payable, paid, finalized, and reversed rows are never
 * modified. Milestone email keys remain idempotent across reruns.
 */
const settleEarnings = async ({
  config,
  db,
  emailQueue,
  period,
}: {
  config: RewardConfig;
  db: SoundKitDb;
  emailQueue?: Queue<EmailDeliveryQueueMessage> | null;
  period: MonthlyPeriodRow;
}) => {
  const [poolRow] = await db
      .select({
        totalCents: sql<number>`coalesce(sum(${subscriptionRewardAllocations.creatorAllocationCents}), 0)::int`,
      })
      .from(subscriptionRewardAllocations)
      .where(
        and(
          eq(subscriptionRewardAllocations.accountingPeriodId, period.id),
          eq(subscriptionRewardAllocations.allocationStatus, "funded")
        )
      ),
    poolCents = Number(poolRow?.totalCents ?? 0),
    unitRows = (
      await db
        .select({
          artistUserId: rewardUnits.artistUserId,
          unitCount: sql<number>`count(*)::int`,
        })
        .from(rewardUnits)
        .where(
          and(
            eq(rewardUnits.accountingPeriodId, period.id),
            eq(rewardUnits.status, "eligible"),
            isNotNull(rewardUnits.artistUserId)
          )
        )
        .groupBy(rewardUnits.artistUserId)
        .orderBy(asc(rewardUnits.artistUserId))
    ).filter(
      (row): row is { artistUserId: string; unitCount: number } =>
        row.artistUserId !== null
    ),
    totalUnits = unitRows.reduce((sum, row) => sum + Number(row.unitCount), 0);

  if (!(poolCents > 0) || totalUnits === 0 || unitRows.length === 0) {
    return { earningsRows: 0, emailsSent: 0, poolCents };
  }

  let remainingCents = poolCents,
    earningsRows = 0,
    emailsSent = 0;

  for (const [index, row] of unitRows.entries()) {
    const shareCents =
      index === unitRows.length - 1
        ? remainingCents
        : Math.floor((poolCents * Number(row.unitCount)) / totalUnits);

    remainingCents -= shareCents;

    if (shareCents <= 0) {
      continue;
    }

    const earningId = `reward-earning:${period.id}:${row.artistUserId}`,
      [existingEarning] = await db
        .select({ status: creatorEarnings.status })
        .from(creatorEarnings)
        .where(eq(creatorEarnings.id, earningId))
        .limit(1);
    let touched = false;

    if (existingEarning) {
      if (existingEarning.status !== "held") {
        continue;
      }
      const updated = await db
        .update(creatorEarnings)
        .set({
          grossAmountCents: shareCents,
          heldAmountCents: shareCents,
          quantity: Number(row.unitCount),
        })
        .where(
          and(
            eq(creatorEarnings.id, earningId),
            eq(creatorEarnings.status, "held")
          )
        )
        .returning({ id: creatorEarnings.id });
      touched = updated.length > 0;
    } else {
      const inserted = await db
        .insert(creatorEarnings)
        .values({
          accountingPeriodId: period.id,
          artistUserId: row.artistUserId,
          currency: "USD",
          earningType: "premium_stream_reward",
          grossAmountCents: shareCents,
          heldAmountCents: shareCents,
          id: earningId,
          quantity: Number(row.unitCount),
          status: "held",
        })
        .onConflictDoNothing()
        .returning({ id: creatorEarnings.id });
      touched = inserted.length > 0;
    }

    if (!touched) {
      continue;
    }
    earningsRows += 1;

    // --- Step 3: milestone emails (idempotent per recipient/milestone) ---
    const recipient = await getUserRecipient(row.artistUserId);
    if (!recipient) {
      continue;
    }

    // Exclude this period's own row so a rerun does not mistake the row it is
    // updating for an earlier earning.
    const [priorEarning] = await db
        .select({ id: creatorEarnings.id })
        .from(creatorEarnings)
        .where(
          and(
            eq(creatorEarnings.artistUserId, row.artistUserId),
            ne(creatorEarnings.id, earningId),
            or(
              isNull(creatorEarnings.accountingPeriodId),
              ne(creatorEarnings.accountingPeriodId, period.id)
            )
          )
        )
        .limit(1),
      isFirstEverEarning = !priorEarning,
      [totals] = await db
        .select({
          lifetimeGrossCents: sql<number>`coalesce(sum(${creatorEarnings.grossAmountCents}), 0)::int`,
        })
        .from(creatorEarnings)
        .where(eq(creatorEarnings.artistUserId, row.artistUserId)),
      lifetimeCents = Number(totals?.lifetimeGrossCents ?? 0),
      payoutsReady = await isSellerEnabled({
        organizationId: null,
        userId: row.artistUserId,
      }),
      connectReminder = payoutsReady
        ? null
        : {
            description: "Connect Stripe to receive payouts when you hit $25.",
            href: "/dashboard/career/payments",
            label: "Connect payouts",
          };

    const milestoneEmails: {
      heading: string;
      body: string;
      subject: string;
      key: string;
    }[] = [];

    if (isFirstEverEarning) {
      milestoneEmails.push({
        body: `Your music just earned its first creator reward on SoundKit. Qualified streams build toward the $${PAYOUT_MINIMUM_CENTS / 100} payout minimum — keep sharing your tracks.`,
        heading: "Your first creator reward has landed",
        key: `first-earning/${row.artistUserId}`,
        subject: "Your first SoundKit creator reward",
      });
    }

    if (lifetimeCents >= HALFWAY_THRESHOLD_CENTS) {
      milestoneEmails.push({
        body: `You're over halfway to your next payout — $${(lifetimeCents / 100).toFixed(2)} earned so far. Keep the momentum going.`,
        heading: "Halfway to your next payout",
        key: `earnings-halfway/${period.id}/${row.artistUserId}`,
        subject: "You're halfway to your next payout",
      });
    }

    for (const milestone of milestoneEmails) {
      const outcome = await enqueueForRecipient({
        actionPath: "/dashboard/finance",
        body: milestone.body,
        ctaLabel: "View earnings",
        eyebrow: "Creator rewards",
        footerNote:
          "You are receiving this because creator reward emails are part of your SoundKit account.",
        heading: milestone.heading,
        idempotencyKey: milestone.key,
        links: connectReminder ? [connectReminder] : [],
        preference: "sales",
        previewText: milestone.heading,
        queue: emailQueue,
        recipient,
        subject: milestone.subject,
        template: milestone.key.startsWith("first-earning/")
          ? "first_stream_earning"
          : "earnings_halfway",
      });

      if (outcome.enqueued) {
        emailsSent += 1;
      }

      if (!payoutsReady) {
        logWarn({
          event: "earning_email_without_payouts",
          userId: row.artistUserId,
        });
      }
    }
  }

  logInfo({
    earningsRows,
    emailsSent,
    event: "creator_rewards_settled",
    periodId: period.id,
    poolCents,
    shareBasisPoints: config.creatorShareBasisPoints,
  });

  return { earningsRows, emailsSent, poolCents };
};

const settleOpenPeriod = async ({
  config,
  db,
  emailQueue,
  now,
  period,
}: {
  config: RewardConfig;
  db: SoundKitDb;
  emailQueue?: Queue<EmailDeliveryQueueMessage> | null;
  now: Date;
  period: MonthlyPeriodRow;
}): Promise<PeriodSettlement> => {
  if (period.status !== "open") {
    return {
      allocationsCreated: 0,
      allocationsUpdated: 0,
      earningsRows: 0,
      emailsSent: 0,
      poolCents: 0,
    };
  }

  const allocationResult = await settleAllocations({
      config,
      db,
      now,
      period,
    }),
    earningResult = await settleEarnings({
      config,
      db,
      emailQueue,
      period,
    });

  return { ...allocationResult, ...earningResult };
};

const closeDuePeriods = async ({
  currentConfig,
  db,
  emailQueue,
  now,
}: {
  currentConfig: RewardConfig;
  db: SoundKitDb;
  emailQueue?: Queue<EmailDeliveryQueueMessage> | null;
  now: Date;
}) => {
  const duePeriods = await db
    .select({
      endsAt: accountingPeriods.endsAt,
      id: accountingPeriods.id,
      startsAt: accountingPeriods.startsAt,
      status: accountingPeriods.status,
    })
    .from(accountingPeriods)
    .where(
      and(
        eq(accountingPeriods.periodType, "monthly"),
        eq(accountingPeriods.status, "open"),
        lte(accountingPeriods.endsAt, now)
      )
    )
    .orderBy(asc(accountingPeriods.endsAt));
  let allocationsCreated = 0,
    allocationsUpdated = 0,
    closedPeriods = 0,
    earningsRows = 0,
    emailsSent = 0,
    poolCents = 0;

  for (const period of duePeriods) {
    const config =
        (await getActiveRewardConfig(db, period.endsAt)) ?? currentConfig,
      settlement = await settleOpenPeriod({
        config,
        db,
        emailQueue,
        now,
        period,
      });
    allocationsCreated += settlement.allocationsCreated;
    allocationsUpdated += settlement.allocationsUpdated;
    earningsRows += settlement.earningsRows;
    emailsSent += settlement.emailsSent;
    poolCents += settlement.poolCents;

    const closed = await db
      .update(accountingPeriods)
      .set({
        calculatedAt: now,
        closedAt: now,
        configurationVersionId: config.id,
        finalizedAt: now,
        payableAt: now,
        status: "closed",
      })
      .where(
        and(
          eq(accountingPeriods.id, period.id),
          eq(accountingPeriods.status, "open")
        )
      )
      .returning({ id: accountingPeriods.id });
    closedPeriods += closed.length;
  }

  return {
    allocationsCreated,
    allocationsUpdated,
    closedPeriods,
    earningsRows,
    emailsSent,
    poolCents,
  };
};

export const runCreatorRewardsSettlement = async ({
  emailQueue,
  now = new Date(),
  payoutWorkflow,
}: {
  emailQueue?: Queue<EmailDeliveryQueueMessage> | null;
  now?: Date;
  payoutWorkflow?: Parameters<typeof scheduleDuePayoutRuns>[0]["workflow"];
}): Promise<SettlementResult> => {
  if (!isDatabaseConfigured()) {
    return {
      allocationsCreated: 0,
      allocationsUpdated: 0,
      closedPeriods: 0,
      earningsRows: 0,
      emailsSent: 0,
      payoutRunsScheduled: 0,
      periodId: null,
      poolCents: 0,
      skipped: true,
    };
  }

  const db = createDb(),
    nowConfig = await getActiveRewardConfig(db, now),
    { endsAt, startsAt } = monthWindow(now),
    periodId = await getOrCreateMonthlyPeriod(db, now),
    currentPeriod = periodId
      ? await selectMonthlyPeriod(db, startsAt, endsAt)
      : null;

  if (!nowConfig || !periodId || !currentPeriod) {
    return {
      allocationsCreated: 0,
      allocationsUpdated: 0,
      closedPeriods: 0,
      earningsRows: 0,
      emailsSent: 0,
      payoutRunsScheduled: 0,
      periodId,
      poolCents: 0,
      skipped: true,
    };
  }

  // Settle the open current period first, then run a final settlement for any
  // period that has ended and close it idempotently. Closing makes the period
  // visible to the payout scheduler (status <> 'open').
  const current = await settleOpenPeriod({
      config: nowConfig,
      db,
      emailQueue,
      now,
      period: currentPeriod,
    }),
    closed = await closeDuePeriods({
      currentConfig: nowConfig,
      db,
      emailQueue,
      now,
    }),
    payoutResult = await scheduleDuePayoutRuns({ workflow: payoutWorkflow });

  return {
    allocationsCreated: current.allocationsCreated + closed.allocationsCreated,
    allocationsUpdated: current.allocationsUpdated + closed.allocationsUpdated,
    closedPeriods: closed.closedPeriods,
    earningsRows: current.earningsRows + closed.earningsRows,
    emailsSent: current.emailsSent + closed.emailsSent,
    payoutRunsScheduled: payoutResult.scheduled,
    periodId,
    poolCents: current.poolCents + closed.poolCents,
    skipped: false,
  };
};
