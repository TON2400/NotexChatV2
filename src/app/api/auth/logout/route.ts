import { NextResponse } from "next/server";
import { verifySameOrigin } from "@/lib/auth/guards";
import { createSessionClient } from "@/lib/supabase/server";

export async function POST(request: Request) {
  const csrfError = verifySameOrigin(request);
  if (csrfError) return csrfError;

  try {
    const supabase = await createSessionClient();
    await supabase.auth.signOut();
  } catch {
    // Ignore errors during sign-out
  }
  return NextResponse.json({ ok: true });
}
