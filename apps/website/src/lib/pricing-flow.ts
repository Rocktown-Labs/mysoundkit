import type { SignupAccountType } from "./onboarding-flow";

export const PREMIUM_INCLUDED_SEATS = 5;
export const PREMIUM_PLAN_CODE = "soundkit_premium";

export const fallbackBillingPlans = [
  {
    annualPriceCents: 0,
    audience: "artist" as const,
    code: "artist_free",
    entitlements: {},
    maxSeats: 1,
    monthlyPriceCents: 0,
    name: "SoundKit Free Artist",
  },
  {
    annualPriceCents: 0,
    audience: "all" as const,
    code: PREMIUM_PLAN_CODE,
    entitlements: {},
    maxSeats: PREMIUM_INCLUDED_SEATS,
    monthlyPriceCents: 1499,
    name: "SoundKit Premium",
  },
  {
    annualPriceCents: 0,
    audience: "fan" as const,
    code: "fan_free",
    entitlements: {},
    maxSeats: 1,
    monthlyPriceCents: 0,
    name: "SoundKit Free Fan",
  },
] as const;

export const premiumPlanCodeForAccount = (
  _accountType?: SignupAccountType | null
) => PREMIUM_PLAN_CODE;

export const normalizeSelectedPlanCode = ({
  accountType,
  planCode,
}: {
  accountType: SignupAccountType;
  planCode: string | null | undefined;
}) =>
  planCode === `${accountType}_free` ? `${accountType}_free` : PREMIUM_PLAN_CODE;

export const accountHomePathForAccount = (
  accountType: SignupAccountType | null | undefined
): "/" | "/dashboard" => (accountType === "artist" ? "/dashboard" : "/");

export const premiumSuccessPathForAccount = (
  accountType: SignupAccountType | null | undefined
): "/" | "/dashboard" => (accountType === "artist" ? "/dashboard" : "/");
