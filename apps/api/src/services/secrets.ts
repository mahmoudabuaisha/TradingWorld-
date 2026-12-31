import { createCipheriv, createDecipheriv, createHash, createHmac, randomBytes, timingSafeEqual } from "node:crypto";

/** Small secrets the API must read back (a two-factor seed) are encrypted at rest with a key derived from JWT_SECRET. */
const keyOf = (secret: string) => createHash("sha256").update(`tw-secrets:${secret}`).digest();
export function seal(text: string, secret: string): string {
  const iv = randomBytes(12);
  const c = createCipheriv("aes-256-gcm", keyOf(secret), iv);
  const body = Buffer.concat([c.update(text, "utf8"), c.final()]);
  return Buffer.concat([iv, c.getAuthTag(), body]).toString("base64");
}
export function unseal(sealed: string, secret: string): string | undefined {
  try {
    const b = Buffer.from(sealed, "base64");
    const d = createDecipheriv("aes-256-gcm", keyOf(secret), b.subarray(0, 12));
    d.setAuthTag(b.subarray(12, 28));
    return Buffer.concat([d.update(b.subarray(28)), d.final()]).toString("utf8");
  } catch {
    return undefined; // another key, or altered
  }
}
export const sha256 = (s: string) => createHash("sha256").update(s).digest("hex");
export const sameText = (a: string, b: string) => {
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
};

// ── TOTP (RFC 6238, SHA-1, 6 digits, 30 s): what every authenticator app speaks
const B32 = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
export function newTotpSecret(): string {
  let bits = "";
  for (const b of randomBytes(20)) bits += b.toString(2).padStart(8, "0");
  return bits
    .match(/.{5}/g)!
    .map((x) => B32[parseInt(x, 2)])
    .join("");
}
export function totpAt(secret: string, counter: number): string {
  const bits = [...secret.toUpperCase().replace(/=+$/, "")].map((c) => B32.indexOf(c).toString(2).padStart(5, "0")).join("");
  const key = Buffer.from((bits.match(/.{8}/g) ?? []).map((x) => parseInt(x, 2)));
  const msg = Buffer.alloc(8);
  msg.writeBigUInt64BE(BigInt(counter));
  const h = createHmac("sha1", key).update(msg).digest();
  const o = h[19]! & 15;
  return String((h.readUInt32BE(o) & 0x7fffffff) % 1_000_000).padStart(6, "0");
}
/** The matching 30-second step (one step of clock drift allowed), or undefined. A step is accepted once: pass the last one used. */
export function verifyTotp(secret: string, code: string, now = Date.now(), last = 0): number | undefined {
  const step = Math.floor(now / 30_000);
  for (const c of [step, step - 1, step + 1]) if (c > last && /^\d{6}$/.test(code) && sameText(totpAt(secret, c), code)) return c;
  return undefined;
}
export const newRecoveryCodes = () =>
  Array.from({ length: 8 }, () =>
    randomBytes(5)
      .toString("hex")
      .replace(/(.{5})/, "$1-"),
  );
