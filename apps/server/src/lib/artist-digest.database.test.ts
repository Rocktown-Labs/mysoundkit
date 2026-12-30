/* oxlint-disable one-var, sort-vars, unicorn/max-nested-calls -- Transactional local database fixtures. */
import {
  battles,
  orderItems,
  orders,
  playbackSessions,
  tracks,
} from "@soundkit/db/schema/app";
import { user } from "@soundkit/db/schema/auth";
import { drizzle } from "drizzle-orm/node-postgres";
import { Client } from "pg";
import {
  afterAll,
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";

const mocks = vi.hoisted(() => ({
  enqueueForRecipient: vi.fn(),
  getUserRecipient: vi.fn(),
}));

vi.mock("@/lib/email-events", () => ({
  enqueueForRecipient: mocks.enqueueForRecipient,
  getUserRecipient: mocks.getUserRecipient,
}));

const url = process.env.SOUNDKIT_TEST_DATABASE_URL;
if (url) {
  process.env.DATABASE_URL = url;
}

describe.skipIf(!url || process.env.SOUNDKIT_DISABLE_DB_TESTS === "true")(
  "artist and fan digests",
  () => {
    const client = new Client({
        application_name: "soundkit/test",
        connectionString: url,
      }),
      db = drizzle({ client });
    let prefix: string;
    let artistA: string;
    let artistB: string;
    let artistC: string;
    let listenerA: string;
    let listenerB: string;
    let trackA: string;
    let trackA2: string;
    let trackB: string;
    let trackC: string;

    beforeAll(async () => {
      if (
        !url ||
        !["localhost", "127.0.0.1", "[::1]"].includes(new URL(url).hostname)
      ) {
        throw new Error("Digest database tests require a local database");
      }
      await client.connect();
      await client.query("SET TIME ZONE 'UTC'");
    });

    beforeEach(async () => {
      await client.query("BEGIN");
      prefix = crypto.randomUUID();
      artistA = `${prefix}-artist-a`;
      artistB = `${prefix}-artist-b`;
      artistC = `${prefix}-artist-c`;
      listenerA = `${prefix}-listener-a`;
      listenerB = `${prefix}-listener-b`;
      trackA = `${prefix}-track-a`;
      trackA2 = `${prefix}-track-a-2`;
      trackB = `${prefix}-track-b`;
      trackC = `${prefix}-track-c`;

      mocks.enqueueForRecipient.mockReset().mockResolvedValue({
        enqueued: true,
      });
      mocks.getUserRecipient
        .mockReset()
        .mockImplementation((userId: string) => ({
          email: `${userId}@example.test`,
          name: "Fixture user",
          userId,
        }));

      await db.insert(user).values([
        {
          email: `${artistA}@example.test`,
          id: artistA,
          name: "Artist A",
          role: "artist",
        },
        {
          email: `${artistB}@example.test`,
          id: artistB,
          name: "Artist B",
          role: "artist",
        },
        {
          email: `${artistC}@example.test`,
          id: artistC,
          name: "Artist C",
          role: "artist",
        },
        {
          email: `${listenerA}@example.test`,
          id: listenerA,
          name: "Listener A",
        },
        {
          email: `${listenerB}@example.test`,
          id: listenerB,
          name: "Listener B",
        },
      ]);

      await db.insert(tracks).values([
        {
          id: trackA,
          ownerUserId: artistA,
          slug: `${prefix}-a`,
          title: "Artist A Track",
        },
        {
          id: trackA2,
          ownerUserId: artistA,
          slug: `${prefix}-a2`,
          title: "Artist A Second Track",
        },
        {
          id: trackB,
          ownerUserId: artistB,
          slug: `${prefix}-b`,
          title: "Artist B Track",
        },
        {
          id: trackC,
          ownerUserId: artistC,
          slug: `${prefix}-c`,
          title: "Artist C Track",
        },
      ]);
    });

    afterEach(async () => {
      await client.query("ROLLBACK");
    });

    afterAll(async () => {
      await client.end();
    });

    const addSession = async ({
      id,
      playedSeconds = 40,
      riskStatus = "clear",
      startedAt,
      trackId,
      userId,
    }: {
      id: string;
      playedSeconds?: number;
      riskStatus?: "clear" | "held" | "rejected";
      startedAt: string;
      trackId: string;
      userId: string;
    }) => {
      await db.insert(playbackSessions).values({
        id: `${prefix}-${id}`,
        playedSeconds,
        riskStatus,
        sourceType: "playlist",
        startedAt: new Date(startedAt),
        status: "ended",
        trackId,
        userId,
      });
    };

    const addBattle = async ({
      challenger,
      endedAt,
      id,
      opponent,
      outcome,
      status,
    }: {
      challenger: string;
      endedAt: string;
      id: string;
      opponent: string;
      outcome?: "canceled" | "ducked" | "forfeited" | "quit";
      status: "archived" | "completed" | "live" | "scheduled";
    }) => {
      await db.insert(battles).values({
        challengerArtistUserId: challenger,
        endedAt: new Date(endedAt),
        format: "best_of_3",
        id: `${prefix}-${id}`,
        opponentArtistUserId: opponent,
        outcome,
        status,
        title: `Battle ${id}`,
      });
    };

    const addOrder = async ({
      buyer,
      createdAt,
      id,
      priceSnapshot,
      quantity = 1,
      status = "paid",
      trackId,
    }: {
      buyer: string;
      createdAt: string;
      id: string;
      priceSnapshot: string;
      quantity?: number;
      status?: "checkout_pending" | "paid" | "refunded";
      trackId: string;
    }) => {
      const orderId = `${prefix}-order-${id}`;
      await db.insert(orders).values({
        buyerUserId: buyer,
        createdAt: new Date(createdAt),
        id: orderId,
        status,
      });
      await db.insert(orderItems).values({
        id: `${prefix}-item-${id}`,
        orderId,
        priceSnapshot,
        productType: "track",
        quantity,
        titleSnapshot: "Fixture purchase",
        trackId,
      });
    };

    it("gathers only verified activity from the completed week and skips quiet artists", async () => {
      // Completed week: Mon 2026-08-17 00:00Z .. Mon 2026-08-24 00:00Z.
      await Promise.all([
        addSession({
          id: "a-in-1",
          startedAt: "2026-08-20T12:00:00Z",
          trackId: trackA,
          userId: listenerA,
        }),
        addSession({
          id: "a-in-2",
          playedSeconds: 30,
          startedAt: "2026-08-18T08:00:00Z",
          trackId: trackA2,
          userId: listenerB,
        }),
        addSession({
          id: "a-prev-week",
          startedAt: "2026-08-10T12:00:00Z",
          trackId: trackA,
          userId: listenerA,
        }),
        addSession({
          id: "a-next-week",
          startedAt: "2026-08-24T00:30:00Z",
          trackId: trackA,
          userId: listenerB,
        }),
        addSession({
          id: "a-too-short",
          playedSeconds: 10,
          startedAt: "2026-08-19T12:00:00Z",
          trackId: trackA,
          userId: listenerA,
        }),
        addSession({
          id: "a-risk",
          riskStatus: "rejected",
          startedAt: "2026-08-19T13:00:00Z",
          trackId: trackA,
          userId: listenerB,
        }),
        addBattle({
          challenger: artistA,
          endedAt: "2026-08-19T20:00:00Z",
          id: "battle-in",
          opponent: artistB,
          status: "completed",
        }),
        addBattle({
          challenger: artistA,
          endedAt: "2026-08-10T20:00:00Z",
          id: "battle-prev",
          opponent: artistB,
          status: "completed",
        }),
        addBattle({
          challenger: artistA,
          endedAt: "2026-08-20T20:00:00Z",
          id: "battle-canceled",
          opponent: artistB,
          outcome: "canceled",
          status: "archived",
        }),
        addBattle({
          challenger: artistA,
          endedAt: "2026-08-21T20:00:00Z",
          id: "battle-scheduled",
          opponent: artistB,
          status: "scheduled",
        }),
        addBattle({
          challenger: artistA,
          endedAt: "2026-08-24T01:00:00Z",
          id: "battle-next-week",
          opponent: artistB,
          status: "completed",
        }),
        addOrder({
          buyer: listenerA,
          createdAt: "2026-08-18T10:00:00Z",
          id: "sale-in",
          priceSnapshot: "5.00",
          quantity: 2,
          trackId: trackA,
        }),
        addOrder({
          buyer: listenerA,
          createdAt: "2026-08-19T10:00:00Z",
          id: "sale-pending",
          priceSnapshot: "7.00",
          status: "checkout_pending",
          trackId: trackA,
        }),
        addOrder({
          buyer: listenerA,
          createdAt: "2026-08-24T01:00:00Z",
          id: "sale-next",
          priceSnapshot: "9.00",
          trackId: trackA,
        }),
        addOrder({
          buyer: listenerA,
          createdAt: "2026-08-10T10:00:00Z",
          id: "sale-prev",
          priceSnapshot: "11.00",
          trackId: trackA,
        }),
      ]);

      const { runArtistDigest } = await import("./artist-digest");
      const result = await runArtistDigest({
        cadence: "weekly",
        db,
        now: new Date("2026-08-24T06:00:00Z"),
      });

      expect(result).toEqual({ emailsSent: 2, skipped: false });
      expect(mocks.enqueueForRecipient).toHaveBeenCalledTimes(2);
      expect(mocks.getUserRecipient).not.toHaveBeenCalledWith(artistC);

      const calls = mocks.enqueueForRecipient.mock.calls.map(
        ([options]) => options
      );
      const artistACall = calls.find(
        (options) => options.recipient.userId === artistA
      );
      const artistBCall = calls.find(
        (options) => options.recipient.userId === artistB
      );
      expect(artistACall).toMatchObject({
        body: "Last week: 2 plays from 2 listeners, 1 battle, and $10.00 in sales.",
        idempotencyKey: `artist-digest-weekly/${artistA}/2026-08-17`,
        subject: "Your week on SoundKit: 2 plays",
        template: "artist_weekly_digest",
      });
      expect(artistBCall).toMatchObject({
        body: "Last week: 0 plays from your listeners, 1 battle, and $0.00 in sales.",
        idempotencyKey: `artist-digest-weekly/${artistB}/2026-08-17`,
        subject: "Your week on SoundKit: 0 plays",
        template: "artist_weekly_digest",
      });
    });

    it("sends nothing for a quiet week after a previously active week", async () => {
      await Promise.all([
        addSession({
          id: "prior-play",
          startedAt: "2026-08-12T12:00:00Z",
          trackId: trackA,
          userId: listenerA,
        }),
        addBattle({
          challenger: artistA,
          endedAt: "2026-08-13T20:00:00Z",
          id: "prior-battle",
          opponent: artistB,
          status: "completed",
        }),
      ]);

      const { runArtistDigest } = await import("./artist-digest");
      const priorWeek = await runArtistDigest({
        cadence: "weekly",
        db,
        now: new Date("2026-08-17T06:00:00Z"),
      });
      expect(priorWeek).toEqual({ emailsSent: 2, skipped: false });
      expect(mocks.enqueueForRecipient).toHaveBeenCalledTimes(2);

      mocks.enqueueForRecipient.mockClear();
      const quietWeek = await runArtistDigest({
        cadence: "weekly",
        db,
        now: new Date("2026-08-24T06:00:00Z"),
      });
      expect(quietWeek).toEqual({ emailsSent: 0, skipped: false });
      expect(mocks.enqueueForRecipient).not.toHaveBeenCalled();
    });

    it("bounds fan listening and paid purchases to the completed week", async () => {
      await Promise.all([
        addSession({
          id: "fan-in-1",
          startedAt: "2026-08-19T12:00:00Z",
          trackId: trackA,
          userId: listenerA,
        }),
        addSession({
          id: "fan-in-2",
          playedSeconds: 45,
          startedAt: "2026-08-21T12:00:00Z",
          trackId: trackB,
          userId: listenerA,
        }),
        addSession({
          id: "fan-prev",
          startedAt: "2026-08-10T12:00:00Z",
          trackId: trackA,
          userId: listenerA,
        }),
        addSession({
          id: "fan-next",
          startedAt: "2026-08-24T01:00:00Z",
          trackId: trackA,
          userId: listenerA,
        }),
        addSession({
          id: "fan-short",
          playedSeconds: 5,
          startedAt: "2026-08-20T12:00:00Z",
          trackId: trackA,
          userId: listenerA,
        }),
        addSession({
          id: "fan-quiet",
          startedAt: "2026-08-10T12:00:00Z",
          trackId: trackA,
          userId: listenerB,
        }),
        addOrder({
          buyer: listenerA,
          createdAt: "2026-08-20T10:00:00Z",
          id: "fan-sale-in",
          priceSnapshot: "3.00",
          trackId: trackA,
        }),
        addOrder({
          buyer: listenerA,
          createdAt: "2026-08-20T11:00:00Z",
          id: "fan-sale-pending",
          priceSnapshot: "4.00",
          status: "checkout_pending",
          trackId: trackA,
        }),
        addOrder({
          buyer: listenerA,
          createdAt: "2026-08-24T02:00:00Z",
          id: "fan-sale-next",
          priceSnapshot: "5.00",
          trackId: trackA,
        }),
        addOrder({
          buyer: listenerA,
          createdAt: "2026-08-10T10:00:00Z",
          id: "fan-sale-prev",
          priceSnapshot: "6.00",
          trackId: trackA,
        }),
      ]);

      const { runFanDigest } = await import("./artist-digest");
      const result = await runFanDigest({
        cadence: "weekly",
        db,
        now: new Date("2026-08-24T06:00:00Z"),
      });

      expect(result).toEqual({ emailsSent: 1, skipped: false });
      expect(mocks.enqueueForRecipient).toHaveBeenCalledTimes(1);
      const [options] = mocks.enqueueForRecipient.mock.calls[0] ?? [];
      expect(options).toMatchObject({
        body: "You streamed 2 plays across 2 tracks this week and picked up $3.00 of music to keep forever. Your library is ready when you are.",
        idempotencyKey: `fan-digest-weekly/${listenerA}/2026-08-17`,
        previewText: "2 plays of 2 tracks this week.",
        subject: "Your weekly listening recap: 2 plays, 2 tracks",
        template: "fan_digest",
      });
      expect(mocks.getUserRecipient).not.toHaveBeenCalledWith(listenerB);
    });
  }
);
