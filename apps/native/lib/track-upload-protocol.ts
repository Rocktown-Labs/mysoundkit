/* oxlint-disable one-var, sort-vars, unicorn/no-array-sort */
/* eslint-disable one-var, sort-vars, unicorn/no-array-sort */
/**
 * Wire protocol for Better Upload (`/v1/uploads/*`) without React Native
 * imports so the parsing and multipart rules can be unit tested in Node.
 */

export interface UploadFileDescriptor {
  readonly name: string;
  readonly size: number;
  readonly type: string;
  readonly uri: string;
}

export interface SignedUploadPart {
  readonly partNumber: number;
  readonly signedUrl: string;
  readonly size: number;
}

export interface SignedUploadTarget {
  readonly abortSignedUrl?: string;
  readonly completeSignedUrl?: string;
  readonly fileName: string;
  readonly key: string;
  readonly kind: "multipart" | "single";
  readonly partSize?: number;
  readonly parts?: readonly SignedUploadPart[];
  readonly signedUrl?: string;
  readonly size: number;
  readonly type: string;
  readonly uploadId?: string;
}

export interface UploadedPart {
  readonly etag: string;
  readonly number: number;
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
    typeof value === "object" && value !== null,
  asRecord = (value: unknown): Record<string, unknown> =>
    isRecord(value) ? value : {},
  asString = (value: unknown): string =>
    typeof value === "string" ? value : "",
  asNumber = (value: unknown): number =>
    typeof value === "number" && Number.isFinite(value) ? value : 0,
  getObjectInfoKey = (file: unknown) =>
    asString(asRecord(asRecord(file).objectInfo).key),
  matchesFile = (
    entry: Record<string, unknown>,
    file: UploadFileDescriptor
  ) => {
    const meta = asRecord(entry.file);

    return (
      asString(meta.name) === file.name &&
      asNumber(meta.size) === file.size &&
      asString(meta.type) === file.type
    );
  },
  parseParts = (entry: Record<string, unknown>): SignedUploadPart[] => {
    const rawParts = Array.isArray(entry.parts) ? entry.parts : [];

    return rawParts
      .map((rawPart) => {
        const part = asRecord(rawPart);

        return {
          partNumber: asNumber(part.partNumber),
          signedUrl: asString(part.signedUrl),
          size: asNumber(part.size),
        };
      })
      .filter((part) => part.partNumber > 0 && part.signedUrl.length > 0)
      .sort((left, right) => left.partNumber - right.partNumber);
  };

/**
 * Normalizes either response shape Better Upload can return:
 * a regular presigned PUT (`files`) or an S3 multipart upload (`multipart`).
 */
export const parseSignedUploadResponse = (
  payload: unknown,
  file: UploadFileDescriptor
): SignedUploadTarget => {
  const root = asRecord(payload),
    multipart = asRecord(root.multipart),
    multipartFiles = Array.isArray(multipart.files) ? multipart.files : null,
    singleFiles = Array.isArray(root.files) ? root.files : null;

  if (multipartFiles) {
    const entry = multipartFiles
      .map(asRecord)
      .find((candidate) => matchesFile(candidate, file));

    if (entry) {
      const parts = parseParts(entry),
        key = getObjectInfoKey(entry.file);

      if (parts.length === 0 || !key) {
        throw new Error("No pre-signed URLs returned from server.");
      }

      return {
        abortSignedUrl: asString(entry.abortSignedUrl) || undefined,
        completeSignedUrl: asString(entry.completeSignedUrl) || undefined,
        fileName: file.name,
        key,
        kind: "multipart",
        partSize: asNumber(multipart.partSize) || file.size,
        parts,
        size: file.size,
        type: file.type,
        uploadId: asString(entry.uploadId) || undefined,
      };
    }
  }

  if (singleFiles) {
    const entry = singleFiles
      .map(asRecord)
      .find((candidate) => matchesFile(candidate, file));

    if (entry) {
      const signedUrl = asString(entry.signedUrl),
        key = getObjectInfoKey(entry.file);

      if (!signedUrl || !key) {
        throw new Error("No pre-signed URLs returned from server.");
      }

      return {
        fileName: file.name,
        key,
        kind: "single",
        signedUrl,
        size: file.size,
        type: file.type,
      };
    }
  }

  throw new Error(
    "No pre-signed URLs returned from server. Check your upload router config."
  );
};

/** Extracts the most useful message from an error response body. */
export const getUploadErrorMessage = (
  status: number,
  payload: unknown,
  fallback = "Upload failed."
): string => {
  const root = asRecord(payload),
    nestedError = asRecord(root.error),
    message =
      asString(nestedError.message) ||
      asString(root.message) ||
      asString(root.error);

  return message || `${fallback} (HTTP ${status})`;
};

/** Mirrors the Better Upload web client's byte range math. */
export const getUploadPartRange = ({
  fileSize,
  part,
  partSize,
}: {
  fileSize: number;
  part: { partNumber: number; size?: number };
  partSize: number;
}) => {
  const start = (part.partNumber - 1) * partSize,
    partLength = part.size && part.size > 0 ? part.size : partSize;

  return { end: Math.min(start + partLength, fileSize), start };
};

/** R2 returns ETags with quotes; the CompleteMultipartUpload XML wants them bare. */
export const normalizeEtag = (etag: string | null | undefined) =>
  (etag ?? "").trim().replaceAll('"', "");

export const buildCompleteMultipartXml = (
  parts: readonly UploadedPart[]
): string => {
  const sorted = [...parts].sort((left, right) => left.number - right.number),
    partXml = sorted
      .map(
        (part) =>
          `<Part><ETag>${normalizeEtag(part.etag)}</ETag><PartNumber>${part.number}</PartNumber></Part>`
      )
      .join("");

  return `<CompleteMultipartUpload>${partXml}</CompleteMultipartUpload>`;
};

export const formatFileSize = (bytes: number): string => {
  if (!Number.isFinite(bytes) || bytes <= 0) {
    return "0 MB";
  }

  if (bytes < 1024 * 1024) {
    return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  }

  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
};

export const TRACK_GENRES = [
  "Afrobeats",
  "Electronic",
  "Hip-Hop/Rap",
  "Jazz",
  "Latin",
  "Pop",
  "R&B/Soul",
  "Rock",
  "Spoken Word",
] as const;

export type TrackGenre = (typeof TRACK_GENRES)[number];

export const DEFAULT_TRACK_GENRE: TrackGenre = "Hip-Hop/Rap";

/**
 * Picks the genre option that matches a preferred genre (exact, ignoring case,
 * then a slash-delimited prefix such as "Hip-Hop/Rap" -> "Hip-Hop") so the
 * selected dropdown value, the collapsed summary, and the saved payload always
 * agree. Falls back to the first available option when nothing matches.
 */
export const resolveGenreOption = (
  preferred: null | string | undefined,
  options: readonly string[]
): string => {
  const cleaned = preferred?.trim() ?? "";

  if (options.length === 0) {
    return cleaned || DEFAULT_TRACK_GENRE;
  }

  const normalized = cleaned.toLowerCase();

  if (!normalized) {
    return options[0];
  }

  const [base] = normalized.split("/");
  const match = options.find((option) => {
    const candidate = option.trim().toLowerCase();

    return (
      candidate === normalized ||
      candidate === base ||
      candidate.startsWith(`${base}/`) ||
      base.startsWith(`${candidate}/`)
    );
  });

  return match ?? options[0];
};

/**
 * Resolves the genre a creation form should show: an explicit dropdown pick
 * wins over the artist's own genre, which wins over the built-in fallback.
 * Always returns an entry from the loaded genre list when one is available.
 */
export const resolveCreationGenre = (
  selected: null | string | undefined,
  artistGenre: null | string | undefined,
  options: readonly string[]
): string =>
  resolveGenreOption(
    selected?.trim() || artistGenre?.trim() || DEFAULT_TRACK_GENRE,
    options
  );

export type OptionalAudioComponentKind =
  | "instrumental"
  | "stems"
  | "vocal_stem"
  | "adlib"
  | "alternate_mix"
  | "clean"
  | "verse_vocal"
  | "session_file"
  | "midi"
  | "reference_audio";

export const OPTIONAL_AUDIO_COMPONENTS: readonly {
  readonly description: string;
  readonly kind: OptionalAudioComponentKind;
  readonly label: string;
}[] = [
  {
    description: "Backing track without lead vocals",
    kind: "instrumental",
    label: "Instrumental",
  },
  {
    description: "Separated vocal and instrumental tracks (.zip or audio)",
    kind: "stems",
    label: "Stems",
  },
  {
    description: "Isolated lead or backing vocals",
    kind: "vocal_stem",
    label: "Vocal stem",
  },
  {
    description: "Clean version without explicit lyrics",
    kind: "clean",
    label: "Clean version",
  },
];

/** Single-track download price, matching web `SINGLE_PRICE_USD`. */
export const SINGLE_TRACK_PRICE_USD = 1.29;

export type TrackListeningAccess = "public" | "premium_or_purchased";
export type TrackCreditRole =
  | "featured_artist"
  | "performer"
  | "producer"
  | "songwriter";

export interface TrackCreditInput {
  readonly alsoCreditAsWriter?: boolean;
  readonly displayName: string;
  readonly inviteEmail?: string;
  readonly role: TrackCreditRole;
  readonly splitBps?: number;
  readonly userId?: string;
}

export interface TrackStreamingLinksInput {
  readonly appleMusic?: string;
  readonly spotify?: string;
  readonly youtube?: string;
}

const trimmedOrUndefined = (value?: null | string) => {
  const trimmed = value?.trim();

  return trimmed || undefined;
};

/** Drops blank streaming URLs so the API only stores links the artist entered. */
export const normalizeStreamingLinks = (
  links?: TrackStreamingLinksInput
): TrackStreamingLinksInput => {
  const appleMusic = trimmedOrUndefined(links?.appleMusic),
    spotify = trimmedOrUndefined(links?.spotify),
    youtube = trimmedOrUndefined(links?.youtube);

  return {
    ...(appleMusic ? { appleMusic } : {}),
    ...(spotify ? { spotify } : {}),
    ...(youtube ? { youtube } : {}),
  };
};

export interface CreatorCreditUser {
  readonly email?: null | string;
  readonly id: string;
  readonly name?: null | string;
}

/** Creator auto-credit added as Performer on new tracks and projects. */
export const buildCreatorPerformerCredit = (
  user: CreatorCreditUser
): TrackCreditInput => ({
  alsoCreditAsWriter: true,
  displayName: user.name || user.email || "Me",
  ...(user.email ? { inviteEmail: user.email } : {}),
  role: "performer",
  userId: user.id,
});

/** Adds the signed-in creator as a Performer once, without duplicates. */
export const ensureCreatorPerformerCredit = (
  credits: readonly TrackCreditInput[],
  user: CreatorCreditUser | null | undefined
): TrackCreditInput[] => {
  if (!user) {
    return [...credits];
  }

  const alreadyCredited = credits.some(
    (credit) => credit.role === "performer" && credit.userId === user.id
  );

  return alreadyCredited
    ? [...credits]
    : [buildCreatorPerformerCredit(user), ...credits];
};

/** Converts editor credit rows into the API's collaborator payload. */
export const buildCollaboratorPayload = (
  credits: readonly TrackCreditInput[]
) =>
  credits.map((credit) => {
    const inviteEmail = trimmedOrUndefined(credit.inviteEmail);

    return {
      ...(credit.alsoCreditAsWriter === undefined
        ? {}
        : { alsoCreditAsWriter: credit.alsoCreditAsWriter }),
      ...(inviteEmail ? { inviteEmail } : {}),
      name: credit.displayName.trim(),
      role: credit.role,
      ...(credit.splitBps === undefined ? {} : { splitBps: credit.splitBps }),
      ...(credit.userId ? { userId: credit.userId } : {}),
    };
  });

export const normalizeExclusiveUntil = (
  value?: Date | null | string
): string | undefined => {
  if (!value) {
    return undefined;
  }

  const date = value instanceof Date ? value : new Date(value);

  return Number.isNaN(date.getTime()) ? undefined : date.toISOString();
};

export interface TrackReleasePlan {
  readonly isPublic: boolean;
  readonly productionStatus: "complete" | "demo";
  readonly releaseAt?: string;
  readonly releaseStrategy: "private" | "publish_when_ready" | "scheduled";
}

/**
 * Mirrors the web form's status/release mapping: a public track with a scheduled
 * date becomes `scheduled`, otherwise `publish_when_ready`; drafts stay private.
 */
export const resolveTrackReleasePlan = ({
  isPublicRelease,
  releaseAt,
}: {
  isPublicRelease: boolean;
  releaseAt?: Date | null;
}): TrackReleasePlan => {
  if (!isPublicRelease) {
    return {
      isPublic: false,
      productionStatus: "demo",
      releaseStrategy: "private",
    };
  }

  const scheduledAt = releaseAt ? releaseAt.toISOString() : undefined;

  return {
    isPublic: true,
    productionStatus: "complete",
    releaseAt: scheduledAt,
    releaseStrategy: scheduledAt ? "scheduled" : "publish_when_ready",
  };
};

export interface TrackDraftPayload {
  readonly assets?: never;
  readonly genre: string;
  readonly isForSale: boolean;
  readonly isPublic: boolean;
  readonly price?: number;
  readonly priceCents?: number;
  readonly productionStatus: "demo";
  readonly releaseStrategy: "private";
  readonly title: string;
}

/** Body for `POST /v1/tracks` — always creates a private draft first, as web does. */
export const buildCreateTrackBody = ({
  collaborators = [],
  description,
  downloadsAllowed = true,
  downloadsRequireFirstPlay = true,
  downloadsRequirePurchase = false,
  exclusiveUntil,
  genre,
  isForSale,
  isrc,
  listeningAccess = "public",
  samplesCleared = false,
  streamingLinks,
  title,
}: {
  collaborators?: readonly TrackCreditInput[];
  description?: null | string;
  downloadsAllowed?: boolean;
  downloadsRequireFirstPlay?: boolean;
  downloadsRequirePurchase?: boolean;
  exclusiveUntil?: Date | null | string;
  genre: string;
  isForSale: boolean;
  isrc?: null | string;
  listeningAccess?: TrackListeningAccess;
  samplesCleared?: boolean;
  streamingLinks?: TrackStreamingLinksInput;
  title: string;
}) => {
  const requirePurchase = downloadsAllowed && downloadsRequirePurchase,
    requireFirstPlay =
      downloadsAllowed && !requirePurchase && downloadsRequireFirstPlay,
    cleanDescription = trimmedOrUndefined(description),
    cleanIsrc = trimmedOrUndefined(isrc),
    exclusiveUntilIso = normalizeExclusiveUntil(exclusiveUntil);

  return {
    assetIds: [] as string[],
    catalogItemType: "single" as const,
    collaborators: buildCollaboratorPayload(collaborators),
    ...(cleanDescription ? { description: cleanDescription } : {}),
    downloadsAllowed,
    downloadsRequireFirstPlay: requireFirstPlay,
    downloadsRequirePurchase: requirePurchase,
    ...(exclusiveUntilIso ? { exclusiveUntil: exclusiveUntilIso } : {}),
    genre,
    isForSale: isForSale && samplesCleared,
    isOpenVerse: false,
    isPublic: false,
    ...(cleanIsrc ? { isrc: cleanIsrc } : {}),
    listeningAccess,
    samplesCleared,
    ...(isForSale && samplesCleared
      ? {
          price: SINGLE_TRACK_PRICE_USD,
          priceCents: Math.round(SINGLE_TRACK_PRICE_USD * 100),
        }
      : {}),
    productionStatus: "demo" as const,
    purchaseMode: "digital_download" as const,
    releaseStrategy: "private" as const,
    streamingLinks: normalizeStreamingLinks(streamingLinks),
    title,
  };
};

export interface FinalizeAssetUpload {
  readonly assetKind: "cover_art" | "master" | OptionalAudioComponentKind;
  readonly durationMs?: number;
  readonly metadata?: Record<string, unknown>;
  readonly mimeType: string;
  readonly objectKey: string;
  readonly sizeBytes?: number;
  readonly status: "ready" | "uploaded";
  readonly storageProvider: "r2";
}

/** Body for `POST /v1/tracks/{trackId}/finalize-upload`, matching web's payload. */
export const buildFinalizeUploadBody = ({
  cover,
  master,
  mediaBaseUrl,
  optionalComponents,
  settlement,
}: {
  mediaBaseUrl: string;
  cover?: {
    fileName: string;
    mimeType: string;
    objectKey: string;
    sizeBytes?: number;
  };
  master: {
    durationMs?: number;
    fileName: string;
    mimeType: string;
    objectKey: string;
    sizeBytes: number;
  };
  optionalComponents?: readonly {
    assetKind: OptionalAudioComponentKind;
    fileName: string;
    mimeType: string;
    objectKey: string;
    sizeBytes: number;
  }[];
  settlement: {
    enrichLyrics: boolean;
    requireCoverArt: boolean;
    release: TrackReleasePlan;
  };
}) => ({
  assets: [
    ...(cover
      ? [
          {
            assetKind: "cover_art" as const,
            metadata: {
              originalFileName: cover.fileName,
              url: `${mediaBaseUrl}/${cover.objectKey}`,
            },
            mimeType: cover.mimeType || "image/jpeg",
            objectKey: cover.objectKey,
            ...(cover.sizeBytes === undefined
              ? {}
              : { sizeBytes: cover.sizeBytes }),
            status: "ready" as const,
            storageProvider: "r2" as const,
          },
        ]
      : []),
    {
      assetKind: "master" as const,
      metadata: {
        originalFileName: master.fileName,
      },
      mimeType: master.mimeType || "audio/mpeg",
      objectKey: master.objectKey,
      ...(typeof master.durationMs === "number" &&
      Number.isFinite(master.durationMs) &&
      master.durationMs > 0
        ? { durationMs: Math.round(master.durationMs) }
        : {}),
      sizeBytes: master.sizeBytes,
      status: "uploaded" as const,
      storageProvider: "r2" as const,
    },
    ...(optionalComponents ?? []).map((component) => ({
      assetKind: component.assetKind,
      metadata: {
        originalFileName: component.fileName,
        url: `${mediaBaseUrl}/${component.objectKey}`,
      },
      mimeType: component.mimeType || "application/octet-stream",
      objectKey: component.objectKey,
      sizeBytes: component.sizeBytes,
      status: "ready" as const,
      storageProvider: "r2" as const,
    })),
  ],
  settlement: {
    enrichLyrics: settlement.enrichLyrics,
    isPublic: settlement.release.isPublic,
    productionStatus: settlement.release.productionStatus,
    ...(settlement.release.releaseAt
      ? { releaseAt: settlement.release.releaseAt }
      : {}),
    releaseStrategy: settlement.release.releaseStrategy,
    requireCoverArt: settlement.requireCoverArt,
  },
});
