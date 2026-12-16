"use client";

import { Fragment, useCallback, useEffect, useId, useMemo, useRef, useState } from "react";
import { ArrowUpRight, BookOpen, Check, ChevronDown, ChevronLeft, ChevronRight, CircleHelp, Clock3, Info, Lock, Pause, Play, Plus, RefreshCw, Wallet, X } from "lucide-react";
import { decodeErrorResult, encodeAbiParameters, formatUnits, parseAbiParameters, type ContractFunctionArgs, type ContractFunctionName, type ContractFunctionReturnType, type Hex } from "viem";
import type { Address, FlapVaultSdk, VaultComponentProps } from "@/src/sdk";
import {
  ZERO_ADDRESS,
  erc20Abi,
  getTxErrorKind,
  handleTxError,
  isActionAvailableForPhase,
  isValidAddress,
  parseTokenAmount,
  readTaxVaultHostContext,
  useFlapSdk,
} from "@/src/sdk";
import { AddressLink, Alert, StatusBadge } from "@/src/ui";
import { oracleErrorAbi, premiumReaderAbi, premiumVaultAbi } from "./VaultABI";

// Fixed external Reader contract declared in manifest.match.bindings (BSC Testnet 97; add BSC Mainnet 56 after v6 mainnet deploy).
const BSC_TESTNET_READER = "0x14d721c50Ac639E37be3d19408214296237CFf57";

function resolvePremiumReader(context: FlapVaultSdk["context"]) {
  const { chainId, factoryAddress, manifest } = context;
  const expected = chainId === 97 ? BSC_TESTNET_READER : undefined;
  if (!expected || !factoryAddress) return undefined;
  const bindings = manifest?.match?.bindings?.filter(item =>
    item.chainId === chainId && item.factoryAddress?.toLowerCase() === factoryAddress.toLowerCase());
  if (bindings?.length !== 1) return undefined;
  const readers = bindings[0].externalContracts?.filter(item => item.label === "PremiumReader");
  return readers?.length === 1 && readers[0].address.toLowerCase() === expected.toLowerCase()
    ? expected : undefined;
}

type ReaderMethod = ContractFunctionName<typeof premiumReaderAbi, "view">;

async function readPremium<Name extends ReaderMethod>(
  sdk: FlapVaultSdk,
  functionName: Name,
  args: ContractFunctionArgs<typeof premiumReaderAbi, "view", Name> & readonly unknown[],
) {
  type Result = ContractFunctionReturnType<typeof premiumReaderAbi, "view", Name>;
  const reader = resolvePremiumReader(sdk.context);
  if (reader === BSC_TESTNET_READER) {
    return readerDeadline(sdk.readContract<Result>({
      contract: "PremiumReader",
      address: BSC_TESTNET_READER,
      abi: premiumReaderAbi,
      functionName,
      args: [...args],
    }));
  }
  throw new Error("Missing PremiumReader binding");
}

function releaseCycleSeconds(chainId: number): number {
  return chainId === 97 ? 60 : DAY_SECONDS;
}
const TICKETS_PAGE_SIZE = 5;
type TicketFilter = "all" | "open" | "settled";
const MAX_ACTIVE_STAKES = 10_000;
const BPS_DENOM = 10_000n;
const ONE_E18 = 10n ** 18n;
const DAY_SECONDS = 86_400;
const PRESET_PERCENTS = [25, 50, 75, 100] as const;
const PREPARE_TIMEOUT_MS = 15_000;
const SIMULATE_TIMEOUT_MS = 25_000;
const READ_TIMEOUT_MS = 15_000;
const WALLET_TIMEOUT_MS = 90_000;
const RECEIPT_TIMEOUT_MS = 185_000;

function readerDeadline<T>(result: Promise<T>) {
  return withTimeout(result, READ_TIMEOUT_MS, "PREMIUM_READER_TIMEOUT");
}

function withTimeout<T>(promise: Promise<T>, ms: number, code: string): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(code)), ms);
    promise.then(
      (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      (err) => {
        clearTimeout(timer);
        reject(err);
      },
    );
  });
}

type InjectTargetKey = "floor" | "dividend" | "buyback" | "referral" | "trigger";
type ActionBusyKey =
  | "stake"
  | "redeem"
  | "claimPrincipal"
  | "claimDividends"
  | "claimReferral"
  | "inject"
  | "recheck"
  | null;
type WriteActionKey = Exclude<ActionBusyKey, null | "recheck">;
type TxStage = "preparing" | "simulating" | "signing" | "confirming" | "syncing" | null;

interface PendingTxRecord {
  scope: string;
  hash?: Hex;
  action: WriteActionKey;
  kind: "approve" | "action";
  status: "signing" | "submission_unknown" | "confirming" | "unknown" | "confirmed_syncing" | "reverted";
  unresolved?: boolean;
  block?: bigint;
  target: InjectTargetKey;
  amount: bigint;
  before: bigint;
  message: string;
}

// Vault packages cannot use browser storage. Retain only in-flight actions in
// this host module, including when a route unmounts and later mounts again.
const transactions = new Map<string, PendingTxRecord>();
const listeners = new Set<() => void>();
function saveTransaction(tx: PendingTxRecord, patch?: Partial<PendingTxRecord>) {
  const key = tx.scope + ":" + tx.action;
  if (transactions.get(key) !== tx) return;
  if (patch) Object.assign(tx, patch);
  else transactions.delete(key);
  for (const listener of listeners) listener();
}

function conflicts(a: WriteActionKey, b: WriteActionKey) {
  return a === b || (a === "redeem" && (b === "stake" || b === "claimPrincipal")) ||
    (b === "redeem" && (a === "stake" || a === "claimPrincipal"));
}

function effectCounter(tx: PendingTxRecord, snap: VaultSnapshot): bigint {
  if (tx.kind === "approve") return tx.action === "inject" && tx.target !== "referral" ? snap.userQuoteAllowance : snap.userTokenAllowance;
  switch (tx.action) {
    case "stake": return BigInt(snap.totalTicketCount);
    case "claimPrincipal": return snap.userPrincipalClaimed ?? 0n;
    case "claimDividends": return snap.userDividendClaimed;
    case "claimReferral": return snap.userReferralPaid;
    case "redeem": return snap.userQuotaUsed;
    case "inject": return (tx.target === "trigger" ? snap.triggerFunded : tx.target === "referral" ? snap.referralFunded : snap.injectedTotal) ?? 0n;
  }
}

function readerCaughtUp(tx: PendingTxRecord, snap: VaultSnapshot) {
  if (tx.block === undefined || snap.snapshotBlock < tx.block || snap.ticketPageMeta.snapshotBlock < tx.block) return false;
  const observed = effectCounter(tx, snap);
  if (tx.kind === "approve") return observed >= tx.amount;
  if (tx.action === "inject") return observed >= tx.before + tx.amount;
  return observed > tx.before;
}

interface InviterCheckState {
  candidate: string;
  checking: boolean;
  valid: boolean | null;
  reason: "self" | "userIsRoot" | "unqualified" | null;
  checkError?: boolean;
}

interface TicketPageMeta {
  snapshotBlock: bigint;
  offset: number;
  limit: number;
  nextOffset: number;
  total: number;
  hasMore: boolean;
}

// Use the same accent for each amount in the overview, form and order history.
const vaultInk = {
  stake: "text-[#86d4ff]",
  floor: "text-[#ffd18b]",
  dividend: "text-[#70e7ba]",
  referral: "text-[#e3c9ff]",
  buyback: "text-[#b6c7ff]",
  label: "text-[#abb6ce]",
  unit: "text-[#b3bfd9]",
} as const;

// Soften the moving highlight only behind labels that sit directly on the wave.
const waveCaption = "relative isolate before:pointer-events-none before:absolute before:-inset-x-3 before:-inset-y-1 before:-z-10 before:rounded-lg before:bg-[#07091a]/75 before:blur-[6px]";
const sectionTitle = "min-w-0 text-[15px] font-semibold tracking-wide text-[#f7f5ff]";
const sectionHeading = "min-w-0 text-[17px] font-semibold tracking-tight text-[#f9f8ff] [text-shadow:0_1px_10px_#08091a]";
const glassCard = "min-w-0 rounded-xl border border-white/[0.2] bg-[linear-gradient(128deg,rgba(26,30,51,0.42),rgba(8,10,24,0.35)_58%,rgba(15,18,36,0.42))] shadow-[inset_0_1px_1px_#ffffff30,0_8px_24px_#02030c38] backdrop-blur-xl backdrop-brightness-90 sm:backdrop-brightness-100 backdrop-saturate-125";
const quadGrid = "grid min-w-0 grid-cols-2 gap-2 min-[380px]:gap-2.5 md:grid-cols-4 md:gap-3 lg:gap-4";
const railTrack = "block w-full overflow-hidden rounded-full bg-white/20 shadow-[inset_0_0_0_1px_#ffffff1c]";
const railLight = "block h-full rounded-full bg-current bg-[linear-gradient(93deg,#0b102c45,transparent_72%,#ffffff45)]";
const actionButton = "inline-flex min-w-0 items-center justify-center gap-1 rounded-full border border-white/65 bg-[linear-gradient(#fcfdff,#dfe3ef_52%,#b5bcd3)] font-semibold leading-tight text-[#141829] shadow-[inset_0_1px_1px_#ffffffee,0_4px_17px_#d4d7ff40] transition hover:brightness-110 disabled:cursor-not-allowed disabled:border-white/25 disabled:bg-none disabled:bg-[#111426]/75 disabled:text-[#cfd4ea] disabled:shadow-none";
const presetChipBtn = "inline-flex min-h-10 min-w-0 items-center justify-center rounded-lg border px-1 text-[12px] font-semibold tabular-nums transition-colors disabled:opacity-50 sm:min-h-9 lg:min-h-8 lg:min-w-[44px] lg:px-2";
const metaRow = "flex min-w-0 flex-wrap items-baseline justify-between gap-x-1.5 gap-y-0.5 text-xs text-[#abb6ce] sm:text-[13px] [&_strong]:font-medium [&_strong]:text-[#f6f7ff]";
const quietGlassBtn = "inline-flex min-h-10 items-center justify-center gap-1.5 rounded-lg border border-[#68637f] bg-white/[0.05] px-3 text-sm font-medium text-[#edeaff] transition hover:border-[#c1b6ff] hover:bg-white/[0.12] hover:text-white disabled:cursor-not-allowed disabled:opacity-60";
const summaryPanel = `${glassCard} bg-[#090b1c]/55 p-3 [container-type:inline-size] sm:p-4 lg:p-5`;
const metrics = "mt-3 lg:mt-4 lg:pt-4 grid min-w-0 gap-x-2 gap-y-3 border-t border-white/[0.15] pt-3 [@container(min-width:400px)]:gap-x-4";
const pageButton = "inline-flex min-h-9 min-w-9 items-center justify-center rounded-lg px-1.5 text-xs font-medium text-[#edefff] transition-colors hover:bg-white/10 focus-visible:bg-white/10 disabled:cursor-not-allowed disabled:opacity-40 disabled:hover:bg-transparent";
const claimButton = "inline-flex min-h-10 max-w-[50%] shrink-0 items-center justify-center gap-1 rounded-xl border px-2.5 text-xs [@container(min-width:380px)]:text-sm font-semibold transition-colors hover:border-white/70 disabled:cursor-not-allowed disabled:border-white/15 disabled:bg-white/5 disabled:text-[#98a4bd] sm:px-4";

const SILK_VERT_SHADER = `
attribute vec2 a_pos;
varying vec2 v_uv;
void main() {
  v_uv = a_pos * 0.5 + 0.5;
  gl_Position = vec4(a_pos, 0.0, 1.0);
}
`;

const SILK_FRAG_SHADER = `
precision highp float;
varying vec2 v_uv;
uniform vec2 u_res;
uniform float u_time;
uniform vec2 u_mouse;
uniform float u_intensity;

float hash(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}

float noise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  return mix(
    mix(hash(i + vec2(0.0, 0.0)), hash(i + vec2(1.0, 0.0)), u.x),
    mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x),
    u.y
  );
}

float fbm(vec2 p) {
  float v = 0.0;
  float a = 0.5;
  mat2 m = mat2(0.80, 0.60, -0.60, 0.80);
  for (int i = 0; i < 3; i++) {
    v += a * noise(p);
    p = m * p * 1.95 + vec2(2.4, 5.1);
    a *= 0.5;
  }
  return v;
}

mat2 rot(float a) {
  float c = cos(a);
  float s = sin(a);
  return mat2(c, -s, s, c);
}

// Smooth architectural 3D topography heightfield for razor-sharp contour engraving
float terrainHeight(vec2 p, float t) {
  vec2 q = rot(-0.42) * p;
  float w1 = sin(q.x * 1.25 + t * 0.22 + cos(q.y * 1.05 - t * 0.16) * 0.95);
  float w2 = cos(q.y * 1.35 - t * 0.18 + sin(q.x * 1.10 + t * 0.14) * 0.85);
  vec2 w = q + vec2(w1, w2) * 0.36;

  float h1 = sin(w.y * 2.2 + w.x * 0.55 - t * 0.26) * 0.58;
  float h2 = cos(w.y * 1.45 - w.x * 1.15 + t * 0.18 + w1 * 0.75) * 0.42;
  float h3 = (fbm(w * 1.05 + vec2(t * 0.05, -t * 0.04)) - 0.5) * 1.15;
  return h1 + h2 + h3;
}

void main() {
  vec2 p = (gl_FragCoord.xy - 0.5 * u_res) / min(u_res.x, u_res.y);
  float px = 1.0 / min(u_res.x, u_res.y);
  float t = u_time;

  // Deep jet-black obsidian canvas (zero washed-out grey fog)
  vec3 col = mix(vec3(0.012, 0.015, 0.032), vec3(0.022, 0.027, 0.054), smoothstep(-0.9, 0.9, -p.y));

  // Crisp subtle architectural hairline coordinate grid (1px sharp, ultra-restrained)
  vec2 gUv = gl_FragCoord.xy / 72.0;
  vec2 gDist = abs(fract(gUv - 0.5) - 0.5) * 72.0;
  float gLine = 1.0 - smoothstep(0.0, 1.1, min(gDist.x, gDist.y));
  col += vec3(0.16, 0.24, 0.42) * gLine * 0.085;

  // Analytic heightfield & screen-space gradient for razor-sharp 1px anti-aliased iso-contours
  float e = px * 1.5;
  float hC = terrainHeight(p, t);
  float hX = terrainHeight(p + vec2(e, 0.0), t);
  float hY = terrainHeight(p + vec2(0.0, e), t);
  vec2 grad = vec2(hX - hC, hY - hC) / e;
  float gradMag = max(length(grad), 0.0001);

  // Surface normal for tight, razor-sharp metallic studio lighting
  vec3 N = normalize(vec3(-grad.x * 0.22, -grad.y * 0.22, 1.0));
  vec3 V = normalize(vec3(-p * 0.25, 1.0));

  vec3 L1 = normalize(vec3(-0.72 + u_mouse.x * 0.24, 0.68 + u_mouse.y * 0.18, 0.58));
  vec3 L2 = normalize(vec3(0.76 - u_mouse.x * 0.20, -0.56 - u_mouse.y * 0.16, 0.52));
  vec3 H1 = normalize(L1 + V);
  vec3 H2 = normalize(L2 + V);

  // Tight knife-edge specular highlights only on crisp ridges (no blurry haze)
  float specCool = pow(max(dot(N, H1), 0.0), 46.0);
  float specWarm = pow(max(dot(N, H2), 0.0), 42.0);
  float rimCool = pow(max(dot(N, L1), 0.0), 2.4);
  float rimWarm = pow(max(dot(N, L2), 0.0), 2.6);

  // Very restrained dark-metal tonal sculpt (keeps valleys deep jet-black)
  float ridge = smoothstep(-0.35, 0.85, hC);
  col += vec3(0.035, 0.062, 0.125) * ridge * rimCool * 0.55;
  col += vec3(0.095, 0.068, 0.032) * ridge * rimWarm * 0.42;
  col += vec3(0.32, 0.56, 0.96) * specCool * 0.32;
  col += vec3(0.95, 0.74, 0.40) * specWarm * 0.26;

  // Primary laser-engraved 3D topographic contours (constant ~1.15px razor-sharp width everywhere)
  float density = 9.5;
  float distPx = abs(fract(hC * density + 0.5) - 0.5) / (gradMag * density * px);
  float fineLine = 1.0 - smoothstep(0.45, 1.55, distPx);

  // Major index contour every 5th line (crisp architectural emphasis)
  float majorDensity = density * 0.2;
  float majorDistPx = abs(fract(hC * majorDensity + 0.5) - 0.5) / (gradMag * majorDensity * px);
  float majorLine = 1.0 - smoothstep(0.55, 1.85, majorDistPx);

  // Traveling liquid-light pulse gliding cleanly along the engraved contour lines
  float sweep = 0.5 + 0.5 * sin(p.x * 2.4 - p.y * 1.6 - t * 0.85 + hC * 2.2);
  float shimmer = pow(sweep, 4.0);

  // Split cool titanium-ice & warm champagne-gold metallic line reflection by slope & lighting
  float warmRatio = smoothstep(-0.35, 0.65, (rimWarm - rimCool) * 1.6 + (p.x - p.y * 0.35) * 0.55);
  vec3 coolLineCol = mix(vec3(0.24, 0.52, 0.96), vec3(0.74, 0.90, 1.00), shimmer * 0.85 + specCool * 0.7);
  vec3 warmLineCol = mix(vec3(0.76, 0.56, 0.28), vec3(1.00, 0.86, 0.58), shimmer * 0.85 + specWarm * 0.7);
  vec3 lineCol = mix(coolLineCol, warmLineCol, warmRatio);

  // Fade contours cleanly into deep shadow troughs so bright lit ridges pop sharply in 3D
  float litMask = 0.22 + 0.78 * clamp(rimCool * 0.75 + rimWarm * 0.75 + shimmer * 0.45, 0.0, 1.0);
  col += lineCol * fineLine * (0.28 + 0.48 * shimmer + 0.45 * max(specCool, specWarm)) * litMask * u_intensity;
  col += mix(lineCol, vec3(0.95, 0.97, 1.0), 0.35) * majorLine * (0.42 + 0.55 * shimmer) * litMask * u_intensity;

  // Subtle dark framing vignette so edges stay sleek obsidian
  float vig = smoothstep(1.65, 0.25, length(p * vec2(0.72, 0.88)));
  col *= mix(0.68, 1.04, vig);

  gl_FragColor = vec4(clamp(col, 0.0, 1.0), 1.0);
}
`;

function createSilkProgram(gl: WebGLRenderingContext): WebGLProgram | null {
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
  const vs = compile(gl.VERTEX_SHADER, SILK_VERT_SHADER);
  const fs = compile(gl.FRAGMENT_SHADER, SILK_FRAG_SHADER);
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

function SilverCanvas({ playing }: { playing: boolean }) {
  const glCanvasRef = useRef<HTMLCanvasElement>(null);
  const fallbackCanvasRef = useRef<HTMLCanvasElement>(null);
  const elapsed = useRef(0);

  useEffect(() => {
    const glCanvas = glCanvasRef.current;
    const fbCanvas = fallbackCanvasRef.current;
    if (!glCanvas || !fbCanvas) return;

    const gl = glCanvas.getContext("webgl", { alpha: false, antialias: false, powerPreference: "high-performance", failIfMajorPerformanceCaveat: true });
    let program: WebGLProgram | null = null;
    let quadBuf: WebGLBuffer | null = null;
    let uRes: WebGLUniformLocation | null = null;
    let uTime: WebGLUniformLocation | null = null;
    let uMouse: WebGLUniformLocation | null = null;
    let uIntensity: WebGLUniformLocation | null = null;

    if (gl) {
      program = createSilkProgram(gl);
      if (program) {
        quadBuf = gl.createBuffer();
        gl.bindBuffer(gl.ARRAY_BUFFER, quadBuf);
        gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
        const aPos = gl.getAttribLocation(program, "a_pos");
        gl.enableVertexAttribArray(aPos);
        gl.vertexAttribPointer(aPos, 2, gl.FLOAT, false, 0, 0);
        uRes = gl.getUniformLocation(program, "u_res");
        uTime = gl.getUniformLocation(program, "u_time");
        uMouse = gl.getUniformLocation(program, "u_mouse");
        uIntensity = gl.getUniformLocation(program, "u_intensity");
      }
    }

    const useWebGl = Boolean(gl && program);
    if (!useWebGl) {
      glCanvas.style.display = "none";
      fbCanvas.style.display = "block";
    }
    const fbCtx = useWebGl ? null : fbCanvas.getContext("2d", { alpha: false });

    const { sin, cos, max, min, PI } = Math;
    let W = 0;
    let H = 0;
    let visible = true;
    let disposed = false;
    let frame = 0;
    let last: number | undefined;

    const drawFallback = (time: number) => {
      if (!fbCtx) return;
      fbCtx.fillStyle = "#04060d";
      fbCtx.fillRect(0, 0, W, H);
      fbCtx.lineWidth = max(1, H / 900);
      for (let j = 0; j < 26; j++) {
        const f = j / 25;
        const warm = f > 0.55;
        fbCtx.strokeStyle = warm
          ? `rgba(245,198,120,${(0.14 + 0.22 * sin(f * PI)).toFixed(3)})`
          : `rgba(116,178,255,${(0.14 + 0.24 * sin(f * PI)).toFixed(3)})`;
        fbCtx.beginPath();
        for (let i = 0; i <= 80; i++) {
          const u = i / 80;
          const x = u * W;
          const y = (f * 1.15 - 0.08 + sin(u * 4.5 + f * 3.8 - time * 0.45) * 0.065 + cos(u * 2.8 - f * 2.4 + time * 0.3) * 0.04) * H;
          if (i === 0) fbCtx.moveTo(x, y);
          else fbCtx.lineTo(x, y);
        }
        fbCtx.stroke();
      }
    };

    const draw = (time: number) => {
      if (gl && program) {
        gl.viewport(0, 0, W, H);
        gl.useProgram(program);
        gl.uniform2f(uRes, W, H);
        gl.uniform1f(uTime, time);
        gl.uniform2f(uMouse, sin(time * 0.22) * 0.35, cos(time * 0.17) * 0.28);
        gl.uniform1f(uIntensity, 1.05);
        gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      } else {
        drawFallback(time);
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
      const targetEl = useWebGl ? glCanvas : fbCanvas;
      const width = targetEl.clientWidth;
      const height = targetEl.clientHeight;
      // Full native Retina resolution (zero downscaling blur)
      const dpr = min(typeof devicePixelRatio === "number" ? devicePixelRatio || 1 : 1, 2);
      const w = max(1, Math.round(width * dpr));
      const h = max(1, Math.round(height * dpr));
      if (W === w && H === h) return;
      W = w;
      H = h;
      targetEl.width = W;
      targetEl.height = H;
      draw(elapsed.current);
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
    sizing?.observe(useWebGl ? glCanvas : fbCanvas);
    visibility?.observe(useWebGl ? glCanvas : fbCanvas);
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
      <canvas ref={glCanvasRef} aria-hidden="true" className="pointer-events-none absolute inset-0 h-full w-full" />
      <canvas ref={fallbackCanvasRef} aria-hidden="true" className="pointer-events-none absolute inset-0 hidden h-full w-full" />
    </>
  );
}

interface VaultConfigState {
  floorFundBps: number;
  dividendFundBps: number;
  buybackFundBps: number;
  referralFundBps: number;
  lockDays: number;
  premiumExtraBps: number;
  buyIntervalSeconds: number;
  purchaseReserveBps: number;
  referralGen1Bps: number;
  referralGen2Bps: number;
  minStakePrincipal: bigint;
  rootInviter: Address;
}

interface TicketView {
  id: bigint;
  principal: bigint;
  unlocked: bigint;
  locked: bigint;
  unclaimedPrincipal: bigint;
  principalClaimed: bigint;
  dividendPending: bigint;
  stakedAt: number;
  firstReleaseAt: number;
  currentDay: number;
  weight: bigint;
  matured: boolean;
  settled: boolean;
}

interface ReaderTicketSnapshot {
  id: bigint;
  record: {
    owner: Address;
    lockId: bigint;
    principal: bigint;
    principalClaimed: bigint;
    dividendPaid: bigint;
    firstReleaseAt: bigint;
    tgeBps: number;
    cycleBps: number;
    stakeDay: number;
    stakeRate: bigint;
  };
  state: {
    unlocked: bigint;
    locked: bigint;
    principalClaimed: bigint;
    unclaimedPrincipal: bigint;
    quotaGenerated: bigint;
    dividendEarned: bigint;
    dividendPaid: bigint;
    dividendPending: bigint;
  };
  currentWeight: bigint;
  matured: boolean;
  settled: boolean;
}

type ReaderSummary = ContractFunctionReturnType<typeof premiumReaderAbi, "view", "globalSummary">;

// Use a single block's counters. The Reader includes historical deposits,
// premium redemptions, timed buys and referral purchases in separate ledgers.
type VaultStats = Pick<ReaderSummary, "totalTickets" | "totalBindings" | "quoteBalance" | "previewBuySpend"> & {
  totals: Pick<ReaderSummary["totals"], "locked" | "principalClaimed" | "redeemedToken" | "redeemedQuote" | "dividendPaid" | "referralPaid">;
  revenue: Pick<ReaderSummary["revenue"],
    "floorAllocated" | "injectedFloor" | "dividendAllocated" | "injectedDividend" |
    "buybackBurned" | "buybackDistributed" | "buybackSpent" |
    "buybackExecutions" | "referralTokensBought" | "referralTokensFunded" | "referralTokensPaid" | "referralAllocated">;
};

interface VaultSnapshot {
  snapshotBlock: bigint;
  tokenPhase: number;
  tokenSymbolFromReader: string;
  config: VaultConfigState;
  premiumBps: number;
  poolCapBps: number;
  paused: boolean;
  isPremiumEnabled: boolean;
  redemptionPair: Address;
  quoteToken: Address;
  quoteSymbol: string;
  quoteDecimals: number;
  floorBudget: bigint;
  dividendBudget: bigint;
  buybackBudget: bigint;
  referralQuoteBudget: bigint;
  referralPool: bigint;
  globalWeight: bigint;
  stats: VaultStats | null;
  tokenDecimals: number;
  lockerCreationFee: bigint;
  triggerBnbReserve: bigint;
  nextBuybackAt: number;
  premiumPriceX18: bigint;
  userTokenBalance: bigint;
  userTokenAllowance: bigint;
  userQuoteBalance: bigint;
  userQuoteAllowance: bigint;
  userNativeBalance: bigint;
  userQuotaGenerated: bigint;
  userQuotaUsed: bigint;
  userQuotaAvailable: bigint;
  userPrincipalClaimed?: bigint;
  injectedTotal?: bigint;
  triggerFunded?: bigint;
  referralFunded?: bigint;
  userDividendClaimed: bigint;
  userReferralPending: bigint;
  userReferralPaid: bigint;
  userReferralClaimableNow: bigint;
  userReferralIsPartial: boolean;
  userReferralCanClaimNow: boolean;
  userReferralBuySpend: bigint;
  userDirectChildCount: number;
  userIndirectChildCount: number;
  userInviter: Address;
  userBindingFinalized: boolean;
  userIsQualifiedInviter: boolean;
  userNextRedeemAt: number;
  readerTimeOffset: number;
  snapshotTimestamp: number;
  activeLockedTotal: bigint;
  activeUnclaimedTotal: bigint;
  redeemBatchUnclaimedTotal: bigint;
  activeDividendPending: bigint;
  activeWeightTotal: bigint;
  userWeightShareBps: bigint;
  lockerFeeOk: boolean;
  portalStatus: number;
  activeTicketCount: number;
  tickets: TicketView[];
  claimablePrincipalIds: bigint[];
  claimableDividendIds: bigint[];
  pagedTickets: TicketView[];
  totalTicketCount: number;
  ticketFilter: TicketFilter;
  ticketPageMeta: TicketPageMeta;
}

function mapReaderTicket(
  item: ReaderTicketSnapshot,
  lockDays: number,
  nowSec: number,
  cycleSec: number = DAY_SECONDS,
): TicketView {
  const firstReleaseAt = Number(item.record.firstReleaseAt);
  const elapsedDays =
    nowSec >= firstReleaseAt ? Math.floor((nowSec - firstReleaseAt) / cycleSec) + 1 : 0;
  return {
    id: item.id,
    principal: item.record.principal,
    unlocked: item.state.unlocked,
    locked: item.state.locked,
    unclaimedPrincipal: item.state.unclaimedPrincipal,
    principalClaimed: item.state.principalClaimed,
    dividendPending: item.state.dividendPending,
    stakedAt: firstReleaseAt > cycleSec ? firstReleaseAt - cycleSec : 0,
    firstReleaseAt,
    currentDay: Math.min(lockDays, Math.max(0, elapsedDays)),
    weight: item.currentWeight,
    matured: item.matured,
    settled: item.settled,
  };
}

interface V2PoolReservesOracleResponse {
  reserve0: string | number;
  reserve1: string | number;
  timestamp: string | number;
  signature: Hex;
}

function formatAmount(value: bigint, decimals: number, visibleDecimals = 4): string {
  const [whole, fraction = ""] = formatUnits(value, decimals).split(".");
  const digits = fraction.slice(0, visibleDecimals).replace(/0+$/, "");
  if (!digits && whole === "0" && value > 0n) return visibleDecimals === 0 ? "<1" : `<0.${"0".repeat(visibleDecimals - 1)}1`;
  const grouped = whole.replace(/\B(?=(\d{3})+(?!\d))/g, ",");
  return digits ? `${grouped}.${digits}` : grouped;
}

function formatCompactAmount(value: bigint, decimals: number, visibleDecimals = 2): string {
  const [whole] = formatUnits(value, decimals).split(".");
  if (whole.length >= 13) {
    const intPart = whole.slice(0, -12);
    const fracPart = whole.slice(-12, -10).replace(/0+$/, "");
    return fracPart ? `${intPart}.${fracPart}T` : `${intPart}T`;
  }
  if (whole.length >= 10) {
    const intPart = whole.slice(0, -9);
    const fracPart = whole.slice(-9, -7).replace(/0+$/, "");
    return fracPart ? `${intPart}.${fracPart}B` : `${intPart}B`;
  }
  if (whole.length >= 7) {
    const intPart = whole.slice(0, -6);
    const fracPart = whole.slice(-6, -4).replace(/0+$/, "");
    return fracPart ? `${intPart}.${fracPart}M` : `${intPart}M`;
  }
  if (whole.length >= 6) {
    const intPart = whole.slice(0, -3);
    const fracPart = whole.slice(-3, -1).replace(/0+$/, "");
    return fracPart ? `${intPart}.${fracPart}K` : `${intPart}K`;
  }
  if (whole.length >= 4) {
    return formatAmount(value, decimals, Math.min(visibleDecimals, 2));
  }
  if (whole.length >= 2) {
    return formatAmount(value, decimals, Math.min(visibleDecimals, 2));
  }
  return formatAmount(value, decimals, visibleDecimals);
}

function formatCountdown(seconds: number): string {
  const safe = Math.max(0, Math.floor(seconds));
  const hrs = Math.floor(safe / 3600);
  const mins = Math.floor((safe % 3600) / 60);
  const secs = safe % 60;
  if (hrs > 0) {
    return `${String(hrs).padStart(2, "0")}:${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
  }
  return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
}

function formatBpsPercent(bps: number): string {
  const value = bps / 100;
  return String(value);
}

function safeParseUnits(value: string, decimals: number): bigint {
  const trimmed = value.trim();
  if (!trimmed || trimmed === ".") return 0n;
  if (!/^\d*(?:\.\d*)?$/.test(trimmed) || (trimmed.split(".")[1]?.length ?? 0) > decimals) return 0n;
  try {
    return parseTokenAmount(trimmed, decimals);
  } catch {
    return 0n;
  }
}

function extractRevertHex(err: unknown): Hex | null {
  if (!err || typeof err !== "object") return null;
  const record = err as Record<string, unknown>;
  for (const key of ["data", "raw", "cause", "error"]) {
    const candidate = record[key];
    if (typeof candidate === "string" && /^0x[0-9a-fA-F]{8,}$/.test(candidate)) {
      return candidate as Hex;
    }
    if (candidate && typeof candidate === "object") {
      const nested = extractRevertHex(candidate);
      if (nested) return nested;
    }
  }
  return null;
}

// Owner history is append-only. An earlier ID breaks ties in one block.
function oldestFirst(a: TicketView, b: TicketView) {
  return a.stakedAt - b.stakedAt || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
}

function ticketWindow(total: number, requested: number, snapshotBlock: bigint): TicketPageMeta {
  const limit = TICKETS_PAGE_SIZE;
  const last = Math.max(0, Math.ceil(total / limit) - 1) * limit;
  const offset = Math.min(requested, last);
  const nextOffset = Math.min(total, offset + limit);
  return { snapshotBlock, total, offset, limit, nextOffset, hasMore: nextOffset < total };
}

function buildPreviewSnapshot(isDexListed: boolean, nowSec: number, chainId: number, ticketOffset = 0, ticketFilter: TicketFilter = "all"): VaultSnapshot {
  const cycle = releaseCycleSeconds(chainId);
  const offset = chainId === 97 ? 0 : 8 * 3600;
  const boundary = Math.floor((nowSec + offset) / cycle) * cycle - offset;
  const quoteDecimals = 18;
  const spotPriceX18 = parseTokenAmount("0.0001", 18);
  const premiumPriceX18 = (spotPriceX18 * 12_000n) / BPS_DENOM;

  const t1Principal = parseTokenAmount("1000000", 18);
  const t1Unlocked = parseTokenAmount("20000", 18);
  const t2Principal = parseTokenAmount("500000", 18);
  const t2Unlocked = parseTokenAmount("75000", 18);

  // The separate design preview uses the same order and page size as live accounts.
  const settledTicket = (id: bigint, amount: string, age: number): TicketView => {
    const principal = parseTokenAmount(amount, 18);
    return {
      id, principal, unlocked: principal, locked: 0n, unclaimedPrincipal: 0n,
      principalClaimed: principal, dividendPending: 0n, weight: 0n,
      stakedAt: nowSec - age * cycle, firstReleaseAt: boundary - (age - 1) * cycle,
      currentDay: 100, matured: true, settled: true,
    };
  };
  const previewTickets: TicketView[] = [
    {
      id: 1024n,
      principal: t1Principal,
      unlocked: t1Unlocked,
      locked: t1Principal - t1Unlocked,
      unclaimedPrincipal: parseTokenAmount("10000", 18),
      principalClaimed: parseTokenAmount("10000", 18),
      dividendPending: parseTokenAmount("1.24", quoteDecimals),
      stakedAt: nowSec - 2 * cycle,
      firstReleaseAt: boundary - cycle,
      currentDay: 2,
      weight: (t1Principal - t1Unlocked) * BPS_DENOM,
      matured: false,
      settled: false,
    },
    {
      id: 1008n,
      principal: t2Principal,
      unlocked: t2Unlocked,
      locked: t2Principal - t2Unlocked,
      unclaimedPrincipal: parseTokenAmount("75000", 18),
      principalClaimed: 0n,
      dividendPending: parseTokenAmount("0.602", quoteDecimals),
      stakedAt: nowSec - 15 * cycle,
      firstReleaseAt: boundary - 14 * cycle,
      currentDay: 15,
      weight: (t2Principal - t2Unlocked) * BPS_DENOM,
      matured: false,
      settled: false,
    },
  ];

  const history = [
    ...previewTickets,
    settledTicket(867n, "300000", 111),
    settledTicket(730n, "200000", 132),
    settledTicket(611n, "180000", 147),
    settledTicket(502n, "120000", 160),
    settledTicket(420n, "100000", 176),
  ].sort(oldestFirst);
  const filtered = history.filter(ticket => ticketFilter === "all" || ticket.matured === (ticketFilter === "settled"));
  const ticketPageMeta = ticketWindow(filtered.length, ticketOffset, 0n);

  return {
    snapshotBlock: 0n,
    tokenPhase: isDexListed ? 3 : 0,
    tokenSymbolFromReader: "TEST",
    config: {
      floorFundBps: 5500,
      dividendFundBps: 2500,
      buybackFundBps: 1500,
      referralFundBps: 500,
      lockDays: 100,
      premiumExtraBps: 2000,
      buyIntervalSeconds: 60,
      purchaseReserveBps: 1000,
      referralGen1Bps: 1000,
      referralGen2Bps: 500,
      minStakePrincipal: parseTokenAmount("50000", 18),
      rootInviter: ZERO_ADDRESS,
    },
    premiumBps: 12000,
    poolCapBps: 100,
    paused: false,
    isPremiumEnabled: isDexListed,
    redemptionPair: ZERO_ADDRESS,
    quoteToken: ZERO_ADDRESS,
    quoteSymbol: "BNB",
    quoteDecimals,
    floorBudget: parseTokenAmount("186.42", quoteDecimals),
    dividendBudget: parseTokenAmount("14.2", quoteDecimals),
    buybackBudget: parseTokenAmount("28.36", quoteDecimals),
    referralQuoteBudget: parseTokenAmount("3.65", quoteDecimals),
    referralPool: parseTokenAmount("420000", 18),
    globalWeight: parseTokenAmount("42850000", 18) * BPS_DENOM,
    tokenDecimals: 18,
    stats: {
      totalTickets: 1024n,
      totalBindings: 168n,
      quoteBalance: parseTokenAmount("232.63", quoteDecimals),
      previewBuySpend: parseTokenAmount("2.836", quoteDecimals),
      totals: {
        locked: parseTokenAmount("68750000", 18),
        principalClaimed: parseTokenAmount("18950000", 18),
        redeemedToken: parseTokenAmount("254900", 18),
        redeemedQuote: parseTokenAmount("30.588", quoteDecimals),
        dividendPaid: parseTokenAmount("84.44", quoteDecimals),
        referralPaid: parseTokenAmount("1285000", 18),
      },
      revenue: {
        floorAllocated: parseTokenAmount("217.008", quoteDecimals),
        injectedFloor: 0n,
        dividendAllocated: parseTokenAmount("98.64", quoteDecimals),
        injectedDividend: 0n,
        buybackBurned: parseTokenAmount("297000", 18),
        buybackDistributed: parseTokenAmount("3000", 18),
        buybackSpent: parseTokenAmount("30.74", quoteDecimals),
        buybackExecutions: 36n,
        referralTokensBought: parseTokenAmount("1705000", 18),
        referralTokensFunded: 0n,
        referralTokensPaid: parseTokenAmount("1285000", 18),
        referralAllocated: parseTokenAmount("16.078", quoteDecimals),
      },
    },
    lockerCreationFee: parseTokenAmount("0.005", 18),
    triggerBnbReserve: parseTokenAmount("0.084", 18),
    nextBuybackAt: (Math.floor(nowSec / 60) + 1) * 60,
    premiumPriceX18,
    userTokenBalance: parseTokenAmount("250000", 18),
    userTokenAllowance: parseTokenAmount("500000", 18),
    userQuoteBalance: parseTokenAmount("12.5", quoteDecimals),
    userQuoteAllowance: parseTokenAmount("1000", quoteDecimals),
    userNativeBalance: parseTokenAmount("12.5", 18),
    userQuotaGenerated: t1Unlocked + t2Unlocked,
    userQuotaUsed: parseTokenAmount("10000", 18),
    userQuotaAvailable: t1Unlocked + t2Unlocked - parseTokenAmount("10000", 18),
    userDividendClaimed: parseTokenAmount("6.52", quoteDecimals),
    userReferralPending: parseTokenAmount("18500", 18),
    userReferralPaid: parseTokenAmount("42000", 18),
    userReferralClaimableNow: parseTokenAmount("18500", 18),
    userReferralIsPartial: false,
    userReferralCanClaimNow: true,
    userReferralBuySpend: 0n,
    userDirectChildCount: 6,
    userIndirectChildCount: 14,
    userInviter: ZERO_ADDRESS,
    userBindingFinalized: false,
    userIsQualifiedInviter: true,
    userNextRedeemAt: 0,
    readerTimeOffset: 0,
    snapshotTimestamp: nowSec,
    activeLockedTotal: previewTickets.reduce((sum, item) => sum + item.locked, 0n),
    activeUnclaimedTotal: previewTickets.reduce((sum, item) => sum + item.unclaimedPrincipal, 0n),
    redeemBatchUnclaimedTotal: previewTickets.reduce((sum, item) => sum + item.unclaimedPrincipal, 0n),
    activeDividendPending: previewTickets.reduce((sum, item) => sum + item.dividendPending, 0n),
    activeWeightTotal: previewTickets.reduce((sum, item) => sum + item.weight, 0n),
    userWeightShareBps: 327n,
    lockerFeeOk: true,
    portalStatus: isDexListed ? 4 : 1,
    activeTicketCount: previewTickets.length,
    tickets: previewTickets,
    claimablePrincipalIds: previewTickets.filter(item => item.unclaimedPrincipal > 0n).map(item => item.id).sort((a, b) => (a < b ? -1 : a > b ? 1 : 0)),
    claimableDividendIds: previewTickets.filter(item => item.dividendPending > 0n).map(item => item.id).sort((a, b) => (a < b ? -1 : a > b ? 1 : 0)),
    totalTicketCount: history.length,
    ticketFilter,
    pagedTickets: filtered.slice(ticketPageMeta.offset, ticketPageMeta.nextOffset),
    ticketPageMeta,
  };
}

function buildEmptyVaultSnapshot(nowSec: number): VaultSnapshot {
  return {
    snapshotBlock: 0n,
    tokenPhase: 0,
    tokenSymbolFromReader: "",
    config: {
      floorFundBps: 0,
      dividendFundBps: 0,
      buybackFundBps: 0,
      referralFundBps: 0,
      lockDays: 0,
      premiumExtraBps: 0,
      buyIntervalSeconds: 0,
      purchaseReserveBps: 0,
      referralGen1Bps: 0,
      referralGen2Bps: 0,
      minStakePrincipal: 0n,
      rootInviter: ZERO_ADDRESS,
    },
    premiumBps: 0,
    poolCapBps: 0,
    paused: false,
    isPremiumEnabled: false,
    redemptionPair: ZERO_ADDRESS,
    quoteToken: ZERO_ADDRESS,
    quoteSymbol: "",
    quoteDecimals: 18,
    floorBudget: 0n,
    dividendBudget: 0n,
    buybackBudget: 0n,
    referralQuoteBudget: 0n,
    referralPool: 0n,
    globalWeight: 0n,
    stats: null,
    tokenDecimals: 18,
    lockerCreationFee: 0n,
    triggerBnbReserve: 0n,
    nextBuybackAt: nowSec,
    premiumPriceX18: 0n,
    userTokenBalance: 0n,
    userTokenAllowance: 0n,
    userQuoteBalance: 0n,
    userQuoteAllowance: 0n,
    userNativeBalance: 0n,
    userQuotaGenerated: 0n,
    userQuotaUsed: 0n,
    userQuotaAvailable: 0n,
    userDividendClaimed: 0n,
    userReferralPending: 0n,
    userReferralPaid: 0n,
    userReferralClaimableNow: 0n,
    userReferralIsPartial: false,
    userReferralCanClaimNow: false,
    userReferralBuySpend: 0n,
    userDirectChildCount: 0,
    userIndirectChildCount: 0,
    userInviter: ZERO_ADDRESS,
    userBindingFinalized: false,
    userIsQualifiedInviter: false,
    userNextRedeemAt: 0,
    readerTimeOffset: 0,
    snapshotTimestamp: nowSec,
    activeLockedTotal: 0n,
    activeUnclaimedTotal: 0n,
    redeemBatchUnclaimedTotal: 0n,
    activeDividendPending: 0n,
    activeWeightTotal: 0n,
    userWeightShareBps: 0n,
    lockerFeeOk: false,
    portalStatus: 0,
    activeTicketCount: 0,
    tickets: [],
    claimablePrincipalIds: [],
    claimableDividendIds: [],
    pagedTickets: [],
    totalTicketCount: 0,
    ticketFilter: "all",
    ticketPageMeta: {
      snapshotBlock: 0n,
      offset: 0,
      limit: TICKETS_PAGE_SIZE,
      nextOffset: 0,
      total: 0,
      hasMore: false,
    },
  };
}

export default function PremiumLockVaultComponent(_props: VaultComponentProps) {
  const sdk = useFlapSdk();
  const { context, i18n } = sdk;
  const t = i18n.t;
  const host = readTaxVaultHostContext(context.host);
  const injectId = useId();
  // Let the host stylesheet resolve prefers-reduced-motion. Manual play is
  // still available when the user has opted out of autoplay.
  const motionPreference = useRef<HTMLSpanElement>(null);
  const [playing, setPlaying] = useState(false);
  useEffect(() => {
    const marker = motionPreference.current;
    if (!marker) return;
    const sync = () => setPlaying(marker.offsetWidth > 0);
    sync();
    const observer = typeof ResizeObserver !== "undefined" ? new ResizeObserver(sync) : undefined;
    observer?.observe(marker);
    return () => observer?.disconnect();
  }, []);
  const actionTabRefs = useRef<Record<"stake" | "redeem", HTMLButtonElement | null>>({stake: null, redeem: null});
  const [actionTab, setActionTab] = useState<"stake" | "redeem">("stake");
  const [poolFocus, setPoolFocus] = useState(-1);
  const [help, setHelp] = useState<"rules" | "quota" | null>(null);
  const [ordersOpen, setOrdersOpen] = useState(true);
  const [fundingOpen, setFundingOpen] = useState(false);
  const [expandedId, setExpandedId] = useState<bigint | null>(null);

  const readOnly = context.extraConfig?.silverReadOnly === true;
  // The PUSD99 testnet proxy still runs the ten-position implementation.
  // Its Reader reports the count but has no maximum getter.
  const activeLimit = MAX_ACTIVE_STAKES;
  const transactionScope = `${context.extraConfig?.previewFixture === true ? "demo" : "reader"}:${context.chainId}:${(context.vaultAddress || "").toLowerCase()}:${(context.tokenAddress || "").toLowerCase()}:${(context.userAddress || "").toLowerCase()}:${context.factoryAddress?.toLowerCase() ?? ""}`;
  const scopeKey = [transactionScope, readOnly,
    sdk.wallet.address?.toLowerCase(), sdk.wallet.chainId, sdk.wallet.isConnected, sdk.wallet.isWrongNetwork].join(":");
  const scopeKeyRef = useRef(scopeKey);
  scopeKeyRef.current = scopeKey;

  const mountedRef = useRef(true);
  const loadSeqRef = useRef(0);
  const pageSeqRef = useRef(0);
  const inviterSeqRef = useRef(0);
  const txTokenSeqRef = useRef(0);
  const activeTxTokenRef = useRef(0);

  const [snapshot, setSnapshot] = useState<VaultSnapshot | null>(null);
  const [usingPreviewData, setUsingPreviewData] = useState(false);
  const [loadingReader, setLoadingReader] = useState(false);
  const [readError, setReadError] = useState<string | null>(null);
  const ticketOffsetRef = useRef(0);
  const ticketFilterRef = useRef<TicketFilter>("all");
  const pagePendingRef = useRef(false);
  const [loadingPage, setLoadingPage] = useState(false);
  const [pageError, setPageError] = useState(false);
  const [nowSec, setNowSec] = useState(() => Math.floor(Date.now() / 1000));

  const [stakeInput, setStakeInput] = useState("");
  const [inviterInput, setInviterInput] = useState("");
  const [inviterRetrySeq, setInviterRetrySeq] = useState(0);
  const [inviterCheck, setInviterCheck] = useState<InviterCheckState>({
    candidate: "",
    checking: false,
    valid: null,
    reason: null,
  });
  const [redeemInput, setRedeemInput] = useState("");
  const [useUnclaimedFirst, setUseUnclaimedFirst] = useState(true);

  const [injectTarget, setInjectTarget] = useState<InjectTargetKey>("floor");
  const [injectInput, setInjectInput] = useState("");

  const [error, setError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<{ action: WriteActionKey; message: string } | null>(null);
  const [busyAction, setBusyAction] = useState<ActionBusyKey>(null);
  const [busyKind, setBusyKind] = useState<"approve" | "action" | null>(null);
  const [busyStage, setBusyStage] = useState<TxStage>(null);
  const [, changeJournal] = useState(0);
  const [waitingMarket, setWaitingMarket] = useState(false);
  const [switching, setSwitching] = useState(false);
  const switchBusyRef = useRef(false);
  const switchRef = useRef(0);
  const activityRef = useRef(0);
  const lastCycleRefreshRef = useRef("");
  const lastBuybackRefreshRef = useRef("");
  const pending = readOnly || sdk.wallet.isWrongNetwork || !sdk.wallet.isConnected || sdk.wallet.chainId !== context.chainId ||
    sdk.wallet.address?.toLowerCase() !== context.userAddress?.toLowerCase() ? [] : [...transactions.values()].filter(item => item.scope === transactionScope);
  const blocked = (action: WriteActionKey) => pending.some(tx => tx.status !== "reverted" && conflicts(tx.action, action));
  const live = useRef({ sdk, market: host.marketPhase });
  live.current = { sdk, market: host.marketPhase };

  useEffect(() => {
    const listener = () => changeJournal(n => n + 1);
    listeners.add(listener);
    listener();
    return () => { listeners.delete(listener); };
  }, []);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      activeTxTokenRef.current = 0;
      loadSeqRef.current += 1;
      pageSeqRef.current += 1;
    };
  }, []);

  const tokenDecimals = snapshot?.tokenDecimals ?? 18;
  const marketPhase = host.marketPhase;
  const dexAvailable = isActionAvailableForPhase("dex-listed", marketPhase);
  const stakePhaseAvailable = isActionAvailableForPhase("both", marketPhase);

  // Required Flap host risk status integration
  const riskLevel = host.vaultInfo?.riskLevel ?? host.taxInfo?.vaultInfo?.riskLevel ?? null;
  const riskLabel =
    riskLevel === 1
      ? t("states.riskLow")
      : riskLevel === 2
        ? t("states.riskLowMedium")
        : riskLevel === 3
          ? t("states.riskMedium")
          : riskLevel === 4
            ? t("states.riskHigh")
            : riskLevel === 0
              ? t("states.riskUnverified")
              : t("states.riskMissing");
  const riskTone =
    riskLevel === null || riskLevel === 0 || riskLevel >= 4
      ? "danger"
      : riskLevel >= 3
        ? "warning"
        : "success";

  const txErrorMessages = useMemo(
    () => ({
      userRejected: t("errors.userRejected"),
      walletDisconnected: t("errors.walletDisconnected"),
      wrongNetwork: t("errors.wrongNetwork", undefined, { chain: sdk.wallet.requiredChainLabel }),
      insufficientFunds: t("errors.insufficientFunds"),
      simulationFailed: t("errors.simulationFailed"),
      reverted: t("errors.txReverted"),
      unknown: t("errors.txFailed"),
    }),
    [sdk.wallet.requiredChainLabel, t],
  );

  const decodeContractError = useCallback(
    (err: unknown): string => {
      const hex = extractRevertHex(err);
      if (hex) {
        for (const abi of [premiumVaultAbi, oracleErrorAbi]) {
          try {
            const decoded = decodeErrorResult({ abi, data: hex });
            switch (decoded.errorName) {
              case "BelowMinStake":
                return t("errors.belowMinStake");
              case "InvalidInviter":
                return t("errors.invalidInviter");
              case "InsufficientReferralPool":
                return t("errors.insufficientReferralPool");
              case "ReferralDisabled":
                return t("errors.referralDisabled");
              case "Cooldown":
                return t("errors.cooldown");
              case "PriceDeviationExceeded":
                return t("errors.priceDeviation");
              case "InvalidPrice":
                return t("errors.invalidPrice");
              case "MarketBuyDisabled":
                return t("errors.buybackDisabled");
              case "Paused":
                return t("errors.paused");
              case "InvalidInput":
                return t("errors.invalidInput");
              case "ZeroAddress":
                return t("errors.invalidInput");
              case "InvalidReferralConfig":
                return t("errors.invalidInput");
              case "NotOwner":
                return t("errors.notOwner");
              case "Insolvent":
                return t("errors.insolvent");
              case "TransferMismatch":
                return t("errors.transferMismatch");
              case "InvalidAmount":
                return t("errors.amountRequired");
              case "NativeTransferFailed":
                return t("errors.txFailed");
              default:
                break;
            }
          } catch {
            // Try next ABI
          }
        }
      }
      const rawMessage =
        err instanceof Error
          ? err.message
          : typeof err === "string"
            ? err
            : "";
      if (rawMessage.includes("PREMIUM_READER_TIMEOUT") || rawMessage.includes("PREMIUM_SIMULATE_TIMEOUT") || rawMessage.includes("PREMIUM_PREPARE_TIMEOUT")) {
        return t("errors.rpcTimeout");
      }
      if (rawMessage.includes("PREMIUM_READER_FAILED")) return t("reader.failedBody");
      if (rawMessage.includes("PREMIUM_REVIEW")) return t("tx.review");
      if (rawMessage.includes("PREMIUM_APPROVE_FAILED")) return t("errors.simulationFailed");
      if (rawMessage.includes("PREMIUM_ORACLE_FETCH_FAILED")) {
        return t("errors.oracleFetchFailed");
      }
      if (rawMessage.includes("PREMIUM_REDEEM_UNFILLABLE")) {
        return t("redeem.unfillable");
      }
      if (rawMessage.includes("resolved-contract/wallet-unavailable")) {
        return t("errors.walletUnavailable");
      }
      if (
        rawMessage.includes("resolved-contract/wallet-or-chain-changed") ||
        rawMessage.includes("resolved-contract/context-changed")
      ) {
        return t("errors.walletChanged");
      }
      if (rawMessage.includes("resolved-contract/unapproved-raw-target")) {
        return t("errors.unapprovedTarget");
      }
      return handleTxError(err, txErrorMessages);
    },
    [activeLimit, t, txErrorMessages],
  );

  useEffect(() => {
    const id = setInterval(() => {
      setNowSec(Math.floor(Date.now() / 1000));
    }, 1000);
    return () => clearInterval(id);
  }, []);

  // Reset scope-local UI state immediately whenever account / chain / vault / token changes
  useEffect(() => {
    loadSeqRef.current += 1;
    pageSeqRef.current += 1;
    inviterSeqRef.current += 1;
    activeTxTokenRef.current = 0;
    switchRef.current += 1;
    switchBusyRef.current = false;
    setSwitching(false);
    setWaitingMarket(false);
    setStakeInput("");
    setRedeemInput("");
    setInjectInput("");
    setInjectTarget("floor");
    setInviterInput("");
    setUseUnclaimedFirst(true);
    setSnapshot(null);
    setUsingPreviewData(false);
    setReadError(null);
    setError(null);
    setActionError(null);
    ticketOffsetRef.current = 0;
    ticketFilterRef.current = "all";
    setPageError(false);
    pagePendingRef.current = false;
    setExpandedId(null);
    setActionTab("stake");
    setOrdersOpen(true);
    setFundingOpen(false);
    setPoolFocus(-1);
    setHelp(null);
    setLoadingPage(false);
    setInviterRetrySeq(0);
    setInviterCheck({ candidate: "", checking: false, valid: null, reason: null, checkError: false });
    lastCycleRefreshRef.current = "";
    lastBuybackRefreshRef.current = "";
    setBusyAction(null);
    setBusyKind(null);
    setBusyStage(null);
  }, [scopeKey]);

  const boundReaderAddr = (resolvePremiumReader(context) ?? "").toLowerCase();
  const hostBoundVaultAddr = (context.host?.vaultInfo?.vault ?? "").toLowerCase();
  const hostBoundFactoryAddr = (context.host?.vaultInfo?.vaultFactory ?? "").toLowerCase();
  const hostBoundFound = context.host?.vaultInfo?.found === true;

  const readTicketPage = useCallback(
    async (requested: number, total: number, recentTickets: TicketView[], lockDays: number, block: bigint, filter: TicketFilter) => {
      const currentSdk = live.current.sdk;
      const currentContext = currentSdk.context;
      const readerAddress = resolvePremiumReader(currentContext);
      const owner = currentContext.userAddress;
      if (!readerAddress || !owner) throw new Error("Missing Reader or ticket owner");

      const requestSeq = pageSeqRef.current;
      const readWindow = async (from: number, pageLimit: number, prevIdRef: { current: bigint | undefined }) => {
        if (!mountedRef.current || scopeKeyRef.current !== scopeKey || pageSeqRef.current !== requestSeq) {
          throw new Error("Superseded Reader request");
        }
        const { meta, items } = await readPremium(currentSdk, "userTicketsPage", [
          currentContext.vaultAddress,
          owner,
          BigInt(from),
          BigInt(pageLimit),
        ]);
        const expectedNext = Math.min(total, from + pageLimit);
        if (
          meta.total !== BigInt(total) ||
          meta.offset !== BigInt(from) ||
          meta.limit !== BigInt(pageLimit) ||
          meta.nextOffset !== BigInt(expectedNext) ||
          meta.hasMore !== (meta.nextOffset < meta.total) ||
          items.length !== Number(meta.nextOffset - meta.offset)
        ) {
          throw new Error("Reader ticket window changed");
        }
        const mapped = items.map((item) => {
          if (prevIdRef.current !== undefined && item.id <= prevIdRef.current) {
            throw new Error("Reader ticket order changed");
          }
          prevIdRef.current = item.id;
          if (item.record.owner.toLowerCase() !== owner.toLowerCase()) {
            throw new Error("Reader ticket owner changed");
          }
          return mapReaderTicket(item, lockDays, Number(meta.snapshotTimestamp), releaseCycleSeconds(currentContext.chainId));
        });
        return { mapped, snapshotBlock: meta.snapshotBlock };
      };

      if (total === 0) {
        return { pagedTickets: [] as TicketView[], ticketPageMeta: ticketWindow(0, 0, block) };
      }

      // Default "all" filter: 1-to-1 paginated read from AnchorVaultReader.userTicketsPage.
      if (filter === "all") {
        const ticketPageMeta = ticketWindow(total, requested, block);
        const { mapped, snapshotBlock } = await readWindow(ticketPageMeta.offset, ticketPageMeta.limit, { current: undefined });
        ticketPageMeta.snapshotBlock = snapshotBlock;
        return { pagedTickets: mapped, ticketPageMeta };
      }

      // When total <= 50, AnchorVaultReader.userSummary already returned every user ticket in recentTickets.
      if (recentTickets.length === total) {
        const filtered = recentTickets.filter((ticket) => (filter === "open" ? !ticket.matured : ticket.matured));
        const ticketPageMeta = ticketWindow(filtered.length, requested, block);
        return {
          pagedTickets: filtered.slice(ticketPageMeta.offset, ticketPageMeta.nextOffset),
          ticketPageMeta,
        };
      }

      // For accounts with > 50 total tickets, scan pages of 50 from AnchorVaultReader.userTicketsPage.
      const prevIdRef = { current: undefined as bigint | undefined };
      const allMatched: TicketView[] = [];
      let latestBlock = block;
      for (let cursor = 0; cursor < total; cursor += 50) {
        const { mapped, snapshotBlock } = await readWindow(cursor, 50, prevIdRef);
        latestBlock = snapshotBlock;
        for (const item of mapped) {
          if (filter === "open" ? !item.matured : item.matured) {
            allMatched.push(item);
          }
        }
      }
      const ticketPageMeta = ticketWindow(allMatched.length, requested, latestBlock);
      return {
        pagedTickets: allMatched.slice(ticketPageMeta.offset, ticketPageMeta.nextOffset),
        ticketPageMeta,
      };
    },
    [boundReaderAddr, scopeKey],
  );

  const loadData = useCallback(
    async (): Promise<VaultSnapshot | null> => {
      const capturedScope = scopeKey;
      if (scopeKeyRef.current !== capturedScope) return null;
      const currentSdk = live.current.sdk;
      const currentContext = currentSdk.context;
      const seq = ++loadSeqRef.current;
      pageSeqRef.current += 1;
      const currentNow = Math.floor(Date.now() / 1000);
      pagePendingRef.current = false;
      setLoadingPage(false);
      const targetOffset = ticketOffsetRef.current;
      const ticketFilter = ticketFilterRef.current;

      const hasVaultAddress =
        isValidAddress(currentContext.vaultAddress) &&
        currentContext.vaultAddress.toLowerCase() !== ZERO_ADDRESS.toLowerCase();

      if (currentContext.extraConfig?.previewFixture === true && !readOnly) {
        if (!mountedRef.current || scopeKeyRef.current !== capturedScope || loadSeqRef.current !== seq) {
          return null;
        }
        const previewSnap = buildPreviewSnapshot(marketPhase !== "internal-market", currentNow, currentContext.chainId, targetOffset, ticketFilter);
        setPageError(false);
        setSnapshot(previewSnap);
        setUsingPreviewData(true);
        setReadError(null);
        setLoadingReader(false);
        return previewSnap;
      }

      setUsingPreviewData(false);
      setLoadingReader(true);

      try {
        const readerAddress = resolvePremiumReader(currentContext);
        const hostVault = currentContext.host?.vaultInfo;
        if (hostVault?.found && ((hostVault.vault && hostVault.vault.toLowerCase() !== currentContext.vaultAddress.toLowerCase()) ||
            (hostVault.vaultFactory && hostVault.vaultFactory.toLowerCase() !== currentContext.factoryAddress?.toLowerCase()))) {
          throw new Error("Vault and host binding disagree");
        }
        if (!hasVaultAddress || !readerAddress) {
          throw new Error("Missing Reader or vault binding.");
        }

        const [globalRaw, metaRaw] = await Promise.all([
          readPremium(currentSdk, "globalSummary", [currentContext.vaultAddress]),
          readPremium(currentSdk, "vaultMeta", [currentContext.vaultAddress]),
        ]);

        if (!mountedRef.current || scopeKeyRef.current !== capturedScope || loadSeqRef.current !== seq) return null;
        if (!currentContext.tokenAddress || globalRaw.taxToken.toLowerCase() !== currentContext.tokenAddress.toLowerCase() ||
            metaRaw.taxToken.toLowerCase() !== globalRaw.taxToken.toLowerCase() ||
            metaRaw.quoteToken.toLowerCase() !== globalRaw.quoteToken.toLowerCase() ||
            metaRaw.quoteDecimals !== globalRaw.quoteDecimals || globalRaw.blockTimestamp <= 0n ||
            !metaRaw.taxTokenSymbol.trim() || !metaRaw.quoteSymbol.trim()) {
          throw new Error("Reader asset metadata does not match the vault");
        }
        let userTokenBalance = 0n;
        let userTokenAllowance = 0n;
        let userQuoteBalance = 0n;
        let userQuoteAllowance = 0n;
        let userNativeBalance = 0n;
        let userQuotaGenerated = 0n;
        let userQuotaUsed = 0n;
        let userQuotaAvailable = 0n;
        let userPrincipalClaimed = 0n;
        let userDividendClaimed = 0n;
        let userReferralPending = 0n;
        let userReferralPaid = 0n;
        let userReferralClaimableNow = 0n;
        let userReferralIsPartial = false;
        let userReferralCanClaimNow = false;
        let userReferralBuySpend = 0n;
        let userDirectChildCount = 0;
        let userIndirectChildCount = 0;
        let userInviter: Address = ZERO_ADDRESS;
        let userBindingFinalized = false;
        let userIsQualifiedInviter = false;
        let userNextRedeemAt = 0;
        let activeLockedTotal = 0n;
        let activeUnclaimedTotal = 0n;
        let redeemBatchUnclaimedTotal = 0n;
        let activeDividendPending = 0n;
        let activeWeightTotal = 0n;
        let userWeightShareBps = 0n;
        let activeTicketCount = 0;
        let totalTicketCount = 0;
        let activeTickets: TicketView[] = [];
        let claimablePrincipalIds: bigint[] = [];
        let claimableDividendIds: bigint[] = [];
        let pagedTickets: TicketView[] = [];
        let ticketPageMeta: TicketPageMeta = {
          snapshotBlock: globalRaw.blockNumber,
          offset: 0,
          limit: TICKETS_PAGE_SIZE,
          nextOffset: 0,
          total: 0,
          hasMore: false,
        };

        const lockDays = Number(globalRaw.config.lockDays);
        const chainNow = Number(globalRaw.blockTimestamp);
        const readerTimeOffset = chainNow - Math.floor(Date.now() / 1000);

        if (currentContext.userAddress) {
          const [userSummaryTuple, referralPreviewRaw] = await Promise.all([
            readPremium(currentSdk, "userSummary", [currentContext.vaultAddress, currentContext.userAddress]),
            readPremium(currentSdk, "userReferralPreview", [currentContext.vaultAddress, currentContext.userAddress]),
          ]);

          if (!mountedRef.current || scopeKeyRef.current !== capturedScope || loadSeqRef.current !== seq) return null;
          const [uSum, uRecentRaw] = userSummaryTuple;
          const expectedRecentLen = Math.min(Number(uSum.totalTicketCount), 50);
          if (
            uRecentRaw.length !== expectedRecentLen ||
            uSum.activeTicketCount > uSum.totalTicketCount ||
            new Set(uRecentRaw.map(item => item.id)).size !== uRecentRaw.length ||
            uRecentRaw.some(item => item.record.owner.toLowerCase() !== currentContext.userAddress!.toLowerCase())
          ) {
            throw new Error("Reader recent ticket list is inconsistent");
          }
          activeLockedTotal = uSum.activeLockedTotal;
          activeUnclaimedTotal = uSum.totalUnclaimedPrincipal;
          activeDividendPending = uSum.activeDividendPending;
          activeWeightTotal = uSum.activeWeightTotal;
          userWeightShareBps = uSum.userWeightShareBps;
          userTokenBalance = uSum.walletTokenBalance;
          userTokenAllowance = uSum.tokenAllowance;
          userQuoteBalance = uSum.walletQuoteBalance;
          userQuoteAllowance = uSum.quoteAllowance;
          userNativeBalance = uSum.walletNativeBalance;
          userQuotaGenerated = uSum.totalQuotaGenerated;
          userQuotaUsed = uSum.totalQuotaUsed;
          userQuotaAvailable = uSum.totalQuotaRemaining;
          userPrincipalClaimed = uSum.stats.principalClaimed;
          userDividendClaimed = uSum.stats.dividendPaid;
          userReferralPending = uSum.referralPending;
          userReferralPaid = uSum.stats.referralPaid;
          userReferralClaimableNow = referralPreviewRaw.referralClaimableNow;
          userReferralIsPartial = referralPreviewRaw.isPartialClaim;
          userReferralCanClaimNow = referralPreviewRaw.canClaimNow;
          userReferralBuySpend = 0n;
          userDirectChildCount = Number(uSum.directChildCount);
          if (userDirectChildCount > 0 && Number(globalRaw.config.referralFundBps) > 0) {
            let childOffset = 0n;
            const visited = new Set<string>();
            const childPageLimit = 50n;
            while (childOffset < uSum.directChildCount) {
              if (!mountedRef.current || scopeKeyRef.current !== capturedScope || loadSeqRef.current !== seq) return null;
              const childPage = await readPremium(currentSdk, "directChildrenPage", [currentContext.vaultAddress, currentContext.userAddress, childOffset, childPageLimit]);
              if (childPage.meta.total !== uSum.directChildCount || childPage.meta.nextOffset > uSum.directChildCount ||
                  childPage.meta.hasMore !== (childPage.meta.nextOffset < uSum.directChildCount) ||
                  childPage.meta.nextOffset !== childOffset + BigInt(childPage.items.length) || !childPage.items.length) {
                throw new Error("Reader direct child page changed");
              }
              childOffset = childPage.meta.nextOffset;
              const directChildren = childPage.items.map(item => item.child);
              for (const child of directChildren) {
                if (visited.has(child.toLowerCase())) throw new Error("Duplicate Reader child");
                visited.add(child.toLowerCase());
              }
              const chunkSize = 10;
              for (let start = 0; start < directChildren.length; start += chunkSize) {
                if (!mountedRef.current || scopeKeyRef.current !== capturedScope || loadSeqRef.current !== seq) return null;
                const slice = directChildren.slice(start, start + chunkSize);
                const subPages = await Promise.all(
                  slice.map((childAddr) =>
                    readPremium(currentSdk, "directChildrenPage", [currentContext.vaultAddress, childAddr, 0n, 1n]),
                  ),
                );
                for (const sub of subPages) {
                  userIndirectChildCount += Number(sub.meta.total);
                }
              }
            }
          }
          if (!mountedRef.current || scopeKeyRef.current !== capturedScope || loadSeqRef.current !== seq) return null;
          userInviter = uSum.inviter;
          userBindingFinalized = uSum.bindingFinalized;
          userIsQualifiedInviter = uSum.isQualifiedInviter;
          userNextRedeemAt = Number(uSum.nextRedeemAt);
          activeTicketCount = Number(uSum.activeTicketCount);
          totalTicketCount = Number(uSum.totalTicketCount);

          activeTickets = [...uRecentRaw]
            .map((item) => mapReaderTicket(item, lockDays, chainNow, releaseCycleSeconds(currentContext.chainId)))
            .sort(oldestFirst);
          if (!uSum.hasMoreTickets) {
            activeTicketCount = activeTickets.filter((item) => !item.matured).length;
          } else {
            // AnchorVaultReader.userSummary aggregates only the most recent 50 tickets;
            // paginate older tickets [0 .. total - 50) via userTicketsPage for exact full-account totals.
            const olderTotal = totalTicketCount - uRecentRaw.length;
            const olderOffsets: bigint[] = [];
            for (let off = 0; off < olderTotal; off += 50) {
              olderOffsets.push(BigInt(off));
            }
            const olderTickets: TicketView[] = [];
            const olderChunkSize = 5;
            for (let start = 0; start < olderOffsets.length; start += olderChunkSize) {
              if (!mountedRef.current || scopeKeyRef.current !== capturedScope || loadSeqRef.current !== seq) return null;
              const slice = olderOffsets.slice(start, start + olderChunkSize);
              const pages = await Promise.all(
                slice.map((off) => {
                  const pageLim = off + 50n > BigInt(olderTotal) ? BigInt(olderTotal) - off : 50n;
                  return readPremium(currentSdk, "userTicketsPage", [
                    currentContext.vaultAddress,
                    currentContext.userAddress as Address,
                    off,
                    pageLim,
                  ]);
                }),
              );
              for (let idx = 0; idx < pages.length; idx++) {
                const oPage = pages[idx];
                const expectedOff = slice[idx];
                const expectedLim = expectedOff + 50n > BigInt(olderTotal) ? BigInt(olderTotal) - expectedOff : 50n;
                if (
                  oPage.meta.total !== uSum.totalTicketCount ||
                  oPage.meta.offset !== expectedOff ||
                  BigInt(oPage.items.length) !== expectedLim
                ) {
                  throw new Error("Reader older ticket page changed");
                }
                for (const item of oPage.items) {
                  olderTickets.push(mapReaderTicket(item, lockDays, chainNow, releaseCycleSeconds(currentContext.chainId)));
                }
              }
            }
            const allAccountTickets = [...olderTickets, ...activeTickets];
            activeTicketCount = allAccountTickets.filter((item) => !item.matured).length;
            activeLockedTotal = allAccountTickets.reduce((sum, item) => sum + item.locked, 0n);
            activeWeightTotal = allAccountTickets.reduce((sum, item) => sum + item.weight, 0n);
            userWeightShareBps = globalRaw.globalWeight > 0n && activeWeightTotal > 0n
              ? (activeWeightTotal * BPS_DENOM) / globalRaw.globalWeight
              : 0n;
            const first50Claimable = allAccountTickets
              .filter((item) => item.unclaimedPrincipal > 0n)
              .sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0))
              .slice(0, 50);
            redeemBatchUnclaimedTotal = first50Claimable.reduce((sum, item) => sum + item.unclaimedPrincipal, 0n);
          }

          if (uSum.totalTicketCount > 0n) {
            const allPrincipalIds: bigint[] = [];
            const allDividendIds: bigint[] = [];
            let claimablePrincipalSum = 0n;
            let claimableDividendSum = 0n;
            const claimOffsets: bigint[] = [];
            for (let off = 0n; off < uSum.totalTicketCount; off += 50n) {
              claimOffsets.push(off);
            }
            const claimChunkSize = 5;
            for (let start = 0; start < claimOffsets.length; start += claimChunkSize) {
              if (!mountedRef.current || scopeKeyRef.current !== capturedScope || loadSeqRef.current !== seq) return null;
              const slice = claimOffsets.slice(start, start + claimChunkSize);
              const pages = await Promise.all(
                slice.map((off) =>
                  readPremium(currentSdk, "claimableTicketIdsPage", [
                    currentContext.vaultAddress,
                    currentContext.userAddress as Address,
                    off,
                    50n,
                  ]),
                ),
              );
              for (let idx = 0; idx < pages.length; idx++) {
                const cPage = pages[idx];
                const expectedOffset = slice[idx];
                const expectedNext = expectedOffset + 50n > uSum.totalTicketCount ? uSum.totalTicketCount : expectedOffset + 50n;
                if (
                  cPage.meta.total !== uSum.totalTicketCount ||
                  cPage.meta.offset !== expectedOffset ||
                  cPage.meta.nextOffset !== expectedNext ||
                  cPage.meta.hasMore !== (expectedNext < uSum.totalTicketCount)
                ) {
                  throw new Error("Reader claimable ticket page changed");
                }
                allPrincipalIds.push(...cPage.principalIds);
                allDividendIds.push(...cPage.dividendIds);
                claimablePrincipalSum += cPage.claimablePrincipalTotal;
                claimableDividendSum += cPage.claimableDividendTotal;
              }
            }
            claimablePrincipalIds = allPrincipalIds;
            claimableDividendIds = allDividendIds;
            activeUnclaimedTotal = claimablePrincipalSum;
            activeDividendPending = claimableDividendSum;
            if (!uSum.hasMoreTickets || allPrincipalIds.length <= 50) {
              redeemBatchUnclaimedTotal = claimablePrincipalSum;
            }
          }

          ({ pagedTickets, ticketPageMeta } = await readTicketPage(
            targetOffset, totalTicketCount, activeTickets, lockDays, globalRaw.blockNumber, ticketFilter,
          ));
        }

        if (!mountedRef.current || scopeKeyRef.current !== capturedScope || loadSeqRef.current !== seq) {
          return null;
        }

        const nextSnapshot: VaultSnapshot = {
          snapshotBlock: globalRaw.blockNumber,
          tokenPhase: Number(metaRaw.tokenPhase),
          tokenSymbolFromReader: metaRaw.taxTokenSymbol,
          portalStatus: Number(metaRaw.portalStatus),
          lockerFeeOk: globalRaw.lockerFeeOk,
          readerTimeOffset,
          snapshotTimestamp: chainNow,
          config: {
            floorFundBps: Number(globalRaw.config.floorFundBps),
            dividendFundBps: Number(globalRaw.config.dividendFundBps),
            buybackFundBps: Number(globalRaw.config.buybackFundBps),
            referralFundBps: Number(globalRaw.config.referralFundBps),
            lockDays,
            premiumExtraBps: Number(globalRaw.config.premiumExtraBps),
            buyIntervalSeconds: Number(globalRaw.config.buyIntervalSeconds),
            purchaseReserveBps: Number(globalRaw.config.purchaseReserveBps),
            referralGen1Bps: Number(globalRaw.config.referralGen1Bps),
            referralGen2Bps: Number(globalRaw.config.referralGen2Bps),
            minStakePrincipal: globalRaw.config.minStakePrincipal,
            rootInviter: globalRaw.config.rootInviter,
          },
          premiumBps: Number(globalRaw.premiumBps),
          poolCapBps: Number(globalRaw.poolCapBps),
          paused: globalRaw.paused,
          isPremiumEnabled: globalRaw.premiumEnabled,
          redemptionPair: globalRaw.redemptionPair,
          quoteToken: globalRaw.quoteToken,
          quoteSymbol: metaRaw.quoteSymbol,
          quoteDecimals: Number(globalRaw.quoteDecimals),
          floorBudget: globalRaw.floorBudget,
          dividendBudget: globalRaw.dividendBudget,
          buybackBudget: globalRaw.buybackBudget,
          referralQuoteBudget: 0n,
          referralPool: globalRaw.referralPool,
          globalWeight: globalRaw.globalWeight,
          stats: globalRaw,
          tokenDecimals: Number(metaRaw.taxTokenDecimals),
          lockerCreationFee: globalRaw.lockerFeeOk ? globalRaw.lockerCreationFee : 0n,
          triggerBnbReserve: globalRaw.refill.triggerBnbReserve,
          nextBuybackAt: globalRaw.automation.pending ? Number(globalRaw.automation.pendingAfter) : 0,
          premiumPriceX18: metaRaw.spotAnchorPriceX18,
          userTokenBalance,
          userTokenAllowance,
          userQuoteBalance,
          userQuoteAllowance,
          userNativeBalance,
          userQuotaGenerated,
          userQuotaUsed,
          userQuotaAvailable,
          userPrincipalClaimed,
          injectedTotal: globalRaw.revenue.injectedFloor + globalRaw.revenue.injectedDividend +
            globalRaw.revenue.injectedBuyback,
          triggerFunded: globalRaw.refill.triggerBnbFunded,
          referralFunded: globalRaw.revenue.referralTokensFunded,
          userDividendClaimed,
          userReferralPending,
          userReferralPaid,
          userReferralClaimableNow,
          userReferralIsPartial,
          userReferralCanClaimNow,
          userReferralBuySpend,
          userDirectChildCount,
          userIndirectChildCount,
          userInviter,
          userBindingFinalized,
          userIsQualifiedInviter,
          userNextRedeemAt,
          activeLockedTotal,
          activeUnclaimedTotal,
          redeemBatchUnclaimedTotal,
          activeDividendPending,
          activeWeightTotal,
          userWeightShareBps,
          activeTicketCount,
          tickets: activeTickets,
          claimablePrincipalIds,
          claimableDividendIds,
          ticketFilter,
          totalTicketCount,
          pagedTickets,
          ticketPageMeta,
        };

        ticketOffsetRef.current = ticketPageMeta.offset;
        setPageError(false);
        // The previous interval tick may predate the clock sample used by this snapshot.
        setNowSec(Math.floor(Date.now() / 1000));
        setSnapshot(nextSnapshot);
        setReadError(null);
        setLoadingReader(false);
        // Automatically clear any stalled confirmed_syncing tx once background/manual Reader poll catches up
        if (activeTxTokenRef.current === 0) {
          for (const tx of [...transactions.values()]) {
            if (tx.scope === transactionScope && tx.status === "confirmed_syncing" && readerCaughtUp(tx, nextSnapshot)) {
              saveTransaction(tx);
              if (tx.kind === "action") {
                if (nextSnapshot.isPremiumEnabled && live.current.market !== "dex-listed") setWaitingMarket(true);
                live.current.sdk.notify.success(t(tx.message));
              }
            }
          }
        }
        return nextSnapshot;
      } catch {
        if (!mountedRef.current || scopeKeyRef.current !== capturedScope || loadSeqRef.current !== seq) {
          return null;
        }
        // Strictly forbidden: NEVER silently fall back to fake preview data or scattered Vault/Token reads!
        setReadError(t("reader.failedBody"));
        setLoadingReader(false);
        return null;
      }
    },
    [
      boundReaderAddr,
      hostBoundFactoryAddr,
      hostBoundFound,
      hostBoundVaultAddr,
      readOnly,
      marketPhase,
      readTicketPage,
      scopeKey,
      t,
      transactionScope,
    ],
  );

  const handleTicketPageChange = useCallback(
    async (requested: number, filter: TicketFilter = ticketFilterRef.current) => {
      const capturedScope = scopeKey;
      if (!snapshot || scopeKeyRef.current !== capturedScope || pagePendingRef.current) return;
      if (!usingPreviewData && (!context.userAddress || activeTxTokenRef.current !== 0)) return;
      const switching = filter !== snapshot.ticketFilter;
      const offset = switching ? 0 : requested;
      if (!switching && (!Number.isSafeInteger(offset) || offset % TICKETS_PAGE_SIZE !== 0 ||
          offset < 0 || offset >= snapshot.ticketPageMeta.total || offset === snapshot.ticketPageMeta.offset)) return;

      // A slow background refresh must not replace a page chosen afterwards.
      loadSeqRef.current += 1;
      const pSeq = ++pageSeqRef.current;
      const current = () => mountedRef.current && scopeKeyRef.current === capturedScope && pageSeqRef.current === pSeq;
      pagePendingRef.current = true;
      setLoadingPage(true);
      setLoadingReader(false);
      try {
        const { pagedTickets, ticketPageMeta } = usingPreviewData
          ? buildPreviewSnapshot(marketPhase !== "internal-market", Math.floor(Date.now() / 1000), context.chainId, offset, filter)
          : await readTicketPage(offset, snapshot.totalTicketCount, snapshot.tickets, snapshot.config.lockDays, snapshot.snapshotBlock, filter);
        if (!current()) return;
        ticketOffsetRef.current = ticketPageMeta.offset;
        ticketFilterRef.current = filter;
        setExpandedId(null);
        setPageError(false);
        setSnapshot(prev => prev ? { ...prev, pagedTickets, ticketPageMeta, ticketFilter: filter } : prev);
      } catch {
        if (current()) setPageError(true);
      } finally {
        if (current()) {
          pagePendingRef.current = false;
          setLoadingPage(false);
        }
      }
    },
    [context.chainId, context.userAddress, marketPhase, readTicketPage, scopeKey, snapshot, usingPreviewData],
  );

  useEffect(() => {
    if (activeTxTokenRef.current === 0 && !pagePendingRef.current) void loadData();
    const timer = setInterval(() => {
      if (activeTxTokenRef.current === 0 && !pagePendingRef.current) void loadData();
    }, 20_000);
    return () => clearInterval(timer);
  }, [loadData]);

  // Trigger an automatic Reader refresh shortly after a release cycle or scheduled buyback window crosses
  useEffect(() => {
    if (!snapshot || usingPreviewData || activeTxTokenRef.current !== 0 || pagePendingRef.current) return;
    const estChainNow = nowSec + snapshot.readerTimeOffset;
    const cycle = releaseCycleSeconds(context.chainId);
    const tzOffset = context.chainId === 97 ? 0 : 8 * 3600;
    const snapBucket = Math.floor((snapshot.snapshotTimestamp + tzOffset) / cycle);
    const liveBucket = Math.floor((estChainNow + tzOffset) / cycle);
    if (liveBucket > snapBucket) {
      const key = `${scopeKey}:cycle:${liveBucket}`;
      if (lastCycleRefreshRef.current !== key) {
        lastCycleRefreshRef.current = key;
        const timer = setTimeout(() => {
          if (mountedRef.current && scopeKeyRef.current === scopeKey && activeTxTokenRef.current === 0 && !pagePendingRef.current) {
            void loadData();
          }
        }, 2_000);
        return () => clearTimeout(timer);
      }
    }
    if (snapshot.nextBuybackAt > 0 && estChainNow >= snapshot.nextBuybackAt) {
      const key = `${scopeKey}:buyback:${snapshot.nextBuybackAt}`;
      if (lastBuybackRefreshRef.current !== key) {
        lastBuybackRefreshRef.current = key;
        const timer = setTimeout(() => {
          if (mountedRef.current && scopeKeyRef.current === scopeKey && activeTxTokenRef.current === 0 && !pagePendingRef.current) {
            void loadData();
          }
        }, 4_000);
        return () => clearTimeout(timer);
      }
    }
  }, [context.chainId, loadData, nowSec, scopeKey, snapshot, usingPreviewData]);

  useEffect(() => {
    if (dexAvailable) setWaitingMarket(false);
  }, [dexAvailable]);

  const hasSnapshotForInviter = snapshot !== null;
  const inviterReferralEnabled = (snapshot?.config.referralFundBps ?? 0) > 0;
  const inviterBindingFinalized = snapshot?.userBindingFinalized ?? false;
  const inviterRootAddr = (snapshot?.config.rootInviter ?? ZERO_ADDRESS).toLowerCase();
  const inviterReaderAddr = (resolvePremiumReader(context) ?? "").toLowerCase();
  const inviterVaultAddr = (context.vaultAddress ?? "").toLowerCase();
  const inviterUserAddr = (context.userAddress ?? "").toLowerCase();

  // Real-time inviter pre-validation via PremiumReader.checkInviter
  // Depends only on primitive keys so 20s polling, page flips, and stake submission never re-trigger checking loops.
  useEffect(() => {
    const seq = ++inviterSeqRef.current;
    const trimmed = inviterInput.trim();
    if (
      usingPreviewData ||
      !hasSnapshotForInviter ||
      !inviterReferralEnabled ||
      inviterBindingFinalized ||
      !inviterUserAddr ||
      (inviterRootAddr !== ZERO_ADDRESS.toLowerCase() &&
        inviterRootAddr === inviterUserAddr) ||
      !inviterReaderAddr ||
      !inviterVaultAddr ||
      !trimmed ||
      trimmed.toLowerCase() === ZERO_ADDRESS.toLowerCase() ||
      !isValidAddress(trimmed)
    ) {
      setInviterCheck({ candidate: trimmed, checking: false, valid: null, reason: null });
      return;
    }

    const capturedScope = scopeKeyRef.current;
    setInviterCheck({ candidate: trimmed, checking: true, valid: null, reason: null });

    const timer = setTimeout(() => {
      const currentSdk = live.current.sdk;
      const currentOwner = currentSdk.context.userAddress;
      if (!currentOwner) return;
      void readPremium(currentSdk, "checkInviter", [currentSdk.context.vaultAddress, currentOwner as Address, trimmed as Address])
        .then((res) => {
          if (!mountedRef.current || scopeKeyRef.current !== capturedScope || inviterSeqRef.current !== seq) {
            return;
          }
          if (res.alreadyFinalized) {
            setInviterCheck({ candidate: trimmed, checking: false, valid: null, reason: null, checkError: false });
            return;
          }
          const reason = res.candidateValid
            ? null
            : res.isSelf
              ? "self"
              : res.userIsRoot
                ? "userIsRoot"
                : "unqualified";
          setInviterCheck({
            candidate: trimmed,
            checking: false,
            valid: res.candidateValid,
            reason,
            checkError: false,
          });
        })
        .catch(() => {
          if (!mountedRef.current || scopeKeyRef.current !== capturedScope || inviterSeqRef.current !== seq) {
            return;
          }
          setInviterCheck({ candidate: trimmed, checking: false, valid: null, reason: null, checkError: true });
        });
    }, 250);

    return () => {
      clearTimeout(timer);
      inviterSeqRef.current += 1;
    };
  }, [
    context.chainId,
    hasSnapshotForInviter,
    inviterBindingFinalized,
    inviterInput,
    inviterReaderAddr,
    inviterReferralEnabled,
    inviterRetrySeq,
    inviterRootAddr,
    inviterUserAddr,
    inviterVaultAddr,
    usingPreviewData,
  ]);

  const active = snapshot ?? buildEmptyVaultSnapshot(nowSec);
  const hasRealSnapshot = usingPreviewData || snapshot !== null;
  const tokenSymbol = active.tokenSymbolFromReader;
  const hasAccount = usingPreviewData || Boolean(context.userAddress);
  const isNativeQuote = active.quoteToken.toLowerCase() === ZERO_ADDRESS.toLowerCase();
  const buybackEnabled = active.config.buybackFundBps > 0;
  const referralEnabled = active.config.referralFundBps > 0;
  const userIsRootInviter =
    Boolean(context.userAddress) &&
    active.config.rootInviter.toLowerCase() !== ZERO_ADDRESS.toLowerCase() &&
    context.userAddress!.toLowerCase() === active.config.rootInviter.toLowerCase();
  const inviterPlaceholder = t(active.config.rootInviter.toLowerCase() !== ZERO_ADDRESS.toLowerCase()
    ? "stake.inviterDefaultRoot" : "stake.inviterPlaceholder");
  const premiumPct = active.premiumBps / 100;
  const effectiveDexEnabled = active.isPremiumEnabled && (readOnly ? active.portalStatus === 4 : dexAvailable);

  // Reset injectTarget cleanly if vault switch hides the previously selected tab
  useEffect(() => {
    const allowed: InjectTargetKey[] = ["floor", "dividend"];
    if (buybackEnabled) allowed.push("buyback");
    if (referralEnabled) allowed.push("referral");
    if (buybackEnabled && !isNativeQuote) allowed.push("trigger");
    if (!allowed.includes(injectTarget)) {
      setInjectTarget("floor");
      setInjectInput("");
    }
  }, [buybackEnabled, injectTarget, isNativeQuote, referralEnabled]);

  const injectDecimals = injectTarget === "trigger" ? 18 : injectTarget === "referral" ? tokenDecimals : active.quoteDecimals;
  const parsedStakeAmount = useMemo(() => safeParseUnits(stakeInput, tokenDecimals), [stakeInput, tokenDecimals]);
  const parsedRedeemAmount = useMemo(() => safeParseUnits(redeemInput, tokenDecimals), [redeemInput, tokenDecimals]);
  const parsedInjectAmount = useMemo(
    () => safeParseUnits(injectInput, injectDecimals),
    [injectInput, injectDecimals],
  );

  const totalUnclaimedPrincipal = active.activeUnclaimedTotal;
  const redeemBatchUnclaimed = active.redeemBatchUnclaimedTotal;
  const totalClaimableDividends = active.activeDividendPending;
  const totalMyWeight = active.activeWeightTotal;
  const mySharePct = (Number(active.userWeightShareBps) / 100).toFixed(2);

  // PremiumLockerSchedule allocates leftover basis points to the first release.
  const periods = BigInt(Math.max(1, active.config.lockDays));
  const cycleBps = BPS_DENOM / periods;
  const firstBps = BPS_DENOM - (periods - 1n) * cycleBps;
  const firstReleaseEstimate = (parsedStakeAmount * firstBps) / BPS_DENOM;
  const dailyReleaseEstimate = (parsedStakeAmount * cycleBps) / BPS_DENOM;

  const redeemWalletNeeded = useMemo(() => {
    if (!useUnclaimedFirst) return parsedRedeemAmount;
    return parsedRedeemAmount > redeemBatchUnclaimed ? parsedRedeemAmount - redeemBatchUnclaimed : 0n;
  }, [parsedRedeemAmount, redeemBatchUnclaimed, useUnclaimedFirst]);

  // Indicative only. The signed Reader quote at submission still determines the fill.
  const sale = useMemo(() => {
    const principal = useUnclaimedFirst ? redeemBatchUnclaimed : 0n;
    const funds = active.userTokenBalance + principal;
    const quota = active.userQuotaAvailable;
    const available = funds < quota ? funds : quota;
    const rate = active.premiumPriceX18 * 10n ** BigInt(active.quoteDecimals);
    const scale = ONE_E18 * 10n ** BigInt(tokenDecimals);
    const poolLimit = rate > 0n ? active.floorBudget * scale / rate : available;
    const limit = active.floorBudget === 0n ? 0n : poolLimit < available ? poolLimit : available;
    const fill = parsedRedeemAmount < limit ? parsedRedeemAmount : limit;
    const fromPrincipal = fill < principal ? fill : principal;
    return {
      limit, fromPrincipal, fromWallet: fill - fromPrincipal,
      quote: fill * rate / scale,
      poolLimited: limit < available && parsedRedeemAmount > limit,
    };
  }, [useUnclaimedFirst, redeemBatchUnclaimed, active.userTokenBalance, active.userQuotaAvailable,
    active.premiumPriceX18, active.quoteDecimals, active.floorBudget, tokenDecimals, parsedRedeemAmount]);

  const cooldownRemainingSec = Math.max(0, active.userNextRedeemAt - (nowSec + active.readerTimeOffset));

  const injectWalletBalance =
    injectTarget === "trigger"
      ? active.userNativeBalance
      : injectTarget === "referral"
        ? active.userTokenBalance
        : isNativeQuote
          ? active.userNativeBalance
          : active.userQuoteBalance;

  const stakeNeedsApproval =
    !usingPreviewData && hasRealSnapshot && parsedStakeAmount > 0n && active.userTokenAllowance < parsedStakeAmount;
  const redeemNeedsApproval =
    !usingPreviewData && hasRealSnapshot && redeemWalletNeeded > 0n && active.userTokenAllowance < redeemWalletNeeded;
  const injectNeedsApproval =
    !usingPreviewData &&
    hasRealSnapshot &&
    parsedInjectAmount > 0n &&
    (injectTarget === "referral"
      ? active.userTokenAllowance < parsedInjectAmount
      : !isNativeQuote && injectTarget !== "trigger" && active.userQuoteAllowance < parsedInjectAmount);

  // Per-entry pre-flight validation messages (prevents clickable dead-end buttons)
  const stakeBlockError = useMemo(() => {
    if (!hasRealSnapshot || (!usingPreviewData && !context.userAddress)) return null;
    if (active.activeTicketCount >= activeLimit) {
      return t("errors.maxActiveStakes", undefined, { max: activeLimit });
    }
    if (parsedStakeAmount <= 0n) return null;
    if (active.config.minStakePrincipal > 0n && parsedStakeAmount < active.config.minStakePrincipal) {
      return t("errors.belowMinStake");
    }
    if (parsedStakeAmount > active.userTokenBalance) {
      return t("stake.insufficientToken");
    }
    if (!active.lockerFeeOk) return t("reader.feeUnknown");
    if (active.lockerCreationFee > 0n && active.userNativeBalance < active.lockerCreationFee) {
      return t("stake.insufficientFeeBnb");
    }
    const trimmedInv = inviterInput.trim();
    if (
      referralEnabled &&
      !userIsRootInviter &&
      !active.userBindingFinalized &&
      trimmedInv &&
      trimmedInv.toLowerCase() !== ZERO_ADDRESS.toLowerCase()
    ) {
      if (!isValidAddress(trimmedInv)) return t("errors.invalidInviterFormat");
      if (!usingPreviewData && (inviterCheck.candidate !== trimmedInv || inviterCheck.checking)) return t("stake.inviterChecking");
      if (inviterCheck.candidate === trimmedInv && inviterCheck.checkError) {
        return t("stake.inviterCheckFailed");
      }
      if (!usingPreviewData && inviterCheck.valid === null) return t("stake.inviterCheckFailed");
      if (inviterCheck.candidate === trimmedInv && inviterCheck.valid === false) {
        if (inviterCheck.reason === "self") return t("stake.inviterInvalidSelf");
        if (inviterCheck.reason === "userIsRoot") return t("stake.inviterInvalidRoot");
        return t("stake.inviterInvalidUnqualified");
      }
    }
    return null;
  }, [
    active.activeTicketCount,
    activeLimit,
    active.config.minStakePrincipal,
    active.lockerCreationFee,
    active.lockerFeeOk,
    active.userBindingFinalized,
    active.userNativeBalance,
    active.userTokenBalance,
    context.userAddress,
    hasRealSnapshot,
    inviterCheck.candidate,
    inviterCheck.checking,
    inviterCheck.checkError,
    inviterCheck.reason,
    inviterCheck.valid,
    inviterInput,
    parsedStakeAmount,
    referralEnabled,
    t,
    userIsRootInviter,
    usingPreviewData,
  ]);

  const redeemBlockError = useMemo(() => {
    if (!hasRealSnapshot || (!usingPreviewData && !context.userAddress)) return null;
    if (!effectiveDexEnabled) return null;
    if (!usingPreviewData && (!active.redemptionPair || active.redemptionPair.toLowerCase() === ZERO_ADDRESS.toLowerCase())) {
      return t("errors.invalidPrice");
    }
    if (active.floorBudget <= 0n) return t("redeem.insufficientPool");
    if (parsedRedeemAmount > 0n && parsedRedeemAmount > active.userQuotaAvailable) {
      return t("redeem.exceedsQuota");
    }
    if (redeemWalletNeeded > active.userTokenBalance) {
      return t("redeem.insufficientWalletToken");
    }
    if (parsedRedeemAmount > 0n && active.premiumPriceX18 > 0n && sale.quote === 0n) {
      return t("redeem.unfillable");
    }
    return null;
  }, [
    active.floorBudget,
    active.premiumPriceX18,
    active.redemptionPair,
    active.userQuotaAvailable,
    active.userTokenBalance,
    context.userAddress,
    effectiveDexEnabled,
    hasRealSnapshot,
    parsedRedeemAmount,
    redeemWalletNeeded,
    sale.quote,
    t,
    usingPreviewData,
  ]);

  const injectBlockError = useMemo(() => {
    if (!hasRealSnapshot || (!usingPreviewData && !context.userAddress)) return null;
    if (parsedInjectAmount > 0n && parsedInjectAmount > injectWalletBalance) {
      return t("inject.insufficientBalance");
    }
    return null;
  }, [context.userAddress, hasRealSnapshot, injectWalletBalance, parsedInjectAmount, t, usingPreviewData]);

  const referralClaimBlocked =
    !usingPreviewData &&
    hasRealSnapshot &&
    active.userReferralPending > 0n &&
    !active.userReferralCanClaimNow &&
    active.userReferralBuySpend <= 0n;

  const writesBlockedReason = readOnly ? t("reader.testnetReadOnly") : !usingPreviewData
    ? !context.userAddress
      ? t("states.connectWallet")
      : !sdk.wallet.isConnected || sdk.wallet.address?.toLowerCase() !== context.userAddress.toLowerCase()
        ? t("errors.walletChanged")
      : sdk.wallet.isWrongNetwork || sdk.wallet.chainId !== context.chainId
        ? t("states.wrongNetwork", undefined, { chain: sdk.wallet.requiredChainLabel })
        : readError
          ? t("reader.failedTitle")
          : !hasRealSnapshot
            ? t("reader.loading")
          : active.paused
            ? t("states.vaultPaused")
            : null
    : null;

  const baseWriteDisabled = Boolean(writesBlockedReason) || !stakePhaseAvailable || busyAction !== null || switching;
  const stakeDisabled =
    baseWriteDisabled || blocked("stake") ||
    active.activeTicketCount >= activeLimit ||
    parsedStakeAmount <= 0n ||
    Boolean(stakeBlockError) ||
    inviterCheck.checking;
  const redeemDisabled =
    baseWriteDisabled || blocked("redeem") ||
    !effectiveDexEnabled ||
    cooldownRemainingSec > 0 ||
    active.userQuotaAvailable <= 0n ||
    active.floorBudget <= 0n ||
    parsedRedeemAmount <= 0n ||
    Boolean(redeemBlockError);
  const injectDisabled = baseWriteDisabled || blocked("inject") || parsedInjectAmount <= 0n || Boolean(injectBlockError);

  const marketPhaseLabel = effectiveDexEnabled
    ? t("badges.premiumActive")
    : active.portalStatus === 1 || (usingPreviewData && marketPhase === "internal-market")
      ? t("badges.curveStage")
      : t("badges.phaseUnknown");

  const claimablePrincipalIds = active.claimablePrincipalIds;
  const claimableDividendIds = active.claimableDividendIds;

  const setStakeByPercent = useCallback(
    (pct: number) => {
      const value = (active.userTokenBalance * BigInt(pct)) / 100n;
      setStakeInput(formatUnits(value, tokenDecimals));
    },
    [active.userTokenBalance, tokenDecimals],
  );

  const setRedeemByPercent = useCallback(
    (pct: number) => {
      const value = (sale.limit * BigInt(pct)) / 100n;
      setRedeemInput(formatUnits(value, tokenDecimals));
    },
    [sale.limit, tokenDecimals],
  );

  const setInjectByPercent = useCallback(
    (pct: number) => {
      const isNativeInject = injectTarget === "trigger" || (injectTarget !== "referral" && isNativeQuote);
      let value = (injectWalletBalance * BigInt(pct)) / 100n;
      // Reserve small gas headroom when user clicks MAX (100%) on native BNB top-ups
      if (isNativeInject && pct === 100) {
        const gasBuffer = 5_000_000_000_000_000n; // 0.005 BNB
        value = value > gasBuffer ? value - gasBuffer : 0n;
      }
      setInjectInput(formatUnits(value, injectDecimals));
    },
    [injectDecimals, injectTarget, injectWalletBalance, isNativeQuote],
  );

  const reportActionError = useCallback(
    (action: WriteActionKey, message: string, toast = true) => {
      setError(message);
      setActionError({ action, message });
      if (toast) sdk.notify.error(message);
    },
    [sdk.notify],
  );

  function begin(action: WriteActionKey | "recheck") {
    const token = ++txTokenSeqRef.current;
    activeTxTokenRef.current = token;
    const generation = activityRef.current;
    setBusyAction(action);
    setError(null);
    setActionError(null);
    const current = () => mountedRef.current && scopeKeyRef.current === scopeKey && activeTxTokenRef.current === token;
    const canSubmit = () => {
      if (!current() || activityRef.current !== generation) return false;
      const { sdk: now, market } = live.current;
      return now.wallet.isConnected && !now.wallet.isWrongNetwork && now.wallet.chainId === context.chainId &&
        now.wallet.address?.toLowerCase() === context.userAddress?.toLowerCase() &&
        (action !== "redeem" || isActionAvailableForPhase("dex-listed", market));
    };
    return {
      current, canSubmit,
      end: () => {
        if (!current()) return;
        activeTxTokenRef.current = 0;
        setBusyAction(null);
        setBusyKind(null);
        setBusyStage(null);
      },
    };
  }

  // Only the SDK may request a signature. A slow wallet may still return a
  // hash after the UI timeout. Save it, but never start a second wallet call.
  async function submit(
    tx: PendingTxRecord,
    request: Parameters<typeof sdk.writeContract>[0],
  ) {
    transactions.set(tx.scope + ":" + tx.action, tx);
    saveTransaction(tx, { status: "signing", unresolved: true });
    const requestWallet = async () => live.current.sdk.writeContract(request);
    const sending = requestWallet().then(hash => {
      if (!/^0x[0-9a-f]{64}$/i.test(hash)) throw new Error("Invalid wallet hash");
      saveTransaction(tx, { hash, status: tx.status === "submission_unknown" ? "unknown" : "confirming", unresolved: false });
      return hash;
    }).catch(err => {
      const knownFailure = getTxErrorKind(err) !== "unknown" ||
        (err instanceof Error && err.message.includes("resolved-contract/"));
      if (knownFailure) saveTransaction(tx);
      else saveTransaction(tx, { status: "submission_unknown", unresolved: false });
      throw err;
    });
    try {
      return await withTimeout(sending, WALLET_TIMEOUT_MS, "PREMIUM_WALLET_TIMEOUT");
    } catch (err) {
      if (tx.unresolved) saveTransaction(tx, { status: "submission_unknown" });
      if (tx.status === "submission_unknown") return null;
      throw err;
    }
  }

  async function verifyReceipt(tx: PendingTxRecord, current: () => boolean) {
    if (!tx.hash) return false;
    const hash = tx.hash;
    saveTransaction(tx, { status: "confirming" });
    if (current()) setBusyStage("confirming");
    try {
      // The chain-scoped SDK also exposes the mined block. The legacy Vault
      // receipt contains only hash and status and cannot fence a stale read.
      const receipt = await withTimeout(sdk.forChain(context.chainId).waitForTx(hash),
        RECEIPT_TIMEOUT_MS, "PREMIUM_RECEIPT_TIMEOUT");
      if (receipt.hash.toLowerCase() !== hash.toLowerCase() || typeof receipt.blockNumber !== "bigint" ||
          (receipt.status !== "success" && receipt.status !== "reverted")) throw new Error("Invalid receipt");
      if (receipt.status === "reverted") {
        saveTransaction(tx, { status: "reverted" });
        if (current()) {
          reportActionError(tx.action, t("errors.txReverted"));
          await loadData();
          saveTransaction(tx);
        }
        return false;
      }
      saveTransaction(tx, { status: "confirmed_syncing", block: receipt.blockNumber });
      return true;
    } catch {
      saveTransaction(tx, { status: "unknown" });
      return false;
    }
  }

  async function syncConfirmed(tx: PendingTxRecord, operation: ReturnType<typeof begin>, automatic: boolean) {
    if (!operation.current()) return null;
    setBusyStage("syncing");
    // refetch() only signals the host. A receipt is not a Reader snapshot.
    void live.current.sdk.refetch().catch(() => undefined);
    // A manual refresh or transient load-balanced RPC node can lag or drift right after receipt; retry all 6 attempts.
    for (let i = 0; i < 6; i++) {
      if (i) await new Promise(resolve => setTimeout(resolve, 1500));
      if (!operation.current()) return null;
      const fresh = await loadData();
      if (!operation.current()) return null;
      if (!fresh || !readerCaughtUp(tx, fresh)) continue;
      saveTransaction(tx);
      const message = tx.kind === "action" ? tx.message
        : automatic && operation.canSubmit() ? "messages.approveSuccess" : "messages.approveRecovered";
      if (tx.kind === "action" && fresh.isPremiumEnabled && live.current.market !== "dex-listed") setWaitingMarket(true);
      sdk.notify.success(t(message));
      return fresh;
    }
    return null;
  }

  async function handleRecheckPendingTx(tx: PendingTxRecord) {
    if (activeTxTokenRef.current || tx.unresolved || scopeKeyRef.current !== scopeKey ||
        transactions.get(transactionScope + ":" + tx.action) !== tx) return;
    const operation = begin("recheck");
    try {
      if (tx.status === "submission_unknown" || tx.status === "reverted") {
        // Explicit acknowledgement only. No replacement is treated as success.
        const fresh = await loadData();
        if (fresh && operation.current()) saveTransaction(tx);
        return;
      }
      if (tx.status === "unknown" && !await verifyReceipt(tx, operation.current)) return;
      if (tx.status === "confirmed_syncing") {
        const fresh = await syncConfirmed(tx, operation, false);
        if (!fresh || tx.kind !== "action" || !operation.current()) return;
        if (tx.action === "stake" && parsedStakeAmount === tx.amount) setStakeInput("");
        if (tx.action === "redeem" && parsedRedeemAmount === tx.amount) setRedeemInput("");
        if (tx.action === "inject" && tx.target === injectTarget && parsedInjectAmount === tx.amount) setInjectInput("");
      }
    } finally {
      operation.end();
    }
  }

  async function runSimulatedWrite<TPrepared = undefined>(params: {
    action: WriteActionKey;
    successMessageKey: string;
    preApproveCheck?: (snap: VaultSnapshot) => Promise<void>;
    approval?: {
      simulate: () => ReturnType<typeof sdk.simulateContract>;
      amount: bigint;
      isSynced: (snap: VaultSnapshot) => boolean;
    };
    prepare?: (snap: VaultSnapshot) => Promise<TPrepared>;
    simulate: (prepared: TPrepared, snap: VaultSnapshot) => ReturnType<typeof sdk.simulateContract>;
    initialSnapshot: VaultSnapshot;
    onConfirmedReset?: () => void;
  }) {
    const { action, approval } = params;
    if (baseWriteDisabled || readOnly || usingPreviewData || scopeKeyRef.current !== scopeKey ||
        activeTxTokenRef.current || [...transactions.values()].some(tx =>
          tx.scope === transactionScope && tx.status !== "reverted" && conflicts(tx.action, action))) return;
    const operation = begin(action);
    const transact = async (kind: PendingTxRecord["kind"], snap: VaultSnapshot,
      simulate: () => ReturnType<typeof sdk.simulateContract>) => {
      if (!operation.canSubmit()) return null;
      setBusyKind(kind);
      setBusyStage("simulating");
      const { request, result } = await withTimeout(simulate(), SIMULATE_TIMEOUT_MS, "PREMIUM_SIMULATE_TIMEOUT");
      if (!operation.canSubmit()) return null;
      if (kind === "approve" && result !== true) throw new Error("PREMIUM_APPROVE_FAILED");
      const tx: PendingTxRecord = {
        scope: transactionScope, action, kind, status: "signing", message: params.successMessageKey,
        target: injectTarget, amount: kind === "approve" ? approval!.amount
          : action === "inject" ? parsedInjectAmount : action === "stake" ? parsedStakeAmount : parsedRedeemAmount,
        before: 0n,
      };
      tx.before = effectCounter(tx, snap);
      setBusyStage("signing");
      if (!await submit(tx, request)) return null;
      if (!await verifyReceipt(tx, operation.current)) return null;
      if (kind === "action" && operation.canSubmit()) params.onConfirmedReset?.();
      return syncConfirmed(tx, operation, true);
    };
    try {
      setBusyKind(approval && !approval.isSynced(params.initialSnapshot) ? "approve" : "action");
      setBusyStage("preparing");
      let latest = await loadData();
      if (!latest || !operation.canSubmit()) return;
      // Preserve the intent the user saw. Never sign against changed assets,
      // permissions, first-stake binding or a stale wallet snapshot.
      const validate = (snap: VaultSnapshot) => {
        if (snap.paused || snap.quoteToken.toLowerCase() !== params.initialSnapshot.quoteToken.toLowerCase() ||
            snap.quoteDecimals !== params.initialSnapshot.quoteDecimals || snap.tokenDecimals !== tokenDecimals) return false;
        if (action === "stake") return snap.lockerFeeOk && snap.lockerCreationFee === params.initialSnapshot.lockerCreationFee &&
          snap.userNativeBalance >= snap.lockerCreationFee && snap.userTokenBalance >= parsedStakeAmount &&
          snap.config.minStakePrincipal <= parsedStakeAmount && snap.activeTicketCount < activeLimit &&
          snap.userBindingFinalized === params.initialSnapshot.userBindingFinalized;
        if (action === "redeem") return snap.isPremiumEnabled && snap.floorBudget > 0n &&
          snap.redemptionPair.toLowerCase() !== ZERO_ADDRESS.toLowerCase() &&
          snap.userQuotaAvailable >= parsedRedeemAmount && snap.userTokenBalance >= redeemWalletNeeded &&
          (!useUnclaimedFirst || snap.redeemBatchUnclaimedTotal >= redeemBatchUnclaimed);
        if (action === "inject") return (injectTarget === "trigger"
          ? snap.userNativeBalance
          : injectTarget === "referral"
            ? snap.userTokenBalance
            : isNativeQuote
              ? snap.userNativeBalance
              : snap.userQuoteBalance) >= parsedInjectAmount &&
          (injectTarget !== "referral" || snap.config.referralFundBps > 0) &&
          (!["buyback", "trigger"].includes(injectTarget) || snap.config.buybackFundBps > 0);
        if (action === "claimReferral") return snap.userReferralPending > 0n &&
          (snap.userReferralCanClaimNow || snap.userReferralBuySpend > 0n);
        const ids = (action === "claimPrincipal" ? claimablePrincipalIds : claimableDividendIds).slice(0, 50);
        const nowAll = action === "claimPrincipal" ? snap.claimablePrincipalIds : snap.claimableDividendIds;
        const nowSet = new Set(nowAll);
        return ids.length > 0 && nowAll.length > 0 && ids.every((id) => nowSet.has(id));
      };
      if (!validate(latest)) throw new Error("PREMIUM_REVIEW");
      if (approval && !approval.isSynced(latest)) {
        if (params.preApproveCheck) {
          await withTimeout(params.preApproveCheck(latest), PREPARE_TIMEOUT_MS, "PREMIUM_PREPARE_TIMEOUT");
          if (!operation.canSubmit()) return;
        }
        latest = await transact("approve", latest, approval.simulate);
        if (!latest || !operation.canSubmit()) return;
      }
      if (!validate(latest) || (action === "stake" && latest.userTokenAllowance < parsedStakeAmount) ||
          (action === "redeem" && latest.userTokenAllowance < redeemWalletNeeded) ||
          (action === "inject" && injectTarget === "referral" && latest.userTokenAllowance < parsedInjectAmount) ||
          (action === "inject" && injectTarget !== "referral" && !isNativeQuote && injectTarget !== "trigger" && latest.userQuoteAllowance < parsedInjectAmount)) {
        throw new Error("PREMIUM_REVIEW");
      }
      setBusyKind("action");
      setBusyStage("preparing");
      const prepared = params.prepare
        ? await withTimeout(params.prepare(latest), PREPARE_TIMEOUT_MS, "PREMIUM_PREPARE_TIMEOUT")
        : undefined as TPrepared;
      await transact("action", latest, () => params.simulate(prepared, latest));
    } catch (err) {
      if (operation.current()) reportActionError(action, decodeContractError(err));
    } finally {
      operation.end();
    }
  }

  async function handleStake() {
    setError(null);
    setActionError(null);
    if (parsedStakeAmount <= 0n) {
      reportActionError("stake", t("errors.amountRequired"), false);
      return;
    }
    if (stakeBlockError) {
      reportActionError("stake", stakeBlockError, false);
      return;
    }
    const trimmedInviter = userIsRootInviter ? "" : inviterInput.trim();
    if (trimmedInviter && !isValidAddress(trimmedInviter)) {
      reportActionError("stake", t("errors.invalidInviterFormat"), false);
      return;
    }
    if (readOnly || stakeDisabled) return;
    if (usingPreviewData) {
      sdk.notify.info(t("messages.previewActionNote"));
      return;
    }

    await runSimulatedWrite({
      action: "stake",
      initialSnapshot: active,
      successMessageKey: "messages.stakeSuccess",
      approval: {
        amount: parsedStakeAmount,
        simulate: () =>
          live.current.sdk.simulateContract({
            contract: "token",
            address: context.tokenAddress,
            abi: erc20Abi,
            functionName: "approve",
            args: [context.vaultAddress, parsedStakeAmount],
          }),
        isSynced: (snap) => snap.userTokenAllowance >= parsedStakeAmount,
      },
      simulate: (_prepared, latestSnapshot) => {
        if (!latestSnapshot.lockerFeeOk) throw new Error(t("reader.feeUnknown"));
        const inviterArg: Address =
          referralEnabled && !userIsRootInviter && !latestSnapshot.userBindingFinalized && trimmedInviter
            ? (trimmedInviter as Address)
            : ZERO_ADDRESS;
        return live.current.sdk.simulateContract({
          contract: "vault",
          address: context.vaultAddress,
          abi: premiumVaultAbi,
          functionName: "stake",
          args: [parsedStakeAmount, inviterArg],
          value: latestSnapshot.lockerCreationFee,
        });
      },
      onConfirmedReset: () => {
        setStakeInput("");
        setInviterInput("");
      },
    });
  }

  async function handleRedeem() {
    setError(null);
    setActionError(null);
    if (parsedRedeemAmount <= 0n) {
      reportActionError("redeem", t("errors.amountRequired"), false);
      return;
    }
    if (redeemBlockError) {
      reportActionError("redeem", redeemBlockError, false);
      return;
    }
    if (readOnly || redeemDisabled) return;
    if (usingPreviewData) {
      sdk.notify.info(t("messages.previewActionNote"));
      return;
    }

    const readerAddress = resolvePremiumReader(context);
    if (!readerAddress) {
      reportActionError("redeem", t("reader.failedBody"));
      return;
    }

    const fetchRedeemQuote = async (latestSnapshot: VaultSnapshot) => {
      const idsArg = useUnclaimedFirst
        ? latestSnapshot.claimablePrincipalIds.slice(0, 50)
        : [];
      let oracleResp: V2PoolReservesOracleResponse;
      try {
        oracleResp = await sdk.readOracle<V2PoolReservesOracleResponse>("v2-pool-reserves", {
          pool: latestSnapshot.redemptionPair,
        });
      } catch {
        throw new Error("PREMIUM_ORACLE_FETCH_FAILED");
      }
      const oracleData = encodeAbiParameters(parseAbiParameters("uint112,uint112,uint32,bytes"), [
        BigInt(oracleResp.reserve0),
        BigInt(oracleResp.reserve1),
        Number(oracleResp.timestamp),
        oracleResp.signature,
      ]);
      if (scopeKeyRef.current !== scopeKey || !mountedRef.current) throw new Error("PREMIUM_REVIEW");
      const quotePreview = await readPremium(sdk, "quoteRedeemPreview", [
        context.vaultAddress,
        context.userAddress as Address,
        idsArg,
        parsedRedeemAmount,
        oracleData,
      ]).catch(() => { throw new Error("PREMIUM_READER_FAILED"); });
      if (quotePreview.paused || !quotePreview.premiumEnabled || quotePreview.cooldownRemaining > 0n) throw new Error("PREMIUM_REVIEW");
      if (quotePreview.filledAmount <= 0n || quotePreview.quoteOut <= 0n) {
        throw new Error("PREMIUM_REDEEM_UNFILLABLE");
      }
      const minQuoteOut = (quotePreview.quoteOut * 9800n) / BPS_DENOM;
      return { idsArg, oracleData, minQuoteOut };
    };

    await runSimulatedWrite({
      action: "redeem",
      initialSnapshot: active,
      successMessageKey: "messages.redeemSuccess",
      preApproveCheck: redeemWalletNeeded > 0n
        ? async (initialSnap) => {
            await fetchRedeemQuote(initialSnap);
          }
        : undefined,
      approval: redeemWalletNeeded > 0n
        ? {
            amount: redeemWalletNeeded,
            simulate: () =>
              live.current.sdk.simulateContract({
                contract: "token",
                address: context.tokenAddress,
                abi: erc20Abi,
                functionName: "approve",
                args: [context.vaultAddress, redeemWalletNeeded],
              }),
            isSynced: (snap) => snap.userTokenAllowance >= redeemWalletNeeded,
          }
        : undefined,
      prepare: fetchRedeemQuote,
      simulate: ({ idsArg, oracleData, minQuoteOut }) =>
        live.current.sdk.simulateContract({
          contract: "vault",
          address: context.vaultAddress,
          abi: premiumVaultAbi,
          functionName: "redeem",
          args: [idsArg, parsedRedeemAmount, minQuoteOut, useUnclaimedFirst, oracleData],
        }),
      onConfirmedReset: () => setRedeemInput(""),
    });
  }

  async function handleClaimPrincipal() {
    setError(null);
    setActionError(null);
    if (claimablePrincipalIds.length === 0) return;
    if (readOnly) return;
    if (usingPreviewData) {
      sdk.notify.info(t("messages.previewActionNote"));
      return;
    }
    await runSimulatedWrite({
      action: "claimPrincipal",
      initialSnapshot: active,
      successMessageKey: "messages.claimPrincipalSuccess",
      simulate: (_prepared, latestSnapshot) =>
        live.current.sdk.simulateContract({
          contract: "vault",
          address: context.vaultAddress,
          abi: premiumVaultAbi,
          functionName: "claimPrincipal",
          args: [latestSnapshot.claimablePrincipalIds.slice(0, 50)],
        }),
    });
  }

  async function handleClaimDividends() {
    setError(null);
    setActionError(null);
    if (claimableDividendIds.length === 0) return;
    if (readOnly) return;
    if (usingPreviewData) {
      sdk.notify.info(t("messages.previewActionNote"));
      return;
    }
    await runSimulatedWrite({
      action: "claimDividends",
      initialSnapshot: active,
      successMessageKey: "messages.claimDividendsSuccess",
      simulate: (_prepared, latestSnapshot) =>
        live.current.sdk.simulateContract({
          contract: "vault",
          address: context.vaultAddress,
          abi: premiumVaultAbi,
          functionName: "claimDividends",
          args: [latestSnapshot.claimableDividendIds.slice(0, 50)],
        }),
    });
  }

  async function handleClaimReferral() {
    setError(null);
    setActionError(null);
    if (active.userReferralPending <= 0n || referralClaimBlocked) return;
    if (readOnly) return;
    if (usingPreviewData) {
      sdk.notify.info(t("messages.previewActionNote"));
      return;
    }
    await runSimulatedWrite({
      action: "claimReferral",
      initialSnapshot: active,
      successMessageKey: "messages.claimReferralSuccess",
      simulate: () =>
        live.current.sdk.simulateContract({
          contract: "vault",
          address: context.vaultAddress,
          abi: premiumVaultAbi,
          functionName: "claimReferral",
          args: [],
        }),
    });
  }

  async function handleInject() {
    setError(null);
    setActionError(null);
    if (parsedInjectAmount <= 0n) {
      reportActionError("inject", t("errors.amountRequired"), false);
      return;
    }
    if (injectBlockError) {
      reportActionError("inject", injectBlockError, false);
      return;
    }
    if (readOnly) return;
    if (usingPreviewData) {
      sdk.notify.info(t("messages.previewActionNote"));
      return;
    }

    const quoteTokenAddress = active.quoteToken;
    const targetCode =
      injectTarget === "floor"
        ? 0
        : injectTarget === "dividend"
          ? 1
          : injectTarget === "buyback"
            ? 2
            : 3;

    await runSimulatedWrite({
      action: "inject",
      initialSnapshot: active,
      successMessageKey: "messages.injectSuccess",
      approval:
        injectTarget === "referral"
          ? {
              amount: parsedInjectAmount,
              simulate: () =>
                live.current.sdk.simulateContract({
                  contract: "token",
                  address: context.tokenAddress,
                  abi: erc20Abi,
                  functionName: "approve",
                  args: [context.vaultAddress, parsedInjectAmount],
                }),
              isSynced: (snap) => snap.userTokenAllowance >= parsedInjectAmount,
            }
          : !isNativeQuote && injectTarget !== "trigger"
            ? {
                amount: parsedInjectAmount,
                simulate: () =>
                  live.current.sdk.simulateContract({
                    contract: "token",
                    address: quoteTokenAddress,
                    abi: erc20Abi,
                    functionName: "approve",
                    args: [context.vaultAddress, parsedInjectAmount],
                  }),
                isSynced: (snap) => snap.userQuoteAllowance >= parsedInjectAmount,
              }
            : undefined,
      simulate: () =>
        injectTarget === "trigger"
          ? live.current.sdk.simulateContract({
              contract: "vault",
              address: context.vaultAddress,
              abi: premiumVaultAbi,
              functionName: "injectTriggerBnb",
              args: [],
              value: parsedInjectAmount,
            })
          : injectTarget === "referral"
            ? live.current.sdk.simulateContract({
                contract: "vault",
                address: context.vaultAddress,
                abi: premiumVaultAbi,
                functionName: "fundReferral",
                args: [parsedInjectAmount],
              })
            : live.current.sdk.simulateContract({
                contract: "vault",
                address: context.vaultAddress,
                abi: premiumVaultAbi,
                functionName: "injectQuote",
                args: [targetCode, parsedInjectAmount],
                value: isNativeQuote ? parsedInjectAmount : 0n,
              }),
      onConfirmedReset: () => setInjectInput(""),
    });
  }

  const getBusyButtonLabel = (action: WriteActionKey): string => {
    if (busyAction !== action) return "";
    if (busyKind === "approve") {
      if (busyStage === "simulating") return t("tx.stageApproveSimulating");
      if (busyStage === "signing") return t("tx.stageApproveSigning");
      if (busyStage === "confirming") return t("tx.stageApproveConfirming");
      if (busyStage === "syncing") return t("tx.stageApproveSyncing");
      return t("tx.stageApproveSimulating");
    }
    if (busyStage === "preparing") return t("tx.stagePreparing");
    if (busyStage === "simulating") return t("tx.stageSimulating");
    if (busyStage === "signing") return t("tx.stageSigning");
    if (busyStage === "confirming") return t("tx.stageConfirming");
    if (busyStage === "syncing") return t("tx.stageSyncing");
    return t("tx.stageSimulating");
  };

  const renderActionFeedback = (action: WriteActionKey) => {
    const isThisBusy = busyAction === action;
    const pendingTx = pending.find(tx => tx.action === action && tx.status === "confirming");
    const thisError = actionError?.action === action ? actionError.message : null;

    if (isThisBusy && (busyStage === "simulating" || busyStage === "signing")) {
      return (
        <p className="mt-2.5 flex items-start gap-2 rounded-lg border border-[#818cf8]/30 bg-[#0d1224]/85 px-3 py-2 text-xs leading-relaxed text-[#cbd5e1]">
          <RefreshCw className="mt-0.5 h-3.5 w-3.5 shrink-0 animate-spin text-[#818cf8]" aria-hidden="true" />
          <span>
            {busyStage === "signing"
              ? busyKind === "approve"
                ? t("tx.signingApproveHint")
                : t("tx.signingHint")
              : t("tx.simulatingHint")}
          </span>
        </p>
      );
    }

    if (pendingTx?.hash) {
      return (
        <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[#818cf8]/35 bg-[#0d1224]/85 px-3 py-2 text-xs text-[#e2e8f0]">
          <span className="flex min-w-0 items-center gap-2">
            <RefreshCw className="h-3.5 w-3.5 shrink-0 animate-spin text-[#818cf8]" aria-hidden="true" />
            <span className="truncate">
              {t("tx.confirming")} ({pendingTx.hash.slice(0, 8)}...{pendingTx.hash.slice(-6)})
            </span>
          </span>
          {context.explorerBaseUrl ? (
            <button
              type="button"
              onClick={() => pendingTx.hash && sdk.openExplorerTx(pendingTx.hash)}
              className="shrink-0 font-medium text-[#ddd5ff] underline-offset-2 hover:underline"
            >
              {t("tx.viewExplorer")}
            </button>
          ) : null}
        </div>
      );
    }

    if (thisError) {
      return (
        <p className="mt-2.5 rounded-lg border border-rose-400/35 bg-rose-950/35 px-3 py-2 text-xs leading-relaxed text-rose-200">
          {thisError}
        </p>
      );
    }

    return null;
  };

  const injectDescription =
    injectTarget === "floor"
      ? t("inject.descFloor")
      : injectTarget === "dividend"
        ? t("inject.descDividend")
        : injectTarget === "buyback"
          ? t("inject.descBuyback", undefined, { cap: formatBpsPercent(active.poolCapBps) })
          : injectTarget === "referral"
            ? t("inject.descReferral")
            : t("inject.descTrigger");

  const tokenDisplayUnit = tokenSymbol;
  const injectUnit = injectTarget === "trigger" ? "BNB" : injectTarget === "referral" ? tokenSymbol : active.quoteSymbol;

  const stats = active.stats;
  const quoteText = (value: bigint) => formatAmount(value, active.quoteDecimals, 6);
  const quoteCompact = (value: bigint) => formatCompactAmount(value, active.quoteDecimals, 6);
  const tokenText = (value: bigint) => formatAmount(value, tokenDecimals, 4);
  const tokenCompact = (value: bigint) => formatCompactAmount(value, tokenDecimals, 4);
  const prettyCount = (value: bigint) => formatAmount(value, 0, 0);
  // Only tokens bought by the scheduled buyback go into this total.
  // Premium redemptions and the invitation pool have independent counters.
  const bought = stats ? stats.revenue.buybackBurned + stats.revenue.buybackDistributed : null;
  const overview = [
    { tone: vaultInk.stake, label: t("vault.staked"), value: stats ? tokenCompact(stats.totals.locked) : "—", full: stats ? tokenText(stats.totals.locked) : "—", unit: tokenSymbol },
    { tone: vaultInk.dividend, label: t("vault.paid"), value: stats ? quoteCompact(stats.totals.dividendPaid) : "—", full: stats ? quoteText(stats.totals.dividendPaid) : "—", unit: active.quoteSymbol },
    { tone: vaultInk.referral, label: t("vault.referralPaid"), value: stats ? tokenCompact(stats.totals.referralPaid) : "—", full: stats ? tokenText(stats.totals.referralPaid) : "—", unit: tokenSymbol },
    { tone: vaultInk.buyback, label: t("vault.bought"), value: bought === null ? "—" : tokenCompact(bought), full: bought === null ? "—" : tokenText(bought), unit: tokenSymbol },
  ];
  const buybackInterval = Math.max(1, active.config.buyIntervalSeconds || 60);
  const chainNowSec = nowSec + active.readerTimeOffset;
  const buybackScheduled = usingPreviewData || active.nextBuybackAt > 0;
  const buybackRemainingSec = usingPreviewData
    ? buybackInterval - (nowSec % buybackInterval)
    : active.nextBuybackAt > 0
      ? Math.max(0, active.nextBuybackAt - chainNowSec)
      : 0;
  const buybackProgressExact = !buybackScheduled
    ? 0
    : buybackRemainingSec === 0
      ? 100
      : Math.max(0, Math.min(100, Math.round(((buybackInterval - Math.min(buybackInterval, buybackRemainingSec)) / buybackInterval) * 100)));
  const buybackProgressPct = !buybackScheduled
    ? 0
    : buybackRemainingSec === 0
      ? 100
      : Math.max(4, buybackProgressExact);
  const buybackCountdownLabel = !buybackScheduled
    ? t("vault.unscheduled")
    : `${buybackProgressExact}%`;

  // Three quote budgets and one project-token inventory. Referral quote is pending conversion.
  const poolItems: Array<{
    key: string;
    tone: string;
    label: string;
    bps: number;
    display: string;
    fullDisplay: string;
    unit: string;
    rows: Array<[string, string, string, string]>;
  }> = stats ? [
    {
      key: "floor", tone: vaultInk.floor, label: t("pools.floor"), bps: active.config.floorFundBps, display: quoteCompact(active.floorBudget), fullDisplay: quoteText(active.floorBudget), unit: active.quoteSymbol,
      rows: [
        [t("vault.floorIn"), quoteCompact(stats.revenue.floorAllocated + stats.revenue.injectedFloor), active.quoteSymbol, quoteText(stats.revenue.floorAllocated + stats.revenue.injectedFloor)],
        [t("vault.redeemed"), tokenCompact(stats.totals.redeemedToken), tokenSymbol, tokenText(stats.totals.redeemedToken)],
        [t("vault.redeemedQuote"), quoteCompact(stats.totals.redeemedQuote), active.quoteSymbol, quoteText(stats.totals.redeemedQuote)],
        [t("vault.sellRate"), `${premiumPct}%`, "", `${premiumPct}%`],
      ],
    },
    {
      key: "dividend", tone: vaultInk.dividend, label: t("pools.dividend"), bps: active.config.dividendFundBps, display: quoteCompact(active.dividendBudget), fullDisplay: quoteText(active.dividendBudget), unit: active.quoteSymbol,
      rows: [
        [t("vault.returned"), tokenCompact(stats.totals.principalClaimed), tokenSymbol, tokenText(stats.totals.principalClaimed)],
        [t("vault.outstanding"), tokenCompact(stats.totals.locked - stats.totals.principalClaimed), tokenSymbol, tokenText(stats.totals.locked - stats.totals.principalClaimed)],
        [t("vault.allocated"), quoteCompact(stats.revenue.dividendAllocated + stats.revenue.injectedDividend), active.quoteSymbol, quoteText(stats.revenue.dividendAllocated + stats.revenue.injectedDividend)],
        [t("vault.weight"), formatCompactAmount(active.globalWeight, tokenDecimals + 4, 4), tokenSymbol, formatAmount(active.globalWeight, tokenDecimals + 4, 4)],
      ],
    },
    {
      key: "buyback", tone: vaultInk.buyback, label: t("vault.buyback"), bps: active.config.buybackFundBps, display: quoteCompact(active.buybackBudget), fullDisplay: quoteText(active.buybackBudget), unit: active.quoteSymbol,
      rows: [
        [t("vault.executions"), prettyCount(stats.revenue.buybackExecutions), "", prettyCount(stats.revenue.buybackExecutions)],
        [t("pools.buybackInterval"), t("labels.seconds", undefined, {sec: active.config.buyIntervalSeconds}), "", t("labels.seconds", undefined, {sec: active.config.buyIntervalSeconds})],
        [t("vault.buybackSpent"), quoteCompact(stats.revenue.buybackSpent), active.quoteSymbol, quoteText(stats.revenue.buybackSpent)],
        [t("vault.burned"), tokenCompact(stats.revenue.buybackBurned), tokenSymbol, tokenText(stats.revenue.buybackBurned)],
      ],
    },
    {
      key: "referral", tone: vaultInk.referral, label: t("pools.referral"), bps: active.config.referralFundBps, display: tokenCompact(active.referralPool), fullDisplay: tokenText(active.referralPool), unit: tokenSymbol,
      rows: [
        [t("vault.referralPoolTokens"), tokenCompact(active.referralPool), tokenSymbol, tokenText(active.referralPool)],
        [t("vault.referralInflow"), tokenCompact(stats.revenue.referralTokensBought + stats.revenue.referralTokensFunded), tokenSymbol, tokenText(stats.revenue.referralTokensBought + stats.revenue.referralTokensFunded)],
        [t("vault.referralDistributed"), tokenCompact(stats.revenue.referralTokensPaid), tokenSymbol, tokenText(stats.revenue.referralTokensPaid)],
      ],
    },
  ] : [];


  const injectTabs = (
    [
      { key: "floor", label: t("inject.tabFloor"), visible: true },
      { key: "dividend", label: t("inject.tabDividend"), visible: true },
      { key: "buyback", label: t("inject.tabBuyback"), visible: buybackEnabled },
      { key: "referral", label: t("inject.tabReferral"), visible: referralEnabled },
      { key: "trigger", label: t("inject.tabTrigger"), visible: buybackEnabled && !isNativeQuote },
    ] as const
  ).filter((tab) => tab.visible);

  const myLocked = active.activeLockedTotal;
  const balanceText = formatAmount(myLocked, tokenDecimals, 4);
  const premiumExtra = formatBpsPercent(active.config.premiumExtraBps);
  const actionSummary = [
    actionTab === "stake"
      ? {label: t("silver.myLocked"), tone: "text-white", value: tokenCompact(myLocked), full: balanceText, raw: myLocked}
      : {label: t("kpi.premiumPool"), tone: "text-white", value: quoteCompact(active.floorBudget), full: quoteText(active.floorBudget), raw: active.floorBudget, pool: true},
    {label: t("silver.myPrincipal"), tone: totalUnclaimedPrincipal > 0n ? vaultInk.stake : vaultInk.label, value: tokenCompact(totalUnclaimedPrincipal), full: tokenText(totalUnclaimedPrincipal), raw: totalUnclaimedPrincipal},
    {label: t("redeem.myAvailableQuota"), tone: active.userQuotaAvailable > 0n ? vaultInk.floor : vaultInk.label, value: tokenCompact(active.userQuotaAvailable), full: tokenText(active.userQuotaAvailable), raw: active.userQuotaAvailable, hint: true},
  ];
  const operations = [
    {
      action: "stake",
      title: t("silver.stake"),
      badge: t(context.chainId === 97 ? "panel.minutes" : "panel.days", undefined, { days: active.config.lockDays }),
      status: active.activeTicketCount > 0
        ? t("badges.activeCount", undefined, { count: active.activeTicketCount })
        : "",
    },
    {
      action: "redeem",
      title: t("silver.sell"),
      badge: `+${premiumExtra}%`,
      status: !effectiveDexEnabled ? marketPhaseLabel
        : cooldownRemainingSec > 0 ? t("badges.cooldownWaiting", undefined, { time: formatCountdown(cooldownRemainingSec) })
          : "",
    },
  ] as const;
  const claimItems = [
    { action: "claimPrincipal", tone: vaultInk.stake, label: t("silver.principal"), cta: t("account.claimPrincipal"), value: totalUnclaimedPrincipal, decimals: tokenDecimals, unit: tokenSymbol,
      disabled: claimablePrincipalIds.length === 0, onClaim: handleClaimPrincipal },
    { action: "claimDividends", tone: vaultInk.dividend, label: t("dividends.claimable"), cta: t("dividends.claimBtn"), value: totalClaimableDividends, decimals: active.quoteDecimals, unit: active.quoteSymbol,
      disabled: claimableDividendIds.length === 0, onClaim: handleClaimDividends },
    { action: "claimReferral", tone: vaultInk.referral, label: t("referral.pending"), cta: t("referral.claimBtn"), value: active.userReferralPending, decimals: tokenDecimals, unit: tokenSymbol,
      disabled: active.userReferralPending <= 0n || referralClaimBlocked, onClaim: handleClaimReferral },
  ] as const;
  const [principalClaim, dividendClaim, referralClaim] = claimItems;
  function metric(label: string, value: string, unit = "", full = value, tone = "text-white", global = false) {
    if (!hasAccount && !global) {
      value = full = "—";
      tone = vaultInk.label;
    }
    return (
      <div className="min-w-0">
        <dt className="truncate text-[11px] font-medium leading-snug text-[#abb6ce] [@container(min-width:300px)]:text-xs">{label}</dt>
        <dd title={unit ? `${full} ${unit}` : full} className={`mt-1.5 flex min-w-0 flex-nowrap items-baseline gap-x-1 text-[13px] font-semibold leading-tight tabular-nums [@container(min-width:300px)]:text-sm [@container(min-width:400px)]:text-base ${tone}`}>
          <span className="min-w-0 truncate whitespace-nowrap">{value}</span>
          {unit ? <span className="shrink-0 whitespace-nowrap text-[11px] font-medium text-[#b3bfd9]">{unit}</span> : null}
        </dd>
      </div>
    );
  }
  function renderClaimButton(item: (typeof claimItems)[number]) {
    const full = hasAccount ? formatAmount(item.value, item.decimals, item.decimals) : "—";
    return (
      <button type="button" aria-label={`${item.cta} · ${full} ${item.unit}`}
        disabled={baseWriteDisabled || blocked(item.action) || item.disabled} onClick={() => void item.onClaim()}
        className={item.action === "claimPrincipal"
          ? `${actionButton} min-h-10 max-w-[48%] shrink-0 rounded-xl px-3 text-[13px] [@container(min-width:450px)]:px-4`
          : `${claimButton} ${item.action === "claimDividends"
            ? "border-[#70e7ba]/35 bg-[#70e7ba]/10 text-[#8af1cc] hover:bg-[#70e7ba]/20"
            : "border-[#d1adff]/35 bg-[#d1adff]/10 text-[#debeff] hover:bg-[#d1adff]/20"}`}>
        {busyAction === item.action ? (
          <><RefreshCw className="h-4 w-4 motion-safe:animate-spin" aria-hidden="true" />{getBusyButtonLabel(item.action)}</>
        ) : (
          <>{item.cta}<ArrowUpRight className="h-3.5 w-3.5 shrink-0" aria-hidden="true"/></>
        )}
      </button>
    );
  }
  function renderClaim(item: (typeof claimItems)[number]) {
    const pretty = hasAccount ? formatCompactAmount(item.value, item.decimals, 6) : "—";
    const full = hasAccount ? formatAmount(item.value, item.decimals, item.decimals) : "—";
    return (
      <div key={item.action} className="mt-3 min-w-0 rounded-lg border border-white/15 bg-[#050816]/50 p-3 [@container(min-width:450px)]:px-4">
        <div className="flex min-w-0 items-center justify-between gap-2">
          <div className="min-w-0 flex-1">
            <h4 className="mb-1 truncate text-xs font-medium text-[#bdc9e2]">{item.label}</h4>
            <p className="flex min-w-0 flex-nowrap items-baseline gap-x-1.5 tabular-nums" title={`${full} ${item.unit}`}>
              <strong className={`min-w-0 truncate whitespace-nowrap text-xl font-semibold leading-snug tracking-tight [@container(min-width:450px)]:text-[23px] ${item.value > 0n ? item.tone : vaultInk.label}`}>{pretty}</strong>
              <span className="shrink-0 whitespace-nowrap text-xs font-medium text-[#b3bfd9]">{item.unit}</span>
            </p>
          </div>
          {renderClaimButton(item)}
        </div>
        {renderActionFeedback(item.action)}
        {item.action === "claimReferral" && (referralClaimBlocked || active.userReferralIsPartial) ? (
          <p className="mt-2 text-xs leading-5 text-amber-200">
            {referralClaimBlocked ? t("referral.poolEmptyHint") : t("silver.nowClaim", undefined, {
              amount: formatAmount(active.userReferralClaimableNow, tokenDecimals, 6), symbol: tokenSymbol,
            })}
          </p>
        ) : null}
      </div>
    );
  }
  const { offset, total, limit, hasMore, nextOffset } = active.ticketPageMeta;
  const filters = [
    { key: "all", label: t("tickets.all"), count: active.totalTicketCount },
    { key: "open", label: t("tickets.statusActive"), count: active.activeTicketCount },
    { key: "settled", label: t("tickets.statusSettled"), count: active.totalTicketCount - active.activeTicketCount },
  ] as const;
  const pageSize = limit || TICKETS_PAGE_SIZE;
  const pageNumber = Math.floor(offset / pageSize) + 1;
  const pageCount = Math.max(1, Math.ceil(total / pageSize));
  const pageBusy = loadingPage || busyAction !== null;
  return (
    <article className="relative isolate w-full min-w-0 overflow-hidden rounded-2xl [container-type:inline-size] border border-white/15 bg-[#080917] p-3 font-sans text-[#f4f3fc] shadow-[0_24px_60px_#00000040] [overflow-wrap:anywhere] min-[380px]:p-4 sm:p-6 lg:px-6 lg:pb-7 lg:pt-5 2xl:px-8 [&_button:focus-visible]:outline [&_button:focus-visible]:outline-2 [&_button:focus-visible]:outline-[#ded6ff]">
      <div className="mx-auto w-full max-w-[1440px] [&_dt]:[text-shadow:0_1px_10px_#060716a6] [&_dd]:[text-shadow:0_1px_12px_#060716c7]">
      <header className="relative z-10 min-w-0">
        <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
          <h2 className={`${waveCaption} text-[17px] font-semibold leading-tight tracking-tight text-white sm:text-lg lg:text-xl`}>{t("title")}</h2>
          <StatusBadge tone={riskTone}>{riskLabel}</StatusBadge>
          <div className="order-last flex w-full flex-wrap items-center gap-2 sm:order-none sm:w-auto sm:pl-1.5">
            <span className={`${waveCaption} inline-flex items-center gap-2 text-xs font-medium sm:text-[13px] ${effectiveDexEnabled ? "text-[#88efc9]" : "text-amber-200"}`}>
              <span className={effectiveDexEnabled
                ? "h-1.5 w-1.5 rounded-full bg-[#94eac9] shadow-[0_0_10px_#87ecbe]"
                : "h-1.5 w-1.5 rounded-full bg-amber-300"} aria-hidden="true" />
              {hasRealSnapshot ? marketPhaseLabel : "—"}
            </span>
            {active.paused ? <StatusBadge tone="danger">{t("badges.paused")}</StatusBadge> : null}
          </div>
          <div className={`${waveCaption} ml-auto flex items-center gap-1`}>
                <button type="button" disabled={!hasRealSnapshot} aria-label={t("silver.rules")} title={t("silver.rules")} aria-expanded={help === "rules"}
                  onClick={() => setHelp(help === "rules" ? null : "rules")}
                  className="inline-flex h-10 min-w-10 items-center justify-center gap-2 rounded-full text-sm text-[#f4f4ff] hover:bg-white/10 hover:text-white sm:px-3">
                  <BookOpen className="h-4 w-4" aria-hidden="true" /><span className="hidden sm:inline">{t("silver.rules")}</span>
                </button>
                <button type="button" aria-label={playing ? t("silver.pause") : t("silver.play")} title={playing ? t("silver.pause") : t("silver.play")}
                  onClick={() => setPlaying(!playing)} className="inline-flex h-10 w-10 items-center justify-center rounded-full border border-white/25 bg-white/[0.07] hover:border-white/60 hover:bg-white/10">
                  <span ref={motionPreference} aria-hidden="true" className="pointer-events-none absolute h-px w-px opacity-0 motion-reduce:w-0" />
                  {playing ? <Pause className="h-4 w-4 fill-current" aria-hidden="true" /> : <Play className="h-4 w-4 fill-current" aria-hidden="true" />}
                </button>
              </div>
            </div>
          {writesBlockedReason && (readOnly || !sdk.wallet.isWrongNetwork) && hasRealSnapshot ? (
            <div className="mt-2 text-sm text-amber-200">{writesBlockedReason}</div>
          ) : null}

            {riskLevel === null ? (
              <Alert tone="danger" className="mt-2.5 max-w-fit items-center gap-2 px-2.5 py-1.5 text-xs leading-4 backdrop-blur-md">
                {t("notices.riskMissing")}
              </Alert>
            ) : null}

            {writesBlockedReason && !readOnly && sdk.wallet.isWrongNetwork ? (
              <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2">
                <div className="min-w-0 flex-1">
                  <Alert tone="warning" className="text-xs leading-5 backdrop-blur-md">
                    {writesBlockedReason}
                  </Alert>
                </div>
                <button
                  type="button"
                  disabled={sdk.wallet.isSwitchingChain || switching}
                  onClick={async () => {
                    if (switchBusyRef.current) return;
                    switchBusyRef.current = true;
                    const attempt = ++switchRef.current;
                    setSwitching(true);
                    setError(null);
                    try {
                      await withTimeout(sdk.wallet.switchChain(), WALLET_TIMEOUT_MS, "PREMIUM_PREPARE_TIMEOUT");
                    } catch (err) {
                      if (mountedRef.current && attempt === switchRef.current) setError(decodeContractError(err));
                    } finally {
                      if (mountedRef.current && attempt === switchRef.current) {
                        switchBusyRef.current = false;
                        setSwitching(false);
                      }
                    }
                  }}
                  className={quietGlassBtn}
                >
                  {t("actions.switchNetwork")}
                </button>
              </div>
            ) : null}

            {readError ? (
              <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-rose-400/40 bg-rose-950/35 px-3.5 py-2.5 text-xs text-rose-100 backdrop-blur-md">
                <div className="min-w-0 flex-1 space-y-0.5">
                  <div className="font-semibold text-rose-200">{t("reader.failedTitle")}</div>
                  <div className="text-rose-100/85">{readError} {snapshot ? t("reader.stale") : null}</div>
                </div>
                <button
                  type="button"
                  disabled={loadingReader}
                  onClick={() => void loadData()}
                  className={quietGlassBtn}
                >
                  <RefreshCw className={`h-3.5 w-3.5 ${loadingReader ? "animate-spin" : ""}`} aria-hidden="true" />
                  {t("reader.retryBtn")}
                </button>
              </div>
            ) : null}

            {!readError && !snapshot ? (
              <Alert tone="info" className="mt-2.5 text-xs leading-5 backdrop-blur-md">
                {t("reader.loading")}
              </Alert>
            ) : null}

            {waitingMarket && active.isPremiumEnabled && !dexAvailable ? (
              <div role="status" className="mt-2 text-sm text-amber-200">{t("tx.marketPending")}</div>
            ) : null}
            {pending.map(tx => {
              if (tx.status === "signing" && busyAction === tx.action) return null;
              const signing = tx.status === "signing" || tx.status === "submission_unknown";
              const label = tx.kind === "approve" ? t("tx.approval")
                : tx.action === "inject" ? t("inject.title")
                : tx.action === "stake" ? t("silver.stake") : tx.action === "redeem" ? t("silver.sell")
                : claimItems.find(item => item.action === tx.action)?.cta;
              const detail = tx.kind === "approve" ? t("tx.allowance")
                : tx.action === "inject" ? t("tx.pool") : t("tx.syncDetailReader");
              const status = signing ? t("tx.walletUnknown") : tx.status === "reverted" ? t("errors.txReverted")
                : tx.status === "confirming" ? t("tx.confirming") : tx.status === "unknown" ? t("tx.unknownReceipt")
                : t("tx.confirmedSyncing", undefined, {detail});
              return (
                <div key={tx.action} role="status" className="mt-2.5 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#818cf8]/40 bg-[#0d1224]/75 px-3.5 py-2.5 text-xs text-[#e2e8f0]">
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="font-medium leading-5">{label} · {status}</div>
                    {tx.hash ? <div className="select-all break-all font-mono text-[11px] text-[#c2cee6]">{tx.hash}</div> : null}
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {tx.hash && context.explorerBaseUrl ? (
                      <button type="button" className={quietGlassBtn} onClick={() => tx.hash && sdk.openExplorerTx(tx.hash)}>
                        {t("tx.viewExplorer")}
                      </button>
                    ) : null}
                    {tx.status !== "confirming" && !tx.unresolved ? (
                      <button type="button" className={quietGlassBtn} disabled={busyAction !== null || loadingReader}
                        onClick={() => void handleRecheckPendingTx(tx)}>
                        <RefreshCw className="h-3.5 w-3.5" aria-hidden="true"/>
                        {signing ? t("tx.walletChecked") : tx.status === "unknown" ? t("tx.recheckBtn") : t("tx.syncRefreshBtn")}
                      </button>
                    ) : null}
                  </div>
                </div>
              );
            })}

            {error ? (
              <Alert tone="danger" className="mt-2.5 text-xs leading-5 backdrop-blur-md">
                {error}
              </Alert>
            ) : null}

        </header>
        {help === "rules" && hasRealSnapshot ? (
          <section className="mt-3 space-y-2 rounded-xl border border-white/15 bg-[#191725] px-4 py-4 text-sm leading-6 text-[#d9d5ea] sm:px-7 lg:px-11">
            <div className="flex items-center justify-between gap-2">
              <h3 className={sectionTitle}>{t("silver.rules")}</h3>
              <button type="button" className={quietGlassBtn} onClick={() => setHelp(null)}>{t("actions.close")} <X className="h-4 w-4" aria-hidden="true" /></button>
            </div>
            <p>{t("silver.ruleLock", undefined, {days: active.config.lockDays})} {context.chainId === 97 ? t("stake.firstReleaseTest") : t("stake.firstReleaseVal")}</p>
            <p>{t("silver.ruleShare")} {t("stake.weightVal")}</p>
            <p>{t("silver.quotaHelp")} {t("silver.ruleSale")}</p>
            <div className="flex flex-wrap gap-x-6 gap-y-1 text-[#edeaff]">
              <span className={vaultInk.floor}>{t("silver.sellRate")} +{premiumExtra}%</span>
            </div>
          </section>
        ) : null}
      <div aria-hidden="true" className="pointer-events-none absolute inset-0 -z-10 overflow-hidden bg-[#080913]">
        <div className="absolute inset-y-0 -left-[26%] w-[152%] sm:-left-[5%] sm:w-[110%]">
          <SilverCanvas playing={playing} />
        </div>
        <div className="absolute inset-0 bg-[linear-gradient(180deg,rgba(4,6,16,0.28),transparent_22%,transparent_78%,rgba(4,6,16,0.32))]" />
      </div>
      {hasRealSnapshot ? <>
      <section data-section="vault" aria-label={t("vault.details")} className="mt-3 min-w-0 md:mt-4">
        <h3 className="sr-only">{t("vault.details")}</h3>
        <dl className={quadGrid}>
          {overview.map(({label,value,full,unit,tone}) => (
            <div key={label} className={`${glassCard} flex flex-col justify-start max-md:bg-[#080b1b]/30 px-2.5 py-3 [container-type:inline-size] min-[380px]:px-3 md:py-3.5 lg:px-4 lg:py-4 xl:px-5`}>
              <dt className="truncate text-xs font-medium text-[#c0cce3] lg:text-[13px]">{label}</dt>
              <dd title={stats ? `${full} ${unit}` : undefined} className="mt-2 flex min-w-0 flex-nowrap items-baseline gap-x-1 tabular-nums sm:gap-x-1.5">
                <strong className={`min-w-0 truncate whitespace-nowrap text-[clamp(16px,calc(16cqi_-_5px),30px)] font-semibold leading-none tracking-[-0.03em] ${stats ? tone : vaultInk.label}`}>{value}</strong>
                {stats ? <span className="shrink-0 whitespace-nowrap text-[11px] font-medium text-[#b3bfd9] sm:text-xs xl:text-sm">{unit}</span> : null}
              </dd>
            </div>
          ))}
        </dl>
        {stats ? (
          <div className="mt-4 min-w-0 lg:mt-5">
            <h3 className={`${sectionHeading} ${waveCaption} mb-2.5 w-fit`}>{t("panel.poolSplit")}</h3>
            <div className={quadGrid}>
              {poolItems.map((pool,idx) => (
                <button key={pool.key} type="button" aria-expanded={poolFocus === idx}
                  onClick={() => setPoolFocus(poolFocus === idx ? -1 : idx)}
                  className={`${glassCard} group flex w-full flex-col max-md:bg-[#080b1b]/30 justify-between gap-2.5 px-2.5 py-3 text-left transition-colors hover:border-white/55 aria-expanded:border-white/70 sm:px-3.5 lg:px-4`}>
                  <span className="flex w-full flex-wrap items-baseline justify-between gap-x-1 text-[12px] font-medium text-[#ebedf8] lg:text-[13px]">
                    <span>{pool.label}</span>
                    <span className={`font-semibold tabular-nums ${pool.tone}`}>{formatBpsPercent(pool.bps)}%</span>
                  </span>
                  <span className={`h-1.5 ${railTrack}`} aria-hidden="true">
                    <span className={`${railLight} ${pool.tone}`} style={{width: `${pool.bps/100}%`}} />
                  </span>
                  <span className="flex w-full min-w-0 items-center gap-1">
                    <span title={`${pool.fullDisplay} ${pool.unit}`} className="flex min-w-0 flex-1 flex-nowrap items-baseline gap-x-1 text-[11px] font-medium leading-tight text-[#b3bfd9]">
                      <span className="sr-only shrink-0 whitespace-nowrap lg:not-sr-only">{t("panel.balance")}</span>
                      <strong className="min-w-0 truncate whitespace-nowrap text-[14px] font-semibold tracking-tight text-white tabular-nums min-[380px]:text-[16px] sm:text-lg lg:text-xl">{pool.display}</strong>
                      <span className="shrink-0 whitespace-nowrap">{pool.unit}</span>
                    </span>
                    <ChevronDown className={`ml-auto h-3.5 w-3.5 shrink-0 text-[#d2d7ec] transition-transform group-hover:text-white ${poolFocus === idx ? "rotate-180" : ""}`} aria-hidden="true"/>
                  </span>
                </button>
              ))}
            </div>
            {poolItems.map((pool,idx) => {
              if (poolFocus !== idx) return null;
              const ledgerCols =
                pool.rows.length <= 2
                  ? "grid-cols-1 sm:grid-cols-2"
                  : pool.rows.length === 3
                    ? "grid-cols-1 sm:grid-cols-3"
                    : pool.rows.length === 4
                      ? "grid-cols-2 lg:grid-cols-4"
                      : pool.rows.length === 5
                        ? "grid-cols-2 sm:grid-cols-3 lg:grid-cols-5"
                        : "grid-cols-2 sm:grid-cols-3 lg:grid-cols-6";
              return (
                <section key={pool.key} aria-label={pool.label} className={`${glassCard} mt-3 bg-[#090c19]/65 p-3 sm:p-4`}>
                  <div className="mb-3 flex items-center justify-between gap-2 text-sm font-semibold text-white">
                    <h4 className={pool.tone}>{pool.label} · {t("panel.ledger")}</h4>
                    <button type="button" aria-label={t("actions.close")} onClick={()=>setPoolFocus(-1)} className="flex h-8 w-8 items-center justify-center rounded-full hover:bg-white/10"><X className="h-4 w-4" aria-hidden="true" /></button>
                  </div>
                  <dl className={`grid gap-2.5 sm:gap-3 ${ledgerCols}`}>
                    {pool.rows.map(([label,amount,unit,fullAmount]) => (
                      <div key={label} className="min-w-0 rounded-lg border border-white/[0.10] bg-[#060916]/65 px-3 py-2.5">
                        <dt className="truncate text-xs font-medium text-[#abb6ce]">{label}</dt>
                        <dd
                          title={unit ? `${fullAmount} ${unit}` : fullAmount}
                          className="mt-1.5 flex min-w-0 flex-nowrap items-baseline gap-x-1 text-sm font-semibold leading-tight tabular-nums text-white sm:text-[15px]"
                        >
                          <span className="min-w-0 truncate whitespace-nowrap">{amount}</span>
                          {unit ? <span className="shrink-0 whitespace-nowrap text-xs font-medium text-[#b3bfd9]">{unit}</span> : null}
                        </dd>
                      </div>
                    ))}
                  </dl>
                </section>
              );
            })}
            {buybackEnabled ? (
              <div className={`${glassCard} mt-3 flex flex-col gap-2 bg-[#090c1b]/55 px-3 py-2.5 sm:flex-row sm:items-center sm:gap-4 sm:px-4`}>
                <div className="flex shrink-0 items-center gap-2 text-xs font-medium text-[#e6ecff]">
                  <span
                    aria-hidden="true"
                    className={`h-2 w-2 shrink-0 rounded-full ${buybackScheduled ? "bg-[#9eb8ff] shadow-[0_0_10px_#8eaaff]" : "bg-[#7f8ba8]"}`}
                  />
                  <span className="whitespace-nowrap">{t("panel.countdown")}</span>
                </div>
                <div
                  role="progressbar"
                  aria-label={t("panel.countdown")}
                  aria-valuemin={0}
                  aria-valuemax={100}
                  aria-valuenow={buybackProgressExact}
                  className="relative h-2 min-w-0 flex-1 overflow-hidden rounded-full bg-white/[0.12] shadow-[inset_0_0_0_1px_rgba(255,255,255,0.12)]"
                >
                  <div
                    className="h-full rounded-full bg-[linear-gradient(90deg,#62a6ff,#9cb6ff_55%,#dbe5ff)] shadow-[0_0_12px_rgba(156,182,255,0.7)] transition-[width] duration-700 ease-linear"
                    style={{ width: `${buybackProgressPct}%` }}
                  />
                </div>
                <div className="flex shrink-0 items-center justify-end text-xs tabular-nums">
                  <strong className={`whitespace-nowrap font-semibold ${buybackScheduled ? vaultInk.buyback : vaultInk.label}`}>
                    {buybackCountdownLabel}
                  </strong>
                </div>
              </div>
            ) : null}
          </div>
        ) : null}
      </section>

      <div className="mt-4 grid min-w-0 grid-cols-1 items-start gap-4 lg:mt-5 [@container(min-width:960px)]:grid-cols-[minmax(0,11fr)_minmax(0,9fr)] [@container(min-width:960px)]:gap-5">
        <section data-section="actions" aria-label={t("panel.actions")}
          className={`${glassCard} flex min-w-0 flex-col overflow-hidden bg-[#090b1c]/50 [container-type:inline-size]`}>
          <div role="tablist" aria-label={t("panel.actions")}
            className="grid min-w-0 grid-cols-2 border-b border-white/15 bg-[#0b0e20]/75">
            {operations.map(({ action, title, badge }) => (
              <button type="button" key={action} id={`${injectId}-action-${action}`}
                ref={node => { actionTabRefs.current[action] = node; }}
                role="tab" aria-label={title} aria-selected={actionTab === action} aria-controls={`${injectId}-panel-${action}`}
                tabIndex={actionTab === action ? 0 : -1}
                onClick={() => { if (action !== actionTab && busyAction === actionTab) activityRef.current += 1; setActionTab(action); setHelp(null); }}
                onKeyDown={event => {
                  if (!["ArrowLeft", "ArrowRight", "Home", "End"].includes(event.key)) return;
                  event.preventDefault();
                  const next = event.key === "Home" ? "stake" : event.key === "End" ? "redeem"
                    : action === "stake" ? "redeem" : "stake";
                  if (next !== actionTab && busyAction === actionTab) activityRef.current += 1;
                  setActionTab(next);
                  setHelp(null);
                  actionTabRefs.current[next]?.focus();
                }}
                className={`min-h-12 min-w-0 px-1.5 py-2 text-sm font-semibold text-[#b3bfd9] sm:min-h-[54px] sm:py-3 transition-colors hover:bg-white/[0.08] focus-visible:-outline-offset-4 aria-selected:text-white sm:text-base ${action === "stake"
                  ? "aria-selected:bg-[linear-gradient(180deg,#86d4ff08,#86d4ff24)] aria-selected:shadow-[inset_0_-2px_#86d4ff]"
                  : "aria-selected:bg-[linear-gradient(180deg,#ffd18b08,#ffd18b20)] aria-selected:shadow-[inset_0_-2px_#ffd18b]"}`}>
                <span className="flex flex-wrap items-center justify-center gap-x-1.5 gap-y-1">
                  {title}
                  <span className={`rounded-md px-1.5 py-0.5 text-[11px] font-medium tabular-nums sm:text-xs ${action === "stake" ? "bg-[#86d4ff]/10 text-[#86d4ff]" : "bg-[#ffd18b]/10 text-[#ffd18b]"}`}>{badge}</span>
                </span>
              </button>
            ))}
          </div>
          <div className="mx-3 border-b border-white/[0.16] py-3 min-[380px]:mx-4 sm:py-4 lg:mx-5">
            <dl aria-label={actionTab === "stake" ? t("account.locks") : t("silver.sell")}
              className="grid min-w-0 grid-cols-3 divide-x divide-white/15 text-center tabular-nums">
              {actionSummary.map(({label, value, tone, hint, full, pool}) => {
                const unit = pool ? active.quoteSymbol : tokenSymbol;
                const visible = pool || hasAccount;
                return (
                  <div key={label} className="flex min-w-0 flex-col items-center gap-1 px-1 [@container(min-width:400px)]:gap-1.5 [@container(min-width:400px)]:px-2">
                    <dt className="flex max-w-full items-center text-[11px] font-medium leading-4 text-[#abb6ce] [@container(min-width:310px)]:text-xs">
                      {hint ? (
                        <button type="button" aria-expanded={help === "quota"} aria-controls={`${injectId}-quota-help`}
                          onClick={() => setHelp(help === "quota" ? null : "quota")}
                          className="inline-flex min-w-0 items-center [@container(min-width:310px)]:gap-0.5 hover:text-white">
                          <span className="truncate">{label}</span><CircleHelp className="h-3 w-3 shrink-0" aria-hidden="true"/>
                        </button>
                      ) : <span className="truncate">{label}</span>}
                    </dt>
                    <dd title={visible ? `${full ?? value} ${unit}` : undefined}
                      className={`flex max-w-full flex-nowrap items-baseline justify-center gap-x-1 text-[13px] font-semibold leading-tight [@container(min-width:310px)]:text-sm [@container(min-width:440px)]:text-base [@container(min-width:580px)]:text-lg ${tone}`}>
                      <span className="min-w-0 truncate whitespace-nowrap">{!visible ? "—" : value}</span>
                      <span className="shrink-0 whitespace-nowrap text-[11px] font-medium leading-4 text-[#b3bfd9]">{unit}</span>
                    </dd>
                  </div>
                );
              })}
            </dl>
            <p id={`${injectId}-quota-help`} hidden={help !== "quota"} className="mt-2 text-xs leading-5 text-[#e2e8ff]">
              {t("silver.quotaHelp")} {actionTab === "redeem" ? t("redeem.limitHelp") : null}
            </p>
          </div>
          {operations.map(({ action, status }) => {
            const staking = action === "stake";
            const amount = staking ? parsedStakeAmount : parsedRedeemAmount;
            const balance = staking ? active.userTokenBalance : sale.limit;
            const canSellNow = effectiveDexEnabled && cooldownRemainingSec === 0;
            const amountTone = staking ? vaultInk.stake : vaultInk.floor;
            const amountInput = staking ? stakeInput : redeemInput;
            const amountId = `${injectId}-amount-${action}`;
            const placeholder = staking ? t("stake.placeholder") : t("redeem.placeholder");
            const err = staking
              ? stakeBlockError || (stakeInput.trim() && parsedStakeAmount <= 0n ? t("errors.amountRequired") : null)
              : redeemBlockError || (redeemInput.trim() && parsedRedeemAmount <= 0n ? t("errors.amountRequired") : null);
            const showSaleEstimate = !staking && hasAccount && canSellNow && amount > 0n && !err;
            return (
              <section key={action} aria-labelledby={`${injectId}-action-${action}`} id={`${injectId}-panel-${action}`} role="tabpanel"
                className={`${actionTab === action ? "flex" : "hidden"} min-w-0 flex-col gap-3 p-3 text-[13px] text-[#e2e5f5] min-[380px]:p-4 lg:gap-4 lg:p-5`}>
                <div className="min-w-0 [container-type:inline-size]">
                  <div className={`rounded-xl border bg-[#070a17]/75 px-3 pt-2.5 transition-colors focus-within:ring-2 [@container(min-width:420px)]:px-4 ${staking
                    ? "border-[#8499be]/45 focus-within:border-[#86d4ff] focus-within:ring-[#86d4ff]/15"
                    : "border-[#b8a588]/45 focus-within:border-[#ffd18b] focus-within:ring-[#ffd18b]/15"}`}>
                    <div className="flex flex-wrap items-baseline justify-between gap-x-2 gap-y-1">
                      <label htmlFor={amountId} className="flex w-full min-w-0 items-center justify-between gap-2 text-sm font-semibold text-[#f4f7ff] [@container(min-width:420px)]:w-auto [@container(min-width:420px)]:text-[15px]">
                        {t(staking ? "stake.amount" : "redeem.amount")}
                        <span className={`[overflow-wrap:anywhere] [@container(min-width:420px)]:hidden ${amountTone}`}>{tokenSymbol}</span>
                      </label>
                      <span
                        title={hasAccount ? `${formatAmount(active.userTokenBalance, tokenDecimals, 6)} ${tokenSymbol}` : undefined}
                        className="flex min-w-0 flex-nowrap items-center gap-x-1 text-[11px] text-[#b3bfd9] [@container(min-width:280px)]:gap-x-1.5 [@container(min-width:280px)]:text-xs [@container(min-width:420px)]:text-[13px]"
                      >
                        <Wallet className="hidden h-3.5 w-3.5 shrink-0 [@container(min-width:420px)]:block" aria-hidden="true"/>
                        <span className="shrink-0 whitespace-nowrap">{t("stake.walletBalance")}</span>
                        <strong className="min-w-0 truncate whitespace-nowrap font-medium tabular-nums text-[#e1ebff]">{hasAccount ? tokenCompact(active.userTokenBalance) : "—"} {tokenSymbol}</strong>
                      </span>
                    </div>
                    <div className={`flex min-h-12 min-w-0 items-center gap-2 [@container(min-width:420px)]:min-h-14 ${amountInput.length > 19 ? "-mx-1.5 [@container(min-width:280px)]:mx-0" : ""}`}>
                      <input id={amountId} type="text" inputMode="decimal" autoComplete="off" aria-label={placeholder} placeholder="0.00"
                        disabled={busyAction === action} aria-invalid={Boolean(err)} aria-describedby={err ? `${amountId}-error` : undefined} value={amountInput}
                        onChange={e => staking ? setStakeInput(e.currentTarget.value) : setRedeemInput(e.currentTarget.value)}
                        className={`min-h-10 w-0 min-w-0 flex-1 border-0 bg-transparent p-0 font-semibold tabular-nums text-white outline-none placeholder:font-medium placeholder:text-[#939dbb] ${amountInput.length > 19
                          ? "font-mono text-base tracking-[-0.06em] [@container(min-width:280px)]:font-sans [@container(min-width:280px)]:tracking-[-0.035em] [@container(min-width:350px)]:text-lg [@container(min-width:540px)]:text-[23px]"
                          : "text-lg tracking-tight [@container(min-width:300px)]:text-[22px] [@container(min-width:420px)]:text-[26px]"}`}/>
                      <span className={`hidden max-w-[38%] border-l border-white/20 pl-3 text-right text-base font-semibold [overflow-wrap:anywhere] [@container(min-width:420px)]:block ${amountTone}`}>{tokenSymbol}</span>
                    </div>
                  </div>
                  <div className="mt-2 grid min-w-0 grid-cols-4 gap-1.5 [@container(min-width:420px)]:gap-2.5">
                    {PRESET_PERCENTS.map(pct => {
                      const chosen = amount > 0n && amount === (balance * BigInt(pct)) / 100n;
                      return (
                        <button type="button" key={pct} aria-pressed={chosen} disabled={balance <= 0n || busyAction === action}
                          onClick={() => staking ? setStakeByPercent(pct) : setRedeemByPercent(pct)}
                          className={`inline-flex min-h-10 min-w-0 items-center justify-center rounded-lg border px-1 text-[13px] font-semibold tabular-nums transition-colors disabled:cursor-not-allowed disabled:opacity-50 [@container(min-width:420px)]:min-h-9 ${chosen ? (staking ? "border-[#ace6ff] bg-[#a5deff] text-[#11152a]" : "border-[#ffdfae] bg-[#ffd18b] text-[#21172a]") : staking ? "border-white/15 bg-white/[0.065] text-[#f4f6ff] hover:border-white/50 hover:bg-white/15" : "border-white/15 bg-[#090b1c]/75 text-[#e2e6f9] hover:border-[#bebdff]/60 hover:bg-white/10"}`}>
                          {pct === 100 ? t("actions.percent100") : `${pct}%`}
                        </button>
                      );
                    })}
                  </div>
                  {staking ? (
                    <div className="mt-2 flex flex-wrap items-baseline justify-between gap-1 text-xs tabular-nums text-[#b3bfd9] [@container(min-width:420px)]:text-[13px]">
                      {active.config.minStakePrincipal > 0n ? (
                        <span>{t("stake.minStakeHint", undefined, {min:formatAmount(active.config.minStakePrincipal,tokenDecimals,6),symbol:tokenDisplayUnit})}</span>
                      ) : null}
                      {hasAccount && status ? <span className="ml-auto">{status}</span> : null}
                    </div>
                  ) : (
                    <div className="mt-2 flex min-w-0 flex-wrap items-baseline justify-between gap-x-2 gap-y-1 text-xs tabular-nums text-[#b3bfd9] [@container(min-width:420px)]:text-[13px]">
                      <span
                        title={hasAccount && canSellNow ? `${formatAmount(sale.limit, tokenDecimals, 6)} ${tokenSymbol}` : undefined}
                        className="min-w-0 whitespace-nowrap"
                      >
                        {t("redeem.limit")} <strong className="font-semibold text-[#f6e1bf]">{hasAccount && canSellNow ? tokenCompact(sale.limit) : "—"} {tokenSymbol}</strong>
                      </span>
                      <span className="ml-auto inline-flex flex-wrap items-center justify-end gap-x-2 gap-y-1">
                        {canSellNow && !baseWriteDisabled && sale.limit > 0n ? (
                          <span className="hidden items-center gap-1.5 text-[#70e7ba] [@container(min-width:460px)]:inline-flex">
                            <span aria-hidden="true" className="h-1.5 w-1.5 rounded-full bg-[#94eac9]"/>{t("redeem.ready")}
                          </span>
                        ) : null}
                        {status ? <span className={cooldownRemainingSec > 0 ? vaultInk.floor : vaultInk.label}>{status}</span> : null}
                      </span>
                    </div>
                  )}
                </div>
                {staking ? (
                  <>
                    {referralEnabled && !userIsRootInviter ? (
                      active.userBindingFinalized ? (
                        <div className={metaRow}>
                          {t("silver.inviter")}
                          {active.userInviter.toLowerCase() !== ZERO_ADDRESS.toLowerCase()
                            ? <AddressLink address={active.userInviter} explorerBaseUrl={context.explorerBaseUrl} />
                            : <span>{t("silver.noInviter")}</span>}
                        </div>
                      ) : (
                        <div className="min-w-0">
                          <label className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1">
                            <span className="text-xs sm:text-[13px]">{t("compact.inviter")}</span>
                            <input type="text" disabled={busyAction === "stake"} value={inviterInput} autoComplete="off" onChange={e=>setInviterInput(e.currentTarget.value)}
                              placeholder={inviterPlaceholder} aria-describedby={`${injectId}-invite-info`}
                              className="min-h-10 w-full min-w-0 rounded-lg border border-white/20 bg-[#090b1b]/50 px-2 text-base text-white outline-none placeholder:text-[12px] placeholder:text-[#9faac5] focus:border-white/70 sm:min-h-9 sm:w-0 sm:flex-1 sm:px-3 sm:text-[13px]"/>
                          </label>
                          <span id={`${injectId}-invite-info`} className="sr-only">{inviterPlaceholder}</span>
                          <div role="status" className="text-[13px] empty:hidden">
                            {inviterCheck.checking ? (
                              <span>{t("stake.inviterChecking")}</span>
                            ) : inviterCheck.checkError ? (
                              <span className="text-[#ffdaa4]">{t("stake.inviterCheckFailed")} <button type="button" className="underline" disabled={inviterCheck.checking} onClick={() => setInviterRetrySeq((n) => n + 1)}>{t("reader.retryBtn")}</button></span>
                            ) : inviterCheck.valid === true ? (
                              <span className="text-[#a2f3d9]">{t("stake.inviterValid")}</span>
                            ) : inviterCheck.valid === false ? (
                              <span className="text-[#ffb6bf]">
                                {inviterCheck.reason === "self" ? t("stake.inviterInvalidSelf")
                                  : inviterCheck.reason === "userIsRoot" ? t("stake.inviterInvalidRoot")
                                    : t("stake.inviterInvalidUnqualified")}
                              </span>
                            ) : null}
                          </div>
                        </div>
                      )
                    ) : null}
                    <dl className="grid min-w-0 grid-cols-1 items-start gap-y-2.5 rounded-xl border border-[#86d4ff]/20 [@container(min-width:490px)]:grid-cols-2 bg-[linear-gradient(105deg,#86d4ff10,#a8b7ff08)] px-3 py-3 text-xs tabular-nums text-[#b3bfd9] [overflow-wrap:anywhere] [@container(min-width:420px)]:px-4 [@container(min-width:420px)]:text-[13px]">
                      <div className="flex min-w-0 flex-wrap items-baseline justify-between gap-x-1.5 gap-y-1 [@container(min-width:490px)]:block [@container(min-width:490px)]:pr-2">
                        <dt className="flex items-center gap-1.5">
                          <Clock3 className="hidden h-3.5 w-3.5 shrink-0 text-[#9ddafe] [@container(min-width:490px)]:block" aria-hidden="true"/>{t("compact.first")}
                        </dt>
                        <dd className="ml-auto font-semibold leading-5 text-[#f2f6ff] [@container(min-width:490px)]:mt-1.5 [@container(min-width:490px)]:text-[15px]">
                          {context.chainId === 97 ? t("stake.firstReleaseTest") : t("stake.firstReleaseVal")}
                        </dd>
                      </div>
                      <div className="flex min-w-0 flex-wrap items-baseline justify-between gap-x-1.5 gap-y-1 border-white/15 [@container(min-width:490px)]:block [@container(min-width:490px)]:border-l [@container(min-width:490px)]:pl-4 [@container(min-width:490px)]:text-right">
                        <dt>{t(context.chainId === 97 ? "panel.releaseMinute" : "panel.releaseDaily")}</dt>
                        <dd
                          title={hasRealSnapshot && active.config.lockDays > 0 && amount > 0n && !err ? `${formatAmount(dailyReleaseEstimate, tokenDecimals, 6)} ${tokenDisplayUnit}` : undefined}
                          className="ml-auto whitespace-nowrap text-right text-sm font-semibold leading-5 text-[#86d4ff] [@container(min-width:490px)]:mt-1.5 [@container(min-width:490px)]:text-lg [@container(min-width:490px)]:leading-5"
                          aria-live="polite"
                        >
                          {hasRealSnapshot && active.config.lockDays > 0
                            ? amount > 0n && !err
                              ? <>{tokenCompact(dailyReleaseEstimate)} <span className="text-xs font-medium text-[#c0d3eb]">{tokenDisplayUnit}</span></>
                              : <>{formatBpsPercent(Number(cycleBps))}%</>
                            : "—"}
                        </dd>
                      </div>
                      {firstBps !== cycleBps ? (
                        <div className="col-span-full flex flex-wrap items-baseline justify-between gap-1">
                          <dt>{t("silver.firstAmount")}</dt>
                          <dd className="font-medium text-white">{amount > 0n && !err ? `${tokenText(firstReleaseEstimate)} ${tokenSymbol}` : `${formatBpsPercent(Number(firstBps))}%`}</dd>
                        </div>
                      ) : null}
                    </dl>
                  </>
                ) : (
                  <label className="grid min-h-10 min-w-0 cursor-pointer grid-cols-[18px_minmax(0,1fr)_auto] items-center gap-x-2.5 gap-y-1 rounded-lg text-xs has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-[#ffd18b] [@container(min-width:420px)]:text-[13px] [@container(min-width:540px)]:grid-cols-[18px_auto_minmax(0,1fr)_auto]">
                    <input type="checkbox" checked={useUnclaimedFirst} aria-label={t("panel.fromReleased")}
                      disabled={busyAction === "redeem"} onChange={e => setUseUnclaimedFirst(e.target.checked)} className="peer sr-only"/>
                    <span aria-hidden="true" className="inline-flex h-[18px] w-[18px] shrink-0 items-center justify-center rounded-[5px] border border-white/40 bg-[#0d1023] text-transparent peer-checked:border-[#ffd18b] peer-checked:bg-[#ffd18b] peer-checked:text-[#171930]">
                      <Check className="h-3.5 w-3.5" strokeWidth={3}/>
                    </span>
                    <span className="font-medium text-[#f2f3ff]">{t("panel.fromReleased")}</span>
                    <span className="col-span-2 col-start-2 row-start-2 text-xs leading-4 text-[#b3bfd9] [@container(min-width:540px)]:col-auto [@container(min-width:540px)]:row-auto">{t(useUnclaimedFirst ? "redeem.sourceHint" : "redeem.walletHint")}</span>
                    <span className="text-right text-[11px] font-medium text-[#f6d69d] [@container(min-width:420px)]:text-xs">
                      {useUnclaimedFirst ? t("redeem.oneClickBadge") : t("redeem.walletOnly")}
                    </span>
                  </label>
                )}
                {(() => {
                  const inviterShownInline =
                    staking &&
                    err !== null &&
                    (err === t("stake.inviterChecking") ||
                      err === t("stake.inviterCheckFailed") ||
                      err === t("stake.inviterInvalidSelf") ||
                      err === t("stake.inviterInvalidRoot") ||
                      err === t("stake.inviterInvalidUnqualified"));
                  if (err && !inviterShownInline) {
                    return <p id={`${amountId}-error`} role="status" className="rounded-lg bg-[#441f25]/80 p-2 text-xs leading-5 text-[#ffd6bd] sm:text-[13px]">{err}</p>;
                  }
                  if (!staking && canSellNow && sale.poolLimited) {
                    return <p role="status" className="text-xs leading-5 text-[#ffe0ac]">{t("redeem.poolLimit", undefined, {amount:tokenText(sale.limit),symbol:tokenSymbol})}</p>;
                  }
                  return null;
                })()}
                <div className="flex min-w-0 flex-col">
                  <div className="flex min-w-0 flex-col gap-3">
                    {!staking ? (
                      <dl className="grid min-w-0 grid-cols-1 items-start gap-y-2.5 rounded-xl border border-[#ffd18b]/20 bg-[linear-gradient(105deg,#ffd18b0b,#ffbe6412)] px-3 py-3 text-xs tabular-nums text-[#b3bfd9] [overflow-wrap:anywhere] [@container(min-width:420px)]:px-4 [@container(min-width:420px)]:text-[13px] [@container(min-width:490px)]:grid-cols-2">
                        <div data-sale-source="principal" className="flex min-w-0 flex-wrap items-baseline justify-between gap-x-1.5 gap-y-1 [@container(min-width:490px)]:block [@container(min-width:490px)]:pr-2">
                          <dt>{t("redeem.fromPrincipal")}</dt>
                          <dd title={showSaleEstimate ? `${tokenText(sale.fromPrincipal)} ${tokenSymbol}` : undefined} className={`ml-auto whitespace-nowrap font-semibold leading-5 [@container(min-width:490px)]:mt-1.5 [@container(min-width:490px)]:text-[15px] ${showSaleEstimate && sale.fromPrincipal > 0n ? vaultInk.stake : vaultInk.label}`}>
                            {showSaleEstimate ? <>{tokenCompact(sale.fromPrincipal)} <span className="text-xs font-medium text-[#b3bfd9]">{tokenSymbol}</span></> : "—"}
                          </dd>
                        </div>
                        <div data-sale-source="wallet" className="flex min-w-0 flex-wrap items-baseline justify-between gap-x-1.5 gap-y-1 border-white/15 [@container(min-width:490px)]:block [@container(min-width:490px)]:border-l [@container(min-width:490px)]:pl-4 [@container(min-width:490px)]:text-right">
                          <dt>{t("redeem.fromWallet")}</dt>
                          <dd title={showSaleEstimate ? `${tokenText(sale.fromWallet)} ${tokenSymbol}` : undefined} className={`ml-auto whitespace-nowrap font-semibold leading-5 [@container(min-width:490px)]:mt-1.5 [@container(min-width:490px)]:text-[15px] ${showSaleEstimate && sale.fromWallet > 0n ? "text-white" : vaultInk.label}`}>
                            {showSaleEstimate ? <>{tokenCompact(sale.fromWallet)} <span className="text-xs font-medium text-[#b3bfd9]">{tokenSymbol}</span></> : "—"}
                          </dd>
                        </div>
                        <div className="col-span-full flex min-w-0 flex-nowrap items-center justify-between gap-x-2 border-t border-white/[0.12] pt-2.5">
                          <dt className="shrink-0 whitespace-nowrap font-medium text-[#e6e9fa]">{t("redeem.estimateLabel")}</dt>
                          <dd title={showSaleEstimate && active.premiumPriceX18 > 0n ? `≈ ${formatAmount(sale.quote, active.quoteDecimals, 8)} ${active.quoteSymbol}` : undefined} className={`ml-auto min-w-0 truncate whitespace-nowrap text-right text-xl font-semibold leading-tight [@container(min-width:420px)]:text-[22px] ${showSaleEstimate && sale.quote > 0n ? vaultInk.floor : vaultInk.label}`} aria-live="polite">
                            {showSaleEstimate && active.premiumPriceX18 > 0n
                              ? <>≈ {quoteCompact(sale.quote)} <span className="text-[13px] font-medium text-[#f3d9b3]">{active.quoteSymbol}</span></> : "—"}
                          </dd>
                        </div>
                      </dl>
                    ) : null}
                    <button
                      type="button"
                      disabled={action === "stake" ? stakeDisabled : redeemDisabled}
                      aria-label={action === "redeem" && !effectiveDexEnabled && busyAction !== action ? t("redeem.disabledCurve") : undefined}
                      onClick={() => action === "stake" ? void handleStake() : void handleRedeem()}
                      className={`inline-flex min-h-12 w-full items-center justify-center gap-1.5 rounded-xl border px-3 py-2.5 text-[15px] font-semibold leading-tight text-[#0c1628] transition enabled:hover:brightness-110 disabled:cursor-not-allowed disabled:border-white/15 disabled:bg-none disabled:bg-[#232b41] disabled:text-[#aebbd2] ${staking
                        ? "border-[#bfe7ff] bg-[linear-gradient(108deg,#b6e8ff,#87ccff)]"
                        : "border-[#ffe7ba] bg-[linear-gradient(108deg,#ffe4b6,#ffc67a)]"}`}
                    >
                      {busyAction === action ? (
                        <>
                          <RefreshCw className="h-4 w-4 shrink-0 motion-safe:animate-spin" aria-hidden="true" />
                          {getBusyButtonLabel(action)}
                        </>
                      ) : (
                        <>
                          {action === "stake"
                            ? stakeNeedsApproval ? t("stake.approve") : t("stake.submit")
                            : !effectiveDexEnabled ? (
                              <>
                                <span className="lg:hidden">{t("redeem.afterListing")}</span>
                                <span className="hidden lg:inline">{t("redeem.disabledCurve")}</span>
                              </>
                            )
                              : redeemNeedsApproval ? t("redeem.approve") : t("redeem.submit")}
                          <ArrowUpRight className="h-4 w-4 shrink-0" aria-hidden="true" />
                        </>
                      )}
                    </button>
                  </div>
                  {renderActionFeedback(action)}
                </div>
              </section>
            );
          })}
        </section>
        <section data-panel="records" aria-label={t("silver.records")} aria-busy={loadingPage}
          className={`${glassCard} flex min-w-0 flex-col bg-[#0a0c1c]/55 p-3 [container-type:inline-size] sm:p-4 lg:px-5 [@container(min-width:960px)]:col-span-2 [@container(min-width:960px)]:row-start-2`}>
          <div className="flex min-w-0 items-center justify-between gap-2">
            <div className="flex min-w-0 flex-1 flex-col gap-1 [@container(min-width:450px)]:flex-row [@container(min-width:450px)]:items-center [@container(min-width:450px)]:justify-between [@container(min-width:450px)]:pr-1">
              <h3 className={sectionHeading}>
                <button type="button" aria-expanded={ordersOpen} aria-controls={`${injectId}-orders`}
                  onClick={() => setOrdersOpen(open => !open)}
                  className="flex min-h-8 items-center gap-2 text-left hover:text-[#cdcfff] [@container(min-width:450px)]:min-h-10">
                  {t("silver.records")}
                  <span className="rounded-md bg-white/10 px-1.5 text-xs font-medium leading-5 tabular-nums text-[#e4e6f9]">{hasAccount ? active.totalTicketCount : "—"}</span>
                  <ChevronDown aria-hidden="true" className={`h-4 w-4 shrink-0 text-[#ced4ed] motion-safe:transition-transform ${ordersOpen ? "rotate-180" : ""}`}/>
                </button>
              </h3>
              <span
                title={hasAccount ? `${formatAmount(totalUnclaimedPrincipal, tokenDecimals, 6)} ${tokenSymbol}` : undefined}
                className="flex min-w-0 flex-nowrap items-baseline gap-x-1.5 text-[11px] text-[#abb6ce] [@container(min-width:350px)]:text-xs"
              >
                <span className="shrink-0 whitespace-nowrap">{t("tickets.totalClaimable")}</span>
                <strong className={`min-w-0 truncate whitespace-nowrap text-[13px] font-semibold tabular-nums [@container(min-width:450px)]:text-base ${totalUnclaimedPrincipal > 0n ? vaultInk.stake : vaultInk.label}`}>
                  {hasAccount ? tokenCompact(totalUnclaimedPrincipal) : "—"} <span className="text-[11px] font-medium text-[#b3bfd9]">{tokenSymbol}</span>
                </strong>
              </span>
            </div>
            {renderClaimButton(principalClaim)}
          </div>
          {renderActionFeedback(principalClaim.action)}
          <div id={`${injectId}-orders`} hidden={!ordersOpen} className="min-w-0 pt-3">
            <div role="group" aria-label={t("tickets.filter")} className="mb-3 grid w-full grid-cols-3 gap-1 rounded-xl border border-white/10 bg-[#080b19]/65 p-1 [@container(min-width:420px)]:w-fit">
              {filters.map(filter => (
                <button key={filter.key} type="button" aria-pressed={active.ticketFilter === filter.key}
                  disabled={pageBusy || !hasAccount}
                  onClick={() => { if (active.ticketFilter !== filter.key) void handleTicketPageChange(0, filter.key); }}
                  className="inline-flex min-h-9 min-w-0 items-center justify-center gap-1 rounded-lg px-1 text-[11px] font-medium text-[#b3bfd9] transition-colors hover:bg-white/10 aria-pressed:bg-[#303850] aria-pressed:text-white aria-pressed:shadow-[inset_0_0_0_1px_#a5cbff50] disabled:cursor-not-allowed [@container(min-width:320px)]:gap-1.5 [@container(min-width:320px)]:text-xs [@container(min-width:420px)]:px-4 [@container(min-width:420px)]:text-[13px]">
                  {filter.label}
                  {hasAccount ? <span className={`text-[11px] tabular-nums [@container(min-width:320px)]:text-xs ${filter.key === "open" && filter.count > 0 ? "text-[#70e7ba]" : "text-[#c2cee6]"}`}>{filter.count}</span> : null}
                </button>
              ))}
            </div>
            <table className="w-full table-fixed border-collapse text-right text-[11px] leading-5 tabular-nums text-[#f6f7ff] [@container(min-width:300px)]:text-xs [@container(min-width:460px)]:text-[13px] [@container(min-width:590px)]:text-sm">
              <caption className="sr-only">{t("silver.records")} · {tokenSymbol}</caption>
              <thead className="bg-[#a5b0ea]/10 text-[11px] text-[#d2d7ee] [@container(min-width:300px)]:text-xs">
                <tr className="[&>th:first-child]:rounded-l-md [&>th:last-child]:rounded-r-md [&>th]:px-1 [&>th]:py-2 [&>th]:font-medium [@container(min-width:460px)]:[&>th]:px-2 [@container(min-width:590px)]:[&>th]:px-3">
                  <th scope="col" className="w-[28%] text-left [@container(min-width:460px)]:w-[17%] [@container(min-width:620px)]:w-[13%]">
                    <span className="hidden [@container(min-width:460px)]:inline">{t("tickets.number")}</span>
                    <span className="[@container(min-width:460px)]:hidden">{t("silver.position")}</span>
                  </th>
                  <th scope="col" className="hidden w-[14%] text-center [@container(min-width:620px)]:table-cell">{t("tickets.state")}</th>
                  <th scope="col" className="hidden w-[22%] [@container(min-width:460px)]:table-cell [@container(min-width:620px)]:w-[18%]">{t("silver.position")}</th>
                  <th scope="col" className="w-[22%] text-center [@container(min-width:460px)]:w-[20%] [@container(min-width:620px)]:w-[19%]">
                    <span className="hidden [@container(min-width:460px)]:inline">{t("silver.release")}</span>
                    <span className="[@container(min-width:460px)]:hidden">{t(context.chainId === 97 ? "tickets.minutes" : "tickets.days")}</span>
                  </th>
                  {/* Keep all visible widths at 100% when an expanded row spans hidden columns. */}
                  <th scope="col" className="w-1/4 [@container(min-width:460px)]:w-[20.5%] [@container(min-width:620px)]:w-[18%]">
                    <span className="hidden [@container(min-width:300px)]:inline">{t("silver.locked")}</span>
                    <span className="[@container(min-width:300px)]:hidden">{t("tickets.lockedShort")}</span>
                  </th>
                  <th scope="col" className="w-1/4 [@container(min-width:460px)]:w-[20.5%] [@container(min-width:620px)]:w-[18%]">{t("silver.principal")}</th>
                </tr>
              </thead>
              <tbody>
                {active.pagedTickets.length === 0 ? (
                  <tr><td colSpan={6}>
                    <div className="flex min-h-28 items-center justify-center gap-2 px-2 py-6 text-sm text-[#cdcfe4]">
                      <Lock className="h-4 w-4 shrink-0" aria-hidden="true"/>{t(!hasAccount ? "reader.connectOrders" : active.ticketFilter === "all" ? "states.noTickets" : "tickets.noMatches")}
                    </div>
                  </td></tr>
                ) : active.pagedTickets.map(ticket => {
                  const expanded = expandedId === ticket.id;
                  const id = ticket.id.toString();
                  // A ticket is completed as soon as its final release cycle is reached (matured); unclaimed principal/dividends stay claimable.
                  const isDone = ticket.matured;
                  const status = t(isDone ? "tickets.statusSettled" : "tickets.statusActive");
                  const statusColor = isDone ? "text-[#bbc3d8]" : "text-[#70e7ba]";
                  const days = t(context.chainId === 97 ? "silver.minute" : "silver.day", undefined, {
                    day: ticket.currentDay, total: active.config.lockDays,
                  });
                  const principalFull = formatAmount(ticket.principal, tokenDecimals, 5);
                  const principal = tokenCompact(ticket.principal);
                  const lockedFull = formatAmount(ticket.locked, tokenDecimals, 5);
                  const lockedShort = tokenCompact(ticket.locked);
                  const claimableFull = formatAmount(ticket.unclaimedPrincipal, tokenDecimals, 5);
                  const claimableShort = tokenCompact(ticket.unclaimedPrincipal);
                  return (
                    <Fragment key={id}>
                      <tr className={`relative border-b border-white/[0.12] font-medium transition-colors hover:bg-white/[0.05] focus-within:bg-white/[0.07] [&>td]:px-1 [&>td]:py-3 [@container(min-width:460px)]:[&>td]:px-2 [@container(min-width:590px)]:[&>td]:px-3 ${expanded ? "bg-[#acb4ff]/[0.07]" : ""}`}>
                        <th scope="row" className="px-1 text-left font-medium [@container(min-width:460px)]:px-2 [@container(min-width:590px)]:px-3">
                          <button type="button" aria-expanded={expanded} aria-label={`${t("tickets.number")} #${id} · ${principalFull} ${tokenSymbol} · ${status}`}
                            onClick={() => setExpandedId(expanded ? null : ticket.id)}
                            className="flex min-h-12 w-full min-w-0 flex-col items-start justify-center py-1.5 text-left after:absolute after:inset-0">
                            <span title={`${principalFull} ${tokenSymbol}`} className="max-w-full truncate whitespace-nowrap font-semibold text-white [@container(min-width:460px)]:hidden">{principal}</span>
                            <span className="flex items-center gap-0.5 whitespace-nowrap text-[#b6c7ff] [@container(min-width:460px)]:gap-1">
                              <ChevronRight className={`h-3 w-3 shrink-0 transition-transform [@container(min-width:460px)]:h-3.5 [@container(min-width:460px)]:w-3.5 ${expanded ? "rotate-90" : ""}`} aria-hidden="true"/>
                              #{id}
                            </span>
                          </button>
                        </th>
                        <td className="hidden text-center [@container(min-width:620px)]:table-cell [@container(max-width:800px)]:!px-0.5">
                          <span className={`inline-flex items-center justify-center gap-1 whitespace-nowrap rounded-md px-1.5 py-0.5 align-middle text-[11px] font-medium leading-[18px] [@container(min-width:800px)]:gap-1.5 [@container(min-width:800px)]:px-2 [@container(min-width:800px)]:text-xs ${statusColor} ${isDone ? "bg-[#bbc3d8]/10" : "bg-[#6debb7]/10"}`}>
                            {isDone
                              ? <Check aria-hidden="true" className="h-3 w-3" strokeWidth={2.5}/>
                              : <span aria-hidden="true" className="mx-[3px] h-1.5 w-1.5 rounded-full bg-current"/>}
                            {status}
                          </span>
                        </td>
                        <td title={`${principalFull} ${tokenSymbol}`} className="hidden truncate whitespace-nowrap font-semibold [@container(min-width:460px)]:table-cell">{principal}</td>
                        <td className="text-center text-[#c2cce3] [@container(max-width:300px)]:!px-0.5">
                          <span className="hidden whitespace-nowrap [@container(min-width:460px)]:inline">{days}</span>
                          <span className="whitespace-nowrap tracking-tight [@container(min-width:460px)]:hidden">{ticket.currentDay}/{active.config.lockDays}</span>
                          <span className={`mt-0.5 block text-[10px] leading-4 [@container(min-width:300px)]:text-[11px] [@container(min-width:620px)]:hidden ${statusColor}`}>{status}</span>
                        </td>
                        <td title={`${lockedFull} ${tokenSymbol}`} className="truncate whitespace-nowrap">{lockedShort}</td>
                        <td title={`${claimableFull} ${tokenSymbol}`} className={`truncate whitespace-nowrap ${ticket.unclaimedPrincipal > 0n ? "font-semibold text-[#86d4ff]" : "text-[#aeb6ce]"}`}>
                          {claimableShort}
                        </td>
                      </tr>
                      {expanded ? (
                        <tr className="border-t border-white/10 bg-[#080a17]/60">
                          <td colSpan={6} className="p-3 text-left">
                            <dl className="grid gap-3 text-xs [@container(min-width:420px)]:grid-cols-3 [@container(max-width:419px)]:[&>div]:flex [@container(max-width:419px)]:[&>div]:flex-wrap [@container(max-width:419px)]:[&>div]:items-baseline [@container(max-width:419px)]:[&>div]:justify-between [@container(max-width:419px)]:[&_dd]:mt-0">
                              <div><dt className="text-[#abb6ce]">{t("tickets.unreleasedWeight")}</dt><dd className="mt-1">{formatAmount(ticket.weight,tokenDecimals+4,8)} {tokenSymbol}</dd></div>
                              <div><dt className="text-[#abb6ce]">{t("silver.released")}</dt><dd className="mt-1">{formatAmount(ticket.unlocked,tokenDecimals,8)} {tokenSymbol}</dd></div>
                              <div><dt className="text-[#abb6ce]">{t("silver.paid")}</dt><dd className="mt-1">{formatAmount(ticket.principalClaimed,tokenDecimals,8)} {tokenSymbol}</dd></div>
                            </dl>
                          </td>
                        </tr>
                      ) : null}
                    </Fragment>
                  );
                })}
              </tbody>
            </table>
            <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2 pt-3 text-xs text-[#abb6ce]">
              <span className="inline-flex items-center gap-1.5 text-[11px] [@container(min-width:350px)]:text-xs">
                <Info aria-hidden="true" className="hidden h-3.5 w-3.5 shrink-0 [@container(min-width:300px)]:inline"/>{t("silver.keepQuota")}
              </span>
              {total > 0 ? (
                <nav aria-label={t("tickets.pagination")} className="ml-auto flex min-w-0 flex-wrap items-center gap-1">
                  {pageCount > 2 ? (
                    <button type="button" className={pageButton} disabled={pageBusy || !offset}
                      onClick={() => void handleTicketPageChange(0)}>{t("tickets.firstPage")}</button>
                  ) : null}
                  <button type="button" className={pageButton} aria-label={t("tickets.prevPage")}
                    disabled={pageBusy || !offset} onClick={() => void handleTicketPageChange(Math.max(0, offset - pageSize))}>
                    <ChevronLeft className="h-4 w-4" aria-hidden="true"/>
                  </button>
                  <span aria-live="polite" aria-atomic="true" className="flex min-w-0 items-center justify-center gap-1 tabular-nums text-[#f3f5ff]">
                    {loadingPage ? <RefreshCw className="h-4 w-4 motion-safe:animate-spin" aria-label={t("reader.loading")}/> :
                      <><span className="sr-only">{t("tickets.pageNumber", undefined, {page: pageNumber, pages: pageCount})}</span>
                        <span aria-hidden="true" className="inline-flex items-center gap-2 text-[13px] text-[#abb6ce]">
                          <strong className="font-semibold text-white">{pageNumber}</strong>
                          <span className="text-[#909db8]">/</span>{pageCount}
                        </span>
                      </>}
                  </span>
                  <button type="button" className={pageButton} aria-label={t("tickets.nextPage")}
                    disabled={pageBusy || !hasMore} onClick={() => void handleTicketPageChange(nextOffset)}>
                    <ChevronRight className="h-4 w-4" aria-hidden="true"/>
                  </button>
                  {pageCount > 2 ? (
                    <button type="button" className={pageButton} disabled={pageBusy || !hasMore}
                      onClick={() => void handleTicketPageChange((pageCount - 1) * pageSize)}>{t("tickets.lastPage")}</button>
                  ) : null}
                </nav>
              ) : null}
            </div>
            {pageError ? (
              <div role="alert" className="mt-2 flex flex-wrap items-center justify-between gap-2 text-xs text-[#ffc6bd]">
                <span>{t("tickets.pageError")}</span>
                <button
                  type="button"
                  disabled={loadingReader || pageBusy}
                  onClick={() => void loadData()}
                  className="shrink-0 font-medium text-[#e6ecff] underline underline-offset-2 hover:text-white disabled:opacity-50"
                >
                  {t("reader.retryBtn")}
                </button>
              </div>
            ) : null}
          </div>
        </section>
        <div data-section="personal" className="flex min-w-0 flex-col gap-4 [@container(min-width:960px)]:col-start-2 [@container(min-width:960px)]:row-start-1">
          <div data-panel="account" className="grid min-w-0 gap-4">
            <section aria-label={t("dividends.title")} className={summaryPanel}>
              <h3 className={sectionHeading}>{t("dividends.title")}</h3>
              {renderClaim(dividendClaim)}
              <dl className={`${metrics} grid-cols-[1.24fr_1fr_1fr] [@container(min-width:400px)]:grid-cols-3`}>
                {metric(t("dividends.myWeight"), formatCompactAmount(totalMyWeight, tokenDecimals + 4, 4), tokenSymbol, formatAmount(totalMyWeight, tokenDecimals + 4, 4))}
                {metric(t("dividends.sharePct"), `${mySharePct}%`, "", `${mySharePct}%`, vaultInk.dividend)}
                {metric(t("dividends.claimedTotal"), quoteCompact(active.userDividendClaimed), active.quoteSymbol, quoteText(active.userDividendClaimed))}
              </dl>
            </section>
          </div>
          {referralEnabled ? (
            <section data-panel="invites" aria-label={t("referral.heading")} className={summaryPanel}>
              <div className="flex min-w-0 flex-wrap items-center justify-between gap-2">
                <h3 className="flex min-w-0 flex-col gap-1 font-semibold text-[#f9f8ff] [@container(min-width:380px)]:flex-row [@container(min-width:380px)]:items-center [@container(min-width:380px)]:gap-2">
                  <span className="text-base">{t("referral.heading")}</span>
                  <span className={`text-xs font-medium ${vaultInk.referral} [@container(min-width:380px)]:text-sm`}>{t("referral.rates", undefined, {
                    g1: formatBpsPercent(active.config.referralGen1Bps), g2: formatBpsPercent(active.config.referralGen2Bps),
                  })}</span>
                </h3>
                <span className={`inline-flex shrink-0 whitespace-nowrap items-center gap-1.5 rounded-md border border-white/15 bg-[#080b19]/65 px-2 py-1 text-[11px] font-medium ${active.userIsQualifiedInviter ? "text-[#70e7ba]" : vaultInk.label}`}>
                  <span className={active.userIsQualifiedInviter ? "h-1.5 w-1.5 rounded-full bg-[#94eac9]" : "h-1.5 w-1.5 rounded-full bg-[#aeb4ca]"} aria-hidden="true"/>
                  {!hasAccount ? "—" : active.userIsQualifiedInviter ? t("badges.qualifiedInviter") : t("badges.unqualifiedInviter")}
                </span>
              </div>
              {renderClaim(referralClaim)}
              <dl className={`${metrics} grid-cols-2 [@container(min-width:390px)]:grid-cols-[0.8fr_0.8fr_1.2fr_1.2fr]`}>
                {metric(t("referral.directCount"), String(active.userDirectChildCount))}
                {metric(t("referral.indirectCount"), String(active.userIndirectChildCount))}
                {metric(t("referral.claimedTotal"), tokenCompact(active.userReferralPaid), tokenSymbol, formatAmount(active.userReferralPaid, tokenDecimals, 5), vaultInk.referral)}
                {metric(t("referral.poolTokens"), tokenCompact(active.referralPool), tokenSymbol, tokenText(active.referralPool), "text-white", true)}
              </dl>
              {!userIsRootInviter ? (
                <div className="mt-3 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-[#abb6ce]">
                  <span>{t("silver.inviter")}</span>
                  {active.userInviter && active.userInviter !== ZERO_ADDRESS ? (
                    <AddressLink address={active.userInviter} explorerBaseUrl={context.explorerBaseUrl}/>
                  ) : <span className="font-medium text-[#f3f5ff]">{hasAccount ? t("referral.unbound") : "—"}</span>}
                </div>
              ) : null}
            </section>
          ) : null}
        </div>
      </div>

      <section data-section="inject" aria-label={t("inject.title")} className={`${glassCard} mt-4 overflow-hidden lg:mt-5`}>
        <h3>
          <button type="button" aria-expanded={fundingOpen} aria-controls={`${injectId}-funding`}
            onClick={()=>{ if (fundingOpen && busyAction === "inject") activityRef.current += 1; setFundingOpen(!fundingOpen); }}
            className="flex min-h-[52px] w-full min-w-0 items-center justify-between gap-3 px-3 text-left hover:bg-white/[0.05] sm:px-4 lg:px-5">
            <span className={sectionHeading}>{t("inject.title")}</span>
            <ChevronDown className={`h-4 w-4 shrink-0 transition-transform ${fundingOpen ? "rotate-180" : ""}`} aria-hidden="true"/>
          </button>
        </h3>
        <div id={`${injectId}-funding`} hidden={!fundingOpen}>
          <div role="tablist" aria-label={t("panel.destination")} className="flex min-w-0 flex-wrap divide-x divide-white/15 border-y border-white/15 bg-[#070a19]/45">
            {injectTabs.map(tab=>(
              <button key={tab.key} id={`${injectId}-tab-${tab.key}`} role="tab" type="button"
                aria-selected={injectTarget === tab.key} aria-controls={`${injectId}-form`}
                onClick={()=>{
                  if (tab.key === injectTarget) return;
                  if (busyAction === "inject") activityRef.current += 1;
                  setInjectTarget(tab.key);
                  setInjectInput("");
                  if (actionError?.action === "inject") setActionError(null);
                }}
                className={`min-h-11 min-w-0 flex-1 basis-[45%] px-2 py-2 text-[13px] font-medium transition-colors hover:bg-white/10 aria-selected:bg-white/[0.08] aria-selected:shadow-[inset_0_-2px_currentColor] sm:basis-0 sm:text-sm ${injectTarget === tab.key ? vaultInk[tab.key === "trigger" ? "buyback" : tab.key] : vaultInk.label}`}>
                {tab.label}
              </button>
            ))}
          </div>
          <form id={`${injectId}-form`} role="tabpanel" aria-labelledby={`${injectId}-tab-${injectTarget}`}
            className="min-w-0 bg-[#060918]/50 p-3 sm:p-4 lg:p-5"
            onSubmit={event => {
              event.preventDefault();
              if (!injectDisabled) void handleInject();
            }}>
            <div className="mb-3 flex flex-wrap items-baseline justify-between gap-x-3 gap-y-2 text-[13px] text-[#becae1] sm:text-sm">
              <p aria-live="polite">{injectDescription}</p>
              <span
                title={hasAccount ? `${formatAmount(injectWalletBalance, injectDecimals, 8)} ${injectUnit}` : undefined}
                className="shrink-0 whitespace-nowrap"
              >
                {t("inject.walletBal")} <strong className="font-semibold tabular-nums text-white">{hasAccount ? formatCompactAmount(injectWalletBalance, injectDecimals, 6) : "—"} {injectUnit}</strong>
              </span>
            </div>
            <div className="grid min-w-0 gap-3 md:grid-cols-[minmax(0,1fr)_auto]">
              <div className="flex min-w-0 flex-wrap items-center gap-x-2 rounded-xl border border-white/30 bg-[#080913]/70 px-3 pb-2 focus-within:border-white/60 sm:pb-0">
                <label className="sr-only" htmlFor={injectId}>{t("silver.amount")}</label>
                <input id={injectId} disabled={busyAction === "inject"} type="text" inputMode="decimal" autoComplete="off"
                  value={injectInput} onChange={(e) => setInjectInput(e.currentTarget.value)}
                  placeholder="0" className="min-h-12 w-0 min-w-0 flex-1 border-0 bg-transparent p-0 text-lg font-semibold tabular-nums text-white outline-none placeholder:text-[#9faac5]" />
                <div className="order-last grid w-full grid-cols-4 gap-1.5 sm:order-none sm:flex sm:w-auto">
                  {PRESET_PERCENTS.map(pct => (
                    <button key={pct} type="button" disabled={busyAction === "inject"} onClick={() => setInjectByPercent(pct)} className={`${presetChipBtn} border-white/20 bg-white/[0.065] text-[#f4f3ff] hover:border-white/50 hover:bg-white/15`}>
                      {pct === 100 ? t("actions.percent100") : `${pct}%`}
                    </button>
                  ))}
                </div>
                <span className="max-w-[35%] border-l border-white/20 pl-2.5 text-sm font-semibold text-[#b3bfd9]">{injectUnit}</span>
              </div>
              <button type="submit" disabled={injectDisabled} className={`${actionButton} min-h-12 w-full gap-1.5 rounded-xl px-3 text-sm md:min-w-44`}>
                  {busyAction === "inject" ? (
                    <>
                      <RefreshCw className="h-4 w-4 shrink-0 animate-spin" aria-hidden="true" />
                      {getBusyButtonLabel("inject")}
                    </>
                  ) : (
                    <>
                      <Plus className="h-4 w-4 shrink-0" aria-hidden="true" />
                      {injectNeedsApproval ? t("inject.approve") : t("inject.submit")}
                    </>
                  )}
                </button>
            </div>
            <p role="status" className="mt-2 text-[13px] text-[#ffdbb0] empty:hidden">
              {injectBlockError || (injectInput.trim() && parsedInjectAmount <= 0n ? t("errors.amountRequired") : null)}
            </p>
            {renderActionFeedback("inject")}
          </form>
        </div>
      </section>

        {!usingPreviewData && context.extraConfig?.previewFixture !== true ? (
          <div className="flex flex-wrap items-center gap-4 border-t border-white/[0.10] pt-3 text-xs text-[#bcb8d3]">
            <span>
              {t("labels.vault")} <AddressLink address={context.vaultAddress} explorerBaseUrl={context.explorerBaseUrl} />
            </span>
            <span>
              {t("labels.token")} <AddressLink address={context.tokenAddress} explorerBaseUrl={context.explorerBaseUrl} label={tokenSymbol} />
            </span>
          </div>
        ) : null}
      </> : null}
      </div>
    </article>
  );
}

export { default as LaunchConfig } from "./LaunchConfig";
