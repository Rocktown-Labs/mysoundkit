/* oxlint-disable one-var, sort-vars, complexity, react/purity, react/set-state-in-effect, react-hooks/exhaustive-deps, no-void, no-nested-ternary */
/* eslint-disable one-var, sort-vars, complexity, react/purity, react/set-state-in-effect, react-hooks/exhaustive-deps, no-void, no-nested-ternary */
import { Ionicons } from "@expo/vector-icons";
import DateTimePicker from "@react-native-community/datetimepicker";
import * as DocumentPicker from "expo-document-picker";
import * as Haptics from "expo-haptics";
import { Stack, router } from "expo-router";
import { useVideoPlayer, VideoView } from "expo-video";
import { useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";

import { Container } from "@/components/container";
import { SelectField } from "@/components/creation/select-field";
import { StepAccordion } from "@/components/creation/step-accordion";
import type { StepAccordionItem } from "@/components/creation/step-accordion";
import { authClient } from "@/lib/auth-client";
import { NAV_THEME } from "@/lib/constants";
import {
  NativeApiError,
  useCreateDirectVideoUploadMutation,
  useCreateVideoMutation,
  useDashboardProjectsQuery,
  useDashboardTracksQuery,
  useGenresQuery,
  useMeEntitlementsQuery,
} from "@/lib/soundkit-api";
import { resolveFileSize } from "@/lib/track-upload";
import { useColorScheme } from "@/lib/use-color-scheme";
import { uploadVideoFile } from "@/lib/video-upload";
import {
  SUPPORTED_VIDEO_MIME_TYPES,
  VIDEO_GENRES,
  buildDirectVideoUploadBody,
  buildExternalVideoBody,
  formatVideoSizeMb,
  isValidVideoUrl,
  resolveDirectUploadOutcome,
  resolveVideoMimeType,
  validateVideoFile,
  validateVideoForm,
  videoFormatLabel,
} from "@/lib/video-upload-protocol";
import type {
  PickedVideoFile,
  VideoSourceType,
  VideoStepId,
  VideoVisibility,
} from "@/lib/video-upload-protocol";

const STEP_IDS: readonly VideoStepId[] = ["identity", "source", "settings"],
  SOURCE_TABS: readonly {
    readonly icon: keyof typeof Ionicons.glyphMap;
    readonly label: string;
    readonly value: VideoSourceType;
  }[] = [
    { icon: "cloud-upload-outline", label: "Direct Upload", value: "upload" },
    { icon: "logo-youtube", label: "YouTube Link", value: "youtube" },
  ],
  formatReleaseDate = (value: Date) =>
    value.toLocaleString(undefined, {
      day: "numeric",
      hour: "numeric",
      minute: "2-digit",
      month: "short",
      year: "numeric",
    }),
  defaultReleaseDate = () => {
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
  resolveSubmitLabel = ({
    isSubmitting,
    sourceType,
    uploadPercent,
  }: {
    isSubmitting: boolean;
    sourceType: VideoSourceType;
    uploadPercent: null | number;
  }) => {
    if (!isSubmitting) {
      return "Confirm & Save";
    }
    if (sourceType === "upload" && uploadPercent !== null) {
      return `Uploading ${Math.round(uploadPercent)}%`;
    }
    return "Adding Video...";
  },
  resolveSubmitError = (error: unknown): string => {
    if (error instanceof NativeApiError) {
      if (error.status === 401) {
        return "Sign in again to add your video.";
      }
      if (error.status === 403) {
        return "Your account can't upload videos yet.";
      }
      if (error.status === 413) {
        return "That video is too large. Choose a smaller file and try again.";
      }
      return "We couldn't add your video. Please try again.";
    }
    return error instanceof Error && error.message
      ? error.message
      : "We couldn't add your video. Please try again.";
  };

/** Local preview for the selected video file, matching web's player card. */
function SelectedVideoPreview({
  file,
  onChange,
}: {
  readonly file: PickedVideoFile;
  readonly onChange: () => void;
}) {
  const { colorScheme } = useColorScheme(),
    theme = colorScheme === "dark" ? NAV_THEME.dark : NAV_THEME.light,
    player = useVideoPlayer(file.uri);

  return (
    <View
      style={[
        styles.selectedCard,
        {
          backgroundColor: "rgba(184, 163, 255, 0.08)",
          borderColor: "rgba(184, 163, 255, 0.40)",
        },
      ]}
    >
      <View style={styles.previewFrame}>
        <VideoView
          contentFit="contain"
          nativeControls
          player={player}
          style={StyleSheet.absoluteFill}
        />
      </View>
      <View style={styles.selectedMetaRow}>
        <View style={styles.selectedMeta}>
          <Text
            ellipsizeMode="middle"
            numberOfLines={1}
            style={[styles.selectedName, { color: theme.text }]}
          >
            {file.name}
          </Text>
          <View style={styles.selectedDetailRow}>
            <View style={styles.readyBadge}>
              <Text style={styles.readyBadgeText}>Video Ready</Text>
            </View>
            <Text
              numberOfLines={1}
              style={[styles.selectedDetail, { color: theme.mutedText }]}
            >
              {formatVideoSizeMb(file.size)} ·{" "}
              {videoFormatLabel(file.mimeType, file.name)}
            </Text>
          </View>
        </View>
        <Pressable
          accessibilityLabel="Change video file"
          accessibilityRole="button"
          onPress={onChange}
          style={({ pressed }) => [
            styles.replaceButton,
            {
              borderColor: theme.border,
              opacity: pressed ? 0.7 : 1,
            },
          ]}
        >
          <Text style={[styles.replaceButtonText, { color: theme.primary }]}>
            Change Video
          </Text>
        </Pressable>
      </View>
    </View>
  );
}

/** Shared native New Video flow, used by both dashboard routes. */
export function NewVideoScreen() {
  const { colorScheme } = useColorScheme(),
    isDark = colorScheme === "dark",
    theme = isDark ? NAV_THEME.dark : NAV_THEME.light,
    { data: session, isPending: sessionPending } = authClient.useSession(),
    signedIn = Boolean(session?.user),
    genresQuery = useGenresQuery(),
    projectsQuery = useDashboardProjectsQuery(signedIn),
    tracksQuery = useDashboardTracksQuery(signedIn),
    entitlementsQuery = useMeEntitlementsQuery(signedIn),
    isPremium = entitlementsQuery.data?.isPremium === true,
    createVideoMutation = useCreateVideoMutation(),
    createDirectUploadMutation = useCreateDirectVideoUploadMutation(),
    scrollRef = useRef<ScrollView>(null);

  const [lastStepNumber, setLastStepNumber] = useState(1),
    [step, setStep] = useState<null | VideoStepId>("identity"),
    [title, setTitle] = useState(""),
    [genre, setGenre] = useState(""),
    [description, setDescription] = useState(""),
    [sourceType, setSourceType] = useState<VideoSourceType>("upload"),
    [videoFile, setVideoFile] = useState<PickedVideoFile | null>(null),
    [youtubeUrl, setYoutubeUrl] = useState(""),
    [historySearch, setHistorySearch] = useState(""),
    [sourceTrackId, setSourceTrackId] = useState(""),
    [sourceProjectId, setSourceProjectId] = useState(""),
    [visibility, setVisibility] = useState<VideoVisibility>("public"),
    [releaseAt, setReleaseAt] = useState<Date | null>(null),
    [formError, setFormError] = useState<string | null>(null),
    [errorStepId, setErrorStepId] = useState<null | VideoStepId>(null),
    [isSubmitting, setIsSubmitting] = useState(false),
    [uploadPercent, setUploadPercent] = useState<number | null>(null);

  const genreOptions = useMemo(() => {
      const names = (genresQuery.data ?? [])
          .map((item) => item.name?.trim())
          .filter((name): name is string => Boolean(name)),
        unique = [...new Set(names)];

      return unique.length > 0 ? unique : [...VIDEO_GENRES];
    }, [genresQuery.data]),
    stepIndex = step ? STEP_IDS.indexOf(step) : -1,
    stepNumber = stepIndex >= 0 ? stepIndex + 1 : lastStepNumber,
    linkedTrack = sourceTrackId
      ? (tracksQuery.data ?? []).find((track) => track.id === sourceTrackId)
      : undefined,
    linkedProject = sourceProjectId
      ? (projectsQuery.data ?? []).find(
          (project) => project.id === sourceProjectId
        )
      : undefined,
    trimmedSearch = historySearch.trim().toLowerCase(),
    trackResults = trimmedSearch
      ? (tracksQuery.data ?? [])
          .filter((track) => track.title.toLowerCase().includes(trimmedSearch))
          .slice(0, 5)
      : [],
    projectResults = trimmedSearch
      ? (projectsQuery.data ?? [])
          .filter((project) =>
            project.title.toLowerCase().includes(trimmedSearch)
          )
          .slice(0, 5)
      : [],
    hasSearchResults = trackResults.length > 0 || projectResults.length > 0;

  const clearError = () => {
    if (formError) {
      setFormError(null);
    }
    if (errorStepId) {
      setErrorStepId(null);
    }
  };

  const failWith = (stepId: VideoStepId, message: string) => {
    setFormError(message);
    setErrorStepId(stepId);
    setStep(stepId);
    void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error);
  };

  const resetForm = () => {
    setTitle("");
    setGenre("");
    setDescription("");
    setSourceType("upload");
    setVideoFile(null);
    setYoutubeUrl("");
    setHistorySearch("");
    setSourceTrackId("");
    setSourceProjectId("");
    setVisibility("public");
    setReleaseAt(null);
    setFormError(null);
    setErrorStepId(null);
    setIsSubmitting(false);
    setUploadPercent(null);
    setStep("identity");
    setLastStepNumber(1);
    scrollRef.current?.scrollTo({ animated: false, y: 0 });
  };

  const handleStepChange = (nextStep: null | string) => {
    if (nextStep) {
      clearError();
      const nextIndex = STEP_IDS.indexOf(nextStep as VideoStepId);

      if (nextIndex !== -1) {
        setLastStepNumber(nextIndex + 1);
      }
    }
    setStep(nextStep as null | VideoStepId);
  };

  const pickVideo = async () => {
    if (isSubmitting) {
      return;
    }

    try {
      const result = await DocumentPicker.getDocumentAsync({
        copyToCacheDirectory: true,
        multiple: false,
        type: [...SUPPORTED_VIDEO_MIME_TYPES],
      });

      if (result.canceled || !result.assets?.[0]) {
        return;
      }

      const [asset] = result.assets,
        name = asset.name || `video-${Date.now()}.mp4`,
        mimeType = resolveVideoMimeType(name, asset.mimeType),
        size = resolveFileSize(asset.uri, asset.size),
        validationError = validateVideoFile({ mimeType, name, size });

      if (validationError) {
        Alert.alert("Invalid Video", validationError);
        void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error);
        return;
      }

      setVideoFile({ mimeType, name, size, uri: asset.uri });
      clearError();
      void Haptics.selectionAsync();
    } catch {
      failWith(
        "source",
        "Couldn't open your files. Check file access and try again."
      );
    }
  };

  const selectTrack = (trackId: string) => {
    setSourceTrackId(trackId);
    setHistorySearch("");
    clearError();
    void Haptics.selectionAsync();
  };

  const selectProject = (projectId: string) => {
    setSourceProjectId(projectId);
    setHistorySearch("");
    clearError();
    void Haptics.selectionAsync();
  };

  const runSubmit = async () => {
    if (isSubmitting) {
      return;
    }

    const validationError = validateVideoForm(
      {
        genre,
        releaseAt,
        sourceType,
        title,
        videoFile,
        visibility,
        youtubeUrl,
      },
      Date.now()
    );

    if (validationError) {
      failWith(validationError.stepId, validationError.message);
      return;
    }

    clearError();
    setUploadPercent(null);
    setIsSubmitting(true);

    try {
      let addedMessage: string;

      if (sourceType === "upload" && videoFile) {
        const createPayload = await createDirectUploadMutation.mutateAsync(
            buildDirectVideoUploadBody({
              description,
              genre,
              releaseAt,
              sourceProjectId,
              sourceTrackId,
              title,
              visibility,
            })
          ),
          outcome = resolveDirectUploadOutcome(createPayload);

        if (outcome.kind === "error") {
          setUploadPercent(null);
          setIsSubmitting(false);
          setFormError(outcome.message);
          setErrorStepId("settings");
          void Haptics.notificationAsync(
            Haptics.NotificationFeedbackType.Error
          );
          return;
        }

        if (outcome.kind === "upload") {
          setUploadPercent(0);
          await uploadVideoFile({
            file: videoFile,
            onProgress: (fraction) => {
              const percent = Math.round(
                Math.min(1, Math.max(0, fraction)) * 100
              );
              setUploadPercent(Math.min(99, percent));
            },
            uploadUrl: outcome.uploadUrl,
          });
          setUploadPercent(100);
          addedMessage = `${title.trim()} is now processing.`;
        } else {
          addedMessage = `${title.trim()} is ready.`;
        }
      } else {
        await createVideoMutation.mutateAsync(
          buildExternalVideoBody({
            description,
            genre,
            releaseAt,
            sourceProjectId,
            sourceTrackId,
            title,
            visibility,
            youtubeUrl,
          })
        );
        addedMessage = `${title.trim()} is now linked.`;
      }

      resetForm();
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      Alert.alert("Video Added", addedMessage, [
        {
          onPress: () => {
            void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
            router.replace("/dashboard/music/videos" as never);
          },
          text: "View Videos",
        },
      ]);
    } catch (error) {
      setUploadPercent(null);
      setIsSubmitting(false);
      setFormError(resolveSubmitError(error));
      setErrorStepId("settings");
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
                <Ionicons color={theme.primary} name="videocam" size={28} />
              </View>
              <Text style={[styles.signedOutTitle, { color: theme.text }]}>
                Sign in to add videos
              </Text>
              <Text style={[styles.signedOutText, { color: theme.mutedText }]}>
                Sign in with your artist account to upload music videos or link
                your videos from YouTube.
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

  const titleReady = title.trim().length >= 2,
    hasValidYoutube = sourceType === "youtube" && isValidVideoUrl(youtubeUrl),
    sourceReady =
      sourceType === "upload" ? Boolean(videoFile) : hasValidYoutube,
    identityReady = titleReady && genre.trim().length > 0,
    sourceSummary =
      sourceType === "upload" && videoFile
        ? `${formatVideoSizeMb(videoFile.size)} · ${videoFormatLabel(videoFile.mimeType, videoFile.name)}`
        : hasValidYoutube
          ? "YouTube link"
          : null,
    releaseSummary =
      visibility === "private"
        ? "Private"
        : releaseAt
          ? `Scheduled · ${formatReleaseDate(releaseAt)}`
          : "Public · Release now",
    stepItems: StepAccordionItem[] = [
      {
        completed: identityReady,
        emptySubtitle: "Title, category and track linkage",
        icon: "information-circle-outline",
        id: "identity",
        summary: identityReady ? `${title.trim()} · ${genre}` : null,
        title: "Video Identity",
      },
      {
        completed: sourceReady,
        emptySubtitle: "Direct upload or external link",
        icon: "cloud-upload-outline",
        id: "source",
        summary: sourceSummary,
        title: "Media Source",
      },
      {
        completed: true,
        emptySubtitle: "Privacy, release date and final confirmation",
        icon: "settings-outline",
        id: "settings",
        summary: releaseSummary,
        title: "Visibility & Release",
      },
    ];

  const renderErrorBanner = (stepId: VideoStepId) =>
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
    label,
    onPress,
    selected,
  }: {
    description: string;
    label: string;
    onPress: () => void;
    selected: boolean;
  }) => (
    <Pressable
      accessibilityRole="radio"
      accessibilityState={{ checked: selected }}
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
          opacity: pressed ? 0.85 : 1,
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

  const renderSearchResults = () => {
    if (!trimmedSearch) {
      return null;
    }

    return (
      <View
        style={[
          styles.resultsCard,
          { backgroundColor: theme.card, borderColor: theme.border },
        ]}
      >
        {hasSearchResults ? (
          <>
            {trackResults.length > 0 ? (
              <View style={styles.resultGroup}>
                <Text
                  style={[styles.resultGroupLabel, { color: theme.mutedText }]}
                >
                  Tracks
                </Text>
                {trackResults.map((track) => (
                  <Pressable
                    accessibilityLabel={`Link track ${track.title}`}
                    accessibilityRole="button"
                    key={track.id}
                    onPress={() => selectTrack(track.id)}
                    style={({ pressed }) => [
                      styles.resultRow,
                      { opacity: pressed ? 0.7 : 1 },
                    ]}
                  >
                    <View
                      style={[
                        styles.resultIcon,
                        { backgroundColor: "rgba(184, 163, 255, 0.12)" },
                      ]}
                    >
                      <Ionicons
                        color={theme.primary}
                        name="musical-notes"
                        size={15}
                      />
                    </View>
                    <View style={styles.resultText}>
                      <Text
                        numberOfLines={1}
                        style={[styles.resultTitle, { color: theme.text }]}
                      >
                        {track.title}
                      </Text>
                      <Text
                        numberOfLines={1}
                        style={[
                          styles.resultSubtitle,
                          { color: theme.mutedText },
                        ]}
                      >
                        {track.genre || "Track"}
                      </Text>
                    </View>
                  </Pressable>
                ))}
              </View>
            ) : null}
            {projectResults.length > 0 ? (
              <View
                style={[
                  styles.resultGroup,
                  trackResults.length > 0
                    ? {
                        borderTopColor: theme.border,
                        borderTopWidth: StyleSheet.hairlineWidth,
                      }
                    : null,
                ]}
              >
                <Text
                  style={[styles.resultGroupLabel, { color: theme.mutedText }]}
                >
                  Projects
                </Text>
                {projectResults.map((project) => (
                  <Pressable
                    accessibilityLabel={`Link project ${project.title}`}
                    accessibilityRole="button"
                    key={project.id}
                    onPress={() => selectProject(project.id)}
                    style={({ pressed }) => [
                      styles.resultRow,
                      { opacity: pressed ? 0.7 : 1 },
                    ]}
                  >
                    <View
                      style={[
                        styles.resultIcon,
                        { backgroundColor: "rgba(52, 211, 153, 0.14)" },
                      ]}
                    >
                      <Ionicons
                        color="#34D399"
                        name="folder-open-outline"
                        size={15}
                      />
                    </View>
                    <View style={styles.resultText}>
                      <Text
                        numberOfLines={1}
                        style={[styles.resultTitle, { color: theme.text }]}
                      >
                        {project.title}
                      </Text>
                      <Text
                        numberOfLines={1}
                        style={[
                          styles.resultSubtitle,
                          { color: theme.mutedText },
                        ]}
                      >
                        {project.trackCount}{" "}
                        {project.trackCount === 1 ? "track" : "tracks"}
                      </Text>
                    </View>
                  </Pressable>
                ))}
              </View>
            ) : null}
          </>
        ) : (
          <Text style={[styles.emptyResults, { color: theme.mutedText }]}>
            No tracks or projects match &quot;{historySearch.trim()}&quot;.
          </Text>
        )}
      </View>
    );
  };

  const renderStepContent = (stepId: string) => {
    if (stepId === "identity") {
      return (
        <>
          <View style={styles.fieldBlock}>
            <Text style={[styles.fieldLabel, { color: theme.mutedText }]}>
              Video Title <Text style={{ color: theme.destructive }}>*</Text>
            </Text>
            <TextInput
              accessibilityLabel="Video title"
              autoCapitalize="words"
              autoCorrect={false}
              editable={!isSubmitting}
              maxLength={120}
              onChangeText={(value) => {
                setTitle(value);
                clearError();
              }}
              placeholder="e.g. Midnight Vibes Official"
              placeholderTextColor={theme.mutedText}
              returnKeyType="done"
              selectionColor={theme.primary}
              style={[
                styles.input,
                {
                  backgroundColor: theme.muted,
                  borderColor:
                    errorStepId === "identity" && !titleReady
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
              disabled={isSubmitting}
              onChange={(value) => {
                setGenre(value);
                clearError();
              }}
              options={genreOptions}
              placeholder="Select a genre"
              sheetTitle="Choose genre"
              value={genre}
            />
          </View>

          <View style={styles.fieldBlock}>
            <Text style={[styles.fieldLabel, { color: theme.mutedText }]}>
              Link to Release (Optional)
            </Text>
            <View
              style={[
                styles.searchWrap,
                { backgroundColor: theme.muted, borderColor: theme.border },
              ]}
            >
              <Ionicons color={theme.mutedText} name="search" size={16} />
              <TextInput
                accessibilityLabel="Search your tracks or projects"
                autoCapitalize="none"
                autoCorrect={false}
                editable={!isSubmitting}
                onChangeText={setHistorySearch}
                placeholder="Search your tracks or projects..."
                placeholderTextColor={theme.mutedText}
                returnKeyType="search"
                selectionColor={theme.primary}
                style={[styles.searchInput, { color: theme.text }]}
                value={historySearch}
              />
              {historySearch.length > 0 ? (
                <Pressable
                  accessibilityLabel="Clear search"
                  accessibilityRole="button"
                  hitSlop={8}
                  onPress={() => setHistorySearch("")}
                  style={({ pressed }) => [{ opacity: pressed ? 0.6 : 1 }]}
                >
                  <Ionicons color={theme.mutedText} name="close" size={16} />
                </Pressable>
              ) : null}
            </View>

            {renderSearchResults()}

            {sourceTrackId || sourceProjectId ? (
              <View style={styles.linkedBadges}>
                {sourceTrackId ? (
                  <View
                    style={[
                      styles.linkedBadge,
                      {
                        backgroundColor: "rgba(184, 163, 255, 0.12)",
                        borderColor: "rgba(184, 163, 255, 0.35)",
                      },
                    ]}
                  >
                    <Ionicons
                      color={theme.primary}
                      name="musical-notes"
                      size={14}
                    />
                    <Text
                      numberOfLines={1}
                      style={[styles.linkedBadgeText, { color: theme.primary }]}
                    >
                      Linked Track: {linkedTrack?.title ?? "Selected track"}
                    </Text>
                    <Pressable
                      accessibilityLabel="Remove linked track"
                      accessibilityRole="button"
                      hitSlop={8}
                      onPress={() => {
                        setSourceTrackId("");
                        void Haptics.selectionAsync();
                      }}
                      style={({ pressed }) => [
                        styles.linkedRemove,
                        { opacity: pressed ? 0.6 : 1 },
                      ]}
                    >
                      <Ionicons color={theme.primary} name="close" size={14} />
                    </Pressable>
                  </View>
                ) : null}
                {sourceProjectId ? (
                  <View
                    style={[
                      styles.linkedBadge,
                      {
                        backgroundColor: "rgba(52, 211, 153, 0.12)",
                        borderColor: "rgba(52, 211, 153, 0.35)",
                      },
                    ]}
                  >
                    <Ionicons
                      color="#34D399"
                      name="folder-open-outline"
                      size={14}
                    />
                    <Text
                      numberOfLines={1}
                      style={[styles.linkedBadgeText, { color: "#34D399" }]}
                    >
                      Linked Project:{" "}
                      {linkedProject?.title ?? "Selected project"}
                    </Text>
                    <Pressable
                      accessibilityLabel="Remove linked project"
                      accessibilityRole="button"
                      hitSlop={8}
                      onPress={() => {
                        setSourceProjectId("");
                        void Haptics.selectionAsync();
                      }}
                      style={({ pressed }) => [
                        styles.linkedRemove,
                        { opacity: pressed ? 0.6 : 1 },
                      ]}
                    >
                      <Ionicons color="#34D399" name="close" size={14} />
                    </Pressable>
                  </View>
                ) : null}
              </View>
            ) : null}
          </View>

          <View style={styles.fieldBlock}>
            <Text style={[styles.fieldLabel, { color: theme.mutedText }]}>
              Description
            </Text>
            <TextInput
              accessibilityLabel="Video description"
              editable={!isSubmitting}
              maxLength={1000}
              multiline
              numberOfLines={3}
              onChangeText={setDescription}
              placeholder="Video credits, director, and story..."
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

          <Pressable
            accessibilityRole="button"
            disabled={isSubmitting}
            onPress={() => handleStepChange("source")}
            style={({ pressed }) => [
              styles.primaryButton,
              {
                backgroundColor: theme.primary,
                opacity: pressOpacity(isSubmitting, pressed),
              },
            ]}
          >
            <Text
              style={[
                styles.primaryButtonText,
                { color: theme.primaryForeground },
              ]}
            >
              Next: Choose Source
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

    if (stepId === "source") {
      return (
        <>
          <View
            style={[
              styles.segmented,
              { backgroundColor: theme.muted, borderColor: theme.border },
            ]}
          >
            {SOURCE_TABS.map((tab) => {
              const selected = sourceType === tab.value;

              return (
                <Pressable
                  accessibilityRole="tab"
                  accessibilityState={{ selected }}
                  key={tab.value}
                  onPress={() => {
                    setSourceType(tab.value);
                    clearError();
                    void Haptics.selectionAsync();
                  }}
                  style={({ pressed }) => [
                    styles.segment,
                    {
                      backgroundColor: selected
                        ? "rgba(184, 163, 255, 0.18)"
                        : "transparent",
                      borderColor: selected
                        ? "rgba(184, 163, 255, 0.42)"
                        : "transparent",
                      opacity: pressed ? 0.8 : 1,
                    },
                  ]}
                >
                  <Ionicons
                    color={selected ? theme.primary : theme.mutedText}
                    name={tab.icon}
                    size={16}
                  />
                  <Text
                    style={[
                      styles.segmentText,
                      { color: selected ? theme.text : theme.mutedText },
                    ]}
                  >
                    {tab.label}
                  </Text>
                </Pressable>
              );
            })}
          </View>

          {sourceType === "upload" ? (
            <>
              {videoFile ? (
                <SelectedVideoPreview
                  file={videoFile}
                  key={videoFile.uri}
                  onChange={() => void pickVideo()}
                />
              ) : (
                <Pressable
                  accessibilityLabel="Choose video file"
                  accessibilityRole="button"
                  onPress={() => void pickVideo()}
                  style={({ pressed }) => [
                    styles.uploadEmpty,
                    {
                      backgroundColor: theme.muted,
                      borderColor:
                        errorStepId === "source"
                          ? "rgba(224, 93, 77, 0.6)"
                          : "rgba(184, 163, 255, 0.38)",
                      opacity: pressed ? 0.85 : 1,
                    },
                  ]}
                >
                  <View
                    style={[
                      styles.uploadEmptyIcon,
                      { backgroundColor: "rgba(245, 158, 11, 0.14)" },
                    ]}
                  >
                    <Ionicons
                      color="#F59E0B"
                      name="cloud-upload-outline"
                      size={24}
                    />
                  </View>
                  <Text
                    style={[styles.uploadEmptyTitle, { color: theme.text }]}
                  >
                    Choose a video file
                  </Text>
                  <Text
                    style={[styles.uploadEmptyHint, { color: theme.mutedText }]}
                  >
                    MP4, MOV, or WebM up to 2GB
                  </Text>
                </Pressable>
              )}

              <View
                style={[
                  styles.proCallout,
                  {
                    backgroundColor: "rgba(184, 163, 255, 0.08)",
                    borderColor: "rgba(184, 163, 255, 0.24)",
                  },
                ]}
              >
                <View style={styles.proHeader}>
                  <View
                    style={[styles.proPill, { backgroundColor: theme.primary }]}
                  >
                    <Text
                      style={[
                        styles.proPillText,
                        { color: theme.primaryForeground },
                      ]}
                    >
                      Pro+
                    </Text>
                  </View>
                  <Text style={[styles.proHeaderText, { color: theme.text }]}>
                    {isPremium
                      ? "Included with your plan"
                      : "Included with Pro+"}
                  </Text>
                </View>
                <View style={styles.proRow}>
                  <Ionicons
                    color={theme.primary}
                    name="checkmark-circle"
                    size={16}
                  />
                  <Text style={[styles.proRowText, { color: theme.mutedText }]}>
                    Verified badge on your video
                  </Text>
                </View>
                <View style={styles.proRow}>
                  <Ionicons
                    color={theme.primary}
                    name="checkmark-circle"
                    size={16}
                  />
                  <Text style={[styles.proRowText, { color: theme.mutedText }]}>
                    4K uploads
                  </Text>
                </View>
              </View>
            </>
          ) : (
            <View style={styles.fieldBlock}>
              <Text style={[styles.fieldLabel, { color: theme.mutedText }]}>
                YouTube URL
              </Text>
              <TextInput
                accessibilityLabel="YouTube URL"
                autoCapitalize="none"
                autoCorrect={false}
                editable={!isSubmitting}
                keyboardType="url"
                onChangeText={(value) => {
                  setYoutubeUrl(value);
                  clearError();
                }}
                placeholder="https://www.youtube.com/watch?v=..."
                placeholderTextColor={theme.mutedText}
                selectionColor={theme.primary}
                style={[
                  styles.input,
                  {
                    backgroundColor: theme.muted,
                    borderColor:
                      errorStepId === "source" && !hasValidYoutube
                        ? "rgba(224, 93, 77, 0.6)"
                        : theme.border,
                    color: theme.text,
                  },
                ]}
                value={youtubeUrl}
              />
              <Text style={[styles.helperText, { color: theme.mutedText }]}>
                No upload needed. Share a link to a video you already host on
                YouTube.
              </Text>
            </View>
          )}

          {renderErrorBanner("source")}

          <View style={styles.footerRow}>
            <Pressable
              accessibilityRole="button"
              disabled={isSubmitting}
              onPress={() => handleStepChange("identity")}
              style={({ pressed }) => [
                styles.secondaryButton,
                styles.footerBack,
                {
                  backgroundColor: pressed ? theme.secondary : "transparent",
                  borderColor: theme.border,
                  opacity: isSubmitting ? 0.6 : 1,
                },
              ]}
            >
              <Text style={[styles.secondaryButtonText, { color: theme.text }]}>
                Back
              </Text>
            </Pressable>
            <Pressable
              accessibilityRole="button"
              disabled={isSubmitting}
              onPress={() => handleStepChange("settings")}
              style={({ pressed }) => [
                styles.primaryButton,
                styles.footerNext,
                {
                  backgroundColor: theme.primary,
                  opacity: pressOpacity(isSubmitting, pressed),
                },
              ]}
            >
              <Text
                style={[
                  styles.primaryButtonText,
                  { color: theme.primaryForeground },
                ]}
              >
                Next: Settings &amp; Preview
              </Text>
            </Pressable>
          </View>
        </>
      );
    }

    const uploadProgressValue = Math.round(uploadPercent ?? 0),
      submitLabel = resolveSubmitLabel({
        isSubmitting,
        sourceType,
        uploadPercent,
      });

    return (
      <>
        {isSubmitting && uploadPercent !== null && sourceType === "upload" ? (
          <View
            style={[
              styles.progressCard,
              { backgroundColor: theme.muted, borderColor: theme.border },
            ]}
          >
            <View style={styles.progressHeader}>
              <Text style={[styles.progressLabel, { color: theme.text }]}>
                Uploading video
              </Text>
              <Text
                style={[styles.progressPercent, { color: theme.mutedText }]}
              >
                {uploadProgressValue}%
              </Text>
            </View>
            <View
              style={[styles.progressTrack, { backgroundColor: theme.border }]}
            >
              <View
                style={[
                  styles.progressFill,
                  {
                    backgroundColor: theme.primary,
                    width: `${Math.max(2, uploadProgressValue)}%`,
                  },
                ]}
              />
            </View>
            <Text style={[styles.helperText, { color: theme.mutedText }]}>
              Keep SoundKit open until the upload finishes.
            </Text>
          </View>
        ) : null}

        <View style={styles.fieldBlock}>
          <Text style={[styles.fieldLabel, { color: theme.mutedText }]}>
            Visibility
          </Text>
          {renderRadioCard({
            description: "Available to everyone on SoundKit.",
            label: "Public",
            onPress: () => setVisibility("public"),
            selected: visibility === "public",
          })}
          {renderRadioCard({
            description: "Only you can see this video.",
            label: "Private",
            onPress: () => setVisibility("private"),
            selected: visibility === "private",
          })}
        </View>

        <View style={styles.fieldBlock}>
          <Text style={[styles.fieldLabel, { color: theme.mutedText }]}>
            Release Date
          </Text>
          {releaseAt ? (
            <View
              style={[
                styles.dateCard,
                { backgroundColor: theme.muted, borderColor: theme.border },
              ]}
            >
              <Text style={[styles.dateValue, { color: theme.text }]}>
                {formatReleaseDate(releaseAt)}
              </Text>
              <View style={styles.dateRow}>
                <DateTimePicker
                  accentColor={theme.primary}
                  display="compact"
                  minimumDate={new Date()}
                  mode="datetime"
                  onValueChange={(_event, nextValue) => {
                    if (nextValue) {
                      setReleaseAt(nextValue);
                      clearError();
                    }
                  }}
                  themeVariant={isDark ? "dark" : "light"}
                  value={releaseAt}
                />
                <Pressable
                  accessibilityRole="button"
                  hitSlop={6}
                  onPress={() => {
                    setReleaseAt(null);
                    clearError();
                    void Haptics.selectionAsync();
                  }}
                  style={styles.clearDateButton}
                >
                  <Text
                    style={[styles.clearDateText, { color: theme.mutedText }]}
                  >
                    Clear date
                  </Text>
                </Pressable>
              </View>
            </View>
          ) : (
            <Pressable
              accessibilityRole="button"
              onPress={() => {
                setReleaseAt(defaultReleaseDate());
                clearError();
                void Haptics.selectionAsync();
              }}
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
                style={[styles.addDateButtonText, { color: theme.primary }]}
              >
                Add release date
              </Text>
            </Pressable>
          )}
          <Text style={[styles.helperText, { color: theme.mutedText }]}>
            Leave empty to go live immediately. Private videos ignore this date.
          </Text>
        </View>

        {renderErrorBanner("settings")}

        <View style={styles.footerRow}>
          <Pressable
            accessibilityRole="button"
            disabled={isSubmitting}
            onPress={() => handleStepChange("source")}
            style={({ pressed }) => [
              styles.secondaryButton,
              styles.footerBack,
              {
                backgroundColor: pressed ? theme.secondary : "transparent",
                borderColor: theme.border,
                opacity: isSubmitting ? 0.6 : 1,
              },
            ]}
          >
            <Text style={[styles.secondaryButtonText, { color: theme.text }]}>
              Back
            </Text>
          </Pressable>
          <Pressable
            accessibilityLabel={submitLabel}
            accessibilityRole="button"
            accessibilityState={{ busy: isSubmitting, disabled: isSubmitting }}
            disabled={isSubmitting}
            onPress={() => void runSubmit()}
            style={({ pressed }) => [
              styles.primaryButton,
              styles.footerNext,
              {
                backgroundColor: theme.primary,
                opacity: pressOpacity(isSubmitting, pressed),
              },
            ]}
          >
            {isSubmitting ? (
              <ActivityIndicator color={theme.primaryForeground} size="small" />
            ) : null}
            <Text
              style={[
                styles.primaryButtonText,
                { color: theme.primaryForeground },
              ]}
            >
              {submitLabel}
            </Text>
            {isSubmitting ? null : (
              <Ionicons
                color={theme.primaryForeground}
                name="checkmark-circle"
                size={17}
              />
            )}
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
                  if (isSubmitting) {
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
                    opacity: isSubmitting ? 0.5 : 1,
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
                  Step {stepNumber} of 3
                </Text>
              </View>
            </View>

            <View style={styles.titleBlock}>
              <Text style={[styles.pageTitle, { color: theme.text }]}>
                New Video
              </Text>
              <Text style={[styles.pageSubtitle, { color: theme.mutedText }]}>
                Share your music videos or live performances. Upload a video or
                link one from YouTube.
              </Text>
            </View>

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
  clearDateButton: { marginLeft: "auto", paddingVertical: 6 },
  clearDateText: { fontSize: 11.5, fontWeight: "700" },
  content: {
    gap: 16,
    paddingBottom: 56,
    paddingHorizontal: 20,
    paddingTop: 8,
  },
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
  dateValue: { fontSize: 14, fontWeight: "700" },
  descriptionInput: {
    minHeight: 88,
    paddingTop: 12,
  },
  emptyResults: {
    fontSize: 12.5,
    fontWeight: "600",
    paddingHorizontal: 4,
    paddingVertical: 6,
  },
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
  linkedBadge: {
    alignItems: "center",
    alignSelf: "flex-start",
    borderRadius: 999,
    borderWidth: 1,
    flexDirection: "row",
    gap: 7,
    maxWidth: "100%",
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  linkedBadgeText: { flexShrink: 1, fontSize: 12, fontWeight: "700" },
  linkedBadges: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  linkedRemove: {
    alignItems: "center",
    height: 20,
    justifyContent: "center",
    width: 20,
  },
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
  pageSubtitle: { fontSize: 13.5, lineHeight: 19 },
  pageTitle: {
    fontSize: 30,
    fontWeight: "800",
    letterSpacing: -0.6,
  },
  previewFrame: {
    aspectRatio: 16 / 9,
    backgroundColor: "#000000",
    borderRadius: 14,
    overflow: "hidden",
    width: "100%",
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
  proCallout: {
    borderRadius: 16,
    borderWidth: 1,
    gap: 8,
    padding: 14,
  },
  proHeader: {
    alignItems: "center",
    flexDirection: "row",
    gap: 8,
    marginBottom: 2,
  },
  proHeaderText: { flex: 1, fontSize: 12.5, fontWeight: "700" },
  proPill: {
    borderRadius: 999,
    paddingHorizontal: 9,
    paddingVertical: 3,
  },
  proPillText: { fontSize: 11, fontWeight: "800", letterSpacing: 0.2 },
  proRow: {
    alignItems: "center",
    flexDirection: "row",
    gap: 8,
  },
  proRowText: { flex: 1, fontSize: 12.5, lineHeight: 17 },
  progressCard: {
    borderRadius: 16,
    borderWidth: 1,
    gap: 10,
    padding: 14,
  },
  progressFill: { borderRadius: 999, height: 8 },
  progressHeader: {
    alignItems: "center",
    flexDirection: "row",
    justifyContent: "space-between",
  },
  progressLabel: { fontSize: 13.5, fontWeight: "800" },
  progressPercent: { fontSize: 12.5, fontWeight: "700" },
  progressTrack: {
    borderRadius: 999,
    height: 8,
    overflow: "hidden",
    width: "100%",
  },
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
  readyBadge: {
    backgroundColor: "rgba(52, 211, 153, 0.16)",
    borderRadius: 999,
    paddingHorizontal: 8,
    paddingVertical: 3,
  },
  readyBadgeText: {
    color: "#34D399",
    fontSize: 9.5,
    fontWeight: "800",
    letterSpacing: 0.6,
    textTransform: "uppercase",
  },
  replaceButton: {
    borderRadius: 999,
    borderWidth: 1,
    paddingHorizontal: 11,
    paddingVertical: 7,
  },
  replaceButtonText: { fontSize: 11, fontWeight: "800" },
  resultGroup: { gap: 2, padding: 6 },
  resultGroupLabel: {
    fontSize: 10,
    fontWeight: "800",
    letterSpacing: 1,
    paddingHorizontal: 6,
    paddingVertical: 4,
    textTransform: "uppercase",
  },
  resultIcon: {
    alignItems: "center",
    borderRadius: 10,
    height: 32,
    justifyContent: "center",
    width: 32,
  },
  resultRow: {
    alignItems: "center",
    borderRadius: 12,
    flexDirection: "row",
    gap: 10,
    paddingHorizontal: 6,
    paddingVertical: 7,
  },
  resultSubtitle: { fontSize: 11, lineHeight: 15, marginTop: 1 },
  resultText: { flex: 1 },
  resultTitle: { fontSize: 13.5, fontWeight: "700" },
  resultsCard: {
    borderRadius: 16,
    borderWidth: 1,
    padding: 4,
  },
  searchInput: {
    flex: 1,
    fontSize: 14,
    fontWeight: "600",
    paddingVertical: 0,
  },
  searchWrap: {
    alignItems: "center",
    borderRadius: 14,
    borderWidth: 1,
    flexDirection: "row",
    gap: 9,
    paddingHorizontal: 13,
    paddingVertical: 12,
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
  segment: {
    alignItems: "center",
    borderRadius: 11,
    borderWidth: 1,
    flex: 1,
    flexDirection: "row",
    gap: 6,
    justifyContent: "center",
    paddingVertical: 11,
  },
  segmentText: { fontSize: 12.5, fontWeight: "800" },
  segmented: {
    borderRadius: 14,
    borderWidth: 1,
    flexDirection: "row",
    gap: 4,
    padding: 4,
  },
  selectedCard: {
    borderRadius: 18,
    borderWidth: 1,
    gap: 12,
    padding: 12,
  },
  selectedDetail: { flexShrink: 1, fontSize: 11.5, fontWeight: "600" },
  selectedDetailRow: {
    alignItems: "center",
    flexDirection: "row",
    gap: 8,
    marginTop: 5,
  },
  selectedMeta: { flex: 1, gap: 1 },
  selectedMetaRow: {
    alignItems: "center",
    flexDirection: "row",
    gap: 10,
  },
  selectedName: { fontSize: 14, fontWeight: "800" },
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
  titleBlock: { gap: 6 },
  uploadEmpty: {
    alignItems: "center",
    borderRadius: 18,
    borderStyle: "dashed",
    borderWidth: 1.5,
    gap: 7,
    paddingHorizontal: 18,
    paddingVertical: 24,
  },
  uploadEmptyHint: { fontSize: 11.5, fontWeight: "600" },
  uploadEmptyIcon: {
    alignItems: "center",
    borderRadius: 999,
    height: 50,
    justifyContent: "center",
    marginBottom: 2,
    width: 50,
  },
  uploadEmptyTitle: { fontSize: 14, fontWeight: "800" },
});
