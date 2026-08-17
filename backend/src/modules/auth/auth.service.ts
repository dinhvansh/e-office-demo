import bcrypt from "bcryptjs";
import { createHash, randomUUID } from "crypto";
import jwt, { JwtPayload, Secret, SignOptions } from "jsonwebtoken";
import { env } from "../../config/env";
import { prisma } from "../../config/prisma";
import { ApiError } from "../../core/errors/api-error";
import { authRepository } from "./auth.repository";
import { getAuthStatusError } from "./auth-status.policy";
import { AuthResponse, AuthTokens, LoginDto, TokenPayload } from "./auth.types";

type JwtClaims = JwtPayload & {
  sub: string;
  tenantId: number;
  role?: string | null;
  jti?: string;
};

type AuthUser = {
  id: number;
  email: string;
  password_hash: string;
  status: string | null;
  tenant_id: number;
  role: string | null;
  full_name?: string | null;
  phone?: string | null;
  avatar_url?: string | null;
  signature_image_path?: string | null;
  signature_type?: string | null;
  signature_updated_at?: Date | null;
  tenant: { name: string | null; plan: string | null; status: string | null } | null;
  user_roles: Array<{ role: { name: string } | null }>;
};

type AuthRepositoryPort = {
  findByEmail(email: string): PromiseLike<AuthUser | null>;
  findById(id: number): PromiseLike<AuthUser | null>;
};

type RefreshSessionPort = {
  revokeIfActive(input: { id: string; userId: number; tenantId: number }): Promise<void>;
};

const refreshSessionPort: RefreshSessionPort = {
  async revokeIfActive({ id, userId, tenantId }) {
    await prisma.refresh_sessions.updateMany({
      where: { id, user_id: userId, tenant_id: tenantId, revoked_at: null },
      data: { revoked_at: new Date() },
    });
  },
};

export class AuthService {
  constructor(
    private readonly repository: AuthRepositoryPort = authRepository,
    private readonly sessions: RefreshSessionPort = refreshSessionPort,
  ) {}

  async login(input: LoginDto): Promise<AuthResponse> {
    const user = await this.repository.findByEmail(input.email);
    if (!user) {
      throw ApiError.unauthorized("Invalid credentials", "INVALID_CREDENTIALS");
    }
    const isMatch = await bcrypt.compare(input.password, user.password_hash);
    if (!isMatch) {
      throw ApiError.unauthorized("Invalid credentials", "INVALID_CREDENTIALS");
    }
    this.assertAuthenticationAllowed(user.status, user.tenant?.status);
    // The system-level Super Admin marker must take precedence over tenant
    // RBAC role names such as Admin.
    const roles = user.user_roles?.map(ur => ur.role?.name).filter(Boolean) ?? [];
    const primaryRole = this.resolvePrimaryRole(user.role, roles);
    return this.buildAuthResponse(user, primaryRole);
  }

  async refresh(refreshToken: string): Promise<AuthResponse> {
    const payload = this.verifyRefreshToken(refreshToken);
    const user = await this.repository.findById(Number(payload.sub));
    if (!user) {
      throw ApiError.unauthorized("Invalid refresh token", "INVALID_REFRESH_TOKEN");
    }
    const statusError = getAuthStatusError(user.status, user.tenant?.status);
    if (statusError) {
      await this.sessions.revokeIfActive({
        id: payload.jti,
        userId: user.id,
        tenantId: user.tenant_id,
      });
      throw ApiError.forbidden(statusError.message, statusError.code);
    }
    const session = await prisma.refresh_sessions.findUnique({ where: { id: payload.jti } });
    if (!session || session.user_id !== user.id || session.tenant_id !== user.tenant_id ||
      session.expires_at <= new Date() || session.token_hash !== this.tokenHash(refreshToken)) {
      throw ApiError.unauthorized("Invalid refresh token", "INVALID_REFRESH_TOKEN");
    }
    if (session.revoked_at) {
      // A valid, previously rotated token is evidence of replay. Revoke every
      // descendant in the same family before rejecting the request.
      await prisma.refresh_sessions.updateMany({
        where: { family_id: session.family_id ?? session.id, user_id: user.id, tenant_id: user.tenant_id, revoked_at: null },
        data: { revoked_at: new Date() },
      });
      throw ApiError.unauthorized("Invalid refresh token", "INVALID_REFRESH_TOKEN");
    }
    // Keep refresh claims aligned with the current system-level role.
    const roles = user.user_roles?.map(ur => ur.role?.name).filter(Boolean) ?? [];
    const primaryRole = this.resolvePrimaryRole(user.role, roles);
    const response = await this.buildAuthResponse(user, primaryRole, session.family_id ?? session.id);
    const nextSessionId = this.verifyRefreshToken(response.tokens.refreshToken).jti!;
    try {
      const revoked = await prisma.refresh_sessions.updateMany({
        where: { id: session.id, revoked_at: null },
        data: { revoked_at: new Date(), replaced_by_id: nextSessionId },
      });
      if (revoked.count !== 1) {
        throw ApiError.conflict("Refresh token was already rotated", "CONCURRENT_MODIFICATION");
      }
    } catch (error) {
      await prisma.refresh_sessions.updateMany({
        where: { id: nextSessionId, revoked_at: null },
        data: { revoked_at: new Date() },
      });
      throw error;
    }
    return response;
  }

  verifyAccessToken(token: string): TokenPayload {
    return this.verifyToken(token, env.JWT_SECRET);
  }

  async logout(refreshToken: string): Promise<void> {
    try {
      const payload = this.verifyRefreshToken(refreshToken);
      await prisma.refresh_sessions.updateMany({
        where: { id: payload.jti, user_id: Number(payload.sub), tenant_id: payload.tenantId, revoked_at: null },
        data: { revoked_at: new Date() },
      });
    } catch {
      // Logout is idempotent; the controller always clears the browser cookie.
    }
  }

  private verifyToken(token: string, secret: string): TokenPayload {
    try {
      const decoded = jwt.verify(token, secret);
      if (typeof decoded === "string") {
        throw new Error("Malformed token payload");
      }
      const payload = decoded as JwtClaims;
      const userId = Number(payload.sub);
      if (!Number.isFinite(userId) || typeof payload.tenantId !== "number") {
        throw new Error("Missing token claims");
      }
      return {
        sub: userId,
        tenantId: payload.tenantId,
        role: payload.role ?? null,
      };
    } catch (error) {
      // Only log in development to avoid spam
      if (process.env.NODE_ENV === 'development') {
        console.error('[AUTH] Token verification failed:', {
          error: error instanceof Error ? error.message : 'Unknown error',
          tokenPreview: token.substring(0, 20) + '...',
        });
      }
      throw ApiError.unauthorized("Invalid token", "INVALID_TOKEN");
    }
  }

  private verifyRefreshToken(token: string): JwtClaims {
    try {
      const decoded = jwt.verify(token, env.REFRESH_TOKEN_SECRET);
      if (typeof decoded === "string") throw new Error("Malformed token payload");
      const payload = decoded as JwtClaims;
      if (!payload.jti || !payload.sub || typeof payload.tenantId !== "number") {
        throw new Error("Missing refresh session claims");
      }
      return payload;
    } catch {
      throw ApiError.unauthorized("Invalid refresh token", "INVALID_REFRESH_TOKEN");
    }
  }

  private async issueTokens(userId: number, tenantId: number, role?: string | null, familyId: string = randomUUID()): Promise<AuthTokens> {
    const claims: JwtClaims = {
      sub: userId.toString(),
      tenantId,
      role: role ?? null,
    };
    const accessSecret: Secret = env.JWT_SECRET;
    const refreshSecret: Secret = env.REFRESH_TOKEN_SECRET;
    const accessOptions: SignOptions = { expiresIn: env.TOKEN_EXPIRES_IN as unknown as SignOptions["expiresIn"] };
    const refreshOptions: SignOptions = { expiresIn: env.REFRESH_TOKEN_EXPIRES_IN as unknown as SignOptions["expiresIn"] };
    const accessToken = jwt.sign(claims, accessSecret, accessOptions);
    const sessionId = randomUUID();
    const refreshToken = jwt.sign({ ...claims, jti: sessionId }, refreshSecret, refreshOptions);
    const decoded = jwt.decode(refreshToken) as JwtPayload | null;
    if (!decoded?.exp) throw new Error("Refresh token expiry is missing");
    await prisma.refresh_sessions.create({
      data: {
        id: sessionId,
        family_id: familyId,
        user_id: userId,
        tenant_id: tenantId,
        token_hash: this.tokenHash(refreshToken),
        expires_at: new Date(decoded.exp * 1000),
      },
    });
    return { accessToken, refreshToken };
  }

  private resolvePrimaryRole(userRole: string | null | undefined, assignedRoleNames: string[]): string | null | undefined {
    if (userRole?.toLowerCase() === "super_admin") return "super_admin";
    return assignedRoleNames.includes("Admin") ? "Admin" : (assignedRoleNames[0] ?? userRole);
  }

  private tokenHash(token: string): string {
    return createHash("sha256").update(token).digest("hex");
  }

  private assertAuthenticationAllowed(
    userStatus: string | null | undefined,
    tenantStatus: string | null | undefined,
  ): void {
    const statusError = getAuthStatusError(userStatus, tenantStatus);
    if (statusError) {
      throw ApiError.forbidden(statusError.message, statusError.code);
    }
  }

  private async buildAuthResponse(
    user: AuthUser,
    role: string | null | undefined,
    familyId?: string,
  ): Promise<AuthResponse> {
    const tokens = await this.issueTokens(user.id, user.tenant_id, role, familyId);
    return {
      tokens,
      user: {
        id: user.id,
        email: user.email,
        role: role ?? null,
        full_name: user.full_name,
        phone: user.phone,
        avatar_url: user.avatar_url ? '/users/profile/avatar' : null,
        signature_image_url: user.signature_image_path ? '/users/profile/signature' : null,
        signature_type: user.signature_type,
        signature_updated_at: user.signature_updated_at,
      },
      tenant: {
        id: user.tenant_id,
        name: user.tenant?.name ?? null,
        plan: user.tenant?.plan ?? null,
        status: user.tenant?.status ?? null,
      },
    };
  }
}

export const authService = new AuthService();
