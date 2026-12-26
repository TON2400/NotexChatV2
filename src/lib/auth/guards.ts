import { redirect } from "next/navigation";
import { NextResponse } from "next/server";
import { createAdminClient, createSessionClient } from "@/lib/supabase/server";
import type { Profile } from "@/types";

export type AuthContext = {
  userId: string;
  profile: Profile;
};

export async function getCurrentAuth(): Promise<AuthContext | null> {
  try {
    const supabase = await createSessionClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) return null;

    const admin = createAdminClient();
    const { data: profile } = await admin
      .from("profiles")
      .select("id, username, display_name, role, disabled_at, created_at, updated_at")
      .eq("id", user.id)
      .maybeSingle();

    if (!profile || profile.disabled_at) return null;
    return { userId: user.id, profile: profile as Profile };
  } catch {
    return null;
  }
}

export async function requirePageUser(): Promise<AuthContext> {
  const auth = await getCurrentAuth();
  if (!auth) redirect("/login");
  return auth;
}

export async function requirePageAdmin(): Promise<AuthContext> {
  const auth = await requirePageUser();
  if (auth.profile.role !== "admin") redirect("/chat");
  return auth;
}

export async function requireApiUser(): Promise<
  { ok: true; auth: AuthContext } | { ok: false; response: NextResponse }
> {
  const auth = await getCurrentAuth();
  if (!auth) {
    return {
      ok: false,
      response: NextResponse.json({ error: "กรุณาเข้าสู่ระบบ" }, { status: 401 }),
    };
  }
  return { ok: true, auth };
}

export async function requireApiAdmin(): Promise<
  { ok: true; auth: AuthContext } | { ok: false; response: NextResponse }
> {
  const result = await requireApiUser();
  if (!result.ok) return result;
  if (result.auth.profile.role !== "admin") {
    return {
      ok: false,
      response: NextResponse.json({ error: "ต้องใช้สิทธิ์ผู้ดูแลระบบ" }, { status: 403 }),
    };
  }
  return result;
}

export function verifySameOrigin(request: Request): NextResponse | null {
  const origin = request.headers.get("origin");
  if (!origin) return null;

  const host = request.headers.get("x-forwarded-host") ?? request.headers.get("host");
  if (!host) return NextResponse.json({ error: "Forbidden" }, { status: 403 });

  try {
    if (new URL(origin).host !== host) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }
  } catch {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }
  return null;
}

// shortcut: in-memory sliding window per server instance; upgrade to Redis/Upstash if running multi-instance in prod
const rateBuckets = new Map<string, number[]>();

export function checkRateLimit(key: string, limit: number, windowMs: number): NextResponse | null {
  const now = Date.now();
  const timestamps = (rateBuckets.get(key) ?? []).filter((ts) => now - ts < windowMs);
  if (timestamps.length >= limit) {
    return NextResponse.json(
      { error: "ส่งคำขอบ่อยเกินไป กรุณารอสักครู่" },
      { status: 429 },
    );
  }
  timestamps.push(now);
  rateBuckets.set(key, timestamps);
  return null;
}

export function getClientIp(request: Request): string {
  return (
    request.headers.get("x-real-ip")?.trim() ||
    request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ||
    "unknown"
  );
}
