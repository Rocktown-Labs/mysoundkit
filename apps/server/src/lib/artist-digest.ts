/* eslint-disable one-var, sort-vars, unicorn/max-nested-calls */
import { createDb, isDatabaseConfigured } from "@soundkit/db";
import {
  battles,
  orderItems,
  orders,
  playbackSessions,
  tracks,
} from "@soundkit/db/schema/app";
import {
  and,
  eq,
  gte,
  inArray,
  isNotNull,
  isNull,
  lt,
  ne,
  or,
  sql,
} from "drizzle-orm";

import { playConditionSql } from "@/lib/analytics-helpers";
import type { EmailDeliveryQueueMessage } from "@/lib/email-delivery";
import { enqueueForRecipient, getUserRecipient } from "@/lib/email-events";
import { logInfo } from "@/middleware/structured-logging";

type DigestCadence = "monthly" | "weekly";
type DigestDb = Pick<ReturnType<typeof createDb>, "select">;

export interface DigestPeriod {
  end: Date;
  start: Date;
}

const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * Calendar period covered by a digest. Both bounds are half-open
 * ([start, end)) and aligned to UTC period boundaries so retries on the send
 * day always report the same completed period.
 */
export const digestPeriod = (
  cadence: DigestCadence,
  now: Date
): DigestPeriod => {
  if (cadence === "monthly") {
    return {
      end: new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1)),
      start: new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 1, 1)),
    };
  }

  // Weekly periods are Monday-anchored (Mon..Sun, Sunday = day 7). Always
  // cover the most recently completed Monday-Sunday week.
  const day = now.getUTCDay(),
    daysSinceMonday = (day + 6) % 7,
    currentWeekStart = new Date(
      Date.UTC(
        now.getUTCFullYear(),
        now.getUTCMonth(),
        now.getUTCDate() - daysSinceMonday
      )
    );

  return {
    end: currentWeekStart,
    start: new Date(currentWeekStart.getTime() - 7 * DAY_MS),
  };
};

export const isDigestSendDay = (cadence: DigestCadence, now: Date) =>
  cadence === "monthly" ? now.getUTCDate() <= 3 : now.getUTCDay() === 1;

const pluralize = (count: number, noun: string) =>
  `${count} ${noun}${count === 1 ? "" : "s"}`;

interface ArtistDigestStats {
  battlesFought: number;
  moneyCents: number;
  plays: number;
  uniqueListeners: number;
}

const getArtistStats = (
  statsByArtist: Map<string, ArtistDigestStats>,
  artistUserId: string
) => {
  const existing = statsByArtist.get(artistUserId);
  if (existing) {
    return existing;
  }

  const stats: ArtistDigestStats = {
    battlesFought: 0,
    moneyCents: 0,
    plays: 0,
    uniqueListeners: 0,
  };
  statsByArtist.set(artistUserId, stats);
  return stats;
};

const fetchArtistStats = async (db: DigestDb, period: DigestPeriod) => {
  const [playRows, saleRows, completedBattles] = await Promise.all([
    // Count verified playback sessions, not public track rows. A left join
    // from tracks would count each track as a play during quiet periods.
    db
      .select({
        artistUserId: tracks.ownerUserId,
        plays: sql<number>`count(${playbackSessions.id})::int`,
        uniqueListeners: sql<number>`count(distinct ${playbackSessions.userId})::int`,
      })
      .from(playbackSessions)
      .innerJoin(tracks, eq(tracks.id, playbackSessions.trackId))
      .where(
        and(
          eq(tracks.isPublic, true),
          gte(playbackSessions.startedAt, period.start),
          lt(playbackSessions.startedAt, period.end),
          playConditionSql
        )
      )
      .groupBy(tracks.ownerUserId),
    db
      .select({
        artistUserId: tracks.ownerUserId,
        moneyCents: sql<number>`coalesce(sum(${orderItems.priceSnapshot} * ${orderItems.quantity} * 100), 0)::int`,
      })
      .from(orderItems)
      .innerJoin(orders, eq(orders.id, orderItems.orderId))
      .innerJoin(tracks, eq(tracks.id, orderItems.trackId))
      .where(
        and(
          eq(orders.status, "paid"),
          gte(orders.createdAt, period.start),
          lt(orders.createdAt, period.end)
        )
      )
      .groupBy(tracks.ownerUserId),
    db
      .select({
        challengerArtistUserId: battles.challengerArtistUserId,
        opponentArtistUserId: battles.opponentArtistUserId,
      })
      .from(battles)
      .where(
        and(
          inArray(battles.status, ["completed", "archived"]),
          gte(battles.endedAt, period.start),
          lt(battles.endedAt, period.end),
          or(isNull(battles.outcome), ne(battles.outcome, "canceled"))
        )
      ),
  ]);

  const statsByArtist = new Map<string, ArtistDigestStats>();

  for (const row of playRows) {
    const stats = getArtistStats(statsByArtist, row.artistUserId);
    stats.plays = Number(row.plays ?? 0);
    stats.uniqueListeners = Number(row.uniqueListeners ?? 0);
  }

  for (const battle of completedBattles) {
    const artistIds = new Set(
      [battle.challengerArtistUserId, battle.opponentArtistUserId].filter(
        (artistUserId): artistUserId is string => Boolean(artistUserId)
      )
    );
    for (const artistUserId of artistIds) {
      getArtistStats(statsByArtist, artistUserId).battlesFought += 1;
    }
  }

  for (const row of saleRows) {
    getArtistStats(statsByArtist, row.artistUserId).moneyCents = Number(
      row.moneyCents ?? 0
    );
  }

  return statsByArtist;
};

/**
 * Artist digest (weekly or monthly): plays, unique listeners, battles
 * fought, and sales — one email per opted-in artist with activity in the
 * completed period. Quiet periods send nothing. Idempotent per artist per
 * period.
 */
export const runArtistDigest = async ({
  cadence = "weekly",
  db: injectedDb,
  emailQueue,
  now = new Date(),
}: {
  cadence?: DigestCadence;
  db?: DigestDb;
  emailQueue?: Queue<EmailDeliveryQueueMessage> | null;
  now?: Date;
} = {}): Promise<{ emailsSent: number; skipped: boolean }> => {
  if (!isDatabaseConfigured()) {
    return { emailsSent: 0, skipped: true };
  }

  const db = injectedDb ?? createDb(),
    period = digestPeriod(cadence, now),
    periodLabel = cadence === "monthly" ? "month" : "week",
    statsByArtist = await fetchArtistStats(db, period);

  let emailsSent = 0;

  for (const artistUserId of [...statsByArtist.keys()].toSorted()) {
    const stats = statsByArtist.get(artistUserId);
    if (
      !stats ||
      (stats.plays === 0 && stats.battlesFought === 0 && stats.moneyCents === 0)
    ) {
      continue;
    }

    const recipient = await getUserRecipient(artistUserId);
    if (!recipient) {
      continue;
    }

    const { battlesFought, moneyCents, plays, uniqueListeners } = stats,
      playsLabel = pluralize(plays, "play"),
      battlesLabel = pluralize(battlesFought, "battle"),
      listenerLabel = uniqueListeners
        ? pluralize(uniqueListeners, "listener")
        : "your listeners",
      outcome = await enqueueForRecipient({
        actionPath: "/dashboard",
        body: `Last ${periodLabel}: ${playsLabel} from ${listenerLabel}, ${battlesLabel}, and $${(moneyCents / 100).toFixed(2)} in sales.`,
        ctaLabel: "Open dashboard",
        eyebrow: cadence === "monthly" ? "Monthly digest" : "Weekly digest",
        footerNote:
          "Digests are on by default; manage them in notification settings.",
        heading: `Your ${periodLabel} on SoundKit`,
        idempotencyKey: `artist-digest-${cadence}/${artistUserId}/${period.start.toISOString().slice(0, 10)}`,
        preference: "sales",
        previewText: `${playsLabel} and more from your last ${periodLabel}.`,
        queue: emailQueue,
        recipient,
        subject: `Your ${periodLabel} on SoundKit: ${playsLabel}`,
        template:
          cadence === "monthly"
            ? "artist_monthly_digest"
            : "artist_weekly_digest",
      });

    if (outcome.enqueued) {
      emailsSent += 1;
    }
  }

  logInfo({
    cadence,
    emailsSent,
    event: "artist_digest_sent",
    periodStart: period.start.toISOString(),
  });

  return { emailsSent, skipped: false };
};

const fetchFanActivity = async (db: DigestDb, period: DigestPeriod) => {
  const [playRows, purchaseRows] = await Promise.all([
    db
      .select({
        plays: sql<number>`count(*)::int`,
        trackCount: sql<number>`count(distinct ${playbackSessions.trackId})::int`,
        userId: playbackSessions.userId,
      })
      .from(playbackSessions)
      .where(
        and(
          isNotNull(playbackSessions.userId),
          gte(playbackSessions.startedAt, period.start),
          lt(playbackSessions.startedAt, period.end),
          playConditionSql
        )
      )
      .groupBy(playbackSessions.userId),
    db
      .select({
        moneyCents: sql<number>`coalesce(sum(${orderItems.priceSnapshot} * ${orderItems.quantity} * 100), 0)::int`,
        userId: orders.buyerUserId,
      })
      .from(orderItems)
      .innerJoin(orders, eq(orders.id, orderItems.orderId))
      .where(
        and(
          eq(orders.status, "paid"),
          gte(orders.createdAt, period.start),
          lt(orders.createdAt, period.end)
        )
      )
      .groupBy(orders.buyerUserId),
  ]);

  return {
    playRows,
    purchasesByUser: new Map(
      purchaseRows.map((row) => [row.userId, Number(row.moneyCents ?? 0)])
    ),
  };
};

/**
 * Fan digest: listening recap — tracks played, artists discovered, minutes
 * and purchases in the completed period. Skips quiet fans.
 */
export const runFanDigest = async ({
  cadence = "weekly",
  db: injectedDb,
  emailQueue,
  now = new Date(),
}: {
  cadence?: DigestCadence;
  db?: DigestDb;
  emailQueue?: Queue<EmailDeliveryQueueMessage> | null;
  now?: Date;
} = {}): Promise<{ emailsSent: number; skipped: boolean }> => {
  if (!isDatabaseConfigured()) {
    return { emailsSent: 0, skipped: true };
  }

  const db = injectedDb ?? createDb(),
    period = digestPeriod(cadence, now),
    periodLabel = cadence === "monthly" ? "month" : "week",
    { playRows, purchasesByUser } = await fetchFanActivity(db, period);

  let emailsSent = 0;

  for (const row of playRows) {
    if (!row.userId) {
      continue;
    }

    const recipient = await getUserRecipient(row.userId);
    if (!recipient) {
      continue;
    }

    const purchasesCents = purchasesByUser.get(row.userId) ?? 0,
      plays = Number(row.plays ?? 0),
      trackCount = Number(row.trackCount ?? 0);
    if (plays === 0 && purchasesCents === 0) {
      continue;
    }

    const playsLabel = pluralize(plays, "play"),
      tracksLabel = pluralize(trackCount, "track"),
      purchaseLabel =
        purchasesCents > 0
          ? ` and picked up $${(purchasesCents / 100).toFixed(2)} of music to keep forever`
          : "",
      outcome = await enqueueForRecipient({
        actionPath: "/library",
        body: `You streamed ${playsLabel} across ${tracksLabel} this ${periodLabel}${purchaseLabel}. Your library is ready when you are.`,
        ctaLabel: "Open your library",
        eyebrow: cadence === "monthly" ? "Monthly recap" : "Weekly recap",
        footerNote:
          "Recaps are on by default; manage them in notification settings.",
        heading: "Your SoundKit listening recap",
        idempotencyKey: `fan-digest-${cadence}/${row.userId}/${period.start.toISOString().slice(0, 10)}`,
        preference: "sales",
        previewText: `${playsLabel} of ${tracksLabel} this ${periodLabel}.`,
        queue: emailQueue,
        recipient,
        subject: `Your ${cadence} listening recap: ${playsLabel}, ${tracksLabel}`,
        template: "fan_digest",
      });

    if (outcome.enqueued) {
      emailsSent += 1;
    }
  }

  return { emailsSent, skipped: false };
};
