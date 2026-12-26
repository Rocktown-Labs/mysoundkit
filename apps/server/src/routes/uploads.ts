/* oxlint-disable one-var, sort-vars, complexity */
import { RejectUpload, handleRequest, route } from "@better-upload/server";
import type { Router } from "@better-upload/server";
import { cloudflare } from "@better-upload/server/clients";
import { OpenAPIHono, createRoute, z } from "@hono/zod-openapi";
import { createAuth } from "@soundkit/auth";
import { createDb, isDatabaseConfigured } from "@soundkit/db";
import { tracks, userProfiles } from "@soundkit/db/schema/app";
import { env } from "@soundkit/env/server";
import { and, eq } from "drizzle-orm";
import type { Context } from "hono";
import * as HttpStatusCodes from "stoker/http-status-codes";
import jsonContent from "stoker/openapi/helpers/json-content";

import { messageResponseSchema } from "@/lib/schemas";
import type { AppEnv } from "@/lib/types";
import { recordUploadIntent } from "@/lib/upload-intents";
import { logInfo, logWarn } from "@/middleware/structured-logging";

const app = new OpenAPIHono<AppEnv>(),
  uploadConfigKeys = [
    "UPLOAD_BUCKET_NAME",
    "CLOUDFLARE_ACCOUNT_ID",
    "CLOUDFLARE_ACCESS_KEY_ID",
    "CLOUDFLARE_SECRET_ACCESS_KEY",
  ] as const;

type UploadConfigKey =
  | (typeof uploadConfigKeys)[number]
  | "BETTER_AUTH_SECRET"
  | "CLOUDFLARE_R2_JURISDICTION"
  | "UPLOAD_LOCAL_MODE"
  | "UPLOAD_LOCAL_SECRET";

const getEnvValue = (key: UploadConfigKey) => {
    const value = (env as unknown as Record<string, unknown>)[key];

    return typeof value === "string" && value.length > 0 ? value : null;
  },
  getUploadJurisdiction = (): "eu" | "fedramp" | undefined => {
    const jurisdiction = getEnvValue("CLOUDFLARE_R2_JURISDICTION");

    if (jurisdiction === "eu" || jurisdiction === "fedramp") {
      return jurisdiction;
    }

    return undefined;
  },
  getUploadConfig = () => {
    const bucketName = getEnvValue("UPLOAD_BUCKET_NAME"),
      accountId = getEnvValue("CLOUDFLARE_ACCOUNT_ID"),
      accessKeyId = getEnvValue("CLOUDFLARE_ACCESS_KEY_ID"),
      secretAccessKey = getEnvValue("CLOUDFLARE_SECRET_ACCESS_KEY"),
      missing: UploadConfigKey[] = [];

    if (!bucketName) {
      missing.push("UPLOAD_BUCKET_NAME");
    }
    if (!accountId) {
      missing.push("CLOUDFLARE_ACCOUNT_ID");
    }
    if (!accessKeyId) {
      missing.push("CLOUDFLARE_ACCESS_KEY_ID");
    }
    if (!secretAccessKey) {
      missing.push("CLOUDFLARE_SECRET_ACCESS_KEY");
    }

    if (!bucketName || !accountId || !accessKeyId || !secretAccessKey) {
      return { missing, ready: false as const };
    }

    return {
      accessKeyId,
      accountId,
      bucketName,
      jurisdiction: getUploadJurisdiction(),
      ready: true as const,
      secretAccessKey,
    };
  },
  uploadConfigMessage = (missing: readonly UploadConfigKey[]) =>
    `Upload storage credentials are not configured yet. Missing: ${missing.join(
      ", "
    )}.`,
  createObjectKey = ({
    entityId,
    fileName,
    prefix,
    userId,
  }: {
    entityId?: string;
    fileName: string;
    prefix: string;
    userId: string;
  }) => {
    const sanitizedName = fileName.replaceAll(/\s+/gu, "-"),
      entityPath = entityId ? `${entityId}/source/` : "";

    return `${prefix}/${userId}/${entityPath}${crypto.randomUUID()}-${sanitizedName}`;
  };

export const isAllowedUploadKeyForAssetKind = ({
  assetKind,
  objectKey,
  userId,
}: {
  assetKind: string;
  objectKey: string;
  userId: string;
}): boolean => {
  if (assetKind === "master" || assetKind === "variant_audio") {
    return objectKey.startsWith(`tracks/${userId}/`);
  }
  if (assetKind === "cover_art" || assetKind === "artwork") {
    return objectKey.startsWith(`uploads/${userId}/`);
  }
  return (
    objectKey.startsWith(`tracks/${userId}/`) ||
    objectKey.startsWith(`uploads/${userId}/`) ||
    objectKey.startsWith(`projects/${userId}/`)
  );
};

const requireUploadUser = async (request: Request) => {
    const session = await createAuth().api.getSession({
      headers: request.headers,
    });

    if (!session?.user?.id) {
      throw new RejectUpload("Sign in is required before uploading files.");
    }

    return session.user.id;
  },
  requireArtistUploadUser = async (request: Request) => {
    const userId = await requireUploadUser(request);

    if (!isDatabaseConfigured()) {
      return userId;
    }

    const db = createDb(),
      [profile] = await db
        .select({ accountType: userProfiles.accountType })
        .from(userProfiles)
        .where(eq(userProfiles.userId, userId))
        .limit(1);

    if (profile?.accountType !== "artist") {
      throw new RejectUpload(
        "Convert to an artist account before uploading tracks."
      );
    }

    return userId;
  },
  createUploadRouter = (): Router | null => {
    const uploadConfig = getUploadConfig();

    if (!uploadConfig.ready) {
      return null;
    }

    return {
      bucketName: uploadConfig.bucketName,
      client: cloudflare({
        accessKeyId: uploadConfig.accessKeyId,
        accountId: uploadConfig.accountId,
        jurisdiction: uploadConfig.jurisdiction,
        secretAccessKey: uploadConfig.secretAccessKey,
      }),
      routes: {
        media: route({
          fileTypes: [
            "audio/*",
            "image/*",
            "video/*",
            "application/octet-stream",
          ],
          maxFileSize: 1024 * 1024 * 1024 * 2,
          multipart: true,
          multipleFiles: true,
          onBeforeUpload: async ({ files, req }) => {
            if (files.length === 0) {
              throw new RejectUpload("At least one file is required.");
            }

            const userId = await requireArtistUploadUser(req);

            return {
              generateObjectInfo: async ({ file }) => {
                const key = createObjectKey({
                  fileName: file.name,
                  prefix: "uploads",
                  userId,
                });
                await recordUploadIntent({
                  fileName: file.name,
                  mimeType: file.type,
                  objectKey: key,
                  route: "media",
                  sizeBytes: file.size,
                  userId,
                });
                return { key };
              },
            };
          },
        }),
        "profile-media": route({
          fileTypes: ["image/*"],
          maxFileSize: 1024 * 1024 * 10,
          maxFiles: 1,
          multipleFiles: true,
          onBeforeUpload: async ({ files, req }) => {
            if (files.length === 0) {
              throw new RejectUpload("Select an image before uploading.");
            }

            const userId = await requireUploadUser(req);

            return {
              generateObjectInfo: async ({ file }) => {
                const key = createObjectKey({
                  fileName: file.name,
                  prefix: "profiles",
                  userId,
                });
                await recordUploadIntent({
                  fileName: file.name,
                  mimeType: file.type,
                  objectKey: key,
                  route: "profile-media",
                  sizeBytes: file.size,
                  userId,
                });
                return { key };
              },
            };
          },
        }),
        "project-assets": route({
          fileTypes: [
            "audio/*",
            "image/*",
            "application/pdf",
            "application/octet-stream",
          ],
          maxFileSize: 1024 * 1024 * 1024 * 2,
          multipart: true,
          multipleFiles: true,
          onBeforeUpload: async ({ files, req }) => {
            if (files.length === 0) {
              throw new RejectUpload("At least one project file is required.");
            }

            const userId = await requireArtistUploadUser(req);

            return {
              generateObjectInfo: async ({ file }) => {
                const key = createObjectKey({
                  fileName: file.name,
                  prefix: "projects",
                  userId,
                });
                await recordUploadIntent({
                  fileName: file.name,
                  mimeType: file.type,
                  objectKey: key,
                  route: "project-assets",
                  sizeBytes: file.size,
                  userId,
                });
                return { key };
              },
            };
          },
        }),
        "track-source": route({
          clientMetadataSchema: z.object({ trackId: z.string().min(1) }),
          fileTypes: [
            "audio/*",
            "application/octet-stream",
            "application/vnd.rar",
            "application/x-rar-compressed",
            "application/x-tar",
            "application/zip",
          ],
          maxFileSize: 1024 * 1024 * 1024 * 2,
          multipart: true,
          multipleFiles: true,
          onBeforeUpload: async ({ clientMetadata, files, req }) => {
            if (files.length === 0) {
              throw new RejectUpload("At least one track file is required.");
            }

            const userId = await requireArtistUploadUser(req),
              [track] = await createDb()
                .select({ id: tracks.id })
                .from(tracks)
                .where(
                  and(
                    eq(tracks.id, clientMetadata.trackId),
                    eq(tracks.ownerUserId, userId)
                  )
                )
                .limit(1);
            if (!track) {
              throw new RejectUpload("Track upload authorization failed.");
            }

            logInfo({
              event: "upload_presigned_url_requested",
              fileCount: files.length,
              fileNames: files.map((file) => file.name),
              fileSizes: files.map((file) => file.size),
              route: "track-source",
              trackId: track.id,
              userId,
            });

            return {
              generateObjectInfo: async ({ file }) => {
                const key = createObjectKey({
                  entityId: track.id,
                  fileName: file.name,
                  prefix: "tracks",
                  userId,
                });
                await recordUploadIntent({
                  entityId: track.id,
                  fileName: file.name,
                  mimeType: file.type,
                  objectKey: key,
                  route: "track-source",
                  sizeBytes: file.size,
                  userId,
                });
                return { key };
              },
            };
          },
        }),
      },
    };
  };

app.openapi(
  createRoute({
    method: "get",
    path: "/",
    responses: {
      [HttpStatusCodes.OK]: jsonContent(
        messageResponseSchema,
        "Upload route status"
      ),
    },
    tags: ["Uploads"],
  }),
  (c) =>
    c.json(
      {
        message: (() => {
          const uploadConfig = getUploadConfig();

          return uploadConfig.ready
            ? "Better Upload routes are configured for generic media, profile media, track source uploads, and project assets."
            : uploadConfigMessage(uploadConfig.missing);
        })(),
      },
      HttpStatusCodes.OK
    )
);

/**
 * Local development upload transport.
 *
 * R2 presigned URLs cannot target Wrangler's emulated `MEDIA_BUCKET`, so when
 * `UPLOAD_LOCAL_MODE=true` (local dev only, never set in production) the
 * upload routes return short-lived signed URLs that point back at this Worker.
 * The PUT handler writes straight into the `MEDIA_BUCKET` binding, so the
 * finalize-upload head check and the media pipeline read the same objects they
 * would in production. Production keeps using Better Upload + R2 untouched.
 */
const localUploadMaxFileSize = 1024 * 1024 * 1024 * 2,
  localUploadTokenTtlMs = 15 * 60 * 1000,
  localUploadRouteConfigs: Record<
    string,
    {
      entityPath?: boolean;
      fileTypes: readonly string[];
      prefix: string;
      requiresTrackOwnership?: boolean;
    }
  > = {
    "/media": {
      fileTypes: ["audio/*", "image/*", "video/*", "application/octet-stream"],
      prefix: "uploads",
    },
    "/track-source": {
      entityPath: true,
      fileTypes: [
        "audio/*",
        "application/octet-stream",
        "application/vnd.rar",
        "application/x-rar-compressed",
        "application/x-tar",
        "application/zip",
      ],
      prefix: "tracks",
      requiresTrackOwnership: true,
    },
  },
  getLocalUploadSecret = () =>
    getEnvValue("UPLOAD_LOCAL_SECRET") ?? getEnvValue("BETTER_AUTH_SECRET"),
  isLocalUploadMode = () =>
    getEnvValue("UPLOAD_LOCAL_MODE") === "true" &&
    Boolean(getLocalUploadSecret()),
  encodeBase64Url = (bytes: Uint8Array) => {
    let binary = "";
    for (const byte of bytes) {
      binary += String.fromCodePoint(byte);
    }

    return btoa(binary)
      .replaceAll("+", "-")
      .replaceAll("/", "_")
      .replace(/[=]+$/u, "");
  },
  signLocalUploadPayload = async (payload: string, secret: string) => {
    const key = await crypto.subtle.importKey(
        "raw",
        new TextEncoder().encode(secret),
        { hash: "SHA-256", name: "HMAC" },
        false,
        ["sign"]
      ),
      signature = await crypto.subtle.sign(
        "HMAC",
        key,
        new TextEncoder().encode(payload)
      );

    return encodeBase64Url(new Uint8Array(signature));
  },
  createLocalUploadToken = async ({
    key,
    secret,
  }: {
    key: string;
    secret: string;
  }) => {
    const expiresAt = Date.now() + localUploadTokenTtlMs,
      payload = encodeBase64Url(
        new TextEncoder().encode(JSON.stringify({ expiresAt, key }))
      ),
      signature = await signLocalUploadPayload(payload, secret);

    return `${payload}.${signature}`;
  },
  verifyLocalUploadToken = async (token: string, secret: string) => {
    const separator = token.lastIndexOf(".");

    if (separator <= 0) {
      return null;
    }

    const payload = token.slice(0, separator),
      signature = token.slice(separator + 1),
      expected = await signLocalUploadPayload(payload, secret);

    if (signature.length !== expected.length) {
      return null;
    }
    let mismatch = 0;
    for (let index = 0; index < signature.length; index += 1) {
      // Constant-time comparison avoids leaking signature timing.
      // oxlint-disable-next-line no-bitwise, unicorn/prefer-code-point
      mismatch |= signature.charCodeAt(index) ^ expected.charCodeAt(index);
    }
    if (mismatch !== 0) {
      return null;
    }

    try {
      const binary = atob(payload.replaceAll("-", "+").replaceAll("_", "/")),
        bytes = Uint8Array.from(
          binary,
          (character) => character.codePointAt(0) ?? 0
        ),
        parsed = JSON.parse(new TextDecoder().decode(bytes)) as {
          expiresAt?: unknown;
          key?: unknown;
        };

      if (
        typeof parsed.key !== "string" ||
        parsed.key.length === 0 ||
        typeof parsed.expiresAt !== "number" ||
        parsed.expiresAt < Date.now()
      ) {
        return null;
      }

      return parsed.key;
    } catch {
      return null;
    }
  },
  isLocalFileTypeAllowed = (fileType: string, allowed: readonly string[]) =>
    allowed.some((entry) =>
      entry.endsWith("/*")
        ? fileType.startsWith(entry.slice(0, -1))
        : fileType === entry
    ),
  localUploadError = (
    message: string,
    type = "invalid_request",
    status = 400
  ) => Response.json({ error: { message, type } }, { status }),
  handleLocalUploadPresign = async (c: Context<AppEnv>, uploadPath: string) => {
    const config = localUploadRouteConfigs[uploadPath],
      secret = getLocalUploadSecret();

    if (!config || !secret) {
      return localUploadError("Upload route not found.", "not_found", 404);
    }

    let body: {
      files?: { name?: unknown; size?: unknown; type?: unknown }[];
      metadata?: { trackId?: unknown };
      route?: unknown;
    };
    try {
      const parsed: unknown = await c.req.json();

      body = (
        typeof parsed === "object" && parsed !== null ? parsed : {}
      ) as typeof body;
    } catch {
      return localUploadError("Invalid JSON body.");
    }

    if (body.route !== uploadPath.slice(1)) {
      return localUploadError("Upload route not found.", "not_found", 404);
    }

    const files = (Array.isArray(body.files) ? body.files : []).filter(
      (file): file is { name?: unknown; size?: unknown; type?: unknown } =>
        typeof file === "object" && file !== null
    );
    if (files.length === 0) {
      return localUploadError("At least one file is required.");
    }

    let userId: string;
    try {
      userId = await requireArtistUploadUser(c.req.raw);
    } catch (error) {
      return Response.json(
        {
          error: {
            message:
              error instanceof Error
                ? error.message
                : "Upload authorization failed.",
            type: "unauthorized",
          },
        },
        { status: 403 }
      );
    }

    let trackId: string | null = null;
    if (config.requiresTrackOwnership) {
      const candidateTrackId = body.metadata?.trackId;
      if (
        typeof candidateTrackId !== "string" ||
        candidateTrackId.length === 0
      ) {
        return localUploadError("Invalid metadata.");
      }

      if (isDatabaseConfigured()) {
        const [track] = await createDb()
          .select({ id: tracks.id })
          .from(tracks)
          .where(
            and(eq(tracks.id, candidateTrackId), eq(tracks.ownerUserId, userId))
          )
          .limit(1);
        if (!track) {
          return Response.json(
            {
              error: {
                message: "Track upload authorization failed.",
                type: "forbidden",
              },
            },
            { status: 403 }
          );
        }
      }
      trackId = candidateTrackId;
    }

    const { origin } = new URL(c.req.url),
      signedFiles: {
        file: {
          name: string;
          objectInfo: { key: string };
          size: number;
          type: string;
        };
        signedUrl: string;
      }[] = [];

    for (const file of files) {
      if (
        typeof file.name !== "string" ||
        file.name.length === 0 ||
        typeof file.type !== "string" ||
        typeof file.size !== "number" ||
        !Number.isInteger(file.size) ||
        file.size <= 0
      ) {
        return localUploadError("Invalid file upload schema.");
      }
      if (!isLocalFileTypeAllowed(file.type, config.fileTypes)) {
        return localUploadError(
          `File type "${file.type}" is not allowed for this upload route.`
        );
      }
      if (file.size > localUploadMaxFileSize) {
        return localUploadError("File exceeds the maximum upload size.");
      }

      const key = createObjectKey({
          entityId: config.entityPath ? (trackId ?? undefined) : undefined,
          fileName: file.name,
          prefix: config.prefix,
          userId,
        }),
        token = await createLocalUploadToken({ key, secret });

      await recordUploadIntent({
        entityId: trackId ?? undefined,
        fileName: file.name,
        mimeType: file.type,
        objectKey: key,
        route: uploadPath.slice(1),
        sizeBytes: file.size,
        userId,
      });

      signedFiles.push({
        file: {
          name: file.name,
          objectInfo: { key },
          size: file.size,
          type: file.type,
        },
        signedUrl: `${origin}/v1/uploads/local-put/${token}`,
      });
    }

    logInfo({
      event: "upload_local_signed_url_issued",
      fileCount: signedFiles.length,
      route: uploadPath,
      trackId,
      userId,
    });

    return Response.json({ files: signedFiles, metadata: {} });
  };

app.on("PUT", "/local-put/:token", async (c) => {
  const secret = getLocalUploadSecret();

  if (!isLocalUploadMode() || !secret) {
    return c.json({ message: "Not found." }, 404);
  }

  const key = await verifyLocalUploadToken(c.req.param("token"), secret);
  if (!key) {
    return c.json({ message: "Upload URL is invalid or expired." }, 401);
  }

  const bucket =
    (c.env as AppEnv["Bindings"]).MEDIA_BUCKET ??
    (env as unknown as { MEDIA_BUCKET?: R2Bucket }).MEDIA_BUCKET;
  if (!bucket) {
    return c.json({ message: "MEDIA_BUCKET binding is unavailable." }, 503);
  }

  const { body } = c.req.raw;
  if (!body) {
    return c.json({ message: "Upload body is missing." }, 400);
  }

  const stored = await bucket.put(key, body, {
    httpMetadata: {
      contentType: c.req.header("content-type") || "application/octet-stream",
    },
  });

  if (!stored) {
    return c.json({ message: "Upload could not be stored." }, 500);
  }

  return c.body(null, 200, { ETag: `"${stored.etag}"` });
});

const handleUploadRoute = (
  uploadPath: "/media" | "/profile-media" | "/project-assets" | "/track-source"
) =>
  app.on(["GET", "POST"], uploadPath, async (c) => {
    if (
      c.req.method === "POST" &&
      isLocalUploadMode() &&
      uploadPath in localUploadRouteConfigs
    ) {
      return handleLocalUploadPresign(c, uploadPath);
    }

    const uploadRouter = createUploadRouter();

    if (!uploadRouter) {
      const uploadConfig = getUploadConfig();

      return c.json(
        {
          message: uploadConfig.ready
            ? "Upload storage credentials are not configured yet."
            : uploadConfigMessage(uploadConfig.missing),
        },
        HttpStatusCodes.SERVICE_UNAVAILABLE
      );
    }

    const userId = c.get("user")?.id ?? null;

    if (c.req.method === "POST") {
      const startedAt = Date.now();
      logInfo({
        event: "upload_signed_url_requested",
        route: uploadPath,
        userId,
      });

      const response = await handleRequest(c.req.raw, uploadRouter);

      if (response.status >= 400) {
        logWarn({
          durationMs: Date.now() - startedAt,
          event: "upload_signed_url_rejected",
          route: uploadPath,
          status: response.status,
          userId,
        });
      } else {
        logInfo({
          durationMs: Date.now() - startedAt,
          event: "upload_signed_url_issued",
          route: uploadPath,
          status: response.status,
          userId,
        });
      }

      return response;
    }

    return handleRequest(c.req.raw, uploadRouter);
  });

handleUploadRoute("/media");
handleUploadRoute("/profile-media");
handleUploadRoute("/project-assets");
handleUploadRoute("/track-source");

export default app;
