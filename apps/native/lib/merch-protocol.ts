/* oxlint-disable one-var, sort-vars, complexity, no-nested-ternary */
/* eslint-disable one-var, sort-vars, complexity, no-nested-ternary */
/**
 * Validation, geometry, and list helpers for the native merch studio. Mirrors
 * the web studio and server editor rules so drafts save with a valid print
 * position, DPI, and selected variants.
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
  readonly image?: null | string;
  readonly isDiscontinued?: boolean;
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
  readonly image?: null | string;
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
  /** Custom artwork position in inches. Defaults to fitted 80% artwork. */
  readonly position?: MerchPosition | null;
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
export const MERCH_MAX_VARIANTS = 250;
export const MERCH_PRODUCTS_PAGE_SIZE = 10;

const clamp = (value: number, min: number, max: number): number =>
  Math.max(min, Math.min(max, value));

const formatInches = (value: number): string =>
  Number(value.toFixed(2)).toString();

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

export const clampMerchPosition = (
  position: MerchPosition,
  area: MerchPrintArea
): MerchPosition => {
  const width = clamp(position.width, 0.01, area.width),
    height = clamp(position.height, 0.01, area.height),
    left = clamp(position.left, 0, area.width - width),
    top = clamp(position.top, 0, area.height - height);

  return { height, left, top, width };
};

/**
 * Locks the artwork aspect ratio from the requested width, keeps it inside the
 * print area, and clamps the offset so it stays visible.
 */
export const resizeMerchPosition = (
  position: MerchPosition,
  area: MerchPrintArea,
  artwork: MerchArtworkSize,
  width: number
): MerchPosition => {
  const aspect = artwork.width / artwork.height,
    nextWidth = Number.isFinite(width)
      ? clamp(width, 0.01, Math.min(area.width, area.height * aspect))
      : position.width,
    nextHeight = nextWidth / aspect;

  return clampMerchPosition(
    { ...position, height: nextHeight, width: nextWidth },
    area
  );
};

export const normalizeMerchPosition = (
  position: MerchPosition,
  area: MerchPrintArea,
  artwork: MerchArtworkSize
): MerchPosition =>
  resizeMerchPosition(position, area, artwork, position.width);

export const updateMerchPositionField = (
  position: MerchPosition,
  area: MerchPrintArea,
  artwork: MerchArtworkSize,
  field: "left" | "top" | "width",
  value: number
): MerchPosition => {
  if (!Number.isFinite(value)) {
    return position;
  }
  if (field === "width") {
    return resizeMerchPosition(position, area, artwork, value);
  }
  return clampMerchPosition({ ...position, [field]: value }, area);
};

export const nudgeMerchPosition = (
  position: MerchPosition,
  area: MerchPrintArea,
  direction: "down" | "left" | "right" | "up",
  step = 0.05
): MerchPosition => {
  const delta = {
    down: { left: 0, top: step },
    left: { left: -step, top: 0 },
    right: { left: step, top: 0 },
    up: { left: 0, top: -step },
  }[direction];

  return clampMerchPosition(
    {
      ...position,
      left: position.left + delta.left,
      top: position.top + delta.top,
    },
    area
  );
};

/** Converts a drag in canvas pixels to print-area inches and clamps it. */
export const dragMerchPosition = (
  origin: MerchPosition,
  area: MerchPrintArea,
  delta: { readonly x: number; readonly y: number },
  canvas: { readonly height: number; readonly width: number }
): MerchPosition => {
  if (canvas.width <= 0 || canvas.height <= 0) {
    return origin;
  }
  return clampMerchPosition(
    {
      ...origin,
      left: origin.left + (delta.x / canvas.width) * area.width,
      top: origin.top + (delta.y / canvas.height) * area.height,
    },
    area
  );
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

export const MERCH_CATALOG_CATEGORIES = [
  "All products",
  ...MERCH_PRODUCT_CATEGORIES,
] as const;

export type MerchCatalogCategory = (typeof MERCH_CATALOG_CATEGORIES)[number];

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

export const merchSwatchColor = (
  colorCode: null | string | undefined
): null | string => {
  const value = colorCode?.trim().replace(/^#/u, "") ?? "";
  return /^[\da-f]{6}$/iu.test(value) ? `#${value}` : null;
};

export const merchColorKey = (variant: {
  readonly color?: null | string;
}): string => variant.color?.trim() || "Default";

export type MerchColorGroupState = "all" | "none" | "partial";

export interface MerchColorGroup<
  T extends MerchVariantLike = MerchVariantLike,
> {
  readonly color: string;
  readonly colorCode: null | string;
  readonly previewVariantId: string;
  readonly selectedCount: number;
  readonly state: MerchColorGroupState;
  readonly variants: T[];
}

export const merchColorGroups = <T extends MerchVariantLike>(
  available: readonly T[],
  variantIds: readonly string[]
): MerchColorGroup<T>[] => {
  const selected = new Set(variantIds),
    groups = new Map<
      string,
      { color: string; colorCode: null | string; variants: T[] }
    >();

  for (const variant of available) {
    const color = merchColorKey(variant);
    const existing = groups.get(color);
    if (existing) {
      existing.variants.push(variant);
      continue;
    }
    groups.set(color, {
      color,
      colorCode: variant.colorCode ?? null,
      variants: [variant],
    });
  }

  return [...groups.values()].map((group) => {
    const selectedCount = group.variants.filter((variant) =>
        selected.has(variant.id)
      ).length,
      state: MerchColorGroupState =
        selectedCount === 0
          ? "none"
          : selectedCount === group.variants.length
            ? "all"
            : "partial";

    return {
      color: group.color,
      colorCode: group.colorCode,
      previewVariantId: group.variants[0]?.id ?? "",
      selectedCount,
      state,
      variants: group.variants,
    };
  });
};

/**
 * Colors that currently have at least one selected variant. When nothing is
 * selected yet the whole product is the active pool, so checking either
 * dimension from an empty selection starts with every option in that group.
 */
export const merchActiveColorKeys = <T extends MerchVariantLike>(
  available: readonly T[],
  variantIds: readonly string[]
): Set<string> => {
  const selected = new Set(variantIds),
    active = new Set<string>();
  for (const variant of available) {
    if (selected.has(variant.id)) {
      active.add(merchColorKey(variant));
    }
  }
  return active.size > 0
    ? active
    : new Set(available.map((variant) => merchColorKey(variant)));
};

export const merchActiveSizeKeys = <T extends MerchVariantLike>(
  available: readonly T[],
  variantIds: readonly string[]
): Set<string> => {
  const selected = new Set(variantIds),
    active = new Set<string>();
  for (const variant of available) {
    if (selected.has(variant.id)) {
      active.add(merchSizeKey(variant));
    }
  }
  return active.size > 0
    ? active
    : new Set(available.map((variant) => merchSizeKey(variant)));
};

export const setMerchColorIncluded = <T extends MerchVariantLike>(
  available: readonly T[],
  variantIds: readonly string[],
  previewVariant: string,
  color: string,
  included: boolean
): {
  readonly error: null | string;
  readonly previewVariant: string;
  readonly variantIds: string[];
} => {
  const group = available.filter((variant) => merchColorKey(variant) === color),
    groupIds = new Set(group.map((variant) => variant.id));

  if (included) {
    const activeSizes = merchActiveSizeKeys(available, variantIds),
      targets = group.filter((variant) =>
        activeSizes.has(merchSizeKey(variant))
      ),
      additions = targets
        .filter((variant) => !variantIds.includes(variant.id))
        .map((variant) => variant.id);
    if (variantIds.length + additions.length > MERCH_MAX_VARIANTS) {
      return {
        error:
          "A design can include up to 250 variants. Remove some sizes before adding this color.",
        previewVariant,
        variantIds: [...variantIds],
      };
    }
    return {
      error: null,
      previewVariant: targets[0]?.id ?? previewVariant,
      variantIds: [...variantIds, ...additions],
    };
  }

  const remaining = variantIds.filter((id) => !groupIds.has(id)),
    nextPreview = groupIds.has(previewVariant)
      ? (available.find((variant) => remaining.includes(variant.id))?.id ?? "")
      : previewVariant;

  return { error: null, previewVariant: nextPreview, variantIds: remaining };
};

export const merchSizeKey = (variant: {
  readonly size?: null | string;
}): string => variant.size?.trim() || "One size";

export interface MerchSizeGroup<T extends MerchVariantLike = MerchVariantLike> {
  readonly selectedCount: number;
  readonly size: string;
  readonly state: MerchColorGroupState;
  readonly variants: T[];
}

export const merchSizeGroups = <T extends MerchVariantLike>(
  available: readonly T[],
  variantIds: readonly string[]
): MerchSizeGroup<T>[] => {
  const selected = new Set(variantIds),
    groups = new Map<string, T[]>();

  for (const variant of available) {
    const size = merchSizeKey(variant);
    const existing = groups.get(size);
    if (existing) {
      existing.push(variant);
      continue;
    }
    groups.set(size, [variant]);
  }

  return [...groups.entries()].map(([size, variants]) => {
    const selectedCount = variants.filter((variant) =>
        selected.has(variant.id)
      ).length,
      state: MerchColorGroupState =
        selectedCount === 0
          ? "none"
          : selectedCount === variants.length
            ? "all"
            : "partial";

    return { selectedCount, size, state, variants };
  });
};

export const setMerchSizeIncluded = <T extends MerchVariantLike>(
  available: readonly T[],
  variantIds: readonly string[],
  previewVariant: string,
  size: string,
  included: boolean
): {
  readonly error: null | string;
  readonly previewVariant: string;
  readonly variantIds: string[];
} => {
  const group = available.filter((variant) => merchSizeKey(variant) === size),
    groupIds = new Set(group.map((variant) => variant.id));

  if (included) {
    const activeColors = merchActiveColorKeys(available, variantIds),
      targets = group.filter((variant) =>
        activeColors.has(merchColorKey(variant))
      ),
      additions = targets
        .filter((variant) => !variantIds.includes(variant.id))
        .map((variant) => variant.id);
    if (variantIds.length + additions.length > MERCH_MAX_VARIANTS) {
      return {
        error:
          "A design can include up to 250 variants. Remove some colors before adding this size.",
        previewVariant,
        variantIds: [...variantIds],
      };
    }
    return {
      error: null,
      previewVariant: targets[0]?.id ?? previewVariant,
      variantIds: [...variantIds, ...additions],
    };
  }

  const remaining = variantIds.filter((id) => !groupIds.has(id)),
    nextPreview = groupIds.has(previewVariant)
      ? (available.find((variant) => remaining.includes(variant.id))?.id ?? "")
      : previewVariant;

  return { error: null, previewVariant: nextPreview, variantIds: remaining };
};

export const merchGroupVariantIds = <T extends MerchVariantLike>(
  groups: readonly { readonly variants: readonly T[] }[]
): string[] =>
  groups.flatMap((group) => group.variants.map((variant) => variant.id));

export const merchSelectionSummary = (
  groups: readonly { readonly state: MerchColorGroupState }[],
  singular: string,
  plural: string
): string => {
  const selected = groups.filter((group) => group.state !== "none").length;
  if (groups.length === 0) {
    return `No ${plural} available`;
  }
  if (selected === 0) {
    return `No ${plural} selected`;
  }
  if (selected === groups.length) {
    return groups.length === 1 ? `1 ${singular}` : `All ${plural}`;
  }
  return `${selected} ${selected === 1 ? singular : plural} selected`;
};

export const toggleMerchVariantSelection = (
  variantIds: readonly string[],
  variantId: string,
  checked: boolean
): { readonly error: null | string; readonly variantIds: string[] } => {
  if (!checked) {
    return {
      error: null,
      variantIds: variantIds.filter((id) => id !== variantId),
    };
  }
  if (variantIds.includes(variantId)) {
    return { error: null, variantIds: [...variantIds] };
  }
  if (variantIds.length >= MERCH_MAX_VARIANTS) {
    return {
      error: `A design can include up to ${MERCH_MAX_VARIANTS} variants. Remove some before adding another.`,
      variantIds: [...variantIds],
    };
  }
  return { error: null, variantIds: [...variantIds, variantId] };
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

export const merchPlacementTitle = (placement: string): string =>
  placement
    .replaceAll("_", " ")
    .replaceAll(/\b\w/gu, (letter) => letter.toUpperCase());

export const merchPlacementLabels = (
  product: MerchProductLike | undefined
): string[] => {
  const labels: string[] = [],
    seen = new Set<string>();
  const add = (raw: string) => {
    const label = merchPlacementTitle(raw);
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

export const merchPrintAreaLabel = (area: MerchPrintArea): string =>
  `${merchPlacementTitle(area.placement)} - ${formatInches(area.width)} x ${formatInches(area.height)} in`;

export const merchPrintAreaSummary = (area: MerchPrintArea): string =>
  `${merchPlacementTitle(area.placement)} · ${formatInches(area.width)} x ${formatInches(area.height)} in · ${area.dpi} DPI minimum`;

export const formatMerchPrice = (cents: number): string =>
  `${cents < 0 ? "-" : ""}$${(Math.abs(cents) / 100).toFixed(2)}`;

export const formatMerchPriceRange = (
  low: number,
  high: number | null = null
): string =>
  high === null || high === low
    ? formatMerchPrice(low)
    : `${formatMerchPrice(low)} to ${formatMerchPrice(high)}`;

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
  const artwork = {
      height: Math.round(input.artwork.height),
      width: Math.round(input.artwork.width),
    },
    position = input.position
      ? normalizeMerchPosition(input.position, input.printArea, artwork)
      : fitMerchArtwork(input.printArea, artwork);

  return {
    artwork,
    position,
    printArea: input.printArea,
    variantIds: [...input.variantIds],
    version: 1,
  };
};

const hasFiniteNumbers = (
  entry: Record<string, unknown> | undefined,
  keys: string[]
): boolean =>
  Boolean(entry) &&
  keys.every(
    (key) =>
      typeof entry?.[key] === "number" && Number.isFinite(entry[key] as number)
  );

export const parseMerchEditorConfig = (
  value: unknown
): MerchEditorConfig | null => {
  if (!value || typeof value !== "object") {
    return null;
  }
  const record = value as Record<string, unknown>,
    artwork = record.artwork as Record<string, unknown> | undefined,
    position = record.position as Record<string, unknown> | undefined,
    printArea = record.printArea as Record<string, unknown> | undefined,
    { variantIds } = record;

  if (
    record.version !== 1 ||
    !hasFiniteNumbers(artwork, ["height", "width"]) ||
    !hasFiniteNumbers(position, ["height", "left", "top", "width"]) ||
    !hasFiniteNumbers(printArea, ["dpi", "height", "width"]) ||
    typeof printArea?.placement !== "string" ||
    typeof printArea?.technique !== "string" ||
    !Array.isArray(variantIds) ||
    !variantIds.every((id) => typeof id === "string" && id.length > 0)
  ) {
    return null;
  }

  return {
    artwork: {
      height: artwork?.height as number,
      width: artwork?.width as number,
    },
    position: {
      height: position?.height as number,
      left: position?.left as number,
      top: position?.top as number,
      width: position?.width as number,
    },
    printArea: {
      dpi: printArea?.dpi as number,
      height: printArea?.height as number,
      placement: printArea?.placement as string,
      technique: printArea?.technique as string,
      width: printArea?.width as number,
    },
    variantIds: [...(variantIds as string[])],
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
  if (input.variantIds.length > MERCH_MAX_VARIANTS) {
    return {
      message: `A design can include up to ${MERCH_MAX_VARIANTS} variants.`,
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
    description,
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

export const merchDesignReviewStatusLabel = (status: string): string => {
  if (status === "published") {
    return "Published";
  }
  if (status === "archived") {
    return "Archived";
  }
  return "Private draft";
};

export const isPublishedMerchDesign = (design: {
  readonly publishedAt?: null | string;
  readonly status: string;
}): boolean => design.status === "published" || Boolean(design.publishedAt);

export const isMerchDesignLocked = (design: {
  readonly publishedAt?: null | string;
  readonly status: string;
}): boolean =>
  Boolean(design.publishedAt) ||
  design.status === "published" ||
  design.status === "archived";

export const merchDesignPublishAction = (design: {
  readonly readyMockupCount: number;
  readonly status: string;
}): {
  readonly canArchive: boolean;
  readonly canTogglePublish: boolean;
  readonly label: "Publish" | "Unpublish";
} => ({
  canArchive: design.status !== "archived",
  canTogglePublish:
    design.status !== "archived" &&
    (design.status === "published" || design.readyMockupCount > 0),
  label: design.status === "published" ? "Unpublish" : "Publish",
});

export const merchDesignMockupsReady = (
  editorConfig: unknown,
  mockups: readonly {
    readonly catalogVariantId: string;
    readonly mockupUrl: null | string;
    readonly status: string;
  }[]
): boolean => {
  const images = mockups.filter(
      (mockup) => mockup.status === "completed" && Boolean(mockup.mockupUrl)
    ),
    ids = parseMerchEditorConfig(editorConfig)?.variantIds;

  return ids
    ? ids.every((id) => images.some((mockup) => mockup.catalogVariantId === id))
    : images.length > 0;
};

export const estimatedMerchProceedsCents = ({
  costs,
  platformFeeBps,
  priceCents,
}: {
  readonly costs: readonly number[];
  readonly platformFeeBps: number;
  readonly priceCents: number;
}): {
  readonly high: number;
  readonly low: number;
  readonly platformFeePercent: number;
} | null => {
  if (
    !Number.isFinite(priceCents) ||
    priceCents <= 0 ||
    costs.length === 0 ||
    !Number.isFinite(platformFeeBps)
  ) {
    return null;
  }
  const validCosts = costs.filter((cost) => Number.isFinite(cost) && cost >= 0);
  if (validCosts.length === 0) {
    return null;
  }
  const fee = Math.round((priceCents * platformFeeBps) / 10_000);
  return {
    high: priceCents - fee - Math.min(...validCosts),
    low: priceCents - fee - Math.max(...validCosts),
    platformFeePercent: platformFeeBps / 100,
  };
};

export type MerchProductStatusFilter =
  | "all"
  | "archived"
  | "draft"
  | "published"
  | "ready";

export type MerchProductTypeFilter = "all" | "merch" | "physical";

export interface MerchProductRowSourceDesign {
  readonly id: string;
  readonly mockupCount: number;
  readonly publishedAt: null | string;
  readonly readyMockupCount: number;
  readonly retailPriceCents: number;
  readonly status: string;
  readonly title: string;
}

export interface MerchProductRowSourceRelease {
  readonly id: string;
  readonly kunakiProductId: null | string;
  readonly mediaFormat: string;
  readonly retailPriceCents: number;
  readonly status: string;
  readonly title: string;
}

export interface MerchProductRow<
  D extends MerchProductRowSourceDesign = MerchProductRowSourceDesign,
  R extends MerchProductRowSourceRelease = MerchProductRowSourceRelease,
> {
  readonly design?: D;
  readonly id: string;
  readonly physical?: R;
  readonly priceCents: number;
  readonly status: string;
  readonly title: string;
  readonly type: "merch" | "physical";
}

export const MERCH_PRODUCT_STATUS_OPTIONS = [
  "all",
  "draft",
  "ready",
  "published",
  "archived",
] as const satisfies readonly MerchProductStatusFilter[];

export const MERCH_PRODUCT_STATUS_FILTER_LABELS: Record<
  MerchProductStatusFilter,
  string
> = {
  all: "All statuses",
  archived: "Archived",
  draft: "Draft",
  published: "Published",
  ready: "Ready",
};

export const MERCH_PRODUCT_TYPE_OPTIONS = [
  "all",
  "merch",
  "physical",
] as const satisfies readonly MerchProductTypeFilter[];

export const MERCH_PRODUCT_TYPE_FILTER_LABELS: Record<
  MerchProductTypeFilter,
  string
> = {
  all: "All types",
  merch: "Merch",
  physical: "Physical media",
};

export const buildMerchProductRows = <
  D extends MerchProductRowSourceDesign,
  R extends MerchProductRowSourceRelease,
>(
  designs: readonly D[],
  releases: readonly R[]
): MerchProductRow<D, R>[] => [
  ...designs.map((design) => ({
    design,
    id: `merch-${design.id}`,
    priceCents: design.retailPriceCents,
    status: design.status,
    title: design.title,
    type: "merch" as const,
  })),
  ...releases.map((physical) => ({
    id: `physical-${physical.id}`,
    physical,
    priceCents: physical.retailPriceCents,
    status: physical.status,
    title: physical.title,
    type: "physical" as const,
  })),
];

export const filterMerchProductRows = <
  T extends {
    readonly status: string;
    readonly title: string;
    readonly type: "merch" | "physical";
  },
>(
  rows: readonly T[],
  {
    search,
    status,
    type,
  }: {
    readonly search: string;
    readonly status: MerchProductStatusFilter;
    readonly type: MerchProductTypeFilter;
  }
): T[] => {
  const query = search.trim().toLowerCase();
  return rows.filter(
    (row) =>
      (!query || row.title.toLowerCase().includes(query)) &&
      (status === "all" || row.status === status) &&
      (type === "all" || row.type === type)
  );
};

export const paginateMerchProductRows = <T>(
  rows: readonly T[],
  page: number
): {
  readonly end: number;
  readonly page: number;
  readonly pages: number;
  readonly start: number;
  readonly visible: T[];
} => {
  const pages = Math.max(1, Math.ceil(rows.length / MERCH_PRODUCTS_PAGE_SIZE)),
    currentPage = clamp(Number.isFinite(page) ? Math.trunc(page) : 1, 1, pages),
    startIndex = (currentPage - 1) * MERCH_PRODUCTS_PAGE_SIZE;

  return {
    end: Math.min(currentPage * MERCH_PRODUCTS_PAGE_SIZE, rows.length),
    page: currentPage,
    pages,
    start: rows.length === 0 ? 0 : startIndex + 1,
    visible: rows.slice(startIndex, startIndex + MERCH_PRODUCTS_PAGE_SIZE),
  };
};

export const merchMediaFormatLabel = (format: string): string => {
  if (format === "cd") {
    return "Audio CD";
  }
  if (format === "dvd") {
    return "Video DVD";
  }
  if (format === "vinyl_12") {
    return '12" Vinyl';
  }
  if (format === "vinyl_7") {
    return '7" Vinyl';
  }
  return format;
};
