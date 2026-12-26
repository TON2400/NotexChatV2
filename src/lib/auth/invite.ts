import crypto from "node:crypto";

export function hashInviteKey(key: string): string {
  return crypto.createHash("sha256").update(key.trim()).digest("hex");
}

export function makeInviteHint(key: string): string {
  const trimmed = key.trim();
  if (trimmed.length <= 4) return "****";
  return `••••${trimmed.slice(-4)}`;
}

export function generateInviteKey(): string {
  return crypto.randomBytes(18).toString("base64url");
}

export function hashIp(ip: string | null): string | null {
  const secret = process.env.IP_HASH_SECRET;
  if (!ip || !secret) return null;
  return crypto.createHmac("sha256", secret).update(ip).digest("hex");
}
