"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { LogOut, Menu, Settings, Shield, Users, X } from "lucide-react";
import { apiFetch } from "@/lib/http";
import type { ConversationSummary, Profile } from "@/types";

type Props = {
  profile: Profile;
  globalId: string | null;
  conversations: ConversationSummary[];
  children: React.ReactNode;
};

export function MainShell({ profile, globalId, conversations, children }: Props) {
  const pathname = usePathname();
  const router = useRouter();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [loggingOut, setLoggingOut] = useState(false);

  useEffect(() => {
    setMobileOpen(false);
  }, [pathname]);

  useEffect(() => {
    if (!mobileOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setMobileOpen(false);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [mobileOpen]);

  async function logout() {
    if (loggingOut) return;
    setLoggingOut(true);
    try {
      await apiFetch("/api/auth/logout", { method: "POST" });
      router.replace("/login");
      router.refresh();
    } finally {
      setLoggingOut(false);
    }
  }

  const closeMobile = () => setMobileOpen(false);
  const initial = (profile.display_name || profile.username).slice(0, 1).toUpperCase();
  const pageTitle = pathname.startsWith("/admin")
    ? "Admin dashboard"
    : pathname.startsWith("/settings")
      ? "ตั้งค่า"
      : pathname.startsWith("/users")
        ? "ผู้ใช้งาน"
        : "ข้อความ";

  return (
    <div className="grid min-h-[100dvh] grid-cols-1 lg:grid-cols-[270px_minmax(0,1fr)]">
      {/* Mobile backdrop */}
      <button
        type="button"
        aria-label="ปิดเมนู"
        onClick={closeMobile}
        className={`fixed inset-0 z-20 border-0 bg-[#17203366] transition-opacity lg:hidden ${
          mobileOpen ? "pointer-events-auto opacity-100" : "pointer-events-none opacity-0"
        }`}
      />

      {/* Sidebar */}
      <aside
        className={`fixed inset-y-0 left-0 z-30 flex min-h-[100dvh] w-[min(320px,84vw)] flex-col overflow-y-auto border-r border-[var(--line)] bg-[var(--paper)] shadow-[14px_0_40px_#17203322] transition-transform duration-200 lg:static lg:w-auto lg:translate-x-0 lg:shadow-none ${
          mobileOpen ? "translate-x-0" : "-translate-x-[105%]"
        }`}
      >
        <div className="flex items-center justify-between border-b border-[var(--line)] px-[18px] py-[22px]">
          <Link href="/chat" onClick={closeMobile} className="flex items-center gap-2.5 font-extrabold tracking-tight">
            <span className="grid h-[34px] w-[34px] place-items-center rounded-[10px] bg-[var(--accent)] text-sm text-white">
              N
            </span>
            <span>Notex chat</span>
          </Link>
          <button
            type="button"
            aria-label="ปิดเมนู"
            onClick={closeMobile}
            className="grid h-9 w-9 place-items-center rounded-[9px] text-[var(--ink)] hover:bg-[var(--hover)] lg:hidden"
          >
            <X size={18} />
          </button>
        </div>

        <div className="px-3 pt-[18px] pb-2">
          <div className="px-2 pb-2 text-[11px] font-extrabold tracking-[0.08em] text-[var(--muted)] uppercase">
            Chats
          </div>
          {globalId && (
            <Link
              href={`/chat/${globalId}`}
              onClick={closeMobile}
              className={`mb-0.5 flex items-center gap-2.5 rounded-[10px] px-2.5 py-2.5 text-sm font-bold ${
                pathname === `/chat/${globalId}`
                  ? "bg-[var(--accent-soft)] text-[var(--accent)]"
                  : "text-[var(--ink-soft)] hover:bg-[var(--accent-soft)] hover:text-[var(--accent)]"
              }`}
            >
              <span className="grid h-[34px] w-[34px] shrink-0 place-items-center rounded-full bg-[var(--avatar-bg)] text-[13px] font-extrabold text-[var(--accent)]">
                #
              </span>
              <span className="truncate">Global chat</span>
            </Link>
          )}
          {conversations.map((conversation) => {
            const label = conversation.otherUser?.display_name || conversation.otherUser?.username || "Direct chat";
            const active = pathname === `/chat/${conversation.id}`;
            return (
              <Link
                key={conversation.id}
                href={`/chat/${conversation.id}`}
                onClick={closeMobile}
                className={`mb-0.5 flex items-center gap-2.5 rounded-[10px] px-2.5 py-2.5 text-sm font-bold ${
                  active
                    ? "bg-[var(--accent-soft)] text-[var(--accent)]"
                    : "text-[var(--ink-soft)] hover:bg-[var(--accent-soft)] hover:text-[var(--accent)]"
                }`}
              >
                <span className="grid h-[34px] w-[34px] shrink-0 place-items-center rounded-full bg-[var(--avatar-bg)] text-[13px] font-extrabold text-[var(--accent)]">
                  {label.slice(0, 1).toUpperCase()}
                </span>
                <span className="truncate">{label}</span>
              </Link>
            );
          })}
        </div>

        <div className="mt-auto border-t border-[var(--line)] px-3 py-3.5">
          <div className="flex items-center gap-2.5 px-1.5 pt-2 pb-3.5">
            <span className="grid h-[34px] w-[34px] shrink-0 place-items-center rounded-full bg-[var(--avatar-bg)] text-[13px] font-extrabold text-[var(--accent)]">
              {initial}
            </span>
            <span className="min-w-0">
              <strong className="block truncate text-[13px]">{profile.display_name}</strong>
              <span className="mt-0.5 block truncate text-xs text-[var(--muted)]">@{profile.username}</span>
            </span>
          </div>

          <Link
            href="/users"
            onClick={closeMobile}
            className="flex items-center gap-2.5 rounded-[9px] px-2.5 py-2.5 text-sm text-[var(--ink-soft)] hover:bg-[var(--hover)]"
          >
            <Users size={16} /> ผู้ใช้งาน
          </Link>
          <Link
            href="/settings"
            onClick={closeMobile}
            className="flex items-center gap-2.5 rounded-[9px] px-2.5 py-2.5 text-sm text-[var(--ink-soft)] hover:bg-[var(--hover)]"
          >
            <Settings size={16} /> ตั้งค่า
          </Link>
          {profile.role === "admin" && (
            <Link
              href="/admin"
              onClick={closeMobile}
              className="flex items-center gap-2.5 rounded-[9px] px-2.5 py-2.5 text-sm text-[var(--ink-soft)] hover:bg-[var(--hover)]"
            >
              <Shield size={16} /> Admin
            </Link>
          )}
          <button
            type="button"
            onClick={logout}
            disabled={loggingOut}
            className="flex w-full items-center gap-2.5 rounded-[9px] px-2.5 py-2.5 text-left text-sm text-[var(--ink-soft)] hover:bg-[var(--hover)]"
          >
            <LogOut size={16} /> {loggingOut ? "กำลังออก..." : "ออกจากระบบ"}
          </button>
        </div>
      </aside>

      {/* Main content */}
      <main className="w-full min-w-0">
        <header className="flex h-[58px] items-center justify-between gap-2.5 border-b border-[var(--line)] bg-[var(--paper)] px-4 sm:h-16 sm:px-6 lg:px-[30px]">
          <button
            type="button"
            aria-label="เปิดเมนู"
            aria-expanded={mobileOpen}
            onClick={() => setMobileOpen(true)}
            className="grid h-9 w-9 place-items-center rounded-[9px] text-[var(--ink)] hover:bg-[var(--hover)] lg:hidden"
          >
            <Menu size={19} />
          </button>
          <h1 className="min-w-0 flex-1 truncate text-base font-bold tracking-tight sm:text-lg">
            {pageTitle}
          </h1>
          <span className="text-xs text-[var(--muted)] lg:hidden">Notex chat</span>
        </header>
        {children}
      </main>
    </div>
  );
}
