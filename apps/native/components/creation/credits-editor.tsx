/* oxlint-disable one-var, sort-vars */
/* eslint-disable one-var, sort-vars */
import { Ionicons } from "@expo/vector-icons";
import * as Haptics from "expo-haptics";
import { useState } from "react";
import {
  ActivityIndicator,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";

import { authClient } from "@/lib/auth-client";
import { NAV_THEME } from "@/lib/constants";
import { usePeopleSearchQuery } from "@/lib/soundkit-api";
import { useColorScheme } from "@/lib/use-color-scheme";

export type CreditRole = "artist" | "producer" | "songwriter";

export interface CreditEntry {
  alsoCreditAsWriter?: boolean;
  displayName: string;
  inviteEmail?: string;
  role: CreditRole;
  splitBps?: number;
  userId?: string;
}

const ROLE_OPTIONS: readonly {
  readonly label: string;
  readonly shortLabel: string;
  readonly value: CreditRole;
}[] = [
  { label: "Artist", shortLabel: "Artist", value: "artist" },
  { label: "Writer", shortLabel: "Writer", value: "songwriter" },
  { label: "Producer", shortLabel: "Producer", value: "producer" },
];

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/u;

const roleShortLabel = (role: CreditRole) =>
  ROLE_OPTIONS.find((option) => option.value === role)?.shortLabel ?? "Credit";

const resolveAddOpacity = (enabled: boolean, pressed: boolean) => {
  if (!enabled) {
    return 0.45;
  }

  return pressed ? 0.82 : 1;
};

const formatSplitValue = (splitBps?: number | null) =>
  splitBps === undefined || splitBps === null
    ? ""
    : String(Math.round(splitBps / 100));

export interface CreditsEditorProps {
  readonly onChange: (credits: CreditEntry[]) => void;
  readonly showSplits?: boolean;
  readonly value: readonly CreditEntry[];
}

/**
 * Native credits and splits editor mirroring web `credits-editor.tsx`:
 * role pills, people search with external add, writer toggle for artists,
 * optional split percentages, and removable credit rows.
 */
export function CreditsEditor({
  onChange,
  showSplits = false,
  value,
}: CreditsEditorProps) {
  const { colorScheme } = useColorScheme(),
    isDark = colorScheme === "dark",
    theme = isDark ? NAV_THEME.dark : NAV_THEME.light,
    { data: session } = authClient.useSession(),
    [creditQuery, setCreditQuery] = useState(""),
    [creditRole, setCreditRole] = useState<CreditRole>("artist"),
    [alsoCreditAsWriter, setAlsoCreditAsWriter] = useState(true),
    [splitDrafts, setSplitDrafts] = useState<Record<number, string>>({}),
    trimmedQuery = creditQuery.trim(),
    peopleSearch = usePeopleSearchQuery(creditQuery),
    searchActive = trimmedQuery.length >= 2,
    selfAlreadyAdded = value.some(
      (credit) =>
        credit.role === "songwriter" &&
        (credit.userId ? credit.userId === session?.user?.id : false)
    );

  const addCredit = (entry: CreditEntry) => {
    const alreadyAdded = value.some(
      (credit) =>
        credit.role === entry.role &&
        ((entry.userId && credit.userId === entry.userId) ||
          credit.displayName.toLowerCase() === entry.displayName.toLowerCase())
    );

    if (alreadyAdded) {
      return;
    }

    onChange([...value, entry]);
    setCreditQuery("");
    void Haptics.selectionAsync();
  };

  const addSelfAsWriter = () => {
    const user = session?.user;

    if (!user) {
      return;
    }

    addCredit({
      displayName: user.name || user.email || "Me",
      ...(user.email ? { inviteEmail: user.email } : {}),
      role: "songwriter",
      userId: user.id,
    });
  };

  const addTypedCredit = () => {
    if (!trimmedQuery) {
      return;
    }

    const isEmail = EMAIL_PATTERN.test(trimmedQuery);

    addCredit({
      ...(creditRole === "artist" ? { alsoCreditAsWriter } : {}),
      displayName: trimmedQuery,
      ...(isEmail ? { inviteEmail: trimmedQuery } : {}),
      role: creditRole,
    });
  };

  const removeCredit = (index: number) => {
    onChange(value.filter((_, creditIndex) => creditIndex !== index));
    setSplitDrafts({});
    void Haptics.selectionAsync();
  };

  const updateSplit = (index: number, rawValue: string) => {
    const sanitized = rawValue.replaceAll(/[^\d.]/gu, ""),
      percent = Number(sanitized);

    setSplitDrafts((current) => ({ ...current, [index]: sanitized }));
    onChange(
      value.map((credit, creditIndex) => {
        if (creditIndex !== index) {
          return credit;
        }

        if (!sanitized || !Number.isFinite(percent) || percent < 0) {
          const { splitBps: _removed, ...rest } = credit;

          return rest;
        }

        return {
          ...credit,
          splitBps: Math.round(Math.min(100, percent) * 100),
        };
      })
    );
  };

  return (
    <View style={styles.wrap}>
      <View style={styles.quickRow}>
        <Pressable
          accessibilityRole="button"
          disabled={selfAlreadyAdded}
          onPress={addSelfAsWriter}
          style={({ pressed }) => [
            styles.quickChip,
            {
              backgroundColor: pressed ? theme.secondary : "transparent",
              borderColor: theme.border,
              opacity: selfAlreadyAdded ? 0.5 : 1,
            },
          ]}
        >
          <Ionicons color={theme.primary} name="person-add-outline" size={14} />
          <Text style={[styles.quickChipText, { color: theme.text }]}>
            {selfAlreadyAdded ? "Added as writer" : "Add me as writer"}
          </Text>
        </Pressable>
      </View>

      <View style={styles.roleRow}>
        {ROLE_OPTIONS.map((option) => {
          const selected = creditRole === option.value;

          return (
            <Pressable
              accessibilityRole="radio"
              accessibilityState={{ checked: selected }}
              key={option.value}
              onPress={() => {
                setCreditRole(option.value);
                void Haptics.selectionAsync();
              }}
              style={({ pressed }) => [
                styles.rolePill,
                {
                  backgroundColor: selected
                    ? "rgba(184, 163, 255, 0.16)"
                    : theme.muted,
                  borderColor: selected ? theme.primary : theme.border,
                  opacity: pressed ? 0.82 : 1,
                },
              ]}
            >
              <Text
                style={[
                  styles.rolePillText,
                  { color: selected ? theme.primary : theme.mutedText },
                ]}
              >
                {option.label}
              </Text>
            </Pressable>
          );
        })}
      </View>

      <View style={styles.searchRow}>
        <TextInput
          accessibilityLabel="Search artist or enter name"
          autoCapitalize="words"
          autoCorrect={false}
          onChangeText={setCreditQuery}
          onSubmitEditing={addTypedCredit}
          placeholder="Search artist or enter name"
          placeholderTextColor={theme.mutedText}
          returnKeyType="done"
          selectionColor={theme.primary}
          style={[
            styles.input,
            {
              backgroundColor: theme.muted,
              borderColor: theme.border,
              color: theme.text,
            },
          ]}
          value={creditQuery}
        />
        <Pressable
          accessibilityRole="button"
          disabled={!trimmedQuery}
          onPress={addTypedCredit}
          style={({ pressed }) => [
            styles.addButton,
            {
              backgroundColor: theme.primary,
              opacity: resolveAddOpacity(Boolean(trimmedQuery), pressed),
            },
          ]}
        >
          <Text
            style={[styles.addButtonText, { color: theme.primaryForeground }]}
          >
            Add
          </Text>
        </Pressable>
      </View>

      {creditRole === "artist" ? (
        <Pressable
          accessibilityRole="checkbox"
          accessibilityState={{ checked: alsoCreditAsWriter }}
          onPress={() => {
            setAlsoCreditAsWriter((current) => !current);
            void Haptics.selectionAsync();
          }}
          style={styles.writerToggleRow}
        >
          <View
            style={[
              styles.checkbox,
              {
                backgroundColor: alsoCreditAsWriter
                  ? theme.primary
                  : "transparent",
                borderColor: alsoCreditAsWriter ? theme.primary : theme.border,
              },
            ]}
          >
            {alsoCreditAsWriter ? (
              <Ionicons
                color={theme.primaryForeground}
                name="checkmark"
                size={13}
              />
            ) : null}
          </View>
          <Text style={[styles.writerToggleText, { color: theme.mutedText }]}>
            Also credit as writer
          </Text>
        </Pressable>
      ) : null}

      {searchActive ? (
        <View
          style={[
            styles.suggestions,
            { backgroundColor: theme.muted, borderColor: theme.border },
          ]}
        >
          {peopleSearch.isLoading ? (
            <View style={styles.suggestionState}>
              <ActivityIndicator color={theme.primary} size="small" />
              <Text style={[styles.suggestionHint, { color: theme.mutedText }]}>
                Searching...
              </Text>
            </View>
          ) : null}
          {peopleSearch.isLoading
            ? null
            : (peopleSearch.data ?? []).map((person) => {
                const name =
                  person.stageName ?? person.displayName ?? person.username;

                return (
                  <Pressable
                    accessibilityRole="button"
                    key={person.userId}
                    onPress={() =>
                      addCredit({
                        ...(creditRole === "artist"
                          ? { alsoCreditAsWriter }
                          : {}),
                        displayName: name,
                        ...(person.email ? { inviteEmail: person.email } : {}),
                        role: creditRole,
                        userId: person.userId,
                      })
                    }
                    style={({ pressed }) => [
                      styles.suggestionRow,
                      {
                        backgroundColor: pressed
                          ? theme.secondary
                          : "transparent",
                      },
                    ]}
                  >
                    <View style={styles.suggestionText}>
                      <Text
                        numberOfLines={1}
                        style={[styles.suggestionName, { color: theme.text }]}
                      >
                        {name}
                      </Text>
                      <Text
                        numberOfLines={1}
                        style={[
                          styles.suggestionUsername,
                          { color: theme.mutedText },
                        ]}
                      >
                        @{person.username}
                      </Text>
                    </View>
                    <View
                      style={[
                        styles.suggestionBadge,
                        { borderColor: theme.border },
                      ]}
                    >
                      <Text
                        style={[
                          styles.suggestionBadgeText,
                          { color: theme.primary },
                        ]}
                      >
                        {roleShortLabel(creditRole)}
                      </Text>
                    </View>
                  </Pressable>
                );
              })}
          {!peopleSearch.isLoading && (peopleSearch.data ?? []).length === 0 ? (
            <Text style={[styles.suggestionHint, { color: theme.mutedText }]}>
              No matching people. Add the name above to credit them anyway.
            </Text>
          ) : null}
        </View>
      ) : null}

      {value.length > 0 ? (
        <View style={styles.creditList}>
          {value.map((credit, index) => {
            const supportsSplit =
                showSplits &&
                (credit.role === "artist" || credit.role === "songwriter"),
              splitValue =
                splitDrafts[index] ?? formatSplitValue(credit.splitBps);

            return (
              <View
                key={`${credit.role}-${credit.userId ?? credit.displayName}`}
                style={[
                  styles.creditRow,
                  {
                    backgroundColor: theme.muted,
                    borderColor: theme.border,
                  },
                ]}
              >
                <View
                  style={[
                    styles.creditRoleBadge,
                    { backgroundColor: "rgba(184, 163, 255, 0.14)" },
                  ]}
                >
                  <Text
                    style={[styles.creditRoleText, { color: theme.primary }]}
                  >
                    {roleShortLabel(credit.role)}
                  </Text>
                </View>
                <View style={styles.creditMeta}>
                  <Text
                    numberOfLines={1}
                    style={[styles.creditName, { color: theme.text }]}
                  >
                    {credit.displayName}
                  </Text>
                  {credit.role === "artist" && credit.alsoCreditAsWriter ? (
                    <Text
                      style={[styles.creditSub, { color: theme.mutedText }]}
                    >
                      Also credited as writer
                    </Text>
                  ) : null}
                  {credit.inviteEmail && !credit.userId ? (
                    <Text
                      numberOfLines={1}
                      style={[styles.creditSub, { color: theme.mutedText }]}
                    >
                      {credit.inviteEmail}
                    </Text>
                  ) : null}
                </View>
                {supportsSplit ? (
                  <View style={styles.splitWrap}>
                    <TextInput
                      accessibilityLabel={`Split percentage for ${credit.displayName}`}
                      keyboardType="decimal-pad"
                      maxLength={5}
                      onBlur={() =>
                        setSplitDrafts((current) =>
                          Object.fromEntries(
                            Object.entries(current).filter(
                              ([key]) => Number(key) !== index
                            )
                          )
                        )
                      }
                      onChangeText={(nextValue) =>
                        updateSplit(index, nextValue)
                      }
                      placeholder="0"
                      placeholderTextColor={theme.mutedText}
                      selectionColor={theme.primary}
                      style={[
                        styles.splitInput,
                        {
                          backgroundColor: theme.card,
                          borderColor: theme.border,
                          color: theme.text,
                        },
                      ]}
                      value={splitValue}
                    />
                    <Text
                      style={[styles.splitSuffix, { color: theme.mutedText }]}
                    >
                      %
                    </Text>
                  </View>
                ) : null}
                <Pressable
                  accessibilityLabel={`Remove ${credit.displayName}`}
                  accessibilityRole="button"
                  hitSlop={8}
                  onPress={() => removeCredit(index)}
                  style={({ pressed }) => [
                    styles.removeButton,
                    { opacity: pressed ? 0.6 : 1 },
                  ]}
                >
                  <Ionicons color={theme.mutedText} name="close" size={16} />
                </Pressable>
              </View>
            );
          })}
        </View>
      ) : (
        <View
          style={[
            styles.emptyState,
            {
              backgroundColor: isDark ? theme.muted : "transparent",
              borderColor: theme.border,
            },
          ]}
        >
          <Text style={[styles.emptyStateText, { color: theme.mutedText }]}>
            No collaborators added yet.
          </Text>
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  addButton: {
    alignItems: "center",
    borderRadius: 13,
    justifyContent: "center",
    paddingHorizontal: 16,
  },
  addButtonText: { fontSize: 13.5, fontWeight: "800" },
  checkbox: {
    alignItems: "center",
    borderRadius: 6,
    borderWidth: 1.5,
    height: 20,
    justifyContent: "center",
    width: 20,
  },
  creditList: { gap: 8 },
  creditMeta: { flex: 1, gap: 1 },
  creditName: { fontSize: 13.5, fontWeight: "700" },
  creditRoleBadge: {
    borderRadius: 999,
    paddingHorizontal: 8,
    paddingVertical: 4,
  },
  creditRoleText: {
    fontSize: 10,
    fontWeight: "800",
    letterSpacing: 0.3,
    textTransform: "uppercase",
  },
  creditRow: {
    alignItems: "center",
    borderRadius: 14,
    borderWidth: 1,
    flexDirection: "row",
    gap: 9,
    paddingHorizontal: 10,
    paddingVertical: 9,
  },
  creditSub: { fontSize: 10.5, fontWeight: "500" },
  emptyState: {
    alignItems: "center",
    borderRadius: 14,
    borderStyle: "dashed",
    borderWidth: 1,
    paddingHorizontal: 14,
    paddingVertical: 18,
  },
  emptyStateText: { fontSize: 12.5, fontWeight: "600" },
  input: {
    borderRadius: 13,
    borderWidth: 1,
    flex: 1,
    fontSize: 14,
    fontWeight: "600",
    paddingHorizontal: 13,
    paddingVertical: 12,
  },
  quickChip: {
    alignItems: "center",
    alignSelf: "flex-start",
    borderRadius: 999,
    borderWidth: 1,
    flexDirection: "row",
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  quickChipText: { fontSize: 12.5, fontWeight: "700" },
  quickRow: { flexDirection: "row" },
  removeButton: {
    alignItems: "center",
    height: 28,
    justifyContent: "center",
    width: 22,
  },
  rolePill: {
    borderRadius: 999,
    borderWidth: 1,
    paddingHorizontal: 14,
    paddingVertical: 8,
  },
  rolePillText: { fontSize: 12.5, fontWeight: "700" },
  roleRow: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  searchRow: { flexDirection: "row", gap: 8 },
  splitInput: {
    borderRadius: 9,
    borderWidth: 1,
    fontSize: 12.5,
    fontWeight: "700",
    minWidth: 46,
    paddingHorizontal: 6,
    paddingVertical: 6,
    textAlign: "right",
  },
  splitSuffix: { fontSize: 11, fontWeight: "700" },
  splitWrap: { alignItems: "center", flexDirection: "row", gap: 3 },
  suggestionBadge: {
    borderRadius: 999,
    borderWidth: 1,
    paddingHorizontal: 8,
    paddingVertical: 3,
  },
  suggestionBadgeText: { fontSize: 10.5, fontWeight: "700" },
  suggestionHint: { fontSize: 12, lineHeight: 17 },
  suggestionName: { fontSize: 13.5, fontWeight: "700" },
  suggestionRow: {
    alignItems: "center",
    borderRadius: 11,
    flexDirection: "row",
    gap: 10,
    paddingHorizontal: 9,
    paddingVertical: 9,
  },
  suggestionState: { alignItems: "center", flexDirection: "row", gap: 8 },
  suggestionText: { flex: 1, gap: 1 },
  suggestionUsername: { fontSize: 11.5 },
  suggestions: {
    borderRadius: 14,
    borderWidth: 1,
    gap: 2,
    padding: 6,
  },
  wrap: { gap: 12 },
  writerToggleRow: {
    alignItems: "center",
    flexDirection: "row",
    gap: 9,
  },
  writerToggleText: { fontSize: 12.5, fontWeight: "600" },
});
