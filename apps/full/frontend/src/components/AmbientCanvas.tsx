import React, { useEffect, useState } from "react";

interface Props {
  enabled: boolean;
  reduceMotion: boolean;
  playing: boolean;
}

export const AmbientCanvas: React.FC<Props> = ({ enabled, reduceMotion, playing }) => {
  const [hidden, setHidden] = useState(
    typeof document !== "undefined" ? document.hidden : false
  );

  useEffect(() => {
    const onVis = () => setHidden(document.hidden);
    document.addEventListener("visibilitychange", onVis);
    return () => document.removeEventListener("visibilitychange", onVis);
  }, []);

  if (!enabled) return null;

  const paused = hidden || reduceMotion || !playing;

  return (
    <div
      data-ambient-paused={paused ? "true" : "false"}
      className="pointer-events-none fixed inset-0 -z-10 overflow-hidden"
      aria-hidden="true"
    >
      <div className="ambient-blob-a absolute -left-24 -top-28 h-[520px] w-[520px] rounded-full blur-3xl opacity-85" />
      <div className="ambient-blob-b absolute -bottom-28 -right-24 h-[560px] w-[560px] rounded-full blur-3xl opacity-75" />
      <div className="ambient-blob-c absolute left-1/3 top-1/4 h-[380px] w-[380px] rounded-full blur-3xl opacity-55" />
      <div
        className="absolute inset-0 opacity-[0.025]"
        style={{
          backgroundImage:
            "radial-gradient(rgba(255,255,255,0.6) 0.6px, transparent 0.6px)",
          backgroundSize: "24px 24px",
        }}
      />
    </div>
  );
};
