/* oxlint-disable one-var, sort-vars, complexity, no-nested-ternary, react/preserve-manual-memoization, react-hooks/exhaustive-deps, unicorn/no-nested-ternary */
/* eslint-disable one-var, sort-vars, complexity, no-nested-ternary, react/preserve-manual-memoization, react-hooks/exhaustive-deps */
import { Ionicons } from "@expo/vector-icons";
import * as Haptics from "expo-haptics";
import { Image } from "expo-image";
import { useMemo, useState } from "react";
import {
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import {
  CreationButton,
  EmptyNote,
  ErrorBanner,
  LoadingRow,
} from "@/components/creation/creation-controls";
import type { CreationTheme } from "@/components/creation/creation-controls";
import {
  MerchChip,
  MerchSearchField,
  MerchSheetHeader,
  resolveMerchError,
} from "@/components/merch/merch-shared";
import {
  MERCH_CATALOG_CATEGORIES,
  filterMerchCatalog,
  formatMerchPrice,
  formatMerchPriceRange,
  merchBaseCostCents,
  merchCategory,
  merchPlacementLabels,
  merchSwatchColor,
  supportedPrintAreas,
} from "@/lib/merch-protocol";
import type {
  MerchCatalogCategory,
  MerchProductLike,
} from "@/lib/merch-protocol";
import { resolveApiUrl } from "@/lib/soundkit-api";
import type {
  MerchCatalogProduct,
  MerchCatalogResponse,
  MerchCatalogVariant,
} from "@/lib/soundkit-api";

const catalogImageUrl = (value: null | string | undefined): string =>
  resolveApiUrl(value ?? null) ?? value ?? "";

export function MerchCatalogView({
  catalog,
  isError,
  isLoading,
  onBack,
  onDesign,
  onRetry,
  theme,
}: {
  readonly catalog: MerchCatalogResponse | undefined;
  readonly isError: boolean;
  readonly isLoading: boolean;
  readonly onBack: () => void;
  readonly onDesign: (productId: string, variantId?: string) => void;
  readonly onRetry: () => void;
  readonly theme: CreationTheme;
}) {
  const [category, setCategory] =
      useState<MerchCatalogCategory>("All products"),
    [search, setSearch] = useState(""),
    [detailId, setDetailId] = useState<null | string>(null);

  const allProducts = useMemo(
      () =>
        (catalog?.products ?? []).filter((product) => !product.isDiscontinued),
      [catalog]
    ),
    variants = catalog?.variants ?? [],
    filtered = useMemo(
      () =>
        filterMerchCatalog(allProducts, {
          category: category === "All products" ? null : category,
          search,
        }),
      [allProducts, category, search]
    ),
    detail = detailId
      ? allProducts.find((product) => product.id === detailId)
      : undefined;

  return (
    <View style={styles.root}>
      <ScrollView
        contentContainerStyle={styles.scrollContent}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.categoryRow}>
          {MERCH_CATALOG_CATEGORIES.map((item) => (
            <MerchChip
              key={item}
              label={item}
              onPress={() => setCategory(item)}
              selected={category === item}
              theme={theme}
            />
          ))}
        </View>
        <MerchSearchField
          accessibilityLabel="Search catalog"
          onChangeText={setSearch}
          placeholder="Search products"
          theme={theme}
          value={search}
        />

        <View
          style={[
            styles.hero,
            { borderBottomColor: theme.border, borderTopColor: theme.border },
          ]}
        >
          <Text style={[styles.heroEyebrow, { color: theme.primary }]}>
            Made for your next release
          </Text>
          <Text style={[styles.heroTitle, { color: theme.text }]}>
            Your sound. Your signature.
          </Text>
          <Text style={[styles.heroCopy, { color: theme.mutedText }]}>
            Find your canvas. Explore apparel, accessories, and everyday
            essentials to make your own. Printed on demand, shipped to your
            fans.
          </Text>
          <CreationButton
            fullWidth={false}
            icon="arrow-back-outline"
            label="Your products"
            onPress={onBack}
            theme={theme}
            variant="secondary"
          />
        </View>

        <View style={styles.countRow}>
          <Text style={[styles.categoryTitle, { color: theme.text }]}>
            {category}
          </Text>
          <Text style={[styles.countText, { color: theme.mutedText }]}>
            {`${filtered.length} ${filtered.length === 1 ? "product" : "products"}`}
          </Text>
        </View>

        {isError ? (
          <View style={styles.errorBlock}>
            <ErrorBanner
              message={resolveMerchError(
                new Error("The catalog could not be loaded.")
              )}
              theme={theme}
            />
            <CreationButton
              fullWidth
              icon="refresh-outline"
              label="Try again"
              onPress={onRetry}
              theme={theme}
              variant="secondary"
            />
          </View>
        ) : isLoading && allProducts.length === 0 ? (
          <LoadingRow label="Loading catalog" theme={theme} />
        ) : filtered.length > 0 ? (
          <View style={styles.grid}>
            {filtered.map((product) => {
              const available = variants.filter(
                  (variant) =>
                    variant.catalogProductId === product.id && variant.inStock
                ),
                colors = [
                  ...new Set(
                    available
                      .map((variant) => variant.color)
                      .filter((color): color is string => Boolean(color))
                  ),
                ],
                image = catalogImageUrl(product.image);
              return (
                <Pressable
                  accessibilityLabel={`${product.name}, ${formatMerchPriceRange(product.retailMinCents, product.retailMaxCents)}`}
                  accessibilityRole="button"
                  key={product.id}
                  onPress={() => {
                    void Haptics.selectionAsync();
                    setDetailId(product.id);
                  }}
                  style={({ pressed }) => [
                    styles.card,
                    { opacity: pressed ? 0.82 : 1 },
                  ]}
                >
                  <View
                    style={[
                      styles.cardImageWrap,
                      { backgroundColor: theme.muted },
                    ]}
                  >
                    {image ? (
                      <Image
                        contentFit="contain"
                        source={{ uri: image }}
                        style={styles.cardImage}
                      />
                    ) : (
                      <Ionicons
                        color={theme.mutedText}
                        name="shirt-outline"
                        size={30}
                      />
                    )}
                    <View
                      style={[
                        styles.cardArrow,
                        { backgroundColor: theme.background },
                      ]}
                    >
                      <Ionicons
                        color={theme.text}
                        name="arrow-forward"
                        size={14}
                      />
                    </View>
                  </View>
                  <Text
                    numberOfLines={1}
                    style={[styles.cardBrand, { color: theme.mutedText }]}
                  >
                    {product.brand ?? merchCategory(product)}
                  </Text>
                  <Text
                    numberOfLines={2}
                    style={[styles.cardName, { color: theme.text }]}
                  >
                    {product.name}
                  </Text>
                  <Text style={[styles.cardMeta, { color: theme.mutedText }]}>
                    {`Retail ${formatMerchPriceRange(product.retailMinCents, product.retailMaxCents)}`}
                  </Text>
                  <Text style={[styles.cardMeta, { color: theme.mutedText }]}>
                    {`${colors.length ? `${colors.length} colors · ` : ""}${available.length ? "No minimum order" : "Currently unavailable"}`}
                  </Text>
                </Pressable>
              );
            })}
          </View>
        ) : (
          <View
            style={[
              styles.emptyCard,
              { backgroundColor: theme.card, borderColor: theme.border },
            ]}
          >
            <Ionicons color={theme.mutedText} name="cube-outline" size={28} />
            <Text style={[styles.emptyTitle, { color: theme.text }]}>
              No products found
            </Text>
            <Text style={[styles.emptyText, { color: theme.mutedText }]}>
              {allProducts.length
                ? "Try another search or category."
                : "The merch catalog is being prepared. Check back soon for available products."}
            </Text>
            {search ? (
              <CreationButton
                fullWidth={false}
                label="Clear filters"
                onPress={() => {
                  setSearch("");
                  setCategory("All products");
                }}
                theme={theme}
                variant="secondary"
              />
            ) : null}
          </View>
        )}
      </ScrollView>

      {detail ? (
        <CatalogDetailsModal
          key={detail.id}
          onClose={() => setDetailId(null)}
          onDesign={(variantId) => {
            setDetailId(null);
            onDesign(detail.id, variantId);
          }}
          product={detail}
          theme={theme}
          variants={variants.filter(
            (variant) => variant.catalogProductId === detail.id
          )}
        />
      ) : null}
    </View>
  );
}

function CatalogDetailsModal({
  onClose,
  onDesign,
  product,
  theme,
  variants,
}: {
  readonly onClose: () => void;
  readonly onDesign: (variantId?: string) => void;
  readonly product: MerchCatalogProduct;
  readonly theme: CreationTheme;
  readonly variants: MerchCatalogVariant[];
}) {
  const insets = useSafeAreaInsets(),
    available = variants.filter((variant) => variant.inStock),
    [selectedId, setSelectedId] = useState<string | null>(
      available[0]?.id ?? null
    ),
    selectedVariant =
      available.find((variant) => variant.id === selectedId) ?? available[0],
    colors = useMemo(
      () => [
        ...new Map(
          available.map((variant) => [variant.color ?? "Default", variant])
        ).values(),
      ],
      [available]
    ),
    sizes = [
      ...new Set(available.map((variant) => variant.size).filter(Boolean)),
    ],
    placements = merchPlacementLabels(product as MerchProductLike),
    printAreas = supportedPrintAreas(product as MerchProductLike),
    baseCost = merchBaseCostCents(available),
    canContinue =
      available.length > 0 && placements.length > 0 && printAreas.length > 0,
    image = catalogImageUrl(selectedVariant?.image ?? product.image);

  return (
    <Modal
      animationType="slide"
      onRequestClose={onClose}
      presentationStyle="fullScreen"
      visible
    >
      <View
        style={[
          styles.modalRoot,
          {
            backgroundColor: theme.background,
            paddingBottom: Math.max(insets.bottom, 16),
            paddingTop: Math.max(insets.top, 12),
          },
        ]}
      >
        <View style={[styles.modalHeader, { borderBottomColor: theme.border }]}>
          <MerchSheetHeader
            closeLabel="Close product details"
            onClose={onClose}
            subtitle={product.brand ?? merchCategory(product)}
            theme={theme}
            title={product.name}
          />
        </View>
        <ScrollView
          contentContainerStyle={styles.detailContent}
          showsVerticalScrollIndicator={false}
        >
          <View
            style={[
              styles.detailImageWrap,
              { backgroundColor: theme.muted, borderColor: theme.border },
            ]}
          >
            {image ? (
              <Image
                contentFit="contain"
                source={{ uri: image }}
                style={styles.detailImage}
              />
            ) : (
              <Ionicons
                color={theme.mutedText}
                name="shirt-outline"
                size={44}
              />
            )}
          </View>

          <Text style={[styles.detailBrand, { color: theme.mutedText }]}>
            {product.brand ?? merchCategory(product)}
          </Text>
          <Text style={[styles.detailTitle, { color: theme.text }]}>
            {product.name}
          </Text>
          <Text style={[styles.detailCopy, { color: theme.mutedText }]}>
            Made to order. Choose a blank and add your artwork.
          </Text>

          {colors.length > 0 ? (
            <View style={styles.detailSection}>
              <Text style={[styles.detailLabel, { color: theme.text }]}>
                {`Color: ${selectedVariant?.color ?? "Default"}`}
              </Text>
              <View style={styles.swatchRow}>
                {colors.map((variant) => {
                  const selected =
                      (selectedVariant?.color ?? "Default") ===
                      (variant.color ?? "Default"),
                    swatch = merchSwatchColor(variant.colorCode);
                  return (
                    <Pressable
                      accessibilityLabel={variant.color ?? "Default"}
                      accessibilityRole="button"
                      accessibilityState={{ selected }}
                      key={variant.id}
                      onPress={() => {
                        void Haptics.selectionAsync();
                        setSelectedId(variant.id);
                      }}
                      style={[
                        styles.swatchChip,
                        {
                          backgroundColor: selected
                            ? `${theme.primary}26`
                            : theme.muted,
                          borderColor: selected ? theme.primary : theme.border,
                        },
                      ]}
                    >
                      <View
                        style={[
                          styles.swatchDot,
                          {
                            backgroundColor: swatch ?? theme.card,
                            borderColor: theme.border,
                          },
                        ]}
                      />
                      <Text style={[styles.swatchLabel, { color: theme.text }]}>
                        {variant.color ?? "Default"}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
            </View>
          ) : null}

          {sizes.length > 0 ? (
            <View style={styles.detailSection}>
              <Text style={[styles.detailCopy, { color: theme.mutedText }]}>
                Available sizes across colors
              </Text>
              <View style={styles.badgeRow}>
                {sizes.map((size) => (
                  <View
                    key={size}
                    style={[
                      styles.badge,
                      {
                        backgroundColor: theme.muted,
                        borderColor: theme.border,
                      },
                    ]}
                  >
                    <Text style={[styles.badgeText, { color: theme.text }]}>
                      {size}
                    </Text>
                  </View>
                ))}
              </View>
            </View>
          ) : null}

          {placements.length > 0 ? (
            <View style={styles.detailSection}>
              <Text style={[styles.detailCopy, { color: theme.mutedText }]}>
                Print placements
              </Text>
              <Text style={[styles.detailLabel, { color: theme.text }]}>
                {placements.join(" · ")}
              </Text>
            </View>
          ) : null}

          <View style={[styles.detailFooter, { borderTopColor: theme.border }]}>
            <Text style={[styles.retailText, { color: theme.text }]}>
              {`Retail ${formatMerchPriceRange(product.retailMinCents, product.retailMaxCents)}`}
            </Text>
            {available.length > 0 && baseCost !== null ? (
              <Text style={[styles.detailCopy, { color: theme.mutedText }]}>
                {`Base cost from ${formatMerchPrice(baseCost)}. Set your selling price in the next step.`}
              </Text>
            ) : null}
            <View style={styles.benefitRow}>
              <Ionicons
                color={theme.primary}
                name="checkmark-circle-outline"
                size={17}
              />
              <Text style={[styles.detailLabel, { color: theme.text }]}>
                No minimum orders
              </Text>
            </View>
            <CreationButton
              disabled={!canContinue}
              fullWidth
              icon="arrow-forward-outline"
              label="Continue with this product"
              onPress={() => onDesign(selectedVariant?.id)}
              theme={theme}
            />
            {available.length === 0 ? (
              <Text style={[styles.detailCopy, { color: theme.mutedText }]}>
                This product is currently out of stock.
              </Text>
            ) : null}
            {printAreas.length === 0 ? (
              <Text style={[styles.detailCopy, { color: theme.mutedText }]}>
                A supported print template is not available for this product
                yet.
              </Text>
            ) : null}
            {placements.length === 0 ? (
              <Text style={[styles.detailCopy, { color: theme.mutedText }]}>
                Print placements are not available yet.
              </Text>
            ) : null}
          </View>
          {variants.length === 0 ? (
            <EmptyNote
              message="Variant details for this product haven't loaded yet."
              theme={theme}
            />
          ) : null}
        </ScrollView>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  badge: {
    borderRadius: 8,
    borderWidth: 1,
    paddingHorizontal: 10,
    paddingVertical: 5,
  },
  badgeRow: { flexDirection: "row", flexWrap: "wrap", gap: 6 },
  badgeText: { fontSize: 12, fontWeight: "700" },
  benefitRow: { alignItems: "center", flexDirection: "row", gap: 8 },
  card: { gap: 4, width: "48%" },
  cardArrow: {
    alignItems: "center",
    borderRadius: 999,
    bottom: 10,
    height: 30,
    justifyContent: "center",
    position: "absolute",
    right: 10,
    width: 30,
  },
  cardBrand: { fontSize: 11.5, fontWeight: "500", marginTop: 6 },
  cardImage: { height: "100%", width: "100%" },
  cardImageWrap: {
    alignItems: "center",
    aspectRatio: 3 / 4,
    borderRadius: 14,
    justifyContent: "center",
    overflow: "hidden",
    width: "100%",
  },
  cardMeta: { fontSize: 11.5, fontWeight: "500", lineHeight: 16 },
  cardName: { fontSize: 14, fontWeight: "700", lineHeight: 19 },
  categoryRow: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  categoryTitle: { fontSize: 19, fontWeight: "800", letterSpacing: -0.3 },
  countRow: {
    alignItems: "baseline",
    flexDirection: "row",
    justifyContent: "space-between",
  },
  countText: { fontSize: 12.5, fontWeight: "600" },
  detailBrand: { fontSize: 12, fontWeight: "600" },
  detailContent: {
    gap: 12,
    paddingBottom: 40,
    paddingHorizontal: 18,
    paddingTop: 16,
  },
  detailCopy: { fontSize: 12.5, fontWeight: "500", lineHeight: 18 },
  detailFooter: { borderTopWidth: 1, gap: 12, marginTop: 6, paddingTop: 18 },
  detailImage: { height: "100%", width: "100%" },
  detailImageWrap: {
    aspectRatio: 3 / 4,
    borderRadius: 18,
    borderWidth: 1,
    justifyContent: "center",
    overflow: "hidden",
    width: "100%",
  },
  detailLabel: { fontSize: 13.5, fontWeight: "700", lineHeight: 19 },
  detailSection: { gap: 8 },
  detailTitle: { fontSize: 23, fontWeight: "800", letterSpacing: -0.4 },
  emptyCard: {
    alignItems: "center",
    borderRadius: 18,
    borderWidth: 1,
    gap: 10,
    paddingHorizontal: 22,
    paddingVertical: 36,
  },
  emptyText: {
    fontSize: 12.5,
    fontWeight: "500",
    lineHeight: 18,
    textAlign: "center",
  },
  emptyTitle: { fontSize: 16, fontWeight: "800", textAlign: "center" },
  errorBlock: { gap: 8 },
  grid: {
    flexDirection: "row",
    flexWrap: "wrap",
    justifyContent: "space-between",
    rowGap: 22,
  },
  hero: {
    borderBottomWidth: 1,
    borderTopWidth: 1,
    gap: 10,
    paddingVertical: 20,
  },
  heroCopy: { fontSize: 13.5, fontWeight: "500", lineHeight: 20 },
  heroEyebrow: {
    fontSize: 11.5,
    fontWeight: "800",
    letterSpacing: 1.4,
    textTransform: "uppercase",
  },
  heroTitle: { fontSize: 28, fontWeight: "800", letterSpacing: -0.6 },
  modalHeader: {
    borderBottomWidth: StyleSheet.hairlineWidth,
    paddingBottom: 12,
    paddingHorizontal: 18,
  },
  modalRoot: { flex: 1 },
  retailText: { fontSize: 19, fontWeight: "800", letterSpacing: -0.3 },
  root: { flex: 1 },
  scrollContent: {
    gap: 16,
    paddingBottom: 48,
    paddingHorizontal: 18,
    paddingTop: 8,
  },
  swatchChip: {
    alignItems: "center",
    borderRadius: 999,
    borderWidth: 1,
    flexDirection: "row",
    gap: 7,
    paddingHorizontal: 11,
    paddingVertical: 7,
  },
  swatchDot: { borderRadius: 999, borderWidth: 1, height: 13, width: 13 },
  swatchLabel: { fontSize: 12.5, fontWeight: "700" },
  swatchRow: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
});
