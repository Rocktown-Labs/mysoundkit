/* eslint-disable one-var, sort-vars */
/**
 * Shared release-shape rules for native creation screens and the API so both
 * sides enforce the same EP limits with the same numbers and copy.
 */
export const EP_LIMITS = {
  maxRuntimeMs: 35 * 60 * 1000,
  maxTracks: 7,
  minTracks: 2,
} as const;

export const PROJECT_MIN_TRACK_COUNT = {
  album: 2,
  ep: EP_LIMITS.minTracks,
  mixtape: 2,
  single: 1,
} as const;

export type EpLimitIssueCode =
  | "too_few_tracks"
  | "too_many_tracks"
  | "unknown_duration"
  | "runtime_too_long";

export interface EpLimitIssue {
  readonly code: EpLimitIssueCode;
  readonly message: string;
}

/** Formats milliseconds as M:SS (or H:MM:SS for long releases). */
export const formatRuntimeMs = (durationMs: number): string => {
  const safeMs = Number.isFinite(durationMs) ? Math.max(0, durationMs) : 0,
    totalSeconds = Math.round(safeMs / 1000),
    hours = Math.floor(totalSeconds / 3600),
    minutes = Math.floor((totalSeconds % 3600) / 60),
    seconds = totalSeconds % 60,
    paddedSeconds = String(seconds).padStart(2, "0");

  if (hours > 0) {
    return `${hours}:${String(minutes).padStart(2, "0")}:${paddedSeconds}`;
  }

  return `${minutes}:${paddedSeconds}`;
};

/**
 * Returns the first EP limit issue for a tracklist, or null when the EP is
 * valid. Pass one entry per track; unknown durations must be `null`/`undefined`
 * so the runtime check blocks instead of guessing. Albums, mixtapes, and
 * singles are not limited.
 */
export const getEpLimitIssue = ({
  durationsMs,
  projectType,
}: {
  readonly durationsMs: readonly (null | number | undefined)[];
  readonly projectType: string;
}): EpLimitIssue | null => {
  if (projectType !== "ep") {
    return null;
  }

  const trackCount = durationsMs.length;

  if (trackCount < EP_LIMITS.minTracks) {
    return {
      code: "too_few_tracks",
      message:
        "An EP needs at least 2 tracks. Add another track or choose Mixtape or Album.",
    };
  }

  if (trackCount > EP_LIMITS.maxTracks) {
    return {
      code: "too_many_tracks",
      message:
        "An EP can have at most 7 tracks. Choose Mixtape or Album for a longer tracklist.",
    };
  }

  const hasUnknownDuration = durationsMs.some(
    (durationMs) =>
      typeof durationMs !== "number" ||
      !Number.isFinite(durationMs) ||
      durationMs <= 0
  );

  if (hasUnknownDuration) {
    return {
      code: "unknown_duration",
      message:
        "Some tracks don't have a known duration yet, so we can't check the EP time limit. Wait for track durations to load or choose Mixtape or Album.",
    };
  }

  const totalRuntimeMs = durationsMs.reduce<number>(
    (total, durationMs) => total + (durationMs ?? 0),
    0
  );

  if (totalRuntimeMs > EP_LIMITS.maxRuntimeMs) {
    return {
      code: "runtime_too_long",
      message: `An EP can be at most 35 minutes long. This tracklist is ${formatRuntimeMs(totalRuntimeMs)}. Choose Mixtape or Album for a longer release.`,
    };
  }

  return null;
};
