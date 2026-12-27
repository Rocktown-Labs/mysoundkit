/* oxlint-disable one-var, sort-vars */
/* eslint-disable one-var, sort-vars */
/**
 * Validation and payload helpers for the native ad campaign builder.
 */

export type AdPlacement =
  | "audio_preroll"
  | "battle_boost"
  | "featured_rail"
  | "sponsored_queue"
  | "video_overlay"
  | "video_preroll";
export type AdCreativeFormat = "audio" | "image" | "video";
export type AdBillingType = "house" | "prepaid_wallet" | "upfront_recurring";
export type AdTargetType = "country" | "state";
export type AdTargetScope = "africa" | "all" | "europe" | "north-america";
export type AdRegionGroup = "africa" | "europe" | "north-america";

export interface AdTargetOption {
  readonly code: string;
  readonly label: string;
  readonly regionGroup: AdRegionGroup;
  readonly scope: Exclude<AdTargetScope, "all"> | "global";
  readonly type: AdTargetType;
}

export interface AdTarget {
  readonly targetCode: string;
  readonly targetType: AdTargetType;
}

export interface AdCampaignFormInput {
  readonly allowConquest: boolean;
  readonly billingType: AdBillingType;
  readonly budgetDollars: string;
  readonly creativeImageUrl?: string;
  readonly creativeUrl: string;
  readonly dailyImpressionCap: string;
  readonly destinationUrl: string;
  readonly endDate?: Date | null;
  readonly entityId?: string;
  readonly entityType?: "battle" | "project" | "stream" | "track" | "video";
  readonly format: AdCreativeFormat;
  readonly name: string;
  readonly placement: AdPlacement;
  readonly startDate?: Date | null;
  readonly targetCodes: readonly string[];
}

export interface AdCampaignValidationIssue {
  readonly message: string;
  readonly stepId: "budget" | "creative" | "details" | "targeting";
}

const US_STATES: readonly [string, string][] = [
  ["AL", "Alabama"],
  ["AK", "Alaska"],
  ["AZ", "Arizona"],
  ["AR", "Arkansas"],
  ["CA", "California"],
  ["CO", "Colorado"],
  ["CT", "Connecticut"],
  ["DE", "Delaware"],
  ["FL", "Florida"],
  ["GA", "Georgia"],
  ["HI", "Hawaii"],
  ["ID", "Idaho"],
  ["IL", "Illinois"],
  ["IN", "Indiana"],
  ["IA", "Iowa"],
  ["KS", "Kansas"],
  ["KY", "Kentucky"],
  ["LA", "Louisiana"],
  ["ME", "Maine"],
  ["MD", "Maryland"],
  ["MA", "Massachusetts"],
  ["MI", "Michigan"],
  ["MN", "Minnesota"],
  ["MS", "Mississippi"],
  ["MO", "Missouri"],
  ["MT", "Montana"],
  ["NE", "Nebraska"],
  ["NV", "Nevada"],
  ["NH", "New Hampshire"],
  ["NJ", "New Jersey"],
  ["NM", "New Mexico"],
  ["NY", "New York"],
  ["NC", "North Carolina"],
  ["ND", "North Dakota"],
  ["OH", "Ohio"],
  ["OK", "Oklahoma"],
  ["OR", "Oregon"],
  ["PA", "Pennsylvania"],
  ["RI", "Rhode Island"],
  ["SC", "South Carolina"],
  ["SD", "South Dakota"],
  ["TN", "Tennessee"],
  ["TX", "Texas"],
  ["UT", "Utah"],
  ["VT", "Vermont"],
  ["VA", "Virginia"],
  ["WA", "Washington"],
  ["WV", "West Virginia"],
  ["WI", "Wisconsin"],
  ["WY", "Wyoming"],
];

export const AD_TARGET_OPTIONS: readonly AdTargetOption[] = [
  ...US_STATES.map(([code, label]): AdTargetOption => ({
    code: `US-${code}`,
    label,
    regionGroup: "north-america",
    scope: "north-america",
    type: "state",
  })),
  {
    code: "EU-UK",
    label: "United Kingdom",
    regionGroup: "europe",
    scope: "global",
    type: "country",
  },
  {
    code: "EU-DE",
    label: "Germany",
    regionGroup: "europe",
    scope: "global",
    type: "country",
  },
  {
    code: "EU-FR",
    label: "France",
    regionGroup: "europe",
    scope: "global",
    type: "country",
  },
  {
    code: "EU-ES",
    label: "Spain",
    regionGroup: "europe",
    scope: "global",
    type: "country",
  },
  {
    code: "EU-NL",
    label: "Netherlands",
    regionGroup: "europe",
    scope: "global",
    type: "country",
  },
  {
    code: "AF-NG",
    label: "Nigeria",
    regionGroup: "africa",
    scope: "global",
    type: "country",
  },
  {
    code: "AF-ZA",
    label: "South Africa",
    regionGroup: "africa",
    scope: "global",
    type: "country",
  },
  {
    code: "AF-EG",
    label: "Egypt",
    regionGroup: "africa",
    scope: "global",
    type: "country",
  },
  {
    code: "AF-KE",
    label: "Kenya",
    regionGroup: "africa",
    scope: "global",
    type: "country",
  },
  {
    code: "AF-GH",
    label: "Ghana",
    regionGroup: "africa",
    scope: "global",
    type: "country",
  },
];

export const AD_PLACEMENT_OPTIONS: readonly {
  readonly label: string;
  readonly value: AdPlacement;
}[] = [
  { label: "Audio pre-roll", value: "audio_preroll" },
  { label: "Video pre-roll", value: "video_preroll" },
  { label: "Display overlay", value: "video_overlay" },
  { label: "Sponsored queue", value: "sponsored_queue" },
  { label: "Featured rail", value: "featured_rail" },
  { label: "Battle boost", value: "battle_boost" },
];

export const AD_FORMAT_OPTIONS: readonly {
  readonly label: string;
  readonly value: AdCreativeFormat;
}[] = [
  { label: "Audio", value: "audio" },
  { label: "Video", value: "video" },
  { label: "Image", value: "image" },
];

export const AD_BILLING_OPTIONS: readonly {
  readonly description: string;
  readonly label: string;
  readonly value: AdBillingType;
}[] = [
  {
    description: "Impressions are billed against your prepaid wallet balance.",
    label: "Prepaid wallet",
    value: "prepaid_wallet",
  },
  {
    description: "Campaign spend is billed on a recurring schedule.",
    label: "Recurring billing",
    value: "upfront_recurring",
  },
];

export const AD_SCOPE_OPTIONS: readonly {
  readonly label: string;
  readonly value: AdTargetScope;
}[] = [
  { label: "North America", value: "north-america" },
  { label: "Europe", value: "europe" },
  { label: "Africa", value: "africa" },
  { label: "All regions", value: "all" },
];

export const DEFAULT_AD_TARGETS = ["US-AR"] as const;
export const DEFAULT_BUDGET_DOLLARS = "50";
export const DEFAULT_IMPRESSION_CAP = "1000";

const isValidHttpUrl = (value: string): boolean => {
  try {
    const parsed = new URL(value.trim());
    return parsed.protocol === "http:" || parsed.protocol === "https:";
  } catch {
    return false;
  }
};

export const placementLabel = (value: string): string =>
  AD_PLACEMENT_OPTIONS.find((option) => option.value === value)?.label ??
  value.replaceAll("_", " ");

export const adFormatLabel = (value: string): string =>
  AD_FORMAT_OPTIONS.find((option) => option.value === value)?.label ?? value;

export const formatCents = (cents: number, currency = "USD"): string =>
  new Intl.NumberFormat("en-US", {
    currency,
    style: "currency",
  }).format((cents || 0) / 100);

export const adTargetLabel = (code: string): string =>
  AD_TARGET_OPTIONS.find((option) => option.code === code)?.label ?? code;

export const targetsFromCodes = (codes: readonly string[]): AdTarget[] => {
  const unique = [...new Set(codes)];
  return unique.map((code) => ({
    targetCode: code,
    targetType: code.startsWith("US-") ? "state" : "country",
  }));
};

export const selectTargetsForScope = (scope: AdTargetScope): string[] => {
  if (scope === "all") {
    return AD_TARGET_OPTIONS.map((option) => option.code);
  }
  return AD_TARGET_OPTIONS.filter((option) => option.regionGroup === scope).map(
    (option) => option.code
  );
};

export const creativeFormatForMime = (
  mimeType: string | null | undefined,
  uri = ""
): AdCreativeFormat => {
  const mime = (mimeType ?? "").toLowerCase(),
    target = uri.toLowerCase();
  if (
    mime.startsWith("image/") ||
    /\.(?:png|jpe?g|webp|gif|heic)$/u.test(target)
  ) {
    return "image";
  }
  if (mime.startsWith("video/") || /\.(?:mp4|mov|webm|m4v)$/u.test(target)) {
    return "video";
  }
  return "audio";
};

export const defaultPlacementForFormat = (
  format: AdCreativeFormat
): AdPlacement => {
  if (format === "video") {
    return "video_preroll";
  }
  if (format === "image") {
    return "video_overlay";
  }
  return "audio_preroll";
};

export const validateAdCampaign = (
  input: AdCampaignFormInput
): AdCampaignValidationIssue | null => {
  const name = input.name.trim();
  if (!name) {
    return { message: "Add a campaign name.", stepId: "details" };
  }
  if (name.length > 120) {
    return {
      message: "Keep the campaign name under 120 characters.",
      stepId: "details",
    };
  }
  if (
    !AD_PLACEMENT_OPTIONS.some((option) => option.value === input.placement)
  ) {
    return { message: "Choose a placement.", stepId: "details" };
  }
  if (!AD_FORMAT_OPTIONS.some((option) => option.value === input.format)) {
    return { message: "Choose a creative format.", stepId: "creative" };
  }
  if (!isValidHttpUrl(input.destinationUrl)) {
    return {
      message: "Enter a full destination link that starts with https://.",
      stepId: "details",
    };
  }
  if (!isValidHttpUrl(input.creativeUrl)) {
    return {
      message: "Upload a creative file or add a direct link to it.",
      stepId: "creative",
    };
  }
  if (
    input.creativeImageUrl !== undefined &&
    input.creativeImageUrl.trim() &&
    !isValidHttpUrl(input.creativeImageUrl)
  ) {
    return {
      message: "Enter a valid image link that starts with https://.",
      stepId: "creative",
    };
  }
  if (targetsFromCodes(input.targetCodes).length === 0) {
    return {
      message: "Choose at least one audience target.",
      stepId: "targeting",
    };
  }
  const budget = Number(input.budgetDollars.trim());
  if (!Number.isFinite(budget) || budget <= 0) {
    return {
      message: "Enter a daily budget above $0.",
      stepId: "budget",
    };
  }
  const cap = Number(input.dailyImpressionCap.trim());
  if (!Number.isInteger(cap) || cap <= 0) {
    return {
      message: "Enter a daily impression cap of at least 1.",
      stepId: "budget",
    };
  }
  if (Boolean(input.entityType) !== Boolean(input.entityId)) {
    return {
      message: "Choose what to promote or clear the promoted item.",
      stepId: "details",
    };
  }
  if (input.startDate && input.endDate && input.endDate <= input.startDate) {
    return {
      message: "The end date must be after the start date.",
      stepId: "budget",
    };
  }
  return null;
};

export const buildAdCampaignPayload = (input: AdCampaignFormInput) => {
  const creativeUrl = input.creativeUrl.trim(),
    imageUrl = input.creativeImageUrl?.trim(),
    entityId = input.entityId?.trim(),
    dailyBudgetCents = Math.round(Number(input.budgetDollars.trim()) * 100),
    dailyImpressionCap = Number(input.dailyImpressionCap.trim());

  return {
    allowConquest: input.allowConquest,
    billingType: input.billingType,
    clickthroughUrl: input.destinationUrl.trim(),
    creativeFormat: input.format,
    ...(input.format === "image" && imageUrl
      ? { creativeImageUrl: imageUrl }
      : {}),
    creativeUrl,
    dailyBudgetCents,
    dailyImpressionCap,
    ...(input.endDate ? { endDate: input.endDate.toISOString() } : {}),
    ...(entityId && input.entityType
      ? { entityId, entityType: input.entityType }
      : {}),
    name: input.name.trim(),
    placement: input.placement,
    ...(input.startDate ? { startDate: input.startDate.toISOString() } : {}),
    targets: targetsFromCodes(input.targetCodes),
  };
};

export const AD_CAMPAIGN_STATUS_LABELS: Record<string, string> = {
  active: "Active",
  draft: "Draft",
  exhausted_for_today: "Daily budget reached",
  expired: "Expired",
  paused: "Paused",
  pending_review: "In review",
  rejected: "Needs changes",
};

export const isSubmittableCampaignStatus = (status: string): boolean =>
  status === "draft" || status === "rejected";
