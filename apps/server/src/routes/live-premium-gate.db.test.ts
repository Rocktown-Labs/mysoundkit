/* eslint-disable one-var, sort-vars */
/* oxlint-disable node/no-top-level-await, node/callback-return, prefer-named-capture-group, promise/avoid-new */

import type { createDb } from "@soundkit/db";
import { liveExperiences } from "@soundkit/db/schema/app";
import { subscription, user } from "@soundkit/db/schema/auth";
import { eq, like } from "drizzle-orm";
import { Hono } from "hono";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { resolveEntitlements } from "@/lib/entitlements";
import type { AppEnv, AuthenticatedUser } from "@/lib/types";
import liveRoutes from "@/routes/live";

const DATABASE_URL =
  process.env.SOUNDKIT_TEST_DATABASE_URL ??
  "postgres://soundkit_test:soundkit_test@127.0.0.1:5432/soundkit_test?sslmode=disable";
const PREFIX = "db-test-live-gate",
  EXPERIENCE_ID = `${PREFIX}-experience`,
  CREATOR_ID = `${PREFIX}-creator`,
  FREE_USER_ID = `${PREFIX}-free`,
  PREMIUM_USER_ID = `${PREFIX}-premium-1499`,
  PREMIUM_VERSION_ID = `${PREFIX}-version-1499`,
  GRANT_USER_ID = `${PREFIX}-premium-grant`,
  LEGACY_USER_ID = `${PREFIX}-legacy-2299`,
  CANCELED_USER_ID = `${PREFIX}-canceled`,
  USER_IDS = [
    CREATOR_ID,
    FREE_USER_ID,
    PREMIUM_USER_ID,
    GRANT_USER_ID,
    LEGACY_USER_ID,
    CANCELED_USER_ID,
  ],
  probeDatabase = async (url: string) => {
    if (process.env.SOUNDKIT_DISABLE_DB_TESTS === "true") {
      return false;
    }

    const match = /^postgres:\/\/(?:[^:]+:[^@]+@)?([^:/]+):(\d+)/u.exec(url);
    if (!match) {
      return false;
    }

    const [, host, port] = match;
    try {
      const { default: net } = await import("node:net");
      return await new Promise<boolean>((resolve) => {
        const socket = net.connect(Number(port), host, () => {
          socket.destroy();
          resolve(true);
        });
        socket.setTimeout(3000, () => {
          socket.destroy();
          resolve(false);
        });
        socket.on("error", () => {
          socket.destroy();
          resolve(false);
        });
      });
    } catch {
      return false;
    }
  };

const dbConnected = await probeDatabase(DATABASE_URL);
process.env.DATABASE_URL = DATABASE_URL;

const userFor = (id: string): AuthenticatedUser => ({
  banned: false,
  email: `${id}@test.dev`,
  id,
  name: id,
  role: "user",
});

const LIVE_ENV = {
  CLOUDFLARE_STREAM_CUSTOMER_CODE: "",
} as unknown as AppEnv["Bindings"];

const appFor = (currentUser: AuthenticatedUser | null) => {
  const app = new Hono<AppEnv>();
  app.use("*", async (c, next) => {
    c.set("user", currentUser);
    c.set(
      "session",
      currentUser
        ? {
            activeOrganizationId: null,
            id: `${currentUser.id}-session`,
            userId: currentUser.id,
          }
        : null
    );
    await next();
  });
  app.route("/v1/live", liveRoutes);
  return app;
};

describe.skipIf(!dbConnected)("live room Premium entitlement gate", () => {
  let db: ReturnType<typeof createDb>;

  const cleanup = async () => {
    await db
      .delete(liveExperiences)
      .where(eq(liveExperiences.id, EXPERIENCE_ID));
    await db
      .delete(subscription)
      .where(like(subscription.referenceId, `${PREFIX}%`));
    await db.delete(user).where(like(user.id, `${PREFIX}%`));
  };

  beforeAll(async () => {
    const dbModule = await import("@soundkit/db");
    db = dbModule.createDb();
    await cleanup();

    await db.insert(user).values(
      USER_IDS.map((id) => ({
        email: `${id}@test.dev`,
        id,
        name: id,
      }))
    );

    await db.insert(subscription).values([
      {
        billedAmountCents: 0,
        id: `${PREFIX}-sub-free`,
        plan: "fan_free",
        referenceId: FREE_USER_ID,
        status: "active",
      },
      {
        billedAmountCents: 1499,
        id: `${PREFIX}-sub-premium`,
        plan: "soundkit_premium",
        premiumPriceVersionId: PREMIUM_VERSION_ID,
        referenceId: PREMIUM_USER_ID,
        status: "active",
      },
      {
        billedAmountCents: 0,
        id: `${PREFIX}-sub-grant`,
        plan: "soundkit_premium",
        premiumPriceVersionId: null,
        referenceId: GRANT_USER_ID,
        status: "active",
      },
      {
        billedAmountCents: 2299,
        id: `${PREFIX}-sub-legacy`,
        plan: "soundkit_premium_artist",
        premiumPriceVersionId: null,
        referenceId: LEGACY_USER_ID,
        status: "active",
      },
      {
        billedAmountCents: 1499,
        id: `${PREFIX}-sub-canceled`,
        plan: "soundkit_premium",
        premiumPriceVersionId: PREMIUM_VERSION_ID,
        referenceId: CANCELED_USER_ID,
        status: "canceled",
      },
    ]);

    await db.insert(liveExperiences).values({
      createdByUserId: CREATOR_ID,
      id: EXPERIENCE_ID,
      kind: "battle",
      meetingId: `${PREFIX}-meeting`,
      startsAt: new Date(Date.now() - 60_000),
      status: "live",
      title: "Live Premium Battle",
      visibility: "public",
    });
  });

  afterAll(async () => {
    await cleanup();
  });

  it("blocks anonymous and non-Premium viewers from a live battle", async () => {
    const anonymous = await appFor(null).request(
        `/v1/live/experiences/${EXPERIENCE_ID}`,
        undefined,
        LIVE_ENV
      ),
      free = await appFor(userFor(FREE_USER_ID)).request(
        `/v1/live/experiences/${EXPERIENCE_ID}`,
        undefined,
        LIVE_ENV
      ),
      canceled = await appFor(userFor(CANCELED_USER_ID)).request(
        `/v1/live/experiences/${EXPERIENCE_ID}`,
        undefined,
        LIVE_ENV
      );

    for (const response of [anonymous, free, canceled]) {
      expect(response.status).toBe(403);
      await expect(response.json()).resolves.toMatchObject({
        message: "A Premium subscription is required to watch live rooms.",
      });
    }
  });

  it("admits an active $14.99 single-plan Premium subscriber", async () => {
    const response = await appFor(userFor(PREMIUM_USER_ID)).request(
        `/v1/live/experiences/${EXPERIENCE_ID}`,
        undefined,
        LIVE_ENV
      ),
      body = (await response.json()) as { id: string; status: string };

    expect(response.status).toBe(200);
    expect(body).toMatchObject({
      id: EXPERIENCE_ID,
      status: "live",
    });
  });

  it("does not gate on plan code, price version, or billed amount", async () => {
    for (const id of [GRANT_USER_ID, LEGACY_USER_ID]) {
      const response = await appFor(userFor(id)).request(
        `/v1/live/experiences/${EXPERIENCE_ID}`,
        undefined,
        LIVE_ENV
      );
      expect(response.status).toBe(200);
    }
  });

  it("resolves Premium entitlements for the new $14.99 plan and denies free", async () => {
    const premium = await resolveEntitlements({
        session: {
          activeOrganizationId: null,
          id: `${PREMIUM_USER_ID}-session`,
          userId: PREMIUM_USER_ID,
        } as AppEnv["Variables"]["session"],
        user: userFor(PREMIUM_USER_ID),
      }),
      free = await resolveEntitlements({
        session: {
          activeOrganizationId: null,
          id: `${FREE_USER_ID}-session`,
          userId: FREE_USER_ID,
        } as AppEnv["Variables"]["session"],
        user: userFor(FREE_USER_ID),
      });

    expect(premium).toMatchObject({
      activePlanCode: "soundkit_premium",
      canViewLiveBattles: true,
      isPremium: true,
      status: "active",
    });
    expect(free).toMatchObject({
      activePlanCode: "fan_free",
      canViewLiveBattles: false,
      isPremium: false,
    });
  });
});
