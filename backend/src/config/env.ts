import dotenv from "dotenv";
import { z } from "zod";

dotenv.config();

// Preserve the former spelling for deployments that already configured it.
if (!process.env.FILE_STORAGE_DRIVER && process.env.STORAGE_DRIVER) {
  process.env.FILE_STORAGE_DRIVER = process.env.STORAGE_DRIVER;
}

const knownWeakSecrets = new Set([
  "change-me",
  "secret",
  "secret123",
  "password123",
  "jwt-secret",
  "refresh-secret",
  "license-secret",
]);

const strongSecret = (name: string) =>
  z.string()
    .min(32, `${name} must be at least 32 characters for security`)
    .refine((value) => {
      const normalized = value.trim().toLowerCase();
      return !knownWeakSecrets.has(normalized)
        && !normalized.includes("generate_a_long_random")
        && !normalized.includes("replace-me")
        && !normalized.includes("replace-with")
        && !normalized.includes("your-secret");
    }, `${name} must not use a known placeholder or weak secret`);

const optionalNonEmptyString = () => z.preprocess(
  (value) => value === "" ? undefined : value,
  z.string().min(1).optional(),
);
const optionalUrl = () => z.preprocess(
  (value) => value === "" ? undefined : value,
  z.string().url().optional(),
);

const envSchema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  PORT: z.string().default("4000"),
  DATABASE_URL: z.string().min(1, "DATABASE_URL is required"),
  SCOPED_API_TOKEN_AUDIENCE: z.string().regex(/^[a-zA-Z0-9._-]{1,80}$/).optional(),
  JWT_SECRET: strongSecret("JWT_SECRET"),
  REFRESH_TOKEN_SECRET: strongSecret("REFRESH_TOKEN_SECRET"),
  TOKEN_EXPIRES_IN: z.string().default("15m"),
  REFRESH_TOKEN_EXPIRES_IN: z.string().default("7d"),
  SHARED_QUOTAS_ENABLED: z.enum(["true", "false"]).default("false"),
  REDIS_URL: z.string().default("redis://localhost:6379"),
  LICENSE_SERVER_URL: z.string().default("http://license-server:5000"),
  CORS_ORIGIN: z.string().optional(),
  APP_BASE_URL: z.string().url().optional(),
  UPLOAD_CLAMD_PORT: z.preprocess(v => v === "" ? undefined : v, z.coerce.number().int().min(1).max(65535).optional()),
  STORAGE_BUCKET: z.string().default("local"),
  FILE_STORAGE_DRIVER: z.enum(["local", "s3"]).default("local"),
  // Deprecated alias retained only for existing local deployments. New config
  // must use FILE_STORAGE_DRIVER.
  STORAGE_DRIVER: z.enum(["local", "s3"]).optional(),
  STORAGE_BASE_PATH: z.string().default("./storage"),
  S3_ENDPOINT: optionalUrl(),
  S3_REGION: z.string().default("us-east-1"),
  S3_BUCKET: optionalNonEmptyString(),
  S3_ACCESS_KEY_ID: optionalNonEmptyString(),
  S3_SECRET_ACCESS_KEY: optionalNonEmptyString(),
  S3_FORCE_PATH_STYLE: z.enum(["true", "false"]).default("true"),
  // Email configuration
  SMTP_HOST: z.string().default("smtp.gmail.com"),
  SMTP_PORT: z.string().default("587"),
  SMTP_SECURE: z.string().default("false"),
  SMTP_USER: z.string().optional(),
  SMTP_PASSWORD: z.string().optional(),
  SMTP_ENABLED: z.enum(["true", "false"]).default("false"),
  EMAIL_FROM: z.string().default("noreply@eoffice.local"),
  EMAIL_FROM_NAME: z.string().default("E-Office"),
  AUTH_COOKIE_NAME: z.string().default("esign_rt"),
  AUTH_COOKIE_SECURE: z.enum(["true", "false"]).default("false"),
  AUTH_COOKIE_SAME_SITE: z.enum(["lax", "strict", "none"]).default("lax"),
  AUTH_COOKIE_DOMAIN: z.string().optional(),
  AUTH_MODE: z.enum(["local", "oidc"]).default("local"),
  OIDC_ISSUER_URL: optionalUrl(),
  OIDC_CLIENT_ID: optionalNonEmptyString(),
  OIDC_CLIENT_SECRET: optionalNonEmptyString(),
  OIDC_REDIRECT_URI: optionalUrl(),
  AUTO_INIT_DB: z.enum(["true", "false"]).default("false"),
  DEMO_PUBLIC_USER_EMAILS: z.preprocess(
    (value) => value === "" ? undefined : value,
    z.string().optional(),
  ),
  DEMO_PUBLIC_USER_PASSWORD: z.preprocess(
    (value) => value === "" ? undefined : value,
    z.string().min(16, "DEMO_PUBLIC_USER_PASSWORD must be at least 16 characters").optional(),
  ),
  DISABLE_LICENSE_CHECK: z.string().default("false"),
  DYNAMIC_FORMS_ENABLED: z.enum(["true", "false"]).default("false"),
  // Application builder and record runtime remain opt-in until the EX11/12 migration is deployed.
  APPLICATIONS_ENABLED: z.enum(["true", "false"]).default("false"),
  TENANT_OWNER_TRANSFER_ENABLED: z.enum(["true", "false"]).default("false"),
  DOCX_TEMPLATE_ENABLED: z.enum(["true", "false"]).default("false"),
  WORKFLOW_CONDITIONS_ENABLED: z.enum(["true", "false"]).default("false"),
  FORM_WORKFLOW_CONDITIONS_ENABLED: z.enum(["true", "false"]).default("false"),
  ERP_CONNECTION_BINDINGS: z.string().default("[]"),
  GRANT_CEILING_ENABLED: z.enum(["true", "false"]).default("false"),
  ERP_INTEGRATION_ENABLED: z.enum(["true", "false"]).default("false"),
  DOCX_CONVERTER_SOCKET: z.literal("/app/converter/worker.sock").optional(),
  LIBREOFFICE_BIN: z.string().default(process.platform === "win32" ? "soffice.exe" : "libreoffice"),
  DOCX_CONVERTER_PROFILE_VERSION: z.string().min(1).default("libreoffice-writer-v1"),
  RATE_LIMIT_BYPASS_EMAILS: z.string().optional(),
  RATE_LIMIT_STRICT_MAX: z.coerce.number().int().positive().default(10),
  OWNER_RECOVERY_TENANT_ID: optionalNonEmptyString(),
  OWNER_RECOVERY_AUDIENCE: optionalNonEmptyString(),
  OWNER_RECOVERY_MAKER_KEY: optionalNonEmptyString(),
  OWNER_RECOVERY_CHECKER_KEY: optionalNonEmptyString(),
  INTERNAL_PROVISIONING_KEY: optionalNonEmptyString(),
  // OPTIONAL keeps USB-token PAdES-B-B signing operational when LT services are absent.
  // PADES_TARGET_LEVEL remains for deployments created before this mode existed.
  PADES_LT_ENRICHMENT_MODE: z.enum(["DISABLED", "OPTIONAL", "REQUIRED"]).optional(),
  PADES_TARGET_LEVEL: z.enum(["B", "LT"]).default("B"),
  PADES_TRUSTSTORE_PATH: optionalNonEmptyString(),
  PADES_TRUSTSTORE_TYPE: z.string().default("JKS"),
  PADES_TRUSTSTORE_PASSWORD: z.string().optional(),
  PADES_HTTP_CONNECT_TIMEOUT_MS: z.coerce.number().int().positive().default(5000),
  PADES_HTTP_READ_TIMEOUT_MS: z.coerce.number().int().positive().default(15000),
  PADES_HTTP_MAX_RESPONSE_BYTES: z.coerce.number().int().positive().default(8388608),
  PADES_HTTP_MAX_REDIRECTS: z.coerce.number().int().min(0).max(10).default(3),
  PADES_TSA_URL: optionalUrl(),
  PADES_TSA_USERNAME: z.string().optional(),
  PADES_TSA_PASSWORD: z.string().optional(),
  PADES_TSA_POLICY_OID: z.preprocess(
    (value) => value === "" ? undefined : value,
    z.string().regex(/^\d+(?:\.\d+)+$/).optional(),
  ),
  PADES_PROXY_HOST: optionalNonEmptyString(),
  PADES_PROXY_PORT: z.coerce.number().int().min(0).max(65535).default(0),
  PADES_ALLOWED_REVOCATION_PROTOCOLS: z.string().default("http,https"),
}).superRefine((value, ctx) => {
  const ltMode = value.PADES_LT_ENRICHMENT_MODE || (value.PADES_TARGET_LEVEL === "LT" ? "REQUIRED" : "OPTIONAL");
  if (ltMode === "REQUIRED" && !value.PADES_TSA_URL) ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["PADES_TSA_URL"], message: "PADES_LT_CONFIG_INVALID" });
  if (ltMode === "REQUIRED" && value.PADES_TSA_URL && new URL(value.PADES_TSA_URL).protocol !== "https:") ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["PADES_TSA_URL"], message: "PADES_LT_CONFIG_INVALID" });
  if (ltMode === "REQUIRED" && !value.PADES_TRUSTSTORE_PATH) ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["PADES_TRUSTSTORE_PATH"], message: "PADES_LT_CONFIG_INVALID" });
  if (ltMode === "REQUIRED" && Boolean(value.PADES_TSA_USERNAME) !== Boolean(value.PADES_TSA_PASSWORD)) ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["PADES_TSA_USERNAME"], message: "PADES_LT_CONFIG_INVALID" });
  const protocols = value.PADES_ALLOWED_REVOCATION_PROTOCOLS.split(",").map((item) => item.trim().toLowerCase()).filter(Boolean);
  if (!protocols.length || protocols.some((protocol) => protocol !== "http" && protocol !== "https")) {
    ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["PADES_ALLOWED_REVOCATION_PROTOCOLS"], message: "Only http and https are supported" });
  }
  if (value.AUTH_COOKIE_SAME_SITE === "none" && value.AUTH_COOKIE_SECURE !== "true") {
    ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["AUTH_COOKIE_SECURE"], message: "SameSite=None requires Secure" });
  }
  if (value.AUTH_MODE === "oidc") {
    if (!value.OIDC_ISSUER_URL || new URL(value.OIDC_ISSUER_URL).protocol !== "https:") {
      ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["OIDC_ISSUER_URL"], message: "OIDC_ISSUER_URL must use HTTPS when AUTH_MODE=oidc" });
    }
    if (!value.OIDC_CLIENT_ID) ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["OIDC_CLIENT_ID"], message: "OIDC_CLIENT_ID is required when AUTH_MODE=oidc" });
    if (!value.OIDC_CLIENT_SECRET) ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["OIDC_CLIENT_SECRET"], message: "OIDC_CLIENT_SECRET is required when AUTH_MODE=oidc" });
    if (!value.OIDC_REDIRECT_URI) ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["OIDC_REDIRECT_URI"], message: "OIDC_REDIRECT_URI is required when AUTH_MODE=oidc" });
    if (value.OIDC_REDIRECT_URI) {
      const redirect = new URL(value.OIDC_REDIRECT_URI);
      const local = new Set(["localhost", "127.0.0.1", "[::1]"]);
      if (redirect.protocol !== "https:" && !(value.NODE_ENV !== "production" && redirect.protocol === "http:" && local.has(redirect.hostname))) {
        ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["OIDC_REDIRECT_URI"], message: "OIDC_REDIRECT_URI must use HTTPS outside local development" });
      }
    }
  }
  if (value.NODE_ENV !== "production") return;

  // Docker demo also uses NODE_ENV=production. Only loopback may use cleartext.
  const local = new Set(["localhost", "127.0.0.1", "[::1]"]);
  const parseOrigin = (raw: string) => {
    try {
      const url = new URL(raw);
      if (url.username || url.password || url.hostname.includes("*")) return null;
      if (url.protocol === "https:" || (url.protocol === "http:" && local.has(url.hostname))) return url;
    } catch { /* Report configuration errors without echoing input. */ }
    return null;
  };
  if (value.APP_BASE_URL) {
    const app = parseOrigin(value.APP_BASE_URL);
    if (!app) ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["APP_BASE_URL"], message: "Use HTTPS outside loopback" });
    if (app?.protocol === "https:" && value.AUTH_COOKIE_SECURE !== "true") {
      ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["AUTH_COOKIE_SECURE"], message: "HTTPS requires Secure refresh cookies" });
    }
    if (value.CORS_ORIGIN?.split(",").some(raw => {
      const origin = parseOrigin(raw.trim());
      return !origin || origin.origin !== raw.trim() || origin.protocol !== app?.protocol;
    })) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["CORS_ORIGIN"], message: "Use exact origins with the application scheme" });
    }
  }

  if (!value.CORS_ORIGIN?.trim() || value.CORS_ORIGIN.split(",").some((origin) => !origin.trim() || origin.trim() === "*")) {
    ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["CORS_ORIGIN"], message: "CORS_ORIGIN must be an explicit, non-wildcard origin in production" });
  }

  if (!value.APP_BASE_URL) {
    ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["APP_BASE_URL"], message: "APP_BASE_URL is required in production" });
  }

  if (value.SMTP_ENABLED === "true" && (!value.SMTP_HOST || !value.SMTP_USER || !value.SMTP_PASSWORD || !value.EMAIL_FROM)) {
    ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["SMTP_ENABLED"], message: "SMTP_HOST, SMTP_USER, SMTP_PASSWORD, and EMAIL_FROM are required when SMTP_ENABLED=true" });
  }

  if (value.RATE_LIMIT_BYPASS_EMAILS?.trim()) {
    ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["RATE_LIMIT_BYPASS_EMAILS"], message: "RATE_LIMIT_BYPASS_EMAILS must be empty in production" });
  }
}).transform((value) => ({
  ...value,
  PADES_LT_ENRICHMENT_MODE: value.PADES_LT_ENRICHMENT_MODE || (value.PADES_TARGET_LEVEL === "LT" ? "REQUIRED" : "OPTIONAL"),
}));

export type AppEnv = z.infer<typeof envSchema>;

export const env: AppEnv = envSchema.parse(process.env);
