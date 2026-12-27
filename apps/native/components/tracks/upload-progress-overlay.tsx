/* oxlint-disable one-var, sort-vars, no-nested-ternary, complexity */
/* eslint-disable one-var, sort-vars, no-nested-ternary, complexity */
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

import { useAudioPlayerContext } from "@/contexts/audio-player-context";
import type { PlayerTrack } from "@/contexts/audio-player-context";
import { NAV_THEME } from "@/lib/constants";
import { useColorScheme } from "@/lib/use-color-scheme";

export type TrackSubmitStage =
  | "idle"
  | "preparing"
  | "uploading"
  | "finalizing_upload"
  | "settled"
  | "error";

export interface CreatedTrackSummary {
  readonly coverUri: string | null;
  readonly enrichLyrics: boolean;
  readonly formatLabel: string | null;
  readonly genre: string;
  readonly isDraft: boolean;
  readonly isPublic: boolean;
  readonly isScheduled: boolean;
  readonly masterUri: string | null;
  readonly masterSizeLabel: string;
  readonly playbackUrl: string | null;
  readonly scheduledLabel: string | null;
  readonly title: string;
  readonly trackId: string;
}

const resolvePlayOpacity = (enabled: boolean, pressed: boolean) => {
  if (!enabled) {
    return 0.5;
  }

  return pressed ? 0.85 : 1;
};

const STAGE_ORDER: readonly {
    readonly key: Exclude<TrackSubmitStage, "error" | "idle" | "settled">;
    readonly label: string;
  }[] = [
    { key: "preparing", label: "Prepare release" },
    { key: "uploading", label: "Upload audio" },
    { key: "finalizing_upload", label: "Finish setup" },
  ],
  getStageCopy = ({
    stage,
    uploadFileName,
  }: {
    stage: TrackSubmitStage;
    uploadFileName: string;
  }) => {
    if (stage === "preparing") {
      return {
        caption: "Saving release details.",
        title: "Preparing your track",
      };
    }
    if (stage === "uploading") {
      return {
        caption: uploadFileName,
        title: "Uploading audio",
      };
    }
    if (stage === "finalizing_upload") {
      return {
        caption: "Publishing to SoundKit.",
        title: "Finishing up",
      };
    }
    return { caption: "", title: "" };
  },
  resolveCompleteSubtitle = (created: CreatedTrackSummary) => {
    if (created.isDraft) {
      return "Your track is saved. You can finish it whenever you're ready.";
    }
    if (created.isScheduled && created.scheduledLabel) {
      return `Your track is saved and scheduled for ${created.scheduledLabel}.`;
    }
    return "Your track is saved and ready to play. It will be available to listeners shortly.";
  },
  resolveStatusBadge = (created: CreatedTrackSummary) => {
    if (created.isDraft) {
      return "Private draft";
    }
    if (created.isScheduled) {
      return "Scheduled";
    }
    return "Live";
  };

export function TrackUploadOverlay({
  created,
  errorMessage,
  onDismissError,
  onDone,
  onRetry,
  onUploadAnother,
  onViewDetails,
  stage,
  uploadFileName,
  uploadFileSize,
  uploadPercent,
}: {
  created: CreatedTrackSummary | null;
  errorMessage: string | null;
  onDismissError: () => void;
  onDone: () => void;
  onRetry: () => void;
  onUploadAnother: () => void;
  onViewDetails: () => void;
  stage: TrackSubmitStage;
  uploadFileName: string;
  uploadFileSize: string;
  uploadPercent: number;
}) {
  const { colorScheme } = useColorScheme(),
    theme = colorScheme === "dark" ? NAV_THEME.dark : NAV_THEME.light,
    { currentTrack, isPlaying, pause, playTrack, resume } =
      useAudioPlayerContext(),
    visible = stage !== "idle",
    copy = getStageCopy({ stage, uploadFileName }),
    activeStageIndex = STAGE_ORDER.findIndex((item) => item.key === stage),
    isSettled = stage === "settled" && Boolean(created),
    isError = stage === "error",
    playbackSource = created?.playbackUrl || created?.masterUri || "",
    playerTrack: PlayerTrack | null =
      created && playbackSource
        ? {
            artist: "You",
            cover: created.coverUri,
            id: `uploaded-${created.trackId}`,
            src: playbackSource,
            title: created.title,
          }
        : null,
    isCurrentUpload =
      Boolean(playerTrack) && currentTrack?.id === playerTrack?.id,
    isPlayingUpload = isCurrentUpload && isPlaying;

  const handleTogglePlayback = () => {
    if (!playerTrack) {
      return;
    }

    if (isCurrentUpload) {
      if (isPlaying) {
        pause();
      } else {
        resume();
      }
      return;
    }

    playTrack(playerTrack, [playerTrack]);
  };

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
                  Upload complete
                </Text>
                <Text
                  style={[styles.completeSubtitle, { color: theme.mutedText }]}
                >
                  {resolveCompleteSubtitle(created)}
                </Text>
              </View>
              <Pressable
                accessibilityLabel="Close and view your tracks"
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

            <View
              style={[
                styles.summaryRow,
                { backgroundColor: theme.muted, borderColor: theme.border },
              ]}
            >
              {created.coverUri ? (
                <Image
                  contentFit="cover"
                  source={{ uri: created.coverUri }}
                  style={styles.summaryCover}
                />
              ) : (
                <View style={[styles.summaryCover, styles.summaryCoverEmpty]}>
                  <Ionicons
                    color={theme.primary}
                    name="musical-notes"
                    size={22}
                  />
                </View>
              )}
              <View style={styles.summaryText}>
                <Text
                  numberOfLines={1}
                  style={[styles.summaryTitle, { color: theme.text }]}
                >
                  {created.title}
                </Text>
                <Text
                  numberOfLines={1}
                  style={[styles.summaryGenre, { color: theme.mutedText }]}
                >
                  {created.formatLabel
                    ? `${created.genre} · ${created.formatLabel}`
                    : created.genre}
                </Text>
                <View style={styles.badgeRow}>
                  <View
                    style={[
                      styles.badge,
                      {
                        backgroundColor:
                          created.isDraft || created.isScheduled
                            ? theme.secondary
                            : "rgba(184, 163, 255, 0.16)",
                      },
                    ]}
                  >
                    <Text
                      style={[
                        styles.badgeText,
                        {
                          color:
                            created.isDraft || created.isScheduled
                              ? theme.mutedText
                              : theme.primary,
                        },
                      ]}
                    >
                      {resolveStatusBadge(created)}
                    </Text>
                  </View>
                  <View
                    style={[
                      styles.badge,
                      styles.sizeBadge,
                      { borderColor: theme.border },
                    ]}
                  >
                    <Text
                      style={[styles.badgeText, { color: theme.mutedText }]}
                    >
                      {created.masterSizeLabel}
                    </Text>
                  </View>
                </View>
              </View>
            </View>

            {created.enrichLyrics && !created.isDraft ? (
              <Text style={[styles.completeNote, { color: theme.mutedText }]}>
                Lyrics and stems finish in the background. You can leave this
                screen.
              </Text>
            ) : null}

            <View style={styles.actions}>
              <Pressable
                accessibilityRole="button"
                disabled={!playerTrack}
                onPress={handleTogglePlayback}
                style={({ pressed }) => [
                  styles.primaryButton,
                  {
                    backgroundColor: theme.primary,
                    opacity: resolvePlayOpacity(Boolean(playerTrack), pressed),
                  },
                ]}
              >
                <Ionicons
                  color={theme.primaryForeground}
                  name={isPlayingUpload ? "pause" : "play"}
                  size={17}
                />
                <Text
                  style={[
                    styles.primaryButtonText,
                    { color: theme.primaryForeground },
                  ]}
                >
                  {isPlayingUpload ? "Pause" : "Play Track"}
                </Text>
              </Pressable>

              <View style={styles.secondaryRow}>
                <Pressable
                  accessibilityRole="button"
                  onPress={onViewDetails}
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
                  <Ionicons
                    color={theme.text}
                    name="reader-outline"
                    size={15}
                  />
                  <Text
                    style={[styles.secondaryButtonText, { color: theme.text }]}
                  >
                    View Details
                  </Text>
                </Pressable>
                <Pressable
                  accessibilityRole="button"
                  onPress={onUploadAnother}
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
                    Upload Another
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
                Upload failed
              </Text>
              <Text style={[styles.cardCaption, { color: theme.mutedText }]}>
                {errorMessage ??
                  "We couldn't finish uploading your track. Your details are saved, so you can try again."}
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
                  Back to form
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
                  {copy.title}
                </Text>
                <Text
                  numberOfLines={1}
                  style={[styles.cardCaption, { color: theme.mutedText }]}
                >
                  {copy.caption}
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
                    {uploadFileSize}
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
                const isDone =
                    activeStageIndex !== -1 && index < activeStageIndex,
                  isActive = index === activeStageIndex;
                let iconColor: string = theme.mutedText;
                let iconName:
                  | "checkmark-circle"
                  | "ellipse-outline"
                  | "radio-button-on" = "ellipse-outline";

                if (isDone) {
                  iconColor = "#34D399";
                  iconName = "checkmark-circle";
                } else if (isActive) {
                  iconColor = theme.primary;
                  iconName = "radio-button-on";
                }

                return (
                  <View key={item.key} style={styles.stageRow}>
                    <Ionicons color={iconColor} name={iconName} size={16} />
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
  badge: { borderRadius: 999, paddingHorizontal: 9, paddingVertical: 4 },
  badgeRow: { flexDirection: "row", flexWrap: "wrap", gap: 6, marginTop: 6 },
  badgeText: { fontSize: 10, fontWeight: "700", letterSpacing: 0.2 },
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
  completeNote: { fontSize: 12, lineHeight: 17, textAlign: "center" },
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
  sizeBadge: { borderWidth: 1 },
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
  summaryCover: { borderRadius: 12, height: 64, width: 64 },
  summaryCoverEmpty: {
    alignItems: "center",
    backgroundColor: "rgba(184, 163, 255, 0.12)",
    justifyContent: "center",
  },
  summaryGenre: { fontSize: 12, marginTop: 2 },
  summaryRow: {
    alignItems: "center",
    borderRadius: 18,
    borderWidth: 1,
    flexDirection: "row",
    gap: 14,
    padding: 12,
  },
  summaryText: { flex: 1 },
  summaryTitle: { fontSize: 16, fontWeight: "800" },
});
