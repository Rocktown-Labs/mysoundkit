import { describe, expect, it } from "vitest";

import {
  PREMIUM_INCLUDED_SEATS,
  accountHomePathForAccount,
  fallbackBillingPlans,
  premiumPlanCodeForAccount,
  premiumSuccessPathForAccount,
} from "./pricing-flow";

describe("pricing flow", () => {
  it("keeps Premium as a five-seat included plan", () => {
    expect(PREMIUM_INCLUDED_SEATS).toBe(5);
  });

  it("uses the single Premium plan for every account type", () => {
    expect(premiumPlanCodeForAccount("artist")).toBe("soundkit_premium");
    expect(premiumPlanCodeForAccount("fan")).toBe("soundkit_premium");
    expect(premiumPlanCodeForAccount(null)).toBe("soundkit_premium");
  });

  it("offers only the single $14.99 Premium plan alongside the Free plans", () => {
    expect(
      fallbackBillingPlans.filter((plan) => plan.monthlyPriceCents > 0)
    ).toEqual([
      expect.objectContaining({
        code: "soundkit_premium",
        monthlyPriceCents: 1499,
        name: "SoundKit Premium",
      }),
    ]);
  });

  it("routes artists to the dashboard and fans to Explore after checkout", () => {
    expect(accountHomePathForAccount("artist")).toBe("/dashboard");
    expect(accountHomePathForAccount("fan")).toBe("/");
    expect(premiumSuccessPathForAccount("artist")).toBe("/dashboard");
    expect(premiumSuccessPathForAccount("fan")).toBe("/");
  });
});
