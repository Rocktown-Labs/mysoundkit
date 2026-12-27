/* oxlint-disable one-var, sort-vars, complexity, react/purity, react/set-state-in-effect, react-hooks/exhaustive-deps, no-void, no-nested-ternary, react/todo */
/* eslint-disable one-var, sort-vars, complexity, react/purity, react/set-state-in-effect, react-hooks/exhaustive-deps, no-void, no-nested-ternary, react/todo */
import { Ionicons } from "@expo/vector-icons";
import { Stack, router } from "expo-router";
import { useEffect, useMemo, useRef, useState } from "react";
import {
  Alert,
  KeyboardAvoidingView,
  Platform,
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
  LISTENING_PARTY_STATUS_LABELS,
  buildListeningPartyPayload,
  canCancelListeningParty,
  defaultPartyFallbackDate,
  filterPartyProjects,
  partyDefaultTitle,
  resolvePartyStartDate,
  validateListeningParty,
} from "@/lib/listening-party-protocol";
import {
  NativeApiError,
  useCreateListeningPartyMutation,
  useDashboardProjectsQuery,
  useDeleteLiveExperienceMutation,
  useListeningPartiesQuery,
  useMeEntitlementsQuery,
  useMeQuery,
} from "@/lib/soundkit-api";
import type { ListeningPartySummary } from "@/lib/soundkit-api";

type PartySectionId = "mine" | "schedule";

const SECTION_IDS: readonly PartySectionId[] = ["schedule", "mine"],
  GLOBAL_QUERY = { region: "all", regionType: "global" } as const,
  formatPartyDate = (iso: string) => {
    const date = new Date(iso);
    return Number.isNaN(date.getTime())
      ? iso
      : date.toLocaleString(undefined, {
          day: "numeric",
          hour: "numeric",
          minute: "2-digit",
          month: "short",
          year: "numeric",
        });
  },
  statusColor = (status: string): string => {
    if (status === "live") {
      return "#34D399";
    }
    if (status === "scheduled") {
      return "#B8A3FF";
    }
    return "#9A9A9A";
  },
  resolvePartyError = (error: unknown): string => {
    if (error instanceof NativeApiError) {
      if (error.status === 401) {
        return "Sign in again to schedule a listening party.";
      }
      if (error.status === 403) {
        return "A Premium or artist account is required to host a listening party.";
      }
      if (error.status === 503) {
        return "Listening party rooms aren't available on the server yet. Try again later.";
      }
      if (error.status === 404) {
        return "We couldn't find that release. Refresh and pick it again.";
      }
    }
    return "We couldn't finish that request. Please try again.";
  };

/** Dashboard listening parties hub: schedule a release party and manage yours. */
export function ListeningPartiesScreen() {
  const { theme } = useCreationTheme(),
    { data: session } = authClient.useSession(),
    signedIn = Boolean(session?.user),
    meQuery = useMeQuery(signedIn),
    entitlementsQuery = useMeEntitlementsQuery(signedIn),
    projectsQuery = useDashboardProjectsQuery(signedIn),
    partiesQuery = useListeningPartiesQuery(GLOBAL_QUERY),
    createPartyMutation = useCreateListeningPartyMutation(),
    deleteExperienceMutation = useDeleteLiveExperienceMutation();

  const scrollRef = useRef<ScrollView>(null);

  const [lastStepNumber, setLastStepNumber] = useState(1),
    [section, setSection] = useState<null | PartySectionId>("schedule"),
    [selectedProjectId, setSelectedProjectId] = useState(""),
    [title, setTitle] = useState(""),
    [titleTouched, setTitleTouched] = useState(false),
    [description, setDescription] = useState(""),
    [scheduledAt, setScheduledAt] = useState(() => defaultPartyFallbackDate()),
    [projectInitialized, setProjectInitialized] = useState(false),
    [formError, setFormError] = useState<null | string>(null),
    [actionError, setActionError] = useState<null | string>(null),
    [isSubmitting, setIsSubmitting] = useState(false),
    [busyPartyId, setBusyPartyId] = useState<null | string>(null);

  const projects = useMemo(
      () => filterPartyProjects(projectsQuery.data ?? []),
      [projectsQuery.data]
    ),
    resolvedProjectId = selectedProjectId || projects[0]?.id || "",
    resolvedProject = projects.find(
      (project) => project.id === resolvedProjectId
    ),
    resolvedTitle = titleTouched
      ? title
      : partyDefaultTitle(resolvedProject?.title),
    projectLabel =
      resolvedProject?.title ||
      (projectsQuery.isLoading ? "Loading releases" : "No eligible releases"),
    myParties = (partiesQuery.data ?? []).filter(
      (party) => party.hostUserId === meQuery.data?.user.id
    ),
    upcomingCount = myParties.filter(
      (party) => party.status === "scheduled" || party.status === "live"
    ).length,
    canHost =
      entitlementsQuery.data?.isPremium === true ||
      meQuery.data?.user.accountType === "artist",
    sectionIndex = section ? SECTION_IDS.indexOf(section) : -1,
    stepNumber = sectionIndex >= 0 ? sectionIndex + 1 : lastStepNumber;

  useEffect(() => {
    if (projectInitialized || projects.length === 0) {
      return;
    }
    const [first] = projects;
    setProjectInitialized(true);
    setSelectedProjectId(first.id);
    setScheduledAt(
      resolvePartyStartDate({
        fallback: defaultPartyFallbackDate(),
        releaseDate: first.releaseDate,
      })
    );
  }, [projectInitialized, projects]);

  const selectProject = (label: string) => {
    const project = projects.find((entry) => entry.title === label);
    if (!project) {
      return;
    }
    setSelectedProjectId(project.id);
    setTitleTouched(false);
    setScheduledAt(
      resolvePartyStartDate({
        fallback: defaultPartyFallbackDate(),
        releaseDate: project.releaseDate,
      })
    );
    setFormError(null);
  };

  const handleSectionChange = (nextSection: null | string) => {
    if (nextSection) {
      setActionError(null);
      setFormError(null);
      const nextIndex = SECTION_IDS.indexOf(nextSection as PartySectionId);
      if (nextIndex !== -1) {
        setLastStepNumber(nextIndex + 1);
      }
    }
    setSection(nextSection as null | PartySectionId);
  };

  const scheduleParty = async () => {
    const form = {
      description,
      projectId: resolvedProjectId,
      scheduledAt,
      title: resolvedTitle,
    };
    const issue = validateListeningParty(form);
    if (issue) {
      setFormError(issue.message);
      return;
    }
    setFormError(null);
    setActionError(null);
    setIsSubmitting(true);
    try {
      await createPartyMutation.mutateAsync(buildListeningPartyPayload(form));
      setDescription("");
      setTitle("");
      setTitleTouched(false);
      Alert.alert(
        "Party scheduled",
        "Your listening party is listed and fans can see the start time."
      );
      setSection("mine");
      void partiesQuery.refetch();
    } catch (error) {
      setFormError(resolvePartyError(error));
    } finally {
      setIsSubmitting(false);
    }
  };

  const cancelParty = async (party: ListeningPartySummary) => {
    const roomId = party.liveRoomId ?? party.id;
    setActionError(null);
    setBusyPartyId(party.id);
    try {
      await deleteExperienceMutation.mutateAsync(roomId);
      void partiesQuery.refetch();
    } catch (error) {
      setActionError(resolvePartyError(error));
    } finally {
      setBusyPartyId(null);
    }
  };

  const confirmCancelParty = (party: ListeningPartySummary) => {
    Alert.alert(
      "Cancel listening party?",
      `${party.title} will be removed for you and your fans.`,
      [
        { style: "cancel", text: "Keep Party" },
        {
          onPress: () => void cancelParty(party),
          style: "destructive",
          text: "Cancel Party",
        },
      ]
    );
  };

  const renderPartyCard = (party: ListeningPartySummary) => {
    const busy = busyPartyId === party.id,
      cancelable = canCancelListeningParty(party.status);

    return (
      <View
        key={party.id}
        style={[
          styles.partyCard,
          { backgroundColor: theme.muted, borderColor: theme.border },
        ]}
      >
        <View style={styles.partyHeader}>
          <View style={styles.partyTitleBlock}>
            <Text
              numberOfLines={1}
              style={[styles.partyTitle, { color: theme.text }]}
            >
              {party.title}
            </Text>
            <View style={styles.metaRow}>
              <Ionicons
                color={theme.mutedText}
                name="calendar-outline"
                size={14}
              />
              <Text style={[styles.partyMeta, { color: theme.mutedText }]}>
                {formatPartyDate(party.scheduledStartAt)}
              </Text>
            </View>
          </View>
          <View
            style={[
              styles.statusPill,
              { borderColor: statusColor(party.status) },
            ]}
          >
            <Text
              style={[styles.statusText, { color: statusColor(party.status) }]}
            >
              {LISTENING_PARTY_STATUS_LABELS[party.status] ?? party.status}
            </Text>
          </View>
        </View>

        {party.description ? (
          <Text style={[styles.partyDescription, { color: theme.text }]}>
            {party.description}
          </Text>
        ) : null}

        <View style={styles.actionRow}>
          <View style={styles.actionButton}>
            <CreationButton
              fullWidth
              icon="open-outline"
              label="Open Party Page"
              onPress={() => router.push(`/live/parties/${party.id}` as never)}
              theme={theme}
              variant="secondary"
            />
          </View>
          {cancelable ? (
            <View style={styles.actionButton}>
              <CreationButton
                disabled={busy}
                fullWidth
                icon="close-circle-outline"
                label="Cancel"
                loading={busy}
                onPress={() => confirmCancelParty(party)}
                theme={theme}
                variant="danger"
              />
            </View>
          ) : null}
        </View>
      </View>
    );
  };

  const renderScheduleStep = () => (
    <>
      {!projectsQuery.isLoading && projects.length === 0 ? (
        <InfoBanner
          message="Create an album, EP, or mixtape first. Singles can't host a release party."
          theme={theme}
        />
      ) : null}

      <View style={styles.fieldBlock}>
        <FieldLabel required theme={theme}>
          Release
        </FieldLabel>
        <SelectField
          accessibilityLabel="Release"
          disabled={isSubmitting || projects.length === 0}
          onChange={selectProject}
          options={projects.map((project) => project.title)}
          placeholder="Choose a release"
          sheetTitle="Choose a release"
          value={projectLabel}
        />
      </View>

      <CreationTextField
        editable={!isSubmitting}
        label="Party Title"
        maxLength={140}
        onChangeText={(value) => {
          setTitle(value);
          setTitleTouched(true);
          setFormError(null);
        }}
        placeholder="e.g. Midnight EP Premiere"
        required
        theme={theme}
        value={resolvedTitle}
      />

      <CreationTextField
        editable={!isSubmitting}
        hint="Optional note shown on the party page."
        label="Description (Optional)"
        maxLength={2000}
        multiline
        onChangeText={(value) => {
          setDescription(value);
          setFormError(null);
        }}
        placeholder="Tell fans what to expect"
        theme={theme}
        value={description}
      />

      <DateField
        label="Start Date & Time"
        minimumDate={new Date()}
        mode="datetime"
        onChange={(value) => {
          setScheduledAt(value);
          setFormError(null);
        }}
        theme={theme}
        value={scheduledAt}
      />

      {formError ? <ErrorBanner message={formError} theme={theme} /> : null}

      <CreationButton
        disabled={isSubmitting || projects.length === 0}
        icon="calendar-outline"
        label={isSubmitting ? "Scheduling..." : "Schedule Party"}
        loading={isSubmitting}
        onPress={() => void scheduleParty()}
        theme={theme}
      />
    </>
  );

  const renderMyPartiesStep = () => {
    if (partiesQuery.isLoading || meQuery.isLoading) {
      return <LoadingRow label="Loading your parties" theme={theme} />;
    }
    if (myParties.length === 0) {
      return (
        <EmptyNote
          message="You haven't scheduled any listening parties yet."
          theme={theme}
        />
      );
    }
    return (
      <View style={styles.cardList}>
        {myParties.map((party) => renderPartyCard(party))}
      </View>
    );
  };

  const stepItems: StepAccordionItem[] = [
    {
      completed:
        Boolean(resolvedProjectId) &&
        Boolean(resolvedTitle.trim()) &&
        scheduledAt.getTime() > Date.now(),
      emptySubtitle: "Pick a release, title, and start time",
      icon: "calendar-outline",
      id: "schedule",
      summary: resolvedProject ? resolvedProject.title : null,
      title: "Schedule a Party",
    },
    {
      emptySubtitle: "Parties you host",
      icon: "people-outline",
      id: "mine",
      summary: upcomingCount
        ? `${upcomingCount} upcoming`
        : `${myParties.length} total`,
      title: "Your Parties",
    },
  ];

  const renderStepContent = (stepId: string) =>
    stepId === "schedule" ? renderScheduleStep() : renderMyPartiesStep();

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
                  void partiesQuery.refetch();
                  void projectsQuery.refetch();
                }}
                refreshing={
                  partiesQuery.isRefetching || projectsQuery.isRefetching
                }
                tintColor={theme.primary}
              />
            }
            showsVerticalScrollIndicator={false}
            style={{ backgroundColor: theme.background }}
          >
            <CreationPageHeader
              stepLabel={`Step ${stepNumber} of 2`}
              subtitle="Schedule a release listening party and manage your lineup."
              theme={theme}
              title="Listening Parties"
            />

            {signedIn ? (
              !canHost && !entitlementsQuery.isLoading && !meQuery.isLoading ? (
                <InfoBanner
                  icon="lock-closed-outline"
                  message="Hosting a listening party needs a Premium or artist account."
                  theme={theme}
                />
              ) : null
            ) : (
              <InfoBanner
                message="Sign in to schedule and manage listening parties."
                theme={theme}
              />
            )}

            {partiesQuery.isError ? (
              <ErrorBanner
                message={resolvePartyError(partiesQuery.error)}
                theme={theme}
              />
            ) : null}
            {actionError ? (
              <ErrorBanner message={actionError} theme={theme} />
            ) : null}

            <StepAccordion
              errorStepId={
                formError && section === "schedule" ? "schedule" : undefined
              }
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
  cardList: { gap: 10 },
  content: {
    gap: 16,
    paddingBottom: 56,
    paddingHorizontal: 20,
    paddingTop: 8,
  },
  fieldBlock: { gap: 10 },
  flex: { flex: 1 },
  metaRow: { alignItems: "center", flexDirection: "row", gap: 6 },
  partyCard: {
    borderRadius: 16,
    borderWidth: 1,
    gap: 10,
    padding: 14,
  },
  partyDescription: { fontSize: 13, fontWeight: "500", lineHeight: 19 },
  partyHeader: {
    alignItems: "flex-start",
    flexDirection: "row",
    gap: 10,
    justifyContent: "space-between",
  },
  partyMeta: { fontSize: 12, fontWeight: "600" },
  partyTitle: { fontSize: 15, fontWeight: "800" },
  partyTitleBlock: { flex: 1, gap: 3 },
  statusPill: {
    borderRadius: 999,
    borderWidth: 1,
    paddingHorizontal: 9,
    paddingVertical: 4,
  },
  statusText: { fontSize: 10.5, fontWeight: "800", letterSpacing: 0.4 },
});
