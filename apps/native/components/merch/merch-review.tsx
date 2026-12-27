/* oxlint-disable one-var, sort-vars, complexity, react/purity, no-nested-ternary, no-void */
/* eslint-disable one-var, sort-vars, complexity, react/purity, no-nested-ternary, no-void */
import { Ionicons } from "@expo/vector-icons";
import { Image } from "expo-image";
import { router } from "expo-router";
import { useEffect, useState } from "react";
import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";

import {
  CreationButton,
  CreationTextField,
  ErrorBanner,
  LoadingRow,
} from "@/components/creation/creation-controls";
import type { CreationTheme } from "@/components/creation/creation-controls";
import {
  MerchStatusPill,
  normaliseMerchMessage,
  resolveMerchError,
  statusColor,
} from "@/components/merch/merch-shared";
import {
  MIN_MERCH_PRICE_CENTS,
  estimatedMerchProceedsCents,
  formatMerchPrice,
  formatMerchPriceRange,
  merchDesignMockupsReady,
  merchDesignReviewStatusLabel,
  merchPlacementTitle,
  parseMerchEditorConfig,
  parsePriceToCents,
} from "@/lib/merch-protocol";
import {
  resolveApiUrl,
  useMerchMockupsQuery,
  useRetryMerchMockupsMutation,
  useUpdateMerchDesignMutation,
} from "@/lib/soundkit-api";
import type {
  MerchCatalogProduct,
  MerchCatalogVariant,
  MerchDesign,
} from "@/lib/soundkit-api";

export interface MerchReviewStageProps {
  readonly design: MerchDesign;
  readonly onDirtyChange?: (dirty: boolean) => void;
  readonly onDone: () => void;
  readonly onEdit?: () => void;
  readonly onPublished: (design: MerchDesign) => void;
  readonly product?: MerchCatalogProduct;
  readonly theme: CreationTheme;
  readonly variants: readonly MerchCatalogVariant[];
}

/**
 * Review stage shared by new designs and existing products. Shows generated
 * mockups, editable product details, estimated proceeds, and publish gating.
 */
export function MerchReviewStage({
  design,
  onDirtyChange,
  onDone,
  onEdit,
  onPublished,
  product,
  theme,
  variants,
}: MerchReviewStageProps) {
  const [current, setCurrent] = useState(design),
    [title, setTitle] = useState(design.title),
    [description, setDescription] = useState(design.description ?? ""),
    [price, setPrice] = useState(String(design.retailPriceCents / 100)),
    [error, setError] = useState(""),
    [selectedImage, setSelectedImage] = useState<null | string>(null),
    mockupsQuery = useMerchMockupsQuery(current.id),
    retry = useRetryMerchMockupsMutation(),
    update = useUpdateMerchDesignMutation();

  const mockups = mockupsQuery.data ?? [],
    images = mockups.filter(
      (mockup) => mockup.status === "completed" && Boolean(mockup.mockupUrl)
    ),
    failed = mockups.filter((mockup) => mockup.status === "failed"),
    config = parseMerchEditorConfig(current.editorConfig),
    ids = config?.variantIds,
    ready = merchDesignMockupsReady(current.editorConfig, mockups),
    total = ids?.length ?? mockups.length,
    selectedVariants = variants.filter(
      (variant) => !ids || ids.includes(variant.id)
    ),
    cents = parsePriceToCents(price) ?? 0,
    costs = selectedVariants.map((variant) => variant.basePriceCents),
    proceeds = estimatedMerchProceedsCents({
      costs,
      platformFeeBps: current.platformFeeBps,
      priceCents: cents,
    }),
    minCents = Math.max(
      MIN_MERCH_PRICE_CENTS,
      product?.retailMinCents ?? MIN_MERCH_PRICE_CENTS
    ),
    maxCents = product?.retailMaxCents ?? 0,
    activeImage =
      images.find((mockup) => mockup.mockupUrl === selectedImage)?.mockupUrl ??
      images[0]?.mockupUrl ??
      null,
    dirty =
      title !== current.title ||
      description !== (current.description ?? "") ||
      cents !== current.retailPriceCents;

  useEffect(() => {
    onDirtyChange?.(dirty);
  }, [dirty, onDirtyChange]);

  const saveDetails = async (publish: boolean) => {
    const trimmedTitle = title.trim();
    if (
      !trimmedTitle ||
      !Number.isFinite(cents) ||
      cents < minCents ||
      (maxCents > 0 && cents > maxCents)
    ) {
      setError("Add a product name and a price within this product's range.");
      return;
    }
    setError("");
    try {
      const response = await update.mutateAsync({
        description,
        id: current.id,
        retailPriceCents: cents,
        title: trimmedTitle,
        ...(publish ? { status: "published" as const } : {}),
      });
      const next: MerchDesign = {
        ...current,
        ...response,
        description,
        publishedAt: publish
          ? (response.publishedAt ?? new Date().toISOString())
          : (response.publishedAt ?? current.publishedAt),
        retailPriceCents: cents,
        status: publish ? "published" : (response.status ?? current.status),
        title: trimmedTitle,
      };
      setCurrent(next);
      setTitle(next.title);
      setDescription(next.description ?? "");
      setPrice(String(next.retailPriceCents / 100));
      if (publish) {
        onPublished(next);
      } else {
        onDone();
      }
    } catch (error_) {
      setError(resolveMerchError(error_));
    }
  };

  const retryMockups = async () => {
    setError("");
    try {
      await retry.mutateAsync(current.id);
    } catch (error_) {
      setError(resolveMerchError(error_));
    }
  };

  const statusLabel = merchDesignReviewStatusLabel(current.status),
    pending = update.isPending;

  return (
    <View style={styles.root}>
      <View style={styles.gallerySection}>
        <View
          style={[
            styles.mockupHero,
            { backgroundColor: theme.muted, borderColor: theme.border },
          ]}
        >
          {mockupsQuery.isPending ? (
            <LoadingRow label="Loading mockups" theme={theme} />
          ) : activeImage ? (
            <Image
              contentFit="contain"
              source={{
                uri: resolveApiUrl(activeImage) ?? activeImage,
              }}
              style={styles.mockupHeroImage}
            />
          ) : (
            <View style={styles.placeholder}>
              <Ionicons
                color={theme.mutedText}
                name="images-outline"
                size={30}
              />
              <Text style={[styles.placeholderTitle, { color: theme.text }]}>
                {failed.length
                  ? "Mockups need attention"
                  : "Your mockups are being prepared"}
              </Text>
              <Text
                style={[styles.placeholderText, { color: theme.mutedText }]}
              >
                {failed.length
                  ? "Review the error below, then retry generation."
                  : "Your draft is saved. You can return to your products while each selected variant is rendered."}
              </Text>
            </View>
          )}
        </View>

        {images.length > 0 ? (
          <ScrollView
            contentContainerStyle={styles.thumbRow}
            horizontal
            showsHorizontalScrollIndicator={false}
          >
            {images.map((mockup) => {
              const uri = resolveApiUrl(mockup.mockupUrl) ?? mockup.mockupUrl,
                selected = activeImage === mockup.mockupUrl,
                variantName =
                  variants.find(
                    (variant) => variant.id === mockup.catalogVariantId
                  )?.name ?? mockup.catalogVariantId;
              return (
                <Pressable
                  accessibilityLabel={`View mockup for ${variantName}`}
                  accessibilityRole="button"
                  key={mockup.id}
                  onPress={() => setSelectedImage(mockup.mockupUrl)}
                  style={[
                    styles.thumb,
                    {
                      backgroundColor: theme.card,
                      borderColor: selected ? theme.primary : theme.border,
                    },
                  ]}
                >
                  {uri ? (
                    <Image
                      contentFit="contain"
                      source={{ uri }}
                      style={styles.thumbImage}
                    />
                  ) : null}
                </Pressable>
              );
            })}
          </ScrollView>
        ) : null}

        <Text style={[styles.countText, { color: theme.mutedText }]}>
          {images.length} of {total} mockups ready
        </Text>

        {mockupsQuery.isError ? (
          <>
            <ErrorBanner
              message={resolveMerchError(mockupsQuery.error)}
              theme={theme}
            />
            <CreationButton
              fullWidth
              label="Try again"
              onPress={() => void mockupsQuery.refetch()}
              theme={theme}
              variant="secondary"
            />
          </>
        ) : null}

        {failed.length > 0 ? (
          <ErrorBanner
            message={normaliseMerchMessage(
              failed[0]?.error ?? "Mockup generation failed."
            )}
            theme={theme}
          />
        ) : null}

        {current.status !== "published" &&
        (failed.length > 0 ||
          (!mockupsQuery.isPending && mockups.length === 0)) ? (
          <CreationButton
            disabled={retry.isPending}
            fullWidth
            icon="refresh-outline"
            label={retry.isPending ? "Queueing..." : "Retry mockups"}
            loading={retry.isPending}
            onPress={() => void retryMockups()}
            theme={theme}
            variant="secondary"
          />
        ) : null}
      </View>

      <View style={styles.detailsSection}>
        <View style={styles.detailsHeader}>
          <Text style={[styles.detailsTitle, { color: theme.text }]}>
            Product details
          </Text>
          <MerchStatusPill
            color={statusColor(current.status)}
            label={statusLabel}
          />
        </View>

        {error ? <ErrorBanner message={error} theme={theme} /> : null}

        <CreationTextField
          editable={!pending}
          label="Product name"
          maxLength={200}
          onChangeText={setTitle}
          placeholder="Midnight Tour tee"
          required
          theme={theme}
          value={title}
        />
        <CreationTextField
          autoCapitalize="sentences"
          editable={!pending}
          label="Description"
          maxLength={2000}
          multiline
          onChangeText={setDescription}
          placeholder="Tell the story behind this drop."
          theme={theme}
          value={description}
        />
        <CreationTextField
          editable={!pending}
          hint={
            product
              ? `Allowed range ${formatMerchPrice(minCents)} to ${formatMerchPrice(maxCents)}.`
              : undefined
          }
          keyboardType="decimal-pad"
          label="Selling price (USD)"
          onChangeText={(value) => setPrice(value.replaceAll(/[^0-9.]/gu, ""))}
          placeholder={(minCents / 100).toFixed(2)}
          theme={theme}
          value={price}
        />

        {proceeds ? (
          <View
            style={[
              styles.proceedsCard,
              { backgroundColor: theme.muted, borderColor: theme.border },
            ]}
          >
            <Text style={[styles.proceedsLabel, { color: theme.mutedText }]}>
              Estimated proceeds per item
            </Text>
            <Text style={[styles.proceedsValue, { color: theme.text }]}>
              {formatMerchPriceRange(proceeds.low, proceeds.high)}
            </Text>
          </View>
        ) : null}

        <Text style={[styles.finePrint, { color: theme.mutedText }]}>
          {`Estimates subtract blank costs and the ${current.platformFeeBps / 100}% platform fee. Final provider costs may vary. Shipping and taxes are calculated at checkout.`}
        </Text>

        <View style={[styles.infoBlock, { borderTopColor: theme.border }]}>
          <Text style={[styles.infoStrong, { color: theme.text }]}>
            Printed on demand. No minimum orders.
          </Text>
          <Text style={[styles.infoText, { color: theme.mutedText }]}>
            {total} selected variants · {merchPlacementTitle(current.placement)}{" "}
            · {current.technique.toUpperCase()}
          </Text>
          {onEdit && !current.publishedAt ? (
            <CreationButton
              disabled={pending}
              fullWidth
              icon="create-outline"
              label="Edit artwork"
              onPress={onEdit}
              theme={theme}
              variant="secondary"
            />
          ) : null}
        </View>

        {current.status === "published" ? (
          <View style={styles.actions}>
            <View style={styles.liveRow}>
              <Ionicons color="#34D399" name="checkmark-circle" size={18} />
              <Text style={[styles.infoStrong, { color: theme.text }]}>
                Your product is live
              </Text>
            </View>
            <CreationButton
              fullWidth
              icon="storefront-outline"
              label="View your shop"
              onPress={() => {
                onDone();
                router.push("/shop" as never);
              }}
              theme={theme}
            />
            <CreationButton
              fullWidth
              label="Back to your products"
              onPress={onDone}
              theme={theme}
              variant="secondary"
            />
          </View>
        ) : (
          <View style={styles.actions}>
            <Text style={[styles.infoText, { color: theme.mutedText }]}>
              {ready
                ? "Mockups are ready. Your print file is checked before this product goes live."
                : "Publishing unlocks when every selected variant has a completed mockup."}
            </Text>
            <CreationButton
              disabled={
                current.status === "archived" ||
                !ready ||
                pending ||
                mockupsQuery.isError
              }
              fullWidth
              icon="cloud-done-outline"
              label={pending ? "Saving..." : "Publish product"}
              loading={pending}
              onPress={() => void saveDetails(true)}
              theme={theme}
            />
            <CreationButton
              disabled={pending}
              fullWidth
              icon="document-text-outline"
              label="Save as draft"
              onPress={() => void saveDetails(false)}
              theme={theme}
              variant="secondary"
            />
            <CreationButton
              fullWidth
              label="Back to your products"
              onPress={onDone}
              theme={theme}
              variant="ghost"
            />
          </View>
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  actions: { gap: 10 },
  countText: { fontSize: 12.5, fontWeight: "600" },
  detailsHeader: {
    alignItems: "center",
    flexDirection: "row",
    gap: 10,
    justifyContent: "space-between",
  },
  detailsSection: { gap: 14 },
  detailsTitle: { fontSize: 20, fontWeight: "800", letterSpacing: -0.3 },
  finePrint: { fontSize: 11.5, fontWeight: "500", lineHeight: 16 },
  gallerySection: { gap: 12 },
  infoBlock: { borderTopWidth: 1, gap: 8, paddingTop: 14 },
  infoStrong: { fontSize: 13.5, fontWeight: "700" },
  infoText: { fontSize: 12.5, fontWeight: "500", lineHeight: 18 },
  liveRow: { alignItems: "center", flexDirection: "row", gap: 8 },
  mockupHero: {
    alignItems: "center",
    aspectRatio: 4 / 5,
    borderRadius: 18,
    borderWidth: 1,
    justifyContent: "center",
    overflow: "hidden",
    width: "100%",
  },
  mockupHeroImage: { height: "100%", width: "100%" },
  placeholder: {
    alignItems: "center",
    gap: 8,
    maxWidth: 280,
    padding: 20,
  },
  placeholderText: {
    fontSize: 12.5,
    fontWeight: "500",
    lineHeight: 18,
    textAlign: "center",
  },
  placeholderTitle: { fontSize: 15, fontWeight: "800", textAlign: "center" },
  proceedsCard: { borderRadius: 14, borderWidth: 1, gap: 3, padding: 12 },
  proceedsLabel: { fontSize: 11.5, fontWeight: "600" },
  proceedsValue: { fontSize: 16, fontWeight: "800" },
  root: { gap: 22 },
  thumb: {
    borderRadius: 12,
    borderWidth: 1.5,
    height: 92,
    overflow: "hidden",
    padding: 3,
    width: 76,
  },
  thumbImage: { height: "100%", width: "100%" },
  thumbRow: { gap: 8, paddingVertical: 2 },
});
