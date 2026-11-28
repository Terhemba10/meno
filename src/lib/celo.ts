// Public Celo constants (no secrets). Sources: docs/PHASE1-NOTES.md

/**
 * Loops House attribution tag for repo Terhemba10/meno. MUST be appended (ERC-8021 data
 * suffix via @celo/attribution-tags `toDataSuffix`) to EVERY Celo mainnet transaction Meno
 * sends, from the very first one. It cannot be added afterwards. Verify the first tx with `verifyTx`.
 */
export const ATTRIBUTION_TAG = "celo_3b809d9d0629";
/** codeFromRepo("Terhemba10/meno") from @celo/attribution-tags (differs from the issued tag). Tag with both, issued first. */
export const ATTRIBUTION_CODES = [ATTRIBUTION_TAG, "celo_7b343ec80401"] as const;

export const CELO_MAINNET_CHAIN_ID = 42220;
export const CELO_RPC_DEFAULT = "https://forno.celo.org";

export const TOKENS = {
  USDT: { address: "0x48065fbBE25f71C9282ddf5e1cD6D6A887483D5e", decimals: 6, symbol: "USD₮" },
  USDC: { address: "0xcebA9300f2b948710d2653dD7B07f33A8B32118C", decimals: 6, symbol: "USDC" },
  USAT: { address: "0xD2ab3C9A02DBBAB236BfEC45D1d755DF4267F771", decimals: 6, symbol: "USA₮" },
} as const;

export const ERC8004_IDENTITY_REGISTRY = "0x8004A169FB4a3325136EB29fA0ceB6D2e539a432";
export const SELF_AGENT_REGISTRY = "0xaC3DF9ABf80d0F5c020C06B04Cced27763355944";

/** Buy marketplace flight search, verified 402 price: 23000 (= 0.023, 6 decimals) on Celo mainnet. */
export const FLIGHTS_X402_URL = "https://gateway.usebuy.ai/v1/travel/flights/search";
export const FLIGHTS_X402_PRICE = 0.023;

/** The owner's Agent Vault wallet on Celo (public): pays Meno's x402 fare checks via Agent Vault. */
export const AGENT_VAULT_WALLET = "0x74e934471c5f603592baa1283e6a030a978a4f17";
/** Meno's agent wallet (public): the Loops House agent wallet; registers Meno's ERC-8004 identity. */
export const MENO_AGENT_WALLET = "0x5a181D2a9eFa45Acb158f0c8A0b78A1F733B1330";
export const ERC8004_REGISTRY_CAIP10 = `eip155:${CELO_MAINNET_CHAIN_ID}:${ERC8004_IDENTITY_REGISTRY}`;

/** Meno's ERC-8004 identity on Celo mainnet (registered 28 Nov 2026 from the Meno agent wallet, tagged). */
export const ERC8004_AGENT_ID = "10176";
export const ERC8004_REGISTER_TX = "0xc35ddd7e07da36a768bb84f70b28bfa8f1d4dbfac9cc9f25bee5cd25ceb0ddbc";
