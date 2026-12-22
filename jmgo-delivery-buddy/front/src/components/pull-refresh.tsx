import { useRef, type ReactNode } from "react";

export function PullToRefresh({ onRefresh, children }: { onRefresh: () => void; children: ReactNode }) {
  const start = useRef<number | null>(null);

  return (
    <div
      onTouchStart={(event) => {
        if (window.scrollY > 8) return;
        start.current = event.touches[0]?.clientY ?? null;
      }}
      onTouchEnd={(event) => {
        const from = start.current;
        start.current = null;
        if (from == null || window.scrollY > 8) return;
        const delta = (event.changedTouches[0]?.clientY ?? from) - from;
        if (delta > 72) onRefresh();
      }}
    >
      {children}
    </div>
  );
}
