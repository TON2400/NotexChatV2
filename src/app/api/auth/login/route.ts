import { NextResponse } from "next/server";
import { checkRateLimit, getClientIp, verifySameOrigin } from "@/lib/auth/guards";
import { identityEmail } from "@/lib/auth/identity";
import { createAdminClient, createSessionClient } from "@/lib/supabase/server";
import { loginSchema } from "@/lib/validation/schemas";

export async function POST(request: Request) {
  const csrfError = verifySameOrigin(request);
  if (csrfError) return csrfError;

  const ip = getClientIp(request);
  const limited = checkRateLimit(`login:${ip}`, 15, 60 * 1000);
  if (limited) return limited;

  const parsed = loginSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: "ชื่อผู้ใช้หรือรหัสผ่านไม่ถูกต้อง" }, { status: 400 });
  }

  const { username, password } = parsed.data;
  const supabase = await createSessionClient();
  const { data, error } = await supabase.auth.signInWithPassword({
    email: identityEmail(username),
    password,
  });

  if (error || !data.user) {
    return NextResponse.json({ error: "ชื่อผู้ใช้หรือรหัสผ่านไม่ถูกต้อง" }, { status: 401 });
  }

  const admin = createAdminClient();
  const { data: profile } = await admin
    .from("profiles")
    .select("disabled_at")
    .eq("id", data.user.id)
    .maybeSingle();

  if (!profile || profile.disabled_at) {
    await supabase.auth.signOut();
    return NextResponse.json({ error: "บัญชีนี้ถูกปิดใช้งานแล้ว" }, { status: 403 });
  }

  return NextResponse.json({ ok: true });
}
