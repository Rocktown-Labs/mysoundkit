import { describe, expect, it } from "vitest";

import {
  extractStripeSubscriptionPrice,
  selectActivePremiumPriceVersion,
} from "@soundkit/auth/premium-pricing";

import {
  calculateCreatorAllocationCents,
  resolveSubscriptionBilledAmountCents,
} from "./premium-pricing";

describe("creator pool allocation math", () => {
  it("funds $3.00 for a $14.99 membership and $4.60 for a $22.99 membership", () => {
    expect(calculateCreatorAllocationCents({ billedAmountCents: 1499 })).toBe(
      300
    );
    expect(calculateCreatorAllocationCents({ billedAmountCents: 2299 })).toBe(
      460
    );
  });

  it("enforces the $2.50 floor and $5.00 cap from configuration", () => {
    expect(calculateCreatorAllocationCents({ billedAmountCents: 500 })).toBe(
      250
    );
    expect(calculateCreatorAllocationCents({ billedAmountCents: 1000 })).toBe(
      250
    );
    expect(calculateCreatorAllocationCents({ billedAmountCents: 5000 })).toBe(
      500
    );
    expect(calculateCreatorAllocationCents({ billedAmountCents: 50_000 })).toBe(
      500
    );
  });

  it("uses configured basis points, floor, and cap", () => {
    expect(
      calculateCreatorAllocationCents({
        billedAmountCents: 1499,
        creatorAllocationCapCents: 1000,
        creatorAllocationFloorCents: 100,
        creatorShareBasisPoints: 2500,
      })
    ).toBe(375);
    expect(
      calculateCreatorAllocationCents({
        billedAmountCents: 1499,
        creatorAllocationCapCents: 300,
        creatorAllocationFloorCents: 100,
        creatorShareBasisPoints: 2500,
      })
    ).toBe(300);
    expect(
      calculateCreatorAllocationCents({
        billedAmountCents: 10_000,
        creatorAllocationCapCents: 900,
        creatorAllocationFloorCents: 250,
        creatorShareBasisPoints: 1000,
      })
    ).toBe(900);
  });

  it("funds nothing for non-positive or invalid billed amounts", () => {
    expect(calculateCreatorAllocationCents({ billedAmountCents: 0 })).toBe(0);
    expect(calculateCreatorAllocationCents({ billedAmountCents: -1499 })).toBe(
      0
    );
    expect(
      calculateCreatorAllocationCents({
        billedAmountCents: Number.NaN,
      })
    ).toBe(0);
  });
});

describe("subscription billed amount resolution", () => {
  it("always prefers the stored actual billed amount", () => {
    expect(
      resolveSubscriptionBilledAmountCents({
        activePremiumPriceVersionCents: 1499,
        billedAmountCents: 2299,
        planCatalogMonthlyPriceCents: 1499,
        planCode: "soundkit_premium",
        priceVersionUnitAmountCents: 1499,
      })
    ).toBe(2299);
    expect(
      resolveSubscriptionBilledAmountCents({
        activePremiumPriceVersionCents: 1499,
        billedAmountCents: 1499,
        planCatalogMonthlyPriceCents: 2299,
        planCode: "soundkit_premium_artist",
        priceVersionUnitAmountCents: 2299,
      })
    ).toBe(1499);
  });

  it("treats a stored zero (grant or 100% promotion) as authoritative", () => {
    expect(
      resolveSubscriptionBilledAmountCents({
        activePremiumPriceVersionCents: 1499,
        billedAmountCents: 0,
        planCatalogMonthlyPriceCents: 1499,
        planCode: "soundkit_premium",
        priceVersionUnitAmountCents: 1499,
      })
    ).toBe(0);
  });

  it("derives the gross from the subscription price version or catalog", () => {
    expect(
      resolveSubscriptionBilledAmountCents({
        activePremiumPriceVersionCents: 1499,
        billedAmountCents: null,
        planCatalogMonthlyPriceCents: 1499,
        planCode: "soundkit_premium",
        priceVersionUnitAmountCents: 1699,
      })
    ).toBe(1699);
    expect(
      resolveSubscriptionBilledAmountCents({
        activePremiumPriceVersionCents: 1499,
        billedAmountCents: null,
        planCatalogMonthlyPriceCents: 1499,
        planCode: "soundkit_premium",
        priceVersionUnitAmountCents: null,
      })
    ).toBe(1499);
  });

  it("falls back to the active single-plan version, then $14.99, and legacy $22.99", () => {
    expect(
      resolveSubscriptionBilledAmountCents({
        activePremiumPriceVersionCents: 1699,
        billedAmountCents: null,
        planCatalogMonthlyPriceCents: null,
        planCode: "soundkit_premium",
        priceVersionUnitAmountCents: null,
      })
    ).toBe(1699);
    expect(
      resolveSubscriptionBilledAmountCents({
        activePremiumPriceVersionCents: null,
        billedAmountCents: null,
        planCatalogMonthlyPriceCents: null,
        planCode: "soundkit_premium",
        priceVersionUnitAmountCents: null,
      })
    ).toBe(1499);
    expect(
      resolveSubscriptionBilledAmountCents({
        activePremiumPriceVersionCents: 1499,
        billedAmountCents: null,
        planCatalogMonthlyPriceCents: null,
        planCode: "soundkit_premium_artist",
        priceVersionUnitAmountCents: null,
      })
    ).toBe(2299);
  });
});

  const version = ({
  effectiveFrom,
  effectiveTo = null,
  id,
  isActive = true,
  planCode = "soundkit_premium",
  unitAmountCents = 1499,
}: {
  effectiveFrom: Date;
  effectiveTo?: Date | null;
  id: string;
  isActive?: boolean;
  planCode?: string;
  unitAmountCents?: number;
}) => ({
  effectiveFrom,
  effectiveTo,
  id,
  isActive,
  planCode,
  unitAmountCents,
});

describe("active Premium price version selection", () => {
  it("selects the newest active version effective at the requested date", () => {
    const versions = [
      version({
        effectiveFrom: new Date("2026-01-01T00:00:00Z"),
        effectiveTo: new Date("2026-06-01T00:00:00Z"),
        id: "old",
        unitAmountCents: 2299,
      }),
      version({
        effectiveFrom: new Date("2026-06-01T00:00:00Z"),
        id: "new",
        unitAmountCents: 1499,
      }),
      version({
        effectiveFrom: new Date("2026-12-01T00:00:00Z"),
        id: "future",
        unitAmountCents: 1699,
      }),
      version({
        effectiveFrom: new Date("2025-01-01T00:00:00Z"),
        id: "inactive",
        isActive: false,
      }),
      version({
        effectiveFrom: new Date("2025-01-01T00:00:00Z"),
        id: "legacy-plan",
        planCode: "soundkit_premium_artist",
      }),
    ];

    expect(
      selectActivePremiumPriceVersion(
        versions,
        new Date("2026-03-15T00:00:00Z")
      )?.id
    ).toBe("old");
    expect(
      selectActivePremiumPriceVersion(
        versions,
        new Date("2026-07-01T00:00:00Z")
      )?.id
    ).toBe("new");
    expect(
      selectActivePremiumPriceVersion(
        versions,
        new Date("2027-01-01T00:00:00Z")
      )?.id
    ).toBe("future");
  });

  it("returns null when no version is effective", () => {
    const futureVersions = [
      version({
        effectiveFrom: new Date("2026-12-01T00:00:00Z"),
        id: "future",
      }),
    ];
    expect(
      selectActivePremiumPriceVersion(
        futureVersions,
        new Date("2026-07-01T00:00:00Z")
      )
    ).toBeNull();
  });
});

describe("Stripe subscription price extraction", () => {
  it("reads unit_amount and legacy amount snapshots", () => {
    expect(
      extractStripeSubscriptionPrice({
        items: {
          data: [
            {
              price: { id: "price_1499", unit_amount: 1499 },
            },
          ],
        },
      })
    ).toEqual({ priceId: "price_1499", unitAmountCents: 1499 });

    expect(
      extractStripeSubscriptionPrice({
        items: {
          data: [
            {
              plan: { amount: 2299, id: "price_2299" },
            },
          ],
        },
      })
    ).toEqual({ priceId: "price_2299", unitAmountCents: 2299 });
  });

  it("returns null without a Stripe price id", () => {
    expect(extractStripeSubscriptionPrice(null)).toBeNull();
    expect(
      extractStripeSubscriptionPrice({ items: { data: [] } })
    ).toBeNull();
    expect(
      extractStripeSubscriptionPrice({
        items: { data: [{ price: { unit_amount: 1499 } }] },
      })
    ).toBeNull();
  });
});
