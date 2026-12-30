/* oxlint-disable one-var, sort-vars, complexity, react/purity, react/set-state-in-effect, react-hooks/exhaustive-deps, no-void, no-nested-ternary, react/todo */
/* eslint-disable one-var, sort-vars, complexity, react/purity, react/set-state-in-effect, react-hooks/exhaustive-deps, no-void, no-nested-ternary, react/todo */
import { Ionicons } from "@expo/vector-icons";
import * as Clipboard from "expo-clipboard";
import * as Haptics from "expo-haptics";
import { Stack, router } from "expo-router";
import { useVideoPlayer, VideoView } from "expo-video";
import { useMemo, useRef, useState } from "react";
import {
  Alert,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";

import { Container } from "@/components/container";
import {
  CreationButton,
  CreationPageHeader,
  CreationTextField,
  DateField,
  EmptyNote,
  ErrorBanner,
  FieldLabel,
  InfoBanner,
  LoadingRow,
  RadioCard,
  StepFooter,
  SummaryRow,
  useCreationTheme,
} from "@/components/creation/creation-controls";
import type { CreationTheme } from "@/components/creation/creation-controls";
import { SelectField } from "@/components/creation/select-field";
import { StepAccordion } from "@/components/creation/step-accordion";
import type { StepAccordionItem } from "@/components/creation/step-accordion";
import { authClient } from "@/lib/auth-client";
import {
  STREAM_SCHEDULE_OPTIONS,
  STREAM_SOURCE_OPTIONS,
  STREAM_VISIBILITY_OPTIONS,
  buildLiveStreamPayload,
  defaultStreamScheduleDate,
  resolveStreamError,
  streamStatusLabel,
  streamStatusTone,
  validateLiveStreamDetails,
} from "@/lib/live-stream-protocol";
import type {
  LiveStreamFormInput,
  StreamScheduleMode,
  StreamSource,
  StreamStatusTone,
  StreamVisibility,
} from "@/lib/live-stream-protocol";
import {
  useCreateLiveExperienceMutation,
  useDeleteLiveExperienceMutation,
  useGenresQuery,
  useLiveStreamInputQuery,
  useMeEntitlementsQuery,
  useMyLiveExperiencesQuery,
} from "@/lib/soundkit-api";
import type { LiveStreamInput, MyLiveExperience } from "@/lib/soundkit-api";

type StreamStepId = "details" | "source" | "visibility";

interface ActiveStream {
  readonly experienceId: string;
  readonly roomHref?: string | null;
  readonly source: string;
  readonly status: string;
  readonly streamInput: LiveStreamInput | null;
  readonly streamInputId: string | null;
  readonly title: string;
}

interface CreatedLiveStreamResponse {
  readonly experience: {
    readonly id: string;
    readonly kind: string;
    readonly roomHref: string;
    readonly status: string;
    readonly title: string;
  };
  readonly realtime: { readonly id: string };
  readonly streamInput: LiveStreamInput | null;
}

type CredentialField = "rtmpsKey" | "rtmpsUrl" | "srtKey" | "srtUrl" | null;

const STEP_IDS: readonly StreamStepId[] = ["details", "visibility", "source"],
  toneColor = (tone: StreamStatusTone): string => {
    if (tone === "live") {
      return "#34D399";
    }
    if (tone === "pending") {
      return "#F5B942";
    }
    return "#9A9A9A";
  },
  formatStreamDate = (iso: null | string | undefined) => {
    if (!iso) {
      return "";
    }
    const date = new Date(iso);
    return Number.isNaN(date.getTime())
      ? ""
      : date.toLocaleString(undefined, {
          day: "numeric",
          hour: "numeric",
          minute: "2-digit",
          month: "short",
          year: "numeric",
        });
  },
  maskKey = (value: string) =>
    value.length <= 8
      ? "••••••••"
      : `${value.slice(0, 4)}••••••••${value.slice(-4)}`;

function StreamPreview({
  theme,
  url,
}: {
  readonly theme: CreationTheme;
  readonly url: string;
}) {
  const player = useVideoPlayer(url, (instance) => {
    instance.loop = false;
    instance.play();
  });

  return (
    <View
      style={[
        styles.previewCard,
        { backgroundColor: "#000000", borderColor: theme.border },
      ]}
    >
      <VideoView
        allowsPictureInPicture
        contentFit="contain"
        fullscreenOptions={{ enable: true }}
        player={player}
        style={styles.previewVideo}
      />
    </View>
  );
}

/** Dashboard live streams: build a stream room, then run it from the control room. */
export function LiveStreamsScreen() {
  const { theme } = useCreationTheme(),
    { data: session } = authClient.useSession(),
    signedIn = Boolean(session?.user),
    entitlementsQuery = useMeEntitlementsQuery(signedIn),
    genresQuery = useGenresQuery(),
    experiencesQuery = useMyLiveExperiencesQuery(signedIn),
    createStreamMutation = useCreateLiveExperienceMutation(),
    deleteExperienceMutation = useDeleteLiveExperienceMutation();

  const scrollRef = useRef<ScrollView>(null);

  const [lastStepNumber, setLastStepNumber] = useState(1),
    [step, setStep] = useState<null | StreamStepId>("details"),
    [title, setTitle] = useState(""),
    [genreValue, setGenreValue] = useState(""),
    [description, setDescription] = useState(""),
    [visibility, setVisibility] = useState<StreamVisibility>("public"),
    [scheduleMode, setScheduleMode] = useState<StreamScheduleMode>("asap"),
    [scheduledAt, setScheduledAt] = useState(() => defaultStreamScheduleDate()),
    [source, setSource] = useState<StreamSource>("obs"),
    [formError, setFormError] = useState<null | string>(null),
    [errorStepId, setErrorStepId] = useState<null | StreamStepId>(null),
    [actionError, setActionError] = useState<null | string>(null),
    [isSubmitting, setIsSubmitting] = useState(false),
    [activeStream, setActiveStream] = useState<ActiveStream | null>(null),
    [showKey, setShowKey] = useState(false),
    [copiedField, setCopiedField] = useState<CredentialField>(null),
    [isEnding, setIsEnding] = useState(false);

  const genreOptions = useMemo(() => {
      const names = (genresQuery.data ?? [])
        .map((genre) => genre.name)
        .filter((name) => Boolean(name.trim()));
      return names.length > 0 ? names : ["Hip-Hop", "R&B", "Pop", "Rock"];
    }, [genresQuery.data]),
    resolvedGenre = genreValue || genreOptions[0] || "Hip-Hop",
    myStreams = useMemo(
      () =>
        (experiencesQuery.data ?? []).filter(
          (experience) => experience.kind === "stream"
        ),
      [experiencesQuery.data]
    ),
    activeInputId =
      activeStream?.streamInput?.id ?? activeStream?.streamInputId ?? null,
    liveInputQuery = useLiveStreamInputQuery(activeInputId, signedIn),
    currentInput = liveInputQuery.data ?? activeStream?.streamInput ?? null,
    currentStatus = currentInput?.status ?? activeStream?.status ?? "",
    statusTone = streamStatusTone(currentStatus),
    canHostStream =
      entitlementsQuery.data?.canHostLiveStreams === true ||
      entitlementsQuery.data?.isPremium === true,
    stepIndex = step ? STEP_IDS.indexOf(step) : -1,
    stepNumber = stepIndex >= 0 ? stepIndex + 1 : lastStepNumber,
    formInput: LiveStreamFormInput = {
      description,
      genre: resolvedGenre,
      scheduleMode,
      scheduledAt: scheduleMode === "scheduled" ? scheduledAt : null,
      source,
      title,
      visibility,
    },
    visibilityLabel =
      STREAM_VISIBILITY_OPTIONS.find((option) => option.value === visibility)
        ?.label ?? "Public",
    sourceLabel =
      STREAM_SOURCE_OPTIONS.find((option) => option.value === source)?.label ??
      "Encoder app",
    scheduleLabel =
      STREAM_SCHEDULE_OPTIONS.find((option) => option.value === scheduleMode)
        ?.label ?? "Start now";

  const clearFormError = () => {
    setFormError(null);
    setErrorStepId(null);
  };

  const failWith = (stepId: StreamStepId, message: string) => {
    setErrorStepId(stepId);
    setFormError(message);
    setStep(stepId);
  };

  const handleStepChange = (nextStep: null | string) => {
    if (isSubmitting) {
      return;
    }
    if (nextStep) {
      clearFormError();
      const nextIndex = STEP_IDS.indexOf(nextStep as StreamStepId);
      if (nextIndex !== -1) {
        setLastStepNumber(nextIndex + 1);
      }
    }
    setStep(nextStep as null | StreamStepId);
  };

  const validateStep = (from: StreamStepId): boolean => {
    if (from === "details") {
      const issue = validateLiveStreamDetails(
        { ...formInput, scheduleMode: "asap" },
        new Date()
      );
      if (issue) {
        failWith("details", issue.message);
        return false;
      }
      if (description.trim().length > 1000) {
        failWith("details", "Keep the description under 1,000 characters.");
        return false;
      }
      return true;
    }
    if (from === "source") {
      const issue = validateLiveStreamDetails(formInput, new Date());
      if (issue) {
        failWith(
          issue.stepId === "schedule" ? "visibility" : "details",
          issue.message
        );
        return false;
      }
    }
    return true;
  };

  const advance = (from: StreamStepId, to: StreamStepId) => {
    if (!validateStep(from)) {
      return;
    }
    clearFormError();
    const nextIndex = STEP_IDS.indexOf(to);
    if (nextIndex !== -1) {
      setLastStepNumber(nextIndex + 1);
    }
    setStep(to);
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
  };

  const createStream = async () => {
    if (!validateStep("source")) {
      return;
    }
    clearFormError();
    setActionError(null);
    setIsSubmitting(true);
    try {
      const created = (await createStreamMutation.mutateAsync(
        buildLiveStreamPayload(formInput) as never
      )) as unknown as CreatedLiveStreamResponse;
      const { experience } = created,
        { streamInput } = created;
      setActiveStream({
        experienceId: experience.id,
        roomHref: experience.roomHref,
        source,
        status: experience.status,
        streamInput,
        streamInputId: streamInput?.id ?? null,
        title: experience.title || title.trim(),
      });
      setShowKey(false);
      setCopiedField(null);
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    } catch (error) {
      setActionError(resolveStreamError(error));
    } finally {
      setIsSubmitting(false);
    }
  };

  const openStreamControls = (experience: MyLiveExperience) => {
    setActionError(null);
    setShowKey(false);
    setCopiedField(null);
    setActiveStream({
      experienceId: experience.id,
      roomHref: experience.roomHref,
      source: experience.source,
      status: experience.status,
      streamInput: null,
      streamInputId: experience.streamInputId,
      title: experience.title,
    });
    scrollRef.current?.scrollTo({ animated: true, y: 0 });
  };

  const endStream = async (experienceId: string) => {
    setActionError(null);
    setIsEnding(true);
    try {
      await deleteExperienceMutation.mutateAsync(experienceId);
      setActiveStream(null);
      void experiencesQuery.refetch();
    } catch (error) {
      setActionError(resolveStreamError(error));
    } finally {
      setIsEnding(false);
    }
  };

  const confirmEndStream = () => {
    if (!activeStream) {
      return;
    }
    Alert.alert(
      "End this stream?",
      "The room closes for viewers. You can create a new stream anytime.",
      [
        { style: "cancel", text: "Keep Streaming" },
        {
          onPress: () => void endStream(activeStream.experienceId),
          style: "destructive",
          text: "End Stream",
        },
      ]
    );
  };

  const openRoom = () => {
    if (!activeStream) {
      return;
    }
    const target =
      activeStream.roomHref || `/live/streams/${activeStream.experienceId}`;
    router.push(target as never);
  };

  const copyCredential = async (
    field: Exclude<CredentialField, null>,
    value: string
  ) => {
    if (!value) {
      return;
    }
    try {
      await Clipboard.setStringAsync(value);
      setCopiedField(field);
      void Haptics.selectionAsync();
    } catch {
      setActionError("Could not copy. Select the text and copy it manually.");
    }
  };

  const renderCredentialRow = (
    label: string,
    field: Exclude<CredentialField, null>,
    value: string,
    masked = false
  ) => {
    if (!value) {
      return null;
    }
    const display = masked && !showKey ? maskKey(value) : value,
      copied = copiedField === field;

    return (
      <View
        style={[
          styles.credentialRow,
          { backgroundColor: theme.card, borderColor: theme.border },
        ]}
      >
        <View style={styles.credentialText}>
          <Text style={[styles.credentialLabel, { color: theme.mutedText }]}>
            {label}
          </Text>
          <Text
            selectable
            style={[styles.credentialValue, { color: theme.text }]}
          >
            {display}
          </Text>
        </View>
        <Pressable
          accessibilityLabel={`Copy ${label}`}
          accessibilityRole="button"
          hitSlop={6}
          onPress={() => void copyCredential(field, value)}
          style={({ pressed }) => [
            styles.iconButton,
            {
              backgroundColor: pressed ? theme.secondary : theme.muted,
              borderColor: copied ? "#34D399" : theme.border,
            },
          ]}
        >
          <Ionicons
            color={copied ? "#34D399" : theme.text}
            name={copied ? "checkmark" : "copy-outline"}
            size={16}
          />
        </Pressable>
      </View>
    );
  };

  const renderDetailsStep = () => (
    <>
      <CreationTextField
        editable={!isSubmitting}
        label="Stream Title"
        maxLength={120}
        onChangeText={(value) => {
          setTitle(value);
          clearFormError();
        }}
        placeholder="e.g. Friday Night Session"
        required
        theme={theme}
        value={title}
      />
      <View style={styles.fieldBlock}>
        <FieldLabel required theme={theme}>
          Genre
        </FieldLabel>
        <SelectField
          accessibilityLabel="Stream genre"
          disabled={isSubmitting}
          onChange={(value) => {
            setGenreValue(value);
            clearFormError();
          }}
          options={genreOptions}
          sheetTitle="Choose genre"
          value={resolvedGenre}
        />
      </View>
      <CreationTextField
        editable={!isSubmitting}
        hint="Optional. Tell viewers what to expect."
        label="Description (Optional)"
        maxLength={1000}
        multiline
        onChangeText={(value) => {
          setDescription(value);
          clearFormError();
        }}
        placeholder="Add a short note for viewers"
        theme={theme}
        value={description}
      />
      {errorStepId === "details" ? (
        <ErrorBanner message={formError} theme={theme} />
      ) : null}
      <StepFooter
        nextLabel="Next: Visibility & Timing"
        onNext={() => advance("details", "visibility")}
        theme={theme}
      />
    </>
  );

  const renderVisibilityStep = () => (
    <>
      <View style={styles.fieldBlock}>
        <FieldLabel theme={theme}>Who Can Watch</FieldLabel>
        {STREAM_VISIBILITY_OPTIONS.map((option) => (
          <RadioCard
            description={option.description}
            key={option.value}
            label={option.label}
            onPress={() => {
              setVisibility(option.value);
              clearFormError();
            }}
            selected={visibility === option.value}
            theme={theme}
          />
        ))}
      </View>
      <View style={styles.fieldBlock}>
        <FieldLabel theme={theme}>When</FieldLabel>
        {STREAM_SCHEDULE_OPTIONS.map((option) => (
          <RadioCard
            description={option.description}
            key={option.value}
            label={option.label}
            onPress={() => {
              setScheduleMode(option.value);
              clearFormError();
            }}
            selected={scheduleMode === option.value}
            theme={theme}
          />
        ))}
      </View>
      {scheduleMode === "scheduled" ? (
        <DateField
          label="Start Date & Time"
          minimumDate={new Date()}
          mode="datetime"
          onChange={(value) => {
            setScheduledAt(value);
            clearFormError();
          }}
          theme={theme}
          value={scheduledAt}
        />
      ) : null}
      {errorStepId === "visibility" ? (
        <ErrorBanner message={formError} theme={theme} />
      ) : null}
      <StepFooter
        nextLabel="Next: Source Setup"
        onBack={() => advance("visibility", "details")}
        onNext={() => advance("visibility", "source")}
        theme={theme}
      />
    </>
  );

  const renderSourceStep = () => (
    <>
      <View style={styles.fieldBlock}>
        <FieldLabel theme={theme}>Where You Stream From</FieldLabel>
        {STREAM_SOURCE_OPTIONS.map((option) => (
          <RadioCard
            description={option.description}
            key={option.value}
            label={option.label}
            onPress={() => {
              setSource(option.value);
              clearFormError();
            }}
            selected={source === option.value}
            theme={theme}
          />
        ))}
      </View>

      <View
        style={[
          styles.summaryCard,
          { backgroundColor: theme.muted, borderColor: theme.border },
        ]}
      >
        <SummaryRow
          label="Title"
          theme={theme}
          value={title.trim() || "Not set"}
        />
        <SummaryRow label="Genre" theme={theme} value={resolvedGenre} />
        <SummaryRow label="Visibility" theme={theme} value={visibilityLabel} />
        <SummaryRow
          label="Start"
          theme={theme}
          value={
            scheduleMode === "scheduled"
              ? formatStreamDate(scheduledAt.toISOString()) || scheduleLabel
              : "Start now"
          }
        />
        <SummaryRow label="Source" theme={theme} value={sourceLabel} />
      </View>

      {source === "obs" ? (
        <InfoBanner
          message="After creating the room, you will get a server URL and stream key to paste into your encoder."
          theme={theme}
        />
      ) : (
        <InfoBanner
          message="After creating the room, open it in a desktop browser to broadcast from your camera."
          theme={theme}
        />
      )}

      {errorStepId === "source" ? (
        <ErrorBanner message={formError} theme={theme} />
      ) : null}

      <View style={styles.footerRow}>
        <View style={styles.footerBack}>
          <CreationButton
            disabled={isSubmitting}
            fullWidth
            label="Back"
            onPress={() => advance("source", "visibility")}
            theme={theme}
            variant="secondary"
          />
        </View>
        <View style={styles.footerNext}>
          <CreationButton
            disabled={isSubmitting}
            fullWidth
            icon="radio-outline"
            label={isSubmitting ? "Creating room..." : "Create Stream Room"}
            loading={isSubmitting}
            onPress={() => void createStream()}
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
    if (stepId === "visibility") {
      return renderVisibilityStep();
    }
    return renderSourceStep();
  };

  const stepItems: StepAccordionItem[] = [
    {
      completed: Boolean(title.trim() && resolvedGenre),
      emptySubtitle: "Title, genre, and optional description",
      icon: "create-outline",
      id: "details",
      summary: title.trim() || null,
      title: "Details",
    },
    {
      completed: true,
      emptySubtitle: "Who can watch and when you start",
      icon: "eye-outline",
      id: "visibility",
      summary:
        scheduleMode === "scheduled"
          ? `${visibilityLabel} · ${formatStreamDate(scheduledAt.toISOString())}`
          : `${visibilityLabel} · Start now`,
      title: "Visibility & Timing",
    },
    {
      completed: false,
      emptySubtitle: "Encoder or browser studio",
      icon: "options-outline",
      id: "source",
      summary: sourceLabel,
      title: "Source Setup",
    },
  ];

  const renderStreamCard = (experience: MyLiveExperience) => {
    const isActive = activeStream?.experienceId === experience.id,
      status = isActive ? currentStatus : experience.status,
      tone = streamStatusTone(status),
      when = formatStreamDate(experience.startsAt);

    return (
      <View
        key={experience.id}
        style={[
          styles.streamCard,
          {
            backgroundColor: theme.muted,
            borderColor: isActive ? theme.primary : theme.border,
          },
        ]}
      >
        <View style={styles.streamHeader}>
          <View style={styles.streamTitleBlock}>
            <Text
              numberOfLines={1}
              style={[styles.streamTitle, { color: theme.text }]}
            >
              {experience.title}
            </Text>
            {when ? (
              <Text style={[styles.streamMeta, { color: theme.mutedText }]}>
                {when}
              </Text>
            ) : null}
          </View>
          <View style={[styles.statusPill, { borderColor: toneColor(tone) }]}>
            <Text style={[styles.statusText, { color: toneColor(tone) }]}>
              {streamStatusLabel(status)}
            </Text>
          </View>
        </View>
        <CreationButton
          disabled={isActive}
          fullWidth
          icon="settings-outline"
          label={isActive ? "Open in control room" : "Open Controls"}
          onPress={() => openStreamControls(experience)}
          theme={theme}
          variant="secondary"
        />
      </View>
    );
  };

  const renderControlRoom = () => {
    if (!activeStream) {
      return null;
    }
    const isEncoderStream =
        activeStream.source === "obs" || Boolean(currentInput),
      isLive = statusTone === "live",
      playbackUrl = currentInput?.playbackUrl ?? "";

    return (
      <>
        <CreationPageHeader
          stepLabel="Control room"
          subtitle={streamStatusLabel(currentStatus)}
          theme={theme}
          title={activeStream.title}
        />

        <View
          style={[
            styles.statusCard,
            { backgroundColor: theme.muted, borderColor: theme.border },
          ]}
        >
          <View style={styles.statusCardRow}>
            <View style={styles.statusCardText}>
              <Text
                style={[styles.statusCardLabel, { color: theme.mutedText }]}
              >
                Stream status
              </Text>
              <Text style={[styles.statusCardValue, { color: theme.text }]}>
                {streamStatusLabel(currentStatus)}
              </Text>
            </View>
            <View
              style={[
                styles.statusPill,
                { borderColor: toneColor(statusTone) },
              ]}
            >
              <Text
                style={[styles.statusText, { color: toneColor(statusTone) }]}
              >
                {isLive ? "On air" : "Standby"}
              </Text>
            </View>
          </View>
          {isEncoderStream ? (
            <Text style={[styles.helperText, { color: theme.mutedText }]}>
              {isLive
                ? "Your encoder is connected and viewers can watch."
                : "Paste the credentials below into your encoder, then start streaming there."}
            </Text>
          ) : (
            <Text style={[styles.helperText, { color: theme.mutedText }]}>
              Open the room on a desktop browser to start broadcasting from your
              camera.
            </Text>
          )}
          <CreationButton
            disabled={liveInputQuery.isFetching}
            fullWidth
            icon="refresh-outline"
            label={
              liveInputQuery.isFetching ? "Refreshing..." : "Refresh Status"
            }
            loading={liveInputQuery.isFetching}
            onPress={() => void liveInputQuery.refetch()}
            theme={theme}
            variant="secondary"
          />
        </View>

        {isEncoderStream ? (
          <View style={styles.fieldBlock}>
            <FieldLabel theme={theme}>Encoder Credentials</FieldLabel>
            {currentInput ? (
              <View style={styles.credentialList}>
                {renderCredentialRow(
                  "Server URL",
                  "rtmpsUrl",
                  currentInput.rtmpsUrl
                )}
                {renderCredentialRow(
                  "Stream Key",
                  "rtmpsKey",
                  currentInput.rtmpsKey,
                  true
                )}
                <Pressable
                  accessibilityRole="button"
                  onPress={() => {
                    setShowKey((current) => !current);
                    void Haptics.selectionAsync();
                  }}
                  style={styles.revealRow}
                >
                  <Ionicons
                    color={theme.primary}
                    name={showKey ? "eye-off-outline" : "eye-outline"}
                    size={16}
                  />
                  <Text style={[styles.revealText, { color: theme.primary }]}>
                    {showKey ? "Hide stream key" : "Show stream key"}
                  </Text>
                </Pressable>
                {currentInput.srtUrl ? (
                  <View style={styles.backupBlock}>
                    <Text
                      style={[
                        styles.credentialLabel,
                        { color: theme.mutedText },
                      ]}
                    >
                      Backup (SRT)
                    </Text>
                    {renderCredentialRow(
                      "SRT Server URL",
                      "srtUrl",
                      currentInput.srtUrl
                    )}
                    {renderCredentialRow(
                      "SRT Stream Key",
                      "srtKey",
                      currentInput.srtKey,
                      true
                    )}
                  </View>
                ) : null}
              </View>
            ) : liveInputQuery.isLoading ? (
              <LoadingRow label="Loading credentials" theme={theme} />
            ) : (
              <EmptyNote
                message="No encoder credentials are attached to this stream."
                theme={theme}
              />
            )}
          </View>
        ) : null}

        {isLive && playbackUrl ? (
          <View style={styles.fieldBlock}>
            <FieldLabel theme={theme}>Live Preview</FieldLabel>
            <StreamPreview theme={theme} url={playbackUrl} />
          </View>
        ) : null}

        <View style={styles.footerRow}>
          <View style={styles.footerBack}>
            <CreationButton
              fullWidth
              icon="open-outline"
              label="Open Room"
              onPress={openRoom}
              theme={theme}
              variant="secondary"
            />
          </View>
          <View style={styles.footerNext}>
            <CreationButton
              disabled={isEnding}
              fullWidth
              icon="stop-circle-outline"
              label={isEnding ? "Ending..." : "End Stream"}
              loading={isEnding}
              onPress={confirmEndStream}
              theme={theme}
              variant="danger"
            />
          </View>
        </View>

        <View style={styles.listBlock}>
          <Text style={[styles.sectionTitle, { color: theme.text }]}>
            Your Streams
          </Text>
          {myStreams.length > 0 ? (
            <View style={styles.cardList}>
              {myStreams.map((experience) => renderStreamCard(experience))}
            </View>
          ) : (
            <EmptyNote
              message="No streams yet. Create one to see it here."
              theme={theme}
            />
          )}
        </View>
        <CreationButton
          fullWidth
          icon="add-circle-outline"
          label="New Stream"
          onPress={() => {
            setActiveStream(null);
            setActionError(null);
            setStep("details");
            setLastStepNumber(1);
          }}
          theme={theme}
          variant="ghost"
        />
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
            refreshControl={
              <RefreshControl
                onRefresh={() => {
                  void experiencesQuery.refetch();
                  if (activeInputId) {
                    void liveInputQuery.refetch();
                  }
                }}
                refreshing={
                  experiencesQuery.isRefetching || liveInputQuery.isRefetching
                }
                tintColor={theme.primary}
              />
            }
            showsVerticalScrollIndicator={false}
            style={{ backgroundColor: theme.background }}
          >
            {activeStream ? (
              renderControlRoom()
            ) : (
              <>
                <CreationPageHeader
                  stepLabel={`Step ${stepNumber} of 3`}
                  subtitle="Set up a live stream room and share your broadcast."
                  theme={theme}
                  title="Go Live"
                />

                {signedIn ? (
                  !canHostStream && !entitlementsQuery.isLoading ? (
                    <InfoBanner
                      icon="lock-closed-outline"
                      message="Hosting live streams needs a SoundKit Premium plan."
                      theme={theme}
                    />
                  ) : null
                ) : (
                  <InfoBanner
                    message="Sign in to create a live stream."
                    theme={theme}
                  />
                )}

                {actionError ? (
                  <ErrorBanner message={actionError} theme={theme} />
                ) : null}

                <StepAccordion
                  errorStepId={errorStepId ?? undefined}
                  items={stepItems}
                  onValueChange={handleStepChange}
                  renderContent={renderStepContent}
                  scrollRef={scrollRef}
                  value={step}
                />

                <View style={styles.listBlock}>
                  <Text style={[styles.sectionTitle, { color: theme.text }]}>
                    Your Streams
                  </Text>
                  {experiencesQuery.isLoading ? (
                    <LoadingRow label="Loading your streams" theme={theme} />
                  ) : myStreams.length === 0 ? (
                    <EmptyNote
                      message="No streams yet. Create one above to see it here."
                      theme={theme}
                    />
                  ) : (
                    <View style={styles.cardList}>
                      {myStreams.map((experience) =>
                        renderStreamCard(experience)
                      )}
                    </View>
                  )}
                </View>
              </>
            )}
          </ScrollView>
        </KeyboardAvoidingView>
      </Container>
    </>
  );
}

const styles = StyleSheet.create({
  backupBlock: { gap: 8, marginTop: 4 },
  cardList: { gap: 10 },
  content: {
    gap: 16,
    paddingBottom: 56,
    paddingHorizontal: 20,
    paddingTop: 8,
  },
  credentialLabel: {
    fontSize: 11,
    fontWeight: "700",
    letterSpacing: 0.4,
  },
  credentialList: { gap: 8 },
  credentialRow: {
    alignItems: "center",
    borderRadius: 14,
    borderWidth: 1,
    flexDirection: "row",
    gap: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  credentialText: { flex: 1, gap: 2 },
  credentialValue: {
    fontSize: 12.5,
    fontWeight: "600",
    lineHeight: 17,
  },
  fieldBlock: { gap: 10 },
  flex: { flex: 1 },
  footerBack: { flex: 0, minWidth: 96 },
  footerNext: { flex: 1 },
  footerRow: { flexDirection: "row", gap: 10 },
  helperText: { fontSize: 12, fontWeight: "500", lineHeight: 17 },
  iconButton: {
    alignItems: "center",
    borderRadius: 10,
    borderWidth: 1,
    height: 34,
    justifyContent: "center",
    width: 34,
  },
  listBlock: { gap: 10, marginTop: 8 },
  previewCard: {
    borderRadius: 16,
    borderWidth: 1,
    overflow: "hidden",
  },
  previewVideo: { aspectRatio: 16 / 9, width: "100%" },
  revealRow: {
    alignItems: "center",
    alignSelf: "flex-start",
    flexDirection: "row",
    gap: 6,
    paddingVertical: 2,
  },
  revealText: { fontSize: 12.5, fontWeight: "700" },
  sectionTitle: { fontSize: 16, fontWeight: "800" },
  statusCard: {
    borderRadius: 16,
    borderWidth: 1,
    gap: 10,
    padding: 14,
  },
  statusCardLabel: {
    fontSize: 11,
    fontWeight: "700",
    letterSpacing: 0.6,
    textTransform: "uppercase",
  },
  statusCardRow: {
    alignItems: "center",
    flexDirection: "row",
    gap: 10,
    justifyContent: "space-between",
  },
  statusCardText: { flex: 1, gap: 3 },
  statusCardValue: { fontSize: 17, fontWeight: "800" },
  statusPill: {
    borderRadius: 999,
    borderWidth: 1,
    paddingHorizontal: 9,
    paddingVertical: 4,
  },
  statusText: { fontSize: 10.5, fontWeight: "800", letterSpacing: 0.4 },
  streamCard: {
    borderRadius: 16,
    borderWidth: 1,
    gap: 10,
    padding: 14,
  },
  streamHeader: {
    alignItems: "flex-start",
    flexDirection: "row",
    gap: 10,
    justifyContent: "space-between",
  },
  streamMeta: { fontSize: 12, fontWeight: "600", marginTop: 2 },
  streamTitle: { fontSize: 15, fontWeight: "800" },
  streamTitleBlock: { flex: 1 },
  summaryCard: { borderRadius: 16, borderWidth: 1, gap: 10, padding: 14 },
});
