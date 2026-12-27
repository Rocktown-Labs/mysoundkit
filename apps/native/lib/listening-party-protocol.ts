/* oxlint-disable one-var, sort-vars */
/* eslint-disable one-var, sort-vars */
/**
 * Validation and payload helpers for scheduling native listening parties.
 */

export interface ListeningPartyProjectLike {
  readonly id: string;
  readonly projectType: string;
  readonly releaseDate?: null | string;
  readonly title: string;
}

export interface ListeningPartyFormInput {
  readonly description: string;
  readonly projectId: string;
  readonly scheduledAt: Date;
  readonly title: string;
}

export type ListeningPartyValidationField =
  | "description"
  | "project"
  | "schedule"
  | "title";

export interface ListeningPartyValidationIssue {
  readonly field: ListeningPartyValidationField;
  readonly message: string;
}

export const PARTY_PROJECT_TYPES = ["album", "ep", "mixtape"] as const;

export const filterPartyProjects = <T extends ListeningPartyProjectLike>(
  projects: readonly T[]
): T[] =>
  projects.filter((project) =>
    PARTY_PROJECT_TYPES.includes(
      project.projectType as (typeof PARTY_PROJECT_TYPES)[number]
    )
  );

export const partyDefaultTitle = (projectTitle?: null | string): string =>
  projectTitle?.trim() ? `${projectTitle.trim()} Premiere` : "Listening Party";

export const resolvePartyStartDate = ({
  fallback,
  now = new Date(),
  releaseDate,
}: {
  readonly fallback: Date;
  readonly now?: Date;
  readonly releaseDate?: null | string;
}): Date => {
  if (releaseDate) {
    const parsed = new Date(releaseDate);
    if (!Number.isNaN(parsed.getTime()) && parsed.getTime() > now.getTime()) {
      return parsed;
    }
  }
  return fallback;
};

export const defaultPartyFallbackDate = (now = new Date()): Date => {
  const next = new Date(now);
  next.setDate(next.getDate() + 1);
  next.setHours(19, 0, 0, 0);
  return next;
};

export const validateListeningParty = (
  input: ListeningPartyFormInput,
  now = new Date()
): ListeningPartyValidationIssue | null => {
  if (!input.projectId) {
    return {
      field: "project",
      message: "Choose an album, EP, or mixtape first.",
    };
  }
  const title = input.title.trim();
  if (!title) {
    return { field: "title", message: "Add a title for the party." };
  }
  if (title.length > 140) {
    return {
      field: "title",
      message: "Keep the party title under 140 characters.",
    };
  }
  if (input.description.trim().length > 2000) {
    return {
      field: "description",
      message: "Keep the description under 2,000 characters.",
    };
  }
  if (
    Number.isNaN(input.scheduledAt.getTime()) ||
    input.scheduledAt.getTime() <= now.getTime()
  ) {
    return {
      field: "schedule",
      message: "Schedule the party for a future date and time.",
    };
  }
  return null;
};

export const buildListeningPartyPayload = (input: ListeningPartyFormInput) => {
  const description = input.description.trim();

  return {
    ...(description ? { description } : {}),
    playbackMode: "programmed_release" as const,
    projectId: input.projectId,
    scheduledStartAt: input.scheduledAt.toISOString(),
    title: input.title.trim(),
  };
};

export const LISTENING_PARTY_STATUS_LABELS: Record<string, string> = {
  canceled: "Canceled",
  ended: "Ended",
  live: "Live",
  scheduled: "Scheduled",
};

export const canCancelListeningParty = (status: string): boolean =>
  status === "scheduled" || status === "live";

export const listeningPartyRoomId = (party: {
  readonly id: string;
  readonly liveRoomId?: null | string;
}): string => party.liveRoomId ?? party.id;
