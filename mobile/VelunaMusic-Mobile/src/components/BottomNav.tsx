import { motion } from "framer-motion";
import { Home, Library, Search, Settings } from "lucide-react";
import type { TabId } from "../types/veluna";

interface BottomNavProps {
  active: TabId;
  onSelect: (tab: TabId) => void;
}

const ITEMS: Array<{ id: TabId; label: string; Icon: typeof Home }> = [
  { id: "home", label: "Trang chủ", Icon: Home },
  { id: "search", label: "Tìm kiếm", Icon: Search },
  { id: "library", label: "Thư viện", Icon: Library },
  { id: "settings", label: "Cài đặt", Icon: Settings }
];

export function BottomNav({ active, onSelect }: BottomNavProps) {
  return (
    <nav
      className="fixed inset-x-4 z-30 flex items-center justify-between rounded-[28px] px-2 py-2 liquid-glass"
      style={{ bottom: "calc(var(--safe-bottom) + 12px)" }}
      aria-label="Điều hướng chính"
    >
      {ITEMS.map(({ id, label, Icon }) => {
        const selected = active === id;
        return (
          <button
            key={id}
            type="button"
            onClick={() => onSelect(id)}
            className="relative flex flex-1 flex-col items-center justify-center gap-1 rounded-[22px] py-2 text-[11px] font-medium transition-colors"
          >
            {selected && (
              <motion.span
                layoutId="velunaNavPill"
                className="absolute inset-0 rounded-[22px] bg-white/[0.10] border border-white/[0.14]"
                transition={{ type: "spring", stiffness: 360, damping: 30 }}
              />
            )}
            <Icon
              size={19}
              strokeWidth={selected ? 2.2 : 1.8}
              className={`relative z-10 ${selected ? "text-sky-400" : "text-[#9CA3AF]"}`}
            />
            <span className={`relative z-10 ${selected ? "text-white" : "text-[#9CA3AF]"}`}>
              {label}
            </span>
          </button>
        );
      })}
    </nav>
  );
}
