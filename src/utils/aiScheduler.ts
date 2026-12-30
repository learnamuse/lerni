import {
  BujoEntry,
  BujoType,
  Habit,
  TimeBucket,
  FocusSession,
  UserPreferences,
  EnergyLevel,
  DayPlan,
  ScheduleBlock,
  Chronotype,
  PlanningPace,
  SensoryState,
  SchedulingConstraint,
  AiProvider,
  SpaceItem,
  DEFAULT_OPENROUTER_MODEL,
  DEFAULT_CUSTOM_OPENAI_BASE_URL,
  DEFAULT_CUSTOM_OPENAI_MODEL,
  isLocalEndpoint,
  isSafeAiEndpointUrl,
  isHabitActiveOnDate,
  Language,
} from '../types';
import { formatDateDisplay, getTodayKey, shiftDate } from './dateUtils';
import { DEFAULT_LOCALE, getLocaleMeta, translate } from '../locales';

export interface GenerateScheduleParams {
  targetDate: string;
  entries: BujoEntry[];
  habits: Habit[];
  focusSessions: FocusSession[];
  prefs: UserPreferences;
  chronotype?: Chronotype;
  pace?: PlanningPace;
  schedulingConstraint?: SchedulingConstraint;
  customInstructions?: string;
  dayStartTime?: string;
  dayEndTime?: string;
  includeBacklog?: boolean;
  includeStarterSteps?: boolean;
}

export type AiResponseErrorCode =
  | 'EMPTY_RESPONSE'
  | 'CORRUPTED_RESPONSE'
  | 'TOKEN_LIMIT'
  | 'CONTENT_FILTER'
  | 'RATE_LIMIT'
  | 'REFUSAL';

export class AiResponseError extends Error {
  code: AiResponseErrorCode;

  constructor(code: AiResponseErrorCode, message: string) {
    super(message);
    this.name = 'AiResponseError';
    this.code = code;
  }
}

export interface OptimizationResult {
  plan: DayPlan;
  isAiGenerated: boolean;
  source: 'openrouter' | 'custom';
  message?: string;
}

export interface OpenAiCompatibleCallOptions {
  baseUrl?: string;
  apiKey?: string;
  model?: string;
  apiVersion?: string;
  systemInstruction?: string;
  userPrompt: string;
  expectJson?: boolean;
  preferJsonKey?: string;
  extraHeaders?: Record<string, string>;
}

const MAX_CHATBOT_IMPORT_CHARS = 200_000;
const DANGEROUS_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

function hasUsableJsonKey(parsed: Record<string, unknown>, key: string): boolean {
  if (!Object.prototype.hasOwnProperty.call(parsed, key)) return false;
  const value = parsed[key];
  if (typeof value === 'string') return value.trim().length > 0;
  if (Array.isArray(value)) return value.length > 0;
  return value !== null && value !== undefined;
}

function extractFirstValidJsonObject(text: string, preferKey?: string, pickLast = false): string | null {
  const candidates: string[] = [];
  let inString = false;
  let escapeNext = false;
  let depth = 0;
  let start = -1;

  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (escapeNext) {
      escapeNext = false;
      continue;
    }
    if (inString) {
      if (ch === '\\') {
        escapeNext = true;
      } else if (ch === '"') {
        inString = false;
      }
      continue;
    }
    if (ch === '"') {
      inString = true;
      continue;
    }
    if (ch === '{') {
      if (depth === 0) start = i;
      depth += 1;
    } else if (ch === '}' && depth > 0) {
      depth -= 1;
      if (depth === 0 && start !== -1) {
        candidates.push(text.slice(start, i + 1));
        start = -1;
      }
    }
  }

  const ordered = pickLast ? [...candidates].reverse() : candidates;
  let fallbackValid: string | null = null;
  for (const candidate of ordered) {
    try {
      const parsed = JSON.parse(candidate);
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        if (preferKey && hasUsableJsonKey(parsed as Record<string, unknown>, preferKey)) {
          return candidate;
        }
        if (fallbackValid === null) fallbackValid = candidate;
      }
    } catch {
      // Keep scanning subsequent balanced brace candidates
    }
  }
  return fallbackValid;
}

function stripDangerousKeys<T>(input: T): T {
  if (Array.isArray(input)) {
    return input.map((item) => stripDangerousKeys(item)) as unknown as T;
  }
  if (input !== null && typeof input === 'object') {
    const cleanObj: Record<string, unknown> = {};
    for (const [key, value] of Object.entries(input as Record<string, unknown>)) {
      if (DANGEROUS_KEYS.has(key)) continue;
      cleanObj[key] = stripDangerousKeys(value);
    }
    return cleanObj as T;
  }
  return input;
}

function isOpenRouterHostname(hostname: string): boolean {
  const lower = hostname.toLowerCase();
  return lower === 'openrouter.ai' || lower.endsWith('.openrouter.ai');
}

function normalizeApiKey(rawKey?: string): string {
  return (rawKey || '')
    .trim()
    .replace(/^(?:authorization\s*:\s*)?bearer\s+/i, '')
    .trim();
}

export function normalizeOpenAiEndpoint(baseUrl?: string, apiVersion?: string): string {
  const raw = (baseUrl || '').trim() || DEFAULT_CUSTOM_OPENAI_BASE_URL;
  if (!isSafeAiEndpointUrl(raw)) {
    throw new Error(
      'Invalid or insecure AI endpoint URL. Remote endpoints must use HTTPS; HTTP is only allowed for localhost/local network endpoints.'
    );
  }

  const parsed = new URL(raw);
  const openRouter = isOpenRouterHostname(parsed.hostname);
  if (openRouter && parsed.hostname.toLowerCase() === 'www.openrouter.ai') {
    parsed.hostname = 'openrouter.ai';
  }

  let pathname = parsed.pathname.replace(/\/+$/, '');
  if (openRouter && (pathname === '' || pathname === '/api')) {
    pathname = '/api/v1/chat/completions';
  } else if (!pathname.endsWith('/chat/completions')) {
    pathname = `${pathname}/chat/completions`;
  }
  parsed.pathname = pathname;

  if (!openRouter && apiVersion && apiVersion.trim() && !parsed.searchParams.has('api-version')) {
    parsed.searchParams.set('api-version', apiVersion.trim());
  }

  return parsed.toString();
}

function stripThinkBlocks(text: string): string {
  return text
    .replace(/<(think|thought|reasoning)>[\s\S]*?<\/\1>/gi, '')
    .replace(/<(think|thought|reasoning)>[\s\S]*$/gi, '')
    .trim();
}

// Unified caller for ANY OpenAI-compatible endpoint (Ollama, LM Studio, Groq, DeepSeek, Together, Mistral, OpenAI, Azure, etc.)
export async function callOpenAiCompatible({
  baseUrl,
  apiKey,
  model,
  apiVersion,
  systemInstruction,
  userPrompt,
  expectJson = false,
  preferJsonKey,
  extraHeaders = {},
}: OpenAiCompatibleCallOptions): Promise<string> {
  const endpoint = normalizeOpenAiEndpoint(baseUrl, apiVersion);
  const parsedUrl = new URL(endpoint);
  const hostname = parsedUrl.hostname.toLowerCase();
  const cleanKey = normalizeApiKey(apiKey);
  const cleanModel = model?.trim() || DEFAULT_CUSTOM_OPENAI_MODEL;
  const isOpenRouter = isOpenRouterHostname(hostname);

  if (isOpenRouter && !cleanKey) {
    throw new Error('No OpenRouter API key provided. Please enter your API key.');
  }

  const messages: Array<{ role: string; content: string }> = [];
  if (systemInstruction) {
    messages.push({ role: 'system', content: systemInstruction });
  }
  messages.push({ role: 'user', content: userPrompt });

  const safeExtraHeaders: Record<string, string> = {};
  for (const [k, v] of Object.entries(extraHeaders)) {
    const lower = k.toLowerCase();
    if (lower === 'authorization' || lower === 'api-key' || lower === 'host' || lower === 'content-type') {
      continue;
    }
    safeExtraHeaders[k] = v;
  }

  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...safeExtraHeaders,
  };

  const isAzureEndpoint =
    hostname.endsWith('.openai.azure.com') ||
    hostname.endsWith('.cognitiveservices.azure.com') ||
    (!isOpenRouter && Boolean(apiVersion?.trim()));

  if (cleanKey) {
    if (isAzureEndpoint) {
      headers['api-key'] = cleanKey; // Azure OpenAI requires api-key
    } else {
      headers['Authorization'] = `Bearer ${cleanKey}`;
    }
  }

  if (isOpenRouter) {
    if (typeof window !== 'undefined' && window.location?.origin) {
      headers['HTTP-Referer'] = window.location.origin;
    }
    headers['X-Title'] = 'Lerni Focus & Executive Function Companion';
  }

  const payload: any = {
    model: cleanModel,
    messages,
  };

  if (expectJson) {
    payload.response_format = { type: 'json_object' };
  }
  // OpenRouter Nemotron models reason by default; skip that on first try so JSON output stays fast.
  if (isOpenRouter && cleanModel.startsWith('nvidia/nemotron')) {
    payload.reasoning = { enabled: false };
  }

  const deadlineAt = Date.now() + 75_000;
  const getRemainingMs = () => Math.max(0, deadlineAt - Date.now());
  const createSignal = () => {
    const timeoutMs = Math.min(60_000, Math.max(1_000, getRemainingMs()));
    return typeof AbortSignal !== 'undefined' && typeof AbortSignal.timeout === 'function'
      ? AbortSignal.timeout(timeoutMs)
      : undefined;
  };

  const flattenContentParts = (content: unknown, includeReasoningParts = false): string => {
    if (typeof content === 'string') return content.trim();
    if (!Array.isArray(content)) return '';
    const chunks: string[] = [];
    for (const part of content) {
      if (typeof part === 'string') {
        if (part.trim()) chunks.push(part);
        continue;
      }
      if (!part || typeof part !== 'object') continue;
      const record = part as Record<string, unknown>;
      const partType = typeof record.type === 'string' ? record.type.toLowerCase() : '';
      if (
        !includeReasoningParts &&
        (partType === 'thinking' || partType === 'reasoning' || partType === 'redacted_thinking')
      ) {
        continue;
      }
      if (typeof record.text === 'string' && record.text.trim()) {
        chunks.push(record.text);
      } else if (typeof record.content === 'string' && record.content.trim()) {
        chunks.push(record.content);
      } else if (Array.isArray(record.content)) {
        const nested = flattenContentParts(record.content, includeReasoningParts);
        if (nested) chunks.push(nested);
      }
    }
    return chunks.join('\n').trim();
  };

  const flattenReasoningDetails = (details: unknown): string => {
    if (!Array.isArray(details)) return '';
    const chunks: string[] = [];
    for (const item of details) {
      if (typeof item === 'string') {
        if (item.trim()) chunks.push(item);
        continue;
      }
      if (!item || typeof item !== 'object') continue;
      const record = item as Record<string, unknown>;
      if (typeof record.text === 'string' && record.text.trim()) {
        chunks.push(record.text);
      } else if (typeof record.summary === 'string' && record.summary.trim()) {
        chunks.push(record.summary);
      } else if (typeof record.content === 'string' && record.content.trim()) {
        chunks.push(record.content);
      }
    }
    return chunks.join('\n').trim();
  };

  const extractReasoningText = (choice: any, message: any): string =>
    [
      typeof message?.reasoning === 'string' ? message.reasoning : '',
      typeof message?.reasoning_content === 'string' ? message.reasoning_content : '',
      typeof message?.thinking === 'string' ? message.thinking : '',
      typeof choice?.reasoning === 'string' ? choice.reasoning : '',
      typeof choice?.reasoning_content === 'string' ? choice.reasoning_content : '',
      typeof choice?.thinking === 'string' ? choice.thinking : '',
      flattenReasoningDetails(message?.reasoning_details),
    ]
      .filter(Boolean)
      .join('\n')
      .trim();

  const extractJsonString = (text: string, pickLast = false): string | null => {
    const withoutThink = stripThinkBlocks(text);
    const orderedSources = withoutThink && withoutThink !== text ? [withoutThink, text] : [text];
    for (const source of orderedSources) {
      const fenced = source.match(/```(?:json)?\s*([\s\S]*?)\s*```/i);
      const candidate = fenced?.[1]?.trim() || source.trim();
      const extracted = extractFirstValidJsonObject(candidate, preferJsonKey, pickLast);
      if (extracted) return extracted;
    }
    return null;
  };

  const hasJsonKey = (jsonText: string, key?: string): boolean => {
    if (!key) return true;
    try {
      const parsed = JSON.parse(jsonText);
      return Boolean(
        parsed &&
          typeof parsed === 'object' &&
          !Array.isArray(parsed) &&
          hasUsableJsonKey(parsed as Record<string, unknown>, key)
      );
    } catch {
      return false;
    }
  };

  const extractFinalAnswerText = (data: any): string => {
    const choice = data?.choices?.[0];
    const message = choice?.message;
    const candidates: string[] = [
      flattenContentParts(message?.content, false),
      flattenContentParts(choice?.delta?.content, false),
      typeof choice?.text === 'string' ? choice.text.trim() : '',
      typeof data?.output_text === 'string' ? data.output_text.trim() : '',
      Array.isArray(data?.output) ? flattenContentParts(data.output, false) : '',
      Array.isArray(data?.content) ? flattenContentParts(data.content, false) : '',
      typeof data?.response === 'string' ? data.response.trim() : '',
    ];

    for (const raw of candidates) {
      if (!raw) continue;
      const cleaned = stripThinkBlocks(raw);
      if (cleaned) return cleaned;
      if (!expectJson) return raw;
    }
    return '';
  };

  const extractRawText = (data: any): { text: string; hasValidJson: boolean } => {
    const choice = data?.choices?.[0];
    const message = choice?.message;
    const finalAnswer = extractFinalAnswerText(data);

    if (!expectJson) {
      return { text: finalAnswer, hasValidJson: false };
    }

    const finalJson = finalAnswer ? extractJsonString(finalAnswer, false) : null;
    if (finalJson && hasJsonKey(finalJson, preferJsonKey)) {
      return { text: finalJson, hasValidJson: true };
    }

    const reasoningFallback = [
      extractReasoningText(choice, message),
      flattenContentParts(message?.content, true),
    ]
      .filter(Boolean)
      .join('\n');
    const reasoningJson = reasoningFallback ? extractJsonString(reasoningFallback, true) : null;

    if (reasoningJson && hasJsonKey(reasoningJson, preferJsonKey)) {
      return { text: reasoningJson, hasValidJson: true };
    }
    return { text: finalAnswer || finalJson || reasoningJson || '', hasValidJson: false };
  };

  const getStopClassification = (data: any): 'refusal' | 'content_filter' | 'token_limit' | null => {
    const choice = data?.choices?.[0];
    const refusal = typeof choice?.message?.refusal === 'string' ? choice.message.refusal.trim() : '';
    const finishReason = typeof choice?.finish_reason === 'string' ? choice.finish_reason.toLowerCase() : '';
    const stopReason = typeof data?.stop_reason === 'string' ? data.stop_reason.toLowerCase() : '';
    const status = typeof data?.status === 'string' ? data.status.toLowerCase() : '';
    const incompleteReason =
      typeof data?.incomplete_details?.reason === 'string'
        ? data.incomplete_details.reason.toLowerCase()
        : '';

    if (refusal || stopReason === 'refusal') return 'refusal';
    if (
      finishReason === 'content_filter' ||
      finishReason === 'safety' ||
      finishReason === 'recitation' ||
      finishReason === 'blocklist' ||
      incompleteReason === 'content_filter'
    ) {
      return 'content_filter';
    }
    if (
      finishReason === 'length' ||
      finishReason === 'max_tokens' ||
      finishReason === 'max_output_tokens' ||
      stopReason === 'max_tokens' ||
      (status === 'incomplete' && incompleteReason === 'max_output_tokens')
    ) {
      return 'token_limit';
    }
    return null;
  };

  const hasRefusalOrFilter = (data: any): boolean => {
    const cls = getStopClassification(data);
    return cls === 'refusal' || cls === 'content_filter';
  };

  const hasStrongDiagnostic = (data: any): boolean => getStopClassification(data) !== null;

  const hasReasoningOutput = (data: any): boolean => {
    const choice = data?.choices?.[0];
    const usage = data?.usage;
    const reasoningTokens = Number(
      usage?.completion_tokens_details?.reasoning_tokens ??
        usage?.output_tokens_details?.reasoning_tokens ??
        usage?.reasoning_tokens
    );
    const content = choice?.message?.content;
    const hasReasoningPart =
      Array.isArray(content) &&
      content.some((part: any) => {
        const type = typeof part?.type === 'string' ? part.type.toLowerCase() : '';
        return type === 'thinking' || type === 'reasoning' || type === 'redacted_thinking';
      });
    return (
      Boolean(extractReasoningText(choice, choice?.message)) ||
      (Number.isFinite(reasoningTokens) && reasoningTokens > 0) ||
      hasReasoningPart
    );
  };

  const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));
  const parseRetryAfterMs = (response: Response): number | null => {
    const raw = response.headers.get('retry-after')?.trim();
    if (!raw) return null;
    const seconds = Number(raw);
    if (Number.isFinite(seconds)) return Math.max(0, seconds * 1000);
    const dateMs = Date.parse(raw);
    return Number.isFinite(dateMs) ? Math.max(0, dateMs - Date.now()) : null;
  };

  const postCompletion = async (bodyPayload: Record<string, unknown>): Promise<Response> => {
    for (let attempt = 0; ; attempt += 1) {
      let response: Response;
      try {
        response = await fetch(endpoint, {
          method: 'POST',
          headers,
          body: JSON.stringify(bodyPayload),
          signal: createSignal(),
        });
      } catch (networkErr: any) {
        if (isLocalEndpoint(endpoint)) {
          throw new Error(
            `Could not connect to local model at ${parsedUrl.origin}. Make sure your local server (Ollama, LM Studio, etc.) is running and CORS allows connections.`
          );
        }
        throw new Error(
          `Network error calling AI endpoint (${parsedUrl.origin}): ${networkErr?.message || 'Request failed'}`
        );
      }

      if (response.status !== 429) return response;

      const retryAfterMs = parseRetryAfterMs(response);
      const waitMs = Math.max(500, retryAfterMs ?? 2_000 * (attempt + 1));
      if (attempt >= 2 || waitMs > 10_000 || waitMs + 4_000 > getRemainingMs()) {
        const waitHint =
          retryAfterMs !== null
            ? ` Try again in about ${Math.max(1, Math.ceil(retryAfterMs / 1000))}s.`
            : ' Wait a moment and try again.';
        throw new AiResponseError(
          'RATE_LIMIT',
          `${isOpenRouter ? 'OpenRouter' : 'AI provider'} rate limit reached (429).${waitHint}`
        );
      }
      await sleep(waitMs);
    }
  };

  const postCompletionSoft = async (bodyPayload: Record<string, unknown>): Promise<Response | null> => {
    try {
      return await postCompletion(bodyPayload);
    } catch (err) {
      if (err instanceof AiResponseError && err.code === 'RATE_LIMIT') throw err;
      return null;
    }
  };

  const needsRetry = (extracted: { text: string; hasValidJson: boolean }, currentData: any): boolean =>
    !hasRefusalOrFilter(currentData) && (!extracted.text || (expectJson && !extracted.hasValidJson));

  const getReasoningFallbackPatches = (): Array<Record<string, unknown>> => {
    if (isOpenRouter) {
      return [
        { reasoning: { enabled: false } },
        { reasoning: { effort: 'low' } },
      ];
    }
    if (isLocalEndpoint(endpoint) || hostname.includes('nvidia.com')) {
      return [
        { chat_template_kwargs: { enable_thinking: false } },
        { reasoning_effort: 'low' },
      ];
    }
    return [
      { reasoning_effort: 'low' },
      { chat_template_kwargs: { enable_thinking: false } },
    ];
  };

  let response = await postCompletion(payload);

  // Some providers/models reject response_format (400/422) when json_object mode is active.
  if (
    !response.ok &&
    (response.status === 400 || response.status === 422) &&
    expectJson &&
    payload.response_format &&
    getRemainingMs() >= 4_000
  ) {
    delete payload.response_format;
    const retry = await postCompletionSoft(payload);
    if (retry) {
      response = retry;
    }
  }

  let data: any = await response.json().catch(() => ({}));
  if (!response.ok) {
    const errMsg = data?.error?.message || data?.message || `AI API error (${response.status})`;
    throw new Error(errMsg);
  }

  let extracted = extractRawText(data);

  // If the response already showed reasoning activity, skip the standalone drop-response_format retry
  // and go straight to disabling reasoning (without response_format) so we don't burn the time budget thinking twice.
  if (
    needsRetry(extracted, data) &&
    expectJson &&
    payload.response_format &&
    !hasReasoningOutput(data) &&
    getRemainingMs() >= 4_000
  ) {
    delete payload.response_format;
    const retryRes = await postCompletionSoft(payload);
    if (retryRes && retryRes.ok) {
      const retryData: any = await retryRes.json().catch(() => ({}));
      const retryExtracted = extractRawText(retryData);
      if (retryExtracted.text && (!expectJson || retryExtracted.hasValidJson || !extracted.text)) {
        data = retryData;
        extracted = retryExtracted;
      } else if (!hasStrongDiagnostic(data) || hasStrongDiagnostic(retryData)) {
        data = retryData;
      }
    }
  }

  // Universal fallback for reasoning models across OpenRouter, NVIDIA NIM, local servers,
  // and other OpenAI-compatible cloud providers when output is empty or spent on reasoning.
  if (needsRetry(extracted, data) && getRemainingMs() >= 4_000) {
    for (const patch of getReasoningFallbackPatches()) {
      if (getRemainingMs() < 4_000) break;
      if (
        Object.entries(patch).every(
          ([key, value]) => JSON.stringify(payload[key]) === JSON.stringify(value)
        )
      ) {
        continue;
      }
      const retryPayload: Record<string, unknown> = { ...payload, ...patch };
      delete retryPayload.response_format;
      const retryRes = await postCompletionSoft(retryPayload);
      if (!retryRes) break;
      if (!retryRes.ok) {
        // Only try the alternate parameter name if the endpoint rejected this one.
        if (retryRes.status === 400 || retryRes.status === 422) continue;
        break;
      }
      const retryData: any = await retryRes.json().catch(() => ({}));
      const retryExtracted = extractRawText(retryData);
      if (retryExtracted.text && (!expectJson || retryExtracted.hasValidJson || !extracted.text)) {
        data = retryData;
        extracted = retryExtracted;
      } else if (!extracted.text && (!hasStrongDiagnostic(data) || hasStrongDiagnostic(retryData))) {
        data = retryData;
      }
      if (retryExtracted.text && (!expectJson || retryExtracted.hasValidJson)) break;
    }
  }

  const rawText = extracted.text;
  if (!rawText) {
    const choice = data?.choices?.[0];
    const refusal = typeof choice?.message?.refusal === 'string' ? choice.message.refusal.trim() : '';
    const stopClass = getStopClassification(data);
    console.warn('AI empty response diagnostics:', {
      provider: parsedUrl.hostname,
      model: cleanModel,
      expectJson,
      finishReason: choice?.finish_reason ?? null,
      stopReason: data?.stop_reason ?? null,
      status: data?.status ?? null,
      hasReasoning: hasReasoningOutput(data),
      reasoningTokens:
        data?.usage?.completion_tokens_details?.reasoning_tokens ??
        data?.usage?.output_tokens_details?.reasoning_tokens ??
        data?.usage?.reasoning_tokens ??
        null,
      completionTokens: data?.usage?.completion_tokens ?? data?.usage?.output_tokens ?? null,
    });
    if (stopClass === 'refusal') {
      throw new AiResponseError('REFUSAL', refusal || 'AI model refused to answer this request.');
    }
    if (stopClass === 'token_limit') {
      throw new AiResponseError(
        'TOKEN_LIMIT',
        'AI model ran out of output tokens before returning a response. Try a different model or fewer tasks.'
      );
    }
    if (stopClass === 'content_filter') {
      throw new AiResponseError(
        'CONTENT_FILTER',
        'AI model response was blocked by the provider safety filter.'
      );
    }
    if (hasReasoningOutput(data)) {
      throw new AiResponseError(
        'EMPTY_RESPONSE',
        'AI model used its output on internal reasoning without returning a final answer. Try disabling reasoning or choosing a different model.'
      );
    }
    throw new AiResponseError('EMPTY_RESPONSE', 'Empty response received from AI model.');
  }

  if (!expectJson) {
    return rawText;
  }

  const withoutThink = stripThinkBlocks(rawText);
  const jsonSource = withoutThink || rawText;
  const fencedMatch = jsonSource.match(/```(?:json)?\s*([\s\S]*?)\s*```/i);
  const cleaned = (
    fencedMatch?.[1] ||
    jsonSource.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/i, '')
  ).trim();

  // Extract a valid balanced JSON object even when conversational braces appear before/after it
  const finalJson = extractFirstValidJsonObject(cleaned, preferJsonKey);
  if (finalJson) {
    return finalJson;
  }

  return cleaned;
}

// OpenRouter Chat Completions wrapper
export async function callOpenRouter({
  apiKey,
  model = DEFAULT_OPENROUTER_MODEL,
  systemInstruction,
  userPrompt,
  expectJson = true,
  preferJsonKey,
}: {
  apiKey: string;
  model?: string;
  systemInstruction?: string;
  userPrompt: string;
  expectJson?: boolean;
  preferJsonKey?: string;
}): Promise<string> {
  return callOpenAiCompatible({
    baseUrl: 'https://openrouter.ai/api/v1',
    apiKey,
    model,
    systemInstruction,
    userPrompt,
    expectJson,
    preferJsonKey,
  });
}

// Test AI connection directly from browser (supports OpenRouter and Custom OpenAI-compatible)
export interface AiPromptTestResult {
  valid: boolean;
  message: string;
  response?: string;
  latencyMs: number;
  provider: AiProvider;
  model: string;
  endpoint?: string;
}

export async function testAiPrompt({
  provider = 'openrouter',
  apiKey,
  model,
  prompt,
  baseUrl,
  apiVersion,
}: {
  provider: AiProvider;
  apiKey?: string;
  model?: string;
  prompt: string;
  baseUrl?: string;
  apiVersion?: string;
}): Promise<AiPromptTestResult> {
  const startTime = performance.now();
  const cleanKey = normalizeApiKey(apiKey);
  const cleanPrompt = prompt?.trim() || 'What is the capital of France?';
  const activeBaseUrl = baseUrl?.trim() || DEFAULT_CUSTOM_OPENAI_BASE_URL;

  const activeModel =
    provider === 'custom'
      ? model?.trim() || DEFAULT_CUSTOM_OPENAI_MODEL
      : model?.trim() || DEFAULT_OPENROUTER_MODEL;

  const safeEndpoint =
    provider === 'custom' && isSafeAiEndpointUrl(activeBaseUrl)
      ? normalizeOpenAiEndpoint(activeBaseUrl, apiVersion)
      : undefined;

  if (provider === 'custom' && !safeEndpoint) {
    return {
      valid: false,
      message:
        'Invalid or insecure AI endpoint URL. Remote endpoints must use HTTPS; HTTP is only allowed for localhost/local network endpoints.',
      latencyMs: 0,
      provider,
      model: activeModel,
    };
  }

  // Key validation: local custom endpoints don't need keys
  if (!cleanKey) {
    if (provider === 'custom' && isLocalEndpoint(activeBaseUrl)) {
      // Allowed without key!
    } else {
      return {
        valid: false,
        message:
          provider === 'custom'
            ? 'No API key provided for your custom cloud endpoint. Please enter your API key.'
            : 'No OpenRouter API key provided. Please enter your API key.',
        latencyMs: 0,
        provider,
        model: activeModel,
        endpoint: safeEndpoint,
      };
    }
  }

  try {
    let reply = '';
    if (provider === 'custom') {
      reply = await callOpenAiCompatible({
        baseUrl: activeBaseUrl,
        apiKey: cleanKey,
        model: activeModel,
        apiVersion,
        userPrompt: cleanPrompt,
        expectJson: false,
      });
    } else {
      reply = await callOpenRouter({
        apiKey: cleanKey,
        model: activeModel,
        userPrompt: cleanPrompt,
        expectJson: false,
      });
    }

    const latencyMs = Math.round(performance.now() - startTime);
    return {
      valid: true,
      message: 'Success',
      response: reply,
      latencyMs,
      provider,
      model: activeModel,
      endpoint: safeEndpoint,
    };
  } catch (err: any) {
    const latencyMs = Math.round(performance.now() - startTime);
    console.error('AI prompt test error:', err?.message || err);
    const isQuotaError = /quota|rate limit|429|resource exhausted|insufficient credits/i.test(err?.message || '');
    const isMissingAuthHeader = /missing authentication|missing auth|authentication header/i.test(err?.message || '');
    const isAuthError = /api key not valid|invalid api key|unauthenticated|unauthorized|401|403|no auth credentials/i.test(err?.message || '');

    let userFriendlyMsg = err?.message || 'Failed to communicate with AI provider.';
    if (isMissingAuthHeader) {
      userFriendlyMsg =
        'Authentication header was missing when contacting the endpoint. Re-enter your API key, leave API Version blank for non-Azure providers, and check that no proxy or browser extension strips Authorization headers.';
    } else if (isAuthError) {
      userFriendlyMsg =
        provider === 'custom'
          ? 'Invalid API Key for custom endpoint. Please verify your credentials.'
          : 'Invalid OpenRouter API Key. Please verify your key from openrouter.ai/keys.';
    } else if (isQuotaError) {
      userFriendlyMsg = 'Quota or rate limit reached. Please check your account credits or rate limits.';
    }

    return {
      valid: false,
      message: userFriendlyMsg,
      latencyMs,
      provider,
      model: activeModel,
      endpoint: safeEndpoint,
    };
  }
}

export async function testAiConnection({
  provider = 'openrouter',
  apiKey,
  model,
  baseUrl,
  apiVersion,
}: {
  provider: AiProvider;
  apiKey?: string;
  model?: string;
  baseUrl?: string;
  apiVersion?: string;
}): Promise<{ valid: boolean; message: string; model?: string; sampleResponse?: string; latencyMs?: number }> {
  const result = await testAiPrompt({
    provider,
    apiKey,
    model,
    baseUrl,
    apiVersion,
    prompt: "Respond with only 'OK'.",
  });

  const providerName = provider === 'custom' ? 'Custom OpenAI API' : 'OpenRouter';

  return {
    valid: result.valid,
    message: result.valid
      ? `${providerName} connected successfully (${result.model}, ${result.latencyMs}ms)!`
      : result.message,
    model: result.model,
    sampleResponse: result.response,
    latencyMs: result.latencyMs,
  };
}

/**
 * Assumes the Day Pacing style based on Mind & Sensory State and Energy battery level.
 * - 'overwhelmed', 'brain_fog', or 'low_energy' -> 'gentle' (low friction, generous restorative buffers, shorter task chunks)
 * - 'hyperfocus' -> 'intensive' (deep flow sprints, compact breaks)
 * - 'balanced' -> matches current energy level
 */
export function derivePaceFromSensoryState(sensoryState?: SensoryState, currentEnergy?: EnergyLevel): PlanningPace {
  if (sensoryState === 'overwhelmed' || sensoryState === 'brain_fog' || sensoryState === 'low_energy') {
    return 'gentle';
  }
  if (sensoryState === 'hyperfocus') {
    return 'intensive';
  }
  if (currentEnergy === 'low') {
    return 'gentle';
  }
  if (currentEnergy === 'high') {
    return 'intensive';
  }
  return 'balanced';
}

function isHabitPendingForDate(habit: Habit, dateStr: string): boolean {
  return (
    !habit.isArchived &&
    isHabitActiveOnDate(habit, dateStr) &&
    !(Array.isArray(habit.completedDates) && habit.completedDates.includes(dateStr))
  );
}

// Generate schedule directly via OpenRouter or Custom OpenAI-compatible API from the browser with graceful local heuristic fallback
export async function optimizeDailySchedule(params: GenerateScheduleParams): Promise<OptimizationResult> {
  const {
    targetDate,
    entries,
    habits,
    focusSessions,
    prefs,
    chronotype = prefs.chronotype || 'balanced',
    pace = derivePaceFromSensoryState(prefs.sensoryState, prefs.currentEnergy),
    schedulingConstraint = 'all_priority',
    customInstructions,
    dayStartTime = '09:00',
    dayEndTime = '18:00',
    includeBacklog = true,
    includeStarterSteps = false,
  } = params;

  // Filter relevant journal entries for target date (plus uncompleted priority backlog if enabled)
  const targetDayEntries = entries.filter((e) => e.date === targetDate && e.status === 'open');
  const backlogEntries = includeBacklog
    ? entries.filter(
        (e) =>
          e.date < targetDate &&
          e.status === 'open' &&
          (e.isPriority || e.energyCost === 'high' || e.type === 'task')
      ).slice(0, 5)
    : [];

  const combinedCandidateEntries = [...targetDayEntries, ...backlogEntries];

  // Skip archived, off-day, and already-completed habits for the target date
  const activeHabits = habits.filter((h) => isHabitPendingForDate(h, targetDate));

  // Compute focus stats
  const recentSessions = focusSessions.slice(0, 10);
  const totalFocusMinutes = Math.round(recentSessions.reduce((acc, s) => acc + s.durationSeconds, 0) / 60);

  const provider: AiProvider = prefs.aiProvider === 'custom' ? 'custom' : 'openrouter';
  const currentEnergy = prefs.currentEnergy || 'medium';
  const sensoryState = prefs.sensoryState || 'balanced';
  const dayOfWeek = formatDateDisplay(targetDate, { showDayOfWeek: true, includeYear: false });

  const constraintNote = schedulingConstraint === 'all_priority'
    ? "PRIORITY MANDATE: Every task marked as 'isPriority: true' MUST be scheduled within the day range without exception."
    : schedulingConstraint === 'all_tasks'
    ? "FULL COMPLETION MANDATE: ALL provided open tasks must be scheduled within the day range (compress durations slightly or streamline transitions to fit them all)."
    : "BALANCED CAPACITY: Schedule tasks comfortably according to current energy capacity, prioritizing key items without overload.";

  const customInstructionNote = customInstructions && typeof customInstructions === 'string' && customInstructions.trim()
    ? `\n8. USER'S CUSTOM SCHEDULING INSTRUCTIONS: "${customInstructions.trim()}". (Strictly adhere to and incorporate these specific guidelines).`
    : '';

  const starterStepsPrinciple = includeStarterSteps
    ? 'Include 2-3 microStarterSteps (<2m each) for each non-break block.'
    : 'Omit microStarterSteps.';

  const systemInstruction = `You are a daily schedule builder API for an executive-function app (ADHD-friendly).
Output ONLY a raw valid JSON object. No prose, no markdown fences, no commentary.

Rules:
- Stay between ${dayStartTime} and ${dayEndTime}; match chronotype '${chronotype}', pace '${pace}', energy '${currentEnergy}', sensory '${sensoryState}'.
- Never stack two high-energy tasks back-to-back without a short break or micro_reset.
- Keep fixed 'time' entries and habits anchored; respect habit 'durationMinutes' and 'timeBucket'.
- Keep 'executiveRationale' very brief (<=12 words).
- ${starterStepsPrinciple}
- ${constraintNote}${customInstructionNote}`;

  const starterStepsSchemaField = includeStarterSteps
    ? '\n      "microStarterSteps": ["step 1", "step 2"],'
    : '';
  const jsonSchemaInstruction = `Schema:
{
  "scheduleBlocks": [
    {
      "id": "block-1",
      "startTime": "HH:mm",
      "endTime": "HH:mm",
      "title": "string",
      "type": "task | event | break | habit | micro_reset",
      "energyDemand": "low | medium | high",
      "durationMinutes": 25,
      "bujoEntryId": "string or empty",
      "executiveRationale": "short reason",${starterStepsSchemaField}
      "isBreak": false
    }
  ]
}`;

  const promptPayload = {
    targetDate,
    dayOfWeek: dayOfWeek || 'Today',
    userStatus: {
      currentEnergy,
      sensoryState,
      chronotype,
      pace,
    },
    customInstructions: customInstructions?.trim() || undefined,
    dayTimeRange: { start: dayStartTime, end: dayEndTime },
    journalEntries: combinedCandidateEntries.map((e) => ({
      id: e.id,
      content: e.content,
      type: e.type,
      status: e.status,
      energyCost: e.energyCost,
      durationMinutes: e.durationMinutes || (e.energyCost === 'high' ? 45 : e.energyCost === 'medium' ? 25 : 15),
      time: e.time,
      isPriority: Boolean(e.isPriority),
    })),
    habits: activeHabits.map((h) => ({
      id: h.id,
      title: h.title,
      timeBucket: h.timeBucket,
      energyCost: h.energyCost,
      time: h.time,
      durationMinutes: h.durationMinutes || (h.energyCost === 'high' ? 20 : h.energyCost === 'medium' ? 10 : 5),
      unstickTip: h.unstickTip,
    })),
    recentFocusStats: {
      totalMinutesLogged: totalFocusMinutes,
      sessionCount: recentSessions.length,
    },
  };

  let scheduleData: any;
  const parseScheduleJson = (raw: string): any => {
    const trimmed = raw.trim();
    if (!trimmed) {
      throw new AiResponseError('EMPTY_RESPONSE', 'Empty response received from AI model.');
    }
    let parsed: unknown;
    try {
      parsed = JSON.parse(trimmed);
    } catch {
      throw new AiResponseError(
        'CORRUPTED_RESPONSE',
        'Received a corrupted or non-JSON response from the AI model.'
      );
    }
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      throw new AiResponseError(
        'CORRUPTED_RESPONSE',
        'Received an invalid schedule format from the AI model.'
      );
    }
    return stripDangerousKeys(parsed);
  };

  if (provider === 'custom') {
    const baseUrl =
      prefs.customOpenAiBaseUrl?.trim() ||
      (typeof import.meta !== 'undefined' ? import.meta.env?.VITE_OPENAI_COMPATIBLE_BASE_URL : '') ||
      DEFAULT_CUSTOM_OPENAI_BASE_URL;
    const customKey =
      prefs.customOpenAiApiKey?.trim() ||
      (typeof import.meta !== 'undefined' ? import.meta.env?.VITE_OPENAI_COMPATIBLE_API_KEY : '') ||
      '';
    const customModel =
      prefs.customOpenAiModel?.trim() ||
      (typeof import.meta !== 'undefined' ? import.meta.env?.VITE_OPENAI_COMPATIBLE_MODEL : '') ||
      DEFAULT_CUSTOM_OPENAI_MODEL;
    const apiVersion =
      prefs.customOpenAiApiVersion?.trim() ||
      (typeof import.meta !== 'undefined' ? import.meta.env?.VITE_OPENAI_COMPATIBLE_API_VERSION : '') ||
      '';

    if (!isLocalEndpoint(baseUrl) && !customKey) {
      throw new Error(
        'No API key provided for your custom OpenAI-compatible endpoint. Please enter your API key in Settings.'
      );
    }

    const responseText = await callOpenAiCompatible({
      baseUrl,
      apiKey: customKey,
      model: customModel,
      apiVersion,
      systemInstruction: `${systemInstruction}\n${jsonSchemaInstruction}`,
      userPrompt: JSON.stringify(promptPayload),
      expectJson: true,
      preferJsonKey: 'scheduleBlocks',
    });

    scheduleData = parseScheduleJson(responseText);
  } else {
    const orKey = prefs.openRouterApiKey?.trim() || '';
    if (!orKey) {
      throw new Error('No OpenRouter API key available. Please enter your OpenRouter API key in Settings.');
    }

    const responseText = await callOpenRouter({
      apiKey: orKey,
      model: prefs.openRouterModel?.trim() || DEFAULT_OPENROUTER_MODEL,
      systemInstruction: `${systemInstruction}\n${jsonSchemaInstruction}`,
      userPrompt: JSON.stringify(promptPayload),
      expectJson: true,
      preferJsonKey: 'scheduleBlocks',
    });

    scheduleData = parseScheduleJson(responseText);
  }

  const validBlockTypes = ['task', 'event', 'break', 'habit', 'micro_reset'] as const;
  const validEnergy = ['low', 'medium', 'high'] as const;
  const rawBlocks = Array.isArray(scheduleData?.scheduleBlocks) ? scheduleData.scheduleBlocks.slice(0, 100) : [];
  const validBlocks = rawBlocks.filter(
    (b: any) => b && typeof b === 'object' && typeof b.title === 'string' && b.title.trim().length > 0
  );

  if (validBlocks.length === 0) {
    throw new AiResponseError(
      'CORRUPTED_RESPONSE',
      'AI model returned a response with no valid schedule blocks.'
    );
  }

  const normalizedBlocks: ScheduleBlock[] = validBlocks.map((b: any, idx: number) => {
    const isBreak = Boolean(b.isBreak || b.type === 'break' || b.type === 'micro_reset');
    const rawDur = Number(b.durationMinutes);
    const duration = Number.isFinite(rawDur) ? Math.max(5, Math.min(720, Math.round(rawDur))) : 25;
    return {
      id: String(b.id || `block-${idx + 1}`).slice(0, 100),
      startTime: normalizeTimeHHmm(b.startTime) || '09:00',
      endTime: normalizeTimeHHmm(b.endTime) || '09:30',
      title: String(b.title).trim().slice(0, 240),
      type: validBlockTypes.includes(b.type) ? b.type : (isBreak ? 'break' : 'task'),
      energyDemand: (validEnergy.includes(b.energyDemand) ? b.energyDemand : 'medium') as EnergyLevel,
      durationMinutes: duration,
      bujoEntryId: typeof b.bujoEntryId === 'string' && b.bujoEntryId.trim() ? b.bujoEntryId.trim().slice(0, 100) : undefined,
      executiveRationale: String(b.executiveRationale || 'Strategically scheduled for your cognitive flow.').slice(0, 600),
      microStarterSteps:
        includeStarterSteps && Array.isArray(b.microStarterSteps) && b.microStarterSteps.length > 0
          ? b.microStarterSteps.slice(0, 10).map((s: any) => String(s).slice(0, 240)).filter(Boolean)
          : [],
      isBreak,
      completed: false,
    };
  });

  const computedFocusMinutes = normalizedBlocks
    .filter((b) => !b.isBreak)
    .reduce((sum, b) => sum + b.durationMinutes, 0);
  const computedBreakMinutes = normalizedBlocks
    .filter((b) => b.isBreak)
    .reduce((sum, b) => sum + b.durationMinutes, 0);

  const plan: DayPlan = {
    date: normalizeDateYYYYMMDD(targetDate, getTodayKey()),
    summary: String(scheduleData?.summary || 'Optimized energy-aware daily schedule created.').slice(0, 1000),
    predictedEnergyRhythm: {
      morning: validEnergy.includes(scheduleData?.predictedEnergyRhythm?.morning) ? scheduleData.predictedEnergyRhythm.morning : 'medium',
      afternoon: validEnergy.includes(scheduleData?.predictedEnergyRhythm?.afternoon) ? scheduleData.predictedEnergyRhythm.afternoon : 'high',
      evening: validEnergy.includes(scheduleData?.predictedEnergyRhythm?.evening) ? scheduleData.predictedEnergyRhythm.evening : 'low',
      rhythmNote: String(scheduleData?.predictedEnergyRhythm?.rhythmNote || 'Standard executive distribution curve.').slice(0, 600),
    },
    scheduleBlocks: normalizedBlocks,
    pacingAdvice: Array.isArray(scheduleData?.pacingAdvice)
      ? scheduleData.pacingAdvice.slice(0, 15).map((a: any) => String(a).slice(0, 300)).filter(Boolean)
      : ['Pace yourself and take sensory resets between deep focus blocks.'],
    totalFocusMinutes: Number(scheduleData?.totalFocusMinutes) || computedFocusMinutes,
    totalBreakMinutes: Number(scheduleData?.totalBreakMinutes) || computedBreakMinutes,
    createdAt: Date.now(),
  };

  return {
    plan,
    isAiGenerated: true,
    source: provider === 'custom' ? 'custom' : 'openrouter',
  };
}

// Fallback neurodivergent-friendly schedule synthesizer
export function generateLocalHeuristicSchedule(
  params: GenerateScheduleParams,
  candidateEntries: BujoEntry[]
): DayPlan {
  const {
    targetDate,
    prefs,
    habits = [],
    chronotype = prefs.chronotype || 'balanced',
    dayStartTime = '09:00',
    includeStarterSteps = false,
  } = params;
  const currentEnergy = prefs.currentEnergy || 'medium';
  const optionalSteps = (steps: string[]): string[] => (includeStarterSteps ? steps : []);

  // Predict rhythm
  let morningEnergy: EnergyLevel = 'medium';
  let afternoonEnergy: EnergyLevel = 'high';
  let eveningEnergy: EnergyLevel = 'low';
  let rhythmNote = 'Gentle morning warm-up followed by peak focus window before midday lull.';

  if (chronotype === 'morning') {
    morningEnergy = 'high';
    afternoonEnergy = 'medium';
    eveningEnergy = 'low';
    rhythmNote = 'Frontloaded high cognitive capacity in the morning; gentle wrap-up in the afternoon.';
  } else if (chronotype === 'evening') {
    morningEnergy = 'low';
    afternoonEnergy = 'medium';
    eveningEnergy = 'high';
    rhythmNote = 'Gentle slow morning with late afternoon and evening hyperfocus bursts.';
  } else if (currentEnergy === 'low') {
    morningEnergy = 'low';
    afternoonEnergy = 'low';
    eveningEnergy = 'low';
    rhythmNote = 'Low-spoon day detected: gentle pacing with low-friction tasks and generous restorative buffers.';
  }

  // Parse start hour & minute
  const [startH, startM] = dayStartTime.split(':').map((n) => parseInt(n, 10) || 0);
  let currentMinutes = startH * 60 + startM;

  const formatClock = (totalMins: number): string => {
    const h = Math.floor(totalMins / 60) % 24;
    const m = totalMins % 60;
    return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
  };

  const blocks: ScheduleBlock[] = [];
  let focusMins = 0;
  let breakMins = 0;

  // Active unarchived, not-yet-completed habits for the target date
  const activeHabits = habits.filter((h) => isHabitPendingForDate(h, targetDate));
  const morningHabits = activeHabits.filter((h) => h.timeBucket === 'morning');
  const eveningHabits = activeHabits.filter((h) => h.timeBucket === 'evening');

  // 1. Morning anchor / gentle kickoff & morning habits
  if (morningHabits.length > 0) {
    morningHabits.forEach((mh) => {
      const duration = mh.durationMinutes || (mh.energyCost === 'high' ? 20 : mh.energyCost === 'medium' ? 10 : 5);
      const startTime = mh.time || formatClock(currentMinutes);
      if (mh.time) {
        const [h, m] = mh.time.split(':').map((n) => parseInt(n, 10) || 0);
        currentMinutes = h * 60 + m + duration;
      } else {
        currentMinutes += duration;
      }
      blocks.push({
        id: `block-habit-${mh.id}`,
        startTime,
        endTime: formatClock(currentMinutes),
        title: `🌱 ${mh.title}`,
        type: 'habit',
        energyDemand: mh.energyCost,
        durationMinutes: duration,
        executiveRationale: mh.unstickTip || 'Daily micro-habit anchor to start the day with low friction.',
        microStarterSteps: optionalSteps([
          mh.unstickTip ? `10s fallback: ${mh.unstickTip}` : `Start with just 1 tiny step for ${mh.title}`,
          'Take a slow breath and celebrate the small win'
        ]),
        isBreak: mh.energyCost === 'low',
        completed: false,
      });
      if (mh.energyCost === 'low') breakMins += duration;
      else focusMins += duration;
    });
  } else {
    const kickoffStart = formatClock(currentMinutes);
    currentMinutes += 15;
    blocks.push({
      id: `block-kickoff`,
      startTime: kickoffStart,
      endTime: formatClock(currentMinutes),
      title: 'Morning Somatic Check-in & Water',
      type: 'micro_reset',
      energyDemand: 'low',
      durationMinutes: 15,
      executiveRationale: 'Gentle somatic transition to reduce cortisol and orient your mind for the day.',
      microStarterSteps: optionalSteps(['Pour a glass of water', 'Take 3 deep shoulder drops', 'Review today’s simple intention']),
      isBreak: true,
      completed: false,
    });
    breakMins += 15;
  }

  // 2. Schedule candidate entries
  const sortedEntries = [...candidateEntries].sort((a, b) => {
    // Priority first
    if (a.isPriority && !b.isPriority) return -1;
    if (!a.isPriority && b.isPriority) return 1;
    // Match energy
    const weight = { high: 3, medium: 2, low: 1 };
    return (weight[b.energyCost] || 2) - (weight[a.energyCost] || 2);
  });

  if (sortedEntries.length === 0) {
    // Provide a sample balanced structure
    const task1Start = formatClock(currentMinutes);
    currentMinutes += 30;
    blocks.push({
      id: `block-sample-1`,
      startTime: task1Start,
      endTime: formatClock(currentMinutes),
      title: 'Top Priority Focus Sprint',
      type: 'task',
      energyDemand: currentEnergy === 'low' ? 'low' : 'medium',
      durationMinutes: 30,
      executiveRationale: 'Tackle your primary objective in a contained 30-minute burst before cognitive fatigue.',
      microStarterSteps: optionalSteps(['Write the single main outcome on scratch paper', 'Set 25 min timer', 'Start 1 sentence']),
      isBreak: false,
      completed: false,
    });
    focusMins += 30;

    // Restorative break
    const break1Start = formatClock(currentMinutes);
    currentMinutes += 15;
    blocks.push({
      id: `block-break-1`,
      startTime: break1Start,
      endTime: formatClock(currentMinutes),
      title: 'Sensory Recharge & Dopamine Reset',
      type: 'break',
      energyDemand: 'low',
      durationMinutes: 15,
      executiveRationale: 'Prevent hyperfocus burnout and refresh executive neurotransmitters.',
      microStarterSteps: optionalSteps(['Step away from screens', 'Gentle stretch or look outdoors', 'Hydrate']),
      isBreak: true,
      completed: false,
    });
    breakMins += 15;

    // Second task
    const task2Start = formatClock(currentMinutes);
    currentMinutes += 25;
    blocks.push({
      id: `block-sample-2`,
      startTime: task2Start,
      endTime: formatClock(currentMinutes),
      title: 'Admin & Low-Friction Tasks',
      type: 'task',
      energyDemand: 'low',
      durationMinutes: 25,
      executiveRationale: 'Quick low-barrier wins to build dopamine momentum without heavy cognitive load.',
      microStarterSteps: optionalSteps(['Gather links/documents', 'Complete 1 small item', 'Clear workspace']),
      isBreak: false,
      completed: false,
    });
    focusMins += 25;
  } else {
    // Iterate over entries
    sortedEntries.forEach((entry, idx) => {
      // Buffer before task if not first
      if (idx > 0 && idx % 2 === 0) {
        const breakStart = formatClock(currentMinutes);
        currentMinutes += 15;
        blocks.push({
          id: `block-break-${idx}`,
          startTime: breakStart,
          endTime: formatClock(currentMinutes),
          title: 'Sensory Reset & Hydration Break',
          type: 'break',
          energyDemand: 'low',
          durationMinutes: 15,
          executiveRationale: 'Essential cognitive buffer to prevent dopamine depletion.',
          microStarterSteps: optionalSteps(['Stand up and roll wrists', 'Sip water', 'Take 3 steady breaths']),
          isBreak: true,
          completed: false,
        });
        breakMins += 15;
      }

      const duration = entry.durationMinutes || (entry.energyCost === 'high' ? 45 : entry.energyCost === 'medium' ? 25 : 15);
      const taskStart = entry.time || formatClock(currentMinutes);
      
      // Calculate minutes
      if (!entry.time) {
        currentMinutes += duration;
      } else {
        const [h, m] = entry.time.split(':').map((n) => parseInt(n, 10) || 0);
        currentMinutes = h * 60 + m + duration;
      }

      blocks.push({
        id: `block-entry-${entry.id}`,
        startTime: taskStart,
        endTime: formatClock(currentMinutes),
        title: entry.content,
        type: entry.type === 'event' ? 'event' : 'task',
        energyDemand: entry.energyCost,
        durationMinutes: duration,
        bujoEntryId: entry.id,
        executiveRationale: entry.isPriority
          ? 'High-impact anchor scheduled to maximize your peak executive focus window.'
          : 'Low-friction task positioned to prevent decision fatigue.',
        microStarterSteps: optionalSteps([
          `Open necessary window or notebook for "${entry.content.slice(0, 24)}"`,
          'Write or outline the first tiny sub-action',
          'Work for just 2 uninterrupted minutes'
        ]),
        isBreak: false,
        completed: entry.status === 'completed',
      });
      focusMins += duration;
    });
  }

  // Evening habits & wrap-up
  if (eveningHabits.length > 0) {
    eveningHabits.forEach((eh) => {
      const duration = eh.durationMinutes || (eh.energyCost === 'high' ? 20 : eh.energyCost === 'medium' ? 10 : 5);
      const startTime = eh.time || formatClock(currentMinutes);
      if (eh.time) {
        const [h, m] = eh.time.split(':').map((n) => parseInt(n, 10) || 0);
        currentMinutes = h * 60 + m + duration;
      } else {
        currentMinutes += duration;
      }
      blocks.push({
        id: `block-habit-${eh.id}`,
        startTime,
        endTime: formatClock(currentMinutes),
        title: `🌙 ${eh.title}`,
        type: 'habit',
        energyDemand: eh.energyCost,
        durationMinutes: duration,
        executiveRationale: eh.unstickTip || 'Evening wind-down routine.',
        microStarterSteps: optionalSteps([
          eh.unstickTip ? `10s fallback: ${eh.unstickTip}` : `Start with just 1 tiny step for ${eh.title}`,
          'Acknowledge taking care of yourself'
        ]),
        isBreak: eh.energyCost === 'low',
        completed: false,
      });
      if (eh.energyCost === 'low') breakMins += duration;
      else focusMins += duration;
    });
  }

  // Evening wrap-up
  const wrapStart = formatClock(currentMinutes);
  currentMinutes += 15;
  blocks.push({
    id: `block-wrapup`,
    startTime: wrapStart,
    endTime: formatClock(currentMinutes),
    title: 'Daily Reflection & Brain Dump',
    type: 'micro_reset',
    energyDemand: 'low',
    durationMinutes: 15,
    executiveRationale: 'Unload working memory before evening so your mind feels clear and grounded.',
    microStarterSteps: optionalSteps(['Check off completed journal tasks', 'Jot any lingering thoughts into Brain Dump', 'Celebrate 1 win']),
    isBreak: true,
    completed: false,
  });
  breakMins += 15;

  return {
    date: targetDate,
    summary: `Personalized ${chronotype} rhythm plan with ${focusMins}m structured focus and ${breakMins}m restorative buffers.`,
    predictedEnergyRhythm: {
      morning: morningEnergy,
      afternoon: afternoonEnergy,
      evening: eveningEnergy,
      rhythmNote,
    },
    scheduleBlocks: blocks,
    pacingAdvice: [
      'Take the scheduled somatic breaks seriously — they recharge dopamine for the next task.',
      'If initiation friction feels heavy, do only the first 2-minute starter step.',
      'Adjust or swap time slots freely without guilt if your energy shifts.'
    ],
    totalFocusMinutes: focusMins,
    totalBreakMinutes: breakMins,
    createdAt: Date.now(),
  };
}

// Generate 2-minute starter steps for a single schedule block on demand directly from the browser
export async function generateStarterStepsForBlock(
  taskTitle: string,
  energyDemand: EnergyLevel = 'medium',
  prefs: UserPreferences
): Promise<string[]> {
  const localeMeta = getLocaleMeta(prefs.language);
  const sensoryState = prefs.sensoryState || 'balanced';
  const provider: AiProvider = prefs.aiProvider === 'custom' ? 'custom' : 'openrouter';

  const prompt = `You are an ADHD executive function initiation coach.
The user wants to start this task: "${taskTitle}".
Task cognitive energy level: ${energyDemand}.
User sensory state: ${sensoryState}.
Language target: ${localeMeta.englishName} (${localeMeta.nativeName}).

Generate exactly 3 gentle, concrete, ultra-low-friction 2-minute micro starter steps designed to break task paralysis and build initial dopamine momentum.
Rules:
1. Each step MUST take under 2 minutes (e.g., "Open tab and search document", "Write 1 messy bullet point", "Place notebook and pen on desk").
2. Tone: warm, non-judgmental, zero cognitive load.
3. Keep each step under 15 words.
4. IMPORTANT: Write all 3 starter steps strictly in natural, encouraging ${localeMeta.englishName} (${localeMeta.nativeName}).`;

  let responseText: string;
  if (provider === 'custom') {
    const baseUrl =
      prefs.customOpenAiBaseUrl?.trim() ||
      (typeof import.meta !== 'undefined' ? import.meta.env?.VITE_OPENAI_COMPATIBLE_BASE_URL : '') ||
      DEFAULT_CUSTOM_OPENAI_BASE_URL;
    const customKey =
      prefs.customOpenAiApiKey?.trim() ||
      (typeof import.meta !== 'undefined' ? import.meta.env?.VITE_OPENAI_COMPATIBLE_API_KEY : '') ||
      '';
    const customModel =
      prefs.customOpenAiModel?.trim() ||
      (typeof import.meta !== 'undefined' ? import.meta.env?.VITE_OPENAI_COMPATIBLE_MODEL : '') ||
      DEFAULT_CUSTOM_OPENAI_MODEL;
    const apiVersion =
      prefs.customOpenAiApiVersion?.trim() ||
      (typeof import.meta !== 'undefined' ? import.meta.env?.VITE_OPENAI_COMPATIBLE_API_VERSION : '') ||
      '';

    if (!isLocalEndpoint(baseUrl) && !customKey) {
      throw new Error(
        'No API key provided for your custom OpenAI-compatible endpoint. Please enter your API key in Settings.'
      );
    }

    responseText = await callOpenAiCompatible({
      baseUrl,
      apiKey: customKey,
      model: customModel,
      apiVersion,
      systemInstruction:
        'Return ONLY a valid JSON object with key "steps" containing an array of 3 strings: {"steps": ["step 1", "step 2", "step 3"]}.',
      userPrompt: prompt,
      expectJson: true,
      preferJsonKey: 'steps',
    });
  } else {
    const orKey = prefs.openRouterApiKey?.trim() || '';
    if (!orKey) {
      throw new Error('No OpenRouter API key available. Please enter your OpenRouter API key in Settings.');
    }

    responseText = await callOpenRouter({
      apiKey: orKey,
      model: prefs.openRouterModel?.trim() || DEFAULT_OPENROUTER_MODEL,
      systemInstruction:
        'Return ONLY a valid JSON object with key "steps" containing an array of 3 strings: {"steps": ["step 1", "step 2", "step 3"]}.',
      userPrompt: prompt,
      expectJson: true,
      preferJsonKey: 'steps',
    });
  }

  let parsed: any;
  try {
    parsed = stripDangerousKeys(JSON.parse(responseText));
  } catch {
    throw new AiResponseError(
      'CORRUPTED_RESPONSE',
      'Received an invalid or corrupted response while generating starter steps.'
    );
  }

  const steps = Array.isArray(parsed?.steps)
    ? parsed.steps.slice(0, 6).map((s: any) => String(s).trim().slice(0, 240)).filter(Boolean)
    : [];

  if (steps.length === 0) {
    throw new AiResponseError(
      'CORRUPTED_RESPONSE',
      'AI model returned no valid starter steps.'
    );
  }

  return steps;
}

const LEGACY_EN_FALLBACK_TEMPLATE =
  'Do just 10 seconds of "{habit}". If that is all you do today, it still counts!';
const LEGACY_FA_FALLBACK_TEMPLATE =
  'فقط ۱۰ ثانیه از «{habit}» را انجام بده. اگر کل سهم امروزت همین باشد، کاملاً قابل قبول است!';

export function isDefaultHabitFallbackPlaceholder(
  tip: string | undefined,
  habitTitle: string
): boolean {
  const trimmed = tip?.trim();
  if (!trimmed) return false;
  const shortTitle = habitTitle.slice(0, 24);
  return (
    trimmed === LEGACY_EN_FALLBACK_TEMPLATE.replace('{habit}', shortTitle) ||
    trimmed === LEGACY_FA_FALLBACK_TEMPLATE.replace('{habit}', shortTitle)
  );
}

// Generate a low-barrier 10-second "unstick" fallback micro-action for a habit using AI
export async function generateTenSecondHabitFallback(
  habitTitle: string,
  energyCost: EnergyLevel = 'low',
  prefs: UserPreferences
): Promise<string> {
  const localeMeta = getLocaleMeta(prefs.language);
  const provider: AiProvider = prefs.aiProvider === 'custom' ? 'custom' : 'openrouter';

  const systemInstruction = `You are an ADHD executive function initiation coach.
Your job is to generate a single ultra-low-barrier, 10-second "unstick" micro-action for the user's habit to overcome initial friction and task paralysis.
Rules:
1. The micro-action MUST take 10 seconds or less (e.g. "Take 1 small sip of water", "Put on running shoes and touch the door handle", "Open book to page 1 without reading", "Sit on yoga mat for 3 deep breaths").
2. Tone: Warm, forgiving, zero judgment. Emphasize that doing just this 10-second action counts as a 100% complete victory.
3. Length: Keep it under 20 words maximum. Single sentence. No markdown code blocks.
4. Return ONLY in concise, encouraging ${localeMeta.englishName} (${localeMeta.nativeName}).`;

  const prompt = `Habit: "${habitTitle}". Energy cost: ${energyCost}. Generate the 10-second fallback action.`;

  let responseText = '';
  if (provider === 'custom') {
    const baseUrl =
      prefs.customOpenAiBaseUrl?.trim() ||
      (typeof import.meta !== 'undefined' ? import.meta.env?.VITE_OPENAI_COMPATIBLE_BASE_URL : '') ||
      DEFAULT_CUSTOM_OPENAI_BASE_URL;
    const customKey =
      prefs.customOpenAiApiKey?.trim() ||
      (typeof import.meta !== 'undefined' ? import.meta.env?.VITE_OPENAI_COMPATIBLE_API_KEY : '') ||
      '';
    const customModel =
      prefs.customOpenAiModel?.trim() ||
      (typeof import.meta !== 'undefined' ? import.meta.env?.VITE_OPENAI_COMPATIBLE_MODEL : '') ||
      DEFAULT_CUSTOM_OPENAI_MODEL;
    const apiVersion =
      prefs.customOpenAiApiVersion?.trim() ||
      (typeof import.meta !== 'undefined' ? import.meta.env?.VITE_OPENAI_COMPATIBLE_API_VERSION : '') ||
      '';

    responseText = await callOpenAiCompatible({
      baseUrl,
      apiKey: customKey,
      model: customModel,
      apiVersion,
      systemInstruction,
      userPrompt: prompt,
      expectJson: false,
    });
  } else {
    const orKey = prefs.openRouterApiKey?.trim() || '';
    if (!orKey) {
      throw new Error('No OpenRouter API key configured');
    }

    responseText = await callOpenRouter({
      apiKey: orKey,
      model: prefs.openRouterModel?.trim() || DEFAULT_OPENROUTER_MODEL,
      systemInstruction,
      userPrompt: prompt,
      expectJson: false,
    });
  }

  const withoutThink = stripThinkBlocks(responseText);
  const cleaned = withoutThink.replace(/^["'`]+|["'`]+$/g, '').trim();
  if (!cleaned) {
    throw new AiResponseError('EMPTY_RESPONSE', 'Empty response received from AI model.');
  }
  return cleaned;
}

/**
 * Constructs a self-contained, high-quality prompt for external chatbots (ChatGPT, Claude, DeepSeek, etc.)
 * allowing users to plan their day without needing an API key.
 */
export function buildChatbotPlanningPrompt(params: GenerateScheduleParams, lang: Language = DEFAULT_LOCALE): string {
  const {
    targetDate,
    entries,
    habits,
    prefs,
    chronotype = prefs.chronotype || 'balanced',
    pace = derivePaceFromSensoryState(prefs.sensoryState, prefs.currentEnergy),
    schedulingConstraint = 'all_priority',
    customInstructions,
    dayStartTime = '09:00',
    dayEndTime = '18:00',
    includeBacklog = true,
    includeStarterSteps = false,
  } = params;

  const targetDayEntries = entries.filter((e) => e.date === targetDate && e.status === 'open');
  const backlogEntries = includeBacklog
    ? entries.filter(
        (e) =>
          e.date < targetDate &&
          e.status === 'open' &&
          (e.isPriority || e.energyCost === 'high' || e.type === 'task')
      ).slice(0, 5)
    : [];
  const combinedEntries = [...targetDayEntries, ...backlogEntries];
  const activeHabits = habits.filter((h) => isHabitPendingForDate(h, targetDate));

  const currentEnergy = prefs.currentEnergy || 'medium';
  const sensoryState = prefs.sensoryState || 'balanced';
  const dayDisplay = formatDateDisplay(targetDate, { showDayOfWeek: true, includeYear: true, lang });

  const constraintText = schedulingConstraint === 'all_priority'
    ? (lang === 'fa' ? 'تمام کارهای با اولویت بالا و ستاره‌دار باید حتما در این بازه گنجانده شوند.' : 'All high priority / starred tasks MUST be scheduled within this time window.')
    : schedulingConstraint === 'all_tasks'
    ? (lang === 'fa' ? 'تمام تسک‌ها باید در این بازه قرار بگیرند (در صورت نیاز زمان‌ها فشرده شوند).' : 'All provided tasks must be scheduled within this window (compress blocks if needed).')
    : (lang === 'fa' ? 'برنامه‌ریزی متعادل بر اساس ظرفیت انرژی بدون تحمیل فشار شناختی.' : 'Balanced capacity: schedule comfortably according to energy levels without cognitive overload.');

  const tasksList = combinedEntries.length > 0
    ? combinedEntries.map((e, i) => {
        const timeNote = e.time ? ` [Fixed time: ${e.time}]` : '';
        const prioNote = e.isPriority ? ' [PRIORITY]' : '';
        const dur = e.durationMinutes || (e.energyCost === 'high' ? 45 : e.energyCost === 'medium' ? 25 : 15);
        return `${i + 1}. ${e.content}${prioNote}${timeNote} (Est: ${dur}m, Energy: ${e.energyCost || 'medium'})`;
      }).join('\n')
    : (lang === 'fa' ? 'هیچ تسک خاصی تعریف نشده است (یک ریتم متعادل کاری/یادگیری عمومی بچین).' : 'No specific tasks provided (design a balanced work/focus and restoration template).');

  const habitsList = activeHabits.length > 0
    ? activeHabits.map((h, i) => {
        const timeNote = h.time ? ` [Fixed time: ${h.time}]` : ` [Bucket: ${h.timeBucket}]`;
        const dur = h.durationMinutes || (h.energyCost === 'high' ? 20 : h.energyCost === 'medium' ? 10 : 5);
        return `${i + 1}. ${h.title}${timeNote} (${dur}m, Energy: ${h.energyCost || 'low'})`;
      }).join('\n')
    : (lang === 'fa' ? 'عادت روزانه خاصی وجود ندارد.' : 'No active recurring habits.');

  if (lang === 'fa') {
    return `شما نقش «برنامه‌ریز هوشمند مدیریت انرژی و کارکردهای اجرایی لرنی (Lerni)» را دارید که برای افراد با ADHD یا خستگی تصمیم‌گیری طراحی شده است.

لطفاً بر اساس مشخصات و کارهای من، یک برنامه زمان‌بندی روزانه واقع‌بینانه، متناسب با ریتم انرژی و کم‌اصطکاک برای تاریخ ${dayDisplay} [${targetDate}] تنظیم کنید.

=== مشخصات فردی و ریتم روز ===
• بازه زمانی مجاز: از ساعت ${dayStartTime} تا ${dayEndTime}
• سطح انرژی کنونی من: ${currentEnergy === 'high' ? 'زیاد (💪)' : currentEnergy === 'low' ? 'کم (🤏)' : 'متوسط (👍)'}
• وضعیت ذهنی و حسی: ${sensoryState}
• کرونوتایپ (ساعت زیستی): ${chronotype}
• ریتم گام‌برداری روز: ${pace}
• هدف و محدودیت برنامه‌ریزی: ${constraintText}
${customInstructions?.trim() ? `• دستورالعمل‌های خاص و شخصی من: "${customInstructions.trim()}"` : ''}

=== لیست تسک‌ها و یادداشت‌های امروز ===
${tasksList}

=== عادت‌های روزانه ===
${habitsList}

=== اصول حیاتی برنامه‌ریزی عصبی-شناختی (ADHD-Friendly) ===
1. تطابق انرژی: کارهای با بار شناختی سنگین را در زمان‌های اوج انرژی قرار دهید. هرگز دو کار سنگین را پشت سر هم بدون وقفه نگذارید.
${includeStarterSteps ? '2. گام‌های شروع ۲ دقیقه‌ای: برای هر بلوک کاری، ۲ تا ۳ گام فوق‌العاده کوچک و عینی برای شکستن مقاومت شروع کار (task initiation paralysis) ارائه دهید.' : '2. اختصار بلوک‌ها: فیلد microStarterSteps را تولید نکنید (کاربر در صورت نیاز هنگام شروع کار آن را تولید می‌کند).'}
3. وقت‌های تنفس و استراحت حسی: بین جلسات تمرکز، وقت استراحت، نوشیدن آب و ریکاوری قرار دهید.
4. تثبیت ساعت‌های مشخص: تسک‌ها یا عادت‌هایی که ساعت مشخص دارند (Fixed time) را در ساعت دقیق خود قفل کنید و بقیه را حول آن بچینید.

=== قالب پاسخ مورد انتظار ===
لطفاً پاسخ را در دو بخش ارائه دهید:
بخش ۱: جدول زمانی واضح، خوش‌بینانه و زیبا به زبان فارسی برای خواندن فوری من.
بخش ۲: یک بلوک JSON معتبر دقیقاً با ساختار زیر درون یک کدبلاک \`\`\`json تا بتوانم آن را در نرم‌افزارم کپی و جای‌گذاری (Import) کنم:

\`\`\`json
{
  "summary": "۱ الی ۲ جمله جمع‌بندی استراتژی امروز",
  "predictedEnergyRhythm": {
    "morning": "low | medium | high",
    "afternoon": "low | medium | high",
    "evening": "low | medium | high",
    "rhythmNote": "توضیح منحنی انرژی روز"
  },
  "scheduleBlocks": [
    {
      "id": "block-1",
      "startTime": "09:00",
      "endTime": "09:45",
      "title": "عنوان تسک یا استراحت",
      "type": "task | event | break | habit | micro_reset",
      "energyDemand": "low | medium | high",
      "durationMinutes": 45,
      "executiveRationale": "علت انتخاب این زمان",${includeStarterSteps ? '\n      "microStarterSteps": ["گام اول شروع", "گام دوم شروع"],' : ''}
      "isBreak": false
    }
  ],
  "pacingAdvice": ["نکته ۱", "نکته ۲", "نکته ۳"],
  "totalFocusMinutes": 180,
  "totalBreakMinutes": 45
}
\`\`\``;
  }

  // English version:
  return `You are Lerni's Intelligent Executive Function & Energy-Aware Schedule Planner, specialized in neurodivergent (ADHD, brain fog, sensory burnout) friendly day architecture.

Please build a realistic, empowering, and low-friction time-blocked schedule for ${dayDisplay} [${targetDate}] between ${dayStartTime} and ${dayEndTime}.

=== USER PROFILE & ENERGY STATE ===
• Time Window: ${dayStartTime} to ${dayEndTime}
• Current Battery / Energy: ${currentEnergy.toUpperCase()} (${currentEnergy === 'high' ? 'High 💪' : currentEnergy === 'low' ? 'Low 🤏' : 'Medium 👍'})
• Sensory / Cognitive State: ${sensoryState}
• Chronotype: ${chronotype}
• Pacing Style: ${pace}
• Scheduling Mandate: ${constraintText}
${customInstructions?.trim() ? `• Custom User Instructions: "${customInstructions.trim()}"` : ''}

=== TASKS TO SCHEDULE (BULLET JOURNAL) ===
${tasksList}

=== RECURRING HABITS ===
${habitsList}

=== CRITICAL SCHEDULING PRINCIPLES ===
1. ENERGY MATCHING: Match demanding / high-cognitive load tasks with peak energy periods. Never place two high-demand tasks back-to-back without a restorative buffer.
${includeStarterSteps ? '2. 2-MINUTE MICRO STARTER STEPS: For every task block, provide 2-3 tiny, concrete starter steps (<2 min each) to defeat task initiation paralysis.' : '2. CONCISE BLOCKS: Do NOT include microStarterSteps during planning; the user generates them on demand in Lerni when starting a task.'}
3. RESTORATIVE BUFFERS: Include somatic resets, hydration breaks, and transitions.
4. RESPECT ANCHORED TIMES: Keep fixed-time tasks or habits anchored at their designated times.

=== REQUIRED OUTPUT FORMAT ===
Please provide your response in two sections:
Section 1: A warm, clear, human-readable timeline schedule that I can read right here.
Section 2: A strictly valid JSON object inside a \`\`\`json code block matching the following schema, so I can copy and import it back into my Lerni planner:

\`\`\`json
{
  "summary": "1-2 sentence encouraging overview of today's strategy",
  "predictedEnergyRhythm": {
    "morning": "low | medium | high",
    "afternoon": "low | medium | high",
    "evening": "low | medium | high",
    "rhythmNote": "Brief explanation of the predicted curve"
  },
  "scheduleBlocks": [
    {
      "id": "block-1",
      "startTime": "09:00",
      "endTime": "09:45",
      "title": "Clear task or activity title",
      "type": "task | event | break | habit | micro_reset",
      "energyDemand": "low | medium | high",
      "durationMinutes": 45,
      "executiveRationale": "Encouraging explanation for why it is scheduled here",${includeStarterSteps ? '\n      "microStarterSteps": ["Tiny step 1 (<2m)", "Tiny step 2 (<2m)"],' : ''}
      "isBreak": false
    }
  ],
  "pacingAdvice": ["Tip 1", "Tip 2", "Tip 3"],
  "totalFocusMinutes": 180,
  "totalBreakMinutes": 45
}
\`\`\``;
}

/**
 * Safely parses and normalizes a DayPlan from raw text or JSON returned by any external chatbot (ChatGPT, Claude, DeepSeek, etc.)
 */
export function parseScheduleFromAiResponse(rawInput: string, fallbackDate: string): DayPlan {
  if (!rawInput || typeof rawInput !== 'string') {
    throw new Error('No content provided to import.');
  }
  if (rawInput.length > MAX_CHATBOT_IMPORT_CHARS) {
    throw new Error('The pasted schedule text is too large. Please paste only the schedule JSON block.');
  }

  let text = rawInput.trim();

  // 1. Try to find json block in markdown code fence: ```json ... ``` or ``` ... ```
  const codeBlockMatch = text.match(/```(?:json)?\s*([\s\S]*?)\s*```/i);
  if (codeBlockMatch && codeBlockMatch[1]) {
    text = codeBlockMatch[1].trim();
  } else {
    // 2. Scan for a valid balanced JSON object (preferring one containing scheduleBlocks)
    const extracted = extractFirstValidJsonObject(text, 'scheduleBlocks');
    if (extracted) {
      text = extracted;
    }
  }

  let parsed: any;
  try {
    parsed = stripDangerousKeys(JSON.parse(text));
  } catch {
    throw new Error('Could not find a valid JSON schedule block in the pasted text. Please make sure the code block from the chatbot is included.');
  }

  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new Error('Parsed content is not a valid schedule object.');
  }

  // Normalize scheduleBlocks (bounded to prevent memory/storage exhaustion)
  const rawBlocks = Array.isArray(parsed.scheduleBlocks) ? parsed.scheduleBlocks.slice(0, 100) : [];
  if (rawBlocks.length === 0) {
    throw new Error('No schedule blocks found in the imported data.');
  }

  const validBlockTypes = ['task', 'event', 'break', 'habit', 'micro_reset'] as const;
  const validEnergy = ['low', 'medium', 'high'] as const;

  const scheduleBlocks: ScheduleBlock[] = rawBlocks
    .filter((b: any) => b && typeof b === 'object')
    .map((b: any, idx: number) => {
      const isBreak = Boolean(b.isBreak || b.type === 'break' || b.type === 'micro_reset');
      const rawDur = Number(b.durationMinutes);
      const duration = Number.isFinite(rawDur) ? Math.max(5, Math.min(720, Math.round(rawDur))) : 25;
      const microSteps = Array.isArray(b.microStarterSteps)
        ? b.microStarterSteps.slice(0, 10).map((s: any) => String(s).slice(0, 240)).filter(Boolean)
        : [];

      return {
        id: String(b.id || `imported-block-${Date.now()}-${idx + 1}`).slice(0, 100),
        startTime: normalizeTimeHHmm(b.startTime) || '09:00',
        endTime: normalizeTimeHHmm(b.endTime) || '09:30',
        title: String(b.title || `Task ${idx + 1}`).slice(0, 240),
        type: (validBlockTypes.includes(b.type) ? b.type : (isBreak ? 'break' : 'task')),
        energyDemand: (validEnergy.includes(b.energyDemand) ? b.energyDemand : 'medium') as EnergyLevel,
        durationMinutes: duration,
        bujoEntryId: typeof b.bujoEntryId === 'string' && b.bujoEntryId.trim() ? b.bujoEntryId.trim().slice(0, 100) : undefined,
        executiveRationale: String(b.executiveRationale || '').slice(0, 600),
        microStarterSteps: microSteps,
        isBreak,
        completed: Boolean(b.completed),
      };
    });

  if (scheduleBlocks.length === 0) {
    throw new Error('No valid schedule blocks found in the imported data.');
  }

  const calculatedFocus = scheduleBlocks.filter(b => !b.isBreak).reduce((acc, b) => acc + b.durationMinutes, 0);
  const calculatedBreak = scheduleBlocks.filter(b => b.isBreak).reduce((acc, b) => acc + b.durationMinutes, 0);

  const safeFallbackDate = normalizeDateYYYYMMDD(fallbackDate, getTodayKey());

  const plan: DayPlan = {
    date: normalizeDateYYYYMMDD(parsed.date, safeFallbackDate),
    summary: String(parsed.summary || 'Custom AI Chatbot Schedule').slice(0, 1000),
    predictedEnergyRhythm: {
      morning: (validEnergy.includes(parsed.predictedEnergyRhythm?.morning) ? parsed.predictedEnergyRhythm.morning : 'medium') as EnergyLevel,
      afternoon: (validEnergy.includes(parsed.predictedEnergyRhythm?.afternoon) ? parsed.predictedEnergyRhythm.afternoon : 'medium') as EnergyLevel,
      evening: (validEnergy.includes(parsed.predictedEnergyRhythm?.evening) ? parsed.predictedEnergyRhythm.evening : 'low') as EnergyLevel,
      rhythmNote: String(parsed.predictedEnergyRhythm?.rhythmNote || 'Energy curve aligned with your personal rhythms.').slice(0, 600),
    },
    scheduleBlocks,
    pacingAdvice: Array.isArray(parsed.pacingAdvice) && parsed.pacingAdvice.length > 0
      ? parsed.pacingAdvice.slice(0, 15).map((a: any) => String(a).slice(0, 300)).filter(Boolean)
      : ['Take micro-breaks between high focus tasks.', 'Keep hydration close by.', 'Celebrate finishing each block.'],
    totalFocusMinutes:
      Number.isFinite(Number(parsed.totalFocusMinutes)) && Number(parsed.totalFocusMinutes) > 0
        ? Math.min(1440, Math.round(Number(parsed.totalFocusMinutes)))
        : calculatedFocus,
    totalBreakMinutes:
      Number.isFinite(Number(parsed.totalBreakMinutes)) && Number(parsed.totalBreakMinutes) > 0
        ? Math.min(1440, Math.round(Number(parsed.totalBreakMinutes)))
        : calculatedBreak,
    createdAt: Date.now(),
  };

  return plan;
}

export interface ParsedVoiceBujoDraft {
  content: string;
  type: BujoType;
  date: string;
  time?: string;
  durationMinutes?: number;
  energyCost: EnergyLevel;
  isPriority: boolean;
  linkedItemId?: string;
}

export interface ParsedVoiceHabitDraft {
  title: string;
  timeBucket: TimeBucket;
  time?: string;
  durationMinutes?: number;
  activeDays?: number[];
  energyCost: EnergyLevel;
  unstickTip?: string;
  linkedItemId?: string;
}

function normalizeTimeHHmm(raw: unknown): string | undefined {
  if (typeof raw !== 'string') return undefined;
  const trimmed = raw.trim();
  const match = trimmed.match(/^([01]?\d|2[0-3]):([0-5]\d)$/);
  if (!match) return undefined;
  return `${match[1].padStart(2, '0')}:${match[2]}`;
}

function normalizeDuration(raw: unknown): number | undefined {
  const num = typeof raw === 'number' ? raw : parseInt(String(raw || ''), 10);
  if (!Number.isFinite(num) || num <= 0 || num > 720) return undefined;
  return Math.round(num);
}

function normalizeDateYYYYMMDD(raw: unknown, fallback: string): string {
  if (typeof raw !== 'string') return fallback;
  const trimmed = raw.trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) return trimmed;
  return fallback;
}

async function callConfiguredAiJson(
  systemInstruction: string,
  userPrompt: string,
  prefs: UserPreferences,
  preferJsonKey?: string
): Promise<string> {
  const provider: AiProvider = prefs.aiProvider === 'custom' ? 'custom' : 'openrouter';

  if (provider === 'custom') {
    const baseUrl =
      prefs.customOpenAiBaseUrl?.trim() ||
      (typeof import.meta !== 'undefined' ? import.meta.env?.VITE_OPENAI_COMPATIBLE_BASE_URL : '') ||
      DEFAULT_CUSTOM_OPENAI_BASE_URL;
    const customKey =
      prefs.customOpenAiApiKey?.trim() ||
      (typeof import.meta !== 'undefined' ? import.meta.env?.VITE_OPENAI_COMPATIBLE_API_KEY : '') ||
      '';
    const customModel =
      prefs.customOpenAiModel?.trim() ||
      (typeof import.meta !== 'undefined' ? import.meta.env?.VITE_OPENAI_COMPATIBLE_MODEL : '') ||
      DEFAULT_CUSTOM_OPENAI_MODEL;
    const apiVersion =
      prefs.customOpenAiApiVersion?.trim() ||
      (typeof import.meta !== 'undefined' ? import.meta.env?.VITE_OPENAI_COMPATIBLE_API_VERSION : '') ||
      '';

    if (!customKey && !isLocalEndpoint(baseUrl)) {
      throw new Error('MISSING_AI_KEY');
    }

    return callOpenAiCompatible({
      baseUrl,
      apiKey: customKey,
      model: customModel,
      apiVersion,
      systemInstruction,
      userPrompt,
      expectJson: true,
      preferJsonKey,
    });
  }

  const orKey = prefs.openRouterApiKey?.trim() || '';
  if (!orKey) {
    throw new Error('MISSING_AI_KEY');
  }

  return callOpenRouter({
    apiKey: orKey,
    model: prefs.openRouterModel?.trim() || DEFAULT_OPENROUTER_MODEL,
    systemInstruction,
    userPrompt,
    expectJson: true,
    preferJsonKey,
  });
}

export async function parseVoiceToBujoEntry(
  transcript: string,
  params: {
    todayDate: string;
    defaultDate: string;
    spaceItems?: SpaceItem[];
    prefs: UserPreferences;
  }
): Promise<ParsedVoiceBujoDraft> {
  const cleanTranscript = transcript.trim();
  if (!cleanTranscript) {
    throw new Error('EMPTY_TRANSCRIPT');
  }

  const { todayDate, defaultDate, spaceItems = [], prefs } = params;
  const tomorrowDate = shiftDate(todayDate, 1);
  const dayAfterDate = shiftDate(todayDate, 2);
  const todayWeekday = new Date(`${todayDate}T12:00:00`).toLocaleDateString('en-US', { weekday: 'long' });

  const compactSpaceItems = spaceItems.map((item) => ({
    id: item.id,
    title: item.title,
    icon: item.icon,
  }));

  const linkedItemRule =
    compactSpaceItems.length > 0
      ? `\n8. "linkedItemId": If the speech clearly mentions or belongs to one of these user-defined Spaces, return its exact "id"; otherwise return null: ${JSON.stringify(compactSpaceItems)}.`
      : `\n8. "linkedItemId": null.`;

  const systemInstruction = `You extract a single structured Bullet Journal entry from natural spoken speech (English or Persian/Farsi).
Return ONLY valid JSON with these exact keys:
{
  "content": string,
  "type": "task" | "event" | "note",
  "date": "YYYY-MM-DD",
  "time": "HH:mm" or null,
  "durationMinutes": number or null,
  "energyCost": "low" | "medium" | "high",
  "isPriority": boolean,
  "linkedItemId": string or null
}

Rules:
1. "content": Clean, concise, actionable entry text in the exact language the user spoke. Strip conversational filler like "Add a task to..." or "یادم بنداز که...".
2. "type": Use "event" for meetings, appointments, calls at a fixed time, classes; "note" for reflections, ideas, memories, observations; otherwise default to "task".
3. "date": Today is ${todayDate} (${todayWeekday}), Tomorrow is ${tomorrowDate}, Day after tomorrow is ${dayAfterDate}. Resolve relative day references accurately to YYYY-MM-DD. If no date is mentioned, use "${defaultDate}".
4. "time": Convert spoken time (e.g. "3pm", "ساعت پنج عصر", "14:30", "9 in the morning") to 24-hour "HH:mm". Use null if no time was mentioned.
5. "durationMinutes": Extract duration in minutes as an integer (e.g. "half an hour" -> 30, "نیم ساعت" -> 30, "25 mins" -> 25). Use null if unmentioned.
6. "energyCost": Infer "low", "medium", or "high" from the speech or task difficulty. If unclear, default to "${prefs.currentEnergy || 'medium'}".
7. "isPriority": true ONLY if the user indicates urgency, importance, priority, or starring (e.g. "urgent", "important", "priority", "مهم", "فوری").${linkedItemRule}`;

  const userPrompt = `Spoken transcript:\n"""\n${cleanTranscript}\n"""`;

  const rawJson = await callConfiguredAiJson(systemInstruction, userPrompt, prefs, 'content');

  const parsed = stripDangerousKeys(JSON.parse(rawJson));
  const resolvedType: BujoType = ['task', 'event', 'note'].includes(parsed.type) ? parsed.type : 'task';
  const resolvedEnergy: EnergyLevel = ['low', 'medium', 'high'].includes(parsed.energyCost)
    ? parsed.energyCost
    : prefs.currentEnergy || 'medium';
  const matchedSpaceItem =
    typeof parsed.linkedItemId === 'string' && parsed.linkedItemId.trim()
      ? spaceItems.find((s) => s.id === parsed.linkedItemId.trim())
      : undefined;

  return {
    content: String(parsed.content || cleanTranscript).trim() || cleanTranscript,
    type: resolvedType,
    date: normalizeDateYYYYMMDD(parsed.date, defaultDate),
    time: normalizeTimeHHmm(parsed.time),
    durationMinutes: normalizeDuration(parsed.durationMinutes),
    energyCost: resolvedEnergy,
    isPriority: Boolean(parsed.isPriority),
    linkedItemId: matchedSpaceItem?.id,
  };
}

export async function parseVoiceToHabit(
  transcript: string,
  params: {
    spaceItems?: SpaceItem[];
    prefs: UserPreferences;
  }
): Promise<ParsedVoiceHabitDraft> {
  const cleanTranscript = transcript.trim();
  if (!cleanTranscript) {
    throw new Error('EMPTY_TRANSCRIPT');
  }

  const { spaceItems = [], prefs } = params;
  const localeMeta = getLocaleMeta(prefs.language);

  const compactSpaceItems = spaceItems.map((item) => ({
    id: item.id,
    title: item.title,
    icon: item.icon,
  }));

  const linkedItemRule =
    compactSpaceItems.length > 0
      ? `\n8. "linkedItemId": If the speech clearly mentions or belongs to one of these user-defined Spaces, return its exact "id"; otherwise return null: ${JSON.stringify(compactSpaceItems)}.`
      : `\n8. "linkedItemId": null.`;

  const systemInstruction = `You extract a single structured micro-habit from natural spoken speech (any language, including ${localeMeta.englishName}).
Return ONLY valid JSON with these exact keys:
{
  "title": string,
  "timeBucket": "morning" | "midday" | "evening" | "anytime",
  "time": "HH:mm" or null,
  "durationMinutes": number or null,
  "activeDays": number[],
  "energyCost": "low" | "medium" | "high",
  "unstickTip": string or null,
  "linkedItemId": string or null
}

Rules:
1. "title": Clean, encouraging, concise habit name in the exact language spoken. Keep micro-habit friendly phrasing (strip filler like "I want a habit to...").
2. "timeBucket": "morning", "midday", "evening", or "anytime". If a specific hour is given (05:00-11:59 -> morning, 12:00-16:59 -> midday, 17:00-23:59 -> evening), align with it. If unmentioned, use "anytime" or "morning" when natural.
3. "time": Convert spoken preferred time to 24-hour "HH:mm" or null if unmentioned.
4. "durationMinutes": Extract duration in minutes as a positive integer or null if unmentioned.
5. "activeDays": Array of integers 0..6 where Sunday=0, Monday=1, Tuesday=2, Wednesday=3, Thursday=4, Friday=5, Saturday=6.
   - If daily / every day / unspecified -> return [0, 1, 2, 3, 4, 5, 6].
   - Locale weekdays default to ${JSON.stringify(localeMeta.weekdayDays)}; locale weekends default to ${JSON.stringify(localeMeta.weekendDays)}.
   - Persian weekdays (روزهای کاری / شنبه تا چهارشنبه) -> [6, 0, 1, 2, 3]; Persian weekends (آخر هفته / پنج‌شنبه و جمعه) -> [4, 5].
6. "energyCost": "low", "medium", or "high". Default to "low" for tiny habits unless clearly moderate/intense.
7. "unstickTip": Optional 10-second zero-shame tiny fallback step (<16 words) in ${localeMeta.englishName} (${localeMeta.nativeName}) or the language spoken, helping beat procrastination on low-energy days.${linkedItemRule}`;

  const userPrompt = `Spoken transcript:\n"""\n${cleanTranscript}\n"""`;

  const rawJson = await callConfiguredAiJson(systemInstruction, userPrompt, prefs, 'title');

  const parsed = stripDangerousKeys(JSON.parse(rawJson));
  const resolvedBucket: TimeBucket = ['morning', 'midday', 'evening', 'anytime'].includes(parsed.timeBucket)
    ? parsed.timeBucket
    : 'anytime';
  const resolvedEnergy: EnergyLevel = ['low', 'medium', 'high'].includes(parsed.energyCost)
    ? parsed.energyCost
    : 'low';
  const matchedSpaceItem =
    typeof parsed.linkedItemId === 'string' && parsed.linkedItemId.trim()
      ? spaceItems.find((s) => s.id === parsed.linkedItemId.trim())
      : undefined;

  let normalizedDays: number[] | undefined;
  if (Array.isArray(parsed.activeDays)) {
    const valid = Array.from(
      new Set<number>(
        parsed.activeDays
          .map((d: any) => Number(d))
          .filter((d: number) => Number.isInteger(d) && d >= 0 && d <= 6)
      )
    ).sort((a, b) => a - b);
    if (valid.length > 0 && valid.length < 7) {
      normalizedDays = valid;
    }
  }

  return {
    title: String(parsed.title || cleanTranscript).trim() || cleanTranscript,
    timeBucket: resolvedBucket,
    time: normalizeTimeHHmm(parsed.time),
    durationMinutes: normalizeDuration(parsed.durationMinutes),
    activeDays: normalizedDays,
    energyCost: resolvedEnergy,
    unstickTip: typeof parsed.unstickTip === 'string' && parsed.unstickTip.trim() ? parsed.unstickTip.trim() : undefined,
    linkedItemId: matchedSpaceItem?.id,
  };
}




