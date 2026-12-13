"use client";

import { useCallback, useEffect, useId, useMemo, useRef, useState } from "react";
import { ArrowUpRight, ChevronDown, Flame, Lock, Plus, RefreshCw, Wallet } from "lucide-react";
import { decodeErrorResult, encodeAbiParameters, formatUnits, parseAbiParameters, type Hex } from "viem";
import type { Address, VaultComponentProps } from "@/src/sdk";
import {
  ZERO_ADDRESS,
  erc20Abi,
  handleTxError,
  isActionAvailableForPhase,
  isValidAddress,
  parseTokenAmount,
  readTaxVaultHostContext,
  useFlapSdk,
} from "@/src/sdk";
import { AddressLink, Alert, StatusBadge } from "@/src/ui";
import { oracleErrorAbi, premiumReaderAbi, premiumVaultAbi } from "./VaultABI";

const PREMIUM_READER_BY_CHAIN: Record<number, Address> = {
  56: "0x00f469c5fee0504457fbf85fc7b4433edcfa8bb7",
  97: "0x1A2Dc125FB57913c5e7A0B4c4682311F319a2360",
};

function resolvePremiumReader(chainId: number): Address | undefined {
  return PREMIUM_READER_BY_CHAIN[chainId];
}

function releaseCycleSeconds(chainId: number): number {
  return chainId === 97 ? 60 : DAY_SECONDS;
}
const TICKETS_PAGE_SIZE = 5;
const BPS_DENOM = 10_000n;
const ONE_E18 = 10n ** 18n;
const DAY_SECONDS = 86_400;
const PRESET_PERCENTS = [25, 50, 75, 100] as const;
const PREPARE_TIMEOUT_MS = 15_000;
const SIMULATE_TIMEOUT_MS = 25_000;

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
  hash: Address;
  action: WriteActionKey;
  kind: "approve" | "action";
  status: "confirming" | "unknown" | "confirmed_syncing";
  syncDetail?: string;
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

// Institutional Pro Desk Palette (Translucent obsidian crystal glass letting the 3D motion backdrop shine clearly through)
const sectionTitle = "min-w-0 text-[0.95rem] font-semibold tracking-tight text-[#f8fafc] [text-shadow:0_1px_10px_rgba(3,6,18,0.9)]";
const glassPanel =
  "min-w-0 rounded-xl border border-white/[0.15] bg-[#070b18]/50 shadow-[inset_0_1px_0_rgba(255,255,255,0.13),0_12px_34px_rgba(2,5,16,0.52)] backdrop-blur-[3px]";
const glassSubtle =
  "min-w-0 rounded-lg border border-white/[0.11] bg-[#050814]/46";
const stakeCard =
  "min-w-0 relative overflow-hidden rounded-xl border border-[#818cf8]/[0.32] bg-[#070b1a]/52 shadow-[inset_0_1px_0_rgba(165,180,252,0.22),0_16px_40px_rgba(2,5,18,0.56)] backdrop-blur-[3px]";
const redeemCard =
  "min-w-0 relative overflow-hidden rounded-xl border border-[#38bdf8]/[0.32] bg-[#070d1a]/52 shadow-[inset_0_1px_0_rgba(125,211,252,0.22),0_16px_40px_rgba(2,5,18,0.56)] backdrop-blur-[3px]";

// Crisp Pro Desk Action Buttons
const violetActionBtn =
  "inline-flex min-h-11 shrink-0 items-center justify-center gap-1.5 rounded-xl border border-[#818cf8]/60 bg-[linear-gradient(180deg,#6366f1_0%,#4f46e5_100%)] px-4 text-sm font-semibold tracking-wide text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.34),0_6px_22px_rgba(79,70,229,0.42)] transition hover:brightness-110 active:scale-[0.99] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#818cf8] disabled:cursor-not-allowed disabled:border-white/[0.12] disabled:bg-none disabled:bg-[#111728]/75 disabled:text-[#7c8aa5] disabled:shadow-none";
const pearlActionBtn =
  "inline-flex min-h-11 shrink-0 items-center justify-center gap-1.5 rounded-xl border border-white/85 bg-[linear-gradient(180deg,#ffffff_0%,#e2e8f0_100%)] px-4 text-sm font-semibold tracking-wide text-[#090d14] shadow-[inset_0_1px_0_rgba(255,255,255,1),0_6px_22px_rgba(255,255,255,0.20)] transition hover:brightness-95 active:scale-[0.99] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white disabled:cursor-not-allowed disabled:border-white/[0.12] disabled:bg-none disabled:bg-[#111728]/75 disabled:text-[#7c8aa5] disabled:shadow-none";
const compactPearlBtn =
  "inline-flex min-h-10 shrink-0 items-center justify-center gap-1.5 rounded-xl border border-white/80 bg-[linear-gradient(180deg,#f8fafc_0%,#e2e8f0_100%)] px-4 text-sm font-semibold text-[#090d14] shadow-[inset_0_1px_0_rgba(255,255,255,0.95)] transition hover:brightness-95 active:scale-[0.99] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white disabled:cursor-not-allowed disabled:border-white/[0.12] disabled:bg-none disabled:bg-[#111728]/75 disabled:text-[#7c8aa5] disabled:shadow-none";
const quietGlassBtn =
  "inline-flex min-h-9 items-center justify-center gap-1.5 rounded-lg border border-white/[0.16] bg-white/[0.06] px-3.5 text-xs font-medium text-[#e2e8f0] transition hover:border-white/[0.32] hover:bg-white/[0.12] hover:text-white disabled:cursor-not-allowed disabled:opacity-45";
const presetChipBtn =
  "inline-flex h-8 items-center justify-center rounded-lg border border-white/[0.12] bg-[#070b18]/65 px-2 text-xs font-medium tabular-nums text-[#cbd5e1] transition hover:border-[#818cf8]/55 hover:bg-[#6366f1]/22 hover:text-white disabled:opacity-40";

const barTrack = "overflow-hidden rounded-full bg-white/[0.10] ring-1 ring-inset ring-white/[0.06]";
const iridescentBarFill =
  "h-full rounded-full bg-[linear-gradient(90deg,#4f46e5_0%,#818cf8_50%,#38bdf8_100%)] shadow-[0_0_14px_rgba(56,189,248,0.65)] motion-safe:transition-[width] motion-safe:duration-500";

// Animated 360° Orbiting Perimeter Border Beam (exact pixel-perimeter comet wrapping seamlessly around all 4 rounded sides)
function TopLaserBeam({
  color,
  glowColor,
  delayMs = 0,
  durationMs = 24000,
  radius = 12,
}: {
  color: string;
  glowColor: string;
  delayMs?: number;
  durationMs?: number;
  radius?: number;
}) {
  const hostRef = useRef<HTMLDivElement>(null);
  const trailRef = useRef<SVGRectElement>(null);
  const coreRef = useRef<SVGRectElement>(null);
  const headRef = useRef<SVGRectElement>(null);
  const [size, setSize] = useState<{ w: number; h: number }>({ w: 0, h: 0 });

  useEffect(() => {
    const el = hostRef.current;
    if (!el) return;
    const update = () => {
      const rect = el.getBoundingClientRect();
      const w = Math.round(rect.width);
      const h = Math.round(rect.height);
      setSize((prev) => (prev.w === w && prev.h === h ? prev : { w, h }));
    };
    update();
    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(update);
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  const inset = 1;
  const rectW = Math.max(0, size.w - inset * 2);
  const rectH = Math.max(0, size.h - inset * 2);
  const rx = Math.max(0, Math.min(radius - inset, Math.floor(Math.min(rectW, rectH) / 2)));
  const perim =
    rectW > 2 && rectH > 2
      ? 2 * (rectW - 2 * rx + (rectH - 2 * rx)) + 2 * Math.PI * rx
      : 0;
  const trailLen = Math.max(48, Math.min(220, perim * 0.2));
  const coreLen = Math.max(24, Math.min(110, perim * 0.1));
  const headLen = Math.max(8, Math.min(26, perim * 0.025));

  useEffect(() => {
    if (perim <= 20) return;
    const opts: KeyframeAnimationOptions = {
      duration: durationMs,
      delay: delayMs,
      iterations: Infinity,
      easing: "linear",
    };
    const coreLeadShift = trailLen - coreLen;
    const headLeadShift = trailLen - headLen;
    const trailAnim = trailRef.current?.animate(
      [{ strokeDashoffset: "0px" }, { strokeDashoffset: `${-perim}px` }],
      opts,
    );
    const coreAnim = coreRef.current?.animate(
      [
        { strokeDashoffset: `${-coreLeadShift}px` },
        { strokeDashoffset: `${-(coreLeadShift + perim)}px` },
      ],
      opts,
    );
    const headAnim = headRef.current?.animate(
      [
        { strokeDashoffset: `${-headLeadShift}px` },
        { strokeDashoffset: `${-(headLeadShift + perim)}px` },
      ],
      opts,
    );
    return () => {
      trailAnim?.cancel();
      coreAnim?.cancel();
      headAnim?.cancel();
    };
  }, [coreLen, delayMs, durationMs, headLen, perim, trailLen]);

  return (
    <div ref={hostRef} aria-hidden="true" className="pointer-events-none absolute inset-0 z-10 overflow-hidden rounded-[inherit]">
      {perim > 20 ? (
        <svg
          width={size.w}
          height={size.h}
          viewBox={`0 0 ${size.w} ${size.h}`}
          fill="none"
          className="block h-full w-full"
        >
          {/* Subtle continuous ambient rim */}
          <rect
            x={inset}
            y={inset}
            width={rectW}
            height={rectH}
            rx={rx}
            ry={rx}
            stroke={color}
            strokeOpacity={0.22}
            strokeWidth={1}
          />
          {/* Soft glowing outer comet trail */}
          <rect
            ref={trailRef}
            x={inset}
            y={inset}
            width={rectW}
            height={rectH}
            rx={rx}
            ry={rx}
            stroke={color}
            strokeOpacity={0.48}
            strokeWidth={2.6}
            strokeLinecap="round"
            strokeDasharray={`${trailLen.toFixed(1)} ${Math.max(1, perim - trailLen).toFixed(1)}`}
            style={{ filter: `drop-shadow(0 0 6px ${glowColor})` }}
          />
          {/* Crisp neon beam core */}
          <rect
            ref={coreRef}
            x={inset}
            y={inset}
            width={rectW}
            height={rectH}
            rx={rx}
            ry={rx}
            stroke={color}
            strokeOpacity={0.92}
            strokeWidth={1.6}
            strokeLinecap="round"
            strokeDasharray={`${coreLen.toFixed(1)} ${Math.max(1, perim - coreLen).toFixed(1)}`}
            style={{ filter: `drop-shadow(0 0 4px ${color})` }}
          />
          {/* Smooth leading luminous tip */}
          <rect
            ref={headRef}
            x={inset}
            y={inset}
            width={rectW}
            height={rectH}
            rx={rx}
            ry={rx}
            stroke="#ffffff"
            strokeOpacity={0.92}
            strokeWidth={1.5}
            strokeLinecap="round"
            strokeDasharray={`${headLen.toFixed(1)} ${Math.max(1, perim - headLen).toFixed(1)}`}
            style={{ filter: `drop-shadow(0 0 5px ${color})` }}
          />
        </svg>
      ) : null}
    </div>
  );
}

// High-Clarity Cinema-Grade 3D Motion Backdrop:
// Flowing Luminous Aurora Waves + Crisp Advancing 3D Perspective Grid + Rotating Dual-Gyro Geodesic Vault Cores + 3D Constellation & Comets
function ProGridCanvas() {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    let width = 1;
    let height = 1;
    let frameId = 0;

    // 1. Build 3D Icosahedron (Geodesic Vault Core) vertices & edges
    const phi = (1 + Math.sqrt(5)) / 2;
    const rawVerts: [number, number, number][] = [
      [-1, phi, 0], [1, phi, 0], [-1, -phi, 0], [1, -phi, 0],
      [0, -1, phi], [0, 1, phi], [0, -1, -phi], [0, 1, -phi],
      [phi, 0, -1], [phi, 0, 1], [-phi, 0, -1], [-phi, 0, 1],
    ].map(([x, y, z]) => {
      const len = Math.hypot(x, y, z);
      return [x / len, y / len, z / len];
    });
    const icoEdges: [number, number][] = [];
    for (let i = 0; i < rawVerts.length; i++) {
      for (let j = i + 1; j < rawVerts.length; j++) {
        const d = Math.hypot(
          rawVerts[i][0] - rawVerts[j][0],
          rawVerts[i][1] - rawVerts[j][1],
          rawVerts[i][2] - rawVerts[j][2],
        );
        if (d < 1.15) icoEdges.push([i, j]);
      }
    }

    // 2. Build 74 live 3D drifting constellation star nodes
    interface StarNode {
      x: number;
      y: number;
      z: number;
      vx: number;
      vy: number;
      vz: number;
      hue: "cyan" | "indigo" | "violet";
      phase: number;
    }
    const hues: readonly ("cyan" | "indigo" | "violet")[] = ["cyan", "indigo", "violet"];
    const nodes: StarNode[] = Array.from({ length: 74 }, (_, i) => {
      const s1 = Math.sin(i * 12.9898) * 43758.5453;
      const s2 = Math.sin(i * 78.233) * 24634.6345;
      const s3 = Math.sin(i * 45.164) * 19532.1234;
      const r1 = s1 - Math.floor(s1);
      const r2 = s2 - Math.floor(s2);
      const r3 = s3 - Math.floor(s3);
      return {
        x: (r1 - 0.5) * 2.5,
        y: (r2 - 0.5) * 1.7,
        z: 0.35 + r3 * 2.2,
        vx: ((i % 7) - 3) * 0.022,
        vy: ((i % 5) - 2) * 0.018,
        vz: -0.045 - (i % 4) * 0.014,
        hue: hues[i % 3],
        phase: i * 0.87,
      };
    });

    // 3. Shooting luminous meteors / energy arcs across the deep field
    interface ShootingArc {
      x: number;
      y: number;
      vx: number;
      vy: number;
      len: number;
      color: string;
    }
    const arcs: ShootingArc[] = Array.from({ length: 9 }, (_, i) => ({
      x: (i * 190) % 1300,
      y: 50 + ((i * 135) % 800),
      vx: 155 + (i % 4) * 42,
      vy: -26 + (i % 3) * 20,
      len: 140 + (i % 3) * 55,
      color: i % 2 === 0 ? "#38bdf8" : "#c084fc",
    }));

    function syncSize() {
      if (!canvas || !ctx) return;
      const rect = canvas.getBoundingClientRect();
      width = Math.max(1, Math.round(rect.width));
      height = Math.max(1, Math.round(rect.height));
      const dpr = Math.min(2, typeof window !== "undefined" ? window.devicePixelRatio || 1.5 : 1.5);
      canvas.width = Math.round(width * dpr);
      canvas.height = Math.round(height * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    }

    function rotate3D(x: number, y: number, z: number, rx: number, ry: number, rz: number): [number, number, number] {
      const cy = Math.cos(ry), sy = Math.sin(ry);
      const x1 = x * cy + z * sy;
      const z1 = -x * sy + z * cy;
      const cx = Math.cos(rx), sx = Math.sin(rx);
      const y2 = y * cx - z1 * sx;
      const z2 = y * sx + z1 * cx;
      const cz = Math.cos(rz), sz = Math.sin(rz);
      return [x1 * cz - y2 * sz, x1 * sz + y2 * cz, z2];
    }

    let lastNow = typeof performance !== "undefined" ? performance.now() : Date.now();
    const startNow = lastNow;

    function draw(now: number) {
      if (!ctx) return;
      const dt = Math.min(0.05, Math.max(0.001, (now - lastNow) / 1000));
      const t = (now - startNow) / 1000;
      lastNow = now;

      ctx.clearRect(0, 0, width, height);

      // --- LAYER 0: Flowing Volumetric Aurora Energy Ribbons ---
      ctx.save();
      ctx.globalCompositeOperation = "lighter";
      const ribbons = [
        { yBase: height * 0.24, amp: 46, freq: 0.0024, speed: 0.42, c1: "rgba(56, 189, 248, 0.16)", c2: "rgba(99, 102, 241, 0.22)", stroke: "rgba(125, 211, 252, 0.34)" },
        { yBase: height * 0.56, amp: 54, freq: 0.0020, speed: -0.34, c1: "rgba(139, 92, 246, 0.18)", c2: "rgba(56, 189, 248, 0.14)", stroke: "rgba(196, 181, 253, 0.30)" },
        { yBase: height * 0.82, amp: 38, freq: 0.0028, speed: 0.28, c1: "rgba(56, 189, 248, 0.14)", c2: "rgba(168, 85, 247, 0.18)", stroke: "rgba(165, 180, 252, 0.28)" },
      ];
      for (const rib of ribbons) {
        const grad = ctx.createLinearGradient(0, rib.yBase - 90, 0, rib.yBase + 130);
        grad.addColorStop(0, "rgba(0,0,0,0)");
        grad.addColorStop(0.38, rib.c1);
        grad.addColorStop(0.68, rib.c2);
        grad.addColorStop(1, "rgba(0,0,0,0)");

        ctx.beginPath();
        const step = Math.max(24, Math.floor(width / 48));
        for (let x = 0; x <= width + step; x += step) {
          const y =
            rib.yBase +
            Math.sin(x * rib.freq + t * rib.speed) * rib.amp +
            Math.cos(x * rib.freq * 1.7 - t * rib.speed * 0.7) * (rib.amp * 0.42);
          if (x === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        }
        ctx.strokeStyle = rib.stroke;
        ctx.lineWidth = 1.6;
        ctx.stroke();

        ctx.lineTo(width + step, rib.yBase + 130);
        ctx.lineTo(0, rib.yBase + 130);
        ctx.closePath();
        ctx.fillStyle = grad;
        ctx.fill();
      }
      ctx.restore();

      // --- LAYER 1: Crisp Luminous Advancing 3D Perspective Grid Floor ---
      const horizonY = height * 0.42;
      const vanishX = width * 0.5;
      const floorDepth = 18;
      const scrollZ = (t * 0.85) % 1;

      ctx.save();
      // Vanishing horizon solar-cyan bloom
      const hBloom = ctx.createRadialGradient(vanishX, horizonY, 0, vanishX, horizonY, width * 0.46);
      hBloom.addColorStop(0, "rgba(56, 189, 248, 0.24)");
      hBloom.addColorStop(0.45, "rgba(99, 102, 241, 0.12)");
      hBloom.addColorStop(1, "rgba(0, 0, 0, 0)");
      ctx.fillStyle = hBloom;
      ctx.fillRect(0, horizonY - height * 0.25, width, height * 0.5);

      ctx.lineWidth = 1.15;
      const numRails = 24;
      for (let i = -numRails / 2; i <= numRails / 2; i++) {
        const spread = i / (numRails / 2);
        const topX = vanishX + spread * width * 0.18;
        const botX = vanishX + spread * width * 1.32;
        const distFade = Math.max(0.08, 0.44 - Math.abs(spread) * 0.24);
        const grad = ctx.createLinearGradient(topX, horizonY, botX, height);
        grad.addColorStop(0, "rgba(99, 102, 241, 0)");
        grad.addColorStop(0.18, `rgba(129, 140, 248, ${distFade})`);
        grad.addColorStop(0.75, `rgba(56, 189, 248, ${distFade * 1.25})`);
        grad.addColorStop(1, "rgba(56, 189, 248, 0.12)");
        ctx.strokeStyle = grad;
        ctx.beginPath();
        ctx.moveTo(topX, horizonY);
        ctx.lineTo(botX, height);
        ctx.stroke();
      }
      for (let j = 0; j < floorDepth; j++) {
        const zNorm = (j + scrollZ) / floorDepth;
        const persp = Math.pow(zNorm, 2.15);
        const y = horizonY + persp * (height - horizonY);
        const alpha = Math.sin(zNorm * Math.PI) * 0.46;
        ctx.strokeStyle =
          j % 3 === 0
            ? `rgba(56, 189, 248, ${Math.min(0.65, alpha * 1.35)})`
            : `rgba(129, 140, 248, ${alpha})`;
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.lineTo(width, y);
        ctx.stroke();
      }
      const hGrad = ctx.createLinearGradient(0, horizonY, width, horizonY);
      hGrad.addColorStop(0, "rgba(56, 189, 248, 0)");
      hGrad.addColorStop(0.22, "rgba(129, 140, 248, 0.55)");
      hGrad.addColorStop(0.5, "rgba(125, 211, 252, 0.85)");
      hGrad.addColorStop(0.78, "rgba(192, 132, 252, 0.55)");
      hGrad.addColorStop(1, "rgba(192, 132, 252, 0)");
      ctx.strokeStyle = hGrad;
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(0, horizonY);
      ctx.lineTo(width, horizonY);
      ctx.stroke();
      ctx.restore();

      // --- LAYER 2: Sculpted Luminous 3D Rotating Geodesic Crystal Wireframe Vault Cores ---
      const cores = [
        {
          cx: width * 0.82,
          cy: height * 0.22,
          radius: Math.min(width, height) * 0.22,
          rx: t * 0.26,
          ry: t * 0.38,
          rz: t * 0.12,
          rgb: "56, 189, 248",
          nodeCol: "#bae6fd",
        },
        {
          cx: width * 0.20,
          cy: height * 0.78,
          radius: Math.min(width, height) * 0.20,
          rx: -t * 0.22,
          ry: -t * 0.32,
          rz: t * 0.15,
          rgb: "192, 132, 252",
          nodeCol: "#e9d5ff",
        },
      ];

      ctx.save();
      ctx.globalCompositeOperation = "lighter";
      for (const core of cores) {
        // Core inner ambient energy orb
        const coreGlow = ctx.createRadialGradient(core.cx, core.cy, 0, core.cx, core.cy, core.radius * 1.45);
        coreGlow.addColorStop(0, `rgba(${core.rgb}, 0.26)`);
        coreGlow.addColorStop(0.5, `rgba(${core.rgb}, 0.08)`);
        coreGlow.addColorStop(1, "rgba(0, 0, 0, 0)");
        ctx.fillStyle = coreGlow;
        ctx.beginPath();
        ctx.arc(core.cx, core.cy, core.radius * 1.45, 0, Math.PI * 2);
        ctx.fill();

        const projected = rawVerts.map(([vx, vy, vz]) => {
          const [rx, ry, rz] = rotate3D(vx, vy, vz, core.rx, core.ry, core.rz);
          const fov = 3.2 / (3.2 - rz);
          return { x: core.cx + rx * core.radius * fov, y: core.cy + ry * core.radius * fov, z: rz };
        });

        // Dual gyroscopic orbital halo rings
        for (const ring of [
          { angle: core.ry * 0.42, sy: 0.34, scaleR: 1.36, alpha: 0.56 },
          { angle: -core.rx * 0.55 + 1.05, sy: 0.42, scaleR: 1.18, alpha: 0.38 },
        ]) {
          ctx.save();
          ctx.translate(core.cx, core.cy);
          ctx.rotate(ring.angle);
          ctx.scale(1, ring.sy);
          ctx.strokeStyle = `rgba(${core.rgb}, ${ring.alpha})`;
          ctx.lineWidth = 1.5;
          ctx.beginPath();
          ctx.arc(0, 0, core.radius * ring.scaleR, 0, Math.PI * 2);
          ctx.stroke();
          ctx.restore();
        }

        // Geodesic wireframe edges
        ctx.lineWidth = 1.4;
        for (const [a, b] of icoEdges) {
          const pa = projected[a];
          const pb = projected[b];
          const depthAlpha = 0.34 + 0.56 * Math.max(0, (pa.z + pb.z + 2) / 4);
          ctx.strokeStyle = `rgba(${core.rgb}, ${depthAlpha})`;
          ctx.beginPath();
          ctx.moveTo(pa.x, pa.y);
          ctx.lineTo(pb.x, pb.y);
          ctx.stroke();
        }

        // Bright glowing crystal vertices
        for (const pt of projected) {
          const r = 2.1 + Math.max(0, (pt.z + 1) * 1.3);
          const glow = ctx.createRadialGradient(pt.x, pt.y, 0, pt.x, pt.y, r * 4.2);
          glow.addColorStop(0, "#ffffff");
          glow.addColorStop(0.35, core.nodeCol);
          glow.addColorStop(1, "rgba(0,0,0,0)");
          ctx.fillStyle = glow;
          ctx.beginPath();
          ctx.arc(pt.x, pt.y, r * 4.2, 0, Math.PI * 2);
          ctx.fill();
        }
      }
      ctx.restore();

      // --- LAYER 3: Live 3D Orbiting Quantum Constellation Network ---
      const projNodes: { sx: number; sy: number; depth: number; hue: StarNode["hue"]; pulse: number }[] = [];
      const focal = Math.min(width, height) * 0.74;

      for (const n of nodes) {
        n.x += n.vx * dt;
        n.y += n.vy * dt;
        n.z += n.vz * dt;
        if (n.z < 0.28) {
          n.z = 2.6;
          n.x = (((n.phase * 73.1) % 2.2) - 1.1);
          n.y = (((n.phase * 41.7) % 1.4) - 0.7);
        }
        if (n.x > 1.35) n.x = -1.35;
        if (n.x < -1.35) n.x = 1.35;
        if (n.y > 0.95) n.y = -0.95;
        if (n.y < -0.95) n.y = 0.95;

        const scale = focal / (n.z + 0.35);
        const sx = width * 0.5 + n.x * scale;
        const sy = height * 0.48 + n.y * scale;
        const depth = Math.max(0.2, Math.min(1, 1 - (n.z - 0.3) / 2.3));
        const pulse = 0.7 + 0.3 * Math.sin(t * 2.2 + n.phase);
        projNodes.push({ sx, sy, depth, hue: n.hue, pulse });
      }

      const maxLinkDist = 165;
      ctx.lineWidth = 1.1;
      for (let i = 0; i < projNodes.length; i++) {
        const a = projNodes[i];
        if (a.sx < -60 || a.sx > width + 60 || a.sy < -60 || a.sy > height + 60) continue;
        for (let j = i + 1; j < projNodes.length; j++) {
          const b = projNodes[j];
          const dx = a.sx - b.sx;
          const dy = a.sy - b.sy;
          const d = Math.hypot(dx, dy);
          if (d < maxLinkDist) {
            const strength = (1 - d / maxLinkDist) * Math.min(a.depth, b.depth) * 0.58;
            ctx.strokeStyle =
              a.hue === "cyan"
                ? `rgba(56, 189, 248, ${strength})`
                : a.hue === "violet"
                  ? `rgba(192, 132, 252, ${strength})`
                  : `rgba(129, 140, 248, ${strength})`;
            ctx.beginPath();
            ctx.moveTo(a.sx, a.sy);
            ctx.lineTo(b.sx, b.sy);
            ctx.stroke();
          }
        }
      }

      for (const p of projNodes) {
        if (p.sx < -20 || p.sx > width + 20 || p.sy < -20 || p.sy > height + 20) continue;
        const radius = (1.5 + p.depth * 2.4) * p.pulse;
        const glowR = radius * 4.2;
        const g = ctx.createRadialGradient(p.sx, p.sy, 0, p.sx, p.sy, glowR);
        g.addColorStop(0, `rgba(255, 255, 255, ${0.95 * p.depth})`);
        g.addColorStop(
          0.36,
          p.hue === "cyan"
            ? `rgba(56, 189, 248, ${0.82 * p.depth})`
            : p.hue === "violet"
              ? `rgba(192, 132, 252, ${0.82 * p.depth})`
              : `rgba(129, 140, 248, ${0.82 * p.depth})`,
        );
        g.addColorStop(1, "rgba(0, 0, 0, 0)");
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(p.sx, p.sy, glowR, 0, Math.PI * 2);
        ctx.fill();
      }

      // --- LAYER 4: Sweeping Luminous Energy Comets ---
      ctx.save();
      ctx.globalCompositeOperation = "lighter";
      for (const arc of arcs) {
        arc.x += arc.vx * dt;
        arc.y += arc.vy * dt;
        if (arc.x - arc.len > width + 120 || arc.y < -120 || arc.y > height + 120) {
          arc.x = -140;
          arc.y = 40 + ((arc.y + 193) % Math.max(120, height - 80));
        }
        const norm = Math.hypot(arc.vx, arc.vy) || 1;
        const tx = arc.x - (arc.vx / norm) * arc.len;
        const ty = arc.y - (arc.vy / norm) * arc.len;
        const grad = ctx.createLinearGradient(tx, ty, arc.x, arc.y);
        grad.addColorStop(0, "rgba(0,0,0,0)");
        grad.addColorStop(0.65, arc.color);
        grad.addColorStop(1, "#ffffff");
        ctx.strokeStyle = grad;
        ctx.lineWidth = 2.0;
        ctx.beginPath();
        ctx.moveTo(tx, ty);
        ctx.lineTo(arc.x, arc.y);
        ctx.stroke();
      }
      ctx.restore();

      frameId = requestAnimationFrame(draw);
    }

    syncSize();
    frameId = requestAnimationFrame(draw);

    let observer: ResizeObserver | undefined;
    if (typeof ResizeObserver !== "undefined") {
      observer = new ResizeObserver(() => syncSize());
      observer.observe(canvas);
    }

    return () => {
      if (frameId) cancelAnimationFrame(frameId);
      observer?.disconnect();
    };
  }, []);

  return <canvas ref={canvasRef} aria-hidden="true" className="absolute inset-0 h-full w-full" />;
}

function InstitutionalDeskBackdrop() {
  return (
    <div aria-hidden="true" className="pointer-events-none absolute inset-0 -z-10 overflow-hidden bg-[#050816]">
      {/* Rich luminous obsidian-sapphire studio atmosphere (no dark smothering vignette) */}
      <div className="absolute inset-0 bg-[radial-gradient(66%_46%_at_80%_18%,rgba(56,189,248,0.26)_0%,rgba(99,102,241,0.14)_46%,transparent_100%),radial-gradient(58%_48%_at_18%_78%,rgba(168,85,247,0.26)_0%,rgba(79,70,229,0.12)_52%,transparent_100%),radial-gradient(50%_38%_at_50%_44%,rgba(56,189,248,0.12)_0%,transparent_75%)]" />
      <ProGridCanvas />
    </div>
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
    stakedAt: bigint;
    firstReleaseAt: bigint;
    tgeBps: number;
    cycleBps: number;
    stakeDay: number;
    settled: boolean;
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
  totalBurned: bigint;
  totalDividendAllocated: bigint;
  totalReferralPaid: bigint;
  lockerCreationFee: bigint;
  triggerBnbReserve: bigint;
  nextBuybackAt: number;
  spotPriceX18: bigint;
  premiumPriceX18: bigint;
  userTokenBalance: bigint;
  userTokenAllowance: bigint;
  userQuoteBalance: bigint;
  userQuoteAllowance: bigint;
  userNativeBalance: bigint;
  userQuotaGenerated: bigint;
  userQuotaUsed: bigint;
  userQuotaAvailable: bigint;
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
  userLastRedeemAt: number;
  activeTicketCount: number;
  tickets: TicketView[];
  pagedTickets: TicketView[];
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
    stakedAt: Number(item.record.stakedAt),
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
  if (!digits && whole === "0" && value > 0n) return `<0.${"0".repeat(Math.max(0, visibleDecimals - 1))}1`;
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
  return Number.isInteger(value) ? `${value}` : value.toFixed(1);
}

function safeParseUnits(value: string, decimals: number): bigint {
  const trimmed = value.trim();
  if (!trimmed || trimmed === ".") return 0n;
  if (!/^\d*(?:\.\d*)?$/.test(trimmed)) return 0n;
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

function buildPreviewSnapshot(isDexListed: boolean, nowSec: number): VaultSnapshot {
  const quoteDecimals = 18;
  const spotPriceX18 = parseTokenAmount("0.0001", 18);
  const premiumPriceX18 = (spotPriceX18 * 12_000n) / BPS_DENOM;

  const t1Principal = parseTokenAmount("1000000", 18);
  const t1Unlocked = parseTokenAmount("20000", 18);
  const t2Principal = parseTokenAmount("500000", 18);
  const t2Unlocked = parseTokenAmount("75000", 18);

  const previewTickets: TicketView[] = [
    {
      id: 1024n,
      principal: t1Principal,
      unlocked: t1Unlocked,
      locked: t1Principal - t1Unlocked,
      unclaimedPrincipal: parseTokenAmount("10000", 18),
      principalClaimed: parseTokenAmount("10000", 18),
      dividendPending: parseTokenAmount("1.24", quoteDecimals),
      stakedAt: nowSec - 2 * DAY_SECONDS,
      firstReleaseAt: nowSec - DAY_SECONDS,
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
      stakedAt: nowSec - 15 * DAY_SECONDS,
      firstReleaseAt: nowSec - 14 * DAY_SECONDS,
      currentDay: 15,
      weight: (t2Principal - t2Unlocked) * BPS_DENOM,
      matured: false,
      settled: false,
    },
  ];

  return {
    snapshotBlock: 0n,
    tokenPhase: isDexListed ? 3 : 0,
    tokenSymbolFromReader: "TEST",
    config: {
      floorFundBps: 6500,
      dividendFundBps: 3000,
      buybackFundBps: 0,
      referralFundBps: 500,
      lockDays: 100,
      premiumExtraBps: 2000,
      buyIntervalSeconds: 0,
      purchaseReserveBps: 0,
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
    buybackBudget: 0n,
    referralQuoteBudget: parseTokenAmount("3.65", quoteDecimals),
    referralPool: parseTokenAmount("420000", 18),
    globalWeight: parseTokenAmount("42850000", 18) * BPS_DENOM,
    totalBurned: parseTokenAmount("12400000", 18),
    totalDividendAllocated: parseTokenAmount("98.64", quoteDecimals),
    totalReferralPaid: parseTokenAmount("1285000", 18),
    lockerCreationFee: parseTokenAmount("0.005", 18),
    triggerBnbReserve: parseTokenAmount("0.084", 18),
    nextBuybackAt: nowSec + 38,
    spotPriceX18,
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
    userLastRedeemAt: 0,
    activeTicketCount: previewTickets.length,
    tickets: previewTickets,
    pagedTickets: previewTickets,
    ticketPageMeta: {
      snapshotBlock: 0n,
      offset: 0,
      limit: TICKETS_PAGE_SIZE,
      nextOffset: previewTickets.length,
      total: previewTickets.length,
      hasMore: false,
    },
  };
}

function buildEmptyVaultSnapshot(nowSec: number): VaultSnapshot {
  return {
    snapshotBlock: 0n,
    tokenPhase: 0,
    tokenSymbolFromReader: "",
    config: {
      floorFundBps: 6500,
      dividendFundBps: 3000,
      buybackFundBps: 0,
      referralFundBps: 500,
      lockDays: 100,
      premiumExtraBps: 2000,
      buyIntervalSeconds: 0,
      purchaseReserveBps: 0,
      referralGen1Bps: 1000,
      referralGen2Bps: 500,
      minStakePrincipal: 0n,
      rootInviter: ZERO_ADDRESS,
    },
    premiumBps: 12000,
    poolCapBps: 100,
    paused: false,
    isPremiumEnabled: false,
    redemptionPair: ZERO_ADDRESS,
    quoteToken: ZERO_ADDRESS,
    quoteSymbol: "BNB",
    quoteDecimals: 18,
    floorBudget: 0n,
    dividendBudget: 0n,
    buybackBudget: 0n,
    referralQuoteBudget: 0n,
    referralPool: 0n,
    globalWeight: 0n,
    totalBurned: 0n,
    totalDividendAllocated: 0n,
    totalReferralPaid: 0n,
    lockerCreationFee: 0n,
    triggerBnbReserve: 0n,
    nextBuybackAt: nowSec,
    spotPriceX18: 0n,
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
    userLastRedeemAt: 0,
    activeTicketCount: 0,
    tickets: [],
    pagedTickets: [],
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

  const scopeKey = `${context.chainId}:${(context.vaultAddress || "").toLowerCase()}:${(context.tokenAddress || "").toLowerCase()}:${(context.userAddress || "").toLowerCase()}`;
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
  const [ticketPageIndex, setTicketPageIndex] = useState(0);
  const [loadingPage, setLoadingPage] = useState(false);
  const [nowSec, setNowSec] = useState(() => Math.floor(Date.now() / 1000));

  const [stakeInput, setStakeInput] = useState("");
  const [inviterInput, setInviterInput] = useState("");
  const [inviterCheck, setInviterCheck] = useState<InviterCheckState>({
    candidate: "",
    checking: false,
    valid: null,
    reason: null,
  });
  const [redeemInput, setRedeemInput] = useState("");
  const [useUnclaimedFirst, setUseUnclaimedFirst] = useState(true);

  const [injectOpen, setInjectOpen] = useState(false);
  const [injectTarget, setInjectTarget] = useState<InjectTargetKey>("floor");
  const [injectInput, setInjectInput] = useState("");

  const [error, setError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<{ action: WriteActionKey; message: string } | null>(null);
  const [busyAction, setBusyAction] = useState<ActionBusyKey>(null);
  const [busyKind, setBusyKind] = useState<"approve" | "action" | null>(null);
  const [busyStage, setBusyStage] = useState<TxStage>(null);
  const [pendingTxByScope, setPendingTxByScope] = useState<Record<string, PendingTxRecord | undefined>>({});

  const pendingTx = pendingTxByScope[scopeKey] ?? null;
  const ticketPageRef = useRef(ticketPageIndex);
  ticketPageRef.current = ticketPageIndex;

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const tokenDecimals = 18;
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
              case "MaxActiveStakesReached":
                return t("errors.maxActiveStakes");
              case "Cooldown":
                return t("errors.cooldown");
              case "PriceDeviationExceeded":
                return t("errors.priceDeviation");
              case "InvalidPrice":
                return t("errors.invalidPrice");
              case "BuybackDisabled":
                return t("errors.buybackDisabled");
              case "Paused":
                return t("errors.paused");
              case "InvalidInput":
                return t("errors.invalidInput");
              case "NotOwner":
                return t("errors.notOwner");
              case "Insolvent":
                return t("errors.insolvent");
              case "TransferMismatch":
                return t("errors.transferMismatch");
              case "InvalidAmount":
                return t("errors.amountRequired");
              case "ReplayProof":
                return t("errors.invalidPrice");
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
      if (rawMessage.includes("PREMIUM_SIMULATE_TIMEOUT") || rawMessage.includes("PREMIUM_PREPARE_TIMEOUT")) {
        return t("errors.rpcTimeout");
      }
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
    [t, txErrorMessages],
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
    setSnapshot(null);
    setUsingPreviewData(false);
    setReadError(null);
    setError(null);
    setActionError(null);
    setTicketPageIndex(0);
    setLoadingPage(false);
    setInviterCheck({ candidate: "", checking: false, valid: null, reason: null, checkError: false });
    setBusyAction(null);
    setBusyKind(null);
    setBusyStage(null);
  }, [scopeKey]);

  const loadData = useCallback(
    async (pageOverride?: number): Promise<VaultSnapshot | null> => {
      const capturedScope = scopeKey;
      if (scopeKeyRef.current !== capturedScope) return null;
      const seq = ++loadSeqRef.current;
      pageSeqRef.current += 1;
      const currentNow = Math.floor(Date.now() / 1000);
      const targetPage = Math.max(0, pageOverride ?? ticketPageRef.current);

      const hasVaultAddress =
        isValidAddress(context.vaultAddress) &&
        context.vaultAddress.toLowerCase() !== ZERO_ADDRESS.toLowerCase();

      if (context.extraConfig?.previewFixture === true || !hasVaultAddress) {
        if (!mountedRef.current || scopeKeyRef.current !== capturedScope || loadSeqRef.current !== seq) {
          return null;
        }
        const previewSnap = buildPreviewSnapshot(marketPhase !== "internal-market", currentNow);
        setSnapshot(previewSnap);
        setUsingPreviewData(true);
        setReadError(null);
        setLoadingReader(false);
        return previewSnap;
      }

      setUsingPreviewData(false);
      setLoadingReader(true);

      try {
        const readerAddress = resolvePremiumReader(context.chainId);
        if (!readerAddress) {
          throw new Error("PremiumReader is not bound for the active chain.");
        }

        const [globalRaw, metaRaw] = await Promise.all([
          sdk.readContract<{
            blockNumber: bigint;
            blockTimestamp: bigint;
            taxToken: Address;
            quoteToken: Address;
            quoteDecimals: number;
            paused: boolean;
            premiumEnabled: boolean;
            redemptionPair: Address;
            priceOracle: Address;
            config: {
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
            };
            premiumBps: number;
            poolCapBps: number;
            floorBudget: bigint;
            dividendBudget: bigint;
            buybackBudget: bigint;
            referralQuoteBudget: bigint;
            referralPool: bigint;
            globalWeight: bigint;
            totals: {
              locked: bigint;
              principalClaimed: bigint;
              redeemedToken: bigint;
              redeemedQuote: bigint;
              dividendPaid: bigint;
              referralAccrued: bigint;
              referralPaid: bigint;
            };
            revenue: {
              dividendAllocated: bigint;
              injectedDividend: bigint;
              referralTokensPaid: bigint;
            };
            automation: {
              pendingAfter: bigint;
            };
            refill: {
              triggerBnbReserve: bigint;
            };
            previewNextBuyAt: bigint;
            lockerFeeOk: boolean;
            lockerCreationFee: bigint;
          }>({
            contract: "PremiumReader",
            address: readerAddress,
            abi: premiumReaderAbi,
            functionName: "globalSummary",
            args: [context.vaultAddress],
          }),
          sdk.readContract<{
            taxTokenSymbol: string;
            quoteSymbol: string;
            quoteDecimals: number;
            tokenPhase: number;
            spotPriceX18: bigint;
            spotPremiumPriceX18: bigint;
          }>({
            contract: "PremiumReader",
            address: readerAddress,
            abi: premiumReaderAbi,
            functionName: "vaultMeta",
            args: [context.vaultAddress],
          }),
        ]);

        let userTokenBalance = 0n;
        let userTokenAllowance = 0n;
        let userQuoteBalance = 0n;
        let userQuoteAllowance = 0n;
        let userNativeBalance = 0n;
        let userQuotaGenerated = 0n;
        let userQuotaUsed = 0n;
        let userQuotaAvailable = 0n;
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
        let userLastRedeemAt = 0;
        let activeTicketCount = 0;
        let activeTickets: TicketView[] = [];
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
        const chainNow = Number(globalRaw.blockTimestamp) || currentNow;

        if (context.userAddress) {
          const offset = BigInt(targetPage * TICKETS_PAGE_SIZE);
          const limit = BigInt(TICKETS_PAGE_SIZE);

          const [userSummaryTuple, referralPreviewRaw, ticketPageRaw] = await Promise.all([
            sdk.readContract<
              readonly [
                {
                  walletTokenBalance: bigint;
                  walletQuoteBalance: bigint;
                  walletNativeBalance: bigint;
                  tokenAllowance: bigint;
                  quoteAllowance: bigint;
                  lastRedeemAt: bigint;
                  activeTicketCount: bigint;
                  totalTicketCount: bigint;
                  stats: {
                    dividendPaid: bigint;
                    referralAccrued: bigint;
                    referralPaid: bigint;
                  };
                  totalQuotaGenerated: bigint;
                  totalQuotaUsed: bigint;
                  totalQuotaRemaining: bigint;
                  inviter: Address;
                  bindingFinalized: boolean;
                  isQualifiedInviter: boolean;
                  directChildCount: bigint;
                  referralPending: bigint;
                },
                readonly ReaderTicketSnapshot[],
              ]
            >({
              contract: "PremiumReader",
              address: readerAddress,
              abi: premiumReaderAbi,
              functionName: "userSummary",
              args: [context.vaultAddress, context.userAddress],
            }),
            sdk.readContract<{
              referralClaimableNow: bigint;
              isPartialClaim: boolean;
              canClaimNow: boolean;
              referralBuySpend: bigint;
            }>({
              contract: "PremiumReader",
              address: readerAddress,
              abi: premiumReaderAbi,
              functionName: "userReferralPreview",
              args: [context.vaultAddress, context.userAddress],
            }),
            sdk.readContract<{
              meta: {
                snapshotBlock: bigint;
                offset: bigint;
                limit: bigint;
                nextOffset: bigint;
                total: bigint;
                hasMore: boolean;
              };
              items: readonly ReaderTicketSnapshot[];
            }>({
              contract: "PremiumReader",
              address: readerAddress,
              abi: premiumReaderAbi,
              functionName: "userTicketsPage",
              args: [context.vaultAddress, context.userAddress, offset, limit],
            }),
          ]);

          const [uSum, uActiveRaw] = userSummaryTuple;
          userTokenBalance = uSum.walletTokenBalance;
          userTokenAllowance = uSum.tokenAllowance;
          userQuoteBalance = uSum.walletQuoteBalance;
          userQuoteAllowance = uSum.quoteAllowance;
          userNativeBalance = uSum.walletNativeBalance;
          userQuotaGenerated = uSum.totalQuotaGenerated;
          userQuotaUsed = uSum.totalQuotaUsed;
          userQuotaAvailable = uSum.totalQuotaRemaining;
          userDividendClaimed = uSum.stats.dividendPaid;
          userReferralPending = uSum.referralPending;
          userReferralPaid = uSum.stats.referralPaid;
          userReferralClaimableNow = referralPreviewRaw.referralClaimableNow;
          userReferralIsPartial = referralPreviewRaw.isPartialClaim;
          userReferralCanClaimNow = referralPreviewRaw.canClaimNow;
          userReferralBuySpend = referralPreviewRaw.referralBuySpend;
          userDirectChildCount = Number(uSum.directChildCount);
          if (userDirectChildCount > 0 && Number(globalRaw.config.referralFundBps) > 0) {
            const directChildren: Address[] = [];
            let childOffset = 0n;
            const childPageLimit = 50n;
            const maxChildPages = 10;
            for (let pageIdx = 0; pageIdx < maxChildPages; pageIdx += 1) {
              const childPage = await sdk.readContract<{
                meta: { nextOffset: bigint; total: bigint; hasMore: boolean };
                items: readonly { child: Address }[];
              }>({
                contract: "PremiumReader",
                address: readerAddress,
                abi: premiumReaderAbi,
                functionName: "directChildrenPage",
                args: [context.vaultAddress, context.userAddress, childOffset, childPageLimit],
              });
              for (const entry of childPage.items) {
                directChildren.push(entry.child);
              }
              if (!childPage.meta.hasMore || childPage.items.length === 0) break;
              childOffset = childPage.meta.nextOffset;
            }
            if (directChildren.length > 0) {
              const chunkSize = 25;
              let indirectTotal = 0;
              for (let start = 0; start < directChildren.length; start += chunkSize) {
                const slice = directChildren.slice(start, start + chunkSize);
                const subPages = await Promise.all(
                  slice.map((childAddr) =>
                    sdk.readContract<{
                      meta: { total: bigint };
                    }>({
                      contract: "PremiumReader",
                      address: readerAddress,
                      abi: premiumReaderAbi,
                      functionName: "directChildrenPage",
                      args: [context.vaultAddress, childAddr, 0n, 1n],
                    }),
                  ),
                );
                for (const sub of subPages) {
                  indirectTotal += Number(sub.meta.total);
                }
              }
              userIndirectChildCount = indirectTotal;
            }
          }
          userInviter = uSum.inviter;
          userBindingFinalized = uSum.bindingFinalized;
          userIsQualifiedInviter = uSum.isQualifiedInviter;
          userLastRedeemAt = Number(uSum.lastRedeemAt);
          activeTicketCount = Number(uSum.activeTicketCount);

          activeTickets = [...uActiveRaw]
            .map((item) => mapReaderTicket(item, lockDays, chainNow, releaseCycleSeconds(context.chainId)))
            .sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));

          const pageTotal = Number(ticketPageRaw.meta.total);
          let resolvedPage = ticketPageRaw;
          if (targetPage > 0 && pageTotal > 0 && ticketPageRaw.items.length === 0) {
            const clampedPage = Math.max(0, Math.ceil(pageTotal / TICKETS_PAGE_SIZE) - 1);
            resolvedPage = await sdk.readContract<{
              meta: {
                snapshotBlock: bigint;
                offset: bigint;
                limit: bigint;
                nextOffset: bigint;
                total: bigint;
                hasMore: boolean;
              };
              items: readonly ReaderTicketSnapshot[];
            }>({
              contract: "PremiumReader",
              address: readerAddress,
              abi: premiumReaderAbi,
              functionName: "userTicketsPage",
              args: [
                context.vaultAddress,
                context.userAddress,
                BigInt(clampedPage * TICKETS_PAGE_SIZE),
                limit,
              ],
            });
            if (mountedRef.current && scopeKeyRef.current === capturedScope && loadSeqRef.current === seq) {
              setTicketPageIndex(clampedPage);
            }
          }

          pagedTickets = resolvedPage.items.map((item) =>
            mapReaderTicket(item, lockDays, chainNow, releaseCycleSeconds(context.chainId)),
          );
          ticketPageMeta = {
            snapshotBlock: resolvedPage.meta.snapshotBlock,
            offset: Number(resolvedPage.meta.offset),
            limit: Number(resolvedPage.meta.limit),
            nextOffset: Number(resolvedPage.meta.nextOffset),
            total: Number(resolvedPage.meta.total),
            hasMore: resolvedPage.meta.hasMore,
          };
        }

        if (!mountedRef.current || scopeKeyRef.current !== capturedScope || loadSeqRef.current !== seq) {
          return null;
        }

        const isNative = globalRaw.quoteToken.toLowerCase() === ZERO_ADDRESS.toLowerCase();
        const quoteSymbol =
          metaRaw.quoteSymbol || (isNative ? "BNB" : context.paymentToken?.symbol || "QUOTE");

        const nextSnapshot: VaultSnapshot = {
          snapshotBlock: globalRaw.blockNumber,
          tokenPhase: Number(metaRaw.tokenPhase),
          tokenSymbolFromReader: metaRaw.taxTokenSymbol || "",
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
          quoteSymbol,
          quoteDecimals: Number(globalRaw.quoteDecimals),
          floorBudget: globalRaw.floorBudget,
          dividendBudget: globalRaw.dividendBudget,
          buybackBudget: globalRaw.buybackBudget,
          referralQuoteBudget: globalRaw.referralQuoteBudget,
          referralPool: globalRaw.referralPool,
          globalWeight: globalRaw.globalWeight,
          totalBurned: globalRaw.totals.redeemedToken,
          totalDividendAllocated:
            globalRaw.revenue.dividendAllocated + globalRaw.revenue.injectedDividend,
          totalReferralPaid: globalRaw.revenue.referralTokensPaid,
          lockerCreationFee: globalRaw.lockerFeeOk ? globalRaw.lockerCreationFee : 0n,
          triggerBnbReserve: globalRaw.refill.triggerBnbReserve,
          nextBuybackAt: Number(globalRaw.previewNextBuyAt || globalRaw.automation.pendingAfter),
          spotPriceX18: metaRaw.spotPriceX18,
          premiumPriceX18: metaRaw.spotPremiumPriceX18,
          userTokenBalance,
          userTokenAllowance,
          userQuoteBalance,
          userQuoteAllowance,
          userNativeBalance,
          userQuotaGenerated,
          userQuotaUsed,
          userQuotaAvailable,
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
          userLastRedeemAt,
          activeTicketCount,
          tickets: activeTickets,
          pagedTickets,
          ticketPageMeta,
        };

        setSnapshot(nextSnapshot);
        setReadError(null);
        setLoadingReader(false);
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
      context.chainId,
      context.extraConfig?.previewFixture,
      context.paymentToken?.symbol,
      context.userAddress,
      context.vaultAddress,
      marketPhase,
      scopeKey,
      sdk.readContract,
      t,
    ],
  );

  const handleTicketPageChange = useCallback(
    async (nextPage: number) => {
      const safePage = Math.max(0, nextPage);
      if (usingPreviewData || !context.userAddress || !snapshot) {
        setTicketPageIndex(safePage);
        return;
      }
      const readerAddress = resolvePremiumReader(context.chainId);
      if (!readerAddress) return;

      const capturedScope = scopeKey;
      if (scopeKeyRef.current !== capturedScope) return;
      loadSeqRef.current += 1;
      const pSeq = ++pageSeqRef.current;
      setLoadingPage(true);
      try {
        let resolvedPageNum = safePage;
        let pageRaw = await sdk.readContract<{
          meta: {
            snapshotBlock: bigint;
            snapshotTimestamp: bigint;
            offset: bigint;
            limit: bigint;
            nextOffset: bigint;
            total: bigint;
            hasMore: boolean;
          };
          items: readonly ReaderTicketSnapshot[];
        }>({
          contract: "PremiumReader",
          address: readerAddress,
          abi: premiumReaderAbi,
          functionName: "userTicketsPage",
          args: [
            context.vaultAddress,
            context.userAddress,
            BigInt(safePage * TICKETS_PAGE_SIZE),
            BigInt(TICKETS_PAGE_SIZE),
          ],
        });
        if (!mountedRef.current || scopeKeyRef.current !== capturedScope || pageSeqRef.current !== pSeq) {
          return;
        }
        const pageTotal = Number(pageRaw.meta.total);
        if (safePage > 0 && pageTotal > 0 && pageRaw.items.length === 0) {
          resolvedPageNum = Math.max(0, Math.ceil(pageTotal / TICKETS_PAGE_SIZE) - 1);
          pageRaw = await sdk.readContract<{
            meta: {
              snapshotBlock: bigint;
              snapshotTimestamp: bigint;
              offset: bigint;
              limit: bigint;
              nextOffset: bigint;
              total: bigint;
              hasMore: boolean;
            };
            items: readonly ReaderTicketSnapshot[];
          }>({
            contract: "PremiumReader",
            address: readerAddress,
            abi: premiumReaderAbi,
            functionName: "userTicketsPage",
            args: [
              context.vaultAddress,
              context.userAddress,
              BigInt(resolvedPageNum * TICKETS_PAGE_SIZE),
              BigInt(TICKETS_PAGE_SIZE),
            ],
          });
          if (!mountedRef.current || scopeKeyRef.current !== capturedScope || pageSeqRef.current !== pSeq) {
            return;
          }
        }
        const chainNow = Number(pageRaw.meta.snapshotTimestamp) || Math.floor(Date.now() / 1000);
        ticketPageRef.current = resolvedPageNum;
        setTicketPageIndex(resolvedPageNum);
        setSnapshot((prev) =>
          prev
            ? {
                ...prev,
                pagedTickets: pageRaw.items.map((item) =>
                  mapReaderTicket(item, prev.config.lockDays, chainNow, releaseCycleSeconds(context.chainId)),
                ),
                ticketPageMeta: {
                  snapshotBlock: pageRaw.meta.snapshotBlock,
                  offset: Number(pageRaw.meta.offset),
                  limit: Number(pageRaw.meta.limit),
                  nextOffset: Number(pageRaw.meta.nextOffset),
                  total: Number(pageRaw.meta.total),
                  hasMore: pageRaw.meta.hasMore,
                },
              }
            : prev,
        );
        setReadError(null);
      } catch {
        if (!mountedRef.current || scopeKeyRef.current !== capturedScope || pageSeqRef.current !== pSeq) {
          return;
        }
        setReadError(t("reader.failedBody"));
      } finally {
        if (mountedRef.current && scopeKeyRef.current === capturedScope && pageSeqRef.current === pSeq) {
          setLoadingPage(false);
        }
      }
    },
    [context.chainId, context.userAddress, context.vaultAddress, scopeKey, sdk, snapshot, t, usingPreviewData],
  );

  useEffect(() => {
    void loadData();
    const timer = setInterval(() => {
      if (activeTxTokenRef.current === 0) {
        void loadData();
      }
    }, 20_000);
    return () => clearInterval(timer);
  }, [loadData]);

  useEffect(() => {
    if (!usingPreviewData || context.extraConfig?.previewFixture !== true) return;
    setSnapshot(buildPreviewSnapshot(marketPhase !== "internal-market", Math.floor(Date.now() / 1000)));
  }, [context.extraConfig?.previewFixture, marketPhase, usingPreviewData]);

  // Real-time inviter pre-validation via PremiumReader.checkInviter
  useEffect(() => {
    const trimmed = inviterInput.trim();
    const readerAddress = resolvePremiumReader(context.chainId);
    if (
      usingPreviewData ||
      !snapshot ||
      snapshot.config.referralFundBps === 0 ||
      snapshot.userBindingFinalized ||
      !context.userAddress ||
      (snapshot.config.rootInviter.toLowerCase() !== ZERO_ADDRESS.toLowerCase() &&
        snapshot.config.rootInviter.toLowerCase() === context.userAddress.toLowerCase()) ||
      !readerAddress ||
      !trimmed ||
      !isValidAddress(trimmed)
    ) {
      setInviterCheck({ candidate: trimmed, checking: false, valid: null, reason: null });
      return;
    }

    const capturedScope = scopeKeyRef.current;
    const seq = ++inviterSeqRef.current;
    setInviterCheck({ candidate: trimmed, checking: true, valid: null, reason: null });

    const timer = setTimeout(() => {
      void sdk
        .readContract<{
          alreadyFinalized: boolean;
          isSelf: boolean;
          userIsRoot: boolean;
          candidateValid: boolean;
        }>({
          contract: "PremiumReader",
          address: readerAddress,
          abi: premiumReaderAbi,
          functionName: "checkInviter",
          args: [context.vaultAddress, context.userAddress as Address, trimmed as Address],
        })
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

    return () => clearTimeout(timer);
  }, [
    context.chainId,
    context.userAddress,
    context.vaultAddress,
    inviterInput,
    sdk,
    snapshot,
    usingPreviewData,
  ]);

  const active = snapshot ?? buildEmptyVaultSnapshot(nowSec);
  const hasRealSnapshot = usingPreviewData || snapshot !== null;
  const tokenSymbol =
    context.tokenSymbol && context.tokenSymbol !== "TOKEN"
      ? context.tokenSymbol
      : active.tokenSymbolFromReader || context.tokenSymbol || "TOKEN";
  const isNativeQuote = active.quoteToken.toLowerCase() === ZERO_ADDRESS.toLowerCase();
  const buybackEnabled = active.config.buybackFundBps > 0;
  const referralEnabled = active.config.referralFundBps > 0;
  const userIsRootInviter =
    Boolean(context.userAddress) &&
    active.config.rootInviter.toLowerCase() !== ZERO_ADDRESS.toLowerCase() &&
    context.userAddress!.toLowerCase() === active.config.rootInviter.toLowerCase();
  const premiumPct = Math.round(active.premiumBps / 100);
  const effectiveDexEnabled = usingPreviewData
    ? marketPhase !== "internal-market"
    : dexAvailable && active.isPremiumEnabled;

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

  const parsedStakeAmount = useMemo(() => safeParseUnits(stakeInput, tokenDecimals), [stakeInput]);
  const parsedRedeemAmount = useMemo(() => safeParseUnits(redeemInput, tokenDecimals), [redeemInput]);
  const parsedInjectAmount = useMemo(
    () => safeParseUnits(injectInput, injectTarget === "trigger" ? 18 : active.quoteDecimals),
    [injectInput, injectTarget, active.quoteDecimals],
  );

  const totalUnclaimedPrincipal = useMemo(
    () => active.tickets.reduce((acc, item) => acc + item.unclaimedPrincipal, 0n),
    [active.tickets],
  );
  const totalClaimableDividends = useMemo(
    () => active.tickets.reduce((acc, item) => acc + item.dividendPending, 0n),
    [active.tickets],
  );
  const totalMyWeight = useMemo(
    () => active.tickets.reduce((acc, item) => acc + item.weight, 0n),
    [active.tickets],
  );
  const mySharePct = useMemo(() => {
    if (active.globalWeight <= 0n || totalMyWeight <= 0n) return "0.00";
    const scaled = (totalMyWeight * 10_000n) / active.globalWeight;
    return (Number(scaled) / 100).toFixed(2);
  }, [active.globalWeight, totalMyWeight]);

  const dailyReleaseEstimate = useMemo(() => {
    const days = BigInt(Math.max(1, active.config.lockDays));
    return parsedStakeAmount / days;
  }, [parsedStakeAmount, active.config.lockDays]);

  const redeemWalletNeeded = useMemo(() => {
    if (!useUnclaimedFirst) return parsedRedeemAmount;
    return parsedRedeemAmount > totalUnclaimedPrincipal ? parsedRedeemAmount - totalUnclaimedPrincipal : 0n;
  }, [parsedRedeemAmount, totalUnclaimedPrincipal, useUnclaimedFirst]);

  const estimatedRedeemQuote = useMemo(() => {
    if (parsedRedeemAmount <= 0n || active.premiumPriceX18 <= 0n) return 0n;
    const rawOut = (parsedRedeemAmount * active.premiumPriceX18) / ONE_E18;
    return rawOut > active.floorBudget ? active.floorBudget : rawOut;
  }, [parsedRedeemAmount, active.premiumPriceX18, active.floorBudget]);

  const cooldownRemainingSec = useMemo(() => {
    if (active.userLastRedeemAt <= 0) return 0;
    const readyAt = active.userLastRedeemAt + releaseCycleSeconds(context.chainId);
    return readyAt > nowSec ? readyAt - nowSec : 0;
  }, [active.userLastRedeemAt, context.chainId, nowSec]);

  const buybackCountdownSec = useMemo(() => {
    if (!buybackEnabled || active.nextBuybackAt <= 0) return 0;
    return Math.max(0, active.nextBuybackAt - nowSec);
  }, [buybackEnabled, active.nextBuybackAt, nowSec]);

  const buybackProgressPct = useMemo(() => {
    if (!buybackEnabled || active.config.buyIntervalSeconds <= 0) return 0;
    const elapsed = Math.max(0, active.config.buyIntervalSeconds - buybackCountdownSec);
    return Math.min(100, Math.round((elapsed / active.config.buyIntervalSeconds) * 100));
  }, [buybackEnabled, active.config.buyIntervalSeconds, buybackCountdownSec]);

  const injectWalletBalance =
    injectTarget === "trigger" || isNativeQuote ? active.userNativeBalance : active.userQuoteBalance;

  const stakeNeedsApproval =
    !usingPreviewData && hasRealSnapshot && parsedStakeAmount > 0n && active.userTokenAllowance < parsedStakeAmount;
  const redeemNeedsApproval =
    !usingPreviewData && hasRealSnapshot && redeemWalletNeeded > 0n && active.userTokenAllowance < redeemWalletNeeded;
  const injectNeedsApproval =
    !usingPreviewData &&
    hasRealSnapshot &&
    !isNativeQuote &&
    injectTarget !== "trigger" &&
    parsedInjectAmount > 0n &&
    active.userQuoteAllowance < parsedInjectAmount;

  // Per-entry pre-flight validation messages (prevents clickable dead-end buttons)
  const stakeBlockError = useMemo(() => {
    if (usingPreviewData || !hasRealSnapshot || !context.userAddress) return null;
    if (active.activeTicketCount >= 10) {
      return t("errors.maxActiveStakes");
    }
    if (parsedStakeAmount <= 0n) return null;
    if (active.config.minStakePrincipal > 0n && parsedStakeAmount < active.config.minStakePrincipal) {
      return t("errors.belowMinStake");
    }
    if (parsedStakeAmount > active.userTokenBalance) {
      return t("stake.insufficientToken");
    }
    if (active.lockerCreationFee > 0n && active.userNativeBalance < active.lockerCreationFee) {
      return t("stake.insufficientFeeBnb");
    }
    const trimmedInv = inviterInput.trim();
    if (referralEnabled && !userIsRootInviter && !active.userBindingFinalized && trimmedInv) {
      if (!isValidAddress(trimmedInv)) return t("errors.invalidInviterFormat");
      if (inviterCheck.candidate === trimmedInv && inviterCheck.checkError) {
        return t("stake.inviterCheckFailed");
      }
      if (inviterCheck.candidate === trimmedInv && inviterCheck.valid === false) {
        if (inviterCheck.reason === "self") return t("stake.inviterInvalidSelf");
        if (inviterCheck.reason === "userIsRoot") return t("stake.inviterInvalidRoot");
        return t("stake.inviterInvalidUnqualified");
      }
    }
    return null;
  }, [
    active.activeTicketCount,
    active.config.minStakePrincipal,
    active.lockerCreationFee,
    active.userBindingFinalized,
    active.userNativeBalance,
    active.userTokenBalance,
    context.userAddress,
    hasRealSnapshot,
    inviterCheck.candidate,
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
    if (usingPreviewData || !hasRealSnapshot || !context.userAddress) return null;
    if (!effectiveDexEnabled) return null;
    if (active.floorBudget <= 0n) return t("redeem.insufficientPool");
    if (parsedRedeemAmount > 0n && parsedRedeemAmount > active.userQuotaAvailable) {
      return t("redeem.exceedsQuota");
    }
    if (redeemWalletNeeded > active.userTokenBalance) {
      return t("redeem.insufficientWalletToken");
    }
    return null;
  }, [
    active.floorBudget,
    active.userQuotaAvailable,
    active.userTokenBalance,
    context.userAddress,
    effectiveDexEnabled,
    hasRealSnapshot,
    parsedRedeemAmount,
    redeemWalletNeeded,
    t,
    usingPreviewData,
  ]);

  const injectBlockError = useMemo(() => {
    if (usingPreviewData || !hasRealSnapshot || !context.userAddress) return null;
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

  const writesBlockedReason = !usingPreviewData
    ? !context.userAddress
      ? t("states.connectWallet")
      : sdk.wallet.isWrongNetwork
        ? t("states.wrongNetwork", undefined, { chain: sdk.wallet.requiredChainLabel })
        : readError
          ? t("reader.failedTitle")
          : !hasRealSnapshot
            ? t("reader.loading")
          : active.paused
            ? t("states.vaultPaused")
            : null
    : null;

  const hasUnknownPendingTx = pendingTx?.status === "unknown" || pendingTx?.status === "confirming";
  const baseWriteDisabled =
    Boolean(writesBlockedReason) || !stakePhaseAvailable || busyAction !== null || hasUnknownPendingTx;
  const stakeDisabled =
    baseWriteDisabled ||
    active.activeTicketCount >= 10 ||
    parsedStakeAmount <= 0n ||
    Boolean(stakeBlockError) ||
    inviterCheck.checking;
  const redeemDisabled =
    baseWriteDisabled ||
    !effectiveDexEnabled ||
    cooldownRemainingSec > 0 ||
    active.userQuotaAvailable <= 0n ||
    active.floorBudget <= 0n ||
    parsedRedeemAmount <= 0n ||
    Boolean(redeemBlockError);
  const injectDisabled = baseWriteDisabled || parsedInjectAmount <= 0n || Boolean(injectBlockError);

  const marketPhaseLabel =
    marketPhase === "internal-market"
      ? t("badges.curveStage")
      : marketPhase === "dex-listed"
        ? t("badges.premiumActive")
        : effectiveDexEnabled
          ? t("badges.premiumActive")
          : t("badges.phaseUnknown");

  const claimablePrincipalIds = useMemo(
    () =>
      active.tickets
        .filter((item) => item.unclaimedPrincipal > 0n)
        .map((item) => item.id)
        .sort((a, b) => (a < b ? -1 : a > b ? 1 : 0)),
    [active.tickets],
  );

  const claimableDividendIds = useMemo(
    () =>
      active.tickets
        .filter((item) => item.dividendPending > 0n)
        .map((item) => item.id)
        .sort((a, b) => (a < b ? -1 : a > b ? 1 : 0)),
    [active.tickets],
  );

  const setStakeByPercent = useCallback(
    (pct: number) => {
      const value = (active.userTokenBalance * BigInt(pct)) / 100n;
      setStakeInput(formatUnits(value, tokenDecimals));
    },
    [active.userTokenBalance],
  );

  const setRedeemByPercent = useCallback(
    (pct: number) => {
      const value = (active.userQuotaAvailable * BigInt(pct)) / 100n;
      setRedeemInput(formatUnits(value, tokenDecimals));
    },
    [active.userQuotaAvailable],
  );

  const setInjectByPercent = useCallback(
    (pct: number) => {
      const isNativeInject = injectTarget === "trigger" || isNativeQuote;
      const dec = injectTarget === "trigger" ? 18 : active.quoteDecimals;
      let value = (injectWalletBalance * BigInt(pct)) / 100n;
      // Reserve small gas headroom when user clicks MAX (100%) on native BNB top-ups
      if (isNativeInject && pct === 100) {
        const gasBuffer = 5_000_000_000_000_000n; // 0.005 BNB
        value = value > gasBuffer ? value - gasBuffer : 0n;
      }
      setInjectInput(formatUnits(value, dec));
    },
    [active.quoteDecimals, injectTarget, injectWalletBalance, isNativeQuote],
  );

  const setScopePendingTx = useCallback((targetScope: string, next: PendingTxRecord | undefined) => {
    setPendingTxByScope((prev) => {
      if (next === undefined) {
        const copy = { ...prev };
        delete copy[targetScope];
        return copy;
      }
      return { ...prev, [targetScope]: next };
    });
  }, []);

  const finalizeConfirmedTx = useCallback(
    async (
      txScope: string,
      hash: Address,
      action: WriteActionKey,
      kind: "approve" | "action",
      successMessageKey: string,
      onConfirmedReset?: () => void,
      preSnapshot?: VaultSnapshot,
    ): Promise<VaultSnapshot | null> => {
      if (!mountedRef.current || scopeKeyRef.current !== txScope) {
        setScopePendingTx(txScope, undefined);
        return null;
      }

      const isPostTxFresh = (nextSnap: VaultSnapshot): boolean => {
        if (!preSnapshot) return true;
        if (kind === "approve") {
          return action === "inject"
            ? nextSnap.userQuoteAllowance !== preSnapshot.userQuoteAllowance
            : nextSnap.userTokenAllowance !== preSnapshot.userTokenAllowance;
        }
        const sumUnclaimed = (snap: VaultSnapshot) =>
          snap.tickets.reduce((acc, item) => acc + item.unclaimedPrincipal, 0n);
        const sumDividends = (snap: VaultSnapshot) =>
          snap.tickets.reduce((acc, item) => acc + item.dividendPending, 0n);
        switch (action) {
          case "stake":
            return (
              nextSnap.activeTicketCount !== preSnapshot.activeTicketCount ||
              nextSnap.ticketPageMeta.total !== preSnapshot.ticketPageMeta.total ||
              nextSnap.userTokenBalance !== preSnapshot.userTokenBalance
            );
          case "claimPrincipal":
            return (
              nextSnap.activeTicketCount !== preSnapshot.activeTicketCount ||
              nextSnap.userTokenBalance !== preSnapshot.userTokenBalance ||
              sumUnclaimed(nextSnap) !== sumUnclaimed(preSnapshot)
            );
          case "claimDividends":
            return (
              nextSnap.userDividendClaimed !== preSnapshot.userDividendClaimed ||
              sumDividends(nextSnap) !== sumDividends(preSnapshot)
            );
          case "claimReferral":
            return (
              nextSnap.userReferralPending !== preSnapshot.userReferralPending ||
              nextSnap.userReferralPaid !== preSnapshot.userReferralPaid ||
              nextSnap.userTokenBalance !== preSnapshot.userTokenBalance
            );
          case "redeem":
            return (
              nextSnap.userQuotaUsed !== preSnapshot.userQuotaUsed ||
              nextSnap.floorBudget !== preSnapshot.floorBudget ||
              nextSnap.userTokenBalance !== preSnapshot.userTokenBalance
            );
          case "inject":
            return (
              nextSnap.floorBudget !== preSnapshot.floorBudget ||
              nextSnap.dividendBudget !== preSnapshot.dividendBudget ||
              nextSnap.buybackBudget !== preSnapshot.buybackBudget ||
              nextSnap.referralPool !== preSnapshot.referralPool ||
              nextSnap.triggerBnbReserve !== preSnapshot.triggerBnbReserve
            );
        }
      };

      void sdk.refetch();
      let refreshed = await loadData();
      if (!mountedRef.current || scopeKeyRef.current !== txScope) {
        setScopePendingTx(txScope, undefined);
        return null;
      }

      // Viem caches client.getBlockNumber() for ~4s by default, and load-balanced BSC RPC nodes
      // can briefly serve a pre-tx block right after receipt confirmation. Poll Reader briefly
      // until the post-tx state is observed (up to ~7.5s, exiting immediately on first fresh block).
      if (refreshed && preSnapshot && !isPostTxFresh(refreshed)) {
        for (let attempt = 0; attempt < 5; attempt += 1) {
          await new Promise((resolve) => setTimeout(resolve, 1_500));
          if (!mountedRef.current || scopeKeyRef.current !== txScope) {
            setScopePendingTx(txScope, undefined);
            return null;
          }
          const nextSnap = await loadData();
          if (!mountedRef.current || scopeKeyRef.current !== txScope) {
            setScopePendingTx(txScope, undefined);
            return null;
          }
          if (nextSnap) {
            refreshed = nextSnap;
            if (isPostTxFresh(nextSnap)) break;
          }
        }
      }

      if (!refreshed) {
        setScopePendingTx(txScope, {
          hash,
          action,
          kind,
          status: "confirmed_syncing",
          syncDetail: t("tx.syncDetailReader"),
        });
        return null;
      }

      const stateStillStale = Boolean(preSnapshot && !isPostTxFresh(refreshed));
      const fsiLagsReader =
        refreshed.isPremiumEnabled && marketPhase === "internal-market";
      if (stateStillStale) {
        setScopePendingTx(txScope, {
          hash,
          action,
          kind,
          status: "confirmed_syncing",
          syncDetail: t("tx.syncDetailReader"),
        });
      } else if (fsiLagsReader) {
        setScopePendingTx(txScope, {
          hash,
          action,
          kind,
          status: "confirmed_syncing",
          syncDetail: t("tx.syncDetailFsi"),
        });
      } else {
        setScopePendingTx(txScope, undefined);
      }

      onConfirmedReset?.();
      sdk.notify.success(t(successMessageKey));
      return refreshed;
    },
    [loadData, marketPhase, sdk, setScopePendingTx, t],
  );

  const reportActionError = useCallback(
    (action: WriteActionKey, message: string, toast = true) => {
      setError(message);
      setActionError({ action, message });
      if (toast) sdk.notify.error(message);
    },
    [sdk.notify],
  );

  const waitForAllowanceSync = useCallback(
    async (
      txScope: string,
      initialRefreshed: VaultSnapshot | null,
      checkSufficient: (snap: VaultSnapshot) => boolean,
    ): Promise<VaultSnapshot | null> => {
      if (initialRefreshed && checkSufficient(initialRefreshed)) {
        return initialRefreshed;
      }
      // Load-balanced RPC nodes may lag 1 block behind the receipt node; poll Reader briefly.
      let latest = initialRefreshed;
      for (let attempt = 0; attempt < 3; attempt += 1) {
        await new Promise((resolve) => setTimeout(resolve, 1200));
        if (!mountedRef.current || scopeKeyRef.current !== txScope) return null;
        const nextSnap = await loadData();
        if (nextSnap) {
          latest = nextSnap;
          if (checkSufficient(nextSnap)) return nextSnap;
        }
      }
      return latest;
    },
    [loadData],
  );

  const runSimulatedWrite = useCallback(
    async <TPrepared = undefined,>(params: {
      action: WriteActionKey;
      successMessageKey: string;
      preApproveCheck?: (initialSnapshot: VaultSnapshot) => Promise<void>;
      approval?: {
        simulate: () => Promise<{ request: Parameters<typeof sdk.writeContract>[0] }>;
        isSynced: (snap: VaultSnapshot) => boolean;
      };
      prepare?: (latestSnapshot: VaultSnapshot) => Promise<TPrepared>;
      simulate: (
        prepared: TPrepared,
        latestSnapshot: VaultSnapshot,
      ) => Promise<{ request: Parameters<typeof sdk.writeContract>[0] }>;
      initialSnapshot: VaultSnapshot;
      onConfirmedReset?: () => void;
    }): Promise<boolean> => {
      if (activeTxTokenRef.current !== 0) return false;
      const txToken = ++txTokenSeqRef.current;
      activeTxTokenRef.current = txToken;
      const txScope = scopeKeyRef.current;
      setBusyAction(params.action);
      setError(null);
      setActionError(null);

      let activeKind: "approve" | "action" = params.approval ? "approve" : "action";
      let submittedHash: Address | null = null;
      let latestSnapshot = params.initialSnapshot;

      try {
        if (params.approval) {
          if (params.preApproveCheck) {
            activeKind = "action";
            setBusyKind("action");
            setBusyStage("preparing");
            await withTimeout(
              params.preApproveCheck(latestSnapshot),
              PREPARE_TIMEOUT_MS,
              "PREMIUM_PREPARE_TIMEOUT",
            );
            if (!mountedRef.current || scopeKeyRef.current !== txScope || activeTxTokenRef.current !== txToken) {
              return false;
            }
          }

          activeKind = "approve";
          setBusyKind("approve");
          setBusyStage("simulating");

          const approveSim = await withTimeout(
            params.approval.simulate(),
            SIMULATE_TIMEOUT_MS,
            "PREMIUM_SIMULATE_TIMEOUT",
          );
          if (!mountedRef.current || scopeKeyRef.current !== txScope || activeTxTokenRef.current !== txToken) {
            return false;
          }

          setBusyStage("signing");
          submittedHash = await sdk.writeContract(approveSim.request);
          setScopePendingTx(txScope, {
            hash: submittedHash,
            action: params.action,
            kind: "approve",
            status: "confirming",
          });

          if (mountedRef.current && scopeKeyRef.current === txScope && activeTxTokenRef.current === txToken) {
            setBusyStage("confirming");
          }
          const approveReceipt = await sdk.waitForTx(submittedHash);
          if (approveReceipt.status !== "success") {
            setScopePendingTx(txScope, undefined);
            if (mountedRef.current && scopeKeyRef.current === txScope && activeTxTokenRef.current === txToken) {
              reportActionError(params.action, t("errors.txReverted"));
              void loadData();
            }
            return false;
          }

          if (mountedRef.current && scopeKeyRef.current === txScope && activeTxTokenRef.current === txToken) {
            setBusyStage("syncing");
          }
          const confirmedApproveHash = submittedHash;
          const initialRefreshed = await finalizeConfirmedTx(
            txScope,
            confirmedApproveHash,
            params.action,
            "approve",
            "messages.approveSuccess",
            undefined,
            latestSnapshot,
          );
          // Approve receipt is confirmed; clear submittedHash before Step 2 so Step 2 errors don't misattribute Step 1's hash
          submittedHash = null;

          if (!mountedRef.current || scopeKeyRef.current !== txScope || activeTxTokenRef.current !== txToken) {
            return false;
          }
          const synced = await waitForAllowanceSync(txScope, initialRefreshed, params.approval.isSynced);
          if (!mountedRef.current || scopeKeyRef.current !== txScope || activeTxTokenRef.current !== txToken) {
            return false;
          }
          if (!synced || !params.approval.isSynced(synced)) {
            setScopePendingTx(txScope, {
              hash: confirmedApproveHash,
              action: params.action,
              kind: "approve",
              status: "confirmed_syncing",
              syncDetail: t("tx.syncDetailReader"),
            });
            reportActionError(params.action, t("tx.approveSyncPending"), false);
            return false;
          }
          latestSnapshot = synced;
        }

        activeKind = "action";
        setBusyKind("action");
        setBusyStage(params.prepare ? "preparing" : "simulating");

        let preparedData = undefined as TPrepared;
        if (params.prepare) {
          preparedData = await withTimeout(
            params.prepare(latestSnapshot),
            PREPARE_TIMEOUT_MS,
            "PREMIUM_PREPARE_TIMEOUT",
          );
          if (!mountedRef.current || scopeKeyRef.current !== txScope || activeTxTokenRef.current !== txToken) {
            return false;
          }
        }

        setBusyStage("simulating");
        const simulation = await withTimeout(
          params.simulate(preparedData, latestSnapshot),
          SIMULATE_TIMEOUT_MS,
          "PREMIUM_SIMULATE_TIMEOUT",
        );
        if (!mountedRef.current || scopeKeyRef.current !== txScope || activeTxTokenRef.current !== txToken) {
          return false;
        }

        setBusyStage("signing");
        submittedHash = await sdk.writeContract(simulation.request);
        setScopePendingTx(txScope, {
          hash: submittedHash,
          action: params.action,
          kind: "action",
          status: "confirming",
        });

        if (mountedRef.current && scopeKeyRef.current === txScope && activeTxTokenRef.current === txToken) {
          setBusyStage("confirming");
        }
        const receipt = await sdk.waitForTx(submittedHash);
        if (receipt.status !== "success") {
          setScopePendingTx(txScope, undefined);
          if (mountedRef.current && scopeKeyRef.current === txScope && activeTxTokenRef.current === txToken) {
            reportActionError(params.action, t("errors.txReverted"));
            void loadData();
          }
          return false;
        }

        if (mountedRef.current && scopeKeyRef.current === txScope && activeTxTokenRef.current === txToken) {
          setBusyStage("syncing");
        }
        await finalizeConfirmedTx(
          txScope,
          submittedHash,
          params.action,
          "action",
          params.successMessageKey,
          params.onConfirmedReset,
          latestSnapshot,
        );
        return true;
      } catch (nextError) {
        if (submittedHash) {
          // Receipt polling failed or timed out AFTER hash was issued: keep hash for recovery, never resend or claim success
          setScopePendingTx(txScope, {
            hash: submittedHash,
            action: params.action,
            kind: activeKind,
            status: "unknown",
          });
        } else if (mountedRef.current && scopeKeyRef.current === txScope && activeTxTokenRef.current === txToken) {
          reportActionError(params.action, decodeContractError(nextError));
        }
        return false;
      } finally {
        if (activeTxTokenRef.current === txToken) {
          activeTxTokenRef.current = 0;
          if (mountedRef.current && scopeKeyRef.current === txScope) {
            setBusyAction(null);
            setBusyKind(null);
            setBusyStage(null);
          }
        }
      }
    },
    [decodeContractError, finalizeConfirmedTx, loadData, reportActionError, sdk, setScopePendingTx, t, waitForAllowanceSync],
  );

  async function handleRecheckPendingTx() {
    if (!pendingTx || activeTxTokenRef.current !== 0) return;
    const txToken = ++txTokenSeqRef.current;
    activeTxTokenRef.current = txToken;
    const txScope = scopeKeyRef.current;
    const targetTx = pendingTx;
    setBusyAction("recheck");
    setError(null);
    setActionError(null);

    try {
      const receipt = await sdk.waitForTx(targetTx.hash);
      if (receipt.status !== "success") {
        setScopePendingTx(txScope, undefined);
        if (mountedRef.current && scopeKeyRef.current === txScope && activeTxTokenRef.current === txToken) {
          setError(t("errors.txReverted"));
          void loadData();
        }
        return;
      }

      const msgKey =
        targetTx.kind === "approve"
          ? "messages.approveRecovered"
          : targetTx.action === "stake"
            ? "messages.stakeSuccess"
            : targetTx.action === "redeem"
              ? "messages.redeemSuccess"
              : targetTx.action === "claimPrincipal"
                ? "messages.claimPrincipalSuccess"
                : targetTx.action === "claimDividends"
                  ? "messages.claimDividendsSuccess"
                  : targetTx.action === "claimReferral"
                    ? "messages.claimReferralSuccess"
                    : "messages.injectSuccess";

      await finalizeConfirmedTx(
        txScope,
        targetTx.hash,
        targetTx.action,
        targetTx.kind,
        msgKey,
        undefined,
        snapshot ?? undefined,
      );
    } catch {
      setScopePendingTx(txScope, { ...targetTx, status: "unknown" });
    } finally {
      if (activeTxTokenRef.current === txToken) {
        activeTxTokenRef.current = 0;
        if (mountedRef.current && scopeKeyRef.current === txScope) {
          setBusyAction(null);
        }
      }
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
    if (usingPreviewData) {
      sdk.notify.info(t("messages.previewActionNote"));
      return;
    }

    await runSimulatedWrite({
      action: "stake",
      initialSnapshot: active,
      successMessageKey: "messages.stakeSuccess",
      approval: stakeNeedsApproval
        ? {
            simulate: () =>
              sdk.simulateContract({
                contract: "token",
                address: context.tokenAddress,
                abi: erc20Abi,
                functionName: "approve",
                args: [context.vaultAddress, parsedStakeAmount],
              }),
            isSynced: (snap) => snap.userTokenAllowance >= parsedStakeAmount,
          }
        : undefined,
      simulate: (_prepared, latestSnapshot) => {
        const inviterArg: Address =
          referralEnabled && !userIsRootInviter && !latestSnapshot.userBindingFinalized && trimmedInviter
            ? (trimmedInviter as Address)
            : ZERO_ADDRESS;
        return sdk.simulateContract({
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
    if (usingPreviewData) {
      sdk.notify.info(t("messages.previewActionNote"));
      return;
    }

    const readerAddress = resolvePremiumReader(context.chainId);
    if (!readerAddress) {
      reportActionError("redeem", t("reader.failedBody"));
      return;
    }

    const fetchRedeemQuote = async (latestSnapshot: VaultSnapshot) => {
      const idsArg = useUnclaimedFirst
        ? latestSnapshot.tickets
            .filter((item) => item.unclaimedPrincipal > 0n)
            .map((item) => item.id)
            .sort((a, b) => (a < b ? -1 : a > b ? 1 : 0))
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
      const quotePreview = await sdk.readContract<{ filledAmount: bigint; quoteOut: bigint }>({
        contract: "PremiumReader",
        address: readerAddress,
        abi: premiumReaderAbi,
        functionName: "quoteRedeemPreview",
        args: [
          context.vaultAddress,
          context.userAddress as Address,
          idsArg,
          parsedRedeemAmount,
          oracleData,
        ],
      });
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
      preApproveCheck: redeemNeedsApproval
        ? async (initialSnap) => {
            await fetchRedeemQuote(initialSnap);
          }
        : undefined,
      approval: redeemNeedsApproval
        ? {
            simulate: () =>
              sdk.simulateContract({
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
        sdk.simulateContract({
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
    if (usingPreviewData) {
      sdk.notify.info(t("messages.previewActionNote"));
      return;
    }
    await runSimulatedWrite({
      action: "claimPrincipal",
      initialSnapshot: active,
      successMessageKey: "messages.claimPrincipalSuccess",
      simulate: () =>
        sdk.simulateContract({
          contract: "vault",
          address: context.vaultAddress,
          abi: premiumVaultAbi,
          functionName: "claimPrincipal",
          args: [claimablePrincipalIds],
        }),
    });
  }

  async function handleClaimDividends() {
    setError(null);
    setActionError(null);
    if (claimableDividendIds.length === 0) return;
    if (usingPreviewData) {
      sdk.notify.info(t("messages.previewActionNote"));
      return;
    }
    await runSimulatedWrite({
      action: "claimDividends",
      initialSnapshot: active,
      successMessageKey: "messages.claimDividendsSuccess",
      simulate: () =>
        sdk.simulateContract({
          contract: "vault",
          address: context.vaultAddress,
          abi: premiumVaultAbi,
          functionName: "claimDividends",
          args: [claimableDividendIds],
        }),
    });
  }

  async function handleClaimReferral() {
    setError(null);
    setActionError(null);
    if (active.userReferralPending <= 0n || referralClaimBlocked) return;
    if (usingPreviewData) {
      sdk.notify.info(t("messages.previewActionNote"));
      return;
    }
    await runSimulatedWrite({
      action: "claimReferral",
      initialSnapshot: active,
      successMessageKey: "messages.claimReferralSuccess",
      simulate: () =>
        sdk.simulateContract({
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
      approval: injectNeedsApproval
        ? {
            simulate: () =>
              sdk.simulateContract({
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
          ? sdk.simulateContract({
              contract: "vault",
              address: context.vaultAddress,
              abi: premiumVaultAbi,
              functionName: "injectTriggerBnb",
              args: [],
              value: parsedInjectAmount,
            })
          : sdk.simulateContract({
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
    const isThisPending = pendingTx !== null && pendingTx.action === action && pendingTx.status === "confirming";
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

    if (isThisPending && pendingTx) {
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
              onClick={() => sdk.openExplorerTx(pendingTx.hash)}
              className="shrink-0 font-medium text-[#7dd3fc] underline-offset-2 hover:underline"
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
          ? t("inject.descBuyback")
          : injectTarget === "referral"
            ? t("inject.descReferral")
            : t("inject.descTrigger");

  const unitSuffix = t("labels.unitToken");
  const tokenDisplayUnit = unitSuffix || tokenSymbol;
  const injectUnit = injectTarget === "trigger" ? "BNB" : active.quoteSymbol;

  const poolItems = [
    {
      key: "floor",
      label: t("pools.floor"),
      ratioPct: active.config.floorFundBps / 100,
      ratioText: `${formatBpsPercent(active.config.floorFundBps)}%`,
      metricLabel: t("pools.floorSub"),
      valueText: formatCompactAmount(active.floorBudget, active.quoteDecimals, 2),
      fullValueText: formatAmount(active.floorBudget, active.quoteDecimals, 2),
      unit: active.quoteSymbol,
      enabled: true,
      accentText: "text-[#7dd3fc]",
      fillClass: iridescentBarFill,
    },
    {
      key: "dividend",
      label: t("pools.dividend"),
      ratioPct: active.config.dividendFundBps / 100,
      ratioText: `${formatBpsPercent(active.config.dividendFundBps)}%`,
      metricLabel: t("pools.dividendSub"),
      valueText: formatCompactAmount(active.dividendBudget, active.quoteDecimals, 2),
      fullValueText: formatAmount(active.dividendBudget, active.quoteDecimals, 2),
      unit: active.quoteSymbol,
      enabled: true,
      accentText: "text-[#c4b5fd]",
      fillClass: iridescentBarFill,
    },
    {
      key: "buyback",
      label: t("pools.buyback"),
      ratioPct: buybackEnabled ? active.config.buybackFundBps / 100 : 0,
      ratioText: buybackEnabled ? `${formatBpsPercent(active.config.buybackFundBps)}%` : t("badges.disabled"),
      metricLabel: buybackEnabled ? t("pools.buybackSub") : t("pools.buybackOffSub"),
      valueText: buybackEnabled ? formatCompactAmount(active.buybackBudget, active.quoteDecimals, 2) : "—",
      fullValueText: buybackEnabled ? formatAmount(active.buybackBudget, active.quoteDecimals, 2) : "—",
      unit: buybackEnabled ? active.quoteSymbol : "",
      enabled: buybackEnabled,
      accentText: buybackEnabled ? "text-[#a5b4fc]" : "text-[#8e90ab]",
      fillClass: iridescentBarFill,
    },
    {
      key: "referral",
      label: t("pools.referral"),
      ratioPct: referralEnabled ? active.config.referralFundBps / 100 : 0,
      ratioText: referralEnabled ? `${formatBpsPercent(active.config.referralFundBps)}%` : t("badges.disabled"),
      metricLabel: referralEnabled ? t("pools.referralSub") : t("pools.referralOffSub"),
      valueText: referralEnabled ? formatCompactAmount(active.referralPool, tokenDecimals, 0) : "—",
      fullValueText: referralEnabled ? formatAmount(active.referralPool, tokenDecimals, 0) : "—",
      unit: referralEnabled ? tokenDisplayUnit : "",
      enabled: referralEnabled,
      accentText: referralEnabled ? "text-[#e9d5ff]" : "text-[#8e90ab]",
      fillClass: iridescentBarFill,
    },
  ];

  const injectTabs = (
    [
      { key: "floor", label: t("inject.tabFloor"), visible: true },
      { key: "dividend", label: t("inject.tabDividend"), visible: true },
      { key: "buyback", label: t("inject.tabBuyback"), visible: buybackEnabled },
      { key: "referral", label: t("inject.tabReferral"), visible: referralEnabled },
      { key: "trigger", label: t("inject.tabTrigger"), visible: buybackEnabled && !isNativeQuote },
    ] as const
  ).filter((tab) => tab.visible);

  return (
    <article className="relative isolate w-full min-w-0 overflow-hidden rounded-2xl border border-white/[0.14] bg-[#050816] p-4 font-sans text-[#f1f5f9] shadow-[0_24px_64px_rgba(0,0,0,0.68)] sm:p-6 lg:px-8 lg:py-6">
      <div className="mx-auto w-full max-w-[1360px] space-y-4 lg:space-y-5">
        {/* 1. Compact Header + Inline Status Pill + Unified Crystal Telemetry Bar */}
        <header className="min-w-0">
          <div className="flex flex-wrap items-center justify-between gap-2.5">
            <div className="flex min-w-0 flex-wrap items-center gap-2 sm:gap-2.5">
              <span className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border border-[#c4b5fd]/40 bg-[linear-gradient(150deg,rgba(139,92,246,0.34)_0%,rgba(14,16,34,0.75)_100%)] text-[#e9d5ff] shadow-[0_0_18px_rgba(139,92,246,0.28)]">
                <Lock className="h-4 w-4" aria-hidden="true" />
              </span>
              <h2 className="min-w-0 text-base font-semibold leading-tight tracking-tight text-white [text-shadow:0_2px_12px_rgba(3,6,18,0.85)] sm:text-lg lg:text-xl [overflow-wrap:anywhere]">
                {tokenSymbol} {t("title")}
              </h2>
              <div
                className={
                  riskTone === "danger"
                    ? "[&>span]:rounded-md [&>span]:px-2 [&>span]:py-1 [&>span]:text-xs [&>span]:shadow-[0_0_16px_rgba(255,74,85,0.28)]"
                    : "[&>span]:rounded-md [&>span]:px-2 [&>span]:py-1 [&>span]:text-xs"
                }
              >
                <StatusBadge tone={riskTone}>{riskLabel}</StatusBadge>
              </div>
              <StatusBadge tone={effectiveDexEnabled ? "success" : "warning"}>{marketPhaseLabel}</StatusBadge>
              {active.paused ? <StatusBadge tone="danger">{t("badges.paused")}</StatusBadge> : null}
            </div>

            {writesBlockedReason && !sdk.wallet.isWrongNetwork ? (
              <div className="inline-flex max-w-full items-center gap-2 rounded-lg border border-amber-400/35 bg-amber-950/40 px-3 py-1.5 text-xs font-medium text-amber-200 backdrop-blur-[3px]">
                <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-amber-300 shadow-[0_0_8px_#fcd34d]" />
                <span className="truncate">{writesBlockedReason}</span>
              </div>
            ) : null}
          </div>

          {riskLevel === null ? (
            <Alert tone="danger" className="mt-2.5 max-w-fit items-center gap-2 px-2.5 py-1.5 text-xs leading-4 backdrop-blur-md">
              {t("notices.riskMissing")}
            </Alert>
          ) : null}

          {writesBlockedReason && sdk.wallet.isWrongNetwork ? (
            <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2">
              <div className="min-w-0 flex-1">
                <Alert tone="warning" className="text-xs leading-5 backdrop-blur-md">
                  {writesBlockedReason}
                </Alert>
              </div>
              <button
                type="button"
                disabled={sdk.wallet.isSwitchingChain}
                onClick={() =>
                  void sdk.wallet.switchChain().catch((nextError) => setError(decodeContractError(nextError)))
                }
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
                <div className="text-rose-100/85">{readError}</div>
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

          {!usingPreviewData && !readError && loadingReader && !snapshot ? (
            <Alert tone="info" className="mt-2.5 text-xs leading-5 backdrop-blur-md">
              {t("reader.loading")}
            </Alert>
          ) : null}

          {pendingTx ? (
            <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#818cf8]/40 bg-[#0d1224]/75 px-3.5 py-2.5 text-xs text-[#e2e8f0] backdrop-blur-md">
              <div className="min-w-0 flex-1 space-y-1">
                <div className="font-medium leading-5">
                  {pendingTx.status === "confirming"
                    ? t("tx.confirming")
                    : pendingTx.status === "unknown"
                      ? t("tx.unknownReceipt")
                      : t("tx.confirmedSyncing", undefined, {
                          detail: pendingTx.syncDetail || t("tx.syncDetailReader"),
                        })}
                </div>
                <div className="font-mono text-[11px] text-[#94a3b8]">
                  {pendingTx.hash.slice(0, 12)}...{pendingTx.hash.slice(-10)}
                </div>
              </div>
              <div className="flex shrink-0 flex-wrap items-center gap-2">
                {context.explorerBaseUrl ? (
                  <button
                    type="button"
                    onClick={() => sdk.openExplorerTx(pendingTx.hash)}
                    className={quietGlassBtn}
                  >
                    {t("tx.viewExplorer")}
                  </button>
                ) : null}
                {pendingTx.status === "unknown" ? (
                  <button
                    type="button"
                    disabled={busyAction !== null}
                    onClick={() => void handleRecheckPendingTx()}
                    className={quietGlassBtn}
                  >
                    <RefreshCw className={`h-3.5 w-3.5 ${busyAction === "recheck" ? "animate-spin" : ""}`} aria-hidden="true" />
                    {t("tx.recheckBtn")}
                  </button>
                ) : null}
                {pendingTx.status === "confirmed_syncing" ? (
                  <button
                    type="button"
                    disabled={loadingReader}
                    onClick={() => {
                      void sdk.refetch();
                      void loadData().then((snap) => {
                        if (snap && !(snap.isPremiumEnabled && marketPhase === "internal-market")) {
                          setScopePendingTx(scopeKeyRef.current, undefined);
                        }
                      });
                    }}
                    className={quietGlassBtn}
                  >
                    <RefreshCw className={`h-3.5 w-3.5 ${loadingReader ? "animate-spin" : ""}`} aria-hidden="true" />
                    {t("tx.syncRefreshBtn")}
                  </button>
                ) : null}
              </div>
            </div>
          ) : null}

          {error ? (
            <Alert tone="danger" className="mt-2.5 text-xs leading-5 backdrop-blur-md">
              {error}
            </Alert>
          ) : null}

          {/* Top KPI Telemetry Cards (Widescreen 4-column translucent crystal cards with smooth 360° orbiting border light) */}
          <section aria-label={t("title")} className="mt-3.5 lg:mt-4">
            <dl
              className={`grid gap-3 ${
                referralEnabled
                  ? "grid-cols-1 sm:grid-cols-2 lg:grid-cols-4"
                  : "grid-cols-1 sm:grid-cols-3"
              }`}
            >
              <div className="relative min-w-0 overflow-hidden rounded-xl border border-white/[0.15] bg-[#070b18]/50 px-4 py-3.5 shadow-[inset_0_1px_0_rgba(255,255,255,0.13),0_12px_32px_rgba(2,5,16,0.5)] backdrop-blur-[3px] lg:px-5">
                <TopLaserBeam color="#38bdf8" glowColor="rgba(56, 189, 248, 0.55)" delayMs={0} durationMs={22000} />
                <dt className="flex min-w-0 items-center gap-2 text-xs font-medium text-[#dce2f7]">
                  <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-[#67e8f9] shadow-[0_0_8px_#67e8f9]" />
                  <span className="truncate">{t("kpi.premiumPool")}</span>
                </dt>
                <dd
                  className="mt-2 flex min-w-0 flex-nowrap items-baseline gap-1.5 tabular-nums"
                  title={`${formatAmount(active.floorBudget, active.quoteDecimals, 4)} ${active.quoteSymbol}`}
                >
                  <span className="min-w-0 truncate whitespace-nowrap text-lg font-semibold leading-none tracking-tight text-white sm:text-xl xl:text-2xl">
                    {formatCompactAmount(active.floorBudget, active.quoteDecimals, 2)}
                  </span>
                  <span className="shrink-0 whitespace-nowrap text-xs font-semibold text-[#7dd3fc]">{active.quoteSymbol}</span>
                </dd>
              </div>

              <div className="relative min-w-0 overflow-hidden rounded-xl border border-white/[0.15] bg-[#070b18]/50 px-4 py-3.5 shadow-[inset_0_1px_0_rgba(255,255,255,0.13),0_12px_32px_rgba(2,5,16,0.5)] backdrop-blur-[3px] lg:px-5">
                <TopLaserBeam color="#a78bfa" glowColor="rgba(167, 139, 250, 0.55)" delayMs={-5500} durationMs={22000} />
                <dt className="flex min-w-0 items-center gap-2 text-xs font-medium text-[#dce2f7]">
                  <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-[#a78bfa] shadow-[0_0_8px_#a78bfa]" />
                  <span className="truncate">{t("kpi.globalLocked")}</span>
                </dt>
                <dd
                  className="mt-2 flex min-w-0 flex-nowrap items-baseline gap-1.5 tabular-nums"
                  title={`${formatAmount(active.globalWeight / BPS_DENOM, tokenDecimals, 0)} ${tokenDisplayUnit}`}
                >
                  <span className="min-w-0 truncate whitespace-nowrap text-lg font-semibold leading-none tracking-tight text-white sm:text-xl xl:text-2xl">
                    {formatCompactAmount(active.globalWeight / BPS_DENOM, tokenDecimals, 0)}
                  </span>
                  <span className="shrink-0 whitespace-nowrap text-xs font-semibold text-[#c4b5fd]">{tokenDisplayUnit}</span>
                </dd>
              </div>

              <div className="relative min-w-0 overflow-hidden rounded-xl border border-white/[0.15] bg-[#070b18]/50 px-4 py-3.5 shadow-[inset_0_1px_0_rgba(255,255,255,0.13),0_12px_32px_rgba(2,5,16,0.5)] backdrop-blur-[3px] lg:px-5">
                <TopLaserBeam color="#818cf8" glowColor="rgba(129, 140, 248, 0.55)" delayMs={-11000} durationMs={22000} />
                <dt className="flex min-w-0 items-center gap-2 text-xs font-medium text-[#dce2f7]">
                  <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-[#818cf8] shadow-[0_0_8px_#818cf8]" />
                  <span className="truncate">{t("kpi.totalDividend")}</span>
                </dt>
                <dd
                  className="mt-2 flex min-w-0 flex-nowrap items-baseline gap-1.5 tabular-nums"
                  title={`${formatAmount(active.totalDividendAllocated, active.quoteDecimals, 4)} ${active.quoteSymbol}`}
                >
                  <span className="min-w-0 truncate whitespace-nowrap text-lg font-semibold leading-none tracking-tight text-white sm:text-xl xl:text-2xl">
                    {formatCompactAmount(active.totalDividendAllocated, active.quoteDecimals, 2)}
                  </span>
                  <span className="shrink-0 whitespace-nowrap text-xs font-semibold text-[#a5b4fc]">{active.quoteSymbol}</span>
                </dd>
              </div>

              {referralEnabled ? (
                <div className="relative min-w-0 overflow-hidden rounded-xl border border-white/[0.15] bg-[#070b18]/50 px-4 py-3.5 shadow-[inset_0_1px_0_rgba(255,255,255,0.13),0_12px_32px_rgba(2,5,16,0.5)] backdrop-blur-[3px] lg:px-5">
                  <TopLaserBeam color="#e879f9" glowColor="rgba(232, 121, 249, 0.55)" delayMs={-16500} durationMs={22000} />
                  <dt className="flex min-w-0 items-center gap-2 text-xs font-medium text-[#dce2f7]">
                    <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-[#e879f9] shadow-[0_0_8px_#e879f9]" />
                    <span className="truncate">{t("kpi.totalReferralPaid")}</span>
                  </dt>
                  <dd
                    className="mt-2 flex min-w-0 flex-nowrap items-baseline gap-1.5 tabular-nums"
                    title={`${formatAmount(active.totalReferralPaid, tokenDecimals, 0)} ${tokenDisplayUnit}`}
                  >
                    <span className="min-w-0 truncate whitespace-nowrap text-lg font-semibold leading-none tracking-tight text-white sm:text-xl xl:text-2xl">
                      {formatCompactAmount(active.totalReferralPaid, tokenDecimals, 0)}
                    </span>
                    <span className="shrink-0 whitespace-nowrap text-xs font-semibold text-[#f0abfc]">{tokenDisplayUnit}</span>
                  </dd>
                </div>
              ) : null}
            </dl>
          </section>
        </header>

        {/* 2. Pool Allocation & Running Status (Compact 4-column bar with integrated Buyback Countdown) */}
        <section aria-label={t("pools.title")} className="min-w-0 space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2.5">
            <h3 className={sectionTitle}>{t("pools.title")}</h3>
            {buybackEnabled ? (
              <div className="flex flex-wrap items-center gap-3 rounded-lg border border-white/[0.14] bg-[#070b18]/52 px-3 py-1.5 text-xs backdrop-blur-[3px]">
                <span className="whitespace-nowrap text-[#b6bdd9]">
                  {t("pools.buybackInterval")}{" "}
                  <strong className="font-semibold tabular-nums text-white">
                    {t("labels.seconds", undefined, { sec: active.config.buyIntervalSeconds })}
                  </strong>
                </span>
                <span className="hidden h-3 w-px bg-white/[0.14] sm:inline-block" aria-hidden="true" />
                <span className="whitespace-nowrap text-[#b6bdd9]">
                  {t("pools.nextBuyback")}{" "}
                  <strong className="font-semibold tracking-wider tabular-nums text-[#7dd3fc]">
                    {formatCountdown(buybackCountdownSec)}
                  </strong>
                </span>
                <div className={`hidden h-1.5 w-24 sm:block ${barTrack}`} aria-hidden="true">
                  <div className={iridescentBarFill} style={{ width: `${Math.max(4, buybackProgressPct)}%` }} />
                </div>
              </div>
            ) : null}
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {poolItems.map((pool) => (
              <div key={pool.key} className={`${glassPanel} flex flex-col justify-between px-4 py-3`}>
                <div className="flex items-baseline justify-between gap-2">
                  <span className="min-w-0 truncate text-xs font-medium text-[#e4e7fa]">{pool.label}</span>
                  <span className={`shrink-0 text-xs font-semibold tabular-nums ${pool.accentText}`}>{pool.ratioText}</span>
                </div>
                <div className={`mt-2 h-1.5 ${barTrack}`} aria-hidden="true">
                  {pool.enabled && pool.ratioPct > 0 ? (
                    <div className={pool.fillClass} style={{ width: `${Math.min(100, pool.ratioPct)}%` }} />
                  ) : null}
                </div>
                <p
                  className="mt-2 flex min-w-0 flex-nowrap items-baseline justify-between gap-2 tabular-nums"
                  title={pool.unit ? `${pool.fullValueText} ${pool.unit}` : pool.fullValueText}
                >
                  <span className="min-w-0 truncate text-[11px] font-medium text-[#a9b1cf]">{pool.metricLabel}</span>
                  <span className="flex shrink-0 flex-nowrap items-baseline gap-1 whitespace-nowrap">
                    <span className="text-base font-semibold leading-tight tracking-tight text-white">
                      {pool.valueText}
                    </span>
                    {pool.unit ? <span className="shrink-0 text-[11px] font-medium text-[#cbd2eb]">{pool.unit}</span> : null}
                  </span>
                </p>
              </div>
            ))}
          </div>
        </section>

        {/* 3. Independent Dual Action Workbench: LEFT = Stake & Lock | RIGHT = Premium Pool Sell */}
        <section className="grid min-w-0 grid-cols-1 gap-4 lg:grid-cols-2 lg:gap-5">
          {/* LEFT: Stake & Lock (Luminous Violet-Indigo Crystal) */}
          <div className={`${stakeCard} flex flex-col justify-between p-4 sm:p-5`}>
            <TopLaserBeam color="#818cf8" glowColor="rgba(129, 140, 248, 0.55)" delayMs={0} durationMs={28000} />
            <div className="space-y-3">
              <div className="flex flex-nowrap items-center justify-between gap-2">
                <h3 className="flex min-w-0 items-center gap-2 text-[0.92rem] font-semibold tracking-tight text-white sm:text-[1rem]">
                  <span className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-lg border border-[#c4b5fd]/40 bg-[#8b5cf6]/24 text-[#e9d5ff]">
                    <Wallet className="h-3.5 w-3.5" aria-hidden="true" />
                  </span>
                  <span className="truncate">{t("stake.title", undefined, { days: active.config.lockDays })}</span>
                </h3>
                <span className="shrink-0 whitespace-nowrap rounded-lg border border-[#c4b5fd]/30 bg-[#8b5cf6]/18 px-2 py-0.5 text-[11px] font-medium tabular-nums text-[#ede9fe] sm:px-2.5 sm:text-xs">
                  {t("badges.slotsUsed", undefined, { used: active.activeTicketCount })}
                </span>
              </div>

              <div
                className={`${glassSubtle} flex flex-nowrap items-center justify-between gap-2 px-3.5 py-2 text-xs`}
                title={`${formatAmount(active.userTokenBalance, tokenDecimals, 2)} ${tokenDisplayUnit}`}
              >
                <span className="min-w-0 truncate whitespace-nowrap text-[#c4cbe6]">{t("stake.walletBalance")}</span>
                <span className="shrink-0 whitespace-nowrap text-sm font-semibold tabular-nums text-white">
                  {formatCompactAmount(active.userTokenBalance, tokenDecimals, 2)} {tokenDisplayUnit}
                </span>
              </div>

              <div className="space-y-2">
                <div className="flex min-h-11 items-center gap-2 rounded-xl border border-white/[0.18] bg-[#050814]/65 px-3.5 focus-within:border-[#a78bfa]/80">
                  <input
                    type="text"
                    inputMode="decimal"
                    autoComplete="off"
                    value={stakeInput}
                    onChange={(e) => setStakeInput(e.currentTarget.value)}
                    placeholder={t("stake.placeholder")}
                    className="min-h-10 min-w-0 flex-1 bg-transparent text-base font-semibold tabular-nums text-white outline-none placeholder:text-[#868fb0]"
                  />
                  <span className="shrink-0 border-l border-white/[0.16] pl-2.5 text-xs font-semibold text-[#c4b5fd]">
                    {tokenSymbol}
                  </span>
                </div>
                <div className="grid grid-cols-4 gap-1.5">
                  {PRESET_PERCENTS.map((pct) => (
                    <button key={pct} type="button" onClick={() => setStakeByPercent(pct)} className={presetChipBtn}>
                      {pct === 100 ? t("actions.percent100") : `${pct}%`}
                    </button>
                  ))}
                </div>
                {active.config.minStakePrincipal > 0n ? (
                  <p className="text-[11px] text-[#aeb6d4]">
                    {t("stake.minStakeHint", undefined, {
                      min: formatAmount(active.config.minStakePrincipal, tokenDecimals, 0),
                      symbol: tokenDisplayUnit,
                    })}
                  </p>
                ) : null}
              </div>

              {referralEnabled && !userIsRootInviter ? (
                <div className={`${glassSubtle} space-y-1.5 px-3.5 py-2 text-xs`}>
                  {active.userBindingFinalized ? (
                    <div className="flex flex-wrap items-center justify-between gap-2 text-[#e0e4fa]">
                      <span>{t("stake.inviterBoundHint")}</span>
                      {active.userInviter.toLowerCase() !== ZERO_ADDRESS.toLowerCase() ? (
                        <AddressLink address={active.userInviter} explorerBaseUrl={context.explorerBaseUrl} />
                      ) : (
                        <span className="text-white/50">—</span>
                      )}
                    </div>
                  ) : (
                    <>
                      <label className="block text-[11px] text-[#c4cbe6]">{t("stake.inviterLabel")}</label>
                      <input
                        type="text"
                        autoComplete="off"
                        value={inviterInput}
                        onChange={(e) => setInviterInput(e.currentTarget.value)}
                        placeholder={t("stake.inviterPlaceholder")}
                        className="min-h-9 w-full rounded-lg border border-white/[0.16] bg-[#040712]/70 px-3 font-mono text-xs text-white outline-none placeholder:text-[#828bad] focus:border-[#a78bfa]/70"
                      />
                      {inviterCheck.checking ? (
                        <p className="text-[11px] text-[#94a3b8]">{t("stake.inviterChecking")}</p>
                      ) : inviterCheck.checkError ? (
                        <p className="text-[11px] text-amber-300">{t("stake.inviterCheckFailed")}</p>
                      ) : inviterCheck.valid === true ? (
                        <p className="text-[11px] text-emerald-300">{t("stake.inviterValid")}</p>
                      ) : inviterCheck.valid === false ? (
                        <p className="text-[11px] text-rose-300">
                          {inviterCheck.reason === "self"
                            ? t("stake.inviterInvalidSelf")
                            : inviterCheck.reason === "userIsRoot"
                              ? t("stake.inviterInvalidRoot")
                              : t("stake.inviterInvalidUnqualified")}
                        </p>
                      ) : null}
                    </>
                  )}
                </div>
              ) : null}

              {/* Unified Compact Stake Telemetry Strip */}
              <div className={`${glassSubtle} overflow-hidden text-xs`}>
                <div className="grid grid-cols-1 divide-y divide-white/[0.08] sm:grid-cols-3 sm:divide-x sm:divide-y-0">
                  <div
                    className="min-w-0 px-3 py-2.5"
                    title={t("stake.dailyReleaseVal", undefined, {
                      amount: formatAmount(dailyReleaseEstimate, tokenDecimals, 0),
                      symbol: tokenDisplayUnit,
                    })}
                  >
                    <div className="truncate text-[11px] text-[#aeb6d4]">{t("stake.dailyRelease")}</div>
                    <div className="mt-1 truncate whitespace-nowrap text-xs font-semibold tabular-nums text-white sm:text-[13px]">
                      {t("stake.dailyReleaseVal", undefined, {
                        amount: formatCompactAmount(dailyReleaseEstimate, tokenDecimals, 0),
                        symbol: tokenDisplayUnit,
                      })}
                    </div>
                  </div>
                  <div className="min-w-0 px-3 py-2.5">
                    <div className="truncate text-[11px] text-[#aeb6d4]">{t("stake.firstRelease")}</div>
                    <div className="mt-1 truncate whitespace-nowrap text-xs font-semibold tabular-nums text-white sm:text-[13px]">
                      {t("stake.firstReleaseVal")}
                    </div>
                  </div>
                  <div className="min-w-0 px-3 py-2.5">
                    <div className="truncate text-[11px] text-[#aeb6d4]">{t("stake.weightLabel")}</div>
                    <div className="mt-1 truncate whitespace-nowrap text-xs font-semibold text-[#ddd6fe] sm:text-[13px]">
                      {t("stake.weightVal")}
                    </div>
                  </div>
                </div>
                {active.lockerCreationFee > 0n ? (
                  <div className="flex items-center justify-between gap-3 border-t border-white/[0.08] px-3 py-2 text-[11px] text-[#c4cbe6]">
                    <span className="shrink-0 whitespace-nowrap">{t("stake.lockerFeeLabel")}</span>
                    <strong className="whitespace-nowrap font-semibold tabular-nums text-white">
                      {formatAmount(active.lockerCreationFee, 18, 4)} BNB
                    </strong>
                  </div>
                ) : null}
              </div>
            </div>

            <div className="mt-3.5">
              {stakeBlockError ? (
                <p className="mb-2.5 text-xs text-amber-300">{stakeBlockError}</p>
              ) : null}

              <button
                type="button"
                disabled={stakeDisabled}
                onClick={() => void handleStake()}
                className={`${violetActionBtn} w-full`}
              >
                {busyAction === "stake" ? (
                  <>
                    <RefreshCw className="h-4 w-4 shrink-0 animate-spin" aria-hidden="true" />
                    {getBusyButtonLabel("stake")}
                  </>
                ) : (
                  <>
                    {stakeNeedsApproval ? t("stake.approve") : t("stake.submit")}
                    <ArrowUpRight className="h-4 w-4 shrink-0" aria-hidden="true" />
                  </>
                )}
              </button>
              {renderActionFeedback("stake")}
            </div>
          </div>

          {/* RIGHT: Premium Pool Sell & Burn (Crystalline Ice-Cyan & Pearl Chrome) */}
          <div className={`${redeemCard} flex flex-col justify-between p-4 sm:p-5`}>
            <TopLaserBeam color="#38bdf8" glowColor="rgba(56, 189, 248, 0.55)" delayMs={-11000} durationMs={28000} />
            <div className="space-y-3">
              <div className="flex flex-nowrap items-center justify-between gap-2">
                <h3 className="flex min-w-0 items-center gap-2 text-[0.92rem] font-semibold tracking-tight text-white sm:text-[1rem]">
                  <span className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-lg border border-[#7dd3fc]/40 bg-[#38bdf8]/18 text-[#bae6fd]">
                    <Flame className="h-3.5 w-3.5" aria-hidden="true" />
                  </span>
                  <span className="truncate">{t("redeem.title", undefined, { pct: premiumPct })}</span>
                </h3>
                <span className="shrink-0 whitespace-nowrap rounded-lg border border-[#7dd3fc]/30 bg-[#38bdf8]/16 px-2 py-0.5 text-[11px] font-medium tabular-nums text-[#cffafe] sm:px-2.5 sm:text-xs">
                  {cooldownRemainingSec > 0
                    ? t("badges.cooldownWaiting", undefined, { time: formatCountdown(cooldownRemainingSec) })
                    : t("badges.cooldownReady")}
                </span>
              </div>

              <div
                className={`${glassSubtle} flex flex-nowrap items-center justify-between gap-2 px-3.5 py-2 text-xs`}
                title={`${formatAmount(active.userQuotaAvailable, tokenDecimals, 2)} ${tokenDisplayUnit}`}
              >
                <span className="min-w-0 truncate whitespace-nowrap text-[#c4cbe6]">{t("redeem.availableQuota")}</span>
                <span className="shrink-0 whitespace-nowrap text-sm font-semibold tabular-nums text-white">
                  {formatCompactAmount(active.userQuotaAvailable, tokenDecimals, 2)} {tokenDisplayUnit}
                </span>
              </div>

              <div className="space-y-2">
                <div className="flex min-h-11 items-center gap-2 rounded-xl border border-white/[0.18] bg-[#050814]/65 px-3.5 focus-within:border-[#67e8f9]/80">
                  <input
                    type="text"
                    inputMode="decimal"
                    autoComplete="off"
                    value={redeemInput}
                    onChange={(e) => setRedeemInput(e.currentTarget.value)}
                    placeholder={t("redeem.placeholder")}
                    className="min-h-10 min-w-0 flex-1 bg-transparent text-base font-semibold tabular-nums text-white outline-none placeholder:text-[#868fb0]"
                  />
                  <span className="shrink-0 border-l border-white/[0.16] pl-2.5 text-xs font-semibold text-[#7dd3fc]">
                    {tokenSymbol}
                  </span>
                </div>
                <div className="grid grid-cols-4 gap-1.5">
                  {PRESET_PERCENTS.map((pct) => (
                    <button key={pct} type="button" onClick={() => setRedeemByPercent(pct)} className={presetChipBtn}>
                      {pct === 100 ? t("actions.percent100") : `${pct}%`}
                    </button>
                  ))}
                </div>
              </div>

              <label className={`${glassSubtle} flex cursor-pointer items-center justify-between gap-2 px-3.5 py-2.5 text-xs text-[#e5e9fa]`}>
                <span className="flex min-w-0 items-center gap-2">
                  <input
                    type="checkbox"
                    checked={useUnclaimedFirst}
                    onChange={(e) => setUseUnclaimedFirst(e.target.checked)}
                    className="h-3.5 w-3.5 shrink-0 accent-[#7dd3fc]"
                  />
                  <span
                    className="truncate"
                    title={t("redeem.oneClickLabel", undefined, {
                      amount: formatAmount(totalUnclaimedPrincipal, tokenDecimals, 0),
                      symbol: tokenDisplayUnit,
                    })}
                  >
                    {t("redeem.oneClickLabel", undefined, {
                      amount: formatCompactAmount(totalUnclaimedPrincipal, tokenDecimals, 0),
                      symbol: tokenDisplayUnit,
                    })}
                  </span>
                </span>
                <span className="shrink-0 whitespace-nowrap font-medium text-[#7dd3fc]">{t("redeem.oneClickBadge")}</span>
              </label>

              {/* Clean Estimate Box: only approximate payout */}
              <div
                className="min-w-0 rounded-xl border border-[#38bdf8]/[0.24] bg-[linear-gradient(135deg,rgba(14,165,233,0.12)_0%,rgba(6,11,26,0.52)_100%)] px-4 py-3.5"
                title={`≈ ${formatAmount(estimatedRedeemQuote, active.quoteDecimals, 4)} ${active.quoteSymbol}`}
              >
                <div className="flex flex-nowrap items-center justify-between gap-2">
                  <span className="shrink-0 whitespace-nowrap text-xs font-medium text-[#c4d4ec]">{t("redeem.estimateLabel")}</span>
                  <span className="min-w-0 truncate whitespace-nowrap text-right text-lg font-semibold tabular-nums text-[#e0f2fe] sm:text-xl">
                    ≈ {formatCompactAmount(estimatedRedeemQuote, active.quoteDecimals, 4)} {active.quoteSymbol}
                  </span>
                </div>
              </div>
            </div>

            <div className="mt-3.5">
              {!usingPreviewData && hasRealSnapshot && active.isPremiumEnabled && !dexAvailable ? (
                <p className="mb-2.5 text-xs text-amber-300">{t("redeem.fsiLagNotice")}</p>
              ) : redeemBlockError ? (
                <p className="mb-2.5 text-xs text-amber-300">{redeemBlockError}</p>
              ) : null}

              <button
                type="button"
                disabled={redeemDisabled}
                onClick={() => void handleRedeem()}
                className={`${pearlActionBtn} w-full`}
              >
                {busyAction === "redeem" ? (
                  <>
                    <RefreshCw className="h-4 w-4 shrink-0 animate-spin" aria-hidden="true" />
                    {getBusyButtonLabel("redeem")}
                  </>
                ) : (
                  <>
                    {!effectiveDexEnabled
                      ? t("redeem.disabledCurve")
                      : redeemNeedsApproval
                        ? t("redeem.approve")
                        : t("redeem.submit")}
                    <ArrowUpRight className="h-4 w-4 shrink-0" aria-hidden="true" />
                  </>
                )}
              </button>
              {renderActionFeedback("redeem")}
            </div>
          </div>
        </section>

        {/* 4. Bottom Dual Panels: LEFT = My Lock-up Tickets | RIGHT = Dividends & Referral (items-start prevents hollow void) */}
        <section className="grid min-w-0 grid-cols-1 gap-4 lg:grid-cols-[1.08fr_0.92fr] lg:items-start lg:gap-5">
          {/* LEFT: My Lock-up Tickets */}
          <div className={`${glassPanel} space-y-3.5 p-4 sm:p-5`}>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex min-w-0 items-center gap-2">
                <h3 className={`${sectionTitle} whitespace-nowrap`}>{t("tickets.title")}</h3>
                <span className="shrink-0 whitespace-nowrap rounded-lg border border-white/[0.15] bg-white/[0.07] px-2 py-0.5 text-xs tabular-nums text-[#e5e7fa]">
                  {t("badges.unsettledCount", undefined, { used: active.activeTicketCount })}
                </span>
              </div>
              <button
                type="button"
                disabled={baseWriteDisabled || claimablePrincipalIds.length === 0}
                onClick={() => void handleClaimPrincipal()}
                title={t("tickets.claimAll", undefined, {
                  amount: formatAmount(totalUnclaimedPrincipal, tokenDecimals, 0),
                  symbol: tokenDisplayUnit,
                })}
                className={`${quietGlassBtn} max-w-full whitespace-nowrap`}
              >
                {busyAction === "claimPrincipal" ? (
                  <>
                    <RefreshCw className="h-3.5 w-3.5 shrink-0 animate-spin" aria-hidden="true" />
                    {getBusyButtonLabel("claimPrincipal")}
                  </>
                ) : (
                  <span className="truncate">
                    {t("tickets.claimAll", undefined, {
                      amount: formatCompactAmount(totalUnclaimedPrincipal, tokenDecimals, 0),
                      symbol: tokenDisplayUnit,
                    })}
                  </span>
                )}
              </button>
            </div>
            {renderActionFeedback("claimPrincipal")}

            {active.pagedTickets.length === 0 ? (
              <div className={`${glassSubtle} flex flex-col items-center justify-center gap-2 px-4 py-8 text-center`}>
                <span className="inline-flex h-9 w-9 items-center justify-center rounded-xl border border-white/[0.12] bg-white/[0.05] text-[#a5b4fc]">
                  <Lock className="h-4 w-4" aria-hidden="true" />
                </span>
                <p className="max-w-sm text-xs leading-relaxed text-[#b4bcd8]">{t("states.noTickets")}</p>
              </div>
            ) : (
              <div className="space-y-2.5">
                {active.pagedTickets.map((ticket) => {
                  const progressPct = Math.min(
                    100,
                    Math.round((ticket.currentDay / Math.max(1, active.config.lockDays)) * 100),
                  );
                  const dailyPct = (100 / Math.max(1, active.config.lockDays)).toFixed(
                    100 % Math.max(1, active.config.lockDays) === 0 ? 0 : 2,
                  );
                  return (
                    <div key={ticket.id.toString()} className={`${glassSubtle} px-3.5 py-3`}>
                      <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1">
                        <div className="flex min-w-0 items-center gap-2">
                          <span className="shrink-0 whitespace-nowrap rounded-md border border-[#c4b5fd]/30 bg-[#8b5cf6]/15 px-1.5 py-0.5 font-mono text-xs font-semibold tabular-nums text-[#ddd6fe]">
                            #{ticket.id.toString()}
                          </span>
                          <span
                            className="truncate whitespace-nowrap text-sm font-semibold tabular-nums text-white"
                            title={`${formatAmount(ticket.principal, tokenDecimals, 0)} ${tokenDisplayUnit}`}
                          >
                            {formatCompactAmount(ticket.principal, tokenDecimals, 0)} {tokenDisplayUnit}
                          </span>
                          <span
                            className={`shrink-0 whitespace-nowrap rounded px-1.5 py-0.5 text-[10px] font-medium ${
                              ticket.settled
                                ? "bg-white/[0.08] text-[#94a3b8]"
                                : "bg-emerald-500/15 text-emerald-300"
                            }`}
                          >
                            {ticket.settled ? t("tickets.statusSettled") : t("tickets.statusActive")}
                          </span>
                        </div>
                        <span className="shrink-0 whitespace-nowrap text-xs font-medium tabular-nums text-[#7dd3fc]">
                          {t("tickets.dayProgress", undefined, {
                            day: ticket.currentDay,
                            total: active.config.lockDays,
                            pct: dailyPct,
                          })}
                        </span>
                      </div>
                      <div className={`mt-2 h-1.5 ${barTrack}`}>
                        <div className={iridescentBarFill} style={{ width: `${Math.max(2, progressPct)}%` }} />
                      </div>
                      <div className="mt-2 flex flex-nowrap items-center justify-between gap-2 text-xs tabular-nums text-[#a5a7c8]">
                        <span
                          className="min-w-0 truncate whitespace-nowrap"
                          title={`${formatAmount(ticket.unclaimedPrincipal, tokenDecimals, 0)} ${tokenDisplayUnit}`}
                        >
                          {t("tickets.claimable")}:{" "}
                          <strong className="text-white">
                            {formatCompactAmount(ticket.unclaimedPrincipal, tokenDecimals, 0)} {tokenDisplayUnit}
                          </strong>
                        </span>
                        <span
                          className="shrink-0 whitespace-nowrap"
                          title={`${formatAmount(ticket.weight / BPS_DENOM, tokenDecimals, 0)} ${tokenDisplayUnit}`}
                        >
                          {t("tickets.unreleasedWeight")}:{" "}
                          <strong className="text-white">
                            {formatCompactAmount(ticket.weight / BPS_DENOM, tokenDecimals, 0)} {tokenDisplayUnit}
                          </strong>
                        </span>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}

            {active.ticketPageMeta.total > 0 ? (() => {
              const displayedPage = Math.floor(active.ticketPageMeta.offset / TICKETS_PAGE_SIZE);
              const totalPages = Math.max(1, Math.ceil(active.ticketPageMeta.total / TICKETS_PAGE_SIZE));
              return (
              <div className="flex flex-wrap items-center justify-between gap-2 border-t border-white/[0.08] pt-3 text-xs text-[#a5a7c8]">
                <span className="tabular-nums">
                  {t("tickets.pageMeta", undefined, {
                    total: active.ticketPageMeta.total,
                    page: displayedPage + 1,
                    pages: totalPages,
                  })}
                </span>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    disabled={loadingPage || displayedPage <= 0}
                    onClick={() => void handleTicketPageChange(0)}
                    className={presetChipBtn}
                  >
                    {t("tickets.firstPage")}
                  </button>
                  <button
                    type="button"
                    disabled={loadingPage || displayedPage <= 0}
                    onClick={() => void handleTicketPageChange(displayedPage - 1)}
                    className={presetChipBtn}
                  >
                    {t("tickets.prevPage")}
                  </button>
                  <button
                    type="button"
                    disabled={loadingPage || !active.ticketPageMeta.hasMore}
                    onClick={() => void handleTicketPageChange(displayedPage + 1)}
                    className={presetChipBtn}
                  >
                    {t("tickets.nextPage")}
                  </button>
                  <button
                    type="button"
                    disabled={loadingPage || !active.ticketPageMeta.hasMore}
                    onClick={() => void handleTicketPageChange(totalPages - 1)}
                    className={presetChipBtn}
                  >
                    {t("tickets.lastPage")}
                  </button>
                </div>
              </div>
              );
            })() : null}
          </div>

          {/* RIGHT: My Dividends + Optional Referral Rewards */}
          <div className="flex min-w-0 flex-col gap-4">
            <div className={`${glassPanel} p-4 lg:p-5`}>
              <div>
                <h3 className={sectionTitle}>{t("dividends.title")}</h3>
                <div className={`${glassSubtle} mt-3 p-3.5`}>
                  <div className="flex flex-nowrap items-center justify-between gap-3">
                    <div className="min-w-0 flex-1">
                      <h4 className="truncate text-xs font-medium text-[#c0c2e0]">{t("dividends.claimable")}</h4>
                      <p
                        className="mt-1.5 flex min-w-0 flex-nowrap items-baseline gap-1.5 tabular-nums"
                        title={`${formatAmount(totalClaimableDividends, active.quoteDecimals, 4)} ${active.quoteSymbol}`}
                      >
                        <span className="min-w-0 truncate whitespace-nowrap text-xl font-semibold leading-none tracking-tight text-white sm:text-2xl">
                          {formatCompactAmount(totalClaimableDividends, active.quoteDecimals, 4)}
                        </span>
                        <span className="shrink-0 whitespace-nowrap text-xs font-semibold text-[#7dd3fc]">{active.quoteSymbol}</span>
                      </p>
                    </div>
                    <button
                      type="button"
                      disabled={baseWriteDisabled || claimableDividendIds.length === 0}
                      onClick={() => void handleClaimDividends()}
                      className={`${compactPearlBtn} whitespace-nowrap`}
                    >
                      {busyAction === "claimDividends" ? (
                        <>
                          <RefreshCw className="h-3.5 w-3.5 shrink-0 animate-spin" aria-hidden="true" />
                          {getBusyButtonLabel("claimDividends")}
                        </>
                      ) : (
                        <>
                          {t("dividends.claimBtn")}
                          <ArrowUpRight className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                        </>
                      )}
                    </button>
                  </div>
                  {renderActionFeedback("claimDividends")}
                </div>
              </div>

              <dl className="mt-4 grid grid-cols-3 gap-2.5 border-t border-white/[0.10] pt-3.5 sm:gap-3">
                <div className="min-w-0">
                  <dt className="truncate text-xs font-medium text-[#a5a7c8]">{t("dividends.myWeight")}</dt>
                  <dd
                    className="mt-1.5 flex min-w-0 flex-nowrap items-baseline gap-1 tabular-nums"
                    title={`${formatAmount(totalMyWeight / BPS_DENOM, tokenDecimals, 0)} ${tokenDisplayUnit}`}
                  >
                    <span className="min-w-0 truncate whitespace-nowrap text-sm font-semibold text-white sm:text-base">
                      {formatCompactAmount(totalMyWeight / BPS_DENOM, tokenDecimals, 0)}
                    </span>
                    <span className="shrink-0 whitespace-nowrap text-[11px] font-medium text-[#c0c2e0]">{tokenDisplayUnit}</span>
                  </dd>
                </div>
                <div className="min-w-0">
                  <dt className="truncate text-xs font-medium text-[#a5a7c8]">{t("dividends.sharePct")}</dt>
                  <dd className="mt-1.5 truncate whitespace-nowrap text-sm font-semibold tabular-nums text-[#7dd3fc] sm:text-base">{mySharePct}%</dd>
                </div>
                <div className="min-w-0">
                  <dt className="truncate text-xs font-medium text-[#a5a7c8]">{t("dividends.claimedTotal")}</dt>
                  <dd
                    className="mt-1.5 flex min-w-0 flex-nowrap items-baseline gap-1 tabular-nums"
                    title={`${formatAmount(active.userDividendClaimed, active.quoteDecimals, 4)} ${active.quoteSymbol}`}
                  >
                    <span className="min-w-0 truncate whitespace-nowrap text-sm font-semibold text-white sm:text-base">
                      {formatCompactAmount(active.userDividendClaimed, active.quoteDecimals, 2)}
                    </span>
                    <span className="shrink-0 whitespace-nowrap text-[11px] font-medium text-[#c0c2e0]">{active.quoteSymbol}</span>
                  </dd>
                </div>
              </dl>
            </div>

            {referralEnabled ? (
              <div className={`${glassPanel} space-y-3 p-4 lg:p-5`}>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className={sectionTitle}>
                    {t("referral.title", undefined, {
                      g1: formatBpsPercent(active.config.referralGen1Bps),
                      g2: formatBpsPercent(active.config.referralGen2Bps),
                    })}
                  </h3>
                  <StatusBadge tone={active.userIsQualifiedInviter ? "success" : "neutral"}>
                    {active.userIsQualifiedInviter ? t("badges.qualifiedInviter") : t("badges.unqualifiedInviter")}
                  </StatusBadge>
                </div>

                <div className={`${glassSubtle} flex flex-nowrap items-center justify-between gap-3 px-3.5 py-3`}>
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-xs text-[#c0c2e0]">{t("referral.pending")}</div>
                    <div
                      className="mt-1 flex min-w-0 flex-nowrap items-baseline gap-1 text-lg font-semibold tabular-nums text-white"
                      title={`${formatAmount(active.userReferralPending, tokenDecimals, 0)} ${tokenDisplayUnit}`}
                    >
                      <span className="min-w-0 truncate whitespace-nowrap">
                        {formatCompactAmount(active.userReferralPending, tokenDecimals, 0)}
                      </span>
                      <span className="shrink-0 whitespace-nowrap text-xs font-medium text-[#c0c2e0]">{tokenDisplayUnit}</span>
                    </div>
                  </div>
                  <button
                    type="button"
                    disabled={baseWriteDisabled || active.userReferralPending <= 0n || referralClaimBlocked}
                    onClick={() => void handleClaimReferral()}
                    className={`${compactPearlBtn} whitespace-nowrap`}
                  >
                    {busyAction === "claimReferral" ? (
                      <>
                        <RefreshCw className="h-3.5 w-3.5 shrink-0 animate-spin" aria-hidden="true" />
                        {getBusyButtonLabel("claimReferral")}
                      </>
                    ) : (
                      <>
                        {t("referral.claimBtn")}
                        <ArrowUpRight className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                      </>
                    )}
                  </button>
                </div>
                {renderActionFeedback("claimReferral")}

                {referralClaimBlocked ? (
                  <p className="text-xs text-amber-300">{t("referral.poolEmptyHint")}</p>
                ) : active.userReferralIsPartial ? (
                  <p className="text-xs text-[#7dd3fc]">
                    {t("referral.partialHint", undefined, {
                      amount: formatCompactAmount(active.userReferralClaimableNow, tokenDecimals, 0),
                      symbol: tokenDisplayUnit,
                    })}
                  </p>
                ) : null}

                <dl className="grid grid-cols-2 gap-2.5 border-t border-white/[0.10] pt-3.5 sm:grid-cols-4 sm:gap-3">
                  <div className="min-w-0">
                    <dt className="truncate text-xs font-medium text-[#a5a7c8]">{t("referral.directCount")}</dt>
                    <dd className="mt-1.5 truncate whitespace-nowrap text-sm font-semibold tabular-nums text-white sm:text-base">
                      {active.userDirectChildCount}
                    </dd>
                  </div>
                  <div className="min-w-0">
                    <dt className="truncate text-xs font-medium text-[#a5a7c8]">{t("referral.indirectCount")}</dt>
                    <dd className="mt-1.5 truncate whitespace-nowrap text-sm font-semibold tabular-nums text-white sm:text-base">
                      {active.userIndirectChildCount}
                    </dd>
                  </div>
                  <div className="min-w-0">
                    <dt className="truncate text-xs font-medium text-[#a5a7c8]">{t("referral.claimedTotal")}</dt>
                    <dd
                      className="mt-1.5 flex min-w-0 flex-nowrap items-baseline gap-1 tabular-nums"
                      title={`${formatAmount(active.userReferralPaid, tokenDecimals, 0)} ${tokenDisplayUnit}`}
                    >
                      <span className="min-w-0 truncate whitespace-nowrap text-sm font-semibold text-[#f0abfc] sm:text-base">
                        {formatCompactAmount(active.userReferralPaid, tokenDecimals, 0)}
                      </span>
                      <span className="shrink-0 whitespace-nowrap text-[11px] font-medium text-[#c0c2e0]">{tokenDisplayUnit}</span>
                    </dd>
                  </div>
                  <div className="min-w-0">
                    <dt className="truncate text-xs font-medium text-[#a5a7c8]">{t("referral.poolTokens")}</dt>
                    <dd
                      className="mt-1.5 flex min-w-0 flex-nowrap items-baseline gap-1 tabular-nums"
                      title={`${formatAmount(active.referralPool, tokenDecimals, 0)} ${tokenDisplayUnit}`}
                    >
                      <span className="min-w-0 truncate whitespace-nowrap text-sm font-semibold text-white sm:text-base">
                        {formatCompactAmount(active.referralPool, tokenDecimals, 0)}
                      </span>
                      <span className="shrink-0 whitespace-nowrap text-[11px] font-medium text-[#c0c2e0]">{tokenDisplayUnit}</span>
                    </dd>
                  </div>
                </dl>
              </div>
            ) : null}
          </div>
        </section>

        {/* 5. Collapsible Voluntary Contributions */}
        <section aria-label={t("inject.title")} className="min-w-0">
          <div className={`overflow-hidden ${glassPanel}`}>
            <h3>
              <button
                id={`${injectId}-toggle`}
                type="button"
                aria-expanded={injectOpen}
                aria-controls={`${injectId}-panel`}
                className="flex min-h-[3.25rem] w-full items-center justify-between gap-3 px-4 py-3 text-left transition-colors hover:bg-white/[0.04] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-[#a78bfa] sm:px-5"
                onClick={() => setInjectOpen((open) => !open)}
              >
                <span className={sectionTitle}>{t("inject.title")}</span>
                <ChevronDown
                  className={`h-4 w-4 shrink-0 text-[#c7c9e6] motion-safe:transition-transform ${injectOpen ? "rotate-180" : ""}`}
                  aria-hidden="true"
                />
              </button>
            </h3>

            {injectOpen ? (
              <div id={`${injectId}-panel`} aria-labelledby={`${injectId}-toggle`} className="border-t border-white/[0.12]">
                <div
                  role="tablist"
                  aria-label={t("inject.title")}
                  className={`grid grid-cols-1 divide-y divide-white/[0.10] bg-[#090a18]/70 sm:divide-x sm:divide-y-0 ${
                    injectTabs.length >= 5
                      ? "sm:grid-cols-3 lg:grid-cols-5"
                      : injectTabs.length === 4
                        ? "sm:grid-cols-2 lg:grid-cols-4"
                        : injectTabs.length === 2
                          ? "sm:grid-cols-2"
                          : "sm:grid-cols-3"
                  }`}
                >
                  {injectTabs.map((tab) => (
                    <button
                      key={tab.key}
                      role="tab"
                      type="button"
                      aria-selected={injectTarget === tab.key}
                      onClick={() => setInjectTarget(tab.key)}
                      className="flex min-h-11 min-w-0 items-center justify-center px-3 py-2.5 text-center text-sm font-medium leading-tight text-[#c7c9e6] transition-colors hover:bg-white/[0.06] hover:text-white aria-selected:bg-[#8b5cf6]/[0.18] aria-selected:font-semibold aria-selected:text-white aria-selected:shadow-[inset_0_-2px_#a78bfa] sm:px-4"
                    >
                      {tab.label}
                    </button>
                  ))}
                </div>

                <form
                  className="space-y-3.5 border-t border-white/[0.12] bg-[#070815]/75 p-4 sm:p-5"
                  onSubmit={(e) => {
                    e.preventDefault();
                    void handleInject();
                  }}
                >
                  <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
                    <p className="min-w-0 text-sm leading-relaxed text-[#e2e3f8]">{injectDescription}</p>
                    <p
                      className="shrink-0 whitespace-nowrap text-right text-sm tabular-nums text-[#c0c2e0]"
                      title={`${formatAmount(
                        injectWalletBalance,
                        injectTarget === "trigger" ? 18 : active.quoteDecimals,
                        4,
                      )} ${injectUnit}`}
                    >
                      {t("inject.walletBal")}{" "}
                      <span className="font-semibold text-white">
                        {formatCompactAmount(
                          injectWalletBalance,
                          injectTarget === "trigger" ? 18 : active.quoteDecimals,
                          4,
                        )}{" "}
                        {injectUnit}
                      </span>
                    </p>
                  </div>

                  {injectBlockError ? (
                    <p className="text-xs text-amber-300">{injectBlockError}</p>
                  ) : null}

                  <div className="grid grid-cols-1 gap-3 md:grid-cols-[minmax(0,1fr)_auto] md:items-stretch">
                    <div className="flex min-h-12 items-center gap-2 rounded-xl border border-white/[0.18] bg-[#050610]/80 px-3.5 focus-within:border-[#a78bfa]/70">
                      <input
                        type="text"
                        inputMode="decimal"
                        autoComplete="off"
                        value={injectInput}
                        onChange={(e) => setInjectInput(e.currentTarget.value)}
                        placeholder="0"
                        className="min-h-12 min-w-0 flex-1 bg-transparent text-base tabular-nums text-white outline-none placeholder:text-[#7e81a3] sm:text-lg"
                      />
                      <div className="hidden shrink-0 items-center gap-1.5 sm:flex">
                        {PRESET_PERCENTS.map((pct) => (
                          <button key={pct} type="button" onClick={() => setInjectByPercent(pct)} className={presetChipBtn}>
                            {pct === 100 ? t("actions.percent100") : `${pct}%`}
                          </button>
                        ))}
                      </div>
                      <span className="shrink-0 border-l border-white/[0.14] pl-2.5 text-right text-sm font-semibold text-[#c4b5fd]">
                        {injectUnit}
                      </span>
                    </div>

                    <button
                      type="submit"
                      disabled={injectDisabled}
                      className={`${compactPearlBtn} min-h-12 w-full px-6 md:w-auto md:min-w-[11rem]`}
                    >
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
                  {renderActionFeedback("inject")}
                </form>
              </div>
            ) : null}
          </div>
        </section>

        {/* Compact Contract Footer */}
        <div className="flex flex-wrap items-center gap-4 border-t border-white/[0.10] pt-3 text-xs text-[#a5a7c8]">
          <span>
            {t("labels.vault")}: <AddressLink address={context.vaultAddress} explorerBaseUrl={context.explorerBaseUrl} />
          </span>
          <span>
            {t("labels.token")}:{" "}
            <AddressLink address={context.tokenAddress} explorerBaseUrl={context.explorerBaseUrl} label={tokenSymbol} />
          </span>
        </div>
      </div>

      {/* Clean Institutional Pro Desk Backdrop (pure CSS micro-dot grid & whisper-subtle top light wash, zero flashy animation) */}
      <InstitutionalDeskBackdrop />
    </article>
  );
}

export { default as LaunchConfig } from "./LaunchConfig";
