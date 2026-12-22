import crypto from "node:crypto";
import type {
  Allergen,
  DietPreference,
  DietaryTag,
  PrismaClient,
  UserRole,
} from "@twiggy/db";
import {
  DATASET_ALLERGEN_TO_ENUM,
  DIET_OPTION_TO_DIETARY_TAGS,
  DIET_OPTION_TO_PREFERENCE,
  DIET_PREFERENCE_TO_OPTION,
  ENUM_TO_DATASET_ALLERGEN,
  type ApiEnv,
  type DatasetAllergen,
  type DietOption,
  type EvalTokenRequest,
} from "@twiggy/shared";
import { AppError } from "../errors.js";
import {
  digestsEqual,
  generateDisabledPasswordHash,
  generateEvalBearerToken,
  hashBearerToken,
  isWellFormedEvalToken,
} from "./tokens.js";

export interface CreateEvalSessionInput {
  email: string;
  name: string;
  passwordHash: string;
  dietPreference: DietPreference;
  dietaryRestrictions: DietaryTag[];
  allergens: Allergen[];
  city: string;
  defaultBudgetInr: number;
  tokenHash: string;
  label: string;
  expiresAt: Date;
}

export interface StoredEvalSessionRecord {
  id: string;
  userId: string;
  tokenHash: string;
  expiresAt: Date;
  revokedAt: Date | null;
  user: {
    id: string;
    name: string;
    role: UserRole;
    profile: {
      dietPreference: DietPreference | null;
      dietaryRestrictions: DietaryTag[];
      allergens: Allergen[];
      city: string | null;
      defaultBudgetInr: number | null;
    } | null;
  };
}

export interface EvalAuthStore {
  createEvalSession(input: CreateEvalSessionInput): Promise<{
    sessionId: string;
    userId: string;
    expiresAt: Date;
  }>;
  findSessionByTokenHash(tokenHash: string): Promise<StoredEvalSessionRecord | null>;
  touchSessionLastUsed?(sessionId: string, usedAt: Date): Promise<void>;
}

export interface AuthContext {
  userId: string;
  userName: string;
  role: UserRole;
  sessionId: string;
  expiresAt: Date;
  profile: {
    diet: DietOption | null;
    dietaryRestrictions: DietaryTag[];
    allergens: DatasetAllergen[];
    city: string | null;
    budget: number | null;
  } | null;
}

export function requireEvalTokenSecret(env: Pick<ApiEnv, "EVAL_TOKEN_SECRET">): string {
  if (!env.EVAL_TOKEN_SECRET || env.EVAL_TOKEN_SECRET.length < 32) {
    throw new AppError(
      500,
      "AUTH_NOT_CONFIGURED",
      "Evaluation token signing secret is not configured on the server",
    );
  }
  return env.EVAL_TOKEN_SECRET;
}

/**
 * Prisma-backed transactional store for evaluation users, profiles, and sessions.
 * Never logs or stores plaintext bearer tokens.
 */
export function createPrismaEvalAuthStore(prisma: PrismaClient): EvalAuthStore {
  return {
    async createEvalSession(input) {
      return prisma.$transaction(async (tx) => {
        const user = await tx.user.create({
          data: {
            email: input.email,
            name: input.name,
            passwordHash: input.passwordHash,
            role: "EVAL",
          },
          select: { id: true },
        });

        await tx.userProfile.create({
          data: {
            userId: user.id,
            dietPreference: input.dietPreference,
            dietaryRestrictions: input.dietaryRestrictions,
            allergens: input.allergens,
            city: input.city,
            defaultBudgetInr: input.defaultBudgetInr,
          },
          select: { id: true },
        });

        const session = await tx.evalSession.create({
          data: {
            userId: user.id,
            tokenHash: input.tokenHash,
            label: input.label,
            expiresAt: input.expiresAt,
          },
          select: { id: true, expiresAt: true },
        });

        return {
          sessionId: session.id,
          userId: user.id,
          expiresAt: session.expiresAt,
        };
      });
    },

    async findSessionByTokenHash(tokenHash) {
      return prisma.evalSession.findUnique({
        where: { tokenHash },
        select: {
          id: true,
          userId: true,
          tokenHash: true,
          expiresAt: true,
          revokedAt: true,
          user: {
            select: {
              id: true,
              name: true,
              role: true,
              profile: {
                select: {
                  dietPreference: true,
                  dietaryRestrictions: true,
                  allergens: true,
                  city: true,
                  defaultBudgetInr: true,
                },
              },
            },
          },
        },
      });
    },

    async touchSessionLastUsed(sessionId, usedAt) {
      await prisma.evalSession.update({
        where: { id: sessionId },
        data: { lastUsedAt: usedAt },
        select: { id: true },
      });
    },
  };
}

export interface IssueEvalTokenOptions {
  env: Pick<ApiEnv, "EVAL_TOKEN_SECRET" | "EVAL_TOKEN_TTL_SECONDS">;
  authStore: EvalAuthStore;
  input: EvalTokenRequest;
  now?: () => Date;
}

/**
 * Creates a fresh eval User, UserProfile, and EvalSession inside a single DB
 * transaction and returns only the plaintext bearer token to send to the caller.
 */
export async function issueEvalToken({
  env,
  authStore,
  input,
  now = () => new Date(),
}: IssueEvalTokenOptions): Promise<{ token: string }> {
  const secret = requireEvalTokenSecret(env);
  const currentTime = now();
  const expiresAt = new Date(currentTime.getTime() + env.EVAL_TOKEN_TTL_SECONDS * 1000);

  const token = generateEvalBearerToken();
  const tokenHash = hashBearerToken(token, secret);
  const passwordHash = await generateDisabledPasswordHash();

  const dietPreference = DIET_OPTION_TO_PREFERENCE[input.diet] as DietPreference;
  const dietaryRestrictions = [...DIET_OPTION_TO_DIETARY_TAGS[input.diet]] as DietaryTag[];
  const allergens = input.allergens.map((item) => DATASET_ALLERGEN_TO_ENUM[item]) as Allergen[];
  const email = `eval-${crypto.randomUUID()}@eval.twiggy-genie.local`;

  await authStore.createEvalSession({
    email,
    name: `Eval User (${input.city})`,
    passwordHash,
    dietPreference,
    dietaryRestrictions,
    allergens,
    city: input.city,
    defaultBudgetInr: input.budget,
    tokenHash,
    label: `eval:${input.city}:${input.diet}`,
    expiresAt,
  });

  return { token };
}

export interface VerifyEvalTokenOptions {
  env: Pick<ApiEnv, "EVAL_TOKEN_SECRET">;
  authStore: EvalAuthStore;
  token: string;
  now?: () => Date;
}

/**
 * Verifies an opaque evaluation bearer token against its stored HMAC digest,
 * revocation state, expiry, and associated user/session. Reusable by both
 * Express HTTP middleware and the future remote MCP server.
 */
export async function verifyEvalBearerToken({
  env,
  authStore,
  token,
  now = () => new Date(),
}: VerifyEvalTokenOptions): Promise<AuthContext> {
  const secret = requireEvalTokenSecret(env);

  if (!isWellFormedEvalToken(token)) {
    throw new AppError(401, "INVALID_TOKEN", "Invalid authentication token");
  }

  const candidateHash = hashBearerToken(token, secret);
  const session = await authStore.findSessionByTokenHash(candidateHash);

  if (!session || !digestsEqual(session.tokenHash, candidateHash)) {
    throw new AppError(401, "INVALID_TOKEN", "Invalid authentication token");
  }

  if (session.revokedAt !== null) {
    throw new AppError(401, "TOKEN_REVOKED", "Authentication token has been revoked");
  }

  const currentTime = now();
  if (session.expiresAt.getTime() <= currentTime.getTime()) {
    throw new AppError(401, "TOKEN_EXPIRED", "Authentication token has expired");
  }

  if (!session.user) {
    throw new AppError(401, "INVALID_TOKEN", "Associated user account does not exist");
  }

  if (authStore.touchSessionLastUsed) {
    void authStore.touchSessionLastUsed(session.id, currentTime).catch(() => {
      // Best-effort metadata update; never fail auth or log token material.
    });
  }

  const profile = session.user.profile
    ? {
        diet: session.user.profile.dietPreference
          ? DIET_PREFERENCE_TO_OPTION[session.user.profile.dietPreference]
          : null,
        dietaryRestrictions: session.user.profile.dietaryRestrictions,
        allergens: session.user.profile.allergens.map(
          (allergen) => ENUM_TO_DATASET_ALLERGEN[allergen],
        ),
        city: session.user.profile.city,
        budget: session.user.profile.defaultBudgetInr,
      }
    : null;

  return {
    userId: session.user.id,
    userName: session.user.name,
    role: session.user.role,
    sessionId: session.id,
    expiresAt: session.expiresAt,
    profile,
  };
}
