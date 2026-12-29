/* oxlint-disable one-var, sort-vars, node/no-mixed-requires, node/no-top-level-await -- Only the pinned reviewed production schema changes may run here. */
import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { pathToFileURL } from "node:url";
import { parseArgs } from "node:util";

export const MIGRATION_SHA256 =
  "efb5258077be542c427bfffa7cacf29458a09a86e48498b483fa5b8d845694a2";
export const MIGRATION_0067_SHA256 =
  "76d0e6e5c01c2c295c991affa4ce91237daf28e3f49ca6ac9e70f74fca7a09ef";

const PRODUCTION_TARGET = "rocktownlabs/soundkit/main",
  MIGRATIONS = {
    "0066": {
      id: "0066",
      sha256: MIGRATION_SHA256,
      url: new URL(
        "../packages/db/src/migrations/0066_lonely_king_bedlam.sql",
        import.meta.url
      ),
    },
    "0067": {
      id: "0067",
      sha256: MIGRATION_0067_SHA256,
      url: new URL(
        "../packages/db/src/migrations/0067_soundkit_premium_pool.sql",
        import.meta.url
      ),
    },
  },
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

const splitStatements = (source) =>
  source
    .split("--> statement-breakpoint")
    .map((statement) => statement.trim())
    .filter(Boolean);

function parseMigration0066(statements) {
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
    kind: "0066",
  };
}

const normalizeSql = (statement) => statement.replace(/\s+/gu, " ").trim();

const EXPECTED_0067_STATEMENTS = [
  `ALTER TYPE "public"."accounting_period_status" ADD VALUE IF NOT EXISTS 'closed' BEFORE 'voided';`,
  `ALTER TABLE "reward_configuration_versions" ADD COLUMN IF NOT EXISTS "creator_allocation_cap_cents" integer DEFAULT 500 NOT NULL;`,
  `ALTER TABLE "reward_configuration_versions" ADD COLUMN IF NOT EXISTS "creator_allocation_floor_cents" integer DEFAULT 250 NOT NULL;`,
  `ALTER TABLE "reward_configuration_versions" ADD COLUMN IF NOT EXISTS "creator_share_basis_points" integer DEFAULT 2000 NOT NULL;`,
  `ALTER TABLE "subscription" ADD COLUMN IF NOT EXISTS "billed_amount_cents" integer;`,
  `ALTER TABLE "subscription" ADD COLUMN IF NOT EXISTS "premium_price_version_id" text;`,
  `CREATE TABLE IF NOT EXISTS "premium_price_versions" ( "billing_interval" text DEFAULT 'month' NOT NULL, "created_at" timestamp DEFAULT now() NOT NULL, "created_by_user_id" text, "currency" text DEFAULT 'USD' NOT NULL, "effective_from" timestamp NOT NULL, "effective_to" timestamp, "id" text PRIMARY KEY NOT NULL, "is_active" boolean DEFAULT true NOT NULL, "metadata" jsonb, "plan_code" text DEFAULT 'soundkit_premium' NOT NULL, "stripe_price_id" text NOT NULL, "unit_amount_cents" integer NOT NULL, "updated_at" timestamp DEFAULT now() NOT NULL );`,
  `DO $$ BEGIN IF NOT EXISTS ( SELECT 1 FROM pg_constraint WHERE conname = 'premium_price_versions_created_by_user_id_user_id_fk' ) THEN ALTER TABLE "premium_price_versions" ADD CONSTRAINT "premium_price_versions_created_by_user_id_user_id_fk" FOREIGN KEY ("created_by_user_id") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action; END IF; END $$;`,
  `CREATE UNIQUE INDEX IF NOT EXISTS "premium_price_versions_stripe_price_idx" ON "premium_price_versions" USING btree ("stripe_price_id");`,
  `CREATE INDEX IF NOT EXISTS "premium_price_versions_plan_active_idx" ON "premium_price_versions" USING btree ("plan_code","is_active","effective_from");`,
  `DO $$ BEGIN IF NOT EXISTS ( SELECT 1 FROM pg_constraint WHERE conname = 'subscription_premium_price_version_id_premium_price_versions_id_fk' ) THEN ALTER TABLE "subscription" ADD CONSTRAINT "subscription_premium_price_version_id_premium_price_versions_id_fk" FOREIGN KEY ("premium_price_version_id") REFERENCES "public"."premium_price_versions"("id") ON DELETE set null ON UPDATE no action; END IF; END $$;`,
].map(normalizeSql);

function parseMigration0067(statements) {
  if (statements.length !== EXPECTED_0067_STATEMENTS.length) {
    throw new Error(
      "Migration 0067 does not have the reviewed eleven-step shape."
    );
  }
  for (const [index, expected] of EXPECTED_0067_STATEMENTS.entries()) {
    if (normalizeSql(statements[index] ?? "") !== expected) {
      throw new Error("Migration 0067 has an unexpected statement.");
    }
  }
  return { kind: "0067", statements };
}

export function migrationStatements(source) {
  const statements = splitStatements(source);
  if (
    statements.length === 4 ||
    (statements[0] ?? "").includes('"collaborator_role"')
  ) {
    return parseMigration0066(statements);
  }
  return parseMigration0067(statements);
}

const EXPECTED_0067_COLUMNS = [
  [
    "reward_configuration_versions",
    "creator_allocation_cap_cents",
    "integer",
    "NO",
    "500",
  ],
  [
    "reward_configuration_versions",
    "creator_allocation_floor_cents",
    "integer",
    "NO",
    "250",
  ],
  [
    "reward_configuration_versions",
    "creator_share_basis_points",
    "integer",
    "NO",
    "2000",
  ],
  ["subscription", "billed_amount_cents", "integer", "YES", null],
  ["subscription", "premium_price_version_id", "text", "YES", null],
  [
    "premium_price_versions",
    "billing_interval",
    "text",
    "NO",
    "'month'::text",
  ],
  [
    "premium_price_versions",
    "created_at",
    "timestamp without time zone",
    "NO",
    "now()",
  ],
  ["premium_price_versions", "created_by_user_id", "text", "YES", null],
  ["premium_price_versions", "currency", "text", "NO", "'USD'::text"],
  [
    "premium_price_versions",
    "effective_from",
    "timestamp without time zone",
    "NO",
    null,
  ],
  [
    "premium_price_versions",
    "effective_to",
    "timestamp without time zone",
    "YES",
    null,
  ],
  ["premium_price_versions", "id", "text", "NO", null],
  ["premium_price_versions", "is_active", "boolean", "NO", "true"],
  ["premium_price_versions", "metadata", "jsonb", "YES", null],
  ["premium_price_versions", "plan_code", "text", "NO", "'soundkit_premium'::text"],
  ["premium_price_versions", "stripe_price_id", "text", "NO", null],
  ["premium_price_versions", "unit_amount_cents", "integer", "NO", null],
  [
    "premium_price_versions",
    "updated_at",
    "timestamp without time zone",
    "NO",
    "now()",
  ],
],
  EXPECTED_0067_INDEXES = [
    "premium_price_versions_stripe_price_idx",
    "premium_price_versions_plan_active_idx",
  ],
  EXPECTED_0067_CONSTRAINTS = [
    "premium_price_versions_created_by_user_id_user_id_fk",
    "subscription_premium_price_version_id_premium_price_versions_id_fk",
  ],
  EXPECTED_0067_ENUM_ORDER = [
    "open",
    "calculating",
    "review",
    "finalized",
    "payable",
    "paid",
    "reopened",
    "closed",
    "voided",
  ];

async function migration0067ObjectsMatch(client) {
  const enumRows = await client.query(
    "SELECT e.enumlabel FROM pg_enum e JOIN pg_type t ON t.oid = e.enumtypid JOIN pg_namespace n ON n.oid = t.typnamespace WHERE n.nspname = 'public' AND t.typname = 'accounting_period_status' ORDER BY e.enumsortorder"
  );
  const enumLabels = enumRows.rows.map((row) => row.enumlabel);
  if (
    enumLabels.length !== EXPECTED_0067_ENUM_ORDER.length ||
    enumLabels.some((label, index) => label !== EXPECTED_0067_ENUM_ORDER[index])
  ) {
    return false;
  }
  const columnRows = await client.query(
    "SELECT table_name, column_name, data_type, is_nullable, column_default FROM information_schema.columns WHERE table_schema = 'public' AND table_name IN ('reward_configuration_versions','subscription','premium_price_versions')"
  );
  const columnMap = new Map(
    columnRows.rows.map((row) => [
      `${row.table_name}.${row.column_name}`,
      row,
    ])
  );
  for (const [
    table,
    column,
    dataType,
    nullable,
    defaultValue,
  ] of EXPECTED_0067_COLUMNS) {
    const row = columnMap.get(`${table}.${column}`);
    if (
      !row ||
      row.data_type !== dataType ||
      row.is_nullable !== nullable ||
      (row.column_default ?? null) !== defaultValue
    ) {
      return false;
    }
  }
  const indexRows = await client.query(
    "SELECT indexname FROM pg_indexes WHERE schemaname = 'public' AND tablename = 'premium_price_versions' AND indexname IN ('premium_price_versions_stripe_price_idx','premium_price_versions_plan_active_idx')"
  );
  const indexes = new Set(indexRows.rows.map((row) => row.indexname));
  if (!EXPECTED_0067_INDEXES.every((name) => indexes.has(name))) {
    return false;
  }
  const constraintRows = await client.query(
    "SELECT conname FROM pg_constraint WHERE conname IN ('premium_price_versions_created_by_user_id_user_id_fk','subscription_premium_price_version_id_premium_price_versions_id_fk')"
  );
  const constraints = new Set(
    constraintRows.rows.map((row) => row.conname)
  );
  return EXPECTED_0067_CONSTRAINTS.every((name) => constraints.has(name));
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

async function applyMigration0066(client, plan) {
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

async function applyMigration0067(client, plan) {
  await client.query("BEGIN");
  try {
    await client.query("SET LOCAL lock_timeout='3s'");
    await client.query("SET LOCAL statement_timeout='60s'");
    await client.query(
      "SELECT pg_advisory_xact_lock(hashtextextended($1, 0))",
      ["soundkit-production-schema-0067"]
    );
    if (await migration0067ObjectsMatch(client)) {
      await client.query("COMMIT");
      return { alreadyApplied: true, statementCount: 0 };
    }
    for (const statement of plan.statements) {
      await client.query(statement);
    }
    if (!(await migration0067ObjectsMatch(client))) {
      throw new Error("Migration 0067 database shape verification failed.");
    }
    await client.query("COMMIT");
    return { alreadyApplied: false, statementCount: plan.statements.length };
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
  readMigration,
}) {
  verifyEnvironment(env);
  const migration = MIGRATIONS[migrationId];
  if (!migration || expectedSha256 !== migration.sha256) {
    throw new Error(
      `Production migration approval does not match migration ${migrationId === "0067" ? "0067" : "0066"}.`
    );
  }
  const source = await (
      readMigration ?? (() => readFile(migration.url, "utf-8"))
    )(),
    actualSha256 = createHash("sha256").update(source).digest("hex");
  if (actualSha256 !== migration.sha256) {
    throw new Error(
      `Migration ${migration.id} content differs from the reviewed fingerprint.`
    );
  }
  const plan = migrationStatements(source);
  if (plan.kind !== migration.id) {
    throw new Error(`Migration ${migration.id} has an unexpected shape.`);
  }
  const client = createClient(env.DATABASE_URL);
  try {
    await client.connect();
    await verifyClientTarget(client);
    const result =
      plan.kind === "0067"
        ? await applyMigration0067(client, plan)
        : await applyMigration0066(client, plan);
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
      "Production migration approval does not match migration 0067.",
      "Migration 0066 content differs from the reviewed fingerprint.",
      "Migration 0067 content differs from the reviewed fingerprint.",
      "Migration 0066 does not have the reviewed four-step shape.",
      "Migration 0067 does not have the reviewed eleven-step shape.",
      "Migration 0066 has an unexpected enum change.",
      "Migration 0066 enum values differ from the reviewed change.",
      "Migration 0066 has an unexpected track-column change.",
      "Migration 0067 has an unexpected statement.",
      "Migration 0067 has an unexpected shape.",
      "Migration 0067 database shape verification failed.",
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
