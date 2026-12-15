"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Flame, Layers, Lock, Pause, Play, Users } from "lucide-react";
import { parseUnits } from "viem";
import type { VaultLaunchConfigComponentProps, VaultLaunchConfigSummaryItem } from "@/src/sdk";
import { ZERO_ADDRESS, isValidAddress } from "@/src/sdk";
import { StatusBadge } from "@/src/ui";

const BPS_TOTAL = 10_000;
const MAX_REFERRAL_TOTAL_BPS = 5_000; // 50% max combined Gen-1 + Gen-2 referral reward
const DEFAULT_REFERRAL_GEN1_PCT = "10";
const DEFAULT_REFERRAL_GEN2_PCT = "5";
const MIN_STAKE_TOKENS = 1_000n;
const MAX_MIN_STAKE_TOKENS = 30_000_000n; // 3% of standard 1B Flap token supply
const MIN_STAKE_WEI = MIN_STAKE_TOKENS * 10n ** 18n;
const MAX_MIN_STAKE_WEI = MAX_MIN_STAKE_TOKENS * 10n ** 18n;
// Reserved uint160 value in PremiumConfig.normalize. Only used to reject form input.
const DEAD_INVITER = 0xDEADn;
const MAX_UINT256 = (1n << 256n) - 1n;

// Shared Silver String Vault palette & high-contrast readable surfaces
const vaultInk = {
  stake: "text-[#86d4ff]",
  floor: "text-[#ffd18b]",
  dividend: "text-[#70e7ba]",
  referral: "text-[#e3c9ff]",
  buyback: "text-[#b6c7ff]",
  label: "text-[#c7d3eb]",
  unit: "text-[#cbd6ec]",
} as const;

const glassSection =
  "relative min-w-0 overflow-hidden rounded-xl border border-white/[0.22] bg-[linear-gradient(135deg,rgba(18,22,40,0.88),rgba(8,10,22,0.88)_60%,rgba(14,17,34,0.88))] shadow-[inset_0_1px_1px_rgba(255,255,255,0.16),0_12px_32px_rgba(2,3,12,0.62)] backdrop-blur-xl";
const subPanel =
  "min-w-0 rounded-xl border border-white/[0.16] bg-[#060814]/92";
const fieldShell =
  "flex items-center gap-2 rounded-xl border border-white/[0.26] bg-[#04060f] px-3 py-2 transition focus-within:border-[#e6e0ff] focus-within:bg-[#080b1b] focus-within:shadow-[0_0_0_2px_rgba(227,201,255,0.22)]";
const fieldShellInvalid =
  "flex items-center gap-2 rounded-xl border border-rose-400/80 bg-[#1a0912] px-3 py-2 transition focus-within:border-rose-300 focus-within:shadow-[0_0_0_2px_rgba(251,113,133,0.24)]";
const rawInput =
  "w-full min-w-0 bg-transparent text-[15px] font-semibold tabular-nums text-white outline-none placeholder:font-normal placeholder:text-[#8390ae]";
const toggleOffBtn =
  "inline-flex h-8 items-center justify-center rounded-full border border-white/[0.24] bg-white/[0.08] px-3.5 text-xs font-semibold text-[#e2e8f8] transition hover:border-[#e3c9ff]/60 hover:bg-white/[0.15] hover:text-white";
const toggleOnBtn =
  "inline-flex h-8 items-center justify-center rounded-full border border-white/80 bg-[linear-gradient(#ffffff,#e4e8f4_52%,#c1c8dd)] px-3.5 text-xs font-semibold text-[#111526] shadow-[inset_0_1px_1px_#ffffff,0_3px_12px_rgba(212,215,255,0.34)] transition hover:brightness-105";
const railTrack =
  "relative h-2.5 w-full overflow-hidden rounded-full bg-white/[0.16] shadow-[inset_0_0_0_1px_rgba(255,255,255,0.14)]";

function formatMsg(
  messages: Record<string, string>,
  key: string,
  vars?: Record<string, string | number>,
): string {
  let out = messages[key] ?? key;
  if (!vars) return out;
  for (const [k, v] of Object.entries(vars)) {
    out = out.replaceAll(`{${k}}`, String(v));
  }
  return out;
}

/** Parse percentage string (0..100, up to 2 decimals) into integer bps (0..10000). */
function parsePercentToBps(raw: string): number | null {
  const trimmed = raw.trim();
  if (!trimmed || !/^\d+(?:\.\d{1,2})?$/.test(trimmed)) return null;
  const [wholePart, fracPart = ""] = trimmed.split(".");
  const bps = Number(wholePart) * 100 + Number(fracPart.padEnd(2, "0"));
  if (!Number.isSafeInteger(bps) || bps < 0 || bps > 65_535) return null;
  return bps;
}

/** Parse non-negative integer string into safe integer within uint16 bounds. */
function parseUint16Int(raw: string): number | null {
  const trimmed = raw.trim();
  if (!trimmed || !/^\d+$/.test(trimmed)) return null;
  const val = Number(trimmed);
  if (!Number.isSafeInteger(val) || val < 0 || val > 65_535) return null;
  return val;
}

/** Parse human token amount (up to 18 decimals) into uint256 wei bigint. */
function parseTokenWeiBigInt(raw: string): bigint | null {
  const trimmed = raw.trim();
  if (!trimmed || !/^\d+(?:\.\d{1,18})?$/.test(trimmed)) return null;
  try {
    const wei = parseUnits(trimmed, 18);
    if (wei < 0n || wei > MAX_UINT256) return null;
    return wei;
  } catch {
    return null;
  }
}

function formatBpsPercent(bps: number): string {
  const pct = bps / 100;
  return Number.isInteger(pct) ? `${pct}%` : `${pct.toFixed(2)}%`;
}

function SilverMark() {
  return (
    <svg viewBox="0 0 48 46" aria-hidden="true" className="h-full w-full">
      <path fill="#eeeaff" d="M2 9Q22 23 33 4L40 4C29 20 15 26 2 9Z" />
      <path fill="#bbaefa" d="M1 14Q16 34 35 12L45 1C39 16 17 42 1 14Z" />
      <path fill="#e1dcff" d="M4 23C17 35 29 24 37 15Q45 7 47 7C38 21 24 45 4 23Z" />
      <path fill="#ffffff" d="M8 31Q21 39 36 23L46 13C36 32 21 47 8 31Z" />
      <path fill="#ada2f4" d="M14 39Q27 41 39 27C32 40 22 46 14 39Z" />
    </svg>
  );
}

const LAUNCH_VERT_SHADER = `
precision highp float;
attribute vec2 a_uv;
attribute vec2 a_meta;
uniform float u_time;
uniform float u_dpr;
uniform vec2 u_mouse;
uniform float u_intensity;
varying vec3 v_color;
varying float v_alpha;

void main() {
  float t = u_time;
  float seed = a_meta.x;
  float kind = a_meta.y;

  vec2 ndc;
  float persp = 1.0;
  float crest = 0.5;
  float sizeBase = 2.4;
  vec3 col = vec3(0.55, 0.82, 1.0);
  float alphaBase = 0.6;

  if (kind < 0.25) {
    float u = a_uv.x;
    float v = a_uv.y;
    float uu = u + (seed - 0.5) * 0.016;
    float vv = v + (fract(seed * 17.3) - 0.5) * 0.032;

    float spineY =
      uu * 0.38 +
      sin(uu * 2.35 - t * 0.56) * 0.16 +
      cos(uu * 1.25 + t * 0.32) * 0.08;

    float twist = uu * 2.15 + t * 0.38 + sin(uu * 2.8 - t * 0.44) * 0.4;
    float ripple = sin(uu * 4.8 + vv * 3.1 - t * 0.95) * 0.05 + cos(uu * 3.1 - vv * 4.0 + t * 0.65) * 0.032;
    float yOff = vv * 0.34 * cos(twist) + ripple;
    float zDepth = 2.25 + vv * 0.56 * sin(twist) + cos(uu * 2.2 - t * 0.4) * 0.15;

    persp = 2.25 / max(1.15, zDepth);
    ndc = vec2(
      (uu * 1.12 + vv * 0.07 * sin(twist)) * (0.86 + 0.14 * persp) + u_mouse.x * 0.045 * (persp - 0.72),
      (spineY + yOff) * (0.76 + 0.24 * persp) + u_mouse.y * 0.038 * (persp - 0.72)
    );

    float foldSheen = 1.0 - abs(cos(twist));
    float waveGlint = pow(0.5 + 0.5 * sin(uu * 5.2 - t * 1.35 + vv * 2.4), 3.0);
    crest = clamp(0.35 * foldSheen + 0.65 * waveGlint, 0.0, 1.0);

    vec3 deepCyan = vec3(0.16, 0.64, 1.0);
    vec3 icePearl = vec3(0.76, 0.93, 1.0);
    vec3 champGold = vec3(1.0, 0.78, 0.38);

    float gradMix = smoothstep(-0.85, 0.85, uu + 0.25 * sin(t * 0.32 + vv * 1.5));
    col = mix(deepCyan, champGold, gradMix * 0.78);
    col = mix(col, icePearl, smoothstep(0.45, 0.95, crest) * 0.58);

    float edgeV = 1.0 - pow(abs(v), 2.4);
    float twinkle = 0.68 + 0.32 * sin(t * (1.8 + seed * 2.8) + seed * 41.2);
    sizeBase = mix(1.8, 3.6, crest) * (0.75 + 0.42 * fract(seed * 9.7));
    alphaBase = (0.32 + 0.52 * crest) * (0.32 + 0.68 * edgeV) * twinkle;
  } else if (kind < 0.75) {
    float u = a_uv.x;
    float v = a_uv.y;
    float uu = u + (seed - 0.5) * 0.018;
    float vv = v + (fract(seed * 23.1) - 0.5) * 0.036;

    float spineY =
      -uu * 0.34 +
      cos(uu * 2.1 + t * 0.48) * 0.17 +
      sin(uu * 1.4 - t * 0.28) * 0.085;

    float twist = -uu * 1.95 + t * 0.32 + 1.35 + cos(uu * 2.4 + t * 0.36) * 0.36;
    float ripple = cos(uu * 4.2 - vv * 3.4 + t * 0.85) * 0.045;
    float yOff = vv * 0.36 * cos(twist) + ripple;
    float zDepth = 2.55 + vv * 0.52 * sin(twist) + sin(uu * 2.0 + t * 0.36) * 0.15;

    persp = 2.25 / max(1.3, zDepth);
    ndc = vec2(
      (uu * 1.12 - vv * 0.06 * sin(twist)) * (0.86 + 0.14 * persp) + u_mouse.x * 0.035 * (persp - 0.68),
      (spineY + yOff) * (0.78 + 0.22 * persp) + u_mouse.y * 0.028 * (persp - 0.68)
    );

    float foldSheen = 1.0 - abs(cos(twist));
    float waveGlint = pow(0.5 + 0.5 * cos(uu * 4.6 + t * 1.15 - vv * 2.2), 3.0);
    crest = clamp(0.4 * foldSheen + 0.6 * waveGlint, 0.0, 1.0);

    vec3 sapphire = vec3(0.24, 0.48, 1.0);
    vec3 emerald = vec3(0.26, 0.90, 0.72);
    vec3 paleSilver = vec3(0.74, 0.88, 1.0);

    float gradMix = smoothstep(-0.9, 0.9, uu + 0.3 * cos(t * 0.28 + vv));
    col = mix(sapphire, emerald, gradMix * 0.82);
    col = mix(col, paleSilver, smoothstep(0.5, 0.95, crest) * 0.5);

    float edgeV = 1.0 - pow(abs(v), 2.3);
    float twinkle = 0.65 + 0.35 * cos(t * (1.6 + seed * 2.4) + seed * 37.9);
    sizeBase = mix(1.6, 3.2, crest) * (0.75 + 0.38 * fract(seed * 13.3));
    alphaBase = (0.28 + 0.44 * crest) * (0.30 + 0.70 * edgeV) * twinkle;
  } else {
    float driftX = mod(a_uv.x + t * (0.022 + seed * 0.028) + 1.1, 2.2) - 1.1;
    float driftY = mod(a_uv.y + t * (0.018 + fract(seed * 5.7) * 0.03) + 1.1, 2.2) - 1.1;
    float zDepth = 1.4 + fract(seed * 11.9) * 2.4;
    persp = 2.25 / zDepth;

    ndc = vec2(
      driftX + sin(t * 0.46 + seed * 12.56) * 0.035 + u_mouse.x * 0.055 * (persp - 0.65),
      driftY + cos(t * 0.38 + seed * 9.42) * 0.035 + u_mouse.y * 0.045 * (persp - 0.65)
    );

    float twinkle = pow(0.5 + 0.5 * sin(t * (1.5 + seed * 3.0) + seed * 53.0), 2.0);
    col = seed > 0.66 ? vec3(1.0, 0.82, 0.48) : seed > 0.33 ? vec3(0.52, 0.86, 1.0) : vec3(0.45, 0.94, 0.78);
    sizeBase = mix(1.6, 4.0, fract(seed * 19.1)) * (0.65 + 0.5 * twinkle);
    alphaBase = (0.25 + 0.6 * twinkle) * smoothstep(3.8, 1.4, zDepth);
  }

  gl_Position = vec4(ndc, 0.0, 1.0);
  gl_PointSize = clamp(sizeBase * persp * u_dpr * 1.42, 1.5, 12.5);
  v_color = col;
  v_alpha = clamp(alphaBase * u_intensity, 0.0, 0.9);
}
`;

const LAUNCH_FRAG_SHADER = `
precision highp float;
varying vec3 v_color;
varying float v_alpha;

void main() {
  vec2 c = gl_PointCoord - vec2(0.5);
  float r2 = dot(c, c);
  if (r2 > 0.25) discard;
  float core = exp(-r2 * 38.0);
  float halo = exp(-r2 * 9.5) * 0.46;
  float a = (core + halo) * v_alpha;
  vec3 col = v_color + vec3(0.28) * core;
  gl_FragColor = vec4(col, a);
}
`;

function createLaunchShaderProgram(gl: WebGLRenderingContext): WebGLProgram | null {
  const compile = (type: number, src: string) => {
    const shader = gl.createShader(type);
    if (!shader) return null;
    gl.shaderSource(shader, src);
    gl.compileShader(shader);
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
      gl.deleteShader(shader);
      return null;
    }
    return shader;
  };
  const vs = compile(gl.VERTEX_SHADER, LAUNCH_VERT_SHADER);
  const fs = compile(gl.FRAGMENT_SHADER, LAUNCH_FRAG_SHADER);
  if (!vs || !fs) {
    if (vs) gl.deleteShader(vs);
    if (fs) gl.deleteShader(fs);
    return null;
  }
  const program = gl.createProgram();
  if (!program) return null;
  gl.attachShader(program, vs);
  gl.attachShader(program, fs);
  gl.linkProgram(program);
  gl.deleteShader(vs);
  gl.deleteShader(fs);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    gl.deleteProgram(program);
    return null;
  }
  return program;
}

function buildLaunchParticleRibbonGeometry(u1: number, v1: number, u2: number, v2: number, dustCount: number) {
  const total = u1 * v1 + u2 * v2 + dustCount;
  const data = new Float32Array(total * 4);
  let ptr = 0;

  const hash = (n: number) => {
    const x = Math.sin(n * 127.1 + 311.7) * 43758.5453123;
    return x - Math.floor(x);
  };

  for (let i = 0; i < u1; i++) {
    const u = (i / Math.max(1, u1 - 1)) * 2 - 1;
    for (let j = 0; j < v1; j++) {
      const v = (j / Math.max(1, v1 - 1)) * 2 - 1;
      const idx = i * v1 + j;
      data[ptr++] = u;
      data[ptr++] = v;
      data[ptr++] = hash(idx * 1.37 + 11.1);
      data[ptr++] = 0.0;
    }
  }

  const base2 = u1 * v1;
  for (let i = 0; i < u2; i++) {
    const u = (i / Math.max(1, u2 - 1)) * 2 - 1;
    for (let j = 0; j < v2; j++) {
      const v = (j / Math.max(1, v2 - 1)) * 2 - 1;
      const idx = base2 + i * v2 + j;
      data[ptr++] = u;
      data[ptr++] = v;
      data[ptr++] = hash(idx * 1.73 + 29.7);
      data[ptr++] = 0.5;
    }
  }

  const base3 = base2 + u2 * v2;
  for (let i = 0; i < dustCount; i++) {
    const idx = base3 + i;
    data[ptr++] = hash(idx * 2.11 + 5.3) * 2.2 - 1.1;
    data[ptr++] = hash(idx * 3.17 + 17.9) * 2.2 - 1.1;
    data[ptr++] = hash(idx * 4.31 + 41.3);
    data[ptr++] = 1.0;
  }

  return { data, count: total };
}

// GPU WebGL 3D flowing particle ribbon sculpture matching the Vault main canvas
function SilverLaunchCanvas({ playing }: { playing: boolean }) {
  const glCanvasRef = useRef<HTMLCanvasElement>(null);
  const fxCanvasRef = useRef<HTMLCanvasElement>(null);
  const elapsed = useRef(0);

  useEffect(() => {
    const glCanvas = glCanvasRef.current;
    const fxCanvas = fxCanvasRef.current;
    if (!glCanvas || !fxCanvas) return;

    const gl = glCanvas.getContext("webgl", { alpha: true, premultipliedAlpha: false, antialias: false, powerPreference: "high-performance" });
    const fx = fxCanvas.getContext("2d");
    if (!fx) return;

    let program: WebGLProgram | null = null;
    let buf: WebGLBuffer | null = null;
    let particleCount = 0;
    let uTime: WebGLUniformLocation | null = null;
    let uDpr: WebGLUniformLocation | null = null;
    let uMouse: WebGLUniformLocation | null = null;
    let uIntensity: WebGLUniformLocation | null = null;

    if (gl) {
      program = createLaunchShaderProgram(gl);
      if (program) {
        const geom = buildLaunchParticleRibbonGeometry(118, 34, 96, 28, 1600);
        particleCount = geom.count;
        buf = gl.createBuffer();
        gl.bindBuffer(gl.ARRAY_BUFFER, buf);
        gl.bufferData(gl.ARRAY_BUFFER, geom.data, gl.STATIC_DRAW);
        const aUv = gl.getAttribLocation(program, "a_uv");
        const aMeta = gl.getAttribLocation(program, "a_meta");
        gl.enableVertexAttribArray(aUv);
        gl.vertexAttribPointer(aUv, 2, gl.FLOAT, false, 16, 0);
        gl.enableVertexAttribArray(aMeta);
        gl.vertexAttribPointer(aMeta, 2, gl.FLOAT, false, 16, 8);
        uTime = gl.getUniformLocation(program, "u_time");
        uDpr = gl.getUniformLocation(program, "u_dpr");
        uMouse = gl.getUniformLocation(program, "u_mouse");
        uIntensity = gl.getUniformLocation(program, "u_intensity");
        gl.enable(gl.BLEND);
        gl.blendFunc(gl.SRC_ALPHA, gl.ONE);
      }
    }

    const { sin, cos, PI, abs, max, min } = Math;
    let W = 0;
    let H = 0;
    let dprNow = 1;
    let visible = true;
    let disposed = false;
    let frame = 0;
    let last: number | undefined;
    const mouseTarget = { x: 0, y: 0 };
    const mouseSmooth = { x: 0, y: 0 };

    const onPointerMove = (e: PointerEvent) => {
      if (window.innerWidth <= 0 || window.innerHeight <= 0) return;
      mouseTarget.x = (e.clientX / window.innerWidth) * 2 - 1;
      mouseTarget.y = -((e.clientY / window.innerHeight) * 2 - 1);
    };
    window.addEventListener("pointermove", onPointerMove, { passive: true });

    const drawAtmosphere = (time: number, fallback: boolean) => {
      fx.globalCompositeOperation = "source-over";
      const bg = fx.createLinearGradient(0, 0, W, H);
      bg.addColorStop(0, "#04060e");
      bg.addColorStop(0.5, "#070b18");
      bg.addColorStop(1, "#04060d");
      fx.fillStyle = bg;
      fx.fillRect(0, 0, W, H);

      const glows: [number, number, number, string, number][] = [
        [0.18 + sin(time * 0.25) * 0.035, 0.72, 0.46, "24,96,178", 0.2],
        [0.78 - cos(time * 0.22) * 0.035, 0.26, 0.44, "196,138,54", 0.15],
        [0.24 + cos(time * 0.2) * 0.03, 0.24, 0.4, "32,84,158", 0.15],
        [0.76 - sin(time * 0.24) * 0.03, 0.76, 0.42, "24,132,108", 0.14],
      ];
      fx.save();
      fx.globalCompositeOperation = "lighter";
      for (const [gx, gy, gr, rgb, a] of glows) {
        const rad = max(W, H) * gr;
        const g = fx.createRadialGradient(W * gx, H * gy, 0, W * gx, H * gy, rad);
        g.addColorStop(0, `rgba(${rgb},${a})`);
        g.addColorStop(1, `rgba(${rgb},0)`);
        fx.fillStyle = g;
        fx.fillRect(0, 0, W, H);
      }

      if (fallback) {
        const uSteps = 60;
        const vSteps = 18;
        for (let stream = 0; stream < 2; stream++) {
          for (let i = 0; i < uSteps; i++) {
            const u = (i / (uSteps - 1)) * 2 - 1;
            const spineY = stream === 0
              ? u * 0.38 + sin(u * 2.35 - time * 0.56) * 0.16
              : -u * 0.34 + cos(u * 2.1 + time * 0.48) * 0.17;
            const twist = stream === 0 ? u * 2.15 + time * 0.38 : -u * 1.95 + time * 0.32 + 1.35;
            for (let j = 0; j < vSteps; j++) {
              const v = (j / (vSteps - 1)) * 2 - 1;
              const yOff = v * 0.34 * cos(twist);
              const px = (0.5 + u * 0.54) * W;
              const py = (0.5 - (spineY + yOff) * 0.48) * H;
              const sheen = 1 - abs(cos(twist));
              const alpha = (0.24 + 0.48 * sheen) * (1 - abs(v) ** 2.2);
              const rad = max(1, (1.4 + 1.6 * sheen) * dprNow);
              fx.fillStyle = stream === 0
                ? (u > 0.1 ? `rgba(255,208,128,${alpha.toFixed(3)})` : `rgba(110,206,255,${alpha.toFixed(3)})`)
                : `rgba(88,218,186,${(alpha * 0.78).toFixed(3)})`;
              fx.beginPath();
              fx.arc(px, py, rad, 0, PI * 2);
              fx.fill();
            }
          }
        }
      }
      fx.restore();
    };

    const draw = (time: number) => {
      mouseSmooth.x += (mouseTarget.x - mouseSmooth.x) * 0.05;
      mouseSmooth.y += (mouseTarget.y - mouseSmooth.y) * 0.05;

      const hasWebGl = Boolean(gl && program && particleCount > 0);
      drawAtmosphere(time, !hasWebGl);

      if (gl && program && particleCount > 0) {
        gl.viewport(0, 0, W, H);
        gl.clearColor(0, 0, 0, 0);
        gl.clear(gl.COLOR_BUFFER_BIT);
        gl.useProgram(program);
        gl.uniform1f(uTime, time);
        gl.uniform1f(uDpr, dprNow);
        gl.uniform2f(uMouse, mouseSmooth.x, mouseSmooth.y);
        gl.uniform1f(uIntensity, 0.8);
        gl.drawArrays(gl.POINTS, 0, particleCount);
      }
    };

    const tick = (now: number) => {
      if (disposed || !playing || !visible || !W || !H) return;
      if (last === undefined || now - last >= 24) {
        if (last !== undefined) elapsed.current += min(0.08, (now - last) / 1000);
        last = now;
        draw(elapsed.current);
      }
      frame = requestAnimationFrame(tick);
    };

    const sync = () => {
      if (frame) cancelAnimationFrame(frame);
      frame = 0;
      last = undefined;
      if (!disposed && playing && visible && W && H) frame = requestAnimationFrame(tick);
    };

    const fit = () => {
      if (disposed) return;
      const width = fxCanvas.clientWidth;
      const height = fxCanvas.clientHeight;
      const dpr = min(typeof devicePixelRatio === "number" ? devicePixelRatio || 1 : 1, 2);
      const w = Math.round(width * dpr);
      const h = Math.round(height * dpr);
      if (W === w && H === h && dprNow === dpr) return;
      W = w;
      H = h;
      dprNow = dpr;
      if (W && H) {
        fxCanvas.width = W;
        fxCanvas.height = H;
        glCanvas.width = W;
        glCanvas.height = H;
        draw(elapsed.current);
      }
      sync();
    };

    const sizing = typeof ResizeObserver === "undefined" ? undefined : new ResizeObserver(fit);
    const visibility = typeof IntersectionObserver === "undefined" ? undefined : new IntersectionObserver((entries) => {
      const current = entries[entries.length - 1];
      if (!current || current.isIntersecting === visible) return;
      visible = current.isIntersecting;
      sync();
    });
    fit();
    sizing?.observe(fxCanvas);
    visibility?.observe(fxCanvas);
    return () => {
      disposed = true;
      if (frame) cancelAnimationFrame(frame);
      window.removeEventListener("pointermove", onPointerMove);
      sizing?.disconnect();
      visibility?.disconnect();
      if (gl) {
        if (buf) gl.deleteBuffer(buf);
        if (program) gl.deleteProgram(program);
      }
    };
  }, [playing]);

  return (
    <>
      <canvas ref={fxCanvasRef} aria-hidden="true" className="pointer-events-none absolute inset-0 -z-10 h-full w-full" />
      <canvas ref={glCanvasRef} aria-hidden="true" className="pointer-events-none absolute inset-0 -z-10 h-full w-full" />
    </>
  );
}

interface PoolSegment {
  key: string;
  label: string;
  bps: number;
  color: string;
  glow: string;
}

function AllocationDonutChart({
  segments,
  totalBps,
  centerLabel,
}: {
  segments: readonly PoolSegment[];
  totalBps: number;
  centerLabel: string;
}) {
  const size = 172;
  const strokeWidth = 15;
  const radius = (size - strokeWidth) / 2;
  const circumference = 2 * Math.PI * radius;
  const denom = Math.max(totalBps, BPS_TOTAL);
  const isExact100 = totalBps === BPS_TOTAL;

  let accumulated = 0;
  const arcs = segments
    .filter((seg) => seg.bps > 0)
    .map((seg) => {
      const ratio = seg.bps / denom;
      const length = ratio * circumference;
      const offset = -accumulated * circumference;
      accumulated += ratio;
      return { ...seg, length, offset };
    });

  return (
    <div className="relative mx-auto flex h-[172px] w-[172px] shrink-0 items-center justify-center">
      <svg
        width={size}
        height={size}
        viewBox={`0 0 ${size} ${size}`}
        className="-rotate-90 overflow-visible"
        role="img"
        aria-label={`${centerLabel} ${formatBpsPercent(totalBps)}`}
      >
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          stroke="rgba(255,255,255,0.14)"
          strokeWidth={strokeWidth}
        />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius - strokeWidth / 2 - 5}
          fill="none"
          stroke="rgba(255,255,255,0.10)"
          strokeWidth={1}
        />
        {arcs.map((arc) => (
          <circle
            key={arc.key}
            cx={size / 2}
            cy={size / 2}
            r={radius}
            fill="none"
            stroke={arc.color}
            strokeWidth={strokeWidth}
            strokeLinecap="butt"
            strokeDasharray={`${Math.max(0, arc.length - 1.5)} ${circumference}`}
            strokeDashoffset={arc.offset}
            style={{
              filter: `drop-shadow(0 0 6px ${arc.glow})`,
              transition: "stroke-dasharray 220ms ease, stroke-dashoffset 220ms ease",
            }}
          />
        ))}
      </svg>

      <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center text-center">
        <span className="text-xs font-medium text-[#c7d3eb]">{centerLabel}</span>
        <span
          className={`mt-0.5 text-2xl font-bold leading-none tracking-tight tabular-nums ${
            isExact100 ? "text-white" : "text-rose-300"
          }`}
        >
          {formatBpsPercent(totalBps)}
        </span>
      </div>
    </div>
  );
}

export default function PremiumLockVaultLaunchConfig({
  context,
  messages,
  onChange,
}: VaultLaunchConfigComponentProps) {
  const t = useCallback(
    (key: string, vars?: Record<string, string | number>) => formatMsg(messages, key, vars),
    [messages],
  );

  const [playing, setPlaying] = useState(true);

  const [floorPct, setFloorPct] = useState("55");
  const [dividendPct, setDividendPct] = useState("25");
  const [buybackPct, setBuybackPct] = useState("15");
  const [referralPct, setReferralPct] = useState("5");

  const [lockDays, setLockDays] = useState("100");
  const [premiumPct, setPremiumPct] = useState("20");
  const [minStake, setMinStake] = useState("1000");

  const [buyInterval, setBuyInterval] = useState("60");
  const [purchaseReservePct, setPurchaseReservePct] = useState("10");

  const [referralGen1Pct, setReferralGen1Pct] = useState(DEFAULT_REFERRAL_GEN1_PCT);
  const [referralGen2Pct, setReferralGen2Pct] = useState(DEFAULT_REFERRAL_GEN2_PCT);
  const [rootInviter, setRootInviter] = useState("");

  useEffect(() => {
    if (typeof window === "undefined" || !window.matchMedia) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) setPlaying(false);
  }, []);

  const tokenLabel = context.tokenSymbol || t("launchConfig.labels.tokens");

  const evaluation = useMemo(() => {
    const errors: string[] = [];
    const fieldInvalid: Record<string, boolean> = {};

    const floorBps = parsePercentToBps(floorPct);
    const dividendBps = parsePercentToBps(dividendPct);
    const buybackBps = parsePercentToBps(buybackPct);
    const referralBps = parsePercentToBps(referralPct);

    if (floorBps === null || floorBps < 0 || floorBps > BPS_TOTAL) {
      fieldInvalid.floorFundBps = true;
      errors.push(t("launchConfig.errors.floorPositive"));
    }
    if (dividendBps === null || dividendBps < 0 || dividendBps > BPS_TOTAL) {
      fieldInvalid.dividendFundBps = true;
      errors.push(t("launchConfig.errors.dividendPositive"));
    }
    if (buybackBps === null || buybackBps < 100 || buybackBps > BPS_TOTAL) {
      fieldInvalid.buybackFundBps = true;
      errors.push(t("launchConfig.errors.buybackRange"));
    }
    if (referralBps === null || referralBps < 0 || referralBps > BPS_TOTAL) {
      fieldInvalid.referralFundBps = true;
      errors.push(t("launchConfig.errors.referralRange"));
    }

    const totalBps =
      (floorBps ?? 0) + (dividendBps ?? 0) + (buybackBps ?? 0) + (referralBps ?? 0);
    const allPoolsParsed =
      floorBps !== null && dividendBps !== null && buybackBps !== null && referralBps !== null;

    if (allPoolsParsed && totalBps !== BPS_TOTAL) {
      fieldInvalid.totalBps = true;
      errors.push(
        t("launchConfig.errors.allocationSum", { current: formatBpsPercent(totalBps) }),
      );
    }

    const lockDaysInt = parseUint16Int(lockDays);
    if (lockDaysInt === null || lockDaysInt < 3 || lockDaysInt > 365) {
      fieldInvalid.lockDays = true;
      errors.push(t("launchConfig.errors.lockDays"));
    }

    const premiumExtraBps = parsePercentToBps(premiumPct);
    if (premiumExtraBps === null || premiumExtraBps < 0 || premiumExtraBps > BPS_TOTAL) {
      fieldInvalid.premiumExtraBps = true;
      errors.push(t("launchConfig.errors.premiumExtra"));
    }

    const minStakeWeiBig = parseTokenWeiBigInt(minStake);
    if (
      minStakeWeiBig === null ||
      minStakeWeiBig < MIN_STAKE_WEI ||
      minStakeWeiBig > MAX_MIN_STAKE_WEI
    ) {
      fieldInvalid.minStakePrincipal = true;
      errors.push(t("launchConfig.errors.minStake"));
    }
    const minStakeWei = minStakeWeiBig !== null ? minStakeWeiBig.toString() : null;

    const buybackEnabled = true;
    let resolvedBuyInterval = 0;
    let resolvedPurchaseReserveBps = 0;
    const parsedInterval = parseUint16Int(buyInterval);
    if (parsedInterval === null || parsedInterval < 10 || parsedInterval > 3600) {
      fieldInvalid.buyIntervalSeconds = true;
      errors.push(t("launchConfig.errors.buyInterval"));
    } else {
      resolvedBuyInterval = parsedInterval;
    }

    const parsedReserve = parsePercentToBps(purchaseReservePct);
    if (parsedReserve === null || parsedReserve < 100 || parsedReserve > BPS_TOTAL) {
      fieldInvalid.purchaseReserveBps = true;
      errors.push(t("launchConfig.errors.purchaseReserve"));
    } else {
      resolvedPurchaseReserveBps = parsedReserve;
    }

    const referralEnabled = (referralBps ?? 0) > 0;
    const parsedGen1Bps = parsePercentToBps(referralGen1Pct);
    const parsedGen2Bps = parsePercentToBps(referralGen2Pct);
    let resolvedGen1Bps = 0;
    let resolvedGen2Bps = 0;
    const referralRateSumBps = referralEnabled ? (parsedGen1Bps ?? 0) + (parsedGen2Bps ?? 0) : 0;
    let resolvedRootInviter: string = ZERO_ADDRESS;
    if (referralEnabled) {
      const gen1Bad = parsedGen1Bps === null || parsedGen1Bps < 0 || parsedGen1Bps > MAX_REFERRAL_TOTAL_BPS;
      const gen2Bad = parsedGen2Bps === null || parsedGen2Bps < 0 || parsedGen2Bps > MAX_REFERRAL_TOTAL_BPS;
      if (gen1Bad || gen2Bad) {
        if (gen1Bad) fieldInvalid.referralGen1Bps = true;
        if (gen2Bad) fieldInvalid.referralGen2Bps = true;
        errors.push(t("launchConfig.errors.referralRates"));
      } else if (parsedGen1Bps + parsedGen2Bps <= 0 || parsedGen1Bps + parsedGen2Bps > MAX_REFERRAL_TOTAL_BPS) {
        fieldInvalid.referralGen1Bps = true;
        fieldInvalid.referralGen2Bps = true;
        errors.push(t("launchConfig.errors.referralSum"));
      } else {
        resolvedGen1Bps = parsedGen1Bps;
        resolvedGen2Bps = parsedGen2Bps;
      }

      const trimmedRoot = rootInviter.trim();
      const inviterId = isValidAddress(trimmedRoot) ? BigInt(trimmedRoot) : null;
      if (inviterId === null || inviterId === 0n || inviterId === DEAD_INVITER) {
        fieldInvalid.rootInviter = true;
        errors.push(t("launchConfig.errors.rootInviter"));
      } else {
        resolvedRootInviter = trimmedRoot;
      }
    }

    const isValid =
      errors.length === 0 &&
      floorBps !== null &&
      dividendBps !== null &&
      buybackBps !== null &&
      referralBps !== null &&
      lockDaysInt !== null &&
      premiumExtraBps !== null &&
      minStakeWei !== null;

    if (!isValid) {
      return {
        isValid: false as const,
        errors,
        fieldInvalid,
        totalBps,
        buybackEnabled,
        referralEnabled,
        referralRateSumBps,
        floorBps: floorBps ?? 0,
        dividendBps: dividendBps ?? 0,
        buybackBps: buybackBps ?? 0,
        referralBps: referralBps ?? 0,
        lockDaysInt: lockDaysInt ?? 0,
        premiumExtraBps: premiumExtraBps ?? 0,
        values: null,
        summary: [] as VaultLaunchConfigSummaryItem[],
      };
    }

    const values = {
      floorFundBps: String(floorBps),
      dividendFundBps: String(dividendBps),
      buybackFundBps: String(buybackBps),
      referralFundBps: String(referralBps),
      lockDays: String(lockDaysInt),
      premiumExtraBps: String(premiumExtraBps),
      buyIntervalSeconds: String(resolvedBuyInterval),
      purchaseReserveBps: String(resolvedPurchaseReserveBps),
      referralGen1Bps: String(resolvedGen1Bps),
      referralGen2Bps: String(resolvedGen2Bps),
      minStakePrincipal: minStakeWei,
      rootInviter: resolvedRootInviter,
    };

    const summary: VaultLaunchConfigSummaryItem[] = [
      {
        label: t("launchConfig.summary.allocation"),
        value: `${formatBpsPercent(floorBps)} / ${formatBpsPercent(dividendBps)} / ${formatBpsPercent(buybackBps)} / ${formatBpsPercent(referralBps)}`,
      },
      {
        label: t("launchConfig.summary.lockAndPremium"),
        value: t("launchConfig.summary.lockAndPremiumVal", {
          days: lockDaysInt,
          pct: formatBpsPercent(BPS_TOTAL + premiumExtraBps),
        }),
      },
      {
        label: t("launchConfig.summary.minStake"),
        value: `${minStake.trim()} ${tokenLabel}`,
      },
      {
        label: t("launchConfig.summary.buyback"),
        value: buybackEnabled
          ? t("launchConfig.summary.buybackOn", {
              sec: resolvedBuyInterval,
              pct: formatBpsPercent(resolvedPurchaseReserveBps),
            })
          : t("launchConfig.summary.disabled"),
      },
      {
        label: t("launchConfig.summary.referral"),
        value: referralEnabled
          ? t("launchConfig.summary.referralOn", {
              g1: formatBpsPercent(resolvedGen1Bps),
              g2: formatBpsPercent(resolvedGen2Bps),
            })
          : t("launchConfig.summary.disabled"),
      },
    ];

    if (referralEnabled && resolvedRootInviter !== ZERO_ADDRESS) {
      summary.push({
        label: t("launchConfig.summary.rootInviter"),
        value: `${resolvedRootInviter.slice(0, 6)}...${resolvedRootInviter.slice(-4)}`,
      });
    }

    return {
      isValid: true as const,
      errors: [] as string[],
      fieldInvalid,
      totalBps,
      buybackEnabled,
      referralEnabled,
      referralRateSumBps,
      floorBps,
      dividendBps,
      buybackBps,
      referralBps,
      lockDaysInt,
      premiumExtraBps,
      values,
      summary,
    };
  }, [
    buyInterval,
    buybackPct,
    dividendPct,
    floorPct,
    lockDays,
    minStake,
    premiumPct,
    purchaseReservePct,
    referralGen1Pct,
    referralGen2Pct,
    referralPct,
    rootInviter,
    t,
    tokenLabel,
  ]);

  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;

  useEffect(() => {
    if (!evaluation.isValid) {
      onChangeRef.current({
        status: "invalid",
        errors: evaluation.errors,
      });
      return;
    }
    onChangeRef.current({
      status: "valid",
      values: evaluation.values,
      summary: evaluation.summary,
    });
  }, [evaluation]);

  const formatBpsToInput = (bps: number): string => {
    const pct = bps / 100;
    return Number.isInteger(pct) ? String(pct) : pct.toFixed(2).replace(/0+$/, "");
  };

  const handleToggleReferral = () => {
    if (evaluation.referralEnabled) {
      const nextFloor = Math.min(BPS_TOTAL, evaluation.floorBps + evaluation.referralBps);
      setFloorPct(formatBpsToInput(nextFloor));
      setReferralPct("0");
      setReferralGen1Pct("0");
      setReferralGen2Pct("0");
      setRootInviter("");
    } else {
      const free = Math.max(0, BPS_TOTAL - evaluation.totalBps);
      let need = Math.max(0, 500 - free);
      const takeFloor = Math.min(evaluation.floorBps, need);
      need -= takeFloor;
      const takeDividend = Math.min(evaluation.dividendBps, need);
      need -= takeDividend;
      // AnchorConfig enforces buybackFundBps >= 100 (1% minimum).
      const buybackSpare = Math.max(0, evaluation.buybackBps - 100);
      const takeBuyback = Math.min(buybackSpare, need);
      need -= takeBuyback;
      const allocated = Math.min(500, free) + takeFloor + takeDividend + takeBuyback;
      setFloorPct(formatBpsToInput(evaluation.floorBps - takeFloor));
      setDividendPct(formatBpsToInput(evaluation.dividendBps - takeDividend));
      setBuybackPct(formatBpsToInput(evaluation.buybackBps - takeBuyback));
      setReferralPct(formatBpsToInput(allocated > 0 ? allocated : 500));
      if ((parsePercentToBps(referralGen1Pct) ?? 0) === 0 && (parsePercentToBps(referralGen2Pct) ?? 0) === 0) {
        setReferralGen1Pct(DEFAULT_REFERRAL_GEN1_PCT);
        setReferralGen2Pct(DEFAULT_REFERRAL_GEN2_PCT);
      }
    }
  };

  const clampPoolInput = (raw: string, otherBps: number, setter: (v: string) => void) => {
    const trimmed = raw.trim();
    if (trimmed === "" || /^\d+\.$/.test(trimmed)) {
      setter(raw);
      return;
    }
    const parsed = parsePercentToBps(trimmed);
    if (parsed === null) {
      setter(raw);
      return;
    }
    const maxBps = Math.max(0, BPS_TOTAL - otherBps);
    setter(parsed > maxBps ? formatBpsToInput(maxBps) : raw);
  };

  const clampPoolSlider = (rawPct: string, otherBps: number, setter: (v: string) => void) => {
    const parsed = parsePercentToBps(rawPct) ?? 0;
    const maxBps = Math.max(0, BPS_TOTAL - otherBps);
    setter(formatBpsToInput(Math.min(parsed, maxBps)));
  };

  const clampReferralRateInput = (raw: string, setter: (v: string) => void) => {
    const trimmed = raw.trim();
    if (trimmed === "" || /^\d+\.$/.test(trimmed)) {
      setter(raw);
      return;
    }
    const parsed = parsePercentToBps(trimmed);
    if (parsed === null) {
      setter(raw);
      return;
    }
    setter(parsed > MAX_REFERRAL_TOTAL_BPS ? formatBpsToInput(MAX_REFERRAL_TOTAL_BPS) : raw);
  };

  const dailyReleaseText =
    evaluation.lockDaysInt >= 3
      ? `${(100 / evaluation.lockDaysInt).toFixed(2)}%`
      : "--";
  const totalPremiumText = formatBpsPercent(BPS_TOTAL + evaluation.premiumExtraBps);

  // Semantic colors aligned 1:1 with Component.tsx vaultInk
  const poolRows = [
    {
      key: "floorFundBps",
      label: t("launchConfig.fields.floorFundBps.label"),
      value: floorPct,
      otherBps: evaluation.dividendBps + evaluation.buybackBps + evaluation.referralBps,
      onInputChange: (v: string) =>
        clampPoolInput(v, evaluation.dividendBps + evaluation.buybackBps + evaluation.referralBps, setFloorPct),
      onSliderChange: (v: string) =>
        clampPoolSlider(v, evaluation.dividendBps + evaluation.buybackBps + evaluation.referralBps, setFloorPct),
      bps: evaluation.floorBps,
      invalid: Boolean(evaluation.fieldInvalid.floorFundBps || evaluation.fieldInvalid.totalBps),
      color: "#ffd18b",
      glow: "rgba(255, 209, 139, 0.45)",
      accentText: vaultInk.floor,
      placeholder: "65",
    },
    {
      key: "dividendFundBps",
      label: t("launchConfig.fields.dividendFundBps.label"),
      value: dividendPct,
      otherBps: evaluation.floorBps + evaluation.buybackBps + evaluation.referralBps,
      onInputChange: (v: string) =>
        clampPoolInput(v, evaluation.floorBps + evaluation.buybackBps + evaluation.referralBps, setDividendPct),
      onSliderChange: (v: string) =>
        clampPoolSlider(v, evaluation.floorBps + evaluation.buybackBps + evaluation.referralBps, setDividendPct),
      bps: evaluation.dividendBps,
      invalid: Boolean(evaluation.fieldInvalid.dividendFundBps || evaluation.fieldInvalid.totalBps),
      color: "#70e7ba",
      glow: "rgba(112, 231, 186, 0.42)",
      accentText: vaultInk.dividend,
      placeholder: "30",
    },
    {
      key: "buybackFundBps",
      label: t("launchConfig.fields.buybackFundBps.label"),
      value: buybackPct,
      otherBps: evaluation.floorBps + evaluation.dividendBps + evaluation.referralBps,
      onInputChange: (v: string) =>
        clampPoolInput(v, evaluation.floorBps + evaluation.dividendBps + evaluation.referralBps, setBuybackPct),
      onSliderChange: (v: string) => {
        const parsed = Math.max(100, parsePercentToBps(v) ?? 100);
        const maxBps = Math.max(100, BPS_TOTAL - (evaluation.floorBps + evaluation.dividendBps + evaluation.referralBps));
        setBuybackPct(formatBpsToInput(Math.min(parsed, maxBps)));
      },
      minSlider: 1,
      bps: evaluation.buybackBps,
      invalid: Boolean(evaluation.fieldInvalid.buybackFundBps || evaluation.fieldInvalid.totalBps),
      color: "#b6c7ff",
      glow: "rgba(182, 199, 255, 0.45)",
      accentText: vaultInk.buyback,
      placeholder: "15",
    },
    {
      key: "referralFundBps",
      label: t("launchConfig.fields.referralFundBps.label"),
      value: referralPct,
      otherBps: evaluation.floorBps + evaluation.dividendBps + evaluation.buybackBps,
      onInputChange: (v: string) =>
        clampPoolInput(v, evaluation.floorBps + evaluation.dividendBps + evaluation.buybackBps, (next) => {
          setReferralPct(next);
          if ((parsePercentToBps(next) ?? 0) > 0 && (parsePercentToBps(referralGen1Pct) ?? 0) === 0 && (parsePercentToBps(referralGen2Pct) ?? 0) === 0) {
            setReferralGen1Pct(DEFAULT_REFERRAL_GEN1_PCT);
            setReferralGen2Pct(DEFAULT_REFERRAL_GEN2_PCT);
          }
        }),
      onSliderChange: (v: string) =>
        clampPoolSlider(v, evaluation.floorBps + evaluation.dividendBps + evaluation.buybackBps, (next) => {
          setReferralPct(next);
          const nextBps = parsePercentToBps(next) ?? 0;
          if (nextBps === 0) {
            setRootInviter("");
            setReferralGen1Pct("0");
            setReferralGen2Pct("0");
          } else if ((parsePercentToBps(referralGen1Pct) ?? 0) === 0 && (parsePercentToBps(referralGen2Pct) ?? 0) === 0) {
            setReferralGen1Pct(DEFAULT_REFERRAL_GEN1_PCT);
            setReferralGen2Pct(DEFAULT_REFERRAL_GEN2_PCT);
          }
        }),
      bps: evaluation.referralBps,
      invalid: Boolean(evaluation.fieldInvalid.referralFundBps || evaluation.fieldInvalid.totalBps),
      color: "#e3c9ff",
      glow: "rgba(227, 201, 255, 0.45)",
      accentText: vaultInk.referral,
      placeholder: "5",
    },
  ] as const;

  const donutSegments: PoolSegment[] = poolRows.map((row) => ({
    key: row.key,
    label: row.label,
    bps: row.bps,
    color: row.color,
    glow: row.glow,
  }));

  const referralCapOk =
    !evaluation.referralEnabled ||
    (evaluation.referralRateSumBps > 0 &&
      !evaluation.fieldInvalid.referralGen1Bps &&
      !evaluation.fieldInvalid.referralGen2Bps);

  return (
    <div
      className="relative isolate w-full overflow-hidden rounded-2xl border border-white/[0.2] bg-[#06050c] p-3.5 text-[#f4f6ff] shadow-[0_20px_56px_rgba(2,3,12,0.65)] sm:p-5"
      data-flap-launch-config="true"
    >
      <SilverLaunchCanvas playing={playing} />

      <div className="relative z-10 space-y-4">
        {/* Hero Header aligned with Silver String Vault */}
        <section className={glassSection}>
          <div className="p-4 sm:p-5">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="flex min-w-0 items-start gap-3">
                <span className="mt-0.5 inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-white/[0.24] bg-white/[0.08] p-1.5 shadow-[inset_0_1px_1px_#ffffff36]">
                  <SilverMark />
                </span>
                <div className="min-w-0 space-y-1">
                  <h2 className="text-base font-semibold tracking-tight text-white sm:text-lg">
                    {t("launchConfig.title")}
                  </h2>
                  <p className="max-w-2xl text-xs leading-5 text-[#cdd7ee] sm:text-sm">
                    {t("launchConfig.description")}
                  </p>
                </div>
              </div>
              <div className="flex shrink-0 items-center gap-2">
                <StatusBadge tone={evaluation.isValid ? "success" : "warning"}>
                  {t(evaluation.isValid ? "launchConfig.states.ready" : "launchConfig.states.invalid")}
                </StatusBadge>
                <button
                  type="button"
                  onClick={() => setPlaying((p) => !p)}
                  aria-label={playing ? "Pause backdrop motion" : "Play backdrop motion"}
                  className="inline-flex h-8 w-8 items-center justify-center rounded-full border border-white/[0.22] bg-white/[0.08] text-[#e6ecff] transition hover:border-white/50 hover:bg-white/[0.16] hover:text-white"
                >
                  {playing ? <Pause className="h-3.5 w-3.5" aria-hidden="true" /> : <Play className="h-3.5 w-3.5" aria-hidden="true" />}
                </button>
              </div>
            </div>
          </div>
        </section>

        {/* Section 1: 4-Pool Revenue Split (Live Silver Donut + Tactile Draggable Rail Sliders) */}
        <section className={glassSection}>
          <div className="space-y-4 p-4 sm:p-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="min-w-0 space-y-0.5">
                <div className="flex items-center gap-2">
                  <Layers className={`h-4 w-4 shrink-0 ${vaultInk.floor}`} aria-hidden="true" />
                  <h3 className="text-[15px] font-semibold tracking-wide text-white sm:text-base">
                    {t("launchConfig.sections.allocation.title")}
                  </h3>
                </div>
                <p className="text-xs text-[#c7d3eb]">
                  {t("launchConfig.sections.allocation.hint")}
                </p>
              </div>
              <span
                className={`inline-flex shrink-0 items-center rounded-full border px-3 py-1 text-xs font-semibold tabular-nums ${
                  evaluation.totalBps === BPS_TOTAL
                    ? "border-[#70e7ba]/50 bg-[#70e7ba]/16 text-[#8cf2cb]"
                    : "border-rose-400/60 bg-rose-500/20 text-rose-200"
                }`}
              >
                {t("launchConfig.sections.allocation.totalLabel", {
                  total: formatBpsPercent(evaluation.totalBps),
                })}
              </span>
            </div>

            <div className="grid grid-cols-1 gap-4 md:grid-cols-[204px_minmax(0,1fr)] md:items-center">
              {/* Left: Live Donut / Pie Chart */}
              <div className={`${subPanel} flex flex-col items-center justify-center px-4 py-5`}>
                <AllocationDonutChart
                  segments={donutSegments}
                  totalBps={evaluation.totalBps}
                  centerLabel={t("launchConfig.sections.allocation.chartCenter")}
                />
              </div>

              {/* Right: 4 Pool Progress Bars with Visible Draggable Knobs + Numeric Inputs */}
              <div className="space-y-2.5">
                {poolRows.map((pool) => {
                  const sliderPct = Math.min(100, Math.max(0, Math.round(pool.bps / 100)));
                  const barPct = Math.min(100, Math.max(0, pool.bps / 100));
                  return (
                    <div key={pool.key} className={`${subPanel} px-3.5 py-3`}>
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex min-w-0 items-center gap-2.5">
                          <span
                            className="h-3 w-3 shrink-0 rounded-full border border-white/60"
                            style={{
                              backgroundColor: pool.color,
                              boxShadow: `0 0 10px ${pool.glow}`,
                            }}
                            aria-hidden="true"
                          />
                          <span className="truncate text-[13px] font-semibold text-white">
                            {pool.label}
                          </span>
                        </div>

                        <div
                          className={`w-24 shrink-0 ${
                            pool.invalid ? fieldShellInvalid : fieldShell
                          } !py-1.5`}
                        >
                          <input
                            name={pool.key}
                            data-launch-config-unit="human"
                            inputMode="decimal"
                            value={pool.value}
                            onChange={(e) => pool.onInputChange(e.target.value)}
                            onBlur={(e) => {
                              // Wait for the complete percentage, including fractional values like 0.5.
                              if (pool.key === "referralFundBps" && parsePercentToBps(e.target.value) === 0) {
                                setRootInviter("");
                                setReferralGen1Pct("0");
                                setReferralGen2Pct("0");
                              }
                            }}
                            placeholder={pool.placeholder}
                            aria-label={pool.label}
                            aria-invalid={pool.invalid}
                            className={`${rawInput} text-right`}
                          />
                          <span className={`shrink-0 text-xs font-semibold ${pool.accentText}`}>
                            %
                          </span>
                        </div>
                      </div>

                      {/* Interactive Slider Rail with High-Visibility Draggable Thumb Knob */}
                      <div className="group/slider relative mt-3 flex h-6 items-center px-2">
                        <div className={railTrack}>
                          {/* Subtle 25/50/75% guide ticks */}
                          <span aria-hidden="true" className="pointer-events-none absolute inset-y-0 left-1/4 w-px bg-white/15" />
                          <span aria-hidden="true" className="pointer-events-none absolute inset-y-0 left-1/2 w-px bg-white/15" />
                          <span aria-hidden="true" className="pointer-events-none absolute inset-y-0 left-3/4 w-px bg-white/15" />
                          <div
                            className="h-full rounded-full transition-[width] duration-100"
                            style={{
                              width: `${barPct}%`,
                              backgroundColor: pool.color,
                              backgroundImage:
                                "linear-gradient(93deg, rgba(11,16,44,0.22), transparent 68%, rgba(255,255,255,0.42))",
                              boxShadow: barPct > 0 ? `0 0 12px ${pool.glow}` : "none",
                            }}
                          />
                        </div>

                        {/* Visible Draggable Thumb Handle */}
                        <span
                          aria-hidden="true"
                          className="pointer-events-none absolute top-1/2 flex h-[18px] w-[18px] -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full border-2 border-white bg-[#0b0e1f] transition-transform duration-100 group-hover/slider:scale-115 group-focus-within/slider:scale-120"
                          style={{
                            left: `calc(8px + (100% - 16px) * ${barPct / 100})`,
                            boxShadow: `0 0 0 3px rgba(255,255,255,0.14), 0 0 12px ${pool.glow}`,
                          }}
                        >
                          <span
                            className="h-2 w-2 rounded-full"
                            style={{ backgroundColor: pool.color }}
                          />
                        </span>

                        <input
                          type="range"
                          min={"minSlider" in pool ? pool.minSlider : 0}
                          max={100}
                          step={1}
                          value={sliderPct}
                          aria-label={`${pool.label} slider`}
                          onChange={(e) => pool.onSliderChange(e.target.value)}
                          className="absolute inset-0 h-full w-full cursor-grab opacity-0 active:cursor-grabbing"
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        </section>

        {/* Section 2: Core Lock-up, Premium & Minimum Stake/Invite Threshold (>= 1,000) */}
        <section className={glassSection}>
          <div className="space-y-4 p-4 sm:p-5">
            <div className="flex items-center gap-2">
              <Lock className={`h-4 w-4 ${vaultInk.stake}`} aria-hidden="true" />
              <h3 className="text-[15px] font-semibold tracking-wide text-white sm:text-base">
                {t("launchConfig.sections.core.title")}
              </h3>
            </div>

            <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
              {/* lockDays */}
              <div className="space-y-1.5">
                <label className="block space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[13px] font-medium text-[#f3f6ff]">
                      {t("launchConfig.fields.lockDays.label")}
                    </span>
                    <span className={`shrink-0 whitespace-nowrap text-xs font-semibold tabular-nums ${vaultInk.stake}`}>
                      {t("launchConfig.fields.lockDays.dailyRate", { rate: dailyReleaseText })}
                    </span>
                  </div>
                  <div className={evaluation.fieldInvalid.lockDays ? fieldShellInvalid : fieldShell}>
                    <input
                      name="lockDays"
                      inputMode="numeric"
                      value={lockDays}
                      onChange={(e) => setLockDays(e.target.value)}
                      placeholder="100"
                      aria-invalid={Boolean(evaluation.fieldInvalid.lockDays)}
                      className={rawInput}
                    />
                    <span className={`shrink-0 text-xs font-semibold ${vaultInk.unit}`}>
                      {t("launchConfig.units.days")}
                    </span>
                  </div>
                </label>
                <p className="text-xs leading-5 text-[#c7d3eb]">
                  {t("launchConfig.fields.lockDays.hint")}
                </p>
              </div>

              {/* premiumExtraBps */}
              <div className="space-y-1.5">
                <label className="block space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[13px] font-medium text-[#f3f6ff]">
                      {t("launchConfig.fields.premiumExtraBps.label")}
                    </span>
                    <span className={`shrink-0 whitespace-nowrap text-xs font-semibold tabular-nums ${vaultInk.floor}`}>
                      {t("launchConfig.fields.premiumExtraBps.effective", { pct: totalPremiumText })}
                    </span>
                  </div>
                  <div
                    className={
                      evaluation.fieldInvalid.premiumExtraBps ? fieldShellInvalid : fieldShell
                    }
                  >
                    <input
                      name="premiumExtraBps"
                      data-launch-config-unit="human"
                      inputMode="decimal"
                      value={premiumPct}
                      onChange={(e) => setPremiumPct(e.target.value)}
                      placeholder="20"
                      aria-invalid={Boolean(evaluation.fieldInvalid.premiumExtraBps)}
                      className={rawInput}
                    />
                    <span className={`shrink-0 text-xs font-semibold ${vaultInk.floor}`}>%</span>
                  </div>
                </label>
                <p className="text-xs leading-5 text-[#c7d3eb]">
                  {t("launchConfig.fields.premiumExtraBps.hint")}
                </p>
              </div>

              {/* minStakePrincipal (>= 1,000) */}
              <div className="space-y-1.5">
                <label className="block space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[13px] font-medium text-[#f3f6ff]">
                      {t("launchConfig.fields.minStakePrincipal.label")}
                    </span>
                    <span className={`shrink-0 whitespace-nowrap text-xs font-medium tabular-nums ${vaultInk.unit}`}>
                      1,000 – 30M {tokenLabel}
                    </span>
                  </div>
                  <div
                    className={
                      evaluation.fieldInvalid.minStakePrincipal ? fieldShellInvalid : fieldShell
                    }
                  >
                    <input
                      name="minStakePrincipal"
                      data-launch-config-unit="human"
                      inputMode="decimal"
                      value={minStake}
                      onChange={(e) => setMinStake(e.target.value)}
                      placeholder="1000"
                      aria-invalid={Boolean(evaluation.fieldInvalid.minStakePrincipal)}
                      className={rawInput}
                    />
                    <span className={`shrink-0 text-xs font-semibold ${vaultInk.unit}`}>
                      {tokenLabel}
                    </span>
                  </div>
                </label>
                <p className="text-xs leading-5 text-[#c7d3eb]">
                  {t("launchConfig.fields.minStakePrincipal.hint")}
                </p>
              </div>
            </div>
          </div>
        </section>

        {/* Section 3 & 4: Optional Modules Side-by-Side */}
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          {/* Timed Buyback & Burn Module */}
          <section className={glassSection}>
            <div className="space-y-4 p-4 sm:p-5">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Flame className={`h-4 w-4 ${vaultInk.buyback}`} aria-hidden="true" />
                  <h3 className="text-[15px] font-semibold tracking-wide text-white sm:text-base">
                    {t("launchConfig.sections.buyback.title")}
                  </h3>
                </div>
                <span className="inline-flex h-7 shrink-0 whitespace-nowrap items-center rounded-full border border-[#b6c7ff]/45 bg-[#b6c7ff]/14 px-3 text-xs font-semibold text-[#dbe5ff]">
                  {t("launchConfig.states.moduleRequired")}
                </span>
              </div>

              <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
                <label className="block space-y-1.5">
                  <span className="text-[13px] font-medium text-[#f3f6ff]">
                    {t("launchConfig.fields.buyIntervalSeconds.label")}
                  </span>
                  <div
                    className={
                      evaluation.fieldInvalid.buyIntervalSeconds ? fieldShellInvalid : fieldShell
                    }
                  >
                    <input
                      name="buyIntervalSeconds"
                      inputMode="numeric"
                      disabled={!evaluation.buybackEnabled}
                      value={buyInterval}
                      onChange={(e) => setBuyInterval(e.target.value)}
                      placeholder="60"
                      aria-invalid={Boolean(evaluation.fieldInvalid.buyIntervalSeconds)}
                      className={`${rawInput} disabled:cursor-not-allowed`}
                    />
                    <span className={`shrink-0 text-xs font-semibold ${vaultInk.unit}`}>
                      {t("launchConfig.units.seconds")}
                    </span>
                  </div>
                  <span className="block text-xs leading-5 text-[#c7d3eb]">
                    {t("launchConfig.fields.buyIntervalSeconds.hint")}
                  </span>
                </label>

                <label className="block space-y-1.5">
                  <span className="text-[13px] font-medium text-[#f3f6ff]">
                    {t("launchConfig.fields.purchaseReserveBps.label")}
                  </span>
                  <div
                    className={
                      evaluation.fieldInvalid.purchaseReserveBps ? fieldShellInvalid : fieldShell
                    }
                  >
                    <input
                      name="purchaseReserveBps"
                      data-launch-config-unit="human"
                      inputMode="decimal"
                      disabled={!evaluation.buybackEnabled}
                      value={purchaseReservePct}
                      onChange={(e) => setPurchaseReservePct(e.target.value)}
                      placeholder="10"
                      aria-invalid={Boolean(evaluation.fieldInvalid.purchaseReserveBps)}
                      className={`${rawInput} disabled:cursor-not-allowed`}
                    />
                    <span className={`shrink-0 text-xs font-semibold ${vaultInk.buyback}`}>%</span>
                  </div>
                  <span className="block text-xs leading-5 text-[#c7d3eb]">
                    {t("launchConfig.fields.purchaseReserveBps.hint")}
                  </span>
                </label>
              </div>
            </div>
          </section>

          {/* Two-Tier Referral Module (Editable Gen-1 & Gen-2 rates, each independently 0% - 50%) */}
          <section className={glassSection}>
            <div className="space-y-4 p-4 sm:p-5">
              <div className="flex flex-nowrap items-center justify-between gap-2">
                <div className="flex min-w-0 items-center gap-2">
                  <Users className={`h-4 w-4 shrink-0 ${vaultInk.referral}`} aria-hidden="true" />
                  <h3 className="truncate text-[15px] font-semibold tracking-wide text-white sm:text-base">
                    {t("launchConfig.sections.referral.title")}
                  </h3>
                </div>
                <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
                  {evaluation.referralEnabled ? (
                    <span
                      className={`inline-flex shrink-0 whitespace-nowrap items-center rounded-full border px-2 py-0.5 text-[11px] font-semibold tabular-nums sm:px-2.5 sm:text-xs ${
                        referralCapOk
                          ? "border-[#e3c9ff]/40 bg-[#e3c9ff]/14 text-[#e9d5ff]"
                          : "border-rose-400/60 bg-rose-500/20 text-rose-200"
                      }`}
                    >
                      {t("launchConfig.sections.referral.capLabel", {
                        sum: formatBpsPercent(evaluation.referralRateSumBps),
                      })}
                    </span>
                  ) : null}
                  <button
                    type="button"
                    onClick={handleToggleReferral}
                    className={`${evaluation.referralEnabled ? toggleOnBtn : toggleOffBtn} shrink-0 whitespace-nowrap`}
                  >
                    {t(evaluation.referralEnabled ? "launchConfig.states.moduleOn" : "launchConfig.states.moduleOff")}
                  </button>
                </div>
              </div>

              {!evaluation.referralEnabled ? (
                <p className="rounded-xl border border-white/[0.14] bg-[#060814]/88 px-3.5 py-2.5 text-xs leading-5 text-[#d4ddf2]">
                  {t("launchConfig.sections.referral.disabledHint")}
                </p>
              ) : null}

              <div
                className={`grid grid-cols-1 gap-3.5 sm:grid-cols-2 ${
                  evaluation.referralEnabled ? "" : "opacity-80"
                }`}
              >
                <label className="block space-y-1.5">
                  <span className="text-[13px] font-medium text-[#f3f6ff]">
                    {t("launchConfig.fields.referralGen1Bps.label")}
                  </span>
                  <div
                    className={
                      evaluation.fieldInvalid.referralGen1Bps ? fieldShellInvalid : fieldShell
                    }
                  >
                    <input
                      name="referralGen1Bps"
                      data-launch-config-unit="human"
                      inputMode="decimal"
                      disabled={!evaluation.referralEnabled}
                      value={referralGen1Pct}
                      onChange={(e) => clampReferralRateInput(e.target.value, setReferralGen1Pct)}
                      placeholder={DEFAULT_REFERRAL_GEN1_PCT}
                      aria-invalid={Boolean(evaluation.fieldInvalid.referralGen1Bps)}
                      className={`${rawInput} disabled:cursor-not-allowed`}
                    />
                    <span className={`shrink-0 text-xs font-semibold ${vaultInk.referral}`}>%</span>
                  </div>
                  <span className="block text-xs leading-5 text-[#c7d3eb]">
                    {t("launchConfig.fields.referralGen1Bps.hint")}
                  </span>
                </label>

                <label className="block space-y-1.5">
                  <span className="text-[13px] font-medium text-[#f3f6ff]">
                    {t("launchConfig.fields.referralGen2Bps.label")}
                  </span>
                  <div
                    className={
                      evaluation.fieldInvalid.referralGen2Bps ? fieldShellInvalid : fieldShell
                    }
                  >
                    <input
                      name="referralGen2Bps"
                      data-launch-config-unit="human"
                      inputMode="decimal"
                      disabled={!evaluation.referralEnabled}
                      value={referralGen2Pct}
                      onChange={(e) => clampReferralRateInput(e.target.value, setReferralGen2Pct)}
                      placeholder={DEFAULT_REFERRAL_GEN2_PCT}
                      aria-invalid={Boolean(evaluation.fieldInvalid.referralGen2Bps)}
                      className={`${rawInput} disabled:cursor-not-allowed`}
                    />
                    <span className={`shrink-0 text-xs font-semibold ${vaultInk.referral}`}>%</span>
                  </div>
                  <span className="block text-xs leading-5 text-[#c7d3eb]">
                    {t("launchConfig.fields.referralGen2Bps.hint")}
                  </span>
                </label>
              </div>

              <div className={evaluation.referralEnabled ? "" : "opacity-80"}>
                <label className="block space-y-1.5">
                  <span className="text-[13px] font-medium text-[#f3f6ff]">
                    {t("launchConfig.fields.rootInviter.label")}
                  </span>
                  <div
                    className={
                      evaluation.fieldInvalid.rootInviter ? fieldShellInvalid : fieldShell
                    }
                  >
                    <input
                      name="rootInviter"
                      required={evaluation.referralEnabled}
                      disabled={!evaluation.referralEnabled}
                      value={rootInviter}
                      onChange={(e) => setRootInviter(e.target.value)}
                      placeholder={t("launchConfig.fields.rootInviter.placeholder")}
                      aria-invalid={Boolean(evaluation.fieldInvalid.rootInviter)}
                      className={`${rawInput} font-mono text-[13px] disabled:cursor-not-allowed`}
                    />
                  </div>
                  <span className="block text-xs leading-5 text-[#c7d3eb]">
                    {t("launchConfig.fields.rootInviter.hint")}
                  </span>
                </label>
              </div>
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}
