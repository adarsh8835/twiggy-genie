"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import {
  HIGH_VALUE_ORDER_THRESHOLD_INR,
  type AuthenticatedUserResponse,
} from "@twiggy/shared";
import {
  CommerceApiError,
  addCartItem,
  cancelCustomerOrder,
  clearStoredSessionToken,
  createCustomerSession,
  fetchCart,
  fetchCurrentUser,
  fetchOrderById,
  loadRecentOrders,
  loadStoredSessionToken,
  placeCustomerOrder,
  recordRecentOrder,
  requestOrderPreview,
  saveStoredSessionToken,
  updateCartItem,
  type ApiAppliedPromotion,
  type ApiCartItem,
  type ApiCartRestaurant,
  type ApiOrderPreviewResponse,
  type ApiOrderResponse,
  type CustomerProfileInput,
  type RecentOrderEntry,
} from "@/lib/commerce-api";
import type { DatasetDish, DatasetRestaurant } from "@/lib/catalog-utils";

export interface CartTotalsSummary {
  itemCount: number;
  subtotalInr: number;
  deliveryFeeInr: number;
  taxInr: number;
  discountInr: number;
  totalInr: number;
  highValueThresholdExceeded: boolean;
  budgetExceeded: boolean;
  remainingBudgetInr: number;
  estimatedDeliveryMinutes: number | null;
}

interface PendingSwitch {
  restaurant: DatasetRestaurant;
  dish: DatasetDish;
}

interface PendingAdd {
  restaurant: DatasetRestaurant;
  dish: DatasetDish;
}

const EMPTY_TOTALS: CartTotalsSummary = {
  itemCount: 0,
  subtotalInr: 0,
  deliveryFeeInr: 0,
  taxInr: 0,
  discountInr: 0,
  totalInr: 0,
  highValueThresholdExceeded: false,
  budgetExceeded: false,
  remainingBudgetInr: 0,
  estimatedDeliveryMinutes: null,
};

interface CartContextValue {
  // Auth / profile state
  authReady: boolean;
  isAuthenticated: boolean;
  sessionToken: string | null;
  profile: AuthenticatedUserResponse["profile"];
  authBusy: boolean;
  startSession: (input: CustomerProfileInput) => Promise<boolean>;
  signOut: () => void;

  // Real PostgreSQL cart state
  restaurant: ApiCartRestaurant | null;
  items: ApiCartItem[];
  budgetInr: number | null;
  totals: CartTotalsSummary;
  cartLoading: boolean;
  pendingDishId: string | null;
  cartError: string | null;
  clearCartError: () => void;
  refreshCart: () => Promise<void>;

  // Promotions state
  promoCode: string | null;
  appliedPromotion: ApiAppliedPromotion | null;
  promoError: string | null;
  applyPromoCode: (code: string) => Promise<boolean>;
  removePromoCode: () => Promise<void>;

  // Order preview, placement, tracking & cancellation
  preview: ApiOrderPreviewResponse | null;
  activeOrder: ApiOrderResponse | null;
  recentOrders: RecentOrderEntry[];
  checkoutBusy: boolean;
  generateOrderPreview: (deliveryAddress?: string, specialInstructions?: string) => Promise<boolean>;
  confirmOrder: (params: {
    deliveryAddress: string;
    specialInstructions?: string;
    confirmHighValue: boolean;
  }) => Promise<boolean>;
  clearPreview: () => void;
  trackOrder: (orderId: string) => Promise<ApiOrderResponse | null>;
  cancelOrder: (orderId: string, reason?: string) => Promise<ApiOrderResponse | null>;

  // Drawer & UI state
  isDrawerOpen: boolean;
  pendingSwitch: PendingSwitch | null;
  pendingAdd: PendingAdd | null;
  toastMessage: string | null;
  openDrawer: () => void;
  closeDrawer: () => void;
  addItem: (restaurant: DatasetRestaurant, dish: DatasetDish) => Promise<void>;
  confirmSwitchAndAdd: () => Promise<void>;
  cancelSwitch: () => void;
  incrementItem: (dishId: string) => Promise<void>;
  decrementItem: (dishId: string) => Promise<void>;
  removeItem: (dishId: string) => Promise<void>;
  clearCart: () => Promise<void>;
  getItemQuantity: (dishId: string) => number;
  dismissToast: () => void;
}

const CartContext = createContext<CartContextValue | null>(null);

export function CartProvider({ children }: { children: ReactNode }) {
  const [sessionToken, setSessionToken] = useState<string | null>(null);
  const [profile, setProfile] = useState<AuthenticatedUserResponse["profile"]>(null);
  const [authReady, setAuthReady] = useState(false);
  const [authBusy, setAuthBusy] = useState(false);

  const [restaurant, setRestaurant] = useState<ApiCartRestaurant | null>(null);
  const [items, setItems] = useState<ApiCartItem[]>([]);
  const [subtotalInr, setSubtotalInr] = useState(0);
  const [deliveryFeeInr, setDeliveryFeeInr] = useState(0);
  const [taxInr, setTaxInr] = useState(0);
  const [discountInr, setDiscountInr] = useState(0);
  const [promoCode, setPromoCode] = useState<string | null>(null);
  const [appliedPromotion, setAppliedPromotion] = useState<ApiAppliedPromotion | null>(null);
  const [promoError, setPromoError] = useState<string | null>(null);
  const [totalInr, setTotalInr] = useState(0);
  const [budgetInr, setBudgetInr] = useState<number | null>(null);
  const [exceedsBudget, setExceedsBudget] = useState(false);
  const [requiresHighValue, setRequiresHighValue] = useState(false);
  const [estimatedDeliveryMinutes, setEstimatedDeliveryMinutes] = useState<number | null>(null);

  const [cartLoading, setCartLoading] = useState(false);
  const [pendingDishId, setPendingDishId] = useState<string | null>(null);
  const [cartError, setCartError] = useState<string | null>(null);

  const [preview, setPreview] = useState<ApiOrderPreviewResponse | null>(null);
  const [activeOrder, setActiveOrder] = useState<ApiOrderResponse | null>(null);
  const [recentOrders, setRecentOrders] = useState<RecentOrderEntry[]>([]);
  const [checkoutBusy, setCheckoutBusy] = useState(false);

  const [isDrawerOpen, setIsDrawerOpen] = useState(false);
  const [pendingSwitch, setPendingSwitch] = useState<PendingSwitch | null>(null);
  const [pendingAdd, setPendingAdd] = useState<PendingAdd | null>(null);
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  const tokenRef = useRef<string | null>(null);
  tokenRef.current = sessionToken;
  const promoCodeRef = useRef<string | null>(null);
  promoCodeRef.current = promoCode;

  const applyCart = useCallback((data: Awaited<ReturnType<typeof fetchCart>>) => {
    setRestaurant(data.restaurant);
    setItems(data.items);
    setSubtotalInr(data.subtotalInr);
    setDeliveryFeeInr(data.deliveryFeeInr);
    setTaxInr(data.taxInr);
    setDiscountInr(data.discountInr ?? 0);
    setAppliedPromotion(data.appliedPromotion ?? null);
    setPromoError(data.promoError ?? null);
    if (data.promoCode) {
      setPromoCode(data.promoCode);
    } else if (data.promoError) {
      setPromoCode(null);
    }
    setTotalInr(data.totalInr);
    setBudgetInr(data.budgetInr);
    setExceedsBudget(data.exceedsBudget);
    setRequiresHighValue(
      data.requiresHighValueConfirmation || data.totalInr > HIGH_VALUE_ORDER_THRESHOLD_INR,
    );
    setEstimatedDeliveryMinutes(data.estimatedDeliveryMinutes);
  }, []);

  const resetCartState = useCallback(() => {
    setRestaurant(null);
    setItems([]);
    setSubtotalInr(0);
    setDeliveryFeeInr(0);
    setTaxInr(0);
    setDiscountInr(0);
    setPromoCode(null);
    setAppliedPromotion(null);
    setPromoError(null);
    setTotalInr(0);
    setBudgetInr(null);
    setExceedsBudget(false);
    setRequiresHighValue(false);
    setEstimatedDeliveryMinutes(null);
    setPreview(null);
  }, []);

  const handleAuthExpiry = useCallback(() => {
    clearStoredSessionToken();
    setSessionToken(null);
    setProfile(null);
    resetCartState();
    setCartError("Your session has expired. Please set your dietary profile to continue ordering.");
  }, [resetCartState]);

  const hydrateSession = useCallback(
    async (token: string, signal?: AbortSignal) => {
      setCartLoading(true);
      try {
        const [me, cart] = await Promise.all([
          fetchCurrentUser(token, { signal }),
          fetchCart(token, { signal }),
        ]);
        if (signal?.aborted) return;
        setSessionToken(token);
        setProfile(me.profile);
        applyCart(cart);
        setCartError(null);
      } catch (error) {
        if (signal?.aborted) return;
        if (error instanceof CommerceApiError && error.status === 401) {
          clearStoredSessionToken();
          setSessionToken(null);
          setProfile(null);
          resetCartState();
        } else if (error instanceof CommerceApiError && error.code !== "REQUEST_CANCELLED") {
          setSessionToken(token);
          setCartError(error.message);
        }
      } finally {
        if (!signal?.aborted) {
          setCartLoading(false);
          setAuthReady(true);
        }
      }
    },
    [applyCart, resetCartState],
  );

  // Initial load: restore shared customer session & fetch real PostgreSQL cart
  useEffect(() => {
    setRecentOrders(loadRecentOrders());
    const saved = loadStoredSessionToken();
    if (!saved) {
      setAuthReady(true);
      return;
    }
    const controller = new AbortController();
    void hydrateSession(saved, controller.signal);
    return () => controller.abort();
  }, [hydrateSession]);

  // Keep cart synced if the user switches back from Genie AI (/chat) or another tab focus
  useEffect(() => {
    const onFocus = () => {
      const saved = loadStoredSessionToken();
      if (saved && saved !== tokenRef.current) {
        void hydrateSession(saved);
        return;
      }
      if (saved && tokenRef.current) {
        void fetchCart(saved, { promoCode: promoCodeRef.current })
          .then((cart) => applyCart(cart))
          .catch((error) => {
            if (error instanceof CommerceApiError && error.status === 401) {
              handleAuthExpiry();
            }
          });
      }
    };
    window.addEventListener("focus", onFocus);
    return () => window.removeEventListener("focus", onFocus);
  }, [applyCart, handleAuthExpiry, hydrateSession]);

  useEffect(() => {
    if (!toastMessage) return;
    const timer = window.setTimeout(() => setToastMessage(null), 3200);
    return () => window.clearTimeout(timer);
  }, [toastMessage]);

  const refreshCart = useCallback(async () => {
    const token = tokenRef.current ?? loadStoredSessionToken();
    if (!token) return;
    setCartLoading(true);
    try {
      const cart = await fetchCart(token, { promoCode: promoCodeRef.current });
      applyCart(cart);
      setCartError(null);
    } catch (error) {
      if (error instanceof CommerceApiError && error.status === 401) {
        handleAuthExpiry();
      } else {
        setCartError(
          error instanceof CommerceApiError
            ? error.message
            : "Unable to refresh cart right now.",
        );
      }
    } finally {
      setCartLoading(false);
    }
  }, [applyCart, handleAuthExpiry]);

  const applyPromoCode = useCallback(
    async (rawCode: string): Promise<boolean> => {
      const normalized = rawCode.trim().toUpperCase();
      if (!normalized) {
        setPromoError("Please enter a promo code.");
        return false;
      }
      const token = tokenRef.current ?? loadStoredSessionToken();
      if (!token) {
        setPromoError("Set your dietary profile first to apply an offer.");
        setIsDrawerOpen(true);
        return false;
      }
      setCartLoading(true);
      setPromoError(null);
      try {
        const cart = await fetchCart(token, { promoCode: normalized });
        applyCart(cart);
        setPreview(null); // Re-preview with new promo before placing order
        if (cart.appliedPromotion && (cart.discountInr ?? 0) > 0) {
          setPromoCode(cart.appliedPromotion.code);
          setToastMessage(`Offer ${cart.appliedPromotion.code} applied! Saved ₹${cart.discountInr}`);
          return true;
        }
        return false;
      } catch (error) {
        if (error instanceof CommerceApiError && error.status === 401) {
          handleAuthExpiry();
          return false;
        }
        setPromoError(
          error instanceof CommerceApiError
            ? error.message
            : "Could not validate promo code right now.",
        );
        return false;
      } finally {
        setCartLoading(false);
      }
    },
    [applyCart, handleAuthExpiry],
  );

  const removePromoCode = useCallback(async () => {
    setPromoCode(null);
    setAppliedPromotion(null);
    setPromoError(null);
    setPreview(null);
    const token = tokenRef.current ?? loadStoredSessionToken();
    if (!token) return;
    setCartLoading(true);
    try {
      const cart = await fetchCart(token, { promoCode: null });
      applyCart(cart);
    } catch {
      // Keep cleared state gracefully
    } finally {
      setCartLoading(false);
    }
  }, [applyCart]);

  const executeAddDish = useCallback(
    async (
      token: string,
      rest: DatasetRestaurant,
      dish: DatasetDish,
      replaceCart = false,
    ) => {
      setPendingDishId(dish.id);
      setCartError(null);
      try {
        const updated = await addCartItem(token, {
          dishId: dish.id,
          quantity: 1,
          mode: "increment",
          replaceCart,
        });
        applyCart(updated);
        // Any cart mutation invalidates an existing preview confirmation
        setPreview(null);
        setToastMessage(
          replaceCart
            ? `Cart switched to ${rest.name}`
            : `Added ${dish.name} to cart`,
        );
      } catch (error) {
        if (error instanceof CommerceApiError) {
          if (error.status === 401) {
            handleAuthExpiry();
            setPendingAdd({ restaurant: rest, dish });
            setIsDrawerOpen(true);
            return;
          }
          if (error.code === "CART_RESTAURANT_CONFLICT") {
            setPendingSwitch({ restaurant: rest, dish });
            return;
          }
          setCartError(error.message);
          setToastMessage(error.message);
          setIsDrawerOpen(true);
          return;
        }
        setCartError("Could not add dish right now. Please try again.");
      } finally {
        setPendingDishId(null);
      }
    },
    [applyCart, handleAuthExpiry],
  );

  const startSession = useCallback(
    async (input: CustomerProfileInput): Promise<boolean> => {
      setAuthBusy(true);
      setCartError(null);
      try {
        const { token } = await createCustomerSession(input);
        saveStoredSessionToken(token);
        const [me, cart] = await Promise.all([
          fetchCurrentUser(token),
          fetchCart(token),
        ]);
        setSessionToken(token);
        setProfile(me.profile);
        applyCart(cart);
        setPreview(null);
        setActiveOrder(null);

        if (pendingAdd) {
          const queued = pendingAdd;
          setPendingAdd(null);
          await executeAddDish(token, queued.restaurant, queued.dish, false);
        } else {
          setToastMessage(`Ordering profile saved for ${input.city}`);
        }
        return true;
      } catch (error) {
        setCartError(
          error instanceof CommerceApiError
            ? error.message
            : "Unable to create ordering session. Please retry.",
        );
        return false;
      } finally {
        setAuthBusy(false);
      }
    },
    [applyCart, executeAddDish, pendingAdd],
  );

  const signOut = useCallback(() => {
    clearStoredSessionToken();
    setSessionToken(null);
    setProfile(null);
    setPendingAdd(null);
    setPendingSwitch(null);
    setCartError(null);
    setActiveOrder(null);
    resetCartState();
  }, [resetCartState]);

  const addItem = useCallback(
    async (rest: DatasetRestaurant, dish: DatasetDish) => {
      if (!rest.is_open) {
        setToastMessage(`${rest.name} is currently closed and not taking orders.`);
        return;
      }
      const token = tokenRef.current;
      if (!token) {
        setPendingAdd({ restaurant: rest, dish });
        setIsDrawerOpen(true);
        return;
      }
      await executeAddDish(token, rest, dish, false);
    },
    [executeAddDish],
  );

  const confirmSwitchAndAdd = useCallback(async () => {
    if (!pendingSwitch) return;
    const token = tokenRef.current;
    const target = pendingSwitch;
    setPendingSwitch(null);
    if (!token) {
      setPendingAdd(target);
      setIsDrawerOpen(true);
      return;
    }
    await executeAddDish(token, target.restaurant, target.dish, true);
  }, [executeAddDish, pendingSwitch]);

  const cancelSwitch = useCallback(() => {
    setPendingSwitch(null);
  }, []);

  const mutateQuantity = useCallback(
    async (dishId: string, nextQuantity: number) => {
      const token = tokenRef.current;
      if (!token) {
        setIsDrawerOpen(true);
        return;
      }
      setPendingDishId(dishId);
      setCartError(null);
      try {
        const updated = await updateCartItem(token, dishId, {
          quantity: Math.max(0, nextQuantity),
        });
        applyCart(updated);
        // Cart changed — discard any stale preview confirmation
        setPreview(null);
      } catch (error) {
        if (error instanceof CommerceApiError) {
          if (error.status === 401) {
            handleAuthExpiry();
            return;
          }
          setCartError(error.message);
          setToastMessage(error.message);
          return;
        }
        setCartError("Unable to update item quantity right now.");
      } finally {
        setPendingDishId(null);
      }
    },
    [applyCart, handleAuthExpiry],
  );

  const incrementItem = useCallback(
    async (dishId: string) => {
      const current = items.find((item) => item.dishId === dishId)?.quantity ?? 0;
      await mutateQuantity(dishId, current + 1);
    },
    [items, mutateQuantity],
  );

  const decrementItem = useCallback(
    async (dishId: string) => {
      const current = items.find((item) => item.dishId === dishId)?.quantity ?? 0;
      await mutateQuantity(dishId, Math.max(0, current - 1));
    },
    [items, mutateQuantity],
  );

  const removeItem = useCallback(
    async (dishId: string) => {
      await mutateQuantity(dishId, 0);
    },
    [mutateQuantity],
  );

  const clearCart = useCallback(async () => {
    const token = tokenRef.current;
    if (!token || items.length === 0) return;
    setCartLoading(true);
    setCartError(null);
    try {
      let latest = null;
      for (const item of items) {
        latest = await updateCartItem(token, item.dishId, { quantity: 0 });
      }
      if (latest) {
        applyCart(latest);
      } else {
        resetCartState();
      }
      setPreview(null);
    } catch (error) {
      if (error instanceof CommerceApiError && error.status === 401) {
        handleAuthExpiry();
        return;
      }
      setCartError(
        error instanceof CommerceApiError
          ? error.message
          : "Unable to clear cart right now.",
      );
      await refreshCart();
    } finally {
      setCartLoading(false);
    }
  }, [applyCart, handleAuthExpiry, items, refreshCart, resetCartState]);

  const generateOrderPreview = useCallback(
    async (deliveryAddress?: string, specialInstructions?: string): Promise<boolean> => {
      const token = tokenRef.current;
      if (!token) {
        setIsDrawerOpen(true);
        return false;
      }
      setCheckoutBusy(true);
      setCartError(null);
      try {
        const result = await requestOrderPreview(token, {
          deliveryAddress,
          specialInstructions,
          ...(promoCodeRef.current ? { promoCode: promoCodeRef.current } : {}),
        });
        setPreview(result);
        applyCart(result);
        return true;
      } catch (error) {
        if (error instanceof CommerceApiError) {
          if (error.status === 401) {
            handleAuthExpiry();
            return false;
          }
          setCartError(error.message);
          return false;
        }
        setCartError("Unable to generate order preview right now. Please retry.");
        return false;
      } finally {
        setCheckoutBusy(false);
      }
    },
    [applyCart, handleAuthExpiry],
  );

  const confirmOrder = useCallback(
    async (params: {
      deliveryAddress: string;
      specialInstructions?: string;
      confirmHighValue: boolean;
    }): Promise<boolean> => {
      const token = tokenRef.current;
      if (!token || !preview) {
        setCartError("Please generate an order preview before confirming.");
        return false;
      }
      const trimmedAddress = params.deliveryAddress.trim();
      if (!trimmedAddress) {
        setCartError("Please enter a delivery address before placing your order.");
        return false;
      }
      if (Date.parse(preview.expiresAt) <= Date.now()) {
        setPreview(null);
        setCartError("This preview has expired. Please preview your order again.");
        return false;
      }
      if (preview.requiresAdditionalConfirmation && !params.confirmHighValue) {
        setCartError(
          "Please check the additional approval box before placing this order.",
        );
        return false;
      }

      setCheckoutBusy(true);
      setCartError(null);
      try {
        const placed = await placeCustomerOrder(token, {
          confirmationId: preview.confirmationId,
          deliveryAddress: trimmedAddress,
          specialInstructions: params.specialInstructions,
          ...(preview.promoCode ? { promoCode: preview.promoCode } : {}),
          confirmHighValue: params.confirmHighValue,
        });
        setActiveOrder(placed);
        setRecentOrders(recordRecentOrder(placed));
        setPreview(null);
        setPromoCode(null);
        setAppliedPromotion(null);
        setPromoError(null);
        const refreshed = await fetchCart(token);
        applyCart(refreshed);
        setToastMessage(`Order ${placed.orderNumber} placed!`);
        return true;
      } catch (error) {
        if (error instanceof CommerceApiError) {
          if (error.status === 401) {
            handleAuthExpiry();
            return false;
          }
          if (
            error.code === "CONFIRMATION_EXPIRED" ||
            error.code === "CONFIRMATION_ALREADY_USED" ||
            error.code === "CART_CHANGED" ||
            error.code === "INVALID_CONFIRMATION"
          ) {
            setPreview(null);
            await refreshCart();
          }
          setCartError(error.message);
          return false;
        }
        setCartError("Order placement failed. No order was confirmed.");
        return false;
      } finally {
        setCheckoutBusy(false);
      }
    },
    [applyCart, handleAuthExpiry, preview, refreshCart],
  );

  const trackOrder = useCallback(
    async (orderId: string): Promise<ApiOrderResponse | null> => {
      const token = tokenRef.current ?? loadStoredSessionToken();
      if (!token) {
        setCartError("Start a session to track your orders.");
        return null;
      }
      setCheckoutBusy(true);
      setCartError(null);
      try {
        const fetched = await fetchOrderById(token, orderId);
        setActiveOrder(fetched);
        setRecentOrders(recordRecentOrder(fetched));
        return fetched;
      } catch (error) {
        if (error instanceof CommerceApiError && error.status === 401) {
          handleAuthExpiry();
          return null;
        }
        setCartError(
          error instanceof CommerceApiError
            ? error.message
            : "Unable to fetch order status right now.",
        );
        return null;
      } finally {
        setCheckoutBusy(false);
      }
    },
    [handleAuthExpiry],
  );

  const cancelOrder = useCallback(
    async (orderId: string, reason?: string): Promise<ApiOrderResponse | null> => {
      const token = tokenRef.current ?? loadStoredSessionToken();
      if (!token) {
        setCartError("Start a session to manage your orders.");
        return null;
      }
      setCheckoutBusy(true);
      setCartError(null);
      try {
        const cancelled = await cancelCustomerOrder(token, orderId, reason);
        setActiveOrder(cancelled);
        setRecentOrders(recordRecentOrder(cancelled));
        setToastMessage(`Order ${cancelled.orderNumber} cancelled`);
        return cancelled;
      } catch (error) {
        if (error instanceof CommerceApiError && error.status === 401) {
          handleAuthExpiry();
          return null;
        }
        setCartError(
          error instanceof CommerceApiError
            ? error.message
            : "Unable to cancel order right now.",
        );
        return null;
      } finally {
        setCheckoutBusy(false);
      }
    },
    [handleAuthExpiry],
  );

  const getItemQuantity = useCallback(
    (dishId: string) => items.find((line) => line.dishId === dishId)?.quantity ?? 0,
    [items],
  );

  const totals = useMemo<CartTotalsSummary>(() => {
    const itemCount = items.reduce((sum, item) => sum + item.quantity, 0);
    if (itemCount === 0) return EMPTY_TOTALS;
    const remainingBudgetInr =
      budgetInr !== null && budgetInr > 0 ? Math.max(0, budgetInr - totalInr) : 0;
    return {
      itemCount,
      subtotalInr,
      deliveryFeeInr,
      taxInr,
      discountInr,
      totalInr,
      highValueThresholdExceeded: requiresHighValue,
      budgetExceeded: exceedsBudget,
      remainingBudgetInr,
      estimatedDeliveryMinutes,
    };
  }, [
    budgetInr,
    deliveryFeeInr,
    discountInr,
    estimatedDeliveryMinutes,
    exceedsBudget,
    items,
    requiresHighValue,
    subtotalInr,
    taxInr,
    totalInr,
  ]);

  const value = useMemo<CartContextValue>(
    () => ({
      authReady,
      isAuthenticated: Boolean(sessionToken),
      sessionToken,
      profile,
      authBusy,
      startSession,
      signOut,
      restaurant,
      items,
      budgetInr,
      totals,
      cartLoading,
      pendingDishId,
      cartError,
      clearCartError: () => setCartError(null),
      refreshCart,
      promoCode,
      appliedPromotion,
      promoError,
      applyPromoCode,
      removePromoCode,
      preview,
      activeOrder,
      recentOrders,
      checkoutBusy,
      generateOrderPreview,
      confirmOrder,
      clearPreview: () => setPreview(null),
      trackOrder,
      cancelOrder,
      isDrawerOpen,
      pendingSwitch,
      pendingAdd,
      toastMessage,
      openDrawer: () => setIsDrawerOpen(true),
      closeDrawer: () => setIsDrawerOpen(false),
      addItem,
      confirmSwitchAndAdd,
      cancelSwitch,
      incrementItem,
      decrementItem,
      removeItem,
      clearCart,
      getItemQuantity,
      dismissToast: () => setToastMessage(null),
    }),
    [
      authReady,
      sessionToken,
      profile,
      authBusy,
      startSession,
      signOut,
      restaurant,
      items,
      budgetInr,
      totals,
      cartLoading,
      pendingDishId,
      cartError,
      refreshCart,
      promoCode,
      appliedPromotion,
      promoError,
      applyPromoCode,
      removePromoCode,
      preview,
      activeOrder,
      recentOrders,
      checkoutBusy,
      generateOrderPreview,
      confirmOrder,
      trackOrder,
      cancelOrder,
      isDrawerOpen,
      pendingSwitch,
      pendingAdd,
      toastMessage,
      addItem,
      confirmSwitchAndAdd,
      cancelSwitch,
      incrementItem,
      decrementItem,
      removeItem,
      clearCart,
      getItemQuantity,
    ],
  );

  return <CartContext.Provider value={value}>{children}</CartContext.Provider>;
}

export function useCart(): CartContextValue {
  const ctx = useContext(CartContext);
  if (!ctx) {
    throw new Error("useCart must be used within CartProvider");
  }
  return ctx;
}
