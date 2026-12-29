/* oxlint-disable one-var, sort-vars, complexity, react/purity, react/set-state-in-effect, react-hooks/exhaustive-deps, no-void, no-nested-ternary */
/* eslint-disable one-var, sort-vars, complexity, react/purity, react/set-state-in-effect, react-hooks/exhaustive-deps, no-void, no-nested-ternary */
import { Ionicons } from "@expo/vector-icons";
import DateTimePicker from "@react-native-community/datetimepicker";
import {
  EP_LIMITS,
  PROJECT_MIN_TRACK_COUNT,
  formatRuntimeMs,
  getEpLimitIssue,
} from "@soundkit/env/release-rules";
import * as DocumentPicker from "expo-document-picker";
import * as Haptics from "expo-haptics";
import { Image } from "expo-image";
import * as ImagePicker from "expo-image-picker";
import { Stack, router } from "expo-router";
import { useEffect, useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  KeyboardAvoidingView,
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
import { ProjectUploadOverlay } from "@/components/projects/project-upload-overlay";
import type {
  CreatedProjectSummary,
  ProjectSubmitStage,
} from "@/components/projects/project-upload-overlay";
import { MEDIA_BASE_URL } from "@/lib/api";
import { probeAudioDurationMs } from "@/lib/audio-duration-probe";
import { authClient } from "@/lib/auth-client";
import { NAV_THEME } from "@/lib/constants";
import {
  DEFAULT_PROJECT_TYPE,
  PHYSICAL_CD_RULES,
  PHYSICAL_VINYL_RULES,
  PROJECT_TYPE_OPTIONS,
  buildCreateProjectBody,
  buildPhysicalReleases,
  buildProjectTrackReleasePlan,
  buildSettleProjectBody,
  calculatePhysicalArtistEarningsCents,
  clampPhysicalPriceCents,
  projectTypeLabel,
  resolveProjectReleaseState,
} from "@/lib/project-upload-protocol";
import type {
  ProjectReleaseMode,
  ProjectReleaseState,
  ProjectTypeValue,
  ProjectVisibility,
} from "@/lib/project-upload-protocol";
import {
  NativeApiError,
  fetchProjectDetail,
  useArtistDefaultGenreQuery,
  useCreateProjectMutation,
  useDashboardTracksQuery,
  useFinalizeTrackUploadMutation,
  useGenresQuery,
  useMeEntitlementsQuery,
  useUpdateProjectMutation,
} from "@/lib/soundkit-api";
import { resolveFileSize, uploadTrackFile } from "@/lib/track-upload";
import {
  TRACK_GENRES,
  buildFinalizeUploadBody,
  ensureCreatorPerformerCredit,
  formatFileSize,
  resolveCreationGenre,
  resolveGenreOption,
} from "@/lib/track-upload-protocol";
import type { TrackListeningAccess } from "@/lib/track-upload-protocol";
import { useColorScheme } from "@/lib/use-color-scheme";

interface PickedFile {
  readonly mimeType: string;
  readonly name: string;
  readonly size: number;
  readonly uri: string;
}

interface NewProjectTrack {
  readonly durationMs: number | null;
  readonly file: PickedFile;
  readonly id: string;
  readonly genre: string;
  readonly title: string;
}

type ProjectStepId = "collaboration" | "distribution" | "identity" | "tracks";

const AUDIO_MIME_TYPES: Record<string, string> = {
    aif: "audio/aiff",
    aiff: "audio/aiff",
    flac: "audio/flac",
    m4a: "audio/mp4",
    mp3: "audio/mpeg",
    ogg: "audio/ogg",
    wav: "audio/wav",
  },
  IMAGE_MIME_TYPES: Record<string, string> = {
    heic: "image/heic",
    jpeg: "image/jpeg",
    jpg: "image/jpeg",
    png: "image/png",
    webp: "image/webp",
  },
  STEP_IDS: readonly ProjectStepId[] = [
    "identity",
    "tracks",
    "distribution",
    "collaboration",
  ],
  MIN_PROJECT_TRACKS = PROJECT_MIN_TRACK_COUNT.album,
  getExtension = (name: string) =>
    name.includes(".") ? (name.split(".").pop()?.toLowerCase() ?? "") : "",
  stripExtension = (name: string) =>
    name
      .replace(/\.[^.]+$/u, "")
      .replaceAll(/[_-]+/gu, " ")
      .trim(),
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
  defaultReleaseAt = () => {
    const future = new Date();
    future.setDate(future.getDate() + 7);
    future.setHours(12, 0, 0, 0);
    return future;
  },
  pressOpacity = (isDisabled: boolean, isPressed: boolean) => {
    if (isDisabled) {
      return 0.6;
    }

    return isPressed ? 0.85 : 1;
  },
  parseDollarInput = (value: string, fallbackCents: number) => {
    const parsed = Number(value);

    return Number.isFinite(parsed) && parsed > 0
      ? Math.round(parsed * 100)
      : fallbackCents;
  };

/** Shared native New Project creation flow, wired at both dashboard routes. */
export function NewProjectScreen() {
  const { colorScheme } = useColorScheme(),
    isDark = colorScheme === "dark",
    theme = isDark ? NAV_THEME.dark : NAV_THEME.light,
    { data: session, isPending: sessionPending } = authClient.useSession(),
    signedIn = Boolean(session?.user),
    genresQuery = useGenresQuery(),
    artistGenreQuery = useArtistDefaultGenreQuery(signedIn),
    entitlementsQuery = useMeEntitlementsQuery(signedIn),
    isPremium = entitlementsQuery.data?.isPremium === true,
    tracksQuery = useDashboardTracksQuery(signedIn),
    libraryTracks = tracksQuery.data ?? [],
    createProjectMutation = useCreateProjectMutation(),
    updateProjectMutation = useUpdateProjectMutation(),
    finalizeMutation = useFinalizeTrackUploadMutation();

  const scrollRef = useRef<ScrollView>(null),
    newTrackCounterRef = useRef(0),
    pendingProjectRef = useRef<{
      coverKey: string | null;
      id: string;
      newTrackIds: string[];
      slug: string | null;
    } | null>(null);

  const [lastStepNumber, setLastStepNumber] = useState(1),
    [step, setStep] = useState<null | ProjectStepId>("identity"),
    [cover, setCover] = useState<PickedFile | null>(null),
    [name, setName] = useState(""),
    [projectType, setProjectType] =
      useState<ProjectTypeValue>(DEFAULT_PROJECT_TYPE),
    [genre, setGenre] = useState<null | string>(null),
    [description, setDescription] = useState(""),
    [newTracks, setNewTracks] = useState<NewProjectTrack[]>([]),
    [selectedTrackIds, setSelectedTrackIds] = useState<string[]>([]),
    [libraryOpen, setLibraryOpen] = useState(false),
    [visibility, setVisibility] = useState<ProjectVisibility>("unlisted"),
    [releaseMode, setReleaseMode] = useState<ProjectReleaseMode>("now"),
    [releaseAt, setReleaseAt] = useState<Date>(defaultReleaseAt),
    [sellProject, setSellProject] = useState(false),
    [samplesCleared, setSamplesCleared] = useState(false),
    [priceText, setPriceText] = useState("9.99"),
    [listeningAccess, setListeningAccess] =
      useState<TrackListeningAccess>("public"),
    [cdEnabled, setCdEnabled] = useState(false),
    [cdPriceText, setCdPriceText] = useState("15.00"),
    [vinylEnabled, setVinylEnabled] = useState(false),
    [vinylPriceText, setVinylPriceText] = useState("55.00"),
    [credits, setCredits] = useState<CreditEntry[]>([]),
    [rightsAccepted, setRightsAccepted] = useState(false),
    [formError, setFormError] = useState<string | null>(null),
    [errorStepId, setErrorStepId] = useState<null | ProjectStepId>(null),
    [stage, setStage] = useState<ProjectSubmitStage>("idle"),
    [uploadPercent, setUploadPercent] = useState(0),
    [uploadFileName, setUploadFileName] = useState(""),
    [uploadTrackIndex, setUploadTrackIndex] = useState(0),
    [uploadTrackCount, setUploadTrackCount] = useState(0),
    [errorMessage, setErrorMessage] = useState<string | null>(null),
    [createdSummary, setCreatedSummary] =
      useState<CreatedProjectSummary | null>(null),
    busy =
      stage === "preparing" ||
      stage === "uploading" ||
      stage === "finalizing_upload",
    minReleaseDate = new Date(Date.now() + 60 * 60 * 1000),
    genreOptions = useMemo(() => {
      const names = (genresQuery.data ?? [])
          .map((item) => item.name?.trim())
          .filter((itemName): itemName is string => Boolean(itemName)),
        unique = [...new Set(names)];

      return unique.length > 0 ? unique : [...TRACK_GENRES];
    }, [genresQuery.data]),
    resolvedGenre = resolveCreationGenre(
      genre,
      artistGenreQuery.data?.genre,
      genreOptions
    ),
    isListed = visibility === "listed",
    isScheduledRelease = isListed && releaseMode === "scheduled",
    releaseState: ProjectReleaseState = resolveProjectReleaseState({
      releaseDate: releaseMode === "scheduled" ? releaseAt : null,
      releaseMode,
      visibility,
    }),
    totalTrackCount = newTracks.length + selectedTrackIds.length,
    stepIndex = step ? STEP_IDS.indexOf(step) : -1,
    stepNumber = stepIndex >= 0 ? stepIndex + 1 : lastStepNumber,
    cdPriceCents = clampPhysicalPriceCents({
      cents: parseDollarInput(cdPriceText, PHYSICAL_CD_RULES.defaultCents),
      format: "cd",
    }),
    vinylPriceCents = clampPhysicalPriceCents({
      cents: parseDollarInput(
        vinylPriceText,
        PHYSICAL_VINYL_RULES.defaultCents
      ),
      format: "vinyl_12",
    }),
    cdEarningsCents = calculatePhysicalArtistEarningsCents({
      format: "cd",
      retailCents: cdPriceCents,
    }),
    vinylEarningsCents = calculatePhysicalArtistEarningsCents({
      format: "vinyl_12",
      retailCents: vinylPriceCents,
    }),
    projectPriceCents = parseDollarInput(priceText, 999),
    selectedLibraryTracks = libraryTracks.filter((track) =>
      selectedTrackIds.includes(track.id)
    ),
    projectTrackDurations = [
      ...selectedLibraryTracks.map((track) => track.durationMs ?? null),
      ...newTracks.map((track) => track.durationMs),
    ],
    epLimitIssue = getEpLimitIssue({
      durationsMs: projectTrackDurations,
      projectType,
    }),
    totalRuntimeMs = projectTrackDurations.reduce<number>(
      (total, durationMs) =>
        total + (typeof durationMs === "number" ? durationMs : 0),
      0
    ),
    hasUnknownDuration = projectTrackDurations.some(
      (durationMs) => typeof durationMs !== "number" || durationMs <= 0
    ),
    libraryTracksUnclearSamples = selectedLibraryTracks.some(
      (track) => track.samplesCleared !== true
    ),
    projectSamplesCleared = samplesCleared && !libraryTracksUnclearSamples;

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

  const failWith = (stepId: ProjectStepId, message: string) => {
    setFormError(message);
    setErrorStepId(stepId);
    setStep(stepId);
    void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error);
  };

  const resetForm = () => {
    pendingProjectRef.current = null;
    setCover(null);
    setName("");
    setProjectType(DEFAULT_PROJECT_TYPE);
    setGenre(null);
    setDescription("");
    setNewTracks([]);
    setSelectedTrackIds([]);
    setLibraryOpen(false);
    setVisibility("unlisted");
    setReleaseMode("now");
    setReleaseAt(defaultReleaseAt());
    setSellProject(false);
    setSamplesCleared(false);
    setPriceText("9.99");
    setListeningAccess("public");
    setCdEnabled(false);
    setCdPriceText("15.00");
    setVinylEnabled(false);
    setVinylPriceText("55.00");
    setCredits(ensureCreatorPerformerCredit([], session?.user ?? null));
    setRightsAccepted(false);
    setFormError(null);
    setErrorStepId(null);
    setStage("idle");
    setUploadPercent(0);
    setUploadFileName("");
    setUploadTrackIndex(0);
    setUploadTrackCount(0);
    setErrorMessage(null);
    setCreatedSummary(null);
    setStep("identity");
    setLastStepNumber(1);
    scrollRef.current?.scrollTo({ animated: false, y: 0 });
  };

  const handleStepChange = (nextStep: null | string) => {
    if (nextStep) {
      clearError();
      const nextIndex = STEP_IDS.indexOf(nextStep as ProjectStepId);

      if (nextIndex !== -1) {
        setLastStepNumber(nextIndex + 1);
      }
    }
    setStep(nextStep as null | ProjectStepId);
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
        "identity",
        "Couldn't open your photo library. Check Photos access and try again."
      );
    }
  };

  const pickNewTracks = async () => {
    if (busy) {
      return;
    }

    try {
      const result = await DocumentPicker.getDocumentAsync({
        copyToCacheDirectory: true,
        multiple: true,
        type: ["audio/*"],
      });

      if (result.canceled || !result.assets || result.assets.length === 0) {
        return;
      }

      const additions: NewProjectTrack[] = [];

      for (const asset of result.assets) {
        const size = resolveFileSize(asset.uri, asset.size);

        if (size <= 0) {
          continue;
        }

        newTrackCounterRef.current += 1;
        const durationMs = await probeAudioDurationMs(asset.uri);

        additions.push({
          durationMs,
          file: {
            mimeType: resolveAudioMimeType(asset.name, asset.mimeType),
            name: asset.name,
            size,
            uri: asset.uri,
          },
          genre: resolvedGenre,
          id: `new-track-${newTrackCounterRef.current}`,
          title: stripExtension(asset.name) || asset.name,
        });
      }

      if (additions.length === 0) {
        failWith(
          "tracks",
          "That audio file looks empty. Pick a different file."
        );
        return;
      }

      setNewTracks((current) => [...current, ...additions]);
      clearError();
      void Haptics.selectionAsync();
    } catch {
      failWith("tracks", "Couldn't open your files. Please try again.");
    }
  };

  const updateNewTrack = (
    id: string,
    patch: Partial<Pick<NewProjectTrack, "genre" | "title">>
  ) => {
    setNewTracks((current) =>
      current.map((track) => (track.id === id ? { ...track, ...patch } : track))
    );
  };

  const removeNewTrack = (id: string) => {
    setNewTracks((current) => current.filter((track) => track.id !== id));
    void Haptics.selectionAsync();
  };

  const toggleLibraryTrack = (trackId: string) => {
    const alreadySelected = selectedTrackIds.includes(trackId);

    if (!alreadySelected) {
      const track = libraryTracks.find((item) => item.id === trackId);

      if (track && track.samplesCleared !== true) {
        // Selecting a track with uncleared samples makes the project
        // unsellable, so turn sales off and reset sale-only access.
        setSellProject(false);
        setListeningAccess("public");
      }
    }

    setSelectedTrackIds((current) =>
      current.includes(trackId)
        ? current.filter((id) => id !== trackId)
        : [...current, trackId]
    );
    clearError();
    void Haptics.selectionAsync();
  };

  const updateSamplesCleared = (next: boolean) => {
    setSamplesCleared(next);
    if (!next) {
      setSellProject(false);
      setListeningAccess("public");
    }
    void Haptics.selectionAsync();
  };

  const validateIdentity = () => {
    if (!name.trim()) {
      failWith("identity", "Add a project name to continue.");
      return false;
    }
    if (!resolvedGenre.trim()) {
      failWith("identity", "Choose a primary genre to continue.");
      return false;
    }
    if (isListed && !cover) {
      failWith(
        "identity",
        "Listed projects need cover artwork. Add a cover or switch to Unlisted."
      );
      return false;
    }

    return true;
  };

  const validateTracks = () => {
    if (newTracks.some((track) => !track.title.trim())) {
      failWith("tracks", "Every new track needs a title.");
      return false;
    }
    if (newTracks.some((track) => !track.genre.trim())) {
      failWith("tracks", "Every new track needs a genre.");
      return false;
    }
    if (projectType === "ep") {
      const epMessage = epLimitIssue?.message;

      if (epMessage) {
        failWith("tracks", epMessage);
        return false;
      }
    } else if (totalTrackCount < MIN_PROJECT_TRACKS) {
      failWith(
        "tracks",
        "Projects need at least two songs. Add or select more tracks."
      );
      return false;
    }

    return true;
  };

  const runCreateProject = async () => {
    const validIdentity = validateIdentity(),
      validTracks = validateTracks();

    if (!validIdentity || !validTracks) {
      return;
    }
    if (!rightsAccepted) {
      failWith(
        "collaboration",
        "Confirm you own or control the rights to every song in this project."
      );
      return;
    }

    clearError();
    setErrorMessage(null);
    setUploadPercent(0);
    setUploadTrackCount(newTracks.length);
    setUploadTrackIndex(0);

    const trimmedName = name.trim(),
      trimmedDescription = description.trim(),
      release = releaseState;

    try {
      setStage("preparing");

      let pending = pendingProjectRef.current;

      if (!pending) {
        let coverKey: string | null = null;

        if (cover) {
          setUploadFileName(cover.name);
          const uploadedCover = await uploadTrackFile({
            file: {
              name: cover.name,
              size: cover.size,
              type: cover.mimeType,
              uri: cover.uri,
            },
            route: "media",
          });

          coverKey = uploadedCover.key;
        }

        const created = await createProjectMutation.mutateAsync(
          buildCreateProjectBody({
            collaborators: credits,
            coverObjectKey: coverKey,
            description: trimmedDescription,
            genre: resolvedGenre,
            isForSale: sellProject && projectSamplesCleared,
            listeningAccess,
            newTracks: newTracks.map((track) => ({
              durationMs: track.durationMs,
              fileUri: track.file.uri,
              genre: track.genre || resolvedGenre,
              samplesCleared,
              title: track.title,
            })),
            physicalReleases: buildPhysicalReleases({
              cdEnabled: isPremium && cdEnabled,
              cdPriceCents,
              vinylEnabled: isPremium && vinylEnabled,
              vinylPriceCents,
            }),
            priceCents: projectPriceCents,
            projectType,
            release,
            title: trimmedName,
            trackIds: selectedTrackIds,
          })
        );

        pending = {
          coverKey,
          id: created.id,
          newTrackIds: [],
          slug:
            typeof (created as { slug?: string | null }).slug === "string"
              ? ((created as { slug?: string | null }).slug ?? null)
              : null,
        };
        pendingProjectRef.current = pending;
      }

      if (newTracks.length > 0 && pending.newTrackIds.length === 0) {
        const detail = await fetchProjectDetail(pending.id),
          projectTracks = detail.tracks.filter(
            (track) => !selectedTrackIds.includes(track.id)
          );

        if (projectTracks.length < newTracks.length) {
          setErrorMessage(
            "We couldn't find the tracks you added. Please try again."
          );
          setStage("error");
          void Haptics.notificationAsync(
            Haptics.NotificationFeedbackType.Error
          );
          return;
        }

        pending.newTrackIds = projectTracks
          .slice(0, newTracks.length)
          .map((track) => track.id);
      }

      for (const [index, track] of newTracks.entries()) {
        const projectTrackId = pending.newTrackIds[index];

        if (!projectTrackId) {
          continue;
        }

        setUploadFileName(track.title || track.file.name);
        setUploadTrackIndex(index + 1);
        setUploadTrackCount(newTracks.length);
        setUploadPercent(0);
        setStage("uploading");

        const uploadedMaster = await uploadTrackFile({
          file: {
            name: track.file.name,
            size: track.file.size,
            type: track.file.mimeType,
            uri: track.file.uri,
          },
          metadata: { trackId: projectTrackId },
          onProgress: (fraction) => {
            const scaled = Math.max(0.01, Math.min(1, fraction));

            setUploadPercent(Math.round(scaled * 100));
          },
          route: "track-source",
        });

        await finalizeMutation.mutateAsync({
          body: buildFinalizeUploadBody({
            master: {
              durationMs: track.durationMs ?? undefined,
              fileName: uploadedMaster.name,
              mimeType: uploadedMaster.type,
              objectKey: uploadedMaster.key,
              sizeBytes: uploadedMaster.size,
            },
            mediaBaseUrl: MEDIA_BASE_URL,
            settlement: {
              enrichLyrics: true,
              release: buildProjectTrackReleasePlan(release),
              requireCoverArt: false,
            },
          }),
          trackId: projectTrackId,
        });
        setUploadPercent(100);
      }

      setStage("finalizing_upload");

      let settledSlug = pending.slug,
        shouldIncludeReleaseRequest = true;

      const settlePayload = (includeReleaseRequest: boolean) =>
        updateProjectMutation.mutateAsync({
          body: buildSettleProjectBody({
            coverObjectKey: pending.coverKey,
            description: trimmedDescription,
            genre: resolvedGenre,
            includeReleaseRequest,
            projectType,
            release,
            title: trimmedName,
          }),
          projectId: pending.id,
        });

      // Listed projects can be requested before processing has produced
      // streaming versions. Save artwork and metadata without the release
      // request, then let the project publish once every track is playable.
      const firstSettled = await settlePayload(true).catch((settleError) => {
        if (
          release.isListed &&
          settleError instanceof NativeApiError &&
          settleError.status === 409
        ) {
          shouldIncludeReleaseRequest = false;
          return null;
        }

        throw settleError;
      });
      const settledProject =
        firstSettled ?? (await settlePayload(shouldIncludeReleaseRequest));

      settledSlug =
        typeof (settledProject as { slug?: string | null }).slug === "string"
          ? ((settledProject as { slug?: string | null }).slug ?? settledSlug)
          : settledSlug;

      const isScheduled = release.status === "scheduled";

      setCreatedSummary({
        coverUri: cover?.uri ?? null,
        genre: resolvedGenre,
        id: pending.id,
        isListed: release.isListed,
        isScheduled,
        scheduledLabel: isScheduled ? formatReleaseDate(releaseAt) : null,
        slug: settledSlug,
        title: trimmedName,
        trackCount: totalTrackCount,
        typeLabel: projectTypeLabel(projectType),
      });
      pendingProjectRef.current = null;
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
                  name="albums-outline"
                  size={28}
                />
              </View>
              <Text style={[styles.signedOutTitle, { color: theme.text }]}>
                Sign in to create projects
              </Text>
              <Text style={[styles.signedOutText, { color: theme.mutedText }]}>
                Sign in with your artist account to build an album, EP, or
                mixtape from your tracks.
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

  const identityComplete =
      name.trim().length > 0 && (!isListed || Boolean(cover)),
    tracksComplete =
      projectType === "ep"
        ? epLimitIssue === null
        : totalTrackCount >= MIN_PROJECT_TRACKS,
    collaborationComplete = rightsAccepted,
    typeLabel = projectTypeLabel(projectType),
    projectIsForSale = sellProject && projectSamplesCleared,
    releaseSummary = isScheduledRelease
      ? `Scheduled · ${formatReleaseDate(releaseAt)}`
      : isListed
        ? projectIsForSale
          ? `Listed · Release now · $${(projectPriceCents / 100).toFixed(2)}`
          : "Listed · Release now"
        : "Unlisted",
    stepItems: StepAccordionItem[] = [
      {
        completed: identityComplete,
        emptySubtitle: "Cover art, name, type, and genre",
        icon: "albums-outline",
        id: "identity",
        summary: identityComplete ? `${name.trim()} · ${typeLabel}` : null,
        title: "Project Details",
      },
      {
        completed: tracksComplete,
        emptySubtitle: "Add new tracks or pick from your library",
        icon: "list-outline",
        id: "tracks",
        summary:
          totalTrackCount > 0
            ? `${totalTrackCount} ${totalTrackCount === 1 ? "track" : "tracks"} selected`
            : null,
        title: "Tracklist",
      },
      {
        completed: true,
        emptySubtitle: "Visibility, pricing, and physical editions",
        icon: "pricetag-outline",
        id: "distribution",
        summary: releaseSummary,
        title: "Release Plan",
      },
      {
        completed: collaborationComplete,
        emptySubtitle: "Collaborators and rights",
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

  const renderErrorBanner = (stepId: ProjectStepId) =>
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
    description: cardDescription,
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
        clearError();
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
          { borderColor: selected ? theme.primary : theme.mutedText },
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
          {cardDescription}
        </Text>
      </View>
    </Pressable>
  );

  const renderFooter = ({
    backLabel,
    backTo,
    disabled = false,
    nextLabel,
    onNext,
  }: {
    backLabel?: string;
    backTo?: ProjectStepId;
    disabled?: boolean;
    nextLabel: string;
    onNext: () => void;
  }) => (
    <View style={styles.footerRow}>
      {backTo ? (
        <Pressable
          accessibilityRole="button"
          disabled={busy}
          onPress={() => handleStepChange(backTo)}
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
            {backLabel ?? "Back"}
          </Text>
        </Pressable>
      ) : null}
      <Pressable
        accessibilityRole="button"
        disabled={disabled || busy}
        onPress={onNext}
        style={({ pressed }) => [
          styles.primaryButton,
          styles.footerNext,
          {
            backgroundColor: theme.primary,
            opacity: pressOpacity(disabled || busy, pressed),
          },
        ]}
      >
        {disabled && nextLabel === "Create Project" ? (
          <ActivityIndicator color={theme.primaryForeground} size="small" />
        ) : null}
        <Text
          style={[styles.primaryButtonText, { color: theme.primaryForeground }]}
        >
          {nextLabel}
        </Text>
        {nextLabel === "Create Project" ? (
          <Ionicons
            color={theme.primaryForeground}
            name="checkmark-circle"
            size={17}
          />
        ) : (
          <Ionicons
            color={theme.primaryForeground}
            name="arrow-forward"
            size={16}
          />
        )}
      </Pressable>
    </View>
  );

  const renderStepContent = (stepId: string) => {
    if (stepId === "identity") {
      return (
        <>
          <View style={styles.fieldBlock}>
            <Text style={[styles.fieldLabel, { color: theme.mutedText }]}>
              Cover Art{isListed ? " *" : ""}
            </Text>
            {cover ? (
              <Pressable
                accessibilityLabel="Change project cover"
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
                  accessibilityLabel="Add project cover"
                  accessibilityRole="button"
                  onPress={() => void pickCover()}
                  style={({ pressed }) => [
                    styles.coverEmpty,
                    {
                      backgroundColor: theme.muted,
                      borderColor:
                        errorStepId === "identity" && isListed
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
                  Square image (JPG or PNG). Required if Listed.
                </Text>
              </>
            )}
          </View>

          <View style={styles.fieldBlock}>
            <Text style={[styles.fieldLabel, { color: theme.mutedText }]}>
              Project Name <Text style={{ color: theme.destructive }}>*</Text>
            </Text>
            <TextInput
              accessibilityLabel="Project name"
              autoCapitalize="words"
              autoCorrect={false}
              editable={!busy}
              maxLength={80}
              onChangeText={(value) => {
                setName(value);
                clearError();
              }}
              placeholder="e.g. Late Night Sessions"
              placeholderTextColor={theme.mutedText}
              returnKeyType="done"
              selectionColor={theme.primary}
              style={[
                styles.input,
                {
                  backgroundColor: theme.muted,
                  borderColor:
                    errorStepId === "identity" && !name.trim()
                      ? "rgba(224, 93, 77, 0.6)"
                      : theme.border,
                  color: theme.text,
                },
              ]}
              value={name}
            />
          </View>

          <View style={styles.fieldBlock}>
            <Text style={[styles.fieldLabel, { color: theme.mutedText }]}>
              Project Type <Text style={{ color: theme.destructive }}>*</Text>
            </Text>
            <View style={styles.chipWrap}>
              {PROJECT_TYPE_OPTIONS.map((option) => {
                const selected = projectType === option.value;

                return (
                  <Pressable
                    accessibilityRole="radio"
                    accessibilityState={{ checked: selected }}
                    key={option.value}
                    onPress={() => {
                      setProjectType(option.value);
                      void Haptics.selectionAsync();
                    }}
                    style={({ pressed }) => [
                      styles.typePill,
                      {
                        backgroundColor: selected
                          ? "rgba(184, 163, 255, 0.16)"
                          : theme.muted,
                        borderColor: selected ? theme.primary : theme.border,
                        opacity: pressed ? 0.82 : 1,
                      },
                    ]}
                  >
                    <Text
                      style={[
                        styles.typePillText,
                        { color: selected ? theme.primary : theme.mutedText },
                      ]}
                    >
                      {option.label}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
            <Text style={[styles.helperText, { color: theme.mutedText }]}>
              {projectType === "ep"
                ? "An EP holds 2 to 7 tracks and up to 35 minutes. Choose Mixtape or Album for anything longer."
                : "Albums, mixtapes, and singles have no track count or length limit."}
            </Text>
          </View>

          <View style={styles.fieldBlock}>
            <Text style={[styles.fieldLabel, { color: theme.mutedText }]}>
              Primary Genre <Text style={{ color: theme.destructive }}>*</Text>
            </Text>
            <SelectField
              accessibilityLabel="Primary Genre"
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
              accessibilityLabel="Project description"
              editable={!busy}
              maxLength={500}
              multiline
              numberOfLines={3}
              onChangeText={setDescription}
              placeholder="Optional notes about this project"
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

          {renderErrorBanner("identity")}

          {renderFooter({
            nextLabel: "Next: Tracklist",
            onNext: () => {
              if (validateIdentity()) {
                handleStepChange("tracks");
              }
            },
          })}
        </>
      );
    }

    if (stepId === "tracks") {
      return (
        <>
          <View style={styles.fieldBlock}>
            <Text style={[styles.fieldLabel, { color: theme.mutedText }]}>
              Upload New Tracks
            </Text>
            {newTracks.length > 0 ? (
              <View style={styles.trackCardList}>
                {newTracks.map((track) => (
                  <View
                    key={track.id}
                    style={[
                      styles.trackCard,
                      {
                        backgroundColor: theme.muted,
                        borderColor: "rgba(184, 163, 255, 0.32)",
                      },
                    ]}
                  >
                    <View style={styles.trackCardHeader}>
                      <View
                        style={[
                          styles.trackFileIcon,
                          { backgroundColor: "rgba(184, 163, 255, 0.14)" },
                        ]}
                      >
                        <Ionicons
                          color={theme.primary}
                          name="musical-notes"
                          size={14}
                        />
                      </View>
                      <Text
                        ellipsizeMode="middle"
                        numberOfLines={1}
                        style={[
                          styles.trackFileName,
                          { color: theme.mutedText },
                        ]}
                      >
                        {track.file.name} · {formatFileSize(track.file.size)}
                      </Text>
                      <Pressable
                        accessibilityLabel={`Remove ${track.title || track.file.name}`}
                        accessibilityRole="button"
                        hitSlop={8}
                        onPress={() => removeNewTrack(track.id)}
                        style={({ pressed }) => [
                          styles.trackRemove,
                          { opacity: pressed ? 0.6 : 1 },
                        ]}
                      >
                        <Ionicons
                          color={theme.mutedText}
                          name="close"
                          size={16}
                        />
                      </Pressable>
                    </View>
                    <TextInput
                      accessibilityLabel="Track title"
                      autoCapitalize="words"
                      autoCorrect={false}
                      maxLength={80}
                      onChangeText={(value) =>
                        updateNewTrack(track.id, { title: value })
                      }
                      placeholder="Track title"
                      placeholderTextColor={theme.mutedText}
                      selectionColor={theme.primary}
                      style={[
                        styles.trackInput,
                        {
                          backgroundColor: theme.card,
                          borderColor: theme.border,
                          color: theme.text,
                        },
                      ]}
                      value={track.title}
                    />
                    <SelectField
                      accessibilityLabel="Track genre"
                      compact
                      disabled={busy}
                      onChange={(value) =>
                        updateNewTrack(track.id, { genre: value })
                      }
                      options={genreOptions}
                      sheetTitle="Choose genre"
                      value={resolveGenreOption(track.genre, genreOptions)}
                    />
                  </View>
                ))}
              </View>
            ) : null}
            <Pressable
              accessibilityLabel="Upload new tracks"
              accessibilityRole="button"
              onPress={() => void pickNewTracks()}
              style={({ pressed }) => [
                styles.uploadEmpty,
                {
                  backgroundColor: theme.muted,
                  borderColor: theme.border,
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
                <Ionicons
                  color={theme.primary}
                  name="cloud-upload-outline"
                  size={20}
                />
              </View>
              <View style={styles.coverEmptyText}>
                <Text style={[styles.coverEmptyTitle, { color: theme.text }]}>
                  {newTracks.length > 0
                    ? "Add more tracks"
                    : "Choose audio files"}
                </Text>
                <Text
                  style={[styles.coverEmptyHint, { color: theme.mutedText }]}
                >
                  WAV preferred (MP3, AIFF, FLAC)
                </Text>
              </View>
            </Pressable>
          </View>

          <View style={styles.fieldBlock}>
            <Pressable
              accessibilityLabel="Add from your library"
              accessibilityRole="button"
              accessibilityState={{ expanded: libraryOpen }}
              onPress={() => {
                setLibraryOpen((open) => !open);
                void Haptics.selectionAsync();
              }}
              style={({ pressed }) => [
                styles.libraryToggle,
                {
                  backgroundColor: theme.muted,
                  borderColor: theme.border,
                  opacity: pressed ? 0.85 : 1,
                },
              ]}
            >
              <Ionicons
                color={theme.primary}
                name="library-outline"
                size={17}
              />
              <Text style={[styles.libraryToggleText, { color: theme.text }]}>
                Add from your library
              </Text>
              {selectedTrackIds.length > 0 ? (
                <View
                  style={[
                    styles.countPill,
                    { backgroundColor: "rgba(184, 163, 255, 0.16)" },
                  ]}
                >
                  <Text
                    style={[styles.countPillText, { color: theme.primary }]}
                  >
                    {selectedTrackIds.length} selected
                  </Text>
                </View>
              ) : null}
              <Ionicons
                color={theme.mutedText}
                name={libraryOpen ? "chevron-up" : "chevron-down"}
                size={16}
              />
            </Pressable>

            {libraryOpen ? (
              <View
                style={[
                  styles.libraryList,
                  { backgroundColor: theme.muted, borderColor: theme.border },
                ]}
              >
                {tracksQuery.isLoading ? (
                  <View style={styles.libraryState}>
                    <ActivityIndicator color={theme.primary} size="small" />
                    <Text
                      style={[
                        styles.libraryStateText,
                        { color: theme.mutedText },
                      ]}
                    >
                      Loading your tracks...
                    </Text>
                  </View>
                ) : null}
                {!tracksQuery.isLoading && tracksQuery.isError ? (
                  <Text
                    style={[
                      styles.libraryStateText,
                      { color: theme.destructive },
                    ]}
                  >
                    Couldn&apos;t load your tracks.
                  </Text>
                ) : null}
                {!tracksQuery.isLoading &&
                !tracksQuery.isError &&
                libraryTracks.length === 0 ? (
                  <Text
                    style={[
                      styles.libraryStateText,
                      { color: theme.mutedText },
                    ]}
                  >
                    No tracks in your library yet.
                  </Text>
                ) : null}
                {libraryTracks.map((track) => {
                  const selected = selectedTrackIds.includes(track.id);

                  return (
                    <Pressable
                      accessibilityRole="checkbox"
                      accessibilityState={{ checked: selected }}
                      key={track.id}
                      onPress={() => toggleLibraryTrack(track.id)}
                      style={({ pressed }) => [
                        styles.libraryRow,
                        {
                          backgroundColor: selected
                            ? "rgba(184, 163, 255, 0.10)"
                            : "transparent",
                          opacity: pressed ? 0.8 : 1,
                        },
                      ]}
                    >
                      <View
                        style={[
                          styles.libraryCheckbox,
                          {
                            backgroundColor: selected
                              ? theme.primary
                              : "transparent",
                            borderColor: selected
                              ? theme.primary
                              : theme.border,
                          },
                        ]}
                      >
                        {selected ? (
                          <Ionicons
                            color={theme.primaryForeground}
                            name="checkmark"
                            size={13}
                          />
                        ) : null}
                      </View>
                      <Text
                        numberOfLines={1}
                        style={[
                          styles.libraryTrackTitle,
                          { color: theme.text },
                        ]}
                      >
                        {track.title}
                      </Text>
                      <View
                        style={[
                          styles.genreBadge,
                          { borderColor: theme.border },
                        ]}
                      >
                        <Text
                          numberOfLines={1}
                          style={[
                            styles.genreBadgeText,
                            { color: theme.mutedText },
                          ]}
                        >
                          {track.genre}
                        </Text>
                      </View>
                    </Pressable>
                  );
                })}
              </View>
            ) : null}

            <Text
              style={[
                styles.trackCountLine,
                {
                  color: tracksComplete
                    ? "#34D399"
                    : projectType === "ep" && epLimitIssue
                      ? theme.destructive
                      : theme.mutedText,
                },
              ]}
            >
              {projectType === "ep"
                ? `${totalTrackCount} of ${EP_LIMITS.maxTracks} tracks · ${
                    hasUnknownDuration
                      ? `length pending (${formatRuntimeMs(totalRuntimeMs)} so far)`
                      : `${formatRuntimeMs(totalRuntimeMs)} of ${formatRuntimeMs(EP_LIMITS.maxRuntimeMs)}`
                  }`
                : `${totalTrackCount} ${totalTrackCount === 1 ? "track" : "tracks"} selected · At least ${MIN_PROJECT_TRACKS} required`}
            </Text>
            {projectType === "ep" && epLimitIssue ? (
              <Text style={[styles.helperText, { color: theme.destructive }]}>
                {epLimitIssue.message}
              </Text>
            ) : null}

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
                I own or have cleared every sample in this project&apos;s tracks
              </Text>
            </Pressable>
          </View>

          {renderErrorBanner("tracks")}

          {renderFooter({
            backTo: "identity",
            nextLabel: "Next: Release Plan",
            onNext: () => {
              if (validateTracks()) {
                handleStepChange("distribution");
              }
            },
          })}
        </>
      );
    }

    if (stepId === "distribution") {
      return (
        <>
          <View style={styles.fieldBlock}>
            <Text style={[styles.fieldLabel, { color: theme.mutedText }]}>
              Visibility
            </Text>
            {renderRadioCard({
              description: "Show publicly now or on a release date.",
              label: "Listed",
              onPress: () => setVisibility("listed"),
              selected: isListed,
            })}
            {renderRadioCard({
              description: "Hide from public listings while you build.",
              label: "Unlisted",
              onPress: () => setVisibility("unlisted"),
              selected: !isListed,
            })}
          </View>

          {isListed ? (
            <View style={styles.fieldBlock}>
              <Text style={[styles.fieldLabel, { color: theme.mutedText }]}>
                Release Date
              </Text>
              {renderRadioCard({
                description: "Publish as soon as every track is playable.",
                label: "Release now",
                onPress: () => setReleaseMode("now"),
                selected: releaseMode === "now",
              })}
              {renderRadioCard({
                description: "Pick a date and time to go live.",
                label: "Schedule date",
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
                  <Text style={[styles.subLabel, { color: theme.mutedText }]}>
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
          ) : null}

          <View style={[styles.settingBlock, { borderTopColor: theme.border }]}>
            <View style={styles.settingRowNoBorder}>
              <View style={styles.settingText}>
                <Text style={[styles.settingTitle, { color: theme.text }]}>
                  Sell this project
                </Text>
                <Text
                  style={[
                    styles.settingDescription,
                    { color: theme.mutedText },
                  ]}
                >
                  Fans can buy the full project as a digital download.
                </Text>
              </View>
              <Switch
                accessibilityLabel="Sell this project"
                disabled={busy || !projectSamplesCleared}
                ios_backgroundColor={theme.border}
                onValueChange={(value) => {
                  if (value && !projectSamplesCleared) {
                    return;
                  }
                  setSellProject(value);
                  void Haptics.selectionAsync();
                }}
                thumbColor={
                  Platform.OS === "android" ? theme.primary : undefined
                }
                trackColor={{ false: theme.border, true: theme.primary }}
                value={projectIsForSale}
              />
            </View>

            {!projectSamplesCleared && (
              <Text style={[styles.sampleNotice, { color: theme.mutedText }]}>
                {libraryTracksUnclearSamples
                  ? "One or more selected tracks don't have cleared samples. Without cleared samples, this project can't be sold, so it will earn no revenue"
                  : "Without cleared samples, this project can't be sold, so it will earn no revenue"}
              </Text>
            )}

            {projectIsForSale ? (
              <View style={styles.subPanel}>
                <View style={styles.fieldBlock}>
                  <Text style={[styles.subLabel, { color: theme.mutedText }]}>
                    Price
                  </Text>
                  <View
                    style={[
                      styles.priceRow,
                      {
                        backgroundColor: theme.muted,
                        borderColor: theme.border,
                      },
                    ]}
                  >
                    <Text
                      style={[styles.pricePrefix, { color: theme.mutedText }]}
                    >
                      $
                    </Text>
                    <TextInput
                      accessibilityLabel="Project price"
                      keyboardType="decimal-pad"
                      maxLength={7}
                      onBlur={() => {
                        setPriceText((projectPriceCents / 100).toFixed(2));
                      }}
                      onChangeText={(value) =>
                        setPriceText(value.replaceAll(/[^\d.]/gu, ""))
                      }
                      placeholder="9.99"
                      placeholderTextColor={theme.mutedText}
                      selectionColor={theme.primary}
                      style={[styles.priceInput, { color: theme.text }]}
                      value={priceText}
                    />
                  </View>
                </View>

                <View style={styles.fieldBlock}>
                  <Text style={[styles.subLabel, { color: theme.mutedText }]}>
                    Streaming access
                  </Text>
                  {renderRadioCard({
                    description:
                      "Anyone can stream this project after release.",
                    label: "Public",
                    onPress: () => setListeningAccess("public"),
                    selected: listeningAccess === "public",
                  })}
                  {renderRadioCard({
                    description:
                      "Only Premium members and buyers can stream this project.",
                    label: "Premium & buyers",
                    onPress: () => setListeningAccess("premium_or_purchased"),
                    selected: listeningAccess === "premium_or_purchased",
                  })}
                </View>
              </View>
            ) : null}
          </View>

          <View style={[styles.settingBlock, { borderTopColor: theme.border }]}>
            <Text style={[styles.settingTitle, { color: theme.text }]}>
              Physical Editions
            </Text>
            {isPremium ? (
              <View style={styles.physicalList}>
                <View
                  style={[
                    styles.physicalCard,
                    { backgroundColor: theme.muted, borderColor: theme.border },
                  ]}
                >
                  <View style={styles.settingRowNoBorder}>
                    <View style={styles.settingText}>
                      <Text
                        style={[styles.settingSubTitle, { color: theme.text }]}
                      >
                        CD
                      </Text>
                      <Text
                        style={[
                          styles.settingDescription,
                          { color: theme.mutedText },
                        ]}
                      >
                        $10 to $25 · Includes digital download
                      </Text>
                    </View>
                    <Switch
                      accessibilityLabel="Offer CD"
                      disabled={busy}
                      ios_backgroundColor={theme.border}
                      onValueChange={(value) => {
                        setCdEnabled(value);
                        void Haptics.selectionAsync();
                      }}
                      thumbColor={
                        Platform.OS === "android" ? theme.primary : undefined
                      }
                      trackColor={{ false: theme.border, true: theme.primary }}
                      value={cdEnabled}
                    />
                  </View>
                  {cdEnabled ? (
                    <View style={styles.physicalPriceBlock}>
                      <View
                        style={[
                          styles.priceRow,
                          styles.physicalPriceRow,
                          {
                            backgroundColor: theme.card,
                            borderColor: theme.border,
                          },
                        ]}
                      >
                        <Text
                          style={[
                            styles.pricePrefix,
                            { color: theme.mutedText },
                          ]}
                        >
                          $
                        </Text>
                        <TextInput
                          accessibilityLabel="CD retail price"
                          keyboardType="decimal-pad"
                          maxLength={6}
                          onBlur={() =>
                            setCdPriceText((cdPriceCents / 100).toFixed(2))
                          }
                          onChangeText={(value) =>
                            setCdPriceText(value.replaceAll(/[^\d.]/gu, ""))
                          }
                          selectionColor={theme.primary}
                          style={[styles.priceInput, { color: theme.text }]}
                          value={cdPriceText}
                        />
                      </View>
                      <Text style={[styles.earningsText, { color: "#34D399" }]}>
                        You earn ${(cdEarningsCents / 100).toFixed(2)} per CD
                      </Text>
                    </View>
                  ) : null}
                </View>

                <View
                  style={[
                    styles.physicalCard,
                    { backgroundColor: theme.muted, borderColor: theme.border },
                  ]}
                >
                  <View style={styles.settingRowNoBorder}>
                    <View style={styles.settingText}>
                      <Text
                        style={[styles.settingSubTitle, { color: theme.text }]}
                      >
                        12&quot; Vinyl
                      </Text>
                      <Text
                        style={[
                          styles.settingDescription,
                          { color: theme.mutedText },
                        ]}
                      >
                        $48 to $65 · Includes digital download
                      </Text>
                    </View>
                    <Switch
                      accessibilityLabel="Offer 12 inch vinyl"
                      disabled={busy}
                      ios_backgroundColor={theme.border}
                      onValueChange={(value) => {
                        setVinylEnabled(value);
                        void Haptics.selectionAsync();
                      }}
                      thumbColor={
                        Platform.OS === "android" ? theme.primary : undefined
                      }
                      trackColor={{ false: theme.border, true: theme.primary }}
                      value={vinylEnabled}
                    />
                  </View>
                  {vinylEnabled ? (
                    <View style={styles.physicalPriceBlock}>
                      <View
                        style={[
                          styles.priceRow,
                          styles.physicalPriceRow,
                          {
                            backgroundColor: theme.card,
                            borderColor: theme.border,
                          },
                        ]}
                      >
                        <Text
                          style={[
                            styles.pricePrefix,
                            { color: theme.mutedText },
                          ]}
                        >
                          $
                        </Text>
                        <TextInput
                          accessibilityLabel="Vinyl retail price"
                          keyboardType="decimal-pad"
                          maxLength={6}
                          onBlur={() =>
                            setVinylPriceText(
                              (vinylPriceCents / 100).toFixed(2)
                            )
                          }
                          onChangeText={(value) =>
                            setVinylPriceText(value.replaceAll(/[^\d.]/gu, ""))
                          }
                          selectionColor={theme.primary}
                          style={[styles.priceInput, { color: theme.text }]}
                          value={vinylPriceText}
                        />
                      </View>
                      <Text style={[styles.earningsText, { color: "#34D399" }]}>
                        You earn ${(vinylEarningsCents / 100).toFixed(2)} per
                        record
                      </Text>
                    </View>
                  ) : null}
                </View>
              </View>
            ) : (
              <Text style={[styles.helperText, { color: theme.mutedText }]}>
                CD and vinyl pressing are available on SoundKit Premium.
              </Text>
            )}
          </View>

          {renderErrorBanner("distribution")}

          {renderFooter({
            backTo: "tracks",
            nextLabel: "Next: Credits & Rights",
            onNext: () => handleStepChange("collaboration"),
          })}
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
          showSplits={false}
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
            I own or control the rights to upload, distribute, and sell every
            song in this project on SoundKit.
          </Text>
        </Pressable>

        {renderErrorBanner("collaboration")}

        {renderFooter({
          backTo: "distribution",
          disabled: busy,
          nextLabel: "Create Project",
          onNext: () => void runCreateProject(),
        })}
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
              New Project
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

        <ProjectUploadOverlay
          created={createdSummary}
          errorMessage={errorMessage}
          onDismissError={() => {
            setStage("idle");
            setErrorMessage(null);
            setStep("collaboration");
            setLastStepNumber(4);
            void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
          }}
          onDone={() => {
            resetForm();
            void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
            router.replace("/dashboard/music/projects" as never);
          }}
          onNewProject={() => {
            resetForm();
            void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
          }}
          onRetry={() => void runCreateProject()}
          onViewProject={() => {
            const created = createdSummary;

            resetForm();
            void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
            if (created) {
              router.push(`/projects/${created.slug || created.id}` as never);
            }
          }}
          stage={stage}
          uploadFileName={uploadFileName}
          uploadPercent={uploadPercent}
          uploadTrackCount={uploadTrackCount}
          uploadTrackIndex={uploadTrackIndex}
        />
      </Container>
    </>
  );
}

const styles = StyleSheet.create({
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
  chipWrap: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  content: {
    gap: 16,
    paddingBottom: 56,
    paddingHorizontal: 20,
    paddingTop: 8,
  },
  countPill: {
    borderRadius: 999,
    paddingHorizontal: 9,
    paddingVertical: 3,
  },
  countPillText: { fontSize: 10.5, fontWeight: "800" },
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
  dateRow: {
    alignItems: "center",
    flexDirection: "row",
    justifyContent: "space-between",
  },
  dateValue: { flex: 1, fontSize: 14, fontWeight: "700", paddingRight: 8 },
  descriptionInput: { minHeight: 84, paddingTop: 12 },
  earningsText: { fontSize: 12, fontWeight: "700" },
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
  fieldBlock: { gap: 10 },
  fieldLabel: {
    fontSize: 11,
    fontWeight: "800",
    letterSpacing: 1.1,
    textTransform: "uppercase",
  },
  flex: { flex: 1 },
  footerBack: { minWidth: 88, paddingHorizontal: 18, paddingVertical: 14 },
  footerNext: { flex: 1, paddingHorizontal: 16, paddingVertical: 15 },
  footerRow: { flexDirection: "row", gap: 10 },
  fullWidth: { width: "100%" },
  genreBadge: {
    borderRadius: 999,
    borderWidth: 1,
    maxWidth: 110,
    paddingHorizontal: 8,
    paddingVertical: 3,
  },
  genreBadgeText: {
    fontSize: 9.5,
    fontWeight: "700",
    letterSpacing: 0.3,
    textTransform: "uppercase",
  },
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
  libraryCheckbox: {
    alignItems: "center",
    borderRadius: 6,
    borderWidth: 1.5,
    height: 20,
    justifyContent: "center",
    width: 20,
  },
  libraryList: {
    borderRadius: 16,
    borderWidth: 1,
    gap: 4,
    padding: 8,
  },
  libraryRow: {
    alignItems: "center",
    borderRadius: 11,
    flexDirection: "row",
    gap: 10,
    paddingHorizontal: 8,
    paddingVertical: 9,
  },
  libraryState: { alignItems: "center", flexDirection: "row", gap: 8 },
  libraryStateText: {
    fontSize: 12,
    fontWeight: "500",
    paddingHorizontal: 4,
    paddingVertical: 6,
  },
  libraryToggle: {
    alignItems: "center",
    borderRadius: 16,
    borderWidth: 1,
    flexDirection: "row",
    gap: 10,
    paddingHorizontal: 13,
    paddingVertical: 13,
  },
  libraryToggleText: { flex: 1, fontSize: 13.5, fontWeight: "800" },
  libraryTrackTitle: { flex: 1, fontSize: 13.5, fontWeight: "700" },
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
  pageTitle: {
    fontSize: 30,
    fontWeight: "800",
    letterSpacing: -0.6,
  },
  physicalCard: {
    borderRadius: 16,
    borderWidth: 1,
    gap: 12,
    padding: 13,
  },
  physicalList: { gap: 10 },
  physicalPriceBlock: { alignItems: "flex-start", gap: 8 },
  physicalPriceRow: { alignSelf: "flex-start", minWidth: 110 },
  priceInput: {
    flex: 1,
    fontSize: 15,
    fontWeight: "700",
    paddingVertical: 11,
  },
  pricePrefix: { fontSize: 15, fontWeight: "700" },
  priceRow: {
    alignItems: "center",
    borderRadius: 13,
    borderWidth: 1,
    flexDirection: "row",
    gap: 4,
    paddingHorizontal: 13,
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
    marginTop: 4,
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
  subPanel: { gap: 14, paddingLeft: 12 },
  trackCard: {
    borderRadius: 16,
    borderWidth: 1,
    gap: 8,
    padding: 11,
  },
  trackCardHeader: { alignItems: "center", flexDirection: "row", gap: 8 },
  trackCardList: { gap: 10 },
  trackCountLine: { fontSize: 12, fontWeight: "700" },
  trackFileIcon: {
    alignItems: "center",
    borderRadius: 999,
    height: 24,
    justifyContent: "center",
    width: 24,
  },
  trackFileName: { flex: 1, fontSize: 11.5, fontWeight: "600" },
  trackInput: {
    borderRadius: 11,
    borderWidth: 1,
    fontSize: 13.5,
    fontWeight: "600",
    paddingHorizontal: 11,
    paddingVertical: 10,
  },
  trackRemove: {
    alignItems: "center",
    height: 26,
    justifyContent: "center",
    width: 22,
  },
  typePill: {
    borderRadius: 999,
    borderWidth: 1,
    paddingHorizontal: 18,
    paddingVertical: 10,
  },
  typePillText: { fontSize: 13, fontWeight: "800" },
  uploadEmpty: {
    alignItems: "center",
    borderRadius: 18,
    borderStyle: "dashed",
    borderWidth: 1.5,
    flexDirection: "row",
    gap: 12,
    padding: 14,
  },
});
