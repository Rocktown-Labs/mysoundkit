/* eslint-disable one-var, sort-vars */
import { describe, expect, it } from "vitest";

import {
  buildOpenVerseCoverAssetBody,
  buildOpenVerseListingBody,
  buildOpenVerseMasterAssetBody,
  buildOpenVerseTrackBody,
  defaultSlotEndSeconds,
  openVerseListingTitle,
  parseOptionalBpm,
  resolveOpenVerseGenres,
  validateOpenVerseAudio,
  validateOpenVerseDetails,
  validateOpenVersePublish,
} from "./open-verse-protocol";
import type { OpenVerseFormInput } from "./open-verse-protocol";

const master = {
    mimeType: "audio/wav",
    name: "open-verse-beat.wav",
    size: 4_200_000,
  },
  baseForm: OpenVerseFormInput = {
    accessMode: "open",
    bpm: "92",
    credits: [
      { displayName: "Maya Rivers", role: "songwriter", userId: "user_1" },
    ],
    description: "  Leave a verse on this beat.  ",
    durationMs: 140_000,
    genre: "Hip-Hop/Rap",
    master,
    musicalKey: "Cm",
    rightsAccepted: true,
    slotEndSeconds: 30,
    slotStartSeconds: 0,
    title: "  Midnight Drive  ",
  };

describe("native open verse protocol", () => {
  it("derives the listing title and default slot end", () => {
    expect(openVerseListingTitle("  Midnight Drive ")).toBe(
      "Midnight Drive - Open Verse"
    );
    expect(openVerseListingTitle("")).toBe("Your Song - Open Verse");
    expect(defaultSlotEndSeconds(null)).toBe(30);
    expect(defaultSlotEndSeconds(12_400)).toBe(12);
    expect(defaultSlotEndSeconds(90_000)).toBe(30);
    expect(defaultSlotEndSeconds(2400)).toBe(2);
  });

  it("validates details, audio, and publish rights", () => {
    expect(validateOpenVerseDetails(baseForm)).toBeNull();
    expect(validateOpenVerseDetails({ ...baseForm, title: "  " })?.stepId).toBe(
      "details"
    );
    expect(validateOpenVerseDetails({ ...baseForm, bpm: "999" })?.stepId).toBe(
      "details"
    );
    expect(validateOpenVerseAudio({ ...baseForm, master: null })?.stepId).toBe(
      "audio"
    );
    expect(
      validateOpenVerseAudio({
        ...baseForm,
        slotEndSeconds: 0,
        slotStartSeconds: 0,
      })?.message
    ).toContain("end after it starts");
    expect(
      validateOpenVerseAudio({
        ...baseForm,
        durationMs: 10_000,
        slotEndSeconds: 30,
      })?.message
    ).toContain("within the song");
    expect(
      validateOpenVersePublish({ ...baseForm, rightsAccepted: false })?.stepId
    ).toBe("publish");
    expect(validateOpenVersePublish(baseForm)).toBeNull();
  });

  it("builds the underlying track body with optional fields", () => {
    const body = buildOpenVerseTrackBody(baseForm);

    expect(body).toMatchObject({
      bpm: 92,
      catalogItemType: "single",
      collaborators: [
        { name: "Maya Rivers", role: "songwriter", userId: "user_1" },
      ],
      description: "Leave a verse on this beat.",
      downloadsRequireFirstPlay: false,
      genre: "Hip-Hop/Rap",
      isForSale: false,
      isOpenVerse: false,
      isPublic: false,
      listeningAccess: "public",
      musicalKey: "Cm",
      productionStatus: "demo",
      releaseStrategy: "private",
      title: "Midnight Drive",
    });
    expect(
      buildOpenVerseTrackBody({ ...baseForm, bpm: "", musicalKey: "" })
    ).not.toHaveProperty("bpm");
    expect(parseOptionalBpm("abc")).toBeUndefined();
  });

  it("builds master and cover asset payloads", () => {
    expect(
      buildOpenVerseMasterAssetBody({
        durationMs: 140_000,
        file: master,
        objectKey: "uploads/user_1/track-source/master.wav",
      })
    ).toEqual({
      assetKind: "master",
      durationMs: 140_000,
      metadata: {
        durationMs: 140_000,
        originalFileName: "open-verse-beat.wav",
      },
      mimeType: "audio/wav",
      objectKey: "uploads/user_1/track-source/master.wav",
      sizeBytes: 4_200_000,
      status: "uploaded",
      storageProvider: "r2",
    });
    expect(
      buildOpenVerseMasterAssetBody({
        durationMs: null,
        file: master,
        objectKey: "key",
      })
    ).not.toHaveProperty("durationMs");
    expect(
      buildOpenVerseCoverAssetBody({
        file: {
          mimeType: "image/png",
          name: "cover.png",
          size: 1200,
        },
        objectKey: "uploads/user_1/media/cover.png",
        url: "https://media.example.com/uploads/user_1/media/cover.png",
      })
    ).toMatchObject({
      assetKind: "cover_art",
      mimeType: "image/png",
      sizeBytes: 1200,
      status: "ready",
    });
  });

  it("builds the listing payload with millisecond slot bounds", () => {
    expect(
      buildOpenVerseListingBody(
        { ...baseForm, slotEndSeconds: 22.5, slotStartSeconds: 4 },
        "track_1"
      )
    ).toEqual({
      accessMode: "open",
      description: "Leave a verse on this beat.",
      maxSubmissions: 50,
      slotEndsAtMs: 22_500,
      slotStartsAtMs: 4000,
      title: "Midnight Drive - Open Verse",
      trackId: "track_1",
    });
  });

  it("falls back to bundled genres when the genre query is empty", () => {
    expect(resolveOpenVerseGenres()).toContain("Hip-Hop/Rap");
    expect(resolveOpenVerseGenres([{ name: "Afrobeats" }])).toEqual([
      "Afrobeats",
    ]);
  });
});
