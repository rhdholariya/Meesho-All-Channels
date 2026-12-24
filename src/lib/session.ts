// Signed login session. Uses Web Crypto only, so it works in middleware and in route handlers.
export const SESSION_COOKIE = "all_accounts_session";
export const SESSION_MAX_AGE = 60 * 60 * 24 * 7; // 7 days

const encoder = new TextEncoder();

/** Returns null when login is not configured; callers must then refuse access. */
function getCredentials() {
  const password = process.env.APP_PASSWORD;
  const secret = process.env.AUTH_SECRET;
  if (!password || password.length < 12 || !secret || secret.length < 32) return null;
  return { password, secret };
}

export function isLoginConfigured() {
  return getCredentials() !== null;
}

async function hmac(key: string, message: string): Promise<string> {
  const cryptoKey = await crypto.subtle.importKey(
    "raw",
    encoder.encode(key),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"]
  );
  const signature = await crypto.subtle.sign("HMAC", cryptoKey, encoder.encode(message));
  return Array.from(new Uint8Array(signature), (b) => b.toString(16).padStart(2, "0")).join("");
}

function safeEqual(a: string, b: string) {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

export async function checkPassword(input: string): Promise<boolean> {
  const creds = getCredentials();
  if (!creds) return false;
  // Comparing HMACs keeps timing independent of the password's contents and length.
  return safeEqual(
    await hmac(creds.secret, `password:${input}`),
    await hmac(creds.secret, `password:${creds.password}`)
  );
}

// The password is part of the signing key, so changing it signs everyone out.
const signingKey = (c: { password: string; secret: string }) => `${c.secret}:${c.password}`;

export async function createSessionToken(): Promise<string> {
  const creds = getCredentials();
  if (!creds) throw new Error("Login is not configured.");
  const expires = String(Math.floor(Date.now() / 1000) + SESSION_MAX_AGE);
  return `${expires}.${await hmac(signingKey(creds), `session:${expires}`)}`;
}

export async function isValidSession(token: string | undefined): Promise<boolean> {
  const creds = getCredentials();
  if (!creds || !token) return false;
  const [expires, signature] = token.split(".");
  if (!/^\d+$/.test(expires) || !signature) return false;
  if (Number(expires) < Date.now() / 1000) return false;
  return safeEqual(signature, await hmac(signingKey(creds), `session:${expires}`));
}
