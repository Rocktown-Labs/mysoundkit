import { describe, expect, it } from "vitest";

import {
  CONFIGURED_PAID_PLAN_CODES,
  FREE_PLAN_CODES,
  isPremiumPlanCode,
} from "./plan-codes";
import { samplePlans } from "./sample-data";

describe("billing plan codes", () => {
  it("exposes only the single Premium plan for new purchases", () => {
    expect([...CONFIGURED_PAID_PLAN_CODES].toSorted()).toEqual([
      "soundkit_premium",
    ]);
    expect(CONFIGURED_PAID_PLAN_CODES.has("soundkit_premium_artist")).toBe(
      false
    );
    expect(CONFIGURED_PAID_PLAN_CODES.has("soundkit_premium_fan")).toBe(false);
    expect(CONFIGURED_PAID_PLAN_CODES.has("artist_team")).toBe(false);
    expect(CONFIGURED_PAID_PLAN_CODES.has("fan_family")).toBe(false);
    expect(CONFIGURED_PAID_PLAN_CODES.has("artist_lite_ads")).toBe(false);
  });

  it("still recognizes legacy Premium and team plan codes for entitlement", () => {
    expect(isPremiumPlanCode("soundkit_premium")).toBe(true);
    expect(isPremiumPlanCode("soundkit_premium_artist")).toBe(true);
    expect(isPremiumPlanCode("soundkit_premium_fan")).toBe(true);
    expect(isPremiumPlanCode("artist_premium")).toBe(true);
    expect(isPremiumPlanCode("listener_premium")).toBe(true);
    expect(isPremiumPlanCode("artist_team")).toBe(true);
    expect(isPremiumPlanCode("fan_family")).toBe(true);
    expect(isPremiumPlanCode("artist_free")).toBe(false);
    expect(isPremiumPlanCode(null)).toBe(false);
  });

  it("recognizes the two free plans", () => {
    expect([...FREE_PLAN_CODES].toSorted()).toEqual([
      "artist_free",
      "fan_free",
    ]);
  });

  it("advertises the single $14.99 Premium fallback catalog entry", () => {
    const paidPlans = samplePlans.filter((plan) => plan.monthlyPriceCents > 0);
    expect(paidPlans).toHaveLength(1);
    expect(paidPlans[0]).toMatchObject({
      audience: "all",
      code: "soundkit_premium",
      maxSeats: 5,
      monthlyPriceCents: 1499,
    });
  });
});
