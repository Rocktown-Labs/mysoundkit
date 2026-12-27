/* eslint-disable one-var, sort-vars */
/**
 * Creator auto-credit and collaborator de-duplication shared by track and
 * project creation/update routes.
 */

export type CollaboratorRole =
  | "artist"
  | "engineer"
  | "family_member"
  | "featured_artist"
  | "manager"
  | "marketing"
  | "performer"
  | "producer"
  | "social_media_manager"
  | "songwriter"
  | "vocalist";

export interface CreatorIdentity {
  readonly email?: null | string;
  readonly name?: null | string;
  readonly userId: string;
}

export interface CollaboratorCreditInput {
  readonly alsoCreditAsWriter?: boolean;
  readonly inviteEmail?: string;
  readonly name?: string;
  readonly role: CollaboratorRole;
  readonly splitBps?: number;
  readonly userId?: string;
}

export interface ResolvedCollaboratorAssignment {
  readonly inviteEmail: string | null;
  readonly role: CollaboratorRole;
  readonly splitBps: number | null;
  readonly userId: string | null;
}

const trimmedOrNull = (value?: null | string) => {
  const trimmed = value?.trim();

  return trimmed || null;
};

const creditIdentityKey = (credit: CollaboratorCreditInput): null | string => {
  if (credit.userId) {
    return `user:${credit.userId}`;
  }

  const email = trimmedOrNull(credit.inviteEmail)?.toLowerCase();

  if (email) {
    return `email:${email}`;
  }

  const name = trimmedOrNull(credit.name)?.toLowerCase();

  return name ? `name:${name}` : null;
};

interface NormalizedCredit extends CollaboratorCreditInput {
  readonly identityKey: string;
}

const normalizeCredits = (
  collaborators: readonly CollaboratorCreditInput[]
): NormalizedCredit[] => {
  const seen = new Set<string>(),
    normalized: NormalizedCredit[] = [];

  for (const credit of collaborators) {
    const identityKey = creditIdentityKey(credit);

    if (!identityKey) {
      continue;
    }

    const { role } = credit,
      dedupeKey = `${role}:${identityKey}`;

    if (!role || seen.has(dedupeKey)) {
      continue;
    }

    seen.add(dedupeKey);
    normalized.push({
      ...credit,
      identityKey,
      inviteEmail: trimmedOrNull(credit.inviteEmail) ?? undefined,
      name: trimmedOrNull(credit.name) ?? undefined,
      role,
    });
  }

  return normalized;
};

/**
 * Resolves collaborator credits for persistence:
 * 1. de-duplicates repeated role + identity entries,
 * 2. always credits the signed-in creator as a Performer (adding it when the
 *    payload omitted it),
 * 3. expands `alsoCreditAsWriter` into a separate songwriter row unless that
 *    person already has an explicit songwriter credit.
 */
export const resolveCollaboratorAssignments = (
  collaborators: readonly CollaboratorCreditInput[],
  creator: CreatorIdentity,
  { defaultAlsoCreditAsWriter = false } = {}
): ResolvedCollaboratorAssignment[] => {
  const normalized = normalizeCredits(collaborators),
    hasCreatorPerformer = normalized.some(
      (credit) =>
        credit.role === "performer" && credit.userId === creator.userId
    );

  if (!hasCreatorPerformer) {
    const creatorEmail = trimmedOrNull(creator.email) ?? undefined,
      creatorName = trimmedOrNull(creator.name) ?? "Me";

    normalized.unshift({
      ...(defaultAlsoCreditAsWriter ? { alsoCreditAsWriter: true } : {}),
      ...(creatorEmail ? { inviteEmail: creatorEmail } : {}),
      identityKey: `user:${creator.userId}`,
      name: creatorName,
      role: "performer",
      userId: creator.userId,
    });
  }

  const explicitWriterKeys = new Set(
      normalized
        .filter((credit) => credit.role === "songwriter")
        .map((credit) => credit.identityKey)
    ),
    assignments: ResolvedCollaboratorAssignment[] = [],
    emitted = new Set<string>(),
    pushAssignment = (credit: NormalizedCredit) => {
      const key = `${credit.role}:${credit.identityKey}`;

      if (emitted.has(key)) {
        return;
      }

      emitted.add(key);
      assignments.push({
        inviteEmail: credit.inviteEmail ?? null,
        role: credit.role,
        splitBps: credit.splitBps ?? null,
        userId: credit.userId ?? null,
      });
    };

  for (const credit of normalized) {
    pushAssignment(credit);

    if (
      credit.alsoCreditAsWriter &&
      credit.role !== "songwriter" &&
      !explicitWriterKeys.has(credit.identityKey)
    ) {
      pushAssignment({
        ...credit,
        alsoCreditAsWriter: undefined,
        role: "songwriter",
      });
    }
  }

  return assignments;
};

/** Keeps track credit replacement anchored to the track owner, not the editor. */
export const resolveTrackOwnerCollaboratorAssignments = (
  collaborators: readonly CollaboratorCreditInput[],
  ownerUserId: string
): ResolvedCollaboratorAssignment[] =>
  resolveCollaboratorAssignments(collaborators, {
    userId: ownerUserId,
  });
