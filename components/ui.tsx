"use client";

import { memo, type ButtonHTMLAttributes, type ReactNode } from "react";
import { Star } from "lucide-react";

type Variant = "primary" | "ghost" | "danger";

interface NeonButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: Variant;
  icon?: ReactNode;
  size?: "md" | "lg" | "icon";
}

const VARIANTS: Record<Variant, string> = {
  primary:
    "bg-gradient-to-b from-neon/25 to-electric/20 border-neon/60 text-white shadow-[0_0_24px_-4px_rgba(34,228,255,0.55)] hover:shadow-[0_0_34px_-2px_rgba(34,228,255,0.8)] hover:border-neon",
  ghost:
    "bg-white/[0.03] border-white/15 text-ink/90 hover:border-ultra/70 hover:bg-ultra/10 hover:shadow-[0_0_22px_-6px_rgba(166,91,255,0.8)]",
  danger: "bg-hazard/10 border-hazard/50 text-hazard hover:bg-hazard/20 hover:shadow-[0_0_22px_-6px_rgba(255,61,120,0.8)]",
};

const SIZES = {
  md: "h-11 px-5 text-sm gap-2",
  lg: "h-14 px-8 text-base gap-3",
  icon: "h-11 w-11 justify-center",
};

export function NeonButton({ variant = "ghost", size = "md", icon, className = "", children, ...rest }: NeonButtonProps) {
  return (
    <button
      {...rest}
      className={`inline-flex select-none items-center rounded-xl border font-display font-bold uppercase tracking-[0.16em] transition-all duration-200 active:scale-[0.97] disabled:pointer-events-none disabled:opacity-35 ${SIZES[size]} ${VARIANTS[variant]} ${className}`}
    >
      {icon}
      {children}
    </button>
  );
}

export const Stars = memo(function Stars({ value, size = 16 }: { value: number; size?: number }) {
  return (
    <span className="inline-flex items-center gap-0.5" aria-label={`${value} of 3 stars`} role="img">
      {[1, 2, 3].map((i) => (
        <Star
          key={i}
          size={size}
          strokeWidth={1.8}
          className={i <= value ? "fill-neon text-neon drop-shadow-[0_0_6px_rgba(34,228,255,0.9)]" : "text-white/20"}
        />
      ))}
    </span>
  );
});

/** Cheap ambient backdrop: three blurred gradients on the compositor. No canvas, no JS per frame. */
export const Backdrop = memo(function Backdrop() {
  return (
    <div aria-hidden className="pointer-events-none fixed inset-0 -z-10 overflow-hidden bg-void">
      <div className="orb absolute -left-[12%] -top-[18%] h-[60vmax] w-[60vmax] rounded-full bg-electric/20 blur-[120px]" />
      <div
        className="orb absolute -bottom-[25%] -right-[10%] h-[55vmax] w-[55vmax] rounded-full bg-ultra/20 blur-[130px]"
        style={{ animationDelay: "-6s" }}
      />
      <div
        className="orb absolute left-[35%] top-[40%] h-[30vmax] w-[30vmax] rounded-full bg-neon/10 blur-[110px]"
        style={{ animationDelay: "-12s" }}
      />
      <div
        className="absolute inset-0 opacity-[0.35]"
        style={{
          backgroundImage:
            "linear-gradient(rgba(120,160,255,0.06) 1px, transparent 1px), linear-gradient(90deg, rgba(120,160,255,0.06) 1px, transparent 1px)",
          backgroundSize: "48px 48px",
          maskImage: "radial-gradient(ellipse at center, black 30%, transparent 75%)",
          WebkitMaskImage: "radial-gradient(ellipse at center, black 30%, transparent 75%)",
        }}
      />
    </div>
  );
});
