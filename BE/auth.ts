// Mục đích file: Cấu hình xác thực tài khoản, phiên đăng nhập và các tùy chọn bảo mật của ứng dụng.
import { betterAuth } from "better-auth";
import { addOAuthServerContext, APIError, createAuthMiddleware } from "better-auth/api";
import { admin, emailOTP } from "better-auth/plugins";
import { authDatabase } from "./db";
import { appUrl, appOrigins, customAppOrigin, railwayAuthHosts, railwayOrigin, requiredEnv } from "./config";
import { profileSchema } from "@/lib/profile";
import { googleOAuthConfig } from "./google-config";
import { mailReady, otpMessage, passwordResetMessage, sendMail } from "./mail";

function createAuth() {
  // Google chỉ bật khi đủ cấu hình; các bí mật được đọc từ môi trường máy chủ.
  const google = googleOAuthConfig();
  const relayGoogleCallback = !!google && railwayAuthHosts.length > 0;
  const otpEnabled = process.env.EMAIL_OTP_ENABLED === "true";
  // OTP phục vụ quên mật khẩu và xác minh tài khoản cũ để liên kết Google.
  if (otpEnabled && !mailReady())
    throw new Error("Cấu hình OTP yêu cầu dịch vụ email đầy đủ.");
  return betterAuth({
    appName: "DTU Academic Assistant",
    baseURL: railwayAuthHosts.length
      ? { allowedHosts: railwayAuthHosts, fallback: appUrl, protocol: "https" }
      : appUrl,
    secret: requiredEnv("BETTER_AUTH_SECRET"),
    database: authDatabase(),
    trustedOrigins: appOrigins,
    socialProviders: google ? { google: {
      ...google,
      ...(relayGoogleCallback ? { redirectURI: `${railwayOrigin}/api/auth/callback/google` } : {}),
    } } : {},
    hooks: {
      before: createAuthMiddleware(async (ctx) => {
        if (relayGoogleCallback) {
          const origin = new URL(ctx.context.baseURL).origin;
          if ((ctx.path === "/sign-in/social" || ctx.path === "/link-social") &&
              origin === customAppOrigin && ctx.body?.provider === "google") {
            await addOAuthServerContext({ returnGoogleCallbackToApp: true });
          }
          if (ctx.path === "/callback/:id" && ctx.method === "GET" && ctx.params?.id === "google" && origin === railwayOrigin) {
            const state = ctx.query?.state;
            if (typeof state === "string" && /^[A-Za-z0-9_-]{32}$/.test(state)) {
              const verification = await ctx.context.internalAdapter.findVerificationValue(`auth-state:${state}`);
              if (verification && verification.expiresAt.getTime() > Date.now()) {
                const saved = JSON.parse(verification.value);
                if (saved.oauthState === state && saved.serverContext?.returnGoogleCallbackToApp === true) {
                  // Route only this transaction to its original host. Better Auth there
                  // verifies the signed state cookie and exchanges the code using PKCE.
                  const destination = new URL("/api/auth/callback/google", customAppOrigin);
                  for (const key of ["state", "code", "error", "error_description", "iss"]) {
                    const value = ctx.query?.[key];
                    if (typeof value === "string") destination.searchParams.set(key, value);
                  }
                  ctx.setHeader("Cache-Control", "no-store");
                  ctx.setHeader("Referrer-Policy", "no-referrer");
                  throw ctx.redirect(destination.href);
                }
              }
            }
          }
        }
        if (ctx.path !== "/sign-up/email") return;
        const name = profileSchema.shape.name.safeParse(ctx.body?.name);
        if (!name.success)
          throw new APIError("BAD_REQUEST", { message: "Họ tên cần từ 2 đến 100 ký tự hợp lệ." });
        if (typeof ctx.body?.password === "string" && ctx.body.password.trim().length < 12)
          throw new APIError("BAD_REQUEST", { message: "Vui lòng nhập mật khẩu từ 12 ký tự, không tính khoảng trắng ở hai đầu." });
        return { context: { body: { ...ctx.body, name: name.data } } };
      }),
    },
    // Chỉ liên kết cùng email sau khi cả tài khoản cũ và email Google đã được xác minh.
    account: { accountLinking: { enabled: true, disableImplicitLinking: false, requireLocalEmailVerified: true, trustedProviders: [] } },
    emailAndPassword: {
      enabled: true,
      requireEmailVerification: false,
      minPasswordLength: 12,
      maxPasswordLength: 128,
      revokeSessionsOnPasswordReset: true,
      ...(mailReady()
        ? {
            sendResetPassword: async ({
              user,
              url,
            }: {
              user: { email: string };
              url: string;
            }) => {
              // Liên kết chỉ gửi tới email yêu cầu; không ghi link hay thông tin xác thực vào log.
              await sendMail(passwordResetMessage(user.email, url));
            },
          }
        : {}),
    },
    user: {
      additionalFields: {
        studentCode: {
          type: "string",
          required: false,
          validator: { input: profileSchema.shape.studentCode },
        },
        cohort: {
          type: "string",
          required: false,
          validator: { input: profileSchema.shape.cohort },
        },
        major: {
          type: "string",
          required: false,
          validator: { input: profileSchema.shape.major },
        },
      },
    },
    session: {
      expiresIn: 60 * 60 * 24 * 7,
      updateAge: 60 * 60 * 24,
      cookieCache: { enabled: false },
    },
    rateLimit: {
      enabled: true,
      storage: "database",
      window: 60,
      max: 60,
      customRules: {
        // SSR đọc phiên cho mỗi trang; không dùng chung hạn mức với thao tác đăng nhập.
        "/get-session": false,
        "/sign-in/email": { window: 60, max: 8 },
        "/sign-up/email": { window: 3600, max: 8 },
        "/request-password-reset": { window: 3600, max: 5 },
      },
    },
    advanced: {
      trustedProxyHeaders: railwayAuthHosts.length > 0,
      useSecureCookies: appUrl.startsWith("https://"),
      ipAddress: {
        ipAddressHeaders: process.env.VERCEL
          ? ["x-vercel-forwarded-for"]
          : ["x-dtu-client-ip"],
      },
    },
    // OTP băm trong CSDL, hết hạn sau 5 phút, có giới hạn thử và gửi lại.
    // Chặn xóa trực tiếp qua Better Auth; API ứng dụng kiểm tra dữ liệu và ghi nhật ký.
    disabledPaths: [
      "/admin/remove-user",
      ...(otpEnabled ? ["/sign-in/email-otp", "/send-verification-email", "/verify-email"] : []),
    ],
    plugins: [
      {
        id: "await-email-delivery",
        // Better Auth mặc định nuốt lỗi gửi thư; phải báo lỗi trước khi UI hiện ô OTP.
        init: () => ({ context: { runInBackgroundOrAwait: async (promise: void | Promise<unknown>) => {
          try { await promise; }
          catch { throw new APIError("SERVICE_UNAVAILABLE", { message: "Không thể gửi email. Vui lòng thử lại sau." }); }
        } } }),
      },
      admin({ defaultRole: "user", adminRoles: ["admin"] }),
      ...(otpEnabled
        ? [
            emailOTP({
              otpLength: 6,
              expiresIn: 300,
              allowedAttempts: 3,
              storeOTP: "hashed",
              resendStrategy: "rotate",
              rateLimit: { window: 60, max: 3 },
              sendVerificationOTP: async ({ email, otp, type }) => {
                if (type !== "forget-password" && type !== "email-verification")
                  throw new Error("Loại mã không được hỗ trợ.");
                await sendMail(otpMessage(email, otp, type === "email-verification"));
              },
            }),
          ]
        : []),
    ],
    logger: { disabled: true },
  });
}
let instance: ReturnType<typeof createAuth> | undefined;
export function getAuth() {
  return (instance ??= createAuth());
}
