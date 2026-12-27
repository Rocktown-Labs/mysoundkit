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
