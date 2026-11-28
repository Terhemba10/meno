# One-place onboarding: what the Agent Vault docs allow (read 28 Nov 2026)

Sources: https://docs.agentvault.io (llms.txt, mcp/setup, mcp/tool-reference, reference/token-catalog, reference/http-api, reference/webhooks, dashboard/*), https://mcp.agentvault.io/skill.md, and the OAuth metadata at https://mcp.agentvault.io/.well-known/oauth-authorization-server.

## OAuth (each Meno user connects their own account)
- Authorization server `https://auth.agentvault.io`. Dynamic client registration endpoint `/oauth2/register`. PKCE S256 only. Grants: `authorization_code`, `refresh_token`, device code, token exchange. Scopes: `openid email profile offline_access`.
- The resource is `https://mcp.agentvault.io/mcp` (streamable HTTP, Bearer token in the header).
- **Not documented:** whether a third-party *web* app may register its own `redirect_uri` (the docs only show CLI callbacks on 127.0.0.1), and how long tokens live. Plan: try DCR with our callback in Phase 4. If it's refused, use the device-code flow (also advertised).
- After sign-in, the user must choose access on **Connected apps**. Until then, every tool returns `access_not_chosen`. There's no event for this, so Meno polls `get_token_catalog`.
- REST (`api.agentvault.io/v1/...`) is documented only with `av_` API keys, not with OAuth tokens. Meno therefore uses the hosted MCP with each user's OAuth token.

## Step by step

| Step | Detectable? | How |
| --- | --- | --- |
| Agent Vault connected | Yes | OAuth done, then `get_token_catalog` returns data (not `access_not_chosen`). |
| Card added | Yes | `get_token_catalog` → `cards[]` (brand, last4, expiry). No number or CVV is ever returned. |
| Add-card flow inside Meno | **No** | Dashboard only: Vault → Cards → Add card. No embed and no API. Meno opens it in a popup. |
| Card limits (per transaction, confirm-above, day, week, month) | **No** | Dashboard only (Workspace → Agent cards). No read API, so the user confirms this step. Plus-plan webhooks (`limit_threshold`, `auto_pause`, `approval_required`) only report events. |
| Booking-site login | Yes | `get_token_catalog` → `logins[]` (label, website). Can also be created with `create_login` + owner approval. |
| Wallet set up | Partly | `get_token_catalog` → `wallets[]` present (`av_wallet_<userId>`). If it's absent, `walletNote` says why. |
| Wallet **address** | **No** | Dashboard only (Vault → Wallet → Address). See the decision below. |
| Wallet **balance** | No (from Agent Vault) | The dashboard has it. Once Meno knows the address, it can read the balance itself from Celo (public `balanceOf`). |
| Approval pending / denied / timed out | Yes | Hosted MCP: `pending` + `get_pending_result`. Errors `approval_denied` / `approval_timeout`. |
| Per-request approval link | No | Agent Vault emails a one-time link and shows a dashboard banner. Meno links to the dashboard. |

## Decision needed: the wallet address
Agent Vault doesn't give apps the wallet address, so Meno can't show the QR code or the live balance on its own. Options:
1. **The user pastes the address once.** It's public, not a secret. Meno then shows the QR and copy button and reads the live balance from Celo.
2. **Learn it from the first payment.** Read the payer address from the first x402 settlement on Celoscan. But the wallet must already hold funds, so this can't help with funding.
3. Leave the QR to Agent Vault's dashboard (its Receive button) and show the balance only after option 2.

Recommended: option 1, with option 2 as an automatic cross-check.
