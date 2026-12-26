/* eslint-disable one-var, sort-vars, unicorn/max-nested-calls */
import type { createDb } from "@soundkit/db";
import { projectTracks, trackAssets, tracks } from "@soundkit/db/schema/app";
import { getEpLimitIssue } from "@soundkit/env/release-rules";
import { and, asc, eq, inArray, isNull } from "drizzle-orm";

export type ProjectLimitsDatabase = ReturnType<typeof createDb>;

export interface ProjectTrackDurationRow {
  readonly assetKind: null | string;
  readonly durationMs: null | number;
  readonly isCurrent: boolean | null;
  readonly purpose: null | string;
  readonly trackId: null | string;
}

const resolveDurationByTrack = (
  rows: readonly ProjectTrackDurationRow[],
  trackIds: readonly string[]
): (null | number)[] => {
  const durationByTrack = new Map<string, number>(),
    priorityByTrack = new Map<string, number>();

  for (const row of rows) {
    if (
      !row.trackId ||
      typeof row.durationMs !== "number" ||
      !Number.isFinite(row.durationMs) ||
      row.durationMs <= 0
    ) {
      continue;
    }
    let priority = 0;

    if (row.purpose === "master" || row.assetKind === "master") {
      priority = 2;
    } else if (row.isCurrent) {
      priority = 1;
    }
    if (priority >= (priorityByTrack.get(row.trackId) ?? -1)) {
      priorityByTrack.set(row.trackId, priority);
      durationByTrack.set(row.trackId, row.durationMs);
    }
  }

  return trackIds.map((trackId) => durationByTrack.get(trackId) ?? null);
};

/** Returns the duration of each track in a project, in tracklist order. */
export const getProjectTrackDurationsMs = async (
  db: ProjectLimitsDatabase,
  projectId: string
): Promise<(null | number)[]> => {
  const trackRows = await db
      .select({ trackId: projectTracks.trackId })
      .from(projectTracks)
      .where(eq(projectTracks.projectId, projectId))
      .orderBy(asc(projectTracks.position)),
    trackIds = trackRows
      .map((row) => row.trackId)
      .filter((trackId): trackId is string => Boolean(trackId));

  if (trackIds.length === 0) {
    return [];
  }

  const durationRows = await db
    .select({
      assetKind: trackAssets.assetKind,
      durationMs: trackAssets.durationMs,
      isCurrent: trackAssets.isCurrent,
      purpose: trackAssets.purpose,
      trackId: trackAssets.trackId,
    })
    .from(trackAssets)
    .where(inArray(trackAssets.trackId, trackIds));

  return resolveDurationByTrack(durationRows, trackIds);
};

/**
 * Returns durations and sample-clearance flags for pre-existing tracks.
 * Missing durations stay `null` so the EP runtime check blocks instead of
 * guessing.
 */
export const getTrackDurationsMs = async (
  db: ProjectLimitsDatabase,
  trackIds: readonly string[]
): Promise<{
  durationsMs: (null | number)[];
  rows: { id: string; samplesCleared: boolean }[];
}> => {
  if (trackIds.length === 0) {
    return { durationsMs: [], rows: [] };
  }

  const [trackRows, durationRows] = await Promise.all([
    db
      .select({ id: tracks.id, samplesCleared: tracks.samplesCleared })
      .from(tracks)
      .where(and(inArray(tracks.id, trackIds), isNull(tracks.deletedAt))),
    db
      .select({
        assetKind: trackAssets.assetKind,
        durationMs: trackAssets.durationMs,
        isCurrent: trackAssets.isCurrent,
        purpose: trackAssets.purpose,
        trackId: trackAssets.trackId,
      })
      .from(trackAssets)
      .where(inArray(trackAssets.trackId, trackIds)),
  ]);

  return {
    durationsMs: resolveDurationByTrack(durationRows, trackIds),
    rows: trackRows,
  };
};

/** Number of tracks already in a project whose samples are not cleared. */
export const countProjectTracksWithUnclearSamples = async (
  db: ProjectLimitsDatabase,
  projectId: string
): Promise<number> => {
  const rows = await db
    .select({ samplesCleared: tracks.samplesCleared })
    .from(projectTracks)
    .innerJoin(tracks, eq(tracks.id, projectTracks.trackId))
    .where(eq(projectTracks.projectId, projectId));

  return rows.filter((row) => !row.samplesCleared).length;
};

export const getProjectEpLimitMessage = ({
  durationsMs,
  projectType,
}: {
  durationsMs: readonly (null | number | undefined)[];
  projectType: string;
}): null | string => {
  const issue = getEpLimitIssue({ durationsMs, projectType });

  return issue?.message ?? null;
};

export const SAMPLES_NOT_CLEARED_PROJECT_MESSAGE =
  "This project can't be sold until you confirm every sample in its tracks is cleared.";
