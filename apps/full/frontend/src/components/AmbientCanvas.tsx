import React, { useEffect, useRef, useState } from "react";
import type { RGB } from "../color";
import type { MotionLevel, SpectrumPayload } from "../types";

interface Props {
  enabled: boolean;
  motionLevel: MotionLevel;
  playing: boolean;
  palette: [RGB, RGB, RGB, RGB, RGB];
  spectrumRef: React.MutableRefObject<SpectrumPayload>;
}

const VERT_SRC = `
attribute vec2 a_pos;
varying vec2 v_uv;
void main() {
  v_uv = a_pos * 0.5 + 0.5;
  gl_Position = vec4(a_pos, 0.0, 1.0);
}
`;

// Aura-Music inspired organic fluid mesh gradient fragment shader
const FRAG_SRC = `
precision mediump float;
varying vec2 v_uv;
uniform float u_time;
uniform float u_energy;
uniform vec2 u_res;
uniform vec3 u_c0;
uniform vec3 u_c1;
uniform vec3 u_c2;
uniform vec3 u_c3;
uniform vec3 u_c4;

vec2 hash2(vec2 p) {
  p = vec2(dot(p, vec2(127.1, 311.7)), dot(p, vec2(269.5, 183.3)));
  return -1.0 + 2.0 * fract(sin(p) * 43758.5453123);
}

float noise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(dot(hash2(i + vec2(0.0, 0.0)), f - vec2(0.0, 0.0)),
        dot(hash2(i + vec2(1.0, 0.0)), f - vec2(1.0, 0.0)), u.x),
    mix(dot(hash2(i + vec2(0.0, 1.0)), f - vec2(0.0, 1.0)),
        dot(hash2(i + vec2(1.0, 1.0)), f - vec2(1.0, 1.0)), u.x),
    u.y
  );
}

void main() {
  vec2 uv = v_uv;
  float aspect = u_res.x / max(1.0, u_res.y);
  vec2 p = (uv - 0.5) * vec2(aspect, 1.0);

  float t = u_time * 0.14;
  float n1 = noise(p * 1.45 + vec2(t * 0.7, -t * 0.5));
  float n2 = noise(p * 2.15 - vec2(t * 0.45, t * 0.65) + n1 * 0.65);

  vec2 warp = p + vec2(n1, n2) * (0.28 + u_energy * 0.08);

  vec2 o0 = vec2(sin(t * 0.9) * 0.45, cos(t * 0.7) * 0.32);
  vec2 o1 = vec2(cos(t * 0.65 + 2.0) * 0.55, sin(t * 0.8 + 1.2) * 0.36);
  vec2 o2 = vec2(sin(t * 0.55 + 4.1) * 0.42, cos(t * 0.95 + 3.0) * 0.38);
  vec2 o3 = vec2(cos(t * 0.75 + 5.2) * 0.50, sin(t * 0.5 + 2.4) * 0.28);

  float w0 = exp(-dot(warp - o0, warp - o0) * (1.75 - u_energy * 0.22));
  float w1 = exp(-dot(warp - o1, warp - o1) * 1.9);
  float w2 = exp(-dot(warp - o2, warp - o2) * 2.1);
  float w3 = exp(-dot(warp - o3, warp - o3) * 1.8);

  vec3 col = u_c4;
  col += u_c0 * w0 * (0.58 + u_energy * 0.22);
  col += u_c1 * w1 * (0.48 + u_energy * 0.14);
  col += u_c2 * w2 * 0.40;
  col += u_c3 * w3 * 0.35;

  // Obsidian depth vignette + subtle filmic tone curve
  float vig = smoothstep(1.38, 0.2, length(p));
  col = mix(u_c4, col, 0.38 + vig * 0.62);
  col = col / (col + vec3(0.85));
  gl_FragColor = vec4(col * 0.62, 1.0);
}
`;

function compileShader(gl: WebGLRenderingContext, type: number, src: string): WebGLShader | null {
  const s = gl.createShader(type);
  if (!s) return null;
  gl.shaderSource(s, src);
  gl.compileShader(s);
  if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) {
    gl.deleteShader(s);
    return null;
  }
  return s;
}

export const AmbientCanvas: React.FC<Props> = React.memo(({
  enabled,
  motionLevel,
  playing,
  palette,
  spectrumRef,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [webglOk, setWebglOk] = useState(true);
  const [hidden, setHidden] = useState(
    typeof document !== "undefined" ? document.hidden : false
  );
  const targetColorsRef = useRef<number[]>(palette.flat().map((v) => v / 255));
  const currentColorsRef = useRef<number[]>(palette.flat().map((v) => v / 255));
  const playingRef = useRef(playing);
  const motionRef = useRef(motionLevel);
  const hiddenRef = useRef(hidden);
  const wakeRef = useRef<(() => void) | null>(null);

  useEffect(() => {
    targetColorsRef.current = palette.flat().map((v) => v / 255);
    wakeRef.current?.();
  }, [palette]);

  useEffect(() => {
    playingRef.current = playing;
    wakeRef.current?.();
  }, [playing]);

  useEffect(() => {
    motionRef.current = motionLevel;
    wakeRef.current?.();
  }, [motionLevel]);

  useEffect(() => {
    const onVis = () => {
      const h = document.hidden;
      hiddenRef.current = h;
      setHidden(h);
      if (!h) wakeRef.current?.();
    };
    document.addEventListener("visibilitychange", onVis);
    return () => document.removeEventListener("visibilitychange", onVis);
  }, []);

  // Compile WebGL shader ONCE per mount — never destroy/recreate on track or play/pause changes!
  useEffect(() => {
    if (!enabled || !webglOk) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const gl = canvas.getContext("webgl", {
      alpha: false,
      antialias: false,
      depth: false,
      stencil: false,
      powerPreference: "low-power",
      preserveDrawingBuffer: false,
    });
    if (!gl) {
      setWebglOk(false);
      return;
    }

    const vs = compileShader(gl, gl.VERTEX_SHADER, VERT_SRC);
    const fs = compileShader(gl, gl.FRAGMENT_SHADER, FRAG_SRC);
    if (!vs || !fs) {
      setWebglOk(false);
      return;
    }
    const prog = gl.createProgram();
    if (!prog) {
      setWebglOk(false);
      return;
    }
    gl.attachShader(prog, vs);
    gl.attachShader(prog, fs);
    gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
      setWebglOk(false);
      return;
    }
    gl.useProgram(prog);

    const buf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(
      gl.ARRAY_BUFFER,
      new Float32Array([-1, -1, 1, -1, -1, 1, -1, 1, 1, -1, 1, 1]),
      gl.STATIC_DRAW
    );
    const posLoc = gl.getAttribLocation(prog, "a_pos");
    gl.enableVertexAttribArray(posLoc);
    gl.vertexAttribPointer(posLoc, 2, gl.FLOAT, false, 0, 0);

    const uTime = gl.getUniformLocation(prog, "u_time");
    const uEnergy = gl.getUniformLocation(prog, "u_energy");
    const uRes = gl.getUniformLocation(prog, "u_res");
    const uCols = [0, 1, 2, 3, 4].map((i) => gl.getUniformLocation(prog, `u_c${i}`));

    const resize = () => {
      const w = Math.max(128, Math.floor(window.innerWidth * 0.35));
      const h = Math.max(96, Math.floor(window.innerHeight * 0.35));
      if (canvas.width !== w || canvas.height !== h) {
        canvas.width = w;
        canvas.height = h;
        gl.viewport(0, 0, w, h);
      }
    };
    resize();
    window.addEventListener("resize", resize);

    let raf = 0;
    let disposed = false;
    let lastTs = performance.now();
    let lastDrawTs = 0;
    let simTime = 0;
    let smoothEnergy = 0;

    const schedule = () => {
      if (!disposed && !raf && !hiddenRef.current) {
        lastTs = performance.now();
        raf = requestAnimationFrame(renderFrame);
      }
    };
    wakeRef.current = schedule;

    const renderFrame = (now: number) => {
      raf = 0;
      if (disposed || hiddenRef.current) return;

      const isPlaying = playingRef.current;
      const mLevel = motionRef.current;
      // Adaptive frame pacing: 60fps playing (ultra), 30fps (balanced), 12fps paused
      const minInterval =
        mLevel === "reduced" ? 33 : !isPlaying ? 80 : mLevel === "balanced" ? 33 : 16;

      if (now - lastDrawTs < minInterval) {
        raf = requestAnimationFrame(renderFrame);
        return;
      }
      lastDrawTs = now;

      const dt = Math.min(0.08, Math.max(0.001, (now - lastTs) / 1000));
      lastTs = now;

      const cur = currentColorsRef.current;
      const tgt = targetColorsRef.current;
      const lerpFactor = 1 - Math.exp(-dt / 0.55);
      let colorDelta = 0;
      for (let i = 0; i < 15; i++) {
        const diff = tgt[i] - cur[i];
        cur[i] += diff * lerpFactor;
        colorDelta += Math.abs(diff);
      }

      const rawEnergy = isPlaying ? spectrumRef.current.bassEnergy || 0 : 0;
      smoothEnergy += (rawEnergy - smoothEnergy) * Math.min(1, dt * 8);

      const speedMult =
        mLevel === "reduced"
          ? 0
          : mLevel === "balanced"
          ? isPlaying
            ? 0.55 + smoothEnergy * 0.45
            : 0.1
          : isPlaying
          ? 1.0 + smoothEnergy * 0.8
          : 0.15;

      simTime += dt * speedMult;

      gl.uniform1f(uTime, simTime);
      gl.uniform1f(uEnergy, mLevel === "reduced" ? 0 : smoothEnergy);
      gl.uniform2f(uRes, canvas.width, canvas.height);
      for (let i = 0; i < 5; i++) {
        gl.uniform3f(uCols[i], cur[i * 3], cur[i * 3 + 1], cur[i * 3 + 2]);
      }
      gl.drawArrays(gl.TRIANGLES, 0, 6);

      // Stop completely when paused & settled in reduced mode
      if (mLevel !== "reduced" || colorDelta > 0.006 || smoothEnergy > 0.005) {
        raf = requestAnimationFrame(renderFrame);
      }
    };

    schedule();

    return () => {
      disposed = true;
      wakeRef.current = null;
      if (raf) cancelAnimationFrame(raf);
      window.removeEventListener("resize", resize);
      gl.deleteBuffer(buf);
      gl.deleteProgram(prog);
      gl.deleteShader(vs);
      gl.deleteShader(fs);
    };
  }, [enabled, webglOk, spectrumRef]);

  if (!enabled) return null;

  if (!webglOk) {
    const paused = hidden || motionLevel === "reduced" || !playing;
    return (
      <div
        data-ambient-paused={paused ? "true" : "false"}
        className="pointer-events-none fixed inset-0 -z-10 overflow-hidden"
        aria-hidden="true"
      >
        <div className="ambient-blob-a absolute -left-24 -top-28 h-[520px] w-[520px] rounded-full opacity-85 blur-3xl" />
        <div className="ambient-blob-b absolute -bottom-28 -right-24 h-[560px] w-[560px] rounded-full opacity-75 blur-3xl" />
        <div className="ambient-blob-c absolute left-1/3 top-1/4 h-[380px] w-[380px] rounded-full opacity-55 blur-3xl" />
      </div>
    );
  }

  return (
    <div className="pointer-events-none fixed inset-0 -z-10 overflow-hidden" aria-hidden="true">
      <canvas
        ref={canvasRef}
        className="h-full w-full opacity-95"
        style={{ filter: "saturate(1.25)", willChange: "transform" }}
      />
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
});
