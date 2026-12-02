"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Brain, Cpu, LayoutDashboard } from "lucide-react";
import type { CoreState } from "@/lib/types";

interface TopNavProps {
  coreState?: CoreState;
  wakeArmed?: boolean;
  memoryCount?: number;
  googleConnected?: boolean;
}

export function TopNav({
  coreState = "idle",
  wakeArmed = false,
  memoryCount,
  googleConnected,
}: TopNavProps) {
  const pathname = usePathname();

  const statusText =
    coreState === "listening"
      ? "LISTENING"
      : coreState === "thinking"
      ? "PROCESSING"
      : coreState === "speaking"
      ? "SPEAKING"
      : coreState === "meeting"
      ? "MEETING MODE"
      : wakeArmed
      ? "WAKE ARMED"
      : "ONLINE";

  const navItems = [
    { href: "/", label: "Core", icon: Cpu },
    { href: "/memory", label: "Memory", icon: Brain, badge: memoryCount },
    { href: "/brief", label: "Command", icon: LayoutDashboard },
  ];

  return (
    <header className="sticky top-0 z-40 border-b border-white/10 bg-[#030407]/85 backdrop-blur-xl">
      <div className="mx-auto flex max-w-5xl items-center justify-between px-4 py-3">
        <Link href="/" className="flex items-center gap-2.5 group">
          <span className="relative flex h-3 w-3">
            <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-[#ff3046] opacity-75" />
            <span className="relative inline-flex h-3 w-3 rounded-full bg-[#ff3046] shadow-[0_0_12px_#ff3046]" />
          </span>
          <span className="text-sm font-bold tracking-[0.26em] text-white">
            ULTRON
          </span>
          <span className="hidden sm:inline-flex items-center rounded-full border border-cyan-400/30 bg-cyan-400/10 px-2 py-0.5 text-[10px] font-semibold tracking-widest text-cyan-300">
            {statusText}
          </span>
        </Link>

        <nav className="flex items-center gap-1.5 sm:gap-2">
          {navItems.map(({ href, label, icon: Icon, badge }) => {
            const active = pathname === href;
            return (
              <Link
                key={href}
                href={href}
                className={`flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-medium transition-all ${
                  active
                    ? "border border-[#ff3046]/60 bg-[#ff3046]/15 text-white shadow-[0_0_16px_rgba(255,48,70,0.28)]"
                    : "border border-white/10 bg-white/[0.03] text-zinc-400 hover:border-cyan-400/40 hover:text-cyan-200"
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                <span>{label}</span>
                {typeof badge === "number" && badge > 0 && (
                  <span className="rounded-full bg-cyan-400/20 px-1.5 py-0.2 text-[10px] text-cyan-200">
                    {badge}
                  </span>
                )}
              </Link>
            );
          })}
          {typeof googleConnected === "boolean" && (
            <span
              title={googleConnected ? "Google Connected" : "Google Disconnected"}
              className={`hidden md:inline-block h-2 w-2 rounded-full ${
                googleConnected
                  ? "bg-emerald-400 shadow-[0_0_8px_#34d399]"
                  : "bg-zinc-600"
              }`}
            />
          )}
        </nav>
      </div>
    </header>
  );
}
