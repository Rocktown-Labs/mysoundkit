/* oxlint-disable one-var, sort-vars, complexity, react/purity, react/set-state-in-effect, react-hooks/exhaustive-deps, no-void, no-nested-ternary, react/todo */
/* eslint-disable one-var, sort-vars, complexity, react/purity, react/set-state-in-effect, react-hooks/exhaustive-deps, no-void, no-nested-ternary, react/todo */
import { Ionicons } from "@expo/vector-icons";
import * as Haptics from "expo-haptics";
import { LinearGradient } from "expo-linear-gradient";
import { Stack } from "expo-router";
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
  useCreationTheme,
} from "@/components/creation/creation-controls";
import { SelectField } from "@/components/creation/select-field";
import { StepAccordion } from "@/components/creation/step-accordion";
import type { StepAccordionItem } from "@/components/creation/step-accordion";
import { authClient } from "@/lib/auth-client";
import {
  BATTLE_CHALLENGE_STATUS_LABELS,
  BATTLE_FORMAT_OPTIONS,
  DEFAULT_BATTLE_FORMAT,
  battleFormatLabel,
  buildBattleChallengePayload,
  resolveBattleGenreOptions,
  validateBattleChallenge,
} from "@/lib/battle-protocol";
import type { BattleFormat } from "@/lib/battle-protocol";
import {
  NativeApiError,
  useBattleChallengesQuery,
  useBattleOpponentsQuery,
  useCreateBattleChallengeMutation,
  useDeleteBattleChallengeMutation,
  useGenresQuery,
  useUpdateBattleChallengeMutation,
} from "@/lib/soundkit-api";
import type { BattleChallengeSummary } from "@/lib/soundkit-api";

type BattleSectionId = "incoming" | "new" | "outgoing";

const SECTION_IDS: readonly BattleSectionId[] = ["new", "incoming", "outgoing"],
  formatTitle = (value: string) =>
    value
      .replaceAll("_", " ")
      .replace(/^\w/u, (letter) => letter.toUpperCase()),
  formatDate = (value: Date) =>
    value.toLocaleString(undefined, {
      day: "numeric",
      hour: "numeric",
      minute: "2-digit",
      month: "short",
      year: "numeric",
    }),
  resolveBattleError = (error: unknown): string => {
    if (error instanceof NativeApiError) {
      if (error.status === 401) {
        return "Sign in again to manage battle challenges.";
      }
      if (error.status === 403) {
        return "A SoundKit Premium plan is required to send battle challenges.";
      }
      if (error.status === 404) {
        return "We couldn't find that artist. Check the username and try again.";
      }
      if (error.status === 409) {
        return "That challenge has already been answered or is no longer pending.";
      }
      if (error.message) {
        return error.message;
      }
    }
    return "We couldn't complete that request. Please try again.";
  },
  statusColor = (status: string): string => {
    if (status === "accepted") {
      return "#34D399";
    }
    if (status === "pending") {
      return "#F5B942";
    }
    if (
      status === "declined" ||
      status === "canceled" ||
      status === "expired"
    ) {
      return "#9A9A9A";
    }
    return "#B8A3FF";
  };

/** Dashboard battles hub: send challenges and answer incoming requests. */
export function BattleHubScreen() {
  const { theme } = useCreationTheme(),
    { data: session } = authClient.useSession(),
    signedIn = Boolean(session?.user),
    genresQuery = useGenresQuery(),
    challengesQuery = useBattleChallengesQuery(signedIn),
    createChallengeMutation = useCreateBattleChallengeMutation(),
    updateChallengeMutation = useUpdateBattleChallengeMutation(),
    deleteChallengeMutation = useDeleteBattleChallengeMutation();

  const scrollRef = useRef<ScrollView>(null);

  const [lastStepNumber, setLastStepNumber] = useState(1),
    [section, setSection] = useState<null | BattleSectionId>("new"),
    [opponentQuery, setOpponentQuery] = useState(""),
    [opponentUsername, setOpponentUsername] = useState(""),
    [showOpponentResults, setShowOpponentResults] = useState(false),
    [format, setFormat] = useState<BattleFormat>(DEFAULT_BATTLE_FORMAT),
    [genreValue, setGenreValue] = useState(""),
    [message, setMessage] = useState(""),
    [suggestSchedule, setSuggestSchedule] = useState(false),
    [proposedDate, setProposedDate] = useState(() => {
      const next = new Date();
      next.setDate(next.getDate() + 2);
      next.setHours(18, 0, 0, 0);
      return next;
    }),
    [proposedTime, setProposedTime] = useState(() => {
      const time = new Date();
      time.setHours(19, 0, 0, 0);
      return time;
    }),
    [formError, setFormError] = useState<null | string>(null),
    [actionError, setActionError] = useState<null | string>(null),
    [isSubmitting, setIsSubmitting] = useState(false),
    [busyChallengeId, setBusyChallengeId] = useState<null | string>(null);

  const genreOptions = useMemo(
      () => resolveBattleGenreOptions(genresQuery.data),
      [genresQuery.data]
    ),
    resolvedGenre = genreValue || genreOptions[0]?.value || "hip-hop-rap",
    genreLabel =
      genreOptions.find((option) => option.value === resolvedGenre)?.label ??
      genreOptions[0]?.label ??
      resolvedGenre,
    formatLabel =
      BATTLE_FORMAT_OPTIONS.find((option) => option.value === format)?.label ??
      BATTLE_FORMAT_OPTIONS[0].label,
    trimmedOpponent = opponentQuery.trim(),
    opponentsQuery = useBattleOpponentsQuery({
      genre: resolvedGenre,
      q: trimmedOpponent,
    }),
    opponents = opponentsQuery.data ?? [],
    incoming = challengesQuery.data?.incoming ?? [],
    outgoing = challengesQuery.data?.outgoing ?? [],
    pendingIncoming = incoming.filter((item) => item.status === "pending"),
    pendingOutgoing = outgoing.filter((item) => item.status === "pending"),
    acceptedCount = [...incoming, ...outgoing].filter(
      (item) => item.status === "accepted"
    ).length,
    openSection = (nextSection: BattleSectionId) => {
      setActionError(null);
      const nextIndex = SECTION_IDS.indexOf(nextSection);
      setLastStepNumber(nextIndex + 1);
      setSection(nextSection);
      void Haptics.selectionAsync();
    },
    sectionIndex = section ? SECTION_IDS.indexOf(section) : -1,
    stepNumber = sectionIndex >= 0 ? sectionIndex + 1 : lastStepNumber;

  const clearFormError = () => setFormError(null);

  const handleSectionChange = (nextSection: null | string) => {
    if (nextSection) {
      setActionError(null);
      if (nextSection === "new") {
        setFormError(null);
      }
      const nextIndex = SECTION_IDS.indexOf(nextSection as BattleSectionId);
      if (nextIndex !== -1) {
        setLastStepNumber(nextIndex + 1);
      }
    }
    setSection(nextSection as null | BattleSectionId);
  };

  const submitChallenge = async () => {
    const form = {
      date: suggestSchedule ? proposedDate : null,
      format,
      genre: resolvedGenre,
      message,
      opponentUsername,
      time: suggestSchedule ? proposedTime : null,
    };
    const issue = validateBattleChallenge(form);
    if (issue) {
      setFormError(issue.message);
      return;
    }
    clearFormError();
    setActionError(null);
    setIsSubmitting(true);
    try {
      await createChallengeMutation.mutateAsync(
        buildBattleChallengePayload(form)
      );
      setOpponentQuery("");
      setOpponentUsername("");
      setMessage("");
      setSuggestSchedule(false);
      Alert.alert(
        "Challenge sent",
        "The artist will see your request in their battle list."
      );
      setSection(null);
    } catch (error) {
      setFormError(resolveBattleError(error));
    } finally {
      setIsSubmitting(false);
    }
  };

  const respondToChallenge = async (
    challenge: BattleChallengeSummary,
    status: "accepted" | "canceled" | "declined"
  ) => {
    setActionError(null);
    setBusyChallengeId(challenge.id);
    try {
      await updateChallengeMutation.mutateAsync({
        challengeId: challenge.id,
        status,
      });
    } catch (error) {
      setActionError(resolveBattleError(error));
    } finally {
      setBusyChallengeId(null);
    }
  };

  const dismissChallenge = async (challenge: BattleChallengeSummary) => {
    setActionError(null);
    setBusyChallengeId(challenge.id);
    try {
      await deleteChallengeMutation.mutateAsync(challenge.id);
    } catch (error) {
      setActionError(resolveBattleError(error));
    } finally {
      setBusyChallengeId(null);
    }
  };

  const renderChallengeCard = (
    challenge: BattleChallengeSummary,
    direction: "incoming" | "outgoing"
  ) => {
    const busy = busyChallengeId === challenge.id,
      pending = challenge.status === "pending",
      challengerName =
        challenge.challengerUsername?.replace(/^@+/u, "") || "Artist",
      opponentName = challenge.opponentUsername?.replace(/^@+/u, "") || "You",
      when =
        challenge.proposedTimeLabel ||
        (challenge.proposedDate
          ? formatDate(new Date(challenge.proposedDate))
          : null);

    return (
      <View
        key={challenge.id}
        style={[
          styles.challengeCard,
          {
            backgroundColor: theme.muted,
            borderColor: pending ? "rgba(184, 163, 255, 0.4)" : theme.border,
          },
        ]}
      >
        <View style={styles.challengeHeader}>
          <View style={styles.duelBadge}>
            <View
              style={[
                styles.duelDot,
                {
                  backgroundColor: "rgba(184, 163, 255, 0.2)",
                  borderColor: "rgba(184, 163, 255, 0.45)",
                },
              ]}
            >
              <Text style={[styles.duelInitial, { color: theme.primary }]}>
                {challengerName.slice(0, 1).toUpperCase()}
              </Text>
            </View>
            <Text style={[styles.duelVs, { color: theme.mutedText }]}>VS</Text>
            <View
              style={[
                styles.duelDot,
                {
                  backgroundColor: "rgba(245, 158, 11, 0.18)",
                  borderColor: "rgba(245, 158, 11, 0.4)",
                },
              ]}
            >
              <Text style={[styles.duelInitial, { color: "#F5B942" }]}>
                {opponentName.slice(0, 1).toUpperCase()}
              </Text>
            </View>
          </View>
          <View style={styles.challengeTitleBlock}>
            <Text
              numberOfLines={1}
              style={[styles.challengeName, { color: theme.text }]}
            >
              @{challengerName} vs @{opponentName}
            </Text>
            <Text style={[styles.challengeMeta, { color: theme.mutedText }]}>
              {battleFormatLabel(challenge.format)} ·{" "}
              {formatTitle(challenge.genre)}
            </Text>
          </View>
          <View
            style={[
              styles.statusPill,
              {
                borderColor: statusColor(challenge.status),
              },
            ]}
          >
            <Text
              style={[
                styles.statusText,
                { color: statusColor(challenge.status) },
              ]}
            >
              {BATTLE_CHALLENGE_STATUS_LABELS[challenge.status] ??
                formatTitle(challenge.status)}
            </Text>
          </View>
        </View>

        {when ? (
          <View style={styles.metaRow}>
            <Ionicons
              color={theme.mutedText}
              name="calendar-outline"
              size={14}
            />
            <Text style={[styles.challengeMeta, { color: theme.mutedText }]}>
              {when}
            </Text>
          </View>
        ) : null}
        {challenge.message ? (
          <Text style={[styles.challengeMessage, { color: theme.text }]}>
            {challenge.message}
          </Text>
        ) : null}

        {pending && direction === "incoming" ? (
          <View style={styles.actionRow}>
            <View style={styles.actionButton}>
              <CreationButton
                disabled={busy}
                fullWidth
                icon="checkmark"
                label="Accept"
                loading={busy}
                onPress={() => void respondToChallenge(challenge, "accepted")}
                theme={theme}
              />
            </View>
            <View style={styles.actionButton}>
              <CreationButton
                disabled={busy}
                fullWidth
                icon="close"
                label="Decline"
                onPress={() => void respondToChallenge(challenge, "declined")}
                theme={theme}
                variant="secondary"
              />
            </View>
          </View>
        ) : null}

        {pending && direction === "outgoing" ? (
          <CreationButton
            disabled={busy}
            icon="close-circle-outline"
            label="Cancel Challenge"
            loading={busy}
            onPress={() => void respondToChallenge(challenge, "canceled")}
            theme={theme}
            variant="danger"
          />
        ) : null}

        {!pending && direction === "outgoing" ? (
          <CreationButton
            disabled={busy}
            icon="trash-outline"
            label="Dismiss"
            loading={busy}
            onPress={() => void dismissChallenge(challenge)}
            theme={theme}
            variant="ghost"
          />
        ) : null}
      </View>
    );
  };

  const renderNewChallengeStep = () => (
    <>
      <View style={styles.fieldBlock}>
        <FieldLabel required theme={theme}>
          Opponent
        </FieldLabel>
        <CreationTextField
          autoCapitalize="none"
          editable={!isSubmitting}
          label="Artist Username"
          onChangeText={(value) => {
            setOpponentQuery(value);
            setOpponentUsername(value);
            setShowOpponentResults(true);
            clearFormError();
          }}
          placeholder="Search or enter @username"
          theme={theme}
          value={opponentQuery}
        />
        {showOpponentResults && trimmedOpponent.length >= 2 ? (
          <View
            style={[
              styles.resultsCard,
              { backgroundColor: theme.card, borderColor: theme.border },
            ]}
          >
            {opponentsQuery.isLoading ? (
              <LoadingRow label="Finding artists" theme={theme} />
            ) : opponents.length > 0 ? (
              opponents.map((opponent) => (
                <Pressable
                  accessibilityLabel={`Challenge ${opponent.username}`}
                  accessibilityRole="button"
                  key={`${opponent.username}-${opponent.genre ?? ""}`}
                  onPress={() => {
                    setOpponentUsername(opponent.username);
                    setOpponentQuery(`@${opponent.username}`);
                    setShowOpponentResults(false);
                    clearFormError();
                  }}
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
                      {opponent.name || opponent.username}
                    </Text>
                    <Text
                      numberOfLines={1}
                      style={[styles.resultMeta, { color: theme.mutedText }]}
                    >
                      @{opponent.username}
                      {opponent.genre
                        ? ` · ${formatTitle(opponent.genre)}`
                        : ""}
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
                No artists found. You can still enter their exact username.
              </Text>
            )}
          </View>
        ) : null}
      </View>

      <View style={styles.fieldBlock}>
        <FieldLabel required theme={theme}>
          Format
        </FieldLabel>
        <SelectField
          accessibilityLabel="Battle format"
          disabled={isSubmitting}
          onChange={(label) => {
            const match = BATTLE_FORMAT_OPTIONS.find(
              (option) => option.label === label
            );
            if (match) {
              setFormat(match.value);
            }
            clearFormError();
          }}
          options={BATTLE_FORMAT_OPTIONS.map((option) => option.label)}
          sheetTitle="Choose battle format"
          value={formatLabel}
        />
      </View>

      <View style={styles.fieldBlock}>
        <FieldLabel required theme={theme}>
          Genre
        </FieldLabel>
        <SelectField
          accessibilityLabel="Battle genre"
          disabled={isSubmitting}
          onChange={(label) => {
            const match = genreOptions.find((option) => option.label === label);
            if (match) {
              setGenreValue(match.value);
            }
            clearFormError();
          }}
          options={genreOptions.map((option) => option.label)}
          sheetTitle="Choose genre"
          value={genreLabel}
        />
      </View>

      <CreationTextField
        editable={!isSubmitting}
        hint="Optional message shown with the request."
        label="Message (Optional)"
        maxLength={500}
        multiline
        onChangeText={(value) => {
          setMessage(value);
          clearFormError();
        }}
        placeholder="Add a note for your opponent"
        theme={theme}
        value={message}
      />

      <Pressable
        accessibilityRole="checkbox"
        accessibilityState={{ checked: suggestSchedule }}
        onPress={() => {
          setSuggestSchedule((current) => !current);
          clearFormError();
        }}
        style={[
          styles.scheduleToggle,
          {
            backgroundColor: theme.muted,
            borderColor: suggestSchedule ? theme.primary : theme.border,
          },
        ]}
      >
        <Ionicons
          color={suggestSchedule ? theme.primary : theme.mutedText}
          name={suggestSchedule ? "checkbox" : "square-outline"}
          size={20}
        />
        <Text style={[styles.scheduleToggleText, { color: theme.text }]}>
          Suggest a date and time
        </Text>
      </Pressable>

      {suggestSchedule ? (
        <View style={styles.scheduleFields}>
          <DateField
            label="Proposed Date"
            minimumDate={new Date()}
            mode="date"
            onChange={(value) => {
              setProposedDate(value);
              clearFormError();
            }}
            theme={theme}
            value={proposedDate}
          />
          <DateField
            label="Proposed Time"
            mode="time"
            onChange={(value) => {
              setProposedTime(value);
              clearFormError();
            }}
            theme={theme}
            value={proposedTime}
          />
        </View>
      ) : null}

      {formError ? <ErrorBanner message={formError} theme={theme} /> : null}

      <CreationButton
        disabled={isSubmitting}
        icon="flash-outline"
        label={isSubmitting ? "Sending..." : "Send Challenge"}
        loading={isSubmitting}
        onPress={() => void submitChallenge()}
        theme={theme}
      />
    </>
  );

  const renderIncomingStep = () => {
    if (challengesQuery.isLoading) {
      return <LoadingRow label="Loading requests" theme={theme} />;
    }
    if (incoming.length === 0) {
      return (
        <EmptyNote message="No one has challenged you yet." theme={theme} />
      );
    }
    return (
      <View style={styles.cardList}>
        {incoming.map((challenge) =>
          renderChallengeCard(challenge, "incoming")
        )}
      </View>
    );
  };

  const renderOutgoingStep = () => {
    if (challengesQuery.isLoading) {
      return <LoadingRow label="Loading requests" theme={theme} />;
    }
    if (outgoing.length === 0) {
      return (
        <EmptyNote
          message="You haven't sent any challenges yet."
          theme={theme}
        />
      );
    }
    return (
      <View style={styles.cardList}>
        {outgoing.map((challenge) =>
          renderChallengeCard(challenge, "outgoing")
        )}
      </View>
    );
  };

  const stepItems: StepAccordionItem[] = [
    {
      emptySubtitle: "Pick an artist, genre, and format",
      icon: "flash-outline",
      id: "new",
      summary: pendingOutgoing.length
        ? `${pendingOutgoing.length} pending`
        : null,
      title: "Start a Challenge",
    },
    {
      completed: pendingIncoming.length === 0 && incoming.length > 0,
      emptySubtitle: "Challenges from other artists",
      icon: "mail-unread-outline",
      id: "incoming",
      summary: pendingIncoming.length
        ? `${pendingIncoming.length} pending`
        : `${incoming.length} total`,
      title: "Incoming Challenges",
    },
    {
      completed: pendingOutgoing.length === 0 && outgoing.length > 0,
      emptySubtitle: "Challenges you've sent",
      icon: "paper-plane-outline",
      id: "outgoing",
      summary: pendingOutgoing.length
        ? `${pendingOutgoing.length} pending`
        : `${outgoing.length} total`,
      title: "Sent Challenges",
    },
  ];

  const renderStepContent = (stepId: string) => {
    if (stepId === "new") {
      return renderNewChallengeStep();
    }
    if (stepId === "incoming") {
      return renderIncomingStep();
    }
    return renderOutgoingStep();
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
                onRefresh={() => void challengesQuery.refetch()}
                refreshing={challengesQuery.isRefetching}
                tintColor={theme.primary}
              />
            }
            showsVerticalScrollIndicator={false}
            style={{ backgroundColor: theme.background }}
          >
            <CreationPageHeader
              stepLabel={`Step ${stepNumber} of 3`}
              subtitle="Challenge artists, answer requests, and track your matchups."
              theme={theme}
              title="Battles"
            />

            <LinearGradient
              colors={["#2B1560", "#6A1F7E", "#A63D3D"]}
              end={{ x: 1, y: 1 }}
              start={{ x: 0, y: 0 }}
              style={styles.arena}
            >
              <View pointerEvents="none" style={styles.arenaGlowTop} />
              <View pointerEvents="none" style={styles.arenaGlowBottom} />
              <View style={styles.arenaTopRow}>
                <View style={styles.arenaLivePill}>
                  <Ionicons color="#FFFFFF" name="radio" size={12} />
                  <Text style={styles.arenaLiveText}>LIVE BATTLES</Text>
                </View>
                <View style={styles.arenaCountPill}>
                  <Ionicons
                    color="rgba(255, 255, 255, 0.85)"
                    name="trophy-outline"
                    size={12}
                  />
                  <Text style={styles.arenaCountText}>
                    {acceptedCount} matched
                  </Text>
                </View>
              </View>

              <View style={styles.arenaDuel}>
                <View style={styles.arenaAvatarA}>
                  <Ionicons color="#FFFFFF" name="mic" size={24} />
                </View>
                <View style={styles.arenaVsBadge}>
                  <Text style={styles.arenaVsText}>VS</Text>
                </View>
                <View style={styles.arenaAvatarB}>
                  <Ionicons color="#FFFFFF" name="headset" size={24} />
                </View>
              </View>

              <Text style={styles.arenaTitle}>
                Pick a rival. Own the stage.
              </Text>
              <Text style={styles.arenaSubtitle}>
                Call out an artist, face off live, and let fans vote.
              </Text>

              {pendingIncoming.length > 0 ? (
                <Pressable
                  accessibilityLabel={`${pendingIncoming.length} incoming challenges waiting`}
                  accessibilityRole="button"
                  onPress={() => openSection("incoming")}
                  style={({ pressed }) => [
                    styles.arenaAlert,
                    { opacity: pressed ? 0.82 : 1 },
                  ]}
                >
                  <Ionicons color="#FFFFFF" name="notifications" size={14} />
                  <Text style={styles.arenaAlertText}>
                    {pendingIncoming.length} incoming{" "}
                    {pendingIncoming.length === 1
                      ? "challenge is"
                      : "challenges are"}{" "}
                    waiting
                  </Text>
                  <Ionicons color="#FFFFFF" name="chevron-forward" size={14} />
                </Pressable>
              ) : null}

              <View style={styles.arenaActions}>
                <Pressable
                  accessibilityLabel="Start a challenge"
                  accessibilityRole="button"
                  onPress={() => openSection("new")}
                  style={({ pressed }) => [
                    styles.arenaPrimary,
                    { opacity: pressed ? 0.85 : 1 },
                  ]}
                >
                  <Ionicons color="#2B1560" name="flash" size={16} />
                  <Text style={styles.arenaPrimaryText}>Start a Challenge</Text>
                </Pressable>
                <Pressable
                  accessibilityLabel="View incoming challenges"
                  accessibilityRole="button"
                  onPress={() => openSection("incoming")}
                  style={({ pressed }) => [
                    styles.arenaSecondary,
                    { opacity: pressed ? 0.8 : 1 },
                  ]}
                >
                  <Text style={styles.arenaSecondaryText}>
                    Requests
                    {pendingIncoming.length > 0
                      ? ` (${pendingIncoming.length})`
                      : ""}
                  </Text>
                </Pressable>
              </View>
            </LinearGradient>

            <View style={styles.trackRow}>
              {[
                {
                  color: "#B8A3FF",
                  icon: "person-add-outline" as const,
                  label: "Call out an artist",
                  tint: "rgba(184, 163, 255, 0.18)",
                },
                {
                  color: "#F5B942",
                  icon: "videocam-outline" as const,
                  label: "Perform live",
                  tint: "rgba(245, 158, 11, 0.16)",
                },
                {
                  color: "#34D399",
                  icon: "heart-outline" as const,
                  label: "Fans vote",
                  tint: "rgba(52, 211, 153, 0.16)",
                },
              ].map((step, index) => (
                <View
                  key={step.label}
                  style={[
                    styles.trackTile,
                    { backgroundColor: theme.card, borderColor: theme.border },
                  ]}
                >
                  <View
                    style={[styles.trackIcon, { backgroundColor: step.tint }]}
                  >
                    <Ionicons color={step.color} name={step.icon} size={16} />
                  </View>
                  <Text
                    numberOfLines={2}
                    style={[styles.trackLabel, { color: theme.mutedText }]}
                  >
                    {step.label}
                  </Text>
                  <Text
                    style={[styles.trackNumber, { color: theme.mutedText }]}
                  >
                    0{index + 1}
                  </Text>
                </View>
              ))}
            </View>

            {signedIn ? null : (
              <InfoBanner
                message="Sign in to send and receive battle challenges."
                theme={theme}
              />
            )}

            {challengesQuery.isError ? (
              <ErrorBanner
                message={resolveBattleError(challengesQuery.error)}
                theme={theme}
              />
            ) : null}
            {actionError ? (
              <ErrorBanner message={actionError} theme={theme} />
            ) : null}

            <StepAccordion
              errorStepId={formError && section === "new" ? "new" : undefined}
              items={stepItems}
              onValueChange={handleSectionChange}
              renderContent={renderStepContent}
              scrollRef={scrollRef}
              value={section}
            />
          </ScrollView>
        </KeyboardAvoidingView>
      </Container>
    </>
  );
}

const styles = StyleSheet.create({
  actionButton: { flex: 1 },
  actionRow: { flexDirection: "row", gap: 10 },
  arena: {
    borderRadius: 24,
    gap: 12,
    overflow: "hidden",
    padding: 18,
  },
  arenaActions: {
    flexDirection: "row",
    gap: 10,
    marginTop: 4,
  },
  arenaAlert: {
    alignItems: "center",
    backgroundColor: "rgba(255, 255, 255, 0.16)",
    borderColor: "rgba(255, 255, 255, 0.32)",
    borderRadius: 14,
    borderWidth: 1,
    flexDirection: "row",
    gap: 8,
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  arenaAlertText: {
    color: "#FFFFFF",
    flex: 1,
    fontSize: 12.5,
    fontWeight: "700",
  },
  arenaAvatarA: {
    alignItems: "center",
    backgroundColor: "rgba(184, 163, 255, 0.32)",
    borderColor: "rgba(255, 255, 255, 0.45)",
    borderRadius: 999,
    borderWidth: 1.5,
    height: 58,
    justifyContent: "center",
    width: 58,
  },
  arenaAvatarB: {
    alignItems: "center",
    backgroundColor: "rgba(245, 158, 11, 0.3)",
    borderColor: "rgba(255, 255, 255, 0.45)",
    borderRadius: 999,
    borderWidth: 1.5,
    height: 58,
    justifyContent: "center",
    width: 58,
  },
  arenaCountPill: {
    alignItems: "center",
    backgroundColor: "rgba(255, 255, 255, 0.14)",
    borderRadius: 999,
    flexDirection: "row",
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 5,
  },
  arenaCountText: {
    color: "rgba(255, 255, 255, 0.92)",
    fontSize: 11,
    fontWeight: "700",
  },
  arenaDuel: {
    alignItems: "center",
    flexDirection: "row",
    gap: 10,
  },
  arenaGlowBottom: {
    backgroundColor: "rgba(245, 158, 11, 0.22)",
    borderRadius: 120,
    bottom: -64,
    height: 150,
    position: "absolute",
    right: -36,
    width: 150,
  },
  arenaGlowTop: {
    backgroundColor: "rgba(184, 163, 255, 0.26)",
    borderRadius: 110,
    height: 140,
    left: -48,
    position: "absolute",
    top: -56,
    width: 140,
  },
  arenaLivePill: {
    alignItems: "center",
    backgroundColor: "rgba(255, 255, 255, 0.18)",
    borderColor: "rgba(255, 255, 255, 0.34)",
    borderRadius: 999,
    borderWidth: 1,
    flexDirection: "row",
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 5,
  },
  arenaLiveText: {
    color: "#FFFFFF",
    fontSize: 10.5,
    fontWeight: "800",
    letterSpacing: 0.8,
  },
  arenaPrimary: {
    alignItems: "center",
    backgroundColor: "#FFFFFF",
    borderRadius: 14,
    flex: 1,
    flexDirection: "row",
    gap: 6,
    justifyContent: "center",
    minHeight: 46,
    paddingHorizontal: 14,
    paddingVertical: 11,
  },
  arenaPrimaryText: {
    color: "#2B1560",
    fontSize: 14,
    fontWeight: "800",
    letterSpacing: -0.1,
  },
  arenaSecondary: {
    alignItems: "center",
    backgroundColor: "rgba(255, 255, 255, 0.14)",
    borderColor: "rgba(255, 255, 255, 0.34)",
    borderRadius: 14,
    borderWidth: 1,
    justifyContent: "center",
    minHeight: 46,
    paddingHorizontal: 14,
    paddingVertical: 11,
  },
  arenaSecondaryText: {
    color: "#FFFFFF",
    fontSize: 14,
    fontWeight: "800",
  },
  arenaSubtitle: {
    color: "rgba(255, 255, 255, 0.82)",
    fontSize: 13,
    fontWeight: "500",
    lineHeight: 18,
  },
  arenaTitle: {
    color: "#FFFFFF",
    fontSize: 22,
    fontWeight: "800",
    letterSpacing: -0.5,
  },
  arenaTopRow: {
    alignItems: "center",
    flexDirection: "row",
    justifyContent: "space-between",
  },
  arenaVsBadge: {
    alignItems: "center",
    backgroundColor: "rgba(0, 0, 0, 0.3)",
    borderColor: "rgba(255, 255, 255, 0.4)",
    borderRadius: 999,
    borderWidth: 1,
    height: 38,
    justifyContent: "center",
    marginHorizontal: 2,
    transform: [{ rotate: "-6deg" }],
    width: 38,
  },
  arenaVsText: {
    color: "#FFFFFF",
    fontSize: 14,
    fontStyle: "italic",
    fontWeight: "900",
    letterSpacing: 0.4,
  },
  cardList: { gap: 10 },
  challengeCard: {
    borderRadius: 16,
    borderWidth: 1,
    gap: 10,
    padding: 14,
  },
  challengeHeader: {
    alignItems: "flex-start",
    flexDirection: "row",
    gap: 10,
    justifyContent: "space-between",
  },
  challengeMessage: {
    fontSize: 13,
    fontWeight: "500",
    lineHeight: 19,
  },
  challengeMeta: { fontSize: 12, fontWeight: "600" },
  challengeName: { fontSize: 15, fontWeight: "800" },
  challengeTitleBlock: { flex: 1, gap: 2 },
  content: {
    gap: 16,
    paddingBottom: 56,
    paddingHorizontal: 20,
    paddingTop: 8,
  },
  duelBadge: {
    alignItems: "center",
    flexDirection: "row",
    gap: 3,
  },
  duelDot: {
    alignItems: "center",
    borderRadius: 999,
    borderWidth: 1,
    height: 28,
    justifyContent: "center",
    width: 28,
  },
  duelInitial: { fontSize: 11.5, fontWeight: "800" },
  duelVs: { fontSize: 9.5, fontWeight: "900", letterSpacing: 0.3 },
  fieldBlock: { gap: 10 },
  flex: { flex: 1 },
  helperText: { fontSize: 12, fontWeight: "500", lineHeight: 17 },
  metaRow: { alignItems: "center", flexDirection: "row", gap: 6 },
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
  scheduleFields: { gap: 12 },
  scheduleToggle: {
    alignItems: "center",
    borderRadius: 14,
    borderWidth: 1,
    flexDirection: "row",
    gap: 10,
    paddingHorizontal: 14,
    paddingVertical: 12,
  },
  scheduleToggleText: { fontSize: 14, fontWeight: "700" },
  statusPill: {
    borderRadius: 999,
    borderWidth: 1,
    paddingHorizontal: 9,
    paddingVertical: 4,
  },
  statusText: { fontSize: 10.5, fontWeight: "800", letterSpacing: 0.4 },
  trackIcon: {
    alignItems: "center",
    borderRadius: 10,
    height: 30,
    justifyContent: "center",
    width: 30,
  },
  trackLabel: {
    fontSize: 11.5,
    fontWeight: "700",
    lineHeight: 15,
  },
  trackNumber: {
    fontSize: 10,
    fontWeight: "800",
    opacity: 0.55,
    position: "absolute",
    right: 10,
    top: 10,
  },
  trackRow: {
    flexDirection: "row",
    gap: 8,
  },
  trackTile: {
    borderRadius: 16,
    borderWidth: 1,
    flex: 1,
    gap: 8,
    minHeight: 88,
    padding: 11,
  },
});
