import { GoogleGenAI, Type, type Content, type FunctionDeclaration, type Schema } from "@google/genai";
import { AppError } from "../errors.js";

export interface LlmToolCall {
  id?: string;
  name: string;
  args: Record<string, unknown>;
  /** Verbatim opaque signature returned by Gemini 3.x models; required on follow-up turns. */
  thoughtSignature?: string;
}

export interface LlmToolResultMessage {
  name: string;
  response: Record<string, unknown>;
}

export type LlmMessage =
  | { role: "user"; text: string }
  | { role: "model"; text?: string; toolCalls?: LlmToolCall[] }
  | { role: "tool"; results: LlmToolResultMessage[] };

export interface LlmToolParameterSchema {
  type: "object" | "string" | "number" | "integer" | "boolean" | "array";
  description?: string;
  enum?: string[];
  items?: LlmToolParameterSchema;
  properties?: Record<string, LlmToolParameterSchema>;
  required?: string[];
}

export interface LlmToolDeclaration {
  name: string;
  description: string;
  parameters: LlmToolParameterSchema;
}

export interface LlmUsage {
  promptTokens: number;
  completionTokens: number;
  totalTokens: number;
}

export interface LlmTurnResult {
  text: string;
  toolCalls: LlmToolCall[];
  usage?: LlmUsage;
}

export interface GenieLlmClient {
  readonly provider: string;
  readonly model: string;
  generate(params: {
    systemPrompt: string;
    messages: LlmMessage[];
    tools: LlmToolDeclaration[];
    signal?: AbortSignal;
  }): Promise<LlmTurnResult>;
}

function toGeminiType(t: LlmToolParameterSchema["type"]): Type {
  switch (t) {
    case "object":
      return Type.OBJECT;
    case "string":
      return Type.STRING;
    case "number":
      return Type.NUMBER;
    case "integer":
      return Type.INTEGER;
    case "boolean":
      return Type.BOOLEAN;
    case "array":
      return Type.ARRAY;
  }
}

function toGeminiSchema(schema: LlmToolParameterSchema): Schema {
  const result: Schema = {
    type: toGeminiType(schema.type),
    ...(schema.description ? { description: schema.description } : {}),
    ...(schema.enum ? { enum: schema.enum } : {}),
    ...(schema.required ? { required: schema.required } : {}),
  };
  if (schema.items) {
    result.items = toGeminiSchema(schema.items);
  }
  if (schema.properties) {
    result.properties = Object.fromEntries(
      Object.entries(schema.properties).map(([k, v]) => [k, toGeminiSchema(v)]),
    );
  }
  return result;
}

export function toGeminiContents(messages: LlmMessage[]): Content[] {
  const contents: Content[] = [];
  for (const msg of messages) {
    if (msg.role === "user") {
      contents.push({ role: "user", parts: [{ text: msg.text }] });
    } else if (msg.role === "model") {
      const parts: NonNullable<Content["parts"]> = [];
      if (msg.text && msg.text.length > 0) {
        parts.push({ text: msg.text });
      }
      if (msg.toolCalls) {
        for (const call of msg.toolCalls) {
          parts.push({
            functionCall: {
              name: call.name,
              args: call.args,
            },
            ...(call.thoughtSignature !== undefined
              ? { thoughtSignature: call.thoughtSignature }
              : {}),
          });
        }
      }
      if (parts.length > 0) {
        contents.push({ role: "model", parts });
      }
    } else if (msg.role === "tool") {
      contents.push({
        role: "user",
        parts: msg.results.map((r) => ({
          functionResponse: {
            name: r.name,
            response: r.response,
          },
        })),
      });
    }
  }
  return contents;
}

function extractRetryAfterMs(error: unknown): number | undefined {
  if (!error || typeof error !== "object") return undefined;
  const headers =
    "headers" in error && error.headers && typeof error.headers === "object"
      ? (error.headers as Record<string, unknown>)
      : undefined;
  const raw =
    headers?.["retry-after"] ??
    headers?.["Retry-After"] ??
    (headers && "get" in headers && typeof headers.get === "function"
      ? (headers.get as (name: string) => string | null)("retry-after")
      : undefined);
  if (typeof raw !== "string" && typeof raw !== "number") return undefined;
  const seconds = Number(raw);
  if (Number.isFinite(seconds) && seconds > 0) {
    return Math.min(120_000, Math.ceil(seconds * 1000));
  }
  const dateMs = Date.parse(String(raw));
  if (Number.isFinite(dateMs)) {
    const delta = dateMs - Date.now();
    if (delta > 0) return Math.min(120_000, delta);
  }
  return undefined;
}

export function mapGeminiProviderError(error: unknown): AppError {
  if (error instanceof AppError) {
    return error;
  }
  const msg = error instanceof Error ? error.message : String(error);
  const status =
    error && typeof error === "object" && "status" in error && typeof error.status === "number"
      ? error.status
      : undefined;

  if (error instanceof Error && error.name === "AbortError") {
    return new AppError(499, "REQUEST_CANCELLED", "The chat request was cancelled");
  }
  if (status === 429 || /rate limit|quota|resource_exhausted/i.test(msg)) {
    const retryAfterMs = extractRetryAfterMs(error);
    return new AppError(
      429,
      "AI_RATE_LIMITED",
      "Genie AI is temporarily rate-limited. Please try again in a moment.",
      retryAfterMs !== undefined ? { retryAfterMs } : undefined,
    );
  }
  if (status === 400 || /invalid_argument/i.test(msg)) {
    return new AppError(
      400,
      "AI_BAD_REQUEST",
      "The AI provider rejected the request format. Please retry or check server model configuration.",
    );
  }
  if (status === 404 || /not[_ ]?found|no longer available|unsupported model/i.test(msg)) {
    return new AppError(
      502,
      "AI_MODEL_NOT_FOUND",
      "Configured AI model is unavailable or not found. Check GEMINI_MODEL in your server environment.",
    );
  }
  if (status === 401 || status === 403 || /api[_ ]?key/i.test(msg)) {
    return new AppError(
      503,
      "AI_PROVIDER_ERROR",
      "AI provider authentication failed. Verify server GEMINI_API_KEY configuration.",
    );
  }
  if (/timeout|timed out|deadline/i.test(msg)) {
    return new AppError(
      504,
      "AI_TIMEOUT",
      "Genie AI took too long to respond. Please retry your message.",
    );
  }
  return new AppError(
    503,
    "AI_PROVIDER_UNAVAILABLE",
    "Genie AI is temporarily unavailable. Please retry shortly.",
  );
}

const DEFAULT_TIMEOUT_MS = 30_000;

/**
 * Official Google Gemini LLM client using `@google/genai` with function calling.
 * API keys stay exclusively server-side and are never logged or returned.
 */
export function createGeminiLlmClient(params: {
  apiKey: string | undefined;
  model: string;
  timeoutMs?: number;
}): GenieLlmClient {
  const { apiKey, model, timeoutMs = DEFAULT_TIMEOUT_MS } = params;

  if (!apiKey || apiKey.trim().length === 0) {
    throw new AppError(
      503,
      "AI_NOT_CONFIGURED",
      "Genie AI is not configured on this server. Add GEMINI_API_KEY to your server environment (.env) to enable conversational ordering.",
    );
  }

  const ai = new GoogleGenAI({ apiKey: apiKey.trim() });

  return {
    provider: "google-gemini",
    model,
    async generate({ systemPrompt, messages, tools, signal }) {
      const timeoutController = new AbortController();
      const timer = setTimeout(() => timeoutController.abort(), timeoutMs);
      const onExternalAbort = () => timeoutController.abort();

      if (signal) {
        if (signal.aborted) {
          clearTimeout(timer);
          throw new AppError(499, "REQUEST_CANCELLED", "The chat request was cancelled");
        }
        signal.addEventListener("abort", onExternalAbort, { once: true });
      }

      try {
        const declarations: FunctionDeclaration[] = tools.map((tool) => ({
          name: tool.name,
          description: tool.description,
          parameters: toGeminiSchema(tool.parameters),
        }));

        const response = await ai.models.generateContent({
          model,
          contents: toGeminiContents(messages),
          config: {
            systemInstruction: systemPrompt,
            temperature: 0.2,
            tools: [{ functionDeclarations: declarations }],
            abortSignal: timeoutController.signal,
          },
        });

        const candidate = response.candidates?.[0];
        if (!candidate || !candidate.content) {
          throw new AppError(
            502,
            "AI_MALFORMED_RESPONSE",
            "Received an empty response from the AI provider. Please retry.",
          );
        }

        const textParts: string[] = [];
        const toolCalls: LlmToolCall[] = [];

        for (const part of candidate.content.parts ?? []) {
          if (typeof part.text === "string" && part.text.length > 0) {
            textParts.push(part.text);
          }
          if (part.functionCall && typeof part.functionCall.name === "string") {
            const rawArgs = part.functionCall.args;
            const args =
              rawArgs && typeof rawArgs === "object" && !Array.isArray(rawArgs)
                ? (rawArgs as Record<string, unknown>)
                : {};
            toolCalls.push({
              name: part.functionCall.name,
              args,
              ...(typeof part.thoughtSignature === "string"
                ? { thoughtSignature: part.thoughtSignature }
                : {}),
            });
          }
        }

        const usageMeta = response.usageMetadata;
        const usage: LlmUsage | undefined = usageMeta
          ? {
              promptTokens: usageMeta.promptTokenCount ?? 0,
              completionTokens: usageMeta.candidatesTokenCount ?? 0,
              totalTokens: usageMeta.totalTokenCount ?? 0,
            }
          : undefined;

        return {
          text: textParts.join(""),
          toolCalls,
          usage,
        };
      } catch (error) {
        if (timeoutController.signal.aborted && !signal?.aborted) {
          throw new AppError(
            504,
            "AI_TIMEOUT",
            "Genie AI took too long to respond. Please retry your message.",
          );
        }
        throw mapGeminiProviderError(error);
      } finally {
        clearTimeout(timer);
        if (signal) {
          signal.removeEventListener("abort", onExternalAbort);
        }
      }
    },
  };
}
