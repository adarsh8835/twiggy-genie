import Link from "next/link";
import { notFound } from "next/navigation";
import {
  AlertTriangle,
  ArrowLeft,
  Clock,
  Leaf,
  MapPin,
  Star,
} from "lucide-react";
import { CuisineVisual } from "@/components/cuisine-visual";
import { getAllRestaurants, getDishesForRestaurant, getRestaurantById } from "@/lib/catalog";
import { formatPriceBand, priceBandLabel } from "@/lib/catalog-utils";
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
    title: `${restaurant.name} — Twiggy Genie`,
    description: `Order ${restaurant.cuisine} dishes from ${restaurant.name} in ${restaurant.city} with clear dietary, allergen, and spice details.`,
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
  const vegCount = dishes.filter((d) => d.veg_type === "veg").length;
  const jainCount = dishes.filter((d) => d.jain_friendly).length;
  const minPrep =
    dishes.length > 0 ? Math.min(...dishes.map((d) => d.prep_minutes)) : 0;

  return (
    <main className="mx-auto max-w-6xl px-4 py-6 sm:px-6 sm:py-8 lg:px-8">
      <Link
        href="/restaurants"
        className="mb-5 inline-flex items-center gap-1.5 text-sm font-semibold text-[var(--ink-secondary)] transition-colors hover:text-[var(--accent-orange)]"
      >
        <ArrowLeft className="h-4 w-4" />
        Back to restaurants
      </Link>

      {/* Restaurant Cover Header */}
      <section className="card-surface overflow-hidden rounded-3xl">
        <div className="grid md:grid-cols-12">
          <div className="relative aspect-[16/10] w-full bg-[var(--bg-cream-deep)] md:col-span-5 md:aspect-auto md:min-h-[260px]">
            <CuisineVisual
              restaurantId={restaurant.id}
              cuisine={restaurant.cuisine}
              alt={`${restaurant.name} — ${restaurant.cuisine}`}
              priority
              sizes="(max-width: 768px) 100vw, 42vw"
              className={`object-cover ${
                restaurant.is_open ? "" : "grayscale-[65%] brightness-90"
              }`}
            />
          </div>

          <div className="flex flex-col justify-between p-5 sm:p-7 md:col-span-7">
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <span className="rounded-full bg-[var(--accent-orange-soft)] px-3 py-1 text-xs font-semibold text-[var(--accent-orange)]">
                  {restaurant.cuisine}
                </span>

                <span
                  className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-semibold ${
                    restaurant.is_open
                      ? "border-emerald-200 bg-emerald-50 text-emerald-800"
                      : "border-red-200 bg-red-50 text-red-800"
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

              <h1 className="font-display mt-3.5 text-3xl font-bold tracking-tight text-[var(--ink-primary)] sm:text-4xl">
                {restaurant.name}
              </h1>

              {/* Plain React text rendering only */}
              <p className="mt-2.5 text-sm leading-relaxed text-[var(--ink-secondary)]">
                {restaurant.description}
              </p>
            </div>

            <dl className="mt-6 flex flex-wrap gap-x-5 gap-y-2.5 border-t border-[var(--border-warm)] pt-4 text-sm">
              <div className="flex items-center gap-1.5">
                <Star className="h-4 w-4 fill-amber-500 text-amber-500" />
                <dt className="sr-only">Rating</dt>
                <dd className="font-bold text-[var(--ink-primary)] tabular-nums">
                  {restaurant.rating.toFixed(1)}
                </dd>
              </div>
              <div className="flex items-center gap-1.5 text-[var(--ink-secondary)]">
                <MapPin className="h-4 w-4 text-[var(--accent-orange)]" />
                <dt className="sr-only">City</dt>
                <dd>{restaurant.city}</dd>
              </div>
              <div className="flex items-center gap-1.5 text-[var(--ink-secondary)]">
                <Clock className="h-4 w-4 text-[var(--ink-muted)]" />
                <dt className="sr-only">Hours</dt>
                <dd>{restaurant.open_hours}</dd>
              </div>
              {minPrep > 0 && (
                <div className="flex items-center gap-1.5 text-[var(--ink-secondary)] tabular-nums">
                  <dt className="sr-only">Prep time</dt>
                  <dd>Prep from {minPrep} min</dd>
                </div>
              )}
              {jainCount > 0 && (
                <div className="flex items-center gap-1 text-emerald-800">
                  <Leaf className="h-3.5 w-3.5" />
                  <dt className="sr-only">Jain options</dt>
                  <dd className="text-xs font-semibold">{jainCount} Jain-friendly</dd>
                </div>
              )}
            </dl>
          </div>
        </div>
      </section>

      {/* Closed Restaurant Notice */}
      {!restaurant.is_open && (
        <div className="mt-5 flex items-start gap-3 rounded-2xl border border-red-200 bg-red-50 p-4 text-sm text-red-900">
          <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-red-700" />
          <div>
            <p className="font-semibold">This kitchen is currently closed.</p>
            <p className="mt-0.5 text-red-800">
              You can browse the full menu below. Ordering will reopen during operating hours ({restaurant.open_hours}).
            </p>
          </div>
        </div>
      )}

      {/* Menu section */}
      <section className="mt-8 sm:mt-10">
        <div className="mb-4 flex flex-wrap items-end justify-between gap-2">
          <div>
            <h2 className="font-display text-2xl font-bold text-[var(--ink-primary)] sm:text-3xl">
              Menu
            </h2>
            <p className="mt-1 text-sm text-[var(--ink-secondary)] tabular-nums">
              {dishes.length} dishes · {vegCount} vegetarian
              {jainCount > 0 ? ` · ${jainCount} Jain-friendly` : ""}
            </p>
          </div>
        </div>

        <MenuBrowser restaurant={restaurant} dishes={dishes} />
      </section>
    </main>
  );
}
