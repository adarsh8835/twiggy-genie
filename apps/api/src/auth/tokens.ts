import crypto from "node:crypto";

export const EVAL_TOKEN_PREFIX = "tg_eval_";
const TOKEN_RANDOM_BYTES = 32; // 256 bits of CSPRNG entropy
const TOKEN_REGEX = /^tg_eval_[A-Za-z0-9_-]{43}$/;
const SCRYPT_KEY_LENGTH = 64;

/**
 * Generates a cryptographically secure opaque bearer token for evaluation sessions.
 * Never log or persist the returned plaintext token.
 */
export function generateEvalBearerToken(): string {
  return `${EVAL_TOKEN_PREFIX}${crypto.randomBytes(TOKEN_RANDOM_BYTES).toString("base64url")}`;
}

/**
 * Computes a keyed HMAC-SHA-256 hex digest of a bearer token.
 * Using a server secret ensures leaked DB rows cannot be brute-forced offline.
 */
export function hashBearerToken(token: string, secret: string): string {
  return crypto.createHmac("sha256", secret).update(token, "utf8").digest("hex");
}

/**
 * Constant-time comparison for two equal-format hexadecimal digests.
 */
export function digestsEqual(a: string, b: string): boolean {
  if (a.length !== b.length || a.length % 2 !== 0) {
    return false;
  }
  const bufA = Buffer.from(a, "hex");
  const bufB = Buffer.from(b, "hex");
  if (bufA.length !== bufB.length) {
    return false;
  }
  return crypto.timingSafeEqual(bufA, bufB);
}

/**
 * Generates an unguessable salted scrypt hash for synthetic eval users so they
 * can never authenticate through a password login flow.
 */
export async function generateDisabledPasswordHash(): Promise<string> {
  const randomSecret = crypto.randomBytes(32);
  const salt = crypto.randomBytes(16);
  const derived = await new Promise<Buffer>((resolve, reject) => {
    crypto.scrypt(randomSecret, salt, SCRYPT_KEY_LENGTH, (err, key) => {
      if (err) {
        reject(err);
        return;
      }
      resolve(key);
    });
  });
  return `scrypt$${salt.toString("hex")}$${derived.toString("hex")}`;
}

/**
 * Strictly extracts a well-formed Bearer token from an Authorization header.
 * Returns null if the header is missing, malformed, or uses a different scheme.
 */
export function extractBearerToken(authorizationHeader: string | undefined): string | null {
  if (!authorizationHeader) {
    return null;
  }
  const parts = authorizationHeader.trim().split(/\s+/);
  if (parts.length !== 2) {
    return null;
  }
  const [scheme, token] = parts;
  if (!scheme || scheme.toLowerCase() !== "bearer" || !token || token.length === 0) {
    return null;
  }
  return token;
}

/**
 * Checks whether a candidate string matches the expected eval bearer token format.
 */
export function isWellFormedEvalToken(token: string): boolean {
  return TOKEN_REGEX.test(token);
}
