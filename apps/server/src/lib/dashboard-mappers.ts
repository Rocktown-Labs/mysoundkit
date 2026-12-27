/* eslint-disable no-nested-ternary */
/* oxlint-disable complexity, one-var, sort-vars, unicorn/max-nested-calls */
import { createDb } from "@soundkit/db";
import {
  genres,
  playbackSessions,
  projectAssets,
  projectCollaborators,
  projectTracks,
  projects,
  trackAssets,
  trackCollaborators,
  trackLyrics,
  tracks,
  userProfiles,
} from "@soundkit/db/schema/app";
import { user as authUser } from "@soundkit/db/schema/auth";
import { physicalReleases } from "@soundkit/db/schema/commerce";
import type { InferSelectModel } from "drizzle-orm";
import { and, asc, eq, inArray, or, sql } from "drizzle-orm";

import { playConditionSql } from "@/lib/analytics-helpers";
import {
  formatDuration,
  guardedTrackPlaybackUrl,
  publicAssetUrl,
  publicProjectAssetUrl,
} from "@/lib/asset-urls";
import { getDatabaseSchemaCapabilities } from "@/lib/database-schema-capabilities";
import type { SoundKitDatabase } from "@/lib/database-schema-capabilities";
import { canonicalGenreName } from "@/lib/genre-catalog";
import { calculatePhysicalPricing } from "@/lib/physical-pricing";
import { regionSlugFromUser } from "@/lib/public-explore";
import { withRetry } from "@/lib/retry";
import {
  resolveTrackAssetFromRows,
  resolveTrackCoverAssetFromRows,
} from "@/lib/track-asset-resolver";

type ProjectAssetBase = Pick<
  InferSelectModel<typeof projectAssets>,
  | "assetKind"
  | "bucketName"
  | "createdAt"
  | "exportVersion"
  | "id"
  | "metadata"
  | "mimeType"
  | "muxAssetId"
  | "muxPlaybackId"
  | "muxUploadId"
  | "objectKey"
  | "projectId"
  | "sizeBytes"
  | "sourceAssetId"
  | "status"
  | "storageProvider"
  | "updatedAt"
  | "uploaderUserId"
>;
type ProjectAssetVersionFields = Pick<
  InferSelectModel<typeof projectAssets>,
  "isCurrent" | "version"
>;
type ProjectAssetRow = ProjectAssetBase & ProjectAssetVersionFields;

const projectAssetColumns = {
    assetKind: projectAssets.assetKind,
    bucketName: projectAssets.bucketName,
    createdAt: projectAssets.createdAt,
    exportVersion: projectAssets.exportVersion,
    id: projectAssets.id,
    metadata: projectAssets.metadata,
    mimeType: projectAssets.mimeType,
    muxAssetId: projectAssets.muxAssetId,
    muxPlaybackId: projectAssets.muxPlaybackId,
    muxUploadId: projectAssets.muxUploadId,
    objectKey: projectAssets.objectKey,
    projectId: projectAssets.projectId,
    sizeBytes: projectAssets.sizeBytes,
    sourceAssetId: projectAssets.sourceAssetId,
    status: projectAssets.status,
    storageProvider: projectAssets.storageProvider,
    updatedAt: projectAssets.updatedAt,
    uploaderUserId: projectAssets.uploaderUserId,
  },
  normalizeProjectAsset = (
    asset: ProjectAssetBase & Partial<ProjectAssetVersionFields>
  ): ProjectAssetRow => ({
    ...asset,
    isCurrent: asset.isCurrent ?? true,
    version: asset.version ?? 1,
  }),
  loadProjectAssetsForProjects = async ({
    db,
    projectIds,
  }: {
    db: SoundKitDatabase;
    projectIds: string[];
  }): Promise<Map<string, ProjectAssetRow[]>> => {
    if (projectIds.length === 0) {
      return new Map();
    }

    const capabilities = await getDatabaseSchemaCapabilities(db),
      rows = capabilities.projectAssetVersioning
        ? await db
            .select({
              ...projectAssetColumns,
              isCurrent: projectAssets.isCurrent,
              version: projectAssets.version,
            })
            .from(projectAssets)
            .where(inArray(projectAssets.projectId, projectIds))
        : await db
            .select(projectAssetColumns)
            .from(projectAssets)
            .where(inArray(projectAssets.projectId, projectIds)),
      assetsByProjectId = new Map<string, ProjectAssetRow[]>();

    for (const row of rows) {
      const assets = assetsByProjectId.get(row.projectId) ?? [];
      assets.push(normalizeProjectAsset(row));
      assetsByProjectId.set(row.projectId, assets);
    }

    return assetsByProjectId;
  },
  loadProjectAssets = async ({
    db,
    projectId,
  }: {
    db: SoundKitDatabase;
    projectId: string;
  }): Promise<ProjectAssetRow[]> =>
    (await loadProjectAssetsForProjects({ db, projectIds: [projectId] })).get(
      projectId
    ) ?? [],
  mapAssetForDashboard = (
    asset: InferSelectModel<typeof trackAssets> | ProjectAssetRow
  ) => ({
    assetKind: asset.assetKind,
    bucketName: asset.bucketName,
    downloadUrl:
      "trackId" in asset && asset.trackId
        ? `/v1/tracks/${asset.trackId}/assets/${asset.id}/download`
        : "projectId" in asset && asset.projectId
          ? `/v1/projects/${asset.projectId}/assets/${asset.id}/download`
          : null,
    durationMs: "durationMs" in asset ? asset.durationMs : null,
    id: asset.id,
    isCurrent: "isCurrent" in asset ? asset.isCurrent : true,
    metadata: "metadata" in asset ? asset.metadata : null,
    mimeType: asset.mimeType,
    objectKey: asset.objectKey,
    processingVersion:
      "processingVersion" in asset ? asset.processingVersion : null,
    purpose: "purpose" in asset ? asset.purpose : null,
    sizeBytes: asset.sizeBytes,
    sourceAssetId:
      "sourceAssetId" in asset ? (asset.sourceAssetId ?? null) : null,
    status: asset.status,
    storageProvider: asset.storageProvider,
    version: "version" in asset ? asset.version : undefined,
  }),
  fileAvailabilityFromAssets = (
    assets: InferSelectModel<typeof trackAssets>[]
  ) => ({
    adlibs: false,
    alternateMixes: assets.filter(
      (asset) => asset.assetKind === "alternate_mix"
    ).length,
    artworks: assets.filter(
      (asset) =>
        (asset.assetKind === "cover_art" || asset.assetKind === "artwork") &&
        asset.isCurrent &&
        Boolean(asset.objectKey) &&
        (asset.status === "ready" || asset.status === "uploaded")
    ).length,
    booklets: assets.filter((asset) => asset.assetKind === "booklet").length,
    cleanVersions: assets.filter((asset) => asset.assetKind === "clean").length,
    coverArt: assets.some(
      (asset) =>
        (asset.assetKind === "cover_art" || asset.assetKind === "artwork") &&
        asset.isCurrent &&
        Boolean(asset.objectKey) &&
        (asset.status === "ready" || asset.status === "uploaded")
    ),
    instrumental: assets.some((asset) => asset.assetKind === "instrumental"),
    instrumentals: assets.filter((asset) => asset.assetKind === "instrumental")
      .length,
    licenses: assets.filter((asset) => asset.assetKind === "license_pdf")
      .length,
    master: assets.some(
      (asset) =>
        asset.assetKind === "master" || asset.assetKind === "untagged_wav"
    ),
    masters: assets.filter((asset) => asset.assetKind === "master").length,
    midi: assets.filter((asset) => asset.assetKind === "midi").length,
    reference: assets.some((asset) => asset.assetKind === "reference_audio"),
    session: assets.some((asset) => asset.assetKind === "session_file"),
    stems: assets.filter((asset) => asset.assetKind === "stems").length,
    taggedMp3s: assets.filter((asset) => asset.assetKind === "tagged_mp3")
      .length,
    untaggedWavs: assets.filter((asset) => asset.assetKind === "untagged_wav")
      .length,
    vocals: assets.filter(
      (asset) =>
        asset.assetKind === "vocal_stem" || asset.assetKind === "verse_vocal"
    ).length,
  }),
  mediaStatusFromAssets = ({
    assets,
    mediaReady,
  }: {
    assets: InferSelectModel<typeof trackAssets>[];
    mediaReady: boolean;
  }): "failed" | "not_started" | "ready" | "running" => {
    if (mediaReady) {
      return "ready";
    }
    if (assets.some((asset) => asset.status === "failed")) {
      return "failed";
    }
    if (assets.some((asset) => asset.status === "processing")) {
      return "running";
    }
    return "not_started";
  };

const findPublicProjectCoversForTracks = async ({
  db,
  trackIds,
}: {
  db: SoundKitDatabase;
  trackIds: string[];
}): Promise<Map<string, ProjectAssetRow>> => {
  if (trackIds.length === 0) {
    return new Map();
  }

  const capabilities = await getDatabaseSchemaCapabilities(db),
    rows = capabilities.projectAssetVersioning
      ? await withRetry("find public project covers", () =>
          db
            .select({
              asset: {
                ...projectAssetColumns,
                isCurrent: projectAssets.isCurrent,
                version: projectAssets.version,
              },
              trackId: projectTracks.trackId,
            })
            .from(projectTracks)
            .innerJoin(projects, eq(projects.id, projectTracks.projectId))
            .innerJoin(
              projectAssets,
              and(
                eq(projectAssets.projectId, projectTracks.projectId),
                eq(projectAssets.assetKind, "cover_art"),
                eq(projectAssets.isCurrent, true),
                inArray(projectAssets.status, ["uploaded", "ready"])
              )
            )
            .where(
              and(
                inArray(projectTracks.trackId, trackIds),
                eq(projects.isPublic, true)
              )
            )
            .orderBy(sql`${projectAssets.updatedAt} desc`)
        )
      : await withRetry("find public project covers", () =>
          db
            .select({
              asset: projectAssetColumns,
              trackId: projectTracks.trackId,
            })
            .from(projectTracks)
            .innerJoin(projects, eq(projects.id, projectTracks.projectId))
            .innerJoin(
              projectAssets,
              and(
                eq(projectAssets.projectId, projectTracks.projectId),
                eq(projectAssets.assetKind, "cover_art"),
                inArray(projectAssets.status, ["uploaded", "ready"])
              )
            )
            .where(
              and(
                inArray(projectTracks.trackId, trackIds),
                eq(projects.isPublic, true)
              )
            )
            .orderBy(sql`${projectAssets.updatedAt} desc`)
        ),
    covers = new Map<string, ProjectAssetRow>();

  for (const row of rows) {
    if (!covers.has(row.trackId)) {
      covers.set(row.trackId, normalizeProjectAsset(row.asset));
    }
  }

  return covers;
};

export const findPublicProjectCoverForTrack = async ({
  db,
  trackId,
}: {
  db: SoundKitDatabase;
  trackId: string;
}): Promise<ProjectAssetRow | null> =>
  (await findPublicProjectCoversForTracks({ db, trackIds: [trackId] })).get(
    trackId
  ) ?? null;

export const mapTrackSummary = ({
  artistName,
  artistUsername,
  assets,
  collaboratorCount,
  genre,
  plays = 0,
  regionSlug = null,
  row,
}: {
  artistName: string;
  artistUsername: string | null;
  assets: InferSelectModel<typeof trackAssets>[];
  collaboratorCount: number;
  genre: string | null;
  plays?: number;
  regionSlug?: string | null;
  row: InferSelectModel<typeof tracks>;
}) => {
  const coverAsset = resolveTrackCoverAssetFromRows(assets),
    masterAsset = resolveTrackAssetFromRows({
      assets,
      purpose: "master",
      trackId: row.id,
    }),
    primaryAudioAsset = resolveTrackAssetFromRows({
      allowLegacyFallback: true,
      assets,
      purpose: "streaming",
      trackId: row.id,
    }),
    downloadAsset = resolveTrackAssetFromRows({
      allowLegacyFallback: true,
      assets,
      purpose: "consumer_download",
      trackId: row.id,
    }),
    resolvedDurationMs =
      primaryAudioAsset?.durationMs ??
      assets.find(
        (asset) => typeof asset.durationMs === "number" && asset.durationMs > 0
      )?.durationMs,
    previewAsset = assets.find(
      (asset) =>
        asset.assetKind === "variant_audio" &&
        typeof asset.metadata === "object" &&
        asset.metadata !== null &&
        "variant" in asset.metadata &&
        asset.metadata.variant === "preview_30s"
    ),
    currentLineageAssets = assets.filter(
      (asset) =>
        asset.isCurrent &&
        (asset.id === masterAsset?.id ||
          asset.sourceAssetId === masterAsset?.id)
    ),
    assetStatus = currentLineageAssets.some(
      (asset) => asset.status === "processing"
    )
      ? "processing"
      : (primaryAudioAsset?.status ?? null);

  return {
    artistName,
    artistUsername,
    assetStatus,
    bpm: row.bpm,
    catalogItemType: row.catalogItemType,
    collaboratorCount,
    coverArtUrl: publicAssetUrl(coverAsset ?? undefined),
    downloadUrl: downloadAsset
      ? `/v1/tracks/${row.id}/assets/${downloadAsset.id}/download`
      : null,
    downloadsAllowed: row.downloadsAllowed,
    downloadsRequireFirstPlay: row.downloadsRequireFirstPlay,
    downloadsRequirePurchase: row.downloadsRequirePurchase,
    duration: formatDuration(resolvedDurationMs),
    durationMs:
      typeof resolvedDurationMs === "number" && resolvedDurationMs > 0
        ? resolvedDurationMs
        : null,
    exclusiveUntil: row.exclusiveUntil?.toISOString() ?? null,
    fileAvailability: fileAvailabilityFromAssets(assets),
    genre: genre ? canonicalGenreName(genre) : "Uncategorized",
    id: row.id,
    isForSale: row.isForSale,
    isPublic: row.isPublic,
    isrc: row.isrc,
    listeningAccess: row.listeningAccess,
    lyricsStatus: row.lyricsStatus,
    masterDownloadUrl: masterAsset
      ? `/v1/tracks/${row.id}/assets/${masterAsset.id}/download`
      : null,
    mediaReady: Boolean(primaryAudioAsset),
    mediaStatus: mediaStatusFromAssets({
      assets: currentLineageAssets,
      mediaReady: Boolean(primaryAudioAsset),
    }),
    musicalKey: row.musicalKey,
    organizationId: row.organizationId,
    playbackUrl:
      row.isForSale &&
      row.listeningAccess === "premium_or_purchased" &&
      (!row.exclusiveUntil || row.exclusiveUntil > new Date())
        ? null
        : primaryAudioAsset
          ? guardedTrackPlaybackUrl(row.id)
          : null,
    plays: plays ?? 0,
    previewUrl: publicAssetUrl(previewAsset),
    price: row.price ? Number(row.price) : null,
    priceCents: row.priceCents,
    productionStatus: row.productionStatus,
    purchaseMode: row.purchaseMode,
    regionSlug,
    releaseAt:
      row.releaseAt instanceof Date
        ? row.releaseAt.toISOString()
        : typeof row.releaseAt === "string"
          ? row.releaseAt
          : null,
    releaseStrategy: row.releaseStrategy,
    samplesCleared: row.samplesCleared,
    slug: row.slug,
    streamingLinks: row.streamingLinks,
    title: row.title,
    updatedAt:
      row.updatedAt instanceof Date
        ? row.updatedAt.toISOString()
        : typeof row.updatedAt === "string"
          ? row.updatedAt
          : new Date().toISOString(),
  };
};

export interface TrackSummaryInput {
  playCountOverride?: number;
  row: InferSelectModel<typeof tracks>;
}

export const buildTrackSummaries = async (
  inputs: readonly TrackSummaryInput[]
) => {
  if (inputs.length === 0) {
    return [];
  }

  const db = createDb(),
    trackRows = inputs.map((input) => input.row),
    trackIds = [...new Set(trackRows.map((row) => row.id))],
    ownerIds = [...new Set(trackRows.map((row) => row.ownerUserId))],
    genreIds = [
      ...new Set(
        trackRows
          .map((row) => row.genreId)
          .filter((genreId): genreId is string => Boolean(genreId))
      ),
    ],
    playCountTrackIds = [
      ...new Set(
        inputs
          .filter((input) => input.playCountOverride === undefined)
          .map((input) => input.row.id)
      ),
    ],
    [
      profileRows,
      genreRows,
      assetRows,
      collaboratorRows,
      playCountRows,
      covers,
    ] = await Promise.all([
      db
        .select({
          displayName: userProfiles.displayName,
          ownerUserId: authUser.id,
          state: userProfiles.state,
          userName: authUser.name,
          username: userProfiles.username,
        })
        .from(authUser)
        .leftJoin(userProfiles, eq(userProfiles.userId, authUser.id))
        .where(inArray(authUser.id, ownerIds)),
      genreIds.length > 0
        ? db
            .select({ id: genres.id, name: genres.name })
            .from(genres)
            .where(inArray(genres.id, genreIds))
        : Promise.resolve([]),
      db
        .select()
        .from(trackAssets)
        .where(inArray(trackAssets.trackId, trackIds)),
      db
        .select({
          id: trackCollaborators.id,
          trackId: trackCollaborators.trackId,
        })
        .from(trackCollaborators)
        .where(inArray(trackCollaborators.trackId, trackIds)),
      playCountTrackIds.length > 0
        ? db
            .select({
              count: sql<number>`count(*)::int`,
              trackId: playbackSessions.trackId,
            })
            .from(playbackSessions)
            .where(
              and(
                inArray(playbackSessions.trackId, playCountTrackIds),
                playConditionSql
              )
            )
            .groupBy(playbackSessions.trackId)
        : Promise.resolve([]),
      findPublicProjectCoversForTracks({ db, trackIds }),
    ]),
    profileByOwnerId = new Map(
      profileRows.map((profile) => [profile.ownerUserId, profile])
    ),
    genreById = new Map(genreRows.map((genre) => [genre.id, genre.name])),
    assetsByTrackId = new Map<string, InferSelectModel<typeof trackAssets>[]>(),
    collaboratorCountByTrackId = new Map<string, number>(),
    playCountByTrackId = new Map(
      playCountRows.map((playCount) => [playCount.trackId, playCount.count])
    );

  for (const asset of assetRows) {
    const assets = assetsByTrackId.get(asset.trackId) ?? [];
    assets.push(asset);
    assetsByTrackId.set(asset.trackId, assets);
  }

  for (const collaborator of collaboratorRows) {
    collaboratorCountByTrackId.set(
      collaborator.trackId,
      (collaboratorCountByTrackId.get(collaborator.trackId) ?? 0) + 1
    );
  }

  return inputs.map(({ playCountOverride, row }) => {
    const profile = profileByOwnerId.get(row.ownerUserId),
      genreName = row.genreId ? genreById.get(row.genreId) : null,
      actualPlays =
        playCountOverride === undefined
          ? (playCountByTrackId.get(row.id) ?? 0)
          : playCountOverride,
      summary = mapTrackSummary({
        artistName:
          profile?.displayName ?? profile?.userName ?? "SoundKit Artist",
        artistUsername: profile?.username ?? null,
        assets: assetsByTrackId.get(row.id) ?? [],
        collaboratorCount: collaboratorCountByTrackId.get(row.id) ?? 0,
        genre: genreName ? canonicalGenreName(genreName) : null,
        plays: actualPlays,
        regionSlug: regionSlugFromUser(profile?.state) ?? null,
        row,
      }),
      publicProjectCover = covers.get(row.id);

    return publicProjectCover
      ? { ...summary, coverArtUrl: publicAssetUrl(publicProjectCover) }
      : summary;
  });
};

export const buildTrackSummary = async (
  row: InferSelectModel<typeof tracks>,
  playCountOverride?: number
) => {
  const [summary] = await buildTrackSummaries([{ playCountOverride, row }]);
  if (!summary) {
    throw new Error(`Track summary was not built for ${row.id}.`);
  }

  return summary;
};

export const buildTrackDetail = async (
  row: InferSelectModel<typeof tracks>
) => {
  const db = createDb(),
    [summary, assetRows, collaboratorRows, lyricsRows] = await Promise.all([
      buildTrackSummary(row),
      db.select().from(trackAssets).where(eq(trackAssets.trackId, row.id)),
      db
        .select({
          avatarUrl: userProfiles.avatarUrl,
          canDelete: trackCollaborators.canDelete,
          canEdit: trackCollaborators.canEdit,
          canUpload: trackCollaborators.canUpload,
          email: trackCollaborators.inviteEmail,
          id: trackCollaborators.id,
          name: userProfiles.displayName,
          role: trackCollaborators.collaboratorRole,
          splitBps: trackCollaborators.creditSplitBps,
          status: trackCollaborators.invitationStatus,
          userId: trackCollaborators.collaboratorUserId,
        })
        .from(trackCollaborators)
        .leftJoin(
          userProfiles,
          eq(userProfiles.userId, trackCollaborators.collaboratorUserId)
        )
        .where(eq(trackCollaborators.trackId, row.id)),
      db
        .select({
          approvedAt: trackLyrics.approvedAt,
          id: trackLyrics.id,
          language: trackLyrics.language,
          sourceType: trackLyrics.sourceType,
          status: trackLyrics.status,
          text: trackLyrics.text,
          timedLines: trackLyrics.timedLines,
        })
        .from(trackLyrics)
        .where(eq(trackLyrics.trackId, row.id))
        .orderBy(
          sql`${trackLyrics.approvedAt} desc nulls last`,
          sql`${trackLyrics.createdAt} desc`
        )
        .limit(1),
    ]),
    ownerMaster = resolveTrackAssetFromRows({
      assets: assetRows,
      purpose: "master",
      trackId: row.id,
    }),
    currentAssets = assetRows.filter((asset) => asset.isCurrent);

  return {
    ...summary,
    assets: currentAssets.map(mapAssetForDashboard),
    collaborators: collaboratorRows,
    createdAt: row.createdAt.toISOString(),
    description: row.description,
    instrumentalReady: currentAssets.some(
      (asset) => asset.assetKind === "instrumental" && asset.status === "ready"
    ),
    lyrics: lyricsRows[0]?.text ?? null,
    lyricsRevision: lyricsRows[0]
      ? {
          approvedAt: lyricsRows[0].approvedAt?.toISOString() ?? null,
          id: lyricsRows[0].id,
          language: lyricsRows[0].language,
          sourceType: lyricsRows[0].sourceType,
          status: lyricsRows[0].status,
          timedLines: lyricsRows[0].timedLines ?? null,
        }
      : null,
    playbackUrl:
      summary.playbackUrl ??
      (ownerMaster ? guardedTrackPlaybackUrl(row.id) : null),
    stemReady: currentAssets.some(
      (asset) => asset.assetKind === "vocal_stem" && asset.status === "ready"
    ),
  };
};

export const buildProjectSummaries = async (
  rows: readonly InferSelectModel<typeof projects>[]
) => {
  if (rows.length === 0) {
    return [];
  }

  const db = createDb(),
    projectIds = [...new Set(rows.map((row) => row.id))],
    ownerIds = [...new Set(rows.map((row) => row.ownerUserId))],
    genreIds = [
      ...new Set(
        rows
          .map((row) => row.genreId)
          .filter((genreId): genreId is string => Boolean(genreId))
      ),
    ],
    [
      trackRows,
      assetsByProjectId,
      collaboratorRows,
      profileRows,
      projectGenreRows,
    ] = await Promise.all([
      db
        .select({
          genreName: genres.name,
          id: projectTracks.trackId,
          projectId: projectTracks.projectId,
        })
        .from(projectTracks)
        .leftJoin(tracks, eq(tracks.id, projectTracks.trackId))
        .leftJoin(genres, eq(genres.id, tracks.genreId))
        .where(inArray(projectTracks.projectId, projectIds)),
      loadProjectAssetsForProjects({ db, projectIds }),
      db
        .select({
          id: projectCollaborators.id,
          projectId: projectCollaborators.projectId,
        })
        .from(projectCollaborators)
        .where(inArray(projectCollaborators.projectId, projectIds)),
      db
        .select({
          displayName: userProfiles.displayName,
          ownerUserId: authUser.id,
          state: userProfiles.state,
          userName: authUser.name,
          username: userProfiles.username,
        })
        .from(authUser)
        .leftJoin(userProfiles, eq(userProfiles.userId, authUser.id))
        .where(inArray(authUser.id, ownerIds)),
      genreIds.length > 0
        ? db
            .select({ id: genres.id, name: genres.name })
            .from(genres)
            .where(inArray(genres.id, genreIds))
        : Promise.resolve([]),
    ]),
    trackIds = [...new Set(trackRows.map((track) => track.id))],
    durationAssetRows =
      trackIds.length > 0
        ? await db
            .select({
              assetKind: trackAssets.assetKind,
              durationMs: trackAssets.durationMs,
              trackId: trackAssets.trackId,
            })
            .from(trackAssets)
            .where(inArray(trackAssets.trackId, trackIds))
        : [],
    durationByTrackId = new Map<string, number>(),
    tracksByProjectId = new Map<
      string,
      { genreName: string | null; id: string }[]
    >(),
    collaboratorCountByProjectId = new Map<string, number>(),
    profileByOwnerId = new Map(
      profileRows.map((profile) => [profile.ownerUserId, profile])
    ),
    genreById = new Map(
      projectGenreRows.map((genre) => [genre.id, genre.name])
    );

  for (const asset of durationAssetRows) {
    if (!(asset.trackId && asset.durationMs)) {
      continue;
    }

    const shouldUseAsset =
      !durationByTrackId.has(asset.trackId) || asset.assetKind === "master";

    if (shouldUseAsset) {
      durationByTrackId.set(asset.trackId, asset.durationMs);
    }
  }

  for (const track of trackRows) {
    const projectTracksForProject =
      tracksByProjectId.get(track.projectId) ?? [];
    projectTracksForProject.push({ genreName: track.genreName, id: track.id });
    tracksByProjectId.set(track.projectId, projectTracksForProject);
  }

  for (const collaborator of collaboratorRows) {
    collaboratorCountByProjectId.set(
      collaborator.projectId,
      (collaboratorCountByProjectId.get(collaborator.projectId) ?? 0) + 1
    );
  }

  return rows.map((row) => {
    const projectTrackRows = tracksByProjectId.get(row.id) ?? [],
      primaryGenre =
        projectTrackRows.find((track) => track.genreName)?.genreName ??
        (row.genreId ? genreById.get(row.genreId) : null),
      ownerProfile = profileByOwnerId.get(row.ownerUserId),
      durationMs = [
        ...new Set(projectTrackRows.map((track) => track.id)),
      ].reduce(
        (total, trackId) => total + (durationByTrackId.get(trackId) ?? 0),
        0
      ),
      coverAsset = assetsByProjectId
        .get(row.id)
        ?.find((asset) => asset.assetKind === "cover_art"),
      progress =
        row.status === "released" ? 100 : row.status === "scheduled" ? 75 : 25;

    return {
      artistName:
        ownerProfile?.displayName ??
        ownerProfile?.userName ??
        ownerProfile?.username ??
        "SoundKit Artist",
      artistUsername: ownerProfile?.username ?? null,
      collaboratorCount: collaboratorCountByProjectId.get(row.id) ?? 0,
      coverArtUrl: publicProjectAssetUrl(coverAsset),
      description: row.description,
      duration: durationMs > 0 ? formatDuration(durationMs) : "0:00",
      durationMs,
      exclusiveUntil: row.exclusiveUntil?.toISOString() ?? null,
      exportVersion: row.exportVersion,
      genre: primaryGenre ? canonicalGenreName(primaryGenre) : null,
      id: row.id,
      isForSale: row.isForSale,
      isPublic: row.isPublic,
      listeningAccess: row.listeningAccess,
      priceCents: row.priceCents,
      progress,
      projectType: row.projectType,
      regionSlug: regionSlugFromUser(ownerProfile?.state) ?? null,
      releaseDate:
        row.releaseDate instanceof Date
          ? row.releaseDate.toISOString()
          : typeof row.releaseDate === "string"
            ? row.releaseDate
            : null,
      slug: row.slug,
      status: row.status,
      streamingLinks: row.streamingLinks,
      title: row.title,
      trackCount: projectTrackRows.length,
      updatedAt:
        row.updatedAt instanceof Date
          ? row.updatedAt.toISOString()
          : typeof row.updatedAt === "string"
            ? row.updatedAt
            : new Date().toISOString(),
    };
  });
};

export const buildProjectSummary = async (
  row: InferSelectModel<typeof projects>
) => {
  const [summary] = await buildProjectSummaries([row]);
  if (!summary) {
    throw new Error(`Project summary was not built for ${row.id}.`);
  }

  return summary;
};

export const buildProjectDetail = async (
  row: InferSelectModel<typeof projects>
) => {
  const db = createDb(),
    [summary, assetRows, collaboratorRows, trackRows, physicalRows] =
      await Promise.all([
        buildProjectSummary(row),
        loadProjectAssets({ db, projectId: row.id }),
        db
          .select({
            avatarUrl: userProfiles.avatarUrl,
            canDelete: projectCollaborators.canDelete,
            canEdit: projectCollaborators.canEdit,
            canUpload: projectCollaborators.canUpload,
            email: projectCollaborators.inviteEmail,
            id: projectCollaborators.id,
            name: userProfiles.displayName,
            role: projectCollaborators.collaboratorRole,
            status: projectCollaborators.invitationStatus,
          })
          .from(projectCollaborators)
          .leftJoin(
            userProfiles,
            eq(userProfiles.userId, projectCollaborators.collaboratorUserId)
          )
          .where(eq(projectCollaborators.projectId, row.id)),
        db
          .select({ row: tracks })
          .from(projectTracks)
          .innerJoin(tracks, eq(tracks.id, projectTracks.trackId))
          .where(eq(projectTracks.projectId, row.id))
          .orderBy(asc(projectTracks.position)),
        db
          .select()
          .from(physicalReleases)
          .where(eq(physicalReleases.projectId, row.id)),
      ]),
    trackSummaries = (
      await buildTrackSummaries(trackRows.map(({ row }) => ({ row })))
    ).map((trackSummary) => ({
      ...trackSummary,
      coverArtUrl: summary.coverArtUrl ?? trackSummary.coverArtUrl,
    }));

  return {
    ...summary,
    assets: assetRows
      .filter(
        (asset) =>
          !row.isPublic ||
          !["attachment", "beat", "concept", "release_export"].includes(
            asset.assetKind
          )
      )
      .map(mapAssetForDashboard),
    collaborators: row.isPublic ? [] : collaboratorRows,
    physicalReleases: physicalRows.map((r) => {
      let artistPayoutCents = 0,
        manufacturingCostCents = r.manufacturingBaseCents,
        platformFeeCents = 0;
      try {
        const pricing = calculatePhysicalPricing({
          mediaFormat: r.mediaFormat,
          retailPriceCents: r.retailPriceCents,
        });
        artistPayoutCents = pricing.artistPayoutCents;
        manufacturingCostCents = pricing.unitManufacturingBaseCents;
        platformFeeCents = pricing.platformCutCents;
      } catch {
        const fee = Math.round(
          (r.retailPriceCents * r.platformFeeBps) / 10_000
        );
        platformFeeCents = fee;
        artistPayoutCents = Math.max(
          0,
          r.retailPriceCents - (r.manufacturingBaseCents + fee)
        );
      }
      return {
        artistPayoutCents,
        description: r.description,
        id: r.id,
        includesDigitalDownload: r.includesDigitalDownload,
        kunakiProductId: r.kunakiProductId,
        manufacturingCostCents,
        mediaFormat: r.mediaFormat,
        ownerUserId: r.ownerUserId,
        platformFeeCents,
        projectId: r.projectId,
        retailPriceCents: r.retailPriceCents,
        status: r.status,
        title: r.title,
      };
    }),
    tracks: trackSummaries,
  };
};

export const ownedTrackWhere = ({
  organizationId,
  trackId,
  userId,
}: {
  organizationId: string | null;
  trackId: string;
  userId: string;
}) =>
  organizationId
    ? and(eq(tracks.id, trackId), eq(tracks.organizationId, organizationId))
    : and(eq(tracks.id, trackId), eq(tracks.ownerUserId, userId));

export const ownedProjectWhere = ({
  organizationId,
  projectId,
  userId,
}: {
  organizationId: string | null;
  projectId: string;
  userId: string;
}) =>
  organizationId
    ? and(
        eq(projects.id, projectId),
        or(
          eq(projects.ownerUserId, userId),
          eq(projects.organizationId, organizationId)
        )
      )
    : and(eq(projects.id, projectId), eq(projects.ownerUserId, userId));
