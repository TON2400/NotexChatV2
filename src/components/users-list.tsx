"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { UserRound } from "lucide-react";
import { apiFetch } from "@/lib/http";
import type { PublicProfile } from "@/types";

export function UsersList({ users }: { users: PublicProfile[] }) {
  const router = useRouter();
  const [openingId, setOpeningId] = useState<string | null>(null);
  const [error, setError] = useState("");

  async function openConversation(userId: string) {
    if (openingId) return;
    setOpeningId(userId);
    setError("");
    try {
      const res = await apiFetch<{ conversationId: string }>("/api/conversations", {
        method: "POST",
        body: JSON.stringify({ otherUserId: userId }),
      });
      if (!res.ok) {
        setError(res.error);
        return;
      }
      router.push(`/chat/${res.data.conversationId}`);
      router.refresh();
    } finally {
      setOpeningId(null);
    }
  }

  return (
    <>
      {error && <p className="form-error mb-4">{error}</p>}
      {users.length === 0 ? (
        <p className="rounded-xl border border-[var(--line)] bg-white p-6 text-center text-sm text-[var(--muted)]">
          ยังไม่มีผู้ใช้งานคนอื่นในระบบ
        </p>
      ) : (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-[repeat(auto-fill,minmax(230px,1fr))]">
          {users.map((user) => (
            <button
              key={user.id}
              type="button"
              disabled={openingId !== null}
              onClick={() => openConversation(user.id)}
              className="flex items-center gap-3 rounded-xl border border-[var(--line)] bg-white p-4 text-left transition hover:border-[#b9c5ef] hover:shadow-[0_5px_18px_#26345c0c]"
            >
              <span className="grid h-[34px] w-[34px] shrink-0 place-items-center rounded-full bg-[#dfe6ff] text-[var(--accent)]">
                <UserRound size={16} />
              </span>
              <span className="min-w-0">
                <strong className="block truncate text-sm">{user.display_name}</strong>
                <span className="mt-0.5 block truncate text-xs text-[var(--muted)]">
                  @{user.username}
                </span>
              </span>
            </button>
          ))}
        </div>
      )}
    </>
  );
}
