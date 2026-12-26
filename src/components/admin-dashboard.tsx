"use client";

import { FormEvent, useState } from "react";
import { apiFetch } from "@/lib/http";
import type { AdminInviteSummary, Profile, Role } from "@/types";

type Props = {
  currentAdminId: string;
  initialUsers: Profile[];
  initialInvites: AdminInviteSummary[];
};

function getInviteStatus(invite: AdminInviteSummary): { label: string; disabled: boolean } {
  if (invite.disabled_at) return { label: "disabled", disabled: true };
  if (invite.used_count >= invite.max_uses) return { label: "exhausted", disabled: true };
  if (invite.expires_at && new Date(invite.expires_at).getTime() <= Date.now()) {
    return { label: "expired", disabled: true };
  }
  return { label: "active", disabled: false };
}

export function AdminDashboard({ currentAdminId, initialUsers, initialInvites }: Props) {
  const [users, setUsers] = useState<Profile[]>(initialUsers);
  const [invites, setInvites] = useState<AdminInviteSummary[]>(initialInvites);
  const [key, setKey] = useState("");
  const [role, setRole] = useState<Role>("user");
  const [maxUses, setMaxUses] = useState("1");
  const [expiresAt, setExpiresAt] = useState("");
  const [createdKey, setCreatedKey] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");

  async function reload() {
    const [uRes, iRes] = await Promise.all([
      apiFetch<{ users: Profile[] }>("/api/admin/users"),
      apiFetch<{ invites: AdminInviteSummary[] }>("/api/admin/invites"),
    ]);
    if (uRes.ok) setUsers(uRes.data.users);
    if (iRes.ok) setInvites(iRes.data.invites);
  }

  async function createInvite(event: FormEvent) {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    setError("");
    setMessage("");
    setCreatedKey(null);

    try {
      const payload = {
        key: key.trim() || undefined,
        role,
        maxUses: Number(maxUses),
        expiresAt: expiresAt ? new Date(expiresAt).toISOString() : null,
      };
      const res = await apiFetch<{ invite: AdminInviteSummary; plaintextKey: string }>(
        "/api/admin/invites",
        { method: "POST", body: JSON.stringify(payload) },
      );
      if (!res.ok) {
        setError(res.error);
        return;
      }
      setCreatedKey(res.data.plaintextKey);
      setMessage("สร้าง invite key แล้ว — คัดลอกเก็บไว้ตอนนี้ (จะไม่แสดงอีก)");
      setKey("");
      await reload();
    } finally {
      setBusy(false);
    }
  }

  async function toggleInvite(id: string, disabled: boolean) {
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      const res = await apiFetch("/api/admin/invites", {
        method: "PATCH",
        body: JSON.stringify({ id, disabled }),
      });
      if (!res.ok) {
        setError(res.error);
        return;
      }
      await reload();
    } finally {
      setBusy(false);
    }
  }

  async function userAction(
    userId: string,
    action: "disable" | "enable" | "role" | "delete",
    targetRole?: Role,
  ) {
    if (busy) return;
    if (action === "delete" && !window.confirm("ยืนยันการลบบัญชีผู้ใช้นี้? การกระทำนี้ย้อนกลับไม่ได้")) {
      return;
    }
    setBusy(true);
    setError("");
    try {
      const res = await apiFetch("/api/admin/users", {
        method: "PATCH",
        body: JSON.stringify(
          action === "role" ? { userId, action, role: targetRole } : { userId, action },
        ),
      });
      if (!res.ok) {
        setError(res.error);
        return;
      }
      await reload();
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="grid grid-cols-1 gap-[18px] lg:grid-cols-2">
      <section className="rounded-xl border border-[var(--line)] bg-[var(--paper)] p-4 sm:p-5">
        <h3 className="mb-1 text-base font-bold">สร้าง invite key</h3>
        <p className="mb-4 text-[13px] leading-relaxed text-[var(--muted)]">
          เว้นว่างช่อง Key เพื่อให้ระบบสุ่มรหัสที่ปลอดภัยให้อัตโนมัติ
        </p>

        <form onSubmit={createInvite} className="space-y-3.5">
          <div className="field grid gap-1.5">
            <label htmlFor="invite-key" className="text-[13px] font-bold text-[var(--ink-soft)]">
              Key (ไม่บังคับ)
            </label>
            <input
              id="invite-key"
              value={key}
              onChange={(e) => setKey(e.target.value)}
              placeholder="เว้นว่างเพื่อสุ่มอัตโนมัติ"
            />
          </div>
          <div className="field grid gap-1.5">
            <label htmlFor="invite-role" className="text-[13px] font-bold text-[var(--ink-soft)]">
              Role
            </label>
            <select
              id="invite-role"
              value={role}
              onChange={(e) => setRole(e.target.value as Role)}
            >
              <option value="user">user</option>
              <option value="admin">admin</option>
            </select>
          </div>
          <div className="field grid gap-1.5">
            <label htmlFor="invite-max" className="text-[13px] font-bold text-[var(--ink-soft)]">
              Max uses
            </label>
            <input
              id="invite-max"
              type="number"
              min={1}
              max={1000}
              value={maxUses}
              onChange={(e) => setMaxUses(e.target.value)}
              required
            />
          </div>
          <div className="field grid gap-1.5">
            <label htmlFor="invite-exp" className="text-[13px] font-bold text-[var(--ink-soft)]">
              หมดอายุ (ไม่บังคับ)
            </label>
            <input
              id="invite-exp"
              type="datetime-local"
              value={expiresAt}
              onChange={(e) => setExpiresAt(e.target.value)}
            />
          </div>
          <button type="submit" className="primary-button" disabled={busy}>
            สร้าง key
          </button>
        </form>

        {message && (
          <div className="form-success mt-3">
            <p className="m-0">{message}</p>
            {createdKey && (
              <code className="mt-2 block break-all rounded bg-[var(--paper)] px-2.5 py-1.5 font-mono text-xs text-[var(--ink)] select-all">
                {createdKey}
              </code>
            )}
          </div>
        )}
        {error && <p className="form-error mt-3">{error}</p>}
      </section>

      <section className="rounded-xl border border-[var(--line)] bg-[var(--paper)] p-4 sm:p-5">
        <h3 className="mb-1 text-base font-bold">Invite keys</h3>
        <div className="mt-4 overflow-auto">
          <table className="w-full border-collapse whitespace-nowrap text-[13px]">
            <thead>
              <tr className="border-b border-[var(--line)] text-left text-[11px] tracking-wider text-[var(--muted)] uppercase">
                <th className="px-2.5 py-3">Key</th>
                <th className="px-2.5 py-3">Role</th>
                <th className="px-2.5 py-3">Uses</th>
                <th className="px-2.5 py-3">Status</th>
                <th className="px-2.5 py-3" />
              </tr>
            </thead>
            <tbody>
              {invites.length === 0 ? (
                <tr>
                  <td colSpan={5} className="px-2.5 py-6 text-center text-[var(--muted)]">
                    ยังไม่มี invite key
                  </td>
                </tr>
              ) : (
                invites.map((invite) => {
                  const status = getInviteStatus(invite);
                  return (
                    <tr key={invite.id} className="border-b border-[var(--line)]">
                      <td className="px-2.5 py-3 font-mono text-xs">{invite.key_hint}</td>
                      <td className="px-2.5 py-3">{invite.role}</td>
                      <td className="px-2.5 py-3">
                        {invite.used_count}/{invite.max_uses}
                      </td>
                      <td className="px-2.5 py-3">
                        <span className={`status-pill ${status.disabled ? "disabled" : ""}`}>
                          {status.label}
                        </span>
                      </td>
                      <td className="px-2.5 py-3">
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => toggleInvite(invite.id, !invite.disabled_at)}
                          className="rounded-[7px] border border-[var(--line)] bg-[var(--paper)] px-2.5 py-1.5 text-[11px]"
                        >
                          {invite.disabled_at ? "เปิดใช้" : "ปิดใช้"}
                        </button>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </section>

      <section className="rounded-xl border border-[var(--line)] bg-[var(--paper)] p-4 sm:p-5 lg:col-span-2">
        <h3 className="mb-1 text-base font-bold">ผู้ใช้ทั้งหมด</h3>
        <div className="mt-4 overflow-auto">
          <table className="w-full border-collapse whitespace-nowrap text-[13px]">
            <thead>
              <tr className="border-b border-[var(--line)] text-left text-[11px] tracking-wider text-[var(--muted)] uppercase">
                <th className="px-2.5 py-3">Username</th>
                <th className="px-2.5 py-3">ชื่อที่แสดง</th>
                <th className="px-2.5 py-3">Role</th>
                <th className="px-2.5 py-3">สถานะ</th>
                <th className="px-2.5 py-3">สร้างเมื่อ</th>
                <th className="px-2.5 py-3">จัดการ</th>
              </tr>
            </thead>
            <tbody>
              {users.map((user) => {
                const isSelf = user.id === currentAdminId;
                const isDisabled = Boolean(user.disabled_at);
                return (
                  <tr key={user.id} className="border-b border-[var(--line)]">
                    <td className="px-2.5 py-3">@{user.username}</td>
                    <td className="px-2.5 py-3">{user.display_name}</td>
                    <td className="px-2.5 py-3">{user.role}</td>
                    <td className="px-2.5 py-3">
                      <span className={`status-pill ${isDisabled ? "disabled" : ""}`}>
                        {isDisabled ? "disabled" : "active"}
                      </span>
                    </td>
                    <td className="px-2.5 py-3">
                      {new Date(user.created_at).toLocaleDateString("th-TH")}
                    </td>
                    <td className="px-2.5 py-3">
                      <div className="flex flex-wrap gap-1.5">
                        <button
                          type="button"
                          disabled={busy || isSelf}
                          onClick={() =>
                            userAction(user.id, isDisabled ? "enable" : "disable")
                          }
                          className="rounded-[7px] border border-[var(--line)] bg-[var(--paper)] px-2.5 py-1.5 text-[11px]"
                        >
                          {isDisabled ? "เปิดใช้" : "ปิดใช้"}
                        </button>
                        <button
                          type="button"
                          disabled={busy || isSelf}
                          onClick={() =>
                            userAction(
                              user.id,
                              "role",
                              user.role === "admin" ? "user" : "admin",
                            )
                          }
                          className="rounded-[7px] border border-[var(--line)] bg-[var(--paper)] px-2.5 py-1.5 text-[11px]"
                        >
                          {user.role === "admin" ? "ลดเป็น user" : "ตั้งเป็น admin"}
                        </button>
                        <button
                          type="button"
                          disabled={busy || isSelf}
                          onClick={() => userAction(user.id, "delete")}
                          className="rounded-[7px] border border-[var(--danger-border)] bg-[var(--danger-bg)] px-2.5 py-1.5 text-[11px] font-bold text-[var(--danger)]"
                        >
                          ลบ
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
