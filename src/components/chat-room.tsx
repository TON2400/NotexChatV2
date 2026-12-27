"use client";

import { FormEvent, memo, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { mergeMessages } from "@/lib/chat/messages";
import { apiFetch } from "@/lib/http";
import { createBrowserSupabase } from "@/lib/supabase/client";
import type { Message } from "@/types";

type Props = {
  conversationId: string;
  conversationType: "global" | "direct";
  title: string;
  currentUserId: string;
  initialMessages: Message[];
  initialHasMore: boolean;
};

const MessageBubble = memo(function MessageBubble({
  message,
  own,
  animate,
  onAnimationEnd,
}: {
  message: Message;
  own: boolean;
  animate: boolean;
  onAnimationEnd: () => void;
}) {
  const author = own ? "คุณ" : message.sender_name || "ผู้ใช้";
  const time = new Date(message.created_at).toLocaleTimeString("th-TH", {
    hour: "2-digit",
    minute: "2-digit",
  });

  return (
    <article
      data-message-id={message.id}
      onAnimationEnd={animate ? onAnimationEnd : undefined}
      className={`flex max-w-[92%] items-end gap-2 sm:max-w-[80%] ${own ? "ml-auto flex-row-reverse" : ""} ${animate ? "message-enter" : ""}`}
    >
      <span className="grid h-[34px] w-[34px] shrink-0 place-items-center rounded-full bg-[#dfe6ff] text-[13px] font-extrabold text-[var(--accent)]">
        {(message.sender_name || "?").slice(0, 1).toUpperCase()}
      </span>
      <div
        className={`max-w-full px-3 py-2.5 shadow-[0_2px_8px_#18213a08] ${
          own
            ? "rounded-[14px_14px_4px_14px] border border-[var(--accent)] bg-[var(--accent)] text-white"
            : "rounded-[14px_14px_14px_4px] border border-[var(--line)] bg-white"
        }`}
      >
        <div
          className={`mb-1 text-[11px] font-extrabold ${
            own ? "text-[#dfe6ff]" : "text-[var(--accent)]"
          }`}
        >
          {author}
        </div>
        <div className="break-words whitespace-pre-wrap text-[13px] leading-[1.45] sm:text-sm">
          {message.content}
        </div>
        <time
          className={`mt-1 block text-[10px] sm:hidden ${
            own ? "text-right text-[#dfe6ff]" : "text-[var(--muted)]"
          }`}
        >
          {time}
        </time>
      </div>
      <time
        className={`hidden whitespace-nowrap pb-0.5 text-[10px] sm:block ${
          own ? "text-[#8790a5]" : "text-[var(--muted)]"
        }`}
      >
        {time}
      </time>
    </article>
  );
});

export function ChatRoom({
  conversationId,
  conversationType,
  title,
  currentUserId,
  initialMessages,
  initialHasMore,
}: Props) {
  const supabase = useMemo(() => createBrowserSupabase(), []);
  const [messages, setMessages] = useState<Message[]>(initialMessages);
  const [hasMore, setHasMore] = useState(initialHasMore);
  const [loadingOlder, setLoadingOlder] = useState(false);
  const [draft, setDraft] = useState("");
  const [sending, setSending] = useState(false);
  const [error, setError] = useState("");
  const [connected, setConnected] = useState(false);
  const [animatedMessageId, setAnimatedMessageId] = useState<string | null>(null);

  const sendingRef = useRef(false);
  const scrollRef = useRef<HTMLDivElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const conversationRef = useRef(conversationId);
  conversationRef.current = conversationId;

  const scrollToBottom = useCallback(() => {
    const el = scrollRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, []);

  useEffect(() => {
    setMessages(initialMessages);
    setHasMore(initialHasMore);
    setError("");
    setAnimatedMessageId(null);
    requestAnimationFrame(scrollToBottom);
  }, [conversationId, initialMessages, initialHasMore, scrollToBottom]);

  useEffect(() => {
    const textarea = textareaRef.current;
    if (!textarea) return;
    textarea.style.height = "auto";
    textarea.style.height = `${Math.min(textarea.scrollHeight, 120)}px`;
  }, [draft]);

  const syncLatest = useCallback(async () => {
    const res = await apiFetch<{ messages: Message[] }>(
      `/api/messages?conversationId=${encodeURIComponent(conversationId)}&mode=latest`,
    );
    if (conversationRef.current !== conversationId) return;
    if (res.ok) {
      const el = scrollRef.current;
      const nearBottom = el ? el.scrollHeight - el.scrollTop - el.clientHeight < 120 : true;
      setMessages((current) => mergeMessages(current, res.data.messages));
      if (nearBottom) requestAnimationFrame(scrollToBottom);
    }
  }, [conversationId, scrollToBottom]);

  // Supabase Realtime subscription (RLS enforced server-side)
  useEffect(() => {
    let active = true;
    const channel = supabase
      .channel(`messages:${conversationId}`)
      .on(
        "postgres_changes",
        {
          event: "INSERT",
          schema: "public",
          table: "messages",
          filter: `conversation_id=eq.${conversationId}`,
        },
        (payload) => {
          if (!active) return;
          const row = payload.new as Message;
          if (!row?.id) return;

          const el = scrollRef.current;
          const nearBottom = el ? el.scrollHeight - el.scrollTop - el.clientHeight < 120 : true;
          setAnimatedMessageId(row.id);
          setMessages((current) => mergeMessages(current, [row]));
          if (nearBottom) requestAnimationFrame(scrollToBottom);
        },
      )
      .subscribe((status) => {
        if (!active) return;
        if (status === "SUBSCRIBED") {
          setConnected(true);
          void syncLatest();
        } else {
          setConnected(false);
        }
      });

    return () => {
      active = false;
      setConnected(false);
      void supabase.removeChannel(channel);
    };
  }, [conversationId, supabase, scrollToBottom, syncLatest]);

  async function loadOlder() {
    const oldest = messages[0];
    if (!oldest || loadingOlder) return;
    setLoadingOlder(true);
    setError("");
    const el = scrollRef.current;
    const prevScrollHeight = el?.scrollHeight ?? 0;
    const prevScrollTop = el?.scrollTop ?? 0;
    const viewportTop = el?.getBoundingClientRect().top ?? 0;
    const anchor = Array.from(el?.querySelectorAll<HTMLElement>("[data-message-id]") ?? []).find(
      (node) => node.getBoundingClientRect().bottom > viewportTop,
    );
    const anchorId = anchor?.dataset.messageId;
    const anchorTop = anchor ? anchor.getBoundingClientRect().top - viewportTop : 0;

    try {
      const res = await apiFetch<{ messages: Message[]; hasMore: boolean }>(
        `/api/messages?conversationId=${encodeURIComponent(conversationId)}&beforeCreatedAt=${encodeURIComponent(oldest.created_at)}&beforeId=${encodeURIComponent(oldest.id)}&mode=older`,
      );
      if (!res.ok) {
        if (conversationRef.current !== conversationId) return;
        setError(res.error);
        return;
      }
      if (conversationRef.current !== conversationId) return;
      setMessages((current) => mergeMessages(res.data.messages, current));
      setHasMore(res.data.hasMore);
      requestAnimationFrame(() => {
        if (!el) return;
        if (anchorId) {
          const currentAnchor = Array.from(
            el.querySelectorAll<HTMLElement>("[data-message-id]"),
          ).find((node) => node.dataset.messageId === anchorId);
          if (currentAnchor) {
            const currentTop = currentAnchor.getBoundingClientRect().top - el.getBoundingClientRect().top;
            el.scrollTop += currentTop - anchorTop;
            return;
          }
        }
        el.scrollTop = el.scrollHeight - prevScrollHeight + prevScrollTop;
      });
    } finally {
      setLoadingOlder(false);
    }
  }

  async function send(event: FormEvent) {
    event.preventDefault();
    const content = draft.trim();
    if (!content || sendingRef.current) return;

    sendingRef.current = true;
    setSending(true);
    setError("");
    try {
      const res = await apiFetch<{ message: Message }>("/api/messages", {
        method: "POST",
        body: JSON.stringify({ conversationId, content }),
      });
      if (conversationRef.current !== conversationId) return;
      if (!res.ok) {
        setError(res.error);
        return;
      }
      setDraft("");
      setAnimatedMessageId(res.data.message.id);
      setMessages((current) => mergeMessages(current, [res.data.message]));
      requestAnimationFrame(scrollToBottom);
    } finally {
      sendingRef.current = false;
      setSending(false);
    }
  }

  function onKeyDown(event: React.KeyboardEvent<HTMLTextAreaElement>) {
    if (event.key === "Enter" && !event.shiftKey) {
      event.preventDefault();
      void send(event);
    }
  }

  return (
    <section className="flex h-[calc(100dvh-58px)] min-h-0 flex-col sm:h-[calc(100dvh-64px)]">
      <header className="flex items-center justify-between gap-3 border-b border-[var(--line)] bg-white px-4 py-3.5 sm:px-6 lg:px-[30px] lg:py-[18px]">
        <div className="flex min-w-0 items-center gap-3">
          <span className="grid h-[34px] w-[34px] shrink-0 place-items-center rounded-full bg-[#dfe6ff] text-[13px] font-extrabold text-[var(--accent)]">
            {conversationType === "global" ? "#" : title.slice(0, 1).toUpperCase()}
          </span>
          <div className="min-w-0">
            <h2 className="truncate text-[17px] font-bold">{title}</h2>
            <p className="mt-0.5 text-xs text-[var(--muted)]">
              {conversationType === "global" ? "คุยกับสมาชิกทุกคน" : "ข้อความส่วนตัว"}
            </p>
          </div>
        </div>
        <span
          title={connected ? "Realtime เชื่อมต่อแล้ว" : "กำลังเชื่อมต่อ Realtime..."}
          className={`inline-block h-2.5 w-2.5 shrink-0 rounded-full ${
            connected ? "bg-[#22a06b]" : "bg-[#d0d5dd]"
          }`}
        />
      </header>

      <div
        ref={scrollRef}
        className="min-h-0 flex-1 overflow-auto overscroll-contain px-4 py-5 sm:px-7 lg:px-[max(16px,calc((100%-760px)/2))]"
      >
        {hasMore && (
          <button
            type="button"
            onClick={loadOlder}
            disabled={loadingOlder}
            className="secondary-button mx-auto mb-4 block text-xs"
          >
            {loadingOlder ? "กำลังโหลด..." : "โหลดข้อความเก่า"}
          </button>
        )}

        {messages.length === 0 ? (
          <p className="py-12 text-center text-sm text-[var(--muted)]">
            ยังไม่มีข้อความ เริ่มทักทายได้เลย
          </p>
        ) : (
          <div className="flex flex-col gap-3.5">
            {messages.map((message) => {
              const own = message.sender_id === currentUserId;
              return (
                <MessageBubble
                  key={message.id}
                  message={message}
                  own={own}
                  animate={animatedMessageId === message.id}
                  onAnimationEnd={() => {
                    setAnimatedMessageId((current) => (current === message.id ? null : current));
                  }}
                />
              );
            })}
          </div>
        )}
      </div>

      <div className="border-t border-[var(--line)] bg-white px-4 pt-3 pb-[calc(14px+env(safe-area-inset-bottom))] sm:px-7 lg:px-[max(16px,calc((100%-760px)/2))]">
        <form onSubmit={send} className="flex items-end gap-2.5">
          <textarea
            ref={textareaRef}
            aria-label="ข้อความ"
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={onKeyDown}
            maxLength={2000}
            placeholder="เขียนข้อความ..."
            className="min-h-[44px] max-h-[120px] min-w-0 flex-1 resize-none overflow-y-auto rounded-xl border border-[#dfe3ec] px-3 py-2.5 outline-none transition-[border-color,box-shadow] duration-150 focus:border-[var(--accent)] focus:shadow-[0_0_0_3px_#3157d51a]"
          />
          <button
            type="submit"
            disabled={sending || !draft.trim()}
            className="primary-button shrink-0"
          >
            {sending ? "..." : "ส่ง"}
          </button>
        </form>
        <div className="mt-1.5 truncate text-[10px] text-[var(--muted)] sm:text-[11px]">
          Enter เพื่อส่ง · Shift + Enter ขึ้นบรรทัดใหม่ · {draft.length}/2000
        </div>
        {error && <p className="form-error mt-2 mb-0">{error}</p>}
      </div>
    </section>
  );
}
