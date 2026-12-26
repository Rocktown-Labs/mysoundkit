/* oxlint-disable one-var, sort-vars */
/**
 * Video upload transport for React Native.
 *
 * Mirrors the web direct upload: create the video through the API first, then
 * PUT the whole file to the returned upload URL with progress. The native
 * transport does not chunk or resume files, so large uploads should stay in
 * the foreground until they finish.
 */
import { File as ExpoFile } from "expo-file-system";

import type { PickedVideoFile } from "./video-upload-protocol";

const clampProgress = (value: number) =>
  Number.isFinite(value) ? Math.max(0, Math.min(value, 1)) : 0;

export const uploadVideoFile = async ({
  file,
  onProgress,
  signal,
  uploadUrl,
}: {
  readonly file: PickedVideoFile;
  readonly onProgress?: (fraction: number) => void;
  readonly signal?: AbortSignal;
  readonly uploadUrl: string;
}): Promise<void> => {
  const targetUrl = uploadUrl.trim();

  if (!targetUrl) {
    throw new Error("We couldn't start your video upload. Please try again.");
  }

  let result;

  try {
    result = await new ExpoFile(file.uri).upload(targetUrl, {
      headers: {
        "Content-Type": file.mimeType || "application/octet-stream",
      },
      httpMethod: "PUT",
      onProgress: ({ bytesSent, totalBytes }) => {
        onProgress?.(
          totalBytes > 0 ? clampProgress(bytesSent / totalBytes) : 0
        );
      },
      signal,
    });
  } catch (error) {
    if (error instanceof Error && error.name === "AbortError") {
      throw new Error("Upload cancelled.", { cause: error });
    }
    throw new Error(
      "We couldn't upload your video. Check your connection and try again.",
      { cause: error }
    );
  }

  if (result.status < 200 || result.status >= 300) {
    throw new Error("We couldn't upload your video. Please try again.");
  }

  onProgress?.(1);
};
