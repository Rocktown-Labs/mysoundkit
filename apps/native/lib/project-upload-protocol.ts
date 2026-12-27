/* oxlint-disable one-var, sort-vars */
/**
 * Wire protocol helpers for the native New Project flow. Kept free of React
 * Native imports so payload shapes can be unit tested in Node against the
 * web `new-project-form.tsx` behavior.
 */
import type {
  TrackCreditInput,
  TrackListeningAccess,
  TrackReleasePlan,
} from "./track-upload-protocol";
import {
  buildCollaboratorPayload,
  normalizeExclusiveUntil,
} from "./track-upload-protocol";

export { normalizeStreamingLinks } from "./track-upload-protocol";

export type ProjectTypeLabel = "Album" | "EP" | "Mixtape";
export type ProjectTypeValue = "album" | "ep" | "mixtape";

export const PROJECT_TYPE_OPTIONS: readonly {
  readonly label: ProjectTypeLabel;
  readonly value: ProjectTypeValue;
}[] = [
  { label: "Album", value: "album" },
  { label: "EP", value: "ep" },
  { label: "Mixtape", value: "mixtape" },
];

export const DEFAULT_PROJECT_TYPE: ProjectTypeValue = "album";

export const projectTypeLabel = (value: ProjectTypeValue): ProjectTypeLabel =>
  PROJECT_TYPE_OPTIONS.find((option) => option.value === value)?.label ??
  "Album";

export type ProjectVisibility = "listed" | "unlisted";
export type ProjectReleaseMode = "now" | "scheduled";

export const DEFAULT_PROJECT_PRICE_CENTS = 999;
export const MIN_PROJECT_PRICE_CENTS = 99;
export const MAX_PROJECT_PRICE_CENTS = 99_999;

export interface PhysicalFormatRules {
  readonly defaultCents: number;
  readonly mfgBaseCents: number;
  readonly maxCents: number;
  readonly minCents: number;
  readonly platformFeeRate: number;
}

export const PHYSICAL_CD_RULES: PhysicalFormatRules = {
  defaultCents: 1500,
  maxCents: 2500,
  mfgBaseCents: 175,
  minCents: 1000,
  platformFeeRate: 0.12,
};

export const PHYSICAL_VINYL_RULES: PhysicalFormatRules = {
  defaultCents: 5500,
  maxCents: 6500,
  mfgBaseCents: 3600,
  minCents: 4800,
  platformFeeRate: 0.12,
};

export type PhysicalMediaFormat = "cd" | "vinyl_12";

export const physicalFormatRules = (
  format: PhysicalMediaFormat
): PhysicalFormatRules =>
  format === "cd" ? PHYSICAL_CD_RULES : PHYSICAL_VINYL_RULES;

/** Mirrors web: retail minus manufacturing base and the 12% platform fee. */
export const calculatePhysicalArtistEarningsCents = ({
  format,
  retailCents,
}: {
  format: PhysicalMediaFormat;
  retailCents: number;
}): number => {
  const rules = physicalFormatRules(format),
    safeRetail = Number.isFinite(retailCents)
      ? Math.round(retailCents)
      : rules.defaultCents,
    platformCut = Math.round(safeRetail * rules.platformFeeRate);

  return Math.max(0, safeRetail - (rules.mfgBaseCents + platformCut));
};

export const clampPhysicalPriceCents = ({
  cents,
  format,
}: {
  cents: number;
  format: PhysicalMediaFormat;
}): number => {
  const rules = physicalFormatRules(format),
    safe = Number.isFinite(cents) ? Math.round(cents) : rules.defaultCents;

  return Math.min(rules.maxCents, Math.max(rules.minCents, safe));
};

export interface ProjectReleaseState {
  readonly isListed: boolean;
  readonly releaseDate?: string;
  readonly status: "draft" | "released" | "scheduled";
}

/** Mirrors web `projectReleaseState`: unlisted stays draft, listed schedules. */
export const resolveProjectReleaseState = ({
  releaseDate,
  releaseMode,
  visibility,
}: {
  releaseDate?: Date | null;
  releaseMode: ProjectReleaseMode;
  visibility: ProjectVisibility;
}): ProjectReleaseState => {
  if (visibility !== "listed") {
    return { isListed: false, status: "draft" };
  }

  if (releaseMode === "scheduled" && releaseDate) {
    return {
      isListed: true,
      releaseDate: releaseDate.toISOString(),
      status: "scheduled",
    };
  }

  return { isListed: true, status: "released" };
};

/** Mirrors web's per-track settlement for tracks uploaded inside a project. */
export const buildProjectTrackReleasePlan = (
  release: ProjectReleaseState
): TrackReleasePlan => {
  let releaseStrategy: TrackReleasePlan["releaseStrategy"] = "private";

  if (release.status === "scheduled") {
    releaseStrategy = "scheduled";
  } else if (release.isListed) {
    releaseStrategy = "publish_when_ready";
  }

  return {
    isPublic: release.isListed,
    productionStatus: "complete",
    ...(release.releaseDate ? { releaseAt: release.releaseDate } : {}),
    releaseStrategy,
  };
};

export interface ProjectPhysicalReleaseInput {
  readonly includesDigitalDownload: true;
  readonly mediaFormat: PhysicalMediaFormat;
  readonly retailPriceCents: number;
  readonly status: "published";
}

export const buildPhysicalReleases = ({
  cdEnabled,
  cdPriceCents,
  vinylEnabled,
  vinylPriceCents,
}: {
  cdEnabled: boolean;
  cdPriceCents: number;
  vinylEnabled: boolean;
  vinylPriceCents: number;
}): ProjectPhysicalReleaseInput[] => [
  ...(cdEnabled
    ? [
        {
          includesDigitalDownload: true as const,
          mediaFormat: "cd" as const,
          retailPriceCents: clampPhysicalPriceCents({
            cents: cdPriceCents,
            format: "cd",
          }),
          status: "published" as const,
        },
      ]
    : []),
  ...(vinylEnabled
    ? [
        {
          includesDigitalDownload: true as const,
          mediaFormat: "vinyl_12" as const,
          retailPriceCents: clampPhysicalPriceCents({
            cents: vinylPriceCents,
            format: "vinyl_12",
          }),
          status: "published" as const,
        },
      ]
    : []),
];

export interface ProjectNewTrackInput {
  readonly durationMs?: null | number;
  readonly fileUri?: string;
  readonly genre: string;
  readonly isrc?: null | string;
  readonly samplesCleared?: boolean;
  readonly title: string;
}

export interface CreateProjectPayload {
  assetIds: string[];
  collaboratorNames: string[];
  collaborators: ReturnType<typeof buildCollaboratorPayload>;
  description?: string;
  exclusiveUntil?: string;
  genre?: string;
  isForSale: boolean;
  isPublic: boolean;
  listeningAccess: TrackListeningAccess;
  newTracks: {
    downloadsAllowed: true;
    downloadsRequireFirstPlay: true;
    downloadsRequirePurchase: false;
    durationMs?: number;
    genre: string;
    isrc?: string;
    samplesCleared: boolean;
    streamingLinks: Record<string, never>;
    title: string;
  }[];
  physicalReleases: ProjectPhysicalReleaseInput[];
  priceCents?: number;
  projectType: ProjectTypeValue;
  releaseDate?: string;
  status: "draft" | "released" | "scheduled";
  streamingLinks: Record<string, never>;
  title: string;
  trackIds: string[];
}

const trimmedOrUndefined = (value?: null | string) => {
  const trimmed = value?.trim();

  return trimmed || undefined;
};

/**
 * Body for `POST /v1/projects/`. Always creates the project privately first;
 * media is uploaded and the project is settled with a follow-up PATCH.
 */
export const buildCreateProjectBody = ({
  collaborators = [],
  coverObjectKey,
  description,
  exclusiveUntil,
  genre,
  isForSale,
  listeningAccess = "public",
  newTracks,
  physicalReleases = [],
  priceCents = DEFAULT_PROJECT_PRICE_CENTS,
  projectType,
  release,
  title,
  trackIds,
}: {
  collaborators?: readonly TrackCreditInput[];
  coverObjectKey?: null | string;
  description?: null | string;
  exclusiveUntil?: Date | null | string;
  genre?: null | string;
  isForSale: boolean;
  listeningAccess?: TrackListeningAccess;
  newTracks: readonly ProjectNewTrackInput[];
  physicalReleases?: readonly ProjectPhysicalReleaseInput[];
  priceCents?: number;
  projectType: ProjectTypeValue;
  release: ProjectReleaseState;
  title: string;
  trackIds: readonly string[];
}): CreateProjectPayload => {
  const cleanCover = trimmedOrUndefined(coverObjectKey),
    cleanDescription = trimmedOrUndefined(description),
    cleanGenre = trimmedOrUndefined(genre),
    exclusiveUntilIso = normalizeExclusiveUntil(exclusiveUntil),
    safePriceCents = Number.isFinite(priceCents)
      ? Math.min(
          MAX_PROJECT_PRICE_CENTS,
          Math.max(MIN_PROJECT_PRICE_CENTS, Math.round(priceCents))
        )
      : DEFAULT_PROJECT_PRICE_CENTS;

  return {
    assetIds: cleanCover ? [cleanCover] : [],
    collaboratorNames: collaborators.map((credit) => credit.displayName.trim()),
    collaborators: buildCollaboratorPayload(collaborators),
    ...(cleanDescription ? { description: cleanDescription } : {}),
    ...(exclusiveUntilIso ? { exclusiveUntil: exclusiveUntilIso } : {}),
    ...(cleanGenre ? { genre: cleanGenre } : {}),
    isForSale,
    isPublic: false,
    listeningAccess,
    newTracks: newTracks.map((track) => {
      const isrc = trimmedOrUndefined(track.isrc),
        durationMs =
          typeof track.durationMs === "number" &&
          Number.isFinite(track.durationMs) &&
          track.durationMs > 0
            ? Math.round(track.durationMs)
            : undefined;

      return {
        downloadsAllowed: true as const,
        downloadsRequireFirstPlay: true as const,
        downloadsRequirePurchase: false as const,
        ...(durationMs === undefined ? {} : { durationMs }),
        genre: trimmedOrUndefined(track.genre) ?? "Hip-Hop/Rap",
        ...(isrc ? { isrc } : {}),
        samplesCleared: track.samplesCleared === true,
        streamingLinks: {},
        title: track.title.trim(),
      };
    }),
    physicalReleases: isForSale ? [...physicalReleases] : [],
    ...(isForSale ? { priceCents: safePriceCents } : {}),
    projectType,
    ...(release.releaseDate ? { releaseDate: release.releaseDate } : {}),
    status: release.status,
    streamingLinks: {},
    title: title.trim(),
    trackIds: [...new Set(trackIds)],
  };
};

/**
 * Body for `PATCH /v1/projects/{projectId}` once tracks and artwork exist.
 * `requestRelease: false` attaches artwork and metadata without asking the
 * server to publish yet, so the project can publish automatically when its
 * tracks finish processing.
 */
export const buildSettleProjectBody = ({
  coverObjectKey,
  description,
  genre,
  includeReleaseRequest = true,
  projectType,
  release,
  title,
}: {
  coverObjectKey?: null | string;
  description?: null | string;
  genre?: null | string;
  includeReleaseRequest?: boolean;
  projectType: ProjectTypeValue;
  release: ProjectReleaseState;
  title: string;
}) => {
  const cleanCover = trimmedOrUndefined(coverObjectKey),
    cleanDescription = trimmedOrUndefined(description),
    cleanGenre = trimmedOrUndefined(genre);

  return {
    ...(cleanCover ? { assetIds: [cleanCover] } : {}),
    ...(cleanDescription ? { description: cleanDescription } : {}),
    ...(cleanGenre ? { genre: cleanGenre } : {}),
    ...(includeReleaseRequest
      ? {
          isPublic: release.isListed,
          ...(release.releaseDate ? { releaseDate: release.releaseDate } : {}),
          status: release.status,
        }
      : {}),
    projectType,
    streamingLinks: {},
    title: title.trim(),
  };
};
