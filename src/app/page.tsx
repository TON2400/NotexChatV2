import { redirect } from "next/navigation";
import { getCurrentAuth } from "@/lib/auth/guards";

export const dynamic = "force-dynamic";

export default async function HomePage() {
  const auth = await getCurrentAuth();
  redirect(auth ? "/chat" : "/login");
}
