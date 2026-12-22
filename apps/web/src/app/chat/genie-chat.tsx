"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  Loader2,
  MessageSquarePlus,
  RefreshCw,
  Send,
  ShieldAlert,
  ShieldCheck,
  ShoppingBag,
  Sparkles,
  Square,
  Star,
  Trash2,
  Utensils,
  XCircle,
} from "lucide-react";
import {
  DATASET_ALLERGENS,
  DATASET_CITIES,
  DIET_OPTIONS,
  normalizeApiBaseUrl,
  type ChatSseEvent,
  type ConversationSummary,
  type DatasetAllergen,
  type DatasetCity,
  type DietOption,
} from "@twiggy/shared";
import { formatAllergenLabel, formatInr } from "@/lib/catalog-utils";

const API_BASE = normalizeApiBaseUrl(process.env.NEXT_PUBLIC_API_URL);
const SESSION_TOKEN_KEY = "twiggy_genie_eval_token";

interface UiMessage {
  id: string;
  role: "USER" | "ASSISTANT";
  content: string;
  tools?: Array<{ toolName: string; ok?: boolean; errorCode?: string }>;
}

interface RestaurantCardData {
  id: string;
  name: string;
  city: string | null;
  cuisine: string | null;
  rating: number;
  isOpen: boolean;
  openHours: string | null;
  isOvernightHours?: boolean;
  hasInstructionLikeText?: boolean;
  minDishPriceInr?: number | null;
  estimatedDeliveryMinutes?: number | null;
}

interface CartItemData {
  dishId: string;
  name: string;
  quantity: number;
  unitPriceInr: number;
  lineTotalInr: number;
}

interface CartData {
  restaurant: { id: string; name: string; isOpen: boolean } | null;
  items: CartItemData[];
  itemCount: number;
  subtotalInr: number;
  deliveryFeeInr: number;
  taxInr: number;
  totalInr: number;
  budgetInr: number | null;
  exceedsBudget: boolean;
  requiresHighValueConfirmation: boolean;
  estimatedDeliveryMinutes: number | null;
}

interface PreviewData extends CartData {
  confirmationId: string;
  expiresAt: string;
  requiresAdditionalConfirmation: boolean;
  additionalConfirmationReason: string | null;
  deliveryAddress: string | null;
}

interface OrderData {
  id: string;
  orderNumber: string;
  status: string;
  canCancel: boolean;
  totalInr: number;
  deliveryAddress: string;
  estimatedDeliveryMinutes: number;
  restaurant: { id: string; name: string };
  items: Array<{ name: string; quantity: number; lineTotalInr: number }>;
}

const LIFECYCLE_STEPS = ["PLACED", "ACCEPTED", "PREPARING", "OUT_FOR_DELIVERY", "DELIVERED"];

const SUGGESTIONS = [
  "Find spicy vegetarian dishes under ₹300 that arrive fast",
  "Show me Jain-friendly options near me",
  "Suggest top-rated open restaurants for dinner",
  "Track or review my current cart",
];

function parseSseChunk(
  buffer: string,
  onEvent: (event: ChatSseEvent) => void,
): string {
  const parts = buffer.split("\n\n");
  const remainder = parts.pop() ?? "";

  for (const rawBlock of parts) {
    const lines = rawBlock.split(/\r?\n/);
    let dataLine = "";
    for (const line of lines) {
      if (line.startsWith("data:")) {
        dataLine += line.slice(5).trim();
      }
    }
    if (!dataLine) continue;
    try {
      const parsed = JSON.parse(dataLine) as ChatSseEvent;
      onEvent(parsed);
    } catch {
      // Ignore malformed SSE keep-alive lines
    }
  }
  return remainder;
}

export function GenieChat() {
  const [token, setToken] = useState<string | null>(null);
  const [diet, setDiet] = useState<DietOption>("veg");
  const [city, setCity] = useState<DatasetCity>("Bengaluru");
  const [budget, setBudget] = useState<number>(500);
  const [allergens, setAllergens] = useState<DatasetAllergen[]>([]);
  const [authBusy, setAuthBusy] = useState(false);

  const [conversations, setConversations] = useState<ConversationSummary[]>([]);
  const [activeConversationId, setActiveConversationId] = useState<string | null>(null);
  const [messages, setMessages] = useState<UiMessage[]>([]);
  const [input, setInput] = useState("");
  const [streaming, setStreaming] = useState(false);
  const [errorBanner, setErrorBanner] = useState<string | null>(null);
  const [lastFailedMessage, setLastFailedMessage] = useState<string | null>(null);

  const [restaurants, setRestaurants] = useState<RestaurantCardData[]>([]);
  const [cart, setCart] = useState<CartData | null>(null);
  const [preview, setPreview] = useState<PreviewData | null>(null);
  const [activeOrder, setActiveOrder] = useState<OrderData | null>(null);

  const [deliveryAddress, setDeliveryAddress] = useState("");
  const [confirmHighValue, setConfirmHighValue] = useState(false);
  const [orderBusy, setOrderBusy] = useState(false);

  const abortRef = useRef<AbortController | null>(null);
  const bottomRef = useRef<HTMLDivElement | null>(null);

  const loadConversations = useCallback(async (authToken: string) => {
    try {
      const res = await fetch(`${API_BASE}/api/conversations`, {
        headers: { Authorization: `Bearer ${authToken}` },
      });
      if (res.status === 401) {
        sessionStorage.removeItem(SESSION_TOKEN_KEY);
        setToken(null);
        return;
      }
      if (!res.ok) return;
      const body = (await res.json()) as { conversations: ConversationSummary[] };
      setConversations(body.conversations ?? []);
    } catch {
      // Non-fatal sidebar load error
    }
  }, []);

  const refreshCart = useCallback(async (authToken: string) => {
    try {
      const res = await fetch(`${API_BASE}/api/cart`, {
        headers: { Authorization: `Bearer ${authToken}` },
      });
      if (res.ok) {
        setCart((await res.json()) as CartData);
      }
    } catch {
      // Non-fatal cart refresh error
    }
  }, []);

  useEffect(() => {
    const saved = sessionStorage.getItem(SESSION_TOKEN_KEY);
    if (saved) {
      setToken(saved);
      void loadConversations(saved);
      void refreshCart(saved);
    }
  }, [loadConversations, refreshCart]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, streaming]);

  async function handleStartSession(e: React.FormEvent) {
    e.preventDefault();
    setAuthBusy(true);
    setErrorBanner(null);
    try {
      const res = await fetch(`${API_BASE}/api/eval/token`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          diet,
          city,
          budget: Math.max(1, Math.round(budget)),
          allergens,
        }),
      });
      const data = (await res.json()) as { token?: string; error?: { message?: string } };
      if (!res.ok || !data.token) {
        throw new Error(data.error?.message ?? "Could not start authenticated Genie session");
      }
      sessionStorage.setItem(SESSION_TOKEN_KEY, data.token);
      setToken(data.token);
      setMessages([]);
      setActiveConversationId(null);
      setPreview(null);
      setActiveOrder(null);
      void loadConversations(data.token);
      void refreshCart(data.token);
    } catch (err) {
      setErrorBanner(
        err instanceof Error
          ? err.message
          : "Unable to connect to the Twiggy Genie API server.",
      );
    } finally {
      setAuthBusy(false);
    }
  }

  function handleSignOut() {
    abortRef.current?.abort();
    sessionStorage.removeItem(SESSION_TOKEN_KEY);
    setToken(null);
    setConversations([]);
    setActiveConversationId(null);
    setMessages([]);
    setRestaurants([]);
    setCart(null);
    setPreview(null);
    setActiveOrder(null);
  }

  async function handleSelectConversation(id: string) {
    if (!token) return;
    setErrorBanner(null);
    try {
      const res = await fetch(`${API_BASE}/api/conversations/${encodeURIComponent(id)}`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!res.ok) throw new Error("Unable to load conversation");
      const data = (await res.json()) as {
        id: string;
        messages: Array<{ id: string; role: "USER" | "ASSISTANT"; content: string }>;
      };
      setActiveConversationId(data.id);
      setMessages(
        data.messages
          .filter((m) => m.role === "USER" || m.role === "ASSISTANT")
          .map((m) => ({ id: m.id, role: m.role, content: m.content })),
      );
      setPreview(null);
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : "Failed to open conversation");
    }
  }

  async function handleDeleteConversation(id: string) {
    if (!token) return;
    try {
      const res = await fetch(`${API_BASE}/api/conversations/${encodeURIComponent(id)}`, {
        method: "DELETE",
        headers: { Authorization: `Bearer ${token}` },
      });
      if (res.ok) {
        setConversations((prev) => prev.filter((c) => c.id !== id));
        if (activeConversationId === id) {
          setActiveConversationId(null);
          setMessages([]);
        }
      }
    } catch {
      // ignore delete errors
    }
  }

  async function sendMessage(text: string) {
    const trimmed = text.trim();
    if (!trimmed || !token || streaming) return;

    setErrorBanner(null);
    setLastFailedMessage(null);
    setInput("");
    setStreaming(true);

    const userMsgId = `u-${Date.now()}`;
    const assistantMsgId = `a-${Date.now()}`;
    setMessages((prev) => [
      ...prev,
      { id: userMsgId, role: "USER", content: trimmed },
      { id: assistantMsgId, role: "ASSISTANT", content: "", tools: [] },
    ]);

    const controller = new AbortController();
    abortRef.current = controller;

    try {
      const res = await fetch(`${API_BASE}/api/chat`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          ...(activeConversationId ? { conversationId: activeConversationId } : {}),
          message: trimmed,
        }),
        signal: controller.signal,
      });

      if (!res.ok) {
        const errBody = (await res.json().catch(() => null)) as {
          error?: { message?: string };
        } | null;
        throw new Error(
          errBody?.error?.message ?? `Chat request failed (${res.status})`,
        );
      }

      if (!res.body) {
        throw new Error("Streaming response body was empty");
      }

      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buffer = "";

      const handleEvent = (event: ChatSseEvent) => {
        if (event.type === "conversation") {
          setActiveConversationId(event.conversationId);
        } else if (event.type === "tool_call") {
          setMessages((prev) =>
            prev.map((m) =>
              m.id === assistantMsgId
                ? { ...m, tools: [...(m.tools ?? []), { toolName: event.toolName }] }
                : m,
            ),
          );
        } else if (event.type === "tool_result") {
          setMessages((prev) =>
            prev.map((m) => {
              if (m.id !== assistantMsgId) return m;
              const nextTools = [...(m.tools ?? [])];
              for (let i = nextTools.length - 1; i >= 0; i -= 1) {
                if (nextTools[i]?.toolName === event.toolName && nextTools[i]?.ok === undefined) {
                  nextTools[i] = { ...nextTools[i]!, ok: event.ok, errorCode: event.errorCode };
                  break;
                }
              }
              return { ...m, tools: nextTools };
            }),
          );
        } else if (event.type === "restaurants") {
          const list = event.data.restaurants as RestaurantCardData[] | undefined;
          if (Array.isArray(list)) setRestaurants(list.slice(0, 6));
        } else if (event.type === "cart") {
          setCart(event.data as unknown as CartData);
          setPreview(null); // Cart changed — discard stale preview
          setConfirmHighValue(false);
        } else if (event.type === "preview") {
          const p = event.data as unknown as PreviewData;
          setPreview(p);
          setConfirmHighValue(false);
          if (p.deliveryAddress && !deliveryAddress) {
            setDeliveryAddress(p.deliveryAddress);
          }
        } else if (event.type === "order") {
          setActiveOrder(event.data as unknown as OrderData);
          setPreview(null);
          void refreshCart(token);
        } else if (event.type === "delta") {
          setMessages((prev) =>
            prev.map((m) =>
              m.id === assistantMsgId ? { ...m, content: m.content + event.text } : m,
            ),
          );
        } else if (event.type === "error") {
          setErrorBanner(event.message);
          setLastFailedMessage(trimmed);
        }
      };

      while (true) {
        const { value, done } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        buffer = parseSseChunk(buffer, handleEvent);
      }

      void loadConversations(token);
    } catch (err) {
      if (err instanceof Error && err.name === "AbortError") {
        setMessages((prev) =>
          prev.filter((m) => !(m.id === assistantMsgId && m.content.length === 0)),
        );
      } else {
        const message = err instanceof Error ? err.message : "Failed to reach Genie AI";
        setErrorBanner(message);
        setLastFailedMessage(trimmed);
        setMessages((prev) =>
          prev.filter((m) => !(m.id === assistantMsgId && m.content.length === 0)),
        );
      }
    } finally {
      abortRef.current = null;
      setStreaming(false);
    }
  }

  async function handleConfirmOrder() {
    if (!token || !preview) return;
    if (!deliveryAddress.trim()) {
      setErrorBanner("Please enter a delivery address before placing your order.");
      return;
    }
    if (preview.requiresAdditionalConfirmation && !confirmHighValue) {
      setErrorBanner("Please check the additional approval box before placing this order.");
      return;
    }

    setOrderBusy(true);
    setErrorBanner(null);
    try {
      const res = await fetch(`${API_BASE}/api/orders`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          confirmationId: preview.confirmationId,
          deliveryAddress: deliveryAddress.trim(),
          confirmHighValue,
        }),
      });
      const body = (await res.json()) as OrderData & { error?: { message?: string } };
      if (!res.ok) {
        throw new Error(body.error?.message ?? "Could not place order");
      }
      setActiveOrder(body);
      setPreview(null);
      setConfirmHighValue(false);
      void refreshCart(token);
      setMessages((prev) => [
        ...prev,
        {
          id: `o-${Date.now()}`,
          role: "ASSISTANT",
          content: `Order ${body.orderNumber} placed for ${formatInr(body.totalInr)}. Estimated delivery: ${body.estimatedDeliveryMinutes} mins.`,
        },
      ]);
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : "Order placement failed");
    } finally {
      setOrderBusy(false);
    }
  }

  async function handleRefreshOrder() {
    if (!token || !activeOrder) return;
    setOrderBusy(true);
    try {
      const res = await fetch(`${API_BASE}/api/orders/${encodeURIComponent(activeOrder.id)}`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (res.ok) setActiveOrder((await res.json()) as OrderData);
    } finally {
      setOrderBusy(false);
    }
  }

  async function handleCancelOrder() {
    if (!token || !activeOrder) return;
    setOrderBusy(true);
    setErrorBanner(null);
    try {
      const res = await fetch(
        `${API_BASE}/api/orders/${encodeURIComponent(activeOrder.id)}/cancel`,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({ reason: "Cancelled by customer from Genie chat" }),
        },
      );
      const body = (await res.json()) as OrderData & { error?: { message?: string } };
      if (!res.ok) {
        throw new Error(body.error?.message ?? "Order could not be cancelled");
      }
      setActiveOrder(body);
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : "Cancellation failed");
    } finally {
      setOrderBusy(false);
    }
  }

  function toggleAllergen(item: DatasetAllergen) {
    setAllergens((prev) =>
      prev.includes(item) ? prev.filter((a) => a !== item) : [...prev, item],
    );
  }

  if (!token) {
    return (
      <main className="mx-auto flex min-h-[calc(100dvh-8rem)] max-w-2xl items-center px-4 py-12 sm:px-6">
        <div className="card-surface w-full rounded-3xl p-6 sm:p-10">
          <div className="mb-6 flex items-center gap-3">
            <span className="flex h-11 w-11 items-center justify-center rounded-2xl bg-[var(--accent-orange)] text-white shadow-sm">
              <Sparkles className="h-5 w-5" />
            </span>
            <div>
              <h1 className="font-display text-2xl font-bold text-[var(--ink-primary)] sm:text-3xl">
                Chat with Twiggy Genie
              </h1>
              <p className="text-sm text-[var(--ink-secondary)]">
                Set your dietary profile to start a secure, authenticated ordering session.
              </p>
            </div>
          </div>

          {errorBanner && (
            <div
              role="alert"
              className="mb-5 flex items-start gap-2.5 rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800"
            >
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{errorBanner}</span>
            </div>
          )}

          <form onSubmit={handleStartSession} className="space-y-5">
            <div className="grid gap-4 sm:grid-cols-3">
              <label className="block">
                <span className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-[var(--ink-muted)]">
                  City
                </span>
                <select
                  value={city}
                  onChange={(e) => setCity(e.target.value as DatasetCity)}
                  className="w-full rounded-xl border border-[var(--border-warm)] bg-white px-3 py-2.5 text-sm font-medium focus:border-[var(--accent-orange)] focus:outline-none"
                >
                  {DATASET_CITIES.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
              </label>

              <label className="block">
                <span className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-[var(--ink-muted)]">
                  Diet
                </span>
                <select
                  value={diet}
                  onChange={(e) => setDiet(e.target.value as DietOption)}
                  className="w-full rounded-xl border border-[var(--border-warm)] bg-white px-3 py-2.5 text-sm font-medium capitalize focus:border-[var(--accent-orange)] focus:outline-none"
                >
                  {DIET_OPTIONS.map((d) => (
                    <option key={d} value={d}>
                      {d}
                    </option>
                  ))}
                </select>
              </label>

              <label className="block">
                <span className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-[var(--ink-muted)]">
                  Budget (₹)
                </span>
                <input
                  type="number"
                  min={50}
                  max={100000}
                  value={budget}
                  onChange={(e) => setBudget(Number(e.target.value))}
                  className="w-full rounded-xl border border-[var(--border-warm)] bg-white px-3 py-2.5 text-sm font-medium focus:border-[var(--accent-orange)] focus:outline-none"
                />
              </label>
            </div>

            <div>
              <span className="mb-2 block text-xs font-semibold uppercase tracking-wider text-[var(--ink-muted)]">
                Allergens to block (enforced by backend)
              </span>
              <div className="flex flex-wrap gap-2">
                {DATASET_ALLERGENS.slice(0, 7).map((a) => {
                  const active = allergens.includes(a);
                  return (
                    <button
                      key={a}
                      type="button"
                      onClick={() => toggleAllergen(a)}
                      className={`rounded-full border px-3 py-1.5 text-xs font-semibold transition-colors ${
                        active
                          ? "border-[var(--accent-orange)] bg-[var(--accent-orange)] text-white"
                          : "border-[var(--border-warm)] bg-white text-[var(--ink-secondary)] hover:border-[var(--border-strong)]"
                      }`}
                    >
                      {formatAllergenLabel(a)}
                    </button>
                  );
                })}
              </div>
            </div>

            <button
              type="submit"
              disabled={authBusy}
              className="flex w-full items-center justify-center gap-2 rounded-2xl bg-[var(--accent-orange)] px-5 py-3 text-sm font-bold text-white shadow-sm transition-colors hover:bg-[var(--accent-orange-hover)] disabled:opacity-60"
            >
              {authBusy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Sparkles className="h-4 w-4" />}
              Start Genie Session
            </button>

            <p className="flex items-center justify-center gap-1.5 text-xs text-[var(--ink-muted)]">
              <ShieldCheck className="h-3.5 w-3.5 text-[var(--veg-green)]" />
              All dietary, allergen, budget, and confirmation checks run on the server.
            </p>
          </form>
        </div>
      </main>
    );
  }

  return (
    <main className="mx-auto grid min-h-[calc(100dvh-4rem)] max-w-7xl grid-cols-1 gap-4 px-4 py-5 sm:px-6 lg:grid-cols-[230px_1fr_340px] lg:px-8">
      {/* Conversations sidebar */}
      <aside className="card-surface flex flex-col gap-3 rounded-2xl p-3 lg:max-h-[calc(100dvh-7rem)] lg:overflow-y-auto">
        <div className="flex items-center justify-between">
          <h2 className="text-xs font-bold uppercase tracking-wider text-[var(--ink-muted)]">
            Conversations
          </h2>
          <button
            type="button"
            onClick={() => {
              setActiveConversationId(null);
              setMessages([]);
              setPreview(null);
            }}
            className="inline-flex items-center gap-1 rounded-lg bg-[var(--accent-orange-soft)] px-2 py-1 text-xs font-semibold text-[var(--accent-orange)] hover:bg-[var(--accent-orange)] hover:text-white"
          >
            <MessageSquarePlus className="h-3.5 w-3.5" />
            New
          </button>
        </div>

        <div className="flex flex-row gap-1.5 overflow-x-auto lg:flex-col lg:overflow-x-visible">
          {conversations.length === 0 ? (
            <p className="px-2 py-3 text-xs text-[var(--ink-muted)]">
              Your conversation history will appear here.
            </p>
          ) : (
            conversations.map((c) => (
              <div
                key={c.id}
                className={`group flex shrink-0 items-center justify-between gap-1 rounded-xl px-2.5 py-2 text-xs transition-colors lg:w-full ${
                  activeConversationId === c.id
                    ? "bg-[var(--accent-orange-soft)] font-semibold text-[var(--accent-orange)]"
                    : "text-[var(--ink-secondary)] hover:bg-[var(--bg-cream-deep)]"
                }`}
              >
                <button
                  type="button"
                  onClick={() => handleSelectConversation(c.id)}
                  className="truncate text-left"
                >
                  {c.title ?? "Untitled chat"}
                </button>
                <button
                  type="button"
                  onClick={() => handleDeleteConversation(c.id)}
                  aria-label="Delete conversation"
                  className="opacity-50 hover:text-red-600 hover:opacity-100"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            ))
          )}
        </div>

        <div className="mt-auto border-t border-[var(--border-warm)] pt-3">
          <div className="mb-2 text-[11px] text-[var(--ink-muted)]">
            {city} · <span className="capitalize">{diet}</span> · {formatInr(budget)}
          </div>
          <button
            type="button"
            onClick={handleSignOut}
            className="w-full rounded-lg border border-[var(--border-warm)] px-2.5 py-1.5 text-xs font-medium text-[var(--ink-secondary)] hover:bg-[var(--bg-cream-deep)]"
          >
            Change Profile / Reset
          </button>
        </div>
      </aside>

      {/* Main chat thread */}
      <section className="card-surface flex min-h-[60dvh] flex-col rounded-2xl lg:max-h-[calc(100dvh-7rem)]">
        <header className="flex items-center justify-between border-b border-[var(--border-warm)] px-4 py-3">
          <div className="flex items-center gap-2">
            <Sparkles className="h-4.5 w-4.5 text-[var(--accent-orange)]" />
            <h1 className="font-display text-lg font-bold text-[var(--ink-primary)]">
              Genie AI Assistant
            </h1>
          </div>
          <span className="rounded-full bg-[var(--bg-cream-deep)] px-2.5 py-0.5 text-[11px] font-medium text-[var(--ink-secondary)]">
            Live DB + Safety Guard
          </span>
        </header>

        <div className="flex-1 space-y-4 overflow-y-auto px-4 py-4">
          {messages.length === 0 && (
            <div className="py-8 text-center">
              <p className="font-display text-xl font-bold text-[var(--ink-primary)]">
                What are you craving today?
              </p>
              <p className="mx-auto mt-1 max-w-md text-sm text-[var(--ink-secondary)]">
                Ask naturally — Genie searches real restaurants, respects your diet & allergens, and always asks before placing an order.
              </p>
              <div className="mt-5 flex flex-wrap justify-center gap-2">
                {SUGGESTIONS.map((s) => (
                  <button
                    key={s}
                    type="button"
                    onClick={() => void sendMessage(s)}
                    className="rounded-full border border-[var(--border-warm)] bg-[var(--bg-cream)] px-3.5 py-1.5 text-xs font-medium text-[var(--ink-secondary)] transition-colors hover:border-[var(--accent-orange)] hover:text-[var(--accent-orange)]"
                  >
                    {s}
                  </button>
                ))}
              </div>
            </div>
          )}

          {messages.map((m) => (
            <div
              key={m.id}
              className={`flex ${m.role === "USER" ? "justify-end" : "justify-start"}`}
            >
              <div
                className={`max-w-[85%] rounded-2xl px-4 py-2.5 text-sm leading-relaxed whitespace-pre-wrap ${
                  m.role === "USER"
                    ? "bg-[var(--ink-primary)] text-white"
                    : "border border-[var(--border-warm)] bg-[var(--bg-cream)] text-[var(--ink-primary)]"
                }`}
              >
                {m.tools && m.tools.length > 0 && (
                  <div className="mb-2 flex flex-wrap gap-1.5">
                    {m.tools.map((t, idx) => (
                      <span
                        key={`${m.id}-${t.toolName}-${idx}`}
                        className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                          t.ok === false
                            ? "bg-red-100 text-red-800"
                            : t.ok === true
                              ? "bg-emerald-100 text-emerald-800"
                              : "bg-amber-100 text-amber-800"
                        }`}
                      >
                        {t.ok === undefined && <Loader2 className="h-2.5 w-2.5 animate-spin" />}
                        {t.toolName}
                      </span>
                    ))}
                  </div>
                )}
                {m.content || (streaming ? "Thinking…" : "")}
              </div>
            </div>
          ))}
          <div ref={bottomRef} />
        </div>

        {errorBanner && (
          <div
            role="alert"
            className="mx-4 mb-2 flex items-center justify-between gap-2 rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-800"
          >
            <span className="flex items-center gap-1.5">
              <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
              {errorBanner}
            </span>
            {lastFailedMessage && !streaming && (
              <button
                type="button"
                onClick={() => void sendMessage(lastFailedMessage)}
                className="inline-flex shrink-0 items-center gap-1 font-bold underline"
              >
                <RefreshCw className="h-3 w-3" />
                Retry
              </button>
            )}
          </div>
        )}

        <form
          onSubmit={(e) => {
            e.preventDefault();
            void sendMessage(input);
          }}
          className="flex items-center gap-2 border-t border-[var(--border-warm)] p-3"
        >
          <input
            type="text"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder="Ask Genie for restaurants, dishes, cart, or order status..."
            disabled={streaming}
            className="flex-1 rounded-xl border border-[var(--border-warm)] bg-white px-3.5 py-2.5 text-sm focus:border-[var(--accent-orange)] focus:outline-none disabled:opacity-60"
          />
          {streaming ? (
            <button
              type="button"
              onClick={() => abortRef.current?.abort()}
              aria-label="Stop response"
              className="inline-flex items-center gap-1.5 rounded-xl bg-red-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-red-700"
            >
              <Square className="h-3.5 w-3.5" />
              Stop
            </button>
          ) : (
            <button
              type="submit"
              disabled={!input.trim()}
              aria-label="Send message"
              className="inline-flex items-center gap-1.5 rounded-xl bg-[var(--accent-orange)] px-4 py-2.5 text-sm font-semibold text-white hover:bg-[var(--accent-orange-hover)] disabled:opacity-50"
            >
              <Send className="h-4 w-4" />
              Send
            </button>
          )}
        </form>
      </section>

      {/* Right panel: Live restaurants, cart, preview confirmation, order tracking */}
      <aside className="flex flex-col gap-4 lg:max-h-[calc(100dvh-7rem)] lg:overflow-y-auto">
        {/* Order Preview with explicit confirmation */}
        {preview && (
          <div className="card-surface rounded-2xl border-2 border-[var(--accent-orange)] p-4">
            <h2 className="flex items-center gap-1.5 text-sm font-bold text-[var(--ink-primary)]">
              <ShieldCheck className="h-4 w-4 text-[var(--accent-orange)]" />
              Order Preview — Confirmation Required
            </h2>
            <p className="mt-0.5 text-xs text-[var(--ink-muted)]">
              {preview.restaurant?.name} · ETA ~{preview.estimatedDeliveryMinutes ?? "—"} min
            </p>
            <ul className="mt-3 space-y-1.5 border-y border-[var(--border-warm)] py-2.5 text-xs">
              {preview.items.map((item) => (
                <li key={item.dishId} className="flex justify-between gap-2">
                  <span>
                    {item.quantity}× {item.name}
                  </span>
                  <span className="font-semibold">{formatInr(item.lineTotalInr)}</span>
                </li>
              ))}
            </ul>
            <div className="mt-2.5 flex justify-between text-sm font-bold">
              <span>Total</span>
              <span>{formatInr(preview.totalInr)}</span>
            </div>

            {preview.requiresAdditionalConfirmation && (
              <div className="mt-3 rounded-xl border border-amber-300 bg-amber-50 p-2.5 text-xs text-amber-900">
                <p className="font-semibold">Additional approval required</p>
                <p className="mt-0.5">{preview.additionalConfirmationReason}</p>
                <label className="mt-2 flex cursor-pointer items-center gap-2 font-semibold">
                  <input
                    type="checkbox"
                    checked={confirmHighValue}
                    onChange={(e) => setConfirmHighValue(e.target.checked)}
                    className="accent-[var(--accent-orange)]"
                  />
                  I explicitly approve this {formatInr(preview.totalInr)} order
                </label>
              </div>
            )}

            <label className="mt-3 block">
              <span className="mb-1 block text-[11px] font-semibold uppercase tracking-wider text-[var(--ink-muted)]">
                Delivery Address
              </span>
              <input
                type="text"
                value={deliveryAddress}
                onChange={(e) => setDeliveryAddress(e.target.value)}
                placeholder="Enter confirmed delivery address"
                className="w-full rounded-xl border border-[var(--border-warm)] bg-white px-3 py-2 text-xs focus:border-[var(--accent-orange)] focus:outline-none"
              />
            </label>

            <button
              type="button"
              disabled={orderBusy}
              onClick={() => void handleConfirmOrder()}
              className="mt-3 flex w-full items-center justify-center gap-1.5 rounded-xl bg-[var(--accent-orange)] px-3 py-2.5 text-xs font-bold text-white hover:bg-[var(--accent-orange-hover)] disabled:opacity-60"
            >
              {orderBusy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <CheckCircle2 className="h-3.5 w-3.5" />}
              Confirm & Place Order ({formatInr(preview.totalInr)})
            </button>
          </div>
        )}

        {/* Active Order Tracking */}
        {activeOrder && (
          <div className="card-surface rounded-2xl p-4">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-bold text-[var(--ink-primary)]">
                Order {activeOrder.orderNumber}
              </h2>
              <button
                type="button"
                onClick={() => void handleRefreshOrder()}
                aria-label="Refresh order status"
                className="text-[var(--ink-muted)] hover:text-[var(--accent-orange)]"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${orderBusy ? "animate-spin" : ""}`} />
              </button>
            </div>
            <p className="mt-0.5 text-xs text-[var(--ink-muted)]">
              {activeOrder.restaurant.name} · {formatInr(activeOrder.totalInr)} · ETA{" "}
              {activeOrder.estimatedDeliveryMinutes} min
            </p>
            <div className="mt-3 flex flex-wrap gap-1.5">
              {activeOrder.status === "CANCELLED" ? (
                <span className="inline-flex items-center gap-1 rounded-full bg-red-100 px-2.5 py-1 text-xs font-bold text-red-800">
                  <XCircle className="h-3.5 w-3.5" />
                  CANCELLED
                </span>
              ) : (
                LIFECYCLE_STEPS.map((step) => {
                  const currentIdx = LIFECYCLE_STEPS.indexOf(activeOrder.status);
                  const stepIdx = LIFECYCLE_STEPS.indexOf(step);
                  const done = stepIdx <= currentIdx;
                  return (
                    <span
                      key={step}
                      className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                        done
                          ? "bg-[var(--accent-orange)] text-white"
                          : "bg-[var(--bg-cream-deep)] text-[var(--ink-muted)]"
                      }`}
                    >
                      {step}
                    </span>
                  );
                })
              )}
            </div>
            {activeOrder.canCancel && (
              <button
                type="button"
                disabled={orderBusy}
                onClick={() => void handleCancelOrder()}
                className="mt-3 w-full rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs font-semibold text-red-700 hover:bg-red-100"
              >
                Cancel Order
              </button>
            )}
          </div>
        )}

        {/* Live Cart */}
        <div className="card-surface rounded-2xl p-4">
          <h2 className="flex items-center gap-1.5 text-sm font-bold text-[var(--ink-primary)]">
            <ShoppingBag className="h-4 w-4 text-[var(--accent-orange)]" />
            Genie Cart {cart && cart.itemCount > 0 ? `(${cart.itemCount})` : ""}
          </h2>
          {!cart || cart.items.length === 0 ? (
            <p className="mt-2 text-xs text-[var(--ink-muted)]">
              Cart is empty. Ask Genie to add dishes from any open restaurant.
            </p>
          ) : (
            <div className="mt-2 space-y-2 text-xs">
              <p className="font-semibold text-[var(--ink-secondary)]">{cart.restaurant?.name}</p>
              <ul className="space-y-1">
                {cart.items.map((item) => (
                  <li key={item.dishId} className="flex justify-between">
                    <span>
                      {item.quantity}× {item.name}
                    </span>
                    <span className="font-semibold">{formatInr(item.lineTotalInr)}</span>
                  </li>
                ))}
              </ul>
              <div className="flex justify-between border-t border-[var(--border-warm)] pt-2 text-sm font-bold">
                <span>Total</span>
                <span>{formatInr(cart.totalInr)}</span>
              </div>
              {cart.requiresHighValueConfirmation && (
                <p className="rounded-lg bg-amber-50 px-2 py-1 text-[11px] font-medium text-amber-800">
                  Exceeds ₹2,000 — extra approval required before ordering.
                </p>
              )}
              <button
                type="button"
                disabled={streaming}
                onClick={() => void sendMessage("Please preview my order")}
                className="w-full rounded-xl bg-[var(--ink-primary)] px-3 py-2 text-xs font-semibold text-white hover:bg-[var(--accent-orange)]"
              >
                Preview Order
              </button>
            </div>
          )}
        </div>

        {/* Live Restaurant Recommendations */}
        {restaurants.length > 0 && (
          <div className="card-surface rounded-2xl p-4">
            <h2 className="flex items-center gap-1.5 text-sm font-bold text-[var(--ink-primary)]">
              <Utensils className="h-4 w-4 text-[var(--accent-orange)]" />
              Matched Restaurants
            </h2>
            <ul className="mt-2.5 space-y-2.5">
              {restaurants.map((r) => (
                <li
                  key={r.id}
                  className="rounded-xl border border-[var(--border-warm)] bg-[var(--bg-cream)] p-2.5 text-xs"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <Link
                        href={`/restaurants/${r.id}`}
                        className="font-bold text-[var(--ink-primary)] hover:text-[var(--accent-orange)]"
                      >
                        {r.name}
                      </Link>
                      <p className="text-[11px] text-[var(--ink-muted)]">
                        {r.cuisine} · {r.city}
                      </p>
                    </div>
                    <span className="inline-flex shrink-0 items-center gap-0.5 rounded-full bg-white px-1.5 py-0.5 font-bold">
                      <Star className="h-3 w-3 fill-amber-400 text-amber-400" />
                      {r.rating.toFixed(1)}
                    </span>
                  </div>
                  <div className="mt-1.5 flex flex-wrap items-center gap-1.5 text-[10px]">
                    <span
                      className={`rounded-full px-1.5 py-0.5 font-semibold ${
                        r.isOpen ? "bg-emerald-100 text-emerald-800" : "bg-red-100 text-red-800"
                      }`}
                    >
                      {r.isOpen ? "Open" : "Closed"}
                    </span>
                    {r.estimatedDeliveryMinutes && (
                      <span className="inline-flex items-center gap-0.5 text-[var(--ink-muted)]">
                        <Clock className="h-2.5 w-2.5" />
                        ~{r.estimatedDeliveryMinutes}m
                      </span>
                    )}
                    {r.hasInstructionLikeText && (
                      <span className="inline-flex items-center gap-0.5 rounded-full bg-amber-100 px-1.5 py-0.5 font-semibold text-amber-800">
                        <ShieldAlert className="h-2.5 w-2.5" />
                        Untrusted text flagged
                      </span>
                    )}
                  </div>
                </li>
              ))}
            </ul>
          </div>
        )}
      </aside>
    </main>
  );
}
