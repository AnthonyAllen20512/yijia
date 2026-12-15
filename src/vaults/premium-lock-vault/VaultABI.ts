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
    "name": "executeOverdueAutomation",
    "inputs": [],
    "outputs": [],
    "stateMutability": "nonpayable"
  },
  {
    "type": "function",
    "name": "fundReferral",
    "inputs": [
      {
        "name": "amount",
        "type": "uint256",
        "internalType": "uint256"
      }
    ],
    "outputs": [],
    "stateMutability": "nonpayable"
  },
  {
    "type": "function",
    "name": "getConfig",
    "inputs": [],
    "outputs": [
      {
        "name": "",
        "type": "tuple",
        "internalType": "struct AnchorConfig.Data",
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
      }
    ],
    "stateMutability": "view"
  },
  {
    "type": "function",
    "name": "getUserStats",
    "inputs": [
      {
        "name": "owner",
        "type": "address",
        "internalType": "address"
      }
    ],
    "outputs": [
      {
        "name": "",
        "type": "tuple",
        "internalType": "struct AnchorVaultStorage.UserStats",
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
            "name": "dividendPaid",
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
      }
    ],
    "stateMutability": "view"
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
    "name": "isQualifiedInviter",
    "inputs": [
      {
        "name": "candidate",
        "type": "address",
        "internalType": "address"
      }
    ],
    "outputs": [
      {
        "name": "",
        "type": "bool",
        "internalType": "bool"
      }
    ],
    "stateMutability": "view"
  },
  {
    "type": "function",
    "name": "previewRedeem",
    "inputs": [
      {
        "name": "requested",
        "type": "uint256",
        "internalType": "uint256"
      },
      {
        "name": "oracleData",
        "type": "bytes",
        "internalType": "bytes"
      }
    ],
    "outputs": [
      {
        "name": "availableQuota",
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
        "name": "proofTs",
        "type": "uint32",
        "internalType": "uint32"
      }
    ],
    "stateMutability": "view"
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
    "name": "recoverAutomation",
    "inputs": [],
    "outputs": [
      {
        "name": "",
        "type": "bool",
        "internalType": "bool"
      }
    ],
    "stateMutability": "nonpayable"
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
      },
      {
        "name": "fromUnclaimed",
        "type": "uint256",
        "internalType": "uint256"
      }
    ],
    "stateMutability": "nonpayable"
  },
  {
    "type": "function",
    "name": "redemptionPrice",
    "inputs": [
      {
        "name": "oracleData",
        "type": "bytes",
        "internalType": "bytes"
      }
    ],
    "outputs": [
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
        "name": "pair",
        "type": "address",
        "internalType": "address"
      },
      {
        "name": "timestamp",
        "type": "uint32",
        "internalType": "uint32"
      }
    ],
    "stateMutability": "view"
  },
  {
    "type": "function",
    "name": "scheduleAutomation",
    "inputs": [],
    "outputs": [
      {
        "name": "",
        "type": "bool",
        "internalType": "bool"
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
    "type": "function",
    "name": "submitRefill",
    "inputs": [],
    "outputs": [
      {
        "name": "",
        "type": "bool",
        "internalType": "bool"
      }
    ],
    "stateMutability": "nonpayable"
  },
  {
    "type": "function",
    "name": "sync",
    "inputs": [],
    "outputs": [],
    "stateMutability": "nonpayable"
  },
  {
    "type": "function",
    "name": "userQuota",
    "inputs": [
      {
        "name": "owner",
        "type": "address",
        "internalType": "address"
      }
    ],
    "outputs": [
      {
        "name": "generated",
        "type": "uint256",
        "internalType": "uint256"
      },
      {
        "name": "used",
        "type": "uint256",
        "internalType": "uint256"
      },
      {
        "name": "available",
        "type": "uint256",
        "internalType": "uint256"
      }
    ],
    "stateMutability": "view"
  },
  {
    "type": "error",
    "name": "BelowMinStake",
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
    "name": "InvalidMinStake",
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
    "name": "MarketBuyDisabled",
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
    "name": "OnlyGuardian",
    "inputs": []
  },
  {
    "type": "error",
    "name": "OnlyPortal",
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
    "name": "Unauthorized",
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
  },
  {
    "type": "error",
    "name": "ZeroAddress",
    "inputs": []
  }
] as const;

export const premiumReaderAbi = [
  {
    "type": "function",
    "name": "MAX_PAGE",
    "inputs": [],
    "outputs": [
      {
        "name": "",
        "type": "uint256",
        "internalType": "uint256"
      }
    ],
    "stateMutability": "view"
  },
  {
    "type": "function",
    "name": "checkInviter",
    "inputs": [
      {
        "name": "",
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
        "internalType": "struct IAnchorReaderTypes.InviterCheck",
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
    "name": "claimableTicketIdsPage",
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
        "internalType": "struct AnchorVaultReader.ClaimableIdsPage",
        "components": [
          {
            "name": "meta",
            "type": "tuple",
            "internalType": "struct AnchorVaultReader.PageMeta",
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
            "name": "principalIds",
            "type": "uint256[]",
            "internalType": "uint256[]"
          },
          {
            "name": "dividendIds",
            "type": "uint256[]",
            "internalType": "uint256[]"
          },
          {
            "name": "claimablePrincipalTotal",
            "type": "uint256",
            "internalType": "uint256"
          },
          {
            "name": "claimableDividendTotal",
            "type": "uint256",
            "internalType": "uint256"
          },
          {
            "name": "accountQuotaAvailable",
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
        "internalType": "struct AnchorVaultReader.ChildrenPage",
        "components": [
          {
            "name": "meta",
            "type": "tuple",
            "internalType": "struct AnchorVaultReader.PageMeta",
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
            "internalType": "struct AnchorVaultReader.ChildView[]",
            "components": [
              {
                "name": "child",
                "type": "address",
                "internalType": "address"
              },
              {
                "name": "stats",
                "type": "tuple",
                "internalType": "struct AnchorVaultStorage.UserStats",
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
                    "name": "dividendPaid",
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
    "type": "function",
    "name": "globalDividendsPage",
    "inputs": [
      {
        "name": "vaultAddr",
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
        "internalType": "struct AnchorVaultReader.DividendPage",
        "components": [
          {
            "name": "meta",
            "type": "tuple",
            "internalType": "struct AnchorVaultReader.PageMeta",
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
            "internalType": "struct AnchorVaultReader.TicketDividendItem[]",
            "components": [
              {
                "name": "id",
                "type": "uint256",
                "internalType": "uint256"
              },
              {
                "name": "owner",
                "type": "address",
                "internalType": "address"
              },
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
                "name": "currentWeight",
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
            "name": "pageTotals",
            "type": "tuple",
            "internalType": "struct AnchorVaultReader.PageDividendTotals",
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
        "internalType": "struct AnchorVaultReader.GlobalSummary",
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
            "internalType": "struct AnchorConfig.Data",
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
            "internalType": "struct AnchorVaultStorage.UserStats",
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
                "name": "dividendPaid",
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
            "internalType": "struct AnchorVaultStorage.RevenueTotals",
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
                "name": "redeemedQuote",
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
            "internalType": "struct AnchorAutomation.Snapshot",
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
            "internalType": "struct AnchorVaultStorage.AutomationAccounting",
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
    "name": "globalTicketsPage",
    "inputs": [
      {
        "name": "vaultAddr",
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
        "internalType": "struct AnchorVaultReader.TicketPage",
        "components": [
          {
            "name": "meta",
            "type": "tuple",
            "internalType": "struct AnchorVaultReader.PageMeta",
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
            "internalType": "struct AnchorVaultReader.TicketSnapshot[]",
            "components": [
              {
                "name": "id",
                "type": "uint256",
                "internalType": "uint256"
              },
              {
                "name": "record",
                "type": "tuple",
                "internalType": "struct AnchorVaultStorage.Ticket",
                "components": [
                  {
                    "name": "owner",
                    "type": "address",
                    "internalType": "address"
                  },
                  {
                    "name": "stakeDay",
                    "type": "uint32",
                    "internalType": "uint32"
                  },
                  {
                    "name": "firstReleaseAt",
                    "type": "uint64",
                    "internalType": "uint64"
                  },
                  {
                    "name": "cycleBps",
                    "type": "uint16",
                    "internalType": "uint16"
                  },
                  {
                    "name": "tgeBps",
                    "type": "uint16",
                    "internalType": "uint16"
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
                    "name": "stakeRate",
                    "type": "uint256",
                    "internalType": "uint256"
                  },
                  {
                    "name": "dividendPaid",
                    "type": "uint256",
                    "internalType": "uint256"
                  }
                ]
              },
              {
                "name": "state",
                "type": "tuple",
                "internalType": "struct AnchorVaultStorage.DynamicTicketState",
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
            "internalType": "struct AnchorVaultReader.PageDividendTotals",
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
            "internalType": "struct AnchorVaultReader.PagePrincipalTotals",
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
    "name": "marketBuyLimits",
    "inputs": [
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
        "internalType": "struct IAnchorReaderTypes.MarketBuyLimits",
        "components": [
          {
            "name": "marketBuyEnabled",
            "type": "bool",
            "internalType": "bool"
          },
          {
            "name": "poolCapBps",
            "type": "uint16",
            "internalType": "uint16"
          },
          {
            "name": "purchaseReserveBps",
            "type": "uint16",
            "internalType": "uint16"
          },
          {
            "name": "buyIntervalSeconds",
            "type": "uint16",
            "internalType": "uint16"
          },
          {
            "name": "buybackBudget",
            "type": "uint256",
            "internalType": "uint256"
          },
          {
            "name": "quoteReserve",
            "type": "uint256",
            "internalType": "uint256"
          },
          {
            "name": "poolLimit",
            "type": "uint256",
            "internalType": "uint256"
          },
          {
            "name": "spend",
            "type": "uint256",
            "internalType": "uint256"
          },
          {
            "name": "nextAt",
            "type": "uint256",
            "internalType": "uint256"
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
          },
          {
            "name": "automation",
            "type": "tuple",
            "internalType": "struct AnchorAutomation.Snapshot",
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
          }
        ]
      }
    ],
    "stateMutability": "view"
  },
  {
    "type": "function",
    "name": "marketBuyTask",
    "inputs": [
      {
        "name": "",
        "type": "address",
        "internalType": "address"
      },
      {
        "name": "",
        "type": "uint256",
        "internalType": "uint256"
      }
    ],
    "outputs": [
      {
        "name": "",
        "type": "tuple",
        "internalType": "struct IAnchorReaderTypes.MarketBuyTaskView",
        "components": [
          {
            "name": "requestId",
            "type": "uint256",
            "internalType": "uint256"
          },
          {
            "name": "localTask",
            "type": "tuple",
            "internalType": "struct AnchorAutomation.Task",
            "components": [
              {
                "name": "scheduledAt",
                "type": "uint64",
                "internalType": "uint64"
              },
              {
                "name": "executeAfter",
                "type": "uint64",
                "internalType": "uint64"
              },
              {
                "name": "attemptedAt",
                "type": "uint64",
                "internalType": "uint64"
              },
              {
                "name": "outcome",
                "type": "uint8",
                "internalType": "enum AnchorAutomation.Outcome"
              },
              {
                "name": "overdue",
                "type": "bool",
                "internalType": "bool"
              },
              {
                "name": "feePaid",
                "type": "uint256",
                "internalType": "uint256"
              },
              {
                "name": "spentQuote",
                "type": "uint256",
                "internalType": "uint256"
              }
            ]
          },
          {
            "name": "serviceReadOk",
            "type": "bool",
            "internalType": "bool"
          },
          {
            "name": "serviceStatus",
            "type": "uint8",
            "internalType": "uint8"
          },
          {
            "name": "serviceExecuteAfter",
            "type": "uint64",
            "internalType": "uint64"
          },
          {
            "name": "serviceFee",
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
    "name": "previewMarketBuyWithCap",
    "inputs": [
      {
        "name": "vaultAddr",
        "type": "address",
        "internalType": "address"
      }
    ],
    "outputs": [
      {
        "name": "spend",
        "type": "uint256",
        "internalType": "uint256"
      },
      {
        "name": "quoteReserve",
        "type": "uint256",
        "internalType": "uint256"
      },
      {
        "name": "poolLimit",
        "type": "uint256",
        "internalType": "uint256"
      },
      {
        "name": "nextAt",
        "type": "uint256",
        "internalType": "uint256"
      }
    ],
    "stateMutability": "view"
  },
  {
    "type": "function",
    "name": "quoteBalances",
    "inputs": [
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
        "internalType": "struct IAnchorReaderTypes.QuoteBalances",
        "components": [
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
            "name": "quoteBalance",
            "type": "uint256",
            "internalType": "uint256"
          },
          {
            "name": "accountedQuote",
            "type": "uint256",
            "internalType": "uint256"
          },
          {
            "name": "pendingRevenue",
            "type": "uint256",
            "internalType": "uint256"
          },
          {
            "name": "quoteLiability",
            "type": "uint256",
            "internalType": "uint256"
          },
          {
            "name": "quoteShortfall",
            "type": "uint256",
            "internalType": "uint256"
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
            "name": "referralPool",
            "type": "uint256",
            "internalType": "uint256"
          },
          {
            "name": "refillReserved",
            "type": "uint256",
            "internalType": "uint256"
          },
          {
            "name": "nativeBnbBalance",
            "type": "uint256",
            "internalType": "uint256"
          },
          {
            "name": "triggerBnbReserve",
            "type": "uint256",
            "internalType": "uint256"
          },
          {
            "name": "minRefillBnb",
            "type": "uint256",
            "internalType": "uint256"
          },
          {
            "name": "targetTriggerBnb",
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
        "name": "",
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
        "internalType": "struct IAnchorReaderTypes.RedeemPreview",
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
            "name": "nextRedeemAt",
            "type": "uint256",
            "internalType": "uint256"
          },
          {
            "name": "cooldownRemaining",
            "type": "uint256",
            "internalType": "uint256"
          },
          {
            "name": "canRedeemNow",
            "type": "bool",
            "internalType": "bool"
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
    "name": "readerSpec",
    "inputs": [],
    "outputs": [
      {
        "name": "",
        "type": "bytes32",
        "internalType": "bytes32"
      }
    ],
    "stateMutability": "pure"
  },
  {
    "type": "function",
    "name": "refillPreview",
    "inputs": [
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
        "internalType": "struct IAnchorReaderTypes.RefillPreview",
        "components": [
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
            "name": "marketBuyEnabled",
            "type": "bool",
            "internalType": "bool"
          },
          {
            "name": "isNativeQuote",
            "type": "bool",
            "internalType": "bool"
          },
          {
            "name": "hasBnbRate",
            "type": "bool",
            "internalType": "bool"
          },
          {
            "name": "refillReserved",
            "type": "uint256",
            "internalType": "uint256"
          },
          {
            "name": "freshReserve",
            "type": "uint256",
            "internalType": "uint256"
          },
          {
            "name": "nextRetryAt",
            "type": "uint64",
            "internalType": "uint64"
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
            "name": "refillBnbEstimate",
            "type": "uint256",
            "internalType": "uint256"
          },
          {
            "name": "minRefillBnb",
            "type": "uint256",
            "internalType": "uint256"
          },
          {
            "name": "targetTriggerBnb",
            "type": "uint256",
            "internalType": "uint256"
          },
          {
            "name": "triggerBnbReserve",
            "type": "uint256",
            "internalType": "uint256"
          },
          {
            "name": "meetsMinThreshold",
            "type": "bool",
            "internalType": "bool"
          },
          {
            "name": "canSubmitNow",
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
    "name": "ticketsByIds",
    "inputs": [
      {
        "name": "vaultAddr",
        "type": "address",
        "internalType": "address"
      },
      {
        "name": "ids",
        "type": "uint256[]",
        "internalType": "uint256[]"
      }
    ],
    "outputs": [
      {
        "name": "",
        "type": "tuple[]",
        "internalType": "struct AnchorVaultReader.TicketSnapshot[]",
        "components": [
          {
            "name": "id",
            "type": "uint256",
            "internalType": "uint256"
          },
          {
            "name": "record",
            "type": "tuple",
            "internalType": "struct AnchorVaultStorage.Ticket",
            "components": [
              {
                "name": "owner",
                "type": "address",
                "internalType": "address"
              },
              {
                "name": "stakeDay",
                "type": "uint32",
                "internalType": "uint32"
              },
              {
                "name": "firstReleaseAt",
                "type": "uint64",
                "internalType": "uint64"
              },
              {
                "name": "cycleBps",
                "type": "uint16",
                "internalType": "uint16"
              },
              {
                "name": "tgeBps",
                "type": "uint16",
                "internalType": "uint16"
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
                "name": "stakeRate",
                "type": "uint256",
                "internalType": "uint256"
              },
              {
                "name": "dividendPaid",
                "type": "uint256",
                "internalType": "uint256"
              }
            ]
          },
          {
            "name": "state",
            "type": "tuple",
            "internalType": "struct AnchorVaultStorage.DynamicTicketState",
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
    "name": "userDividendsPage",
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
        "internalType": "struct AnchorVaultReader.DividendPage",
        "components": [
          {
            "name": "meta",
            "type": "tuple",
            "internalType": "struct AnchorVaultReader.PageMeta",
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
            "internalType": "struct AnchorVaultReader.TicketDividendItem[]",
            "components": [
              {
                "name": "id",
                "type": "uint256",
                "internalType": "uint256"
              },
              {
                "name": "owner",
                "type": "address",
                "internalType": "address"
              },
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
                "name": "currentWeight",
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
            "name": "pageTotals",
            "type": "tuple",
            "internalType": "struct AnchorVaultReader.PageDividendTotals",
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
    "name": "userReferralPreview",
    "inputs": [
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
        "internalType": "struct IAnchorReaderTypes.UserReferralPreview",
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
        "internalType": "struct AnchorVaultReader.UserSummary",
        "components": [
          {
            "name": "walletTokenBalance",
            "type": "uint256",
            "internalType": "uint256"
          },
          {
            "name": "tokenAllowance",
            "type": "uint256",
            "internalType": "uint256"
          },
          {
            "name": "walletNativeBalance",
            "type": "uint256",
            "internalType": "uint256"
          },
          {
            "name": "walletQuoteBalance",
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
            "name": "cooldownRemaining",
            "type": "uint256",
            "internalType": "uint256"
          },
          {
            "name": "canRedeemNow",
            "type": "bool",
            "internalType": "bool"
          },
          {
            "name": "stats",
            "type": "tuple",
            "internalType": "struct AnchorVaultStorage.UserStats",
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
                "name": "dividendPaid",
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
            "name": "totalTicketCount",
            "type": "uint256",
            "internalType": "uint256"
          },
          {
            "name": "activeTicketCount",
            "type": "uint256",
            "internalType": "uint256"
          },
          {
            "name": "hasMoreTickets",
            "type": "bool",
            "internalType": "bool"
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
            "name": "totalUnclaimedPrincipal",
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
        "name": "recentTickets",
        "type": "tuple[]",
        "internalType": "struct AnchorVaultReader.TicketSnapshot[]",
        "components": [
          {
            "name": "id",
            "type": "uint256",
            "internalType": "uint256"
          },
          {
            "name": "record",
            "type": "tuple",
            "internalType": "struct AnchorVaultStorage.Ticket",
            "components": [
              {
                "name": "owner",
                "type": "address",
                "internalType": "address"
              },
              {
                "name": "stakeDay",
                "type": "uint32",
                "internalType": "uint32"
              },
              {
                "name": "firstReleaseAt",
                "type": "uint64",
                "internalType": "uint64"
              },
              {
                "name": "cycleBps",
                "type": "uint16",
                "internalType": "uint16"
              },
              {
                "name": "tgeBps",
                "type": "uint16",
                "internalType": "uint16"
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
                "name": "stakeRate",
                "type": "uint256",
                "internalType": "uint256"
              },
              {
                "name": "dividendPaid",
                "type": "uint256",
                "internalType": "uint256"
              }
            ]
          },
          {
            "name": "state",
            "type": "tuple",
            "internalType": "struct AnchorVaultStorage.DynamicTicketState",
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
        "internalType": "struct AnchorVaultReader.TicketPage",
        "components": [
          {
            "name": "meta",
            "type": "tuple",
            "internalType": "struct AnchorVaultReader.PageMeta",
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
            "internalType": "struct AnchorVaultReader.TicketSnapshot[]",
            "components": [
              {
                "name": "id",
                "type": "uint256",
                "internalType": "uint256"
              },
              {
                "name": "record",
                "type": "tuple",
                "internalType": "struct AnchorVaultStorage.Ticket",
                "components": [
                  {
                    "name": "owner",
                    "type": "address",
                    "internalType": "address"
                  },
                  {
                    "name": "stakeDay",
                    "type": "uint32",
                    "internalType": "uint32"
                  },
                  {
                    "name": "firstReleaseAt",
                    "type": "uint64",
                    "internalType": "uint64"
                  },
                  {
                    "name": "cycleBps",
                    "type": "uint16",
                    "internalType": "uint16"
                  },
                  {
                    "name": "tgeBps",
                    "type": "uint16",
                    "internalType": "uint16"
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
                    "name": "stakeRate",
                    "type": "uint256",
                    "internalType": "uint256"
                  },
                  {
                    "name": "dividendPaid",
                    "type": "uint256",
                    "internalType": "uint256"
                  }
                ]
              },
              {
                "name": "state",
                "type": "tuple",
                "internalType": "struct AnchorVaultStorage.DynamicTicketState",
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
            "internalType": "struct AnchorVaultReader.PageDividendTotals",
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
            "internalType": "struct AnchorVaultReader.PagePrincipalTotals",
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
        "name": "",
        "type": "address",
        "internalType": "address"
      }
    ],
    "outputs": [
      {
        "name": "",
        "type": "tuple",
        "internalType": "struct IAnchorReaderTypes.VaultMeta",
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
            "name": "spotAnchorPriceX18",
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
            "name": "referralPool",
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
    "name": "viewHelper",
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
    "type": "error",
    "name": "InvalidHelper",
    "inputs": []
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
    "name": "RescueInsufficientBalance",
    "inputs": []
  },
  {
    "type": "error",
    "name": "RescueInvalidAmount",
    "inputs": []
  },
  {
    "type": "error",
    "name": "RescueNativeFailed",
    "inputs": []
  },
  {
    "type": "error",
    "name": "RescueZeroAddress",
    "inputs": []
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
