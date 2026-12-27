/* eslint-disable one-var, sort-vars */
import { describe, expect, it } from "vitest";

import {
  buildListeningPartyPayload,
  canCancelListeningParty,
  defaultPartyFallbackDate,
  filterPartyProjects,
  listeningPartyRoomId,
  partyDefaultTitle,
  resolvePartyStartDate,
  validateListeningParty,
} from "./listening-party-protocol";
import type { ListeningPartyFormInput } from "./listening-party-protocol";

const now = new Date("2026-12-26T12:00:00.000Z"),
  future = new Date("2026-12-28T19:00:00.000Z"),
  past = new Date("2026-12-20T19:00:00.000Z"),
  baseForm: ListeningPartyFormInput = {
    description: "  Come listen early.  ",
    projectId: "project_1",
    scheduledAt: future,
    title: "  Midnight EP Premiere  ",
  };

describe("native listening party protocol", () => {
  it("filters eligible multi-track projects and builds default titles", () => {
    expect(
      filterPartyProjects([
        { id: "1", projectType: "album", title: "Album" },
        { id: "2", projectType: "single", title: "Single" },
        { id: "3", projectType: "ep", title: "EP" },
        { id: "4", projectType: "mixtape", title: "Mixtape" },
      ]).map((project) => project.id)
    ).toEqual(["1", "3", "4"]);
    expect(partyDefaultTitle("Midnight EP")).toBe("Midnight EP Premiere");
    expect(partyDefaultTitle("")).toBe("Listening Party");
  });

  it("prefers a future project release date over the fallback", () => {
    const fallback = defaultPartyFallbackDate(now);
    expect(fallback.getTime()).toBeGreaterThan(now.getTime());
    expect(
      resolvePartyStartDate({
        fallback,
        now,
        releaseDate: "2027-01-05T18:00:00.000Z",
      }).toISOString()
    ).toBe("2027-01-05T18:00:00.000Z");
    expect(
      resolvePartyStartDate({ fallback, now, releaseDate: past.toISOString() })
    ).toBe(fallback);
    expect(resolvePartyStartDate({ fallback, now })).toBe(fallback);
  });

  it("validates project, title, description, and future schedule", () => {
    expect(validateListeningParty(baseForm, now)).toBeNull();
    expect(
      validateListeningParty({ ...baseForm, projectId: "" }, now)?.field
    ).toBe("project");
    expect(
      validateListeningParty({ ...baseForm, title: "  " }, now)?.field
    ).toBe("title");
    expect(
      validateListeningParty({ ...baseForm, scheduledAt: past }, now)?.field
    ).toBe("schedule");
    expect(
      validateListeningParty(
        { ...baseForm, description: "x".repeat(2001) },
        now
      )?.field
    ).toBe("description");
  });

  it("builds the programmed release payload", () => {
    expect(buildListeningPartyPayload(baseForm)).toEqual({
      description: "Come listen early.",
      playbackMode: "programmed_release",
      projectId: "project_1",
      scheduledStartAt: "2026-12-28T19:00:00.000Z",
      title: "Midnight EP Premiere",
    });
    expect(
      buildListeningPartyPayload({ ...baseForm, description: "   " })
    ).not.toHaveProperty("description");
  });

  it("tracks cancelable states and the live room id", () => {
    expect(canCancelListeningParty("scheduled")).toBe(true);
    expect(canCancelListeningParty("live")).toBe(true);
    expect(canCancelListeningParty("ended")).toBe(false);
    expect(listeningPartyRoomId({ id: "party_1", liveRoomId: "room_9" })).toBe(
      "room_9"
    );
    expect(listeningPartyRoomId({ id: "party_1", liveRoomId: null })).toBe(
      "party_1"
    );
  });
});
