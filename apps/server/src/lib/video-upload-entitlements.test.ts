import { describe, expect, it } from "vitest";

import { resolveVideoUploadPolicy } from "./video-upload-entitlements";

describe("resolveVideoUploadPolicy", () => {
  it("gives Pro+ members verified badges and premium processing", () => {
    expect(resolveVideoUploadPolicy(true)).toEqual({
      verifiedOnPlatform: true,
      videoQuality: "premium",
    });
  });

  it("keeps non-members on basic processing without a badge", () => {
    expect(resolveVideoUploadPolicy(false)).toEqual({
      verifiedOnPlatform: false,
      videoQuality: "basic",
    });
  });
});
