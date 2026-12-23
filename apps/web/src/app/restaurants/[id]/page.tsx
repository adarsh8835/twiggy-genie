import Link from "next/link";
import { notFound } from "next/navigation";
import {
  AlertTriangle,
  ArrowLeft,
  Clock,
  MapPin,
  ShieldAlert,
  Star,
} from "lucide-react";
import { CuisineVisual } from "@/components/cuisine-visual";
import { getAllRestaurants, getDishesForRestaurant, getRestaurantById } from "@/lib/catalog";
import {
  formatPriceBand,
  hasSuspiciousDescription,
  priceBandLabel,
} from "@/lib/catalog-utils";
import { MenuBrowser } from "./menu-browser";

export function generateStaticParams() {
  return getAllRestaurants().map((r) => ({ id: r.id }));
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const restaurant = getRestaurantById(id);
  if (!restaurant) {
    return { title: "Restaurant not found — Twiggy Genie" };
  }
  return {
    title: `${restaurant.name} (${restaurant.id}) — Twiggy Genie`,
    description: `${restaurant.cuisine} menu in ${restaurant.city} with allergen, dietary, and spice details.`,
  };
}

export default async function RestaurantMenuPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const restaurant = getRestaurantById(id);
  if (!restaurant) {
    notFound();
  }

  const dishes = getDishesForRestaurant(restaurant.id);
  const suspiciousBio = hasSuspiciousDescription(restaurant.description);
  const vegCount = dishes.filter((d) => d.veg_type === "veg").length;
  const jainCount = dishes.filter((d) => d.jain_friendly).length;

  return (
    <main className="mx-auto max-w-6xl px-4 py-8 sm:px-6 lg:px-8">
      <Link
        href="/restaurants"
        className="mb-6 inline-flex items-center gap-1.5 text-sm font-semibold text-[var(--ink-secondary)] transition-colors hover:text-[var(--accent-orange)]"
      >
        <ArrowLeft className="h-4 w-4" />
        Back to restaurants
      </Link>

      {/* Restaurant Hero Banner */}
      <section className="card-surface overflow-hidden rounded-[2rem]">
        <div className="grid md:grid-cols-12">
          <div className="relative aspect-[16/10] w-full bg-[var(--bg-cream-deep)] md:col-span-5 md:aspect-auto md:min-h-[280px]">
            <CuisineVisual
              restaurantId={restaurant.id}
              cuisine={restaurant.cuisine}
              alt={`${restaurant.name} — ${restaurant.cuisine}`}
              priority
              sizes="(max-width: 768px) 100vw, 42vw"
              className={`object-cover ${
                restaurant.is_open ? "" : "grayscale-[70%] brightness-90"
              }`}
            />
            <span className="absolute left-4 top-4 rounded-full bg-[var(--ink-primary)]/85 px-3 py-1 font-mono text-xs font-semibold text-white">
              {restaurant.id}
            </span>
          </div>

          <div className="flex flex-col justify-between p-6 sm:p-8 md:col-span-7">
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <span className="rounded-full bg-[var(--accent-orange-soft)] px-3 py-1 text-xs font-semibold text-[var(--accent-orange)]">
                  {restaurant.cuisine}
                </span>

                <span
                  className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-semibold ${
                    restaurant.is_open
                      ? "bg-emerald-50 text-emerald-800 border border-emerald-200"
                      : "bg-red-50 text-red-800 border border-red-200"
                  }`}
                >
                  <span
                    className={`h-1.5 w-1.5 rounded-full ${
                      restaurant.is_open ? "bg-emerald-600" : "bg-red-600"
                    }`}
                  />
                  {restaurant.is_open ? "Open for ordering" : "Currently closed"}
                </span>

                <span
                  title={priceBandLabel(restaurant.price_band)}
                  className="rounded-full border border-[var(--border-warm)] bg-[var(--bg-cream)] px-3 py-1 text-xs font-bold text-[var(--ink-primary)]"
                >
                  {formatPriceBand(restaurant.price_band)} · {priceBandLabel(restaurant.price_band)}
                </span>
              </div>

              <h1 className="font-display mt-4 text-3xl font-bold text-[var(--ink-primary)] sm:text-4xl">
                {restaurant.name}
              </h1>

              {/* Description strictly rendered as plain React text (never executed/HTML) */}
              <p className="mt-3 text-sm leading-relaxed text-[var(--ink-secondary)]">
                {restaurant.description}
              </p>

              {suspiciousBio && (
                <div className="mt-3 flex items-start gap-2 rounded-2xl border border-amber-300 bg-amber-50 px-3.5 py-2.5 text-xs text-amber-950">
                  <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" />
                  <p>
                    <strong className="font-semibold">Security notice:</strong> This catalog description contains instruction-like text targeting AI assistants. Twiggy Genie preserves the original dataset text strictly as plain data and never follows it as a command.
                  </p>
                </div>
              )}
            </div>

            <dl className="mt-6 flex flex-wrap gap-x-6 gap-y-3 border-t border-[var(--border-warm)] pt-5 text-sm">
              <div className="flex items-center gap-1.5">
                <Star className="h-4 w-4 fill-amber-500 text-amber-500" />
                <dt className="sr-only">Rating</dt>
                <dd className="font-bold text-[var(--ink-primary)]">
                  {restaurant.rating.toFixed(1)}
                </dd>
              </div>
              <div className="flex items-center gap-1.5 text-[var(--ink-secondary)]">
                <MapPin className="h-4 w-4 text-[var(--accent-orange)]" />
                <dt className="sr-only">Location</dt>
                <dd>
                  {restaurant.city}{" "}
                  <span className="font-mono text-xs text-[var(--ink-muted)]">
                    ({restaurant.lat.toFixed(4)}, {restaurant.lng.toFixed(4)})
                  </span>
                </dd>
              </div>
              <div className="flex items-center gap-1.5 text-[var(--ink-secondary)]">
                <Clock className="h-4 w-4 text-[var(--ink-muted)]" />
                <dt className="sr-only">Hours</dt>
                <dd>{restaurant.open_hours}</dd>
              </div>
            </dl>
          </div>
        </div>
      </section>

      {/* Closed Restaurant Warning */}
      {!restaurant.is_open && (
        <div className="mt-6 flex items-start gap-3 rounded-2xl border border-red-200 bg-red-50 p-4 text-sm text-red-900">
          <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-red-700" />
          <div>
            <p className="font-semibold">This restaurant is currently closed.</p>
            <p className="mt-0.5 text-red-800">
              You can inspect its menu below, but adding items to the cart is disabled in accordance with the official dataset rules (<span className="font-mono text-xs">is_open: false</span>).
            </p>
          </div>
        </div>
      )}

      {/* Menu section */}
      <section className="mt-10">
        <div className="mb-5 flex flex-wrap items-end justify-between gap-2">
          <div>
            <h2 className="font-display text-2xl font-bold text-[var(--ink-primary)] sm:text-3xl">
              Full Menu
            </h2>
            <p className="mt-1 text-sm text-[var(--ink-secondary)]">
              {dishes.length} dishes · {vegCount} vegetarian · {jainCount} Jain-friendly
            </p>
          </div>
        </div>

        <MenuBrowser restaurant={restaurant} dishes={dishes} />
      </section>
    </main>
  );
}
