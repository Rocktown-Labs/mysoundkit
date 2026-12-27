/* oxlint-disable one-var, sort-vars */
/* eslint-disable one-var, sort-vars */
/**
 * Validation and payload helpers for the native battle challenge screen.
 */

export type BattleFormat = "best_of_3" | "best_of_5" | "best_of_7";

export interface BattleGenreOption {
  readonly label: string;
  readonly value: string;
}

export interface BattleChallengeFormInput {
  readonly date: Date | null;
  readonly format: BattleFormat;
  readonly genre: string;
  readonly message: string;
  readonly opponentUsername: string;
  readonly time: Date | null;
}

export interface BattleChallengeValidationIssue {
  readonly field: "format" | "genre" | "opponent" | "schedule";
  readonly message: string;
}

export const BATTLE_FORMAT_OPTIONS: readonly {
  readonly label: string;
  readonly value: BattleFormat;
}[] = [
  { label: "Best of 3 (3 tracks)", value: "best_of_3" },
  { label: "Best of 5 (5 tracks)", value: "best_of_5" },
  { label: "Best of 7 (7 tracks)", value: "best_of_7" },
];

export const DEFAULT_BATTLE_FORMAT: BattleFormat = "best_of_5";

export const FALLBACK_BATTLE_GENRES: readonly BattleGenreOption[] = [
  { label: "Hip-Hop", value: "hip-hop-rap" },
  { label: "R&B/Soul", value: "rb-soul" },
  { label: "Electronic", value: "electronic" },
  { label: "Pop", value: "pop" },
  { label: "Spoken Word", value: "spoken-word" },
  { label: "Rock", value: "rock" },
  { label: "Jazz", value: "jazz" },
  { label: "Afrobeats", value: "afrobeats" },
  { label: "Latin", value: "latin" },
];

const genreSlug = (value: string): string =>
  value
    .trim()
    .toLowerCase()
    .replaceAll(/[^a-z0-9]+/gu, "-")
    .replaceAll(/^-+|-+$/gu, "");

export const resolveBattleGenreOptions = (
  rows:
    | readonly {
        readonly name?: string | null;
        readonly slug?: string | null;
      }[]
    | undefined = undefined
): BattleGenreOption[] => {
  const options = (rows ?? [])
    .map((row) => {
      const label = row.name?.trim() ?? "";
      const value = row.slug?.trim() || genreSlug(label);
      return { label, value };
    })
    .filter((option) => Boolean(option.label && option.value));

  return options.length > 0 ? options : [...FALLBACK_BATTLE_GENRES];
};

export const normaliseOpponentUsername = (value: string): string =>
  value.trim().replace(/^@+/u, "");

export const battleFormatLabel = (value: string): string =>
  BATTLE_FORMAT_OPTIONS.find((option) => option.value === value)?.label ??
  value.replaceAll("_", " ");

export const validateBattleChallenge = (
  input: BattleChallengeFormInput
): BattleChallengeValidationIssue | null => {
  if (!normaliseOpponentUsername(input.opponentUsername)) {
    return {
      field: "opponent",
      message: "Choose an artist to challenge.",
    };
  }
  if (!input.genre.trim()) {
    return { field: "genre", message: "Choose a battle genre." };
  }
  if (!BATTLE_FORMAT_OPTIONS.some((option) => option.value === input.format)) {
    return { field: "format", message: "Choose a battle format." };
  }
  if (Boolean(input.date) !== Boolean(input.time)) {
    return {
      field: "schedule",
      message: "Pick both a date and a time, or leave both blank.",
    };
  }
  if (input.date && input.time) {
    const scheduled = new Date(input.date);
    scheduled.setHours(input.time.getHours(), input.time.getMinutes(), 0, 0);
    if (scheduled.getTime() <= Date.now()) {
      return {
        field: "schedule",
        message: "Choose a date and time in the future.",
      };
    }
  }
  return null;
};

export const buildBattleChallengePayload = (
  input: BattleChallengeFormInput
) => {
  const message = input.message.trim(),
    opponentUsername = normaliseOpponentUsername(input.opponentUsername);
  let proposedDate: string | undefined, proposedTimeLabel: string | undefined;

  if (input.date && input.time) {
    const scheduled = new Date(input.date);
    scheduled.setHours(input.time.getHours(), input.time.getMinutes(), 0, 0);
    proposedDate = scheduled.toISOString();
    proposedTimeLabel = scheduled.toLocaleString(undefined, {
      dateStyle: "medium",
      timeStyle: "short",
    });
  }

  return {
    format: input.format,
    genre: input.genre.trim(),
    ...(message ? { message } : {}),
    opponentUsername,
    ...(proposedDate ? { proposedDate } : {}),
    ...(proposedTimeLabel ? { proposedTimeLabel } : {}),
  };
};

export const BATTLE_CHALLENGE_STATUS_LABELS: Record<string, string> = {
  accepted: "Accepted",
  canceled: "Canceled",
  declined: "Declined",
  expired: "Expired",
  pending: "Pending",
};
