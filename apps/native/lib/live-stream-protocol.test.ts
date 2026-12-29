/* eslint-disable one-var, sort-vars */
import { describe, expect, it } from "vitest";

import {
  STREAM_VISIBILITY_OPTIONS,
  buildLiveStreamPayload,
  defaultStreamScheduleDate,
  resolveStreamError,
  streamStatusLabel,
  streamStatusTone,
  validateLiveStreamDetails,
} from "./live-stream-protocol";
import type { LiveStreamFormInput } from "./live-stream-protocol";

const now = new Date("2026-12-26T12:00:00.000Z"),
  future = new Date("2026-12-28T20:00:00.000Z"),
  past = new Date("2026-12-20T20:00:00.000Z"),
  baseForm: LiveStreamFormInput = {
    description: "  Behind the scenes.  ",
    genre: "Hip-Hop/Rap",
    scheduleMode: "asap",
    scheduledAt: null,
    source: "obs",
    title: "  Studio Session  ",
    visibility: "public",
  };

describe("native live stream protocol", () => {
  it("validates title, genre, notes, and scheduled timing", () => {
    expect(validateLiveStreamDetails(baseForm, now)).toBeNull();
    expect(
      validateLiveStreamDetails({ ...baseForm, title: "  " }, now)?.stepId
    ).toBe("details");
    expect(
      validateLiveStreamDetails({ ...baseForm, genre: "" }, now)?.stepId
    ).toBe("details");
    expect(
      validateLiveStreamDetails(
        { ...baseForm, description: "x".repeat(1001) },
        now
      )?.stepId
    ).toBe("notes");
    expect(
      validateLiveStreamDetails({ ...baseForm, scheduleMode: "scheduled" }, now)
        ?.stepId
    ).toBe("schedule");
    expect(
      validateLiveStreamDetails(
        { ...baseForm, scheduleMode: "scheduled", scheduledAt: past },
        now
      )?.stepId
    ).toBe("schedule");
    expect(
      validateLiveStreamDetails(
        { ...baseForm, scheduleMode: "scheduled", scheduledAt: future },
        now
      )
    ).toBeNull();
  });

  it("builds an immediate and scheduled stream payload", () => {
    expect(buildLiveStreamPayload(baseForm)).toEqual({
      description: "Behind the scenes.",
      genre: "Hip-Hop/Rap",
      kind: "stream",
      scheduleMode: "asap",
      source: "obs",
      title: "Studio Session",
      visibility: "public",
    });
    expect(
      buildLiveStreamPayload({
        ...baseForm,
        description: "  ",
        scheduleMode: "scheduled",
        scheduledAt: future,
        visibility: "unlisted",
      })
    ).toEqual({
      genre: "Hip-Hop/Rap",
      kind: "stream",
      scheduleMode: "scheduled",
      scheduledStartAt: "2026-12-28T20:00:00.000Z",
      source: "obs",
      title: "Studio Session",
      visibility: "unlisted",
    });
  });

  it("provides plain visibility options and a future default schedule", () => {
    expect(STREAM_VISIBILITY_OPTIONS.map((option) => option.value)).toEqual([
      "public",
      "unlisted",
      "private",
    ]);
    expect(defaultStreamScheduleDate(now).getTime()).toBeGreaterThan(
      now.getTime()
    );
  });

  it("labels stream states without vendor names", () => {
    expect(streamStatusLabel("waiting_for_ingest")).toBe("Waiting for encoder");
    expect(streamStatusLabel("connected")).toBe("Live");
    expect(streamStatusLabel("reconnecting")).toBe("Reconnecting");
    expect(streamStatusLabel("scheduled")).toBe("Scheduled");
    expect(streamStatusLabel(null)).toBe("Ready");
    expect(streamStatusTone("live")).toBe("live");
    expect(streamStatusTone("waiting_for_ingest")).toBe("pending");
    expect(streamStatusTone("idle")).toBe("muted");
  });

  it("turns setup failures into plain guidance", () => {
    expect(
      resolveStreamError(
        new Error(
          "Cloudflare Stream live inputs are not configured. Set CLOUDFLARE_ACCOUNT_ID."
        )
      )
    ).toContain("isn't configured on the server yet");
    expect(
      resolveStreamError(new Error("A SoundKit Premium subscription is required"))
    ).toContain("SoundKit Premium plan");
    expect(
      resolveStreamError(new Error("A Premium Artist subscription is required"))
    ).toContain("SoundKit Premium plan");
    expect(resolveStreamError(new Error("   "), "Fallback")).toBe("Fallback");
  });
});
