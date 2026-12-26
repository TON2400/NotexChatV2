import { NextResponse } from "next/server";
import { requireApiUser, verifySameOrigin } from "@/lib/auth/guards";
import { createSessionClient } from "@/lib/supabase/server";
import { conversationCreateSchema } from "@/lib/validation/schemas";

export async function POST(request: Request) {
  const csrfError = verifySameOrigin(request);
  if (csrfError) return csrfError;

  const guard = await requireApiUser();
  if (!guard.ok) return guard.response;

  const parsed = conversationCreateSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: "ผู้รับไม่ถูกต้อง" }, { status: 400 });
  }

  const supabase = await createSessionClient();
  const { data, error } = await supabase.rpc("get_or_create_direct_conversation", {
    p_other_user: parsed.data.otherUserId,
  });
  if (error || !data) {
    return NextResponse.json({ error: "ไม่สามารถเปิดห้องสนทนาได้" }, { status: 400 });
  }

  return NextResponse.json({ conversationId: data as string });
}
