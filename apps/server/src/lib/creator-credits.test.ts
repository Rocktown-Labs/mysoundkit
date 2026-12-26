import { describe, expect, it } from "vitest";

import { resolveCollaboratorAssignments } from "./creator-credits";

const creator = {
  email: "maya@example.com",
  name: "Maya Rivers",
  userId: "user-creator",
};

describe("resolveCollaboratorAssignments", () => {
  it("auto-adds the creator as Performer with no writer credit by default", () => {
    const rows = resolveCollaboratorAssignments(
      [{ name: "Nia Rivers", role: "producer", userId: "user-2" }],
      creator
    );

    expect(rows).toEqual([
      {
        inviteEmail: "maya@example.com",
        role: "performer",
        splitBps: null,
        userId: "user-creator",
      },
      {
        inviteEmail: null,
        role: "producer",
        splitBps: null,
        userId: "user-2",
      },
    ]);
  });

  it("expands alsoCreditAsWriter and avoids duplicate writer rows", () => {
    const rows = resolveCollaboratorAssignments(
      [
        {
          alsoCreditAsWriter: true,
          name: "Maya Rivers",
          role: "performer",
          userId: "user-creator",
        },
        {
          name: "Maya Rivers",
          role: "songwriter",
          userId: "user-creator",
        },
        {
          alsoCreditAsWriter: true,
          name: "Ari Guest",
          role: "featured_artist",
          userId: "user-2",
        },
      ],
      creator
    );

    expect(rows.map((row) => `${row.role}:${row.userId}`)).toEqual([
      "performer:user-creator",
      "songwriter:user-creator",
      "featured_artist:user-2",
      "songwriter:user-2",
    ]);
  });

  it("credits creator as writer by default when the payload has no collaborators", () => {
    const rows = resolveCollaboratorAssignments([], creator, {
      defaultAlsoCreditAsWriter: true,
    });

    expect(rows.map((row) => row.role)).toEqual(["performer", "songwriter"]);
    expect(rows.every((row) => row.userId === "user-creator")).toBe(true);
  });

  it("dedupes repeated role and identity entries", () => {
    const rows = resolveCollaboratorAssignments(
      [
        {
          name: "Maya Rivers",
          role: "performer",
          userId: "user-creator",
        },
        {
          name: "Maya Rivers",
          role: "performer",
          userId: "user-creator",
        },
        {
          inviteEmail: "NIA@example.com",
          name: "Nia",
          role: "producer",
        },
        {
          inviteEmail: "nia@example.com",
          name: "Nia again",
          role: "producer",
        },
      ],
      creator
    );

    expect(rows).toHaveLength(2);
    expect(rows.map((row) => row.role)).toEqual(["performer", "producer"]);
  });
});
