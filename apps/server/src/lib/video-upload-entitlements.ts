export type VideoUploadQuality = "basic" | "premium";

export interface VideoUploadPolicy {
  /** Processing quality requested for native uploads. */
  readonly videoQuality: VideoUploadQuality;
  /** Whether an on-platform upload earns the verified badge. */
  readonly verifiedOnPlatform: boolean;
}

/**
 * Premium uploads earn the verified badge and 4K-ready processing. Everyone
 * else keeps basic processing and no platform badge.
 */
export const resolveVideoUploadPolicy = (
  isPremium: boolean
): VideoUploadPolicy => ({
  verifiedOnPlatform: isPremium,
  videoQuality: isPremium ? "premium" : "basic",
});
