/* oxlint-disable one-var, sort-vars -- Small SQL fixtures and production-target safety assertions. */
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

import {
  MIGRATION_0067_SHA256,
  MIGRATION_SHA256,
  migrationStatements,
  migrateProductionSchema,
} from "./production-schema-migrate.mjs";

let migration;
let migration0067;
test.before(async () => {
  migration = await readFile(
    new URL(
      "../packages/db/src/migrations/0066_lonely_king_bedlam.sql",
      import.meta.url
    ),
    "utf-8"
  );
  migration0067 = await readFile(
    new URL(
      "../packages/db/src/migrations/0067_soundkit_premium_pool.sql",
      import.meta.url
    ),
    "utf-8"
  );
});

const sha256 = MIGRATION_SHA256,
  target = "rocktownlabs/soundkit/main",
  env = {
    DATABASE_URL: "production-fixture",
    GITHUB_ACTIONS: "true",
    GITHUB_EVENT_NAME: "push",
    GITHUB_REF: "refs/heads/master",
    GITHUB_REPOSITORY: "Rocktown-Labs/mysoundkit",
    SOUNDKIT_DATABASE_TARGET: target,
    SOUNDKIT_ISOLATION_MODE: "enforce",
  };

function fakeClient({
  identity = target,
  identityTable = false,
  enumRows,
  columnRows = [],
} = {}) {
  let activeEnums = enumRows ?? [{ enumlabel: "producer", enumsortorder: 3 }];
  const statements = [];
  return {
    client: {
      connect: () => null,
      end: () => null,
      query: (statement) => {
        statements.push(statement);
        if (statement.includes("to_regclass")) {
          return {
            rows: [
              {
                identity_table: identityTable
                  ? "soundkit_environment.identity"
                  : null,
              },
            ],
          };
        }
        if (
          statement.includes("SELECT target FROM soundkit_environment.identity")
        ) {
          return { rows: [{ target: identity }] };
        }
        if (statement.includes("FROM pg_enum")) {
          return { rows: activeEnums };
        }
        if (statement.startsWith("ALTER TYPE")) {
          const label = /ADD VALUE '(?<label>[a-z_]+)'/u.exec(statement)?.groups
            ?.label;
          const producerOrder = activeEnums.find(
            (row) => row.enumlabel === "producer"
          )?.enumsortorder;
          const previousOrder = Math.max(
            -1,
            ...activeEnums
              .filter((row) => row.enumsortorder < producerOrder)
              .map((row) => row.enumsortorder)
          );
          activeEnums = [
            ...activeEnums,
            {
              enumlabel: label,
              enumsortorder: (previousOrder + producerOrder) / 2,
            },
          ].toSorted((left, right) => left.enumsortorder - right.enumsortorder);
          return { rows: [] };
        }
        if (statement.includes("information_schema.columns")) {
          return { rows: columnRows };
        }
        return { rows: [] };
      },
    },
    statements,
  };
}

test("accepts exactly the reviewed additive migration shape", () => {
  assert.equal(migrationStatements(migration).enumChanges.length, 2);
  assert.throws(() => migrationStatements(`${migration} DROP TABLE tracks;`));
});

test("refuses wrong production target and migration fingerprint before connecting", async () => {
  let connected = false;
  const createClient = () => {
    connected = true;
    return fakeClient().client;
  };
  await assert.rejects(
    migrateProductionSchema({
      createClient,
      env: {
        ...env,
        SOUNDKIT_DATABASE_TARGET: "rocktownlabs/soundkit/staging",
      },
      expectedSha256: sha256,
      migrationId: "0066",
      readMigration: () => Promise.resolve(migration),
    })
  );
  await assert.rejects(
    migrateProductionSchema({
      createClient,
      env,
      expectedSha256: "0".repeat(64),
      migrationId: "0066",
      readMigration: () => Promise.resolve(migration),
    })
  );
  await assert.rejects(
    migrateProductionSchema({
      createClient,
      env: { ...env, GITHUB_REF: "refs/heads/feature" },
      expectedSha256: sha256,
      migrationId: "0066",
      readMigration: () => Promise.resolve(migration),
    })
  );
  assert.equal(connected, false);
});

test("accepts production databases without the staging-only identity marker", async () => {
  const fake = fakeClient(),
    result = await migrateProductionSchema({
      createClient: () => fake.client,
      env,
      expectedSha256: sha256,
      migrationId: "0066",
      readMigration: () => Promise.resolve(migration),
    });
  assert.deepEqual(result, {
    columnAdded: true,
    enumValuesAdded: 2,
    migrationId: "0066",
    target,
  });
  assert.ok(
    fake.statements.includes('UPDATE "tracks" SET "samples_cleared" = true;')
  );
  assert.ok(fake.statements.includes("COMMIT"));
});

test("is a no-op when all migration objects already exist in the reviewed shape", async () => {
  const fake = fakeClient({
      columnRows: [
        { column_default: "false", data_type: "boolean", is_nullable: "NO" },
      ],
      enumRows: [
        { enumlabel: "performer", enumsortorder: 1 },
        { enumlabel: "featured_artist", enumsortorder: 2 },
        { enumlabel: "producer", enumsortorder: 3 },
      ],
    }),
    result = await migrateProductionSchema({
      createClient: () => fake.client,
      env,
      expectedSha256: sha256,
      migrationId: "0066",
      readMigration: () => Promise.resolve(migration),
    });
  assert.deepEqual(result, {
    columnAdded: false,
    enumValuesAdded: 0,
    migrationId: "0066",
    target,
  });
  assert.equal(
    fake.statements.some(
      (statement) =>
        statement.startsWith("ALTER TYPE") ||
        statement.startsWith("ALTER TABLE") ||
        statement.startsWith("UPDATE")
    ),
    false
  );
});

test("refuses an incompatible existing production database identity or column", async () => {
  const wrongIdentity = fakeClient({
    identity: "rocktownlabs/soundkit/staging",
    identityTable: true,
  });
  await assert.rejects(
    migrateProductionSchema({
      createClient: () => wrongIdentity.client,
      env,
      expectedSha256: sha256,
      migrationId: "0066",
      readMigration: () => Promise.resolve(migration),
    })
  );
  const incompatibleColumn = fakeClient({
    columnRows: [
      { column_default: "true", data_type: "boolean", is_nullable: "NO" },
    ],
  });
  await assert.rejects(
    migrateProductionSchema({
      createClient: () => incompatibleColumn.client,
      env,
      expectedSha256: sha256,
      migrationId: "0066",
      readMigration: () => Promise.resolve(migration),
    })
  );
  assert.ok(incompatibleColumn.statements.includes("ROLLBACK"));
});

const columns0067 = [
  ["reward_configuration_versions", "creator_allocation_cap_cents", "integer", "NO", "500"],
  ["reward_configuration_versions", "creator_allocation_floor_cents", "integer", "NO", "250"],
  ["reward_configuration_versions", "creator_share_basis_points", "integer", "NO", "2000"],
  ["subscription", "billed_amount_cents", "integer", "YES", null],
  ["subscription", "premium_price_version_id", "text", "YES", null],
  ["premium_price_versions", "billing_interval", "text", "NO", "'month'::text"],
  ["premium_price_versions", "created_at", "timestamp without time zone", "NO", "now()"],
  ["premium_price_versions", "created_by_user_id", "text", "YES", null],
  ["premium_price_versions", "currency", "text", "NO", "'USD'::text"],
  ["premium_price_versions", "effective_from", "timestamp without time zone", "NO", null],
  ["premium_price_versions", "effective_to", "timestamp without time zone", "YES", null],
  ["premium_price_versions", "id", "text", "NO", null],
  ["premium_price_versions", "is_active", "boolean", "NO", "true"],
  ["premium_price_versions", "metadata", "jsonb", "YES", null],
  ["premium_price_versions", "plan_code", "text", "NO", "'soundkit_premium'::text"],
  ["premium_price_versions", "stripe_price_id", "text", "NO", null],
  ["premium_price_versions", "unit_amount_cents", "integer", "NO", null],
  ["premium_price_versions", "updated_at", "timestamp without time zone", "NO", "now()"],
].map(([table_name, column_name, data_type, is_nullable, column_default]) => ({
  table_name,
  column_name,
  data_type,
  is_nullable,
  column_default,
}));
const enum0067 = [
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
const indexes0067 = [
  "premium_price_versions_stripe_price_idx",
  "premium_price_versions_plan_active_idx",
];
const constraints0067 = [
  "premium_price_versions_created_by_user_id_user_id_fk",
  "subscription_premium_price_version_id_premium_price_versions_id_fk",
];

function fake0067Client({ applied = false, applyStatements = true } = {}) {
  const state = {
    applyStatements,
    columns: applied ? [...columns0067] : [],
    constraints: applied ? [...constraints0067] : [],
    enumLabels: applied
      ? [...enum0067]
      : enum0067.filter((label) => label !== "closed"),
    indexes: applied ? [...indexes0067] : [],
  };
  const statements = [];
  const addColumn = (table, column) => {
    const row = columns0067.find(
      (entry) => entry.table_name === table && entry.column_name === column
    );
    if (row && !state.columns.includes(row)) {
      state.columns.push(row);
    }
  };
  const apply = (statement) => {
    if (!state.applyStatements) {
      return;
    }
    if (statement.startsWith("ALTER TYPE") && statement.includes('"accounting_period_status"')) {
      state.enumLabels = [...enum0067];
    } else if (statement.includes('ALTER TABLE "reward_configuration_versions" ADD COLUMN')) {
      const column = /ADD COLUMN IF NOT EXISTS "(?<column>[a-z_]+)"/u.exec(statement)?.groups?.column;
      if (column) {
        addColumn("reward_configuration_versions", column);
      }
    } else if (statement.includes('ALTER TABLE "subscription" ADD COLUMN')) {
      const column = /ADD COLUMN IF NOT EXISTS "(?<column>[a-z_]+)"/u.exec(statement)?.groups?.column;
      if (column) {
        addColumn("subscription", column);
      }
    } else if (statement.includes('CREATE TABLE IF NOT EXISTS "premium_price_versions"')) {
      for (const row of columns0067.filter((entry) => entry.table_name === "premium_price_versions")) {
        if (!state.columns.includes(row)) {
          state.columns.push(row);
        }
      }
    } else if (statement.includes("CREATE UNIQUE INDEX IF NOT EXISTS")) {
      state.indexes = [...new Set([...state.indexes, indexes0067[0]])];
    } else if (statement.includes("CREATE INDEX IF NOT EXISTS")) {
      state.indexes = [...new Set([...state.indexes, indexes0067[1]])];
    } else if (statement.includes("ADD CONSTRAINT")) {
      const name = /conname = '(?<name>[a-z_]+)'/u.exec(statement)?.groups?.name;
      if (name && constraints0067.includes(name) && !state.constraints.includes(name)) {
        state.constraints.push(name);
      }
    }
  };
  return {
    client: {
      connect: () => null,
      end: () => null,
      query: (statement) => {
        statements.push(statement);
        if (statement.includes("to_regclass")) {
          return { rows: [{ identity_table: null }] };
        }
        if (statement.includes("typname = 'accounting_period_status'")) {
          return { rows: state.enumLabels.map((enumlabel) => ({ enumlabel })) };
        }
        if (statement.includes("FROM pg_enum")) {
          return { rows: [{ enumlabel: "producer", enumsortorder: 3 }] };
        }
        if (statement.includes("information_schema.columns")) {
          return { rows: state.columns };
        }
        if (statement.includes("FROM pg_indexes")) {
          return { rows: state.indexes.map((indexname) => ({ indexname })) };
        }
        if (statement.includes("FROM pg_constraint") && !statement.startsWith("DO $$")) {
          return { rows: state.constraints.map((conname) => ({ conname })) };
        }
        apply(statement);
        return { rows: [] };
      },
    },
    statements,
    state,
  };
}

test("accepts pinned additive migration 0067 and applies it to production", async () => {
  assert.equal(migrationStatements(migration0067).kind, "0067");
  assert.throws(() =>
    migrationStatements(`${migration0067} DROP TABLE premium_price_versions;`)
  );
  const fake = fake0067Client(),
    result = await migrateProductionSchema({
      createClient: () => fake.client,
      env,
      expectedSha256: MIGRATION_0067_SHA256,
      migrationId: "0067",
      readMigration: () => Promise.resolve(migration0067),
    });
  assert.deepEqual(result, {
    alreadyApplied: false,
    migrationId: "0067",
    statementCount: 11,
    target,
  });
  assert.ok(
    fake.statements.some((statement) =>
      statement.startsWith('CREATE TABLE IF NOT EXISTS "premium_price_versions"')
    )
  );
  assert.ok(fake.statements.includes("COMMIT"));
  assert.equal(fake.statements.includes("ROLLBACK"), false);
});

test("is a no-op when migration 0067 objects already exist", async () => {
  const fake = fake0067Client({ applied: true }),
    result = await migrateProductionSchema({
      createClient: () => fake.client,
      env,
      expectedSha256: MIGRATION_0067_SHA256,
      migrationId: "0067",
      readMigration: () => Promise.resolve(migration0067),
    });
  assert.deepEqual(result, {
    alreadyApplied: true,
    migrationId: "0067",
    statementCount: 0,
    target,
  });
  assert.equal(
    fake.statements.some(
      (statement) =>
        statement.startsWith("ALTER TABLE") ||
        statement.startsWith("CREATE TABLE") ||
        statement.startsWith("CREATE INDEX") ||
        statement.startsWith("CREATE UNIQUE INDEX")
    ),
    false
  );
});

test("refuses a wrong 0067 fingerprint before connecting and rolls back failed 0067 verification", async () => {
  let connected = false;
  await assert.rejects(
    migrateProductionSchema({
      createClient: () => {
        connected = true;
        return fake0067Client().client;
      },
      env,
      expectedSha256: "1".repeat(64),
      migrationId: "0067",
      readMigration: () => Promise.resolve(migration0067),
    })
  );
  assert.equal(connected, false);
  const fake = fake0067Client({ applyStatements: false });
  await assert.rejects(
    migrateProductionSchema({
      createClient: () => fake.client,
      env,
      expectedSha256: MIGRATION_0067_SHA256,
      migrationId: "0067",
      readMigration: () => Promise.resolve(migration0067),
    })
  );
  assert.ok(fake.statements.includes("ROLLBACK"));
});
