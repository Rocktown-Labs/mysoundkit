/* oxlint-disable one-var, sort-vars, complexity, react/purity, no-void */
/* eslint-disable one-var, sort-vars, complexity, react/purity, no-void */
import { Ionicons } from "@expo/vector-icons";
import DateTimePicker from "@react-native-community/datetimepicker";
import * as DocumentPicker from "expo-document-picker";
import * as Haptics from "expo-haptics";
import { Image } from "expo-image";
import * as ImagePicker from "expo-image-picker";
import { Stack, router } from "expo-router";
import { useRef, useState } from "react";
import {
  ActivityIndicator,
  Alert,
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
import { TrackUploadOverlay } from "@/components/tracks/upload-progress-overlay";
import type {
  CreatedTrackSummary,
  TrackSubmitStage,
} from "@/components/tracks/upload-progress-overlay";
import { MEDIA_BASE_URL } from "@/lib/api";
import { authClient } from "@/lib/auth-client";
import { NAV_THEME } from "@/lib/constants";
import {
  useCreateTrackMutation,
  useFinalizeTrackUploadMutation,
  useSellerStatusQuery,
} from "@/lib/soundkit-api";
import { resolveFileSize, uploadTrackFile } from "@/lib/track-upload";
import {
  DEFAULT_TRACK_GENRE,
  SINGLE_TRACK_PRICE_USD,
  TRACK_GENRES,
  buildCreateTrackBody,
  buildFinalizeUploadBody,
  formatFileSize,
  resolveTrackReleasePlan,
} from "@/lib/track-upload-protocol";
import type { TrackGenre } from "@/lib/track-upload-protocol";
import { useColorScheme } from "@/lib/use-color-scheme";

interface PickedFile {
  readonly mimeType: string;
  readonly name: string;
  readonly size: number;
  readonly uri: string;
}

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
  pressOpacity = (isDisabled: boolean, isPressed: boolean) => {
    if (isDisabled) {
      return 0.6;
    }

    return isPressed ? 0.85 : 1;
  },
  getErrorMessage = (error: unknown) =>
    error instanceof Error && error.message
      ? error.message
      : "Something went wrong while publishing your track. Please try again.";

/** Shared native New Track upload flow, used by both dashboard routes. */
export function NewTrackScreen() {
  const { colorScheme } = useColorScheme(),
    isDark = colorScheme === "dark",
    theme = isDark ? NAV_THEME.dark : NAV_THEME.light,
    { data: session, isPending: sessionPending } = authClient.useSession(),
    signedIn = Boolean(session?.user),
    sellerStatusQuery = useSellerStatusQuery(signedIn),
    createTrackMutation = useCreateTrackMutation(),
    finalizeMutation = useFinalizeTrackUploadMutation(),
    payoutsReady = sellerStatusQuery.data?.chargesEnabled === true;

  const scrollRef = useRef<ScrollView>(null),
    pendingTrackIdRef = useRef<string | null>(null),
    abortRef = useRef<AbortController | null>(null);

  const [title, setTitle] = useState(""),
    [genre, setGenre] = useState<TrackGenre>(DEFAULT_TRACK_GENRE),
    [cover, setCover] = useState<PickedFile | null>(null),
    [master, setMaster] = useState<PickedFile | null>(null),
    [releaseMode, setReleaseMode] = useState<"asap" | "scheduled">("asap"),
    [releaseAt, setReleaseAt] = useState<Date>(() => {
      const future = new Date();
      future.setDate(future.getDate() + 7);
      future.setHours(12, 0, 0, 0);
      return future;
    }),
    [monetize, setMonetize] = useState(false),
    [enrichLyrics, setEnrichLyrics] = useState(true),
    [rightsAccepted, setRightsAccepted] = useState(false),
    [formError, setFormError] = useState<string | null>(null),
    [isSavingDraft, setIsSavingDraft] = useState(false),
    [stage, setStage] = useState<TrackSubmitStage>("idle"),
    [uploadPercent, setUploadPercent] = useState(0),
    [uploadTitle, setUploadTitle] = useState(""),
    [uploadCaption, setUploadCaption] = useState(""),
    [errorMessage, setErrorMessage] = useState<string | null>(null),
    [createdSummary, setCreatedSummary] = useState<CreatedTrackSummary | null>(
      null
    ),
    busy =
      stage === "preparing" ||
      stage === "uploading" ||
      stage === "finalizing_upload",
    minReleaseDate = new Date(Date.now() + 60 * 60 * 1000),
    isPublicRelease =
      releaseMode === "asap" || releaseAt.getTime() > Date.now();

  const resetForm = () => {
    pendingTrackIdRef.current = null;
    setTitle("");
    setGenre(DEFAULT_TRACK_GENRE);
    setCover(null);
    setMaster(null);
    setReleaseMode("asap");
    const future = new Date();
    future.setDate(future.getDate() + 7);
    future.setHours(12, 0, 0, 0);
    setReleaseAt(future);
    setMonetize(false);
    setEnrichLyrics(true);
    setRightsAccepted(false);
    setFormError(null);
    setStage("idle");
    setUploadPercent(0);
    setUploadTitle("");
    setUploadCaption("");
    setErrorMessage(null);
    setCreatedSummary(null);
    scrollRef.current?.scrollTo({ animated: false, y: 0 });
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
      setFormError(null);
      void Haptics.selectionAsync();
    } catch {
      setFormError(
        "Could not open your photo library. Check Photos access and try again."
      );
    }
  };

  const pickMaster = async () => {
    if (busy) {
      return;
    }

    try {
      const result = await DocumentPicker.getDocumentAsync({
        copyToCacheDirectory: true,
        multiple: false,
        type: ["audio/*"],
      });

      if (result.canceled || !result.assets?.[0]) {
        return;
      }

      const [asset] = result.assets,
        size = resolveFileSize(asset.uri, asset.size);

      if (size <= 0) {
        setFormError(
          "That audio file looks empty. Pick a different master file."
        );
        return;
      }

      setMaster({
        mimeType: resolveAudioMimeType(asset.name, asset.mimeType),
        name: asset.name,
        size,
        uri: asset.uri,
      });
      setFormError(null);
      void Haptics.selectionAsync();
    } catch {
      setFormError("Could not open your files. Pick the master audio again.");
    }
  };

  const handleSaveDraft = async () => {
    const trimmedTitle = title.trim();

    if (!trimmedTitle) {
      setFormError("Add a track name before saving your draft.");
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error);
      return;
    }

    setFormError(null);
    setIsSavingDraft(true);
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    try {
      await createTrackMutation.mutateAsync(
        buildCreateTrackBody({
          genre,
          isForSale: false,
          title: trimmedTitle,
        })
      );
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
      setFormError(getErrorMessage(error));
      setIsSavingDraft(false);
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error);
    }
  };

  const runPublish = async () => {
    const trimmedTitle = title.trim();

    if (!trimmedTitle) {
      setFormError("Add a track name to continue.");
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error);
      return;
    }
    if (!master) {
      setFormError("Choose your master audio file to continue.");
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error);
      return;
    }
    if (!cover) {
      setFormError("Add cover artwork — it's required for a public release.");
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error);
      return;
    }
    if (!rightsAccepted) {
      setFormError("Confirm you own or control the rights to this music.");
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error);
      return;
    }

    setFormError(null);
    setErrorMessage(null);
    setUploadPercent(0);
    setUploadTitle("");
    setUploadCaption("");

    const controller = new AbortController();
    abortRef.current = controller;

    try {
      let trackId = pendingTrackIdRef.current;

      setStage("preparing");
      if (!trackId) {
        const created = await createTrackMutation.mutateAsync(
          buildCreateTrackBody({
            genre,
            isForSale: payoutsReady && monetize,
            title: trimmedTitle,
          })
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
        signal: controller.signal,
      });

      setUploadTitle("Uploading master audio...");
      setUploadCaption(
        `${master.name} · ${formatFileSize(master.size)} · Direct to storage`
      );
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
        signal: controller.signal,
      });
      setUploadPercent(100);

      setUploadTitle("Finalizing uploaded audio...");
      setUploadCaption("Registering audio assets...");
      setStage("finalizing_upload");

      const release = resolveTrackReleasePlan({
        isPublicRelease,
        releaseAt: releaseMode === "scheduled" ? releaseAt : null,
      });

      await finalizeMutation.mutateAsync({
        body: buildFinalizeUploadBody({
          cover: {
            fileName: uploadedCover.name,
            mimeType: uploadedCover.type,
            objectKey: uploadedCover.key,
            sizeBytes: uploadedCover.size,
          },
          master: {
            fileName: uploadedMaster.name,
            mimeType: uploadedMaster.type,
            objectKey: uploadedMaster.key,
            sizeBytes: uploadedMaster.size,
          },
          mediaBaseUrl: MEDIA_BASE_URL,
          settlement: {
            enrichLyrics,
            release,
            requireCoverArt: true,
          },
        }),
        trackId,
      });

      setCreatedSummary({
        coverUri: cover.uri,
        genre,
        isPublic: release.isPublic,
        masterName: uploadedMaster.name,
        masterSizeLabel: formatFileSize(uploadedMaster.size),
        releaseLabel: release.releaseAt
          ? `Scheduled · ${formatReleaseDate(releaseAt)}`
          : "Release ASAP",
        title: trimmedTitle,
      });
      setStage("settled");
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    } catch (error) {
      if (controller.signal.aborted) {
        setStage("idle");
        return;
      }

      setErrorMessage(getErrorMessage(error));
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
                Sign in with your artist account to upload a master, add cover
                artwork, and release your next track.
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

  return (
    <>
      <Stack.Screen options={{ headerShown: false }} />
      <Container>
        <KeyboardAvoidingView
          behavior={Platform.OS === "ios" ? "padding" : undefined}
          style={styles.flex}
        >
          <ScrollView
            ref={scrollRef}
            contentContainerStyle={styles.content}
            contentInsetAdjustmentBehavior="automatic"
            keyboardShouldPersistTaps="handled"
            showsVerticalScrollIndicator={false}
            style={{ backgroundColor: theme.background }}
          >
            {/* Header */}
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
              <View style={[styles.draftPill, { borderColor: theme.border }]}>
                <View
                  style={[styles.draftDot, { backgroundColor: theme.primary }]}
                />
                <Text
                  style={[styles.draftPillText, { color: theme.mutedText }]}
                >
                  New Release
                </Text>
              </View>
            </View>

            <View style={styles.titleBlock}>
              <Text style={[styles.pageTitle, { color: theme.text }]}>
                New Track
              </Text>
              <Text style={[styles.pageSubtitle, { color: theme.mutedText }]}>
                Upload a song, cover artwork, and release details.
              </Text>
            </View>

            {/* Track Details */}
            <View
              style={[
                styles.card,
                { backgroundColor: theme.card, borderColor: theme.border },
              ]}
            >
              <View style={styles.sectionHeader}>
                <View
                  style={[
                    styles.iconTileSmall,
                    { backgroundColor: "rgba(184, 163, 255, 0.12)" },
                  ]}
                >
                  <Ionicons
                    color={theme.primary}
                    name="musical-notes"
                    size={16}
                  />
                </View>
                <View style={styles.sectionHeaderText}>
                  <Text style={[styles.sectionTitle, { color: theme.text }]}>
                    Track Details
                  </Text>
                  <Text
                    style={[styles.sectionSubtitle, { color: theme.mutedText }]}
                  >
                    Basic information and categorization
                  </Text>
                </View>
              </View>

              <View style={styles.fieldBlock}>
                <Text style={[styles.fieldLabel, { color: theme.primary }]}>
                  Cover Artwork
                </Text>
                <Pressable
                  accessibilityLabel="Upload track cover"
                  accessibilityRole="button"
                  onPress={() => void pickCover()}
                  style={({ pressed }) => [
                    styles.coverPickerRow,
                    { opacity: pressed ? 0.85 : 1 },
                  ]}
                >
                  {cover ? (
                    <View style={styles.coverPreviewWrap}>
                      <Image
                        contentFit="cover"
                        source={{ uri: cover.uri }}
                        style={styles.coverPreview}
                      />
                      <View
                        style={[
                          styles.coverEditBadge,
                          { backgroundColor: theme.primary },
                        ]}
                      >
                        <Text
                          style={[
                            styles.coverEditBadgeText,
                            { color: theme.primaryForeground },
                          ]}
                        >
                          Change
                        </Text>
                      </View>
                    </View>
                  ) : (
                    <View
                      style={[
                        styles.coverEmpty,
                        {
                          backgroundColor: theme.muted,
                          borderColor: "rgba(184, 163, 255, 0.38)",
                        },
                      ]}
                    >
                      <View
                        style={[
                          styles.coverEmptyIcon,
                          { backgroundColor: "rgba(184, 163, 255, 0.14)" },
                        ]}
                      >
                        <Ionicons color={theme.primary} name="add" size={24} />
                      </View>
                      <Text
                        style={[styles.coverEmptyTitle, { color: theme.text }]}
                      >
                        Upload Cover
                      </Text>
                      <Text
                        style={[
                          styles.coverEmptyHint,
                          { color: theme.mutedText },
                        ]}
                      >
                        PNG or JPG
                      </Text>
                    </View>
                  )}
                  <View style={styles.coverMeta}>
                    <Text
                      style={[styles.coverMetaTitle, { color: theme.text }]}
                    >
                      {cover
                        ? "Cover artwork attached"
                        : "High resolution artwork"}
                    </Text>
                    <Text
                      style={[styles.coverMetaText, { color: theme.mutedText }]}
                    >
                      {cover
                        ? `${cover.name} · ${formatFileSize(cover.size)}`
                        : "Square artwork (PNG, JPG, JPEG). Required for public release."}
                    </Text>
                  </View>
                </Pressable>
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
                    if (formError) {
                      setFormError(null);
                    }
                  }}
                  placeholder="e.g. Midnight Vibes"
                  placeholderTextColor={theme.mutedText}
                  returnKeyType="done"
                  selectionColor={theme.primary}
                  style={[
                    styles.input,
                    {
                      backgroundColor: theme.muted,
                      borderColor:
                        formError && !title.trim() && stage === "idle"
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
                <View style={styles.chipWrap}>
                  {TRACK_GENRES.map((item) => {
                    const selected = item === genre;

                    return (
                      <Pressable
                        accessibilityRole="button"
                        key={item}
                        onPress={() => {
                          setGenre(item);
                          void Haptics.selectionAsync();
                        }}
                        style={({ pressed }) => [
                          styles.chip,
                          {
                            backgroundColor: selected
                              ? "rgba(184, 163, 255, 0.16)"
                              : theme.secondary,
                            borderColor: selected
                              ? theme.primary
                              : theme.border,
                            opacity: pressed ? 0.8 : 1,
                          },
                        ]}
                      >
                        <Text
                          style={[
                            styles.chipText,
                            {
                              color: selected ? theme.primary : theme.mutedText,
                            },
                          ]}
                        >
                          {item}
                        </Text>
                      </Pressable>
                    );
                  })}
                </View>
              </View>
            </View>

            {/* Audio Assets */}
            <View
              style={[
                styles.card,
                { backgroundColor: theme.card, borderColor: theme.border },
              ]}
            >
              <View style={styles.sectionHeader}>
                <View
                  style={[
                    styles.iconTileSmall,
                    { backgroundColor: "rgba(184, 163, 255, 0.12)" },
                  ]}
                >
                  <Ionicons
                    color={theme.primary}
                    name="cloud-upload-outline"
                    size={17}
                  />
                </View>
                <View style={styles.sectionHeaderText}>
                  <Text style={[styles.sectionTitle, { color: theme.text }]}>
                    Audio Assets
                  </Text>
                  <Text
                    style={[styles.sectionSubtitle, { color: theme.mutedText }]}
                  >
                    Master, instrumental and stems
                  </Text>
                </View>
              </View>

              <View style={styles.fieldBlock}>
                <Text style={[styles.fieldLabel, { color: theme.primary }]}>
                  Master File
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
                    <View
                      style={[
                        styles.masterPlay,
                        { backgroundColor: theme.primary },
                      ]}
                    >
                      <Ionicons
                        color={theme.primaryForeground}
                        name="play"
                        size={16}
                        style={{ marginLeft: 2 }}
                      />
                    </View>
                    <View style={styles.masterMeta}>
                      <Text
                        numberOfLines={1}
                        style={[styles.masterName, { color: theme.text }]}
                      >
                        {master.name}
                      </Text>
                      <Text
                        numberOfLines={1}
                        style={[styles.masterSize, { color: theme.mutedText }]}
                      >
                        {formatFileSize(master.size)} · {master.mimeType}
                      </Text>
                      <View style={styles.readyPill}>
                        <View style={styles.readyDot} />
                        <Text style={styles.readyPillText}>
                          Ready to upload
                        </Text>
                      </View>
                    </View>
                    <Pressable
                      accessibilityLabel="Replace master audio"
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
                        style={[
                          styles.replaceButtonText,
                          { color: theme.primary },
                        ]}
                      >
                        Replace
                      </Text>
                    </Pressable>
                  </View>
                ) : (
                  <Pressable
                    accessibilityLabel="Choose master audio file"
                    accessibilityRole="button"
                    onPress={() => void pickMaster()}
                    style={({ pressed }) => [
                      styles.masterEmpty,
                      {
                        backgroundColor: theme.muted,
                        borderColor:
                          formError && !master && stage === "idle"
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
                      <Text
                        style={[styles.masterSize, { color: theme.mutedText }]}
                      >
                        WAV, MP3, or AIFF · Highest quality (WAV preferred)
                      </Text>
                    </View>
                  </Pressable>
                )}
                <Text style={[styles.helperText, { color: theme.mutedText }]}>
                  Your original master is stored untouched. SoundKit prepares
                  the streaming version automatically.
                </Text>
              </View>
            </View>

            {/* Distribution & Sales */}
            <View
              style={[
                styles.card,
                { backgroundColor: theme.card, borderColor: theme.border },
              ]}
            >
              <View style={styles.sectionHeader}>
                <View
                  style={[
                    styles.iconTileSmall,
                    { backgroundColor: "rgba(184, 163, 255, 0.12)" },
                  ]}
                >
                  <Ionicons
                    color={theme.primary}
                    name="cash-outline"
                    size={17}
                  />
                </View>
                <View style={styles.sectionHeaderText}>
                  <Text style={[styles.sectionTitle, { color: theme.text }]}>
                    Distribution &amp; Sales
                  </Text>
                  <Text
                    style={[styles.sectionSubtitle, { color: theme.mutedText }]}
                  >
                    Pricing, release plan and strategy
                  </Text>
                </View>
              </View>

              <View style={styles.fieldBlock}>
                <Text style={[styles.fieldLabel, { color: theme.mutedText }]}>
                  Release Schedule
                </Text>
                <Text
                  style={[
                    styles.helperText,
                    styles.helperTight,
                    { color: theme.mutedText },
                  ]}
                >
                  Choose whether your track drops immediately or on a specific
                  target release date.
                </Text>

                {(
                  [
                    {
                      description:
                        "Publish as soon as assets finish processing",
                      icon: "flash" as const,
                      label: "Release ASAP (Immediate)",
                      value: "asap" as const,
                    },
                    {
                      description:
                        "Pick a future date to go live like real streaming",
                      icon: "calendar-outline" as const,
                      label: "Schedule Release Date",
                      value: "scheduled" as const,
                    },
                  ] as const
                ).map((option) => {
                  const selected = releaseMode === option.value;

                  return (
                    <Pressable
                      accessibilityRole="radio"
                      accessibilityState={{ checked: selected }}
                      key={option.value}
                      onPress={() => {
                        setReleaseMode(option.value);
                        void Haptics.selectionAsync();
                      }}
                      style={({ pressed }) => [
                        styles.optionCard,
                        {
                          backgroundColor: selected
                            ? "rgba(184, 163, 255, 0.10)"
                            : theme.muted,
                          borderColor: selected ? theme.primary : theme.border,
                          opacity: pressed ? 0.85 : 1,
                        },
                      ]}
                    >
                      <View
                        style={[
                          styles.radioOuter,
                          {
                            borderColor: selected
                              ? theme.primary
                              : theme.mutedText,
                          },
                        ]}
                      >
                        {selected ? (
                          <View
                            style={[
                              styles.radioInner,
                              { backgroundColor: theme.primary },
                            ]}
                          />
                        ) : null}
                      </View>
                      <View style={styles.optionText}>
                        <View style={styles.optionLabelRow}>
                          <Ionicons
                            color={selected ? theme.primary : theme.mutedText}
                            name={option.icon}
                            size={14}
                          />
                          <Text
                            style={[
                              styles.optionLabel,
                              {
                                color: selected ? theme.text : theme.mutedText,
                              },
                            ]}
                          >
                            {option.label}
                          </Text>
                        </View>
                        <Text
                          style={[
                            styles.optionDescription,
                            { color: theme.mutedText },
                          ]}
                        >
                          {option.description}
                        </Text>
                      </View>
                    </Pressable>
                  );
                })}

                {releaseMode === "scheduled" ? (
                  <View
                    style={[
                      styles.dateCard,
                      {
                        backgroundColor: theme.muted,
                        borderColor: theme.border,
                      },
                    ]}
                  >
                    <Text
                      style={[styles.dateLabel, { color: theme.mutedText }]}
                    >
                      Expected Release Date &amp; Time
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

              <View
                style={[styles.settingRow, { borderTopColor: theme.border }]}
              >
                <View style={styles.settingText}>
                  <Text style={[styles.settingTitle, { color: theme.text }]}>
                    Monetize Track
                  </Text>
                  <Text
                    style={[
                      styles.settingDescription,
                      { color: theme.mutedText },
                    ]}
                  >
                    {payoutsReady
                      ? `Allow fans to purchase this track directly for $${SINGLE_TRACK_PRICE_USD.toFixed(2)}.`
                      : "Connect Stripe payouts in payout settings before you can sell this track."}
                  </Text>
                  {payoutsReady ? null : (
                    <Pressable
                      accessibilityRole="link"
                      hitSlop={6}
                      onPress={() =>
                        router.push("/dashboard/career/settings" as never)
                      }
                    >
                      <Text
                        style={[styles.settingLink, { color: theme.primary }]}
                      >
                        Go to payout settings
                      </Text>
                    </Pressable>
                  )}
                </View>
                <Switch
                  accessibilityLabel="Monetize track"
                  disabled={!payoutsReady || busy}
                  ios_backgroundColor={theme.border}
                  onValueChange={(value) => {
                    setMonetize(value);
                    void Haptics.selectionAsync();
                  }}
                  thumbColor={
                    Platform.OS === "android" ? theme.primary : undefined
                  }
                  trackColor={{ false: theme.border, true: theme.primary }}
                  value={payoutsReady && monetize}
                />
              </View>

              <View
                style={[styles.settingRow, { borderTopColor: theme.border }]}
              >
                <View style={styles.settingText}>
                  <Text style={[styles.settingTitle, { color: theme.text }]}>
                    Generate lyrics &amp; stems
                  </Text>
                  <Text
                    style={[
                      styles.settingDescription,
                      { color: theme.mutedText },
                    ]}
                  >
                    Splits vocals/instrumental and transcribes timed lyrics
                    automatically. Turn off to skip.
                  </Text>
                </View>
                <Switch
                  accessibilityLabel="Generate lyrics and stems"
                  disabled={busy}
                  ios_backgroundColor={theme.border}
                  onValueChange={(value) => {
                    setEnrichLyrics(value);
                    void Haptics.selectionAsync();
                  }}
                  thumbColor={
                    Platform.OS === "android" ? theme.primary : undefined
                  }
                  trackColor={{ false: theme.border, true: theme.primary }}
                  value={enrichLyrics}
                />
              </View>
            </View>

            {/* Rights & Publish */}
            <View
              style={[
                styles.card,
                { backgroundColor: theme.card, borderColor: theme.border },
              ]}
            >
              <View style={styles.sectionHeader}>
                <View
                  style={[
                    styles.iconTileSmall,
                    { backgroundColor: "rgba(184, 163, 255, 0.12)" },
                  ]}
                >
                  <Ionicons
                    color={theme.primary}
                    name="shield-checkmark-outline"
                    size={17}
                  />
                </View>
                <View style={styles.sectionHeaderText}>
                  <Text style={[styles.sectionTitle, { color: theme.text }]}>
                    Rights &amp; Publish
                  </Text>
                  <Text
                    style={[styles.sectionSubtitle, { color: theme.mutedText }]}
                  >
                    Confirm ownership and choose how to save
                  </Text>
                </View>
              </View>

              <Pressable
                accessibilityRole="checkbox"
                accessibilityState={{ checked: rightsAccepted }}
                onPress={() => {
                  setRightsAccepted((value) => !value);
                  if (formError) {
                    setFormError(null);
                  }
                  void Haptics.selectionAsync();
                }}
                style={styles.rightsRow}
              >
                <View
                  style={[
                    styles.checkbox,
                    {
                      backgroundColor: rightsAccepted
                        ? theme.primary
                        : "transparent",
                      borderColor:
                        rightsAccepted || !formError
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
                  I own or control the rights to upload, distribute, and sell
                  this music on SoundKit.
                </Text>
              </Pressable>

              <View
                style={[
                  styles.noteRow,
                  { backgroundColor: theme.muted, borderColor: theme.border },
                ]}
              >
                <Ionicons
                  color={theme.primary}
                  name="information-circle-outline"
                  size={16}
                />
                <Text style={[styles.noteText, { color: theme.mutedText }]}>
                  Complete Setup publishes your release for streaming as soon as
                  processing finishes. Save Draft keeps it private until
                  you&apos;re ready.
                </Text>
              </View>

              {isPublicRelease && releaseMode === "scheduled" ? (
                <Text style={[styles.scheduleHint, { color: theme.mutedText }]}>
                  Goes live on {formatReleaseDate(releaseAt)}.
                </Text>
              ) : null}

              {formError ? (
                <View
                  style={[
                    styles.errorBanner,
                    {
                      backgroundColor: "rgba(224, 93, 77, 0.10)",
                      borderColor: "rgba(224, 93, 77, 0.35)",
                    },
                  ]}
                >
                  <Text
                    style={[
                      styles.errorBannerText,
                      { color: theme.destructive },
                    ]}
                  >
                    {formError}
                  </Text>
                </View>
              ) : null}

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
                  Complete Setup
                </Text>
                <Ionicons
                  color={theme.primaryForeground}
                  name="checkmark-circle"
                  size={17}
                />
              </Pressable>

              <Pressable
                accessibilityRole="button"
                disabled={busy || isSavingDraft}
                onPress={() => void handleSaveDraft()}
                style={({ pressed }) => [
                  styles.secondaryButton,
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
                <Text
                  style={[styles.secondaryButtonText, { color: theme.text }]}
                >
                  {isSavingDraft ? "Saving Draft..." : "Save Draft"}
                </Text>
              </Pressable>
            </View>

            <Text style={[styles.footerNote, { color: theme.mutedText }]}>
              Track uploads, timed lyrics, and stems are free on every plan.
            </Text>
          </ScrollView>
        </KeyboardAvoidingView>

        <TrackUploadOverlay
          created={createdSummary}
          errorMessage={errorMessage}
          onDismissError={() => {
            pendingTrackIdRef.current = null;
            setStage("idle");
            setErrorMessage(null);
            void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
          }}
          onDone={() => {
            resetForm();
            void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
            router.replace("/dashboard/music/tracks" as never);
          }}
          onRetry={() => void runPublish()}
          onUploadAnother={resetForm}
          stage={stage}
          uploadCaption={uploadCaption}
          uploadPercent={uploadPercent}
          uploadTitle={uploadTitle}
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
  card: {
    borderRadius: 22,
    borderWidth: 1,
    gap: 20,
    padding: 18,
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
  chip: {
    borderRadius: 999,
    borderWidth: 1,
    paddingHorizontal: 13,
    paddingVertical: 8,
  },
  chipText: { fontSize: 12.5, fontWeight: "700" },
  chipWrap: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  content: {
    gap: 16,
    paddingBottom: 56,
    paddingHorizontal: 20,
    paddingTop: 8,
  },
  coverEditBadge: {
    borderRadius: 999,
    bottom: 6,
    paddingHorizontal: 9,
    paddingVertical: 4,
    position: "absolute",
    right: 6,
  },
  coverEditBadgeText: { fontSize: 10, fontWeight: "800" },
  coverEmpty: {
    alignItems: "center",
    borderRadius: 18,
    borderStyle: "dashed",
    borderWidth: 1.5,
    gap: 6,
    height: 116,
    justifyContent: "center",
    width: 116,
  },
  coverEmptyHint: { fontSize: 10, fontWeight: "600" },
  coverEmptyIcon: {
    alignItems: "center",
    borderRadius: 999,
    height: 40,
    justifyContent: "center",
    width: 40,
  },
  coverEmptyTitle: { fontSize: 12, fontWeight: "800" },
  coverMeta: { flex: 1, gap: 4 },
  coverMetaText: { fontSize: 12, lineHeight: 17 },
  coverMetaTitle: { fontSize: 14, fontWeight: "800" },
  coverPickerRow: { alignItems: "center", flexDirection: "row", gap: 14 },
  coverPreview: { borderRadius: 18, height: 116, width: 116 },
  coverPreviewWrap: { height: 116, width: 116 },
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
  draftDot: { borderRadius: 999, height: 6, width: 6 },
  draftPill: {
    alignItems: "center",
    borderRadius: 999,
    borderWidth: 1,
    flexDirection: "row",
    gap: 6,
    paddingHorizontal: 11,
    paddingVertical: 6,
  },
  draftPillText: {
    fontSize: 10.5,
    fontWeight: "700",
    letterSpacing: 0.4,
    textTransform: "uppercase",
  },
  errorBanner: {
    borderRadius: 14,
    borderWidth: 1,
    paddingHorizontal: 14,
    paddingVertical: 11,
  },
  errorBannerText: { fontSize: 12.5, fontWeight: "600", lineHeight: 18 },
  fieldBlock: { gap: 10 },
  fieldLabel: {
    fontSize: 11,
    fontWeight: "800",
    letterSpacing: 1.1,
    textTransform: "uppercase",
  },
  flex: { flex: 1 },
  footerNote: {
    fontSize: 11.5,
    lineHeight: 16,
    paddingHorizontal: 8,
    textAlign: "center",
  },
  fullWidth: { width: "100%" },
  headerRow: {
    alignItems: "center",
    flexDirection: "row",
    justifyContent: "space-between",
  },
  helperText: { fontSize: 11.5, lineHeight: 16 },
  helperTight: { marginTop: -4 },
  iconTile: {
    alignItems: "center",
    backgroundColor: "rgba(184, 163, 255, 0.12)",
    borderRadius: 20,
    height: 62,
    justifyContent: "center",
    width: 62,
  },
  iconTileSmall: {
    alignItems: "center",
    borderRadius: 12,
    height: 36,
    justifyContent: "center",
    width: 36,
  },
  input: {
    borderRadius: 14,
    borderWidth: 1,
    fontSize: 15,
    fontWeight: "600",
    paddingHorizontal: 14,
    paddingVertical: 14,
  },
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
  noteRow: {
    alignItems: "flex-start",
    borderRadius: 14,
    borderWidth: 1,
    flexDirection: "row",
    gap: 9,
    padding: 12,
  },
  noteText: { flex: 1, fontSize: 11.5, lineHeight: 16.5 },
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
  optionLabelRow: { alignItems: "center", flexDirection: "row", gap: 6 },
  optionText: { flex: 1 },
  pageSubtitle: { fontSize: 14, lineHeight: 20, marginTop: 4 },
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
  readyDot: {
    backgroundColor: "#34D399",
    borderRadius: 999,
    height: 5,
    width: 5,
  },
  readyPill: {
    alignItems: "center",
    flexDirection: "row",
    gap: 5,
    marginTop: 4,
  },
  readyPillText: {
    color: "#34D399",
    fontSize: 10,
    fontWeight: "700",
    letterSpacing: 0.2,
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
  scheduleHint: { fontSize: 11.5, marginTop: -6 },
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
  sectionHeader: { alignItems: "center", flexDirection: "row", gap: 11 },
  sectionHeaderText: { flex: 1, gap: 1 },
  sectionSubtitle: { fontSize: 11.5 },
  sectionTitle: { fontSize: 16.5, fontWeight: "800", letterSpacing: -0.2 },
  settingDescription: { fontSize: 11.5, lineHeight: 16, marginTop: 2 },
  settingLink: { fontSize: 11.5, fontWeight: "700", marginTop: 4 },
  settingRow: {
    alignItems: "center",
    borderTopWidth: 1,
    flexDirection: "row",
    gap: 14,
    paddingTop: 16,
  },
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
  titleBlock: { marginBottom: 6 },
});
