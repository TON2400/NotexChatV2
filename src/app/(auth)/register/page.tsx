"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { FormEvent, useState } from "react";
import { apiFetch } from "@/lib/http";

export default function RegisterPage() {
  const router = useRouter();
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [inviteKey, setInviteKey] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (loading) return;
    setLoading(true);
    setError("");
    try {
      const res = await apiFetch<{ ok: true }>("/api/auth/register", {
        method: "POST",
        body: JSON.stringify({ username: username.trim(), password, inviteKey: inviteKey.trim() }),
      });
      if (!res.ok) {
        setError(res.error);
        return;
      }
      router.replace("/chat");
      router.refresh();
    } finally {
      setLoading(false);
    }
  }

  return (
    <main className="auth-page">
      <section className="auth-card">
        <div className="flex items-center gap-2.5 font-extrabold tracking-tight">
          <span className="grid h-[34px] w-[34px] place-items-center rounded-[10px] bg-[var(--accent)] text-sm text-white">
            N
          </span>
          <span>Notex chat</span>
        </div>

        <h1 className="mt-7 mb-2 text-[26px] font-bold tracking-tight">สร้างบัญชี</h1>
        <p className="mb-6 text-sm leading-relaxed text-[var(--muted)]">ใช้ invite key เพื่อเข้าร่วมแชทส่วนตัว</p>

        <form onSubmit={submit} className="space-y-4">
          <div className="field grid gap-1.5">
            <label htmlFor="username" className="text-[13px] font-bold text-[var(--ink-soft)]">Username</label>
            <input
              id="username"
              autoComplete="username"
              minLength={3}
              maxLength={32}
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              required
            />
          </div>
          <div className="field grid gap-1.5">
            <label htmlFor="password" className="text-[13px] font-bold text-[var(--ink-soft)]">Password</label>
            <input
              id="password"
              type="password"
              autoComplete="new-password"
              minLength={8}
              maxLength={128}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              required
            />
          </div>
          <div className="field grid gap-1.5">
            <label htmlFor="invite" className="text-[13px] font-bold text-[var(--ink-soft)]">Invite key</label>
            <input
              id="invite"
              value={inviteKey}
              onChange={(e) => setInviteKey(e.target.value)}
              required
            />
          </div>
          {error && <p className="form-error">{error}</p>}
          <button className="primary-button w-full" disabled={loading}>
            {loading ? "กำลังสร้างบัญชี..." : "สมัครสมาชิก"}
          </button>
        </form>

        <p className="mt-5 text-center text-sm text-[var(--muted)]">
          มีบัญชีแล้ว?{" "}
          <Link href="/login" className="font-bold text-[var(--accent)]">
            เข้าสู่ระบบ
          </Link>
        </p>
      </section>
    </main>
  );
}
