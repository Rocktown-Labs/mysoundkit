/* oxlint-disable one-var, sort-vars */
/* eslint-disable one-var, sort-vars */
/**
 * Validation and payload helpers for the native New Open Verse wizard. Kept
 * free of React Native imports so they can be unit tested in Node against the
 * server Open Verse and track asset schemas.
 */

export type OpenVerseStepId = "audio" | "details" | "permissions" | "publish";
export type OpenVerseAccessMode = "approval_required" | "open";
export type OpenVerseCreditRole = "producer" | "songwriter";

export interface OpenVerseFileLike {
  readonly mimeType: string;
  readonly name: string;
  readonly size: number;
}

export interface OpenVerseCredit {
  readonly displayName: string;
  readonly role: OpenVerseCreditRole;
  readonly userId: string;
}

export interface OpenVerseFormInput {
  readonly accessMode: OpenVerseAccessMode;
  readonly bpm: string;
  readonly credits: readonly OpenVerseCredit[];
  readonly description: string;
  readonly durationMs: number | null;
  readonly genre: string;
  readonly master: OpenVerseFileLike | null;
  readonly musicalKey: string;
  readonly rightsAccepted: boolean;
  readonly slotEndSeconds: number;
  readonly slotStartSeconds: number;
  readonly title: string;
}

export interface OpenVerseValidationIssue {
  readonly message: string;
  readonly stepId: OpenVerseStepId;
}

export const OPEN_VERSE_GENRES = [
  "Electronic",
  "Hip-Hop/Rap",
  "Jazz",
  "Pop",
  "R&B/Soul",
  "Rock",
] as const;

export const DEFAULT_OPEN_VERSE_GENRE = "Hip-Hop/Rap";

export const OPEN_VERSE_ACCESS_OPTIONS: readonly {
  readonly description: string;
  readonly label: string;
  readonly value: OpenVerseAccessMode;
}[] = [
  {
    description:
      "Any artist who already has a track or project can submit a verse.",
    label: "Open to artists",
    value: "open",
  },
  {
    description: "Artists request access before they can submit files.",
    label: "Approval required",
    value: "approval_required",
  },
];

export const openVerseListingTitle = (title: string): string =>
  `${title.trim() || "Your Song"} - Open Verse`;

export const defaultSlotEndSeconds = (durationMs: number | null): number => {
  if (!durationMs || durationMs <= 0) {
    return 30;
  }
  return Math.round(Math.min(30, Math.max(1, durationMs / 1000)));
};

export const parseOptionalBpm = (value: string): number | undefined => {
  const trimmed = value.trim();
  if (!trimmed) {
    return undefined;
  }
  const parsed = Number(trimmed);
  return Number.isInteger(parsed) && parsed > 0 ? parsed : undefined;
};

export const validateOpenVerseDetails = (
  input: OpenVerseFormInput
): OpenVerseValidationIssue | null => {
  if (!input.title.trim()) {
    return { message: "Add a title for this open verse.", stepId: "details" };
  }
  if (input.title.trim().length > 120) {
    return {
      message: "Keep the title under 120 characters.",
      stepId: "details",
    };
  }
  if (!input.genre.trim()) {
    return { message: "Choose a genre.", stepId: "details" };
  }
  if (input.bpm.trim()) {
    const bpm = Number(input.bpm.trim());
    if (!Number.isInteger(bpm) || bpm < 20 || bpm > 300) {
      return {
        message: "Enter a BPM between 20 and 300, or leave it blank.",
        stepId: "details",
      };
    }
  }
  return null;
};

export const validateOpenVerseAudio = (
  input: Pick<
    OpenVerseFormInput,
    "durationMs" | "master" | "slotEndSeconds" | "slotStartSeconds"
  >
): OpenVerseValidationIssue | null => {
  if (!input.master) {
    return {
      message: "Choose the song file for this open verse.",
      stepId: "audio",
    };
  }
  const start = input.slotStartSeconds,
    end = input.slotEndSeconds;
  if (!Number.isFinite(start) || !Number.isFinite(end) || start < 0) {
    return {
      message: "Enter a start and end time in seconds.",
      stepId: "audio",
    };
  }
  if (end <= start) {
    return {
      message: "The open slot must end after it starts.",
      stepId: "audio",
    };
  }
  if (input.durationMs && input.durationMs > 0) {
    const durationSeconds = input.durationMs / 1000;
    if (end > durationSeconds + 0.5) {
      return {
        message: `The open slot must end within the song (${Math.floor(durationSeconds)} seconds).`,
        stepId: "audio",
      };
    }
  }
  return null;
};

export const validateOpenVersePublish = (
  input: OpenVerseFormInput
): OpenVerseValidationIssue | null => {
  const details = validateOpenVerseDetails(input);
  if (details) {
    return details;
  }
  const audio = validateOpenVerseAudio(input);
  if (audio) {
    return audio;
  }
  if (!input.rightsAccepted) {
    return {
      message: "Confirm you have the rights to publish this audio.",
      stepId: "publish",
    };
  }
  return null;
};

export const buildOpenVerseTrackBody = (input: OpenVerseFormInput) => {
  const bpm = parseOptionalBpm(input.bpm),
    musicalKey = input.musicalKey.trim(),
    description = input.description.trim();

  return {
    assetIds: [],
    ...(bpm ? { bpm } : {}),
    catalogItemType: "single" as const,
    collaborators: input.credits.map((credit) => ({
      name: credit.displayName,
      role: credit.role,
      userId: credit.userId,
    })),
    ...(description ? { description } : {}),
    downloadsAllowed: true,
    downloadsRequireFirstPlay: false,
    downloadsRequirePurchase: false,
    genre: input.genre,
    isForSale: false,
    isOpenVerse: false,
    isPublic: false,
    listeningAccess: "public" as const,
    ...(musicalKey ? { musicalKey } : {}),
    productionStatus: "demo" as const,
    purchaseMode: "digital_download" as const,
    releaseStrategy: "private" as const,
    streamingLinks: {},
    title: input.title.trim(),
  };
};

export const buildOpenVerseMasterAssetBody = ({
  durationMs,
  file,
  objectKey,
}: {
  readonly durationMs: number | null;
  readonly file: OpenVerseFileLike;
  readonly objectKey: string;
}) => ({
  assetKind: "master" as const,
  ...(durationMs ? { durationMs } : {}),
  metadata: {
    durationMs: durationMs ?? undefined,
    originalFileName: file.name,
  },
  mimeType: file.mimeType || "audio/wav",
  objectKey,
  sizeBytes: file.size,
  status: "uploaded" as const,
  storageProvider: "r2" as const,
});

export const buildOpenVerseCoverAssetBody = ({
  file,
  objectKey,
  url,
}: {
  readonly file: OpenVerseFileLike | null;
  readonly objectKey: string;
  readonly url: string;
}) => ({
  assetKind: "cover_art" as const,
  metadata: { originalFileName: file?.name, url },
  mimeType: file?.mimeType || "image/*",
  objectKey,
  ...(file?.size ? { sizeBytes: file.size } : {}),
  status: "ready" as const,
  storageProvider: "r2" as const,
});

export const buildOpenVerseListingBody = (
  input: OpenVerseFormInput,
  trackId: string
) => {
  const description = input.description.trim();

  return {
    accessMode: input.accessMode,
    ...(description ? { description } : {}),
    maxSubmissions: 50,
    slotEndsAtMs: Math.round(input.slotEndSeconds * 1000),
    slotStartsAtMs: Math.round(input.slotStartSeconds * 1000),
    title: openVerseListingTitle(input.title),
    trackId,
  };
};

export const resolveOpenVerseGenres = (
  rows: readonly { readonly name: string }[] | undefined = undefined
): string[] => {
  if (rows && rows.length > 0) {
    return rows.map((row) => row.name);
  }
  return [...OPEN_VERSE_GENRES];
};
