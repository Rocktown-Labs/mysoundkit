/* oxlint-disable one-var, sort-vars, node/no-mixed-requires, node/no-top-level-await -- One reviewed migration runs after staging identity verification. */
import { readFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { pathToFileURL } from "node:url";
import { parseArgs } from "node:util";

import { deploymentPreflight } from "./deployment-preflight.mjs";

const STAGING_TARGET = "rocktownlabs/soundkit/staging",
  MIGRATION_URL = new URL(
    "../packages/db/src/migrations/0066_lonely_king_bedlam.sql",
    import.meta.url
  ),
  PREVIEW_STAGE = /^pr-[1-9]\d*$/u,
  require = createRequire(
    new URL("../packages/db/package.json", import.meta.url)
  );

function createPgClient(connectionString) {
  const { Client } = require("pg");
  return new Client({
    connectionString,
    connectionTimeoutMillis: 5000,
    query_timeout: 10_000,
  });
}

export function migrationStatements(source) {
  const statements = source
    .split("--> statement-breakpoint")
    .map((statement) => statement.trim())
    .filter(Boolean);
  if (statements.length !== 4) {
    throw new Error(
      "Migration 0066 does not have the reviewed four-step shape."
    );
  }
  const enumChanges = statements.slice(0, 2).map((statement) => {
    const match =
      /^ALTER TYPE "public"\."collaborator_role" ADD VALUE '(?<label>[a-z_]+)' BEFORE '(?<before>[a-z_]+)';$/u.exec(
        statement
      );
    if (!match?.groups) {
      throw new Error("Migration 0066 has an unexpected enum change.");
    }
    return {
      before: match.groups.before,
      label: match.groups.label,
      statement,
    };
  });
  if (
    enumChanges[0]?.label !== "performer" ||
    enumChanges[0]?.before !== "producer" ||
    enumChanges[1]?.label !== "featured_artist" ||
    enumChanges[1]?.before !== "producer"
  ) {
    throw new Error(
      "Migration 0066 enum changes differ from the reviewed change."
    );
  }
  if (
    !/^ALTER TABLE "tracks" ADD COLUMN "samples_cleared" boolean DEFAULT false NOT NULL;$/u.test(
      statements[2] ?? ""
    ) ||
    !/^UPDATE "tracks" SET "samples_cleared" = true;$/u.test(
      statements[3] ?? ""
    )
  ) {
    throw new Error("Migration 0066 has an unexpected track-column change.");
  }
  return {
    addColumn: statements[2],
    backfill: statements[3],
    enumChanges,
  };
}

async function verifyPreviewEnvironment({ stage, env, readIdentity }) {
  if (!PREVIEW_STAGE.test(stage ?? "")) {
    throw new Error(
      "Only pull-request preview stages may apply this migration."
    );
  }
  if (
    env.SOUNDKIT_ISOLATION_MODE !== "enforce" ||
    env.SOUNDKIT_DATABASE_TARGET !== STAGING_TARGET ||
    env.SOUNDKIT_MEDIA_BUCKET_NAME !== "soundkit-media-staging" ||
    env.SOUNDKIT_EXTERNAL_EFFECTS_MODE !== "disabled" ||
    !env.DATABASE_URL ||
    !env.MIGRATION_DATABASE_URL
  ) {
    throw new Error("Preview isolation settings are invalid.");
  }
  const result = await deploymentPreflight({
    checkDatabase: true,
    env,
    mode: "enforce",
    readIdentity,
    stage,
  });
  if (!result.passed) {
    throw new Error("Staging database identity verification failed.");
  }
}

async function verifyClientTarget(client) {
  const identity = await client.query(
    "SELECT target FROM soundkit_environment.identity WHERE singleton = true"
  );
  if (
    identity.rows.length !== 1 ||
    identity.rows[0]?.target !== STAGING_TARGET
  ) {
    throw new Error("Staging database identity changed before migration.");
  }
}

async function readEnumOrder(client) {
  const result = await client.query(
    "SELECT e.enumlabel, e.enumsortorder FROM pg_enum e JOIN pg_type t ON t.oid = e.enumtypid JOIN pg_namespace n ON n.oid = t.typnamespace WHERE n.nspname = 'public' AND t.typname = 'collaborator_role' ORDER BY e.enumsortorder"
  );
  return new Map(
    result.rows.map((row) => [row.enumlabel, Number(row.enumsortorder)])
  );
}

async function addMissingEnumValues(client, changes) {
  const order = await readEnumOrder(client),
    producerOrder = order.get("producer");
  if (producerOrder === undefined) {
    throw new Error("Expected collaborator role anchor is missing.");
  }
  let added = 0;
  for (const change of changes) {
    const existingOrder = order.get(change.label);
    if (existingOrder !== undefined) {
      if (existingOrder >= producerOrder) {
        throw new Error("Existing collaborator enum order is incompatible.");
      }
      continue;
    }
    await client.query(change.statement);
    added += 1;
  }
  const finalOrder = await readEnumOrder(client),
    performerOrder = finalOrder.get("performer"),
    featuredArtistOrder = finalOrder.get("featured_artist"),
    finalProducerOrder = finalOrder.get("producer");
  if (
    performerOrder === undefined ||
    featuredArtistOrder === undefined ||
    finalProducerOrder === undefined ||
    performerOrder >= featuredArtistOrder ||
    featuredArtistOrder >= finalProducerOrder
  ) {
    throw new Error("Collaborator enum values are not in the reviewed order.");
  }
  return added;
}

async function addTrackColumnIfMissing(client, plan) {
  const column = await client.query(
    "SELECT column_default, data_type, is_nullable FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'tracks' AND column_name = 'samples_cleared'"
  );
  if (column.rows.length === 0) {
    await client.query(plan.addColumn);
    await client.query(plan.backfill);
    return true;
  }
  if (
    column.rows[0]?.column_default !== "false" ||
    column.rows[0]?.data_type !== "boolean" ||
    column.rows[0]?.is_nullable !== "NO"
  ) {
    throw new Error("Existing samples_cleared column is incompatible.");
  }
  return false;
}

async function rollbackQuietly(client) {
  try {
    await client.query("ROLLBACK");
    return true;
  } catch {
    return false;
  }
}

async function applyMigration(client, plan) {
  await client.query("BEGIN");
  try {
    await client.query("SET LOCAL lock_timeout='3s'");
    await client.query("SET LOCAL statement_timeout='10s'");
    await client.query(
      "SELECT pg_advisory_xact_lock(hashtextextended($1, 0))",
      ["soundkit-preview-schema-0066"]
    );
    const enumValuesAdded = await addMissingEnumValues(
      client,
      plan.enumChanges
    );
    const columnAdded = await addTrackColumnIfMissing(client, plan);
    await client.query("COMMIT");
    return { columnAdded, enumValuesAdded };
  } catch (error) {
    await rollbackQuietly(client);
    throw error;
  }
}

export async function migratePreviewSchema({
  stage,
  env = process.env,
  createClient = createPgClient,
  readIdentity,
  readMigration = () => readFile(MIGRATION_URL, "utf-8"),
}) {
  await verifyPreviewEnvironment({ env, readIdentity, stage });
  const plan = migrationStatements(await readMigration()),
    client = createClient(env.MIGRATION_DATABASE_URL);
  try {
    await client.connect();
    await verifyClientTarget(client);
    const result = await applyMigration(client, plan);
    return { ...result, stage };
  } finally {
    await client.end();
  }
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  try {
    const { values } = parseArgs({
      options: { stage: { type: "string" } },
      strict: true,
    });
    if (!values.stage) {
      throw new Error("A pull-request preview stage is required.");
    }
    const result = await migratePreviewSchema({ stage: values.stage });
    console.info(JSON.stringify({ applied: result, ok: true }));
  } catch (error) {
    const safeMessages = new Set([
      "Only pull-request preview stages may apply this migration.",
      "Preview isolation settings are invalid.",
      "Staging database identity verification failed.",
      "Migration 0066 does not have the reviewed four-step shape.",
      "Migration 0066 has an unexpected enum change.",
      "Migration 0066 enum changes differ from the reviewed change.",
      "Migration 0066 has an unexpected track-column change.",
      "Staging database identity changed before migration.",
      "Expected collaborator role anchor is missing.",
      "Existing collaborator enum order is incompatible.",
      "Collaborator enum values are not in the reviewed order.",
      "Existing samples_cleared column is incompatible.",
    ]);
    const message = error instanceof Error ? error.message : "";
    const code =
      typeof error?.code === "string" && /^[0-9A-Z]{2,5}$/u.test(error.code)
        ? error.code
        : undefined;
    const details = safeMessages.has(message)
      ? message
      : "Unexpected connection or database operation failure; details redacted.";
    const failure = {
      details,
      error: "Preview schema migration failed.",
    };
    if (code) {
      failure.sqlstate = code;
    }
    console.error(JSON.stringify(failure));
    process.exitCode = 1;
  }
}
