/* oxlint-disable one-var, sort-vars, complexity, react/purity, react/set-state-in-effect, react-hooks/exhaustive-deps, no-void, no-nested-ternary */
/* eslint-disable one-var, sort-vars, complexity, react/purity, react/set-state-in-effect, react-hooks/exhaustive-deps, no-void, no-nested-ternary */
import { Ionicons } from "@expo/vector-icons";
import DateTimePicker from "@react-native-community/datetimepicker";
import * as DocumentPicker from "expo-document-picker";
import * as Haptics from "expo-haptics";
import { Image } from "expo-image";
import * as ImagePicker from "expo-image-picker";
import { Stack, router } from "expo-router";
import { useEffect, useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  KeyboardAvoidingView,
  Linking,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
} from "react-native";

import { Container } from "@/components/container";
import { CreditsEditor } from "@/components/creation/credits-editor";
import type { CreditEntry } from "@/components/creation/credits-editor";
import { SelectField } from "@/components/creation/select-field";
import { StepAccordion } from "@/components/creation/step-accordion";
import type { StepAccordionItem } from "@/components/creation/step-accordion";
import { TrackUploadOverlay } from "@/components/tracks/upload-progress-overlay";
import type {
  CreatedTrackSummary,
  TrackSubmitStage,
} from "@/components/tracks/upload-progress-overlay";
import { useAudioPlayerContext } from "@/contexts/audio-player-context";
import type { PlayerTrack } from "@/contexts/audio-player-context";
import { MEDIA_BASE_URL, WEB_PUBLIC_URL } from "@/lib/api";
import { probeAudioDurationMs } from "@/lib/audio-duration-probe";
import { authClient } from "@/lib/auth-client";
import { NAV_THEME } from "@/lib/constants";
import {
  useArtistDefaultGenreQuery,
  useCreateTrackMutation,
  useFinalizeTrackUploadMutation,
  useGenresQuery,
  useSellerStatusQuery,
} from "@/lib/soundkit-api";
import { resolveFileSize, uploadTrackFile } from "@/lib/track-upload";
import {
  OPTIONAL_AUDIO_COMPONENTS,
  SINGLE_TRACK_PRICE_USD,
  TRACK_GENRES,
  buildCreateTrackBody,
  buildFinalizeUploadBody,
  ensureCreatorPerformerCredit,
  formatFileSize,
  resolveCreationGenre,
  resolveTrackReleasePlan,
} from "@/lib/track-upload-protocol";
import type {
  OptionalAudioComponentKind,
  TrackListeningAccess,
} from "@/lib/track-upload-protocol";
import { useColorScheme } from "@/lib/use-color-scheme";

interface PickedFile {
  readonly mimeType: string;
  readonly name: string;
  readonly size: number;
  readonly uri: string;
}

type TrackStepId = "assets" | "collaboration" | "details" | "distribution";

const AUDIO_MIME_TYPES: Record<string, string> = {
    aif: "audio/aiff",
    aiff: "audio/aiff",
    flac: "audio/flac",
    m4a: "audio/mp4",
    mp3: "audio/mpeg",
    ogg: "audio/ogg",
    wav: "audio/wav",
    zip: "application/zip",
  },
  IMAGE_MIME_TYPES: Record<string, string> = {
    heic: "image/heic",
    jpeg: "image/jpeg",
    jpg: "image/jpeg",
    png: "image/png",
    webp: "image/webp",
  },
  STEP_IDS: readonly TrackStepId[] = [
    "details",
    "assets",
    "distribution",
    "collaboration",
  ],
  getExtension = (name: string) =>
    name.includes(".") ? (name.split(".").pop()?.toLowerCase() ?? "") : "",
  resolveAudioMimeType = (name: string, reported?: string | null) => {
    if (reported && reported !== "application/octet-stream") {
      return reported;
    }

    return AUDIO_MIME_TYPES[getExtension(name)] ?? "audio/mpeg";
  },
  resolveImageMimeType = (name: string, reported?: string | null) => {
    if (reported && reported !== "application/octet-stream") {
      return reported;
    }

    return IMAGE_MIME_TYPES[getExtension(name)] ?? "image/jpeg";
  },
  formatReleaseDate = (value: Date) =>
    value.toLocaleString(undefined, {
      day: "numeric",
      hour: "numeric",
      minute: "2-digit",
      month: "short",
      year: "numeric",
    }),
  formatScheduleDate = (value: Date) =>
    value.toLocaleString(undefined, {
      day: "numeric",
      hour: "numeric",
      minute: "2-digit",
      month: "short",
      year: "numeric",
    }),
  defaultReleaseAt = () => {
    const future = new Date();
    future.setDate(future.getDate() + 7);
    future.setHours(12, 0, 0, 0);
    return future;
  },
  defaultExclusiveUntil = () => {
    const future = new Date();
    future.setDate(future.getDate() + 30);
    future.setHours(12, 0, 0, 0);
    return future;
  },
  pressOpacity = (isDisabled: boolean, isPressed: boolean) => {
    if (isDisabled) {
      return 0.6;
    }

    return isPressed ? 0.85 : 1;
  };

const pickAudioFile = async (
  kinds: string[]
): Promise<PickedFile | "empty" | null> => {
  try {
    const result = await DocumentPicker.getDocumentAsync({
      copyToCacheDirectory: true,
      multiple: false,
      type: kinds,
    });

    if (result.canceled || !result.assets?.[0]) {
      return null;
    }

    const [asset] = result.assets,
      size = resolveFileSize(asset.uri, asset.size);

    if (size <= 0) {
      return "empty";
    }

    return {
      mimeType: resolveAudioMimeType(asset.name, asset.mimeType),
      name: asset.name,
      size,
      uri: asset.uri,
    };
  } catch {
    return null;
  }
};

/** Shared native New Track upload flow, used by both dashboard routes. */
export function NewTrackScreen() {
  const { colorScheme } = useColorScheme(),
    isDark = colorScheme === "dark",
    theme = isDark ? NAV_THEME.dark : NAV_THEME.light,
    { data: session, isPending: sessionPending } = authClient.useSession(),
    signedIn = Boolean(session?.user),
    sellerStatusQuery = useSellerStatusQuery(signedIn),
    genresQuery = useGenresQuery(),
    artistGenreQuery = useArtistDefaultGenreQuery(signedIn),
    createTrackMutation = useCreateTrackMutation(),
    finalizeMutation = useFinalizeTrackUploadMutation(),
    payoutsReady = sellerStatusQuery.data?.chargesEnabled === true,
    { currentTrack, isPlaying, pause, playTrack, resume } =
      useAudioPlayerContext();

  const scrollRef = useRef<ScrollView>(null),
    pendingTrackIdRef = useRef<string | null>(null);

  const [lastStepNumber, setLastStepNumber] = useState(1),
    [step, setStep] = useState<null | TrackStepId>("details"),
    [title, setTitle] = useState(""),
    [genre, setGenre] = useState<null | string>(null),
    [description, setDescription] = useState(""),
    [cover, setCover] = useState<PickedFile | null>(null),
    [master, setMaster] = useState<PickedFile | null>(null),
    [optionalFiles, setOptionalFiles] = useState<
      Partial<Record<OptionalAudioComponentKind, PickedFile>>
    >({}),
    [optionalOpen, setOptionalOpen] = useState(false),
    [releaseMode, setReleaseMode] = useState<"asap" | "scheduled">("asap"),
    [releaseAt, setReleaseAt] = useState<Date>(defaultReleaseAt),
    [monetize, setMonetize] = useState(false),
    [samplesCleared, setSamplesCleared] = useState(false),
    [listeningAccess, setListeningAccess] =
      useState<TrackListeningAccess>("public"),
    [exclusiveUntil, setExclusiveUntil] = useState<Date | null>(null),
    [enrichLyrics, setEnrichLyrics] = useState(true),
    [downloadsAllowed, setDownloadsAllowed] = useState(true),
    [downloadsRequireFirstPlay, setDownloadsRequireFirstPlay] = useState(true),
    [downloadsRequirePurchase, setDownloadsRequirePurchase] = useState(false),
    [isrc, setIsrc] = useState(""),
    [spotifyUrl, setSpotifyUrl] = useState(""),
    [appleMusicUrl, setAppleMusicUrl] = useState(""),
    [youtubeUrl, setYoutubeUrl] = useState(""),
    [linksOpen, setLinksOpen] = useState(false),
    [credits, setCredits] = useState<CreditEntry[]>([]),
    [rightsAccepted, setRightsAccepted] = useState(false),
    [formError, setFormError] = useState<string | null>(null),
    [errorStepId, setErrorStepId] = useState<null | TrackStepId>(null),
    [isSavingDraft, setIsSavingDraft] = useState(false),
    [stage, setStage] = useState<TrackSubmitStage>("idle"),
    [uploadPercent, setUploadPercent] = useState(0),
    [uploadFileName, setUploadFileName] = useState(""),
    [uploadFileSize, setUploadFileSize] = useState(""),
    [errorMessage, setErrorMessage] = useState<string | null>(null),
    [createdSummary, setCreatedSummary] = useState<CreatedTrackSummary | null>(
      null
    ),
    busy =
      stage === "preparing" ||
      stage === "uploading" ||
      stage === "finalizing_upload",
    minReleaseDate = new Date(Date.now() + 60 * 60 * 1000),
    minExclusiveDate = new Date(Date.now() + 24 * 60 * 60 * 1000),
    isPublicRelease =
      releaseMode === "asap" || releaseAt.getTime() > Date.now(),
    isScheduledRelease = isPublicRelease && releaseMode === "scheduled",
    genreOptions = useMemo(() => {
      const names = (genresQuery.data ?? [])
          .map((item) => item.name?.trim())
          .filter((name): name is string => Boolean(name)),
        unique = [...new Set(names)];

      return unique.length > 0 ? unique : [...TRACK_GENRES];
    }, [genresQuery.data]),
    resolvedGenre = resolveCreationGenre(
      genre,
      artistGenreQuery.data?.genre,
      genreOptions
    ),
    stepIndex = step ? STEP_IDS.indexOf(step) : -1,
    stepNumber = stepIndex >= 0 ? stepIndex + 1 : lastStepNumber,
    selectedOptionalKinds = OPTIONAL_AUDIO_COMPONENTS.filter((component) =>
      Boolean(optionalFiles[component.kind])
    ),
    optionalSummary =
      selectedOptionalKinds.length > 0
        ? `${selectedOptionalKinds.length} optional ${selectedOptionalKinds.length === 1 ? "file" : "files"}`
        : null,
    masterExt = master ? getExtension(master.name).toUpperCase() : "",
    previewId = master
      ? `upload-preview-${master.name}-${master.size}`
      : "upload-preview",
    previewTrack: PlayerTrack | null = master
      ? {
          artist: "You",
          cover: cover?.uri ?? null,
          id: previewId,
          src: master.uri,
          title: master.name,
        }
      : null,
    isPreviewCurrent =
      Boolean(previewTrack) && currentTrack?.id === previewTrack?.id,
    isPreviewPlaying = isPreviewCurrent && isPlaying;

  const sessionUserId = session?.user?.id,
    sessionUserEmail = session?.user?.email,
    sessionUserName = session?.user?.name;

  useEffect(() => {
    if (!sessionUserId) {
      return;
    }

    setCredits((current) =>
      ensureCreatorPerformerCredit(current, {
        email: sessionUserEmail,
        id: sessionUserId,
        name: sessionUserName,
      })
    );
  }, [sessionUserId, sessionUserEmail, sessionUserName]);

  const clearError = () => {
    if (formError) {
      setFormError(null);
    }
    if (errorStepId) {
      setErrorStepId(null);
    }
  };

  const failWith = (stepId: TrackStepId, message: string) => {
    setFormError(message);
    setErrorStepId(stepId);
    setStep(stepId);
    void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error);
  };

  const resetForm = () => {
    pendingTrackIdRef.current = null;
    setTitle("");
    setGenre(null);
    setDescription("");
    setCover(null);
    setMaster(null);
    setOptionalFiles({});
    setOptionalOpen(false);
    setReleaseMode("asap");
    setReleaseAt(defaultReleaseAt());
    setMonetize(false);
    setSamplesCleared(false);
    setListeningAccess("public");
    setExclusiveUntil(null);
    setEnrichLyrics(true);
    setDownloadsAllowed(true);
    setDownloadsRequireFirstPlay(true);
    setDownloadsRequirePurchase(false);
    setIsrc("");
    setSpotifyUrl("");
    setAppleMusicUrl("");
    setYoutubeUrl("");
    setLinksOpen(false);
    setCredits(ensureCreatorPerformerCredit([], session?.user ?? null));
    setRightsAccepted(false);
    setFormError(null);
    setErrorStepId(null);
    setStage("idle");
    setUploadPercent(0);
    setUploadFileName("");
    setUploadFileSize("");
    setErrorMessage(null);
    setCreatedSummary(null);
    setStep("details");
    setLastStepNumber(1);
    scrollRef.current?.scrollTo({ animated: false, y: 0 });
  };

  const handleStepChange = (nextStep: null | string) => {
    if (nextStep) {
      clearError();
      const nextIndex = STEP_IDS.indexOf(nextStep as TrackStepId);

      if (nextIndex !== -1) {
        setLastStepNumber(nextIndex + 1);
      }
    }
    setStep(nextStep as null | TrackStepId);
  };

  const pickCover = async () => {
    if (busy) {
      return;
    }

    try {
      const result = await ImagePicker.launchImageLibraryAsync({
        allowsEditing: false,
        mediaTypes: ["images"],
        quality: 0.9,
        selectionLimit: 1,
      });

      if (result.canceled || !result.assets?.[0]) {
        return;
      }

      const [asset] = result.assets,
        fileName = asset.fileName || `cover-${Date.now()}.jpg`,
        size = resolveFileSize(asset.uri, asset.fileSize ?? undefined);

      setCover({
        mimeType: resolveImageMimeType(fileName, asset.mimeType),
        name: fileName,
        size,
        uri: asset.uri,
      });
      clearError();
      void Haptics.selectionAsync();
    } catch {
      failWith(
        "details",
        "Couldn't open your photo library. Check Photos access and try again."
      );
    }
  };

  const pickMaster = async () => {
    if (busy) {
      return;
    }

    const picked = await pickAudioFile(["audio/*"]);

    if (picked === "empty") {
      failWith("assets", "That audio file looks empty. Pick a different file.");
      return;
    }
    if (!picked) {
      return;
    }

    setMaster(picked);
    clearError();
    void Haptics.selectionAsync();
  };

  const pickOptionalComponent = async (kind: OptionalAudioComponentKind) => {
    if (busy) {
      return;
    }

    const picked = await pickAudioFile(
      kind === "stems" ? ["audio/*", "application/zip"] : ["audio/*"]
    );

    if (picked === "empty") {
      failWith("assets", "That file looks empty. Pick a different file.");
      return;
    }
    if (!picked) {
      return;
    }

    setOptionalFiles((current) => ({ ...current, [kind]: picked }));
    clearError();
    void Haptics.selectionAsync();
  };

  const removeOptionalComponent = (kind: OptionalAudioComponentKind) => {
    setOptionalFiles((current) => ({ ...current, [kind]: undefined }));
    void Haptics.selectionAsync();
  };

  const toggleMasterPreview = () => {
    if (!previewTrack) {
      return;
    }

    if (isPreviewCurrent) {
      if (isPlaying) {
        pause();
      } else {
        resume();
      }
      return;
    }

    playTrack(previewTrack, [previewTrack]);
  };

  const updateSamplesCleared = (next: boolean) => {
    setSamplesCleared(next);
    if (!next) {
      // A track without cleared samples cannot be sold, so turn sales off
      // and reset sale-only streaming settings.
      setMonetize(false);
      setDownloadsRequirePurchase(false);
      setListeningAccess("public");
      setExclusiveUntil(null);
    }
    void Haptics.selectionAsync();
  };

  const buildTrackPayload = (isForSale: boolean) =>
    buildCreateTrackBody({
      collaborators: credits,
      description,
      downloadsAllowed,
      downloadsRequireFirstPlay,
      downloadsRequirePurchase,
      exclusiveUntil,
      genre: resolvedGenre,
      isForSale: isForSale && samplesCleared,
      isrc,
      listeningAccess,
      samplesCleared,
      streamingLinks: {
        appleMusic: appleMusicUrl,
        spotify: spotifyUrl,
        youtube: youtubeUrl,
      },
      title: title.trim(),
    });

  const handleSaveDraft = async () => {
    const trimmedTitle = title.trim();

    if (!trimmedTitle) {
      failWith("details", "Add a track name before saving your draft.");
      return;
    }

    clearError();
    setIsSavingDraft(true);
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    try {
      await createTrackMutation.mutateAsync(buildTrackPayload(false));
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      setIsSavingDraft(false);
      Alert.alert(
        "Draft saved",
        "Your track is saved as a private draft. You can finish uploading whenever you are ready.",
        [
          {
            onPress: () => router.replace("/dashboard/music/tracks" as never),
            text: "View Tracks",
          },
        ]
      );
    } catch (error) {
      setFormError(
        error instanceof Error && error.message
          ? error.message
          : "We couldn't save your draft. Please try again."
      );
      setErrorStepId("collaboration");
      setIsSavingDraft(false);
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error);
    }
  };

  const runPublish = async () => {
    const trimmedTitle = title.trim();

    if (!trimmedTitle) {
      failWith("details", "Add a track name to continue.");
      return;
    }
    if (!master) {
      failWith("assets", "Choose your audio file to continue.");
      return;
    }
    if (!cover) {
      failWith("details", "Add cover art to publish your track.");
      return;
    }
    if (!rightsAccepted) {
      failWith(
        "collaboration",
        "Confirm you own or control the rights to this music."
      );
      return;
    }
    if (releaseMode === "scheduled" && releaseAt.getTime() <= Date.now()) {
      failWith("distribution", "Choose a release date and time in the future.");
      return;
    }

    clearError();
    setErrorMessage(null);
    setUploadPercent(0);
    setUploadFileName(master.name);
    setUploadFileSize(formatFileSize(master.size));

    try {
      setStage("preparing");
      const masterDurationMs = await probeAudioDurationMs(master.uri);

      if (masterDurationMs === null) {
        setStage("idle");
        failWith(
          "assets",
          "We couldn't read the audio length. Choose a different audio file to continue."
        );
        return;
      }

      let trackId = pendingTrackIdRef.current;
      if (!trackId) {
        const created = await createTrackMutation.mutateAsync(
          buildTrackPayload(payoutsReady && monetize && samplesCleared)
        );
        trackId = created.id;
        pendingTrackIdRef.current = trackId;
      }

      const uploadedCover = await uploadTrackFile({
        file: {
          name: cover.name,
          size: cover.size,
          type: cover.mimeType,
          uri: cover.uri,
        },
        route: "media",
      });

      setUploadFileName(master.name);
      setUploadFileSize(formatFileSize(master.size));
      setUploadPercent(0);
      setStage("uploading");
      const uploadedMaster = await uploadTrackFile({
        file: {
          name: master.name,
          size: master.size,
          type: master.mimeType,
          uri: master.uri,
        },
        metadata: { trackId },
        onProgress: (fraction) => {
          const scaled = Math.max(0.01, Math.min(1, fraction));

          setUploadPercent(Math.round(scaled * 100));
        },
        route: "track-source",
      });

      const uploadedOptionalComponents: {
        assetKind: OptionalAudioComponentKind;
        fileName: string;
        mimeType: string;
        objectKey: string;
        sizeBytes: number;
      }[] = [];

      for (const component of OPTIONAL_AUDIO_COMPONENTS) {
        const file = optionalFiles[component.kind];

        if (!file) {
          continue;
        }

        setUploadFileName(file.name);
        setUploadFileSize(formatFileSize(file.size));
        setUploadPercent(0);
        const uploaded = await uploadTrackFile({
          file: {
            name: file.name,
            size: file.size,
            type: file.mimeType,
            uri: file.uri,
          },
          metadata: { trackId },
          onProgress: (fraction) => {
            const scaled = Math.max(0.01, Math.min(1, fraction));

            setUploadPercent(Math.round(scaled * 100));
          },
          route: "track-source",
        });

        uploadedOptionalComponents.push({
          assetKind: component.kind,
          fileName: uploaded.name,
          mimeType: uploaded.type,
          objectKey: uploaded.key,
          sizeBytes: uploaded.size,
        });
      }
      setUploadPercent(100);

      setStage("finalizing_upload");

      const release = resolveTrackReleasePlan({
        isPublicRelease:
          releaseMode === "asap" || releaseAt.getTime() > Date.now(),
        releaseAt: releaseMode === "scheduled" ? releaseAt : null,
      });

      const finalized = await finalizeMutation.mutateAsync({
        body: buildFinalizeUploadBody({
          cover: {
            fileName: uploadedCover.name,
            mimeType: uploadedCover.type,
            objectKey: uploadedCover.key,
            sizeBytes: uploadedCover.size,
          },
          master: {
            durationMs: masterDurationMs,
            fileName: uploadedMaster.name,
            mimeType: uploadedMaster.type,
            objectKey: uploadedMaster.key,
            sizeBytes: uploadedMaster.size,
          },
          mediaBaseUrl: MEDIA_BASE_URL,
          optionalComponents: uploadedOptionalComponents,
          settlement: {
            enrichLyrics,
            release,
            requireCoverArt: true,
          },
        }),
        trackId,
      });

      const finalizedPlaybackUrl =
          typeof finalized.playbackUrl === "string" &&
          finalized.playbackUrl.length > 0
            ? finalized.playbackUrl
            : null,
        isScheduled = release.releaseStrategy === "scheduled";

      setCreatedSummary({
        coverUri: cover.uri,
        enrichLyrics,
        formatLabel: masterExt || null,
        genre: resolvedGenre,
        isDraft: false,
        isPublic: release.isPublic,
        isScheduled,
        masterSizeLabel: formatFileSize(uploadedMaster.size),
        masterUri: master.uri,
        playbackUrl: finalizedPlaybackUrl,
        scheduledLabel: isScheduled ? formatScheduleDate(releaseAt) : null,
        title: trimmedTitle,
        trackId,
      });
      setStage("settled");
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    } catch (error) {
      setErrorMessage(
        error instanceof Error && error.message ? error.message : null
      );
      setStage("error");
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error);
    }
  };

  if (!signedIn && !sessionPending) {
    return (
      <>
        <Stack.Screen options={{ headerShown: false }} />
        <Container>
          <View
            style={[
              styles.signedOutWrap,
              { backgroundColor: theme.background },
            ]}
          >
            <View
              style={[
                styles.signedOutCard,
                { backgroundColor: theme.card, borderColor: theme.border },
              ]}
            >
              <View
                style={[
                  styles.iconTile,
                  { backgroundColor: "rgba(184, 163, 255, 0.12)" },
                ]}
              >
                <Ionicons
                  color={theme.primary}
                  name="musical-notes"
                  size={28}
                />
              </View>
              <Text style={[styles.signedOutTitle, { color: theme.text }]}>
                Sign in to upload music
              </Text>
              <Text style={[styles.signedOutText, { color: theme.mutedText }]}>
                Sign in with your artist account to upload your audio, add cover
                art, and release your next track.
              </Text>
              <Pressable
                accessibilityRole="button"
                onPress={() => router.push("/(auth)/login" as never)}
                style={({ pressed }) => [
                  styles.primaryButton,
                  styles.fullWidth,
                  {
                    backgroundColor: theme.primary,
                    opacity: pressed ? 0.85 : 1,
                  },
                ]}
              >
                <Text
                  style={[
                    styles.primaryButtonText,
                    { color: theme.primaryForeground },
                  ]}
                >
                  Sign In
                </Text>
              </Pressable>
            </View>
          </View>
        </Container>
      </>
    );
  }

  const detailsComplete = title.trim().length > 0,
    assetsComplete = Boolean(master),
    collaborationComplete = rightsAccepted,
    stepItems: StepAccordionItem[] = [
      {
        completed: detailsComplete,
        emptySubtitle: "Cover art, title, and genre",
        icon: "musical-notes-outline",
        id: "details",
        summary: detailsComplete ? `${title.trim()} · ${resolvedGenre}` : null,
        title: "Track Details",
      },
      {
        completed: assetsComplete,
        emptySubtitle: "Your audio file, plus optional stems",
        icon: "cloud-upload-outline",
        id: "assets",
        summary: master
          ? `${formatFileSize(master.size)} · ${masterExt || "AUDIO"}${
              optionalSummary ? ` · ${optionalSummary}` : ""
            }`
          : null,
        title: "Audio",
      },
      {
        completed: true,
        emptySubtitle: "Schedule, pricing, and downloads",
        icon: "cash-outline",
        id: "distribution",
        summary: isScheduledRelease
          ? `Scheduled · ${formatReleaseDate(releaseAt)}`
          : payoutsReady && monetize
            ? `Release now · $${SINGLE_TRACK_PRICE_USD.toFixed(2)}`
            : "Release now",
        title: "Release & Sales",
      },
      {
        completed: collaborationComplete,
        emptySubtitle: "Collaborators, splits, and rights",
        icon: "people-outline",
        id: "collaboration",
        summary:
          credits.length > 0 && collaborationComplete
            ? `${credits.length} ${credits.length === 1 ? "credit" : "credits"} · Rights confirmed`
            : credits.length > 0
              ? `${credits.length} ${credits.length === 1 ? "credit" : "credits"}`
              : collaborationComplete
                ? "Rights confirmed"
                : null,
        title: "Credits & Rights",
      },
    ];

  const renderErrorBanner = (stepId: TrackStepId) =>
    formError && errorStepId === stepId ? (
      <View
        style={[
          styles.errorBanner,
          {
            backgroundColor: "rgba(224, 93, 77, 0.10)",
            borderColor: "rgba(224, 93, 77, 0.35)",
          },
        ]}
      >
        <Ionicons
          color={theme.destructive}
          name="alert-circle-outline"
          size={16}
        />
        <Text style={[styles.errorBannerText, { color: theme.destructive }]}>
          {formError}
        </Text>
      </View>
    ) : null;

  const renderRadioCard = ({
    description: helperCopy,
    disabled = false,
    label,
    onPress,
    selected,
  }: {
    description: string;
    disabled?: boolean;
    label: string;
    onPress: () => void;
    selected: boolean;
  }) => (
    <Pressable
      accessibilityRole="radio"
      accessibilityState={{ checked: selected, disabled }}
      disabled={disabled}
      key={label}
      onPress={() => {
        onPress();
        void Haptics.selectionAsync();
      }}
      style={({ pressed }) => [
        styles.optionCard,
        {
          backgroundColor: selected ? "rgba(184, 163, 255, 0.10)" : theme.muted,
          borderColor: selected ? theme.primary : theme.border,
          opacity: disabled ? 0.5 : pressed ? 0.85 : 1,
        },
      ]}
    >
      <View
        style={[
          styles.radioOuter,
          {
            borderColor: selected ? theme.primary : theme.mutedText,
          },
        ]}
      >
        {selected ? (
          <View
            style={[styles.radioInner, { backgroundColor: theme.primary }]}
          />
        ) : null}
      </View>
      <View style={styles.optionText}>
        <Text
          style={[
            styles.optionLabel,
            { color: selected ? theme.text : theme.mutedText },
          ]}
        >
          {label}
        </Text>
        <Text style={[styles.optionDescription, { color: theme.mutedText }]}>
          {helperCopy}
        </Text>
      </View>
    </Pressable>
  );

  const renderToggleRow = ({
    accessibilityLabel,
    compact = false,
    description: helperCopy,
    disabled = false,
    label,
    onValueChange,
    value,
  }: {
    accessibilityLabel: string;
    compact?: boolean;
    description: string;
    disabled?: boolean;
    label: string;
    onValueChange: (next: boolean) => void;
    value: boolean;
  }) => (
    <View
      style={[
        styles.settingRow,
        compact ? styles.settingRowCompact : null,
        {
          borderTopColor: theme.border,
          opacity: disabled ? 0.5 : 1,
        },
      ]}
    >
      <View style={styles.settingText}>
        <Text
          style={[
            compact ? styles.settingSubTitle : styles.settingTitle,
            { color: theme.text },
          ]}
        >
          {label}
        </Text>
        <Text style={[styles.settingDescription, { color: theme.mutedText }]}>
          {helperCopy}
        </Text>
      </View>
      <Switch
        accessibilityLabel={accessibilityLabel}
        disabled={disabled || busy}
        ios_backgroundColor={theme.border}
        onValueChange={(next) => {
          onValueChange(next);
          void Haptics.selectionAsync();
        }}
        thumbColor={Platform.OS === "android" ? theme.primary : undefined}
        trackColor={{ false: theme.border, true: theme.primary }}
        value={value}
      />
    </View>
  );

  const renderStepContent = (stepId: string) => {
    if (stepId === "details") {
      return (
        <>
          <View style={styles.fieldBlock}>
            <Text style={[styles.fieldLabel, { color: theme.mutedText }]}>
              Cover Artwork
            </Text>
            {cover ? (
              <Pressable
                accessibilityLabel="Change track cover"
                accessibilityRole="button"
                onPress={() => void pickCover()}
                style={({ pressed }) => [
                  styles.coverPickerRow,
                  { opacity: pressed ? 0.85 : 1 },
                ]}
              >
                <Image
                  contentFit="cover"
                  source={{ uri: cover.uri }}
                  style={styles.coverPreview}
                />
                <View style={styles.coverMeta}>
                  <Text style={[styles.coverMetaTitle, { color: theme.text }]}>
                    Cover attached
                  </Text>
                  <Text
                    style={[styles.coverMetaText, { color: theme.mutedText }]}
                  >
                    Tap to change
                  </Text>
                </View>
                <Ionicons
                  color={theme.mutedText}
                  name="chevron-forward"
                  size={16}
                />
              </Pressable>
            ) : (
              <>
                <Pressable
                  accessibilityLabel="Add track cover"
                  accessibilityRole="button"
                  onPress={() => void pickCover()}
                  style={({ pressed }) => [
                    styles.coverEmpty,
                    {
                      backgroundColor: theme.muted,
                      borderColor:
                        errorStepId === "details" && !cover
                          ? "rgba(224, 93, 77, 0.55)"
                          : "rgba(184, 163, 255, 0.38)",
                      opacity: pressed ? 0.85 : 1,
                    },
                  ]}
                >
                  <View
                    style={[
                      styles.coverEmptyIcon,
                      { backgroundColor: "rgba(184, 163, 255, 0.14)" },
                    ]}
                  >
                    <Ionicons color={theme.primary} name="add" size={22} />
                  </View>
                  <View style={styles.coverEmptyText}>
                    <Text
                      style={[styles.coverEmptyTitle, { color: theme.text }]}
                    >
                      Add Cover
                    </Text>
                    <Text
                      style={[
                        styles.coverEmptyHint,
                        { color: theme.mutedText },
                      ]}
                    >
                      JPG or PNG
                    </Text>
                  </View>
                </Pressable>
                <Text style={[styles.helperText, { color: theme.mutedText }]}>
                  Square image (JPG or PNG). Required to publish.
                </Text>
              </>
            )}
          </View>

          <View style={styles.fieldBlock}>
            <Text style={[styles.fieldLabel, { color: theme.mutedText }]}>
              Track Name <Text style={{ color: theme.destructive }}>*</Text>
            </Text>
            <TextInput
              accessibilityLabel="Track name"
              autoCapitalize="words"
              autoCorrect={false}
              editable={!busy}
              maxLength={80}
              onChangeText={(value) => {
                setTitle(value);
                clearError();
              }}
              placeholder="e.g. Midnight Drive"
              placeholderTextColor={theme.mutedText}
              returnKeyType="done"
              selectionColor={theme.primary}
              style={[
                styles.input,
                {
                  backgroundColor: theme.muted,
                  borderColor:
                    errorStepId === "details" && !title.trim()
                      ? "rgba(224, 93, 77, 0.6)"
                      : theme.border,
                  color: theme.text,
                },
              ]}
              value={title}
            />
          </View>

          <View style={styles.fieldBlock}>
            <Text style={[styles.fieldLabel, { color: theme.mutedText }]}>
              Genre <Text style={{ color: theme.destructive }}>*</Text>
            </Text>
            <SelectField
              accessibilityLabel="Genre"
              disabled={busy}
              onChange={(item) => {
                setGenre(item);
                clearError();
              }}
              options={genreOptions}
              sheetTitle="Choose genre"
              value={resolvedGenre}
            />
          </View>

          <View style={styles.fieldBlock}>
            <Text style={[styles.fieldLabel, { color: theme.mutedText }]}>
              Description
            </Text>
            <TextInput
              accessibilityLabel="Track description"
              editable={!busy}
              maxLength={500}
              multiline
              numberOfLines={2}
              onChangeText={setDescription}
              placeholder="Optional notes about this track"
              placeholderTextColor={theme.mutedText}
              selectionColor={theme.primary}
              style={[
                styles.input,
                styles.descriptionInput,
                {
                  backgroundColor: theme.muted,
                  borderColor: theme.border,
                  color: theme.text,
                },
              ]}
              textAlignVertical="top"
              value={description}
            />
          </View>

          {renderErrorBanner("details")}

          <Pressable
            accessibilityRole="button"
            disabled={busy}
            onPress={() => handleStepChange("assets")}
            style={({ pressed }) => [
              styles.primaryButton,
              {
                backgroundColor: theme.primary,
                opacity: pressOpacity(busy, pressed),
              },
            ]}
          >
            <Text
              style={[
                styles.primaryButtonText,
                { color: theme.primaryForeground },
              ]}
            >
              Next: Audio
            </Text>
            <Ionicons
              color={theme.primaryForeground}
              name="arrow-forward"
              size={16}
            />
          </Pressable>
        </>
      );
    }

    if (stepId === "assets") {
      return (
        <>
          <View style={styles.fieldBlock}>
            <Text style={[styles.fieldLabel, { color: theme.mutedText }]}>
              Track audio <Text style={{ color: theme.destructive }}>*</Text>
            </Text>
            {master ? (
              <View
                style={[
                  styles.masterRow,
                  {
                    backgroundColor: "rgba(184, 163, 255, 0.08)",
                    borderColor: "rgba(184, 163, 255, 0.40)",
                  },
                ]}
              >
                <Pressable
                  accessibilityLabel={
                    isPreviewPlaying
                      ? "Pause audio preview"
                      : "Play audio preview"
                  }
                  accessibilityRole="button"
                  hitSlop={6}
                  onPress={toggleMasterPreview}
                  style={({ pressed }) => [
                    styles.masterPlay,
                    {
                      backgroundColor: theme.primary,
                      opacity: pressed ? 0.82 : 1,
                    },
                  ]}
                >
                  <Ionicons
                    color={theme.primaryForeground}
                    name={isPreviewPlaying ? "pause" : "play"}
                    size={16}
                    style={isPreviewPlaying ? undefined : { marginLeft: 2 }}
                  />
                </Pressable>
                <View style={styles.masterMeta}>
                  <Text
                    ellipsizeMode="middle"
                    numberOfLines={1}
                    style={[styles.masterName, { color: theme.text }]}
                  >
                    {master.name}
                  </Text>
                  <Text
                    numberOfLines={1}
                    style={[styles.masterSize, { color: theme.mutedText }]}
                  >
                    {formatFileSize(master.size)}
                  </Text>
                </View>
                <Pressable
                  accessibilityLabel="Replace track audio"
                  accessibilityRole="button"
                  hitSlop={8}
                  onPress={() => void pickMaster()}
                  style={({ pressed }) => [
                    styles.replaceButton,
                    {
                      borderColor: theme.border,
                      opacity: pressed ? 0.7 : 1,
                    },
                  ]}
                >
                  <Text
                    style={[styles.replaceButtonText, { color: theme.primary }]}
                  >
                    Replace
                  </Text>
                </Pressable>
              </View>
            ) : (
              <Pressable
                accessibilityLabel="Choose audio file"
                accessibilityRole="button"
                onPress={() => void pickMaster()}
                style={({ pressed }) => [
                  styles.masterEmpty,
                  {
                    backgroundColor: theme.muted,
                    borderColor:
                      errorStepId === "assets" && !master
                        ? "rgba(224, 93, 77, 0.6)"
                        : theme.border,
                    opacity: pressed ? 0.85 : 1,
                  },
                ]}
              >
                <View
                  style={[
                    styles.masterEmptyIcon,
                    { backgroundColor: "rgba(184, 163, 255, 0.14)" },
                  ]}
                >
                  <Ionicons
                    color={theme.primary}
                    name="cloud-upload-outline"
                    size={22}
                  />
                </View>
                <View style={styles.masterMeta}>
                  <Text
                    style={[styles.masterEmptyTitle, { color: theme.text }]}
                  >
                    Choose audio file
                  </Text>
                  <Text style={[styles.masterSize, { color: theme.mutedText }]}>
                    WAV preferred (MP3, AIFF, FLAC)
                  </Text>
                </View>
              </Pressable>
            )}
          </View>

          <View style={styles.optionalBlock}>
            <Pressable
              accessibilityLabel="Add instrumental or stems"
              accessibilityRole="button"
              accessibilityState={{ expanded: optionalOpen }}
              onPress={() => {
                setOptionalOpen((open) => !open);
                void Haptics.selectionAsync();
              }}
              style={({ pressed }) => [
                styles.disclosureRow,
                { opacity: pressed ? 0.8 : 1 },
              ]}
            >
              <Ionicons
                color={theme.primary}
                name={optionalOpen ? "remove" : "add"}
                size={16}
              />
              <Text style={[styles.disclosureText, { color: theme.primary }]}>
                Add instrumental or stems (optional)
              </Text>
              <Ionicons
                color={theme.mutedText}
                name={optionalOpen ? "chevron-up" : "chevron-down"}
                size={15}
              />
            </Pressable>

            {optionalOpen ? (
              <View style={styles.optionalList}>
                {OPTIONAL_AUDIO_COMPONENTS.map((component) => {
                  const file = optionalFiles[component.kind];

                  return (
                    <View
                      key={component.kind}
                      style={[
                        styles.optionalRow,
                        {
                          backgroundColor: theme.muted,
                          borderColor: file
                            ? "rgba(184, 163, 255, 0.4)"
                            : theme.border,
                        },
                      ]}
                    >
                      <View style={styles.optionalMeta}>
                        <Text
                          style={[styles.optionalLabel, { color: theme.text }]}
                        >
                          {component.label}
                        </Text>
                        <Text
                          numberOfLines={1}
                          style={[
                            styles.optionalDescription,
                            { color: theme.mutedText },
                          ]}
                        >
                          {file
                            ? `${file.name} · ${formatFileSize(file.size)}`
                            : component.description}
                        </Text>
                      </View>
                      <Pressable
                        accessibilityLabel={`${file ? "Replace" : "Add"} ${component.label}`}
                        accessibilityRole="button"
                        hitSlop={6}
                        onPress={() =>
                          void pickOptionalComponent(component.kind)
                        }
                        style={({ pressed }) => [
                          styles.replaceButton,
                          {
                            borderColor: theme.border,
                            opacity: pressed ? 0.7 : 1,
                          },
                        ]}
                      >
                        <Text
                          style={[
                            styles.replaceButtonText,
                            { color: theme.primary },
                          ]}
                        >
                          {file ? "Replace" : "Add"}
                        </Text>
                      </Pressable>
                      {file ? (
                        <Pressable
                          accessibilityLabel={`Remove ${component.label}`}
                          accessibilityRole="button"
                          hitSlop={8}
                          onPress={() =>
                            removeOptionalComponent(component.kind)
                          }
                          style={({ pressed }) => [
                            styles.optionalRemove,
                            { opacity: pressed ? 0.6 : 1 },
                          ]}
                        >
                          <Ionicons
                            color={theme.mutedText}
                            name="close"
                            size={16}
                          />
                        </Pressable>
                      ) : null}
                    </View>
                  );
                })}
              </View>
            ) : null}
          </View>

          {renderErrorBanner("assets")}

          <View style={styles.footerRow}>
            <Pressable
              accessibilityRole="button"
              disabled={busy}
              onPress={() => handleStepChange("details")}
              style={({ pressed }) => [
                styles.secondaryButton,
                styles.footerBack,
                {
                  backgroundColor: pressed ? theme.secondary : "transparent",
                  borderColor: theme.border,
                  opacity: busy ? 0.6 : 1,
                },
              ]}
            >
              <Text style={[styles.secondaryButtonText, { color: theme.text }]}>
                Back
              </Text>
            </Pressable>
            <Pressable
              accessibilityRole="button"
              disabled={busy}
              onPress={() => handleStepChange("distribution")}
              style={({ pressed }) => [
                styles.primaryButton,
                styles.footerNext,
                {
                  backgroundColor: theme.primary,
                  opacity: pressOpacity(busy, pressed),
                },
              ]}
            >
              <Text
                style={[
                  styles.primaryButtonText,
                  { color: theme.primaryForeground },
                ]}
              >
                Next: Release &amp; Sales
              </Text>
            </Pressable>
          </View>
        </>
      );
    }

    if (stepId === "distribution") {
      return (
        <>
          <View style={styles.fieldBlock}>
            <Text style={[styles.fieldLabel, { color: theme.mutedText }]}>
              Release Timing
            </Text>
            {renderRadioCard({
              description: "Publish as soon as your track is ready.",
              label: "Release now",
              onPress: () => setReleaseMode("asap"),
              selected: releaseMode === "asap",
            })}
            {renderRadioCard({
              description: "Pick a date and time to go live.",
              label: "Schedule release",
              onPress: () => setReleaseMode("scheduled"),
              selected: releaseMode === "scheduled",
            })}

            {releaseMode === "scheduled" ? (
              <View
                style={[
                  styles.dateCard,
                  { backgroundColor: theme.muted, borderColor: theme.border },
                ]}
              >
                <Text style={[styles.dateLabel, { color: theme.mutedText }]}>
                  Release Date &amp; Time
                </Text>
                <View style={styles.dateRow}>
                  <Text style={[styles.dateValue, { color: theme.text }]}>
                    {formatReleaseDate(releaseAt)}
                  </Text>
                  <DateTimePicker
                    accentColor={theme.primary}
                    display="compact"
                    minimumDate={minReleaseDate}
                    mode="datetime"
                    onValueChange={(_event, nextValue) => {
                      if (nextValue) {
                        setReleaseAt(nextValue);
                      }
                    }}
                    themeVariant={isDark ? "dark" : "light"}
                    value={releaseAt}
                  />
                </View>
              </View>
            ) : null}
          </View>

          <View style={[styles.settingBlock, { borderTopColor: theme.border }]}>
            <Pressable
              accessibilityRole="checkbox"
              accessibilityState={{ checked: samplesCleared }}
              disabled={busy}
              onPress={() => updateSamplesCleared(!samplesCleared)}
              style={styles.sampleRow}
            >
              <View
                style={[
                  styles.checkbox,
                  {
                    backgroundColor: samplesCleared
                      ? theme.primary
                      : "transparent",
                    borderColor: samplesCleared ? theme.primary : theme.border,
                  },
                ]}
              >
                {samplesCleared ? (
                  <Ionicons
                    color={theme.primaryForeground}
                    name="checkmark"
                    size={14}
                  />
                ) : null}
              </View>
              <Text style={[styles.sampleText, { color: theme.text }]}>
                I own or have cleared every sample in this track
              </Text>
            </Pressable>
            {!samplesCleared && (
              <Text style={[styles.sampleNotice, { color: theme.mutedText }]}>
                Without a cleared sample, this track can&apos;t be sold, so it
                will earn no revenue
              </Text>
            )}
          </View>

          <View style={[styles.settingBlock, { borderTopColor: theme.border }]}>
            <View style={styles.settingRowNoBorder}>
              <View style={styles.settingText}>
                <Text style={[styles.settingTitle, { color: theme.text }]}>
                  Sell this track
                </Text>
                <Text
                  style={[
                    styles.settingDescription,
                    { color: theme.mutedText },
                  ]}
                >
                  {payoutsReady
                    ? `Fans can buy this track for $${SINGLE_TRACK_PRICE_USD.toFixed(2)}.`
                    : "Set up payouts before you can sell this track."}
                </Text>
                {payoutsReady ? null : (
                  <Pressable
                    accessibilityRole="link"
                    hitSlop={6}
                    onPress={() =>
                      void Linking.openURL(
                        `${WEB_PUBLIC_URL}/dashboard/career/payments`
                      )
                    }
                  >
                    <Text
                      style={[styles.settingLink, { color: theme.primary }]}
                    >
                      Set up payouts
                    </Text>
                  </Pressable>
                )}
              </View>
              <Switch
                accessibilityLabel="Sell this track"
                disabled={!payoutsReady || !samplesCleared || busy}
                ios_backgroundColor={theme.border}
                onValueChange={(value) => {
                  if (value && !samplesCleared) {
                    return;
                  }
                  setMonetize(value);
                  if (!value) {
                    setDownloadsRequirePurchase(false);
                  }
                  void Haptics.selectionAsync();
                }}
                thumbColor={
                  Platform.OS === "android" ? theme.primary : undefined
                }
                trackColor={{ false: theme.border, true: theme.primary }}
                value={payoutsReady && monetize && samplesCleared}
              />
            </View>

            {payoutsReady && monetize && samplesCleared ? (
              <View style={styles.subPanel}>
                <Text style={[styles.subLabel, { color: theme.mutedText }]}>
                  Streaming access
                </Text>
                {renderRadioCard({
                  description: "Anyone can stream this track after release.",
                  label: "Public",
                  onPress: () => setListeningAccess("public"),
                  selected: listeningAccess === "public",
                })}
                {renderRadioCard({
                  description:
                    "Only Premium members and buyers can stream this track.",
                  label: "Premium & buyers",
                  onPress: () => setListeningAccess("premium_or_purchased"),
                  selected: listeningAccess === "premium_or_purchased",
                })}

                <View style={styles.exclusiveBlock}>
                  <Text style={[styles.subLabel, { color: theme.mutedText }]}>
                    Exclusive until
                  </Text>
                  {exclusiveUntil ? (
                    <View
                      style={[
                        styles.dateCard,
                        {
                          backgroundColor: theme.muted,
                          borderColor: theme.border,
                        },
                      ]}
                    >
                      <View style={styles.dateRow}>
                        <Text style={[styles.dateValue, { color: theme.text }]}>
                          {formatReleaseDate(exclusiveUntil)}
                        </Text>
                        <DateTimePicker
                          accentColor={theme.primary}
                          display="compact"
                          minimumDate={minExclusiveDate}
                          mode="date"
                          onValueChange={(_event, nextValue) => {
                            if (nextValue) {
                              setExclusiveUntil(nextValue);
                            }
                          }}
                          themeVariant={isDark ? "dark" : "light"}
                          value={exclusiveUntil}
                        />
                      </View>
                      <Pressable
                        accessibilityRole="button"
                        hitSlop={6}
                        onPress={() => setExclusiveUntil(null)}
                        style={styles.clearDateButton}
                      >
                        <Text
                          style={[
                            styles.clearDateText,
                            { color: theme.mutedText },
                          ]}
                        >
                          Clear date
                        </Text>
                      </Pressable>
                    </View>
                  ) : (
                    <Pressable
                      accessibilityRole="button"
                      onPress={() => setExclusiveUntil(defaultExclusiveUntil())}
                      style={({ pressed }) => [
                        styles.addDateButton,
                        {
                          borderColor: theme.border,
                          opacity: pressed ? 0.75 : 1,
                        },
                      ]}
                    >
                      <Ionicons
                        color={theme.primary}
                        name="calendar-outline"
                        size={14}
                      />
                      <Text
                        style={[
                          styles.addDateButtonText,
                          { color: theme.primary },
                        ]}
                      >
                        Add an end date
                      </Text>
                    </Pressable>
                  )}
                </View>
              </View>
            ) : null}
          </View>

          {renderToggleRow({
            accessibilityLabel: "Auto lyrics and stems",
            description: "Included free on every plan.",
            label: "Auto lyrics & stems",
            onValueChange: setEnrichLyrics,
            value: enrichLyrics,
          })}

          {renderToggleRow({
            accessibilityLabel: "Allow downloads",
            description: "Let listeners download this track.",
            label: "Allow downloads",
            onValueChange: (next) => {
              setDownloadsAllowed(next);
              if (!next) {
                setDownloadsRequireFirstPlay(false);
              }
            },
            value: downloadsAllowed,
          })}

          <View
            style={[
              styles.subToggles,
              {
                borderLeftColor: theme.border,
                opacity: downloadsAllowed ? 1 : 0.6,
              },
            ]}
          >
            <View style={styles.subToggleRow}>
              <View style={styles.settingText}>
                <Text style={[styles.settingSubTitle, { color: theme.text }]}>
                  Buyers only
                </Text>
                <Text
                  style={[
                    styles.settingDescription,
                    { color: theme.mutedText },
                  ]}
                >
                  Only fans who buy this track can download it.
                </Text>
              </View>
              <Switch
                accessibilityLabel="Buyers only downloads"
                disabled={
                  !downloadsAllowed || !payoutsReady || !samplesCleared || busy
                }
                ios_backgroundColor={theme.border}
                onValueChange={(value) => {
                  if (value && (!payoutsReady || !samplesCleared)) {
                    return;
                  }
                  setDownloadsRequirePurchase(value);
                  if (value) {
                    setDownloadsRequireFirstPlay(false);
                    setMonetize(true);
                  }
                  void Haptics.selectionAsync();
                }}
                thumbColor={
                  Platform.OS === "android" ? theme.primary : undefined
                }
                trackColor={{ false: theme.border, true: theme.primary }}
                value={downloadsAllowed && downloadsRequirePurchase}
              />
            </View>
            <View style={styles.subToggleRow}>
              <View style={styles.settingText}>
                <Text style={[styles.settingSubTitle, { color: theme.text }]}>
                  Require a play first
                </Text>
                <Text
                  style={[
                    styles.settingDescription,
                    { color: theme.mutedText },
                  ]}
                >
                  Listeners must play the track before downloading.
                </Text>
              </View>
              <Switch
                accessibilityLabel="Require a play before downloading"
                disabled={!downloadsAllowed || downloadsRequirePurchase || busy}
                ios_backgroundColor={theme.border}
                onValueChange={setDownloadsRequireFirstPlay}
                thumbColor={
                  Platform.OS === "android" ? theme.primary : undefined
                }
                trackColor={{ false: theme.border, true: theme.primary }}
                value={
                  downloadsAllowed &&
                  !downloadsRequirePurchase &&
                  downloadsRequireFirstPlay
                }
              />
            </View>
          </View>

          <View style={[styles.settingBlock, { borderTopColor: theme.border }]}>
            <Pressable
              accessibilityLabel="ISRC and streaming links"
              accessibilityRole="button"
              accessibilityState={{ expanded: linksOpen }}
              onPress={() => {
                setLinksOpen((open) => !open);
                void Haptics.selectionAsync();
              }}
              style={({ pressed }) => [
                styles.disclosureRow,
                styles.disclosureRowPlain,
                { opacity: pressed ? 0.8 : 1 },
              ]}
            >
              <Text style={[styles.disclosureText, { color: theme.mutedText }]}>
                ISRC &amp; streaming links (optional)
              </Text>
              <Ionicons
                color={theme.mutedText}
                name={linksOpen ? "chevron-up" : "chevron-down"}
                size={15}
              />
            </Pressable>
            {linksOpen ? (
              <View style={styles.linksList}>
                {(
                  [
                    {
                      autoCapitalize: "characters" as const,
                      handleValueChange: setIsrc,
                      keyboardType: "default" as const,
                      label: "ISRC",
                      placeholder: "e.g. USRC17607839",
                      value: isrc,
                    },
                    {
                      autoCapitalize: "none" as const,
                      handleValueChange: setSpotifyUrl,
                      keyboardType: "url" as const,
                      label: "Spotify Track URL",
                      placeholder: "https://open.spotify.com/track/...",
                      value: spotifyUrl,
                    },
                    {
                      autoCapitalize: "none" as const,
                      handleValueChange: setAppleMusicUrl,
                      keyboardType: "url" as const,
                      label: "Apple Music Track URL",
                      placeholder: "https://music.apple.com/...",
                      value: appleMusicUrl,
                    },
                    {
                      autoCapitalize: "none" as const,
                      handleValueChange: setYoutubeUrl,
                      keyboardType: "url" as const,
                      label: "YouTube URL",
                      placeholder: "https://youtube.com/watch?v=...",
                      value: youtubeUrl,
                    },
                  ] as const
                ).map((field) => (
                  <View key={field.label} style={styles.fieldBlock}>
                    <Text style={[styles.subLabel, { color: theme.mutedText }]}>
                      {field.label}
                    </Text>
                    <TextInput
                      accessibilityLabel={field.label}
                      autoCapitalize={field.autoCapitalize}
                      autoCorrect={false}
                      keyboardType={field.keyboardType}
                      onChangeText={field.handleValueChange}
                      placeholder={field.placeholder}
                      placeholderTextColor={theme.mutedText}
                      selectionColor={theme.primary}
                      style={[
                        styles.input,
                        {
                          backgroundColor: theme.muted,
                          borderColor: theme.border,
                          color: theme.text,
                        },
                      ]}
                      value={field.value}
                    />
                  </View>
                ))}
              </View>
            ) : null}
          </View>

          {renderErrorBanner("distribution")}

          <View style={styles.footerRow}>
            <Pressable
              accessibilityRole="button"
              disabled={busy}
              onPress={() => handleStepChange("assets")}
              style={({ pressed }) => [
                styles.secondaryButton,
                styles.footerBack,
                {
                  backgroundColor: pressed ? theme.secondary : "transparent",
                  borderColor: theme.border,
                  opacity: busy ? 0.6 : 1,
                },
              ]}
            >
              <Text style={[styles.secondaryButtonText, { color: theme.text }]}>
                Back
              </Text>
            </Pressable>
            <Pressable
              accessibilityRole="button"
              disabled={busy}
              onPress={() => handleStepChange("collaboration")}
              style={({ pressed }) => [
                styles.primaryButton,
                styles.footerNext,
                {
                  backgroundColor: theme.primary,
                  opacity: pressOpacity(busy, pressed),
                },
              ]}
            >
              <Text
                style={[
                  styles.primaryButtonText,
                  { color: theme.primaryForeground },
                ]}
              >
                Next: Credits &amp; Rights
              </Text>
            </Pressable>
          </View>
        </>
      );
    }

    return (
      <>
        <CreditsEditor
          creatorUserId={sessionUserId}
          onChange={(nextCredits) => {
            setCredits([...nextCredits]);
            clearError();
          }}
          showSplits
          value={credits}
        />

        <Pressable
          accessibilityRole="checkbox"
          accessibilityState={{ checked: rightsAccepted }}
          onPress={() => {
            setRightsAccepted((value) => !value);
            clearError();
            void Haptics.selectionAsync();
          }}
          style={styles.rightsRow}
        >
          <View
            style={[
              styles.checkbox,
              {
                backgroundColor: rightsAccepted ? theme.primary : "transparent",
                borderColor:
                  rightsAccepted || errorStepId !== "collaboration"
                    ? theme.primary
                    : theme.destructive,
              },
            ]}
          >
            {rightsAccepted ? (
              <Ionicons
                color={theme.primaryForeground}
                name="checkmark"
                size={16}
              />
            ) : null}
          </View>
          <Text style={[styles.rightsText, { color: theme.text }]}>
            I own or control the rights to upload, distribute, and sell this
            music on SoundKit.
          </Text>
        </Pressable>

        {renderErrorBanner("collaboration")}

        <View style={styles.footerActions}>
          <View style={styles.footerRow}>
            <Pressable
              accessibilityRole="button"
              disabled={busy || isSavingDraft}
              onPress={() => handleStepChange("distribution")}
              style={({ pressed }) => [
                styles.secondaryButton,
                styles.footerBack,
                {
                  backgroundColor: pressed ? theme.secondary : "transparent",
                  borderColor: theme.border,
                  opacity: busy || isSavingDraft ? 0.6 : 1,
                },
              ]}
            >
              <Text style={[styles.secondaryButtonText, { color: theme.text }]}>
                Back
              </Text>
            </Pressable>
            <Pressable
              accessibilityRole="button"
              disabled={busy || isSavingDraft}
              onPress={() => void handleSaveDraft()}
              style={({ pressed }) => [
                styles.secondaryButton,
                styles.footerNext,
                {
                  backgroundColor: pressed ? theme.secondary : "transparent",
                  borderColor: theme.border,
                  opacity: busy || isSavingDraft ? 0.6 : 1,
                },
              ]}
            >
              {isSavingDraft ? (
                <ActivityIndicator color={theme.text} size="small" />
              ) : null}
              <Text style={[styles.secondaryButtonText, { color: theme.text }]}>
                {isSavingDraft ? "Saving Draft..." : "Save Draft"}
              </Text>
            </Pressable>
          </View>

          <Pressable
            accessibilityRole="button"
            disabled={busy || isSavingDraft}
            onPress={() => void runPublish()}
            style={({ pressed }) => [
              styles.primaryButton,
              {
                backgroundColor: theme.primary,
                opacity: pressOpacity(busy || isSavingDraft, pressed),
              },
            ]}
          >
            <Text
              style={[
                styles.primaryButtonText,
                { color: theme.primaryForeground },
              ]}
            >
              {isScheduledRelease ? "Schedule Release" : "Publish Track"}
            </Text>
            <Ionicons
              color={theme.primaryForeground}
              name={
                isScheduledRelease ? "calendar-outline" : "checkmark-circle"
              }
              size={17}
            />
          </Pressable>
        </View>
      </>
    );
  };

  return (
    <>
      <Stack.Screen options={{ headerShown: false }} />
      <Container>
        <KeyboardAvoidingView
          behavior={Platform.OS === "ios" ? "padding" : undefined}
          style={styles.flex}
        >
          <ScrollView
            contentContainerStyle={styles.content}
            contentInsetAdjustmentBehavior="automatic"
            keyboardShouldPersistTaps="handled"
            ref={scrollRef}
            showsVerticalScrollIndicator={false}
            style={{ backgroundColor: theme.background }}
          >
            <View style={styles.headerRow}>
              <Pressable
                accessibilityLabel="Go back"
                accessibilityRole="button"
                hitSlop={{ bottom: 8, left: 8, right: 8, top: 8 }}
                onPress={() => {
                  if (busy) {
                    return;
                  }
                  void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
                  router.back();
                }}
                style={({ pressed }) => [
                  styles.backButton,
                  {
                    backgroundColor: pressed ? "#1E1E1E" : theme.card,
                    borderColor: theme.border,
                    opacity: busy ? 0.5 : 1,
                  },
                ]}
              >
                <Ionicons color={theme.text} name="chevron-back" size={20} />
              </Pressable>
              <View
                style={[
                  styles.stepPill,
                  { backgroundColor: theme.card, borderColor: theme.border },
                ]}
              >
                <Text style={[styles.stepPillText, { color: theme.mutedText }]}>
                  Step {stepNumber} of 4
                </Text>
              </View>
            </View>

            <Text style={[styles.pageTitle, { color: theme.text }]}>
              New Track
            </Text>

            <StepAccordion
              errorStepId={errorStepId}
              items={stepItems}
              onValueChange={handleStepChange}
              renderContent={renderStepContent}
              scrollRef={scrollRef}
              value={step}
            />
          </ScrollView>
        </KeyboardAvoidingView>

        <TrackUploadOverlay
          created={createdSummary}
          errorMessage={errorMessage}
          onDismissError={() => {
            pendingTrackIdRef.current = null;
            setStage("idle");
            setErrorMessage(null);
            setStep("collaboration");
            setLastStepNumber(4);
            void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
          }}
          onDone={() => {
            resetForm();
            void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
            router.replace("/dashboard/music/tracks" as never);
          }}
          onRetry={() => void runPublish()}
          onUploadAnother={resetForm}
          onViewDetails={() => {
            const createdTrackId = createdSummary?.trackId;

            resetForm();
            void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
            if (createdTrackId) {
              router.push(`/tracks/${createdTrackId}` as never);
            }
          }}
          stage={stage}
          uploadFileName={uploadFileName}
          uploadFileSize={uploadFileSize}
          uploadPercent={uploadPercent}
        />
      </Container>
    </>
  );
}

const styles = StyleSheet.create({
  addDateButton: {
    alignItems: "center",
    alignSelf: "flex-start",
    borderRadius: 12,
    borderStyle: "dashed",
    borderWidth: 1,
    flexDirection: "row",
    gap: 7,
    paddingHorizontal: 12,
    paddingVertical: 9,
  },
  addDateButtonText: { fontSize: 12.5, fontWeight: "700" },
  backButton: {
    alignItems: "center",
    borderRadius: 999,
    borderWidth: 1,
    height: 38,
    justifyContent: "center",
    width: 38,
  },
  checkbox: {
    alignItems: "center",
    borderRadius: 7,
    borderWidth: 1.5,
    height: 24,
    justifyContent: "center",
    marginTop: 1,
    width: 24,
  },
  clearDateButton: { alignSelf: "flex-start" },
  clearDateText: { fontSize: 11.5, fontWeight: "700" },
  content: {
    gap: 16,
    paddingBottom: 56,
    paddingHorizontal: 20,
    paddingTop: 8,
  },
  coverEmpty: {
    alignItems: "center",
    borderRadius: 18,
    borderStyle: "dashed",
    borderWidth: 1.5,
    flexDirection: "row",
    gap: 12,
    padding: 14,
  },
  coverEmptyHint: { fontSize: 11.5, fontWeight: "600", marginTop: 1 },
  coverEmptyIcon: {
    alignItems: "center",
    borderRadius: 14,
    height: 46,
    justifyContent: "center",
    width: 46,
  },
  coverEmptyText: { flex: 1, gap: 2 },
  coverEmptyTitle: { fontSize: 14, fontWeight: "800" },
  coverMeta: { flex: 1, gap: 3 },
  coverMetaText: { fontSize: 12, lineHeight: 17 },
  coverMetaTitle: { fontSize: 14, fontWeight: "800" },
  coverPickerRow: { alignItems: "center", flexDirection: "row", gap: 14 },
  coverPreview: { borderRadius: 16, height: 96, width: 96 },
  dateCard: {
    borderRadius: 16,
    borderWidth: 1,
    gap: 8,
    padding: 14,
  },
  dateLabel: {
    fontSize: 11,
    fontWeight: "700",
    letterSpacing: 0.2,
    textTransform: "uppercase",
  },
  dateRow: {
    alignItems: "center",
    flexDirection: "row",
    justifyContent: "space-between",
  },
  dateValue: { flex: 1, fontSize: 14, fontWeight: "700", paddingRight: 8 },
  descriptionInput: {
    minHeight: 72,
    paddingTop: 12,
  },
  disclosureRow: {
    alignItems: "center",
    flexDirection: "row",
    gap: 8,
  },
  disclosureRowPlain: { justifyContent: "space-between" },
  disclosureText: { flex: 1, fontSize: 13, fontWeight: "700" },
  errorBanner: {
    alignItems: "center",
    borderRadius: 14,
    borderWidth: 1,
    flexDirection: "row",
    gap: 8,
    paddingHorizontal: 14,
    paddingVertical: 11,
  },
  errorBannerText: {
    flex: 1,
    fontSize: 12.5,
    fontWeight: "600",
    lineHeight: 18,
  },
  exclusiveBlock: { gap: 8 },
  fieldBlock: { gap: 10 },
  fieldLabel: {
    fontSize: 11,
    fontWeight: "800",
    letterSpacing: 1.1,
    textTransform: "uppercase",
  },
  flex: { flex: 1 },
  footerActions: { gap: 10 },
  footerBack: { minWidth: 88, paddingHorizontal: 18, paddingVertical: 14 },
  footerNext: { flex: 1, paddingHorizontal: 16, paddingVertical: 15 },
  footerRow: { flexDirection: "row", gap: 10 },
  fullWidth: { width: "100%" },
  headerRow: {
    alignItems: "center",
    flexDirection: "row",
    justifyContent: "space-between",
  },
  helperText: { fontSize: 11.5, lineHeight: 16 },
  iconTile: {
    alignItems: "center",
    backgroundColor: "rgba(184, 163, 255, 0.12)",
    borderRadius: 20,
    height: 62,
    justifyContent: "center",
    width: 62,
  },
  input: {
    borderRadius: 14,
    borderWidth: 1,
    fontSize: 15,
    fontWeight: "600",
    paddingHorizontal: 14,
    paddingVertical: 14,
  },
  linksList: { gap: 12 },
  masterEmpty: {
    alignItems: "center",
    borderRadius: 18,
    borderWidth: 1.5,
    flexDirection: "row",
    gap: 12,
    padding: 14,
  },
  masterEmptyIcon: {
    alignItems: "center",
    borderRadius: 14,
    height: 46,
    justifyContent: "center",
    width: 46,
  },
  masterEmptyTitle: { fontSize: 14, fontWeight: "800" },
  masterMeta: { flex: 1, gap: 3 },
  masterName: { fontSize: 14, fontWeight: "800" },
  masterPlay: {
    alignItems: "center",
    borderRadius: 999,
    height: 42,
    justifyContent: "center",
    width: 42,
  },
  masterRow: {
    alignItems: "center",
    borderRadius: 18,
    borderWidth: 1,
    flexDirection: "row",
    gap: 12,
    padding: 12,
  },
  masterSize: { fontSize: 12, lineHeight: 16 },
  optionCard: {
    alignItems: "flex-start",
    borderRadius: 16,
    borderWidth: 1,
    flexDirection: "row",
    gap: 12,
    padding: 14,
  },
  optionDescription: { fontSize: 11.5, lineHeight: 16, marginTop: 2 },
  optionLabel: { fontSize: 13.5, fontWeight: "800" },
  optionText: { flex: 1 },
  optionalBlock: { gap: 10 },
  optionalDescription: { fontSize: 11.5, lineHeight: 16 },
  optionalLabel: { fontSize: 13, fontWeight: "800" },
  optionalList: { gap: 8 },
  optionalMeta: { flex: 1, gap: 2 },
  optionalRemove: {
    alignItems: "center",
    height: 28,
    justifyContent: "center",
    width: 20,
  },
  optionalRow: {
    alignItems: "center",
    borderRadius: 14,
    borderWidth: 1,
    flexDirection: "row",
    gap: 9,
    paddingHorizontal: 11,
    paddingVertical: 9,
  },
  pageTitle: {
    fontSize: 30,
    fontWeight: "800",
    letterSpacing: -0.6,
  },
  primaryButton: {
    alignItems: "center",
    borderRadius: 15,
    flexDirection: "row",
    gap: 8,
    justifyContent: "center",
    paddingVertical: 16,
  },
  primaryButtonText: { fontSize: 15, fontWeight: "800" },
  radioInner: { borderRadius: 999, height: 10, width: 10 },
  radioOuter: {
    alignItems: "center",
    borderRadius: 999,
    borderWidth: 1.5,
    height: 20,
    justifyContent: "center",
    marginTop: 1,
    width: 20,
  },
  replaceButton: {
    borderRadius: 999,
    borderWidth: 1,
    paddingHorizontal: 11,
    paddingVertical: 7,
  },
  replaceButtonText: { fontSize: 11, fontWeight: "800" },
  rightsRow: { alignItems: "flex-start", flexDirection: "row", gap: 12 },
  rightsText: { flex: 1, fontSize: 13.5, fontWeight: "600", lineHeight: 19.5 },
  sampleNotice: {
    fontSize: 12,
    lineHeight: 17,
    marginTop: 6,
  },
  sampleRow: {
    alignItems: "flex-start",
    flexDirection: "row",
    gap: 10,
  },
  sampleText: {
    flex: 1,
    fontSize: 13.5,
    fontWeight: "600",
    lineHeight: 19,
  },
  secondaryButton: {
    alignItems: "center",
    borderRadius: 15,
    borderWidth: 1,
    flexDirection: "row",
    gap: 8,
    justifyContent: "center",
    paddingVertical: 14,
  },
  secondaryButtonText: { fontSize: 14, fontWeight: "700" },
  settingBlock: {
    borderTopWidth: StyleSheet.hairlineWidth,
    gap: 14,
    paddingTop: 16,
  },
  settingDescription: { fontSize: 11.5, lineHeight: 16, marginTop: 2 },
  settingLink: { fontSize: 12, fontWeight: "700", marginTop: 4 },
  settingRow: {
    alignItems: "center",
    borderTopWidth: StyleSheet.hairlineWidth,
    flexDirection: "row",
    gap: 14,
    paddingTop: 16,
  },
  settingRowCompact: { paddingTop: 0 },
  settingRowNoBorder: {
    alignItems: "center",
    flexDirection: "row",
    gap: 14,
  },
  settingSubTitle: { fontSize: 13, fontWeight: "700" },
  settingText: { flex: 1 },
  settingTitle: { fontSize: 13.5, fontWeight: "800" },
  signedOutCard: {
    alignItems: "center",
    borderRadius: 24,
    borderWidth: 1,
    gap: 12,
    padding: 24,
    width: "100%",
  },
  signedOutText: { fontSize: 13.5, lineHeight: 19, textAlign: "center" },
  signedOutTitle: {
    fontSize: 20,
    fontWeight: "800",
    letterSpacing: -0.4,
    textAlign: "center",
  },
  signedOutWrap: {
    flex: 1,
    justifyContent: "center",
    padding: 20,
  },
  stepPill: {
    borderRadius: 999,
    borderWidth: 1,
    paddingHorizontal: 12,
    paddingVertical: 7,
  },
  stepPillText: { fontSize: 11.5, fontWeight: "700", letterSpacing: 0.2 },
  subLabel: {
    fontSize: 10.5,
    fontWeight: "800",
    letterSpacing: 0.9,
    textTransform: "uppercase",
  },
  subPanel: {
    gap: 10,
    paddingLeft: 12,
  },
  subToggleRow: {
    alignItems: "center",
    flexDirection: "row",
    gap: 12,
  },
  subToggles: {
    borderLeftWidth: 2,
    gap: 12,
    marginLeft: 2,
    paddingLeft: 12,
  },
});
