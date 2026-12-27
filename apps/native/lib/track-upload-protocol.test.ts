/* eslint-disable one-var, sort-vars */
import { describe, expect, it } from "vitest";

import {
  buildCompleteMultipartXml,
  buildCreateTrackBody,
  buildFinalizeUploadBody,
  ensureCreatorPerformerCredit,
  getUploadErrorMessage,
  getUploadPartRange,
  normalizeEtag,
  parseSignedUploadResponse,
  resolveCreationGenre,
  resolveGenreOption,
  resolveTrackReleasePlan,
} from "./track-upload-protocol";

const file = {
  name: "midnight-drive-master.wav",
  size: 3_528_078,
  type: "audio/wav",
  uri: "file:///tmp/midnight-drive-master.wav",
};

describe("native track upload protocol", () => {
  it("parses a single presigned upload response", () => {
    const target = parseSignedUploadResponse(
      {
        files: [
          {
            file: {
              name: file.name,
              objectInfo: { key: "tracks/user/track/source/key.wav" },
              size: file.size,
              type: file.type,
            },
            signedUrl: "https://storage.test/put/key",
          },
        ],
      },
      file
    );

    expect(target).toMatchObject({
      key: "tracks/user/track/source/key.wav",
      kind: "single",
      signedUrl: "https://storage.test/put/key",
    });
  });

  it("parses and sorts a multipart upload response", () => {
    const target = parseSignedUploadResponse(
      {
        multipart: {
          files: [
            {
              abortSignedUrl: "https://storage.test/abort",
              completeSignedUrl: "https://storage.test/complete",
              file: {
                name: file.name,
                objectInfo: { key: "tracks/user/track/source/key.wav" },
                size: file.size,
                type: file.type,
              },
              parts: [
                {
                  partNumber: 2,
                  signedUrl: "https://storage.test/part/2",
                  size: 100,
                },
                {
                  partNumber: 1,
                  signedUrl: "https://storage.test/part/1",
                  size: 200,
                },
              ],
              uploadId: "upload-1",
            },
          ],
          partSize: 200,
        },
      },
      file
    );

    expect(target.kind).toBe("multipart");
    expect(target.partSize).toBe(200);
    expect(target.completeSignedUrl).toBe("https://storage.test/complete");
    expect(target.parts?.map((part) => part.partNumber)).toEqual([1, 2]);
  });

  it("throws when the server returns no upload targets", () => {
    expect(() => parseSignedUploadResponse({ files: [] }, file)).toThrow(
      /No pre-signed URLs/u
    );
  });

  it("extracts API error messages from error envelopes", () => {
    expect(
      getUploadErrorMessage(403, {
        error: {
          message: "Track upload authorization failed.",
          type: "forbidden",
        },
      })
    ).toBe("Track upload authorization failed.");
    expect(getUploadErrorMessage(500, null, "Upload could not start.")).toBe(
      "Upload could not start. (HTTP 500)"
    );
  });

  it("computes multipart byte ranges", () => {
    expect(
      getUploadPartRange({
        fileSize: 250,
        part: { partNumber: 2, size: 100 },
        partSize: 200,
      })
    ).toEqual({ end: 250, start: 200 });
    // Better Upload omits per-part sizes, so the multipart partSize applies.
    expect(
      getUploadPartRange({
        fileSize: 500,
        part: { partNumber: 2 },
        partSize: 200,
      })
    ).toEqual({ end: 400, start: 200 });
  });

  it("builds and normalizes the multipart completion XML", () => {
    expect(normalizeEtag('"abc123"')).toBe("abc123");
    expect(
      buildCompleteMultipartXml([
        { etag: '"part-2"', number: 2 },
        { etag: '"part-1"', number: 1 },
      ])
    ).toBe(
      "<CompleteMultipartUpload><Part><ETag>part-1</ETag><PartNumber>1</PartNumber></Part><Part><ETag>part-2</ETag><PartNumber>2</PartNumber></Part></CompleteMultipartUpload>"
    );
  });

  it("creates a private draft track payload matching web fields", () => {
    expect(
      buildCreateTrackBody({
        genre: "Hip-Hop/Rap",
        isForSale: false,
        title: "Midnight Drive",
      })
    ).toMatchObject({
      catalogItemType: "single",
      genre: "Hip-Hop/Rap",
      isForSale: false,
      isPublic: false,
      listeningAccess: "public",
      productionStatus: "demo",
      releaseStrategy: "private",
      title: "Midnight Drive",
    });
    expect(
      buildCreateTrackBody({
        genre: "Pop",
        isForSale: true,
        samplesCleared: true,
        title: "Paid",
      })
    ).toMatchObject({
      isForSale: true,
      price: 1.29,
      priceCents: 129,
      samplesCleared: true,
    });
  });

  it("never marks an uncleared-sample track for sale", () => {
    const body = buildCreateTrackBody({
      genre: "Pop",
      isForSale: true,
      samplesCleared: false,
      title: "Uncleared",
    });

    expect(body).toMatchObject({
      isForSale: false,
      samplesCleared: false,
    });
    expect(body).not.toHaveProperty("price");
    expect(body).not.toHaveProperty("priceCents");
  });

  it("auto-credits the creator as Performer without duplicates", () => {
    const creator = {
      email: "may@example.com",
      id: "user-creator",
      name: "Maya Rivers",
    };
    const seeded = ensureCreatorPerformerCredit([], creator);

    expect(seeded).toEqual([
      {
        alsoCreditAsWriter: true,
        displayName: "Maya Rivers",
        inviteEmail: "may@example.com",
        role: "performer",
        userId: "user-creator",
      },
    ]);

    const withWriterOff = seeded.map((credit) => ({
      ...credit,
      alsoCreditAsWriter: false,
    }));
    const deduped = ensureCreatorPerformerCredit(withWriterOff, creator);

    expect(deduped).toHaveLength(1);
    expect(deduped[0]).toMatchObject({ alsoCreditAsWriter: false });
    expect(ensureCreatorPerformerCredit([], null)).toEqual([]);
  });

  it("passes credits, description, downloads, and sales fields into the track payload", () => {
    const body = buildCreateTrackBody({
      collaborators: [
        {
          alsoCreditAsWriter: true,
          displayName: "Nia Rivers",
          inviteEmail: "nia@example.com",
          role: "performer",
          splitBps: 5000,
          userId: "user-1",
        },
        {
          displayName: "Studio Friend",
          role: "producer",
        },
        {
          alsoCreditAsWriter: true,
          displayName: "Ari Guest",
          role: "featured_artist",
          userId: "user-2",
        },
      ],
      description: "  Late night drive record.  ",
      downloadsAllowed: true,
      downloadsRequireFirstPlay: true,
      downloadsRequirePurchase: true,
      exclusiveUntil: new Date("2027-03-01T00:00:00.000Z"),
      genre: "R&B/Soul",
      isForSale: true,
      isrc: " USRC17607839 ",
      listeningAccess: "premium_or_purchased",
      samplesCleared: true,
      streamingLinks: {
        appleMusic: " https://music.apple.com/us/album/1 ",
        spotify: "",
        youtube: "https://youtube.com/watch?v=abc",
      },
      title: "Midnight Drive",
    });

    expect(body).toMatchObject({
      collaborators: [
        {
          alsoCreditAsWriter: true,
          inviteEmail: "nia@example.com",
          name: "Nia Rivers",
          role: "performer",
          splitBps: 5000,
          userId: "user-1",
        },
        { name: "Studio Friend", role: "producer" },
        {
          alsoCreditAsWriter: true,
          name: "Ari Guest",
          role: "featured_artist",
          userId: "user-2",
        },
      ],
      description: "Late night drive record.",
      downloadsAllowed: true,
      downloadsRequireFirstPlay: false,
      downloadsRequirePurchase: true,
      exclusiveUntil: "2027-03-01T00:00:00.000Z",
      isForSale: true,
      isrc: "USRC17607839",
      listeningAccess: "premium_or_purchased",
      price: 1.29,
      priceCents: 129,
      samplesCleared: true,
      streamingLinks: {
        appleMusic: "https://music.apple.com/us/album/1",
        youtube: "https://youtube.com/watch?v=abc",
      },
    });
    expect(body.collaborators[1]).not.toHaveProperty("splitBps");
  });

  it("enforces download toggle coupling and omits empty optional fields", () => {
    const body = buildCreateTrackBody({
      description: "   ",
      downloadsAllowed: false,
      downloadsRequireFirstPlay: true,
      downloadsRequirePurchase: true,
      exclusiveUntil: "",
      genre: "Pop",
      isForSale: false,
      isrc: " ",
      listeningAccess: "public",
      streamingLinks: { appleMusic: "", spotify: " ", youtube: "" },
      title: "Quiet",
    });

    expect(body).toMatchObject({
      collaborators: [],
      downloadsAllowed: false,
      downloadsRequireFirstPlay: false,
      downloadsRequirePurchase: false,
      isForSale: false,
      listeningAccess: "public",
      streamingLinks: {},
    });
    expect(body).not.toHaveProperty("description");
    expect(body).not.toHaveProperty("isrc");
    expect(body).not.toHaveProperty("exclusiveUntil");
    expect(body).not.toHaveProperty("price");
    expect(body).not.toHaveProperty("priceCents");
  });

  it("maps release plans the same way as the web form", () => {
    const scheduledAt = new Date("2027-01-08T12:00:00.000Z");

    expect(
      resolveTrackReleasePlan({
        isPublicRelease: false,
        releaseAt: scheduledAt,
      })
    ).toEqual({
      isPublic: false,
      productionStatus: "demo",
      releaseStrategy: "private",
    });
    expect(
      resolveTrackReleasePlan({ isPublicRelease: true, releaseAt: null })
    ).toEqual({
      isPublic: true,
      productionStatus: "complete",
      releaseAt: undefined,
      releaseStrategy: "publish_when_ready",
    });
    expect(
      resolveTrackReleasePlan({ isPublicRelease: true, releaseAt: scheduledAt })
    ).toEqual({
      isPublic: true,
      productionStatus: "complete",
      releaseAt: "2027-01-08T12:00:00.000Z",
      releaseStrategy: "scheduled",
    });
  });

  it("builds the finalize-upload payload with cover, master, and settlement", () => {
    const body = buildFinalizeUploadBody({
      cover: {
        fileName: "cover.jpg",
        mimeType: "image/jpeg",
        objectKey: "uploads/user/cover.jpg",
        sizeBytes: 41_156,
      },
      master: {
        durationMs: 185_000,
        fileName: "midnight-drive-master.wav",
        mimeType: "audio/wav",
        objectKey: "tracks/user/track/source/master.wav",
        sizeBytes: 3_528_078,
      },
      mediaBaseUrl: "https://media.mysoundkit.test",
      settlement: {
        enrichLyrics: true,
        release: resolveTrackReleasePlan({
          isPublicRelease: true,
          releaseAt: null,
        }),
        requireCoverArt: true,
      },
    });

    expect(body.assets).toHaveLength(2);
    expect(body.assets[0]).toMatchObject({
      assetKind: "cover_art",
      metadata: {
        originalFileName: "cover.jpg",
        url: "https://media.mysoundkit.test/uploads/user/cover.jpg",
      },
      status: "ready",
      storageProvider: "r2",
    });
    expect(body.assets[1]).toMatchObject({
      assetKind: "master",
      durationMs: 185_000,
      metadata: { originalFileName: "midnight-drive-master.wav" },
      sizeBytes: 3_528_078,
      status: "uploaded",
    });
    expect(body.settlement).toEqual({
      enrichLyrics: true,
      isPublic: true,
      productionStatus: "complete",
      releaseStrategy: "publish_when_ready",
      requireCoverArt: true,
    });
  });
});

describe("native genre reconciliation", () => {
  const serverOptions = ["Electronic", "Hip-Hop", "Pop", "Rock"];

  it("matches the slash-prefixed server option for the default genre", () => {
    expect(resolveGenreOption("Hip-Hop/Rap", serverOptions)).toBe("Hip-Hop");
  });

  it("keeps an exact selection regardless of case", () => {
    expect(resolveGenreOption("pop", serverOptions)).toBe("Pop");
    expect(resolveGenreOption("Rock", serverOptions)).toBe("Rock");
  });

  it("falls back to the first available option when nothing matches", () => {
    expect(resolveGenreOption("Polka", serverOptions)).toBe("Electronic");
    expect(resolveGenreOption("", serverOptions)).toBe("Electronic");
  });

  it("uses the built-in genre list when the server list is empty", () => {
    expect(resolveGenreOption("Hip-Hop/Rap", [])).toBe("Hip-Hop/Rap");
  });
});

describe("creation genre default from the artist profile", () => {
  const serverOptions = ["Electronic", "Hip-Hop", "Pop", "Rock"];

  it("preselects the artist's own genre when the form has no explicit pick", () => {
    expect(resolveCreationGenre(null, "Hip-Hop", serverOptions)).toBe(
      "Hip-Hop"
    );
    expect(resolveCreationGenre("  ", "Rock", serverOptions)).toBe("Rock");
  });

  it("lets an explicit dropdown pick override the artist's genre", () => {
    expect(resolveCreationGenre("Pop", "Hip-Hop", serverOptions)).toBe("Pop");
    expect(resolveCreationGenre("Electronic", "Hip-Hop", serverOptions)).toBe(
      "Electronic"
    );
  });

  it("falls back to the built-in default when the artist has no genre", () => {
    expect(resolveCreationGenre(null, null, serverOptions)).toBe("Hip-Hop");
    expect(resolveCreationGenre(null, "", [])).toBe("Hip-Hop/Rap");
  });

  it("ignores an artist genre that is not in the loaded list", () => {
    expect(resolveCreationGenre(null, "Polka", serverOptions)).toBe(
      "Electronic"
    );
  });
});
