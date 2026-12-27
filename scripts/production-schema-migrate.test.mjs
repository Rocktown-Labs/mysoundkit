/* oxlint-disable one-var, sort-vars -- Small SQL fixtures and production-target safety assertions. */
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

import {
  MIGRATION_SHA256,
  migrationStatements,
  migrateProductionSchema,
} from "./production-schema-migrate.mjs";

let migration;
test.before(async () => {
  migration = await readFile(
    new URL(
      "../packages/db/src/migrations/0066_lonely_king_bedlam.sql",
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
