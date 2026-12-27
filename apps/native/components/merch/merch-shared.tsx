/* oxlint-disable one-var, sort-vars, react/purity, no-nested-ternary, no-void */
/* eslint-disable one-var, sort-vars, react/purity, no-nested-ternary, no-void */
import { Ionicons } from "@expo/vector-icons";
import * as Haptics from "expo-haptics";
import { Image } from "expo-image";
import { useState } from "react";
import type { ComponentProps } from "react";
import { Pressable, StyleSheet, Text, TextInput, View } from "react-native";

import type { CreationTheme } from "@/components/creation/creation-controls";
import { NativeApiError } from "@/lib/soundkit-api";

export type IoniconName = ComponentProps<typeof Ionicons>["name"];

export const normaliseMerchMessage = (message: string): string => {
  if (
    /printful/iu.test(message) ||
    (/artwork/iu.test(message) && /verif|process/iu.test(message))
  ) {
    return "Your artwork is still being prepared. Wait for the mockups to finish, then try again.";
  }
  if (/wait until every selected variant/iu.test(message)) {
    return "Wait until every selected variant has a finished mockup before publishing.";
  }
  return message;
};

export const resolveMerchError = (error: unknown): string => {
  if (error instanceof NativeApiError) {
    if (error.status === 401) {
      return "Sign in again to manage your merch.";
    }
    if (error.status === 403) {
      return "A seller account is needed to manage merch.";
    }
    if (error.status === 404) {
      return "That design is no longer available. Refresh and try again.";
    }
    if (error.status === 400 || error.status === 409) {
      return (
        normaliseMerchMessage(error.message.trim()) ||
        "Check the design details and try again."
      );
    }
    if (error.status === 503) {
      return "Merch tools aren't available on the server yet. Try again later.";
    }
  }
  if (error instanceof Error && error.message.trim()) {
    return normaliseMerchMessage(error.message.trim());
  }
  return "We couldn't finish that request. Please try again.";
};

export const statusColor = (status: string): string => {
  if (status === "published") {
    return "#34D399";
  }
  if (status === "ready") {
    return "#F5B942";
  }
  return "#9A9A9A";
};

/**
 * Renders a catalog blank or mockup photo with a real fallback when the remote
 * image is missing or fails to load, so cards never become empty squares.
 */
export function MerchProductImage({
  accessibilityLabel,
  contentFit = "contain",
  iconSize = 30,
  label,
  theme,
  uri,
}: {
  readonly accessibilityLabel: string;
  readonly contentFit?: "contain" | "cover";
  readonly iconSize?: number;
  readonly label?: string;
  readonly theme: CreationTheme;
  readonly uri: null | string;
}) {
  const [failedUri, setFailedUri] = useState<null | string>(null),
    failed = !uri || failedUri === uri;

  if (failed) {
    return (
      <View
        accessible
        accessibilityLabel={accessibilityLabel}
        style={styles.imageFallback}
      >
        <Ionicons
          color={theme.mutedText}
          name="shirt-outline"
          size={iconSize}
        />
        {label ? (
          <Text
            numberOfLines={2}
            style={[styles.imageFallbackText, { color: theme.mutedText }]}
          >
            {label}
          </Text>
        ) : null}
      </View>
    );
  }

  return (
    <Image
      accessibilityLabel={accessibilityLabel}
      accessible
      cachePolicy="memory-disk"
      contentFit={contentFit}
      onError={() => setFailedUri(uri)}
      source={{ uri }}
      style={styles.productImage}
      transition={150}
    />
  );
}

export function MerchSheetHeader({
  closeLabel = "Close",
  onClose,
  subtitle,
  theme,
  title,
}: {
  readonly closeLabel?: string;
  readonly onClose: () => void;
  readonly subtitle: string;
  readonly theme: CreationTheme;
  readonly title: string;
}) {
  return (
    <View style={styles.sheetHeader}>
      <Pressable
        accessibilityLabel={closeLabel}
        accessibilityRole="button"
        hitSlop={8}
        onPress={() => {
          void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
          onClose();
        }}
        style={({ pressed }) => [
          styles.headerButton,
          {
            backgroundColor: pressed ? theme.secondary : theme.card,
            borderColor: theme.border,
          },
        ]}
      >
        <Ionicons color={theme.text} name="close" size={20} />
      </Pressable>
      <View style={styles.sheetHeaderText}>
        <Text style={[styles.sheetTitle, { color: theme.text }]}>{title}</Text>
        <Text style={[styles.sheetSubtitle, { color: theme.mutedText }]}>
          {subtitle}
        </Text>
      </View>
    </View>
  );
}

export function MerchSearchField({
  accessibilityLabel = "Search products",
  editable = true,
  onChangeText,
  placeholder = "Search products",
  theme,
  value,
}: {
  readonly accessibilityLabel?: string;
  readonly editable?: boolean;
  readonly onChangeText: (value: string) => void;
  readonly placeholder?: string;
  readonly theme: CreationTheme;
  readonly value: string;
}) {
  return (
    <View
      style={[
        styles.searchField,
        { backgroundColor: theme.muted, borderColor: theme.border },
      ]}
    >
      <Ionicons color={theme.mutedText} name="search-outline" size={18} />
      <TextInput
        accessibilityLabel={accessibilityLabel}
        autoCapitalize="none"
        autoCorrect={false}
        editable={editable}
        onChangeText={onChangeText}
        placeholder={placeholder}
        placeholderTextColor={theme.mutedText}
        style={[styles.searchInput, { color: theme.text }]}
        value={value}
      />
      {value ? (
        <Pressable
          accessibilityLabel="Clear search"
          accessibilityRole="button"
          hitSlop={8}
          onPress={() => {
            onChangeText("");
          }}
        >
          <Ionicons color={theme.mutedText} name="close-circle" size={18} />
        </Pressable>
      ) : null}
    </View>
  );
}

export function MerchChip({
  disabled = false,
  label,
  onPress,
  selected = false,
  theme,
}: {
  readonly disabled?: boolean;
  readonly label: string;
  readonly onPress: () => void;
  readonly selected?: boolean;
  readonly theme: CreationTheme;
}) {
  return (
    <Pressable
      accessibilityLabel={label}
      accessibilityRole="button"
      accessibilityState={{ disabled, selected }}
      disabled={disabled}
      onPress={() => {
        void Haptics.selectionAsync();
        onPress();
      }}
      style={({ pressed }) => [
        styles.chip,
        {
          backgroundColor: selected ? theme.primary : theme.muted,
          borderColor: selected ? theme.primary : theme.border,
          opacity: disabled ? 0.45 : pressed ? 0.85 : 1,
        },
      ]}
    >
      <Text
        style={[
          styles.chipText,
          { color: selected ? theme.primaryForeground : theme.text },
        ]}
      >
        {label}
      </Text>
    </Pressable>
  );
}

export function MerchStatusPill({
  color,
  label,
}: {
  readonly color: string;
  readonly label: string;
}) {
  return (
    <View style={[styles.statusPill, { borderColor: color }]}>
      <Text style={[styles.statusText, { color }]}>{label}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  chip: {
    borderRadius: 999,
    borderWidth: 1,
    paddingHorizontal: 12,
    paddingVertical: 7,
  },
  chipText: { fontSize: 12.5, fontWeight: "700" },
  headerButton: {
    alignItems: "center",
    borderRadius: 999,
    borderWidth: 1,
    height: 38,
    justifyContent: "center",
    width: 38,
  },
  imageFallback: {
    alignItems: "center",
    flex: 1,
    gap: 8,
    justifyContent: "center",
    paddingHorizontal: 16,
    width: "100%",
  },
  imageFallbackText: {
    fontSize: 11.5,
    fontWeight: "600",
    lineHeight: 15,
    textAlign: "center",
  },
  productImage: { height: "100%", width: "100%" },
  searchField: {
    alignItems: "center",
    borderRadius: 14,
    borderWidth: 1,
    flexDirection: "row",
    gap: 8,
    minHeight: 46,
    paddingHorizontal: 12,
  },
  searchInput: {
    flex: 1,
    fontSize: 14,
    fontWeight: "600",
    paddingVertical: 10,
  },
  sheetHeader: {
    alignItems: "flex-start",
    flexDirection: "row",
    gap: 12,
  },
  sheetHeaderText: { flex: 1, gap: 3 },
  sheetSubtitle: { fontSize: 13, fontWeight: "500", lineHeight: 18 },
  sheetTitle: { fontSize: 22, fontWeight: "800", letterSpacing: -0.4 },
  statusPill: {
    alignSelf: "flex-start",
    borderRadius: 999,
    borderWidth: 1,
    paddingHorizontal: 9,
    paddingVertical: 4,
  },
  statusText: { fontSize: 10.5, fontWeight: "800", letterSpacing: 0.4 },
});
