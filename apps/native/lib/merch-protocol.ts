/* oxlint-disable one-var, sort-vars, complexity */
/* eslint-disable one-var, sort-vars, complexity */
/**
 * Validation and payload helpers for the native merch designer flow. Mirrors
 * the server editor rules so drafts save with a valid print position and DPI.
 */

export interface MerchArtworkSize {
  readonly height: number;
  readonly width: number;
}

export interface MerchPosition {
  readonly height: number;
  readonly left: number;
  readonly top: number;
  readonly width: number;
}

export interface MerchPrintArea {
  readonly dpi: number;
  readonly height: number;
  readonly placement: string;
  readonly technique: string;
  readonly width: number;
}

export interface MerchEditorConfig {
  readonly artwork: MerchArtworkSize;
  readonly position: MerchPosition;
  readonly printArea: MerchPrintArea;
  readonly variantIds: string[];
  readonly version: 1;
}

export interface MerchProductLike {
  readonly brand?: null | string;
  readonly id: string;
  readonly name: string;
  readonly placements?: readonly Record<string, unknown>[];
  readonly printAreas: readonly MerchPrintArea[];
  readonly retailMaxCents: number;
  readonly retailMinCents: number;
  readonly type?: null | string;
}

export interface MerchVariantLike {
  readonly basePriceCents?: number;
  readonly catalogProductId: string;
  readonly color?: null | string;
  readonly colorCode?: null | string;
  readonly id: string;
  readonly inStock: boolean;
  readonly name: string;
  readonly size?: null | string;
}

export interface MerchDesignFormInput {
  readonly artwork: {
    readonly height: number;
    readonly objectKey: string;
    readonly url?: string;
    readonly width: number;
  } | null;
  readonly description: string;
  readonly placement: string;
  readonly priceDollars: string;
  readonly printArea: MerchPrintArea | null;
  readonly productId: string;
  readonly projectId?: string;
  readonly retailMaxCents: number;
  readonly retailMinCents: number;
  readonly technique: string;
  readonly title: string;
  readonly trackId?: string;
  readonly variantIds: readonly string[];
}

export interface MerchDesignValidationIssue {
  readonly message: string;
  readonly stepId: "artwork" | "details" | "price" | "review";
}

export const MIN_MERCH_PRICE_CENTS = 1200;
export const MAX_MERCH_ARTWORK_SIDE = 30_000;
export const MAX_MERCH_ARTWORK_BYTES = 20 * 1024 * 1024;
export const MERCH_ARTWORK_MIME_TYPES = ["image/jpeg", "image/png"] as const;

export const fitMerchArtwork = (
  area: MerchPrintArea,
  artwork: MerchArtworkSize
): MerchPosition => {
  const scale = Math.min(
      (area.width * 0.8) / artwork.width,
      (area.height * 0.8) / artwork.height
    ),
    width = artwork.width * scale,
    height = artwork.height * scale;

  return {
    height,
    left: (area.width - width) / 2,
    top: (area.height - height) / 2,
    width,
  };
};

export const artworkDpiAtPosition = (
  artwork: MerchArtworkSize,
  position: MerchPosition
): number =>
  Math.min(artwork.width / position.width, artwork.height / position.height);

export const supportedPrintAreas = (
  product: MerchProductLike | undefined
): MerchPrintArea[] =>
  (product?.printAreas ?? []).filter((area) => area.technique === "dtg");

export const variantsForProduct = <T extends MerchVariantLike>(
  variants: readonly T[],
  productId: string
): T[] =>
  variants.filter(
    (variant) => variant.catalogProductId === productId && variant.inStock
  );

export const MERCH_PRODUCT_CATEGORIES = [
  "Apparel",
  "Accessories",
  "Home & living",
] as const;

export type MerchProductCategory = (typeof MERCH_PRODUCT_CATEGORIES)[number];

const CATEGORY_BY_PRODUCT_TYPE: Record<string, MerchProductCategory> = {};
for (const type of [
  "TSHIRT",
  "SHIRT",
  "LONGSLEEVE",
  "HOODIE",
  "ZIPHOODIE",
  "SWEATSHIRT",
  "SWEATPANTS",
  "JACKET",
  "PANTS",
  "LEGGINGS",
  "SHORTS",
  "DRESS",
  "TANKTOP",
  "POLO",
  "SKIRT",
  "SWIMWEAR",
  "SPORTSBRA",
  "UNDERWEAR",
]) {
  CATEGORY_BY_PRODUCT_TYPE[type] = "Apparel";
}
for (const type of [
  "HAT",
  "CAP",
  "BAG",
  "SOCKS",
  "BEANIE",
  "BACKPACK",
  "TOTEBAG",
  "VISOR",
  "JEWELRY",
]) {
  CATEGORY_BY_PRODUCT_TYPE[type] = "Accessories";
}
for (const type of [
  "BOTTLE",
  "MUG",
  "POSTER",
  "STICKER",
  "BLANKET",
  "PILLOW",
  "CUSHION",
  "TOWEL",
  "CANVAS",
  "PHONECASE",
  "NOTEBOOK",
  "TUMBLER",
]) {
  CATEGORY_BY_PRODUCT_TYPE[type] = "Home & living";
}

const ACCESSORY_PATTERN =
    /\b(?:hats?|caps?|bags?|socks?|beanies?|backpacks?|totes?|visors?)\b/iu,
  APPAREL_PATTERN =
    /\b(?:t[ -]?shirts?|shirts?|hoodies?|sweatshirts?|sweatpants?|jackets?|pants|leggings?|shorts|dresses|tanks?|tees?)\b/iu;

export const merchCategory = (product: {
  readonly name: string;
  readonly type?: null | string;
}): MerchProductCategory => {
  const key = product.type?.toUpperCase().replaceAll(/[^A-Z0-9]/gu, "") ?? "",
    mapped = CATEGORY_BY_PRODUCT_TYPE[key];
  if (mapped) {
    return mapped;
  }
  if (APPAREL_PATTERN.test(product.name)) {
    return "Apparel";
  }
  if (ACCESSORY_PATTERN.test(product.name)) {
    return "Accessories";
  }
  return "Home & living";
};

export const filterMerchCatalog = <
  T extends {
    readonly brand?: null | string;
    readonly name: string;
    readonly type?: null | string;
  },
>(
  products: readonly T[],
  {
    category,
    search,
  }: {
    readonly category: MerchProductCategory | null;
    readonly search: string;
  }
): T[] => {
  const query = search.trim().toLowerCase();
  return products.filter((product) => {
    if (category && merchCategory(product) !== category) {
      return false;
    }
    if (!query) {
      return true;
    }
    return `${product.name} ${product.brand ?? ""}`
      .toLowerCase()
      .includes(query);
  });
};

export const merchVariantColors = <T extends MerchVariantLike>(
  variants: readonly T[]
): { readonly color: string; readonly colorCode: null | string }[] => {
  const seen = new Map<
    string,
    { readonly color: string; readonly colorCode: null | string }
  >();
  for (const variant of variants) {
    const color = variant.color?.trim();
    if (!color || seen.has(color)) {
      continue;
    }
    seen.set(color, { color, colorCode: variant.colorCode ?? null });
  }
  return [...seen.values()];
};

export const merchVariantSizes = <T extends MerchVariantLike>(
  variants: readonly T[]
): string[] => {
  const seen = new Set<string>();
  for (const variant of variants) {
    const size = variant.size?.trim();
    if (size) {
      seen.add(size);
    }
  }
  return [...seen];
};

export const merchPlacementLabels = (
  product: MerchProductLike | undefined
): string[] => {
  const labels: string[] = [],
    seen = new Set<string>();
  const add = (raw: string) => {
    const label = raw
      .replaceAll("_", " ")
      .replaceAll(/\b\w/gu, (letter) => letter.toUpperCase());
    if (label && !seen.has(label)) {
      seen.add(label);
      labels.push(label);
    }
  };
  for (const placement of product?.placements ?? []) {
    if (typeof placement.placement === "string") {
      add(placement.placement);
    }
  }
  for (const area of product?.printAreas ?? []) {
    add(area.placement);
  }
  return labels;
};

export const merchBaseCostCents = <T extends MerchVariantLike>(
  variants: readonly T[]
): number | null => {
  const prices = variants
    .map((variant) => variant.basePriceCents)
    .filter((price): price is number => typeof price === "number" && price > 0);
  return prices.length > 0 ? Math.min(...prices) : null;
};

export const merchProductLabel = (product: MerchProductLike): string =>
  product.brand?.trim()
    ? `${product.name} (${product.brand.trim()})`
    : product.name;

export const merchPrintAreaLabel = (area: MerchPrintArea): string => {
  const placement = area.placement
    .replaceAll("_", " ")
    .replaceAll(/\b\w/gu, (letter) => letter.toUpperCase());
  return `${placement} - ${Math.round(area.width)} x ${Math.round(area.height)} px`;
};

export const formatMerchPrice = (cents: number): string =>
  `$${(cents / 100).toFixed(2)}`;

export const parsePriceToCents = (value: string): number | null => {
  const trimmed = value.trim().replace(/^\$/u, "");
  const parsed = Number(trimmed);
  if (!Number.isFinite(parsed)) {
    return null;
  }
  const cents = Math.round(parsed * 100);
  return cents > 0 ? cents : null;
};

export const merchEditorConfig = (
  input: MerchDesignFormInput
): MerchEditorConfig | null => {
  if (
    !input.printArea ||
    !input.artwork ||
    input.printArea.technique !== "dtg"
  ) {
    return null;
  }
  return {
    artwork: {
      height: Math.round(input.artwork.height),
      width: Math.round(input.artwork.width),
    },
    position: fitMerchArtwork(input.printArea, input.artwork),
    printArea: input.printArea,
    variantIds: [...input.variantIds],
    version: 1,
  };
};

export const validateMerchDesign = (
  input: MerchDesignFormInput
): MerchDesignValidationIssue | null => {
  const title = input.title.trim();
  if (!title) {
    return { message: "Add a name for this design.", stepId: "details" };
  }
  if (title.length > 200) {
    return {
      message: "Keep the design name under 200 characters.",
      stepId: "details",
    };
  }
  if (input.description.trim().length > 2000) {
    return {
      message: "Keep the description under 2,000 characters.",
      stepId: "details",
    };
  }
  if (!input.productId) {
    return { message: "Choose a product blank.", stepId: "details" };
  }
  if (!input.artwork || !input.artwork.objectKey) {
    return {
      message: "Upload your artwork as a PNG or JPEG under 20 MB.",
      stepId: "artwork",
    };
  }
  if (
    input.artwork.width <= 0 ||
    input.artwork.height <= 0 ||
    input.artwork.width > MAX_MERCH_ARTWORK_SIDE ||
    input.artwork.height > MAX_MERCH_ARTWORK_SIDE
  ) {
    return {
      message: "Use artwork smaller than 30,000 pixels on each side.",
      stepId: "artwork",
    };
  }
  if (!input.printArea || input.printArea.technique !== "dtg") {
    return { message: "Choose a print area.", stepId: "artwork" };
  }
  if (input.variantIds.length === 0) {
    return {
      message: "Choose at least one color or size to sell.",
      stepId: "price",
    };
  }
  if (new Set(input.variantIds).size !== input.variantIds.length) {
    return {
      message: "Select each variant only once.",
      stepId: "price",
    };
  }
  const cents = parsePriceToCents(input.priceDollars),
    minCents = Math.max(MIN_MERCH_PRICE_CENTS, input.retailMinCents),
    maxCents = input.retailMaxCents;
  if (
    cents === null ||
    cents < minCents ||
    (maxCents > 0 && cents > maxCents)
  ) {
    return {
      message: `Set a price between ${formatMerchPrice(minCents)} and ${formatMerchPrice(maxCents)}.`,
      stepId: "price",
    };
  }
  const config = merchEditorConfig(input);
  if (config) {
    const dpi = artworkDpiAtPosition(config.artwork, config.position);
    if (dpi < input.printArea.dpi) {
      return {
        message: `This artwork is ${Math.floor(dpi)} DPI at the print size. Upload a larger image to reach ${input.printArea.dpi} DPI.`,
        stepId: "artwork",
      };
    }
  }
  return null;
};

export const buildMerchDesignPayload = (input: MerchDesignFormInput) => {
  const config = merchEditorConfig(input),
    cents = parsePriceToCents(input.priceDollars) ?? 0,
    description = input.description.trim(),
    projectId = input.projectId?.trim(),
    trackId = input.trackId?.trim();

  if (!config || !input.artwork) {
    throw new Error("Merch artwork is incomplete.");
  }

  return {
    ...(description ? { description } : {}),
    designFileObjectKey: input.artwork.objectKey,
    editorConfig: config,
    placement: input.printArea?.placement ?? input.placement,
    printfulCatalogProductId: input.productId,
    ...(projectId ? { projectId } : {}),
    retailPriceCents: cents,
    technique: input.technique,
    title: input.title.trim(),
    ...(trackId ? { trackId } : {}),
  };
};

export const buildMerchDesignUpdatePayload = (input: MerchDesignFormInput) => {
  const { printfulCatalogProductId: _ignored, ...payload } =
    buildMerchDesignPayload(input);
  return payload;
};

export const MERCH_DESIGN_STATUS_LABELS: Record<string, string> = {
  archived: "Archived",
  draft: "Draft",
  published: "Published",
  ready: "Ready",
  // Fallback handled in merchDesignStatusLabel.
};

export const merchDesignStatusLabel = (status: string): string =>
  MERCH_DESIGN_STATUS_LABELS[status] ?? status;

export const isPublishedMerchDesign = (design: {
  readonly publishedAt?: null | string;
  readonly status: string;
}): boolean => design.status === "published" || Boolean(design.publishedAt);
