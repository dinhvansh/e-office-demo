import { ApiError } from "../../core/errors/api-error";
import { env } from "../../config/env";
import crypto from "crypto";
import { prisma } from "../../config/prisma";

const API_TOKENS_SETTING_KEY = "api_tokens";

type StoredApiToken = {
  id: string;
  name: string;
  token_prefix: string;
  token_hash: string;
  scope?: "tenant.profile.read";
  audience?: string;
  expires_at?: string;
  tenant_id: number;
  created_by_user_id: number;
  created_by_email: string | null;
  created_at: string;
  last_used_at: string | null;
  revoked_at: string | null;
};

type PublicApiToken = Omit<StoredApiToken, "token_hash">;

const isStoredApiToken = (value: unknown): value is StoredApiToken => {
  if (!value || typeof value !== "object") {
    return false;
  }

  const token = value as Record<string, unknown>;

  return (
    typeof token.id === "string" &&
    typeof token.name === "string" &&
    typeof token.token_prefix === "string" &&
    typeof token.token_hash === "string" &&
    typeof token.tenant_id === "number" &&
    typeof token.created_by_user_id === "number" &&
    typeof token.created_at === "string"
  );
};

const sanitizeTokens = (value: unknown): StoredApiToken[] => {
  if (!Array.isArray(value)) {
    return [];
  }

  return value
    .filter(isStoredApiToken)
    .map((token) => ({
      ...token,
      created_by_email: token.created_by_email ?? null,
      last_used_at: token.last_used_at ?? null,
      revoked_at: token.revoked_at ?? null,
    }));
};

const toPublicToken = (token: StoredApiToken): PublicApiToken => ({
  id: token.id,
  name: token.name,
  token_prefix: token.token_prefix,
  tenant_id: token.tenant_id,
  created_by_user_id: token.created_by_user_id,
  created_by_email: token.created_by_email,
  created_at: token.created_at,
  last_used_at: token.last_used_at,
  revoked_at: token.revoked_at,
  ...(token.scope === "tenant.profile.read" ? {
    scope: token.scope, audience: token.audience, expires_at: token.expires_at,
  } : {}),
});

// The non-hex marker also prevents older binaries matching a scoped digest as a legacy token.
const hashToken = (token: string): string => {
  const digest = crypto.createHash("sha256").update(token).digest("hex");
  return token.startsWith("eo2_") ? "v2:" + digest : digest;
};

class ApiTokensService {
  private async getTenantTokens(tenantId: number): Promise<StoredApiToken[]> {
    const setting = await prisma.tenant_settings.findFirst({
      where: {
        tenant_id: tenantId,
        setting_key: API_TOKENS_SETTING_KEY,
      },
    });

    return sanitizeTokens(setting?.setting_value).filter((token) => token.tenant_id === tenantId);
  }

  // Serialize all writers on the same settings row, including the first two
  // creates. Never carry a token snapshot from outside this transaction.
  private async mutateTokens(
    tenantId: number,
    change:
      | { kind: "create"; token: StoredApiToken; actor: number }
      | { kind: "revoke"; id: string; actor: number }
      | { kind: "touch"; id: string }
  ): Promise<PublicApiToken | null> {
    return prisma.$transaction(async (tx) => {
      if (change.kind === "create") {
        await tx.tenant_settings.createMany({
          data: [{ tenant_id: tenantId, setting_key: API_TOKENS_SETTING_KEY, setting_value: [] }],
          skipDuplicates: true,
        });
      }

      const [setting] = await tx.$queryRaw<Array<{ id: number; setting_value: unknown }>>`
        SELECT id, setting_value FROM tenant_settings
        WHERE tenant_id = ${tenantId} AND setting_key = ${API_TOKENS_SETTING_KEY}
        FOR UPDATE
      `;
      if (!setting) return null;

      const tokens = sanitizeTokens(setting.setting_value);
      if (!Array.isArray(setting.setting_value) || tokens.length !== setting.setting_value.length) {
        throw ApiError.internal("Invalid token settings");
      }
      let token: StoredApiToken;
      if (change.kind === "create") {
        token = change.token;
        tokens.push(token);
      } else {
        token = tokens.find((item) => item.id === change.id && item.tenant_id === tenantId);
        if (!token) return null;
        if (token.revoked_at) return change.kind === "revoke" ? toPublicToken(token) : null;
        const now = new Date().toISOString();
        if (change.kind === "revoke") token.revoked_at = now;
        else token.last_used_at = now;
      }

      await tx.tenant_settings.update({
        where: { id: setting.id, tenant_id: tenantId },
        data: {
          setting_value: tokens,
          updated_by: change.kind === "touch" ? token.created_by_user_id : change.actor,
        },
      });
      return toPublicToken(token);
    });
  }

  async listForTenant(tenantId: number): Promise<PublicApiToken[]> {
    const tokens = await this.getTenantTokens(tenantId);
    return tokens
      .sort((a, b) => b.created_at.localeCompare(a.created_at))
      .map(toPublicToken);
  }

  async createForTenant(tenantId: number, userId: number, name: string): Promise<{ token: string; metadata: PublicApiToken }> {
    const creator = await prisma.users.findFirst({
      where: {
        id: userId,
        tenant_id: tenantId,
      },
      select: {
        email: true,
      },
    });

    if (!creator) throw ApiError.forbidden("Invalid token creator");

    const audience = env.SCOPED_API_TOKEN_AUDIENCE;
    const created = Date.now();
    const rawToken = audience
      ? `eo2_${tenantId}_${crypto.randomBytes(48).toString("hex")}`
      : `esign_${crypto.randomBytes(24).toString("hex")}${crypto.randomBytes(24).toString("hex")}`;
    const storedToken: StoredApiToken = {
      id: crypto.randomUUID(),
      name,
      token_prefix: `${rawToken.slice(0, 12)}...`,
      token_hash: hashToken(rawToken),
      ...(audience ? {
        scope: "tenant.profile.read" as const, audience,
        expires_at: new Date(created + 3600_000).toISOString(),
      } : {}),
      tenant_id: tenantId,
      created_by_user_id: userId,
      created_by_email: creator.email ?? null,
      created_at: new Date(created).toISOString(),
      last_used_at: null,
      revoked_at: null,
    };

    const metadata = await this.mutateTokens(tenantId, { kind: "create", token: storedToken, actor: userId });
    if (!metadata) throw ApiError.internal("Could not persist token");
    return { token: rawToken, metadata };
  }

  async revokeForTenant(tenantId: number, tokenId: string, userId: number): Promise<PublicApiToken | null> {
    return this.mutateTokens(tenantId, { kind: "revoke", id: tokenId, actor: userId });
  }

  async authenticate(rawToken: string): Promise<StoredApiToken | null> {
    const tokenHash = hashToken(rawToken);
    const audience = env.SCOPED_API_TOKEN_AUDIENCE;
    // Never fall back to legacy privileges for a scoped credential, even during rollback.
    if (rawToken.startsWith("eo2_")) {
      const match = /^eo2_([1-9][0-9]{0,9})_[a-f0-9]{96}$/.exec(rawToken);
      if (!audience || !match || Number(match[1]) > 2147483647) return null;
      const setting = await prisma.tenant_settings.findFirst({
        where: { tenant_id: Number(match[1]), setting_key: API_TOKENS_SETTING_KEY }, select: { setting_value: true },
      });
      if (!Array.isArray(setting?.setting_value)) return null;
      const candidates = (setting.setting_value as unknown[]).filter(isStoredApiToken).filter(t => t.token_hash === tokenHash);
      if (candidates.length !== 1) return null;
      const entry = candidates[0];
      const created = Date.parse(entry.created_at);
      const expires = Date.parse(entry.expires_at ?? "");
      const now = Date.now();
      if (entry.tenant_id !== Number(match[1]) || !/^[0-9a-f-]{36}$/.test(entry.id) || entry.revoked_at !== null || entry.scope !== "tenant.profile.read" ||
          entry.audience !== audience || !Number.isFinite(created) || !Number.isFinite(expires) ||
          created > now || expires <= now || expires - created > 3600_000 ||
          typeof entry.expires_at !== "string" || new Date(expires).toISOString() !== entry.expires_at) return null;
      return entry;
    }
    if (audience) return null;

    const settings = await prisma.tenant_settings.findMany({
      where: {
        setting_key: API_TOKENS_SETTING_KEY,
      },
      select: {
        tenant_id: true,
        setting_value: true,
      },
    });

    for (const setting of settings) {
      const tokens = sanitizeTokens(setting.setting_value);
      const matched = tokens.find(
        (token) => token.tenant_id === setting.tenant_id && token.token_hash === tokenHash && !token.revoked_at &&
          token.scope === undefined && token.audience === undefined && token.expires_at === undefined
      );

      if (matched) {
        return matched;
      }
    }

    return null;
  }

  async touchLastUsed(tenantId: number, tokenId: string): Promise<void> {
    await this.mutateTokens(tenantId, { kind: "touch", id: tokenId });
  }
}

export const apiTokensService = new ApiTokensService();
