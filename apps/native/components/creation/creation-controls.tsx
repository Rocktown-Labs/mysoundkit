/* oxlint-disable one-var, sort-vars, react/purity, no-nested-ternary */
/* eslint-disable one-var, sort-vars, react/purity, no-nested-ternary */
import { Ionicons } from "@expo/vector-icons";
import DateTimePicker from "@react-native-community/datetimepicker";
import * as Haptics from "expo-haptics";
import { router } from "expo-router";
import { useState } from "react";
import type { ReactNode } from "react";
import {
  ActivityIndicator,
  Modal,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { NAV_THEME } from "@/lib/constants";
import { useColorScheme } from "@/lib/use-color-scheme";

export type CreationTheme = {
  readonly [K in keyof typeof NAV_THEME.dark]: string;
};

export function useCreationTheme(): {
  readonly isDark: boolean;
  readonly theme: CreationTheme;
} {
  const { colorScheme } = useColorScheme(),
    isDark = colorScheme === "dark";

  return { isDark, theme: isDark ? NAV_THEME.dark : NAV_THEME.light };
}

export function FieldLabel({
  children,
  required = false,
  theme,
}: {
  readonly children: ReactNode;
  readonly required?: boolean;
  readonly theme: CreationTheme;
}) {
  return (
    <Text style={[styles.fieldLabel, { color: theme.mutedText }]}>
      {children}
      {required ? <Text style={{ color: theme.destructive }}> *</Text> : null}
    </Text>
  );
}

export function CreationTextField({
  accessibilityLabel,
  autoCorrect = false,
  autoCapitalize = "sentences",
  editable = true,
  hint,
  keyboardType = "default",
  label,
  maxLength,
  multiline = false,
  onChangeText,
  placeholder,
  required = false,
  theme,
  value,
}: {
  readonly accessibilityLabel?: string;
  readonly autoCapitalize?: "none" | "sentences" | "words";
  readonly autoCorrect?: boolean;
  readonly editable?: boolean;
  readonly hint?: string;
  readonly keyboardType?:
    | "decimal-pad"
    | "default"
    | "email-address"
    | "number-pad"
    | "numeric"
    | "url";
  readonly label: string;
  readonly maxLength?: number;
  readonly multiline?: boolean;
  readonly onChangeText: (value: string) => void;
  readonly placeholder?: string;
  readonly required?: boolean;
  readonly theme: CreationTheme;
  readonly value: string;
}) {
  return (
    <View style={styles.fieldBlock}>
      <FieldLabel required={required} theme={theme}>
        {label}
      </FieldLabel>
      <TextInput
        accessibilityLabel={accessibilityLabel ?? label}
        autoCapitalize={autoCapitalize}
        autoCorrect={autoCorrect}
        editable={editable}
        keyboardType={keyboardType}
        maxLength={maxLength}
        multiline={multiline}
        onChangeText={onChangeText}
        placeholder={placeholder}
        placeholderTextColor={theme.mutedText}
        selectionColor={theme.primary}
        style={[
          styles.input,
          multiline ? styles.multilineInput : null,
          {
            backgroundColor: theme.muted,
            borderColor: theme.border,
            color: theme.text,
            opacity: editable ? 1 : 0.6,
          },
        ]}
        textAlignVertical={multiline ? "top" : "center"}
        value={value}
      />
      {hint ? (
        <Text style={[styles.hint, { color: theme.mutedText }]}>{hint}</Text>
      ) : null}
    </View>
  );
}

export function RadioCard({
  description,
  disabled = false,
  label,
  onPress,
  selected,
  theme,
}: {
  readonly description?: string;
  readonly disabled?: boolean;
  readonly label: string;
  readonly onPress: () => void;
  readonly selected: boolean;
  readonly theme: CreationTheme;
}) {
  return (
    <Pressable
      accessibilityLabel={label}
      accessibilityRole="radio"
      accessibilityState={{ checked: selected, disabled }}
      disabled={disabled}
      onPress={() => {
        onPress();
        void Haptics.selectionAsync();
      }}
      style={({ pressed }) => [
        styles.radioCard,
        {
          backgroundColor: selected ? "rgba(184, 163, 255, 0.12)" : theme.muted,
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
      <View style={styles.radioText}>
        <Text style={[styles.radioLabel, { color: theme.text }]}>{label}</Text>
        {description ? (
          <Text style={[styles.radioDescription, { color: theme.mutedText }]}>
            {description}
          </Text>
        ) : null}
      </View>
    </Pressable>
  );
}

export function CheckRow({
  checked,
  label,
  onToggle,
  theme,
}: {
  readonly checked: boolean;
  readonly label: string;
  readonly onToggle: () => void;
  readonly theme: CreationTheme;
}) {
  return (
    <Pressable
      accessibilityRole="checkbox"
      accessibilityState={{ checked }}
      onPress={() => {
        onToggle();
        void Haptics.selectionAsync();
      }}
      style={({ pressed }) => [
        styles.checkRow,
        {
          backgroundColor: theme.muted,
          borderColor: checked ? theme.primary : theme.border,
          opacity: pressed ? 0.85 : 1,
        },
      ]}
    >
      <View
        style={[
          styles.checkbox,
          {
            backgroundColor: checked ? theme.primary : "transparent",
            borderColor: checked ? theme.primary : theme.mutedText,
          },
        ]}
      >
        {checked ? (
          <Ionicons
            color={theme.primaryForeground}
            name="checkmark"
            size={15}
          />
        ) : null}
      </View>
      <Text style={[styles.checkLabel, { color: theme.text }]}>{label}</Text>
    </Pressable>
  );
}

type ButtonVariant = "danger" | "ghost" | "primary" | "secondary";

const buttonPalette = (
  variant: ButtonVariant,
  theme: CreationTheme
): { background: string; border: string; foreground: string } => {
  if (variant === "primary") {
    return {
      background: theme.primary,
      border: theme.primary,
      foreground: theme.primaryForeground,
    };
  }
  if (variant === "danger") {
    return {
      background: "rgba(224, 93, 77, 0.12)",
      border: "rgba(224, 93, 77, 0.42)",
      foreground: theme.destructive,
    };
  }
  if (variant === "ghost") {
    return {
      background: "transparent",
      border: "transparent",
      foreground: theme.mutedText,
    };
  }
  return {
    background: theme.card,
    border: theme.border,
    foreground: theme.text,
  };
};

export function CreationButton({
  disabled = false,
  icon,
  label,
  loading = false,
  onPress,
  theme,
  variant = "primary",
  fullWidth = true,
}: {
  readonly disabled?: boolean;
  readonly fullWidth?: boolean;
  readonly icon?: keyof typeof Ionicons.glyphMap;
  readonly label: string;
  readonly loading?: boolean;
  readonly onPress: () => void;
  readonly theme: CreationTheme;
  readonly variant?: ButtonVariant;
}) {
  const palette = buttonPalette(variant, theme),
    isDisabled = disabled || loading;

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ busy: loading, disabled: isDisabled }}
      disabled={isDisabled}
      onPress={() => {
        void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
        onPress();
      }}
      style={({ pressed }) => [
        styles.button,
        fullWidth ? styles.buttonFull : null,
        {
          backgroundColor: palette.background,
          borderColor: palette.border,
          opacity: isDisabled ? 0.55 : pressed ? 0.85 : 1,
        },
      ]}
    >
      {loading ? (
        <ActivityIndicator color={palette.foreground} size="small" />
      ) : icon ? (
        <Ionicons color={palette.foreground} name={icon} size={16} />
      ) : null}
      <Text style={[styles.buttonText, { color: palette.foreground }]}>
        {label}
      </Text>
    </Pressable>
  );
}

export function ErrorBanner({
  message,
  theme,
}: {
  readonly message: null | string;
  readonly theme: CreationTheme;
}) {
  if (!message) {
    return null;
  }

  return (
    <View
      style={[
        styles.banner,
        {
          backgroundColor: "rgba(224, 93, 77, 0.1)",
          borderColor: "rgba(224, 93, 77, 0.42)",
        },
      ]}
    >
      <Ionicons
        color={theme.destructive}
        name="alert-circle-outline"
        size={18}
      />
      <Text style={[styles.bannerText, { color: theme.text }]}>{message}</Text>
    </View>
  );
}

export function InfoBanner({
  icon = "information-circle-outline",
  message,
  theme,
}: {
  readonly icon?: keyof typeof Ionicons.glyphMap;
  readonly message: string;
  readonly theme: CreationTheme;
}) {
  return (
    <View
      style={[
        styles.banner,
        {
          backgroundColor: "rgba(184, 163, 255, 0.08)",
          borderColor: "rgba(184, 163, 255, 0.24)",
        },
      ]}
    >
      <Ionicons color={theme.primary} name={icon} size={18} />
      <Text style={[styles.bannerText, { color: theme.mutedText }]}>
        {message}
      </Text>
    </View>
  );
}

export function formatPickerDate(value: Date): string {
  return value.toLocaleString(undefined, {
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
    month: "short",
    year: "numeric",
  });
}

const mergeDatePart = (datePart: Date, timePart: Date): Date => {
  const merged = new Date(datePart);
  merged.setHours(
    timePart.getHours(),
    timePart.getMinutes(),
    timePart.getSeconds(),
    0
  );
  return merged;
};

export function DateField({
  label,
  minimumDate,
  mode = "datetime",
  onChange,
  theme,
  value,
}: {
  readonly label: string;
  readonly minimumDate?: Date;
  readonly mode?: "date" | "datetime" | "time";
  readonly onChange: (value: Date) => void;
  readonly theme: CreationTheme;
  readonly value: Date;
}) {
  const { isDark } = useCreationTheme(),
    insets = useSafeAreaInsets(),
    [iosOpen, setIosOpen] = useState(false),
    [iosDraft, setIosDraft] = useState(value),
    [androidStep, setAndroidStep] = useState<"date" | "time" | null>(null),
    [androidDraft, setAndroidDraft] = useState(value);

  const openPicker = () => {
    if (Platform.OS === "ios") {
      setIosDraft(value);
      setIosOpen(true);
    } else {
      setAndroidDraft(value);
      setAndroidStep(mode === "time" ? "time" : "date");
    }
    void Haptics.selectionAsync();
  };

  const handleAndroidChange = (nextValue: Date) => {
    if (mode !== "datetime") {
      setAndroidStep(null);
      onChange(nextValue);
      return;
    }
    if (androidStep === "date") {
      setAndroidDraft(mergeDatePart(nextValue, androidDraft));
      setAndroidStep("time");
      return;
    }
    setAndroidStep(null);
    onChange(mergeDatePart(androidDraft, nextValue));
  };

  return (
    <View style={styles.fieldBlock}>
      <FieldLabel theme={theme}>{label}</FieldLabel>
      <Pressable
        accessibilityLabel={`${label}: ${formatPickerDate(value)}`}
        accessibilityRole="button"
        onPress={openPicker}
        style={({ pressed }) => [
          styles.dateCard,
          {
            backgroundColor: theme.muted,
            borderColor: theme.border,
            opacity: pressed ? 0.85 : 1,
          },
        ]}
      >
        <Ionicons color={theme.mutedText} name="calendar-outline" size={18} />
        <Text
          numberOfLines={1}
          style={[styles.dateValue, { color: theme.text }]}
        >
          {formatPickerDate(value)}
        </Text>
        <Ionicons color={theme.mutedText} name="chevron-down" size={18} />
      </Pressable>

      {Platform.OS === "android" && androidStep ? (
        <DateTimePicker
          minimumDate={androidStep === "date" ? minimumDate : undefined}
          mode={androidStep}
          onDismiss={() => setAndroidStep(null)}
          onValueChange={(_event, nextValue) => {
            handleAndroidChange(nextValue);
          }}
          value={androidDraft}
        />
      ) : null}

      {Platform.OS === "ios" ? (
        <Modal
          animationType="fade"
          onRequestClose={() => setIosOpen(false)}
          statusBarTranslucent
          transparent
          visible={iosOpen}
        >
          <View style={styles.modalRoot}>
            <Pressable
              accessible={false}
              onPress={() => setIosOpen(false)}
              style={styles.modalBackdrop}
            />
            <View
              style={[
                styles.pickerSheet,
                {
                  backgroundColor: theme.card,
                  borderColor: theme.border,
                  paddingBottom: Math.max(16, insets.bottom + 8),
                },
              ]}
            >
              <View
                style={[
                  styles.pickerHeader,
                  { borderBottomColor: theme.border },
                ]}
              >
                <Pressable
                  accessibilityLabel="Cancel date selection"
                  accessibilityRole="button"
                  hitSlop={10}
                  onPress={() => setIosOpen(false)}
                  style={styles.pickerHeaderButton}
                >
                  <Text
                    style={[
                      styles.pickerHeaderText,
                      { color: theme.mutedText },
                    ]}
                  >
                    Cancel
                  </Text>
                </Pressable>
                <Text
                  numberOfLines={1}
                  style={[styles.pickerTitle, { color: theme.text }]}
                >
                  {label}
                </Text>
                <Pressable
                  accessibilityLabel="Save date selection"
                  accessibilityRole="button"
                  hitSlop={10}
                  onPress={() => {
                    setIosOpen(false);
                    onChange(iosDraft);
                  }}
                  style={styles.pickerHeaderButton}
                >
                  <Text
                    style={[styles.pickerHeaderText, { color: theme.primary }]}
                  >
                    Done
                  </Text>
                </Pressable>
              </View>
              <DateTimePicker
                accentColor={theme.primary}
                display="spinner"
                minimumDate={minimumDate}
                mode={mode}
                onValueChange={(_event, nextValue) => {
                  setIosDraft(nextValue);
                }}
                style={styles.pickerWheel}
                themeVariant={isDark ? "dark" : "light"}
                value={iosDraft}
              />
            </View>
          </View>
        </Modal>
      ) : null}
    </View>
  );
}

export function LoadingRow({
  label,
  theme,
}: {
  readonly label: string;
  readonly theme: CreationTheme;
}) {
  return (
    <View style={styles.loadingRow}>
      <ActivityIndicator color={theme.primary} size="small" />
      <Text style={[styles.hint, { color: theme.mutedText }]}>{label}</Text>
    </View>
  );
}

export function EmptyNote({
  message,
  theme,
}: {
  readonly message: string;
  readonly theme: CreationTheme;
}) {
  return (
    <Text style={[styles.emptyNote, { color: theme.mutedText }]}>
      {message}
    </Text>
  );
}

export function CreationPageHeader({
  stepLabel,
  subtitle,
  theme,
  title,
}: {
  readonly stepLabel?: string;
  readonly subtitle?: string;
  readonly theme: CreationTheme;
  readonly title: string;
}) {
  return (
    <>
      <View style={styles.headerRow}>
        <Pressable
          accessibilityLabel="Go back"
          accessibilityRole="button"
          hitSlop={{ bottom: 8, left: 8, right: 8, top: 8 }}
          onPress={() => {
            void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
            router.back();
          }}
          style={({ pressed }) => [
            styles.backButton,
            {
              backgroundColor: pressed ? theme.secondary : theme.card,
              borderColor: theme.border,
            },
          ]}
        >
          <Ionicons color={theme.text} name="chevron-back" size={20} />
        </Pressable>
        {stepLabel ? (
          <View
            style={[
              styles.stepPill,
              { backgroundColor: theme.card, borderColor: theme.border },
            ]}
          >
            <Text style={[styles.stepPillText, { color: theme.mutedText }]}>
              {stepLabel}
            </Text>
          </View>
        ) : null}
      </View>
      <View style={styles.titleBlock}>
        <Text style={[styles.pageTitle, { color: theme.text }]}>{title}</Text>
        {subtitle ? (
          <Text style={[styles.pageSubtitle, { color: theme.mutedText }]}>
            {subtitle}
          </Text>
        ) : null}
      </View>
    </>
  );
}

export function StepFooter({
  backLabel = "Back",
  nextDisabled = false,
  nextLabel,
  nextLoading = false,
  onBack,
  onNext,
  theme,
}: {
  readonly backLabel?: string;
  readonly nextDisabled?: boolean;
  readonly nextLabel: string;
  readonly nextLoading?: boolean;
  readonly onBack?: () => void;
  readonly onNext: () => void;
  readonly theme: CreationTheme;
}) {
  return (
    <View style={styles.footerRow}>
      {onBack ? (
        <View style={styles.footerBack}>
          <CreationButton
            fullWidth
            label={backLabel}
            onPress={onBack}
            theme={theme}
            variant="secondary"
          />
        </View>
      ) : null}
      <View style={styles.footerNext}>
        <CreationButton
          disabled={nextDisabled}
          fullWidth
          label={nextLabel}
          loading={nextLoading}
          onPress={onNext}
          theme={theme}
        />
      </View>
    </View>
  );
}

export function SummaryRow({
  label,
  theme,
  value,
}: {
  readonly label: string;
  readonly theme: CreationTheme;
  readonly value: string;
}) {
  return (
    <View style={styles.summaryRow}>
      <Text style={[styles.summaryLabel, { color: theme.mutedText }]}>
        {label}
      </Text>
      <Text style={[styles.summaryValue, { color: theme.text }]}>{value}</Text>
    </View>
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
  banner: {
    alignItems: "flex-start",
    borderRadius: 14,
    borderWidth: 1,
    flexDirection: "row",
    gap: 10,
    paddingHorizontal: 14,
    paddingVertical: 12,
  },
  bannerText: {
    flex: 1,
    fontSize: 13,
    fontWeight: "600",
    lineHeight: 18,
  },
  button: {
    alignItems: "center",
    borderRadius: 14,
    borderWidth: 1,
    flexDirection: "row",
    gap: 8,
    justifyContent: "center",
    minHeight: 48,
    paddingHorizontal: 16,
    paddingVertical: 12,
  },
  buttonFull: { alignSelf: "stretch" },
  buttonText: { fontSize: 15, fontWeight: "800", letterSpacing: -0.1 },
  checkLabel: {
    flex: 1,
    fontSize: 14,
    fontWeight: "600",
    lineHeight: 20,
  },
  checkRow: {
    alignItems: "flex-start",
    borderRadius: 14,
    borderWidth: 1,
    flexDirection: "row",
    gap: 12,
    paddingHorizontal: 14,
    paddingVertical: 13,
  },
  checkbox: {
    alignItems: "center",
    borderRadius: 6,
    borderWidth: 1.5,
    height: 22,
    justifyContent: "center",
    marginTop: 1,
    width: 22,
  },
  dateCard: {
    alignItems: "center",
    borderRadius: 14,
    borderWidth: 1,
    flexDirection: "row",
    gap: 10,
    minHeight: 48,
    paddingHorizontal: 14,
    paddingVertical: 12,
  },
  dateValue: { flex: 1, fontSize: 15, fontWeight: "600" },
  emptyNote: {
    fontSize: 13,
    fontWeight: "500",
    lineHeight: 19,
    textAlign: "center",
  },
  fieldBlock: { gap: 8 },
  fieldLabel: {
    fontSize: 12,
    fontWeight: "700",
    letterSpacing: 0.3,
  },
  footerBack: { flex: 0, minWidth: 96 },
  footerNext: { flex: 1 },
  footerRow: { flexDirection: "row", gap: 10 },
  headerRow: {
    alignItems: "center",
    flexDirection: "row",
    justifyContent: "space-between",
  },
  hint: { fontSize: 12, fontWeight: "500", lineHeight: 17 },
  input: {
    borderRadius: 14,
    borderWidth: 1,
    fontSize: 15,
    fontWeight: "600",
    minHeight: 48,
    paddingHorizontal: 14,
    paddingVertical: 12,
  },
  loadingRow: {
    alignItems: "center",
    flexDirection: "row",
    gap: 10,
    paddingVertical: 8,
  },
  modalBackdrop: {
    backgroundColor: "rgba(0, 0, 0, 0.55)",
    bottom: 0,
    left: 0,
    position: "absolute",
    right: 0,
    top: 0,
  },
  modalRoot: { flex: 1, justifyContent: "flex-end" },
  multilineInput: { minHeight: 96, paddingTop: 12 },
  pageSubtitle: {
    fontSize: 13,
    fontWeight: "500",
    lineHeight: 19,
  },
  pageTitle: {
    fontSize: 26,
    fontWeight: "800",
    letterSpacing: -0.6,
  },
  pickerHeader: {
    alignItems: "center",
    borderBottomWidth: StyleSheet.hairlineWidth,
    flexDirection: "row",
    justifyContent: "space-between",
    paddingBottom: 12,
    paddingHorizontal: 16,
    paddingTop: 14,
  },
  pickerHeaderButton: { minWidth: 56, paddingVertical: 4 },
  pickerHeaderText: { fontSize: 15, fontWeight: "700" },
  pickerSheet: {
    borderTopLeftRadius: 26,
    borderTopRightRadius: 26,
    borderWidth: 1,
    paddingTop: 2,
  },
  pickerTitle: {
    flex: 1,
    fontSize: 16,
    fontWeight: "800",
    letterSpacing: -0.2,
    textAlign: "center",
  },
  pickerWheel: { alignSelf: "stretch" },
  radioCard: {
    alignItems: "flex-start",
    borderRadius: 16,
    borderWidth: 1,
    flexDirection: "row",
    gap: 12,
    paddingHorizontal: 14,
    paddingVertical: 14,
  },
  radioDescription: {
    fontSize: 12.5,
    fontWeight: "500",
    lineHeight: 18,
    marginTop: 3,
  },
  radioInner: { borderRadius: 5, height: 10, width: 10 },
  radioLabel: { fontSize: 15, fontWeight: "700" },
  radioOuter: {
    alignItems: "center",
    borderRadius: 10,
    borderWidth: 1.5,
    height: 20,
    justifyContent: "center",
    marginTop: 1,
    width: 20,
  },
  radioText: { flex: 1, gap: 1 },
  stepPill: {
    borderRadius: 999,
    borderWidth: 1,
    paddingHorizontal: 12,
    paddingVertical: 7,
  },
  stepPillText: { fontSize: 11.5, fontWeight: "700" },
  summaryLabel: {
    fontSize: 11,
    fontWeight: "700",
    letterSpacing: 0.8,
    textTransform: "uppercase",
  },
  summaryRow: {
    alignItems: "center",
    flexDirection: "row",
    gap: 12,
    justifyContent: "space-between",
  },
  summaryValue: {
    flex: 1,
    fontSize: 14,
    fontWeight: "700",
    textAlign: "right",
  },
  titleBlock: { gap: 6 },
});
