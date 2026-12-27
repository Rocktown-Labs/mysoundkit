/* oxlint-disable one-var, sort-vars, complexity, react/purity, react/set-state-in-effect, react-hooks/exhaustive-deps, no-void, no-nested-ternary, react/todo */
/* eslint-disable one-var, sort-vars, complexity, react/purity, react/set-state-in-effect, react-hooks/exhaustive-deps, no-void, no-nested-ternary, react/todo */
import { Ionicons } from "@expo/vector-icons";
import * as DocumentPicker from "expo-document-picker";
import * as Haptics from "expo-haptics";
import * as ImagePicker from "expo-image-picker";
import { Stack } from "expo-router";
import { useMemo, useRef, useState } from "react";
import {
  Alert,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";

import { Container } from "@/components/container";
import {
  CheckRow,
  CreationButton,
  CreationPageHeader,
  CreationTextField,
  DateField,
  EmptyNote,
  ErrorBanner,
  FieldLabel,
  InfoBanner,
  LoadingRow,
  StepFooter,
  SummaryRow,
  useCreationTheme,
} from "@/components/creation/creation-controls";
import { SelectField } from "@/components/creation/select-field";
import { StepAccordion } from "@/components/creation/step-accordion";
import type { StepAccordionItem } from "@/components/creation/step-accordion";
import {
  AD_BILLING_OPTIONS,
  AD_CAMPAIGN_STATUS_LABELS,
  AD_FORMAT_OPTIONS,
  AD_PLACEMENT_OPTIONS,
  AD_SCOPE_OPTIONS,
  AD_TARGET_OPTIONS,
  DEFAULT_AD_TARGETS,
  DEFAULT_BUDGET_DOLLARS,
  DEFAULT_IMPRESSION_CAP,
  adFormatLabel,
  buildAdCampaignPayload,
  creativeFormatForMime,
  defaultPlacementForFormat,
  formatCents,
  isSubmittableCampaignStatus,
  placementLabel,
  selectTargetsForScope,
  validateAdCampaign,
} from "@/lib/ads-protocol";
import type {
  AdBillingType,
  AdCampaignFormInput,
  AdCreativeFormat,
  AdPlacement,
  AdTargetScope,
} from "@/lib/ads-protocol";
import { MEDIA_BASE_URL } from "@/lib/api";
import { authClient } from "@/lib/auth-client";
import {
  NativeApiError,
  useAdCampaignsQuery,
  useAdWalletQuery,
  useCreateAdCampaignMutation,
  useSubmitAdCampaignMutation,
} from "@/lib/soundkit-api";
import type { AdCampaignSummary } from "@/lib/soundkit-api";
import { uploadTrackFile } from "@/lib/track-upload";
import { formatFileSize } from "@/lib/track-upload-protocol";

type AdStepId = "budget" | "creative" | "details" | "targeting";

interface PickedCreative {
  readonly mimeType: string;
  readonly name: string;
  readonly size: number;
  readonly uri: string;
}

const STEP_IDS: readonly AdStepId[] = [
    "details",
    "targeting",
    "creative",
    "budget",
  ],
  statusColor = (status: string): string => {
    if (status === "active") {
      return "#34D399";
    }
    if (status === "pending_review") {
      return "#F5B942";
    }
    if (status === "rejected") {
      return "#E05D4D";
    }
    return "#9A9A9A";
  },
  resolveAdError = (error: unknown): string => {
    if (error instanceof NativeApiError) {
      if (error.status === 401) {
        return "Sign in again to manage ad campaigns.";
      }
      if (error.status === 403) {
        return "Your account can't run ad campaigns yet.";
      }
      if (error.status === 402) {
        return "Add funds to your ad wallet before submitting this campaign.";
      }
      if (error.status === 400 && error.message) {
        return error.message;
      }
      if (error.status === 503) {
        return "Ad campaigns aren't available on the server yet. Try again later.";
      }
    }
    return "We couldn't finish that request. Please try again.";
  };

/** Dashboard ads: wallet, campaigns, and a compact four-step campaign builder. */
export function AdsScreen() {
  const { theme } = useCreationTheme(),
    { data: session } = authClient.useSession(),
    signedIn = Boolean(session?.user),
    walletQuery = useAdWalletQuery(signedIn),
    campaignsQuery = useAdCampaignsQuery(signedIn),
    createCampaignMutation = useCreateAdCampaignMutation(),
    submitCampaignMutation = useSubmitAdCampaignMutation();

  const scrollRef = useRef<ScrollView>(null);

  const [lastStepNumber, setLastStepNumber] = useState(1),
    [step, setStep] = useState<null | AdStepId>("details"),
    [name, setName] = useState(""),
    [placement, setPlacement] = useState<AdPlacement>("audio_preroll"),
    [format, setFormat] = useState<AdCreativeFormat>("audio"),
    [destinationUrl, setDestinationUrl] = useState(""),
    [targetScope, setTargetScope] = useState<AdTargetScope>("north-america"),
    [targetCodes, setTargetCodes] = useState<string[]>([...DEFAULT_AD_TARGETS]),
    [creativeFile, setCreativeFile] = useState<PickedCreative | null>(null),
    [creativeUrl, setCreativeUrl] = useState(""),
    [creativeImageUrl, setCreativeImageUrl] = useState(""),
    [uploadedCreativeUrl, setUploadedCreativeUrl] = useState<null | string>(
      null
    ),
    [uploadPercent, setUploadPercent] = useState<null | number>(null),
    [budgetDollars, setBudgetDollars] = useState(DEFAULT_BUDGET_DOLLARS),
    [dailyImpressionCap, setDailyImpressionCap] = useState(
      DEFAULT_IMPRESSION_CAP
    ),
    [billingType, setBillingType] = useState<AdBillingType>("prepaid_wallet"),
    [allowConquest, setAllowConquest] = useState(false),
    [startDate, setStartDate] = useState<Date | null>(null),
    [endDate, setEndDate] = useState<Date | null>(null),
    [formError, setFormError] = useState<null | string>(null),
    [errorStepId, setErrorStepId] = useState<null | AdStepId>(null),
    [actionError, setActionError] = useState<null | string>(null),
    [isSubmitting, setIsSubmitting] = useState(false),
    [publishStage, setPublishStage] = useState(""),
    [busyCampaignId, setBusyCampaignId] = useState<null | string>(null);

  const wallet = walletQuery.data,
    campaigns = campaignsQuery.data ?? [],
    draftCount = campaigns.filter((campaign) =>
      isSubmittableCampaignStatus(campaign.status)
    ).length,
    scopeLabel =
      AD_SCOPE_OPTIONS.find((option) => option.value === targetScope)?.label ??
      "North America",
    scopeTargets = useMemo(
      () =>
        AD_TARGET_OPTIONS.filter(
          (option) => option.regionGroup === targetScope
        ),
      [targetScope]
    ),
    placementLabelValue =
      AD_PLACEMENT_OPTIONS.find((option) => option.value === placement)
        ?.label ?? placementLabel(placement),
    formatLabelValue = adFormatLabel(format),
    billingLabelValue =
      AD_BILLING_OPTIONS.find((option) => option.value === billingType)
        ?.label ?? "Prepaid wallet",
    effectiveCreativeUrl = uploadedCreativeUrl ?? creativeUrl,
    stepIndex = step ? STEP_IDS.indexOf(step) : -1,
    stepNumber = stepIndex >= 0 ? stepIndex + 1 : lastStepNumber,
    formInput: AdCampaignFormInput = {
      allowConquest,
      billingType,
      budgetDollars,
      creativeImageUrl,
      creativeUrl: effectiveCreativeUrl,
      dailyImpressionCap,
      destinationUrl,
      endDate,
      format,
      name,
      placement,
      startDate,
      targetCodes,
    };

  const clearError = () => {
    setFormError(null);
    setErrorStepId(null);
  };

  const failWith = (stepId: AdStepId, message: string) => {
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
      const nextIndex = STEP_IDS.indexOf(nextStep as AdStepId);
      if (nextIndex !== -1) {
        setLastStepNumber(nextIndex + 1);
      }
    }
    setStep(nextStep as null | AdStepId);
  };

  const validateUpTo = (from: AdStepId): boolean => {
    const fromIndex = STEP_IDS.indexOf(from);
    for (let index = 0; index <= fromIndex; index += 1) {
      const issue = validateAdCampaign({
        ...formInput,
        // Only validate fields from completed steps plus the current one.
        budgetDollars:
          index >= STEP_IDS.indexOf("budget") ? budgetDollars : "50",
        creativeImageUrl:
          index >= STEP_IDS.indexOf("creative") ? creativeImageUrl : undefined,
        creativeUrl:
          index >= STEP_IDS.indexOf("creative")
            ? effectiveCreativeUrl
            : "https://example.com",
        targetCodes:
          index >= STEP_IDS.indexOf("targeting")
            ? targetCodes
            : [...DEFAULT_AD_TARGETS],
      });
      if (issue) {
        failWith(issue.stepId, issue.message);
        return false;
      }
    }
    return true;
  };

  const advance = (from: AdStepId, to: AdStepId) => {
    if (from !== "details" && !validateUpTo(from)) {
      return;
    }
    if (from === "details") {
      const issue = validateAdCampaign({
        ...formInput,
        budgetDollars: "50",
        creativeUrl: "https://example.com",
        targetCodes: [...DEFAULT_AD_TARGETS],
      });
      if (issue) {
        failWith(issue.stepId, issue.message);
        return;
      }
    }
    clearError();
    const nextIndex = STEP_IDS.indexOf(to);
    if (nextIndex !== -1) {
      setLastStepNumber(nextIndex + 1);
    }
    setStep(to);
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
  };

  const applyFormat = (nextFormat: AdCreativeFormat) => {
    setFormat(nextFormat);
    setPlacement(defaultPlacementForFormat(nextFormat));
    clearError();
  };

  const pickCreativeFile = async () => {
    if (isSubmitting) {
      return;
    }
    try {
      if (format === "image") {
        const result = await ImagePicker.launchImageLibraryAsync({
          allowsEditing: false,
          mediaTypes: ["images"],
          quality: 0.9,
          selectionLimit: 1,
        });
        if (result.canceled || !result.assets?.[0]) {
          return;
        }
        const [asset] = result.assets,
          fileName = asset.fileName || `ad-${Date.now()}.jpg`,
          size = asset.fileSize ?? 0;
        if (size <= 0) {
          failWith("creative", "That image looks empty. Pick another file.");
          return;
        }
        setCreativeFile({
          mimeType: asset.mimeType || "image/jpeg",
          name: fileName,
          size,
          uri: asset.uri,
        });
      } else {
        const result = await DocumentPicker.getDocumentAsync({
          copyToCacheDirectory: true,
          multiple: false,
          type: format === "video" ? ["video/*"] : ["audio/*"],
        });
        if (result.canceled || !result.assets?.[0]) {
          return;
        }
        const [asset] = result.assets,
          size = asset.size ?? 0;
        if (size <= 0) {
          failWith("creative", "That file looks empty. Pick another file.");
          return;
        }
        const detected = creativeFormatForMime(asset.mimeType, asset.name);
        if (detected !== format) {
          setFormat(detected);
          setPlacement(defaultPlacementForFormat(detected));
        }
        setCreativeFile({
          mimeType: asset.mimeType || `${format}/mp4`,
          name: asset.name,
          size,
          uri: asset.uri,
        });
      }
      setUploadedCreativeUrl(null);
      setUploadPercent(null);
      clearError();
      void Haptics.selectionAsync();
    } catch {
      failWith("creative", "Couldn't open your files. Please try again.");
    }
  };

  const removeCreativeFile = () => {
    setCreativeFile(null);
    setUploadedCreativeUrl(null);
    setUploadPercent(null);
    void Haptics.selectionAsync();
  };

  const resetForm = () => {
    setName("");
    setPlacement("audio_preroll");
    setFormat("audio");
    setDestinationUrl("");
    setTargetScope("north-america");
    setTargetCodes([...DEFAULT_AD_TARGETS]);
    setCreativeFile(null);
    setCreativeUrl("");
    setCreativeImageUrl("");
    setUploadedCreativeUrl(null);
    setUploadPercent(null);
    setBudgetDollars(DEFAULT_BUDGET_DOLLARS);
    setDailyImpressionCap(DEFAULT_IMPRESSION_CAP);
    setBillingType("prepaid_wallet");
    setAllowConquest(false);
    setStartDate(null);
    setEndDate(null);
    clearError();
  };

  const submitNewCampaign = async () => {
    const issue = validateAdCampaign(formInput);
    if (issue) {
      failWith(issue.stepId, issue.message);
      return;
    }
    clearError();
    setActionError(null);
    setIsSubmitting(true);
    try {
      let finalCreativeUrl = effectiveCreativeUrl;
      if (creativeFile && !uploadedCreativeUrl) {
        setPublishStage("Uploading creative");
        setUploadPercent(0);
        const uploaded = await uploadTrackFile({
          file: {
            name: creativeFile.name,
            size: creativeFile.size,
            type: creativeFile.mimeType,
            uri: creativeFile.uri,
          },
          onProgress: (fraction) => {
            const clamped = Math.max(0.01, Math.min(1, fraction));
            setUploadPercent(Math.round(clamped * 100));
          },
          route: "media",
        });
        setUploadPercent(100);
        finalCreativeUrl = `${MEDIA_BASE_URL}/${uploaded.key}`;
        setUploadedCreativeUrl(finalCreativeUrl);
      }

      if (!finalCreativeUrl.trim()) {
        failWith("creative", "Upload a creative file or add a direct link.");
        return;
      }

      setPublishStage("Creating campaign");
      const payload = buildAdCampaignPayload({
        ...formInput,
        creativeUrl: finalCreativeUrl,
      });
      const created = await createCampaignMutation.mutateAsync(payload);
      if (created?.id) {
        setPublishStage("Submitting for review");
        await submitCampaignMutation.mutateAsync(created.id);
      }
      await Promise.all([campaignsQuery.refetch(), walletQuery.refetch()]);
      resetForm();
      setStep(null);
      Alert.alert(
        "Campaign submitted",
        "We'll review your campaign before it starts running."
      );
    } catch (error) {
      failWith("budget", resolveAdError(error));
    } finally {
      setIsSubmitting(false);
      setPublishStage("");
      setUploadPercent(null);
    }
  };

  const submitExistingCampaign = async (campaign: AdCampaignSummary) => {
    setActionError(null);
    setBusyCampaignId(campaign.id);
    try {
      await submitCampaignMutation.mutateAsync(campaign.id);
      await campaignsQuery.refetch();
    } catch (error) {
      setActionError(resolveAdError(error));
    } finally {
      setBusyCampaignId(null);
    }
  };

  const toggleTarget = (code: string) => {
    setTargetCodes((current) =>
      current.includes(code)
        ? current.filter((entry) => entry !== code)
        : [...current, code]
    );
    clearError();
  };

  const renderDetailsStep = () => (
    <>
      <CreationTextField
        editable={!isSubmitting}
        label="Campaign Name"
        maxLength={120}
        onChangeText={(value) => {
          setName(value);
          clearError();
        }}
        placeholder="e.g. Summer Single Pre-Roll"
        required
        theme={theme}
        value={name}
      />
      <View style={styles.fieldBlock}>
        <FieldLabel theme={theme}>Creative Format</FieldLabel>
        <SelectField
          accessibilityLabel="Creative format"
          disabled={isSubmitting}
          onChange={(label) => {
            const match = AD_FORMAT_OPTIONS.find(
              (option) => option.label === label
            );
            if (match) {
              applyFormat(match.value);
            }
          }}
          options={AD_FORMAT_OPTIONS.map((option) => option.label)}
          sheetTitle="Choose creative format"
          value={formatLabelValue}
        />
      </View>
      <View style={styles.fieldBlock}>
        <FieldLabel theme={theme}>Placement</FieldLabel>
        <SelectField
          accessibilityLabel="Placement"
          disabled={isSubmitting}
          onChange={(label) => {
            const match = AD_PLACEMENT_OPTIONS.find(
              (option) => option.label === label
            );
            if (match) {
              setPlacement(match.value);
              clearError();
            }
          }}
          options={AD_PLACEMENT_OPTIONS.map((option) => option.label)}
          sheetTitle="Choose placement"
          value={placementLabelValue}
        />
      </View>
      <CreationTextField
        autoCapitalize="none"
        autoCorrect={false}
        editable={!isSubmitting}
        keyboardType="url"
        label="Destination Link"
        onChangeText={(value) => {
          setDestinationUrl(value);
          clearError();
        }}
        placeholder="https://yoursite.com/release"
        required
        theme={theme}
        value={destinationUrl}
      />
      {errorStepId === "details" ? (
        <ErrorBanner message={formError} theme={theme} />
      ) : null}
      <StepFooter
        nextLabel="Next: Targeting"
        onNext={() => advance("details", "targeting")}
        theme={theme}
      />
    </>
  );

  const renderTargetingStep = () => (
    <>
      <View style={styles.fieldBlock}>
        <FieldLabel theme={theme}>Region</FieldLabel>
        <SelectField
          accessibilityLabel="Target region"
          disabled={isSubmitting}
          onChange={(label) => {
            const match = AD_SCOPE_OPTIONS.find(
              (option) => option.label === label
            );
            if (!match) {
              return;
            }
            setTargetScope(match.value);
            setTargetCodes(
              match.value === "north-america"
                ? [...DEFAULT_AD_TARGETS]
                : selectTargetsForScope(match.value)
            );
            clearError();
          }}
          options={AD_SCOPE_OPTIONS.map((option) => option.label)}
          sheetTitle="Choose target region"
          value={scopeLabel}
        />
        <Text style={[styles.helperText, { color: theme.mutedText }]}>
          {targetCodes.length} of {scopeTargets.length} selected
        </Text>
      </View>

      <View
        style={[
          styles.targetList,
          { backgroundColor: theme.muted, borderColor: theme.border },
        ]}
      >
        {scopeTargets.map((option) => (
          <CheckRow
            checked={targetCodes.includes(option.code)}
            key={option.code}
            label={option.label}
            onToggle={() => toggleTarget(option.code)}
            theme={theme}
          />
        ))}
      </View>

      {errorStepId === "targeting" ? (
        <ErrorBanner message={formError} theme={theme} />
      ) : null}
      <StepFooter
        nextLabel="Next: Creative"
        onBack={() => advance("targeting", "details")}
        onNext={() => advance("targeting", "creative")}
        theme={theme}
      />
    </>
  );

  const renderCreativeStep = () => (
    <>
      <View style={styles.fieldBlock}>
        <FieldLabel theme={theme}>Creative File</FieldLabel>
        {creativeFile ? (
          <View
            style={[
              styles.fileCard,
              { backgroundColor: theme.muted, borderColor: theme.border },
            ]}
          >
            <View
              style={[
                styles.fileIcon,
                { backgroundColor: "rgba(184, 163, 255, 0.14)" },
              ]}
            >
              <Ionicons
                color={theme.primary}
                name={
                  format === "image"
                    ? "image"
                    : format === "video"
                      ? "videocam"
                      : "musical-notes"
                }
                size={18}
              />
            </View>
            <View style={styles.fileText}>
              <Text
                numberOfLines={1}
                style={[styles.fileName, { color: theme.text }]}
              >
                {creativeFile.name}
              </Text>
              <Text style={[styles.fileMeta, { color: theme.mutedText }]}>
                {formatFileSize(creativeFile.size)}
                {uploadPercent !== null && !uploadedCreativeUrl
                  ? ` · ${uploadPercent}%`
                  : uploadedCreativeUrl
                    ? " · Uploaded"
                    : ""}
              </Text>
            </View>
            <Pressable
              accessibilityLabel="Remove creative file"
              accessibilityRole="button"
              disabled={isSubmitting}
              hitSlop={8}
              onPress={removeCreativeFile}
              style={styles.removeButton}
            >
              <Ionicons color={theme.mutedText} name="close" size={18} />
            </Pressable>
          </View>
        ) : (
          <CreationButton
            disabled={isSubmitting}
            icon="cloud-upload-outline"
            label={
              format === "image"
                ? "Choose image"
                : format === "video"
                  ? "Choose video"
                  : "Choose audio file"
            }
            onPress={() => void pickCreativeFile()}
            theme={theme}
            variant="secondary"
          />
        )}
        <Text style={[styles.helperText, { color: theme.mutedText }]}>
          {creativeFile
            ? "You can replace the file or paste a direct link below."
            : "Or paste a direct link to the file below."}
        </Text>
      </View>

      <CreationTextField
        autoCapitalize="none"
        autoCorrect={false}
        editable={!isSubmitting && !uploadedCreativeUrl}
        keyboardType="url"
        label={creativeFile ? "Direct Link (Optional)" : "Creative Link"}
        onChangeText={(value) => {
          setCreativeUrl(value);
          clearError();
        }}
        placeholder="https://cdn.example.com/creative.mp3"
        required={!creativeFile}
        theme={theme}
        value={uploadedCreativeUrl ?? creativeUrl}
      />

      {format === "image" ? (
        <CreationTextField
          autoCapitalize="none"
          autoCorrect={false}
          editable={!isSubmitting}
          hint="Optional. Use this if the link above is a landing asset."
          keyboardType="url"
          label="Display Image Link (Optional)"
          onChangeText={(value) => {
            setCreativeImageUrl(value);
            clearError();
          }}
          placeholder="https://cdn.example.com/image.jpg"
          theme={theme}
          value={creativeImageUrl}
        />
      ) : null}

      {errorStepId === "creative" ? (
        <ErrorBanner message={formError} theme={theme} />
      ) : null}
      <StepFooter
        nextLabel="Next: Budget"
        onBack={() => advance("creative", "targeting")}
        onNext={() => advance("creative", "budget")}
        theme={theme}
      />
    </>
  );

  const renderBudgetStep = () => (
    <>
      <View style={styles.twoColumn}>
        <View style={styles.column}>
          <CreationTextField
            editable={!isSubmitting}
            keyboardType="decimal-pad"
            label="Daily Budget (USD)"
            onChangeText={(value) => {
              setBudgetDollars(value.replaceAll(/[^0-9.]/gu, ""));
              clearError();
            }}
            placeholder="50"
            required
            theme={theme}
            value={budgetDollars}
          />
        </View>
        <View style={styles.column}>
          <CreationTextField
            editable={!isSubmitting}
            keyboardType="number-pad"
            label="Daily Impression Cap"
            onChangeText={(value) => {
              setDailyImpressionCap(value.replaceAll(/[^0-9]/gu, ""));
              clearError();
            }}
            placeholder="1000"
            required
            theme={theme}
            value={dailyImpressionCap}
          />
        </View>
      </View>

      <View style={styles.fieldBlock}>
        <FieldLabel theme={theme}>Billing</FieldLabel>
        <SelectField
          accessibilityLabel="Billing type"
          disabled={isSubmitting}
          onChange={(label) => {
            const match = AD_BILLING_OPTIONS.find(
              (option) => option.label === label
            );
            if (match) {
              setBillingType(match.value);
              clearError();
            }
          }}
          options={AD_BILLING_OPTIONS.map((option) => option.label)}
          sheetTitle="Choose billing type"
          value={billingLabelValue}
        />
        <Text style={[styles.helperText, { color: theme.mutedText }]}>
          {AD_BILLING_OPTIONS.find((option) => option.value === billingType)
            ?.description ?? ""}
        </Text>
      </View>

      <CheckRow
        checked={allowConquest}
        label="Allow targeting competing artists' audiences"
        onToggle={() => {
          setAllowConquest((current) => !current);
          clearError();
        }}
        theme={theme}
      />

      <View style={styles.fieldBlock}>
        <FieldLabel theme={theme}>Start Date (Optional)</FieldLabel>
        {startDate ? (
          <View style={styles.dateRow}>
            <View style={styles.dateField}>
              <DateField
                label="Start Date"
                minimumDate={new Date()}
                mode="date"
                onChange={(value) => {
                  setStartDate(value);
                  clearError();
                }}
                theme={theme}
                value={startDate}
              />
            </View>
            <Pressable
              accessibilityLabel="Clear start date"
              accessibilityRole="button"
              hitSlop={8}
              onPress={() => setStartDate(null)}
              style={styles.removeButton}
            >
              <Ionicons color={theme.mutedText} name="close" size={18} />
            </Pressable>
          </View>
        ) : (
          <CreationButton
            disabled={isSubmitting}
            icon="calendar-outline"
            label="Set start date"
            onPress={() => setStartDate(new Date())}
            theme={theme}
            variant="secondary"
          />
        )}
      </View>

      <View style={styles.fieldBlock}>
        <FieldLabel theme={theme}>End Date (Optional)</FieldLabel>
        {endDate ? (
          <View style={styles.dateRow}>
            <View style={styles.dateField}>
              <DateField
                label="End Date"
                minimumDate={startDate ?? new Date()}
                mode="date"
                onChange={(value) => {
                  setEndDate(value);
                  clearError();
                }}
                theme={theme}
                value={endDate}
              />
            </View>
            <Pressable
              accessibilityLabel="Clear end date"
              accessibilityRole="button"
              hitSlop={8}
              onPress={() => setEndDate(null)}
              style={styles.removeButton}
            >
              <Ionicons color={theme.mutedText} name="close" size={18} />
            </Pressable>
          </View>
        ) : (
          <CreationButton
            disabled={isSubmitting}
            icon="calendar-outline"
            label="Set end date"
            onPress={() => {
              const next = new Date();
              next.setDate(next.getDate() + 7);
              setEndDate(next);
            }}
            theme={theme}
            variant="secondary"
          />
        )}
      </View>

      <View
        style={[
          styles.summaryCard,
          { backgroundColor: theme.muted, borderColor: theme.border },
        ]}
      >
        <SummaryRow
          label="Campaign"
          theme={theme}
          value={name.trim() || "Untitled"}
        />
        <SummaryRow
          label="Placement"
          theme={theme}
          value={`${placementLabelValue} · ${formatLabelValue}`}
        />
        <SummaryRow
          label="Audience"
          theme={theme}
          value={`${targetCodes.length} in ${scopeLabel}`}
        />
        <SummaryRow
          label="Daily spend"
          theme={theme}
          value={formatCents(Math.round(Number(budgetDollars || 0) * 100))}
        />
      </View>

      {isSubmitting ? (
        <InfoBanner
          icon="cloud-upload-outline"
          message={
            publishStage === "Uploading creative" && uploadPercent !== null
              ? `${publishStage} · ${uploadPercent}%`
              : `${publishStage || "Submitting"}...`
          }
          theme={theme}
        />
      ) : null}

      {errorStepId === "budget" ? (
        <ErrorBanner message={formError} theme={theme} />
      ) : null}

      <View style={styles.footerRow}>
        <View style={styles.footerBack}>
          <CreationButton
            disabled={isSubmitting}
            fullWidth
            label="Back"
            onPress={() => advance("budget", "creative")}
            theme={theme}
            variant="secondary"
          />
        </View>
        <View style={styles.footerNext}>
          <CreationButton
            disabled={isSubmitting}
            fullWidth
            icon="send-outline"
            label={isSubmitting ? "Submitting..." : "Create & Submit"}
            loading={isSubmitting}
            onPress={() => void submitNewCampaign()}
            theme={theme}
          />
        </View>
      </View>
    </>
  );

  const renderStepContent = (stepId: string) => {
    if (stepId === "details") {
      return renderDetailsStep();
    }
    if (stepId === "targeting") {
      return renderTargetingStep();
    }
    if (stepId === "creative") {
      return renderCreativeStep();
    }
    return renderBudgetStep();
  };

  const stepItems: StepAccordionItem[] = [
    {
      completed: Boolean(name.trim()),
      emptySubtitle: "Name, placement, and destination",
      icon: "megaphone-outline",
      id: "details",
      summary: name.trim() || null,
      title: "Campaign",
    },
    {
      completed: targetCodes.length > 0,
      emptySubtitle: "Choose where your ads can appear",
      icon: "location-outline",
      id: "targeting",
      summary: `${targetCodes.length} selected · ${scopeLabel}`,
      title: "Targeting",
    },
    {
      completed: Boolean(effectiveCreativeUrl.trim()),
      emptySubtitle: "Upload the ad file or paste a link",
      icon: "image-outline",
      id: "creative",
      summary:
        creativeFile?.name || (effectiveCreativeUrl ? "Link added" : null),
      title: "Creative",
    },
    {
      completed: false,
      emptySubtitle: "Daily budget, billing, and schedule",
      icon: "cash-outline",
      id: "budget",
      summary: `${formatCents(Math.round(Number(budgetDollars || 0) * 100))}/day`,
      title: "Budget",
    },
  ];

  const renderCampaignCard = (campaign: AdCampaignSummary) => {
    const busy = busyCampaignId === campaign.id,
      color = statusColor(campaign.status),
      canSubmit = isSubmittableCampaignStatus(campaign.status);

    return (
      <View
        key={campaign.id}
        style={[
          styles.campaignCard,
          { backgroundColor: theme.muted, borderColor: theme.border },
        ]}
      >
        <View style={styles.campaignHeader}>
          <View style={styles.campaignTitleBlock}>
            <Text
              numberOfLines={1}
              style={[styles.campaignTitle, { color: theme.text }]}
            >
              {campaign.name}
            </Text>
            <Text style={[styles.campaignMeta, { color: theme.mutedText }]}>
              {placementLabel(campaign.placement)} ·{" "}
              {adFormatLabel(campaign.creativeFormat)} ·{" "}
              {formatCents(campaign.dailyBudgetCents)}/day
            </Text>
          </View>
          <View style={[styles.statusPill, { borderColor: color }]}>
            <Text style={[styles.statusText, { color }]}>
              {AD_CAMPAIGN_STATUS_LABELS[campaign.status] ?? campaign.status}
            </Text>
          </View>
        </View>

        <View style={styles.metricsRow}>
          <View style={styles.metric}>
            <Text style={[styles.metricValue, { color: theme.text }]}>
              {campaign.metrics.impressions.toLocaleString()}
            </Text>
            <Text style={[styles.metricLabel, { color: theme.mutedText }]}>
              Impressions
            </Text>
          </View>
          <View style={styles.metric}>
            <Text style={[styles.metricValue, { color: theme.text }]}>
              {campaign.metrics.clicks.toLocaleString()}
            </Text>
            <Text style={[styles.metricLabel, { color: theme.mutedText }]}>
              Clicks
            </Text>
          </View>
          <View style={styles.metric}>
            <Text style={[styles.metricValue, { color: theme.text }]}>
              {formatCents(campaign.metrics.spendCents)}
            </Text>
            <Text style={[styles.metricLabel, { color: theme.mutedText }]}>
              Spend
            </Text>
          </View>
        </View>

        {canSubmit ? (
          <CreationButton
            disabled={busy}
            fullWidth
            icon="send-outline"
            label={busy ? "Submitting..." : "Submit for Review"}
            loading={busy}
            onPress={() => void submitExistingCampaign(campaign)}
            theme={theme}
            variant="secondary"
          />
        ) : null}
      </View>
    );
  };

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
                  void walletQuery.refetch();
                  void campaignsQuery.refetch();
                }}
                refreshing={
                  walletQuery.isRefetching || campaignsQuery.isRefetching
                }
                tintColor={theme.primary}
              />
            }
            showsVerticalScrollIndicator={false}
            style={{ backgroundColor: theme.background }}
          >
            <CreationPageHeader
              stepLabel={`Step ${stepNumber} of 4`}
              subtitle="Build an ad campaign and track how it performs."
              theme={theme}
              title="Ads"
            />

            {signedIn ? null : (
              <InfoBanner
                message="Sign in to create and manage ad campaigns."
                theme={theme}
              />
            )}

            <View
              style={[
                styles.walletCard,
                { backgroundColor: theme.muted, borderColor: theme.border },
              ]}
            >
              <View style={styles.walletText}>
                <Text style={[styles.walletLabel, { color: theme.mutedText }]}>
                  Ad Wallet
                </Text>
                {wallet ? (
                  <Text style={[styles.walletValue, { color: theme.text }]}>
                    {formatCents(wallet.balanceCents, wallet.currency || "USD")}
                  </Text>
                ) : walletQuery.isLoading ? (
                  <LoadingRow label="Loading balance" theme={theme} />
                ) : (
                  <Text style={[styles.walletValue, { color: theme.text }]}>
                    {formatCents(0)}
                  </Text>
                )}
              </View>
              {draftCount > 0 ? (
                <View style={[styles.statusPill, { borderColor: "#F5B942" }]}>
                  <Text style={[styles.statusText, { color: "#F5B942" }]}>
                    {draftCount} ready to submit
                  </Text>
                </View>
              ) : null}
            </View>

            {actionError ? (
              <ErrorBanner message={actionError} theme={theme} />
            ) : null}
            {campaignsQuery.isError ? (
              <ErrorBanner
                message={resolveAdError(campaignsQuery.error)}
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
                Your Campaigns
              </Text>
              {campaignsQuery.isLoading ? (
                <LoadingRow label="Loading campaigns" theme={theme} />
              ) : campaigns.length === 0 ? (
                <EmptyNote
                  message="No campaigns yet. Build your first one above."
                  theme={theme}
                />
              ) : (
                <View style={styles.cardList}>
                  {campaigns.map((campaign) => renderCampaignCard(campaign))}
                </View>
              )}
            </View>
          </ScrollView>
        </KeyboardAvoidingView>
      </Container>
    </>
  );
}

const styles = StyleSheet.create({
  campaignCard: {
    borderRadius: 16,
    borderWidth: 1,
    gap: 10,
    padding: 14,
  },
  campaignHeader: {
    alignItems: "flex-start",
    flexDirection: "row",
    gap: 10,
    justifyContent: "space-between",
  },
  campaignMeta: { fontSize: 12, fontWeight: "600", marginTop: 2 },
  campaignTitle: { fontSize: 15, fontWeight: "800" },
  campaignTitleBlock: { flex: 1 },
  cardList: { gap: 10 },
  column: { flex: 1 },
  content: {
    gap: 16,
    paddingBottom: 56,
    paddingHorizontal: 20,
    paddingTop: 8,
  },
  dateField: { flex: 1 },
  dateRow: { alignItems: "center", flexDirection: "row", gap: 8 },
  fieldBlock: { gap: 10 },
  fileCard: {
    alignItems: "center",
    borderRadius: 16,
    borderWidth: 1,
    flexDirection: "row",
    gap: 12,
    padding: 12,
  },
  fileIcon: {
    alignItems: "center",
    borderRadius: 12,
    height: 40,
    justifyContent: "center",
    width: 40,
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
  metric: { flex: 1, gap: 2 },
  metricLabel: { fontSize: 10.5, fontWeight: "600" },
  metricValue: { fontSize: 14, fontWeight: "800" },
  metricsRow: { flexDirection: "row", gap: 10 },
  removeButton: {
    alignItems: "center",
    height: 32,
    justifyContent: "center",
    width: 32,
  },
  sectionTitle: { fontSize: 16, fontWeight: "800" },
  statusPill: {
    borderRadius: 999,
    borderWidth: 1,
    paddingHorizontal: 9,
    paddingVertical: 4,
  },
  statusText: { fontSize: 10.5, fontWeight: "800", letterSpacing: 0.4 },
  summaryCard: { borderRadius: 16, borderWidth: 1, gap: 10, padding: 14 },
  targetList: {
    borderRadius: 16,
    borderWidth: 1,
    gap: 4,
    padding: 12,
  },
  twoColumn: { flexDirection: "row", gap: 12 },
  walletCard: {
    alignItems: "center",
    borderRadius: 16,
    borderWidth: 1,
    flexDirection: "row",
    gap: 12,
    justifyContent: "space-between",
    padding: 14,
  },
  walletLabel: {
    fontSize: 11,
    fontWeight: "700",
    letterSpacing: 0.6,
    textTransform: "uppercase",
  },
  walletText: { flex: 1, gap: 3 },
  walletValue: { fontSize: 20, fontWeight: "800" },
});
