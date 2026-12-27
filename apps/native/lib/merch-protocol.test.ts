/* eslint-disable one-var, sort-vars */
import { describe, expect, it } from "vitest";

import {
  artworkDpiAtPosition,
  buildMerchDesignPayload,
  buildMerchDesignUpdatePayload,
  buildMerchProductRows,
  clampMerchPosition,
  dragMerchPosition,
  estimatedMerchProceedsCents,
  filterMerchCatalog,
  filterMerchProductRows,
  fitMerchArtwork,
  formatMerchPrice,
  formatMerchPriceRange,
  isMerchDesignLocked,
  isPublishedMerchDesign,
  merchActiveColorKeys,
  merchActiveSizeKeys,
  merchBaseCostCents,
  merchCategory,
  merchColorGroups,
  merchColorKey,
  merchDesignMockupsReady,
  merchDesignPublishAction,
  merchDesignReviewStatusLabel,
  merchDesignStatusLabel,
  merchEditorConfig,
  merchGroupVariantIds,
  merchMediaFormatLabel,
  merchPlacementLabels,
  merchPrintAreaLabel,
  merchPrintAreaSummary,
  merchProductLabel,
  merchSelectionSummary,
  merchSizeGroups,
  merchSizeKey,
  merchSwatchColor,
  merchVariantColors,
  merchVariantSizes,
  nudgeMerchPosition,
  paginateMerchProductRows,
  parseMerchEditorConfig,
  parsePriceToCents,
  resizeMerchPosition,
  setMerchColorIncluded,
  setMerchSizeIncluded,
  supportedPrintAreas,
  toggleMerchVariantSelection,
  updateMerchPositionField,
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
    expect(merchPrintAreaLabel(area)).toBe("Front - 12 x 12 in");
    expect(merchPrintAreaSummary(area)).toBe(
      "Front · 12 x 12 in · 150 DPI minimum"
    );
    expect(formatMerchPrice(3200)).toBe("$32.00");
    expect(formatMerchPrice(-400)).toBe("-$4.00");
    expect(formatMerchPriceRange(900, 1400)).toBe("$9.00 to $14.00");
    expect(formatMerchPriceRange(1400, 1400)).toBe("$14.00");
    expect(merchSwatchColor("#111111")).toBe("#111111");
    expect(merchSwatchColor("not-a-color")).toBeNull();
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

  it("clamps dragged, resized, and nudged artwork inside the print area", () => {
    const fitted = fitMerchArtwork(area, { height: 3000, width: 6000 });
    expect(
      clampMerchPosition({ height: 40, left: -5, top: 20, width: 40 }, area)
    ).toEqual({ height: 12, left: 0, top: 0, width: 12 });

    const resized = resizeMerchPosition(
      fitted,
      area,
      { height: 3000, width: 6000 },
      20
    );
    expect(resized.width).toBe(12);
    expect(resized.height).toBeCloseTo(6, 5);
    expect(resized.left).toBe(0);

    const dragged = dragMerchPosition(
      fitted,
      area,
      { x: 100, y: -100 },
      { height: 200, width: 200 }
    );
    expect(dragged.left).toBeCloseTo(2.4, 5);
    expect(dragged.top).toBe(0);

    const fieldUpdated = updateMerchPositionField(
      fitted,
      area,
      { height: 3000, width: 6000 },
      "width",
      4
    );
    expect(fieldUpdated.width).toBe(4);
    expect(fieldUpdated.height).toBeCloseTo(2, 5);
    expect(
      updateMerchPositionField(
        fitted,
        area,
        { height: 3000, width: 6000 },
        "left",
        99
      ).left
    ).toBeCloseTo(2.4, 5);

    const nudged = nudgeMerchPosition(fitted, area, "right", 0.5);
    expect(nudged.left).toBeCloseTo(1.7, 5);
    expect(nudged.top).toBeCloseTo(3.6, 5);
  });

  it("uses the custom position in the editor config and payload", () => {
    const position = {
      height: 6,
      left: 2,
      top: 3,
      width: 6,
    };
    const config = merchEditorConfig({ ...baseForm, position });
    expect(config?.position).toEqual(position);
    expect(
      buildMerchDesignPayload({ ...baseForm, position }).editorConfig.position
    ).toEqual(position);
    expect(parseMerchEditorConfig(config)).toEqual(config);
    expect(parseMerchEditorConfig({ version: 1 })).toBeNull();
    expect(parseMerchEditorConfig(null)).toBeNull();
  });

  it("tracks color group inclusion with partial states and the 250 cap", () => {
    const available = [
      {
        catalogProductId: "tee",
        color: "Black",
        colorCode: "111111",
        id: "v1",
        inStock: true,
        name: "Tee Black M",
      },
      {
        catalogProductId: "tee",
        color: "Black",
        colorCode: "111111",
        id: "v2",
        inStock: true,
        name: "Tee Black L",
      },
      {
        catalogProductId: "tee",
        color: null,
        id: "v3",
        inStock: true,
        name: "Tee Default",
      },
    ];
    const groups = merchColorGroups(available, ["v1"]);
    expect(
      groups.map((group) => [group.color, group.state, group.selectedCount])
    ).toEqual([
      ["Black", "partial", 1],
      ["Default", "none", 0],
    ]);
    expect(merchColorGroups(available, ["v1", "v2"])[0]?.state).toBe("all");

    const included = setMerchColorIncluded(
      available,
      ["v1"],
      "v1",
      "Black",
      true
    );
    expect(included.variantIds).toEqual(["v1", "v2"]);
    expect(included.previewVariant).toBe("v1");

    const excluded = setMerchColorIncluded(
      available,
      ["v1", "v2", "v3"],
      "v1",
      "Black",
      false
    );
    expect(excluded.variantIds).toEqual(["v3"]);
    expect(excluded.previewVariant).toBe("v3");

    const many = Array.from({ length: 250 }, (_, index) => ({
      catalogProductId: "tee",
      color: "Black",
      id: `v${index}`,
      inStock: true,
      name: `Variant ${index}`,
    }));
    const capped = setMerchColorIncluded(
      many,
      many.map((variant) => variant.id),
      "v0",
      "Black",
      true
    );
    expect(capped.variantIds).toHaveLength(250);
    expect(
      toggleMerchVariantSelection(
        many.map((variant) => variant.id),
        "extra",
        true
      ).error
    ).toContain("250");
    expect(toggleMerchVariantSelection(["v1"], "v2", true).variantIds).toEqual([
      "v1",
      "v2",
    ]);
    expect(
      toggleMerchVariantSelection(["v1", "v2"], "v1", false).variantIds
    ).toEqual(["v2"]);
  });

  it("groups sizes, toggles size inclusion, and summarizes selections", () => {
    const available = [
      {
        catalogProductId: "tee",
        color: "Black",
        id: "v1",
        inStock: true,
        name: "Tee Black M",
        size: "M",
      },
      {
        catalogProductId: "tee",
        color: "White",
        id: "v2",
        inStock: true,
        name: "Tee White M",
        size: "M",
      },
      {
        catalogProductId: "tee",
        color: "Black",
        id: "v3",
        inStock: true,
        name: "Tee Black L",
        size: "L",
      },
      {
        catalogProductId: "tee",
        color: "Black",
        id: "v4",
        inStock: true,
        name: "Tee Black One size",
        size: null,
      },
    ];
    expect(merchSizeKey({ size: " XL " })).toBe("XL");
    expect(merchSizeKey({ size: null })).toBe("One size");

    const groups = merchSizeGroups(available, ["v1"]);
    expect(
      groups.map((group) => [group.size, group.state, group.selectedCount])
    ).toEqual([
      ["M", "partial", 1],
      ["L", "none", 0],
      ["One size", "none", 0],
    ]);

    expect(merchSelectionSummary(groups, "size", "sizes")).toBe(
      "1 size selected"
    );
    const allSizeGroups = merchSizeGroups(available, ["v1", "v2", "v3", "v4"]),
      noSizeGroups = merchSizeGroups(available, []),
      singleSizeGroups = merchSizeGroups(available.slice(0, 1), ["v1"]);
    expect(merchSelectionSummary(allSizeGroups, "size", "sizes")).toBe(
      "All sizes"
    );
    expect(merchSelectionSummary(noSizeGroups, "size", "sizes")).toBe(
      "No sizes selected"
    );
    expect(merchSelectionSummary(singleSizeGroups, "size", "sizes")).toBe(
      "1 size"
    );
    expect(merchSelectionSummary([], "size", "sizes")).toBe(
      "No sizes available"
    );

    const included = setMerchSizeIncluded(available, ["v3"], "v3", "M", true);
    expect(included.variantIds).toEqual(["v3", "v1"]);
    expect(included.previewVariant).toBe("v1");

    const excluded = setMerchSizeIncluded(
      available,
      ["v1", "v2", "v3"],
      "v1",
      "M",
      false
    );
    expect(excluded.variantIds).toEqual(["v3"]);
    expect(excluded.previewVariant).toBe("v3");

    const many = Array.from({ length: 251 }, (_, index) => ({
      catalogProductId: "tee",
      color: "Black",
      id: `v${index}`,
      inStock: true,
      name: `Variant ${index}`,
      size: index === 0 ? "XL" : "M",
    }));
    const capped = setMerchSizeIncluded(
      many,
      many.slice(1).map((variant) => variant.id),
      "v1",
      "XL",
      true
    );
    expect(capped.error).toContain("250");
    expect(capped.variantIds).toHaveLength(250);
  });

  it("offers only in-stock colors and sizes for a product", () => {
    const colors = ["Red", "Blue", "Pink", "Yellow", "Green"],
      sizes = ["XS", "S", "M", "L", "XL", "2XL", "3XL"],
      variants = [
        ...colors.flatMap((color) =>
          sizes.map((size) => ({
            catalogProductId: "lover-boy-tee",
            color,
            id: `${color}-${size}`,
            inStock: true,
            name: `Lover Boy Tee ${color} ${size}`,
            size,
          }))
        ),
        {
          catalogProductId: "lover-boy-tee",
          color: "Black",
          id: "Black-M",
          inStock: false,
          name: "Lover Boy Tee Black M",
          size: "M",
        },
        {
          catalogProductId: "other-tee",
          color: "Purple",
          id: "Purple-M",
          inStock: true,
          name: "Other Tee Purple M",
          size: "M",
        },
      ],
      available = variantsForProduct(variants, "lover-boy-tee"),
      ids = available.map((variant) => variant.id),
      colorGroups = merchColorGroups(available, ids),
      sizeGroups = merchSizeGroups(available, ids);

    expect(available).toHaveLength(35);
    expect(colorGroups.map((group) => [group.color, group.state])).toEqual(
      colors.map((color) => [color, "all"])
    );
    expect(sizeGroups.map((group) => [group.size, group.state])).toEqual(
      sizes.map((size) => [size, "all"])
    );
    expect(merchSelectionSummary(colorGroups, "color", "colors")).toBe(
      "All colors"
    );
    expect(merchSelectionSummary(sizeGroups, "size", "sizes")).toBe(
      "All sizes"
    );
    const twoColors = merchColorGroups(
      available,
      available
        .filter((variant) => ["Red", "Blue"].includes(variant.color ?? ""))
        .map((variant) => variant.id)
    );
    expect(merchSelectionSummary(twoColors, "color", "colors")).toBe(
      "2 colors selected"
    );
  });

  it("keeps color and size selections intersecting across both sheets", () => {
    const available = [
      {
        catalogProductId: "tee",
        color: "Black",
        id: "bs",
        inStock: true,
        name: "Tee Black S",
        size: "S",
      },
      {
        catalogProductId: "tee",
        color: "Black",
        id: "bm",
        inStock: true,
        name: "Tee Black M",
        size: "M",
      },
      {
        catalogProductId: "tee",
        color: "White",
        id: "ws",
        inStock: true,
        name: "Tee White S",
        size: "S",
      },
      {
        catalogProductId: "tee",
        color: "White",
        id: "wm",
        inStock: true,
        name: "Tee White M",
        size: "M",
      },
      {
        catalogProductId: "tee",
        color: "White",
        id: "wl",
        inStock: true,
        name: "Tee White L",
        size: "L",
      },
    ];
    expect([...merchActiveColorKeys(available, [])].toSorted()).toEqual([
      "Black",
      "White",
    ]);
    expect([...merchActiveSizeKeys(available, [])].toSorted()).toEqual([
      "L",
      "M",
      "S",
    ]);
    expect([...merchActiveSizeKeys(available, ["bs"])]).toEqual(["S"]);
    expect([...merchActiveColorKeys(available, ["bs"])]).toEqual(["Black"]);

    const addedColor = setMerchColorIncluded(
      available,
      ["bs", "bm"],
      "bs",
      "White",
      true
    );
    expect(addedColor.variantIds).toEqual(["bs", "bm", "ws", "wm"]);

    const addedSize = setMerchSizeIncluded(available, ["bs"], "bs", "M", true);
    expect(addedSize.variantIds).toEqual(["bs", "bm"]);
    expect(addedSize.previewVariant).toBe("bm");

    const fromEmpty = setMerchSizeIncluded(available, [], "", "M", true);
    expect(fromEmpty.variantIds).toEqual(["bm", "wm"]);

    const activeSizeKeys = merchActiveSizeKeys(available, ["bm"]),
      activeColorKeys = merchActiveColorKeys(available, ["bm"]),
      visibleColorGroups = merchColorGroups(
        available.filter((variant) =>
          activeSizeKeys.has(merchSizeKey(variant))
        ),
        ["bm"]
      ),
      visibleSizeGroups = merchSizeGroups(
        available.filter((variant) =>
          activeColorKeys.has(merchColorKey(variant))
        ),
        ["bm"]
      );
    expect(merchGroupVariantIds(visibleColorGroups)).toEqual(["bm", "wm"]);
    expect(merchGroupVariantIds(visibleSizeGroups)).toEqual(["bs", "bm"]);
  });

  it("builds, filters, and paginates combined merch and physical product rows", () => {
    const designs = Array.from({ length: 7 }, (_, index) => ({
      id: `d${index}`,
      mockupCount: 2,
      publishedAt: index === 0 ? "2026-01-01" : null,
      readyMockupCount: index === 0 ? 2 : 1,
      retailPriceCents: 3200,
      status: index === 0 ? "published" : "draft",
      title: `Design ${index}`,
    }));
    const releases = Array.from({ length: 5 }, (_, index) => ({
      id: `r${index}`,
      kunakiProductId: index === 0 ? null : "k1",
      mediaFormat: index === 0 ? "vinyl_12" : "cd",
      retailPriceCents: 1800,
      status: "draft",
      title: `Release ${index}`,
    }));
    const rows = buildMerchProductRows(designs, releases);
    expect(rows).toHaveLength(12);
    expect(rows[0]).toMatchObject({ id: "merch-d0", type: "merch" });
    expect(rows[7]).toMatchObject({ id: "physical-r0", type: "physical" });

    expect(
      filterMerchProductRows(rows, {
        search: "release 1",
        status: "all",
        type: "all",
      }).map((row) => row.id)
    ).toEqual(["physical-r1"]);
    expect(
      filterMerchProductRows(rows, {
        search: "",
        status: "published",
        type: "merch",
      }).map((row) => row.id)
    ).toEqual(["merch-d0"]);
    expect(
      filterMerchProductRows(rows, {
        search: "",
        status: "all",
        type: "physical",
      })
    ).toHaveLength(5);

    const pageOne = paginateMerchProductRows(rows, 1);
    expect(pageOne.visible).toHaveLength(10);
    expect(pageOne).toMatchObject({ end: 10, page: 1, pages: 2, start: 1 });
    const pageTwo = paginateMerchProductRows(rows, 2);
    expect(pageTwo.visible).toHaveLength(2);
    expect(pageTwo).toMatchObject({ end: 12, page: 2, pages: 2, start: 11 });
    expect(paginateMerchProductRows(rows, 9).page).toBe(2);
    expect(paginateMerchProductRows([], 1)).toMatchObject({
      pages: 1,
      start: 0,
      visible: [],
    });
  });

  it("derives publish actions, lock state, mockup readiness, and proceeds", () => {
    expect(
      merchDesignPublishAction({ readyMockupCount: 0, status: "draft" })
    ).toEqual({ canArchive: true, canTogglePublish: false, label: "Publish" });
    expect(
      merchDesignPublishAction({ readyMockupCount: 1, status: "ready" })
    ).toEqual({ canArchive: true, canTogglePublish: true, label: "Publish" });
    expect(
      merchDesignPublishAction({ readyMockupCount: 1, status: "published" })
    ).toEqual({ canArchive: true, canTogglePublish: true, label: "Unpublish" });
    expect(
      merchDesignPublishAction({ readyMockupCount: 1, status: "archived" })
    ).toEqual({ canArchive: false, canTogglePublish: false, label: "Publish" });

    expect(isMerchDesignLocked({ status: "draft" })).toBe(false);
    expect(
      isMerchDesignLocked({ publishedAt: "2026-01-01", status: "draft" })
    ).toBe(true);
    expect(isMerchDesignLocked({ status: "archived" })).toBe(true);
    expect(merchDesignReviewStatusLabel("draft")).toBe("Private draft");
    expect(merchDesignReviewStatusLabel("ready")).toBe("Private draft");
    expect(merchDesignReviewStatusLabel("published")).toBe("Published");
    expect(merchDesignReviewStatusLabel("archived")).toBe("Archived");

    const config = merchEditorConfig(baseForm);
    expect(
      merchDesignMockupsReady(config, [
        {
          catalogVariantId: "var_1",
          mockupUrl: "https://example.com/1.png",
          status: "completed",
        },
      ])
    ).toBe(false);
    expect(
      merchDesignMockupsReady(config, [
        {
          catalogVariantId: "var_1",
          mockupUrl: "https://example.com/1.png",
          status: "completed",
        },
        {
          catalogVariantId: "var_2",
          mockupUrl: "https://example.com/2.png",
          status: "completed",
        },
      ])
    ).toBe(true);
    expect(
      merchDesignMockupsReady(null, [
        {
          catalogVariantId: "v1",
          mockupUrl: "https://example.com/1.png",
          status: "completed",
        },
      ])
    ).toBe(true);

    expect(
      estimatedMerchProceedsCents({
        costs: [1200, 1600],
        platformFeeBps: 500,
        priceCents: 3200,
      })
    ).toEqual({ high: 1840, low: 1440, platformFeePercent: 5 });
    expect(
      estimatedMerchProceedsCents({
        costs: [],
        platformFeeBps: 500,
        priceCents: 3200,
      })
    ).toBeNull();
    expect(merchMediaFormatLabel("cd")).toBe("Audio CD");
    expect(merchMediaFormatLabel("vinyl_12")).toBe('12" Vinyl');
    expect(merchMediaFormatLabel("cassette")).toBe("cassette");
  });

  it("rejects more than 250 selected variants", () => {
    const variantIds = Array.from({ length: 251 }, (_, index) => `v${index}`);
    expect(validateMerchDesign({ ...baseForm, variantIds })?.message).toContain(
      "250"
    );
  });
});
