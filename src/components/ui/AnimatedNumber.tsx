"use client";

import { useEffect, useRef } from "react";

function formatNumber(raw: number, divisor: number, decimals: number, prefix: string, suffix: string, group: boolean) {
  const scaled = raw / divisor;
  const fixed = decimals > 0 ? scaled.toFixed(decimals) : String(Math.round(scaled));
  if (!group) return `${prefix}${fixed}${suffix}`;
  const [intPart, fracPart] = fixed.split(".");
  const grouped = Number(intPart).toLocaleString("en-US");
  return `${prefix}${fracPart !== undefined ? `${grouped}.${fracPart}` : grouped}${suffix}`;
}

/**
 * Smoothly tweens numeric changes (or counts up on mount when `animateOnMount` is set) using rAF + quintic ease-out.
 * Server-safe props only (no function props) and zero setState in effects for React 19 compiler compatibility.
 */
export function AnimatedNumber({
  value,
  divisor = 1,
  decimals = 0,
  prefix = "",
  suffix = "",
  group = true,
  animateOnMount = false,
  duration = 520,
  className,
}: {
  value: number;
  divisor?: number;
  decimals?: number;
  prefix?: string;
  suffix?: string;
  group?: boolean;
  animateOnMount?: boolean;
  duration?: number;
  className?: string;
}) {
  const spanRef = useRef<HTMLSpanElement>(null);
  const currentRef = useRef<number>(animateOnMount ? 0 : value);
  const mountedRef = useRef(false);

  useEffect(() => {
    const el = spanRef.current;
    if (!el) return;
    const from = mountedRef.current ? currentRef.current : animateOnMount ? 0 : value;
    mountedRef.current = true;

    if (from === value || window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      currentRef.current = value;
      el.textContent = formatNumber(value, divisor, decimals, prefix, suffix, group);
      return;
    }

    let raf = 0;
    const start = performance.now();
    const span = value - from;

    const tick = (now: number) => {
      const t = Math.min(1, (now - start) / duration);
      const eased = 1 - Math.pow(1 - t, 5);
      const next = from + span * eased;
      currentRef.current = next;
      el.textContent = formatNumber(t < 1 ? next : value, divisor, decimals, prefix, suffix, group);
      if (t < 1) {
        raf = requestAnimationFrame(tick);
      } else {
        currentRef.current = value;
      }
    };

    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [value, divisor, decimals, prefix, suffix, group, animateOnMount, duration]);

  return (
    <span ref={spanRef} className={className} style={{ fontVariantNumeric: "tabular-nums" }}>
      {formatNumber(value, divisor, decimals, prefix, suffix, group)}
    </span>
  );
}
