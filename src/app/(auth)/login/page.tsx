"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { FormEvent, useState } from "react";
import { apiFetch } from "@/lib/http";

export default function LoginPage() {
  const router = useRouter();
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (loading) return;
    setLoading(true);
    setError("");
    try {
      const res = await apiFetch<{ ok: true }>("/api/auth/login", {
        method: "POST",
        body: JSON.stringify({ username: username.trim(), password }),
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

        <h1 className="mt-7 mb-2 text-[26px] font-bold tracking-tight">ยินดีต้อนรับกลับ</h1>
        <p className="mb-6 text-sm leading-relaxed text-[var(--muted)]">เข้าสู่พื้นที่สนทนาส่วนตัวของคุณ</p>

        <form onSubmit={submit} className="space-y-4">
          <div className="field grid gap-1.5">
            <label htmlFor="username" className="text-[13px] font-bold text-[var(--ink-soft)]">Username</label>
            <input
              id="username"
              autoComplete="username"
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
              autoComplete="current-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              required
            />
          </div>
          {error && <p className="form-error">{error}</p>}
          <button className="primary-button w-full" disabled={loading}>
            {loading ? "กำลังเข้าสู่ระบบ..." : "เข้าสู่ระบบ"}
          </button>
        </form>

        <p className="mt-5 text-center text-sm text-[var(--muted)]">
          ยังไม่มีบัญชี?{" "}
          <Link href="/register" className="font-bold text-[var(--accent)]">
            สมัครสมาชิก
          </Link>
        </p>
      </section>
    </main>
  );
}
