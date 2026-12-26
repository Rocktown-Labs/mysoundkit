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

export type TrackSubmitStage =
  | "idle"
  | "preparing"
  | "uploading"
  | "finalizing_upload"
  | "settled"
  | "error";

export interface CreatedTrackSummary {
  readonly coverUri: string | null;
  readonly genre: string;
  readonly isPublic: boolean;
  readonly masterName: string;
  readonly masterSizeLabel: string;
  readonly releaseLabel: string;
  readonly title: string;
}

const STAGE_ORDER: readonly {
    readonly key: Exclude<TrackSubmitStage, "error" | "idle" | "settled">;
    readonly label: string;
  }[] = [
    { key: "preparing", label: "Staging track files" },
    { key: "uploading", label: "Uploading to storage" },
    { key: "finalizing_upload", label: "Finalizing upload" },
  ],
  getStageCopy = ({
    stage,
    uploadCaption,
    uploadPercent,
    uploadTitle,
  }: {
    stage: TrackSubmitStage;
    uploadCaption: string;
    uploadPercent: number;
    uploadTitle: string;
  }) => {
    if (stage === "preparing") {
      return {
        caption: "Generating preview and staging media...",
        title: "Preparing track files...",
      };
    }
    if (stage === "uploading") {
      return {
        caption:
          uploadCaption ||
          `Transferring audio directly to storage (${uploadPercent}%)...`,
        title: uploadTitle || "Uploading master audio...",
      };
    }
    if (stage === "finalizing_upload") {
      return {
        caption: "Registering audio assets...",
        title: "Finalizing uploaded audio...",
      };
    }
    return { caption: "", title: "" };
  };

export function TrackUploadOverlay({
  created,
  errorMessage,
  onDismissError,
  onDone,
  onRetry,
  onUploadAnother,
  stage,
  uploadCaption,
  uploadPercent,
  uploadTitle,
}: {
  created: CreatedTrackSummary | null;
  errorMessage: string | null;
  onDismissError: () => void;
  onDone: () => void;
  onRetry: () => void;
  onUploadAnother: () => void;
  stage: TrackSubmitStage;
  uploadCaption: string;
  uploadPercent: number;
  uploadTitle: string;
}) {
  const { colorScheme } = useColorScheme(),
    theme = colorScheme === "dark" ? NAV_THEME.dark : NAV_THEME.light,
    visible = stage !== "idle",
    copy = getStageCopy({ stage, uploadCaption, uploadPercent, uploadTitle }),
    activeStageIndex = STAGE_ORDER.findIndex((item) => item.key === stage),
    isSettled = stage === "settled" && created,
    isError = stage === "error";

  return (
    <Modal
      animationType="fade"
      onRequestClose={() => {
        if (isError) {
          onDismissError();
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
            <View style={styles.successHeader}>
              <View style={styles.successIcon}>
                <Ionicons color="#34D399" name="checkmark" size={26} />
              </View>
              <View style={styles.successHeaderText}>
                <Text style={[styles.cardTitleLeft, { color: theme.text }]}>
                  Upload complete
                </Text>
                <Text
                  style={[styles.cardCaptionLeft, { color: theme.mutedText }]}
                >
                  Your original master is saved and ready for you to hear.
                  SoundKit is preparing the streaming version in the background.
                </Text>
              </View>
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
                    size={24}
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
                <Text style={[styles.summaryGenre, { color: theme.mutedText }]}>
                  {created.genre}
                </Text>
                <View style={styles.badgeRow}>
                  <View
                    style={[
                      styles.badge,
                      {
                        backgroundColor: created.isPublic
                          ? "rgba(184, 163, 255, 0.16)"
                          : theme.secondary,
                      },
                    ]}
                  >
                    <Text
                      style={[
                        styles.badgeText,
                        {
                          color: created.isPublic
                            ? theme.primary
                            : theme.mutedText,
                        },
                      ]}
                    >
                      {created.isPublic ? "Live / Public" : "Private draft"}
                    </Text>
                  </View>
                  <View
                    style={[styles.badge, { backgroundColor: theme.secondary }]}
                  >
                    <Text
                      style={[styles.badgeText, { color: theme.mutedText }]}
                    >
                      {created.releaseLabel}
                    </Text>
                  </View>
                </View>
                <Text
                  numberOfLines={1}
                  style={[styles.summaryFile, { color: theme.mutedText }]}
                >
                  {created.masterName} · {created.masterSizeLabel}
                </Text>
              </View>
            </View>

            <Text style={[styles.note, { color: theme.mutedText }]}>
              Lyrics, stems, and the streaming master are generated
              automatically in the background. You can leave this screen — your
              upload is safe.
            </Text>

            <View style={styles.actions}>
              <Pressable
                accessibilityRole="button"
                onPress={onDone}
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
                  name="checkmark-circle"
                  size={18}
                />
                <Text
                  style={[
                    styles.primaryButtonText,
                    { color: theme.primaryForeground },
                  ]}
                >
                  Done
                </Text>
              </Pressable>
              <Pressable
                accessibilityRole="button"
                onPress={onUploadAnother}
                style={({ pressed }) => [
                  styles.secondaryButton,
                  {
                    backgroundColor: pressed ? theme.secondary : "transparent",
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
                Upload didn&apos;t finish
              </Text>
              <Text style={[styles.cardCaption, { color: theme.mutedText }]}>
                {errorMessage ??
                  "Something went wrong while publishing your track. Your details are still here — try again."}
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
                  Back to details
                </Text>
              </Pressable>
            </View>
          </View>
        ) : (
          <View
            style={[
              styles.card,
              styles.centerColumn,
              { backgroundColor: theme.card, borderColor: theme.border },
            ]}
          >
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
              <Text style={[styles.cardCaption, { color: theme.mutedText }]}>
                {copy.caption}
              </Text>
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
                    {uploadPercent}% uploaded
                  </Text>
                  <Text
                    style={[styles.progressLabel, { color: theme.mutedText }]}
                  >
                    Direct to storage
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
                    isSettled ||
                    (activeStageIndex !== -1 && index < activeStageIndex),
                  isActive = !isSettled && index === activeStageIndex;

                return (
                  <View key={item.key} style={styles.stageRow}>
                    <Ionicons
                      color={
                        isDone
                          ? "#34D399"
                          : isActive
                            ? theme.primary
                            : theme.mutedText
                      }
                      name={
                        isDone
                          ? "checkmark-circle"
                          : isActive
                            ? "radio-button-on"
                            : "ellipse-outline"
                      }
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
  cardCaptionLeft: { fontSize: 12.5, lineHeight: 18, marginTop: 4 },
  cardTitle: {
    fontSize: 21,
    fontWeight: "800",
    letterSpacing: -0.4,
    textAlign: "center",
  },
  cardTitleLeft: { fontSize: 20, fontWeight: "800", letterSpacing: -0.4 },
  centerColumn: { alignItems: "center", gap: 12 },
  iconTile: {
    alignItems: "center",
    borderRadius: 20,
    borderWidth: 1,
    height: 68,
    justifyContent: "center",
    width: 68,
  },
  note: { fontSize: 12, lineHeight: 17, textAlign: "center" },
  primaryButton: {
    alignItems: "center",
    borderRadius: 14,
    flexDirection: "row",
    gap: 8,
    justifyContent: "center",
    paddingVertical: 15,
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
    flexDirection: "row",
    gap: 8,
    justifyContent: "center",
    paddingVertical: 13,
  },
  secondaryButtonText: { fontSize: 14, fontWeight: "700" },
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
  successHeader: { alignItems: "flex-start", flexDirection: "row", gap: 12 },
  successHeaderText: { flex: 1 },
  successIcon: {
    alignItems: "center",
    backgroundColor: "rgba(52, 211, 153, 0.12)",
    borderColor: "rgba(52, 211, 153, 0.35)",
    borderRadius: 999,
    borderWidth: 1,
    height: 48,
    justifyContent: "center",
    width: 48,
  },
  summaryCover: { borderRadius: 14, height: 74, width: 74 },
  summaryCoverEmpty: {
    alignItems: "center",
    backgroundColor: "rgba(184, 163, 255, 0.12)",
    justifyContent: "center",
  },
  summaryFile: { fontSize: 11, marginTop: 6 },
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
