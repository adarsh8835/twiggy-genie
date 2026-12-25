import Image from "next/image";
import Link from "next/link";
import {
  ArrowRight,
  Clock,
  ShieldCheck,
  Sparkles,
  Star,
  Truck,
  UtensilsCrossed,
} from "lucide-react";
import { CuisineVisual } from "@/components/cuisine-visual";
import { DishPriceDisplay } from "@/components/dish-price-display";
import { HeroSearch } from "@/components/hero-search";
import { OffersBanner } from "@/components/offers-banner";
import { PopularNearYou } from "@/components/popular-near-you";
import { RestaurantCard } from "@/components/restaurant-card";
import {
  getAllRestaurants,
  getCatalogStats,
  getCuisineSummaries,
  getFeaturedOfferDishes,
  getRestaurantDietaryMetaMap,
  getTrendingDishes,
} from "@/lib/catalog";
import { getDishImageSrc } from "@/lib/dish-images";

export default function HomePage() {
  const stats = getCatalogStats();
  const cuisines = getCuisineSummaries();
  const allRestaurants = getAllRestaurants();
  const dietaryMetaMap = getRestaurantDietaryMetaMap();
  const trendingDishes = getTrendingDishes(8);
  const featuredOffers = getFeaturedOfferDishes(4);

  // Feature highest-rated OPEN restaurants spread across distinct cities
  const openByRating = allRestaurants
    .filter((r) => r.is_open)
    .sort((a, b) => b.rating - a.rating || a.name.localeCompare(b.name));

  const featured: typeof openByRating = [];
  const usedCities = new Set<string>();
  for (const r of openByRating) {
    if (!usedCities.has(r.city)) {
      featured.push(r);
      usedCities.add(r.city);
    }
    if (featured.length === 6) break;
  }

  return (
    <main>
      {/* 1. Editorial Hero Section */}
      <section className="hero-surface border-b border-[var(--border-warm)]/80">
        <div className="mx-auto grid max-w-7xl items-center gap-10 px-4 py-10 sm:px-6 md:py-16 lg:grid-cols-12 lg:gap-12 lg:px-8">
          <div className="reveal-up lg:col-span-6">
            <h1 className="font-display text-4xl font-bold leading-[1.08] tracking-tight text-[var(--ink-primary)] sm:text-5xl lg:text-[3.5rem]">
              Authentic Indian food,{" "}
              <span className="text-[var(--accent-orange)]">ordered your way.</span>
            </h1>

            <p className="mt-4 max-w-xl text-base leading-relaxed text-[var(--ink-secondary)] sm:text-lg">
              Explore {stats.totalRestaurants} restaurants and {stats.totalDishes.toLocaleString("en-IN")} dishes across {stats.totalCities} cities—with verified offers, clear dietary tags, and live order tracking.
            </p>

            {/* 2. Search restaurants & dishes */}
            <HeroSearch />

            <div className="mt-5 flex flex-wrap items-center gap-3">
              <Link
                href="/restaurants"
                className="inline-flex items-center gap-2 rounded-xl bg-[var(--ink-primary)] px-5 py-3 text-sm font-semibold text-white shadow-xs transition-colors hover:bg-[var(--accent-orange)]"
              >
                Order Now
                <ArrowRight className="h-4 w-4" />
              </Link>
              <Link
                href="/chat"
                className="inline-flex items-center gap-2 rounded-xl border border-[var(--border-strong)] bg-white px-5 py-3 text-sm font-semibold text-[var(--ink-primary)] transition-colors hover:border-[var(--accent-orange)] hover:text-[var(--accent-orange)]"
              >
                <Sparkles className="h-4 w-4 text-[var(--accent-orange)]" />
                Try Genie AI
              </Link>
            </div>

            <dl className="mt-8 grid grid-cols-3 gap-4 border-t border-[var(--border-warm)] pt-5 sm:max-w-md">
              <div>
                <dt className="text-xs text-[var(--ink-muted)]">Restaurants</dt>
                <dd className="font-display mt-0.5 text-2xl font-bold text-[var(--ink-primary)] tabular-nums">
                  {stats.totalRestaurants}
                </dd>
              </div>
              <div>
                <dt className="text-xs text-[var(--ink-muted)]">Menu dishes</dt>
                <dd className="font-display mt-0.5 text-2xl font-bold text-[var(--ink-primary)] tabular-nums">
                  {stats.totalDishes.toLocaleString("en-IN")}
                </dd>
              </div>
              <div>
                <dt className="text-xs text-[var(--ink-muted)]">Open now</dt>
                <dd className="font-display mt-0.5 text-2xl font-bold text-emerald-700 tabular-nums">
                  {stats.openRestaurants}
                </dd>
              </div>
            </dl>
          </div>

          <div className="relative lg:col-span-6">
            <div className="relative aspect-[16/11] w-full overflow-hidden rounded-3xl border border-[var(--border-strong)] bg-[var(--bg-cream-deep)] shadow-[var(--shadow-float)]">
              <Image
                src="/images/hero-feast.jpg"
                alt="Spread of Indian dishes including saffron biryani, masala dosa, paneer curry, and garlic naan"
                fill
                priority
                sizes="(max-width: 1024px) 100vw, 50vw"
                className="object-cover"
              />
            </div>

            <div className="card-surface absolute -bottom-4 left-4 hidden items-center gap-3 rounded-2xl px-4 py-3 sm:flex">
              <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-emerald-50 text-emerald-700">
                <ShieldCheck className="h-5 w-5" />
              </span>
              <div>
                <p className="text-xs font-bold text-[var(--ink-primary)]">
                  Dietary &amp; allergen checks
                </p>
                <p className="text-[11px] text-[var(--ink-muted)]">
                  Veg · Egg · Non-veg · Jain options
                </p>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* 3. Real Promotional Offers Banner */}
      <div className="border-b border-[var(--border-warm)]/80 bg-[var(--bg-cream-deep)]/35">
        <OffersBanner />
      </div>

      {/* 4. Popular Cuisines */}
      <section className="mx-auto max-w-7xl px-4 py-14 sm:px-6 lg:px-8">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.16em] text-[var(--accent-orange)]">
              Browse by cuisine
            </p>
            <h2 className="font-display mt-1.5 text-2xl font-bold tracking-tight text-[var(--ink-primary)] sm:text-3xl">
              Popular cuisines
            </h2>
          </div>
          <Link
            href="/restaurants"
            className="inline-flex items-center gap-1.5 text-sm font-semibold text-[var(--accent-orange)] hover:underline"
          >
            View all restaurants
            <ArrowRight className="h-4 w-4" />
          </Link>
        </div>

        <div className="mt-7 grid grid-cols-2 gap-3.5 sm:grid-cols-4 lg:gap-5">
          {cuisines.map((cuisine) => (
            <Link
              key={cuisine.name}
              href={`/restaurants?cuisine=${encodeURIComponent(cuisine.name)}`}
              className="card-surface card-lift group overflow-hidden rounded-2xl"
            >
              <div className="relative aspect-[4/3] w-full overflow-hidden bg-[var(--bg-cream-deep)]">
                <CuisineVisual
                  cuisine={cuisine.name}
                  alt={`${cuisine.name} dishes`}
                  sizes="(max-width: 640px) 50vw, 25vw"
                  className="object-cover transition-transform duration-500 ease-out group-hover:scale-105"
                />
              </div>
              <div className="p-3.5 sm:p-4">
                <h3 className="font-display text-base font-bold text-[var(--ink-primary)] transition-colors group-hover:text-[var(--accent-orange)]">
                  {cuisine.name}
                </h3>
                <p className="mt-0.5 text-xs text-[var(--ink-muted)] tabular-nums">
                  {cuisine.restaurantCount} kitchens · {cuisine.openCount} open
                </p>
              </div>
            </Link>
          ))}
        </div>
      </section>

      {/* 5. Trending Dishes with Dish-Matched Photos & Real Prices */}
      <section className="border-y border-[var(--border-warm)]/80 bg-white">
        <div className="mx-auto max-w-7xl px-4 py-14 sm:px-6 lg:px-8">
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div>
              <p className="text-xs font-semibold uppercase tracking-[0.16em] text-[var(--accent-orange)]">
                Highest rated right now
              </p>
              <h2 className="font-display mt-1.5 text-2xl font-bold tracking-tight text-[var(--ink-primary)] sm:text-3xl">
                Trending dishes
              </h2>
            </div>
            <Link
              href="/restaurants"
              className="inline-flex items-center gap-1.5 text-sm font-semibold text-[var(--accent-orange)] hover:underline"
            >
              Explore all menus
              <ArrowRight className="h-4 w-4" />
            </Link>
          </div>

          <div className="mt-7 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {trendingDishes.map(({ dish, restaurant }) => {
              const imageSrc = getDishImageSrc(dish.name, restaurant.cuisine);
              const vegColor =
                dish.veg_type === "veg"
                  ? { border: "border-green-700", dot: "bg-green-700", label: "Vegetarian" }
                  : dish.veg_type === "egg"
                    ? { border: "border-amber-700", dot: "bg-amber-700", label: "Contains egg" }
                    : { border: "border-red-700", dot: "bg-red-700", label: "Non-vegetarian" };

              return (
                <Link
                  key={dish.id}
                  href={`/restaurants/${restaurant.id}`}
                  className="card-surface card-lift group flex flex-col overflow-hidden rounded-2xl"
                >
                  <div className="relative aspect-[4/3] w-full overflow-hidden bg-[var(--bg-cream-deep)]">
                    <Image
                      src={imageSrc}
                      alt={dish.name}
                      fill
                      sizes="(max-width: 640px) 100vw, (max-width: 1024px) 50vw, 25vw"
                      className="object-cover transition-transform duration-500 ease-out group-hover:scale-105"
                    />
                    <span className="absolute bottom-2.5 right-2.5 inline-flex items-center gap-1 rounded-lg bg-white/95 px-2 py-0.5 text-xs font-bold text-[var(--ink-primary)] shadow-sm tabular-nums">
                      <Star className="h-3 w-3 fill-amber-500 text-amber-500" />
                      {dish.rating.toFixed(1)}
                    </span>
                  </div>

                  <div className="flex flex-1 flex-col p-4">
                    <div className="flex items-start gap-2">
                      <span
                        title={vegColor.label}
                        className={`mt-1 inline-flex h-3.5 w-3.5 shrink-0 items-center justify-center rounded-[3px] border ${vegColor.border}`}
                      >
                        <span className={`h-1.5 w-1.5 rounded-full ${vegColor.dot}`} />
                      </span>
                      <h3 className="line-clamp-2 text-sm font-bold leading-snug text-[var(--ink-primary)] transition-colors group-hover:text-[var(--accent-orange)]">
                        {dish.name}
                      </h3>
                    </div>

                    <p className="mt-1 truncate text-xs text-[var(--ink-muted)]">
                      {restaurant.name} · {restaurant.city}
                    </p>

                    <div className="mt-auto pt-3">
                      <div className="flex items-baseline justify-between gap-2">
                        <DishPriceDisplay
                          priceInr={dish.price}
                          restaurantId={restaurant.id}
                          restaurantCuisine={restaurant.cuisine}
                          size="md"
                        />
                      </div>
                      <div className="mt-1.5 flex items-center justify-between text-[11px] text-[var(--ink-muted)] tabular-nums">
                        <span className="inline-flex items-center gap-1">
                          <Clock className="h-3 w-3" />
                          {dish.prep_minutes} min prep
                        </span>
                        <span className="font-semibold text-[var(--accent-orange)] group-hover:underline">
                          Order →
                        </span>
                      </div>
                    </div>
                  </div>
                </Link>
              );
            })}
          </div>
        </div>
      </section>

      {/* 6. Featured Restaurants */}
      <section className="border-b border-[var(--border-warm)]/80 bg-[var(--bg-cream-deep)]/40">
        <div className="mx-auto max-w-7xl px-4 py-14 sm:px-6 lg:px-8">
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div>
              <p className="text-xs font-semibold uppercase tracking-[0.16em] text-[var(--accent-orange)]">
                Top-rated kitchens
              </p>
              <h2 className="font-display mt-1.5 text-2xl font-bold tracking-tight text-[var(--ink-primary)] sm:text-3xl">
                Featured restaurants
              </h2>
            </div>
            <Link
              href="/restaurants?open=true"
              className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--border-strong)] bg-white px-4 py-2 text-xs font-semibold text-[var(--ink-primary)] transition-colors hover:border-[var(--accent-orange)] hover:text-[var(--accent-orange)] sm:text-sm"
            >
              See all open
              <ArrowRight className="h-4 w-4" />
            </Link>
          </div>

          <div className="mt-7 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {featured.map((restaurant, idx) => (
              <RestaurantCard
                key={restaurant.id}
                restaurant={restaurant}
                meta={dietaryMetaMap[restaurant.id]}
                priority={idx < 3}
              />
            ))}
          </div>
        </div>
      </section>

      {/* 7. Signature Dishes with Instant Checkout Offers */}
      {featuredOffers.length > 0 && (
        <section className="border-b border-[var(--border-warm)]/80 bg-white">
          <div className="mx-auto max-w-7xl px-4 py-14 sm:px-6 lg:px-8">
            <div className="flex flex-wrap items-end justify-between gap-4">
              <div>
                <p className="text-xs font-semibold uppercase tracking-[0.16em] text-[var(--accent-orange)]">
                  Best value picks
                </p>
                <h2 className="font-display mt-1.5 text-2xl font-bold tracking-tight text-[var(--ink-primary)] sm:text-3xl">
                  Popular dishes on offer
                </h2>
              </div>
              <p className="text-xs text-[var(--ink-muted)]">
                Shown discounts match eligible promo codes verified at checkout
              </p>
            </div>

            <div className="mt-7 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
              {featuredOffers.map(({ dish, restaurant }) => {
                const imageSrc = getDishImageSrc(dish.name, restaurant.cuisine);
                const vegColor =
                  dish.veg_type === "veg"
                    ? { border: "border-green-700", dot: "bg-green-700", label: "Vegetarian" }
                    : dish.veg_type === "egg"
                      ? { border: "border-amber-700", dot: "bg-amber-700", label: "Contains egg" }
                      : { border: "border-red-700", dot: "bg-red-700", label: "Non-vegetarian" };

                return (
                  <Link
                    key={dish.id}
                    href={`/restaurants/${restaurant.id}`}
                    className="card-surface card-lift group flex flex-col overflow-hidden rounded-2xl"
                  >
                    <div className="relative aspect-[4/3] w-full overflow-hidden bg-[var(--bg-cream-deep)]">
                      <Image
                        src={imageSrc}
                        alt={dish.name}
                        fill
                        sizes="(max-width: 640px) 100vw, (max-width: 1024px) 50vw, 25vw"
                        className="object-cover transition-transform duration-500 ease-out group-hover:scale-105"
                      />
                      <span className="absolute bottom-2.5 right-2.5 inline-flex items-center gap-1 rounded-lg bg-white/95 px-2 py-0.5 text-xs font-bold text-[var(--ink-primary)] shadow-sm tabular-nums">
                        <Star className="h-3 w-3 fill-amber-500 text-amber-500" />
                        {dish.rating.toFixed(1)}
                      </span>
                    </div>

                    <div className="flex flex-1 flex-col p-4">
                      <div className="flex items-start gap-2">
                        <span
                          title={vegColor.label}
                          className={`mt-1 inline-flex h-3.5 w-3.5 shrink-0 items-center justify-center rounded-[3px] border ${vegColor.border}`}
                        >
                          <span className={`h-1.5 w-1.5 rounded-full ${vegColor.dot}`} />
                        </span>
                        <h3 className="line-clamp-2 text-sm font-bold leading-snug text-[var(--ink-primary)] transition-colors group-hover:text-[var(--accent-orange)]">
                          {dish.name}
                        </h3>
                      </div>

                      <p className="mt-1 truncate text-xs text-[var(--ink-muted)]">
                        {restaurant.name} · {restaurant.city}
                      </p>

                      <div className="mt-auto pt-3">
                        <DishPriceDisplay
                          priceInr={dish.price}
                          restaurantId={restaurant.id}
                          restaurantCuisine={restaurant.cuisine}
                          size="md"
                          showCodeHint
                        />
                        <div className="mt-1.5 flex items-center justify-between text-[11px] text-[var(--ink-muted)] tabular-nums">
                          <span className="inline-flex items-center gap-1">
                            <Clock className="h-3 w-3" />
                            {dish.prep_minutes} min prep
                          </span>
                          <span className="font-semibold text-[var(--accent-orange)] group-hover:underline">
                            View →
                          </span>
                        </div>
                      </div>
                    </div>
                  </Link>
                );
              })}
            </div>
          </div>
        </section>
      )}

      {/* Popular Near You (City Selector) */}
      <PopularNearYou
        restaurants={allRestaurants}
        dietaryMetaMap={dietaryMetaMap}
      />

      {/* Customer Benefits */}
      <section className="border-t border-[var(--border-warm)]/80 bg-[var(--bg-cream-deep)]/35">
        <div className="mx-auto max-w-7xl px-4 py-14 sm:px-6 lg:px-8">
          <div className="max-w-2xl">
            <p className="text-xs font-semibold uppercase tracking-[0.16em] text-[var(--accent-orange)]">
              Why order with Twiggy Genie
            </p>
            <h2 className="font-display mt-1.5 text-2xl font-bold tracking-tight text-[var(--ink-primary)] sm:text-3xl">
              Clear pricing, safer choices, effortless ordering.
            </h2>
          </div>

          <div className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <article className="card-surface rounded-2xl p-5">
              <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-50 text-emerald-700">
                <ShieldCheck className="h-5 w-5" />
              </span>
              <h3 className="mt-4 text-sm font-bold text-[var(--ink-primary)]">
                Dietary &amp; allergen protection
              </h3>
              <p className="mt-1.5 text-xs leading-relaxed text-[var(--ink-secondary)]">
                Every dish shows veg, egg, non-veg, Jain-friendly, spice level, and allergen information before you add it.
              </p>
            </article>

            <article className="card-surface rounded-2xl p-5">
              <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-[var(--accent-orange-soft)] text-[var(--accent-orange)]">
                <UtensilsCrossed className="h-5 w-5" />
              </span>
              <h3 className="mt-4 text-sm font-bold text-[var(--ink-primary)]">
                Transparent menu pricing
              </h3>
              <p className="mt-1.5 text-xs leading-relaxed text-[var(--ink-secondary)]">
                See item subtotals, promo discounts, free delivery, and final totals verified before you confirm.
              </p>
            </article>

            <article className="card-surface rounded-2xl p-5">
              <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-amber-50 text-amber-700">
                <Truck className="h-5 w-5" />
              </span>
              <h3 className="mt-4 text-sm font-bold text-[var(--ink-primary)]">
                Explicit confirmation &amp; tracking
              </h3>
              <p className="mt-1.5 text-xs leading-relaxed text-[var(--ink-secondary)]">
                No order is ever placed automatically. Review your summary, confirm once, and track live order progress.
              </p>
            </article>

            <article className="card-surface rounded-2xl p-5">
              <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-[var(--ink-primary)] text-white">
                <Sparkles className="h-5 w-5" />
              </span>
              <h3 className="mt-4 text-sm font-bold text-[var(--ink-primary)]">
                Optional Genie AI assistant
              </h3>
              <p className="mt-1.5 text-xs leading-relaxed text-[var(--ink-secondary)]">
                Browse menus directly or ask Genie AI for recommendations matching your diet, spice preference, and budget.
              </p>
            </article>
          </div>

          <div className="mt-8 flex flex-col items-start justify-between gap-4 rounded-2xl border border-[var(--border-strong)] bg-white p-6 sm:flex-row sm:items-center sm:p-7">
            <div>
              <h3 className="font-display text-xl font-bold text-[var(--ink-primary)]">
                Not sure what to order tonight?
              </h3>
              <p className="mt-1 text-sm text-[var(--ink-secondary)]">
                Tell Genie AI your craving, budget, or dietary needs and get instant menu picks.
              </p>
            </div>
            <Link
              href="/chat"
              className="inline-flex shrink-0 items-center gap-2 rounded-xl bg-[var(--accent-orange)] px-5 py-3 text-sm font-semibold text-white shadow-xs transition-colors hover:bg-[var(--accent-orange-hover)]"
            >
              <Sparkles className="h-4 w-4" />
              Ask Genie AI
            </Link>
          </div>
        </div>
      </section>
    </main>
  );
}
