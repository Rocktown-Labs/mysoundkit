import {
  EP_LIMITS,
  PROJECT_MIN_TRACK_COUNT,
  formatRuntimeMs,
  getEpLimitIssue,
} from "@soundkit/env/release-rules";
import { describe, expect, it } from "vitest";

const MINUTE = 60 * 1000;

describe("EP release limits", () => {
  it("uses the agreed EP numbers everywhere", () => {
    expect(EP_LIMITS).toEqual({
      maxRuntimeMs: 35 * MINUTE,
      maxTracks: 7,
      minTracks: 2,
    });
    expect(PROJECT_MIN_TRACK_COUNT.ep).toBe(EP_LIMITS.minTracks);
  });

  it("requires at least 2 tracks and tells the artist to pick another type", () => {
    const issue = getEpLimitIssue({
      durationsMs: [3 * MINUTE],
      projectType: "ep",
    });

    expect(issue?.code).toBe("too_few_tracks");
    expect(issue?.message).toContain("Mixtape or Album");
  });

  it("blocks an EP over 7 tracks", () => {
    const issue = getEpLimitIssue({
      durationsMs: Array.from({ length: 8 }, () => 2 * MINUTE),
      projectType: "ep",
    });

    expect(issue?.code).toBe("too_many_tracks");
    expect(issue?.message).toContain("Mixtape or Album");
  });

  it("allows exactly 35 minutes and blocks one millisecond more", () => {
    expect(
      getEpLimitIssue({
        durationsMs: [20 * MINUTE, 15 * MINUTE],
        projectType: "ep",
      })
    ).toBeNull();

    const overIssue = getEpLimitIssue({
      durationsMs: [20 * MINUTE, 15 * MINUTE + 1],
      projectType: "ep",
    });

    expect(overIssue?.code).toBe("runtime_too_long");
    expect(overIssue?.message).toContain("35 minutes");
    expect(overIssue?.message).toContain("Mixtape or Album");
  });

  it("blocks the EP runtime check when any duration is unknown", () => {
    const issue = getEpLimitIssue({
      durationsMs: [20 * MINUTE, null],
      projectType: "ep",
    });

    expect(issue?.code).toBe("unknown_duration");
    expect(issue?.message).toContain("duration");
  });

  it("leaves albums, mixtapes, and singles unlimited", () => {
    const durationsMs = [
      ...Array.from({ length: 12 }, () => 10 * MINUTE),
      null as null,
    ];

    expect(getEpLimitIssue({ durationsMs, projectType: "album" })).toBeNull();
    expect(getEpLimitIssue({ durationsMs, projectType: "mixtape" })).toBeNull();
    expect(getEpLimitIssue({ durationsMs, projectType: "single" })).toBeNull();
  });

  it("formats runtime as M:SS and H:MM:SS", () => {
    expect(formatRuntimeMs(0)).toBe("0:00");
    expect(formatRuntimeMs(35 * MINUTE)).toBe("35:00");
    expect(formatRuntimeMs(65 * MINUTE + 5 * 1000)).toBe("1:05:05");
  });
});
