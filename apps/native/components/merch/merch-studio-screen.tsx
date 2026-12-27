/* oxlint-disable one-var, sort-vars, complexity, react/purity, react/set-state-in-effect, react-hooks/exhaustive-deps, no-void, no-nested-ternary, react/todo, react/preserve-manual-memoization */
/* eslint-disable one-var, sort-vars, complexity, react/purity, react/set-state-in-effect, react-hooks/exhaustive-deps, no-void, no-nested-ternary, react/todo, react/preserve-manual-memoization */
import { Ionicons } from "@expo/vector-icons";
import * as Haptics from "expo-haptics";
import { Image } from "expo-image";
import * as ImagePicker from "expo-image-picker";
import { Stack } from "expo-router";
import type { ComponentProps } from "react";
import { useMemo, useRef, useState } from "react";
import {
  Alert,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { Container } from "@/components/container";
import {
  CheckRow,
  CreationButton,
  CreationPageHeader,
  CreationTextField,
  EmptyNote,
  ErrorBanner,
  FieldLabel,
  InfoBanner,
  LoadingRow,
  StepFooter,
  SummaryRow,
  useCreationTheme,
} from "@/components/creation/creation-controls";
import type { CreationTheme } from "@/components/creation/creation-controls";
import { SelectField } from "@/components/creation/select-field";
import { StepAccordion } from "@/components/creation/step-accordion";
import type { StepAccordionItem } from "@/components/creation/step-accordion";
import { authClient } from "@/lib/auth-client";
import {
  MAX_MERCH_ARTWORK_BYTES,
  MAX_MERCH_ARTWORK_SIDE,
  MERCH_PRODUCT_CATEGORIES,
  MIN_MERCH_PRICE_CENTS,
  buildMerchDesignPayload,
  filterMerchCatalog,
  formatMerchPrice,
  isPublishedMerchDesign,
  merchBaseCostCents,
  merchCategory,
  merchDesignStatusLabel,
  merchPlacementLabels,
  merchPrintAreaLabel,
  merchVariantColors,
  merchVariantSizes,
  parsePriceToCents,
  supportedPrintAreas,
  validateMerchDesign,
  variantsForProduct,
} from "@/lib/merch-protocol";
import type {
  MerchDesignFormInput,
  MerchPrintArea,
  MerchProductCategory,
  MerchProductLike,
} from "@/lib/merch-protocol";
import {
  NativeApiError,
  resolveApiUrl,
  useCreateMerchDesignMutation,
  useDashboardProjectsQuery,
  useDashboardTracksQuery,
  useDeleteMerchDesignMutation,
  useMerchCatalogQuery,
  useMerchDesignsQuery,
  useMerchMockupsQuery,
  useRetryMerchMockupsMutation,
  useUpdateMerchDesignMutation,
} from "@/lib/soundkit-api";
import type {
  MerchCatalogProduct,
  MerchCatalogVariant,
  MerchDesign,
  MerchMockup,
} from "@/lib/soundkit-api";
import { resolveFileSize, uploadTrackFile } from "@/lib/track-upload";
import { formatFileSize } from "@/lib/track-upload-protocol";

type MerchStepId =
  | "type"
  | "product"
  | "details"
  | "artwork"
  | "price"
  | "review";

type IoniconName = ComponentProps<typeof Ionicons>["name"];

const PRODUCT_TYPE_META = {
  Accessories: {
    description: "Hats, bags, socks, and more",
    icon: "bag-handle-outline",
    tint: "rgba(245, 158, 11, 0.16)",
  },
  Apparel: {
    description: "Tees, hoodies, and everyday wear",
    icon: "shirt-outline",
    tint: "rgba(184, 163, 255, 0.2)",
  },
  "Home & living": {
    description: "Mugs, posters, and room essentials",
    icon: "home-outline",
    tint: "rgba(52, 211, 153, 0.16)",
  },
} satisfies Record<
  MerchProductCategory,
  { description: string; icon: IoniconName; tint: string }
>;

interface PickedArtwork {
  readonly height: number;
  readonly mimeType: string;
  readonly name: string;
  readonly size: number;
  readonly uri: string;
  readonly width: number;
}

const resolveSwatchColor = (colorCode: null | string | undefined): string => {
  const value = colorCode?.trim().replace(/^#/u, "") ?? "";
  return /^[\da-f]{6}$/iu.test(value) ? `#${value}` : "#8E8E93";
};

const STEP_IDS: readonly MerchStepId[] = [
    "type",
    "product",
    "details",
    "artwork",
    "price",
    "review",
  ],
  ARTWORK_STEP_INDEX = STEP_IDS.indexOf("artwork"),
  PRICE_STEP_INDEX = STEP_IDS.indexOf("price"),
  NONE_OPTION = "None",
  DUMMY_PRINT_AREA: MerchPrintArea = {
    dpi: 1,
    height: 100,
    placement: "front",
    technique: "dtg",
    width: 100,
  },
  statusColor = (status: string): string => {
    if (status === "published") {
      return "#34D399";
    }
    if (status === "ready") {
      return "#F5B942";
    }
    return "#9A9A9A";
  },
  merchProductLabelSafe = (product: MerchCatalogProduct) =>
    product.brand?.trim()
      ? `${product.name} (${product.brand.trim()})`
      : product.name,
  mockupStatusLabel = (mockup: MerchMockup) => {
    if (mockup.status === "completed") {
      return "Ready";
    }
    if (mockup.status === "failed") {
      return "Failed";
    }
    return "Preparing";
  },
  variantLabel = (variant: MerchCatalogVariant) => {
    const parts = [
      variant.name,
      variant.color && variant.color !== variant.name ? variant.color : null,
      variant.size,
    ].filter(Boolean);
    return parts.join(" · ") || variant.name;
  },
  normaliseMerchMessage = (message: string): string => {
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
  },
  resolveMerchError = (error: unknown): string => {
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

function MockupsPanel({
  design,
  onClose,
  onRetried,
  retrying,
  theme,
}: {
  readonly design: MerchDesign;
  readonly onClose: () => void;
  readonly onRetried: () => void;
  readonly retrying: boolean;
  readonly theme: CreationTheme;
}) {
  const mockupsQuery = useMerchMockupsQuery(design.id),
    mockups = mockupsQuery.data ?? [],
    readyCount = mockups.filter(
      (mockup) => mockup.status === "completed" && mockup.mockupUrl
    ).length,
    hasFailed = mockups.some((mockup) => mockup.status === "failed");

  return (
    <View
      style={[
        styles.mockupsPanel,
        { backgroundColor: theme.card, borderColor: theme.border },
      ]}
    >
      <View style={styles.mockupsHeader}>
        <Text style={[styles.mockupsTitle, { color: theme.text }]}>
          Mockups
          {mockups.length > 0
            ? ` · ${readyCount} of ${mockups.length} ready`
            : ""}
        </Text>
        <Pressable
          accessibilityLabel="Close mockups"
          accessibilityRole="button"
          hitSlop={8}
          onPress={onClose}
          style={styles.removeButton}
        >
          <Ionicons color={theme.mutedText} name="close" size={18} />
        </Pressable>
      </View>

      {mockupsQuery.isLoading ? (
        <LoadingRow label="Loading mockups" theme={theme} />
      ) : mockupsQuery.isError ? (
        <ErrorBanner
          message={resolveMerchError(mockupsQuery.error)}
          theme={theme}
        />
      ) : mockups.length === 0 ? (
        <EmptyNote
          message="No mockups have been generated yet."
          theme={theme}
        />
      ) : (
        <View style={styles.mockupGrid}>
          {mockups.map((mockup) => (
            <View
              key={mockup.id}
              style={[
                styles.mockupTile,
                { backgroundColor: theme.muted, borderColor: theme.border },
              ]}
            >
              {mockup.mockupUrl ? (
                <Image
                  contentFit="cover"
                  source={{
                    uri: resolveApiUrl(mockup.mockupUrl) ?? mockup.mockupUrl,
                  }}
                  style={styles.mockupImage}
                />
              ) : (
                <View style={styles.mockupPlaceholder}>
                  <Ionicons
                    color={
                      mockup.status === "failed" ? "#E05D4D" : theme.mutedText
                    }
                    name={
                      mockup.status === "failed"
                        ? "alert-circle-outline"
                        : "hourglass-outline"
                    }
                    size={22}
                  />
                </View>
              )}
              <Text
                style={[
                  styles.mockupStatus,
                  {
                    color:
                      mockup.status === "failed"
                        ? "#E05D4D"
                        : mockup.status === "completed"
                          ? "#34D399"
                          : theme.mutedText,
                  },
                ]}
              >
                {mockupStatusLabel(mockup)}
              </Text>
            </View>
          ))}
        </View>
      )}

      {hasFailed ? (
        <CreationButton
          disabled={retrying}
          fullWidth
          icon="refresh-outline"
          label={retrying ? "Retrying..." : "Retry Failed Mockups"}
          loading={retrying}
          onPress={onRetried}
          theme={theme}
          variant="secondary"
        />
      ) : null}
    </View>
  );
}

/** Dashboard merch studio: create a print design, review mockups, and publish. */
export function MerchStudioScreen() {
  const { theme } = useCreationTheme(),
    insets = useSafeAreaInsets(),
    { data: session } = authClient.useSession(),
    signedIn = Boolean(session?.user),
    catalogQuery = useMerchCatalogQuery(signedIn),
    designsQuery = useMerchDesignsQuery(signedIn),
    projectsQuery = useDashboardProjectsQuery(signedIn),
    tracksQuery = useDashboardTracksQuery(signedIn),
    createDesignMutation = useCreateMerchDesignMutation(),
    updateDesignMutation = useUpdateMerchDesignMutation(),
    deleteDesignMutation = useDeleteMerchDesignMutation(),
    retryMockupsMutation = useRetryMerchMockupsMutation();

  const scrollRef = useRef<ScrollView>(null);

  const [lastStepNumber, setLastStepNumber] = useState(1),
    [step, setStep] = useState<null | MerchStepId>("type"),
    [productType, setProductType] = useState<MerchProductCategory | null>(null),
    [catalogSearch, setCatalogSearch] = useState(""),
    [detailProductId, setDetailProductId] = useState<null | string>(null),
    [productId, setProductId] = useState(""),
    [title, setTitle] = useState(""),
    [description, setDescription] = useState(""),
    [projectLabel, setProjectLabel] = useState(NONE_OPTION),
    [trackLabel, setTrackLabel] = useState(NONE_OPTION),
    [printAreaLabel, setPrintAreaLabel] = useState(""),
    [artwork, setArtwork] = useState<PickedArtwork | null>(null),
    [uploadedArtwork, setUploadedArtwork] = useState<{
      readonly objectKey: string;
    } | null>(null),
    [priceDollars, setPriceDollars] = useState(""),
    [priceTouched, setPriceTouched] = useState(false),
    [variantIds, setVariantIds] = useState<string[]>([]),
    [formError, setFormError] = useState<null | string>(null),
    [errorStepId, setErrorStepId] = useState<null | MerchStepId>(null),
    [actionError, setActionError] = useState<null | string>(null),
    [isSubmitting, setIsSubmitting] = useState(false),
    [publishStage, setPublishStage] = useState(""),
    [uploadPercent, setUploadPercent] = useState<null | number>(null),
    [busyDesignId, setBusyDesignId] = useState<null | string>(null),
    [expandedDesignId, setExpandedDesignId] = useState<null | string>(null);

  const catalog = catalogQuery.data,
    products = useMemo(
      () =>
        (catalog?.products ?? []).filter(
          (product) =>
            !product.isDiscontinued &&
            supportedPrintAreas(product as MerchProductLike).length > 0
        ),
      [catalog]
    ),
    variants = useMemo(() => catalog?.variants ?? [], [catalog]),
    categoryCounts = useMemo(() => {
      const counts: Record<MerchProductCategory, number> = {
        Accessories: 0,
        Apparel: 0,
        "Home & living": 0,
      };
      for (const product of products) {
        counts[merchCategory(product)] += 1;
      }
      return counts;
    }, [products]),
    filteredProducts = useMemo(
      () =>
        filterMerchCatalog(products, {
          category: productType,
          search: catalogSearch,
        }),
      [catalogSearch, productType, products]
    ),
    detailProduct: MerchCatalogProduct | undefined = detailProductId
      ? products.find((product) => product.id === detailProductId)
      : undefined,
    detailVariants = useMemo(
      () =>
        detailProduct ? variantsForProduct(variants, detailProduct.id) : [],
      [detailProduct, variants]
    ),
    selectedProduct: MerchCatalogProduct | undefined = products.find(
      (product) => product.id === productId
    ),
    resolvedProductId = selectedProduct?.id ?? "",
    printAreas = useMemo(
      () =>
        supportedPrintAreas(selectedProduct as MerchProductLike | undefined),
      [selectedProduct]
    ),
    resolvedPrintArea: MerchPrintArea | null =
      printAreas.find((area) => merchPrintAreaLabel(area) === printAreaLabel) ??
      printAreas[0] ??
      null,
    resolvedPrintAreaLabel = resolvedPrintArea
      ? merchPrintAreaLabel(resolvedPrintArea)
      : "",
    productVariants = useMemo(
      () => variantsForProduct(variants, resolvedProductId),
      [resolvedProductId, variants]
    ),
    productMinCents = Math.max(
      MIN_MERCH_PRICE_CENTS,
      selectedProduct?.retailMinCents ?? MIN_MERCH_PRICE_CENTS
    ),
    productMaxCents = selectedProduct?.retailMaxCents ?? 0,
    defaultPriceDollars = (productMinCents / 100).toFixed(2),
    resolvedPriceDollars = priceTouched ? priceDollars : defaultPriceDollars,
    designs = designsQuery.data ?? [],
    projects = projectsQuery.data ?? [],
    tracks = tracksQuery.data ?? [],
    projectOptions = useMemo(
      () => [NONE_OPTION, ...projects.map((project) => project.title)],
      [projects]
    ),
    trackOptions = useMemo(
      () => [NONE_OPTION, ...tracks.map((track) => track.title)],
      [tracks]
    ),
    selectedProject = projects.find(
      (project) => project.title === projectLabel
    ),
    selectedTrack = tracks.find((track) => track.title === trackLabel),
    stepIndex = step ? STEP_IDS.indexOf(step) : -1,
    stepNumber = stepIndex >= 0 ? stepIndex + 1 : lastStepNumber,
    artworkInput = artwork
      ? {
          height: artwork.height,
          objectKey: uploadedArtwork?.objectKey ?? "pending",
          width: artwork.width,
        }
      : null,
    formInput: MerchDesignFormInput = {
      artwork: artworkInput,
      description,
      placement: resolvedPrintArea?.placement ?? "",
      priceDollars: resolvedPriceDollars,
      printArea: resolvedPrintArea,
      productId: resolvedProductId,
      projectId: selectedProject?.id,
      retailMaxCents: productMaxCents,
      retailMinCents: productMinCents,
      technique: resolvedPrintArea?.technique ?? "dtg",
      title,
      trackId: selectedTrack?.id,
      variantIds,
    };

  const clearError = () => {
    setFormError(null);
    setErrorStepId(null);
  };

  const failWith = (stepId: MerchStepId, message: string) => {
    setErrorStepId(stepId);
    setFormError(message);
    setStep(stepId);
  };

  const handleStepChange = (nextStep: null | string) => {
    if (isSubmitting) {
      return;
    }
    if (nextStep) {
      clearError();
      const nextIndex = STEP_IDS.indexOf(nextStep as MerchStepId);
      if (nextIndex !== -1) {
        setLastStepNumber(nextIndex + 1);
      }
    }
    setStep(nextStep as null | MerchStepId);
  };

  const goToStep = (nextStep: MerchStepId) => {
    clearError();
    const nextIndex = STEP_IDS.indexOf(nextStep);
    if (nextIndex !== -1) {
      setLastStepNumber(nextIndex + 1);
    }
    setStep(nextStep);
  };

  const validateThrough = (from: MerchStepId): boolean => {
    const fromIndex = STEP_IDS.indexOf(from),
      probeInput: MerchDesignFormInput = {
        ...formInput,
        artwork:
          fromIndex >= ARTWORK_STEP_INDEX
            ? artworkInput
            : { height: 100, objectKey: "placeholder", width: 100 },
        priceDollars:
          fromIndex >= PRICE_STEP_INDEX
            ? resolvedPriceDollars
            : (productMinCents / 100).toFixed(2),
        printArea:
          fromIndex >= ARTWORK_STEP_INDEX
            ? resolvedPrintArea
            : DUMMY_PRINT_AREA,
        variantIds:
          fromIndex >= PRICE_STEP_INDEX ? variantIds : ["placeholder"],
      },
      issue = validateMerchDesign(probeInput);

    if (issue) {
      const issueIndex = STEP_IDS.indexOf(issue.stepId);
      if (issueIndex <= fromIndex) {
        failWith(issue.stepId, issue.message);
        return false;
      }
    }
    return true;
  };

  const advance = (from: MerchStepId, to: MerchStepId) => {
    if (from === "type" && !productType) {
      failWith("type", "Choose a product type.");
      return;
    }
    if (from === "product" && !selectedProduct) {
      failWith("product", "Choose a product blank.");
      return;
    }
    const fromIndex = STEP_IDS.indexOf(from);
    if (fromIndex >= STEP_IDS.indexOf("details") && !validateThrough(from)) {
      return;
    }
    clearError();
    const nextIndex = STEP_IDS.indexOf(to);
    if (nextIndex !== -1) {
      setLastStepNumber(nextIndex + 1);
    }
    setStep(to);
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
  };

  const chooseProductType = (nextType: MerchProductCategory) => {
    setProductType(nextType);
    setCatalogSearch("");
    setDetailProductId(null);
    if (selectedProduct && merchCategory(selectedProduct) !== nextType) {
      setProductId("");
      setPrintAreaLabel("");
      setVariantIds([]);
      setPriceTouched(false);
      setUploadedArtwork(null);
    }
    goToStep("product");
    void Haptics.selectionAsync();
  };

  const selectProduct = (product: MerchCatalogProduct) => {
    setProductId(product.id);
    setPrintAreaLabel("");
    setVariantIds(
      variantsForProduct(variants, product.id).map((variant) => variant.id)
    );
    setPriceTouched(false);
    setUploadedArtwork(null);
    setDetailProductId(null);
    goToStep("details");
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
  };

  const pickArtwork = async () => {
    if (isSubmitting) {
      return;
    }
    try {
      const result = await ImagePicker.launchImageLibraryAsync({
        allowsEditing: false,
        mediaTypes: ["images"],
        quality: 1,
        selectionLimit: 1,
      });
      if (result.canceled || !result.assets?.[0]) {
        return;
      }
      const [asset] = result.assets,
        fileName = asset.fileName || `artwork-${Date.now()}.jpg`,
        lowerName = fileName.toLowerCase(),
        isPng = asset.mimeType === "image/png" || lowerName.endsWith(".png"),
        isJpeg =
          asset.mimeType === "image/jpeg" || /\.(?:jpe?g)$/u.test(lowerName),
        size = resolveFileSize(asset.uri, asset.fileSize ?? undefined);

      if (!isPng && !isJpeg) {
        failWith("artwork", "Use a PNG or JPEG image for your artwork.");
        return;
      }
      if (size > MAX_MERCH_ARTWORK_BYTES) {
        failWith(
          "artwork",
          "Artwork must be under 20 MB. Choose a smaller file."
        );
        return;
      }
      const width = asset.width ?? 0,
        height = asset.height ?? 0;
      if (
        width <= 0 ||
        height <= 0 ||
        width > MAX_MERCH_ARTWORK_SIDE ||
        height > MAX_MERCH_ARTWORK_SIDE
      ) {
        failWith(
          "artwork",
          "Use artwork smaller than 30,000 pixels on each side."
        );
        return;
      }
      setArtwork({
        height,
        mimeType: isPng ? "image/png" : "image/jpeg",
        name: fileName,
        size,
        uri: asset.uri,
        width,
      });
      setUploadedArtwork(null);
      clearError();
      void Haptics.selectionAsync();
    } catch {
      failWith(
        "artwork",
        "Couldn't open your photo library. Check Photos access and try again."
      );
    }
  };

  const toggleVariant = (variantId: string) => {
    setVariantIds((current) =>
      current.includes(variantId)
        ? current.filter((entry) => entry !== variantId)
        : [...current, variantId]
    );
    clearError();
  };

  const resetForm = () => {
    setProductType(null);
    setProductId("");
    setCatalogSearch("");
    setDetailProductId(null);
    setTitle("");
    setDescription("");
    setProjectLabel(NONE_OPTION);
    setTrackLabel(NONE_OPTION);
    setArtwork(null);
    setUploadedArtwork(null);
    setPriceTouched(false);
    setPriceDollars("");
    setPrintAreaLabel("");
    setVariantIds([]);
    setLastStepNumber(1);
    clearError();
  };

  const saveDesign = async () => {
    if (!validateThrough("review") || !artwork) {
      return;
    }
    clearError();
    setActionError(null);
    setIsSubmitting(true);
    try {
      let objectKey = uploadedArtwork?.objectKey;
      if (!objectKey) {
        setPublishStage("Uploading artwork");
        setUploadPercent(0);
        const uploaded = await uploadTrackFile({
          file: {
            name: artwork.name,
            size: artwork.size,
            type: artwork.mimeType,
            uri: artwork.uri,
          },
          onProgress: (fraction) => {
            const clamped = Math.max(0.01, Math.min(1, fraction));
            setUploadPercent(Math.round(clamped * 100));
          },
          route: "media",
        });
        setUploadPercent(100);
        objectKey = uploaded.key;
        setUploadedArtwork({ objectKey });
      }

      setPublishStage("Saving design");
      const payload = buildMerchDesignPayload({
        ...formInput,
        artwork: {
          height: artwork.height,
          objectKey,
          width: artwork.width,
        },
      });
      await createDesignMutation.mutateAsync(payload as never);
      await designsQuery.refetch();
      resetForm();
      setStep(null);
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      Alert.alert(
        "Design saved",
        "Mockups are being prepared. Publish the design from Your Designs once they are ready."
      );
    } catch (error) {
      failWith("review", resolveMerchError(error));
    } finally {
      setIsSubmitting(false);
      setPublishStage("");
      setUploadPercent(null);
    }
  };

  const publishDesign = async (design: MerchDesign) => {
    setActionError(null);
    setBusyDesignId(design.id);
    try {
      await updateDesignMutation.mutateAsync({
        id: design.id,
        status: "published",
      });
      await designsQuery.refetch();
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    } catch (error) {
      setActionError(resolveMerchError(error));
    } finally {
      setBusyDesignId(null);
    }
  };

  const deleteDesign = async (design: MerchDesign) => {
    setActionError(null);
    setBusyDesignId(design.id);
    try {
      await deleteDesignMutation.mutateAsync(design.id);
      if (expandedDesignId === design.id) {
        setExpandedDesignId(null);
      }
      await designsQuery.refetch();
    } catch (error) {
      setActionError(resolveMerchError(error));
    } finally {
      setBusyDesignId(null);
    }
  };

  const confirmDeleteDesign = (design: MerchDesign) => {
    Alert.alert(
      "Delete design?",
      `${design.title} will be removed from your merch list.`,
      [
        { style: "cancel", text: "Keep Design" },
        {
          onPress: () => void deleteDesign(design),
          style: "destructive",
          text: "Delete Design",
        },
      ]
    );
  };

  const retryMockups = async (design: MerchDesign) => {
    setActionError(null);
    setBusyDesignId(design.id);
    try {
      await retryMockupsMutation.mutateAsync(design.id);
      await designsQuery.refetch();
    } catch (error) {
      setActionError(resolveMerchError(error));
    } finally {
      setBusyDesignId(null);
    }
  };

  const renderTypeStep = () => (
    <>
      {catalogQuery.isLoading ? (
        <LoadingRow label="Loading products" theme={theme} />
      ) : catalogQuery.isError ? (
        <ErrorBanner
          message={resolveMerchError(catalogQuery.error)}
          theme={theme}
        />
      ) : products.length === 0 ? (
        <InfoBanner
          message="No merch products are available right now. Try again later."
          theme={theme}
        />
      ) : (
        <>
          <Text style={[styles.stepIntro, { color: theme.mutedText }]}>
            Start with a product type, then pick a blank for your design.
          </Text>
          <View style={styles.typeList}>
            {MERCH_PRODUCT_CATEGORIES.map((category) => {
              const meta = PRODUCT_TYPE_META[category],
                selected = productType === category,
                count = categoryCounts[category];

              return (
                <Pressable
                  accessibilityLabel={`${category}, ${count} products`}
                  accessibilityRole="button"
                  accessibilityState={{ selected }}
                  key={category}
                  onPress={() => chooseProductType(category)}
                  style={({ pressed }) => [
                    styles.typeCard,
                    {
                      backgroundColor: theme.muted,
                      borderColor: selected ? theme.primary : theme.border,
                      opacity: pressed ? 0.85 : 1,
                    },
                  ]}
                >
                  <View
                    style={[styles.typeIcon, { backgroundColor: meta.tint }]}
                  >
                    <Ionicons
                      color={theme.primary}
                      name={meta.icon}
                      size={24}
                    />
                  </View>
                  <View style={styles.typeText}>
                    <Text style={[styles.typeTitle, { color: theme.text }]}>
                      {category}
                    </Text>
                    <Text
                      style={[
                        styles.typeDescription,
                        { color: theme.mutedText },
                      ]}
                    >
                      {meta.description}
                    </Text>
                    <Text
                      style={[styles.typeCount, { color: theme.mutedText }]}
                    >
                      {count} {count === 1 ? "product" : "products"}
                    </Text>
                  </View>
                  <Ionicons
                    color={selected ? theme.primary : theme.mutedText}
                    name={selected ? "checkmark-circle" : "chevron-forward"}
                    size={20}
                  />
                </Pressable>
              );
            })}
          </View>
        </>
      )}
      {errorStepId === "type" ? (
        <ErrorBanner message={formError} theme={theme} />
      ) : null}
    </>
  );

  const renderProductStep = () => (
    <>
      <View style={styles.catalogTopRow}>
        <Pressable
          accessibilityLabel="Change product type"
          accessibilityRole="button"
          onPress={() => goToStep("type")}
          style={({ pressed }) => [
            styles.catalogTypeChip,
            {
              backgroundColor: theme.muted,
              borderColor: theme.border,
              opacity: pressed ? 0.82 : 1,
            },
          ]}
        >
          <Ionicons color={theme.primary} name="swap-horizontal" size={14} />
          <Text style={[styles.catalogTypeText, { color: theme.primary }]}>
            {productType ?? "Choose type"}
          </Text>
        </Pressable>
        <Text style={[styles.catalogCount, { color: theme.mutedText }]}>
          {filteredProducts.length}{" "}
          {filteredProducts.length === 1 ? "product" : "products"}
        </Text>
      </View>

      <View
        style={[
          styles.searchField,
          { backgroundColor: theme.muted, borderColor: theme.border },
        ]}
      >
        <Ionicons color={theme.mutedText} name="search-outline" size={18} />
        <TextInput
          accessibilityLabel="Search products"
          autoCapitalize="none"
          autoCorrect={false}
          editable={!isSubmitting}
          onChangeText={setCatalogSearch}
          placeholder="Search products"
          placeholderTextColor={theme.mutedText}
          style={[styles.searchInput, { color: theme.text }]}
          value={catalogSearch}
        />
        {catalogSearch ? (
          <Pressable
            accessibilityLabel="Clear search"
            accessibilityRole="button"
            hitSlop={8}
            onPress={() => setCatalogSearch("")}
          >
            <Ionicons color={theme.mutedText} name="close-circle" size={18} />
          </Pressable>
        ) : null}
      </View>

      {filteredProducts.length === 0 ? (
        <>
          <EmptyNote
            message={
              products.length === 0
                ? "No merch products are available right now. Try again later."
                : "No products match this search. Try another name or category."
            }
            theme={theme}
          />
          {catalogSearch ? (
            <CreationButton
              fullWidth
              label="Clear search"
              onPress={() => setCatalogSearch("")}
              theme={theme}
              variant="secondary"
            />
          ) : null}
        </>
      ) : (
        <View style={styles.catalogGrid}>
          {filteredProducts.map((product) => {
            const available = variantsForProduct(variants, product.id),
              colors = merchVariantColors(available),
              image = resolveApiUrl(product.image),
              selected = product.id === resolvedProductId,
              minCents = Math.max(
                MIN_MERCH_PRICE_CENTS,
                product.retailMinCents
              );

            return (
              <Pressable
                accessibilityLabel={`${product.name}, retail ${formatMerchPrice(minCents)} to ${formatMerchPrice(product.retailMaxCents)}`}
                accessibilityRole="button"
                key={product.id}
                onPress={() => {
                  setDetailProductId(product.id);
                  void Haptics.selectionAsync();
                }}
                style={({ pressed }) => [
                  styles.catalogCard,
                  {
                    backgroundColor: theme.muted,
                    borderColor: selected ? theme.primary : theme.border,
                    opacity: pressed ? 0.86 : 1,
                  },
                ]}
              >
                <View
                  style={[
                    styles.catalogImageWrap,
                    { backgroundColor: theme.card },
                  ]}
                >
                  {image ? (
                    <Image
                      contentFit="contain"
                      source={{ uri: image }}
                      style={styles.catalogImage}
                    />
                  ) : (
                    <Ionicons
                      color={theme.mutedText}
                      name={PRODUCT_TYPE_META[merchCategory(product)].icon}
                      size={30}
                    />
                  )}
                  {selected ? (
                    <View
                      style={[
                        styles.catalogSelectedBadge,
                        { backgroundColor: theme.primary },
                      ]}
                    >
                      <Ionicons color="#FFFFFF" name="checkmark" size={12} />
                    </View>
                  ) : null}
                </View>
                <View style={styles.catalogCardText}>
                  <Text
                    numberOfLines={1}
                    style={[styles.catalogBrand, { color: theme.mutedText }]}
                  >
                    {product.brand?.trim() || merchCategory(product)}
                  </Text>
                  <Text
                    numberOfLines={2}
                    style={[styles.catalogName, { color: theme.text }]}
                  >
                    {product.name}
                  </Text>
                  <Text
                    numberOfLines={1}
                    style={[styles.catalogPrice, { color: theme.mutedText }]}
                  >
                    {formatMerchPrice(minCents)} to{" "}
                    {formatMerchPrice(product.retailMaxCents)}
                  </Text>
                  <Text
                    numberOfLines={1}
                    style={[styles.catalogMeta, { color: theme.mutedText }]}
                  >
                    {available.length > 0
                      ? `${colors.length} ${colors.length === 1 ? "color" : "colors"} · ${available.length} ${available.length === 1 ? "variant" : "variants"}`
                      : "Currently unavailable"}
                  </Text>
                </View>
              </Pressable>
            );
          })}
        </View>
      )}
      {errorStepId === "product" ? (
        <ErrorBanner message={formError} theme={theme} />
      ) : null}
    </>
  );

  const renderDetailsStep = () => {
    if (!selectedProduct) {
      return (
        <>
          <InfoBanner
            message="Choose a product blank to start your design."
            theme={theme}
          />
          <CreationButton
            fullWidth
            icon="shirt-outline"
            label="Choose a blank"
            onPress={() => goToStep("product")}
            theme={theme}
            variant="secondary"
          />
          {errorStepId === "details" ? (
            <ErrorBanner message={formError} theme={theme} />
          ) : null}
        </>
      );
    }

    const productImage = resolveApiUrl(selectedProduct.image),
      minCents = Math.max(
        MIN_MERCH_PRICE_CENTS,
        selectedProduct.retailMinCents
      );

    return (
      <>
        <View
          style={[
            styles.selectedProductCard,
            { backgroundColor: theme.muted, borderColor: theme.border },
          ]}
        >
          {productImage ? (
            <Image
              contentFit="contain"
              source={{ uri: productImage }}
              style={styles.selectedProductImage}
            />
          ) : (
            <View
              style={[
                styles.selectedProductImage,
                styles.designThumbFallback,
                { backgroundColor: theme.card },
              ]}
            >
              <Ionicons
                color={theme.mutedText}
                name={PRODUCT_TYPE_META[merchCategory(selectedProduct)].icon}
                size={22}
              />
            </View>
          )}
          <View style={styles.selectedProductText}>
            <Text style={[styles.catalogBrand, { color: theme.mutedText }]}>
              {selectedProduct.brand?.trim() || merchCategory(selectedProduct)}
            </Text>
            <Text
              numberOfLines={2}
              style={[styles.selectedProductName, { color: theme.text }]}
            >
              {selectedProduct.name}
            </Text>
            <Text style={[styles.helperText, { color: theme.mutedText }]}>
              Retail {formatMerchPrice(minCents)} to{" "}
              {formatMerchPrice(selectedProduct.retailMaxCents)}
            </Text>
          </View>
          <Pressable
            accessibilityLabel="Change product"
            accessibilityRole="button"
            hitSlop={8}
            onPress={() => goToStep("product")}
            style={styles.changeProductButton}
          >
            <Text style={[styles.changeProductText, { color: theme.primary }]}>
              Change
            </Text>
          </Pressable>
        </View>

        <CreationTextField
          editable={!isSubmitting}
          label="Design Name"
          maxLength={200}
          onChangeText={(value) => {
            setTitle(value);
            clearError();
          }}
          placeholder="e.g. Midnight Tour Tee"
          required
          theme={theme}
          value={title}
        />
        <CreationTextField
          editable={!isSubmitting}
          hint="Optional. Shown on the product page."
          label="Description (Optional)"
          maxLength={2000}
          multiline
          onChangeText={(value) => {
            setDescription(value);
            clearError();
          }}
          placeholder="Add a short note about this design"
          theme={theme}
          value={description}
        />

        <View style={styles.fieldBlock}>
          <FieldLabel theme={theme}>Linked Release (Optional)</FieldLabel>
          <SelectField
            accessibilityLabel="Linked release"
            disabled={isSubmitting || projects.length === 0}
            onChange={(value) => {
              setProjectLabel(value);
              clearError();
            }}
            options={projectOptions}
            sheetTitle="Choose a release"
            value={projectLabel}
          />
        </View>
        <View style={styles.fieldBlock}>
          <FieldLabel theme={theme}>Linked Track (Optional)</FieldLabel>
          <SelectField
            accessibilityLabel="Linked track"
            disabled={isSubmitting || tracks.length === 0}
            onChange={(value) => {
              setTrackLabel(value);
              clearError();
            }}
            options={trackOptions}
            sheetTitle="Choose a track"
            value={trackLabel}
          />
        </View>

        {errorStepId === "details" ? (
          <ErrorBanner message={formError} theme={theme} />
        ) : null}
        <StepFooter
          nextDisabled={products.length === 0}
          nextLabel="Next: Artwork"
          onNext={() => advance("details", "artwork")}
          theme={theme}
        />
      </>
    );
  };

  const renderArtworkStep = () => (
    <>
      <View style={styles.fieldBlock}>
        <FieldLabel required theme={theme}>
          Artwork
        </FieldLabel>
        {artwork ? (
          <View
            style={[
              styles.fileCard,
              { backgroundColor: theme.muted, borderColor: theme.border },
            ]}
          >
            <Image
              contentFit="cover"
              source={{ uri: artwork.uri }}
              style={styles.artworkThumb}
            />
            <View style={styles.fileText}>
              <Text
                numberOfLines={1}
                style={[styles.fileName, { color: theme.text }]}
              >
                {artwork.name}
              </Text>
              <Text style={[styles.fileMeta, { color: theme.mutedText }]}>
                {artwork.width} x {artwork.height} px ·{" "}
                {formatFileSize(artwork.size)}
              </Text>
            </View>
            <Pressable
              accessibilityLabel="Replace artwork"
              accessibilityRole="button"
              disabled={isSubmitting}
              hitSlop={8}
              onPress={() => void pickArtwork()}
              style={styles.removeButton}
            >
              <Ionicons
                color={theme.mutedText}
                name="swap-horizontal"
                size={18}
              />
            </Pressable>
          </View>
        ) : (
          <CreationButton
            disabled={isSubmitting}
            icon="cloud-upload-outline"
            label="Choose artwork"
            onPress={() => void pickArtwork()}
            theme={theme}
            variant="secondary"
          />
        )}
        <Text style={[styles.helperText, { color: theme.mutedText }]}>
          PNG or JPEG under 20 MB. Larger images print sharper.
        </Text>
      </View>

      <View style={styles.fieldBlock}>
        <FieldLabel required theme={theme}>
          Print Area
        </FieldLabel>
        <SelectField
          accessibilityLabel="Print area"
          disabled={isSubmitting || printAreas.length === 0}
          onChange={(value) => {
            setPrintAreaLabel(value);
            clearError();
          }}
          options={printAreas.map((area) => merchPrintAreaLabel(area))}
          placeholder="Choose a print area"
          sheetTitle="Choose print area"
          value={resolvedPrintAreaLabel}
        />
        {resolvedPrintArea ? (
          <Text style={[styles.helperText, { color: theme.mutedText }]}>
            Artwork needs at least {resolvedPrintArea.dpi} DPI at{" "}
            {Math.round(resolvedPrintArea.width)} x{" "}
            {Math.round(resolvedPrintArea.height)} px.
          </Text>
        ) : null}
      </View>

      {errorStepId === "artwork" ? (
        <ErrorBanner message={formError} theme={theme} />
      ) : null}
      <StepFooter
        nextLabel="Next: Price & Variants"
        onBack={() => advance("artwork", "details")}
        onNext={() => advance("artwork", "price")}
        theme={theme}
      />
    </>
  );

  const renderPriceStep = () => (
    <>
      <CreationTextField
        editable={!isSubmitting}
        hint={
          selectedProduct
            ? `Allowed range ${formatMerchPrice(productMinCents)} to ${formatMerchPrice(productMaxCents)}.`
            : undefined
        }
        keyboardType="decimal-pad"
        label="Retail Price (USD)"
        onChangeText={(value) => {
          setPriceDollars(value.replaceAll(/[^0-9.]/gu, ""));
          setPriceTouched(true);
          clearError();
        }}
        placeholder={defaultPriceDollars}
        required
        theme={theme}
        value={resolvedPriceDollars}
      />

      <View style={styles.fieldBlock}>
        <FieldLabel required theme={theme}>
          Variants ({variantIds.length} of {productVariants.length} selected)
        </FieldLabel>
        {productVariants.length === 0 ? (
          <EmptyNote
            message="No in-stock variants are available for this product."
            theme={theme}
          />
        ) : (
          <>
            <View style={styles.variantTools}>
              <Pressable
                accessibilityRole="button"
                onPress={() => {
                  setVariantIds(productVariants.map((variant) => variant.id));
                  clearError();
                }}
                style={styles.variantToolButton}
              >
                <Text
                  style={[styles.variantToolText, { color: theme.primary }]}
                >
                  Select all
                </Text>
              </Pressable>
              <Pressable
                accessibilityRole="button"
                onPress={() => {
                  setVariantIds([]);
                  clearError();
                }}
                style={styles.variantToolButton}
              >
                <Text
                  style={[styles.variantToolText, { color: theme.primary }]}
                >
                  Clear
                </Text>
              </Pressable>
            </View>
            <View
              style={[
                styles.variantList,
                { backgroundColor: theme.muted, borderColor: theme.border },
              ]}
            >
              {productVariants.map((variant) => (
                <CheckRow
                  checked={variantIds.includes(variant.id)}
                  key={variant.id}
                  label={variantLabel(variant)}
                  onToggle={() => toggleVariant(variant.id)}
                  theme={theme}
                />
              ))}
            </View>
          </>
        )}
      </View>

      {errorStepId === "price" ? (
        <ErrorBanner message={formError} theme={theme} />
      ) : null}
      <StepFooter
        nextLabel="Next: Review"
        onBack={() => advance("price", "artwork")}
        onNext={() => advance("price", "review")}
        theme={theme}
      />
    </>
  );

  const priceCents = parsePriceToCents(resolvedPriceDollars);

  const renderReviewStep = () => (
    <>
      <View
        style={[
          styles.summaryCard,
          { backgroundColor: theme.muted, borderColor: theme.border },
        ]}
      >
        <SummaryRow
          label="Design"
          theme={theme}
          value={title.trim() || "Untitled"}
        />
        <SummaryRow
          label="Product"
          theme={theme}
          value={
            selectedProduct ? merchProductLabelSafe(selectedProduct) : "None"
          }
        />
        <SummaryRow
          label="Print area"
          theme={theme}
          value={resolvedPrintAreaLabel || "None"}
        />
        <SummaryRow
          label="Artwork"
          theme={theme}
          value={
            artwork ? `${artwork.width} x ${artwork.height} px` : "Not added"
          }
        />
        <SummaryRow
          label="Price"
          theme={theme}
          value={priceCents ? formatMerchPrice(priceCents) : "Not set"}
        />
        <SummaryRow
          label="Variants"
          theme={theme}
          value={`${variantIds.length} selected`}
        />
        {projectLabel === NONE_OPTION ? null : (
          <SummaryRow label="Release" theme={theme} value={projectLabel} />
        )}
        {trackLabel === NONE_OPTION ? null : (
          <SummaryRow label="Track" theme={theme} value={trackLabel} />
        )}
      </View>

      <InfoBanner
        icon="images-outline"
        message="After saving, mockups are generated for each selected variant. Publish the design once they are ready."
        theme={theme}
      />

      {isSubmitting ? (
        <InfoBanner
          icon="cloud-upload-outline"
          message={
            publishStage === "Uploading artwork" && uploadPercent !== null
              ? `${publishStage} · ${uploadPercent}%`
              : `${publishStage || "Saving"}...`
          }
          theme={theme}
        />
      ) : null}

      {errorStepId === "review" ? (
        <ErrorBanner message={formError} theme={theme} />
      ) : null}

      <View style={styles.footerRow}>
        <View style={styles.footerBack}>
          <CreationButton
            disabled={isSubmitting}
            fullWidth
            label="Back"
            onPress={() => advance("review", "price")}
            theme={theme}
            variant="secondary"
          />
        </View>
        <View style={styles.footerNext}>
          <CreationButton
            disabled={isSubmitting || !artwork}
            fullWidth
            icon="checkmark-circle-outline"
            label={isSubmitting ? "Saving..." : "Save Design"}
            loading={isSubmitting}
            onPress={() => void saveDesign()}
            theme={theme}
          />
        </View>
      </View>
    </>
  );

  const renderStepContent = (stepId: string) => {
    if (stepId === "type") {
      return renderTypeStep();
    }
    if (stepId === "product") {
      return renderProductStep();
    }
    if (stepId === "details") {
      return renderDetailsStep();
    }
    if (stepId === "artwork") {
      return renderArtworkStep();
    }
    if (stepId === "price") {
      return renderPriceStep();
    }
    return renderReviewStep();
  };

  const stepItems: StepAccordionItem[] = [
    {
      completed: Boolean(productType),
      emptySubtitle: "Apparel, accessories, or home and living",
      icon: "grid-outline",
      id: "type",
      summary: productType,
      title: "Product Type",
    },
    {
      completed: Boolean(resolvedProductId),
      emptySubtitle: "Pick a blank from the catalog",
      icon: "shirt-outline",
      id: "product",
      summary: selectedProduct
        ? merchProductLabelSafe(selectedProduct)
        : productType
          ? `${filteredProducts.length} ${filteredProducts.length === 1 ? "option" : "options"}`
          : null,
      title: "Blank Product",
    },
    {
      completed: Boolean(title.trim() && resolvedProductId && selectedProduct),
      emptySubtitle: "Name, description, and optional links",
      icon: "create-outline",
      id: "details",
      summary:
        (title.trim() && selectedProduct
          ? `${title.trim()} · ${merchProductLabelSafe(selectedProduct)}`
          : null) || null,
      title: "Design Details",
    },
    {
      completed: Boolean(artwork && resolvedPrintArea),
      emptySubtitle: "Upload artwork and choose the print area",
      icon: "image-outline",
      id: "artwork",
      summary: artwork ? artwork.name : null,
      title: "Artwork",
    },
    {
      completed: Boolean(variantIds.length > 0 && priceCents),
      emptySubtitle: "Set a retail price and pick variants",
      icon: "pricetag-outline",
      id: "price",
      summary:
        priceCents && variantIds.length > 0
          ? `${formatMerchPrice(priceCents)} · ${variantIds.length} variants`
          : null,
      title: "Price & Variants",
    },
    {
      completed: false,
      emptySubtitle: "Check everything and save",
      icon: "checkmark-done-outline",
      id: "review",
      summary: null,
      title: "Review & Save",
    },
  ];

  const renderDesignCard = (design: MerchDesign) => {
    const busy = busyDesignId === design.id,
      published = isPublishedMerchDesign(design),
      archived = design.status === "archived",
      color = statusColor(design.status),
      canPublish = !published && !archived,
      mockupsReady = design.editorConfig
        ? design.mockupCount > 0 &&
          design.readyMockupCount >= design.mockupCount
        : design.readyMockupCount > 0,
      preparingMockups = canPublish && !mockupsReady,
      product = (catalog?.products ?? []).find(
        (entry) => entry.id === design.printfulCatalogProductId
      ),
      thumb = resolveApiUrl(design.designFileUrl),
      expanded = expandedDesignId === design.id;

    return (
      <View
        key={design.id}
        style={[
          styles.designCard,
          {
            backgroundColor: theme.muted,
            borderColor: expanded ? theme.primary : theme.border,
          },
        ]}
      >
        <View style={styles.designHeader}>
          {thumb ? (
            <Image
              contentFit="cover"
              source={{ uri: thumb }}
              style={styles.designThumb}
            />
          ) : (
            <View
              style={[
                styles.designThumb,
                styles.designThumbFallback,
                { backgroundColor: theme.card },
              ]}
            >
              <Ionicons
                color={theme.mutedText}
                name="shirt-outline"
                size={20}
              />
            </View>
          )}
          <View style={styles.designTitleBlock}>
            <Text
              numberOfLines={1}
              style={[styles.designTitle, { color: theme.text }]}
            >
              {design.title}
            </Text>
            <Text
              numberOfLines={1}
              style={[styles.designMeta, { color: theme.mutedText }]}
            >
              {formatMerchPrice(design.retailPriceCents)}
              {product ? ` · ${merchProductLabelSafe(product)}` : ""}
            </Text>
          </View>
          <View style={[styles.statusPill, { borderColor: color }]}>
            <Text style={[styles.statusText, { color }]}>
              {merchDesignStatusLabel(design.status)}
            </Text>
          </View>
        </View>

        {preparingMockups ? (
          <Text style={[styles.helperText, { color: theme.mutedText }]}>
            Mockups are still being prepared. Publish will unlock when they are
            ready.
          </Text>
        ) : null}

        <View style={styles.actionRow}>
          {canPublish ? (
            <View style={styles.actionButton}>
              <CreationButton
                disabled={busy || !mockupsReady}
                fullWidth
                icon="cloud-done-outline"
                label={busy ? "Working..." : "Publish"}
                loading={busy}
                onPress={() => void publishDesign(design)}
                theme={theme}
              />
            </View>
          ) : null}
          <View style={styles.actionButton}>
            <CreationButton
              fullWidth
              icon="images-outline"
              label={expanded ? "Hide Mockups" : "View Mockups"}
              onPress={() => {
                setExpandedDesignId(expanded ? null : design.id);
                void Haptics.selectionAsync();
              }}
              theme={theme}
              variant="secondary"
            />
          </View>
          <View style={styles.actionButton}>
            <CreationButton
              disabled={busy}
              fullWidth
              icon="trash-outline"
              label="Delete"
              onPress={() => confirmDeleteDesign(design)}
              theme={theme}
              variant="danger"
            />
          </View>
        </View>

        {expanded ? (
          <MockupsPanel
            design={design}
            onClose={() => setExpandedDesignId(null)}
            onRetried={() => void retryMockups(design)}
            retrying={busy}
            theme={theme}
          />
        ) : null}
      </View>
    );
  };

  const detailImage = resolveApiUrl(detailProduct?.image ?? null),
    detailColors = merchVariantColors(detailVariants),
    detailSizes = merchVariantSizes(detailVariants),
    detailPlacements = merchPlacementLabels(
      detailProduct as MerchProductLike | undefined
    ),
    detailBaseCost = merchBaseCostCents(detailVariants),
    detailAvailable = detailVariants.length > 0,
    detailPrintable = (detailProduct?.printAreas?.length ?? 0) > 0,
    detailCanContinue =
      Boolean(detailProduct) &&
      detailAvailable &&
      detailPrintable &&
      detailPlacements.length > 0,
    detailUnavailable = !detailAvailable,
    detailNoTemplate = !detailPrintable,
    detailNoPlacements = detailPlacements.length === 0,
    detailMinCents = Math.max(
      MIN_MERCH_PRICE_CENTS,
      detailProduct?.retailMinCents ?? MIN_MERCH_PRICE_CENTS
    );

  return (
    <>
      <Stack.Screen options={{ headerShown: false }} />
      <Container>
        <KeyboardAvoidingView
          behavior={Platform.OS === "ios" ? "padding" : undefined}
          style={styles.flex}
        >
          <ScrollView
            contentContainerStyle={styles.content}
            contentInsetAdjustmentBehavior="automatic"
            keyboardShouldPersistTaps="handled"
            ref={scrollRef}
            refreshControl={
              <RefreshControl
                onRefresh={() => {
                  void designsQuery.refetch();
                  void catalogQuery.refetch();
                }}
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
              stepLabel={`Step ${stepNumber} of ${STEP_IDS.length}`}
              subtitle="Design merch, review mockups, and publish to your store."
              theme={theme}
              title="Merch Studio"
            />

            {signedIn ? null : (
              <InfoBanner
                message="Sign in to create and manage merch designs."
                theme={theme}
              />
            )}

            {actionError ? (
              <ErrorBanner message={actionError} theme={theme} />
            ) : null}
            {designsQuery.isError ? (
              <ErrorBanner
                message={resolveMerchError(designsQuery.error)}
                theme={theme}
              />
            ) : null}

            <StepAccordion
              errorStepId={errorStepId ?? undefined}
              items={stepItems}
              onValueChange={handleStepChange}
              renderContent={renderStepContent}
              scrollRef={scrollRef}
              value={step}
            />

            <View style={styles.listBlock}>
              <Text style={[styles.sectionTitle, { color: theme.text }]}>
                Your Designs
              </Text>
              {designsQuery.isLoading ? (
                <LoadingRow label="Loading designs" theme={theme} />
              ) : designs.length === 0 ? (
                <EmptyNote
                  message="No designs yet. Create your first one above."
                  theme={theme}
                />
              ) : (
                <View style={styles.cardList}>
                  {designs.map((design) => renderDesignCard(design))}
                </View>
              )}
            </View>
          </ScrollView>
        </KeyboardAvoidingView>
      </Container>

      <Modal
        animationType="fade"
        onRequestClose={() => setDetailProductId(null)}
        statusBarTranslucent
        transparent
        visible={Boolean(detailProduct)}
      >
        <View style={styles.modalRoot}>
          <Pressable
            accessible={false}
            onPress={() => setDetailProductId(null)}
            style={styles.modalBackdrop}
          />
          {detailProduct ? (
            <View
              style={[
                styles.detailSheet,
                {
                  backgroundColor: theme.card,
                  borderColor: theme.border,
                  paddingBottom: Math.max(18, insets.bottom + 12),
                },
              ]}
            >
              <View
                style={[
                  styles.detailHeader,
                  { borderBottomColor: theme.border },
                ]}
              >
                <Text style={[styles.detailTitle, { color: theme.text }]}>
                  Product Details
                </Text>
                <Pressable
                  accessibilityLabel="Close product details"
                  accessibilityRole="button"
                  hitSlop={8}
                  onPress={() => setDetailProductId(null)}
                  style={[
                    styles.detailClose,
                    {
                      backgroundColor: theme.muted,
                      borderColor: theme.border,
                    },
                  ]}
                >
                  <Ionicons color={theme.mutedText} name="close" size={16} />
                </Pressable>
              </View>
              <ScrollView
                contentContainerStyle={styles.detailContent}
                showsVerticalScrollIndicator={false}
              >
                <View
                  style={[
                    styles.detailImageWrap,
                    { backgroundColor: theme.muted },
                  ]}
                >
                  {detailImage ? (
                    <Image
                      contentFit="contain"
                      source={{ uri: detailImage }}
                      style={styles.detailImage}
                    />
                  ) : (
                    <Ionicons
                      color={theme.mutedText}
                      name={
                        PRODUCT_TYPE_META[merchCategory(detailProduct)].icon
                      }
                      size={44}
                    />
                  )}
                </View>

                <Text style={[styles.catalogBrand, { color: theme.mutedText }]}>
                  {detailProduct.brand?.trim() || merchCategory(detailProduct)}
                </Text>
                <Text style={[styles.detailName, { color: theme.text }]}>
                  {detailProduct.name}
                </Text>
                <Text
                  style={[styles.detailDescription, { color: theme.mutedText }]}
                >
                  Made to order. Choose a blank and add your artwork.
                </Text>

                {detailColors.length > 0 ? (
                  <View style={styles.detailSection}>
                    <Text
                      style={[styles.detailLabel, { color: theme.mutedText }]}
                    >
                      Colors
                    </Text>
                    <View style={styles.swatchRow}>
                      {detailColors.map((entry) => (
                        <View
                          key={entry.color}
                          style={[
                            styles.swatchChip,
                            {
                              backgroundColor: theme.muted,
                              borderColor: theme.border,
                            },
                          ]}
                        >
                          <View
                            style={[
                              styles.swatchDot,
                              {
                                backgroundColor: resolveSwatchColor(
                                  entry.colorCode
                                ),
                                borderColor: theme.border,
                              },
                            ]}
                          />
                          <Text
                            style={[styles.swatchText, { color: theme.text }]}
                          >
                            {entry.color}
                          </Text>
                        </View>
                      ))}
                    </View>
                  </View>
                ) : null}

                {detailSizes.length > 0 ? (
                  <View style={styles.detailSection}>
                    <Text
                      style={[styles.detailLabel, { color: theme.mutedText }]}
                    >
                      Available sizes across colors
                    </Text>
                    <View style={styles.swatchRow}>
                      {detailSizes.map((size) => (
                        <View
                          key={size}
                          style={[
                            styles.sizeChip,
                            {
                              backgroundColor: theme.muted,
                              borderColor: theme.border,
                            },
                          ]}
                        >
                          <Text
                            style={[styles.swatchText, { color: theme.text }]}
                          >
                            {size}
                          </Text>
                        </View>
                      ))}
                    </View>
                  </View>
                ) : null}

                {detailPlacements.length > 0 ? (
                  <View style={styles.detailSection}>
                    <Text
                      style={[styles.detailLabel, { color: theme.mutedText }]}
                    >
                      Print placements
                    </Text>
                    <Text style={[styles.detailValue, { color: theme.text }]}>
                      {detailPlacements.join(" · ")}
                    </Text>
                  </View>
                ) : null}

                <View
                  style={[
                    styles.detailFooter,
                    { borderTopColor: theme.border },
                  ]}
                >
                  <Text style={[styles.detailPrice, { color: theme.text }]}>
                    Retail {formatMerchPrice(detailMinCents)} to{" "}
                    {formatMerchPrice(detailProduct.retailMaxCents)}
                  </Text>
                  {detailBaseCost ? (
                    <Text
                      style={[
                        styles.detailDescription,
                        { color: theme.mutedText },
                      ]}
                    >
                      Base cost from {formatMerchPrice(detailBaseCost)}. Set
                      your selling price later.
                    </Text>
                  ) : null}
                  <View style={styles.detailPerkRow}>
                    <Ionicons
                      color={theme.primary}
                      name="checkmark-circle"
                      size={16}
                    />
                    <Text style={[styles.detailValue, { color: theme.text }]}>
                      No minimum orders
                    </Text>
                  </View>
                  <CreationButton
                    disabled={!detailCanContinue}
                    fullWidth
                    icon="arrow-forward-circle-outline"
                    label="Continue with this product"
                    onPress={() => selectProduct(detailProduct)}
                    theme={theme}
                  />
                  {detailUnavailable ? (
                    <Text
                      style={[
                        styles.helperText,
                        { color: theme.mutedText, textAlign: "center" },
                      ]}
                    >
                      This product is currently out of stock.
                    </Text>
                  ) : null}
                  {detailNoTemplate ? (
                    <Text
                      style={[
                        styles.helperText,
                        { color: theme.mutedText, textAlign: "center" },
                      ]}
                    >
                      A supported print template is not available for this
                      product yet.
                    </Text>
                  ) : null}
                  {detailNoPlacements ? (
                    <Text
                      style={[
                        styles.helperText,
                        { color: theme.mutedText, textAlign: "center" },
                      ]}
                    >
                      Print placements are not available yet.
                    </Text>
                  ) : null}
                </View>
              </ScrollView>
            </View>
          ) : null}
        </View>
      </Modal>
    </>
  );
}

const styles = StyleSheet.create({
  actionButton: { flex: 1 },
  actionRow: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  artworkThumb: { borderRadius: 10, height: 48, width: 48 },
  cardList: { gap: 10 },
  catalogBrand: { fontSize: 11, fontWeight: "600", letterSpacing: 0.2 },
  catalogCard: {
    borderRadius: 16,
    borderWidth: 1,
    overflow: "hidden",
    width: "48.5%",
  },
  catalogCardText: { gap: 3, padding: 10 },
  catalogCount: { fontSize: 12, fontWeight: "700" },
  catalogGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 10,
  },
  catalogImage: { height: "100%", width: "100%" },
  catalogImageWrap: {
    alignItems: "center",
    aspectRatio: 1,
    justifyContent: "center",
    position: "relative",
    width: "100%",
  },
  catalogMeta: { fontSize: 10.5, fontWeight: "500" },
  catalogName: { fontSize: 13.5, fontWeight: "800", lineHeight: 18 },
  catalogPrice: { fontSize: 11.5, fontWeight: "600" },
  catalogSelectedBadge: {
    alignItems: "center",
    borderRadius: 999,
    height: 22,
    justifyContent: "center",
    position: "absolute",
    right: 8,
    top: 8,
    width: 22,
  },
  catalogTopRow: {
    alignItems: "center",
    flexDirection: "row",
    justifyContent: "space-between",
  },
  catalogTypeChip: {
    alignItems: "center",
    borderRadius: 999,
    borderWidth: 1,
    flexDirection: "row",
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 7,
  },
  catalogTypeText: { fontSize: 12.5, fontWeight: "700" },
  changeProductButton: { paddingVertical: 4 },
  changeProductText: { fontSize: 12.5, fontWeight: "700" },
  content: {
    gap: 16,
    paddingBottom: 56,
    paddingHorizontal: 20,
    paddingTop: 8,
  },
  designCard: {
    borderRadius: 16,
    borderWidth: 1,
    gap: 10,
    padding: 14,
  },
  designHeader: {
    alignItems: "center",
    flexDirection: "row",
    gap: 10,
  },
  designMeta: { fontSize: 12, fontWeight: "600", marginTop: 2 },
  designThumb: { borderRadius: 10, height: 44, width: 44 },
  designThumbFallback: { alignItems: "center", justifyContent: "center" },
  designTitle: { fontSize: 15, fontWeight: "800" },
  designTitleBlock: { flex: 1 },
  detailClose: {
    alignItems: "center",
    borderRadius: 999,
    borderWidth: 1,
    height: 32,
    justifyContent: "center",
    width: 32,
  },
  detailContent: { gap: 10, padding: 18, paddingBottom: 8 },
  detailDescription: { fontSize: 12.5, fontWeight: "500", lineHeight: 18 },
  detailFooter: { borderTopWidth: 1, gap: 10, marginTop: 4, paddingTop: 14 },
  detailHeader: {
    alignItems: "center",
    borderBottomWidth: StyleSheet.hairlineWidth,
    flexDirection: "row",
    justifyContent: "space-between",
    paddingBottom: 12,
    paddingHorizontal: 18,
    paddingTop: 14,
  },
  detailImage: { height: "100%", width: "100%" },
  detailImageWrap: {
    alignItems: "center",
    aspectRatio: 1,
    borderRadius: 18,
    justifyContent: "center",
    overflow: "hidden",
    width: "100%",
  },
  detailLabel: {
    fontSize: 11.5,
    fontWeight: "700",
    letterSpacing: 0.2,
    textTransform: "uppercase",
  },
  detailName: { fontSize: 20, fontWeight: "800", letterSpacing: -0.4 },
  detailPerkRow: { alignItems: "center", flexDirection: "row", gap: 6 },
  detailPrice: { fontSize: 16, fontWeight: "800" },
  detailSection: { gap: 8, marginTop: 4 },
  detailSheet: {
    borderTopLeftRadius: 26,
    borderTopRightRadius: 26,
    borderWidth: 1,
    maxHeight: "88%",
    overflow: "hidden",
  },
  detailTitle: { fontSize: 16, fontWeight: "800", letterSpacing: -0.2 },
  detailValue: { fontSize: 13, fontWeight: "600", lineHeight: 18 },
  fieldBlock: { gap: 10 },
  fileCard: {
    alignItems: "center",
    borderRadius: 16,
    borderWidth: 1,
    flexDirection: "row",
    gap: 12,
    padding: 12,
  },
  fileMeta: { fontSize: 11.5, fontWeight: "500", marginTop: 2 },
  fileName: { fontSize: 14, fontWeight: "700" },
  fileText: { flex: 1, gap: 1 },
  flex: { flex: 1 },
  footerBack: { flex: 0, minWidth: 96 },
  footerNext: { flex: 1 },
  footerRow: { flexDirection: "row", gap: 10 },
  helperText: { fontSize: 12, fontWeight: "500", lineHeight: 17 },
  listBlock: { gap: 10, marginTop: 8 },
  mockupGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
  },
  mockupImage: { aspectRatio: 1, width: "100%" },
  mockupPlaceholder: {
    alignItems: "center",
    aspectRatio: 1,
    justifyContent: "center",
    width: "100%",
  },
  mockupStatus: {
    fontSize: 10.5,
    fontWeight: "700",
    paddingHorizontal: 8,
    paddingVertical: 6,
  },
  mockupTile: {
    borderRadius: 12,
    borderWidth: 1,
    overflow: "hidden",
    width: "48%",
  },
  mockupsHeader: {
    alignItems: "center",
    flexDirection: "row",
    justifyContent: "space-between",
  },
  mockupsPanel: {
    borderRadius: 14,
    borderWidth: 1,
    gap: 10,
    padding: 12,
  },
  mockupsTitle: { fontSize: 13.5, fontWeight: "800" },
  modalBackdrop: {
    backgroundColor: "rgba(0, 0, 0, 0.55)",
    bottom: 0,
    left: 0,
    position: "absolute",
    right: 0,
    top: 0,
  },
  modalRoot: { flex: 1, justifyContent: "flex-end" },
  removeButton: {
    alignItems: "center",
    height: 32,
    justifyContent: "center",
    width: 32,
  },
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
  sectionTitle: { fontSize: 16, fontWeight: "800" },
  selectedProductCard: {
    alignItems: "center",
    borderRadius: 16,
    borderWidth: 1,
    flexDirection: "row",
    gap: 12,
    padding: 12,
  },
  selectedProductImage: {
    borderRadius: 12,
    height: 64,
    width: 56,
  },
  selectedProductName: { fontSize: 14.5, fontWeight: "800", lineHeight: 19 },
  selectedProductText: { flex: 1, gap: 1 },
  sizeChip: {
    borderRadius: 10,
    borderWidth: 1,
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  statusPill: {
    borderRadius: 999,
    borderWidth: 1,
    paddingHorizontal: 9,
    paddingVertical: 4,
  },
  statusText: { fontSize: 10.5, fontWeight: "800", letterSpacing: 0.4 },
  stepIntro: { fontSize: 13, fontWeight: "500", lineHeight: 19 },
  summaryCard: { borderRadius: 16, borderWidth: 1, gap: 10, padding: 14 },
  swatchChip: {
    alignItems: "center",
    borderRadius: 999,
    borderWidth: 1,
    flexDirection: "row",
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  swatchDot: { borderRadius: 999, borderWidth: 1, height: 14, width: 14 },
  swatchRow: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  swatchText: { fontSize: 12, fontWeight: "700" },
  typeCard: {
    alignItems: "center",
    borderRadius: 18,
    borderWidth: 1,
    flexDirection: "row",
    gap: 14,
    padding: 14,
  },
  typeCount: { fontSize: 11.5, fontWeight: "600" },
  typeDescription: { fontSize: 12.5, fontWeight: "500", lineHeight: 17 },
  typeIcon: {
    alignItems: "center",
    borderRadius: 14,
    height: 48,
    justifyContent: "center",
    width: 48,
  },
  typeList: { gap: 10 },
  typeText: { flex: 1, gap: 2 },
  typeTitle: { fontSize: 16, fontWeight: "800", letterSpacing: -0.2 },
  variantList: {
    borderRadius: 16,
    borderWidth: 1,
    gap: 4,
    padding: 12,
  },
  variantToolButton: { paddingVertical: 4 },
  variantToolText: { fontSize: 12.5, fontWeight: "700" },
  variantTools: {
    flexDirection: "row",
    gap: 16,
    justifyContent: "flex-end",
  },
});
