import React, { useRef, useState } from "react";
import { AnimatePresence, motion, type Transition } from "motion/react";
import { Heart } from "lucide-react";
import type { MotionLevel } from "./types";

export const SPRINGS = {
  snappy: { type: "spring", stiffness: 480, damping: 32, mass: 0.9 } as Transition,
  silky: { type: "spring", stiffness: 260, damping: 28, mass: 1.0 } as Transition,
  bouncy: { type: "spring", stiffness: 520, damping: 20, mass: 0.85 } as Transition,
  instant: { duration: 0.08 } as Transition,
};

export function effectiveMotion(level: MotionLevel | undefined, reduceMotion: boolean): MotionLevel {
  if (reduceMotion) return "reduced";
  return level || "ultra";
}

export function springFor(level: MotionLevel, kind: "snappy" | "silky" | "bouncy"): Transition {
  if (level === "reduced") return SPRINGS.instant;
  if (level === "balanced" && kind === "bouncy") return SPRINGS.snappy;
  return SPRINGS[kind];
}

/**
 * 3D Tilt + Pointer-Tracking Specular Glass Border Glow Card (<= 4 deg GPU tilt).
 */
export const TiltGlassCard: React.FC<{
  children: React.ReactNode;
  className?: string;
  onClick?: () => void;
  onContextMenu?: (e: React.MouseEvent) => void;
  motionLevel?: MotionLevel;
  staggerIndex?: number;
}> = ({
  children,
  className = "",
  onClick,
  onContextMenu,
  motionLevel = "ultra",
  staggerIndex = 0,
}) => {
  const ref = useRef<HTMLDivElement>(null);
  const [tilt, setTilt] = useState({ rx: 0, ry: 0, mx: 50, my: 50, active: false });

  const allowTilt = motionLevel === "ultra";

  const onMove = (e: React.MouseEvent<HTMLDivElement>) => {
    if (!allowTilt || !ref.current) return;
    const rect = ref.current.getBoundingClientRect();
    const px = (e.clientX - rect.left) / rect.width;
    const py = (e.clientY - rect.top) / rect.height;
    setTilt({
      rx: (0.5 - py) * 7, // max ~3.5deg
      ry: (px - 0.5) * 7,
      mx: px * 100,
      my: py * 100,
      active: true,
    });
  };

  const onLeave = () => {
    if (tilt.active) setTilt({ rx: 0, ry: 0, mx: 50, my: 50, active: false });
  };

  return (
    <motion.div
      ref={ref}
      role="button"
      tabIndex={0}
      onClick={onClick}
      onKeyDown={(e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          onClick?.();
        }
      }}
      onContextMenu={onContextMenu}
      onMouseMove={onMove}
      onMouseLeave={onLeave}
      initial={motionLevel === "reduced" ? false : { opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      transition={
        motionLevel === "reduced"
          ? SPRINGS.instant
          : { ...SPRINGS.silky, delay: Math.min(staggerIndex, 12) * 0.02 }
      }
      whileTap={motionLevel === "reduced" ? undefined : { scale: 0.97 }}
      style={
        allowTilt
          ? {
              transform: tilt.active
                ? `perspective(720px) rotateX(${tilt.rx.toFixed(2)}deg) rotateY(${tilt.ry.toFixed(2)}deg) translateY(-2px)`
                : "perspective(720px) rotateX(0deg) rotateY(0deg) translateY(0px)",
              transition: tilt.active
                ? "transform 90ms ease-out"
                : "transform 340ms cubic-bezier(0.22, 1, 0.36, 1)",
              willChange: "transform",
            }
          : undefined
      }
      className={`glass-card group relative cursor-pointer overflow-hidden ${className}`}
    >
      {allowTilt && (
        <span
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 rounded-[inherit] transition-opacity duration-300"
          style={{
            opacity: tilt.active ? 1 : 0,
            background: `radial-gradient(240px circle at ${tilt.mx}% ${tilt.my}%, rgba(var(--accent-rgb), 0.16), transparent 65%)`,
          }}
        />
      )}
      {children}
    </motion.div>
  );
};

/**
 * Animated Heart Button with bouncy spring pop & radial sparkle burst on Like.
 */
const SPARKLE_ANGLES = [0, 45, 90, 135, 180, 225, 270, 315];

export const LikeHeartButton: React.FC<{
  liked: boolean;
  onClick: (e: React.MouseEvent) => void;
  title?: string;
  size?: "sm" | "md" | "lg";
  className?: string;
}> = ({ liked, onClick, title, size = "sm", className = "" }) => {
  const [burstKey, setBurstKey] = useState(0);
  const iconCls = size === "lg" ? "h-5 w-5" : size === "md" ? "h-4 w-4" : "h-3.5 w-3.5";

  return (
    <motion.button
      type="button"
      title={title}
      whileTap={{ scale: 0.82 }}
      onClick={(e) => {
        if (!liked) setBurstKey((k) => k + 1);
        onClick(e);
      }}
      className={`relative flex items-center justify-center rounded-full transition ${
        liked
          ? "text-[var(--accent)]"
          : "text-zinc-500 hover:bg-white/10 hover:text-white"
      } ${className}`}
    >
      <motion.span
        key={liked ? "liked" : "unliked"}
        initial={liked ? { scale: 0.6 } : false}
        animate={{ scale: 1 }}
        transition={SPRINGS.bouncy}
        className="flex items-center justify-center"
      >
        <Heart className={`${iconCls} ${liked ? "fill-current drop-shadow-[0_0_8px_rgba(var(--accent-rgb),0.7)]" : ""}`} />
      </motion.span>
      <AnimatePresence>
        {burstKey > 0 && liked && (
          <span key={burstKey} className="pointer-events-none absolute inset-0 flex items-center justify-center">
            {SPARKLE_ANGLES.map((deg) => {
              const rad = (deg * Math.PI) / 180;
              const tx = Math.cos(rad) * 16;
              const ty = Math.sin(rad) * 16;
              return (
                <motion.span
                  key={deg}
                  initial={{ x: 0, y: 0, scale: 1, opacity: 1 }}
                  animate={{ x: tx, y: ty, scale: 0, opacity: 0 }}
                  exit={{ opacity: 0 }}
                  transition={{ duration: 0.45, ease: [0.22, 1, 0.36, 1] }}
                  className="absolute h-1 w-1 rounded-full bg-[var(--accent)]"
                />
              );
            })}
          </span>
        )}
      </AnimatePresence>
    </motion.button>
  );
};

/**
 * 4-Bar Animated Equalizer Wave for currently playing track rows.
 */
export const AnimatedEqBars: React.FC<{ playing: boolean }> = ({ playing }) => (
  <span className="flex h-3.5 items-end gap-[2px]" aria-hidden="true">
    {[0, 1, 2, 3].map((i) => (
      <span
        key={i}
        className={`w-[2.5px] rounded-full bg-[var(--accent)] ${
          playing ? "eq-wave-bar" : "h-1 opacity-60"
        }`}
        style={
          playing
            ? {
                animationDelay: `${i * 115}ms`,
                animationDuration: `${520 + (i % 3) * 130}ms`,
              }
            : undefined
        }
      />
    ))}
  </span>
);
