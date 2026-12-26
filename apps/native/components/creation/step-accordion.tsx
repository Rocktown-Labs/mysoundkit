/* oxlint-disable one-var, sort-vars */
/* eslint-disable one-var, sort-vars */
import { Ionicons } from "@expo/vector-icons";
import * as Haptics from "expo-haptics";
import type { ReactNode, RefObject } from "react";
import { useCallback, useEffect, useRef } from "react";
import type { ScrollView } from "react-native";
import {
  LayoutAnimation,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  UIManager,
  View,
} from "react-native";

import { NAV_THEME } from "@/lib/constants";
import { useColorScheme } from "@/lib/use-color-scheme";

if (
  Platform.OS === "android" &&
  typeof UIManager.setLayoutAnimationEnabledExperimental === "function"
) {
  UIManager.setLayoutAnimationEnabledExperimental(true);
}

export interface StepAccordionItem {
  /** Marks the step complete so its collapsed tile shows an emerald check. */
  readonly completed?: boolean;
  /** Concise default subtitle shown while the step is open or empty. */
  readonly emptySubtitle: string;
  readonly icon: keyof typeof Ionicons.glyphMap;
  readonly id: string;
  /** Smart one-line summary shown in the collapsed header when available. */
  readonly summary?: string | null;
  readonly title: string;
}

export interface StepAccordionProps {
  /** Step that owns the current validation error; its header is tinted. */
  readonly errorStepId?: null | string;
  readonly items: readonly StepAccordionItem[];
  /** Receives the next open step id, or `null` when the open step collapses. */
  readonly onValueChange: (id: null | string) => void;
  readonly renderContent: (id: string) => ReactNode;
  readonly scrollRef?: RefObject<ScrollView | null>;
  /** Currently expanded step id, or `null` when every step is collapsed. */
  readonly value: null | string;
}

interface StepVisuals {
  readonly collapsedSubtitle: string;
  readonly iconColor: string;
  readonly iconName: keyof typeof Ionicons.glyphMap;
  readonly iconSize: number;
  readonly subtitle: string;
  readonly tileBackground: string;
  readonly tileBorder: string;
  readonly subtitleColor: string;
}

interface AccordionTheme {
  readonly destructive: string;
  readonly muted: string;
  readonly mutedText: string;
  readonly primary: string;
}

const resolveStepVisuals = ({
  hasError,
  isOpen,
  item,
  theme,
}: {
  hasError: boolean;
  isOpen: boolean;
  item: StepAccordionItem;
  theme: AccordionTheme;
}): StepVisuals => {
  const isCompleted = Boolean(item.completed),
    summary = item.summary?.trim(),
    collapsedSubtitle = summary || item.emptySubtitle;

  if (isOpen) {
    return {
      collapsedSubtitle,
      iconColor: theme.primary,
      iconName: item.icon,
      iconSize: 18,
      subtitle: item.emptySubtitle,
      subtitleColor: theme.mutedText,
      tileBackground: "rgba(184, 163, 255, 0.16)",
      tileBorder: "rgba(184, 163, 255, 0.42)",
    };
  }

  if (hasError) {
    return {
      collapsedSubtitle,
      iconColor: theme.destructive,
      iconName: item.icon,
      iconSize: 18,
      subtitle: collapsedSubtitle,
      subtitleColor: theme.mutedText,
      tileBackground: "rgba(224, 93, 77, 0.14)",
      tileBorder: "transparent",
    };
  }

  if (isCompleted) {
    return {
      collapsedSubtitle,
      iconColor: "#34D399",
      iconName: "checkmark",
      iconSize: 20,
      subtitle: collapsedSubtitle,
      subtitleColor: "#34D399",
      tileBackground: "rgba(52, 211, 153, 0.14)",
      tileBorder: "transparent",
    };
  }

  return {
    collapsedSubtitle,
    iconColor: theme.mutedText,
    iconName: item.icon,
    iconSize: 18,
    subtitle: collapsedSubtitle,
    subtitleColor: theme.mutedText,
    tileBackground: theme.muted,
    tileBorder: "transparent",
  };
};

/**
 * Single-open collapsible step accordion shared by New Track and New Project.
 * Matches web's `<Accordion type="single" collapsible>`: tapping an open
 * header collapses it, tapping another header switches steps directly, and the
 * newly opened header scrolls into view.
 */
export function StepAccordion({
  errorStepId,
  items,
  onValueChange,
  renderContent,
  scrollRef,
  value,
}: StepAccordionProps) {
  const { colorScheme } = useColorScheme(),
    isDark = colorScheme === "dark",
    theme = isDark ? NAV_THEME.dark : NAV_THEME.light,
    headerYRef = useRef<Record<string, number>>({});

  const selectStep = useCallback(
    (nextStepId: null | string) => {
      LayoutAnimation.configureNext(LayoutAnimation.Presets.easeInEaseOut);
      void Haptics.selectionAsync();
      onValueChange(nextStepId);
    },
    [onValueChange]
  );

  useEffect(() => {
    if (!value || !scrollRef?.current) {
      return;
    }

    const targetY = headerYRef.current[value];

    if (targetY === undefined) {
      return;
    }

    const timer = setTimeout(() => {
      scrollRef.current?.scrollTo({
        animated: true,
        y: Math.max(0, targetY - 10),
      });
    }, 60);

    return () => clearTimeout(timer);
  }, [scrollRef, value]);

  return (
    <View style={styles.list}>
      {items.map((item) => {
        const isOpen = value === item.id,
          hasError = errorStepId === item.id,
          visuals = resolveStepVisuals({ hasError, isOpen, item, theme });

        let cardBorderColor: string = theme.border;

        if (isOpen) {
          cardBorderColor = "rgba(184, 163, 255, 0.36)";
        } else if (hasError) {
          cardBorderColor = "rgba(224, 93, 77, 0.45)";
        }

        return (
          <View
            key={item.id}
            onLayout={(event) => {
              headerYRef.current[item.id] = event.nativeEvent.layout.y;
            }}
            style={[
              styles.card,
              { backgroundColor: theme.card, borderColor: cardBorderColor },
            ]}
          >
            <Pressable
              accessibilityLabel={item.title}
              accessibilityRole="button"
              accessibilityState={{ expanded: isOpen }}
              onPress={() => selectStep(isOpen ? null : item.id)}
              style={({ pressed }) => [
                styles.header,
                { opacity: pressed ? 0.82 : 1 },
              ]}
            >
              <View
                style={[
                  styles.iconTile,
                  {
                    backgroundColor: isOpen
                      ? visuals.tileBackground
                      : theme.muted,
                    borderColor: visuals.tileBorder,
                  },
                ]}
              >
                <Ionicons
                  color={visuals.iconColor}
                  name={visuals.iconName}
                  size={visuals.iconSize}
                />
              </View>
              <View style={styles.headerText}>
                <Text
                  numberOfLines={1}
                  style={[styles.title, { color: theme.text }]}
                >
                  {item.title}
                </Text>
                <Text
                  numberOfLines={1}
                  style={[styles.subtitle, { color: visuals.subtitleColor }]}
                >
                  {visuals.subtitle}
                </Text>
              </View>
              <View
                style={[
                  styles.chevronWrap,
                  { transform: [{ rotate: isOpen ? "180deg" : "0deg" }] },
                ]}
              >
                <Ionicons
                  color={isOpen ? theme.primary : theme.mutedText}
                  name="chevron-down"
                  size={18}
                />
              </View>
            </Pressable>

            {isOpen ? (
              <View
                style={[
                  styles.body,
                  {
                    backgroundColor: isDark
                      ? "rgba(255, 255, 255, 0.015)"
                      : "transparent",
                    borderTopColor: theme.border,
                  },
                ]}
              >
                {renderContent(item.id)}
              </View>
            ) : null}
          </View>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  body: {
    borderTopWidth: StyleSheet.hairlineWidth,
    gap: 16,
    paddingBottom: 18,
    paddingHorizontal: 16,
    paddingTop: 16,
  },
  card: {
    borderRadius: 22,
    borderWidth: 1,
    overflow: "hidden",
  },
  chevronWrap: { alignItems: "center", justifyContent: "center" },
  header: {
    alignItems: "center",
    flexDirection: "row",
    gap: 12,
    paddingHorizontal: 14,
    paddingVertical: 14,
  },
  headerText: { flex: 1, gap: 2 },
  iconTile: {
    alignItems: "center",
    borderRadius: 12,
    borderWidth: 1,
    height: 38,
    justifyContent: "center",
    width: 38,
  },
  list: { gap: 12 },
  subtitle: { fontSize: 12, fontWeight: "500" },
  title: { fontSize: 16, fontWeight: "800", letterSpacing: -0.2 },
});
