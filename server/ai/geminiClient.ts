import { GoogleGenAI, ThinkingLevel } from '@google/genai';

const DEFAULT_MODEL = 'gemini-3.5-flash-lite';
const DEFAULT_TIMEOUT_MS = 50000;
const MAX_RETRIES = 3;

export function getConfiguredModel(): string {
  const configured = process.env.GEMINI_MODEL?.trim();
  return configured && configured.length > 0 ? configured : DEFAULT_MODEL;
}

export function isGeminiConfigured(): boolean {
  const key = process.env.GEMINI_API_KEY?.trim();
  return Boolean(key && key.length > 0 && key !== 'MY_GEMINI_API_KEY');
}

function createClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    throw new Error(
      'GEMINI_API_KEY is not configured on the server. Add your Gemini API key in Settings > Secrets to run multi-agent analysis.'
    );
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

function isRetryableError(err: unknown): boolean {
  const msg = err instanceof Error ? err.message.toLowerCase() : String(err).toLowerCase();
  if (
    msg.includes('api_key_invalid') ||
    msg.includes('permission_denied') ||
    msg.includes('401') ||
    msg.includes('403') ||
    msg.includes('not_found') ||
    msg.includes('404')
  ) {
    return false;
  }
  return (
    msg.includes('429') ||
    msg.includes('503') ||
    msg.includes('500') ||
    msg.includes('unavailable') ||
    msg.includes('overloaded') ||
    msg.includes('timeout') ||
    msg.includes('resource_exhausted') ||
    msg.includes('network') ||
    msg.includes('econnreset')
  );
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export function parseAndValidateStructuredJson<T>(
  rawText: string,
  agentName: string,
  validate: (data: unknown) => T
): T {
  const trimmed = rawText.trim();
  if (!trimmed) {
    throw new Error(`${agentName} returned an empty response.`);
  }

  const cleaned = trimmed
    .replace(/^```json\s*/i, '')
    .replace(/^```\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();

  let parsed: unknown;
  try {
    parsed = JSON.parse(cleaned);
  } catch {
    throw new Error(`${agentName} returned invalid JSON output.`);
  }

  return validate(parsed);
}

export async function generateStructuredJson<T>(params: {
  agentName: string;
  systemInstruction: string;
  userPrompt: string;
  responseSchema: Record<string, unknown>;
  validate: (data: unknown) => T;
  timeoutMs?: number;
}): Promise<T> {
  const ai = createClient();
  const model = getConfiguredModel();
  const timeoutMs = params.timeoutMs ?? DEFAULT_TIMEOUT_MS;

  let lastError: unknown;

  for (let attempt = 0; attempt <= MAX_RETRIES; attempt++) {
    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), timeoutMs);

      const useLowThinking =
        (model.startsWith('gemini-4') || model.startsWith('gemini-3')) &&
        !model.includes('flash-lite');

      let response;
      try {
        const apiCall = ai.models.generateContent({
          model,
          contents: params.userPrompt,
          config: {
            systemInstruction: params.systemInstruction,
            responseMimeType: 'application/json',
            responseSchema: params.responseSchema,
            abortSignal: controller.signal,
            ...(useLowThinking ? { thinkingConfig: { thinkingLevel: ThinkingLevel.LOW } } : {}),
          },
        });

        const timeoutPromise = new Promise<never>((_, reject) => {
          controller.signal.addEventListener('abort', () => {
            reject(
              new Error(`${params.agentName} timed out after ${Math.round(timeoutMs / 1000)}s.`)
            );
          });
        });

        response = await Promise.race([apiCall, timeoutPromise]);
      } finally {
        clearTimeout(timer);
      }

      return parseAndValidateStructuredJson(
        response.text ?? '',
        params.agentName,
        params.validate
      );
    } catch (err) {
      lastError = err;
      if (attempt < MAX_RETRIES && isRetryableError(err)) {
        const backoffMs = 2000 * Math.pow(2, attempt);
        await sleep(backoffMs);
        continue;
      }
      break;
    }
  }

  const status = (lastError as { status?: number })?.status;
  throw new Error(`${params.agentName} failed${Number.isInteger(status) ? ` (provider HTTP ${status})` : ''}. Check the model, quota and response format.`);
}
