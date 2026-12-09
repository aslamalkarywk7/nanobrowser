# Provider Compatibility Report

Verified 2026-12-08 against official vendor docs + live probes (bad-key requests:
401 = endpoint exists and auth is reached; 403 = gateway rejection). Statuses:
PASS = tested live · FAIL = confirmed failure · WARNING = potential issue ·
NOT TESTED = needs a valid key · NOT SUPPORTED = provider lacks the capability.
Never PASS without a real successful response.

## Native kinds (`src/llm/providers.ts` → `createModel`)

| Provider (kind) | Base URL | Auth | Models list | Chat / Streaming / Tools | Browser / Origin | Docs |
|---|---|---|---|---|---|---|
| Anthropic (`anthropic`) | `https://api.anthropic.com/v1` ✅ | `x-api-key` (legacy-valid; Bearer now primary) ⚠️ | `GET /v1/models?limit=100` ✅ (paginate `after_id` >100) | Messages API ✅ SDK | Needs `anthropic-dangerous-direct-browser-access: true` ✅ (in code) | platform.claude.com/docs/en/api |
| OpenAI (`openai`) | `https://api.openai.com/v1` ✅ | Bearer ✅ | `GET /v1/models` ✅ | Responses API (`.responses()`) ✅, `store:false` ✅ | No browser header; keys in client = accepted risk 🔴 | developers.openai.com/api |
| Google Gemini (`gemini`) | `https://generativelanguage.googleapis.com/v1beta` ✅ | `x-goog-api-key` ✅ | `GET /v1beta/models` ✅ (`pageSize` unverified) | streamGenerateContent + function calling ✅ | ⚠️ Unrestricted standard keys rejected since 2026-05-28 transition | ai.google.dev/gemini-api |
| AWS Bedrock (`bedrock`) | `https://bedrock-runtime.{region}.amazonaws.com` ✅ | Bearer API key OR `accessId:secret:session` SigV4 ✅ | ListFoundationModels/Profiles — **UNVERIFIED** (control-plane Bearer acceptance unconfirmed) ⚠️ | Converse/ConverseStream + toolConfig ✅ | ⚠️ Short-term keys region-scoped | docs.aws.amazon.com/bedrock |
| OpenRouter (`openrouter`, reference) | `https://openrouter.ai/api/v1` (fixed) ✅ | Bearer ✅ | `GET /api/v1/models` ✅ live 200 | Chat completions, streaming, tools ✅ | Accepts browser Origin, CORS `*` ✅ — known working | openrouter.ai/docs |
| Ollama (`ollama`, local) | `http://localhost:11434/v1` ✅ | none | `GET /api/tags` ✅ live 200 (native) | OpenAI-compat `/v1` ✅ | Needs `OLLAMA_ORIGINS=chrome-extension://*` for extension Origin ⚠️ | docs.ollama.com |
| LM Studio (`lmstudio`, local) | `http://localhost:1234/v1` ✅ | none | `GET /v1/models`, `/api/v0/models` ✅ | OpenAI-compat ✅ | CORS toggle in LM Studio needed ⚠️ | lmstudio.ai/docs |

## Presets (`openai-compatible`, `src/options/ProvidersSection.tsx` PRESETS)

All presets share one code path (`POST {base}/chat/completions`, `GET {base}/models`,
`Authorization: Bearer <key>`, `openai.chat()`). Live probe = GET /models with invalid
key, ± `Origin: chrome-extension://…`: 401 = endpoint+auth stage OK; 200 = public list.

| Preset | Base URL (code) | Official verdict | Live probe | Notes |
|---|---|---|---|---|
| xAI Grok | `https://api.x.ai/v1` | ✅ VERIFIED | 400 both (key-error body, endpoint alive) | `docs.x.ai` → `docs.grok.com` |
| DeepSeek | `https://api.deepseek.com/v1` | ⚠️ Docs: `base_url=https://api.deepseek.com` (no `/v1`); **live: `/v1/*` also 401-auth** → works, non-canonical | 401 both | Keep `/v1`; prefer canonical if observed failing |
| Mistral | `https://api.mistral.ai/v1` | ✅ VERIFIED | 401 both | Inference Bearer (Admin uses `x-api-key` at `/v1/admin`) |
| Groq | `https://api.groq.com/openai/v1` | ✅ VERIFIED | 401 both | |
| Cerebras | `https://api.cerebras.ai/v1` | ✅ VERIFIED | 401 both | |
| Together | `https://api.together.xyz/v1` | ⚠️ Docs now `api.together.ai/v1`; **live: `.xyz` also 401-auth** (legacy alias alive) | 401 both | Prefer `.ai` for new cards; `.xyz` not broken |
| Fireworks | `https://api.fireworks.ai/inference/v1` | ✅ VERIFIED (chat) | 401 both | ⚠️ `/models` on inference host undocumented; official list is account-scoped `GET /v1/accounts/{id}/models` |
| SambaNova | `https://api.sambanova.ai/v1` | ✅ VERIFIED | **200 both (public list, invalid key still 200)** | Unknown params → 400 on SambaCloud |
| Cohere compat | `https://api.cohere.com/compatibility/v1` | ⚠️ OFFICIAL DOCS NOT FOUND (v2 restructure; 404s) | 401 both | Endpoint alive; cannot verify officially |
| Hugging Face | `https://router.huggingface.co/v1` | ✅ VERIFIED | **200 both** | Public catalog; chat still needs token |
| SiliconFlow | `https://api.siliconflow.cn/v1` | ✅ VERIFIED (chat, SDK-implied) | 401 both | CN endpoint |
| Chutes | `https://llm.chutes.ai/v1` | ✅ VERIFIED | 401 both | |
| DeepInfra | `https://api.deepinfra.com/v1/openai` | ✅ VERIFIED | 401 both | |
| Hyperbolic | `https://api.hyperbolic.xyz/v1` | ⚠️ UNVERIFIED (docs JS-shell) | 401 both | Endpoint alive; docs unverifiable |
| Qwen Cloud | `https://dashscope-intl.aliyuncs.com/compatible-mode/v1` | ⚠️ Docs now workspace host `{ws}.ap-southeast-1.maas.aliyuncs.com/compatible-mode/v1`; legacy host live 401 | 401 both | Prefer workspace host for new cards |
| TokenRouter | `https://api.tokenrouter.com/v1` | ⚠️ OFFICIAL DOCS NOT FOUND for exact base | **401 no-Origin / 403 +Origin** | Gateway rejects any Origin; fixed in-extension by ruleset (below) |

## Confirmed findings & fixes

1. **TokenRouter 403 (FIXED, this fork):** gateway 403s every non-empty `Origin`
   (extension or web), before auth; no CORS headers, preflight 403. OpenRouter by
   contrast returns CORS `*` and accepts extension origins. Fix:
   `public/rulesets/tokenrouter.json` + `declarativeNetRequest` permission +
   `TOKENROUTER_RULESET` (`src/ui/manifest-permissions.ts`, `wxt.config.ts`) —
   removes `Origin` only for `api.tokenrouter.com`. No proxy, no generic-path change.
2. **Blank error text (FIXED):** TokenRouter error bodies (`{error:{code,message,type}}`)
   produced an empty SDK message → UI showed `model: ` only. `errorText()`
   (`src/llm/errors.ts`) now falls back to body/status.
3. **Anthropic `anthropic-version: 2023-06-01` (WARNING, annotated in code):**
   still authenticates (live 401 with bad key = accepted format), but stale vs
   current docs (`2026-10-21`); bump after checking the versioning page. CLI probe
   must not be read as "OpenAI-style models at Anthropic" — endpoint is correct.
4. **Gemini key-type transition (WARNING):** header format correct; unrestricted
   standard keys may be rejected per Google's 2026 guidance. Use auth keys.
5. **Bedrock models-list (WARNING/UNVERIFIED):** runtime Converse verified; whether
   Bearer API keys work on control-plane List* calls is unconfirmed — SigV4 is safe.
6. **Fireworks model discovery (WARNING):** inference-host `/models` works live
   (401 stage) but is undocumented; official list is account-scoped. Fallback:
   manual model entry (already supported via Add).
7. **Dependency (WARNING):** `pnpm audit` — 1 high: `ws` (via `puppeteer-core`)
   GHSA-37g9-w4hp, patched ≥8.23.0. Dev/test-only path; bump when convenient.
8. **Catalogue freshness (WARNING):** model rows checked `2026-10-10`; local-family
   rows marked UNCHECKED by design. Re-verify against live `/models` periodically.

## Security audit

- Keys live in `chrome.storage` (`nb.keys`, `src/store/settings.ts:144`); read only
  to build the client (`src/extension/models.ts:47`). Never hardcoded, never logged.
- Bedrock error bodies redacted (`redactingFetch`); no `console.log` of keys/bodies.
- Client-side keys are an accepted extension risk for every cloud provider (official
  docs advise server-side keys) — documented, not a protocol defect.
- Voice (`src/llm/transcribe.ts`): OpenAI/Gemini transcription with the user's key.
  Search (`src/agent/search-api.ts`): Tavily/Brave Bearer, 20s timeout, results treated
  as untrusted. MCP: user-configured servers only.

## Adding a provider

1. Native-SDK kind → add a `createModel` case (see Anthropic/OpenAI patterns).
2. OpenAI-compatible → add a PRESETS entry (id/label/baseUrl/keyUrl/models); reuse
   `listModels`/`readModelInfo`/`streamTurn` unchanged. Verify baseUrl live (401 stage)
   and probe ±Origin for gateway rejection before shipping.
3. Run `pnpm test` + `pnpm type-check`; add a `providers.test.ts` case if headers differ.
