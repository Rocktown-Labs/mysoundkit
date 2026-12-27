/* oxlint-disable one-var, sort-vars, node/no-mixed-requires, node/no-top-level-await -- Only the pinned reviewed production schema change may run here. */
import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { pathToFileURL } from "node:url";
import { parseArgs } from "node:util";

export const MIGRATION_SHA256 =
  "efb5258077be542c427bfffa7cacf29458a09a86e48498b483fa5b8d845694a2";

const PRODUCTION_TARGET = "rocktownlabs/soundkit/main",
  MIGRATION_ID = "0066",
  MIGRATION_URL = new URL(
    "../packages/db/src/migrations/0066_lonely_king_bedlam.sql",
    import.meta.url
  ),
  require = createRequire(
    new URL("../packages/db/package.json", import.meta.url)
  );

function createPgClient(connectionString) {
  const { Client } = require("pg");
  return new Client({
    connectionString,
    connectionTimeoutMillis: 5000,
    query_timeout: 65_000,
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
      "Migration 0066 enum values differ from the reviewed change."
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

function verifyEnvironment(env) {
  if (
    env.SOUNDKIT_ISOLATION_MODE !== "enforce" ||
    env.SOUNDKIT_DATABASE_TARGET !== PRODUCTION_TARGET ||
    !env.DATABASE_URL ||
    env.GITHUB_ACTIONS !== "true" ||
    env.GITHUB_REPOSITORY !== "Rocktown-Labs/mysoundkit" ||
    env.GITHUB_REF !== "refs/heads/master" ||
    !["push", "workflow_dispatch"].includes(env.GITHUB_EVENT_NAME)
  ) {
    throw new Error(
      "Production schema migration must run from the guarded master deployment."
    );
  }
}

async function verifyClientTarget(client) {
  // Production predates the staging-only environment.identity marker. Check
  // for that marker safely so a staging URL is refused, and validate its
  // target if it exists. The protected GitHub production environment supplies
  // the production DATABASE_URL; verifyEnvironment pins the runner to master.
  const marker = await client.query(
    "SELECT to_regclass('soundkit_environment.identity') AS identity_table"
  );
  if (!marker.rows[0]?.identity_table) {
    return;
  }
  const identity = await client.query(
    "SELECT target FROM soundkit_environment.identity WHERE singleton = true"
  );
  if (
    identity.rows.length !== 1 ||
    identity.rows[0]?.target !== PRODUCTION_TARGET
  ) {
    throw new Error("Production database identity check failed.");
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
    await client.query("SET LOCAL statement_timeout='60s'");
    await client.query(
      "SELECT pg_advisory_xact_lock(hashtextextended($1, 0))",
      ["soundkit-production-schema-0066"]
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

export async function migrateProductionSchema({
  migrationId,
  expectedSha256,
  env = process.env,
  createClient = createPgClient,
  readMigration = () => readFile(MIGRATION_URL, "utf-8"),
}) {
  verifyEnvironment(env);
  if (migrationId !== MIGRATION_ID || expectedSha256 !== MIGRATION_SHA256) {
    throw new Error(
      "Production migration approval does not match migration 0066."
    );
  }
  const source = await readMigration(),
    actualSha256 = createHash("sha256").update(source).digest("hex");
  if (actualSha256 !== MIGRATION_SHA256) {
    throw new Error(
      "Migration 0066 content differs from the reviewed fingerprint."
    );
  }
  const plan = migrationStatements(source),
    client = createClient(env.DATABASE_URL);
  try {
    await client.connect();
    await verifyClientTarget(client);
    const result = await applyMigration(client, plan);
    return { ...result, migrationId, target: PRODUCTION_TARGET };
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
      options: {
        migration: { type: "string" },
        sha256: { type: "string" },
      },
      strict: true,
    });
    const result = await migrateProductionSchema({
      expectedSha256: values.sha256,
      migrationId: values.migration,
    });
    console.info(JSON.stringify({ applied: result, ok: true }));
  } catch (error) {
    const safeMessages = new Set([
      "Production schema migration target is not explicitly pinned.",
      "Production schema migration must run from the guarded master deployment.",
      "Production migration approval does not match migration 0066.",
      "Migration 0066 content differs from the reviewed fingerprint.",
      "Migration 0066 does not have the reviewed four-step shape.",
      "Migration 0066 has an unexpected enum change.",
      "Migration 0066 enum values differ from the reviewed change.",
      "Migration 0066 has an unexpected track-column change.",
      "Production database identity check failed.",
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
    const failure = {
      details: safeMessages.has(message)
        ? message
        : "Unexpected connection or database operation failure; details redacted.",
      error: "Production schema migration failed.",
    };
    if (code) {
      failure.sqlstate = code;
    }
    console.error(JSON.stringify(failure));
    process.exitCode = 1;
  }
}
