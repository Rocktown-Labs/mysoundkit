/* oxlint-disable one-var, sort-vars, no-nested-ternary */
/* eslint-disable one-var, sort-vars, no-nested-ternary */
import { Ionicons } from "@expo/vector-icons";
import { Image } from "expo-image";
import {
  ActivityIndicator,
  Modal,
  Pressable,
  StyleSheet,
  Text,
  View,
} from "react-native";

import { NAV_THEME } from "@/lib/constants";
import { useColorScheme } from "@/lib/use-color-scheme";

export type ProjectSubmitStage =
  | "idle"
  | "preparing"
  | "uploading"
  | "finalizing_upload"
  | "settled"
  | "error";

export interface CreatedProjectSummary {
  readonly coverUri: string | null;
  readonly genre: string;
  readonly id: string;
  readonly isListed: boolean;
  readonly isScheduled: boolean;
  readonly scheduledLabel: string | null;
  readonly slug: string | null;
  readonly title: string;
  readonly trackCount: number;
  readonly typeLabel: string;
}

const resolveProgressCopy = ({
  stage,
  uploadFileName,
  uploadTrackCount,
  uploadTrackIndex,
}: {
  stage: ProjectSubmitStage;
  uploadFileName: string;
  uploadTrackCount: number;
  uploadTrackIndex: number;
}) => {
  if (stage === "preparing") {
    return { caption: "Saving release details.", title: "Preparing project" };
  }
  if (stage === "uploading") {
    return {
      caption: uploadFileName,
      title: `Uploading tracks (${Math.max(1, uploadTrackIndex)} of ${Math.max(1, uploadTrackCount)})`,
    };
  }
  if (stage === "finalizing_upload") {
    return { caption: "Publishing to SoundKit.", title: "Finishing up" };
  }

  return { caption: "", title: "" };
};

const resolveStageVisuals = ({
  isActive,
  isDone,
  theme,
}: {
  isActive: boolean;
  isDone: boolean;
  theme: { readonly mutedText: string; readonly primary: string };
}) => {
  if (isDone) {
    return { color: "#34D399", name: "checkmark-circle" as const };
  }
  if (isActive) {
    return { color: theme.primary, name: "radio-button-on" as const };
  }

  return { color: theme.mutedText, name: "ellipse-outline" as const };
};

const STAGE_ORDER: readonly {
    readonly key: Exclude<ProjectSubmitStage, "error" | "idle" | "settled">;
    readonly label: string;
  }[] = [
    { key: "preparing", label: "Prepare project" },
    { key: "uploading", label: "Upload tracks" },
    { key: "finalizing_upload", label: "Finish setup" },
  ],
  resolveProjectSubtitle = (created: CreatedProjectSummary) => {
    if (!created.isListed) {
      return "Saved as an unlisted project.";
    }
    if (created.isScheduled && created.scheduledLabel) {
      return `Scheduled for ${created.scheduledLabel}.`;
    }
    return "Your project is live.";
  },
  resolveProjectBadge = (created: CreatedProjectSummary) =>
    created.isListed ? "Listed" : "Unlisted";

export function ProjectUploadOverlay({
  created,
  errorMessage,
  onDismissError,
  onDone,
  onNewProject,
  onRetry,
  onViewProject,
  stage,
  uploadFileName,
  uploadPercent,
  uploadTrackCount,
  uploadTrackIndex,
}: {
  created: CreatedProjectSummary | null;
  errorMessage: string | null;
  onDismissError: () => void;
  onDone: () => void;
  onNewProject: () => void;
  onRetry: () => void;
  onViewProject: () => void;
  stage: ProjectSubmitStage;
  uploadFileName: string;
  uploadPercent: number;
  uploadTrackCount: number;
  uploadTrackIndex: number;
}) {
  const { colorScheme } = useColorScheme(),
    theme = colorScheme === "dark" ? NAV_THEME.dark : NAV_THEME.light,
    visible = stage !== "idle",
    isSettled = stage === "settled" && Boolean(created),
    isError = stage === "error",
    activeStageIndex = STAGE_ORDER.findIndex((item) => item.key === stage),
    progressCopy = resolveProgressCopy({
      stage,
      uploadFileName,
      uploadTrackCount,
      uploadTrackIndex,
    });

  return (
    <Modal
      animationType="fade"
      onRequestClose={() => {
        if (isError) {
          onDismissError();
        } else if (isSettled) {
          onDone();
        }
      }}
      statusBarTranslucent
      transparent
      visible={visible}
    >
      <View style={styles.backdrop}>
        {isSettled && created ? (
          <View
            style={[
              styles.card,
              { backgroundColor: theme.card, borderColor: theme.border },
            ]}
          >
            <View
              style={[
                styles.completeHeader,
                { borderBottomColor: theme.border },
              ]}
            >
              <View style={styles.successIcon}>
                <Ionicons color="#34D399" name="checkmark" size={22} />
              </View>
              <View style={styles.completeHeaderText}>
                <Text style={[styles.completeTitle, { color: theme.text }]}>
                  Project created
                </Text>
                <Text
                  style={[styles.completeSubtitle, { color: theme.mutedText }]}
                >
                  {resolveProjectSubtitle(created)}
                </Text>
              </View>
              <Pressable
                accessibilityLabel="Close and view your projects"
                accessibilityRole="button"
                hitSlop={10}
                onPress={onDone}
                style={({ pressed }) => [
                  styles.closeButton,
                  {
                    backgroundColor: pressed ? theme.secondary : "transparent",
                    borderColor: theme.border,
                  },
                ]}
              >
                <Ionicons color={theme.mutedText} name="close" size={16} />
              </Pressable>
            </View>

            <View style={styles.summaryList}>
              <View style={styles.summaryRow}>
                <Text style={[styles.summaryLabel, { color: theme.mutedText }]}>
                  Cover
                </Text>
                {created.coverUri ? (
                  <Image
                    contentFit="cover"
                    source={{ uri: created.coverUri }}
                    style={styles.summaryCover}
                  />
                ) : (
                  <View
                    style={[
                      styles.summaryCover,
                      styles.summaryCoverEmpty,
                      { backgroundColor: "rgba(184, 163, 255, 0.12)" },
                    ]}
                  >
                    <Ionicons
                      color={theme.primary}
                      name="albums-outline"
                      size={22}
                    />
                  </View>
                )}
              </View>
              <View
                style={[styles.summaryRow, { borderTopColor: theme.border }]}
              >
                <Text style={[styles.summaryLabel, { color: theme.mutedText }]}>
                  Title
                </Text>
                <Text
                  numberOfLines={2}
                  style={[styles.summaryValue, { color: theme.text }]}
                >
                  {created.title}
                </Text>
              </View>
              <View
                style={[styles.summaryRow, { borderTopColor: theme.border }]}
              >
                <Text style={[styles.summaryLabel, { color: theme.mutedText }]}>
                  Type &amp; Genre
                </Text>
                <Text
                  numberOfLines={1}
                  style={[styles.summaryValue, { color: theme.text }]}
                >
                  {created.typeLabel} · {created.genre}
                </Text>
              </View>
              <View
                style={[styles.summaryRow, { borderTopColor: theme.border }]}
              >
                <Text style={[styles.summaryLabel, { color: theme.mutedText }]}>
                  Badges
                </Text>
                <View style={styles.badgeRow}>
                  <View
                    style={[
                      styles.badge,
                      {
                        backgroundColor: created.isListed
                          ? "rgba(184, 163, 255, 0.16)"
                          : theme.secondary,
                      },
                    ]}
                  >
                    <Text
                      style={[
                        styles.badgeText,
                        {
                          color: created.isListed
                            ? theme.primary
                            : theme.mutedText,
                        },
                      ]}
                    >
                      {resolveProjectBadge(created)}
                    </Text>
                  </View>
                  <View
                    style={[styles.badge, { backgroundColor: theme.secondary }]}
                  >
                    <Text
                      style={[styles.badgeText, { color: theme.mutedText }]}
                    >
                      {created.trackCount}{" "}
                      {created.trackCount === 1 ? "track" : "tracks"}
                    </Text>
                  </View>
                </View>
              </View>
            </View>

            <View style={styles.actions}>
              <Pressable
                accessibilityRole="button"
                onPress={onViewProject}
                style={({ pressed }) => [
                  styles.primaryButton,
                  {
                    backgroundColor: theme.primary,
                    opacity: pressed ? 0.85 : 1,
                  },
                ]}
              >
                <Ionicons
                  color={theme.primaryForeground}
                  name="albums-outline"
                  size={16}
                />
                <Text
                  style={[
                    styles.primaryButtonText,
                    { color: theme.primaryForeground },
                  ]}
                >
                  View Project
                </Text>
              </Pressable>

              <View style={styles.secondaryRow}>
                <Pressable
                  accessibilityRole="button"
                  onPress={onDone}
                  style={({ pressed }) => [
                    styles.secondaryButton,
                    {
                      backgroundColor: pressed
                        ? theme.secondary
                        : "transparent",
                      borderColor: theme.border,
                    },
                  ]}
                >
                  <Text
                    style={[styles.secondaryButtonText, { color: theme.text }]}
                  >
                    My Projects
                  </Text>
                </Pressable>
                <Pressable
                  accessibilityRole="button"
                  onPress={onNewProject}
                  style={({ pressed }) => [
                    styles.secondaryButton,
                    {
                      backgroundColor: pressed
                        ? theme.secondary
                        : "transparent",
                      borderColor: theme.border,
                    },
                  ]}
                >
                  <Ionicons color={theme.text} name="add" size={16} />
                  <Text
                    style={[styles.secondaryButtonText, { color: theme.text }]}
                  >
                    New Project
                  </Text>
                </Pressable>
              </View>
            </View>
          </View>
        ) : isError ? (
          <View
            style={[
              styles.card,
              { backgroundColor: theme.card, borderColor: theme.border },
            ]}
          >
            <View style={styles.centerColumn}>
              <View
                style={[
                  styles.iconTile,
                  {
                    backgroundColor: "rgba(224, 93, 77, 0.12)",
                    borderColor: "rgba(224, 93, 77, 0.35)",
                  },
                ]}
              >
                <Ionicons
                  color={theme.destructive}
                  name="alert-circle-outline"
                  size={32}
                />
              </View>
              <Text style={[styles.cardTitle, { color: theme.text }]}>
                Couldn&apos;t create project
              </Text>
              <Text style={[styles.cardCaption, { color: theme.mutedText }]}>
                {errorMessage ??
                  "We couldn't finish creating your project. Your details are saved, so you can try again."}
              </Text>
            </View>
            <View style={styles.actions}>
              <Pressable
                accessibilityRole="button"
                onPress={onRetry}
                style={({ pressed }) => [
                  styles.primaryButton,
                  {
                    backgroundColor: theme.primary,
                    opacity: pressed ? 0.85 : 1,
                  },
                ]}
              >
                <Ionicons
                  color={theme.primaryForeground}
                  name="refresh"
                  size={16}
                />
                <Text
                  style={[
                    styles.primaryButtonText,
                    { color: theme.primaryForeground },
                  ]}
                >
                  Try Again
                </Text>
              </Pressable>
              <Pressable
                accessibilityRole="button"
                onPress={onDismissError}
                style={({ pressed }) => [
                  styles.secondaryButton,
                  {
                    backgroundColor: pressed ? theme.secondary : "transparent",
                    borderColor: theme.border,
                  },
                ]}
              >
                <Text
                  style={[styles.secondaryButtonText, { color: theme.text }]}
                >
                  Back to Form
                </Text>
              </Pressable>
            </View>
          </View>
        ) : (
          <View
            style={[
              styles.card,
              { backgroundColor: theme.card, borderColor: theme.border },
            ]}
          >
            <View style={styles.centerColumn}>
              <View
                style={[
                  styles.iconTile,
                  {
                    backgroundColor: "rgba(184, 163, 255, 0.12)",
                    borderColor: "rgba(184, 163, 255, 0.32)",
                  },
                ]}
              >
                <ActivityIndicator color={theme.primary} size="large" />
              </View>
              <View style={styles.centerColumn}>
                <Text style={[styles.cardTitle, { color: theme.text }]}>
                  {progressCopy.title}
                </Text>
                <Text
                  numberOfLines={1}
                  style={[styles.cardCaption, { color: theme.mutedText }]}
                >
                  {progressCopy.caption}
                </Text>
              </View>
            </View>

            {stage === "uploading" ? (
              <View style={styles.progressBlock}>
                <View
                  style={[
                    styles.progressTrack,
                    { backgroundColor: theme.secondary },
                  ]}
                >
                  <View
                    style={[
                      styles.progressFill,
                      {
                        backgroundColor: theme.primary,
                        width: `${Math.max(2, Math.min(100, uploadPercent))}%`,
                      },
                    ]}
                  />
                </View>
                <View style={styles.progressMeta}>
                  <Text
                    style={[styles.progressLabel, { color: theme.primary }]}
                  >
                    {uploadPercent}%
                  </Text>
                  <Text
                    style={[styles.progressLabel, { color: theme.mutedText }]}
                  >
                    Track {uploadTrackIndex} of {uploadTrackCount}
                  </Text>
                </View>
              </View>
            ) : null}

            <View
              style={[
                styles.stageList,
                { backgroundColor: theme.muted, borderColor: theme.border },
              ]}
            >
              {STAGE_ORDER.map((item, index) => {
                const isSkipped =
                    item.key === "uploading" && uploadTrackCount === 0,
                  isDone =
                    !isSkipped &&
                    activeStageIndex !== -1 &&
                    index < activeStageIndex,
                  isActive = !isSkipped && index === activeStageIndex,
                  visuals = resolveStageVisuals({ isActive, isDone, theme });

                return (
                  <View
                    key={item.key}
                    style={[
                      styles.stageRow,
                      isSkipped ? { opacity: 0.45 } : null,
                    ]}
                  >
                    <Ionicons
                      color={visuals.color}
                      name={visuals.name}
                      size={16}
                    />
                    <Text
                      style={[
                        styles.stageLabel,
                        {
                          color:
                            isDone || isActive ? theme.text : theme.mutedText,
                          fontWeight: isActive ? "700" : "500",
                        },
                      ]}
                    >
                      {item.label}
                    </Text>
                    {isActive ? (
                      <Text
                        style={[styles.stageState, { color: theme.primary }]}
                      >
                        In progress
                      </Text>
                    ) : null}
                  </View>
                );
              })}
            </View>
          </View>
        )}
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  actions: { gap: 10, width: "100%" },
  backdrop: {
    alignItems: "center",
    backgroundColor: "rgba(2, 2, 2, 0.93)",
    flex: 1,
    justifyContent: "center",
    padding: 20,
  },
  badge: { borderRadius: 999, paddingHorizontal: 9, paddingVertical: 5 },
  badgeRow: { flexDirection: "row", flexWrap: "wrap", gap: 6 },
  badgeText: { fontSize: 10.5, fontWeight: "700", letterSpacing: 0.2 },
  card: {
    borderRadius: 26,
    borderWidth: 1,
    gap: 18,
    maxWidth: 440,
    padding: 22,
    width: "100%",
  },
  cardCaption: { fontSize: 13, lineHeight: 19, textAlign: "center" },
  cardTitle: {
    fontSize: 21,
    fontWeight: "800",
    letterSpacing: -0.4,
    textAlign: "center",
  },
  centerColumn: { alignItems: "center", gap: 12 },
  closeButton: {
    alignItems: "center",
    borderRadius: 999,
    borderWidth: 1,
    height: 30,
    justifyContent: "center",
    width: 30,
  },
  completeHeader: {
    alignItems: "flex-start",
    borderBottomWidth: 1,
    flexDirection: "row",
    gap: 12,
    paddingBottom: 14,
  },
  completeHeaderText: { flex: 1, gap: 3 },
  completeSubtitle: { fontSize: 12.5, lineHeight: 18 },
  completeTitle: { fontSize: 20, fontWeight: "800", letterSpacing: -0.4 },
  iconTile: {
    alignItems: "center",
    borderRadius: 20,
    borderWidth: 1,
    height: 68,
    justifyContent: "center",
    width: 68,
  },
  primaryButton: {
    alignItems: "center",
    borderRadius: 14,
    flexDirection: "row",
    gap: 8,
    justifyContent: "center",
    paddingVertical: 14,
  },
  primaryButtonText: { fontSize: 15, fontWeight: "800" },
  progressBlock: { gap: 8, width: "100%" },
  progressFill: { borderRadius: 999, height: "100%" },
  progressLabel: { fontSize: 11, fontWeight: "700", letterSpacing: 0.2 },
  progressMeta: { flexDirection: "row", justifyContent: "space-between" },
  progressTrack: {
    borderRadius: 999,
    height: 6,
    overflow: "hidden",
    width: "100%",
  },
  secondaryButton: {
    alignItems: "center",
    borderRadius: 14,
    borderWidth: 1,
    flex: 1,
    flexDirection: "row",
    gap: 7,
    justifyContent: "center",
    paddingVertical: 13,
  },
  secondaryButtonText: { fontSize: 13, fontWeight: "700" },
  secondaryRow: { flexDirection: "row", gap: 10 },
  stageLabel: { flex: 1, fontSize: 13 },
  stageList: {
    borderRadius: 16,
    borderWidth: 1,
    gap: 10,
    padding: 14,
    width: "100%",
  },
  stageRow: { alignItems: "center", flexDirection: "row", gap: 9 },
  stageState: { fontSize: 10.5, fontWeight: "700", letterSpacing: 0.3 },
  successIcon: {
    alignItems: "center",
    backgroundColor: "rgba(52, 211, 153, 0.12)",
    borderColor: "rgba(52, 211, 153, 0.35)",
    borderRadius: 999,
    borderWidth: 1,
    height: 42,
    justifyContent: "center",
    width: 42,
  },
  summaryCover: { borderRadius: 12, height: 56, width: 56 },
  summaryCoverEmpty: { alignItems: "center", justifyContent: "center" },
  summaryLabel: { fontSize: 11, fontWeight: "700", width: 92 },
  summaryList: {
    borderColor: "rgba(148, 148, 148, 0.22)",
    borderRadius: 18,
    borderWidth: 1,
    overflow: "hidden",
    paddingHorizontal: 14,
  },
  summaryRow: {
    alignItems: "center",
    borderTopWidth: StyleSheet.hairlineWidth,
    flexDirection: "row",
    justifyContent: "space-between",
    minHeight: 54,
    paddingVertical: 10,
  },
  summaryValue: {
    flex: 1,
    fontSize: 14,
    fontWeight: "700",
    textAlign: "right",
  },
});
