/* eslint-disable one-var, sort-vars */
import { describe, expect, it } from "vitest";

import {
  AD_TARGET_OPTIONS,
  buildAdCampaignPayload,
  creativeFormatForMime,
  defaultPlacementForFormat,
  formatCents,
  isSubmittableCampaignStatus,
  placementLabel,
  selectTargetsForScope,
  targetsFromCodes,
  validateAdCampaign,
} from "./ads-protocol";
import type { AdCampaignFormInput } from "./ads-protocol";

const baseForm: AdCampaignFormInput = {
  allowConquest: true,
  billingType: "prepaid_wallet",
  budgetDollars: "50",
  creativeUrl: "https://media.example.com/uploads/user_1/media/spot.mp3",
  dailyImpressionCap: "1000",
  destinationUrl: "https://mysoundkit.com/tracks/123",
  format: "audio",
  name: "  Summer Single Pre-Roll  ",
  placement: "audio_preroll",
  targetCodes: ["US-AR"],
};

describe("native ads protocol", () => {
  it("maps audience codes to server targets and supports scopes", () => {
    expect(targetsFromCodes(["US-AR", "EU-UK", "US-AR"])).toEqual([
      { targetCode: "US-AR", targetType: "state" },
      { targetCode: "EU-UK", targetType: "country" },
    ]);
    expect(selectTargetsForScope("north-america")).toContain("US-AR");
    expect(selectTargetsForScope("all")).toHaveLength(AD_TARGET_OPTIONS.length);
    expect(selectTargetsForScope("europe")).toContain("EU-UK");
    expect(selectTargetsForScope("europe")).not.toContain("US-AR");
  });

  it("validates name, URLs, targeting, and budget", () => {
    expect(validateAdCampaign(baseForm)).toBeNull();
    expect(validateAdCampaign({ ...baseForm, name: " " })?.stepId).toBe(
      "details"
    );
    expect(
      validateAdCampaign({ ...baseForm, destinationUrl: "mysoundkit.com" })
        ?.stepId
    ).toBe("details");
    expect(validateAdCampaign({ ...baseForm, creativeUrl: "" })?.stepId).toBe(
      "creative"
    );
    expect(validateAdCampaign({ ...baseForm, targetCodes: [] })?.stepId).toBe(
      "targeting"
    );
    expect(
      validateAdCampaign({ ...baseForm, budgetDollars: "0" })?.stepId
    ).toBe("budget");
    expect(
      validateAdCampaign({ ...baseForm, dailyImpressionCap: "2.5" })?.stepId
    ).toBe("budget");
  });

  it("builds the create campaign payload with cents and targets", () => {
    expect(buildAdCampaignPayload(baseForm)).toEqual({
      allowConquest: true,
      billingType: "prepaid_wallet",
      clickthroughUrl: "https://mysoundkit.com/tracks/123",
      creativeFormat: "audio",
      creativeUrl: "https://media.example.com/uploads/user_1/media/spot.mp3",
      dailyBudgetCents: 5000,
      dailyImpressionCap: 1000,
      name: "Summer Single Pre-Roll",
      placement: "audio_preroll",
      targets: [{ targetCode: "US-AR", targetType: "state" }],
    });

    expect(
      buildAdCampaignPayload({
        ...baseForm,
        creativeImageUrl: "https://media.example.com/banner.png",
        format: "image",
        placement: "video_overlay",
      })
    ).toMatchObject({
      creativeFormat: "image",
      creativeImageUrl: "https://media.example.com/banner.png",
      placement: "video_overlay",
    });
  });

  it("formats money, labels, and creative formats", () => {
    expect(formatCents(12_345)).toBe("$123.45");
    expect(placementLabel("audio_preroll")).toBe("Audio pre-roll");
    expect(placementLabel("unknown_kind")).toBe("unknown kind");
    expect(creativeFormatForMime("image/png")).toBe("image");
    expect(creativeFormatForMime("video/mp4")).toBe("video");
    expect(creativeFormatForMime("application/octet-stream", "clip.mov")).toBe(
      "video"
    );
    expect(creativeFormatForMime("audio/mpeg")).toBe("audio");
    expect(defaultPlacementForFormat("image")).toBe("video_overlay");
    expect(defaultPlacementForFormat("audio")).toBe("audio_preroll");
    expect(isSubmittableCampaignStatus("draft")).toBe(true);
    expect(isSubmittableCampaignStatus("rejected")).toBe(true);
    expect(isSubmittableCampaignStatus("active")).toBe(false);
  });
});
