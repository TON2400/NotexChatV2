"use client";

import { useRouter } from "next/navigation";
import { FormEvent, useState } from "react";
import { apiFetch } from "@/lib/http";
import type { Profile } from "@/types";

export function SettingsForm({ profile }: { profile: Profile }) {
  const router = useRouter();
  const [displayName, setDisplayName] = useState(profile.display_name);
  const [oldPassword, setOldPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  async function save(event: FormEvent) {
    event.preventDefault();
    if (loading) return;
    setLoading(true);
    setMessage("");
    setError("");

    const body: { displayName?: string; oldPassword?: string; newPassword?: string } = {
      displayName: displayName.trim(),
    };
    if (newPassword) {
      body.oldPassword = oldPassword;
      body.newPassword = newPassword;
    }

    try {
      const res = await apiFetch<{ ok: true }>("/api/profile", {
        method: "PATCH",
        body: JSON.stringify(body),
      });
      if (!res.ok) {
        setError(res.error);
        return;
      }
      setMessage("บันทึกเรียบร้อย");
      setOldPassword("");
      setNewPassword("");
      router.refresh();
    } finally {
      setLoading(false);
    }
  }

  return (
    <form onSubmit={save} className="grid grid-cols-1 gap-[18px] lg:grid-cols-2">
      <section className="rounded-xl border border-[var(--line)] bg-white p-4 sm:p-5">
        <h3 className="mb-1 text-base font-bold">โปรไฟล์</h3>
        <p className="mb-4 text-[13px] leading-relaxed text-[var(--muted)]">
          Username ใช้ระบุบัญชีและไม่สามารถเปลี่ยนได้
        </p>
        <div className="field mb-4 grid gap-1.5">
          <label className="text-[13px] font-bold text-[#394258]">Username</label>
          <input value={profile.username} disabled />
        </div>
        <div className="field grid gap-1.5">
          <label htmlFor="displayName" className="text-[13px] font-bold text-[#394258]">
            ชื่อที่แสดง
          </label>
          <input
            id="displayName"
            value={displayName}
            onChange={(e) => setDisplayName(e.target.value)}
            maxLength={50}
            required
          />
        </div>
      </section>

      <section className="rounded-xl border border-[var(--line)] bg-white p-4 sm:p-5">
        <h3 className="mb-1 text-base font-bold">รหัสผ่าน</h3>
        <p className="mb-4 text-[13px] leading-relaxed text-[var(--muted)]">
          ตั้งรหัสผ่านใหม่อย่างน้อย 8 ตัวอักษร (เว้นว่างถ้าไม่เปลี่ยน)
        </p>
        <div className="field mb-4 grid gap-1.5">
          <label htmlFor="oldPassword" className="text-[13px] font-bold text-[#394258]">
            รหัสผ่านปัจจุบัน
          </label>
          <input
            id="oldPassword"
            type="password"
            autoComplete="current-password"
            value={oldPassword}
            onChange={(e) => setOldPassword(e.target.value)}
            required={Boolean(newPassword)}
          />
        </div>
        <div className="field mb-4 grid gap-1.5">
          <label htmlFor="newPassword" className="text-[13px] font-bold text-[#394258]">
            รหัสผ่านใหม่
          </label>
          <input
            id="newPassword"
            type="password"
            autoComplete="new-password"
            value={newPassword}
            onChange={(e) => setNewPassword(e.target.value)}
            minLength={8}
            maxLength={128}
            placeholder="เว้นว่างถ้าไม่เปลี่ยน"
          />
        </div>
        <button type="submit" className="primary-button" disabled={loading}>
          {loading ? "กำลังบันทึก..." : "บันทึกการตั้งค่า"}
        </button>
        {message && <p className="form-success mt-3">{message}</p>}
        {error && <p className="form-error mt-3">{error}</p>}
      </section>
    </form>
  );
}
