/* eslint-disable one-var, sort-vars */
/* oxlint-disable node/no-top-level-await, prefer-named-capture-group, promise/avoid-new, unicorn/consistent-function-scoping, unicorn/no-useless-undefined */

import type { createDb } from "@soundkit/db";
import {
  accountingPeriods,
  creatorEarnings,
  emailDeliveries,
  rewardConfigurationVersions,
  rewardUnits,
  subscriptionRewardAllocations,
} from "@soundkit/db/schema/app";
import { subscription, user } from "@soundkit/db/schema/auth";
import { and, eq, inArray, like, sql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

import type { EmailDeliveryQueueMessage } from "@/lib/email-delivery";
import { runCreatorRewardsSettlement } from "@/lib/creator-rewards-settlement";

const DATABASE_URL =
  process.env.SOUNDKIT_TEST_DATABASE_URL ??
  "postgres://soundkit_test:soundkit_test@127.0.0.1:5432/soundkit_test?sslmode=disable";
const PREFIX = "db-test-settle",
  CONFIG_ID = `${PREFIX}-config`,
  CONFIG_VERSION = 990_001,
  ARTIST_A = `${PREFIX}-artist-a`,
  ARTIST_B = `${PREFIX}-artist-b`,
  ARTIST_C = `${PREFIX}-artist-c`,
  ARTIST_D = `${PREFIX}-artist-d`,
  NOW_FIRST = new Date("2031-05-10T12:00:00.000Z"),
  NOW_RERUN = new Date("2031-05-20T12:00:00.000Z"),
  NOW_CLOSE = new Date("2031-06-02T00:00:00.000Z"),
  MAY_START = new Date("2031-05-01T00:00:00.000Z"),
  JUNE_START = new Date("2031-06-01T00:00:00.000Z"),
  PERIOD_STARTS = [MAY_START, JUNE_START],
  subId = (index: number) => `${PREFIX}-sub-${String(index).padStart(3, "0")}`,
  userId = (index: number) =>
    `${PREFIX}-sub-user-${String(index).padStart(3, "0")}`,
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

type PayoutWorkflow = NonNullable<
  Parameters<typeof runCreatorRewardsSettlement>[0]["payoutWorkflow"]
>;

describe.skipIf(!dbConnected)("creator rewards settlement", () => {
  let db: ReturnType<typeof createDb>;
  let mayPeriodId = "";
  let configVersionId = "";
  let unitSequence = 0;

  const cleanup = async () => {
    const periods = await db
        .select({ id: accountingPeriods.id })
        .from(accountingPeriods)
        .where(inArray(accountingPeriods.startsAt, PERIOD_STARTS)),
      periodIds = periods.map((row) => row.id);

    await db.delete(emailDeliveries).where(like(emailDeliveries.userId, `${PREFIX}%`));

    if (periodIds.length > 0) {
      await db
        .delete(creatorEarnings)
        .where(inArray(creatorEarnings.accountingPeriodId, periodIds));
      await db
        .delete(subscriptionRewardAllocations)
        .where(
          inArray(
            subscriptionRewardAllocations.accountingPeriodId,
            periodIds
          )
        );
      await db
        .delete(rewardUnits)
        .where(inArray(rewardUnits.accountingPeriodId, periodIds));
    }

    await db
      .delete(creatorEarnings)
      .where(like(creatorEarnings.artistUserId, `${PREFIX}%`));
    await db
      .delete(subscriptionRewardAllocations)
      .where(like(subscriptionRewardAllocations.userId, `${PREFIX}%`));
    await db.delete(rewardUnits).where(like(rewardUnits.artistUserId, `${PREFIX}%`));
    await db
      .delete(accountingPeriods)
      .where(inArray(accountingPeriods.startsAt, PERIOD_STARTS));
    await db
      .delete(subscription)
      .where(like(subscription.referenceId, `${PREFIX}%`));
    await db.delete(user).where(like(user.id, `${PREFIX}%`));
    await db
      .delete(rewardConfigurationVersions)
      .where(eq(rewardConfigurationVersions.id, CONFIG_ID));
  };

  const insertArtists = async () => {
    await db.insert(user).values(
      [ARTIST_A, ARTIST_B, ARTIST_C, ARTIST_D].map((id) => ({
        email: `${id}@test.dev`,
        id,
        name: id,
      }))
    );
  };

  const insertUnits = async (
    periodId: string,
    entries: { artistUserId: string; count: number }[]
  ) => {
    const rows = entries.flatMap(({ artistUserId, count }) =>
      Array.from({ length: count }, () => {
        const id = `${PREFIX}-unit-${unitSequence}`;
        unitSequence += 1;
        return {
          accountingPeriodId: periodId,
          artistUserId,
          currency: "USD",
          id,
          occurredAt: NOW_FIRST,
          status: "eligible" as const,
          unitType: "premium_track_stream" as const,
        };
      })
    );
    await db.insert(rewardUnits).values(rows);
  };

  const insertSubscriptions = async (
    startIndex: number,
    count: number,
    plan: string,
    billedAmountCents: number
  ) => {
    const indexes = Array.from({ length: count }, (_, offset) => startIndex + offset),
      users = indexes.map((index) => ({
        email: `${userId(index)}@test.dev`,
        id: userId(index),
        name: `Settlement Subscriber ${index}`,
      })),
      subscriptions = indexes.map((index) => ({
        billedAmountCents,
        id: subId(index),
        periodEnd: JUNE_START,
        periodStart: MAY_START,
        plan,
        referenceId: userId(index),
        status: "active",
        stripeSubscriptionId: `sub_stripe_${index}`,
      }));
    await db.insert(user).values(users);
    await db.insert(subscription).values(subscriptions);
  };

  const fakeQueue = () =>
      ({ send: vi.fn().mockResolvedValue(undefined) }) as unknown as {
        send: ReturnType<typeof vi.fn>;
      } & Queue<EmailDeliveryQueueMessage>,
    fakeWorkflow = () => {
      const createBatch = vi
        .fn()
        .mockResolvedValueOnce({ id: "payout-batch" })
        .mockRejectedValue(new Error("instance already exists"));
      return {
        createBatch,
        workflow: { createBatch } as unknown as PayoutWorkflow,
      };
    };

  beforeAll(async () => {
    const dbModule = await import("@soundkit/db");
    db = dbModule.createDb();
    await cleanup();

    await db.insert(rewardConfigurationVersions).values({
      creatorAllocationCapCents: 500,
      creatorAllocationCents: 500,
      creatorAllocationFloorCents: 250,
      creatorShareBasisPoints: 2000,
      effectiveFrom: new Date("2031-04-01T00:00:00.000Z"),
      effectiveTo: null,
      fanValueWeights: {},
      id: CONFIG_ID,
      premiumPriceCents: 1499,
      status: "active",
      version: CONFIG_VERSION,
    });
    configVersionId = CONFIG_ID;

    await insertArtists();
    await insertSubscriptions(0, 200, "soundkit_premium", 1499);
    await insertSubscriptions(200, 5, "soundkit_premium_artist", 2299);

    const period = await import("@/lib/creator-rewards-settlement");
    mayPeriodId = (await period.getOrCreateMonthlyPeriod(db, NOW_FIRST)) ?? "";
    expect(mayPeriodId).not.toBe("");

    await insertUnits(mayPeriodId, [
      { artistUserId: ARTIST_A, count: 1 },
      { artistUserId: ARTIST_B, count: 1 },
      { artistUserId: ARTIST_C, count: 1 },
      { artistUserId: ARTIST_D, count: 1 },
    ]);

    await db.insert(creatorEarnings).values([
      {
        accountingPeriodId: mayPeriodId,
        artistUserId: ARTIST_C,
        currency: "USD",
        earningType: "premium_stream_reward",
        grossAmountCents: 5000,
        heldAmountCents: 0,
        id: `reward-earning:${mayPeriodId}:${ARTIST_C}`,
        payableAmountCents: 5000,
        quantity: 1,
        status: "payable",
      },
      {
        accountingPeriodId: mayPeriodId,
        artistUserId: ARTIST_D,
        currency: "USD",
        earningType: "premium_stream_reward",
        grossAmountCents: 7000,
        heldAmountCents: 0,
        id: `reward-earning:${mayPeriodId}:${ARTIST_D}`,
        payableAmountCents: 0,
        quantity: 1,
        status: "paid",
      },
    ]);

    await db.insert(subscriptionRewardAllocations).values({
      accountingPeriodId: mayPeriodId,
      allocationStatus: "allocated",
      configurationVersionId: CONFIG_ID,
      creatorAllocationCents: 1,
      currency: "USD",
      grossSubscriptionAmountCents: 1,
      id: `${PREFIX}-alloc-immutable`,
      subscriptionId: subId(204),
      subscriptionPeriodStart: MAY_START,
      userId: userId(204),
    });
  });

  afterAll(async () => {
    await cleanup();
  });

  it("re-selects the persisted monthly period after insert conflicts", async () => {
    const period = await import("@/lib/creator-rewards-settlement");
    await expect(period.getOrCreateMonthlyPeriod(db, NOW_FIRST)).resolves.toBe(
      mayPeriodId
    );
  });

  it("funds more than 200 active Premium subscriptions with billed-price shares", async () => {
    const queue = fakeQueue(),
      { workflow } = fakeWorkflow(),
      result = await runCreatorRewardsSettlement({
        emailQueue: queue,
        now: NOW_FIRST,
        payoutWorkflow: workflow,
      });

    expect(result.skipped).toBe(false);
    expect(result.periodId).toBe(mayPeriodId);
    expect(result.allocationsCreated).toBe(204);
    expect(result.allocationsUpdated).toBe(0);
    // 200 new $14.99 rows at $3.00 + 4 legacy $22.99 rows at $4.60. The fifth
    // legacy row already has an immutable "allocated" allocation.
    expect(result.poolCents).toBe(61_840);

    const allocations = await db
        .select({
          allocationStatus: subscriptionRewardAllocations.allocationStatus,
          creatorAllocationCents:
            subscriptionRewardAllocations.creatorAllocationCents,
          grossSubscriptionAmountCents:
            subscriptionRewardAllocations.grossSubscriptionAmountCents,
          subscriptionId: subscriptionRewardAllocations.subscriptionId,
        })
        .from(subscriptionRewardAllocations)
        .where(eq(subscriptionRewardAllocations.accountingPeriodId, mayPeriodId)),
      bySubscriptionId = new Map(
        allocations.map((row) => [row.subscriptionId, row])
      );

    expect(allocations).toHaveLength(205);
    expect(allocations.filter((row) => row.allocationStatus === "funded")).toHaveLength(
      204
    );
    expect(bySubscriptionId.get(subId(0))).toMatchObject({
      allocationStatus: "funded",
      creatorAllocationCents: 300,
      grossSubscriptionAmountCents: 1499,
    });
    expect(bySubscriptionId.get(subId(199))).toMatchObject({
      allocationStatus: "funded",
      creatorAllocationCents: 300,
      grossSubscriptionAmountCents: 1499,
    });
    expect(bySubscriptionId.get(subId(200))).toMatchObject({
      allocationStatus: "funded",
      creatorAllocationCents: 460,
      grossSubscriptionAmountCents: 2299,
    });
    expect(bySubscriptionId.get(subId(204))).toMatchObject({
      allocationStatus: "allocated",
      creatorAllocationCents: 1,
      grossSubscriptionAmountCents: 1,
    });

    const expectedShare = Math.floor(61_840 / 4),
      held = await db
        .select({
          artistUserId: creatorEarnings.artistUserId,
          grossAmountCents: creatorEarnings.grossAmountCents,
          heldAmountCents: creatorEarnings.heldAmountCents,
          payableAmountCents: creatorEarnings.payableAmountCents,
          quantity: creatorEarnings.quantity,
          status: creatorEarnings.status,
        })
        .from(creatorEarnings)
        .where(eq(creatorEarnings.accountingPeriodId, mayPeriodId)),
      heldByArtist = new Map(held.map((row) => [row.artistUserId, row]));

    expect(heldByArtist.get(ARTIST_A)).toMatchObject({
      grossAmountCents: expectedShare,
      heldAmountCents: expectedShare,
      quantity: 1,
      status: "held",
    });
    expect(heldByArtist.get(ARTIST_B)).toMatchObject({
      grossAmountCents: expectedShare,
      heldAmountCents: expectedShare,
      quantity: 1,
      status: "held",
    });
    expect(heldByArtist.get(ARTIST_C)).toMatchObject({
      grossAmountCents: 5000,
      heldAmountCents: 0,
      payableAmountCents: 5000,
      status: "payable",
    });
    expect(heldByArtist.get(ARTIST_D)).toMatchObject({
      grossAmountCents: 7000,
      heldAmountCents: 0,
      payableAmountCents: 0,
      status: "paid",
    });

    const deliveries = await db
      .select({
        idempotencyKey: emailDeliveries.idempotencyKey,
        template: emailDeliveries.template,
        userId: emailDeliveries.userId,
      })
      .from(emailDeliveries)
      .where(like(emailDeliveries.userId, `${PREFIX}%`));

    expect(
      deliveries
        .filter((row) => row.template === "first_stream_earning")
        .map((row) => row.userId)
        .toSorted()
    ).toEqual([ARTIST_A, ARTIST_B]);
    expect(
      deliveries.some((row) => row.idempotencyKey === `first-earning/${ARTIST_A}`)
    ).toBe(true);
    expect(queue.send).toHaveBeenCalledTimes(deliveries.length);
  });

  it("updates held earnings on mid-month reruns and never duplicates emails", async () => {
    const queue = fakeQueue(),
      { workflow } = fakeWorkflow(),
      before = await db
        .select({ count: sql<number>`count(*)::int` })
        .from(emailDeliveries)
        .where(like(emailDeliveries.userId, `${PREFIX}%`));

    // Mid-month changes: a paid price change, five new subscriptions, and
    // more qualified plays for artist B.
    await db
      .update(subscription)
      .set({ billedAmountCents: 2299 })
      .where(eq(subscription.id, subId(0)));
    await insertSubscriptions(205, 5, "soundkit_premium", 1499);
    await insertUnits(mayPeriodId, [{ artistUserId: ARTIST_B, count: 2 }]);

    const result = await runCreatorRewardsSettlement({
      emailQueue: queue,
      now: NOW_RERUN,
      payoutWorkflow: workflow,
    });

    // 199 new at $14.99 ($3.00), 5 legacy-priced at $22.99 ($4.60), and five
    // new $14.99 subscriptions ($3.00).
    expect(result.allocationsCreated).toBe(5);
    expect(result.allocationsUpdated).toBe(204);
    expect(result.poolCents).toBe(63_500);

    const allocations = await db
        .select({
          allocationStatus: subscriptionRewardAllocations.allocationStatus,
          creatorAllocationCents:
            subscriptionRewardAllocations.creatorAllocationCents,
          grossSubscriptionAmountCents:
            subscriptionRewardAllocations.grossSubscriptionAmountCents,
          subscriptionId: subscriptionRewardAllocations.subscriptionId,
        })
        .from(subscriptionRewardAllocations)
        .where(eq(subscriptionRewardAllocations.accountingPeriodId, mayPeriodId)),
      bySubscriptionId = new Map(
        allocations.map((row) => [row.subscriptionId, row])
      );

    expect(allocations).toHaveLength(210);
    expect(bySubscriptionId.get(subId(0))).toMatchObject({
      creatorAllocationCents: 460,
      grossSubscriptionAmountCents: 2299,
    });
    expect(bySubscriptionId.get(subId(205))).toMatchObject({
      creatorAllocationCents: 300,
      grossSubscriptionAmountCents: 1499,
    });
    expect(bySubscriptionId.get(subId(204))).toMatchObject({
      allocationStatus: "allocated",
      creatorAllocationCents: 1,
      grossSubscriptionAmountCents: 1,
    });

    // 6 total units: A=1, B=3, C=1, D=1. C and D are payable/paid and stay
    // immutable, so only A and B update their held amounts.
    const shareA = Math.floor(63_500 / 6),
      shareB = Math.floor((63_500 * 3) / 6),
      earnings = await db
        .select({
          artistUserId: creatorEarnings.artistUserId,
          grossAmountCents: creatorEarnings.grossAmountCents,
          heldAmountCents: creatorEarnings.heldAmountCents,
          payableAmountCents: creatorEarnings.payableAmountCents,
          quantity: creatorEarnings.quantity,
          status: creatorEarnings.status,
        })
        .from(creatorEarnings)
        .where(eq(creatorEarnings.accountingPeriodId, mayPeriodId)),
      byArtist = new Map(earnings.map((row) => [row.artistUserId, row]));

    expect(byArtist.get(ARTIST_A)).toMatchObject({
      grossAmountCents: shareA,
      heldAmountCents: shareA,
      quantity: 1,
      status: "held",
    });
    expect(byArtist.get(ARTIST_B)).toMatchObject({
      grossAmountCents: shareB,
      heldAmountCents: shareB,
      quantity: 3,
      status: "held",
    });
    expect(byArtist.get(ARTIST_C)).toMatchObject({
      grossAmountCents: 5000,
      heldAmountCents: 0,
      payableAmountCents: 5000,
      status: "payable",
    });
    expect(byArtist.get(ARTIST_D)).toMatchObject({
      grossAmountCents: 7000,
      heldAmountCents: 0,
      payableAmountCents: 0,
      status: "paid",
    });

    const after = await db
      .select({ count: sql<number>`count(*)::int` })
      .from(emailDeliveries)
      .where(like(emailDeliveries.userId, `${PREFIX}%`));
    expect(after[0]?.count).toBe(before[0]?.count);
    expect(queue.send).not.toHaveBeenCalled();
  });

  it("closes ended periods idempotently and schedules payouts", async () => {
    const queue = fakeQueue(),
      { createBatch, workflow } = fakeWorkflow(),
      result = await runCreatorRewardsSettlement({
        emailQueue: queue,
        now: NOW_CLOSE,
        payoutWorkflow: workflow,
      });

    expect(result.closedPeriods).toBe(1);
    expect(result.payoutRunsScheduled).toBe(1);
    expect(createBatch).toHaveBeenCalledTimes(1);
    expect(createBatch).toHaveBeenCalledWith([
      expect.objectContaining({
        id: `payouts_${mayPeriodId}`,
        params: { periodId: mayPeriodId },
      }),
    ]);

    const [closedPeriod] = await db
      .select({
        closedAt: accountingPeriods.closedAt,
        configurationVersionId: accountingPeriods.configurationVersionId,
        finalizedAt: accountingPeriods.finalizedAt,
        payableAt: accountingPeriods.payableAt,
        status: accountingPeriods.status,
      })
      .from(accountingPeriods)
      .where(eq(accountingPeriods.id, mayPeriodId));

    expect(closedPeriod).toMatchObject({
      configurationVersionId: configVersionId,
      status: "closed",
    });
    expect(closedPeriod?.closedAt).not.toBeNull();
    expect(closedPeriod?.finalizedAt).not.toBeNull();
    expect(closedPeriod?.payableAt).not.toBeNull();

    const [heldAfterClose] = await db
      .select({
        grossAmountCents: creatorEarnings.grossAmountCents,
        heldAmountCents: creatorEarnings.heldAmountCents,
        quantity: creatorEarnings.quantity,
        status: creatorEarnings.status,
      })
      .from(creatorEarnings)
      .where(
        and(
          eq(creatorEarnings.accountingPeriodId, mayPeriodId),
          eq(creatorEarnings.artistUserId, ARTIST_B)
        )
      );
    expect(heldAfterClose).toMatchObject({
      grossAmountCents: Math.floor((63_500 * 3) / 6),
      heldAmountCents: Math.floor((63_500 * 3) / 6),
      quantity: 3,
      status: "held",
    });

    const rerunQueue = fakeQueue(),
      rerun = await runCreatorRewardsSettlement({
        emailQueue: rerunQueue,
        now: NOW_CLOSE,
        payoutWorkflow: workflow,
      });

    expect(rerun.closedPeriods).toBe(0);
    expect(rerunQueue.send).not.toHaveBeenCalled();
    // May was already closed; the second batch attempt is rejected as an
    // existing workflow instance and does not re-close the period.
    expect(createBatch).toHaveBeenCalledTimes(2);
    expect(rerun.payoutRunsScheduled).toBe(0);

    const [stillClosed] = await db
      .select({
        closedAt: accountingPeriods.closedAt,
        status: accountingPeriods.status,
      })
      .from(accountingPeriods)
      .where(eq(accountingPeriods.id, mayPeriodId));
    expect(stillClosed?.status).toBe("closed");
    expect(stillClosed?.closedAt?.getTime()).toBe(
      closedPeriod?.closedAt?.getTime()
    );
  });
});
