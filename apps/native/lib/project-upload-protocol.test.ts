/* eslint-disable one-var, sort-vars */
import { describe, expect, it } from "vitest";

import {
  PHYSICAL_CD_RULES,
  PHYSICAL_VINYL_RULES,
  buildCreateProjectBody,
  buildPhysicalReleases,
  buildProjectTrackReleasePlan,
  buildSettleProjectBody,
  calculatePhysicalArtistEarningsCents,
  clampPhysicalPriceCents,
  projectTypeLabel,
  resolveProjectReleaseState,
} from "./project-upload-protocol";

const scheduledAt = new Date("2027-02-14T00:00:00.000Z");

describe("native project upload protocol", () => {
  it("maps project type labels to API values", () => {
    expect(projectTypeLabel("album")).toBe("Album");
    expect(projectTypeLabel("ep")).toBe("EP");
    expect(projectTypeLabel("mixtape")).toBe("Mixtape");
  });

  it("resolves listed, scheduled, and unlisted release states like web", () => {
    expect(
      resolveProjectReleaseState({
        releaseDate: null,
        releaseMode: "now",
        visibility: "unlisted",
      })
    ).toEqual({ isListed: false, status: "draft" });
    expect(
      resolveProjectReleaseState({
        releaseDate: scheduledAt,
        releaseMode: "now",
        visibility: "listed",
      })
    ).toEqual({ isListed: true, status: "released" });
    expect(
      resolveProjectReleaseState({
        releaseDate: scheduledAt,
        releaseMode: "scheduled",
        visibility: "listed",
      })
    ).toEqual({
      isListed: true,
      releaseDate: "2027-02-14T00:00:00.000Z",
      status: "scheduled",
    });
  });

  it("calculates physical edition earnings and clamps retail prices", () => {
    expect(
      calculatePhysicalArtistEarningsCents({
        format: "cd",
        retailCents: PHYSICAL_CD_RULES.defaultCents,
      })
    ).toBe(1500 - (175 + Math.round(1500 * 0.12)));
    expect(
      calculatePhysicalArtistEarningsCents({
        format: "vinyl_12",
        retailCents: PHYSICAL_VINYL_RULES.defaultCents,
      })
    ).toBe(5500 - (3600 + Math.round(5500 * 0.12)));
    expect(clampPhysicalPriceCents({ cents: 500, format: "cd" })).toBe(1000);
    expect(clampPhysicalPriceCents({ cents: 9000, format: "vinyl_12" })).toBe(
      6500
    );
    expect(
      buildPhysicalReleases({
        cdEnabled: true,
        cdPriceCents: 1800,
        vinylEnabled: true,
        vinylPriceCents: 5600,
      })
    ).toEqual([
      {
        includesDigitalDownload: true,
        mediaFormat: "cd",
        retailPriceCents: 1800,
        status: "published",
      },
      {
        includesDigitalDownload: true,
        mediaFormat: "vinyl_12",
        retailPriceCents: 5600,
        status: "published",
      },
    ]);
  });

  it("builds the create-project payload with credits, tracks, and physical editions", () => {
    const release = resolveProjectReleaseState({
      releaseDate: null,
      releaseMode: "now",
      visibility: "listed",
    });
    const body = buildCreateProjectBody({
      collaborators: [
        {
          displayName: "Nia Rivers",
          role: "songwriter",
          splitBps: 5000,
          userId: "user-1",
        },
      ],
      coverObjectKey: "uploads/user-1/project-cover.jpg",
      description: "A six-song story.",
      exclusiveUntil: new Date("2027-03-01T00:00:00.000Z"),
      genre: "R&B/Soul",
      isForSale: true,
      listeningAccess: "premium_or_purchased",
      newTracks: [
        {
          durationMs: 185_000,
          genre: "R&B/Soul",
          isrc: " USRC17607839 ",
          samplesCleared: true,
          title: " First Light ",
        },
        {
          durationMs: null,
          genre: "Pop",
          samplesCleared: false,
          title: "Second Wind",
        },
      ],
      physicalReleases: buildPhysicalReleases({
        cdEnabled: true,
        cdPriceCents: 1500,
        vinylEnabled: false,
        vinylPriceCents: 5500,
      }),
      priceCents: 999,
      projectType: "album",
      release,
      title: " Night Drive ",
      trackIds: ["track-1", "track-1", "track-2"],
    });

    expect(body).toMatchObject({
      assetIds: ["uploads/user-1/project-cover.jpg"],
      collaboratorNames: ["Nia Rivers"],
      collaborators: [
        {
          name: "Nia Rivers",
          role: "songwriter",
          splitBps: 5000,
          userId: "user-1",
        },
      ],
      description: "A six-song story.",
      exclusiveUntil: "2027-03-01T00:00:00.000Z",
      genre: "R&B/Soul",
      isForSale: true,
      isPublic: false,
      listeningAccess: "premium_or_purchased",
      newTracks: [
        {
          downloadsAllowed: true,
          downloadsRequireFirstPlay: true,
          downloadsRequirePurchase: false,
          durationMs: 185_000,
          genre: "R&B/Soul",
          isrc: "USRC17607839",
          samplesCleared: true,
          streamingLinks: {},
          title: "First Light",
        },
        {
          genre: "Pop",
          samplesCleared: false,
          streamingLinks: {},
          title: "Second Wind",
        },
      ],
      physicalReleases: [
        {
          includesDigitalDownload: true,
          mediaFormat: "cd",
          retailPriceCents: 1500,
          status: "published",
        },
      ],
      priceCents: 999,
      projectType: "album",
      status: "released",
      streamingLinks: {},
      title: "Night Drive",
      trackIds: ["track-1", "track-2"],
    });
    expect(body).not.toHaveProperty("releaseDate");
  });

  it("keeps unlisted projects private and omits sales fields when not for sale", () => {
    const release = resolveProjectReleaseState({
      releaseDate: scheduledAt,
      releaseMode: "scheduled",
      visibility: "unlisted",
    });
    const body = buildCreateProjectBody({
      isForSale: false,
      newTracks: [{ genre: "Jazz", title: "Blue Hour" }],
      physicalReleases: buildPhysicalReleases({
        cdEnabled: true,
        cdPriceCents: 1500,
        vinylEnabled: true,
        vinylPriceCents: 5500,
      }),
      projectType: "ep",
      release,
      title: "Blue Hour",
      trackIds: [],
    });

    expect(body).toMatchObject({
      assetIds: [],
      collaboratorNames: [],
      collaborators: [],
      isForSale: false,
      isPublic: false,
      listeningAccess: "public",
      physicalReleases: [],
      projectType: "ep",
      status: "draft",
      streamingLinks: {},
    });
    expect(body).not.toHaveProperty("priceCents");
    expect(body).not.toHaveProperty("releaseDate");
    expect(body).not.toHaveProperty("description");
    expect(body).not.toHaveProperty("genre");
    expect(body).not.toHaveProperty("exclusiveUntil");
  });

  it("builds the settle PATCH body with and without the release request", () => {
    const release = resolveProjectReleaseState({
      releaseDate: scheduledAt,
      releaseMode: "scheduled",
      visibility: "listed",
    });

    expect(
      buildSettleProjectBody({
        coverObjectKey: "uploads/user-1/cover.png",
        description: "Notes",
        genre: "Pop",
        projectType: "mixtape",
        release,
        title: "Night Drive",
      })
    ).toEqual({
      assetIds: ["uploads/user-1/cover.png"],
      description: "Notes",
      genre: "Pop",
      isPublic: true,
      projectType: "mixtape",
      releaseDate: "2027-02-14T00:00:00.000Z",
      status: "scheduled",
      streamingLinks: {},
      title: "Night Drive",
    });

    expect(
      buildSettleProjectBody({
        coverObjectKey: "uploads/user-1/cover.png",
        genre: "Pop",
        includeReleaseRequest: false,
        projectType: "mixtape",
        release,
        title: "Night Drive",
      })
    ).toEqual({
      assetIds: ["uploads/user-1/cover.png"],
      genre: "Pop",
      projectType: "mixtape",
      streamingLinks: {},
      title: "Night Drive",
    });
  });

  it("maps project release state to per-track settlement plans", () => {
    expect(
      buildProjectTrackReleasePlan(
        resolveProjectReleaseState({
          releaseDate: null,
          releaseMode: "now",
          visibility: "unlisted",
        })
      )
    ).toEqual({
      isPublic: false,
      productionStatus: "complete",
      releaseStrategy: "private",
    });
    expect(
      buildProjectTrackReleasePlan(
        resolveProjectReleaseState({
          releaseDate: null,
          releaseMode: "now",
          visibility: "listed",
        })
      )
    ).toEqual({
      isPublic: true,
      productionStatus: "complete",
      releaseStrategy: "publish_when_ready",
    });
    expect(
      buildProjectTrackReleasePlan(
        resolveProjectReleaseState({
          releaseDate: scheduledAt,
          releaseMode: "scheduled",
          visibility: "listed",
        })
      )
    ).toEqual({
      isPublic: true,
      productionStatus: "complete",
      releaseAt: "2027-02-14T00:00:00.000Z",
      releaseStrategy: "scheduled",
    });
  });
});
