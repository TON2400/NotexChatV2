import { MessageSquare } from "lucide-react";

export default function ChatPage() {
  return (
    <section className="grid min-h-[calc(100dvh-64px)] place-items-center p-6 text-center">
      <div className="max-w-[430px]">
        <MessageSquare size={38} color="#3157d5" className="mx-auto" />
        <h2 className="mt-4 mb-2 text-2xl font-bold">เลือกห้องสนทนา</h2>
        <p className="text-sm text-[var(--muted)]">
          เริ่มคุยใน Global chat หรือเลือกผู้ใช้งานเพื่อเปิดข้อความส่วนตัว
        </p>
      </div>
    </section>
  );
}
