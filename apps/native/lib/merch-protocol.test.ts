/* eslint-disable one-var, sort-vars */
import { describe, expect, it } from "vitest";

import {
  artworkDpiAtPosition,
  buildMerchDesignPayload,
  buildMerchDesignUpdatePayload,
  filterMerchCatalog,
  fitMerchArtwork,
  formatMerchPrice,
  isPublishedMerchDesign,
  merchBaseCostCents,
  merchCategory,
  merchDesignStatusLabel,
  merchEditorConfig,
  merchPlacementLabels,
  merchPrintAreaLabel,
  merchProductLabel,
  merchVariantColors,
  merchVariantSizes,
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

  it("groups catalog products by type and filters by category or search", () => {
    const products = [
      {
        brand: "Canvas",
        id: "tee",
        name: "Heavyweight Tee",
        printAreas: [area],
        retailMaxCents: 6000,
        retailMinCents: 2400,
        type: "TSHIRT",
      },
      {
        brand: "Flexfit",
        id: "cap",
        name: "Classic Cap",
        printAreas: [area],
        retailMaxCents: 4000,
        retailMinCents: 2000,
        type: "HAT",
      },
      {
        brand: null,
        id: "mug",
        name: "Mystery Item",
        printAreas: [area],
        retailMaxCents: 3000,
        retailMinCents: 1500,
        type: "MUG",
      },
      {
        brand: null,
        id: "fallback",
        name: "Tour Hoodie",
        printAreas: [area],
        retailMaxCents: 7000,
        retailMinCents: 4500,
        type: "UNKNOWN",
      },
    ];
    expect(merchCategory({ name: "Heavyweight Tee", type: "TSHIRT" })).toBe(
      "Apparel"
    );
    expect(merchCategory({ name: "Classic Cap", type: "HAT" })).toBe(
      "Accessories"
    );
    expect(merchCategory({ name: "Mystery Item", type: "MUG" })).toBe(
      "Home & living"
    );
    expect(merchCategory({ name: "Tour Hoodie", type: "UNKNOWN" })).toBe(
      "Apparel"
    );
    expect(
      filterMerchCatalog(products, { category: "Accessories", search: "" }).map(
        (product) => product.id
      )
    ).toEqual(["cap"]);
    expect(
      filterMerchCatalog(products, { category: null, search: "tee" }).map(
        (product) => product.id
      )
    ).toEqual(["tee"]);
    expect(
      filterMerchCatalog(products, { category: "Home & living", search: "cap" })
    ).toEqual([]);
  });

  it("derives catalog colors, sizes, placements, and base cost", () => {
    const variants = [
      {
        basePriceCents: 1800,
        catalogProductId: "tee",
        color: "Black",
        colorCode: "111111",
        id: "v1",
        inStock: true,
        name: "Tee",
        size: "M",
      },
      {
        basePriceCents: 1500,
        catalogProductId: "tee",
        color: "Black",
        colorCode: "111111",
        id: "v2",
        inStock: true,
        name: "Tee",
        size: "L",
      },
      {
        basePriceCents: 1400,
        catalogProductId: "tee",
        color: "White",
        colorCode: "FFFFFF",
        id: "v3",
        inStock: true,
        name: "Tee",
        size: "M",
      },
      {
        basePriceCents: 900,
        catalogProductId: "tee",
        color: "Navy",
        colorCode: "000080",
        id: "v4",
        inStock: false,
        name: "Tee",
        size: "XL",
      },
    ];
    expect(merchVariantColors(variants.filter((v) => v.inStock))).toEqual([
      { color: "Black", colorCode: "111111" },
      { color: "White", colorCode: "FFFFFF" },
    ]);
    expect(merchVariantSizes(variants.filter((v) => v.inStock))).toEqual([
      "M",
      "L",
    ]);
    expect(merchBaseCostCents(variants.filter((v) => v.inStock))).toBe(1400);
    expect(merchBaseCostCents([])).toBeNull();
    expect(
      merchPlacementLabels({
        id: "tee",
        name: "Tee",
        placements: [{ placement: "front" }, { other: "ignored" }],
        printAreas: [area, { ...area, placement: "back_print" }],
        retailMaxCents: 1,
        retailMinCents: 1,
      })
    ).toEqual(["Front", "Back Print"]);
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
