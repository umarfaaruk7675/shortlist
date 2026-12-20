/**
 * Pluggable LLM client.
 *
 * The only place in the codebase that talks to a model. Everything else —
 * matching, scoring, keyword coverage, gap detection — is deterministic and
 * needs no model at all, which is what lets the product keep working when
 * there is no key, no credit, or the free tier is exhausted.
 *
 * Providers are swapped with one environment variable. Most expose an
 * OpenAI-compatible endpoint, so they share a single code path; Anthropic has
 * its own shape and gets a small adapter. Nothing here is locked to a vendor.
 */

export type ProviderName = 'groq' | 'gemini' | 'openrouter' | 'cloudflare' | 'anthropic' | 'none';

interface ProviderConfig {
  baseUrl: string;
  envKey: string;
  defaultModel: string;
  /** OpenAI-compatible chat completions, or Anthropic's messages API. */
  dialect: 'openai' | 'anthropic';
  note: string;
}

export const PROVIDERS: Record<Exclude<ProviderName, 'none'>, ProviderConfig> = {
  groq: {
    baseUrl: 'https://api.groq.com/openai/v1',
    envKey: 'GROQ_API_KEY',
    // llama-3.1-8b-instant was shut down on 16 Aug 2026; Groq's recommended
    // replacement for quality work is gpt-oss-120b.
    defaultModel: 'openai/gpt-oss-120b',
    dialect: 'openai',
    note: 'Free tier, no card. Generous daily token budget and very fast.',
  },
  gemini: {
    baseUrl: 'https://generativelanguage.googleapis.com/v1beta/openai',
    envKey: 'GEMINI_API_KEY',
    defaultModel: 'gemini-2.5-flash',
    dialect: 'openai',
    note: 'Free tier, no card. Strongest free model; daily request cap.',
  },
  openrouter: {
    baseUrl: 'https://openrouter.ai/api/v1',
    envKey: 'OPENROUTER_API_KEY',
    defaultModel: 'meta-llama/llama-3.3-70b-instruct:free',
    dialect: 'openai',
    note: 'One key, many models. Free slots are tightly rate limited.',
  },
  cloudflare: {
    baseUrl: 'https://api.cloudflare.com/client/v4/accounts/ACCOUNT_ID/ai/v1',
    envKey: 'CLOUDFLARE_API_TOKEN',
    defaultModel: '@cf/meta/llama-3.1-8b-instruct',
    dialect: 'openai',
    note: 'Free daily allowance. Needs CLOUDFLARE_ACCOUNT_ID as well as the token.',
  },
  anthropic: {
    baseUrl: 'https://api.anthropic.com/v1',
    envKey: 'ANTHROPIC_API_KEY',
    defaultModel: 'claude-sonnet-4-5',
    dialect: 'anthropic',
    note: 'Paid, pay-as-you-go. Best quality for resume rewriting.',
  },
};

export interface CompletionResult {
  text: string;
  provider: ProviderName;
  model: string;
}

export class NoProviderError extends Error {
  constructor() {
    super('No LLM provider configured — tailoring skipped');
    this.name = 'NoProviderError';
  }
}

/**
 * Which provider to use, decided at call time rather than at import, so adding
 * a key takes effect without a redeploy.
 *
 * LLM_PROVIDER names one explicitly. Otherwise the first provider with a key
 * present wins, cheapest first — a free key should never sit unused while a
 * paid one is billed.
 */
export function resolveProvider(): ProviderName {
  const explicit = process.env.LLM_PROVIDER as ProviderName | undefined;
  if (explicit && explicit in PROVIDERS) {
    return process.env[PROVIDERS[explicit as Exclude<ProviderName, 'none'>].envKey]
      ? explicit
      : 'none';
  }

  const order: Array<Exclude<ProviderName, 'none'>> = [
    'groq', 'gemini', 'openrouter', 'cloudflare', 'anthropic',
  ];
  for (const name of order) {
    if (name === 'cloudflare' && !process.env.CLOUDFLARE_ACCOUNT_ID) continue;
    if (process.env[PROVIDERS[name].envKey]) return name;
  }
  return 'none';
}

export function isConfigured(): boolean {
  return resolveProvider() !== 'none';
}

async function callOpenAiCompatible(
  cfg: ProviderConfig, model: string, prompt: string, maxTokens: number, signal: AbortSignal, retried = false
): Promise<string> {
  const base = cfg.baseUrl.replace('ACCOUNT_ID', encodeURIComponent(process.env.CLOUDFLARE_ACCOUNT_ID ?? ''));
  const res = await fetch(`${base}/chat/completions`, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      authorization: `Bearer ${process.env[cfg.envKey]}`,
    },
    body: JSON.stringify({
      model,
      temperature: 0.3,
      messages: [{ role: 'user', content: prompt }],
      // gpt-oss models reason before answering and those tokens count against
      // the limit: keep reasoning short, leave it out of the reply, and give
      // the answer room so a resume is not cut off.
      ...(/gpt-oss/.test(model)
        ? { max_tokens: maxTokens + 1500, reasoning_effort: 'low', include_reasoning: false }
        : { max_tokens: maxTokens }),
    }),
    signal,
  });

  if (res.status === 429 && !retried) {
    // Free tiers cap tokens per minute. Wait as long as the provider asks
    // (capped) and try once more instead of giving up on the rewrite.
    const body = await res.text();
    const hinted = Number(res.headers.get('retry-after')) || Number(body.match(/try again in ([\d.]+)s/i)?.[1]);
    const waitMs = Math.min(45_000, Math.max(2_000, Number.isFinite(hinted) && hinted > 0 ? hinted * 1000 + 500 : 20_000));
    await new Promise((r) => setTimeout(r, waitMs));
    return callOpenAiCompatible(cfg, model, prompt, maxTokens, signal, true);
  }
  if (!res.ok) {
    throw new Error(`${cfg.envKey.split('_')[0]} returned ${res.status}: ${(await res.text()).slice(0, 200)}`);
  }
  const data = await res.json();
  return data?.choices?.[0]?.message?.content ?? '';
}

async function callAnthropic(
  cfg: ProviderConfig, model: string, prompt: string, maxTokens: number, signal: AbortSignal
): Promise<string> {
  const res = await fetch(`${cfg.baseUrl}/messages`, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      'x-api-key': process.env[cfg.envKey]!,
      'anthropic-version': '2023-06-01',
    },
    body: JSON.stringify({
      model,
      max_tokens: maxTokens,
      temperature: 0.3,
      messages: [{ role: 'user', content: prompt }],
    }),
    signal,
  });

  if (!res.ok) {
    throw new Error(`Anthropic returned ${res.status}: ${(await res.text()).slice(0, 200)}`);
  }
  const data = await res.json();
  return Array.isArray(data?.content)
    ? data.content.filter((b: { type?: string }) => b?.type === 'text').map((b: { text?: string }) => b.text ?? '').join('')
    : '';
}

export async function complete(
  prompt: string,
  opts: { maxTokens?: number; timeoutMs?: number } = {}
): Promise<CompletionResult> {
  const provider = resolveProvider();
  if (provider === 'none') throw new NoProviderError();

  const cfg = PROVIDERS[provider as Exclude<ProviderName, 'none'>];
  const model = process.env.LLM_MODEL || cfg.defaultModel;

  const ctl = new AbortController();
  // Room for one rate-limit wait (up to 45s) plus the retried call.
  const timer = setTimeout(() => ctl.abort(), opts.timeoutMs ?? 120_000);
  try {
    const text = cfg.dialect === 'anthropic'
      ? await callAnthropic(cfg, model, prompt, opts.maxTokens ?? 2048, ctl.signal)
      : await callOpenAiCompatible(cfg, model, prompt, opts.maxTokens ?? 2048, ctl.signal);
    return { text, provider, model };
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Tailoring is an enhancement, never a dependency. A provider that is missing,
 * rate limited or simply down must degrade to sending the resume as written —
 * not block the application. The caller gets null and carries on.
 */
export async function completeOrNull(
  prompt: string,
  opts: { maxTokens?: number; timeoutMs?: number } = {}
): Promise<CompletionResult | null> {
  try {
    return await complete(prompt, opts);
  } catch (err) {
    if (err instanceof NoProviderError) return null;
    console.error('LLM call failed, continuing without tailoring:', err instanceof Error ? err.message : err);
    return null;
  }
}
