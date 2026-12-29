/* oxlint-disable one-var, sort-vars -- Small SQL fixtures and focused migration assertions. */
import assert from "node:assert/strict";
import test from "node:test";

import {
  migrationStatements,
  migratePreviewSchema,
} from "./staging-schema-migrate.mjs";

const target = "rocktownlabs/soundkit/staging",
  migration = [
    "ALTER TYPE \"public\".\"collaborator_role\" ADD VALUE 'performer' BEFORE 'producer';",
    "ALTER TYPE \"public\".\"collaborator_role\" ADD VALUE 'featured_artist' BEFORE 'producer';",
    'ALTER TABLE "tracks" ADD COLUMN "samples_cleared" boolean DEFAULT false NOT NULL;',
    'UPDATE "tracks" SET "samples_cleared" = true;',
  ].join("--> statement-breakpoint"),
  env = {
    DATABASE_URL: "staging-fixture",
    MIGRATION_DATABASE_URL: "staging-migration-fixture",
    SOUNDKIT_DATABASE_TARGET: target,
    SOUNDKIT_EXTERNAL_EFFECTS_MODE: "disabled",
    SOUNDKIT_ISOLATION_MODE: "enforce",
    SOUNDKIT_MEDIA_BUCKET_NAME: "soundkit-media-staging",
  };

function fakeClient({ identity = target, enumRows, columnRows = [] } = {}) {
  let activeEnums = enumRows ?? [
    { enumlabel: "performer", enumsortorder: 1 },
    { enumlabel: "featured_artist", enumsortorder: 2 },
    { enumlabel: "producer", enumsortorder: 3 },
  ];
  const statements = [];
  return {
    client: {
      connect: () => null,
      end: () => null,
      query: (statement) => {
        statements.push(statement);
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

test("accepts exactly the reviewed additive migration", () => {
  assert.equal(migrationStatements(migration).enumChanges.length, 2);
  assert.throws(() =>
    migrationStatements(migration.concat(" DROP TABLE tracks;"))
  );
});

test("refuses production stages before opening a database connection", async () => {
  let connected = false;
  await assert.rejects(
    migratePreviewSchema({
      createClient: () => {
        connected = true;
        return fakeClient().client;
      },
      env,
      readIdentity: () => Promise.resolve(target),
      readMigration: () => Promise.resolve(migration),
      stage: "prod",
    })
  );
  assert.equal(connected, false);
});

test("refuses preview migration without a dedicated schema credential", async () => {
  let connected = false;
  await assert.rejects(
    migratePreviewSchema({
      createClient: () => {
        connected = true;
        return fakeClient().client;
      },
      env: { ...env, MIGRATION_DATABASE_URL: "" },
      readIdentity: () => Promise.resolve(target),
      readMigration: () => Promise.resolve(migration),
      stage: "pr-565",
    })
  );
  assert.equal(connected, false);
});

test("refuses a production database even when the preview label is valid", async () => {
  let connected = false;
  await assert.rejects(
    migratePreviewSchema({
      createClient: () => {
        connected = true;
        return fakeClient({ identity: "rocktownlabs/soundkit/main" }).client;
      },
      env,
      readIdentity: () => Promise.resolve("rocktownlabs/soundkit/main"),
      readMigration: () => Promise.resolve(migration),
      stage: "pr-565",
    })
  );
  assert.equal(connected, false);
});

test("applies migration 0066 only to the verified staging schema", async () => {
  const fake = fakeClient({
      enumRows: [{ enumlabel: "producer", enumsortorder: 3 }],
    }),
    result = await migratePreviewSchema({
      createClient: () => fake.client,
      env,
      readIdentity: () => Promise.resolve(target),
      readMigration: () => Promise.resolve(migration),
      stage: "pr-565",
    });
  assert.deepEqual(result, {
    columnAdded: true,
    enumValuesAdded: 2,
    stage: "pr-565",
  });
  assert.ok(
    fake.statements.some((statement) => statement.startsWith("ALTER TYPE"))
  );
  assert.ok(
    fake.statements.includes('UPDATE "tracks" SET "samples_cleared" = true;')
  );
  assert.ok(fake.statements.includes("COMMIT"));
});

test("is a no-op when all migration objects already exist in the reviewed order", async () => {
  const fake = fakeClient({
      columnRows: [
        {
          column_default: "false",
          data_type: "boolean",
          is_nullable: "NO",
        },
      ],
    }),
    result = await migratePreviewSchema({
      createClient: () => fake.client,
      env,
      readIdentity: () => Promise.resolve(target),
      readMigration: () => Promise.resolve(migration),
      stage: "pr-565",
    });
  assert.deepEqual(result, {
    columnAdded: false,
    enumValuesAdded: 0,
    stage: "pr-565",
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

test("rejects incompatible existing column and enum shapes", async () => {
  const fake = fakeClient({
    columnRows: [
      {
        column_default: "true",
        data_type: "boolean",
        is_nullable: "NO",
      },
    ],
    enumRows: [
      { enumlabel: "performer", enumsortorder: 2 },
      { enumlabel: "featured_artist", enumsortorder: 1 },
      { enumlabel: "producer", enumsortorder: 3 },
    ],
  });
  await assert.rejects(
    migratePreviewSchema({
      createClient: () => fake.client,
      env,
      readIdentity: () => Promise.resolve(target),
      readMigration: () => Promise.resolve(migration),
      stage: "pr-565",
    })
  );
  assert.ok(fake.statements.includes("ROLLBACK"));
});

const stagingColumns0067 = [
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
const stagingEnum0067 = [
  "open", "calculating", "review", "finalized", "payable", "paid", "reopened", "closed", "voided",
];
const stagingIndexes0067 = [
  "premium_price_versions_stripe_price_idx",
  "premium_price_versions_plan_active_idx",
];
const stagingConstraints0067 = [
  "premium_price_versions_created_by_user_id_user_id_fk",
  "subscription_premium_price_version_id_premium_price_versions_id_fk",
];

function fake0067Client({ applied = false } = {}) {
  const state = {
    columns: applied ? [...stagingColumns0067] : [],
    constraints: applied ? [...stagingConstraints0067] : [],
    enumLabels: applied ? [...stagingEnum0067] : stagingEnum0067.filter((label) => label !== "closed"),
    indexes: applied ? [...stagingIndexes0067] : [],
  };
  const statements = [];
  const addColumn = (table, column) => {
    const row = stagingColumns0067.find(
      (entry) => entry.table_name === table && entry.column_name === column
    );
    if (row && !state.columns.includes(row)) {
      state.columns.push(row);
    }
  };
  const apply = (statement) => {
    if (statement.startsWith("ALTER TYPE") && statement.includes('"accounting_period_status"')) {
      state.enumLabels = [...stagingEnum0067];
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
      for (const row of stagingColumns0067.filter((entry) => entry.table_name === "premium_price_versions")) {
        if (!state.columns.includes(row)) {
          state.columns.push(row);
        }
      }
    } else if (statement.includes("CREATE UNIQUE INDEX IF NOT EXISTS")) {
      state.indexes = [...new Set([...state.indexes, stagingIndexes0067[0]])];
    } else if (statement.includes("CREATE INDEX IF NOT EXISTS")) {
      state.indexes = [...new Set([...state.indexes, stagingIndexes0067[1]])];
    } else if (statement.includes("ADD CONSTRAINT")) {
      const name = /conname = '(?<name>[a-z_]+)'/u.exec(statement)?.groups?.name;
      if (name && stagingConstraints0067.includes(name) && !state.constraints.includes(name)) {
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
        if (statement.includes("SELECT target FROM soundkit_environment.identity")) {
          return { rows: [{ target }] };
        }
        if (statement.includes("typname = 'accounting_period_status'")) {
          return { rows: state.enumLabels.map((enumlabel) => ({ enumlabel })) };
        }
        if (statement.includes("FROM pg_enum")) {
          return { rows: [] };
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
  };
}

test("applies migration 0067 to verified staging and is a no-op when already applied", async () => {
  const fake = fake0067Client(),
    result = await migratePreviewSchema({
      createClient: () => fake.client,
      env,
      readIdentity: () => Promise.resolve(target),
      stage: "pr-565",
    });
  assert.deepEqual(result, {
    alreadyApplied: false,
    stage: "pr-565",
    statementCount: 11,
  });
  assert.ok(fake.statements.includes("COMMIT"));
  const noop = fake0067Client({ applied: true }),
    noopResult = await migratePreviewSchema({
      createClient: () => noop.client,
      env,
      readIdentity: () => Promise.resolve(target),
      stage: "pr-565",
    });
  assert.deepEqual(noopResult, {
    alreadyApplied: true,
    stage: "pr-565",
    statementCount: 0,
  });
  assert.equal(
    noop.statements.some((statement) => statement.startsWith("CREATE TABLE")),
    false
  );
});
