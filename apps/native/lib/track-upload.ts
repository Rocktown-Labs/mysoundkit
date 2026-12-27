/* oxlint-disable one-var, sort-vars, promise/avoid-new, promise/prefer-await-to-callbacks, unicorn/no-useless-undefined, unicorn/prefer-add-event-listener, unicorn/no-negated-condition, unicorn/prefer-add-event-listener */
/* eslint-disable one-var, sort-vars, promise/avoid-new, promise/prefer-await-to-callbacks, unicorn/no-useless-undefined, unicorn/prefer-add-event-listener, unicorn/no-negated-condition, unicorn/prefer-add-event-listener */
/**
 * Track media upload transport for React Native.
 *
 * Talks to the same Better Upload routes as the web form
 * (`/v1/uploads/track-source` for masters/stems, `/v1/uploads/media` for
 * cover art) using the session cookie from `authenticatedFetch`, then PUTs the
 * bytes straight to the returned storage URL:
 * - non-multipart targets (local dev transport): one whole-file PUT
 * - multipart targets (production R2): whole-file PUT for a single part,
 *   sliced Blob PUTs for multi-part files, then CompleteMultipartUpload
 */
import { File as ExpoFile } from "expo-file-system";

import { API_V1_URL, MEDIA_UPLOAD_URL } from "./api";
import { authenticatedFetch } from "./authenticated-fetch";
import {
  buildCompleteMultipartXml,
  getUploadErrorMessage,
  getUploadPartRange,
  normalizeEtag,
  parseSignedUploadResponse,
} from "./track-upload-protocol";
import type {
  SignedUploadTarget,
  UploadFileDescriptor,
  UploadedPart,
} from "./track-upload-protocol";

export type TrackUploadRoute = "track-source" | "media";

export interface UploadedTrackFile {
  readonly key: string;
  readonly name: string;
  readonly size: number;
  readonly type: string;
}

interface BaseUploadTrackFileOptions {
  readonly file: UploadFileDescriptor;
  readonly onProgress?: (fraction: number) => void;
  readonly signal?: AbortSignal;
}

export type UploadTrackFileOptions =
  | (BaseUploadTrackFileOptions & {
      readonly metadata?: undefined;
      readonly route: "media";
    })
  | (BaseUploadTrackFileOptions & {
      readonly metadata: { readonly trackId: string };
      readonly route: "track-source";
    });

const UPLOAD_ROUTE_URLS: Record<TrackUploadRoute, string> = {
    media: MEDIA_UPLOAD_URL,
    "track-source": `${API_V1_URL}/uploads/track-source`,
  },
  clampProgress = (value: number) =>
    Number.isFinite(value) ? Math.max(0, Math.min(value, 1)) : 0,
  findHeader = (
    headers: Record<string, string> | undefined,
    name: string
  ): string => {
    if (!headers) {
      return "";
    }

    const target = name.toLowerCase();

    for (const [key, value] of Object.entries(headers)) {
      if (key.toLowerCase() === target) {
        return value;
      }
    }

    return "";
  };

/** Resolves local file size when a picker does not report it. */
export const resolveFileSize = (uri: string, reported?: number): number => {
  if (reported && reported > 0) {
    return reported;
  }

  try {
    const { size } = new ExpoFile(uri);

    return typeof size === "number" && size > 0 ? size : 0;
  } catch {
    return 0;
  }
};

export const requestSignedUpload = async ({
  file,
  metadata,
  route,
  signal,
}: {
  file: UploadFileDescriptor;
  metadata?: Record<string, unknown>;
  route: TrackUploadRoute;
  signal?: AbortSignal;
}): Promise<SignedUploadTarget> => {
  const response = await authenticatedFetch(UPLOAD_ROUTE_URLS[route], {
      body: JSON.stringify({
        files: [{ name: file.name, size: file.size, type: file.type }],
        metadata,
        route,
      }),
      headers: { "Content-Type": "application/json" },
      method: "POST",
      signal,
    }),
    payload: unknown = await response.json().catch(() => null);

  if (!response.ok) {
    throw new Error(
      getUploadErrorMessage(response.status, payload, "Upload could not start.")
    );
  }

  return parseSignedUploadResponse(payload, file);
};

/** Uploads a whole file to a presigned URL and resolves with the response headers. */
const putFileWithProgress = async ({
    file,
    headers = {},
    onProgress,
    signal,
    signedUrl,
  }: {
    file: UploadFileDescriptor;
    headers?: Record<string, string>;
    onProgress?: (fraction: number) => void;
    signal?: AbortSignal;
    signedUrl: string;
  }): Promise<Record<string, string>> => {
    const result = await new ExpoFile(file.uri).upload(signedUrl, {
      headers: {
        ...headers,
        "Content-Type": file.type || "application/octet-stream",
      },
      httpMethod: "PUT",
      onProgress: ({ bytesSent, totalBytes }) => {
        onProgress?.(
          totalBytes > 0 ? clampProgress((bytesSent / totalBytes) * 0.99) : 0
        );
      },
      signal,
    });

    if (result.status < 200 || result.status >= 300) {
      throw new Error(
        `Storage rejected the upload (HTTP ${result.status}). Please try again.`
      );
    }

    return result.headers ?? {};
  },
  /** PUTs a Blob slice with upload progress (used for multi-part files). */
  putBlobWithProgress = ({
    blob,
    onProgress,
    signal,
    signedUrl,
  }: {
    blob: Blob;
    onProgress?: (fraction: number) => void;
    signal?: AbortSignal;
    signedUrl: string;
  }): Promise<string> =>
    new Promise((resolve, reject) => {
      if (signal?.aborted) {
        reject(new Error("Upload cancelled."));
        return;
      }

      const xhr = new XMLHttpRequest();
      let settled = false;
      const cleanup = () => {
          signal?.removeEventListener("abort", handleAbort);
          xhr.onerror = null;
          xhr.onabort = null;
          xhr.onload = null;
          xhr.upload.onprogress = null;
        },
        finish = (callback: () => void) => {
          if (settled) {
            return;
          }
          settled = true;
          cleanup();
          callback();
        },
        handleAbort = () => {
          xhr.abort();
          finish(() => reject(new Error("Upload cancelled.")));
        };

      signal?.addEventListener("abort", handleAbort);
      xhr.onload = () => {
        if (xhr.status >= 200 && xhr.status < 300) {
          const etag =
            xhr.getResponseHeader("ETag") ??
            xhr.getResponseHeader("etag") ??
            "";

          finish(() => resolve(etag));
        } else {
          finish(() =>
            reject(
              new Error(
                `Storage rejected part of the upload (HTTP ${xhr.status}). Please try again.`
              )
            )
          );
        }
      };
      xhr.onerror = () =>
        finish(() =>
          reject(new Error("Network error while uploading part of the file."))
        );
      xhr.onabort = () => finish(() => reject(new Error("Upload cancelled.")));
      xhr.upload.onprogress = (event) => {
        if (event.lengthComputable && event.total > 0) {
          onProgress?.(clampProgress((event.loaded / event.total) * 0.99));
        }
      };
      xhr.open("PUT", signedUrl, true);
      xhr.send(blob);
    }),
  completeMultipartUpload = async (
    target: SignedUploadTarget,
    parts: readonly UploadedPart[],
    signal?: AbortSignal
  ) => {
    if (!target.completeSignedUrl) {
      throw new Error("Storage did not return a completion URL.");
    }

    const response = await fetch(target.completeSignedUrl, {
      body: buildCompleteMultipartXml(parts),
      headers: { "Content-Type": "application/xml" },
      method: "POST",
      signal,
    });

    if (!response.ok) {
      throw new Error("The uploaded audio could not be finalized in storage.");
    }
  },
  abortMultipartUpload = async (target: SignedUploadTarget) => {
    if (!target.abortSignedUrl) {
      return;
    }

    await fetch(target.abortSignedUrl, { method: "DELETE" }).catch(
      () => undefined
    );
  },
  uploadMultipartTarget = async ({
    file,
    onProgress,
    signal,
    target,
  }: {
    file: UploadFileDescriptor;
    onProgress?: (fraction: number) => void;
    signal?: AbortSignal;
    target: SignedUploadTarget;
  }) => {
    const parts = target.parts ?? [],
      partSize = target.partSize ?? file.size;

    if (parts.length === 0) {
      throw new Error("Storage did not return any upload parts.");
    }

    try {
      // A single-part multipart upload is just the whole file plus Complete.
      if (parts.length === 1) {
        const [onlyPart] = parts,
          headers = await putFileWithProgress({
            file,
            onProgress,
            signal,
            signedUrl: onlyPart.signedUrl,
          }),
          etag = normalizeEtag(
            findHeader(headers, "etag") || headers.etag || headers.ETag
          );

        await completeMultipartUpload(
          target,
          [{ etag, number: onlyPart.partNumber }],
          signal
        );
        onProgress?.(1);
        return;
      }

      const source = new ExpoFile(file.uri),
        partProgress = new Map<number, number>(),
        uploadedParts: UploadedPart[] = [],
        reportCombinedProgress = () => {
          let total = 0;

          for (const part of parts) {
            total += partProgress.get(part.partNumber) ?? 0;
          }

          onProgress?.(clampProgress((total / parts.length) * 0.99));
        };

      for (const part of parts) {
        const { end, start } = getUploadPartRange({
            fileSize: file.size,
            part,
            partSize,
          }),
          blob = source.slice(
            start,
            end,
            file.type || "application/octet-stream"
          ),
          etag = await putBlobWithProgress({
            blob,
            onProgress: (fraction) => {
              partProgress.set(part.partNumber, fraction);
              reportCombinedProgress();
            },
            signal,
            signedUrl: part.signedUrl,
          });

        uploadedParts.push({
          etag: normalizeEtag(etag),
          number: part.partNumber,
        });
      }

      await completeMultipartUpload(target, uploadedParts, signal);
      onProgress?.(1);
    } catch (error) {
      await abortMultipartUpload(target);
      throw error;
    }
  };

/** Uploads one picked file through Better Upload and returns its object key. */
export const uploadTrackFile = async ({
  file,
  metadata,
  onProgress,
  route,
  signal,
}: UploadTrackFileOptions): Promise<UploadedTrackFile> => {
  if (!file.uri) {
    throw new Error("The selected file could not be read. Pick it again.");
  }
  if (!file.size || file.size <= 0) {
    throw new Error("The selected file is empty. Pick it again.");
  }

  const target = await requestSignedUpload({ file, metadata, route, signal });

  if (target.kind === "single") {
    if (!target.signedUrl) {
      throw new Error("Storage did not return an upload URL.");
    }

    await putFileWithProgress({
      file,
      onProgress,
      signal,
      signedUrl: target.signedUrl,
    });
    onProgress?.(1);
  } else {
    await uploadMultipartTarget({ file, onProgress, signal, target });
  }

  return {
    key: target.key,
    name: file.name,
    size: file.size,
    type: file.type,
  };
};
