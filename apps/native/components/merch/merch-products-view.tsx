/* oxlint-disable one-var, sort-vars, complexity, no-nested-ternary, no-void, react/todo, react/purity, react/preserve-manual-memoization, react-hooks/exhaustive-deps, unicorn/no-nested-ternary, unicorn/no-negated-condition */
/* eslint-disable one-var, sort-vars, complexity, no-nested-ternary, no-void, react/todo, react/purity, react/preserve-manual-memoization, react-hooks/exhaustive-deps */
import { Ionicons } from "@expo/vector-icons";
import * as Haptics from "expo-haptics";
import { Image } from "expo-image";
import { router } from "expo-router";
import { useMemo, useState } from "react";
import { Alert, Pressable, StyleSheet, Text, View } from "react-native";

import {
  CreationButton,
  ErrorBanner,
  LoadingRow,
} from "@/components/creation/creation-controls";
import type { CreationTheme } from "@/components/creation/creation-controls";
import { SelectField } from "@/components/creation/select-field";
import {
  MerchSearchField,
  MerchStatusPill,
  resolveMerchError,
  statusColor,
} from "@/components/merch/merch-shared";
import {
  MERCH_PRODUCT_STATUS_FILTER_LABELS,
  MERCH_PRODUCT_STATUS_OPTIONS,
  MERCH_PRODUCT_TYPE_FILTER_LABELS,
  MERCH_PRODUCT_TYPE_OPTIONS,
  buildMerchProductRows,
  filterMerchProductRows,
  formatMerchPrice,
  merchDesignPublishAction,
  merchDesignStatusLabel,
  merchMediaFormatLabel,
  paginateMerchProductRows,
} from "@/lib/merch-protocol";
import type {
  MerchProductRow,
  MerchProductStatusFilter,
  MerchProductTypeFilter,
} from "@/lib/merch-protocol";
import {
  resolveApiUrl,
  useDeleteMerchDesignMutation,
  useMerchMockupsQuery,
  usePhysicalReleasesQuery,
  useUpdateMerchDesignMutation,
} from "@/lib/soundkit-api";
import type {
  useMerchDesignsQuery,
  MerchCatalogResponse,
  MerchDesign,
} from "@/lib/soundkit-api";

type MerchDesignsQuery = ReturnType<typeof useMerchDesignsQuery>;

interface PhysicalReleaseRow {
  readonly id: string;
  readonly kunakiProductId: null | string;
  readonly mediaFormat: string;
  readonly retailPriceCents: number;
  readonly status: string;
  readonly title: string;
}

const STATUS_LABEL_TO_VALUE = new Map<string, MerchProductStatusFilter>(
    MERCH_PRODUCT_STATUS_OPTIONS.map((value) => [
      MERCH_PRODUCT_STATUS_FILTER_LABELS[value],
      value,
    ])
  ),
  TYPE_LABEL_TO_VALUE = new Map<string, MerchProductTypeFilter>(
    MERCH_PRODUCT_TYPE_OPTIONS.map((value) => [
      MERCH_PRODUCT_TYPE_FILTER_LABELS[value],
      value,
    ])
  );

/**
 * Your products view: merch designs and physical releases in one searchable,
 * filterable, paginated list with per-product actions.
 */
export function MerchProductsView({
  catalog,
  designsQuery,
  onCreate,
  onReview,
  signedIn,
  theme,
}: {
  readonly catalog: MerchCatalogResponse | undefined;
  readonly designsQuery: MerchDesignsQuery;
  readonly onCreate: () => void;
  readonly onReview: (design: MerchDesign) => void;
  readonly signedIn: boolean;
  readonly theme: CreationTheme;
}) {
  const physicalQuery = usePhysicalReleasesQuery(signedIn),
    updateDesignMutation = useUpdateMerchDesignMutation(),
    archiveDesignMutation = useDeleteMerchDesignMutation(),
    [search, setSearch] = useState(""),
    [status, setStatus] = useState<MerchProductStatusFilter>("all"),
    [type, setType] = useState<MerchProductTypeFilter>("all"),
    [page, setPage] = useState(1),
    [actionError, setActionError] = useState<null | string>(null),
    [busyDesignId, setBusyDesignId] = useState<null | string>(null);

  const designs = designsQuery.data ?? [],
    releases = (physicalQuery.data ?? []) as unknown as PhysicalReleaseRow[],
    rows = useMemo(
      () => buildMerchProductRows(designs, releases),
      [designs, releases]
    ),
    filtered = useMemo(
      () => filterMerchProductRows(rows, { search, status, type }),
      [rows, search, status, type]
    ),
    pagination = paginateMerchProductRows(filtered, page),
    loading = designsQuery.isLoading || physicalQuery.isLoading,
    hasError = designsQuery.isError || physicalQuery.isError;

  const setPublished = async (design: MerchDesign) => {
    setActionError(null);
    setBusyDesignId(design.id);
    try {
      await updateDesignMutation.mutateAsync({
        id: design.id,
        status: design.status === "published" ? "draft" : "published",
      });
      await designsQuery.refetch();
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    } catch (error) {
      setActionError(resolveMerchError(error));
    } finally {
      setBusyDesignId(null);
    }
  };

  const archive = async (design: MerchDesign) => {
    setActionError(null);
    setBusyDesignId(design.id);
    try {
      await archiveDesignMutation.mutateAsync(design.id);
      await designsQuery.refetch();
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    } catch (error) {
      setActionError(resolveMerchError(error));
    } finally {
      setBusyDesignId(null);
    }
  };

  const confirmArchive = (design: MerchDesign) => {
    Alert.alert(
      `Archive ${design.title}?`,
      "This removes the product from sale. It stays in your product list as archived.",
      [
        { style: "cancel", text: "Cancel" },
        {
          onPress: () => void archive(design),
          style: "destructive",
          text: "Archive product",
        },
      ]
    );
  };

  const clearFilters = () => {
    setSearch("");
    setStatus("all");
    setType("all");
    setPage(1);
  };

  return (
    <View style={styles.root}>
      <View style={styles.headingRow}>
        <Text style={[styles.heading, { color: theme.text }]}>Products</Text>
        <Text style={[styles.headingCount, { color: theme.mutedText }]}>
          {rows.length}
        </Text>
      </View>

      <MerchSearchField
        accessibilityLabel="Search your products"
        onChangeText={(value) => {
          setSearch(value);
          setPage(1);
        }}
        placeholder="Search products"
        theme={theme}
        value={search}
      />

      <View style={styles.filterRow}>
        <View style={styles.filterField}>
          <SelectField
            accessibilityLabel="Filter by status"
            compact
            onChange={(label) => {
              setStatus(STATUS_LABEL_TO_VALUE.get(label) ?? "all");
              setPage(1);
            }}
            options={MERCH_PRODUCT_STATUS_OPTIONS.map(
              (value) => MERCH_PRODUCT_STATUS_FILTER_LABELS[value]
            )}
            sheetTitle="Filter by status"
            value={MERCH_PRODUCT_STATUS_FILTER_LABELS[status]}
          />
        </View>
        <View style={styles.filterField}>
          <SelectField
            accessibilityLabel="Filter by product type"
            compact
            onChange={(label) => {
              setType(TYPE_LABEL_TO_VALUE.get(label) ?? "all");
              setPage(1);
            }}
            options={MERCH_PRODUCT_TYPE_OPTIONS.map(
              (value) => MERCH_PRODUCT_TYPE_FILTER_LABELS[value]
            )}
            sheetTitle="Filter by product type"
            value={MERCH_PRODUCT_TYPE_FILTER_LABELS[type]}
          />
        </View>
      </View>

      {actionError ? <ErrorBanner message={actionError} theme={theme} /> : null}

      {hasError ? (
        <View style={styles.errorBlock}>
          <ErrorBanner
            message="Some products couldn't load. Retry to see the full list."
            theme={theme}
          />
          <CreationButton
            fullWidth
            icon="refresh-outline"
            label="Try again"
            onPress={() => {
              if (designsQuery.isError) {
                void designsQuery.refetch();
              }
              if (physicalQuery.isError) {
                void physicalQuery.refetch();
              }
            }}
            theme={theme}
            variant="secondary"
          />
        </View>
      ) : null}

      {loading ? (
        <LoadingRow label="Loading products" theme={theme} />
      ) : filtered.length > 0 ? (
        <View style={styles.cardList}>
          {pagination.visible.map((row) => (
            <MerchProductRowCard
              busy={busyDesignId === row.design?.id}
              catalog={catalog}
              key={row.id}
              onArchive={confirmArchive}
              onPublish={(design) => void setPublished(design)}
              onReview={onReview}
              row={row}
              theme={theme}
            />
          ))}
        </View>
      ) : hasError ? null : (
        <View
          style={[
            styles.emptyCard,
            { backgroundColor: theme.card, borderColor: theme.border },
          ]}
        >
          <View style={[styles.emptyIcon, { backgroundColor: theme.muted }]}>
            <Ionicons color={theme.primary} name="cube-outline" size={26} />
          </View>
          <Text style={[styles.emptyTitle, { color: theme.text }]}>
            {rows.length > 0
              ? "No matching products"
              : "Your next drop starts here"}
          </Text>
          <Text style={[styles.emptyText, { color: theme.mutedText }]}>
            {rows.length > 0
              ? "Try another search or change your filters."
              : "From the first tee to a physical release, give your fans a new way to be part of your music."}
          </Text>
          <CreationButton
            fullWidth
            icon="arrow-forward-circle-outline"
            label={
              rows.length > 0 ? "Clear filters" : "Create your first product"
            }
            onPress={rows.length > 0 ? clearFilters : onCreate}
            theme={theme}
          />
        </View>
      )}

      {filtered.length > 0 && !loading ? (
        <View style={styles.paginationRow}>
          <Text style={[styles.paginationText, { color: theme.mutedText }]}>
            {`${pagination.start} to ${pagination.end} of ${filtered.length} products`}
          </Text>
          <View style={styles.paginationControls}>
            <Pressable
              accessibilityLabel="Previous page"
              accessibilityRole="button"
              accessibilityState={{ disabled: pagination.page === 1 }}
              disabled={pagination.page === 1}
              onPress={() => setPage(pagination.page - 1)}
              style={[
                styles.pageButton,
                {
                  backgroundColor: theme.card,
                  borderColor: theme.border,
                  opacity: pagination.page === 1 ? 0.4 : 1,
                },
              ]}
            >
              <Ionicons color={theme.text} name="chevron-back" size={16} />
            </Pressable>
            <Text style={[styles.paginationText, { color: theme.mutedText }]}>
              {`${pagination.page} / ${pagination.pages}`}
            </Text>
            <Pressable
              accessibilityLabel="Next page"
              accessibilityRole="button"
              accessibilityState={{
                disabled: pagination.page === pagination.pages,
              }}
              disabled={pagination.page === pagination.pages}
              onPress={() => setPage(pagination.page + 1)}
              style={[
                styles.pageButton,
                {
                  backgroundColor: theme.card,
                  borderColor: theme.border,
                  opacity: pagination.page === pagination.pages ? 0.4 : 1,
                },
              ]}
            >
              <Ionicons color={theme.text} name="chevron-forward" size={16} />
            </Pressable>
          </View>
        </View>
      ) : null}
    </View>
  );
}

function MerchProductRowCard({
  busy,
  catalog,
  onArchive,
  onPublish,
  onReview,
  row,
  theme,
}: {
  readonly busy: boolean;
  readonly catalog: MerchCatalogResponse | undefined;
  readonly onArchive: (design: MerchDesign) => void;
  readonly onPublish: (design: MerchDesign) => void;
  readonly onReview: (design: MerchDesign) => void;
  readonly row: MerchProductRow<MerchDesign, PhysicalReleaseRow>;
  readonly theme: CreationTheme;
}) {
  const { design } = row,
    { physical } = row,
    mockupsQuery = useMerchMockupsQuery(design?.id ?? null),
    mockupImage = design
      ? mockupsQuery.data?.find(
          (mockup) => mockup.status === "completed" && mockup.mockupUrl
        )?.mockupUrl
      : null,
    thumb = resolveApiUrl(mockupImage ?? design?.designFileUrl ?? null),
    product = design
      ? catalog?.products.find(
          (entry) => entry.id === design.printfulCatalogProductId
        )
      : undefined,
    publishAction = design ? merchDesignPublishAction(design) : null,
    meta = physical
      ? merchMediaFormatLabel(physical.mediaFormat)
      : `Print on demand${
          design?.mockupCount
            ? ` · ${design.readyMockupCount}/${design.mockupCount} mockups ready`
            : ""
        }`;

  return (
    <View
      style={[
        styles.card,
        { backgroundColor: theme.card, borderColor: theme.border },
      ]}
    >
      <View style={styles.cardHeader}>
        <View
          style={[
            styles.thumb,
            { backgroundColor: theme.muted, borderColor: theme.border },
          ]}
        >
          {thumb ? (
            <Image
              contentFit="cover"
              source={{ uri: thumb }}
              style={styles.thumbImage}
            />
          ) : (
            <Ionicons
              color={theme.mutedText}
              name={physical ? "disc-outline" : "shirt-outline"}
              size={24}
            />
          )}
        </View>
        <View style={styles.cardText}>
          <Text
            numberOfLines={2}
            style={[styles.cardTitle, { color: theme.text }]}
          >
            {row.title}
          </Text>
          <Text style={[styles.cardMeta, { color: theme.mutedText }]}>
            {meta}
            {product ? ` · ${product.name}` : ""}
          </Text>
          {physical && !physical.kunakiProductId ? (
            <Text style={[styles.setupText, { color: "#E05D4D" }]}>
              Setup required: link a physical product in your project.
            </Text>
          ) : null}
        </View>
        <View style={styles.cardSide}>
          <MerchStatusPill
            color={statusColor(row.status)}
            label={merchDesignStatusLabel(row.status)}
          />
          <Text style={[styles.cardPrice, { color: theme.text }]}>
            {formatMerchPrice(row.priceCents)}
          </Text>
        </View>
      </View>

      {design && publishAction ? (
        <View style={styles.actionRow}>
          <View style={styles.actionButton}>
            <CreationButton
              disabled={busy}
              fullWidth
              icon="eye-outline"
              label="Review product"
              onPress={() => onReview(design)}
              theme={theme}
              variant="secondary"
            />
          </View>
          <View style={styles.actionButton}>
            <CreationButton
              disabled={busy || !publishAction.canTogglePublish}
              fullWidth
              icon={
                publishAction.label === "Unpublish"
                  ? "cloud-offline-outline"
                  : "cloud-done-outline"
              }
              label={publishAction.label}
              loading={busy}
              onPress={() => onPublish(design)}
              theme={theme}
              variant={
                publishAction.label === "Publish" ? "primary" : "secondary"
              }
            />
          </View>
          <View style={styles.actionButton}>
            <CreationButton
              disabled={busy || !publishAction.canArchive}
              fullWidth
              icon="archive-outline"
              label="Archive product"
              onPress={() => onArchive(design)}
              theme={theme}
              variant="danger"
            />
          </View>
        </View>
      ) : (
        <CreationButton
          fullWidth
          icon="arrow-forward-circle-outline"
          label="Open in projects"
          onPress={() => {
            router.push("/dashboard/music/projects" as never);
          }}
          theme={theme}
          variant="secondary"
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  actionButton: { flexBasis: 130, flexGrow: 1 },
  actionRow: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  card: { borderRadius: 16, borderWidth: 1, gap: 12, padding: 14 },
  cardHeader: { alignItems: "flex-start", flexDirection: "row", gap: 12 },
  cardList: { gap: 12 },
  cardMeta: { fontSize: 11.5, fontWeight: "500", lineHeight: 16 },
  cardPrice: { fontSize: 14, fontWeight: "800" },
  cardSide: { alignItems: "flex-end", gap: 6 },
  cardText: { flex: 1, gap: 2 },
  cardTitle: { fontSize: 15, fontWeight: "800", letterSpacing: -0.2 },
  emptyCard: {
    alignItems: "center",
    borderRadius: 18,
    borderWidth: 1,
    gap: 10,
    paddingHorizontal: 22,
    paddingVertical: 36,
  },
  emptyIcon: {
    alignItems: "center",
    borderRadius: 999,
    height: 56,
    justifyContent: "center",
    width: 56,
  },
  emptyText: {
    fontSize: 12.5,
    fontWeight: "500",
    lineHeight: 18,
    textAlign: "center",
  },
  emptyTitle: { fontSize: 17, fontWeight: "800", textAlign: "center" },
  errorBlock: { gap: 8 },
  filterField: { flex: 1 },
  filterRow: { flexDirection: "row", gap: 10 },
  heading: { fontSize: 20, fontWeight: "800", letterSpacing: -0.3 },
  headingCount: { fontSize: 13, fontWeight: "600" },
  headingRow: { alignItems: "baseline", flexDirection: "row", gap: 8 },
  pageButton: {
    alignItems: "center",
    borderRadius: 999,
    borderWidth: 1,
    height: 34,
    justifyContent: "center",
    width: 34,
  },
  paginationControls: { alignItems: "center", flexDirection: "row", gap: 10 },
  paginationRow: {
    alignItems: "center",
    flexDirection: "row",
    justifyContent: "space-between",
  },
  paginationText: { fontSize: 12.5, fontWeight: "600" },
  root: { gap: 14 },
  setupText: { fontSize: 11.5, fontWeight: "600", lineHeight: 16 },
  thumb: {
    alignItems: "center",
    borderRadius: 12,
    borderWidth: 1,
    height: 64,
    justifyContent: "center",
    overflow: "hidden",
    width: 64,
  },
  thumbImage: { height: "100%", width: "100%" },
});
