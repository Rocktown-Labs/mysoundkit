/* eslint-disable one-var, sort-vars */
import { swaggerUI } from "@hono/swagger-ui";
import { OpenAPIHono } from "@hono/zod-openapi";
import { sentry } from "@sentry/hono/cloudflare";
import { createAuth } from "@soundkit/auth";
import {
  createDb,
  isDatabaseConfigured,
  runWithDatabaseScope,
} from "@soundkit/db";
import { env } from "@soundkit/env/server";
import { sql } from "drizzle-orm";
import { cors } from "hono/cors";
import notFound from "stoker/middlewares/not-found";
import defaultHook from "stoker/openapi/default-hook";

import { runAnalyticsSweep } from "@/lib/analytics-outbox";
import {
  isDigestSendDay,
  runArtistDigest,
  runFanDigest,
} from "@/lib/artist-digest";
import { runBattleServiceSweep } from "@/lib/battle-service";
import { runCheckoutReconciliation } from "@/lib/checkout-reconciliation";
import { runCollaborationProposalSweep } from "@/lib/collaboration-sweep";
import { runCreatorRewardsSettlement } from "@/lib/creator-rewards-settlement";
import {
  handleEmailDeliveryQueue,
  retryDueEmailDeliveries,
} from "@/lib/email-delivery";
import type { EmailDeliveryQueueMessage } from "@/lib/email-delivery";
import { jsonError, serializeErrorForLog } from "@/lib/errors";
import { runMockupPollSweep } from "@/lib/fulfillment-printful";
import { publishDueLiveRecordings } from "@/lib/live-experience-events";
import {
  handleLiveNotificationQueue,
  LIVE_NOTIFICATION_QUEUE_NAME,
} from "@/lib/live-notifications";
import type { LiveNotificationQueueMessage } from "@/lib/live-notifications";
import { enqueueLegacyMediaBackfill } from "@/lib/media-backfill";
import { handleTrackDurationBackfillQueue } from "@/lib/media-metadata";
import type { DurationBackfillQueueMessage } from "@/lib/media-metadata";
import { isTrackDurationBackfillQueueName } from "@/lib/media-queue";
import {
  handleNotificationQueue,
  NOTIFICATION_QUEUE_NAME,
} from "@/lib/notifications";
import type { NotificationQueueMessage } from "@/lib/notifications";
import { sendDueOnboardingReminders } from "@/lib/onboarding-reminders";
import { runOpenVerseSweep } from "@/lib/open-verse-sweep";
import { runOrphanedUploadSweep } from "@/lib/orphan-sweep";
import { runPrintfulCatalogSweep } from "@/lib/printful-catalog";
import { publishDueTrackReleases } from "@/lib/release-notifications";
import { withRetry } from "@/lib/retry";
import { isScheduledJobsEnabled } from "@/lib/scheduled-jobs";
import type { AppEnv } from "@/lib/types";
import { jsonBodyMiddleware } from "@/middleware/json-body";
import { publicResponseCache } from "@/middleware/public-response-cache";
import { securityHeadersMiddleware } from "@/middleware/security-headers";
import { sessionMiddleware } from "@/middleware/session";
import {
  logError,
  logWarn,
  structuredLoggingMiddleware,
} from "@/middleware/structured-logging";
import adminRoutes from "@/routes/admin";
import adminAnalyticsRoutes from "@/routes/admin-analytics";
import adminAudioDiagnosticsRoutes from "@/routes/admin-audio-diagnostics";
import adminFinanceRoutes from "@/routes/admin-finance";
import adminMerchRoutes from "@/routes/admin-merch";
import adsRoutes from "@/routes/ads";
import analyticsRoutes from "@/routes/analytics";
import artistSetupGuideRoutes from "@/routes/artist-setup-guide";
import artistsRoutes from "@/routes/artists";
import authRoutes from "@/routes/auth";
import battlesRoutes from "@/routes/battles";
import billingRoutes from "@/routes/billing";
import cartRoutes from "@/routes/cart";
import communitiesRoutes from "@/routes/communities";
import communityBillingRoutes from "@/routes/community-billing";
import discoverRoutes from "@/routes/discover";
import libraryRoutes from "@/routes/library";
import listeningPartiesRoutes from "@/routes/listening-parties";
import liveRoutes from "@/routes/live";
import meRoutes from "@/routes/me";
import mediaRoutes from "@/routes/media";
import merchRoutes from "@/routes/merch";
import messagesRoutes from "@/routes/messages";
import networkRoutes from "@/routes/network";
import notificationsRoutes from "@/routes/notifications";
import onboardingRoutes from "@/routes/onboarding";
import openVersesRoutes from "@/routes/open-verses";
import paymentsRoutes from "@/routes/payments";
import presenceRoutes from "@/routes/presence";
import projectsRoutes from "@/routes/projects";
import referralsRoutes from "@/routes/referrals";
import searchRoutes from "@/routes/search";
import sellerRoutes from "@/routes/seller";
import socialRoutes from "@/routes/social";
import tracksRoutes from "@/routes/tracks";
import uploadsRoutes from "@/routes/uploads";
import videosRoutes from "@/routes/videos";
import webhookRoutes from "@/routes/webhooks";
import printfulWebhookRoutes from "@/routes/webhooks-printful";
import stripeWebhookRoutes from "@/routes/webhooks-stripe";
import { scheduleDuePayoutRuns } from "@/workflows/payout-run";

export { ContainerProxy } from "@cloudflare/containers";
export { MediaProcessorContainer } from "@/containers/media-processor";
export { StemSeparatorContainer } from "@/containers/stem-separator";
export { LiveRecordingWorkflow } from "@/workflows/live-recording";
export { MediaProcessingWorkflow } from "@/workflows/media-processing";
export { MediaRetentionWorkflow } from "@/workflows/media-retention";
export { PayoutRunWorkflow } from "@/workflows/payout-run";
export { PurchaseFulfillmentWorkflow } from "@/workflows/purchase-fulfillment";
export { ProjectExportWorkflow } from "@/workflows/project-export";
export { TrackEnrichmentWorkflow } from "@/workflows/track-enrichment";
export { BattleDirectoryDurableObject } from "@/durable-objects/battle-directory";
export { LiveRoomDurableObject } from "@/durable-objects/live-room";
export { PresenceDurableObject } from "@/durable-objects/presence";

const app = new OpenAPIHono<AppEnv>({
    defaultHook,
  }),
  allowedCorsOriginPatterns = [
    /^https:\/\/(?<sub>[a-z0-9-]+\.)*mysoundkit\.com$/u,
    /^https:\/\/(?<sub>[a-z0-9-]+\.)*soundkit\.bio$/u,
  ],
  hasEnvValue = (key: string) =>
    Boolean((env as unknown as Record<string, unknown>)[key]),
  bioOrigins = new Set([
    (env as unknown as Record<string, string | undefined>)[
      "SOUNDKIT_BIO_URL"
    ]?.trim() || "https://soundkit.bio",
    "https://www.soundkit.bio",
  ]),
  isAllowedCorsOrigin = (origin: string) =>
    origin === env.CORS_ORIGIN ||
    origin === env.BETTER_AUTH_URL ||
    bioOrigins.has(origin) ||
    allowedCorsOriginPatterns.some((pattern) => pattern.test(origin)),
  checkDatabaseHealth = async () => {
    if (!isDatabaseConfigured()) {
      return "not_configured" as const;
    }

    try {
      await withRetry(
        "database health check",
        () => createDb().execute(sql`select 1`),
        {
          maxRetries: 1,
          timeoutMs: 2500,
        }
      );

      return "connected" as const;
    } catch (error) {
      logWarn({
        check: "database",
        error: error instanceof Error ? error.message : String(error),
        status: "unhealthy",
      });

      return "unhealthy" as const;
    }
  };

app.use(
  sentry(app, (workerEnv) => ({
    dsn: workerEnv.SENTRY_DSN,
    enableLogs: true,
    environment: workerEnv.SENTRY_ENVIRONMENT ?? "development",
    sendDefaultPii: true,
    tracesSampleRate: 1,
  }))
);
app.use(structuredLoggingMiddleware);
app.use(securityHeadersMiddleware);
app.use(
  "/*",
  cors({
    allowHeaders: ["Content-Type", "Authorization", "X-Turnstile-Token"],
    allowMethods: ["GET", "POST", "PATCH", "PUT", "DELETE", "OPTIONS"],
    credentials: true,
    origin: (origin) =>
      origin && isAllowedCorsOrigin(origin) ? origin : env.CORS_ORIGIN,
  })
);
app.use("/v1/*", jsonBodyMiddleware);
app.use("/v1/*", publicResponseCache);
app.use("/v1/*", sessionMiddleware);
app.use("/media/*", sessionMiddleware);

app.doc("/api/openapi.json", {
  info: {
    description:
      "Hono API foundation for SoundKit covering auth, catalog, collaboration, messaging, billing, media, and battle read models.",
    title: "SoundKit API",
    version: "0.1.0",
  },
  openapi: "3.1.0",
});

app.get(
  "/api/docs",
  swaggerUI({
    url: "/api/openapi.json",
  })
);

app.get("/", async (c) =>
  c.json({
    bindings: {
      databaseUrl: hasEnvValue("DATABASE_URL"),
      hyperdrive: hasEnvValue("HYPERDRIVE"),
    },
    database: await checkDatabaseHealth(),
    databaseConfigured: isDatabaseConfigured(),
    ok: true,
    service: "soundkit-api",
    timestamp: new Date().toISOString(),
  })
);

app.get("/health", async (c) =>
  c.json({
    bindings: {
      battleDirectory: hasEnvValue("BATTLE_DIRECTORY"),
      databaseUrl: hasEnvValue("DATABASE_URL"),
      emailDeliveryQueue: hasEnvValue("EMAIL_DELIVERY_QUEUE"),
      hyperdrive: hasEnvValue("HYPERDRIVE"),
      liveNotificationQueue: hasEnvValue("LIVE_NOTIFICATION_QUEUE"),
      liveRooms: hasEnvValue("LIVE_ROOMS"),
      mediaPublicUrl: hasEnvValue("MEDIA_PUBLIC_URL"),
      notificationQueue: hasEnvValue("NOTIFICATION_QUEUE"),
      trackDurationBackfillQueue: hasEnvValue("TRACK_DURATION_BACKFILL_QUEUE"),
      trackEnrichmentWorkflow: hasEnvValue("TRACK_ENRICHMENT_WORKFLOW"),
      uploadBucket: hasEnvValue("UPLOAD_BUCKET_NAME"),
    },
    database: await checkDatabaseHealth(),
    databaseConfigured: isDatabaseConfigured(),
    ok: true,
    requestId: c.get("requestId"),
    service: "soundkit-api",
    timestamp: new Date().toISOString(),
  })
);

app.on(["GET", "POST"], "/auth/*", (c) => createAuth().handler(c.req.raw));

app
  .route("/media", mediaRoutes)
  .route("/v1/me", meRoutes)
  .route("/v1/auth", authRoutes)
  .route("/v1/onboarding", onboardingRoutes)
  .route("/v1/discover", discoverRoutes)
  .route("/v1/artists", artistsRoutes)
  .route("/v1/tracks", tracksRoutes)
  .route("/v1/projects", projectsRoutes)
  .route("/v1/referrals", referralsRoutes)
  .route("/v1/search", searchRoutes)
  .route("/v1/videos", videosRoutes)
  .route("/v1/library", libraryRoutes)
  .route("/v1/listening-parties", listeningPartiesRoutes)
  .route("/v1/live", liveRoutes)
  .route("/v1/social", socialRoutes)
  .route("/v1/presence", presenceRoutes)
  .route("/v1/messages", messagesRoutes)
  .route("/v1/notifications", notificationsRoutes)
  .route("/v1/open-verses", openVersesRoutes)
  .route("/v1/network", networkRoutes)
  .route("/v1/cart", cartRoutes)
  .route("/v1/merch", merchRoutes)
  .route("/v1/payments", paymentsRoutes)
  .route("/v1/communities", communitiesRoutes)
  .route("/v1/community-billing", communityBillingRoutes)
  .route("/v1/admin", adminRoutes)
  .route("/v1/admin", adminAudioDiagnosticsRoutes)
  .route("/v1/admin/finance", adminFinanceRoutes)
  .route("/v1/admin/analytics", adminAnalyticsRoutes)
  .route("/v1/admin/merch", adminMerchRoutes)
  .route("/v1/ads", adsRoutes)
  .route("/v1/analytics", analyticsRoutes)
  .route("/v1/artist-setup-guide", artistSetupGuideRoutes)
  .route("/v1/billing", billingRoutes)
  .route("/v1/seller", sellerRoutes)
  .route("/v1/battles", battlesRoutes)
  .route("/v1/uploads", uploadsRoutes)
  .route("/v1/webhooks", webhookRoutes)
  .route("/v1/webhooks/stripe-commerce", stripeWebhookRoutes)
  .route("/v1/webhooks/printful", printfulWebhookRoutes);

app.notFound(notFound);
// Hono's onError API is callback-based.
// eslint-disable-next-line promise/prefer-await-to-callbacks
app.onError((error, c) => {
  logError({
    error: serializeErrorForLog(error),
    event: "request_error",
    method: c.req.method,
    path: new URL(c.req.url).pathname,
    requestId: c.get("requestId") ?? null,
  });
  return jsonError(c, error);
});

const buildWeeklyDigestJobs = (
  workerEnv: AppEnv["Bindings"],
  now: Date
): Promise<unknown>[] =>
  isDigestSendDay("weekly", now)
    ? [
        runArtistDigest({
          cadence: "weekly",
          emailQueue: workerEnv.EMAIL_DELIVERY_QUEUE,
        }),
        runFanDigest({
          cadence: "weekly",
          emailQueue: workerEnv.EMAIL_DELIVERY_QUEUE,
        }),
      ]
    : [];

const buildMonthlyDigestJobs = (
  workerEnv: AppEnv["Bindings"],
  now: Date
): Promise<unknown>[] =>
  isDigestSendDay("monthly", now)
    ? [
        runArtistDigest({
          cadence: "monthly",
          emailQueue: workerEnv.EMAIL_DELIVERY_QUEUE,
        }),
        runFanDigest({
          cadence: "monthly",
          emailQueue: workerEnv.EMAIL_DELIVERY_QUEUE,
        }),
      ]
    : [];

export type { AppType } from "./rpc-contract";

const trackBackgroundTasks = (
  executionContext: ExecutionContext,
  backgroundTasks: Set<Promise<unknown>>
): ExecutionContext =>
  new Proxy(executionContext, {
    get: (target, property) => {
      if (property === "waitUntil") {
        return (promise: Promise<unknown>) => {
          backgroundTasks.add(promise);
          target.waitUntil(promise);
        };
      }

      const value = Reflect.get(target, property);
      return typeof value === "function" ? value.bind(target) : value;
    },
  });

export default {
  fetch: async (request, workerEnv, executionContext) => {
    const backgroundTasks = new Set<Promise<unknown>>(),
      trackedExecutionContext = trackBackgroundTasks(
        executionContext,
        backgroundTasks
      );

    return await runWithDatabaseScope(
      async () => await app.fetch(request, workerEnv, trackedExecutionContext),
      {
        cleanupBarrier: () => Promise.allSettled(backgroundTasks),
        deferCleanup: (cleanup) => executionContext.waitUntil(cleanup),
      }
    );
  },
  queue: async (batch, workerEnv) =>
    await runWithDatabaseScope(async () => {
      if (batch.queue.includes(LIVE_NOTIFICATION_QUEUE_NAME)) {
        return await handleLiveNotificationQueue(
          batch as unknown as MessageBatch<LiveNotificationQueueMessage>,
          workerEnv.EMAIL_DELIVERY_QUEUE
        );
      }

      if (batch.queue.includes(NOTIFICATION_QUEUE_NAME)) {
        return await handleNotificationQueue(
          batch as unknown as MessageBatch<NotificationQueueMessage>,
          workerEnv.EMAIL_DELIVERY_QUEUE
        );
      }

      if (isTrackDurationBackfillQueueName(batch.queue)) {
        return await handleTrackDurationBackfillQueue(
          batch as unknown as MessageBatch<DurationBackfillQueueMessage>
        );
      }

      return await handleEmailDeliveryQueue(
        batch as unknown as MessageBatch<EmailDeliveryQueueMessage>
      );
    }),
  scheduled: (_controller, workerEnv, executionContext) => {
    if (!isScheduledJobsEnabled(workerEnv.SOUNDKIT_SCHEDULED_JOBS_ENABLED)) {
      return;
    }

    const now = new Date();

    executionContext.waitUntil(
      runWithDatabaseScope(async () => {
        await Promise.allSettled([
          runBattleServiceSweep({
            battleDirectory: workerEnv.BATTLE_DIRECTORY,
            emailQueue: workerEnv.EMAIL_DELIVERY_QUEUE,
          }),
          runCollaborationProposalSweep(),
          runOpenVerseSweep({
            emailQueue: workerEnv.EMAIL_DELIVERY_QUEUE,
          }),
          runCreatorRewardsSettlement({
            emailQueue: workerEnv.EMAIL_DELIVERY_QUEUE,
          }),
          // Digests send on their send-day only (weekly = Monday UTC covering
          // Mon-Sun with Sunday as day 7; monthly = first three days of the
          // month covering the prior month). Period-anchored idempotency keys
          // keep the 5-minute schedule from double-sending within a day.
          ...buildWeeklyDigestJobs(workerEnv, now),
          ...buildMonthlyDigestJobs(workerEnv, now),
          runCheckoutReconciliation(),
          runAnalyticsSweep({
            environment: workerEnv.SOUNDKIT_ANALYTICS_ENV,
            stream: workerEnv.ANALYTICS_STREAM,
          }),
          runPrintfulCatalogSweep(),
          runMockupPollSweep(),
          runOrphanedUploadSweep({ bucket: workerEnv.MEDIA_BUCKET }),
          scheduleDuePayoutRuns({
            workflow: workerEnv.PAYOUT_RUN_WORKFLOW,
          }),
          publishDueLiveRecordings(),
          enqueueLegacyMediaBackfill({
            batchSize: 25,
            bucket: workerEnv.MEDIA_BUCKET,
            workflow: workerEnv.MEDIA_PROCESSING_WORKFLOW,
          }),
          sendDueOnboardingReminders(),
          retryDueEmailDeliveries({ queue: workerEnv.EMAIL_DELIVERY_QUEUE }),
          publishDueTrackReleases({
            emailQueue: workerEnv.EMAIL_DELIVERY_QUEUE,
          }),
        ]);
      })
    );
  },
} satisfies ExportedHandler<AppEnv["Bindings"]>;
