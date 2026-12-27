/* oxlint-disable one-var, sort-vars, unicorn/consistent-function-scoping, promise/avoid-new */
/* eslint-disable one-var, sort-vars, unicorn/consistent-function-scoping, promise/avoid-new */
import { createAudioPlayer } from "expo-audio";

const DEFAULT_PROBE_TIMEOUT_MS = 5000;

/**
 * Reads the duration of a local audio file without playing it. Resolves to
 * null when the platform cannot determine the duration in time so callers can
 * block duration-dependent checks instead of guessing.
 */
export const probeAudioDurationMs = (
  uri: string,
  timeoutMs = DEFAULT_PROBE_TIMEOUT_MS
): Promise<null | number> =>
  new Promise((resolve) => {
    let settled = false,
      player: ReturnType<typeof createAudioPlayer> | null = null,
      subscription: { remove: () => void } | null = null,
      timeout: ReturnType<typeof setTimeout> | null = null;

    const finish = (durationMs: null | number) => {
      if (settled) {
        return;
      }
      settled = true;
      if (timeout) {
        clearTimeout(timeout);
      }
      subscription?.remove();
      try {
        player?.remove();
      } catch {
        // Removing an already released player is harmless.
      }
      resolve(durationMs);
    };

    const toMs = (seconds: unknown): null | number =>
      typeof seconds === "number" && Number.isFinite(seconds) && seconds > 0
        ? Math.round(seconds * 1000)
        : null;

    try {
      player = createAudioPlayer({ uri });
      const immediate = toMs(player.duration);

      if (immediate) {
        finish(immediate);
        return;
      }

      subscription = player.addListener("playbackStatusUpdate", (status) => {
        if (status.isLoaded) {
          const durationMs = toMs(status.duration);

          if (durationMs) {
            finish(durationMs);
          }
        }
      });
      timeout = setTimeout(() => finish(toMs(player?.duration)), timeoutMs);
    } catch {
      finish(null);
    }
  });
