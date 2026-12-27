/* eslint-disable one-var, sort-vars */
import { afterEach, describe, expect, it, vi } from "vitest";

import {
  FALLBACK_BATTLE_GENRES,
  battleFormatLabel,
  buildBattleChallengePayload,
  normaliseOpponentUsername,
  resolveBattleGenreOptions,
  validateBattleChallenge,
} from "./battle-protocol";
import type { BattleChallengeFormInput } from "./battle-protocol";

const baseForm: BattleChallengeFormInput = {
  date: null,
  format: "best_of_5",
  genre: "hip-hop-rap",
  message: "  Lets run it  ",
  opponentUsername: "  @maya  ",
  time: null,
};

afterEach(() => {
  vi.useRealTimers();
});

describe("native battle protocol", () => {
  it("normalises usernames and formats", () => {
    expect(normaliseOpponentUsername("  @@Maya ")).toBe("Maya");
    expect(battleFormatLabel("best_of_3")).toBe("Best of 3 (3 tracks)");
    expect(battleFormatLabel("custom")).toBe("custom");
  });

  it("validates opponent, genre, format, and optional schedule", () => {
    expect(validateBattleChallenge(baseForm)).toBeNull();
    expect(
      validateBattleChallenge({ ...baseForm, opponentUsername: "@" })?.field
    ).toBe("opponent");
    expect(validateBattleChallenge({ ...baseForm, genre: "" })?.field).toBe(
      "genre"
    );
    expect(
      validateBattleChallenge({
        ...baseForm,
        date: new Date("2027-01-10T12:00:00.000Z"),
      })?.field
    ).toBe("schedule");
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2027-01-10T12:00:00.000Z"));
    expect(
      validateBattleChallenge({
        ...baseForm,
        date: new Date("2027-01-09T12:00:00.000Z"),
        time: new Date("2027-01-09T10:00:00.000Z"),
      })?.message
    ).toContain("future");
  });

  it("builds a payload with optional message and schedule", () => {
    expect(buildBattleChallengePayload(baseForm)).toEqual({
      format: "best_of_5",
      genre: "hip-hop-rap",
      message: "Lets run it",
      opponentUsername: "maya",
    });

    const date = new Date(2027, 0, 10, 8, 0, 0),
      time = new Date(2027, 0, 1, 19, 30, 0),
      payload = buildBattleChallengePayload({
        ...baseForm,
        date,
        message: "  ",
        time,
      });

    expect(payload).not.toHaveProperty("message");
    expect(payload.proposedDate).toBe(
      new Date(2027, 0, 10, 19, 30, 0).toISOString()
    );
    expect(payload.proposedTimeLabel).toBeTruthy();
  });

  it("resolves genre options from the API with a bundled fallback", () => {
    expect(resolveBattleGenreOptions()).toEqual([...FALLBACK_BATTLE_GENRES]);
    expect(
      resolveBattleGenreOptions([
        { name: "Hip-Hop/Rap", slug: "hip-hop-rap" },
        { name: "Afrobeats" },
        { name: "" },
      ])
    ).toEqual([
      { label: "Hip-Hop/Rap", value: "hip-hop-rap" },
      { label: "Afrobeats", value: "afrobeats" },
    ]);
  });
});
