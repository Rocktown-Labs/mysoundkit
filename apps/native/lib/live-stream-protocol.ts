/* oxlint-disable one-var, sort-vars */
/* eslint-disable one-var, sort-vars */
/**
 * Validation, payload, and status helpers for the native live stream setup.
 */

export type StreamVisibility = "private" | "public" | "unlisted";
export type StreamScheduleMode = "asap" | "scheduled";
export type StreamSource = "browser" | "obs";

export interface LiveStreamFormInput {
  readonly description: string;
  readonly genre: string;
  readonly scheduleMode: StreamScheduleMode;
  readonly scheduledAt: Date | null;
  readonly source: StreamSource;
  readonly title: string;
  readonly visibility: StreamVisibility;
}

export interface LiveStreamValidationIssue {
  readonly stepId: "details" | "notes" | "schedule";
  readonly message: string;
}

export const STREAM_VISIBILITY_OPTIONS: readonly {
  readonly description: string;
  readonly label: string;
  readonly value: StreamVisibility;
}[] = [
  {
    description: "Anyone can find and watch the stream.",
    label: "Public",
    value: "public",
  },
  {
    description: "Only people with the room link can watch.",
    label: "Unlisted",
    value: "unlisted",
  },
  {
    description: "Only you and invited guests can enter.",
    label: "Private",
    value: "private",
  },
];

export const STREAM_SCHEDULE_OPTIONS: readonly {
  readonly description: string;
  readonly label: string;
  readonly value: StreamScheduleMode;
}[] = [
  {
    description:
      "Open the room now and send your encoder feed as soon as you are ready.",
    label: "Start now",
    value: "asap",
  },
  {
    description: "Pick a date and time so fans can plan to watch.",
    label: "Schedule for later",
    value: "scheduled",
  },
];

export const STREAM_SOURCE_OPTIONS: readonly {
  readonly description: string;
  readonly label: string;
  readonly value: StreamSource;
}[] = [
  {
    description: "Copy your server and stream key into your encoder.",
    label: "Encoder app",
    value: "obs",
  },
  {
    description: "Broadcast from your camera in a desktop browser room.",
    label: "Browser studio",
    value: "browser",
  },
];

export const validateLiveStreamDetails = (
  input: LiveStreamFormInput,
  now = new Date()
): LiveStreamValidationIssue | null => {
  const title = input.title.trim();
  if (!title) {
    return { message: "Add a title for your stream.", stepId: "details" };
  }
  if (title.length > 120) {
    return {
      message: "Keep the stream title under 120 characters.",
      stepId: "details",
    };
  }
  if (!input.genre.trim()) {
    return { message: "Choose a genre for your stream.", stepId: "details" };
  }
  if (input.description.trim().length > 1000) {
    return {
      message: "Keep the description under 1,000 characters.",
      stepId: "notes",
    };
  }
  if (
    input.scheduleMode === "scheduled" &&
    (!input.scheduledAt ||
      Number.isNaN(input.scheduledAt.getTime()) ||
      input.scheduledAt.getTime() <= now.getTime())
  ) {
    return {
      message: "Choose a future date and time for your stream.",
      stepId: "schedule",
    };
  }
  return null;
};

export const buildLiveStreamPayload = (input: LiveStreamFormInput) => {
  const description = input.description.trim();

  return {
    ...(description ? { description } : {}),
    genre: input.genre.trim(),
    kind: "stream" as const,
    scheduleMode: input.scheduleMode,
    ...(input.scheduleMode === "scheduled" && input.scheduledAt
      ? { scheduledStartAt: input.scheduledAt.toISOString() }
      : {}),
    source: input.source,
    title: input.title.trim(),
    visibility: input.visibility,
  };
};

export const defaultStreamScheduleDate = (now = new Date()): Date => {
  const next = new Date(now);
  next.setDate(next.getDate() + 1);
  next.setHours(20, 0, 0, 0);
  return next;
};

export type StreamStatusTone = "live" | "muted" | "pending";

export const streamStatusLabel = (value: null | string | undefined): string => {
  const normalised = (value ?? "").trim().toLowerCase();
  if (!normalised) {
    return "Ready";
  }
  if (normalised === "connected" || normalised === "live") {
    return "Live";
  }
  if (normalised === "reconnecting") {
    return "Reconnecting";
  }
  if (
    normalised === "waiting_for_ingest" ||
    normalised === "waitingforingest"
  ) {
    return "Waiting for encoder";
  }
  if (normalised === "idle" || normalised === "ready") {
    return "Ready for encoder";
  }
  if (normalised === "scheduled") {
    return "Scheduled";
  }
  if (normalised === "ended") {
    return "Ended";
  }
  return normalised.replaceAll("_", " ");
};

export const streamStatusTone = (
  value: null | string | undefined
): StreamStatusTone => {
  const normalised = (value ?? "").trim().toLowerCase();
  if (normalised === "connected" || normalised === "live") {
    return "live";
  }
  if (
    normalised === "waiting_for_ingest" ||
    normalised === "reconnecting" ||
    normalised === "scheduled"
  ) {
    return "pending";
  }
  return "muted";
};

export const resolveStreamError = (
  error: unknown,
  fallback = "We couldn't set up your stream. Please try again."
): string => {
  const message = error instanceof Error ? error.message.trim() : "",
    lower = message.toLowerCase();
  if (
    lower.includes("cloudflare") ||
    lower.includes("stream api token") ||
    lower.includes("live inputs are not configured")
  ) {
    return "Live streaming isn't configured on the server yet. Try again once it's set up.";
  }
  if (
    lower.includes("premium artist") ||
    lower.includes("soundkit premium")
  ) {
    return "A SoundKit Premium plan is required to host live streams.";
  }
  if (lower.includes("sign in") || lower.includes("unauthorized")) {
    return "Sign in again to go live.";
  }
  if (lower.includes("realtime") || lower.includes("not configured")) {
    return "Live rooms aren't configured on the server yet. Try again later.";
  }
  return message || fallback;
};
