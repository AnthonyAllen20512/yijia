"use client";

import { useCallback, useMemo, useState } from "react";
import Link from "next/link";
import {
  isVaultLaunchConfigResultForSchema,
  type VaultLaunchConfigResult,
  type VaultLaunchSchema,
} from "@/src/sdk";
import { Alert, Button } from "@/src/ui";
import LaunchConfig from "@/src/vaults/premium-lock-vault/LaunchConfig";
import i18n from "@/src/vaults/premium-lock-vault/i18n.json";
import manifest from "@/src/vaults/premium-lock-vault/manifest.json";

const PREMIUM_CURVE_FACTORY_SCHEMA: VaultLaunchSchema = {
  isArray: false,
  description:
    "锚定托底锁仓金库：可配置四池比例、锁仓天数、溢价率、最低门槛、两级邀请与创世0号邀请人",
  fields: [
    { name: "floorFundBps", fieldType: "uint16", description: "溢价池比例（四池合计100%）", decimals: 2 },
    { name: "dividendFundBps", fieldType: "uint16", description: "质押分红池比例（四池合计100%）", decimals: 2 },
    { name: "buybackFundBps", fieldType: "uint16", description: "定时回购销毁池比例（必开且最低1%，即1%-100%；99%黑洞销毁+1%打入5个无私钥哈希派生地址永久锁死增持币地址数，与邀请同开时按比例拆分买得代币）", decimals: 2 },
    { name: "referralFundBps", fieldType: "uint16", description: "邀请奖励池比例（可选0-99%，买得代币按比例拆入邀请池）", decimals: 2 },
    { name: "lockDays", fieldType: "uint16", description: "锁仓天数（3-365天，默认100天）", decimals: 0 },
    { name: "premiumExtraBps", fieldType: "uint16", description: "溢价加价比例（0-100%，20%即120%盘面价）", decimals: 2 },
    { name: "buyIntervalSeconds", fieldType: "uint16", description: "定时回购间隔秒数（10-3600秒，默认60）", decimals: 0 },
    { name: "purchaseReserveBps", fieldType: "uint16", description: "单次使用统一回购池资金比例（1-100%，默认10%）", decimals: 2 },
    { name: "referralGen1Bps", fieldType: "uint16", description: "一代直推奖励比例（默认10%；一二代合计上限50%；邀请权重为0时填0）", decimals: 2 },
    { name: "referralGen2Bps", fieldType: "uint16", description: "二代间推奖励比例（默认5%；一二代合计上限50%；邀请权重为0时填0）", decimals: 2 },
    { name: "minStakePrincipal", fieldType: "uint256", description: "单笔最低质押/邀请门槛（默认1000e18即1000枚；开启邀请须>=1000枚，最高不超过代币总量的3%）", decimals: 18 },
    { name: "rootInviter", fieldType: "address", description: "创世0号邀请人EOA地址（开启邀请时必填且不可为0x0、黑洞、金库自身或合约地址；邀请权重为0时填0x0）", decimals: 0 },
  ],
};

const INVALID: VaultLaunchConfigResult = { status: "invalid" };

export default function PremiumLaunchConfigLocalPreviewPage() {
  const [locale, setLocale] = useState<"zh" | "en">("zh");
  const [rawResult, setRawResult] = useState<VaultLaunchConfigResult>(INVALID);

  const messages = useMemo(
    () => (locale === "zh" ? i18n.zh : i18n.en) as Record<string, string>,
    [locale],
  );

  const factoryAddress = (manifest.match.bindings[0]?.factoryAddress ??
    "0xe8101B68429Db65e4E47484d3AC7Fa3c68E88aAB") as `0x${string}`;

  const onChange = useCallback((next: VaultLaunchConfigResult) => {
    setRawResult(next);
  }, []);

  const schemaValid = isVaultLaunchConfigResultForSchema(rawResult, PREMIUM_CURVE_FACTORY_SCHEMA);
  const result = schemaValid ? rawResult : INVALID;

  return (
    <main className="min-h-screen bg-[#05070e] text-white">
      <header className="sticky top-0 z-20 border-b border-white/[0.10] bg-[#070a13]/90 backdrop-blur-md">
        <div className="mx-auto flex max-w-[1040px] flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-6">
          <div className="flex items-center gap-3">
            <span className="text-sm font-bold tracking-wider text-[#D0FF00]">FLAP</span>
            <span className="text-xs text-[#c7d3eb]">
              {locale === "zh" ? "溢价锁仓金库 · 发币配置" : "Premium Lock-up Vault · Launch Config"}
            </span>
          </div>
          <div className="flex items-center gap-2">
            <Link
              href="/premium-lock-vault"
              className="rounded-lg border border-white/[0.12] bg-white/[0.04] px-3 py-1.5 text-xs font-medium text-[#cbd5e1] transition hover:border-white/25 hover:text-white"
            >
              {locale === "zh" ? "查看 Vault 主界面" : "Open Vault UI"}
            </Link>
            <button
              type="button"
              onClick={() => setLocale((prev) => (prev === "zh" ? "en" : "zh"))}
              className="rounded-lg border border-[#818cf8]/40 bg-[#6366f1]/15 px-3 py-1.5 text-xs font-semibold text-[#c7d2fe] transition hover:bg-[#6366f1]/25"
            >
              {locale === "zh" ? "EN" : "中文"}
            </button>
          </div>
        </div>
      </header>

      <div className="mx-auto w-full max-w-[1040px] space-y-5 px-4 py-6 sm:px-6 sm:py-8">
        <div
          data-vault-e2e-scope="vault-preview"
          data-launch-config-preview="true"
          data-launch-config-schema={JSON.stringify(PREMIUM_CURVE_FACTORY_SCHEMA)}
          data-launch-config-chain-id={97}
          data-launch-config-factory-address={factoryAddress}
          className="rounded-2xl border border-white/[0.10] bg-[#070b14]/85 p-3 shadow-[0_20px_60px_rgba(0,0,0,0.55)] sm:p-5"
        >
          <LaunchConfig
            context={{
              chainId: 97,
              factoryAddress,
              locale,
              tokenSymbol: "TEST",
              tokenName: "Premium Lock Token",
              schema: PREMIUM_CURVE_FACTORY_SCHEMA,
            }}
            messages={messages}
            onChange={onChange}
          />

          {!schemaValid ? (
            <div className="mt-4">
              <Alert tone="danger">
                Returned payload does not match PremiumCurveFactory 12-field vaultDataSchema().
              </Alert>
            </div>
          ) : null}

          <div className="mt-5 space-y-3 border-t border-white/[0.10] pt-4">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[#94a3b8]">
              <span>
                {locale === "zh"
                  ? "Flap 宿主实时接收的底层链上参数（base units，准备 ABI 编码为 vaultData）"
                  : "Live structured base-unit payload received by Flap host (ready for ABI encoding)"}
              </span>
              <span
                className={
                  result.status === "valid"
                    ? "font-semibold text-emerald-400"
                    : "font-semibold text-amber-400"
                }
              >
                status: {result.status}
              </span>
            </div>

            {result.status === "valid" ? (
              <div className="rounded-xl border border-[#818cf8]/25 bg-[#050811] p-3">
                <pre
                  data-launch-config-values
                  className="overflow-x-auto whitespace-pre-wrap break-words font-mono text-xs leading-5 text-[#c7d2fe]"
                >
                  {JSON.stringify(result.values, null, 2)}
                </pre>
              </div>
            ) : null}

            <Button
              className="w-full"
              disabled={result.status !== "valid"}
              data-launch-config-confirm="true"
            >
              {locale === "zh"
                ? "确认配置并继续发币（Flap 宿主按钮预览 · 不会发送交易）"
                : "Confirm Configuration (Flap Host Preview Button · No Transaction Sent)"}
            </Button>
          </div>
        </div>
      </div>
    </main>
  );
}
