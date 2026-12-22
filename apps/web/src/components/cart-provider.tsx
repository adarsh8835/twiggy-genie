"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import {
  calculateCartTotals,
  type CartTotals,
  type DatasetDish,
  type DatasetRestaurant,
} from "@/lib/catalog-utils";

const STORAGE_KEY = "twiggy-genie-cart-v1";
const BUDGET_STORAGE_KEY = "twiggy-genie-budget-v1";
const DEFAULT_BUDGET_INR = 500;

export interface CartLineItem {
  dishId: string;
  restaurantId: string;
  name: string;
  price: number;
  vegType: DatasetDish["veg_type"];
  jainFriendly: boolean;
  allergens: string[];
  prepMinutes: number;
  quantity: number;
}

export interface CartRestaurantInfo {
  id: string;
  name: string;
  city: string;
  cuisine: string;
}

interface PendingSwitch {
  restaurant: DatasetRestaurant;
  dish: DatasetDish;
}

interface CartContextValue {
  restaurant: CartRestaurantInfo | null;
  items: CartLineItem[];
  budgetInr: number;
  totals: CartTotals;
  isDrawerOpen: boolean;
  pendingSwitch: PendingSwitch | null;
  toastMessage: string | null;
  openDrawer: () => void;
  closeDrawer: () => void;
  setBudgetInr: (budget: number) => void;
  addItem: (restaurant: DatasetRestaurant, dish: DatasetDish) => void;
  confirmSwitchAndAdd: () => void;
  cancelSwitch: () => void;
  incrementItem: (dishId: string) => void;
  decrementItem: (dishId: string) => void;
  removeItem: (dishId: string) => void;
  clearCart: () => void;
  getItemQuantity: (dishId: string) => number;
  dismissToast: () => void;
}

const CartContext = createContext<CartContextValue | null>(null);

interface StoredCartState {
  restaurant: CartRestaurantInfo | null;
  items: CartLineItem[];
}

export function CartProvider({ children }: { children: ReactNode }) {
  const [restaurant, setRestaurant] = useState<CartRestaurantInfo | null>(null);
  const [items, setItems] = useState<CartLineItem[]>([]);
  const [budgetInr, setBudgetInrState] = useState<number>(DEFAULT_BUDGET_INR);
  const [hydrated, setHydrated] = useState(false);
  const [isDrawerOpen, setIsDrawerOpen] = useState(false);
  const [pendingSwitch, setPendingSwitch] = useState<PendingSwitch | null>(null);
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  useEffect(() => {
    try {
      const rawCart = window.localStorage.getItem(STORAGE_KEY);
      if (rawCart) {
        const parsed = JSON.parse(rawCart) as StoredCartState;
        if (parsed && Array.isArray(parsed.items)) {
          setRestaurant(parsed.restaurant ?? null);
          setItems(parsed.items);
        }
      }
      const rawBudget = window.localStorage.getItem(BUDGET_STORAGE_KEY);
      if (rawBudget) {
        const num = Number(rawBudget);
        if (Number.isFinite(num) && num >= 0 && num <= 50000) {
          setBudgetInrState(Math.round(num));
        }
      }
    } catch {
      // Ignore corrupt localStorage and start fresh
    } finally {
      setHydrated(true);
    }
  }, []);

  useEffect(() => {
    if (!hydrated) return;
    try {
      const payload: StoredCartState = { restaurant, items };
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(payload));
    } catch {
      // Storage may be full or disabled
    }
  }, [hydrated, restaurant, items]);

  useEffect(() => {
    if (!hydrated) return;
    try {
      window.localStorage.setItem(BUDGET_STORAGE_KEY, String(budgetInr));
    } catch {
      // Ignore storage error
    }
  }, [hydrated, budgetInr]);

  useEffect(() => {
    if (!toastMessage) return;
    const timer = window.setTimeout(() => setToastMessage(null), 2600);
    return () => window.clearTimeout(timer);
  }, [toastMessage]);

  const setBudgetInr = useCallback((budget: number) => {
    if (!Number.isFinite(budget)) return;
    setBudgetInrState(Math.max(0, Math.min(50000, Math.round(budget))));
  }, []);

  const insertDish = useCallback((rest: DatasetRestaurant, dish: DatasetDish) => {
    setRestaurant({
      id: rest.id,
      name: rest.name,
      city: rest.city,
      cuisine: rest.cuisine,
    });
    setItems((prev) => {
      const existing = prev.find((line) => line.dishId === dish.id);
      if (existing) {
        return prev.map((line) =>
          line.dishId === dish.id ? { ...line, quantity: line.quantity + 1 } : line,
        );
      }
      return [
        ...prev,
        {
          dishId: dish.id,
          restaurantId: rest.id,
          name: dish.name,
          price: dish.price,
          vegType: dish.veg_type,
          jainFriendly: dish.jain_friendly,
          allergens: dish.allergens,
          prepMinutes: dish.prep_minutes,
          quantity: 1,
        },
      ];
    });
    setToastMessage(`Added ${dish.name} to preview cart`);
  }, []);

  const addItem = useCallback(
    (rest: DatasetRestaurant, dish: DatasetDish) => {
      if (!rest.is_open) {
        setToastMessage(`${rest.name} is currently closed and not taking orders.`);
        return;
      }
      if (restaurant && restaurant.id !== rest.id && items.length > 0) {
        setPendingSwitch({ restaurant: rest, dish });
        return;
      }
      insertDish(rest, dish);
    },
    [restaurant, items.length, insertDish],
  );

  const confirmSwitchAndAdd = useCallback(() => {
    if (!pendingSwitch) return;
    const { restaurant: nextRest, dish: nextDish } = pendingSwitch;
    setItems([
      {
        dishId: nextDish.id,
        restaurantId: nextRest.id,
        name: nextDish.name,
        price: nextDish.price,
        vegType: nextDish.veg_type,
        jainFriendly: nextDish.jain_friendly,
        allergens: nextDish.allergens,
        prepMinutes: nextDish.prep_minutes,
        quantity: 1,
      },
    ]);
    setRestaurant({
      id: nextRest.id,
      name: nextRest.name,
      city: nextRest.city,
      cuisine: nextRest.cuisine,
    });
    setPendingSwitch(null);
    setToastMessage(`Cart switched to ${nextRest.name}`);
  }, [pendingSwitch]);

  const cancelSwitch = useCallback(() => {
    setPendingSwitch(null);
  }, []);

  const incrementItem = useCallback((dishId: string) => {
    setItems((prev) =>
      prev.map((line) =>
        line.dishId === dishId ? { ...line, quantity: Math.min(25, line.quantity + 1) } : line,
      ),
    );
  }, []);

  const decrementItem = useCallback((dishId: string) => {
    setItems((prev) => {
      const next = prev
        .map((line) =>
          line.dishId === dishId ? { ...line, quantity: line.quantity - 1 } : line,
        )
        .filter((line) => line.quantity > 0);
      if (next.length === 0) {
        setRestaurant(null);
      }
      return next;
    });
  }, []);

  const removeItem = useCallback((dishId: string) => {
    setItems((prev) => {
      const next = prev.filter((line) => line.dishId !== dishId);
      if (next.length === 0) {
        setRestaurant(null);
      }
      return next;
    });
  }, []);

  const clearCart = useCallback(() => {
    setItems([]);
    setRestaurant(null);
  }, []);

  const getItemQuantity = useCallback(
    (dishId: string) => items.find((line) => line.dishId === dishId)?.quantity ?? 0,
    [items],
  );

  const totals = useMemo(
    () => calculateCartTotals(items, budgetInr),
    [items, budgetInr],
  );

  const value = useMemo<CartContextValue>(
    () => ({
      restaurant,
      items,
      budgetInr,
      totals,
      isDrawerOpen,
      pendingSwitch,
      toastMessage,
      openDrawer: () => setIsDrawerOpen(true),
      closeDrawer: () => setIsDrawerOpen(false),
      setBudgetInr,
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
      restaurant,
      items,
      budgetInr,
      totals,
      isDrawerOpen,
      pendingSwitch,
      toastMessage,
      setBudgetInr,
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
