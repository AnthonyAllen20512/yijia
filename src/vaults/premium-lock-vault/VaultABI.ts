import { parseAbi } from "viem";

export const premiumVaultAbi = [
  {
    "type": "function",
    "name": "claimDividends",
    "inputs": [
      {
        "name": "ids",
        "type": "uint256[]",
        "internalType": "uint256[]"
      }
    ],
    "outputs": [
      {
        "name": "total",
        "type": "uint256",
        "internalType": "uint256"
      }
    ],
    "stateMutability": "nonpayable"
  },
  {
    "type": "function",
    "name": "claimPrincipal",
    "inputs": [
      {
        "name": "ids",
        "type": "uint256[]",
        "internalType": "uint256[]"
      }
    ],
    "outputs": [
      {
        "name": "total",
        "type": "uint256",
        "internalType": "uint256"
      }
    ],
    "stateMutability": "nonpayable"
  },
  {
    "type": "function",
    "name": "claimReferral",
    "inputs": [],
    "outputs": [
      {
        "name": "amount",
        "type": "uint256",
        "internalType": "uint256"
      }
    ],
    "stateMutability": "nonpayable"
  },
  {
    "type": "function",
    "name": "injectQuote",
    "inputs": [
      {
        "name": "target",
        "type": "uint8",
        "internalType": "uint8"
      },
      {
        "name": "amount",
        "type": "uint256",
        "internalType": "uint256"
      }
    ],
    "outputs": [],
    "stateMutability": "payable"
  },
  {
    "type": "function",
    "name": "injectTriggerBnb",
    "inputs": [],
    "outputs": [],
    "stateMutability": "payable"
  },
  {
    "type": "function",
    "name": "reader",
    "inputs": [],
    "outputs": [
      {
        "name": "",
        "type": "address",
        "internalType": "address"
      }
    ],
    "stateMutability": "view"
  },
  {
    "type": "function",
    "name": "redeem",
    "inputs": [
      {
        "name": "ids",
        "type": "uint256[]",
        "internalType": "uint256[]"
      },
      {
        "name": "requested",
        "type": "uint256",
        "internalType": "uint256"
      },
      {
        "name": "minQuoteOut",
        "type": "uint256",
        "internalType": "uint256"
      },
      {
        "name": "useUnclaimedFirst",
        "type": "bool",
        "internalType": "bool"
      },
      {
        "name": "oracleData",
        "type": "bytes",
        "internalType": "bytes"
      }
    ],
    "outputs": [
      {
        "name": "amount",
        "type": "uint256",
        "internalType": "uint256"
      },
      {
        "name": "paid",
        "type": "uint256",
        "internalType": "uint256"
      }
    ],
    "stateMutability": "nonpayable"
  },
  {
    "type": "function",
    "name": "stake",
    "inputs": [
      {
        "name": "amount",
        "type": "uint256",
        "internalType": "uint256"
      },
      {
        "name": "inviter",
        "type": "address",
        "internalType": "address"
      }
    ],
    "outputs": [
      {
        "name": "ticketId",
        "type": "uint256",
        "internalType": "uint256"
      }
    ],
    "stateMutability": "payable"
  },
  {
    "type": "error",
    "name": "BelowMinStake",
    "inputs": []
  },
  {
    "type": "error",
    "name": "BuybackDisabled",
    "inputs": []
  },
  {
    "type": "error",
    "name": "Cooldown",
    "inputs": []
  },
  {
    "type": "error",
    "name": "Insolvent",
    "inputs": []
  },
  {
    "type": "error",
    "name": "InsufficientReferralPool",
    "inputs": []
  },
  {
    "type": "error",
    "name": "InvalidAllocation",
    "inputs": []
  },
  {
    "type": "error",
    "name": "InvalidAmount",
    "inputs": []
  },
  {
    "type": "error",
    "name": "InvalidBuyInterval",
    "inputs": []
  },
  {
    "type": "error",
    "name": "InvalidCallback",
    "inputs": []
  },
  {
    "type": "error",
    "name": "InvalidDay",
    "inputs": []
  },
  {
    "type": "error",
    "name": "InvalidIndex",
    "inputs": []
  },
  {
    "type": "error",
    "name": "InvalidInput",
    "inputs": []
  },
  {
    "type": "error",
    "name": "InvalidInviter",
    "inputs": []
  },
  {
    "type": "error",
    "name": "InvalidLockDays",
    "inputs": []
  },
  {
    "type": "error",
    "name": "InvalidPremium",
    "inputs": []
  },
  {
    "type": "error",
    "name": "InvalidPurchaseReserve",
    "inputs": []
  },
  {
    "type": "error",
    "name": "InvalidReferralConfig",
    "inputs": []
  },
  {
    "type": "error",
    "name": "InvalidTerm",
    "inputs": []
  },
  {
    "type": "error",
    "name": "MaxActiveStakesReached",
    "inputs": []
  },
  {
    "type": "error",
    "name": "NativeTransferFailed",
    "inputs": []
  },
  {
    "type": "error",
    "name": "NotGuardian",
    "inputs": [
      {
        "name": "caller",
        "type": "address",
        "internalType": "address"
      }
    ]
  },
  {
    "type": "error",
    "name": "NotOwner",
    "inputs": []
  },
  {
    "type": "error",
    "name": "OnlySelf",
    "inputs": []
  },
  {
    "type": "error",
    "name": "OnlyTriggerService",
    "inputs": []
  },
  {
    "type": "error",
    "name": "OnlyVaultEx",
    "inputs": []
  },
  {
    "type": "error",
    "name": "Paused",
    "inputs": []
  },
  {
    "type": "error",
    "name": "ReferralDisabled",
    "inputs": []
  },
  {
    "type": "error",
    "name": "ReplayProof",
    "inputs": []
  },
  {
    "type": "error",
    "name": "TransferMismatch",
    "inputs": []
  },
  {
    "type": "error",
    "name": "TriggerPending",
    "inputs": []
  },
  {
    "type": "error",
    "name": "UnsupportedChain",
    "inputs": [
      {
        "name": "chainId",
        "type": "uint256",
        "internalType": "uint256"
      }
    ]
  }
] as const;

export const premiumReaderAbi = [
  {
    "type": "function",
    "name": "checkInviter",
    "inputs": [
      {
        "name": "vaultAddr",
        "type": "address",
        "internalType": "address"
      },
      {
        "name": "",
        "type": "address",
        "internalType": "address"
      },
      {
        "name": "",
        "type": "address",
        "internalType": "address"
      }
    ],
    "outputs": [
      {
        "name": "",
        "type": "tuple",
        "internalType": "struct IPremiumReaderTypes.InviterCheck",
        "components": [
          {
            "name": "referralEnabled",
            "type": "bool",
            "internalType": "bool"
          },
          {
            "name": "alreadyFinalized",
            "type": "bool",
            "internalType": "bool"
          },
          {
            "name": "existingInviter",
            "type": "address",
            "internalType": "address"
          },
          {
            "name": "isSelf",
            "type": "bool",
            "internalType": "bool"
          },
          {
            "name": "userIsRoot",
            "type": "bool",
            "internalType": "bool"
          },
          {
            "name": "candidateIsRoot",
            "type": "bool",
            "internalType": "bool"
          },
          {
            "name": "candidateQualified",
            "type": "bool",
            "internalType": "bool"
          },
          {
            "name": "candidateQualUntil",
            "type": "uint256",
            "internalType": "uint256"
          },
          {
            "name": "candidateValid",
            "type": "bool",
            "internalType": "bool"
          }
        ]
      }
    ],
    "stateMutability": "view"
  },
  {
    "type": "function",
    "name": "globalSummary",
    "inputs": [
      {
        "name": "vaultAddr",
        "type": "address",
        "internalType": "address"
      }
    ],
    "outputs": [
      {
        "name": "out",
        "type": "tuple",
        "internalType": "struct PremiumReader.GlobalSummary",
        "components": [
          {
            "name": "blockNumber",
            "type": "uint256",
            "internalType": "uint256"
          },
          {
            "name": "blockTimestamp",
            "type": "uint256",
            "internalType": "uint256"
          },
          {
            "name": "taxToken",
            "type": "address",
            "internalType": "address"
          },
          {
            "name": "quoteToken",
            "type": "address",
            "internalType": "address"
          },
          {
            "name": "quoteDecimals",
            "type": "uint8",
            "internalType": "uint8"
          },
          {
            "name": "paused",
            "type": "bool",
            "internalType": "bool"
          },
          {
            "name": "premiumEnabled",
            "type": "bool",
            "internalType": "bool"
          },
          {
            "name": "redemptionPair",
            "type": "address",
            "internalType": "address"
          },
          {
            "name": "priceOracle",
            "type": "address",
            "internalType": "address"
          },
          {
            "name": "config",
            "type": "tuple",
            "internalType": "struct PremiumConfig.Data",
            "components": [
              {
                "name": "floorFundBps",
                "type": "uint16",
                "internalType": "uint16"
              },
              {
                "name": "dividendFundBps",
                "type": "uint16",
                "internalType": "uint16"
              },
              {
                "name": "buybackFundBps",
                "type": "uint16",
                "internalType": "uint16"
              },
              {
                "name": "referralFundBps",
                "type": "uint16",
                "internalType": "uint16"
              },
              {
                "name": "lockDays",
                "type": "uint16",
                "internalType": "uint16"
              },
              {
                "name": "premiumExtraBps",
                "type": "uint16",
                "internalType": "uint16"
              },
              {
                "name": "buyIntervalSeconds",
                "type": "uint16",
                "internalType": "uint16"
              },
              {
                "name": "purchaseReserveBps",
                "type": "uint16",
                "internalType": "uint16"
              },
              {
                "name": "referralGen1Bps",
                "type": "uint16",
                "internalType": "uint16"
              },
              {
                "name": "referralGen2Bps",
                "type": "uint16",
                "internalType": "uint16"
              },
              {
                "name": "minStakePrincipal",
                "type": "uint256",
                "internalType": "uint256"
              },
              {
                "name": "rootInviter",
                "type": "address",
                "internalType": "address"
              }
            ]
          },
          {
            "name": "premiumBps",
            "type": "uint16",
            "internalType": "uint16"
          },
          {
            "name": "poolCapBps",
            "type": "uint16",
            "internalType": "uint16"
          },
          {
            "name": "floorBudget",
            "type": "uint256",
            "internalType": "uint256"
          },
          {
            "name": "dividendBudget",
            "type": "uint256",
            "internalType": "uint256"
          },
          {
            "name": "buybackBudget",
            "type": "uint256",
            "internalType": "uint256"
          },
          {
            "name": "referralQuoteBudget",
            "type": "uint256",
            "internalType": "uint256"
          },
          {
            "name": "referralPool",
            "type": "uint256",
            "internalType": "uint256"
          },
          {
            "name": "totalBindings",
            "type": "uint256",
            "internalType": "uint256"
          },
          {
            "name": "quoteBalance",
            "type": "uint256",
            "internalType": "uint256"
          },
          {
            "name": "quoteLiability",
            "type": "uint256",
            "internalType": "uint256"
          },
          {
            "name": "globalWeight",
            "type": "uint256",
            "internalType": "uint256"
          },
          {
            "name": "totalTickets",
            "type": "uint256",
            "internalType": "uint256"
          },
          {
            "name": "lastProofTs",
            "type": "uint32",
            "internalType": "uint32"
          },
          {
            "name": "totals",
            "type": "tuple",
            "internalType": "struct PremiumVaultStorage.UserStats",
            "components": [
              {
                "name": "locked",
                "type": "uint256",
                "internalType": "uint256"
              },
              {
                "name": "principalClaimed",
                "type": "uint256",
                "internalType": "uint256"
              },
              {
                "name": "redeemedToken",
                "type": "uint256",
                "internalType": "uint256"
              },
              {
                "name": "redeemedQuote",
                "type": "uint256",
                "internalType": "uint256"
              },
              {
                "name": "dividendPaid",
                "type": "uint256",
                "internalType": "uint256"
              },
              {
                "name": "referralAccrued",
                "type": "uint256",
                "internalType": "uint256"
              },
              {
                "name": "referralPaid",
                "type": "uint256",
                "internalType": "uint256"
              }
            ]
          },
          {
            "name": "revenue",
            "type": "tuple",
            "internalType": "struct PremiumVaultStorage.RevenueTotals",
            "components": [
              {
                "name": "received",
                "type": "uint256",
                "internalType": "uint256"
              },
              {
                "name": "floorAllocated",
                "type": "uint256",
                "internalType": "uint256"
              },
              {
                "name": "dividendAllocated",
                "type": "uint256",
                "internalType": "uint256"
              },
              {
                "name": "buybackAllocated",
                "type": "uint256",
                "internalType": "uint256"
              },
              {
                "name": "referralAllocated",
                "type": "uint256",
                "internalType": "uint256"
              },
              {
                "name": "zeroWeightToFloor",
                "type": "uint256",
                "internalType": "uint256"
              },
              {
                "name": "injectedFloor",
                "type": "uint256",
                "internalType": "uint256"
              },
              {
                "name": "injectedDividend",
                "type": "uint256",
                "internalType": "uint256"
              },
              {
                "name": "injectedBuyback",
                "type": "uint256",
                "internalType": "uint256"
              },
              {
                "name": "injectedReferralQuote",
                "type": "uint256",
                "internalType": "uint256"
              },
              {
                "name": "buybackSpent",
                "type": "uint256",
                "internalType": "uint256"
              },
              {
                "name": "buybackBurned",
                "type": "uint256",
                "internalType": "uint256"
              },
              {
                "name": "buybackDistributed",
                "type": "uint256",
                "internalType": "uint256"
              },
              {
                "name": "buybackRecipients",
                "type": "uint256",
                "internalType": "uint256"
              },
              {
                "name": "buybackExecutions",
                "type": "uint256",
                "internalType": "uint256"
              },
              {
                "name": "buybackTriggerFeePaid",
                "type": "uint256",
                "internalType": "uint256"
              },
              {
                "name": "referralQuoteSpent",
                "type": "uint256",
                "internalType": "uint256"
              },
              {
                "name": "referralTokensBought",
                "type": "uint256",
                "internalType": "uint256"
              },
              {
                "name": "referralTokensFunded",
                "type": "uint256",
                "internalType": "uint256"
              },
              {
                "name": "referralTokensPaid",
                "type": "uint256",
                "internalType": "uint256"
              }
            ]
          },
          {
            "name": "automation",
            "type": "tuple",
            "internalType": "struct PremiumAutomation.Snapshot",
            "components": [
              {
                "name": "pendingId",
                "type": "uint256",
                "internalType": "uint256"
              },
              {
                "name": "pendingAfter",
                "type": "uint64",
                "internalType": "uint64"
              },
              {
                "name": "scheduledAt",
                "type": "uint64",
                "internalType": "uint64"
              },
              {
                "name": "pending",
                "type": "bool",
                "internalType": "bool"
              },
              {
                "name": "recoveryCount",
                "type": "uint8",
                "internalType": "uint8"
              },
              {
                "name": "cooldownUntil",
                "type": "uint64",
                "internalType": "uint64"
              },
              {
                "name": "recoveryPending",
                "type": "bool",
                "internalType": "bool"
              },
              {
                "name": "lastResultId",
                "type": "uint256",
                "internalType": "uint256"
              }
            ]
          },
          {
            "name": "refill",
            "type": "tuple",
            "internalType": "struct PremiumVaultStorage.AutomationAccounting",
            "components": [
              {
                "name": "triggerBnbReserve",
                "type": "uint256",
                "internalType": "uint256"
              },
              {
                "name": "refillReserved",
                "type": "uint256",
                "internalType": "uint256"
              },
              {
                "name": "pendingRefillId",
                "type": "uint256",
                "internalType": "uint256"
              },
              {
                "name": "pendingRefillQuote",
                "type": "uint256",
                "internalType": "uint256"
              },
              {
                "name": "refillRetryAfter",
                "type": "uint64",
                "internalType": "uint64"
              },
              {
                "name": "triggerFeePaid",
                "type": "uint256",
                "internalType": "uint256"
              },
              {
                "name": "refillQuoteSpent",
                "type": "uint256",
                "internalType": "uint256"
              },
              {
                "name": "refillQuoteRefunded",
                "type": "uint256",
                "internalType": "uint256"
              },
              {
                "name": "refillQuoteLost",
                "type": "uint256",
                "internalType": "uint256"
              },
              {
                "name": "refillBnbReceived",
                "type": "uint256",
                "internalType": "uint256"
              },
              {
                "name": "triggerBnbFunded",
                "type": "uint256",
                "internalType": "uint256"
              },
              {
                "name": "unsettledRefillCount",
                "type": "uint256",
                "internalType": "uint256"
              },
              {
                "name": "unsettledRefillQuote",
                "type": "uint256",
                "internalType": "uint256"
              },
              {
                "name": "freshReserve",
                "type": "uint256",
                "internalType": "uint256"
              },
              {
                "name": "retryReserve",
                "type": "uint256",
                "internalType": "uint256"
              }
            ]
          },
          {
            "name": "previewBuySpend",
            "type": "uint256",
            "internalType": "uint256"
          },
          {
            "name": "previewQuoteReserve",
            "type": "uint256",
            "internalType": "uint256"
          },
          {
            "name": "previewPoolLimit",
            "type": "uint256",
            "internalType": "uint256"
          },
          {
            "name": "previewNextBuyAt",
            "type": "uint256",
            "internalType": "uint256"
          },
          {
            "name": "minRefillBnb",
            "type": "uint256",
            "internalType": "uint256"
          },
          {
            "name": "lockerFeeOk",
            "type": "bool",
            "internalType": "bool"
          },
          {
            "name": "lockerCreationFee",
            "type": "uint96",
            "internalType": "uint96"
          },
          {
            "name": "triggerFeeOk",
            "type": "bool",
            "internalType": "bool"
          },
          {
            "name": "triggerFee",
            "type": "uint256",
            "internalType": "uint256"
          }
        ]
      }
    ],
    "stateMutability": "view"
  },
  {
    "type": "function",
    "name": "quoteRedeemPreview",
    "inputs": [
      {
        "name": "vaultAddr",
        "type": "address",
        "internalType": "address"
      },
      {
        "name": "",
        "type": "address",
        "internalType": "address"
      },
      {
        "name": "",
        "type": "uint256[]",
        "internalType": "uint256[]"
      },
      {
        "name": "",
        "type": "uint256",
        "internalType": "uint256"
      },
      {
        "name": "",
        "type": "bytes",
        "internalType": "bytes"
      }
    ],
    "outputs": [
      {
        "name": "",
        "type": "tuple",
        "internalType": "struct IPremiumReaderTypes.RedeemPreview",
        "components": [
          {
            "name": "premiumEnabled",
            "type": "bool",
            "internalType": "bool"
          },
          {
            "name": "paused",
            "type": "bool",
            "internalType": "bool"
          },
          {
            "name": "cooldownRemaining",
            "type": "uint256",
            "internalType": "uint256"
          },
          {
            "name": "totalQuotaGenerated",
            "type": "uint256",
            "internalType": "uint256"
          },
          {
            "name": "totalQuotaUsed",
            "type": "uint256",
            "internalType": "uint256"
          },
          {
            "name": "totalQuotaAvailable",
            "type": "uint256",
            "internalType": "uint256"
          },
          {
            "name": "floorBudget",
            "type": "uint256",
            "internalType": "uint256"
          },
          {
            "name": "marketPriceX18",
            "type": "uint256",
            "internalType": "uint256"
          },
          {
            "name": "premiumPriceX18",
            "type": "uint256",
            "internalType": "uint256"
          },
          {
            "name": "filledAmount",
            "type": "uint256",
            "internalType": "uint256"
          },
          {
            "name": "quoteOut",
            "type": "uint256",
            "internalType": "uint256"
          },
          {
            "name": "proofTs",
            "type": "uint32",
            "internalType": "uint32"
          },
          {
            "name": "isPartialFill",
            "type": "bool",
            "internalType": "bool"
          }
        ]
      }
    ],
    "stateMutability": "view"
  },
  {
    "type": "function",
    "name": "userReferralPreview",
    "inputs": [
      {
        "name": "vaultAddr",
        "type": "address",
        "internalType": "address"
      },
      {
        "name": "owner",
        "type": "address",
        "internalType": "address"
      }
    ],
    "outputs": [
      {
        "name": "out",
        "type": "tuple",
        "internalType": "struct IPremiumReaderTypes.UserReferralPreview",
        "components": [
          {
            "name": "referralEnabled",
            "type": "bool",
            "internalType": "bool"
          },
          {
            "name": "inviterGen1",
            "type": "address",
            "internalType": "address"
          },
          {
            "name": "inviterGen2",
            "type": "address",
            "internalType": "address"
          },
          {
            "name": "bindingFinalized",
            "type": "bool",
            "internalType": "bool"
          },
          {
            "name": "isQualifiedInviter",
            "type": "bool",
            "internalType": "bool"
          },
          {
            "name": "referralQualificationUntil",
            "type": "uint256",
            "internalType": "uint256"
          },
          {
            "name": "directChildCount",
            "type": "uint256",
            "internalType": "uint256"
          },
          {
            "name": "referralAccrued",
            "type": "uint256",
            "internalType": "uint256"
          },
          {
            "name": "referralPaid",
            "type": "uint256",
            "internalType": "uint256"
          },
          {
            "name": "referralPending",
            "type": "uint256",
            "internalType": "uint256"
          },
          {
            "name": "referralPool",
            "type": "uint256",
            "internalType": "uint256"
          },
          {
            "name": "referralClaimableNow",
            "type": "uint256",
            "internalType": "uint256"
          },
          {
            "name": "isPartialClaim",
            "type": "bool",
            "internalType": "bool"
          },
          {
            "name": "canClaimNow",
            "type": "bool",
            "internalType": "bool"
          },
          {
            "name": "referralQuoteBudget",
            "type": "uint256",
            "internalType": "uint256"
          },
          {
            "name": "referralBuySpend",
            "type": "uint256",
            "internalType": "uint256"
          },
          {
            "name": "referralBuyPoolLimit",
            "type": "uint256",
            "internalType": "uint256"
          }
        ]
      }
    ],
    "stateMutability": "view"
  },
  {
    "type": "function",
    "name": "userSummary",
    "inputs": [
      {
        "name": "vaultAddr",
        "type": "address",
        "internalType": "address"
      },
      {
        "name": "owner",
        "type": "address",
        "internalType": "address"
      }
    ],
    "outputs": [
      {
        "name": "out",
        "type": "tuple",
        "internalType": "struct PremiumReader.UserSummary",
        "components": [
          {
            "name": "walletTokenBalance",
            "type": "uint256",
            "internalType": "uint256"
          },
          {
            "name": "walletQuoteBalance",
            "type": "uint256",
            "internalType": "uint256"
          },
          {
            "name": "walletNativeBalance",
            "type": "uint256",
            "internalType": "uint256"
          },
          {
            "name": "tokenAllowance",
            "type": "uint256",
            "internalType": "uint256"
          },
          {
            "name": "quoteAllowance",
            "type": "uint256",
            "internalType": "uint256"
          },
          {
            "name": "lastRedeemAt",
            "type": "uint256",
            "internalType": "uint256"
          },
          {
            "name": "nextRedeemAt",
            "type": "uint256",
            "internalType": "uint256"
          },
          {
            "name": "canRedeemNow",
            "type": "bool",
            "internalType": "bool"
          },
          {
            "name": "activeTicketCount",
            "type": "uint256",
            "internalType": "uint256"
          },
          {
            "name": "totalTicketCount",
            "type": "uint256",
            "internalType": "uint256"
          },
          {
            "name": "stats",
            "type": "tuple",
            "internalType": "struct PremiumVaultStorage.UserStats",
            "components": [
              {
                "name": "locked",
                "type": "uint256",
                "internalType": "uint256"
              },
              {
                "name": "principalClaimed",
                "type": "uint256",
                "internalType": "uint256"
              },
              {
                "name": "redeemedToken",
                "type": "uint256",
                "internalType": "uint256"
              },
              {
                "name": "redeemedQuote",
                "type": "uint256",
                "internalType": "uint256"
              },
              {
                "name": "dividendPaid",
                "type": "uint256",
                "internalType": "uint256"
              },
              {
                "name": "referralAccrued",
                "type": "uint256",
                "internalType": "uint256"
              },
              {
                "name": "referralPaid",
                "type": "uint256",
                "internalType": "uint256"
              }
            ]
          },
          {
            "name": "activeLockedTotal",
            "type": "uint256",
            "internalType": "uint256"
          },
          {
            "name": "activeUnclaimedTotal",
            "type": "uint256",
            "internalType": "uint256"
          },
          {
            "name": "totalQuotaGenerated",
            "type": "uint256",
            "internalType": "uint256"
          },
          {
            "name": "totalQuotaUsed",
            "type": "uint256",
            "internalType": "uint256"
          },
          {
            "name": "totalQuotaRemaining",
            "type": "uint256",
            "internalType": "uint256"
          },
          {
            "name": "activeDividendPending",
            "type": "uint256",
            "internalType": "uint256"
          },
          {
            "name": "activeWeightTotal",
            "type": "uint256",
            "internalType": "uint256"
          },
          {
            "name": "userWeightShareBps",
            "type": "uint256",
            "internalType": "uint256"
          },
          {
            "name": "inviter",
            "type": "address",
            "internalType": "address"
          },
          {
            "name": "bindingFinalized",
            "type": "bool",
            "internalType": "bool"
          },
          {
            "name": "isQualifiedInviter",
            "type": "bool",
            "internalType": "bool"
          },
          {
            "name": "referralQualificationUntil",
            "type": "uint256",
            "internalType": "uint256"
          },
          {
            "name": "directChildCount",
            "type": "uint256",
            "internalType": "uint256"
          },
          {
            "name": "referralPending",
            "type": "uint256",
            "internalType": "uint256"
          }
        ]
      },
      {
        "name": "activeTickets",
        "type": "tuple[]",
        "internalType": "struct PremiumReader.TicketSnapshot[]",
        "components": [
          {
            "name": "id",
            "type": "uint256",
            "internalType": "uint256"
          },
          {
            "name": "record",
            "type": "tuple",
            "internalType": "struct PremiumVaultStorage.Ticket",
            "components": [
              {
                "name": "owner",
                "type": "address",
                "internalType": "address"
              },
              {
                "name": "lockId",
                "type": "uint256",
                "internalType": "uint256"
              },
              {
                "name": "principal",
                "type": "uint256",
                "internalType": "uint256"
              },
              {
                "name": "principalClaimed",
                "type": "uint256",
                "internalType": "uint256"
              },
              {
                "name": "dividendPaid",
                "type": "uint256",
                "internalType": "uint256"
              },
              {
                "name": "stakedAt",
                "type": "uint64",
                "internalType": "uint64"
              },
              {
                "name": "firstReleaseAt",
                "type": "uint64",
                "internalType": "uint64"
              },
              {
                "name": "tgeBps",
                "type": "uint16",
                "internalType": "uint16"
              },
              {
                "name": "cycleBps",
                "type": "uint16",
                "internalType": "uint16"
              },
              {
                "name": "stakeDay",
                "type": "uint32",
                "internalType": "uint32"
              },
              {
                "name": "settled",
                "type": "bool",
                "internalType": "bool"
              },
              {
                "name": "stakeRate",
                "type": "uint256",
                "internalType": "uint256"
              }
            ]
          },
          {
            "name": "state",
            "type": "tuple",
            "internalType": "struct PremiumVaultStorage.DynamicTicketState",
            "components": [
              {
                "name": "locked",
                "type": "uint256",
                "internalType": "uint256"
              },
              {
                "name": "unlocked",
                "type": "uint256",
                "internalType": "uint256"
              },
              {
                "name": "unclaimedPrincipal",
                "type": "uint256",
                "internalType": "uint256"
              },
              {
                "name": "principalClaimed",
                "type": "uint256",
                "internalType": "uint256"
              },
              {
                "name": "quotaGenerated",
                "type": "uint256",
                "internalType": "uint256"
              },
              {
                "name": "dividendEarned",
                "type": "uint256",
                "internalType": "uint256"
              },
              {
                "name": "dividendPaid",
                "type": "uint256",
                "internalType": "uint256"
              },
              {
                "name": "dividendPending",
                "type": "uint256",
                "internalType": "uint256"
              }
            ]
          },
          {
            "name": "currentWeight",
            "type": "uint256",
            "internalType": "uint256"
          },
          {
            "name": "matured",
            "type": "bool",
            "internalType": "bool"
          },
          {
            "name": "settled",
            "type": "bool",
            "internalType": "bool"
          }
        ]
      }
    ],
    "stateMutability": "view"
  },
  {
    "type": "function",
    "name": "userTicketsPage",
    "inputs": [
      {
        "name": "vaultAddr",
        "type": "address",
        "internalType": "address"
      },
      {
        "name": "owner",
        "type": "address",
        "internalType": "address"
      },
      {
        "name": "offset",
        "type": "uint256",
        "internalType": "uint256"
      },
      {
        "name": "limit",
        "type": "uint256",
        "internalType": "uint256"
      }
    ],
    "outputs": [
      {
        "name": "out",
        "type": "tuple",
        "internalType": "struct PremiumReader.TicketPage",
        "components": [
          {
            "name": "meta",
            "type": "tuple",
            "internalType": "struct PremiumReader.PageMeta",
            "components": [
              {
                "name": "snapshotBlock",
                "type": "uint256",
                "internalType": "uint256"
              },
              {
                "name": "snapshotTimestamp",
                "type": "uint256",
                "internalType": "uint256"
              },
              {
                "name": "offset",
                "type": "uint256",
                "internalType": "uint256"
              },
              {
                "name": "limit",
                "type": "uint256",
                "internalType": "uint256"
              },
              {
                "name": "nextOffset",
                "type": "uint256",
                "internalType": "uint256"
              },
              {
                "name": "total",
                "type": "uint256",
                "internalType": "uint256"
              },
              {
                "name": "hasMore",
                "type": "bool",
                "internalType": "bool"
              }
            ]
          },
          {
            "name": "items",
            "type": "tuple[]",
            "internalType": "struct PremiumReader.TicketSnapshot[]",
            "components": [
              {
                "name": "id",
                "type": "uint256",
                "internalType": "uint256"
              },
              {
                "name": "record",
                "type": "tuple",
                "internalType": "struct PremiumVaultStorage.Ticket",
                "components": [
                  {
                    "name": "owner",
                    "type": "address",
                    "internalType": "address"
                  },
                  {
                    "name": "lockId",
                    "type": "uint256",
                    "internalType": "uint256"
                  },
                  {
                    "name": "principal",
                    "type": "uint256",
                    "internalType": "uint256"
                  },
                  {
                    "name": "principalClaimed",
                    "type": "uint256",
                    "internalType": "uint256"
                  },
                  {
                    "name": "dividendPaid",
                    "type": "uint256",
                    "internalType": "uint256"
                  },
                  {
                    "name": "stakedAt",
                    "type": "uint64",
                    "internalType": "uint64"
                  },
                  {
                    "name": "firstReleaseAt",
                    "type": "uint64",
                    "internalType": "uint64"
                  },
                  {
                    "name": "tgeBps",
                    "type": "uint16",
                    "internalType": "uint16"
                  },
                  {
                    "name": "cycleBps",
                    "type": "uint16",
                    "internalType": "uint16"
                  },
                  {
                    "name": "stakeDay",
                    "type": "uint32",
                    "internalType": "uint32"
                  },
                  {
                    "name": "settled",
                    "type": "bool",
                    "internalType": "bool"
                  },
                  {
                    "name": "stakeRate",
                    "type": "uint256",
                    "internalType": "uint256"
                  }
                ]
              },
              {
                "name": "state",
                "type": "tuple",
                "internalType": "struct PremiumVaultStorage.DynamicTicketState",
                "components": [
                  {
                    "name": "locked",
                    "type": "uint256",
                    "internalType": "uint256"
                  },
                  {
                    "name": "unlocked",
                    "type": "uint256",
                    "internalType": "uint256"
                  },
                  {
                    "name": "unclaimedPrincipal",
                    "type": "uint256",
                    "internalType": "uint256"
                  },
                  {
                    "name": "principalClaimed",
                    "type": "uint256",
                    "internalType": "uint256"
                  },
                  {
                    "name": "quotaGenerated",
                    "type": "uint256",
                    "internalType": "uint256"
                  },
                  {
                    "name": "dividendEarned",
                    "type": "uint256",
                    "internalType": "uint256"
                  },
                  {
                    "name": "dividendPaid",
                    "type": "uint256",
                    "internalType": "uint256"
                  },
                  {
                    "name": "dividendPending",
                    "type": "uint256",
                    "internalType": "uint256"
                  }
                ]
              },
              {
                "name": "currentWeight",
                "type": "uint256",
                "internalType": "uint256"
              },
              {
                "name": "matured",
                "type": "bool",
                "internalType": "bool"
              },
              {
                "name": "settled",
                "type": "bool",
                "internalType": "bool"
              }
            ]
          },
          {
            "name": "pageDividends",
            "type": "tuple",
            "internalType": "struct PremiumReader.PageDividendTotals",
            "components": [
              {
                "name": "earned",
                "type": "uint256",
                "internalType": "uint256"
              },
              {
                "name": "paid",
                "type": "uint256",
                "internalType": "uint256"
              },
              {
                "name": "pending",
                "type": "uint256",
                "internalType": "uint256"
              }
            ]
          },
          {
            "name": "pagePrincipal",
            "type": "tuple",
            "internalType": "struct PremiumReader.PagePrincipalTotals",
            "components": [
              {
                "name": "principal",
                "type": "uint256",
                "internalType": "uint256"
              },
              {
                "name": "locked",
                "type": "uint256",
                "internalType": "uint256"
              },
              {
                "name": "unlocked",
                "type": "uint256",
                "internalType": "uint256"
              },
              {
                "name": "principalClaimed",
                "type": "uint256",
                "internalType": "uint256"
              },
              {
                "name": "unclaimedPrincipal",
                "type": "uint256",
                "internalType": "uint256"
              },
              {
                "name": "quotaGenerated",
                "type": "uint256",
                "internalType": "uint256"
              }
            ]
          },
          {
            "name": "pageWeightTotal",
            "type": "uint256",
            "internalType": "uint256"
          },
          {
            "name": "pageActiveCount",
            "type": "uint256",
            "internalType": "uint256"
          }
        ]
      }
    ],
    "stateMutability": "view"
  },
  {
    "type": "function",
    "name": "vaultMeta",
    "inputs": [
      {
        "name": "vaultAddr",
        "type": "address",
        "internalType": "address"
      }
    ],
    "outputs": [
      {
        "name": "",
        "type": "tuple",
        "internalType": "struct IPremiumReaderTypes.VaultMeta",
        "components": [
          {
            "name": "taxToken",
            "type": "address",
            "internalType": "address"
          },
          {
            "name": "taxTokenName",
            "type": "string",
            "internalType": "string"
          },
          {
            "name": "taxTokenSymbol",
            "type": "string",
            "internalType": "string"
          },
          {
            "name": "taxTokenDecimals",
            "type": "uint8",
            "internalType": "uint8"
          },
          {
            "name": "taxTokenTotalSupply",
            "type": "uint256",
            "internalType": "uint256"
          },
          {
            "name": "quoteToken",
            "type": "address",
            "internalType": "address"
          },
          {
            "name": "quoteSymbol",
            "type": "string",
            "internalType": "string"
          },
          {
            "name": "quoteDecimals",
            "type": "uint8",
            "internalType": "uint8"
          },
          {
            "name": "tokenVersion",
            "type": "uint8",
            "internalType": "uint8"
          },
          {
            "name": "tokenPhase",
            "type": "uint8",
            "internalType": "uint8"
          },
          {
            "name": "portalStatus",
            "type": "uint8",
            "internalType": "uint8"
          },
          {
            "name": "buyTaxRate",
            "type": "uint256",
            "internalType": "uint256"
          },
          {
            "name": "sellTaxRate",
            "type": "uint256",
            "internalType": "uint256"
          },
          {
            "name": "curveProgress",
            "type": "uint256",
            "internalType": "uint256"
          },
          {
            "name": "spotPriceX18",
            "type": "uint256",
            "internalType": "uint256"
          },
          {
            "name": "spotPremiumPriceX18",
            "type": "uint256",
            "internalType": "uint256"
          },
          {
            "name": "pairTokenReserve",
            "type": "uint256",
            "internalType": "uint256"
          },
          {
            "name": "pairQuoteReserve",
            "type": "uint256",
            "internalType": "uint256"
          },
          {
            "name": "launchedAt",
            "type": "uint64",
            "internalType": "uint64"
          },
          {
            "name": "currentBeijingDay",
            "type": "uint32",
            "internalType": "uint32"
          },
          {
            "name": "nextUtc8ReleaseAt",
            "type": "uint64",
            "internalType": "uint64"
          },
          {
            "name": "creator",
            "type": "address",
            "internalType": "address"
          },
          {
            "name": "guardian",
            "type": "address",
            "internalType": "address"
          },
          {
            "name": "locker",
            "type": "address",
            "internalType": "address"
          },
          {
            "name": "portal",
            "type": "address",
            "internalType": "address"
          },
          {
            "name": "referralQuoteBudget",
            "type": "uint256",
            "internalType": "uint256"
          },
          {
            "name": "referralPool",
            "type": "uint256",
            "internalType": "uint256"
          },
          {
            "name": "referralBuySpend",
            "type": "uint256",
            "internalType": "uint256"
          },
          {
            "name": "referralBuyPoolLimit",
            "type": "uint256",
            "internalType": "uint256"
          },
          {
            "name": "vaultDescription",
            "type": "string",
            "internalType": "string"
          }
        ]
      }
    ],
    "stateMutability": "view"
  },
  {
    "type": "function",
    "name": "directChildrenPage",
    "inputs": [
      {
        "name": "vaultAddr",
        "type": "address",
        "internalType": "address"
      },
      {
        "name": "owner",
        "type": "address",
        "internalType": "address"
      },
      {
        "name": "offset",
        "type": "uint256",
        "internalType": "uint256"
      },
      {
        "name": "limit",
        "type": "uint256",
        "internalType": "uint256"
      }
    ],
    "outputs": [
      {
        "name": "out",
        "type": "tuple",
        "internalType": "struct PremiumReader.ChildrenPage",
        "components": [
          {
            "name": "meta",
            "type": "tuple",
            "internalType": "struct PremiumReader.PageMeta",
            "components": [
              {
                "name": "snapshotBlock",
                "type": "uint256",
                "internalType": "uint256"
              },
              {
                "name": "snapshotTimestamp",
                "type": "uint256",
                "internalType": "uint256"
              },
              {
                "name": "offset",
                "type": "uint256",
                "internalType": "uint256"
              },
              {
                "name": "limit",
                "type": "uint256",
                "internalType": "uint256"
              },
              {
                "name": "nextOffset",
                "type": "uint256",
                "internalType": "uint256"
              },
              {
                "name": "total",
                "type": "uint256",
                "internalType": "uint256"
              },
              {
                "name": "hasMore",
                "type": "bool",
                "internalType": "bool"
              }
            ]
          },
          {
            "name": "items",
            "type": "tuple[]",
            "internalType": "struct PremiumReader.ChildView[]",
            "components": [
              {
                "name": "child",
                "type": "address",
                "internalType": "address"
              },
              {
                "name": "stats",
                "type": "tuple",
                "internalType": "struct PremiumVaultStorage.UserStats",
                "components": [
                  {
                    "name": "locked",
                    "type": "uint256",
                    "internalType": "uint256"
                  },
                  {
                    "name": "principalClaimed",
                    "type": "uint256",
                    "internalType": "uint256"
                  },
                  {
                    "name": "redeemedToken",
                    "type": "uint256",
                    "internalType": "uint256"
                  },
                  {
                    "name": "redeemedQuote",
                    "type": "uint256",
                    "internalType": "uint256"
                  },
                  {
                    "name": "dividendPaid",
                    "type": "uint256",
                    "internalType": "uint256"
                  },
                  {
                    "name": "referralAccrued",
                    "type": "uint256",
                    "internalType": "uint256"
                  },
                  {
                    "name": "referralPaid",
                    "type": "uint256",
                    "internalType": "uint256"
                  }
                ]
              },
              {
                "name": "isQualifiedInviter",
                "type": "bool",
                "internalType": "bool"
              }
            ]
          }
        ]
      }
    ],
    "stateMutability": "view"
  },
  {
    "type": "error",
    "name": "InvalidPage",
    "inputs": []
  },
  {
    "type": "error",
    "name": "InvalidUpgradeImplementation",
    "inputs": [
      {
        "name": "implementation",
        "type": "address",
        "internalType": "address"
      }
    ]
  },
  {
    "type": "error",
    "name": "UpgradeNotGuardian",
    "inputs": [
      {
        "name": "caller",
        "type": "address",
        "internalType": "address"
      }
    ]
  },
  {
    "type": "error",
    "name": "UpgradeUnsupportedChain",
    "inputs": [
      {
        "name": "chainId",
        "type": "uint256",
        "internalType": "uint256"
      }
    ]
  }
] as const;

export const oracleErrorAbi = parseAbi([
  "error PriceDeviationExceeded()",
  "error InvalidPrice()",
]);
