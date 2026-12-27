/* eslint-disable one-var, sort-vars */
import { describe, expect, it } from "vitest";

import {
  MAX_VIDEO_UPLOAD_SIZE_BYTES,
  buildDirectVideoUploadBody,
  buildExternalVideoBody,
  formatVideoSizeMb,
  isValidVideoUrl,
  resolveDirectUploadOutcome,
  resolveVideoMimeType,
  resolveVideoRelease,
  validateVideoFile,
  validateVideoForm,
  videoFormatLabel,
} from "./video-upload-protocol";
import type { VideoFormInput } from "./video-upload-protocol";

const now = Date.parse("2026-12-26T12:00:00.000Z"),
  futureDate = new Date("2027-01-10T15:30:00.000Z"),
  pastDate = new Date("2026-12-20T15:30:00.000Z"),
  validFile = {
    mimeType: "video/mp4",
    name: "midnight-drive-official.mp4",
    size: 12 * 1024 * 1024,
  },
  baseForm: VideoFormInput = {
    genre: "R&B/Soul",
    releaseAt: null,
    sourceType: "upload",
    title: "Midnight Drive (Official Video)",
    videoFile: validFile,
    visibility: "public",
    youtubeUrl: "",
  };

describe("native video upload protocol", () => {
  it("resolves file types from the extension when the picker is generic", () => {
    expect(resolveVideoMimeType("clip.mov", "application/octet-stream")).toBe(
      "video/quicktime"
    );
    expect(resolveVideoMimeType("clip.webm", null)).toBe("video/webm");
    expect(resolveVideoMimeType("clip.mp4", "video/x-m4v")).toBe("video/mp4");
    expect(resolveVideoMimeType("clip.mp4", "video/avi")).toBe("video/avi");
  });

  it("formats the video label and size for the selected card", () => {
    expect(videoFormatLabel("video/mp4")).toBe("MP4");
    expect(videoFormatLabel("application/octet-stream", "clip.mov")).toBe(
      "MOV"
    );
    expect(videoFormatLabel("video/avi", "clip.avi")).toBe("Video");
    expect(formatVideoSizeMb(12 * 1024 * 1024)).toBe("12.0 MB");
    expect(formatVideoSizeMb(0)).toBe("0.0 MB");
  });

  it("accepts MP4, MOV, and WebM files up to 2GB and rejects the rest", () => {
    expect(validateVideoFile(validFile)).toBeNull();
    expect(
      validateVideoFile({
        mimeType: "application/octet-stream",
        name: "clip.mov",
        size: 1024,
      })
    ).toBeNull();
    expect(
      validateVideoFile({ mimeType: "video/webm", name: "clip.webm", size: 1 })
    ).toBeNull();
    expect(
      validateVideoFile({
        mimeType: "video/mp4",
        name: "clip.mp4",
        size: MAX_VIDEO_UPLOAD_SIZE_BYTES,
      })
    ).toBeNull();
    expect(
      validateVideoFile({
        mimeType: "video/mp4",
        name: "clip.mp4",
        size: MAX_VIDEO_UPLOAD_SIZE_BYTES + 1,
      })
    ).toBe("File is larger than 2GB. Please compress it and try again.");
    expect(
      validateVideoFile({ mimeType: "video/avi", name: "clip.avi", size: 1024 })
    ).toBe("Unsupported file type. Please upload an MP4, MOV, or WebM file.");
    expect(
      validateVideoFile({ mimeType: "video/mp4", name: "clip.mp4", size: 0 })
    ).toBe("That video file looks empty. Pick a different file.");
  });

  it("validates YouTube links as http or https URLs", () => {
    expect(isValidVideoUrl("https://www.youtube.com/watch?v=abc123")).toBe(
      true
    );
    expect(isValidVideoUrl(" http://youtu.be/abc123 ")).toBe(true);
    expect(isValidVideoUrl("youtube.com/watch?v=abc123")).toBe(false);
    expect(isValidVideoUrl("ftp://youtube.com/watch?v=abc123")).toBe(false);
    expect(isValidVideoUrl("")).toBe(false);
  });

  it("validates each wizard step in order", () => {
    expect(validateVideoForm(baseForm, now)).toBeNull();

    expect(validateVideoForm({ ...baseForm, title: " a " }, now)).toEqual({
      message: "Add a video title with at least 2 characters.",
      stepId: "identity",
    });
    expect(validateVideoForm({ ...baseForm, genre: "" }, now)).toEqual({
      message: "Choose a genre to continue.",
      stepId: "identity",
    });
    expect(validateVideoForm({ ...baseForm, videoFile: null }, now)).toEqual({
      message: "Choose a video file to upload.",
      stepId: "source",
    });
    expect(
      validateVideoForm(
        {
          ...baseForm,
          sourceType: "youtube",
          videoFile: null,
          youtubeUrl: "not a link",
        },
        now
      )
    ).toEqual({
      message: "Enter a valid YouTube link.",
      stepId: "source",
    });
    expect(
      validateVideoForm(
        {
          ...baseForm,
          sourceType: "youtube",
          videoFile: null,
          youtubeUrl: "https://youtu.be/abc123",
        },
        now
      )
    ).toBeNull();
    expect(
      validateVideoForm({ ...baseForm, releaseAt: pastDate }, now)
    ).toEqual({
      message: "Choose a release date and time in the future.",
      stepId: "settings",
    });
    expect(
      validateVideoForm(
        { ...baseForm, releaseAt: pastDate, visibility: "private" },
        now
      )
    ).toBeNull();
  });

  it("keeps private videos unsigned and ignores their release date", () => {
    expect(
      resolveVideoRelease({ releaseAt: null, visibility: "public" })
    ).toEqual({ isPublic: true });
    expect(
      resolveVideoRelease({ releaseAt: futureDate, visibility: "public" })
    ).toEqual({
      isPublic: false,
      releaseAt: "2027-01-10T15:30:00.000Z",
    });
    expect(
      resolveVideoRelease({ releaseAt: futureDate, visibility: "private" })
    ).toEqual({ isPublic: false });
  });

  it("builds direct upload bodies like the web wizard", () => {
    expect(
      buildDirectVideoUploadBody({
        description: "  Directed by Maya Rivers  ",
        genre: " R&B/Soul ",
        releaseAt: futureDate,
        sourceProjectId: " project-1 ",
        sourceTrackId: "track-1",
        title: " Midnight Drive (Official Video) ",
        visibility: "public",
      })
    ).toEqual({
      description: "Directed by Maya Rivers",
      genre: "R&B/Soul",
      isPublic: false,
      playbackPolicy: "public",
      releaseAt: "2027-01-10T15:30:00.000Z",
      sourceProjectId: "project-1",
      sourceTrackId: "track-1",
      title: "Midnight Drive (Official Video)",
      videoKind: "music_video",
    });

    expect(
      buildDirectVideoUploadBody({
        description: "   ",
        genre: "Pop",
        releaseAt: null,
        sourceProjectId: "",
        sourceTrackId: "",
        title: "Live Session",
        visibility: "public",
      })
    ).toEqual({
      genre: "Pop",
      isPublic: true,
      playbackPolicy: "public",
      title: "Live Session",
      videoKind: "music_video",
    });
  });

  it("builds external video bodies with the linked YouTube URL", () => {
    expect(
      buildExternalVideoBody({
        description: "",
        genre: "Jazz",
        releaseAt: null,
        sourceProjectId: null,
        sourceTrackId: null,
        title: "Late Night Session",
        visibility: "private",
        youtubeUrl: " https://youtu.be/abc123 ",
      })
    ).toEqual({
      externalPlaybackUrl: "https://youtu.be/abc123",
      genre: "Jazz",
      isPublic: false,
      playbackPolicy: "public",
      sourceProvider: "external",
      title: "Late Night Session",
      videoKind: "music_video",
    });
  });

  it("handles ready, uploading, and broken direct upload handshakes", () => {
    expect(
      resolveDirectUploadOutcome({
        status: "ready",
        uploadId: "video-1",
        uploadUrl: "",
        videoId: "video-1",
      })
    ).toEqual({ kind: "ready" });
    expect(
      resolveDirectUploadOutcome({
        status: "uploading",
        uploadId: "upload-1",
        uploadUrl: "https://upload.test/direct",
        videoId: "video-1",
      })
    ).toEqual({ kind: "upload", uploadUrl: "https://upload.test/direct" });
    expect(
      resolveDirectUploadOutcome({
        status: "uploading",
        uploadId: "upload-1",
        uploadUrl: "   ",
        videoId: "video-1",
      })
    ).toEqual({
      kind: "error",
      message: "We couldn't start your video upload. Please try again.",
    });
  });
});
