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
attribute vec2 a_pos;
varying vec2 v_uv;
void main() {
  v_uv = a_pos * 0.5 + 0.5;
  gl_Position = vec4(a_pos, 0.0, 1.0);
}
`;

const LAUNCH_FRAG_SHADER = `
precision highp float;
varying vec2 v_uv;
uniform vec2 u_res;
uniform float u_time;
uniform float u_intensity;

float hash(vec2 p) {
  return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
}

float noise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(hash(i + vec2(0.0, 0.0)), hash(i + vec2(1.0, 0.0)), u.x),
    mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x),
    u.y
  );
}

mat2 rot(float a) {
  float c = cos(a);
  float s = sin(a);
  return mat2(c, -s, s, c);
}

float fbm(vec2 p) {
  float v = 0.0;
  float a = 0.52;
  mat2 m = mat2(0.82, 0.57, -0.57, 0.82);
  for (int i = 0; i < 4; i++) {
    v += a * noise(p);
    p = m * p * 2.04 + vec2(1.7, 9.2);
    a *= 0.5;
  }
  return v;
}

vec3 aces(vec3 x) {
  return clamp((x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14), 0.0, 1.0);
}

void main() {
  vec2 uv = v_uv;
  vec2 p = (gl_FragCoord.xy - 0.5 * u_res) / min(u_res.x, u_res.y);
  float t = u_time;

  vec3 col = mix(vec3(0.014, 0.020, 0.055), vec3(0.028, 0.036, 0.095), smoothstep(0.0, 1.0, uv.y));
  col += vec3(0.03, 0.018, 0.065) * smoothstep(1.2, 0.0, length(p - vec2(-0.55, 0.35)));
  col += vec3(0.05, 0.032, 0.010) * smoothstep(1.1, 0.0, length(p - vec2(0.55, -0.35)));

  vec2 q = p * vec2(0.95, 1.15);
  float n1 = fbm(q * 1.45 + vec2(t * 0.14, -t * 0.09));
  float n2 = fbm(q * 1.9 + vec2(n1 * 2.1 - t * 0.11, n1 * 1.6 + t * 0.08));
  float n3 = fbm(q * 2.6 + vec2(n2 * 1.8 + t * 0.07, -n1 * 1.9));

  vec3 nebulaCol = mix(vec3(0.04, 0.18, 0.48), vec3(0.32, 0.18, 0.68), smoothstep(0.25, 0.78, n2));
  nebulaCol = mix(nebulaCol, vec3(0.85, 0.52, 0.16), smoothstep(0.58, 0.92, n3) * 0.65);
  col += nebulaCol * pow(smoothstep(0.22, 0.88, n2), 1.55) * 0.5;

  vec3 ribbonAcc = vec3(0.0);
  for (int i = 0; i < 6; i++) {
    float fi = float(i);
    float phase = fi * 1.18;
    float yShift = (fi - 2.5) * 0.17;
    float slope = mix(-0.34, 0.28, fi / 5.0);
    float x = p.x;
    float wave =
      sin(x * (2.2 + fi * 0.35) + t * (0.58 + fi * 0.08) + phase + n1 * 2.2) * 0.16 +
      cos(x * (3.7 - fi * 0.22) - t * (0.44 + fi * 0.06) + n2 * 1.9) * 0.08 +
      sin(x * 1.15 - t * 0.28 + phase) * 0.11;
    float d = abs(p.y - (yShift + x * slope + wave));

    float core = exp(-d * 34.0) * (0.65 + 0.35 * sin(x * 4.5 - t * 1.6 + phase));
    float halo = exp(-d * 6.8) * 0.42;

    vec3 tint =
      i < 2 ? mix(vec3(0.18, 0.72, 1.0), vec3(0.56, 0.42, 1.0), 0.5 + 0.5 * sin(x * 1.6 + t * 0.5 + fi)) :
      i < 4 ? mix(vec3(0.28, 0.92, 0.78), vec3(0.42, 0.78, 1.0), 0.5 + 0.5 * cos(x * 1.9 - t * 0.6 + fi)) :
              mix(vec3(1.0, 0.74, 0.30), vec3(0.96, 0.56, 0.92), 0.5 + 0.5 * sin(x * 1.4 + t * 0.4 + fi));

    float pulse = 0.72 + 0.28 * sin(t * 1.15 + fi * 1.7 + x * 2.1);
    ribbonAcc += tint * (halo * 0.58 + core * 1.35) * pulse;
    ribbonAcc += vec3(0.95, 0.98, 1.0) * pow(core, 2.2) * 0.42;
  }
  col += ribbonAcc * 0.5;

  vec2 rc1 = rot(0.32) * (p - vec2(0.46, 0.14));
  rc1.y *= 2.15;
  float rDist1 = abs(length(rc1) - 0.46);
  float ang1 = atan(rc1.y, rc1.x);
  float arcSpin1 = pow(0.5 + 0.5 * sin(ang1 * 2.0 - t * 1.25), 2.5);
  float arcFlare1 = pow(0.5 + 0.5 * cos(ang1 - t * 0.85), 8.0);
  float ringGlow1 = exp(-rDist1 * 26.0) * (0.42 + 0.85 * arcSpin1 + 0.9 * arcFlare1) + exp(-rDist1 * 6.5) * (0.22 + 0.28 * arcSpin1);
  vec3 ringCol1 = mix(vec3(0.26, 0.80, 1.0), vec3(1.0, 0.80, 0.40), 0.5 + 0.5 * sin(ang1 + t * 0.5));
  col += ringCol1 * ringGlow1 * 0.54;

  vec2 rc2 = rot(-0.28) * (p - vec2(-0.48, -0.18));
  rc2.y *= 2.35;
  float rDist2 = abs(length(rc2) - 0.54);
  float ang2 = atan(rc2.y, rc2.x);
  float arcSpin2 = pow(0.5 + 0.5 * sin(ang2 * 2.0 + t * 0.95), 2.5);
  float ringGlow2 = exp(-rDist2 * 24.0) * (0.35 + 0.78 * arcSpin2) + exp(-rDist2 * 6.0) * (0.18 + 0.24 * arcSpin2);
  vec3 ringCol2 = mix(vec3(0.68, 0.46, 1.0), vec3(0.26, 0.90, 0.76), 0.5 + 0.5 * cos(ang2 - t * 0.45));
  col += ringCol2 * ringGlow2 * 0.46;

  float vig = smoothstep(1.55, 0.28, length(p * vec2(0.75, 0.92)));
  col *= mix(0.68, 1.06, vig);
  col = aces(col * u_intensity);
  gl_FragColor = vec4(col, 1.0);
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

// GPU WebGL volumetric aurora + comet orbit & rising spark backdrop matching the Vault main canvas
function SilverLaunchCanvas({ playing }: { playing: boolean }) {
  const glCanvasRef = useRef<HTMLCanvasElement>(null);
  const fxCanvasRef = useRef<HTMLCanvasElement>(null);
  const elapsed = useRef(0);

  useEffect(() => {
    const glCanvas = glCanvasRef.current;
    const fxCanvas = fxCanvasRef.current;
    if (!glCanvas || !fxCanvas) return;

    const gl = glCanvas.getContext("webgl", { alpha: false, antialias: false, powerPreference: "high-performance" });
    const fx = fxCanvas.getContext("2d");
    if (!fx) return;

    let program: WebGLProgram | null = null;
    let quadBuf: WebGLBuffer | null = null;
    let uRes: WebGLUniformLocation | null = null;
    let uTime: WebGLUniformLocation | null = null;
    let uIntensity: WebGLUniformLocation | null = null;

    if (gl) {
      program = createLaunchShaderProgram(gl);
      if (program) {
        quadBuf = gl.createBuffer();
        gl.bindBuffer(gl.ARRAY_BUFFER, quadBuf);
        gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
        const aPos = gl.getAttribLocation(program, "a_pos");
        gl.enableVertexAttribArray(aPos);
        gl.vertexAttribPointer(aPos, 2, gl.FLOAT, false, 0, 0);
        uRes = gl.getUniformLocation(program, "u_res");
        uTime = gl.getUniformLocation(program, "u_time");
        uIntensity = gl.getUniformLocation(program, "u_intensity");
      }
    }

    const { sin, cos, pow, PI, abs, max, min } = Math;
    let W = 0;
    let H = 0;
    let glW = 0;
    let glH = 0;
    let visible = true;
    let disposed = false;
    let frame = 0;
    let last: number | undefined;

    const sparks = Array.from({ length: 68 }, (_, idx) => {
      const s1 = abs(sin(idx * 127.1 + 311.7) * 43758.5453) % 1;
      const s2 = abs(sin(idx * 269.5 + 183.3) * 43758.5453) % 1;
      const s3 = abs(sin(idx * 419.2 + 97.1) * 43758.5453) % 1;
      const tone = idx % 4 === 0 ? "255,212,126" : idx % 3 === 0 ? "118,224,255" : idx % 5 === 0 ? "132,248,208" : "216,196,255";
      return {
        x: s1,
        y: s2,
        r: 0.8 + s3 * 1.8,
        vx: (s3 - 0.5) * 0.014,
        vy: -0.01 - s1 * 0.02,
        phase: s2 * PI * 2,
        speed: 1.2 + s3 * 2.1,
        flare: idx % 8 === 0,
        tone,
      };
    });

    const drawFallbackBackdrop = (time: number) => {
      const bg = fx.createLinearGradient(0, 0, W, H);
      bg.addColorStop(0, "#050918");
      bg.addColorStop(0.5, "#0a112b");
      bg.addColorStop(1, "#080719");
      fx.fillStyle = bg;
      fx.fillRect(0, 0, W, H);

      const glows: [number, number, number, string, number][] = [
        [0.2 + sin(time * 0.3) * 0.07, 0.25, 0.52, "56,189,248", 0.3],
        [0.78 - cos(time * 0.25) * 0.07, 0.28, 0.5, "139,92,246", 0.28],
        [0.68 + sin(time * 0.22) * 0.06, 0.78, 0.5, "251,191,36", 0.24],
      ];
      for (const [gx, gy, gr, rgb, a] of glows) {
        const g = fx.createRadialGradient(W * gx, H * gy, 0, W * gx, H * gy, max(W, H) * gr);
        g.addColorStop(0, `rgba(${rgb},${a})`);
        g.addColorStop(1, `rgba(${rgb},0)`);
        fx.fillStyle = g;
        fx.fillRect(0, 0, W, H);
      }
    };

    const drawCometOrbit = (
      time: number,
      cx: number,
      cy: number,
      rx: number,
      ry: number,
      rotAngle: number,
      baseRgb: string,
      headRgb: string,
      speed: number,
      phase: number,
    ) => {
      fx.save();
      fx.translate(W * cx, H * cy);
      fx.rotate(rotAngle);
      const scale = min(W, H);
      const ax = rx * scale;
      const ay = ry * scale;

      fx.strokeStyle = `rgba(${baseRgb},0.18)`;
      fx.lineWidth = max(0.9, H / 980);
      fx.beginPath();
      fx.ellipse(0, 0, ax, ay, 0, 0, PI * 2);
      fx.stroke();

      const head = (time * speed + phase) % (PI * 2);
      const tailLen = 1.35;
      const segs = 30;
      for (let s = 0; s < segs; s++) {
        const f0 = s / segs;
        const f1 = (s + 1) / segs;
        const a0 = head - tailLen * (1 - f0);
        const a1 = head - tailLen * (1 - f1);
        const power = pow(f1, 2.2);
        fx.strokeStyle = `rgba(${headRgb},${(0.76 * power).toFixed(3)})`;
        fx.lineWidth = max(1, H / 780) * (0.45 + 2.0 * power);
        fx.beginPath();
        fx.moveTo(cos(a0) * ax, sin(a0) * ay);
        fx.lineTo(cos(a1) * ax, sin(a1) * ay);
        fx.stroke();
      }
      fx.restore();
    };

    const draw = (time: number) => {
      if (gl && program) {
        gl.viewport(0, 0, glW, glH);
        gl.useProgram(program);
        gl.uniform2f(uRes, glW, glH);
        gl.uniform1f(uTime, time);
        gl.uniform1f(uIntensity, 0.96);
        gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
        fx.clearRect(0, 0, W, H);
      } else {
        drawFallbackBackdrop(time);
      }

      fx.save();
      fx.globalCompositeOperation = "lighter";
      drawCometOrbit(time, 0.78, 0.24, 0.44, 0.19, -0.32, "120,208,255", "184,238,255", 0.5, 0.3);
      drawCometOrbit(time, 0.22, 0.76, 0.5, 0.21, 0.28, "255,204,116", "255,228,162", -0.42, 2.9);

      for (const s of sparks) {
        const sx = ((s.x + time * s.vx + sin(time * 0.55 + s.phase) * 0.012) % 1 + 1) % 1;
        const sy = ((s.y + time * s.vy) % 1 + 1) % 1;
        const tw = 0.28 + 0.72 * pow(0.5 + 0.5 * sin(time * s.speed + s.phase), 2);
        const rad = s.r * max(0.85, H / 940);
        const px = sx * W;
        const py = sy * H;

        const g = fx.createRadialGradient(px, py, 0, px, py, rad * 3.8);
        g.addColorStop(0, `rgba(255,255,255,${(0.82 * tw).toFixed(3)})`);
        g.addColorStop(0.28, `rgba(${s.tone},${(0.52 * tw).toFixed(3)})`);
        g.addColorStop(1, `rgba(${s.tone},0)`);
        fx.fillStyle = g;
        fx.beginPath();
        fx.arc(px, py, rad * 3.8, 0, PI * 2);
        fx.fill();

        if (s.flare && tw > 0.6) {
          const arm = rad * 6.5 * tw;
          fx.strokeStyle = `rgba(${s.tone},${(0.52 * tw).toFixed(3)})`;
          fx.lineWidth = max(0.75, rad * 0.38);
          fx.beginPath();
          fx.moveTo(px - arm, py);
          fx.lineTo(px + arm, py);
          fx.moveTo(px, py - arm);
          fx.lineTo(px, py + arm);
          fx.stroke();
        }
      }
      fx.restore();
    };

    const tick = (now: number) => {
      if (disposed || !playing || !visible || !W || !H) return;
      if (last === undefined || now - last >= 30) {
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
      const gw = max(1, Math.round(width * min(dpr, 1.3) * 0.72));
      const gh = max(1, Math.round(height * min(dpr, 1.3) * 0.72));
      if (W === w && H === h && glW === gw && glH === gh) return;
      W = w;
      H = h;
      glW = gw;
      glH = gh;
      if (W && H) {
        fxCanvas.width = W;
        fxCanvas.height = H;
        glCanvas.width = glW;
        glCanvas.height = glH;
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
      sizing?.disconnect();
      visibility?.disconnect();
      if (gl) {
        if (quadBuf) gl.deleteBuffer(quadBuf);
        if (program) gl.deleteProgram(program);
      }
    };
  }, [playing]);

  return (
    <>
      <canvas ref={glCanvasRef} aria-hidden="true" className="pointer-events-none absolute inset-0 -z-10 h-full w-full" />
      <canvas ref={fxCanvasRef} aria-hidden="true" className="pointer-events-none absolute inset-0 -z-10 h-full w-full" />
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
