import type { ReactNode } from "react";

const S = ({ children, className = "size-6" }: { children: ReactNode; className?: string }) => (
  <svg viewBox="0 0 24 24" className={className} fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="square" strokeLinejoin="miter" aria-hidden="true">
    {children}
  </svg>
);
type P = { className?: string };

export const Pause = (p: P) => <S {...p}><path d="M8 5v14M16 5v14" strokeWidth={3.4} /></S>;
export const Gear = (p: P) => (
  <S {...p}>
    <path d="M4 7h9M19 7h1M4 17h1M11 17h9" />
    <path d="M13.5 4.5h5v5h-5zM5.5 14.5h5v5h-5z" />
  </S>
);
export const Expand = (p: P) => <S {...p}><path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5" /></S>;
export const Speaker = ({ off, ...p }: P & { off?: boolean }) => (
  <S {...p}>
    <path d="M4 9.5v5h3.5L12 18.5v-13L7.5 9.5z" fill="currentColor" />
    {off ? <path d="M16 9.5l5 5M21 9.5l-5 5" /> : <path d="M15.5 9.5c1.3 1.4 1.3 3.6 0 5M18.3 7c2.7 2.8 2.7 7.2 0 10" />}
  </S>
);
export const Camera = (p: P) => (
  <S {...p}>
    <path d="M3 7.5h4L9 5h6l2 2.5h4V19H3z" />
    <circle cx="12" cy="13" r="3.4" />
  </S>
);
export const Lock = (p: P) => (
  <S {...p}>
    <path d="M6 11h12v9H6z" fill="currentColor" />
    <path d="M8.5 11V7.5a3.5 3.5 0 017 0V11" />
  </S>
);
export const Star = ({ on, className = "size-5" }: { on: boolean; className?: string }) => (
  <svg viewBox="0 0 24 24" className={`${className} ${on ? "text-gold" : "text-ivory/25"}`} aria-hidden="true">
    <path d="M12 1.8l3 6.9 7.4.7-5.6 5 1.7 7.4L12 17.9l-6.5 3.9 1.7-7.4-5.6-5 7.4-.7z" fill="currentColor" />
  </svg>
);
export const Bolt = (p: P) => <S {...p}><path d="M13.5 2L5 13.5h6L9.5 22 19 9.8h-6.3z" fill="currentColor" stroke="none" /></S>;
export const Back = (p: P) => <S {...p}><path d="M14.5 5L7.5 12l7 7" strokeWidth={2.6} /></S>;
export const Arrow = ({ to, className = "size-4" }: { to: "up" | "down" | "left" | "right"; className?: string }) => (
  <svg viewBox="0 0 24 24" className={`inline-block ${className}`} style={{ rotate: { up: "0deg", right: "90deg", down: "180deg", left: "270deg" }[to] }} fill="none" stroke="currentColor" strokeWidth={3.4} strokeLinejoin="miter" aria-label={{ up: "panah atas", right: "panah kanan", down: "panah bawah", left: "panah kiri" }[to]} role="img">
    <path d="M12 21V5M5 11.5L12 4.5l7 7" />
  </svg>
);
