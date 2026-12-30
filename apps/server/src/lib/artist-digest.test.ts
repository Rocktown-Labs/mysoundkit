/* eslint-disable one-var */
import { describe, expect, it } from "vitest";

import { digestPeriod, isDigestSendDay } from "./artist-digest";

const iso = (date: Date) => date.toISOString();

describe("digest scheduling", () => {
  it("sends weekly digests only on Monday UTC and monthly digests in the first three days", () => {
    expect(isDigestSendDay("weekly", new Date("2026-08-24T05:00:00Z"))).toBe(
      true
    );
    expect(isDigestSendDay("weekly", new Date("2026-08-25T05:00:00Z"))).toBe(
      false
    );
    expect(isDigestSendDay("monthly", new Date("2026-09-01T00:00:00Z"))).toBe(
      true
    );
    expect(isDigestSendDay("monthly", new Date("2026-09-03T23:59:59Z"))).toBe(
      true
    );
    expect(isDigestSendDay("monthly", new Date("2026-09-04T00:00:00Z"))).toBe(
      false
    );
  });

  it("covers the most recently completed Monday-Sunday week", () => {
    for (const now of [
      "2026-08-24T05:00:00Z",
      "2026-08-25T05:00:00Z",
      "2026-08-30T23:59:59Z",
    ]) {
      const period = digestPeriod("weekly", new Date(now));
      expect(iso(period.start)).toBe("2026-08-17T00:00:00.000Z");
      expect(iso(period.end)).toBe("2026-08-24T00:00:00.000Z");
    }

    const sunday = digestPeriod("weekly", new Date("2026-08-23T23:00:00Z"));
    expect(iso(sunday.start)).toBe("2026-08-10T00:00:00.000Z");
    expect(iso(sunday.end)).toBe("2026-08-17T00:00:00.000Z");
  });

  it("covers the previous calendar month for monthly digests", () => {
    const september = digestPeriod("monthly", new Date("2026-09-02T12:00:00Z"));
    expect(iso(september.start)).toBe("2026-08-01T00:00:00.000Z");
    expect(iso(september.end)).toBe("2026-09-01T00:00:00.000Z");

    const january = digestPeriod("monthly", new Date("2026-01-01T00:00:00Z"));
    expect(iso(january.start)).toBe("2025-12-01T00:00:00.000Z");
    expect(iso(january.end)).toBe("2026-01-01T00:00:00.000Z");

    const march = digestPeriod("monthly", new Date("2026-03-03T23:00:00Z"));
    expect(iso(march.start)).toBe("2026-02-01T00:00:00.000Z");
    expect(iso(march.end)).toBe("2026-03-01T00:00:00.000Z");
  });
});
