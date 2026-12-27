/* oxlint-disable one-var, sort-vars, react/purity, no-void, react/preserve-manual-memoization */
/* eslint-disable one-var, sort-vars, react/purity, no-void, react/preserve-manual-memoization */
import { Ionicons } from "@expo/vector-icons";
import * as Haptics from "expo-haptics";
import { Stack, router } from "expo-router";
import { useState } from "react";
import {
  Modal,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { Container } from "@/components/container";
import {
  CreationButton,
  CreationPageHeader,
  InfoBanner,
  useCreationTheme,
} from "@/components/creation/creation-controls";
import type { CreationTheme } from "@/components/creation/creation-controls";
import { MerchCatalogView } from "@/components/merch/merch-catalog";
import { MerchDesignerModal } from "@/components/merch/merch-designer";
import type { MerchDesignerSession } from "@/components/merch/merch-designer";
import { MerchProductsView } from "@/components/merch/merch-products-view";
import { MerchSheetHeader } from "@/components/merch/merch-shared";
import type { IoniconName } from "@/components/merch/merch-shared";
import { authClient } from "@/lib/auth-client";
import { useMerchCatalogQuery, useMerchDesignsQuery } from "@/lib/soundkit-api";
import type { MerchDesign } from "@/lib/soundkit-api";

type MerchTab = "catalog" | "products";

const CHOOSER_OPTIONS: readonly {
  readonly description: string;
  readonly icon: IoniconName;
  readonly id: "digital" | "merch" | "physical";
  readonly title: string;
}[] = [
  {
    description: "Make apparel, accessories, and essentials your own.",
    icon: "shirt-outline",
    id: "merch",
    title: "Design merch",
  },
  {
    description: "Create a CD, vinyl, or DVD from a project.",
    icon: "disc-outline",
    id: "physical",
    title: "Physical edition",
  },
  {
    description: "Manage downloads and releases in your projects.",
    icon: "cloud-download-outline",
    id: "digital",
    title: "Digital release",
  },
];

/**
 * Mobile Merch Studio: your products and the catalog share a top tab bar,
 * create actions open a chooser, and product design happens in a full-screen
 * artwork-first designer with a review and publish stage.
 */
export function MerchStudioScreen() {
  const { theme } = useCreationTheme(),
    { data: session } = authClient.useSession(),
    signedIn = Boolean(session?.user),
    catalogQuery = useMerchCatalogQuery(signedIn),
    designsQuery = useMerchDesignsQuery(signedIn),
    [tab, setTab] = useState<MerchTab>("products"),
    [chooserOpen, setChooserOpen] = useState(false),
    [designerSession, setDesignerSession] =
      useState<MerchDesignerSession | null>(null),
    [publishedTitle, setPublishedTitle] = useState<null | string>(null),
    refreshAll = () => {
      void designsQuery.refetch();
      void catalogQuery.refetch();
    },
    openDesigner = (next: Omit<MerchDesignerSession, "key">) => {
      setChooserOpen(false);
      setDesignerSession({ ...next, key: `${next.productId}-${Date.now()}` });
    },
    handleChooser = (choice: (typeof CHOOSER_OPTIONS)[number]["id"]) => {
      if (choice === "merch") {
        setChooserOpen(false);
        setTab("catalog");
        return;
      }
      setChooserOpen(false);
      router.push("/dashboard/music/projects" as never);
    },
    handleReview = (design: MerchDesign) => {
      openDesigner({
        design,
        productId: design.printfulCatalogProductId ?? "",
      });
    },
    handlePublished = (design: MerchDesign) => {
      setDesignerSession(null);
      setPublishedTitle(design.title);
      setTab("products");
      refreshAll();
    },
    closePublished = (goToShop: boolean) => {
      setPublishedTitle(null);
      if (goToShop) {
        router.push("/shop" as never);
      }
    };

  return (
    <>
      <Stack.Screen options={{ headerShown: false }} />
      <Container>
        <ScrollView
          contentContainerStyle={styles.content}
          contentInsetAdjustmentBehavior="automatic"
          keyboardShouldPersistTaps="handled"
          refreshControl={
            <RefreshControl
              onRefresh={refreshAll}
              refreshing={
                designsQuery.isRefetching || catalogQuery.isRefetching
              }
              tintColor={theme.primary}
            />
          }
          showsVerticalScrollIndicator={false}
          style={{ backgroundColor: theme.background }}
        >
          <CreationPageHeader
            subtitle="Create products, review mockups, and publish to your shop."
            theme={theme}
            title="Merch Studio"
          />

          {signedIn ? null : (
            <InfoBanner
              message="Sign in to create and manage merch designs."
              theme={theme}
            />
          )}

          <View
            accessibilityRole="tablist"
            style={[
              styles.tabBar,
              { backgroundColor: theme.muted, borderColor: theme.border },
            ]}
          >
            {(
              [
                { id: "products", label: "Your products" },
                { id: "catalog", label: "Explore catalog" },
              ] as const
            ).map((item) => {
              const selected = tab === item.id;
              return (
                <Pressable
                  accessibilityRole="tab"
                  accessibilityState={{ selected }}
                  key={item.id}
                  onPress={() => {
                    void Haptics.selectionAsync();
                    setTab(item.id);
                  }}
                  style={[
                    styles.tab,
                    {
                      backgroundColor: selected ? theme.card : "transparent",
                      borderColor: selected ? theme.border : "transparent",
                    },
                  ]}
                >
                  <Text
                    style={[
                      styles.tabText,
                      { color: selected ? theme.text : theme.mutedText },
                    ]}
                  >
                    {item.label}
                  </Text>
                </Pressable>
              );
            })}
          </View>

          {tab === "products" ? (
            <View style={styles.tabContent}>
              <CreationButton
                fullWidth
                icon="add"
                label="Create product"
                onPress={() => setChooserOpen(true)}
                theme={theme}
              />
              <MerchProductsView
                catalog={catalogQuery.data}
                designsQuery={designsQuery}
                onCreate={() => setChooserOpen(true)}
                onReview={handleReview}
                signedIn={signedIn}
                theme={theme}
              />
            </View>
          ) : (
            <MerchCatalogView
              catalog={catalogQuery.data}
              isError={catalogQuery.isError}
              isLoading={catalogQuery.isLoading}
              onBack={() => setTab("products")}
              onDesign={(productId, variantId) =>
                openDesigner({
                  initialVariantId: variantId ?? null,
                  productId,
                })
              }
              onRetry={() => void catalogQuery.refetch()}
              theme={theme}
            />
          )}
        </ScrollView>
      </Container>

      <CreateProductChooser
        onClose={() => setChooserOpen(false)}
        onSelect={handleChooser}
        theme={theme}
        visible={chooserOpen}
      />

      <MerchDesignerModal
        catalog={catalogQuery.data}
        onClose={() => {
          setDesignerSession(null);
          refreshAll();
        }}
        onCreated={() => {
          setDesignerSession(null);
          setTab("products");
          refreshAll();
        }}
        onPublished={handlePublished}
        session={designerSession}
        theme={theme}
      />

      <Modal
        animationType="fade"
        onRequestClose={() => closePublished(false)}
        transparent
        visible={Boolean(publishedTitle)}
      >
        <View style={styles.publishedBackdrop}>
          <View
            style={[
              styles.publishedCard,
              { backgroundColor: theme.card, borderColor: theme.border },
            ]}
          >
            <View
              style={[
                styles.publishedIcon,
                { backgroundColor: "rgba(52, 211, 153, 0.16)" },
              ]}
            >
              <Ionicons color="#34D399" name="checkmark" size={26} />
            </View>
            <Text style={[styles.publishedTitle, { color: theme.text }]}>
              Your product is live
            </Text>
            <Text style={[styles.publishedText, { color: theme.mutedText }]}>
              {`${publishedTitle ?? "Your product"} is published. It is now listed with your products in Merch Studio.`}
            </Text>
            <CreationButton
              fullWidth
              icon="storefront-outline"
              label="View your shop"
              onPress={() => closePublished(true)}
              theme={theme}
            />
            <CreationButton
              fullWidth
              label="Back to Merch Studio"
              onPress={() => closePublished(false)}
              theme={theme}
              variant="secondary"
            />
          </View>
        </View>
      </Modal>
    </>
  );
}

function CreateProductChooser({
  onClose,
  onSelect,
  theme,
  visible,
}: {
  readonly onClose: () => void;
  readonly onSelect: (choice: (typeof CHOOSER_OPTIONS)[number]["id"]) => void;
  readonly theme: CreationTheme;
  readonly visible: boolean;
}) {
  const insets = useSafeAreaInsets();
  return (
    <Modal
      animationType="slide"
      onRequestClose={onClose}
      transparent
      visible={visible}
    >
      <View style={styles.chooserBackdrop}>
        <Pressable
          accessibilityLabel="Close create product"
          accessibilityRole="button"
          onPress={onClose}
          style={StyleSheet.absoluteFill}
        />
        <View
          style={[
            styles.chooserSheet,
            {
              backgroundColor: theme.background,
              borderColor: theme.border,
              paddingBottom: Math.max(insets.bottom, 18),
            },
          ]}
        >
          <MerchSheetHeader
            closeLabel="Close create product"
            onClose={onClose}
            subtitle="Choose what you want to bring to your fans."
            theme={theme}
            title="Create a product"
          />
          <View style={styles.chooserList}>
            {CHOOSER_OPTIONS.map((option) => (
              <Pressable
                accessibilityLabel={`${option.title}. ${option.description}`}
                accessibilityRole="button"
                key={option.id}
                onPress={() => {
                  void Haptics.selectionAsync();
                  onSelect(option.id);
                }}
                style={({ pressed }) => [
                  styles.chooserCard,
                  {
                    backgroundColor: pressed ? theme.secondary : theme.card,
                    borderColor: theme.border,
                  },
                ]}
              >
                <View
                  style={[styles.chooserIcon, { backgroundColor: theme.muted }]}
                >
                  <Ionicons
                    color={theme.primary}
                    name={option.icon}
                    size={22}
                  />
                </View>
                <View style={styles.chooserText}>
                  <Text style={[styles.chooserTitle, { color: theme.text }]}>
                    {option.title}
                  </Text>
                  <Text
                    style={[
                      styles.chooserDescription,
                      { color: theme.mutedText },
                    ]}
                  >
                    {option.description}
                  </Text>
                </View>
                <Ionicons
                  color={theme.mutedText}
                  name="chevron-forward"
                  size={18}
                />
              </Pressable>
            ))}
          </View>
          <Text style={[styles.chooserFootnote, { color: theme.mutedText }]}>
            Physical editions require a linked Kunaki product before they can go
            on sale.
          </Text>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  chooserBackdrop: {
    backgroundColor: "rgba(0, 0, 0, 0.55)",
    flex: 1,
    justifyContent: "flex-end",
  },
  chooserCard: {
    alignItems: "center",
    borderRadius: 16,
    borderWidth: 1,
    flexDirection: "row",
    gap: 12,
    padding: 14,
  },
  chooserDescription: {
    fontSize: 12.5,
    fontWeight: "500",
    lineHeight: 17,
  },
  chooserFootnote: {
    fontSize: 11.5,
    fontWeight: "500",
    lineHeight: 16,
    paddingHorizontal: 18,
  },
  chooserIcon: {
    alignItems: "center",
    borderRadius: 12,
    height: 44,
    justifyContent: "center",
    width: 44,
  },
  chooserList: { gap: 10, paddingHorizontal: 18, paddingVertical: 16 },
  chooserSheet: {
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    borderWidth: 1,
    paddingTop: 18,
  },
  chooserText: { flex: 1, gap: 2 },
  chooserTitle: { fontSize: 15, fontWeight: "800", letterSpacing: -0.2 },
  content: {
    gap: 16,
    paddingBottom: 56,
    paddingHorizontal: 18,
    paddingTop: 8,
  },
  publishedBackdrop: {
    alignItems: "center",
    backgroundColor: "rgba(0, 0, 0, 0.6)",
    flex: 1,
    justifyContent: "center",
    padding: 24,
  },
  publishedCard: {
    alignItems: "center",
    borderRadius: 22,
    borderWidth: 1,
    gap: 12,
    padding: 24,
    width: "100%",
  },
  publishedIcon: {
    alignItems: "center",
    borderRadius: 999,
    height: 56,
    justifyContent: "center",
    width: 56,
  },
  publishedText: {
    fontSize: 13.5,
    fontWeight: "500",
    lineHeight: 20,
    textAlign: "center",
  },
  publishedTitle: { fontSize: 20, fontWeight: "800", textAlign: "center" },
  tab: {
    alignItems: "center",
    borderRadius: 11,
    borderWidth: 1,
    flex: 1,
    paddingVertical: 9,
  },
  tabBar: {
    borderRadius: 14,
    borderWidth: 1,
    flexDirection: "row",
    gap: 4,
    padding: 4,
  },
  tabContent: { gap: 16 },
  tabText: { fontSize: 13.5, fontWeight: "700" },
});
