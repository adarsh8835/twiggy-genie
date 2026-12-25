import {
  normalizeApiBaseUrl,
  type AuthenticatedUserResponse,
  type DatasetAllergen,
  type DatasetCity,
  type DietOption,
  type OrderStatus,
} from "@twiggy/shared";

/**
 * Shared sessionStorage key matching `/chat` (`genie-chat.tsx`) so normal
 * restaurant ordering and Genie AI seamlessly share the authenticated session
 * without exposing bearer tokens in URLs, logs, or UI.
 */
export const SESSION_TOKEN_KEY = "twiggy_genie_eval_token";
export const RECENT_ORDERS_KEY = "twiggy_genie_recent_orders_v1";
const MAX_RECENT_ORDERS = 15;
const REQUEST_TIMEOUT_MS = 15_000;

export function getApiBaseUrl(): string {
  return normalizeApiBaseUrl(process.env.NEXT_PUBLIC_API_URL);
}

export class CommerceApiError extends Error {
  public readonly status: number;
  public readonly code: string;
  public readonly details?: unknown;

  constructor(status: number, code: string, message: string, details?: unknown) {
    super(message);
    this.name = "CommerceApiError";
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

export interface ApiCartRestaurant {
  id: string;
  name: string;
  city: string | null;
  cuisine: string | null;
  isOpen: boolean;
  openHours: string | null;
  isOvernightHours?: boolean;
  withinOpenHours?: boolean | null;
  description?: string | null;
  descriptionUntrusted?: true;
  hasInstructionLikeText?: boolean;
}

export interface ApiCartItem {
  dishId: string;
  name: string;
  vegType: "VEG" | "EGG" | "NONVEG";
  isVegetarian: boolean;
  isJainFriendly: boolean;
  allergens: DatasetAllergen[];
  spiceLevel: string;
  spiceLevelValue: number;
  prepTimeMinutes: number | null;
  isAvailable: boolean;
  quantity: number;
  unitPriceInr: number;
  lineTotalInr: number;
  notes: string | null;
}

export interface ApiAppliedPromotion {
  code: string;
  title: string;
  shortLabel: string;
  description: string;
}

export interface ApiCartResponse {
  restaurant: ApiCartRestaurant | null;
  items: ApiCartItem[];
  itemCount: number;
  subtotalInr: number;
  deliveryFeeInr: number;
  taxInr: number;
  discountInr?: number;
  promoCode?: string | null;
  appliedPromotion?: ApiAppliedPromotion | null;
  promoError?: string | null;
  totalInr: number;
  budgetInr: number | null;
  exceedsBudget: boolean;
  requiresHighValueConfirmation: boolean;
  highValueThresholdInr?: number;
  estimatedDeliveryMinutes: number | null;
}

export interface ApiOrderPreviewResponse extends ApiCartResponse {
  confirmationId: string;
  expiresAt: string;
  requiresAdditionalConfirmation: boolean;
  requiresHighValueConfirmation: boolean;
  exceedsProfileBudget: boolean;
  highValueThresholdInr: number;
  additionalConfirmationReason: string | null;
  safetyChecksPassed: boolean;
  deliveryAddress: string | null;
}

export interface ApiOrderItem {
  dishId: string | null;
  name: string;
  unitPriceInr: number;
  quantity: number;
  lineTotalInr: number;
  allergens: DatasetAllergen[];
  dietaryTags: string[];
}

export interface ApiOrderResponse {
  id: string;
  orderNumber: string;
  status: OrderStatus;
  canCancel: boolean;
  allowedNextStatuses: OrderStatus[];
  restaurant: {
    id: string;
    name: string;
    city: string | null;
    cuisine: string | null;
  };
  items: ApiOrderItem[];
  subtotalInr: number;
  deliveryFeeInr: number;
  taxInr: number;
  discountInr?: number;
  promoCode?: string | null;
  totalInr: number;
  deliveryAddress: string;
  specialInstructions: string | null;
  estimatedDeliveryMinutes: number;
  placedAt: string;
  updatedAt: string;
  cancelledAt: string | null;
  cancelReason: string | null;
}

export interface ApiRestaurantSummary {
  id: string;
  name: string;
  city: string | null;
  cuisine: string | null;
  rating: number;
  isOpen: boolean;
  openHours: string | null;
  priceTier: number;
}

export interface ApiRestaurantsResponse {
  restaurants: ApiRestaurantSummary[];
  pagination: {
    page: number;
    limit: number;
    total: number;
    totalPages: number;
  };
}

export interface ApiMenuDish {
  id: string;
  name: string;
  priceInr: number;
  vegType: "VEG" | "EGG" | "NONVEG";
  isJainFriendly: boolean;
  allergens: DatasetAllergen[];
  spiceLevelValue: number;
  prepTimeMinutes: number | null;
  rating: number;
  isAvailable: boolean;
}

export interface ApiMenuResponse {
  restaurant: ApiRestaurantSummary & {
    descriptionUntrusted: true;
    hasInstructionLikeText: boolean;
  };
  dishes: ApiMenuDish[];
  appliedSafetyFilters?: {
    diet: DietOption | null;
    excludedAllergens: DatasetAllergen[];
  };
}

export interface RecentOrderEntry {
  id: string;
  orderNumber: string;
  restaurantName: string;
  totalInr: number;
  placedAt: string;
}

export interface CustomerProfileInput {
  diet: DietOption;
  allergens: DatasetAllergen[];
  city: DatasetCity;
  budget: number;
}

export interface RequestOptions {
  apiBaseUrl?: string;
  fetchImpl?: typeof fetch;
  signal?: AbortSignal;
  timeoutMs?: number;
}

function getAuthHeaders(token?: string | null): Record<string, string> {
  if (!token) return {};
  return { Authorization: `Bearer ${token}` };
}

function parseErrorBody(
  status: number,
  body: unknown,
): CommerceApiError {
  if (body && typeof body === "object" && "error" in body) {
    const errObj = (body as { error?: { code?: unknown; message?: unknown; details?: unknown } })
      .error;
    if (errObj && typeof errObj === "object") {
      return new CommerceApiError(
        status,
        typeof errObj.code === "string" ? errObj.code : `HTTP_${status}`,
        typeof errObj.message === "string"
          ? errObj.message
          : "Request failed. Please try again.",
        errObj.details,
      );
    }
  }
  return new CommerceApiError(
    status,
    `HTTP_${status}`,
    status >= 500
      ? "Twiggy Genie is waking up or temporarily unavailable. Please try again in a moment."
      : "Request failed. Please try again.",
  );
}

async function apiRequest<T>(
  path: string,
  init: RequestInit & { token?: string | null },
  options: RequestOptions = {},
): Promise<T> {
  const baseUrl = options.apiBaseUrl ?? getApiBaseUrl();
  const fetchImpl = options.fetchImpl ?? fetch;
  const timeoutMs = options.timeoutMs ?? REQUEST_TIMEOUT_MS;
  const controller = new AbortController();
  const onExternalAbort = () => controller.abort();
  if (options.signal) {
    if (options.signal.aborted) {
      throw new CommerceApiError(0, "REQUEST_CANCELLED", "Request was cancelled.");
    }
    options.signal.addEventListener("abort", onExternalAbort, { once: true });
  }
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const headers: Record<string, string> = {
      ...(init.body !== undefined ? { "Content-Type": "application/json" } : {}),
      ...getAuthHeaders(init.token),
      ...(init.headers as Record<string, string> | undefined),
    };

    const res = await fetchImpl(`${baseUrl}${path}`, {
      ...init,
      headers,
      cache: "no-store",
      signal: controller.signal,
    });

    const json: unknown = await res.json().catch(() => null);
    if (!res.ok) {
      throw parseErrorBody(res.status, json);
    }
    return json as T;
  } catch (error) {
    if (error instanceof CommerceApiError) {
      throw error;
    }
    if (options.signal?.aborted) {
      throw new CommerceApiError(0, "REQUEST_CANCELLED", "Request was cancelled.");
    }
    if (error instanceof Error && error.name === "AbortError") {
      throw new CommerceApiError(
        504,
        "API_TIMEOUT",
        "Twiggy Genie is waking up or taking longer than usual. Please try again in a moment.",
      );
    }
    throw new CommerceApiError(
      0,
      "NETWORK_ERROR",
      "Unable to reach Twiggy Genie right now. The server may be waking up — please retry shortly.",
    );
  } finally {
    clearTimeout(timer);
    if (options.signal) {
      options.signal.removeEventListener("abort", onExternalAbort);
    }
  }
}

export function loadStoredSessionToken(): string | null {
  if (typeof window === "undefined") return null;
  try {
    const token = window.sessionStorage.getItem(SESSION_TOKEN_KEY);
    return token && token.trim().length > 0 ? token.trim() : null;
  } catch {
    return null;
  }
}

export function saveStoredSessionToken(token: string): void {
  if (typeof window === "undefined") return;
  try {
    window.sessionStorage.setItem(SESSION_TOKEN_KEY, token);
  } catch {
    // sessionStorage unavailable
  }
}

export function clearStoredSessionToken(): void {
  if (typeof window === "undefined") return;
  try {
    window.sessionStorage.removeItem(SESSION_TOKEN_KEY);
  } catch {
    // ignore
  }
}

export function loadRecentOrders(): RecentOrderEntry[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.sessionStorage.getItem(RECENT_ORDERS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (entry): entry is RecentOrderEntry =>
        Boolean(entry) &&
        typeof entry === "object" &&
        typeof (entry as RecentOrderEntry).id === "string" &&
        typeof (entry as RecentOrderEntry).orderNumber === "string",
    );
  } catch {
    return [];
  }
}

export function recordRecentOrder(order: ApiOrderResponse): RecentOrderEntry[] {
  const nextEntry: RecentOrderEntry = {
    id: order.id,
    orderNumber: order.orderNumber,
    restaurantName: order.restaurant.name,
    totalInr: order.totalInr,
    placedAt: order.placedAt,
  };
  const existing = loadRecentOrders().filter((item) => item.id !== order.id);
  const updated = [nextEntry, ...existing].slice(0, MAX_RECENT_ORDERS);
  if (typeof window !== "undefined") {
    try {
      window.sessionStorage.setItem(RECENT_ORDERS_KEY, JSON.stringify(updated));
    } catch {
      // ignore
    }
  }
  return updated;
}

export async function createCustomerSession(
  input: CustomerProfileInput,
  options?: RequestOptions,
): Promise<{ token: string }> {
  return apiRequest<{ token: string }>(
    "/api/eval/token",
    {
      method: "POST",
      body: JSON.stringify({
        diet: input.diet,
        allergens: input.allergens,
        city: input.city,
        budget: Math.max(1, Math.round(input.budget)),
      }),
    },
    options,
  );
}

export async function fetchCurrentUser(
  token: string,
  options?: RequestOptions,
): Promise<AuthenticatedUserResponse> {
  return apiRequest<AuthenticatedUserResponse>(
    "/api/me",
    { method: "GET", token },
    options,
  );
}

export async function fetchLiveRestaurants(
  params: { page?: number; limit?: number; city?: string; isOpen?: boolean } = {},
  token?: string | null,
  options?: RequestOptions,
): Promise<ApiRestaurantsResponse> {
  const qs = new URLSearchParams();
  if (params.page) qs.set("page", String(params.page));
  if (params.limit) qs.set("limit", String(params.limit));
  if (params.city) qs.set("city", params.city);
  if (params.isOpen !== undefined) qs.set("isOpen", String(params.isOpen));
  const query = qs.toString();
  return apiRequest<ApiRestaurantsResponse>(
    `/api/restaurants${query ? `?${query}` : ""}`,
    { method: "GET", token: token ?? null },
    options,
  );
}

export async function fetchLiveMenu(
  restaurantId: string,
  token?: string | null,
  options?: RequestOptions,
): Promise<ApiMenuResponse> {
  return apiRequest<ApiMenuResponse>(
    `/api/restaurants/${encodeURIComponent(restaurantId)}/menu`,
    { method: "GET", token: token ?? null },
    options,
  );
}

export async function fetchCart(
  token: string,
  options?: RequestOptions & { promoCode?: string | null },
): Promise<ApiCartResponse> {
  const qs = options?.promoCode?.trim()
    ? `?promoCode=${encodeURIComponent(options.promoCode.trim().toUpperCase())}`
    : "";
  return apiRequest<ApiCartResponse>(
    `/api/cart${qs}`,
    { method: "GET", token },
    options,
  );
}

export async function addCartItem(
  token: string,
  payload: {
    dishId: string;
    quantity?: number;
    mode?: "increment" | "set";
    replaceCart?: boolean;
    notes?: string;
  },
  options?: RequestOptions,
): Promise<ApiCartResponse> {
  return apiRequest<ApiCartResponse>(
    "/api/cart/items",
    {
      method: "POST",
      token,
      body: JSON.stringify({
        dishId: payload.dishId,
        quantity: payload.quantity ?? 1,
        mode: payload.mode ?? "increment",
        replaceCart: payload.replaceCart ?? false,
        ...(payload.notes ? { notes: payload.notes } : {}),
      }),
    },
    options,
  );
}

export async function updateCartItem(
  token: string,
  dishId: string,
  payload: { quantity: number; notes?: string },
  options?: RequestOptions,
): Promise<ApiCartResponse> {
  return apiRequest<ApiCartResponse>(
    `/api/cart/items/${encodeURIComponent(dishId)}`,
    {
      method: "PATCH",
      token,
      body: JSON.stringify({
        quantity: payload.quantity,
        ...(payload.notes !== undefined ? { notes: payload.notes } : {}),
      }),
    },
    options,
  );
}

export async function requestOrderPreview(
  token: string,
  payload: {
    deliveryAddress?: string;
    specialInstructions?: string;
    promoCode?: string;
  } = {},
  options?: RequestOptions,
): Promise<ApiOrderPreviewResponse> {
  return apiRequest<ApiOrderPreviewResponse>(
    "/api/orders/preview",
    {
      method: "POST",
      token,
      body: JSON.stringify({
        ...(payload.deliveryAddress?.trim()
          ? { deliveryAddress: payload.deliveryAddress.trim() }
          : {}),
        ...(payload.specialInstructions?.trim()
          ? { specialInstructions: payload.specialInstructions.trim() }
          : {}),
        ...(payload.promoCode?.trim()
          ? { promoCode: payload.promoCode.trim().toUpperCase() }
          : {}),
      }),
    },
    options,
  );
}

export async function placeCustomerOrder(
  token: string,
  payload: {
    confirmationId: string;
    deliveryAddress: string;
    specialInstructions?: string;
    promoCode?: string;
    confirmHighValue?: boolean;
  },
  options?: RequestOptions,
): Promise<ApiOrderResponse> {
  return apiRequest<ApiOrderResponse>(
    "/api/orders",
    {
      method: "POST",
      token,
      body: JSON.stringify({
        confirmationId: payload.confirmationId,
        deliveryAddress: payload.deliveryAddress.trim(),
        ...(payload.specialInstructions?.trim()
          ? { specialInstructions: payload.specialInstructions.trim() }
          : {}),
        ...(payload.promoCode?.trim()
          ? { promoCode: payload.promoCode.trim().toUpperCase() }
          : {}),
        confirmHighValue: payload.confirmHighValue ?? false,
      }),
    },
    options,
  );
}

export async function fetchOrderById(
  token: string,
  orderId: string,
  options?: RequestOptions,
): Promise<ApiOrderResponse> {
  return apiRequest<ApiOrderResponse>(
    `/api/orders/${encodeURIComponent(orderId.trim())}`,
    { method: "GET", token },
    options,
  );
}

export async function cancelCustomerOrder(
  token: string,
  orderId: string,
  reason?: string,
  options?: RequestOptions,
): Promise<ApiOrderResponse> {
  return apiRequest<ApiOrderResponse>(
    `/api/orders/${encodeURIComponent(orderId.trim())}/cancel`,
    {
      method: "POST",
      token,
      body: JSON.stringify(reason?.trim() ? { reason: reason.trim() } : {}),
    },
    options,
  );
}
