/* oxlint-disable one-var, sort-vars */
/**
 * Form validation and payload helpers for the native New Video flow. Kept
 * free of React Native imports so payload shapes can be unit tested in Node
 * against the web New Video wizard and video API schemas.
 */

export type VideoSourceType = "upload" | "youtube";
export type VideoVisibility = "public" | "private";
export type VideoKind =
  | "music_video"
  | "promo"
  | "teaser"
  | "battle_replay"
  | "battle_clip"
  | "live_recording";
export type VideoStepId = "identity" | "source" | "settings";

export interface VideoFileLike {
  readonly mimeType: string;
  readonly name: string;
  readonly size: number;
}

export interface PickedVideoFile extends VideoFileLike {
  readonly uri: string;
}

export interface VideoFormInput {
  readonly genre: string;
  readonly releaseAt: Date | null;
  readonly sourceType: VideoSourceType;
  readonly title: string;
  readonly videoFile: VideoFileLike | null;
  readonly visibility: VideoVisibility;
  readonly youtubeUrl: string;
}

export interface VideoFormError {
  readonly message: string;
  readonly stepId: VideoStepId;
}

export interface VideoBodyInput {
  readonly description?: null | string;
  readonly genre: string;
  readonly releaseAt: Date | null;
  readonly sourceProjectId?: null | string;
  readonly sourceTrackId?: null | string;
  readonly title: string;
  readonly videoKind?: VideoKind;
  readonly visibility: VideoVisibility;
}

export interface ExternalVideoBodyInput extends VideoBodyInput {
  readonly youtubeUrl: string;
}

export interface DirectVideoUploadBody {
  description?: string;
  genre: string;
  isPublic: boolean;
  playbackPolicy: "public";
  releaseAt?: string;
  sourceProjectId?: string;
  sourceTrackId?: string;
  title: string;
  videoKind: VideoKind;
}

export interface ExternalVideoBody extends DirectVideoUploadBody {
  externalPlaybackUrl: string;
  sourceProvider: "external";
}

export interface DirectUploadResponse {
  readonly status?: string;
  readonly uploadId?: string;
  readonly uploadUrl?: string;
  readonly videoId?: string;
}

export type DirectUploadOutcome =
  | { readonly kind: "ready" }
  | { readonly kind: "upload"; readonly uploadUrl: string }
  | { readonly kind: "error"; readonly message: string };

export const VIDEO_GENRES = [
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

export const DEFAULT_VIDEO_KIND: VideoKind = "music_video";

export const MAX_VIDEO_UPLOAD_SIZE_BYTES = 2 * 1024 * 1024 * 1024;

export const SUPPORTED_VIDEO_MIME_TYPES = [
  "video/mp4",
  "video/quicktime",
  "video/webm",
] as const;

export type SupportedVideoMimeType =
  (typeof SUPPORTED_VIDEO_MIME_TYPES)[number];

const VIDEO_MIME_BY_EXTENSION: Record<string, SupportedVideoMimeType> = {
    m4v: "video/mp4",
    mov: "video/quicktime",
    mp4: "video/mp4",
    qt: "video/quicktime",
    webm: "video/webm",
  },
  VIDEO_MIME_ALIASES: Record<string, SupportedVideoMimeType> = {
    "application/mp4": "video/mp4",
    "video/m4v": "video/mp4",
    "video/x-m4v": "video/mp4",
    "video/x-quicktime": "video/quicktime",
  },
  VIDEO_FORMAT_LABELS: Record<SupportedVideoMimeType, string> = {
    "video/mp4": "MP4",
    "video/quicktime": "MOV",
    "video/webm": "WebM",
  },
  GENERIC_MIME_TYPES = new Set([
    "application/octet-stream",
    "binary/octet-stream",
  ]);

export const getVideoFileExtension = (name: string): string => {
  const cleaned = name.trim().toLowerCase();
  return cleaned.includes(".") ? (cleaned.split(".").pop() ?? "") : "";
};

export const isSupportedVideoMimeType = (
  value: string
): value is SupportedVideoMimeType =>
  (SUPPORTED_VIDEO_MIME_TYPES as readonly string[]).includes(value);

/**
 * Resolves the video MIME type, falling back to the file extension when a
 * picker reports a generic or missing type. Mirrors the web accept list.
 */
export const resolveVideoMimeType = (
  name: string,
  reported?: null | string
): string => {
  const normalized = (reported ?? "").trim().toLowerCase(),
    aliased = VIDEO_MIME_ALIASES[normalized];

  if (aliased) {
    return aliased;
  }
  if (isSupportedVideoMimeType(normalized)) {
    return normalized;
  }
  if (normalized && !GENERIC_MIME_TYPES.has(normalized)) {
    return normalized;
  }
  return VIDEO_MIME_BY_EXTENSION[getVideoFileExtension(name)] ?? normalized;
};

export const videoFormatLabel = (mimeType: string, name = ""): string => {
  const resolved = resolveVideoMimeType(name, mimeType);
  return isSupportedVideoMimeType(resolved)
    ? VIDEO_FORMAT_LABELS[resolved]
    : "Video";
};

export const formatVideoSizeMb = (size: number): string => {
  if (!Number.isFinite(size) || size <= 0) {
    return "0.0 MB";
  }
  return `${(size / (1024 * 1024)).toFixed(1)} MB`;
};

export const validateVideoFile = ({
  mimeType,
  name,
  size,
}: VideoFileLike): string | null => {
  const resolved = resolveVideoMimeType(name, mimeType);
  if (!isSupportedVideoMimeType(resolved)) {
    return "Unsupported file type. Please upload an MP4, MOV, or WebM file.";
  }
  if (!Number.isFinite(size) || size <= 0) {
    return "That video file looks empty. Pick a different file.";
  }
  if (size > MAX_VIDEO_UPLOAD_SIZE_BYTES) {
    return "File is larger than 2GB. Please compress it and try again.";
  }
  return null;
};

export const isValidVideoUrl = (value: string): boolean => {
  const trimmed = value.trim();
  if (!trimmed) {
    return false;
  }
  try {
    const url = new URL(trimmed);
    return url.protocol === "http:" || url.protocol === "https:";
  } catch {
    return false;
  }
};

export const validateVideoForm = (
  input: VideoFormInput,
  now: number = Date.now()
): VideoFormError | null => {
  if (input.title.trim().length < 2) {
    return {
      message: "Add a video title with at least 2 characters.",
      stepId: "identity",
    };
  }
  if (!input.genre.trim()) {
    return { message: "Choose a genre to continue.", stepId: "identity" };
  }
  if (input.sourceType === "upload") {
    if (!input.videoFile) {
      return {
        message: "Choose a video file to upload.",
        stepId: "source",
      };
    }
    const fileError = validateVideoFile(input.videoFile);
    if (fileError) {
      return { message: fileError, stepId: "source" };
    }
  } else if (!isValidVideoUrl(input.youtubeUrl)) {
    return { message: "Enter a valid YouTube link.", stepId: "source" };
  }
  if (
    input.visibility === "public" &&
    input.releaseAt &&
    (Number.isNaN(input.releaseAt.getTime()) ||
      input.releaseAt.getTime() <= now)
  ) {
    return {
      message: "Choose a release date and time in the future.",
      stepId: "settings",
    };
  }
  return null;
};

/**
 * Resolves public visibility and the scheduled release timestamp. A public
 * video with a release date stays hidden until then; private videos ignore
 * the date and are never sent with one.
 */
export const resolveVideoRelease = ({
  releaseAt,
  visibility,
}: {
  readonly releaseAt: Date | null;
  readonly visibility: VideoVisibility;
}): { readonly isPublic: boolean; readonly releaseAt?: string } => {
  const scheduledAt =
    visibility === "public" &&
    releaseAt !== null &&
    !Number.isNaN(releaseAt.getTime())
      ? releaseAt.toISOString()
      : undefined;

  return {
    isPublic: visibility === "public" && scheduledAt === undefined,
    ...(scheduledAt ? { releaseAt: scheduledAt } : {}),
  };
};

const trimOptional = (value?: null | string): string | undefined => {
  const trimmed = value?.trim() ?? "";
  return trimmed.length > 0 ? trimmed : undefined;
};

const buildVideoBaseBody = (input: VideoBodyInput): DirectVideoUploadBody => {
  const description = trimOptional(input.description),
    sourceProjectId = trimOptional(input.sourceProjectId),
    sourceTrackId = trimOptional(input.sourceTrackId),
    release = resolveVideoRelease({
      releaseAt: input.releaseAt,
      visibility: input.visibility,
    });

  return {
    ...(description ? { description } : {}),
    genre: input.genre.trim(),
    isPublic: release.isPublic,
    playbackPolicy: "public",
    ...(release.releaseAt ? { releaseAt: release.releaseAt } : {}),
    ...(sourceProjectId ? { sourceProjectId } : {}),
    ...(sourceTrackId ? { sourceTrackId } : {}),
    title: input.title.trim(),
    videoKind: input.videoKind ?? DEFAULT_VIDEO_KIND,
  };
};

export const buildDirectVideoUploadBody = (
  input: VideoBodyInput
): DirectVideoUploadBody => buildVideoBaseBody(input);

export const buildExternalVideoBody = (
  input: ExternalVideoBodyInput
): ExternalVideoBody => ({
  ...buildVideoBaseBody(input),
  externalPlaybackUrl: input.youtubeUrl.trim(),
  sourceProvider: "external",
});

/**
 * Decides what to do after the direct upload handshake. A host without video
 * processing returns `status: "ready"` with an empty upload URL, so the file
 * is skipped; an upload status without a URL is an error.
 */
export const resolveDirectUploadOutcome = (
  response: DirectUploadResponse
): DirectUploadOutcome => {
  if (response.status === "ready") {
    return { kind: "ready" };
  }
  const uploadUrl = response.uploadUrl?.trim() ?? "";
  if (uploadUrl.length > 0) {
    return { kind: "upload", uploadUrl };
  }
  return {
    kind: "error",
    message: "We couldn't start your video upload. Please try again.",
  };
};
