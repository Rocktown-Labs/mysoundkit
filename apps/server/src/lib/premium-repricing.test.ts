import { describe, expect, it } from "vitest";

import {
  buildRepricingDryRun,
  isLegacy2299CohortSubscription,
  selectLegacyCohortForRepricing,
} from "./premium-repricing";
import type { LegacyRepricingCandidate } from "./premium-repricing";

const candidate = (
  overrides: Partial<LegacyRepricingCandidate> = {}
): LegacyRepricingCandidate => ({
  billedAmountCents: 2299,
  plan: "soundkit_premium",
  premiumPriceVersionId: null,
  referenceId: "user-1",
  status: "active",
  stripeSubscriptionId: "sub_1",
  subscriptionId: "subscription-1",
  userId: "user-1",
  ...overrides,
});

describe("legacy $22.99 Premium cohort selection", () => {
  it("includes legacy split plans and unversioned old single-plan rows", () => {
    expect(isLegacy2299CohortSubscription(candidate())).toBe(true);
    expect(
      isLegacy2299CohortSubscription(
        candidate({
          billedAmountCents: null,
          plan: "soundkit_premium_artist",
        })
      )
    ).toBe(true);
    expect(
      isLegacy2299CohortSubscription(
        candidate({
          billedAmountCents: null,
          plan: "soundkit_premium_fan",
        })
      )
    ).toBe(true);
    expect(
      isLegacy2299CohortSubscription(
        candidate({
          plan: "listener_premium",
          premiumPriceVersionId: "version-old",
        })
      )
    ).toBe(true);
  });

  it("excludes new $14.99 single-plan subscribers and versioned $22.99 rows", () => {
    expect(
      isLegacy2299CohortSubscription(
        candidate({
          billedAmountCents: 1499,
          premiumPriceVersionId: "version-1499",
        })
      )
    ).toBe(false);
    expect(
      isLegacy2299CohortSubscription(
        candidate({
          billedAmountCents: 2299,
          premiumPriceVersionId: "version-2299",
        })
      )
    ).toBe(false);
    expect(
      isLegacy2299CohortSubscription(
        candidate({
          billedAmountCents: null,
          premiumPriceVersionId: "version-unknown",
        })
      )
    ).toBe(false);
  });

  it("selects only active or trialing candidates, with optional filters", () => {
    const selected = selectLegacyCohortForRepricing({
      candidates: [
        candidate({
          plan: "soundkit_premium_artist",
          subscriptionId: "subscription-b",
          userId: "user-b",
        }),
        candidate({
          plan: "soundkit_premium",
          subscriptionId: "subscription-a",
          userId: "user-a",
        }),
        candidate({
          billedAmountCents: 1499,
          plan: "soundkit_premium",
          premiumPriceVersionId: "version-1499",
          subscriptionId: "subscription-new",
          userId: "user-new",
        }),
        candidate({
          status: "canceled",
          subscriptionId: "subscription-canceled",
          userId: "user-canceled",
        }),
        candidate({
          plan: "soundkit_premium_fan",
          status: "trialing",
          subscriptionId: "subscription-trialing",
          userId: "user-trialing",
        }),
      ],
    });

    expect(selected.map((row) => row.subscriptionId)).toEqual([
      "subscription-a",
      "subscription-b",
      "subscription-trialing",
    ]);

    expect(
      selectLegacyCohortForRepricing({
        candidates: [
          candidate({ subscriptionId: "subscription-a", userId: "user-a" }),
          candidate({ subscriptionId: "subscription-b", userId: "user-b" }),
        ],
        subscriptionIds: ["subscription-b"],
      }).map((row) => row.subscriptionId)
    ).toEqual(["subscription-b"]);

    expect(
      selectLegacyCohortForRepricing({
        candidates: [
          candidate({ subscriptionId: "subscription-a", userId: "user-a" }),
          candidate({ subscriptionId: "subscription-b", userId: "user-b" }),
        ],
        userIds: ["user-a"],
      }).map((row) => row.subscriptionId)
    ).toEqual(["subscription-a"]);

    expect(
      selectLegacyCohortForRepricing({
        candidates: [
          candidate({ subscriptionId: "subscription-a", userId: null }),
        ],
        userIds: ["user-a"],
      })
    ).toEqual([]);
  });

  it("builds a dry-run plan targeting the active 1499 price version", () => {
    const preview = buildRepricingDryRun({
      candidates: [
        candidate({
          plan: "soundkit_premium_artist",
          subscriptionId: "subscription-legacy",
        }),
        candidate({ subscriptionId: "subscription-old" }),
      ],
      prorationBehavior: "create_prorations",
      targetPriceId: "price_1499",
      targetPriceVersionId: "version-1499",
      targetUnitAmountCents: 1499,
    });

    expect(preview).toMatchObject({
      candidateCount: 2,
      dryRun: true,
      prorationBehavior: "create_prorations",
    });
    expect(preview.candidates[0]).toMatchObject({
      currentBilledAmountCents: 2299,
      plan: "soundkit_premium_artist",
      subscriptionId: "subscription-legacy",
      targetBilledAmountCents: 1499,
      targetPriceId: "price_1499",
      targetPriceVersionId: "version-1499",
    });
  });

  it("treats explicit empty filters as matching no candidates", () => {
    const candidates = [
      candidate({ subscriptionId: "subscription-a", userId: "user-a" }),
    ];
    expect(
      selectLegacyCohortForRepricing({ candidates, subscriptionIds: [] })
    ).toEqual([]);
    expect(selectLegacyCohortForRepricing({ candidates, userIds: [] })).toEqual(
      []
    );
  });
});
