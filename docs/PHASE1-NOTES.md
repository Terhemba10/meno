# Phase 1 notes: setup and docs check (28 Nov 2026)

Everything below was read from official pages. Nothing has been called with real money yet.

## Hackathon
- Page: https://www.loops.house/agents-open-for-business
- Submissions close **Mon 7 Dec 2026, 09:00 GMT** (not end of day). Winners: 11 Dec.
- Agent Vault and Self Agent ID tracks: each pays 1st $700 / 2nd $300. Judging: integration 30%, innovation 30%, a named user and a real job 25%, real use 15%.
- **Only Celo mainnet counts.** Each counted transaction needs our **attribution tag**, which is issued when we enroll. A tag can't be added later. Tool: `@celo/attribution-tags` (`toDataSuffix`, `verifyTx`).
- **ERC-8004 registration is required for every entry**, sent from the agent wallet listed on the entry.
- FAQ: "Signing in to a regular website through Agent Vault meets the track requirement". A card checkout is optional.
- Faucets (until 7 Dec): 0.25 CELO and 0.10 USD₮ per claim (see the hackathon page).

## Agent Vault (https://docs.agentvault.io)
- MCP, hosted (OAuth, no key): `claude mcp add --transport http agent-vault https://mcp.agentvault.io/mcp`. This is installed in `.mcp.json`.
- MCP, local, for Meno's backend: `npx -y --allow-remote=all https://app.agentvault.io/mcp/agentvault-mcp.tgz` with `SELF_AGENT_PAY_API_KEY` (`av_...`), `SELF_AGENT_PAY_PROXY_URL=wss://proxy.agentvault.io/v1` and `SELF_AGENT_PAY_API_URL=https://api.agentvault.io`.
- Tools we will use: `get_token_catalog`, `open_page`, `fill_login`, `click`, `wait_for_selector`, `observe_page`, `fill_checkout`, `get_session_outcome`, `close_session`, `pay_request` (x402 from the wallet `av_wallet_<userId>`), and `get_pending_result` (hosted).
- Meno only ever sees placeholder tokens such as `av_card_1_number_u7x2k`. They expire after 15 minutes.
- Limits: per transaction, day, week and 30 days, plus "wait for your yes above an amount". Pending reasons: `over_threshold`, `every_purchase`, `new_destination`. A blocked wallet payment shows "Refused: …" and nothing is paid.
- Wallet: Celo **mainnet**, holding USDC, USD₮ or USA₮. No CELO is needed for gas. It can only pay services sold on Buy (https://usebuy.ai).
- Sites shown as working: Booking.com, Hilton, IHG, Amtrak and others. **No airline is listed.**

## x402 fare data (real, on Celo)
- Buy marketplace: `POST https://gateway.usebuy.ai/v1/travel/flights/search`, **$0.023 per call**, body `{"origin","destination","date"}`, paid in USDC, USD₮ or USA₮ on Celo.
- Celo facilitator: https://api.x402.celo.org (Sepolia: https://api.x402.sepolia.celo.org).
- USD₮ on Celo: `0x48065fbBE25f71C9282ddf5e1cD6D6A887483D5e`. USDC: `0xcebA9300f2b948710d2653dD7B07f33A8B32118C`.
- At the $0.25/day app cap, Meno can make up to 10 checks a day. 1 USD₮ pays for about 43 checks.

## Self Agent ID (https://docs.self.xyz/docs/agent-id/overview/)
- SDK: `@selfxyz/agent-sdk`. Registration: `requestRegistration({ mode: 'linked', network, humanAddress, disclosures: { minimumAge, ofac, name: true, nationality: true } })` returns `session.deepLink`, a QR code, `waitForCompletion()` (polling) and `exportKey()`.
- Signing: `new SelfAgent({ privateKey, network }).fetch()` adds the `x-self-agent-address`, `-signature` and `-timestamp` headers. Verifier: `SelfAgentVerifier`.
- Status: `agent.getInfo()` returns `isVerified`, `hasHumanProof`, `isProofFresh` and `proofExpiresAt`. `getCredentials()` returns the disclosed name, which we use for the passenger-name match.
- Mainnet registry: `0xaC3DF9ABf80d0F5c020C06B04Cced27763355944`. Mainnet needs a **real** passport or ID. Testnet accepts mock passports only.
- MCPs (installed): Self Docs `https://mcp.self.xyz/mcp`, Self Agent ID `https://agent-api.self.xyz/api/mcp`, Self protocol `npx -y @selfxyz/self-mcp`.

## Documents Self supports
- Biometric passports (ICAO 9303) from many countries. **Nigeria (NG) and Qatar (QA) have full support.** Coverage map: https://map.self.xyz
- National ID cards: the docs name **EU ID cards** and **Aadhaar (India)**. There is no per-country ID-card list. Option B will show the ID card for EU countries and Aadhaar for India; every other country gets "Not available for your country yet - use your passport".
- Note: on ID cards and Aadhaar, the OFAC check (`ofac[0]`) is always false, so Meno must not require OFAC.

## ERC-8004 (https://docs.celo.org/build-on-celo/build-with-ai/8004)
- Mainnet Identity Registry `0x8004A169FB4a3325136EB29fA0ceB6D2e539a432`: call `register(string agentURI)` and read `agentId` from the `Registered` event.
- The registration JSON uses the type `https://eips.ethereum.org/EIPS/eip-8004#registration-v1` with `services`, `x402Support`, `active` and `registrations`.
- The sending address owns the NFT, so it must be the agent wallet named on the entry. Gas can be paid in USDC with `feeCurrency`.

## Open questions (to resolve with docs or tests)
1. The Agent Vault wallet keeps its own key. Can ERC-8004 `register()` be sent from it? If not, Meno uses a separate agent wallet for its identity, and Agent Vault pays the x402 calls.
2. Can `pay_request` carry our attribution suffix? x402 settlements are credited to the registered agent wallet even without a suffix (the Celo Builders skill says so).
3. Airline sign-in through Agent Vault is untested (no airline is listed). Booking.com Flights is the closest site that is confirmed to work.
