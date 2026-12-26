/* oxlint-disable one-var, sort-vars */
/* eslint-disable one-var, sort-vars */
import { Ionicons } from "@expo/vector-icons";
import * as Haptics from "expo-haptics";
import { useEffect, useRef, useState } from "react";
import {
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { NAV_THEME } from "@/lib/constants";
import { useColorScheme } from "@/lib/use-color-scheme";

const SELECTED_BACKGROUND = "rgba(184, 163, 255, 0.16)";

const resolveTriggerOpacity = (disabled: boolean, pressed: boolean) => {
  if (disabled) {
    return 0.55;
  }

  return pressed ? 0.85 : 1;
};

const resolveOptionBackground = (
  selected: boolean,
  pressed: boolean,
  secondaryColor: string
) => {
  if (selected) {
    return SELECTED_BACKGROUND;
  }

  return pressed ? secondaryColor : "transparent";
};

export interface SelectFieldProps {
  /** Accessible name for the trigger and list, such as "Genre". */
  readonly accessibilityLabel: string;
  /** Uses the tighter input metrics of the New Project track cards. */
  readonly compact?: boolean;
  readonly disabled?: boolean;
  readonly onChange: (value: string) => void;
  readonly options: readonly string[];
  readonly placeholder?: string;
  readonly sheetTitle?: string;
  readonly value: string;
}

/**
 * Mobile dropdown: a single trigger showing the current value that opens a
 * scrollable list of options. Used everywhere a genre is chosen so the value
 * is always picked from the loaded list instead of typed by hand.
 */
export function SelectField({
  accessibilityLabel,
  compact = false,
  disabled = false,
  onChange,
  options,
  placeholder = "Select an option",
  sheetTitle,
  value,
}: SelectFieldProps) {
  const { colorScheme } = useColorScheme(),
    isDark = colorScheme === "dark",
    theme = isDark ? NAV_THEME.dark : NAV_THEME.light,
    insets = useSafeAreaInsets(),
    [open, setOpen] = useState(false),
    scrollRef = useRef<ScrollView>(null),
    optionYRef = useRef<Record<string, number>>({});

  useEffect(() => {
    if (!open) {
      return;
    }

    const targetY = optionYRef.current[value];

    if (targetY === undefined) {
      return;
    }

    const timer = setTimeout(() => {
      scrollRef.current?.scrollTo({
        animated: false,
        y: Math.max(0, targetY - 12),
      });
    }, 120);

    return () => clearTimeout(timer);
  }, [open, value]);

  const close = () => {
    setOpen(false);
  };

  return (
    <>
      <Pressable
        accessibilityHint="Opens the list so you can pick another option."
        accessibilityLabel={`${accessibilityLabel}: ${value || placeholder}`}
        accessibilityRole="button"
        accessibilityState={{ disabled, expanded: open }}
        disabled={disabled}
        onPress={() => {
          setOpen(true);
          void Haptics.selectionAsync();
        }}
        style={({ pressed }) => [
          compact ? styles.triggerCompact : styles.trigger,
          {
            backgroundColor: theme.muted,
            borderColor: theme.border,
            opacity: resolveTriggerOpacity(disabled, pressed),
          },
        ]}
      >
        <Text
          numberOfLines={1}
          style={[
            compact ? styles.triggerTextCompact : styles.triggerText,
            { color: value ? theme.text : theme.mutedText },
          ]}
        >
          {value || placeholder}
        </Text>
        <Ionicons color={theme.mutedText} name="chevron-down" size={18} />
      </Pressable>

      <Modal
        animationType="fade"
        onRequestClose={close}
        statusBarTranslucent
        transparent
        visible={open}
      >
        <View style={styles.modalRoot}>
          <Pressable
            accessible={false}
            onPress={close}
            style={styles.backdrop}
          />
          <View
            style={[
              styles.sheet,
              {
                backgroundColor: theme.card,
                borderColor: theme.border,
                paddingBottom: Math.max(18, insets.bottom + 12),
              },
            ]}
          >
            <View
              style={[styles.sheetHeader, { borderBottomColor: theme.border }]}
            >
              <Text style={[styles.sheetTitle, { color: theme.text }]}>
                {sheetTitle ?? `Choose ${accessibilityLabel.toLowerCase()}`}
              </Text>
              <Pressable
                accessibilityLabel="Close list"
                accessibilityRole="button"
                hitSlop={10}
                onPress={close}
                style={({ pressed }) => [
                  styles.closeButton,
                  {
                    backgroundColor: pressed ? theme.secondary : theme.muted,
                    borderColor: theme.border,
                  },
                ]}
              >
                <Ionicons color={theme.mutedText} name="close" size={16} />
              </Pressable>
            </View>

            <ScrollView
              contentContainerStyle={styles.optionList}
              ref={scrollRef}
              showsVerticalScrollIndicator={false}
            >
              {options.map((option) => {
                const selected = option === value;

                return (
                  <Pressable
                    accessibilityLabel={option}
                    accessibilityRole="button"
                    accessibilityState={{ selected }}
                    key={option}
                    onLayout={(event) => {
                      optionYRef.current[option] = event.nativeEvent.layout.y;
                    }}
                    onPress={() => {
                      onChange(option);
                      setOpen(false);
                      void Haptics.selectionAsync();
                    }}
                    style={({ pressed }) => [
                      styles.option,
                      {
                        backgroundColor: resolveOptionBackground(
                          selected,
                          pressed,
                          theme.secondary
                        ),
                        borderColor: selected ? theme.primary : theme.border,
                      },
                    ]}
                  >
                    <Text
                      style={[
                        styles.optionText,
                        { color: selected ? theme.primary : theme.text },
                      ]}
                    >
                      {option}
                    </Text>
                    {selected ? (
                      <Ionicons
                        color={theme.primary}
                        name="checkmark"
                        size={18}
                      />
                    ) : null}
                  </Pressable>
                );
              })}
            </ScrollView>
          </View>
        </View>
      </Modal>
    </>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    backgroundColor: "rgba(0, 0, 0, 0.55)",
    bottom: 0,
    left: 0,
    position: "absolute",
    right: 0,
    top: 0,
  },
  closeButton: {
    alignItems: "center",
    borderRadius: 16,
    borderWidth: 1,
    height: 32,
    justifyContent: "center",
    width: 32,
  },
  modalRoot: { flex: 1, justifyContent: "flex-end" },
  option: {
    alignItems: "center",
    borderRadius: 14,
    borderWidth: 1,
    flexDirection: "row",
    justifyContent: "space-between",
    minHeight: 48,
    paddingHorizontal: 14,
    paddingVertical: 13,
  },
  optionList: {
    gap: 6,
    paddingBottom: 8,
    paddingHorizontal: 16,
    paddingTop: 12,
  },
  optionText: { fontSize: 15, fontWeight: "700" },
  sheet: {
    borderBottomWidth: 0,
    borderTopLeftRadius: 26,
    borderTopRightRadius: 26,
    borderWidth: 1,
    maxHeight: "68%",
    paddingTop: 4,
  },
  sheetHeader: {
    alignItems: "center",
    borderBottomWidth: StyleSheet.hairlineWidth,
    flexDirection: "row",
    justifyContent: "space-between",
    paddingBottom: 14,
    paddingHorizontal: 20,
    paddingTop: 16,
  },
  sheetTitle: {
    flex: 1,
    fontSize: 18,
    fontWeight: "800",
    letterSpacing: -0.3,
  },
  trigger: {
    alignItems: "center",
    borderRadius: 14,
    borderWidth: 1,
    flexDirection: "row",
    gap: 10,
    justifyContent: "space-between",
    paddingHorizontal: 14,
    paddingVertical: 14,
  },
  triggerCompact: {
    alignItems: "center",
    borderRadius: 11,
    borderWidth: 1,
    flexDirection: "row",
    gap: 8,
    justifyContent: "space-between",
    paddingHorizontal: 11,
    paddingVertical: 10,
  },
  triggerText: { flex: 1, fontSize: 15, fontWeight: "600" },
  triggerTextCompact: { flex: 1, fontSize: 13.5, fontWeight: "600" },
});
