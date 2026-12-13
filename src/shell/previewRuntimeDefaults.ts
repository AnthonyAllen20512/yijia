import type { Address } from "@/src/sdk";
import { MAINNET_UI_TEST_TOKEN_ADDRESS } from "./previewCoinDetail";

export interface PreviewRuntimeDefaults {
  chainId: number;
  factoryAddress: Address;
  tokenAddress: Address;
  vaultAddress?: Address;
}

const previewRuntimeDefaults: Record<string, PreviewRuntimeDefaults> = {
  "premium-lock-vault": {
    chainId: 97,
    factoryAddress: "0x88d949b4d4d9deDDE91581132503060F769c80d1",
    tokenAddress: "0x7c848E312d44B4562e5c33f40c991320C8057777",
    vaultAddress: "0x7C437eC41F4a8CF006c1Fc856E2A15982db90d00",
  },
  "community-buyback-example": {
    chainId: 56,
    factoryAddress: "0xC3e4EE8f3c616D16297fAfcB9daab122D31eFA9E",
    tokenAddress: MAINNET_UI_TEST_TOKEN_ADDRESS,
    vaultAddress: "0x5093579176Ce1E6061fE5F808DBf972782B61c7d",
  },
  "flapixel-example": {
    chainId: 56,
    factoryAddress: "0x88a33780e1b3150Af85fBef52f344A43EBeC5A51",
    tokenAddress: "0x6BcC641D1eF33c4d7A2C9536a3E0356F77Ff7777",
    vaultAddress: "0x5592153295bc1b7fede99dfdad295aa3651811e4",
  },
};

export function getPreviewRuntimeDefaults(folderName: string) {
  return previewRuntimeDefaults[folderName];
}
