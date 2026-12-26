export type ApiResult<T> =
  | { ok: true; data: T }
  | { ok: false; error: string; status: number };

export async function apiFetch<T>(
  input: string,
  init?: RequestInit,
): Promise<ApiResult<T>> {
  try {
    const response = await fetch(input, {
      ...init,
      headers: {
        "Content-Type": "application/json",
        ...init?.headers,
      },
    });
    const body = (await response.json().catch(() => null)) as
      | (T & { error?: string })
      | null;

    if (!response.ok) {
      return {
        ok: false,
        error: body?.error ?? "เกิดข้อผิดพลาด กรุณาลองใหม่อีกครั้ง",
        status: response.status,
      };
    }
    return { ok: true, data: (body ?? {}) as T };
  } catch {
    return {
      ok: false,
      error: "ไม่สามารถเชื่อมต่อเซิร์ฟเวอร์ได้",
      status: 0,
    };
  }
}
