/* eslint-disable one-var, sort-vars */
import { describe, expect, it } from "vitest";

import {
  artworkDpiAtPosition,
  buildMerchDesignPayload,
  buildMerchDesignUpdatePayload,
  fitMerchArtwork,
  formatMerchPrice,
  isPublishedMerchDesign,
  merchDesignStatusLabel,
  merchEditorConfig,
  merchPrintAreaLabel,
  merchProductLabel,
  parsePriceToCents,
  supportedPrintAreas,
  validateMerchDesign,
  variantsForProduct,
} from "./merch-protocol";
import type { MerchDesignFormInput, MerchPrintArea } from "./merch-protocol";

const area: MerchPrintArea = {
    dpi: 150,
    height: 12,
    placement: "front",
    technique: "dtg",
    width: 12,
  },
  baseForm: MerchDesignFormInput = {
    artwork: {
      height: 3000,
      objectKey: "uploads/user_1/media/art.png",
      url: "https://media.example.com/uploads/user_1/media/art.png",
      width: 3000,
    },
    description: "  Heavyweight tee.  ",
    placement: "front",
    priceDollars: "32",
    printArea: area,
    productId: "prod_1",
    retailMaxCents: 6000,
    retailMinCents: 2400,
    technique: "dtg",
    title: "  Midnight Tee  ",
    variantIds: ["var_1", "var_2"],
  };

describe("native merch protocol", () => {
  it("fits artwork inside the print area and preserves aspect ratio", () => {
    const position = fitMerchArtwork(area, { height: 3000, width: 6000 });
    expect(position.width).toBeCloseTo(9.6, 5);
    expect(position.height).toBeCloseTo(4.8, 5);
    expect(position.left).toBeCloseTo(1.2, 5);
    expect(position.top).toBeCloseTo(3.6, 5);
    expect(
      artworkDpiAtPosition({ height: 3000, width: 6000 }, position)
    ).toBeCloseTo(625, 0);
  });

  it("filters supported print areas, variants, and labels", () => {
    expect(
      supportedPrintAreas({
        id: "p",
        name: "Tee",
        printAreas: [area, { ...area, technique: "embroidery" }],
        retailMaxCents: 6000,
        retailMinCents: 2400,
      })
    ).toEqual([area]);
    expect(
      variantsForProduct(
        [
          { catalogProductId: "prod_1", id: "1", inStock: true, name: "M" },
          { catalogProductId: "prod_1", id: "2", inStock: false, name: "L" },
          { catalogProductId: "prod_2", id: "3", inStock: true, name: "M" },
        ],
        "prod_1"
      ).map((variant) => variant.id)
    ).toEqual(["1"]);
    expect(
      merchProductLabel({
        brand: "Heavy",
        id: "p",
        name: "Tee",
        printAreas: [],
        retailMaxCents: 1,
        retailMinCents: 1,
      })
    ).toBe("Tee (Heavy)");
    expect(merchPrintAreaLabel(area)).toBe("Front - 12 x 12 px");
    expect(formatMerchPrice(3200)).toBe("$32.00");
    expect(parsePriceToCents("$32.50")).toBe(3250);
    expect(parsePriceToCents("abc")).toBeNull();
    expect(merchDesignStatusLabel("ready")).toBe("Ready");
    expect(merchDesignStatusLabel("draft")).toBe("Draft");
    expect(isPublishedMerchDesign({ status: "draft" })).toBe(false);
    expect(
      isPublishedMerchDesign({ publishedAt: "2026-01-01", status: "ready" })
    ).toBe(true);
  });

  it("validates title, artwork, DPI, variants, and price range", () => {
    expect(validateMerchDesign(baseForm)).toBeNull();
    expect(validateMerchDesign({ ...baseForm, title: " " })?.stepId).toBe(
      "details"
    );
    expect(validateMerchDesign({ ...baseForm, artwork: null })?.stepId).toBe(
      "artwork"
    );
    expect(
      validateMerchDesign({
        ...baseForm,
        artwork: {
          height: 400,
          objectKey: "uploads/artist/artwork.png",
          width: 400,
        },
      })?.message
    ).toContain("DPI");
    expect(validateMerchDesign({ ...baseForm, variantIds: [] })?.stepId).toBe(
      "price"
    );
    expect(
      validateMerchDesign({ ...baseForm, variantIds: ["var_1", "var_1"] })
        ?.stepId
    ).toBe("price");
    expect(
      validateMerchDesign({ ...baseForm, priceDollars: "12" })?.message
    ).toContain("$24.00");
    expect(
      validateMerchDesign({ ...baseForm, priceDollars: "99" })?.message
    ).toContain("$60.00");
  });

  it("builds create and update payloads with editor config", () => {
    const config = merchEditorConfig(baseForm);
    expect(config?.version).toBe(1);
    expect(config?.printArea).toEqual(area);
    expect(config?.variantIds).toEqual(["var_1", "var_2"]);

    const payload = buildMerchDesignPayload(baseForm);
    expect(payload).toMatchObject({
      description: "Heavyweight tee.",
      designFileObjectKey: "uploads/user_1/media/art.png",
      placement: "front",
      printfulCatalogProductId: "prod_1",
      retailPriceCents: 3200,
      technique: "dtg",
      title: "Midnight Tee",
    });
    expect(payload.editorConfig.position.width).toBeCloseTo(9.6, 5);

    const updatePayload = buildMerchDesignUpdatePayload(baseForm);
    expect(updatePayload).not.toHaveProperty("printfulCatalogProductId");
    expect(updatePayload).toMatchObject({ retailPriceCents: 3200 });
  });
});
