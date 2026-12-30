import { expo } from "@better-auth/expo";
import { stripe } from "@better-auth/stripe";
import { createDb } from "@soundkit/db";
import { userNotifications, userProfiles } from "@soundkit/db/schema/app";
import { member } from "@soundkit/db/schema/auth";
import * as schema from "@soundkit/db/schema/auth";
import { env } from "@soundkit/env/server";
import { isolatedSessionScope } from "@soundkit/env/session-scope";
import { getPreferredRecipientName } from "@soundkit/transactional/recipient-name";
import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { APIError, createAuthMiddleware } from "better-auth/api";
import { admin, bearer, organization } from "better-auth/plugins";
import { and, eq } from "drizzle-orm";
import { Stripe } from "stripe";

import { isPremiumPlanCode } from "./plan-limits";
import { createStripePlans } from "./plans";
import { persistSubscriptionPremiumPrice } from "./premium-pricing";
import { verifyTurnstileRequest } from "./turnstile";

const getEnvValue = (key: string) =>
    (env as unknown as Record<string, string | undefined>)[key]?.trim() ?? "",
  hostFromUrl = (value: string) => {
    try {
      return new URL(value).host;
    } catch {
      return "";
    }
  },
  uniqueValues = (values: string[]) => [...new Set(values.filter(Boolean))],
  getPublicSiteUrl = () =>
    getEnvValue("SOUNDKIT_PUBLIC_URL") ||
    getEnvValue("CORS_ORIGIN") ||
    "https://mysoundkit.com",
  getBioSiteUrl = () =>
    getEnvValue("SOUNDKIT_BIO_URL") || "https://soundkit.bio",
  getEmailFrom = () =>
    getEnvValue("SOUNDKIT_EMAIL_FROM") ||
    "SoundKit <noreply@news.mysoundkit.com>",
  getResendApiKey = () => getEnvValue("RESEND_API_KEY"),
  absoluteSiteUrl = (pathOrUrl: string) => {
    if (/^https?:\/\//u.test(pathOrUrl)) {
      return pathOrUrl;
    }

    return `${getPublicSiteUrl().replace(/\/$/u, "")}/${pathOrUrl.replace(/^\//u, "")}`;
  };

interface AuthEmailLink {
  description?: string;
  href: string;
  label: string;
}

interface AuthSubscriptionRow {
  id: string;
  plan?: string | null;
  referenceId?: string | null;
  status?: string | null;
}

const getRecipientUsername = async (email: string) => {
    const [profile] = await createDb()
      .select({ username: userProfiles.username })
      .from(userProfiles)
      .innerJoin(schema.user, eq(schema.user.id, userProfiles.userId))
      .where(eq(schema.user.email, email))
      .limit(1);

    return profile?.username ?? null;
  },
  sendAuthNotificationEmail = async ({
    actionUrl,
    body,
    ctaLabel,
    email,
    eyebrow,
    footerNote,
    heading,
    idempotencyKey,
    links,
    previewText,
    recipientName,
    subject,
    tag,
  }: {
    actionUrl: string;
    body: string;
    ctaLabel: string;
    email: string;
    eyebrow: string;
    footerNote: string;
    heading: string;
    idempotencyKey: string;
    links?: AuthEmailLink[];
    previewText: string;
    recipientName: string;
    subject: string;
    tag: string;
  }) => {
    const apiKey = getResendApiKey();

    if (!apiKey) {
      console.info(
        `${subject} for ${email}: auth email skipped (Resend not configured)`
      );
      return;
    }

    const recipientUsername = await getRecipientUsername(email),
      greetingName = getPreferredRecipientName({
        email,
        name: recipientName,
        username: recipientUsername,
      }),
      publicSiteUrl = getPublicSiteUrl(),
      [{ renderTransactionalNotificationEmail }, { Resend }] =
        await Promise.all([
          import("@soundkit/transactional"),
          import("resend"),
        ]),
      { html, text } = await renderTransactionalNotificationEmail({
        actionUrl,
        assetBaseUrl: publicSiteUrl,
        body,
        ctaLabel,
        eyebrow,
        footerNote,
        heading,
        links,
        previewText,
        recipientName: greetingName,
        subject,
      }),
      resend = new Resend(apiKey),
      { error } = await resend.emails.send(
        {
          from: getEmailFrom(),
          html,
          subject,
          tags: [{ name: "email_type", value: tag }],
          text,
          to: [email],
        },
        { idempotencyKey }
      );

    if (error) {
      console.warn("Auth email failed", {
        email,
        error: error.message,
        tag,
      });
    }
  },
  sendOrganizationInviteEmail = ({
    email,
    id,
    inviterName,
    organizationName,
  }: {
    email: string;
    id: string;
    inviterName?: string | null;
    organizationName?: string | null;
  }) =>
    sendAuthNotificationEmail({
      actionUrl: `${env.BETTER_AUTH_URL.replace(/\/$/u, "")}/invite/${id}`,
      body: `${inviterName ?? "Someone"} invited you to join ${organizationName ?? "their SoundKit workspace"}. Accept the invite to manage music, releases, and team activity together.`,
      ctaLabel: "Accept invite",
      email,
      eyebrow: "Workspace invite",
      footerNote:
        "You are receiving this because someone invited this email address to a SoundKit workspace.",
      heading: "You are invited to SoundKit",
      idempotencyKey: `org-invite/${id}`,
      previewText: `${inviterName ?? "Someone"} invited you to join ${organizationName ?? "SoundKit"}.`,
      recipientName: "there",
      subject: `Invite to ${organizationName ?? "SoundKit"}`,
      tag: "org_invite",
    }),
  sendPremiumWelcomeEmail = ({
    email,
    name,
    subscriptionId,
  }: {
    email: string;
    name?: string | null;
    plan: string;
    subscriptionId: string;
  }) =>
    sendAuthNotificationEmail({
      actionUrl: absoluteSiteUrl("/dashboard"),
      body: "Your SoundKit Premium access is active for $14.99/month. Watch live battles and stream full releases as a fan, and upload music, sell releases, and get paid as an artist — all in one plan.",
      ctaLabel: "Open SoundKit",
      email,
      eyebrow: "Premium active",
      footerNote:
        "You are receiving this because SoundKit Premium is active on your account.",
      heading: "Welcome to SoundKit Premium",
      idempotencyKey: `welcome-premium/${subscriptionId}`,
      links: [
        {
          description:
            "Watch live battles and listen to full premieres and releases.",
          href: absoluteSiteUrl("/dashboard"),
          label: "Watch live battles",
        },
        {
          description:
            "Complete Stripe verification so fans can purchase your music and send tips.",
          href: absoluteSiteUrl("/dashboard/career/payments"),
          label: "Set up artist payments",
        },
        {
          description:
            "Add audio, cover art, credits, and release details in one place.",
          href: absoluteSiteUrl("/dashboard/tracks/new"),
          label: "Upload a track",
        },
      ],
      previewText: "Your $14.99/month SoundKit Premium access is active.",
      recipientName: name ?? "there",
      subject: "Welcome to SoundKit Premium",
      tag: "welcome_premium",
    }),
  sendPasswordResetEmail = async ({
    email,
    name,
    url,
  }: {
    email: string;
    name?: string | null;
    url: string;
  }) => {
    const urlHash = [
      ...new Uint8Array(
        await crypto.subtle.digest("SHA-256", new TextEncoder().encode(url))
      ),
    ]
      .map((byte) => byte.toString(16).padStart(2, "0"))
      .join("");
    return sendAuthNotificationEmail({
      actionUrl: url,
      body: "We received a request to reset your SoundKit password. Use the secure link below to choose a new one.",
      ctaLabel: "Reset password",
      email,
      eyebrow: "Account security",
      footerNote:
        "If you did not request this, you can ignore this email and your password will stay the same.",
      heading: "Reset your SoundKit password",
      idempotencyKey: `password-reset/${email}/${urlHash}`,
      previewText: "Use this secure link to reset your SoundKit password.",
      recipientName: name ?? "there",
      subject: "Reset your SoundKit password",
      tag: "password_reset",
    });
  },
  sendEmailVerificationEmail = async ({
    email,
    name,
    url,
  }: {
    email: string;
    name?: string | null;
    url: string;
  }) => {
    const urlHash = [
      ...new Uint8Array(
        await crypto.subtle.digest("SHA-256", new TextEncoder().encode(url))
      ),
    ]
      .map((byte) => byte.toString(16).padStart(2, "0"))
      .join("");
    return sendAuthNotificationEmail({
      actionUrl: url,
      body: "Confirm this email address so SoundKit can keep your account secure and send the account updates you ask for.",
      ctaLabel: "Verify email",
      email,
      eyebrow: "Verify email",
      footerNote:
        "You are receiving this because this email address was used for a SoundKit account.",
      heading: "Verify your SoundKit email",
      idempotencyKey: `email-verification/${email}/${urlHash}`,
      previewText: "Confirm your SoundKit email address.",
      recipientName: name ?? "there",
      subject: "Verify your SoundKit email",
      tag: "email_verification",
    });
  },
  isPremiumPlan = (plan: string | null | undefined) =>
    isPremiumPlanCode(plan),
  addPremiumNotification = async ({
    subscriptionId,
    userId,
  }: {
    plan: string;
    subscriptionId: string;
    userId: string;
  }) => {
    await createDb()
      .insert(userNotifications)
      .values({
        id: `premium_active:${subscriptionId}:${userId}`,
        link: "/dashboard",
        message:
          "Welcome to SoundKit Premium ($14.99/month). Watch live battles, stream full releases, and use the artist tools to release music and get paid — all in one plan.",
        title: "Welcome to SoundKit Premium",
        type: "premium_active",
        userId,
      })
      .onConflictDoNothing();
  },
  sendPremiumWelcomeForSubscription = async ({
    id,
    plan,
    referenceId,
    status,
  }: AuthSubscriptionRow) => {
    if (!(id && referenceId && isPremiumPlan(plan))) {
      return;
    }
    const premiumPlan = plan ?? "";

    if (!(status === "active" || status === "trialing")) {
      return;
    }

    const [directUser] = await createDb()
      .select({
        email: schema.user.email,
        name: schema.user.name,
      })
      .from(schema.user)
      .where(eq(schema.user.id, referenceId))
      .limit(1);

    if (directUser) {
      await addPremiumNotification({
        plan: premiumPlan,
        subscriptionId: id,
        userId: referenceId,
      });
      await sendPremiumWelcomeEmail({
        email: directUser.email,
        name: directUser.name,
        plan: premiumPlan,
        subscriptionId: id,
      });
      return;
    }

    const [owner] = await createDb()
      .select({
        email: schema.user.email,
        id: schema.user.id,
        name: schema.user.name,
      })
      .from(member)
      .innerJoin(schema.user, eq(schema.user.id, member.userId))
      .where(
        and(eq(member.organizationId, referenceId), eq(member.role, "owner"))
      )
      .limit(1);

    if (owner) {
      await addPremiumNotification({
        plan: premiumPlan,
        subscriptionId: id,
        userId: owner.id,
      });
      await sendPremiumWelcomeEmail({
        email: owner.email,
        name: owner.name,
        plan: premiumPlan,
        subscriptionId: id,
      });
    }
  },
  createStripeClient = () => {
    const secretKey = getEnvValue("STRIPE_SECRET_KEY");

    if (!secretKey) {
      return null;
    }

    return new Stripe(secretKey, {
      apiVersion: "2026-02-25.clover",
    });
  };

export const createAuth = () => {
  const bioSiteUrl = getBioSiteUrl(),
    db = createDb(),
    authHost = hostFromUrl(env.BETTER_AUTH_URL),
    siteHost = hostFromUrl(env.CORS_ORIGIN),
    isLocalAuthUrl =
      env.BETTER_AUTH_URL.includes("localhost") ||
      env.BETTER_AUTH_URL.includes("127.0.0.1"),
    isDevelopment =
      globalThis.process?.env.NODE_ENV === "development" || isLocalAuthUrl,
    sessionScope = isolatedSessionScope(env.BETTER_AUTH_URL),
    stripeClient = createStripeClient(),
    stripeWebhookSecret = getEnvValue("STRIPE_BETTER_AUTH_WEBHOOK_SECRET"),
    allowedAuthHosts = uniqueValues([
      authHost,
      siteHost,
      "mysoundkit.com",
      "www.mysoundkit.com",
      hostFromUrl(bioSiteUrl),
      "*.mysoundkit.com",
    ]),
    dynamicBaseURL = isDevelopment
      ? env.BETTER_AUTH_URL
      : {
          allowedHosts: allowedAuthHosts,
          fallback: env.BETTER_AUTH_URL,
          protocol: "https" as const,
        };

  return betterAuth({
    advanced: {
      ...(sessionScope ? { cookiePrefix: sessionScope.cookiePrefix } : {}),
      crossSubDomainCookies: {
        domain: sessionScope?.domain ?? "mysoundkit.com",
        enabled: !isDevelopment,
      },
      defaultCookieAttributes: {
        httpOnly: true,
        sameSite: "lax",
        secure: !isDevelopment,
      },
    },
    basePath: "/auth",
    baseURL: dynamicBaseURL,
    database: drizzleAdapter(db, {
      provider: "pg",
      schema,
    }),
    databaseHooks: {
      subscription: {
        create: {
          after: (subscriptionRow: AuthSubscriptionRow) =>
            sendPremiumWelcomeForSubscription(subscriptionRow),
        },
        update: {
          after: (subscriptionRow: AuthSubscriptionRow) =>
            sendPremiumWelcomeForSubscription(subscriptionRow),
        },
      },
      user: {
        create: {
          before: (user) =>
            Promise.resolve({
              data: {
                ...user,
                role: "user",
              },
            }),
        },
      },
    },
    emailAndPassword: {
      enabled: true,
      revokeSessionsOnPasswordReset: true,
      sendResetPassword: ({ user, url }) =>
        sendPasswordResetEmail({
          email: user.email,
          name: user.name,
          url,
        }),
    },
    emailVerification: {
      sendOnSignUp: true,
      sendVerificationEmail: ({ user, url }) =>
        sendEmailVerificationEmail({
          email: user.email,
          name: user.name,
          url,
        }),
    },
    hooks: {
      before: createAuthMiddleware(async (ctx) => {
        const actionByPath: Record<string, string> = {
            "/request-password-reset": "forgot_password",
            "/sign-in/email": "login",
            "/sign-up/email": "signup",
          },
          action = actionByPath[ctx.path];
        if (!action) {
          return;
        }

        if (!ctx.request) {
          throw APIError.from("FORBIDDEN", {
            code: "TURNSTILE_FAILED",
            message: "Security verification failed. Please try again.",
          });
        }

        const valid = await verifyTurnstileRequest({
          action,
          request: ctx.request,
        });
        if (!valid) {
          throw APIError.from("FORBIDDEN", {
            code: "TURNSTILE_FAILED",
            message: "Security verification failed. Please try again.",
          });
        }
      }),
    },
    plugins: [
      admin({
        defaultRole: "user",
      }),
      bearer(),
      organization({
        allowUserToCreateOrganization: true,
        requireEmailVerificationOnInvitation: true,
        sendInvitationEmail: (data) =>
          sendOrganizationInviteEmail({
            email: data.email,
            id: data.id,
            inviterName: data.inviter?.user?.name,
            organizationName: data.organization?.name,
          }),
        teams: {
          enabled: true,
        },
      }),
      ...(stripeClient && stripeWebhookSecret
        ? [
            stripe({
              createCustomerOnSignUp: true,
              organization: {
                enabled: true,
                getCustomerCreateParams: (org) =>
                  Promise.resolve({
                    metadata: {
                      organizationId: org.id,
                      source: "soundkit",
                    },
                    name: org.name,
                  }),
              },
              stripeClient,
              stripeWebhookSecret,
              subscription: {
                authorizeReference: async ({ action, referenceId, user }) => {
                  if (!referenceId) {
                    return false;
                  }

                  if (referenceId === user.id) {
                    return true;
                  }

                  const [membership] = await db
                    .select({ role: member.role })
                    .from(member)
                    .where(
                      and(
                        eq(member.organizationId, referenceId),
                        eq(member.userId, user.id)
                      )
                    );

                  if (!membership) {
                    return false;
                  }

                  if (
                    action === "upgrade-subscription" ||
                    action === "cancel-subscription" ||
                    action === "restore-subscription" ||
                    action === "billing-portal"
                  ) {
                    return membership.role === "owner";
                  }

                  return true;
                },
                enabled: true,
                getCheckoutSessionParams: () => ({
                  params: {
                    allow_promotion_codes: true,
                    integration_identifier: `soundkit_${crypto
                      .randomUUID()
                      .replaceAll("-", "")
                      .slice(0, 8)}`,
                  },
                }),
                onSubscriptionComplete: async ({
                  stripeSubscription,
                  subscription: completedSubscription,
                }) => {
                  await persistSubscriptionPremiumPrice({
                    stripeSubscription,
                    subscriptionId: completedSubscription.id,
                  });
                },
                onSubscriptionCreated: async ({
                  stripeSubscription,
                  subscription: createdSubscription,
                }) => {
                  await persistSubscriptionPremiumPrice({
                    stripeSubscription,
                    subscriptionId: createdSubscription.id,
                  });
                },
                onSubscriptionUpdate: async ({
                  stripeSubscription,
                  subscription: updatedSubscription,
                }) => {
                  await persistSubscriptionPremiumPrice({
                    stripeSubscription,
                    subscriptionId: updatedSubscription.id,
                  });
                },
                plans: createStripePlans,
              },
            }),
          ]
        : []),
      expo(),
    ],
    rateLimit: {
      customRules: {
        "/forget-password": {
          max: 3,
          window: 60,
        },
        "/sign-in/email": {
          max: 5,
          window: 60,
        },
        "/sign-up/email": {
          max: 5,
          window: 60,
        },
      },
      enabled: true,
      max: 100,
      window: 60,
    },
    secret: env.BETTER_AUTH_SECRET,
    socialProviders:
      getEnvValue("GOOGLE_CLIENT_ID") && getEnvValue("GOOGLE_CLIENT_SECRET")
        ? {
            google: {
              clientId: getEnvValue("GOOGLE_CLIENT_ID"),
              clientSecret: getEnvValue("GOOGLE_CLIENT_SECRET"),
            },
          }
        : undefined,
    trustedOrigins: [
      env.CORS_ORIGIN,
      env.BETTER_AUTH_URL,
      bioSiteUrl,
      "https://mysoundkit.com",
      "https://www.mysoundkit.com",
      "https://*.mysoundkit.com",
      "soundkit://",
      "soundkit://**",
      "exp://",
      "exp://**",
      "exp://192.168.*.*:*/**",
      ...(isDevelopment ? ["http://localhost:8081"] : []),
    ],
  });
};
