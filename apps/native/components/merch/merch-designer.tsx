/* oxlint-disable one-var, sort-vars, complexity, no-nested-ternary, no-void, react/purity, react/todo, react/preserve-manual-memoization, react-hooks/exhaustive-deps, unicorn/no-nested-ternary, unicorn/max-nested-calls, unicorn/no-negated-condition */
/* eslint-disable one-var, sort-vars, complexity, no-nested-ternary, no-void, react/purity, react/todo, react/preserve-manual-memoization, react-hooks/exhaustive-deps */
import { Ionicons } from "@expo/vector-icons";
import * as Haptics from "expo-haptics";
import { Image } from "expo-image";
import * as ImagePicker from "expo-image-picker";
import { useMemo, useRef, useState } from "react";
import {
  Alert,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import {
  CreationButton,
  CreationTextField,
  EmptyNote,
  ErrorBanner,
  FieldLabel,
  InfoBanner,
} from "@/components/creation/creation-controls";
import type { CreationTheme } from "@/components/creation/creation-controls";
import { SelectField } from "@/components/creation/select-field";
import { MerchEditorCanvas } from "@/components/merch/merch-editor-canvas";
import { MerchReviewStage } from "@/components/merch/merch-review";
import {
  MerchProductImage,
  MerchSheetHeader,
  resolveMerchError,
} from "@/components/merch/merch-shared";
import {
  MAX_MERCH_ARTWORK_BYTES,
  MAX_MERCH_ARTWORK_SIDE,
  MERCH_MAX_VARIANTS,
  MIN_MERCH_PRICE_CENTS,
  artworkDpiAtPosition,
  buildMerchDesignPayload,
  fitMerchArtwork,
  formatMerchPrice,
  isMerchDesignLocked,
  merchActiveColorKeys,
  merchActiveSizeKeys,
  merchColorGroups,
  merchColorKey,
  merchEditorConfig,
  merchPlacementTitle,
  merchSelectionSummary,
  merchSizeGroups,
  merchSizeKey,
  merchSwatchColor,
  parseMerchEditorConfig,
  setMerchColorIncluded,
  setMerchSizeIncluded,
  supportedPrintAreas,
  updateMerchPositionField,
  validateMerchDesign,
  variantsForProduct,
} from "@/lib/merch-protocol";
import type {
  MerchColorGroupState,
  MerchDesignFormInput,
  MerchPosition,
  MerchProductLike,
} from "@/lib/merch-protocol";
import {
  resolveApiUrl,
  useCreateMerchDesignMutation,
  useUpdateMerchDesignMutation,
} from "@/lib/soundkit-api";
import type { MerchCatalogResponse, MerchDesign } from "@/lib/soundkit-api";
import { resolveFileSize, uploadTrackFile } from "@/lib/track-upload";
import { formatFileSize } from "@/lib/track-upload-protocol";

export interface MerchDesignerSession {
  readonly design?: MerchDesign;
  readonly initialVariantId?: null | string;
  readonly key: string;
  readonly productId: string;
}

interface PositionTexts {
  readonly left: string;
  readonly top: string;
  readonly width: string;
}

const EMPTY_POSITION_TEXTS: PositionTexts = { left: "", top: "", width: "" };

const formatPositionValue = (value: number): string =>
  String(Number(value.toFixed(3)));

const textsForPosition = (position: MerchPosition | null): PositionTexts =>
  position
    ? {
        left: formatPositionValue(position.left),
        top: formatPositionValue(position.top),
        width: formatPositionValue(position.width),
      }
    : EMPTY_POSITION_TEXTS;

const placementName = (placement: string): string =>
  merchPlacementTitle(placement);

/**
 * Full-screen merch designer modal. Artwork upload and placement come first so
 * the user sees visual feedback immediately, followed by product details,
 * color and size pickers, and the review/publish stage.
 */
export function MerchDesignerModal({
  catalog,
  onClose,
  onCreated,
  onPublished,
  session,
  theme,
}: {
  readonly catalog: MerchCatalogResponse | undefined;
  readonly onClose: () => void;
  readonly onCreated: () => void;
  readonly onPublished: (design: MerchDesign) => void;
  readonly session: MerchDesignerSession | null;
  readonly theme: CreationTheme;
}) {
  if (!session) {
    return null;
  }
  return (
    <MerchDesignerModalView
      catalog={catalog}
      key={session.key}
      onClose={onClose}
      onCreated={onCreated}
      onPublished={onPublished}
      session={session}
      theme={theme}
    />
  );
}

function MerchDesignerModalView({
  catalog,
  onClose,
  onCreated,
  onPublished,
  session,
  theme,
}: {
  readonly catalog: MerchCatalogResponse | undefined;
  readonly onClose: () => void;
  readonly onCreated: () => void;
  readonly onPublished: (design: MerchDesign) => void;
  readonly session: MerchDesignerSession;
  readonly theme: CreationTheme;
}) {
  const insets = useSafeAreaInsets(),
    initialConfig = useMemo(
      () => parseMerchEditorConfig(session.design?.editorConfig ?? null),
      [session.design?.editorConfig]
    ),
    product = useMemo(
      () => catalog?.products.find((item) => item.id === session.productId),
      [catalog?.products, session.productId]
    ),
    available = useMemo(
      () => variantsForProduct(catalog?.variants ?? [], session.productId),
      [catalog?.variants, session.productId]
    ),
    areas = useMemo(
      () => supportedPrintAreas(product as MerchProductLike | undefined),
      [product]
    ),
    initialArea =
      areas.find((entry) => entry.placement === session.design?.placement) ??
      areas[0] ??
      null,
    [areaKey, setAreaKey] = useState(
      initialArea?.placement ?? session.design?.placement ?? ""
    ),
    [draggingCanvas, setDraggingCanvas] = useState(false),
    area = areas.find((entry) => entry.placement === areaKey) ?? initialArea,
    [title, setTitle] = useState(session.design?.title ?? ""),
    [description, setDescription] = useState(session.design?.description ?? ""),
    [price, setPrice] = useState(() =>
      session.design ? String(session.design.retailPriceCents / 100) : ""
    ),
    [artwork, setArtwork] = useState<{
      height: number;
      width: number;
    } | null>(initialConfig?.artwork ?? null),
    [artworkName, setArtworkName] = useState(() =>
      session.design
        ? (session.design.designFileObjectKey.split("/").pop() ?? "Artwork")
        : ""
    ),
    [artworkSize, setArtworkSize] = useState<null | number>(null),
    [objectKey, setObjectKey] = useState(
      session.design?.designFileObjectKey ?? ""
    ),
    [previewUri, setPreviewUri] = useState(
      () =>
        resolveApiUrl(session.design?.designFileUrl) ??
        session.design?.designFileUrl ??
        ""
    ),
    [position, setPosition] = useState<MerchPosition | null>(
      initialConfig?.position ?? null
    ),
    [positionTexts, setPositionTexts] = useState<PositionTexts>(() =>
      textsForPosition(initialConfig?.position ?? null)
    ),
    [variantIds, setVariantIds] = useState<string[]>(
      initialConfig?.variantIds ??
        available.slice(0, MERCH_MAX_VARIANTS).map((variant) => variant.id)
    ),
    [previewVariant, setPreviewVariant] = useState(() => {
      const preferred =
        session.initialVariantId || initialConfig?.variantIds[0] || "";
      return available.some((variant) => variant.id === preferred)
        ? preferred
        : (available[0]?.id ?? "");
    }),
    [saved, setSaved] = useState<MerchDesign | undefined>(session.design),
    [stage, setStage] = useState<"design" | "review">(
      session.design ? "review" : "design"
    ),
    [openSheet, setOpenSheet] = useState<"colors" | "sizes" | null>(null),
    [dirty, setDirty] = useState(false),
    [reviewDirty, setReviewDirty] = useState(false),
    [error, setError] = useState(""),
    [isUploading, setIsUploading] = useState(false),
    [uploadPercent, setUploadPercent] = useState<null | number>(null),
    generation = useRef(0),
    create = useCreateMerchDesignMutation(),
    update = useUpdateMerchDesignMutation(),
    pending = isUploading || create.isPending || update.isPending,
    locked = saved ? isMerchDesignLocked(saved) : false,
    activeColorKeys = useMemo(
      () => merchActiveColorKeys(available, variantIds),
      [available, variantIds]
    ),
    activeSizeKeys = useMemo(
      () => merchActiveSizeKeys(available, variantIds),
      [available, variantIds]
    ),
    colorGroups = useMemo(
      () =>
        merchColorGroups(
          available.filter((variant) =>
            activeSizeKeys.has(merchSizeKey(variant))
          ),
          variantIds
        ),
      [activeSizeKeys, available, variantIds]
    ),
    sizeGroups = useMemo(
      () =>
        merchSizeGroups(
          available.filter((variant) =>
            activeColorKeys.has(merchColorKey(variant))
          ),
          variantIds
        ),
      [activeColorKeys, available, variantIds]
    ),
    colorSummary = merchSelectionSummary(colorGroups, "color", "colors"),
    sizeSummary = merchSelectionSummary(sizeGroups, "size", "sizes"),
    minCents = Math.max(
      MIN_MERCH_PRICE_CENTS,
      product?.retailMinCents ?? MIN_MERCH_PRICE_CENTS
    ),
    maxCents = product?.retailMaxCents ?? 0,
    priceDollars = price === "" ? (minCents / 100).toFixed(2) : price;

  const applyPosition = (next: MerchPosition) => {
    setPosition(next);
    setPositionTexts(textsForPosition(next));
    setDirty(true);
  };

  const changePositionText = (
    field: "left" | "top" | "width",
    rawValue: string
  ) => {
    const cleaned = rawValue.replaceAll(/[^0-9.]/gu, "");
    setPositionTexts((current) => ({ ...current, [field]: cleaned }));
    if (!area || !artwork || cleaned.trim() === "") {
      return;
    }
    const parsed = Number(cleaned);
    if (!Number.isFinite(parsed)) {
      return;
    }
    const base = position ?? fitMerchArtwork(area, artwork),
      next = updateMerchPositionField(base, area, artwork, field, parsed);
    setPosition(next);
    setPositionTexts((current) => ({
      ...current,
      left: field === "left" ? cleaned : formatPositionValue(next.left),
      top: field === "top" ? cleaned : formatPositionValue(next.top),
      width: field === "width" ? cleaned : formatPositionValue(next.width),
    }));
    setDirty(true);
  };

  const changeArea = (label: string) => {
    const nextArea = areas.find(
      (entry) => placementName(entry.placement) === label
    );
    if (!nextArea) {
      return;
    }
    setAreaKey(nextArea.placement);
    if (artwork) {
      const fitted = fitMerchArtwork(nextArea, artwork);
      setPosition(fitted);
      setPositionTexts(textsForPosition(fitted));
    }
    setError("");
    setDirty(true);
  };

  const pickArtwork = async () => {
    if (pending) {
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
          asset.mimeType === "image/jpeg" || /\.(?:jpe?g)$/u.test(lowerName);
      if (!isPng && !isJpeg) {
        setError("Choose a PNG or JPEG image under 20 MB.");
        return;
      }
      const size = resolveFileSize(asset.uri, asset.fileSize ?? undefined);
      if (size > MAX_MERCH_ARTWORK_BYTES) {
        setError("Choose a PNG or JPEG image under 20 MB.");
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
        setError("Use artwork smaller than 30,000 pixels on each side.");
        return;
      }

      generation.current += 1;
      const revision = generation.current;
      setError("");
      setDirty(true);
      setArtwork({ height, width });
      setArtworkName(fileName);
      setArtworkSize(size);
      setPreviewUri(asset.uri);
      setObjectKey("");
      if (area) {
        const fitted = fitMerchArtwork(area, { height, width });
        setPosition(fitted);
        setPositionTexts(textsForPosition(fitted));
      }
      setIsUploading(true);
      setUploadPercent(0);
      try {
        const uploaded = await uploadTrackFile({
          file: {
            name: fileName,
            size,
            type: isPng ? "image/png" : "image/jpeg",
            uri: asset.uri,
          },
          onProgress: (fraction) => {
            if (revision === generation.current) {
              setUploadPercent(
                Math.round(Math.max(0.01, Math.min(1, fraction)) * 100)
              );
            }
          },
          route: "media",
        });
        if (revision !== generation.current) {
          return;
        }
        setUploadPercent(100);
        setObjectKey(uploaded.key);
      } catch {
        if (revision === generation.current) {
          setError("Artwork upload failed. Try again.");
        }
      } finally {
        if (revision === generation.current) {
          setIsUploading(false);
          setUploadPercent(null);
        }
      }
    } catch {
      setError(
        "Couldn't open your photo library. Check Photos access and try again."
      );
    }
  };

  const toggleColor = (color: string, included: boolean) => {
    const result = setMerchColorIncluded(
      available,
      variantIds,
      previewVariant,
      color,
      included
    );
    if (result.error) {
      setError(result.error);
      return;
    }
    setVariantIds(result.variantIds);
    setPreviewVariant(result.previewVariant);
    setError("");
    setDirty(true);
  };

  const toggleSize = (size: string, included: boolean) => {
    const result = setMerchSizeIncluded(
      available,
      variantIds,
      previewVariant,
      size,
      included
    );
    if (result.error) {
      setError(result.error);
      return;
    }
    setVariantIds(result.variantIds);
    setPreviewVariant(result.previewVariant);
    setError("");
    setDirty(true);
  };

  const selectAllVariants = () => {
    const nextIds = available
      .slice(0, MERCH_MAX_VARIANTS)
      .map((variant) => variant.id);
    setVariantIds(nextIds);
    setPreviewVariant((current) =>
      nextIds.includes(current) ? current : (nextIds[0] ?? "")
    );
    setError("");
    setDirty(true);
  };

  const clearVariants = () => {
    setVariantIds([]);
    setError("");
    setDirty(true);
  };

  const restoreFromSaved = () => {
    if (!saved) {
      return;
    }
    const config = parseMerchEditorConfig(saved.editorConfig);
    setTitle(saved.title);
    setDescription(saved.description ?? "");
    setPrice(String(saved.retailPriceCents / 100));
    setObjectKey(saved.designFileObjectKey);
    setPreviewUri(
      (current) =>
        resolveApiUrl(saved.designFileUrl) ?? saved.designFileUrl ?? current
    );
    setArtwork(config?.artwork ?? null);
    setPosition(config?.position ?? null);
    setPositionTexts(textsForPosition(config?.position ?? null));
    setVariantIds(config?.variantIds ?? []);
    setPreviewVariant(
      available.some((variant) => config?.variantIds.includes(variant.id))
        ? (config?.variantIds.find((id) =>
            available.some((variant) => variant.id === id)
          ) ?? "")
        : (available[0]?.id ?? "")
    );
    setAreaKey(
      areas.some((entry) => entry.placement === saved.placement)
        ? saved.placement
        : (areas[0]?.placement ?? saved.placement)
    );
    setError("");
    setDirty(false);
  };

  const save = async () => {
    if (
      !product ||
      !area ||
      !position ||
      !artwork ||
      !objectKey ||
      !Number.isFinite(artwork.width) ||
      !Number.isFinite(artwork.height)
    ) {
      setError("Upload artwork and choose a supported print area.");
      return;
    }
    const formInput: MerchDesignFormInput = {
        artwork: {
          height: artwork.height,
          objectKey,
          url: previewUri,
          width: artwork.width,
        },
        description,
        placement: area.placement,
        position,
        priceDollars,
        printArea: area,
        productId: product.id,
        retailMaxCents: product.retailMaxCents,
        retailMinCents: product.retailMinCents,
        technique: area.technique,
        title,
        variantIds,
      },
      issue = validateMerchDesign(formInput);
    if (issue) {
      setError(issue.message);
      return;
    }
    const config = merchEditorConfig(formInput);
    if (!config) {
      setError("Upload artwork and choose a supported print area.");
      return;
    }
    const payload = buildMerchDesignPayload(formInput),
      editorConfig = config as unknown as Record<string, unknown>;
    setError("");
    try {
      const response = saved
        ? await update.mutateAsync({
            description: payload.description,
            designFileObjectKey: payload.designFileObjectKey,
            editorConfig,
            id: saved.id,
            placement: payload.placement,
            retailPriceCents: payload.retailPriceCents,
            technique: payload.technique,
            title: payload.title,
          })
        : await create.mutateAsync({
            description: payload.description,
            designFileObjectKey: payload.designFileObjectKey,
            editorConfig,
            placement: payload.placement,
            printfulCatalogProductId: payload.printfulCatalogProductId,
            retailPriceCents: payload.retailPriceCents,
            technique: payload.technique,
            title: payload.title,
          });
      if (!response || typeof response.id !== "string") {
        setError("The design could not be saved.");
        return;
      }
      const nextSaved: MerchDesign = {
        ...response,
        description: payload.description,
        designFileObjectKey:
          response.designFileObjectKey ?? payload.designFileObjectKey,
        designFileUrl:
          response.designFileUrl ??
          saved?.designFileUrl ??
          (previewUri || null),
        editorConfig: response.editorConfig ?? editorConfig,
        mockupCount: response.mockupCount ?? 0,
        platformFeeBps: response.platformFeeBps ?? saved?.platformFeeBps ?? 500,
        publishedAt: response.publishedAt ?? null,
        readyMockupCount: response.readyMockupCount ?? 0,
        retailPriceCents: payload.retailPriceCents,
        status: response.status ?? saved?.status ?? "draft",
        title: payload.title,
      };
      setSaved(nextSaved);
      setDirty(false);
      setReviewDirty(false);
      setStage("review");
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    } catch (error_) {
      setError(resolveMerchError(error_));
    }
  };

  const closeAfterDiscard = () => {
    setDirty(false);
    setReviewDirty(false);
    onClose();
  };

  const requestClose = () => {
    if (pending) {
      return;
    }
    if (dirty || reviewDirty) {
      Alert.alert(
        "Discard unsaved changes?",
        "Your saved draft will remain. Changes made since your last save will be lost.",
        [
          { style: "cancel", text: "Keep editing" },
          {
            onPress: closeAfterDiscard,
            style: "destructive",
            text: "Discard changes",
          },
        ]
      );
      return;
    }
    closeAfterDiscard();
  };

  const requestBackToReview = () => {
    if (pending) {
      return;
    }
    if (dirty) {
      Alert.alert(
        "Discard unsaved changes?",
        "Your saved draft will remain. Changes made since your last save will be lost.",
        [
          { style: "cancel", text: "Keep editing" },
          {
            onPress: () => {
              restoreFromSaved();
              setReviewDirty(false);
              setStage("review");
            },
            style: "destructive",
            text: "Discard changes",
          },
        ]
      );
      return;
    }
    restoreFromSaved();
    setReviewDirty(false);
    setStage("review");
  };

  const editArtwork = () => {
    setReviewDirty(false);
    setStage("design");
  };

  const previewVariantEntry = available.find(
      (variant) => variant.id === previewVariant
    ),
    previewImage = resolveApiUrl(
      previewVariantEntry?.image ??
        product?.image ??
        available.find((variant) => variant.image)?.image ??
        null
    ),
    dpi = artwork && position ? artworkDpiAtPosition(artwork, position) : null,
    previewDirty = dirty && Boolean(saved),
    canEditArtwork = Boolean(saved && !locked && saved.editorConfig && area);

  const renderDesignStage = () => {
    if (!product || !area) {
      return (
        <View style={styles.stageMessage}>
          <InfoBanner
            message="This product's print template isn't available yet. Choose another product or try again after the catalog is refreshed."
            theme={theme}
          />
          <CreationButton
            fullWidth
            label="Back to products"
            onPress={onClose}
            theme={theme}
            variant="secondary"
          />
        </View>
      );
    }

    return (
      <View style={styles.designRoot}>
        <View style={styles.productHeading}>
          <View style={styles.productHeadingText}>
            <Text style={[styles.productName, { color: theme.text }]}>
              {product.name}
            </Text>
            <Text style={[styles.productStep, { color: theme.mutedText }]}>
              Design, product details, then publish.
            </Text>
          </View>
          {saved ? (
            <CreationButton
              disabled={pending}
              fullWidth={false}
              icon="arrow-back-outline"
              label="Saved product"
              onPress={requestBackToReview}
              theme={theme}
              variant="secondary"
            />
          ) : null}
        </View>

        {error ? <ErrorBanner message={error} theme={theme} /> : null}

        <View
          style={[
            styles.sectionCard,
            { backgroundColor: theme.card, borderColor: theme.border },
          ]}
        >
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
              {previewUri ? (
                <Image
                  contentFit="cover"
                  source={{ uri: previewUri }}
                  style={styles.artworkThumb}
                />
              ) : null}
              <View style={styles.fileText}>
                <Text
                  numberOfLines={1}
                  style={[styles.fileName, { color: theme.text }]}
                >
                  {artworkName || "Artwork"}
                </Text>
                <Text style={[styles.fileMeta, { color: theme.mutedText }]}>
                  {artwork.width} x {artwork.height} px
                  {artworkSize ? ` · ${formatFileSize(artworkSize)}` : ""}
                </Text>
                <Text
                  style={[
                    styles.fileMeta,
                    {
                      color: isUploading
                        ? theme.mutedText
                        : objectKey
                          ? "#34D399"
                          : "#E05D4D",
                    },
                  ]}
                >
                  {isUploading
                    ? `Uploading ${uploadPercent ?? 0}%`
                    : objectKey
                      ? "Uploaded"
                      : "Not uploaded yet"}
                </Text>
              </View>
              <Pressable
                accessibilityLabel="Replace artwork"
                accessibilityRole="button"
                disabled={pending}
                hitSlop={8}
                onPress={() => void pickArtwork()}
                style={[
                  styles.iconButton,
                  {
                    backgroundColor: theme.card,
                    borderColor: theme.border,
                    opacity: pending ? 0.5 : 1,
                  },
                ]}
              >
                <Ionicons color={theme.text} name="swap-horizontal" size={18} />
              </Pressable>
            </View>
          ) : (
            <CreationButton
              disabled={pending}
              fullWidth
              icon="cloud-upload-outline"
              label="Upload artwork"
              onPress={() => void pickArtwork()}
              theme={theme}
              variant="secondary"
            />
          )}
          {isUploading ? (
            <InfoBanner
              icon="cloud-upload-outline"
              message={`Uploading artwork · ${uploadPercent ?? 0}%`}
              theme={theme}
            />
          ) : null}
          {artwork && !objectKey && !isUploading ? (
            <CreationButton
              disabled={pending}
              fullWidth
              icon="refresh-outline"
              label="Upload artwork again"
              onPress={() => void pickArtwork()}
              theme={theme}
              variant="secondary"
            />
          ) : null}
          <Text style={[styles.helperText, { color: theme.mutedText }]}>
            PNG with transparency or JPEG. Up to 20 MB. Use the highest
            resolution original.
          </Text>
        </View>

        <View style={styles.fieldBlock}>
          <FieldLabel required theme={theme}>
            Print placement
          </FieldLabel>
          <SelectField
            accessibilityLabel="Print placement"
            disabled={pending || areas.length === 0}
            onChange={changeArea}
            options={areas.map((entry) => placementName(entry.placement))}
            placeholder="Choose a print placement"
            sheetTitle="Print placement"
            value={area ? placementName(area.placement) : ""}
          />
        </View>

        <View
          style={[
            styles.canvasCard,
            { backgroundColor: theme.card, borderColor: theme.border },
          ]}
        >
          {previewUri && position && artwork ? (
            <MerchEditorCanvas
              area={area}
              disabled={pending}
              onChange={applyPosition}
              onDragChange={setDraggingCanvas}
              position={position}
              src={previewUri}
              theme={theme}
            />
          ) : (
            <View style={styles.canvasPlaceholder}>
              <Ionicons
                color={theme.mutedText}
                name="image-outline"
                size={34}
              />
              <Text style={[styles.placeholderTitle, { color: theme.text }]}>
                Start with your artwork
              </Text>
              <Text
                style={[styles.placeholderText, { color: theme.mutedText }]}
              >
                Your logo, cover art, or next tour graphic. Position it inside
                the print area, then review the generated mockups.
              </Text>
            </View>
          )}

          {artwork && position && area ? (
            <View
              style={[styles.positionBlock, { borderTopColor: theme.border }]}
            >
              <FieldLabel theme={theme}>Artwork position (inches)</FieldLabel>
              <View style={styles.positionRow}>
                {(["left", "top", "width"] as const).map((field) => (
                  <View key={field} style={styles.positionField}>
                    <Text
                      style={[styles.positionLabel, { color: theme.mutedText }]}
                    >
                      {field.charAt(0).toUpperCase() + field.slice(1)}
                    </Text>
                    <TextInput
                      accessibilityLabel={`Artwork ${field} in inches`}
                      editable={!pending}
                      keyboardType="decimal-pad"
                      onBlur={() =>
                        setPositionTexts(textsForPosition(position))
                      }
                      onChangeText={(value) => changePositionText(field, value)}
                      selectionColor={theme.primary}
                      style={[
                        styles.positionInput,
                        {
                          backgroundColor: theme.muted,
                          borderColor: theme.border,
                          color: theme.text,
                          opacity: pending ? 0.6 : 1,
                        },
                      ]}
                      value={positionTexts[field]}
                    />
                  </View>
                ))}
              </View>
              <Text
                style={[
                  styles.helperText,
                  {
                    color:
                      dpi !== null && dpi < area.dpi
                        ? "#E05D4D"
                        : theme.mutedText,
                  },
                ]}
              >
                {dpi === null
                  ? ""
                  : `${Math.floor(dpi)} DPI at this size. Aspect ratio locked.`}
              </Text>
              {dpi !== null && dpi < area.dpi ? (
                <Text style={[styles.helperText, { color: "#E05D4D" }]}>
                  Needs at least {area.dpi} DPI. Make the artwork smaller or
                  upload a larger image.
                </Text>
              ) : null}
              <CreationButton
                disabled={pending}
                fullWidth
                icon="locate-outline"
                label="Center & fit"
                onPress={() => applyPosition(fitMerchArtwork(area, artwork))}
                theme={theme}
                variant="secondary"
              />
            </View>
          ) : null}
        </View>

        {available.length > 0 ? (
          <View style={styles.fieldBlock}>
            <FieldLabel theme={theme}>Blank reference</FieldLabel>
            <View
              style={[
                styles.referenceCard,
                { backgroundColor: theme.muted, borderColor: theme.border },
              ]}
            >
              <View style={styles.referenceImageWrap}>
                <MerchProductImage
                  accessibilityLabel="Blank product reference"
                  iconSize={26}
                  theme={theme}
                  uri={previewImage || null}
                />
              </View>
              <Text style={[styles.referenceText, { color: theme.mutedText }]}>
                Blank reference. Generate mockups to see your finished product.
              </Text>
            </View>
          </View>
        ) : null}

        <View style={styles.fieldBlock}>
          <CreationTextField
            editable={!pending}
            label="Product name"
            maxLength={200}
            onChangeText={(value) => {
              setTitle(value);
              setDirty(true);
            }}
            placeholder="Midnight Tour tee"
            required
            theme={theme}
            value={title}
          />
          <CreationTextField
            editable={!pending}
            hint={
              maxCents > 0
                ? `Allowed range ${formatMerchPrice(minCents)} to ${formatMerchPrice(maxCents)}.`
                : undefined
            }
            keyboardType="decimal-pad"
            label="Selling price (USD)"
            onChangeText={(value) => {
              setPrice(value.replaceAll(/[^0-9.]/gu, ""));
              setDirty(true);
            }}
            placeholder={(minCents / 100).toFixed(2)}
            theme={theme}
            value={priceDollars}
          />
          <CreationTextField
            autoCapitalize="sentences"
            editable={!pending}
            label="Description"
            maxLength={2000}
            multiline
            onChangeText={(value) => {
              setDescription(value);
              setDirty(true);
            }}
            placeholder="Tell the story behind this drop."
            theme={theme}
            value={description}
          />
        </View>

        <View style={styles.fieldBlock}>
          <View style={styles.variantHeader}>
            <FieldLabel theme={theme}>Variants</FieldLabel>
            <Text style={[styles.variantCount, { color: theme.mutedText }]}>
              {`${variantIds.length} active`}
            </Text>
          </View>
          {available.length === 0 ? (
            <EmptyNote
              message="No in-stock variants are available for this product."
              theme={theme}
            />
          ) : (
            <>
              <View style={styles.variantSelectors}>
                <VariantSelectorRow
                  disabled={pending}
                  icon="color-palette-outline"
                  label="Colors"
                  onPress={() => setOpenSheet("colors")}
                  summary={colorSummary}
                  theme={theme}
                />
                <VariantSelectorRow
                  disabled={pending}
                  icon="resize-outline"
                  label="Sizes"
                  onPress={() => setOpenSheet("sizes")}
                  summary={sizeSummary}
                  theme={theme}
                />
              </View>
              <Text style={[styles.helperText, { color: theme.mutedText }]}>
                {available.length > MERCH_MAX_VARIANTS
                  ? `This product has ${available.length} variants. A design can include up to ${MERCH_MAX_VARIANTS}; Select all picks the first ${MERCH_MAX_VARIANTS}.`
                  : "Tap colors or sizes to choose which variants are active."}
              </Text>
            </>
          )}
        </View>

        <View style={[styles.footerBlock, { borderTopColor: theme.border }]}>
          <Text style={[styles.helperText, { color: theme.mutedText }]}>
            Saved as a private draft. Review mockups before publishing.
          </Text>
          <CreationButton
            disabled={
              pending ||
              !artwork ||
              !position ||
              variantIds.length === 0 ||
              !objectKey
            }
            fullWidth
            icon="arrow-forward-circle-outline"
            label={
              pending
                ? isUploading
                  ? "Uploading artwork..."
                  : "Saving..."
                : "Save & review"
            }
            loading={pending}
            onPress={() => void save()}
            theme={theme}
          />
        </View>
      </View>
    );
  };

  return (
    <Modal
      animationType="slide"
      onRequestClose={requestClose}
      presentationStyle="fullScreen"
      visible
    >
      <View
        style={[
          styles.modalRoot,
          {
            backgroundColor: theme.background,
            paddingBottom: Math.max(insets.bottom, 12),
            paddingTop: Math.max(insets.top, 12),
          },
        ]}
      >
        <View style={[styles.modalHeader, { borderBottomColor: theme.border }]}>
          <Pressable
            accessibilityLabel="Close designer"
            accessibilityRole="button"
            hitSlop={8}
            onPress={requestClose}
            style={[
              styles.closeButton,
              {
                backgroundColor: theme.card,
                borderColor: theme.border,
              },
            ]}
          >
            <Ionicons color={theme.text} name="close" size={20} />
          </Pressable>
          <View style={styles.modalHeaderText}>
            <Text style={[styles.modalTitle, { color: theme.text }]}>
              {stage === "review" ? "Review product" : "Make it yours"}
            </Text>
            <Text style={[styles.modalSubtitle, { color: theme.mutedText }]}>
              {stage === "review"
                ? "Check the mockups and publish when ready."
                : "Add a print-ready file and your product details."}
            </Text>
          </View>
        </View>

        <KeyboardAvoidingView
          behavior={Platform.OS === "ios" ? "padding" : undefined}
          style={styles.flex}
        >
          <ScrollView
            contentContainerStyle={styles.scrollContent}
            keyboardShouldPersistTaps="handled"
            scrollEnabled={!draggingCanvas}
            showsVerticalScrollIndicator={false}
          >
            {stage === "review" && saved ? (
              <MerchReviewStage
                design={saved}
                onDirtyChange={setReviewDirty}
                onDone={onCreated}
                onEdit={canEditArtwork ? editArtwork : undefined}
                onPublished={onPublished}
                product={product}
                theme={theme}
                variants={available}
              />
            ) : (
              <>
                {previewDirty ? (
                  <InfoBanner
                    icon="information-circle-outline"
                    message="You have unsaved changes. Save & review to keep them."
                    theme={theme}
                  />
                ) : null}
                {renderDesignStage()}
              </>
            )}
          </ScrollView>
        </KeyboardAvoidingView>

        {openSheet === "colors" ? (
          <VariantPickerSheet
            items={colorGroups.map((group) => ({
              colorCode: group.colorCode,
              countLabel: `${group.selectedCount}/${group.variants.length}`,
              key: group.color,
              label: group.color,
              state: group.state,
            }))}
            onClear={clearVariants}
            onClose={() => setOpenSheet(null)}
            onSelectAll={selectAllVariants}
            onToggle={toggleColor}
            pending={pending}
            subtitle="Choose the colors you want to sell. Each color includes its in-stock sizes."
            summary={colorSummary}
            theme={theme}
            title="Colors"
          />
        ) : openSheet === "sizes" ? (
          <VariantPickerSheet
            items={sizeGroups.map((group) => ({
              countLabel: `${group.selectedCount}/${group.variants.length}`,
              key: group.size,
              label: group.size,
              state: group.state,
            }))}
            onClear={clearVariants}
            onClose={() => setOpenSheet(null)}
            onSelectAll={selectAllVariants}
            onToggle={toggleSize}
            pending={pending}
            subtitle="Choose the sizes you want to sell for the active colors."
            summary={sizeSummary}
            theme={theme}
            title="Sizes"
          />
        ) : null}
      </View>
    </Modal>
  );
}

interface VariantSheetItem {
  readonly colorCode?: null | string;
  readonly countLabel: string;
  readonly key: string;
  readonly label: string;
  readonly state: MerchColorGroupState;
}

function VariantSelectorRow({
  disabled,
  icon,
  label,
  onPress,
  summary,
  theme,
}: {
  readonly disabled: boolean;
  readonly icon: "color-palette-outline" | "resize-outline";
  readonly label: string;
  readonly onPress: () => void;
  readonly summary: string;
  readonly theme: CreationTheme;
}) {
  return (
    <Pressable
      accessibilityLabel={`${label}: ${summary}. Choose ${label.toLowerCase()}`}
      accessibilityRole="button"
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={() => {
        void Haptics.selectionAsync();
        onPress();
      }}
      style={({ pressed }) => [
        styles.selectorRow,
        {
          backgroundColor: theme.muted,
          borderColor: theme.border,
          opacity: disabled ? 0.5 : pressed ? 0.82 : 1,
        },
      ]}
    >
      <View
        style={[
          styles.selectorIcon,
          { backgroundColor: theme.card, borderColor: theme.border },
        ]}
      >
        <Ionicons color={theme.text} name={icon} size={18} />
      </View>
      <View style={styles.selectorText}>
        <Text style={[styles.selectorLabel, { color: theme.mutedText }]}>
          {label}
        </Text>
        <Text style={[styles.selectorValue, { color: theme.text }]}>
          {summary}
        </Text>
      </View>
      <Ionicons color={theme.mutedText} name="chevron-down" size={18} />
    </Pressable>
  );
}

function VariantPickerSheet({
  items,
  onClear,
  onClose,
  onSelectAll,
  onToggle,
  pending,
  subtitle,
  summary,
  theme,
  title,
}: {
  readonly items: readonly VariantSheetItem[];
  readonly onClear: () => void;
  readonly onClose: () => void;
  readonly onSelectAll: () => void;
  readonly onToggle: (key: string, included: boolean) => void;
  readonly pending: boolean;
  readonly subtitle: string;
  readonly summary: string;
  readonly theme: CreationTheme;
  readonly title: string;
}) {
  const insets = useSafeAreaInsets(),
    plural = title.toLowerCase();

  return (
    <Modal animationType="slide" onRequestClose={onClose} transparent visible>
      <View style={styles.sheetOverlay}>
        <Pressable
          accessibilityLabel={`Close ${plural} picker`}
          accessibilityRole="button"
          onPress={onClose}
          style={styles.sheetBackdrop}
        />
        <View
          accessibilityViewIsModal
          style={[
            styles.sheetPanel,
            {
              backgroundColor: theme.background,
              borderColor: theme.border,
              paddingBottom: Math.max(insets.bottom, 16),
            },
          ]}
        >
          <View style={styles.sheetHandleWrap}>
            <View
              style={[styles.sheetHandle, { backgroundColor: theme.border }]}
            />
          </View>
          <View style={styles.sheetHeaderWrap}>
            <MerchSheetHeader
              closeLabel={`Close ${plural} picker`}
              onClose={onClose}
              subtitle={subtitle}
              theme={theme}
              title={title}
            />
          </View>
          <View style={styles.sheetToolRow}>
            <Text style={[styles.sheetSummary, { color: theme.mutedText }]}>
              {summary}
            </Text>
            <View style={styles.variantTools}>
              <Pressable
                accessibilityLabel={`Select all ${plural}`}
                accessibilityRole="button"
                disabled={pending || items.length === 0}
                hitSlop={6}
                onPress={onSelectAll}
              >
                <Text style={[styles.variantTool, { color: theme.primary }]}>
                  Select all
                </Text>
              </Pressable>
              <Pressable
                accessibilityLabel={`Clear ${plural}`}
                accessibilityRole="button"
                disabled={pending}
                hitSlop={6}
                onPress={onClear}
              >
                <Text style={[styles.variantTool, { color: theme.primary }]}>
                  Clear
                </Text>
              </Pressable>
            </View>
          </View>
          <ScrollView
            contentContainerStyle={styles.sheetList}
            showsVerticalScrollIndicator={false}
          >
            {items.length === 0 ? (
              <EmptyNote message={`No ${plural} available.`} theme={theme} />
            ) : (
              items.map((item) => {
                const checked = item.state === "all",
                  partial = item.state === "partial",
                  swatch = merchSwatchColor(item.colorCode);
                return (
                  <Pressable
                    accessibilityLabel={`${checked ? "Remove" : "Include"} ${item.label}`}
                    accessibilityRole="checkbox"
                    accessibilityState={{
                      checked: partial ? "mixed" : checked,
                      disabled: pending,
                    }}
                    disabled={pending}
                    key={item.key}
                    onPress={() => onToggle(item.key, !checked)}
                    style={({ pressed }) => [
                      styles.sheetRow,
                      {
                        backgroundColor: theme.muted,
                        borderColor:
                          checked || partial ? theme.primary : theme.border,
                        opacity: pending ? 0.5 : pressed ? 0.85 : 1,
                      },
                    ]}
                  >
                    <View
                      style={[
                        styles.checkbox,
                        {
                          backgroundColor: checked
                            ? theme.primary
                            : partial
                              ? `${theme.primary}33`
                              : "transparent",
                          borderColor:
                            checked || partial ? theme.primary : theme.border,
                        },
                      ]}
                    >
                      {checked ? (
                        <Ionicons
                          color={theme.primaryForeground}
                          name="checkmark"
                          size={15}
                        />
                      ) : partial ? (
                        <Ionicons
                          color={theme.primary}
                          name="remove"
                          size={15}
                        />
                      ) : null}
                    </View>
                    {item.colorCode === undefined ? null : (
                      <View
                        style={[
                          styles.sheetSwatch,
                          {
                            backgroundColor: swatch ?? theme.card,
                            borderColor: theme.border,
                          },
                        ]}
                      />
                    )}
                    <Text
                      numberOfLines={1}
                      style={[styles.sheetRowLabel, { color: theme.text }]}
                    >
                      {item.label}
                    </Text>
                    <Text
                      style={[styles.colorCount, { color: theme.mutedText }]}
                    >
                      {item.countLabel}
                    </Text>
                  </Pressable>
                );
              })
            )}
          </ScrollView>
          <View style={styles.sheetFooter}>
            <CreationButton
              fullWidth
              label="Done"
              onPress={onClose}
              theme={theme}
            />
          </View>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  artworkThumb: { borderRadius: 12, height: 54, width: 54 },
  canvasCard: { borderRadius: 18, borderWidth: 1, gap: 16, padding: 14 },
  canvasPlaceholder: {
    alignItems: "center",
    gap: 8,
    paddingHorizontal: 16,
    paddingVertical: 28,
  },
  checkbox: {
    alignItems: "center",
    borderRadius: 6,
    borderWidth: 1.5,
    height: 22,
    justifyContent: "center",
    width: 22,
  },
  closeButton: {
    alignItems: "center",
    borderRadius: 999,
    borderWidth: 1,
    height: 38,
    justifyContent: "center",
    width: 38,
  },
  colorCount: { fontSize: 11.5, fontWeight: "600" },
  designRoot: { gap: 18 },
  fieldBlock: { gap: 8 },
  fileCard: {
    alignItems: "center",
    borderRadius: 16,
    borderWidth: 1,
    flexDirection: "row",
    gap: 12,
    padding: 12,
  },
  fileMeta: { fontSize: 11.5, fontWeight: "500", marginTop: 1 },
  fileName: { fontSize: 13.5, fontWeight: "700" },
  fileText: { flex: 1, gap: 1 },
  flex: { flex: 1 },
  footerBlock: { borderTopWidth: 1, gap: 10, paddingTop: 16 },
  helperText: { fontSize: 12, fontWeight: "500", lineHeight: 17 },
  iconButton: {
    alignItems: "center",
    borderRadius: 12,
    borderWidth: 1,
    height: 36,
    justifyContent: "center",
    width: 36,
  },
  modalHeader: {
    alignItems: "center",
    borderBottomWidth: StyleSheet.hairlineWidth,
    flexDirection: "row",
    gap: 12,
    paddingBottom: 12,
    paddingHorizontal: 18,
  },
  modalHeaderText: { flex: 1, gap: 2 },
  modalRoot: { flex: 1 },
  modalSubtitle: { fontSize: 12.5, fontWeight: "500", lineHeight: 17 },
  modalTitle: { fontSize: 20, fontWeight: "800", letterSpacing: -0.3 },
  placeholderText: {
    fontSize: 12.5,
    fontWeight: "500",
    lineHeight: 18,
    maxWidth: 260,
    textAlign: "center",
  },
  placeholderTitle: { fontSize: 15, fontWeight: "800" },
  positionBlock: { borderTopWidth: 1, gap: 10, paddingTop: 14 },
  positionField: { flex: 1, gap: 4 },
  positionInput: {
    borderRadius: 10,
    borderWidth: 1,
    fontSize: 14,
    fontWeight: "700",
    paddingHorizontal: 10,
    paddingVertical: 8,
    textAlign: "center",
  },
  positionLabel: { fontSize: 11.5, fontWeight: "600" },
  positionRow: { flexDirection: "row", gap: 8 },
  productHeading: {
    alignItems: "center",
    flexDirection: "row",
    gap: 10,
    justifyContent: "space-between",
  },
  productHeadingText: { flex: 1, gap: 2 },
  productName: { fontSize: 19, fontWeight: "800", letterSpacing: -0.3 },
  productStep: { fontSize: 12.5, fontWeight: "500" },
  referenceCard: {
    alignItems: "center",
    borderRadius: 16,
    borderWidth: 1,
    flexDirection: "row",
    gap: 12,
    padding: 12,
  },
  referenceImageWrap: {
    alignItems: "center",
    height: 80,
    justifyContent: "center",
    overflow: "hidden",
    width: 58,
  },
  referenceText: { flex: 1, fontSize: 12, fontWeight: "500", lineHeight: 17 },
  scrollContent: {
    gap: 16,
    paddingBottom: 48,
    paddingHorizontal: 18,
    paddingTop: 16,
  },
  sectionCard: { borderRadius: 18, borderWidth: 1, gap: 10, padding: 14 },
  selectorIcon: {
    alignItems: "center",
    borderRadius: 12,
    borderWidth: 1,
    height: 38,
    justifyContent: "center",
    width: 38,
  },
  selectorLabel: {
    fontSize: 11,
    fontWeight: "700",
    letterSpacing: 0.6,
    textTransform: "uppercase",
  },
  selectorRow: {
    alignItems: "center",
    borderRadius: 16,
    borderWidth: 1,
    flexDirection: "row",
    gap: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  selectorText: { flex: 1, gap: 2 },
  selectorValue: { fontSize: 14.5, fontWeight: "700" },
  sheetBackdrop: { flex: 1 },
  sheetFooter: { paddingHorizontal: 18, paddingTop: 12 },
  sheetHandle: { borderRadius: 999, height: 4, width: 40 },
  sheetHandleWrap: { alignItems: "center", paddingBottom: 10, paddingTop: 10 },
  sheetHeaderWrap: { paddingHorizontal: 18 },
  sheetList: { gap: 8, paddingBottom: 8, paddingHorizontal: 18 },
  sheetOverlay: {
    backgroundColor: "rgba(0, 0, 0, 0.55)",
    flex: 1,
    justifyContent: "flex-end",
  },
  sheetPanel: {
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    borderWidth: 1,
    maxHeight: "82%",
    paddingTop: 2,
  },
  sheetRow: {
    alignItems: "center",
    borderRadius: 14,
    borderWidth: 1,
    flexDirection: "row",
    gap: 10,
    paddingHorizontal: 12,
    paddingVertical: 11,
  },
  sheetRowLabel: { flex: 1, fontSize: 14, fontWeight: "700" },
  sheetSummary: { flex: 1, fontSize: 12.5, fontWeight: "600" },
  sheetSwatch: { borderRadius: 999, borderWidth: 1, height: 22, width: 22 },
  sheetToolRow: {
    alignItems: "center",
    flexDirection: "row",
    gap: 10,
    justifyContent: "space-between",
    paddingHorizontal: 18,
    paddingVertical: 12,
  },
  stageMessage: { gap: 12 },
  variantCount: { fontSize: 12, fontWeight: "600" },
  variantHeader: {
    alignItems: "center",
    flexDirection: "row",
    gap: 8,
    justifyContent: "space-between",
  },
  variantSelectors: { gap: 8 },
  variantTool: { fontSize: 12.5, fontWeight: "700" },
  variantTools: { flexDirection: "row", gap: 14 },
});
