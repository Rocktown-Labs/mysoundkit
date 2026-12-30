/* oxlint-disable one-var, sort-vars, no-await-in-loop, node/no-mixed-requires, node/no-top-level-await -- Sequential read-only release contract. */
import { createHash } from "node:crypto";
import { readFile, readdir } from "node:fs/promises";
import { createRequire } from "node:module";
import { pathToFileURL } from "node:url";
import { parseArgs } from "node:util";

import { productionTarget } from "../packages/infra/deployment-environment.mjs";

const root = new URL("../", import.meta.url);
export const columnInventorySql =
  "SELECT c.relname AS table,a.attname AS column,format_type(a.atttypid,a.atttypmod) AS type,a.attnotnull AS required,pg_get_expr(d.adbin,d.adrelid) AS column_default FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace JOIN pg_attribute a ON a.attrelid=c.oid LEFT JOIN pg_attrdef d ON d.adrelid=a.attrelid AND d.adnum=a.attnum WHERE n.nspname='public' AND c.relkind IN ('r','p') AND a.attnum>0 AND NOT a.attisdropped";
export function columnsFingerprint(rows) {
  const columns = rows
    .map((row) => [
      row.table,
      row.column,
      row.type.replaceAll("public.", "").replaceAll('"', ""),
      row.required,
    ])
    .toSorted((left, right) => {
      const a = `${left[0]}.${left[1]}`,
        b = `${right[0]}.${right[1]}`;
      return a < b ? -1 : Number(a > b);
    });
  return createHash("sha256").update(JSON.stringify(columns)).digest("hex");
}

function reviewedAdditiveColumns(baseline, columns) {
  const additions = baseline.approvedAdditiveColumns ?? [];
  if (!Array.isArray(additions)) {
    return { columns: [], valid: false };
  }
  const seen = new Set(),
    recognized = [];
  for (const addition of additions) {
    if (!isReviewedAddition(addition)) {
      return { columns: [], valid: false };
    }
    const key = `${addition.table}.${addition.column}`;
    if (seen.has(key)) {
      return { columns: [], valid: false };
    }
    seen.add(key);
    const matches = columns.filter(
      (column) =>
        column.table === addition.table && column.column === addition.column
    );
    if (matches.length > 1) {
      return { columns: [], valid: false };
    }
    const [match] = matches;
    if (match && !additionMatchesDatabase(addition, match)) {
      return { columns: [], valid: false };
    }
    if (match) {
      recognized.push(match);
    }
  }
  return { columns: recognized, valid: true };
}

function isReviewedAddition(addition) {
  return (
    typeof addition?.table === "string" &&
    typeof addition?.column === "string" &&
    typeof addition?.type === "string" &&
    typeof addition?.required === "boolean" &&
    (addition?.default === null || typeof addition?.default === "string")
  );
}

function additionMatchesDatabase(addition, column) {
  return (
    column.type.replaceAll("public.", "").replaceAll('"', "") ===
      addition.type &&
    column.required === addition.required &&
    column.column_default === addition.default
  );
}

export async function sourceFiles() {
  const entries = await readdir(new URL("packages/db/src/schema/", root), {
      recursive: true,
    }),
    paths = [
      "packages/db/drizzle.config.ts",
      ...entries
        .filter((name) => name.endsWith(".ts") && !name.endsWith(".test.ts"))
        .map((name) => `packages/db/src/schema/${name}`),
    ].toSorted();
  return Promise.all(
    paths.map(async (path) => {
      const content = await readFile(new URL(path, root));
      return {
        path,
        sha256: createHash("sha256").update(content).digest("hex"),
      };
    })
  );
}

export function contractFindings({
  baseline,
  files,
  columns,
  vector,
  requireApprovedAdditions = false,
}) {
  const findings = [];
  if (
    baseline.version !== 1 ||
    baseline.target !== productionTarget ||
    !/^[a-f0-9]{64}$/u.test(baseline.columnsSha256 ?? "")
  ) {
    findings.push("baseline_invalid");
  }
  if (JSON.stringify(baseline.files) !== JSON.stringify(files)) {
    findings.push("source_schema_unreviewed");
  }
  const additions = reviewedAdditiveColumns(baseline, columns);
  if (!additions.valid) {
    findings.push("database_column_contract_mismatch");
  }
  if (
    requireApprovedAdditions &&
    additions.columns.length !== (baseline.approvedAdditiveColumns ?? []).length
  ) {
    findings.push("approved_schema_addition_missing");
  }
  const baseColumns = columns.filter(
    (column) => !additions.columns.includes(column)
  );
  if (
    baseline.columnsSha256 !== columnsFingerprint(baseColumns) ||
    baseline.columnCount !== baseColumns.length ||
    baseline.tableCount !==
      new Set(baseColumns.map((column) => column.table)).size
  ) {
    findings.push("database_column_contract_mismatch");
  }
  if (!vector) {
    findings.push("vector_extension_missing");
  }
  return findings;
}

export async function checkPublicSchema({
  client,
  baseline,
  files,
  requireApprovedAdditions = false,
}) {
  await client.query("BEGIN READ ONLY");
  try {
    await client.query("SET LOCAL statement_timeout='10s'");
    await client.query("SET LOCAL lock_timeout='3s'");
    const columns = await client.query(columnInventorySql),
      extension = await client.query(
        "SELECT EXISTS(SELECT 1 FROM pg_extension WHERE extname='vector') AS installed"
      );
    return contractFindings({
      baseline,
      columns: columns.rows,
      files,
      requireApprovedAdditions,
      vector: extension.rows[0]?.installed === true,
    });
  } finally {
    await client.query("ROLLBACK");
  }
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  let client,
    connectionFailed = false,
    phase = "configuration";
  try {
    const { values } = parseArgs({
      options: {
        "require-approved-additions": { default: false, type: "boolean" },
      },
      strict: true,
    });
    if (!process.env.DATABASE_URL) {
      throw new Error("Explicit connection and check-only invocation required");
    }
    const baseline = JSON.parse(
        await readFile(
          new URL("packages/db/releases/public-schema-baseline.json", root),
          "utf-8"
        )
      ),
      files = await sourceFiles(),
      require = createRequire(new URL("packages/db/package.json", root)),
      { Client } = require("pg");
    client = new Client({
      connectionString: process.env.DATABASE_URL,
      connectionTimeoutMillis: 5000,
      query_timeout: 15_000,
    });
    client.on("error", () => {
      connectionFailed = true;
    });
    phase = "connect";
    await client.connect();
    phase = "inventory";
    const findings = await checkPublicSchema({
      baseline,
      client,
      files,
      requireApprovedAdditions: values["require-approved-additions"],
    });
    if (connectionFailed) {
      findings.push("database_connection_failed");
    }
    console.info(
      JSON.stringify({
        findings,
        passed: findings.length === 0,
        target: productionTarget,
      })
    );
    if (findings.length) {
      process.exitCode = 1;
    }
  } catch (error) {
    const code = [
      "42501",
      "57014",
      "53300",
      "57P01",
      "08006",
      "08001",
      "28P01",
      "3D000",
      "42P01",
      "ECONNRESET",
      "ETIMEDOUT",
      "ENOTFOUND",
      "ECONNREFUSED",
    ].includes(error?.code)
      ? error.code
      : "check_failed";
    console.error(
      `Public schema check failed (${phase}/${code}); connection/provider details redacted. No schema was applied.`
    );
    process.exitCode = 1;
  } finally {
    try {
      await client?.end();
    } catch {
      process.exitCode = 1;
    }
  }
}
