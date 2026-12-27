/* oxlint-disable one-var, sort-vars, complexity, react/purity, react/set-state-in-effect, react-hooks/exhaustive-deps, no-void, no-nested-ternary, react/todo */
/* eslint-disable one-var, sort-vars, complexity, react/purity, react/set-state-in-effect, react-hooks/exhaustive-deps, no-void, no-nested-ternary, react/todo */
import { Ionicons } from "@expo/vector-icons";
import * as DocumentPicker from "expo-document-picker";
import * as Haptics from "expo-haptics";
import { Image } from "expo-image";
import * as ImagePicker from "expo-image-picker";
import { Stack, router } from "expo-router";
import { useMemo, useRef, useState } from "react";
import {
  Alert,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";

import { Container } from "@/components/container";
import {
  CheckRow,
  CreationButton,
  CreationPageHeader,
  CreationTextField,
  ErrorBanner,
  FieldLabel,
  InfoBanner,
  LoadingRow,
  RadioCard,
  StepFooter,
  SummaryRow,
  useCreationTheme,
} from "@/components/creation/creation-controls";
import { SelectField } from "@/components/creation/select-field";
import { StepAccordion } from "@/components/creation/step-accordion";
import type { StepAccordionItem } from "@/components/creation/step-accordion";
import { MEDIA_BASE_URL } from "@/lib/api";
import { probeAudioDurationMs } from "@/lib/audio-duration-probe";
import { authClient } from "@/lib/auth-client";
import {
  DEFAULT_OPEN_VERSE_GENRE,
  OPEN_VERSE_ACCESS_OPTIONS,
  buildOpenVerseCoverAssetBody,
  buildOpenVerseListingBody,
  buildOpenVerseMasterAssetBody,
  buildOpenVerseTrackBody,
  defaultSlotEndSeconds,
  resolveOpenVerseGenres,
  validateOpenVerseAudio,
  validateOpenVerseDetails,
  validateOpenVersePublish,
} from "@/lib/open-verse-protocol";
import type {
  OpenVerseAccessMode,
  OpenVerseCredit,
  OpenVerseCreditRole,
  OpenVerseFormInput,
  OpenVerseStepId,
} from "@/lib/open-verse-protocol";
import {
  NativeApiError,
  useCreateOpenVerseMutation,
  useCreateTrackMutation,
  useGenresQuery,
  usePeopleSearchQuery,
  useTrackAssetMutation,
} from "@/lib/soundkit-api";
import type { CreateTrackBody } from "@/lib/soundkit-api";
import { resolveFileSize, uploadTrackFile } from "@/lib/track-upload";
import { formatFileSize } from "@/lib/track-upload-protocol";

interface PickedFile {
  readonly mimeType: string;
  readonly name: string;
  readonly size: number;
  readonly uri: string;
}

const STEP_IDS: readonly OpenVerseStepId[] = [
    "details",
    "audio",
    "permissions",
    "publish",
  ],
  AUDIO_MIME_TYPES: Record<string, string> = {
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
  CREDIT_ROLE_OPTIONS = ["Songwriter", "Producer"] as const,
  getExtension = (name: string) =>
    name.includes(".") ? (name.split(".").pop()?.toLowerCase() ?? "") : "",
  resolveAudioMimeType = (name: string, reported?: null | string) =>
    reported && reported !== "application/octet-stream"
      ? reported
      : (AUDIO_MIME_TYPES[getExtension(name)] ?? "audio/mpeg"),
  resolveImageMimeType = (name: string, reported?: null | string) =>
    reported && reported !== "application/octet-stream"
      ? reported
      : (IMAGE_MIME_TYPES[getExtension(name)] ?? "image/jpeg"),
  formatSeconds = (value: number) => `${Math.round(value * 10) / 10}s`,
  resolvePublishError = (error: unknown): string => {
    if (error instanceof NativeApiError) {
      if (error.status === 401) {
        return "Sign in again to publish your open verse.";
      }
      if (error.status === 403) {
        return "Your account can't publish open verses yet.";
      }
      if (error.status === 413) {
        return "That file is too large. Choose a smaller file and try again.";
      }
      if (error.status === 404) {
        return "We couldn't find one of the files. Pick it again and retry.";
      }
    }
    return error instanceof Error && error.message
      ? error.message
      : "We couldn't publish this open verse. Please try again.";
  };

/** Native New Open Verse flow: details, audio slot, permissions, publish. */
export function OpenVerseWizard() {
  const { theme } = useCreationTheme(),
    { data: session } = authClient.useSession(),
    signedIn = Boolean(session?.user),
    genresQuery = useGenresQuery(),
    createTrackMutation = useCreateTrackMutation(),
    trackAssetMutation = useTrackAssetMutation(),
    createOpenVerseMutation = useCreateOpenVerseMutation();

  const scrollRef = useRef<ScrollView>(null),
    pendingTrackRef = useRef<string | null>(null);

  const [lastStepNumber, setLastStepNumber] = useState(1),
    [step, setStep] = useState<null | OpenVerseStepId>("details"),
    [title, setTitle] = useState(""),
    [description, setDescription] = useState(""),
    [genre, setGenre] = useState<string | null>(null),
    [bpm, setBpm] = useState(""),
    [musicalKey, setMusicalKey] = useState(""),
    [artwork, setArtwork] = useState<PickedFile | null>(null),
    [master, setMaster] = useState<PickedFile | null>(null),
    [durationMs, setDurationMs] = useState<number | null>(null),
    [slotStartText, setSlotStartText] = useState("0"),
    [slotEndText, setSlotEndText] = useState(""),
    [accessMode, setAccessMode] = useState<OpenVerseAccessMode>("open"),
    [credits, setCredits] = useState<OpenVerseCredit[]>([]),
    [creditQuery, setCreditQuery] = useState(""),
    [creditRoleLabel, setCreditRoleLabel] = useState<string>("Songwriter"),
    [rightsAccepted, setRightsAccepted] = useState(false),
    [formError, setFormError] = useState<null | string>(null),
    [errorStepId, setErrorStepId] = useState<null | OpenVerseStepId>(null),
    [isPublishing, setIsPublishing] = useState(false),
    [publishStage, setPublishStage] = useState(""),
    [uploadPercent, setUploadPercent] = useState<null | number>(null);

  const genreOptions = useMemo(
      () => resolveOpenVerseGenres(genresQuery.data),
      [genresQuery.data]
    ),
    resolvedGenre = genre || genreOptions[0] || DEFAULT_OPEN_VERSE_GENRE,
    trimmedCreditQuery = creditQuery.trim(),
    peopleSearch = usePeopleSearchQuery(creditQuery),
    peopleResults = peopleSearch.data ?? [],
    selectedRole: OpenVerseCreditRole =
      creditRoleLabel === "Producer" ? "producer" : "songwriter",
    accessLabel =
      OPEN_VERSE_ACCESS_OPTIONS.find((option) => option.value === accessMode)
        ?.label ?? "Open to artists",
    slotStart = Number(slotStartText.trim() || "0"),
    slotEnd = Number(
      slotEndText.trim() || String(defaultSlotEndSeconds(durationMs))
    ),
    stepIndex = step ? STEP_IDS.indexOf(step) : -1,
    stepNumber = stepIndex >= 0 ? stepIndex + 1 : lastStepNumber,
    detailsComplete = Boolean(title.trim() && resolvedGenre),
    audioComplete = Boolean(master),
    input: OpenVerseFormInput = {
      accessMode,
      bpm,
      credits,
      description,
      durationMs,
      genre: resolvedGenre,
      master: master
        ? { mimeType: master.mimeType, name: master.name, size: master.size }
        : null,
      musicalKey,
      rightsAccepted,
      slotEndSeconds: slotEnd,
      slotStartSeconds: slotStart,
      title,
    };

  const clearError = () => {
    setFormError(null);
    setErrorStepId(null);
  };

  const failWith = (stepId: OpenVerseStepId, message: string) => {
    setErrorStepId(stepId);
    setFormError(message);
    setStep(stepId);
  };

  const handleStepChange = (nextStep: null | string) => {
    if (isPublishing) {
      return;
    }
    if (nextStep) {
      clearError();
      const nextIndex = STEP_IDS.indexOf(nextStep as OpenVerseStepId);
      if (nextIndex !== -1) {
        setLastStepNumber(nextIndex + 1);
      }
    }
    setStep(nextStep as null | OpenVerseStepId);
  };

  const pickArtwork = async () => {
    if (isPublishing) {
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
      setArtwork({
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
    if (isPublishing) {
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
        failWith(
          "audio",
          "That audio file looks empty. Pick a different file."
        );
        return;
      }
      const nextDuration = await probeAudioDurationMs(asset.uri);
      setMaster({
        mimeType: resolveAudioMimeType(asset.name, asset.mimeType),
        name: asset.name,
        size,
        uri: asset.uri,
      });
      setDurationMs(nextDuration);
      setSlotStartText("0");
      setSlotEndText(String(defaultSlotEndSeconds(nextDuration)));
      clearError();
      void Haptics.selectionAsync();
    } catch {
      failWith("audio", "Couldn't open your files. Please try again.");
    }
  };

  const addCredit = (credit: OpenVerseCredit) => {
    const alreadyAdded = credits.some(
      (entry) => entry.role === credit.role && entry.userId === credit.userId
    );
    if (alreadyAdded) {
      return;
    }
    setCredits((current) => [...current, credit]);
    setCreditQuery("");
    void Haptics.selectionAsync();
  };

  const removeCredit = (index: number) => {
    setCredits((current) => current.filter((_, i) => i !== index));
    void Haptics.selectionAsync();
  };

  const advance = (from: OpenVerseStepId, to: OpenVerseStepId) => {
    if (from === "details") {
      const issue = validateOpenVerseDetails(input);
      if (issue) {
        failWith(issue.stepId, issue.message);
        return;
      }
    }
    if (from === "audio") {
      const issue = validateOpenVerseAudio(input);
      if (issue) {
        failWith(issue.stepId, issue.message);
        return;
      }
    }
    clearError();
    const nextIndex = STEP_IDS.indexOf(to);
    if (nextIndex !== -1) {
      setLastStepNumber(nextIndex + 1);
    }
    setStep(to);
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
  };

  const runPublish = async () => {
    const issue = validateOpenVersePublish(input);
    if (issue) {
      failWith(issue.stepId, issue.message);
      return;
    }
    if (!master) {
      failWith("audio", "Choose the song file for this open verse.");
      return;
    }
    clearError();
    setIsPublishing(true);
    setUploadPercent(null);

    try {
      let trackId = pendingTrackRef.current;
      if (!trackId) {
        setPublishStage("Creating track");
        const created = await createTrackMutation.mutateAsync(
          buildOpenVerseTrackBody(input) as CreateTrackBody
        );
        trackId = created.id;
        pendingTrackRef.current = trackId;
      }

      setPublishStage("Uploading song");
      setUploadPercent(0);
      const uploadedMaster = await uploadTrackFile({
        file: {
          name: master.name,
          size: master.size,
          type: master.mimeType,
          uri: master.uri,
        },
        metadata: { trackId },
        onProgress: (fraction) => {
          const clamped = Math.max(0.01, Math.min(1, fraction));
          setUploadPercent(Math.round(clamped * 100));
        },
        route: "track-source",
      });
      setUploadPercent(100);

      let uploadedCover: { key: string } | null = null;
      if (artwork) {
        setPublishStage("Uploading artwork");
        uploadedCover = await uploadTrackFile({
          file: {
            name: artwork.name,
            size: artwork.size,
            type: artwork.mimeType,
            uri: artwork.uri,
          },
          route: "media",
        });
      }

      setPublishStage("Attaching files");
      await trackAssetMutation.mutateAsync({
        body: buildOpenVerseMasterAssetBody({
          durationMs,
          file: {
            mimeType: master.mimeType,
            name: master.name,
            size: master.size,
          },
          objectKey: uploadedMaster.key,
        }),
        trackId,
      });
      if (artwork && uploadedCover) {
        await trackAssetMutation.mutateAsync({
          body: buildOpenVerseCoverAssetBody({
            file: {
              mimeType: artwork.mimeType,
              name: artwork.name,
              size: artwork.size,
            },
            objectKey: uploadedCover.key,
            url: `${MEDIA_BASE_URL}/${uploadedCover.key}`,
          }),
          trackId,
        });
      }

      setPublishStage("Publishing open verse");
      await createOpenVerseMutation.mutateAsync(
        buildOpenVerseListingBody(input, trackId)
      );

      Alert.alert(
        "Open Verse published",
        "Artists can now find your open verse and submit a guest verse.",
        [
          {
            onPress: () => {
              router.replace("/dashboard/music/open-verses" as never);
            },
            text: "View Open Verses",
          },
        ]
      );
    } catch (error) {
      failWith("publish", resolvePublishError(error));
    } finally {
      setIsPublishing(false);
      setPublishStage("");
      setUploadPercent(null);
    }
  };

  const stepItems: StepAccordionItem[] = [
    {
      completed: detailsComplete,
      emptySubtitle: "Title, genre, and optional artwork",
      icon: "create-outline",
      id: "details",
      summary: detailsComplete ? title.trim() : null,
      title: "Details",
    },
    {
      completed: audioComplete,
      emptySubtitle: "Upload the song and choose the open slot",
      icon: "musical-notes-outline",
      id: "audio",
      summary: master
        ? `${master.name} · open from ${formatSeconds(slotStart)} to ${formatSeconds(slotEnd)}`
        : null,
      title: "Audio & Open Slot",
    },
    {
      completed: true,
      emptySubtitle: "Choose who can submit a verse",
      icon: "people-outline",
      id: "permissions",
      summary: accessLabel,
      title: "Permissions",
    },
    {
      completed: rightsAccepted,
      emptySubtitle: "Credits, rights, and publish",
      icon: "checkmark-done-outline",
      id: "publish",
      summary:
        credits.length > 0
          ? `${credits.length} ${credits.length === 1 ? "credit" : "credits"}`
          : rightsAccepted
            ? "Rights confirmed"
            : null,
      title: "Credits & Publish",
    },
  ];

  const renderArtwork = () => (
    <View style={styles.fieldBlock}>
      <FieldLabel theme={theme}>Artwork (Optional)</FieldLabel>
      {artwork ? (
        <View
          style={[
            styles.fileCard,
            { backgroundColor: theme.muted, borderColor: theme.border },
          ]}
        >
          <Image
            contentFit="cover"
            source={{ uri: artwork.uri }}
            style={styles.artworkThumb}
          />
          <View style={styles.fileText}>
            <Text
              numberOfLines={1}
              style={[styles.fileName, { color: theme.text }]}
            >
              {artwork.name}
            </Text>
            <Text style={[styles.fileMeta, { color: theme.mutedText }]}>
              {formatFileSize(artwork.size)}
            </Text>
          </View>
          <Pressable
            accessibilityLabel="Remove artwork"
            accessibilityRole="button"
            hitSlop={8}
            onPress={() => {
              setArtwork(null);
              void Haptics.selectionAsync();
            }}
            style={styles.removeButton}
          >
            <Ionicons color={theme.mutedText} name="close" size={18} />
          </Pressable>
        </View>
      ) : (
        <CreationButton
          disabled={isPublishing}
          icon="image-outline"
          label="Choose artwork"
          onPress={() => void pickArtwork()}
          theme={theme}
          variant="secondary"
        />
      )}
    </View>
  );

  const renderDetailsStep = () => (
    <>
      <CreationTextField
        editable={!isPublishing}
        label="Title"
        maxLength={120}
        onChangeText={(value) => {
          setTitle(value);
          clearError();
        }}
        placeholder="e.g. Midnight Drive"
        required
        theme={theme}
        value={title}
      />
      <CreationTextField
        editable={!isPublishing}
        hint="Tell artists what kind of verse fits this song."
        label="Description (Optional)"
        maxLength={2000}
        multiline
        onChangeText={(value) => {
          setDescription(value);
          clearError();
        }}
        placeholder="Add a short note for collaborators"
        theme={theme}
        value={description}
      />
      <View style={styles.fieldBlock}>
        <FieldLabel required theme={theme}>
          Genre
        </FieldLabel>
        <SelectField
          accessibilityLabel="Genre"
          disabled={isPublishing}
          onChange={(value) => {
            setGenre(value);
            clearError();
          }}
          options={genreOptions}
          placeholder="Select a genre"
          sheetTitle="Choose genre"
          value={resolvedGenre}
        />
      </View>
      <View style={styles.twoColumn}>
        <View style={styles.column}>
          <CreationTextField
            editable={!isPublishing}
            hint="Optional"
            keyboardType="number-pad"
            label="BPM"
            maxLength={3}
            onChangeText={(value) => {
              setBpm(value.replaceAll(/[^0-9]/gu, ""));
              clearError();
            }}
            placeholder="e.g. 92"
            theme={theme}
            value={bpm}
          />
        </View>
        <View style={styles.column}>
          <CreationTextField
            autoCapitalize="none"
            editable={!isPublishing}
            hint="Optional"
            label="Musical Key"
            maxLength={16}
            onChangeText={(value) => {
              setMusicalKey(value);
              clearError();
            }}
            placeholder="e.g. Cm"
            theme={theme}
            value={musicalKey}
          />
        </View>
      </View>
      {renderArtwork()}
      {errorStepId === "details" ? (
        <ErrorBanner message={formError} theme={theme} />
      ) : null}
      <StepFooter
        nextLabel="Next: Audio & Open Slot"
        onNext={() => advance("details", "audio")}
        theme={theme}
      />
    </>
  );

  const renderAudioStep = () => (
    <>
      <View style={styles.fieldBlock}>
        <FieldLabel required theme={theme}>
          Song File
        </FieldLabel>
        {master ? (
          <View
            style={[
              styles.fileCard,
              { backgroundColor: theme.muted, borderColor: theme.border },
            ]}
          >
            <View
              style={[
                styles.fileIcon,
                { backgroundColor: "rgba(184, 163, 255, 0.14)" },
              ]}
            >
              <Ionicons color={theme.primary} name="musical-notes" size={18} />
            </View>
            <View style={styles.fileText}>
              <Text
                numberOfLines={1}
                style={[styles.fileName, { color: theme.text }]}
              >
                {master.name}
              </Text>
              <Text style={[styles.fileMeta, { color: theme.mutedText }]}>
                {formatFileSize(master.size)}
                {durationMs ? ` · ${Math.round(durationMs / 1000)}s long` : ""}
              </Text>
            </View>
            <Pressable
              accessibilityLabel="Replace song file"
              accessibilityRole="button"
              disabled={isPublishing}
              hitSlop={8}
              onPress={() => void pickMaster()}
              style={styles.removeButton}
            >
              <Ionicons
                color={theme.mutedText}
                name="swap-horizontal"
                size={18}
              />
            </Pressable>
          </View>
        ) : (
          <CreationButton
            disabled={isPublishing}
            icon="cloud-upload-outline"
            label="Choose song file"
            onPress={() => void pickMaster()}
            theme={theme}
            variant="secondary"
          />
        )}
        <Text style={[styles.helperText, { color: theme.mutedText }]}>
          Upload the full song. The open slot is the part artists will hear and
          submit over.
        </Text>
      </View>

      <View style={styles.fieldBlock}>
        <FieldLabel required theme={theme}>
          Open Slot (Seconds)
        </FieldLabel>
        <View style={styles.twoColumn}>
          <View style={styles.column}>
            <CreationTextField
              editable={!isPublishing}
              keyboardType="numeric"
              label="Start"
              onChangeText={(value) => {
                setSlotStartText(value.replaceAll(/[^0-9.]/gu, ""));
                clearError();
              }}
              placeholder="0"
              theme={theme}
              value={slotStartText}
            />
          </View>
          <View style={styles.column}>
            <CreationTextField
              editable={!isPublishing}
              keyboardType="numeric"
              label="End"
              onChangeText={(value) => {
                setSlotEndText(value.replaceAll(/[^0-9.]/gu, ""));
                clearError();
              }}
              placeholder={String(defaultSlotEndSeconds(durationMs))}
              theme={theme}
              value={slotEndText}
            />
          </View>
        </View>
        <Text style={[styles.helperText, { color: theme.mutedText }]}>
          {durationMs
            ? `This song is ${Math.round(durationMs / 1000)} seconds long. The default slot uses the first 30 seconds.`
            : "The default slot uses the first 30 seconds of the song."}
        </Text>
      </View>

      {errorStepId === "audio" ? (
        <ErrorBanner message={formError} theme={theme} />
      ) : null}
      <StepFooter
        nextLabel="Next: Permissions"
        onBack={() => advance("audio", "details")}
        onNext={() => advance("audio", "permissions")}
        theme={theme}
      />
    </>
  );

  const renderPermissionsStep = () => (
    <>
      <View style={styles.fieldBlock}>
        <FieldLabel theme={theme}>Who Can Submit a Verse</FieldLabel>
        {OPEN_VERSE_ACCESS_OPTIONS.map((option) => (
          <RadioCard
            description={option.description}
            key={option.value}
            label={option.label}
            onPress={() => {
              setAccessMode(option.value);
              clearError();
            }}
            selected={accessMode === option.value}
            theme={theme}
          />
        ))}
      </View>
      {errorStepId === "permissions" ? (
        <ErrorBanner message={formError} theme={theme} />
      ) : null}
      <StepFooter
        nextLabel="Next: Credits & Publish"
        onBack={() => advance("permissions", "audio")}
        onNext={() => advance("permissions", "publish")}
        theme={theme}
      />
    </>
  );

  const renderPublishStep = () => (
    <>
      <View style={styles.fieldBlock}>
        <FieldLabel theme={theme}>Credits (Optional)</FieldLabel>
        <CreationTextField
          autoCapitalize="none"
          editable={!isPublishing}
          hint="Search by artist name or username."
          label="Add an Artist"
          onChangeText={setCreditQuery}
          placeholder="Search artists"
          theme={theme}
          value={creditQuery}
        />
        <SelectField
          accessibilityLabel="Credit role"
          disabled={isPublishing}
          onChange={setCreditRoleLabel}
          options={CREDIT_ROLE_OPTIONS}
          sheetTitle="Choose credit role"
          value={creditRoleLabel}
        />
        {trimmedCreditQuery.length >= 2 ? (
          <View
            style={[
              styles.resultsCard,
              { backgroundColor: theme.card, borderColor: theme.border },
            ]}
          >
            {peopleSearch.isLoading ? (
              <LoadingRow label="Searching artists" theme={theme} />
            ) : peopleResults.length > 0 ? (
              peopleResults.map((person) => (
                <Pressable
                  accessibilityLabel={`Add ${person.username}`}
                  accessibilityRole="button"
                  key={person.userId}
                  onPress={() =>
                    addCredit({
                      displayName: `${person.stageName || person.displayName || person.username} (@${person.username})`,
                      role: selectedRole,
                      userId: person.userId,
                    })
                  }
                  style={({ pressed }) => [
                    styles.resultRow,
                    { opacity: pressed ? 0.7 : 1 },
                  ]}
                >
                  <View style={styles.resultText}>
                    <Text
                      numberOfLines={1}
                      style={[styles.resultTitle, { color: theme.text }]}
                    >
                      {person.stageName ||
                        person.displayName ||
                        person.username}
                    </Text>
                    <Text
                      numberOfLines={1}
                      style={[styles.resultMeta, { color: theme.mutedText }]}
                    >
                      @{person.username}
                    </Text>
                  </View>
                  <Ionicons
                    color={theme.primary}
                    name="add-circle-outline"
                    size={20}
                  />
                </Pressable>
              ))
            ) : (
              <Text style={[styles.helperText, { color: theme.mutedText }]}>
                No artists match this search.
              </Text>
            )}
          </View>
        ) : null}
        {credits.length > 0 ? (
          <View style={styles.creditList}>
            {credits.map((credit, index) => (
              <View
                key={`${credit.userId}-${credit.role}`}
                style={[
                  styles.creditRow,
                  { backgroundColor: theme.muted, borderColor: theme.border },
                ]}
              >
                <View style={styles.fileText}>
                  <Text
                    numberOfLines={1}
                    style={[styles.fileName, { color: theme.text }]}
                  >
                    {credit.displayName}
                  </Text>
                  <Text style={[styles.fileMeta, { color: theme.mutedText }]}>
                    {credit.role === "producer" ? "Producer" : "Songwriter"}
                  </Text>
                </View>
                <Pressable
                  accessibilityLabel={`Remove ${credit.displayName}`}
                  accessibilityRole="button"
                  hitSlop={8}
                  onPress={() => removeCredit(index)}
                  style={styles.removeButton}
                >
                  <Ionicons color={theme.mutedText} name="close" size={18} />
                </Pressable>
              </View>
            ))}
          </View>
        ) : null}
      </View>

      <View
        style={[
          styles.summaryCard,
          { backgroundColor: theme.muted, borderColor: theme.border },
        ]}
      >
        <SummaryRow
          label="Listing"
          theme={theme}
          value={`${title.trim() || "Your Song"} - Open Verse`}
        />
        <SummaryRow label="Genre" theme={theme} value={resolvedGenre} />
        <SummaryRow
          label="Open slot"
          theme={theme}
          value={`${formatSeconds(slotStart)} to ${formatSeconds(slotEnd)}`}
        />
        <SummaryRow label="Access" theme={theme} value={accessLabel} />
        <SummaryRow
          label="Credits"
          theme={theme}
          value={
            credits.length > 0
              ? `${credits.length} ${credits.length === 1 ? "artist" : "artists"}`
              : "None"
          }
        />
      </View>

      <CheckRow
        checked={rightsAccepted}
        label="I own or control the rights to this audio and the artwork."
        onToggle={() => {
          setRightsAccepted((current) => !current);
          clearError();
        }}
        theme={theme}
      />

      {isPublishing ? (
        <InfoBanner
          icon="cloud-upload-outline"
          message={
            publishStage === "Uploading song" && uploadPercent !== null
              ? `${publishStage} · ${uploadPercent}%`
              : `${publishStage}...`
          }
          theme={theme}
        />
      ) : null}

      {errorStepId === "publish" ? (
        <ErrorBanner message={formError} theme={theme} />
      ) : null}

      <View style={styles.footerRow}>
        <View style={styles.footerBack}>
          <CreationButton
            disabled={isPublishing}
            fullWidth
            label="Back"
            onPress={() => advance("publish", "permissions")}
            theme={theme}
            variant="secondary"
          />
        </View>
        <View style={styles.footerNext}>
          <CreationButton
            disabled={isPublishing}
            fullWidth
            icon={isPublishing ? undefined : "checkmark-circle"}
            label={isPublishing ? "Publishing..." : "Publish Open Verse"}
            loading={isPublishing}
            onPress={() => void runPublish()}
            theme={theme}
          />
        </View>
      </View>
    </>
  );

  const renderStepContent = (stepId: string) => {
    if (stepId === "details") {
      return renderDetailsStep();
    }
    if (stepId === "audio") {
      return renderAudioStep();
    }
    if (stepId === "permissions") {
      return renderPermissionsStep();
    }
    return renderPublishStep();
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
            <CreationPageHeader
              stepLabel={`Step ${stepNumber} of 4`}
              subtitle="Share a beat and let artists submit a verse."
              theme={theme}
              title="New Open Verse"
            />

            {signedIn ? null : (
              <InfoBanner
                message="Sign in to publish an open verse."
                theme={theme}
              />
            )}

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
  artworkThumb: { borderRadius: 10, height: 44, width: 44 },
  column: { flex: 1 },
  content: {
    gap: 16,
    paddingBottom: 56,
    paddingHorizontal: 20,
    paddingTop: 8,
  },
  creditList: { gap: 8 },
  creditRow: {
    alignItems: "center",
    borderRadius: 14,
    borderWidth: 1,
    flexDirection: "row",
    gap: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  fieldBlock: { gap: 10 },
  fileCard: {
    alignItems: "center",
    borderRadius: 16,
    borderWidth: 1,
    flexDirection: "row",
    gap: 12,
    padding: 12,
  },
  fileIcon: {
    alignItems: "center",
    borderRadius: 12,
    height: 40,
    justifyContent: "center",
    width: 40,
  },
  fileMeta: { fontSize: 11.5, fontWeight: "500", marginTop: 2 },
  fileName: { fontSize: 14, fontWeight: "700" },
  fileText: { flex: 1, gap: 1 },
  flex: { flex: 1 },
  footerBack: { flex: 0, minWidth: 96 },
  footerNext: { flex: 1 },
  footerRow: { flexDirection: "row", gap: 10 },
  helperText: { fontSize: 12, fontWeight: "500", lineHeight: 17 },
  removeButton: {
    alignItems: "center",
    height: 32,
    justifyContent: "center",
    width: 32,
  },
  resultMeta: { fontSize: 11.5, fontWeight: "500", marginTop: 1 },
  resultRow: {
    alignItems: "center",
    flexDirection: "row",
    gap: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  resultText: { flex: 1, gap: 1 },
  resultTitle: { fontSize: 13.5, fontWeight: "700" },
  resultsCard: { borderRadius: 14, borderWidth: 1, overflow: "hidden" },
  summaryCard: { borderRadius: 16, borderWidth: 1, gap: 10, padding: 14 },
  twoColumn: { flexDirection: "row", gap: 12 },
});
