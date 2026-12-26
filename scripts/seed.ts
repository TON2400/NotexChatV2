import crypto from "node:crypto";
import fs from "node:fs";
import { createClient } from "@supabase/supabase-js";

if (fs.existsSync(".env.local") && typeof process.loadEnvFile === "function") {
  process.loadEnvFile(".env.local");
}

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

if (!url || !serviceKey) {
  console.error("Missing NEXT_PUBLIC_SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY in .env.local");
  process.exit(1);
}

const supabase = createClient(url, serviceKey, {
  auth: { autoRefreshToken: false, persistSession: false },
});

const plaintextKey = crypto.randomBytes(18).toString("base64url");
const keyHash = crypto.createHash("sha256").update(plaintextKey).digest("hex");
const keyHint = `••••${plaintextKey.slice(-4)}`;
const expiresAt = new Date(Date.now() + 60 * 60 * 1000).toISOString();

const { error } = await supabase.from("invite_keys").insert({
  key_hash: keyHash,
  key_hint: keyHint,
  role: "admin",
  max_uses: 1,
  expires_at: expiresAt,
});

if (error) {
  console.error("Failed to create admin invite key:", error.message);
  process.exit(1);
}

console.log("\nOne-time admin invite key (expires in 1 hour, shown ONCE):");
console.log(plaintextKey);
