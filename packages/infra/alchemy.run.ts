/* oxlint-disable node/no-top-level-await, one-var, sort-keys, sort-vars, func-names, max-classes-per-file, unicorn/no-array-method-this-argument */
import { createHash } from "node:crypto";

import * as Alchemy from "alchemy";
import * as Cloudflare from "@alchemy.run/cloudflare";
import * as Output from "alchemy/Output";
import * as RemovalPolicy from "alchemy/RemovalPolicy";
import { Stage } from "alchemy/Stage";
import { config } from "dotenv";
import * as Config from "effect/Config";
import * as Effect from "effect/Effect";
import * as Redacted from "effect/Redacted";

import { deploymentPreflight } from "../../scripts/deployment-preflight.mjs";
import { analyticsPipeline, analyticsStream } from "./analytics-lake";
import {
  deploymentAuthPolicy,
  deploymentEnvironment,
  deploymentRouting,
  isolationMode,
} from "./deployment-environment.mjs";

config({ path: "./.env" });
config({ path: "../../apps/website/.env" });
config({ path: "../../apps/server/.env" });

// `alchemy dev` sets ALCHEMY_DEV=true on the spawned process; every other
// entrypoint leaves it unset. Read via process.env (not Config) so this
// stays infallible and usable inside props Effects.
const isLocalDev = ["true", "1", "yes", "on"].includes(
  (process.env.ALCHEMY_DEV ?? "").toLowerCase()
);

// Shared deployment-time configuration. Evaluated lazily inside resource
// props (never at import time, so `alchemy profile edit` can still import
// this file to discover providers).
const deployment = Effect.gen(function* () {
  const stage = yield* Stage,
    identity = deploymentEnvironment(stage, isLocalDev),
    routing = deploymentRouting(
      stage,
      isLocalDev,
      isolationMode(process.env.SOUNDKIT_ISOLATION_MODE) === "enforce"
    ),
    { isProduction } = identity,
    { isPullRequestPreview } = identity;

  // Production serves media through the dedicated media host attached to the
  // server Worker. Local and pr-<number> preview stages have no adopted media
  // domain, so they route through the guarded /media API route instead.
  const SITE_HOST = routing.siteHost,
    API_HOST = routing.apiHost,
    MEDIA_HOST = (() => {
      if (isProduction) {
        return "media.mysoundkit.com";
      }
      return routing.isolated ? API_HOST : `media-${stage}.mysoundkit.com`;
    })(),
    SITE_URL = isLocalDev ? "http://localhost:3001" : `https://${SITE_HOST}`,
    BIO_HOST = routing.bioHost,
    BIO_ALIAS_HOSTS = ["www.soundkit.bio"],
    BIO_URL = (() => {
      if (isLocalDev) {
        return "http://localhost:3002";
      }
      if (isProduction) {
        return `https://${BIO_HOST}`;
      }
      return process.env.SOUNDKIT_BIO_URL || `https://${BIO_HOST}`;
    })(),
    API_URL = isLocalDev ? "http://localhost:3000" : `https://${API_HOST}`,
    MEDIA_URL = isProduction
      ? `https://${MEDIA_HOST}/media`
      : `${API_URL}/media`,
    SENTRY_WEB_DSN =
      process.env.VITE_SENTRY_DSN ||
      "https://87f5517c906a37ab831c171fc686145d@o4510278858309632.ingest.us.sentry.io/4511447930568704",
    SENTRY_SERVER_DSN =
      process.env.SENTRY_DSN ||
      "https://13f54e858c970e20c62795b915266237@o4510278858309632.ingest.us.sentry.io/4511447939678208",
    SENTRY_ENVIRONMENT = (() => {
      if (isLocalDev) {
        return "development";
      }

      if (isProduction) {
        return "production";
      }

      return stage;
    })(),
    resourceName = (name: string) => (isProduction ? name : `${name}-${stage}`);

  return {
    analyticsEnvironment: identity.analyticsEnvironment,
    authBindings: deploymentAuthPolicy(identity, routing.isolated),
    scheduledJobsEnabled: identity.scheduledJobsEnabled,
    API_HOST,
    API_URL,
    BIO_ALIAS_HOSTS,
    BIO_HOST,
    BIO_URL,
    MEDIA_BUCKET_NAME: routing.mediaBucket,
    isIsolated: routing.isolated,
    MEDIA_HOST,
    MEDIA_URL,
    SENTRY_ENVIRONMENT,
    SENTRY_SERVER_DSN,
    SENTRY_WEB_DSN,
    SITE_HOST,
    SITE_URL,
    isLocalDev,
    isProduction,
    isPullRequestPreview,
    resourceName,
    stage,
  };
});

const getR2Jurisdiction = () => {
    const jurisdiction = process.env.CLOUDFLARE_R2_JURISDICTION;

    if (!jurisdiction || jurisdiction === "default") {
      return;
    }

    if (!["eu", "fedramp"].includes(jurisdiction)) {
      throw new Error(
        "CLOUDFLARE_R2_JURISDICTION must be default, eu, or fedramp."
      );
    }

    return jurisdiction as "eu" | "fedramp";
  },
  r2Jurisdiction = getR2Jurisdiction(),
  optionalEnvBinding = (name: string) => {
    const value = process.env[name];

    return value ? { [name]: value } : {};
  },
  // R2 S3-compatible upload keypairs, which Alchemy v2 cannot mint (see the
  // AccountApiToken NOTE below) and which therefore arrive as deploy-time
  // secrets. Declaring them with `Config.String`/`Config.Redacted` — which
  // reject an empty value — made every stage that has not been handed a
  // keypair fail to plan. They are bound optionally instead, matching the
  // upload routes, which already answer with an explicit "not configured yet"
  // error when the keypair is absent. Production is the one stage that cannot
  // tolerate that, because v1 always provisioned the keypair: there it is a
  // hard requirement, checked here so the failure names the missing secrets
  // instead of surfacing as an opaque deploy error.
  r2UploadCredentialNames = [
    "CLOUDFLARE_ACCESS_KEY_ID",
    "CLOUDFLARE_SECRET_ACCESS_KEY",
    "RECORDINGS_ACCESS_KEY_ID",
    "RECORDINGS_SECRET_ACCESS_KEY",
  ] as const,
  requireR2UploadCredentials = (isProduction: boolean) => {
    if (!isProduction) {
      return;
    }

    const missing = r2UploadCredentialNames.filter(
      (name) => !process.env[name]
    );

    if (missing.length > 0) {
      throw new Error(
        `R2 upload credentials are required in production but missing: ${missing.join(
          ", "
        )}. Create the keypair under Cloudflare dashboard R2 > API Tokens and add it to the production environment secrets.`
      );
    }
  };

// Every stage (production and pr-<number> previews alike) shares the single
// production media bucket, mirroring how stages share one application
// database. Previews must never delete or empty it, so `forceDestroy` is
// only enabled for production and the CORS rule is a stable wildcard so
// stage deploys never fight over bucket configuration. Because the bucket's
// physical name is shared, preview stages also RETAIN it on destroy —
// otherwise `alchemy destroy` for a pr-<number> stage tries to delete the
// production bucket (it fails today only because the bucket is non-empty).
const legacyMedia = Cloudflare.R2.Bucket(
  "media",
  Effect.gen(function* () {
    const d = yield* deployment;

    return {
      cors: [
        {
          allowedHeaders: ["*"],
          allowedMethods: ["GET", "HEAD", "PUT", "POST"] as (
            | "GET"
            | "HEAD"
            | "PUT"
            | "POST"
          )[],
          allowedOrigins: [
            "http://localhost:3000",
            "http://localhost:3001",
            "https://*.mysoundkit.com",
            "https://mysoundkit.com",
            "https://soundkit.bio",
            "https://www.soundkit.bio",
          ],
          // @better-upload multipart uploads read the ETag response header
          // from the part PUT to build the CompleteMultipartUpload request,
          // so it must be exposed to the browser across origins.
          exposeHeaders: ["ETag"],
        },
      ],
      forceDestroy: d.isProduction,
      ...(r2Jurisdiction ? { jurisdiction: r2Jurisdiction } : {}),
      name: d.MEDIA_BUCKET_NAME,
    };
  })
).pipe(
  RemovalPolicy.retain(
    Effect.gen(function* () {
      // Retain for every non-production stage: preview destroys must drop the
      // state row without touching the shared production bucket.
      const d = yield* deployment;
      return !d.isProduction;
    })
  )
);

// Staging owns the shared synthetic catalog. PR stages reference its resources;
// deleting a PR cannot delete staging media or its upload token.
export const media = Effect.gen(function* () {
  const d = yield* deployment;
  if (!d.isIsolated) {
    return yield* legacyMedia;
  }
  if (d.stage !== "staging") {
    return yield* Cloudflare.R2.Bucket.ref("isolated-media", {
      stage: "staging",
    });
  }
  return yield* Cloudflare.R2.Bucket("isolated-media", {
    cors: [
      {
        allowedHeaders: ["*"],
        allowedMethods: ["GET", "HEAD", "PUT", "POST"],
        allowedOrigins: [
          "https://staging.soundkit.bio",
          "https://*.preview.soundkit.bio",
          "https://bio.staging.soundkit.bio",
        ],
        exposeHeaders: ["ETag"],
      },
    ],
    forceDestroy: false,
    name: d.MEDIA_BUCKET_NAME,
    publicAccess: false,
  }).pipe(RemovalPolicy.retain(true));
});

const isolatedMediaToken = Effect.gen(function* () {
  const d = yield* deployment;
  if (d.stage !== "staging") {
    return yield* Cloudflare.ApiToken.AccountApiToken.ref(
      "isolated-media-upload-token",
      { stage: "staging" }
    );
  }
  const bucket = yield* media,
    { accountId } = yield* yield* Cloudflare.CloudflareEnvironment;
  if (!accountId) {
    throw new Error("CLOUDFLARE_ACCOUNT_ID is required");
  }
  return yield* Cloudflare.ApiToken.AccountApiToken(
    "isolated-media-upload-token",
    {
      accountId,
      policies: Output.map(bucket.bucketName, (name) => [
        {
          effect: "allow" as const,
          permissionGroups: [
            "Workers R2 Storage Bucket Item Read" as const,
            "Workers R2 Storage Bucket Item Write" as const,
          ],
          resources: {
            [`com.cloudflare.edge.r2.bucket.${accountId}_default_${name}`]: "*",
          },
        },
      ]),
    }
  );
});

// Storage bucket for RealtimeKit live recordings. Recordings stay private
// until a live experience is published; the server streams them via R2.
export const recordings = Cloudflare.R2.Bucket(
  "recordings",
  Effect.gen(function* () {
    const d = yield* deployment;

    return {
      ...(r2Jurisdiction ? { jurisdiction: r2Jurisdiction } : {}),
      forceDestroy: !d.isProduction,
      name: d.resourceName("soundkit-recordings"),
    };
  })
).pipe(RemovalPolicy.retain(Effect.map(deployment, (d) => d.isProduction)));

// Existing media/recording S3 token pairs remain externally managed to avoid
// rotating upload credentials during this rollout. The new analytics lake
// derives its own stage-scoped S3 pair from an Alchemy-managed account token.
// Existing pairs still arrive through CLOUDFLARE_ACCESS_KEY_ID /
// CLOUDFLARE_SECRET_ACCESS_KEY and RECORDINGS_ACCESS_KEY_ID /
// RECORDINGS_SECRET_ACCESS_KEY at deployment time.
const emailDeliveryDeadLetterQueue = Cloudflare.Queues.Queue(
    "email-delivery-dlq",
    Effect.gen(function* () {
      const d = yield* deployment;

      return {
        name: d.resourceName("soundkit-email-delivery-dlq"),
      };
    })
  ),
  emailDeliveryQueue = Cloudflare.Queues.Queue(
    "email-delivery",
    Effect.gen(function* () {
      const d = yield* deployment;

      return {
        name: d.resourceName("soundkit-email-delivery"),
      };
    })
  ),
  liveNotificationDeadLetterQueue = Cloudflare.Queues.Queue(
    "live-notifications-dlq",
    Effect.gen(function* () {
      const d = yield* deployment;

      return {
        name: d.resourceName("soundkit-live-notifications-dlq"),
      };
    })
  ),
  liveNotificationQueue = Cloudflare.Queues.Queue(
    "live-notifications",
    Effect.gen(function* () {
      const d = yield* deployment;

      return {
        name: d.resourceName("soundkit-live-notifications"),
      };
    })
  ),
  activityNotificationDeadLetterQueue = Cloudflare.Queues.Queue(
    "activity-notifications-dlq",
    Effect.gen(function* () {
      const d = yield* deployment;

      return {
        name: d.resourceName("soundkit-activity-notifications-dlq"),
      };
    })
  ),
  activityNotificationQueue = Cloudflare.Queues.Queue(
    "activity-notifications",
    Effect.gen(function* () {
      const d = yield* deployment;

      return {
        name: d.resourceName("soundkit-activity-notifications"),
      };
    })
  ),
  trackDurationBackfillDeadLetterQueue = Cloudflare.Queues.Queue(
    "track-duration-backfill-dlq",
    Effect.gen(function* () {
      const d = yield* deployment;

      return {
        name: d.resourceName("soundkit-track-duration-backfill-dlq"),
      };
    })
  ),
  trackDurationBackfillQueue = Cloudflare.Queues.Queue(
    "track-duration-backfill",
    Effect.gen(function* () {
      const d = yield* deployment;

      return {
        name: d.resourceName("soundkit-track-duration-backfill"),
      };
    })
  ),
  // NOTE (v2 migration): v1 derived Hyperdrive's physical name as
  // `soundkit-hyperdrive-prod` for production (the `{app}-{id}-{stage}`
  // default). v2 derives names differently, so the production name is
  // pinned explicitly here for adoption.
  hyperdrive = Effect.gen(function* () {
    const context = yield* deployment;
    if (context.isIsolated && context.isPullRequestPreview) {
      return yield* Cloudflare.Hyperdrive.Connection.ref("hyperdrive", {
        stage: "staging",
      });
    }
    return yield* Cloudflare.Hyperdrive.Connection(
      "hyperdrive",
      Effect.gen(function* () {
        const d = yield* deployment,
          // Read synchronously (dotenv is loaded above): props Effects must
          // stay infallible, and a missing DATABASE_URL fails the deploy fast
          // exactly like v1's requiredSecret.
          rawDatabaseUrl = process.env.DATABASE_URL;

        if (!rawDatabaseUrl) {
          throw new Error("DATABASE_URL is required.");
        }

        const parsed = new URL(rawDatabaseUrl);

        return {
          // This connection also serves sessions, permissions and payment state.
          // Writes do not invalidate Hyperdrive's query cache; retain pooling,
          // but require authoritative reads after logout/refunds/access changes.
          caching: { disabled: true },
          // The synthetic PS-DEV branch has only 25 database slots. Leave room
          // for administrative, fixture and migration connections.
          ...(d.isProduction ? {} : { originConnectionLimit: 5 }),
          name: d.isProduction
            ? "soundkit-hyperdrive-prod"
            : `soundkit-hyperdrive-${d.stage}`,
          origin: {
            database: decodeURIComponent(parsed.pathname.replace(/^\//u, "")),
            host: parsed.hostname,
            ...(parsed.port ? { port: Number(parsed.port) } : {}),
            password: Redacted.make(decodeURIComponent(parsed.password)),
            scheme: parsed.protocol.replace(/:$/u, "") as
              | "postgres"
              | "postgresql"
              | "mysql",
            user: decodeURIComponent(parsed.username),
          },
        };
      })
    );
  });

// NOTE (v2 migration): workflow physical names are derived by v2 as
// `{script}-{class}-{hash}`, so the first v2 deploy creates new workflow
// definitions alongside the v1 ones (`soundkit-*`). In-flight instances
// finish on the old definitions; new instances use the new ones. The
// orphaned v1 definitions can be removed from the Cloudflare dashboard
// once no instances remain.
const liveRecordingWorkflow = Cloudflare.Workflow("live-recording", {
    className: "LiveRecordingWorkflow",
  }),
  trackEnrichmentWorkflow = Cloudflare.Workflow("track-enrichment", {
    className: "TrackEnrichmentWorkflow",
  }),
  mediaProcessingWorkflow = Cloudflare.Workflow("media-processing", {
    className: "MediaProcessingWorkflow",
  }),
  projectExportWorkflow = Cloudflare.Workflow("project-export", {
    className: "ProjectExportWorkflow",
  }),
  mediaRetentionWorkflow = Cloudflare.Workflow("media-retention", {
    className: "MediaRetentionWorkflow",
  }),
  purchaseFulfillmentWorkflow = Cloudflare.Workflow("purchase-fulfillment", {
    className: "PurchaseFulfillmentWorkflow",
  }),
  payoutRunWorkflow = Cloudflare.Workflow("payout-run", {
    className: "PayoutRunWorkflow",
  });

export class MediaProcessorContainer extends Cloudflare.Container<MediaProcessorContainer>()(
  "media-processor",
  Effect.gen(function* () {
    const d = yield* deployment;

    return {
      className: "MediaProcessorContainer",
      // NOTE (v2): leave `dockerfile` unset — an explicit path is resolved
      // against the process CWD by alchemy v2, but the default resolves to
      // `<context>/Dockerfile`, which is what we want.
      context: "../../apps/media-processor",
      instanceType: d.isProduction ? "standard-1" : "basic",
      maxInstances: d.isProduction ? 25 : 1,
      name: d.resourceName("soundkit-media-processor"),
      observability: {
        logs: { enabled: true },
      },
    };
  })
) {}

export class StemSeparatorContainer extends Cloudflare.Container<StemSeparatorContainer>()(
  "stem-separator",
  Effect.gen(function* () {
    const d = yield* deployment;

    return {
      className: "StemSeparatorContainer",
      context: "../../apps/stem-separator",
      instanceType: "standard-3",
      maxInstances: d.isProduction ? 10 : 1,
      name: d.resourceName("soundkit-stem-separator"),
      observability: {
        logs: { enabled: true },
      },
    };
  })
) {}

const workersAi = Cloudflare.Workers.AI(),
  battleDirectory = Cloudflare.DurableObject("battle-directory", {
    className: "BattleDirectoryDurableObject",
  }),
  liveRooms = Cloudflare.DurableObject("live-rooms", {
    className: "LiveRoomDurableObject",
  }),
  presence = Cloudflare.DurableObject("presence", {
    className: "PresenceDurableObject",
  }),
  doMetrics = Effect.gen(function* () {
    const d = yield* deployment;

    return yield* Cloudflare.AnalyticsEngine.Dataset("do-metrics", {
      dataset: d.resourceName("soundkit_do_metrics"),
    });
  });

export const web = Cloudflare.Website.Vite(
  "web",
  Effect.gen(function* () {
    const d = yield* deployment;

    return {
      domain: d.isLocalDev ? undefined : { name: d.SITE_HOST },
      env: {
        BETTER_AUTH_SECRET: Config.Redacted("BETTER_AUTH_SECRET"),
        BETTER_AUTH_URL: d.API_URL,
        CORS_ORIGIN: d.SITE_URL,
        DATABASE_URL: Config.Redacted("DATABASE_URL"),
        SENTRY_DSN: d.SENTRY_WEB_DSN,
        VITE_ENABLE_MERCH: "true",
        VITE_MEDIA_URL: d.MEDIA_URL,
        ...optionalEnvBinding("VITE_GOOGLE_MAPS_API_KEY"),
        ...optionalEnvBinding("VITE_STRIPE_PUBLISHABLE_KEY"),
        ...optionalEnvBinding("VITE_TURNSTILE_SITE_KEY"),
        VITE_SENTRY_DSN: d.SENTRY_WEB_DSN,
        VITE_SENTRY_ENVIRONMENT: d.SENTRY_ENVIRONMENT,
        VITE_SERVER_URL: d.API_URL,
      },
      name: d.resourceName("soundkit-web"),
      observability: {
        enabled: true,
        headSamplingRate: 1,
        logs: {
          enabled: true,
          headSamplingRate: 1,
          invocationLogs: true,
          persist: true,
        },
        traces: {
          enabled: true,
          headSamplingRate: 1,
          persist: true,
        },
      },
      rootDir: "../../apps/website",
    };
  })
);

export type WebEnv = Cloudflare.InferEnv<typeof web>;

export const bio = Cloudflare.Website.Vite(
  "bio",
  Effect.gen(function* () {
    const d = yield* deployment;

    return {
      domain: d.isLocalDev
        ? undefined
        : {
            aliases: d.isProduction ? [...d.BIO_ALIAS_HOSTS] : undefined,
            name: d.BIO_HOST,
          },
      env: {
        VITE_SERVER_URL: d.API_URL,
        VITE_SOUNDKIT_BIO_URL: d.BIO_URL,
        VITE_SOUNDKIT_WEB_URL: d.SITE_URL,
        ...optionalEnvBinding("VITE_STRIPE_PUBLISHABLE_KEY"),
        ...optionalEnvBinding("VITE_TURNSTILE_SITE_KEY"),
      },
      name: d.resourceName("soundkit-bio"),
      rootDir: "../../apps/bio",
    };
  })
);

export type BioEnv = Cloudflare.InferEnv<typeof bio>;

export const server = Cloudflare.Worker(
  "server",
  Effect.gen(function* () {
    const d = yield* deployment;

    requireR2UploadCredentials(d.isProduction);
    const apiAliases = d.isIsolated ? [] : [d.MEDIA_HOST],
      { analyticsEnvironment } = d,
      token = d.isIsolated ? yield* isolatedMediaToken : undefined,
      uploadCredentials = {
        CLOUDFLARE_ACCESS_KEY_ID: token
          ? token.tokenId
          : (process.env.CLOUDFLARE_ACCESS_KEY_ID ?? ""),
        CLOUDFLARE_SECRET_ACCESS_KEY: token
          ? Output.map(token.value, (value) =>
              Redacted.make(
                createHash("sha256").update(Redacted.value(value)).digest("hex")
              )
            )
          : Redacted.make(process.env.CLOUDFLARE_SECRET_ACCESS_KEY ?? ""),
      },
      providerBinding = (name: string) =>
        d.isIsolated ? {} : optionalEnvBinding(name),
      providerSecret = (name: string) =>
        d.isIsolated ? Redacted.make("") : Config.Redacted(name);

    return {
      compatibility: { flags: ["nodejs_compat"] },
      // Scheduled jobs are production-only. Preview Workers share
      // production backing services, so registering this trigger would
      // create production side effects from an isolated preview deployment.
      crons: d.scheduledJobsEnabled ? ["*/5 * * * *"] : [],
      dev: {
        port: 3000,
      },
      domain: d.isLocalDev
        ? undefined
        : { aliases: apiAliases, name: d.API_HOST },
      env: {
        AI: workersAi,
        ANALYTICS_STREAM: analyticsStream,
        SOUNDKIT_ANALYTICS_ENV: analyticsEnvironment,
        ...providerBinding("BATTLE_BOT_SECRET"),
        AUDIO_EMBEDDINGS_ENABLED: d.isIsolated ? "false" : "true",
        BATTLE_DIRECTORY: battleDirectory,
        BETTER_AUTH_SECRET: Config.Redacted("BETTER_AUTH_SECRET"),
        BETTER_AUTH_URL: d.API_URL,
        ...d.authBindings,
        ...uploadCredentials,
        CLOUDFLARE_ACCOUNT_ID: Config.String("CLOUDFLARE_ACCOUNT_ID"),
        CORS_ORIGIN: d.SITE_URL,
        ...providerBinding("CLOUDFLARE_API_TOKEN"),
        ...providerBinding("CLOUDFLARE_REALTIMEKIT_APP_ID"),
        ...providerBinding("CLOUDFLARE_STREAM_API_TOKEN"),
        ...providerBinding("CLOUDFLARE_STREAM_CUSTOMER_CODE"),
        ...providerBinding("CLOUDFLARE_STREAM_WEBHOOK_SECRET"),
        SOUNDKIT_ALLOW_MOCK_REALTIME:
          d.isIsolated || d.isPullRequestPreview ? "true" : "false",
        SOUNDKIT_SCHEDULED_JOBS_ENABLED: d.scheduledJobsEnabled
          ? "true"
          : "false",
        DATABASE_URL: Config.Redacted("DATABASE_URL"),
        DO_METRICS: doMetrics,
        EMAIL_DELIVERY_QUEUE: emailDeliveryQueue,
        GOOGLE_EMBEDDING_MODEL: d.isIsolated
          ? "gemini-embedding-001"
          : Config.String("GOOGLE_EMBEDDING_MODEL"),
        GOOGLE_GENERATIVE_AI_API_KEY: providerSecret(
          "GOOGLE_GENERATIVE_AI_API_KEY"
        ),
        HYPERDRIVE: hyperdrive,
        LIVE_NOTIFICATION_QUEUE: liveNotificationQueue,
        LIVE_RECORDING_WORKFLOW: liveRecordingWorkflow,
        LIVE_ROOMS: liveRooms,
        MEDIA_BUCKET: media,
        MEDIA_CANONICAL_URL: d.MEDIA_URL,
        MEDIA_PROCESSING_WORKFLOW: mediaProcessingWorkflow,
        MEDIA_PROCESSOR: MediaProcessorContainer,
        MEDIA_PUBLIC_URL: d.MEDIA_URL,
        ...optionalEnvBinding("MEDIA_SIGNING_SECRET"),
        MEDIA_RETENTION_WORKFLOW: mediaRetentionWorkflow,
        MUX_TOKEN_ID: providerSecret("MUX_TOKEN_ID"),
        MUX_TOKEN_SECRET: providerSecret("MUX_TOKEN_SECRET"),
        MUX_WEBHOOK_SECRET: providerSecret("MUX_WEBHOOK_SECRET"),
        NOTIFICATION_QUEUE: activityNotificationQueue,
        OPENAI_API_KEY: providerSecret("OPENAI_API_KEY"),
        PAYOUT_RUN_WORKFLOW: payoutRunWorkflow,
        PRESENCE: presence,
        PROJECT_EXPORT_WORKFLOW: projectExportWorkflow,
        PURCHASE_FULFILLMENT_WORKFLOW: purchaseFulfillmentWorkflow,
        ...providerBinding("RECORDINGS_ACCESS_KEY_ID"),
        RECORDINGS_BUCKET: recordings,
        RECORDINGS_BUCKET_NAME: d.resourceName("soundkit-recordings"),
        ...providerBinding("RECORDINGS_SECRET_ACCESS_KEY"),
        SENTRY_DSN: d.SENTRY_SERVER_DSN,
        SENTRY_ENVIRONMENT: d.SENTRY_ENVIRONMENT,
        SOUNDKIT_BIO_URL: d.BIO_URL,
        SOUNDKIT_PUBLIC_URL: d.SITE_URL,
        ...providerBinding("RESEND_API_KEY"),
        ...providerBinding("RESEND_WEBHOOK_SECRET"),
        ...optionalEnvBinding("TURNSTILE_HOSTNAMES"),
        ...optionalEnvBinding("TURNSTILE_SECRET"),
        ...providerBinding("SOUNDKIT_EMAIL_FROM"),
        ...providerBinding("SOUNDKIT_EMAIL_REPLY_TO"),
        // Legacy StemSplit integration (removed #257): bindings stay
        // optional so retired credentials are never required for deploys.
        ...providerBinding("STEMSPLIT_WEBHOOK_SECRET"),
        STEM_SEPARATOR: StemSeparatorContainer,
        STRIPE_SECRET_KEY: providerSecret("STRIPE_SECRET_KEY"),
        ...providerBinding("STRIPE_BETTER_AUTH_WEBHOOK_SECRET"),
        ...providerBinding("STRIPE_COMMERCE_WEBHOOK_SECRET"),
        ...providerBinding("STRIPE_CONNECT_WEBHOOK_SECRET"),
        TRACK_DURATION_BACKFILL_QUEUE: trackDurationBackfillQueue,
        TRACK_ENRICHMENT_WORKFLOW: trackEnrichmentWorkflow,
        UPLOAD_BUCKET_NAME: d.MEDIA_BUCKET_NAME,
        ...providerBinding("ADMIN_EMAILS"),
        ...optionalEnvBinding("BATTLE_ADMISSION_BATCH_SIZE"),
        ...providerBinding("GOOGLE_CLIENT_ID"),
        ...(!d.isIsolated && process.env.GOOGLE_CLIENT_SECRET
          ? { GOOGLE_CLIENT_SECRET: Config.Redacted("GOOGLE_CLIENT_SECRET") }
          : {}),
        ...(r2Jurisdiction
          ? { CLOUDFLARE_R2_JURISDICTION: r2Jurisdiction }
          : {}),
        ...providerBinding("STRIPE_SOUNDKIT_PREMIUM_MONTHLY_PRICE_ID"),
        ...providerBinding("STRIPE_SOUNDKIT_PREMIUM_ARTIST_ANNUAL_PRICE_ID"),
        ...providerBinding("STRIPE_SOUNDKIT_PREMIUM_ARTIST_MONTHLY_PRICE_ID"),
        ...providerBinding("STRIPE_SOUNDKIT_PREMIUM_FAN_ANNUAL_PRICE_ID"),
        ...providerBinding("STRIPE_SOUNDKIT_PREMIUM_FAN_MONTHLY_PRICE_ID"),
        ...providerBinding("KUNAKI_USER_ID"),
        ...providerBinding("KUNAKI_PASSWORD"),
        ...providerBinding("KUNAKI_MODE"),
        // Printful POD (issue #406): production-only bindings. Preview stages
        // share the production database, so they must never hold credentials
        // capable of creating real Printful orders.
        ...(d.isProduction
          ? {
              ...providerBinding("PRINTFUL_API_KEY"),
              ...providerBinding("PRINTFUL_STORE_ID"),
              ...providerBinding("PRINTFUL_WEBHOOK_SECRET"),
            }
          : {}),
      },
      // NOTE (v2 migration): v1 declared `placement: { region:
      // "aws:us-east-1" }`, but without a `mode` that value cannot enable
      // Smart or Targeted placement, so Cloudflare defaults applied. The
      // placement prop is intentionally omitted; add
      // `{ mode: "targeted", region: "aws:us-east-1" }` if regional
      // pinning is desired.
      main: "../../apps/server/src/index.ts",
      name: d.resourceName("soundkit-server"),
      observability: {
        enabled: true,
        headSamplingRate: 1,
        logs: {
          enabled: true,
          headSamplingRate: 1,
          invocationLogs: true,
          persist: true,
        },
        traces: {
          enabled: true,
          headSamplingRate: 1,
          persist: true,
        },
      },
    };
  })
);

export type ServerEnv = Cloudflare.InferEnv<typeof server>;

// v1 wired queue consumers via the Worker's `eventSources`. v2 declares
// them as `Consumer` resources pointing at the deployed Worker script.
const emailDeliveryConsumer = Cloudflare.Queues.Consumer(
    "email-delivery-consumer",
    Effect.gen(function* () {
      const dlq = yield* emailDeliveryDeadLetterQueue,
        queue = yield* emailDeliveryQueue,
        srv = yield* server;

      return {
        deadLetterQueue: dlq.queueName,
        queueId: queue.queueId,
        scriptName: srv.workerName,
        settings: {
          batchSize: 10,
          maxConcurrency: 5,
          maxRetries: 6,
          maxWaitTimeMs: 2500,
          retryDelay: 60,
        },
      };
    })
  ),
  liveNotificationConsumer = Cloudflare.Queues.Consumer(
    "live-notifications-consumer",
    Effect.gen(function* () {
      const dlq = yield* liveNotificationDeadLetterQueue,
        queue = yield* liveNotificationQueue,
        srv = yield* server;

      return {
        deadLetterQueue: dlq.queueName,
        queueId: queue.queueId,
        scriptName: srv.workerName,
        settings: {
          batchSize: 50,
          maxConcurrency: 10,
          maxRetries: 6,
          maxWaitTimeMs: 5000,
          retryDelay: 30,
        },
      };
    })
  ),
  activityNotificationConsumer = Cloudflare.Queues.Consumer(
    "activity-notifications-consumer",
    Effect.gen(function* () {
      const dlq = yield* activityNotificationDeadLetterQueue,
        queue = yield* activityNotificationQueue,
        srv = yield* server;

      return {
        deadLetterQueue: dlq.queueName,
        queueId: queue.queueId,
        scriptName: srv.workerName,
        settings: {
          batchSize: 25,
          maxConcurrency: 10,
          maxRetries: 6,
          maxWaitTimeMs: 2500,
          retryDelay: 30,
        },
      };
    })
  ),
  trackDurationBackfillConsumer = Cloudflare.Queues.Consumer(
    "track-duration-backfill-consumer",
    Effect.gen(function* () {
      const dlq = yield* trackDurationBackfillDeadLetterQueue,
        queue = yield* trackDurationBackfillQueue,
        srv = yield* server;

      return {
        deadLetterQueue: dlq.queueName,
        queueId: queue.queueId,
        scriptName: srv.workerName,
        settings: {
          batchSize: 10,
          maxConcurrency: 5,
          maxRetries: 5,
          maxWaitTimeMs: 2500,
          retryDelay: 30,
        },
      };
    })
  );

export default Alchemy.Stack(
  "soundkit",
  {
    providers: Cloudflare.providers(),
    state: Cloudflare.state(),
  },
  Effect.gen(function* () {
    // Refuse a mislabeled database before applying application resources, even
    // when the operator invokes Alchemy directly rather than through CI.
    const d = yield* deployment;
    if (d.isIsolated) {
      yield* Effect.promise(async () => {
        const report = await deploymentPreflight({
          stage: d.stage,
          mode: "enforce",
          checkDatabase: true,
        });
        if (!report.passed) {
          throw new Error(
            `Deployment isolation refused: ${report.findings.join(",")}`
          );
        }
      }).pipe(Effect.orDie);
    }
    yield* analyticsPipeline;
    yield* media;
    yield* recordings;
    yield* emailDeliveryDeadLetterQueue;
    yield* emailDeliveryQueue;
    yield* liveNotificationDeadLetterQueue;
    yield* liveNotificationQueue;
    yield* activityNotificationDeadLetterQueue;
    yield* activityNotificationQueue;
    yield* trackDurationBackfillDeadLetterQueue;
    yield* trackDurationBackfillQueue;
    yield* hyperdrive;
    // Containers are image-backed declarations: `yield* MyContainer` would
    // resolve the runtime "started instance" service (only provided by
    // `Containers.layer(...)` in dev/runtime contexts, never at deploy time —
    // stack open fails with `Service not found: Container<...>`). The
    // deployable ContainerApplication resource is `MyContainer.Application`,
    // which provisions the container app ahead of the server Worker binding.
    yield* MediaProcessorContainer.Application;
    yield* StemSeparatorContainer.Application;
    const webResource = yield* web,
      bioResource = yield* bio,
      serverResource = yield* server;
    yield* emailDeliveryConsumer;
    yield* liveNotificationConsumer;
    yield* activityNotificationConsumer;
    yield* trackDurationBackfillConsumer;

    return {
      bioUrl: bioResource.url,
      serverUrl: serverResource.url,
      webUrl: webResource.url,
    };
  })
);
