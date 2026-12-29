import type { createDb } from "@soundkit/db";
import {
  accountingPeriods,
  playbackSessions,
  projectTracks,
  projects,
  qualifiedStreams,
  recentPlays,
  recordingRightsholders,
  rewardConfigurationVersions,
  rewardUnits,
  trackAssets,
  trackCollaborators,
  tracks,
} from "@soundkit/db/schema/app";
import { member, subscription } from "@soundkit/db/schema/auth";
import { and, desc, eq, gt, inArray, isNull, lte, or, sql } from "drizzle-orm";

import {
  acceptedPlaybackSeconds,
  hasReachedQualifiedPlayback,
  minimumPlayedSecondsForQualification,
  qualificationWindowKey,
  shouldExcludeArtistSeatStream,
  streamQualificationRuleVersion,
} from "./stream-qualification-rules";

type SoundKitDb = ReturnType<typeof createDb>;

const defaultRewardConfig = {
    currency: "USD",
    deduplicationWindowHours: 24,
    id: null as string | null,
    playbackThresholdPercent: 70,
    playbackThresholdSeconds: 0,
    version: streamQualificationRuleVersion,
  },
  qualifyingAssetKinds = [
    "master",
    "tagged_mp3",
    "untagged_wav",
    "variant_audio",
    "instrumental",
  ] as const,
  financialCollaboratorRoles = [
    "artist",
    "featured_artist",
    "performer",
    "producer",
    "vocalist",
    "songwriter",
  ] as const,
  activeSubscriptionStatuses = ["active", "trialing"] as const,
  artistPremiumPlanCodes = [
    "soundkit_premium",
    "soundkit_premium_artist",
    "artist_team",
  ];

export interface PlaybackEntitlementSnapshot {
  activePlanCode: string | null;
  isPremium: boolean;
  status: string | null;
}

export interface PlaybackSessionInput {
  city?: string;
  clientType?: string;
  clientVersion?: string;
  countryCode?: string;
  entitlementSnapshot: PlaybackEntitlementSnapshot;
  listenerUserId: string | null;
  regionCode?: string;
  sessionToken?: string;
  sourceId?: string;
  sourceType: typeof playbackSessions.$inferSelect.sourceType;
  trackId: string;
}

export interface PlaybackProgressInput {
  durationSeconds?: number;
  ended?: boolean;
  isMuted?: boolean;
  listenerUserId: string | null;
  playedSeconds: number;
  sessionId: string;
  sessionToken?: string;
  trustedServerRecorded?: boolean;
  trackId: string;
}

export type PlaybackQualificationResult =
  | "already_qualified"
  | "duplicate"
  | "ineligible"
  | "not_ready"
  | "qualified";

const hashSessionToken = async (token: string) => {
    const digest = await crypto.subtle.digest(
      "SHA-256",
      new TextEncoder().encode(token)
    );

    return [...new Uint8Array(digest)]
      .map((byte) => byte.toString(16).padStart(2, "0"))
      .join("");
  },
  monthWindow = (date: Date) => {
    const startsAt = new Date(
        Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), 1)
      ),
      endsAt = new Date(
        Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + 1, 1)
      );

    return { endsAt, startsAt };
  },
  getActiveRewardConfig = async (db: SoundKitDb) => {
    const [config] = await db
      .select({
        currency: rewardConfigurationVersions.currency,
        deduplicationWindowHours:
          rewardConfigurationVersions.deduplicationWindowHours,
        id: rewardConfigurationVersions.id,
        playbackThresholdPercent:
          rewardConfigurationVersions.playbackThresholdPercent,
        playbackThresholdSeconds:
          rewardConfigurationVersions.playbackThresholdSeconds,
        version: rewardConfigurationVersions.version,
      })
      .from(rewardConfigurationVersions)
      .where(eq(rewardConfigurationVersions.status, "active"))
      .orderBy(desc(rewardConfigurationVersions.version))
      .limit(1);

    return config ?? defaultRewardConfig;
  },
  getOrCreateAccountingPeriod = async ({
    configurationVersionId,
    currency,
    db,
    now,
  }: {
    configurationVersionId: string | null;
    currency: string;
    db: SoundKitDb;
    now: Date;
  }) => {
    const { endsAt, startsAt } = monthWindow(now),
      [existing] = await db
        .select({ id: accountingPeriods.id })
        .from(accountingPeriods)
        .where(
          and(
            eq(accountingPeriods.periodType, "monthly"),
            eq(accountingPeriods.currency, currency),
            eq(accountingPeriods.startsAt, startsAt),
            eq(accountingPeriods.endsAt, endsAt)
          )
        )
        .limit(1);

    if (existing) {
      return existing.id;
    }

    const id = crypto.randomUUID();
    await db
      .insert(accountingPeriods)
      .values({
        configurationVersionId,
        currency,
        endsAt,
        id,
        periodType: "monthly",
        startsAt,
        status: "open",
      })
      .onConflictDoNothing();

    const [period] = await db
      .select({ id: accountingPeriods.id })
      .from(accountingPeriods)
      .where(
        and(
          eq(accountingPeriods.periodType, "monthly"),
          eq(accountingPeriods.currency, currency),
          eq(accountingPeriods.startsAt, startsAt),
          eq(accountingPeriods.endsAt, endsAt)
        )
      )
      .limit(1);

    return period?.id ?? id;
  },
  getPublicTrackWithPrimaryAsset = async ({
    db,
    trackId,
  }: {
    db: SoundKitDb;
    trackId: string;
  }) => {
    const [track] = await db
      .select({
        id: tracks.id,
        isPublic: tracks.isPublic,
        organizationId: tracks.organizationId,
        ownerUserId: tracks.ownerUserId,
      })
      .from(tracks)
      .where(eq(tracks.id, trackId))
      .limit(1);

    if (!track?.isPublic) {
      return null;
    }

    // Projects listed for sale stay purchase-only until the artist opens streaming.
    // Give creators a sales window before Premium streams qualify on those cuts.
    const [forSaleProject] = await db
      .select({ projectId: projects.id })
      .from(projectTracks)
      .innerJoin(projects, eq(projects.id, projectTracks.projectId))
      .where(
        and(eq(projectTracks.trackId, trackId), eq(projects.isForSale, true))
      )
      .limit(1);

    if (forSaleProject) {
      return null;
    }

    const [asset] = await db
      .select({
        durationMs: trackAssets.durationMs,
        id: trackAssets.id,
      })
      .from(trackAssets)
      .where(
        and(
          eq(trackAssets.trackId, trackId),
          inArray(trackAssets.assetKind, [...qualifyingAssetKinds])
        )
      )
      .orderBy(desc(trackAssets.durationMs))
      .limit(1);

    return {
      ...track,
      assetId: asset?.id ?? null,
      durationMs: asset?.durationMs ?? null,
    };
  },
  listenerHasFinancialInterest = async ({
    db,
    listenerUserId,
    organizationId,
    ownerUserId,
    trackId,
  }: {
    db: SoundKitDb;
    listenerUserId: string;
    organizationId: string | null;
    ownerUserId: string;
    trackId: string;
  }) => {
    if (listenerUserId === ownerUserId) {
      return true;
    }

    if (organizationId) {
      const rows = await db
        .select({ memberUserId: member.userId })
        .from(member)
        .innerJoin(
          subscription,
          eq(subscription.referenceId, member.organizationId)
        )
        .where(
          and(
            eq(member.organizationId, organizationId),
            inArray(subscription.plan, artistPremiumPlanCodes),
            inArray(subscription.status, [...activeSubscriptionStatuses])
          )
        );

      if (
        shouldExcludeArtistSeatStream({
          artistPlanMemberUserIds: rows.map(({ memberUserId }) => memberUserId),
          listenerUserId,
        })
      ) {
        return true;
      }
    }

    const [collaborator] = await db
      .select({ id: trackCollaborators.id })
      .from(trackCollaborators)
      .where(
        and(
          eq(trackCollaborators.trackId, trackId),
          eq(trackCollaborators.collaboratorUserId, listenerUserId),
          eq(trackCollaborators.invitationStatus, "accepted"),
          inArray(trackCollaborators.collaboratorRole, [
            ...financialCollaboratorRoles,
          ])
        )
      )
      .limit(1);

    if (collaborator) {
      return true;
    }

    const [rightsholder] = await db
      .select({ id: recordingRightsholders.id })
      .from(recordingRightsholders)
      .where(
        and(
          eq(recordingRightsholders.trackId, trackId),
          eq(recordingRightsholders.payeeType, "artist"),
          eq(recordingRightsholders.payeeId, listenerUserId),
          eq(recordingRightsholders.status, "active"),
          lte(recordingRightsholders.effectiveFrom, new Date()),
          or(
            isNull(recordingRightsholders.effectiveTo),
            gt(recordingRightsholders.effectiveTo, new Date())
          )
        )
      )
      .limit(1);

    return Boolean(rightsholder);
  },
  updateRecentPlay = async ({
    db,
    listenerUserId,
    now,
    trackId,
  }: {
    db: SoundKitDb;
    listenerUserId: string;
    now: Date;
    trackId: string;
  }) => {
    const [existing] = await db
      .select({ id: recentPlays.id, playCount: recentPlays.playCount })
      .from(recentPlays)
      .where(
        and(
          eq(recentPlays.userId, listenerUserId),
          eq(recentPlays.trackId, trackId)
        )
      )
      .limit(1);

    if (existing) {
      await db
        .update(recentPlays)
        .set({
          lastPlayedAt: now,
          playCount: sql`${recentPlays.playCount} + 1`,
        })
        .where(eq(recentPlays.id, existing.id));
      return;
    }

    await db.insert(recentPlays).values({
      id: crypto.randomUUID(),
      lastPlayedAt: now,
      playCount: 1,
      trackId,
      userId: listenerUserId,
    });
  };

export const createTrackPlaybackSession = async ({
  db,
  input,
}: {
  db: SoundKitDb;
  input: PlaybackSessionInput;
}) => {
  const track = await getPublicTrackWithPrimaryAsset({
    db,
    trackId: input.trackId,
  });

  if (!track) {
    return null;
  }

  const now = new Date(),
    id = crypto.randomUUID(),
    sessionToken = input.sessionToken ?? crypto.randomUUID(),
    sessionTokenHash = await hashSessionToken(sessionToken);
  await db.insert(playbackSessions).values({
    assetId: track.assetId,
    city: input.city,
    clientType: input.clientType,
    clientVersion: input.clientVersion,
    countryCode: input.countryCode,
    entitlementSnapshot: input.entitlementSnapshot,
    id,
    lastHeartbeatAt: now,
    organizationId: track.organizationId,
    premiumAtStart: input.entitlementSnapshot.isPremium,
    regionCode: input.regionCode,
    sessionTokenHash,
    sourceId: input.sourceId,
    sourceType: input.sourceType,
    startedAt: now,
    status: "started",
    trackId: input.trackId,
    userId: input.listenerUserId,
  });

  if (input.listenerUserId) {
    await updateRecentPlay({
      db,
      listenerUserId: input.listenerUserId,
      now,
      trackId: input.trackId,
    });
  }

  return {
    canQualify:
      input.entitlementSnapshot.isPremium && Boolean(input.listenerUserId),
    durationSeconds: track.durationMs
      ? Math.ceil(track.durationMs / 1000)
      : null,
    id,
    sessionToken,
  };
};

export const recordPlaybackProgress = async ({
  db,
  input,
}: {
  db: SoundKitDb;
  input: PlaybackProgressInput;
}) => {
  if (!input.listenerUserId && !input.sessionToken) {
    return { result: "ineligible" as PlaybackQualificationResult };
  }

  const now = new Date(),
    sessionTokenHash = input.sessionToken
      ? await hashSessionToken(input.sessionToken)
      : null,
    listenerCondition = input.listenerUserId
      ? eq(playbackSessions.userId, input.listenerUserId)
      : isNull(playbackSessions.userId),
    tokenCondition = input.sessionToken
      ? eq(playbackSessions.sessionTokenHash, sessionTokenHash ?? "")
      : sql`true`,
    [session] = await db
      .select()
      .from(playbackSessions)
      .where(
        and(
          eq(playbackSessions.id, input.sessionId),
          eq(playbackSessions.trackId, input.trackId),
          listenerCondition,
          tokenCondition
        )
      )
      .limit(1);

  if (
    !session ||
    session.status === "rejected" ||
    session.status === "ended" ||
    session.riskStatus !== "clear"
  ) {
    return { result: "ineligible" as PlaybackQualificationResult };
  }

  const track = await getPublicTrackWithPrimaryAsset({
      db,
      trackId: input.trackId,
    }),
    durationSeconds = track?.durationMs
      ? Math.ceil(track.durationMs / 1000)
      : 0,
    elapsedSeconds =
      (now.getTime() -
        (session.lastHeartbeatAt?.getTime() ?? session.startedAt.getTime())) /
      1000,
    playedSeconds = input.trustedServerRecorded
      ? Math.max(session.playedSeconds, input.playedSeconds)
      : acceptedPlaybackSeconds({
          durationSeconds,
          elapsedSeconds,
          previousPlayedSeconds: session.playedSeconds,
          reportedPlayedSeconds: input.playedSeconds,
        }),
    mutedSeconds = input.isMuted
      ? Math.max(session.mutedSeconds, playedSeconds)
      : session.mutedSeconds;

  if (!track) {
    return { result: "ineligible" as PlaybackQualificationResult };
  }

  await db
    .update(playbackSessions)
    .set({
      endedAt: input.ended ? now : session.endedAt,
      lastHeartbeatAt: now,
      mutedSeconds,
      playedSeconds,
      status: input.ended ? "ended" : "active",
    })
    .where(eq(playbackSessions.id, input.sessionId));

  const [existingForSession] = await db
    .select({ id: qualifiedStreams.id })
    .from(qualifiedStreams)
    .where(eq(qualifiedStreams.playbackSessionId, input.sessionId))
    .limit(1);

  if (existingForSession) {
    return { result: "already_qualified" as PlaybackQualificationResult };
  }

  if (!session.premiumAtStart || !input.listenerUserId) {
    return { result: "ineligible" as PlaybackQualificationResult };
  }

  const snapshotStatus =
      session.entitlementSnapshot &&
      typeof session.entitlementSnapshot === "object" &&
      "status" in session.entitlementSnapshot &&
      typeof session.entitlementSnapshot.status === "string"
        ? session.entitlementSnapshot.status
        : null,
    config = await getActiveRewardConfig(db),
    qualificationThresholdSeconds = minimumPlayedSecondsForQualification({
      durationSeconds,
      thresholdPercent: config.playbackThresholdPercent,
      thresholdSeconds: config.playbackThresholdSeconds,
    });

  if (snapshotStatus && snapshotStatus !== "active") {
    return { result: "ineligible" as PlaybackQualificationResult };
  }

  if (mutedSeconds >= qualificationThresholdSeconds) {
    return { result: "ineligible" as PlaybackQualificationResult };
  }

  if (
    !hasReachedQualifiedPlayback({
      durationSeconds,
      playedSeconds,
      thresholdPercent: config.playbackThresholdPercent,
      thresholdSeconds: config.playbackThresholdSeconds,
    })
  ) {
    return { result: "not_ready" as PlaybackQualificationResult };
  }

  if (
    await listenerHasFinancialInterest({
      db,
      listenerUserId: input.listenerUserId,
      organizationId: track.organizationId,
      ownerUserId: track.ownerUserId,
      trackId: input.trackId,
    })
  ) {
    return { result: "ineligible" as PlaybackQualificationResult };
  }

  const duplicateCutoff = new Date(
      now.getTime() - config.deduplicationWindowHours * 60 * 60 * 1000
    ),
    [recentQualified] = await db
      .select({ id: qualifiedStreams.id })
      .from(qualifiedStreams)
      .where(
        and(
          eq(qualifiedStreams.userId, input.listenerUserId),
          eq(qualifiedStreams.trackId, input.trackId),
          gt(qualifiedStreams.qualifiedAt, duplicateCutoff),
          inArray(qualifiedStreams.status, ["qualified", "held"])
        )
      )
      .limit(1);

  if (recentQualified) {
    return { result: "duplicate" as PlaybackQualificationResult };
  }

  const accountingPeriodId = await getOrCreateAccountingPeriod({
      configurationVersionId: config.id,
      currency: config.currency,
      db,
      now,
    }),
    qualifiedStreamId = crypto.randomUUID(),
    windowKey = qualificationWindowKey({
      deduplicationWindowHours: config.deduplicationWindowHours,
      occurredAt: now,
    });

  await db
    .insert(qualifiedStreams)
    .values({
      accountingPeriodId,
      configurationVersionId: config.id,
      id: qualifiedStreamId,
      ownerUserId: track.ownerUserId,
      playbackSessionId: input.sessionId,
      qualificationWindowKey: windowKey,
      qualifiedAt: now,
      riskStatus: "clear",
      ruleVersion: config.version,
      sourceId: session.sourceId,
      sourceType: session.sourceType,
      status: "qualified",
      trackId: input.trackId,
      userId: input.listenerUserId,
    })
    .onConflictDoNothing();

  const [qualified] = await db
    .select({ id: qualifiedStreams.id })
    .from(qualifiedStreams)
    .where(eq(qualifiedStreams.playbackSessionId, input.sessionId))
    .limit(1);

  if (!qualified) {
    return { result: "duplicate" as PlaybackQualificationResult };
  }

  await db
    .insert(rewardUnits)
    .values({
      accountingPeriodId,
      artistUserId: track.ownerUserId,
      configurationVersionId: config.id,
      currency: config.currency,
      id: crypto.randomUUID(),
      occurredAt: now,
      qualifiedStreamId: qualified.id,
      quantity: 1,
      riskStatus: "clear",
      sourceId: session.sourceId,
      sourceType: session.sourceType,
      status: "eligible",
      trackId: input.trackId,
      unitType: "premium_track_stream",
      userId: input.listenerUserId,
      weightBasisPoints: 10_000,
    })
    .onConflictDoNothing();

  return {
    qualifiedStreamId: qualified.id,
    result: "qualified" as PlaybackQualificationResult,
  };
};

export const recordLiveSessionTrackPlayback = async ({
  db,
  experienceId,
  kind,
  listenerUserIds,
  playedSeconds,
  trackId,
}: {
  db: SoundKitDb;
  experienceId: string;
  kind: "live_battle" | "live_stream" | "listening_party";
  listenerUserIds: string[];
  playedSeconds: number;
  trackId: string;
}) => {
  const results: {
      listenerUserId: string;
      result: PlaybackQualificationResult;
    }[] = [],
    sourceType =
      kind === "live_battle"
        ? "battle"
        : (kind === "live_stream"
          ? "vod"
          : "listening_party");

  for (const listenerUserId of listenerUserIds) {
    const session = await createTrackPlaybackSession({
      db,
      input: {
        entitlementSnapshot: {
          activePlanCode: "soundkit_premium",
          isPremium: true,
          status: "active",
        },
        listenerUserId,
        sourceId: experienceId,
        sourceType,
        trackId,
      },
    });

    if (session) {
      const progress = await recordPlaybackProgress({
        db,
        input: {
          durationSeconds: session.durationSeconds ?? playedSeconds,
          ended: true,
          listenerUserId,
          playedSeconds,
          sessionId: session.id,
          trackId,
          trustedServerRecorded: true,
        },
      });
      results.push({ listenerUserId, result: progress.result });
    }
  }

  return results;
};
