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
    factoryAddress: "0xe8101B68429Db65e4E47484d3AC7Fa3c68E88aAB",
    tokenAddress: "0x594e119F9358600Af3FCF91fEA0Cf8a473DD7777",
    vaultAddress: "0xe1D1087F789eeD4767234f8f0547695aE7F04F56",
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
