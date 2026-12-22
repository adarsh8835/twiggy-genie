import Image from "next/image";
import Link from "next/link";
import {
  ArrowRight,
  CheckCircle2,
  MapPin,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  UtensilsCrossed,
} from "lucide-react";
import { MCP_TOOL_NAMES } from "@twiggy/shared";
import { CuisineVisual } from "@/components/cuisine-visual";
import { HeroSearch } from "@/components/hero-search";
import { RestaurantCard } from "@/components/restaurant-card";
import {
  getAllRestaurants,
  getCatalogStats,
  getCitySummaries,
  getCuisineSummaries,
} from "@/lib/catalog";

export default function HomePage() {
  const stats = getCatalogStats();
  const cuisines = getCuisineSummaries();
  const cities = getCitySummaries();
  const allRestaurants = getAllRestaurants();

  // Feature highest-rated OPEN restaurants spread across distinct cities
  const openByRating = allRestaurants
    .filter((r) => r.is_open)
    .sort((a, b) => b.rating - a.rating || a.id.localeCompare(b.id));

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
      {/* Hero Section */}
      <section className="hero-glow border-b border-[var(--border-warm)]/80">
        <div className="mx-auto grid max-w-7xl items-center gap-12 px-4 py-14 sm:px-6 md:py-20 lg:grid-cols-12 lg:gap-10 lg:px-8">
          <div className="reveal-up lg:col-span-6">
            <div className="inline-flex items-center gap-2 rounded-full border border-[var(--border-strong)] bg-white/90 px-3.5 py-1.5 text-xs font-semibold text-[var(--accent-orange)] shadow-xs">
              <span className="h-2 w-2 rounded-full bg-emerald-500" aria-hidden="true" />
              Live · Gemini AI &amp; Remote MCP
            </div>

            <h1 className="font-display mt-5 text-4xl font-bold leading-[1.08] tracking-tight text-[var(--ink-primary)] sm:text-5xl lg:text-6xl">
              AI-powered food ordering,{" "}
              <span className="text-[var(--accent-orange)]">safely</span> and effortlessly.
            </h1>

            <p className="mt-5 max-w-xl text-base leading-relaxed text-[var(--ink-secondary)] sm:text-lg">
              Discover restaurants, build your cart, preview your order and confirm securely. Powered by Gemini conversational ordering and 8 remote MCP tools across {stats.totalRestaurants} restaurants, {stats.totalDishes.toLocaleString("en-IN")} dishes, and {stats.totalCities} cities.
            </p>

            <div className="mt-6 flex flex-wrap items-center gap-3">
              <Link
                href="/chat"
                className="inline-flex items-center gap-2 rounded-full bg-[var(--accent-orange)] px-6 py-3 text-sm font-semibold text-white shadow-sm transition-colors hover:bg-[var(--accent-orange-hover)]"
              >
                <Sparkles className="h-4 w-4" />
                Try Genie AI
                <ArrowRight className="h-4 w-4" />
              </Link>
              <Link
                href="/restaurants"
                className="inline-flex items-center gap-2 rounded-full border border-[var(--border-strong)] bg-white px-6 py-3 text-sm font-semibold text-[var(--ink-primary)] shadow-xs transition-colors hover:border-[var(--accent-orange)] hover:text-[var(--accent-orange)]"
              >
                Explore Restaurants
              </Link>
            </div>

            <HeroSearch />

            <div className="mt-6 flex flex-wrap items-center gap-2">
              <span className="text-xs font-semibold uppercase tracking-wider text-[var(--ink-muted)]">
                Cities:
              </span>
              {cities.map((city) => (
                <Link
                  key={city.name}
                  href={`/restaurants?city=${encodeURIComponent(city.name)}`}
                  className="inline-flex items-center gap-1 rounded-full border border-[var(--border-warm)] bg-white px-3 py-1 text-xs font-medium text-[var(--ink-secondary)] transition-colors hover:border-[var(--accent-orange)] hover:text-[var(--accent-orange)]"
                >
                  <MapPin className="h-3 w-3" />
                  {city.name}
                </Link>
              ))}
            </div>

            <dl className="mt-9 grid grid-cols-3 gap-4 border-t border-[var(--border-warm)] pt-6 sm:max-w-md">
              <div>
                <dt className="text-xs text-[var(--ink-muted)]">Restaurants</dt>
                <dd className="font-display mt-0.5 text-2xl font-bold text-[var(--ink-primary)]">
                  {stats.totalRestaurants}
                </dd>
              </div>
              <div>
                <dt className="text-xs text-[var(--ink-muted)]">Real Dishes</dt>
                <dd className="font-display mt-0.5 text-2xl font-bold text-[var(--ink-primary)]">
                  {stats.totalDishes.toLocaleString("en-IN")}
                </dd>
              </div>
              <div>
                <dt className="text-xs text-[var(--ink-muted)]">Open Now</dt>
                <dd className="font-display mt-0.5 text-2xl font-bold text-emerald-700">
                  {stats.openRestaurants}
                </dd>
              </div>
            </dl>
          </div>

          <div className="relative lg:col-span-6">
            <div className="relative aspect-[16/11] w-full overflow-hidden rounded-[2rem] border border-[var(--border-strong)] bg-[var(--bg-cream-deep)] shadow-[var(--shadow-float)]">
              <Image
                src="/images/hero-feast.jpg"
                alt="Warm editorial Indian dining spread with saffron biryani, crispy masala dosa, paneer butter masala, and garlic naan"
                fill
                priority
                sizes="(max-width: 1024px) 100vw, 50vw"
                className="object-cover"
              />
            </div>

            {/* Subtle real-data callout cards */}
            <div className="card-surface absolute -bottom-5 left-4 hidden items-center gap-3 rounded-2xl px-4 py-3 sm:flex">
              <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-50 text-emerald-700">
                <ShieldCheck className="h-5 w-5" />
              </span>
              <div>
                <p className="text-xs font-bold text-[var(--ink-primary)]">
                  Allergen &amp; diet clarity
                </p>
                <p className="text-[11px] text-[var(--ink-muted)]">
                  Veg · Egg · Non-veg · Jain · 7 allergens
                </p>
              </div>
            </div>

            <div className="card-surface absolute -top-4 right-4 hidden items-center gap-2.5 rounded-2xl px-3.5 py-2.5 md:flex">
              <UtensilsCrossed className="h-4 w-4 text-[var(--accent-orange)]" />
              <p className="text-xs font-semibold text-[var(--ink-primary)]">
                {stats.totalCuisines} cuisines · {stats.totalCities} cities
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* Popular Cuisines */}
      <section className="mx-auto max-w-7xl px-4 py-16 sm:px-6 lg:px-8">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.18em] text-[var(--accent-orange)]">
              Browse by craving
            </p>
            <h2 className="font-display mt-1.5 text-3xl font-bold text-[var(--ink-primary)]">
              Popular cuisines
            </h2>
          </div>
          <Link
            href="/restaurants"
            className="inline-flex items-center gap-1.5 text-sm font-semibold text-[var(--accent-orange)] hover:underline"
          >
            View all {stats.totalRestaurants} restaurants
            <ArrowRight className="h-4 w-4" />
          </Link>
        </div>

        <div className="mt-8 grid grid-cols-2 gap-4 sm:grid-cols-4 lg:gap-5">
          {cuisines.map((cuisine) => (
            <Link
              key={cuisine.name}
              href={`/restaurants?cuisine=${encodeURIComponent(cuisine.name)}`}
              className="card-surface card-lift group overflow-hidden rounded-3xl"
            >
              <div className="relative aspect-[4/3] w-full overflow-hidden bg-[var(--bg-cream-deep)]">
                <CuisineVisual
                  cuisine={cuisine.name}
                  alt={`${cuisine.name} dishes`}
                  sizes="(max-width: 640px) 50vw, 25vw"
                  className="object-cover transition-transform duration-500 ease-out group-hover:scale-105"
                />
              </div>
              <div className="p-4">
                <h3 className="font-display text-base font-bold text-[var(--ink-primary)] transition-colors group-hover:text-[var(--accent-orange)] sm:text-lg">
                  {cuisine.name}
                </h3>
                <p className="mt-0.5 text-xs text-[var(--ink-muted)]">
                  {cuisine.restaurantCount} places · {cuisine.openCount} open
                </p>
              </div>
            </Link>
          ))}
        </div>
      </section>

      {/* Featured Open Restaurants */}
      <section className="border-y border-[var(--border-warm)]/80 bg-[var(--bg-cream-deep)]/45">
        <div className="mx-auto max-w-7xl px-4 py-16 sm:px-6 lg:px-8">
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div>
              <p className="text-xs font-semibold uppercase tracking-[0.18em] text-[var(--accent-orange)]">
                Top-rated open now
              </p>
              <h2 className="font-display mt-1.5 text-3xl font-bold text-[var(--ink-primary)]">
                Featured across 6 cities
              </h2>
            </div>
            <Link
              href="/restaurants?open=true"
              className="inline-flex items-center gap-1.5 rounded-full border border-[var(--border-strong)] bg-white px-4 py-2 text-sm font-semibold text-[var(--ink-primary)] transition-colors hover:border-[var(--accent-orange)] hover:text-[var(--accent-orange)]"
            >
              See all open restaurants
              <ArrowRight className="h-4 w-4" />
            </Link>
          </div>

          <div className="mt-8 grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
            {featured.map((restaurant, idx) => (
              <RestaurantCard
                key={restaurant.id}
                restaurant={restaurant}
                priority={idx < 3}
              />
            ))}
          </div>
        </div>
      </section>

      {/* Safety & Upcoming AI / MCP Architecture */}
      <section id="safety" className="mx-auto max-w-7xl px-4 py-16 sm:px-6 lg:px-8">
        <div className="grid gap-8 rounded-[2rem] border border-[var(--border-strong)] bg-white p-8 shadow-[var(--shadow-card)] lg:grid-cols-12 lg:p-12">
          <div className="lg:col-span-6">
            <p className="text-xs font-semibold uppercase tracking-[0.18em] text-[var(--accent-orange)]">
              Safety first, by design
            </p>
            <h2 className="font-display mt-2 text-3xl font-bold leading-tight text-[var(--ink-primary)] sm:text-4xl">
              Real food data, zero shortcuts.
            </h2>
            <p className="mt-4 text-sm leading-relaxed text-[var(--ink-secondary)] sm:text-base">
              Twiggy Genie is engineered to be trusted with real dietary restrictions and real orders. Every request enforces server-side dietary and allergen safety checks, live PostgreSQL pricing, and explicit order confirmation before placement.
            </p>

            <ul className="mt-6 space-y-3 text-sm text-[var(--ink-primary)]">
              <li className="flex items-start gap-2.5">
                <CheckCircle2 className="mt-0.5 h-4.5 w-4.5 shrink-0 text-emerald-700" />
                <span>
                  <strong>Original IDs preserved:</strong> Every restaurant (
                  <span className="font-mono text-xs">R001–R120</span>) and dish (
                  <span className="font-mono text-xs">D0001–D3000</span>) maps directly to the dataset and PostgreSQL.
                </span>
              </li>
              <li className="flex items-start gap-2.5">
                <CheckCircle2 className="mt-0.5 h-4.5 w-4.5 shrink-0 text-emerald-700" />
                <span>
                  <strong>Dietary &amp; allergen safety checks:</strong> Server-side enforcement for veg, Jain, eggetarian, non-veg, and blocked allergens—plus all {stats.closedRestaurants} closed restaurants are blocked from ordering.
                </span>
              </li>
              <li className="flex items-start gap-2.5">
                <CheckCircle2 className="mt-0.5 h-4.5 w-4.5 shrink-0 text-emerald-700" />
                <span>
                  <strong>Explicit order confirmation:</strong> Every order requires a single-use preview confirmation ID before placement, with additional approval required above ₹2,000.
                </span>
              </li>
              <li className="flex items-start gap-2.5">
                <ShieldAlert className="mt-0.5 h-4.5 w-4.5 shrink-0 text-amber-600" />
                <span>
                  <strong>Prompt-injection awareness:</strong> Instruction-like text inside restaurant descriptions is isolated strictly as untrusted data.
                </span>
              </li>
            </ul>
          </div>

          <div className="flex flex-col justify-between rounded-3xl border border-[var(--border-warm)] bg-[var(--bg-cream)] p-6 lg:col-span-6">
            <div>
              <p className="inline-flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-emerald-700">
                <span className="h-2 w-2 rounded-full bg-emerald-500" aria-hidden="true" />
                Live · Gemini AI &amp; Remote MCP
              </p>
              <p className="mt-2 text-sm text-[var(--ink-secondary)]">
                Gemini-powered conversational ordering and all {MCP_TOOL_NAMES.length} remote MCP tools are live over authenticated Streamable HTTP (<span className="font-mono text-xs">/mcp</span>)—covering search, menus, carts, previews, explicit confirmation, tracking, and cancellation.
              </p>
              <div className="mt-5 grid grid-cols-2 gap-2.5">
                {MCP_TOOL_NAMES.map((tool) => (
                  <div
                    key={tool}
                    className="rounded-xl border border-[var(--border-warm)] bg-white px-3 py-2 font-mono text-xs font-medium text-[var(--ink-primary)]"
                  >
                    {tool}
                  </div>
                ))}
              </div>
            </div>

            <div className="mt-7 flex flex-wrap items-center gap-3">
              <Link
                href="/chat"
                className="inline-flex items-center gap-2 rounded-full bg-[var(--accent-orange)] px-6 py-3 text-sm font-semibold text-white shadow-sm transition-colors hover:bg-[var(--accent-orange-hover)]"
              >
                <Sparkles className="h-4 w-4" />
                Try Genie AI
                <ArrowRight className="h-4 w-4" />
              </Link>
              <Link
                href="/restaurants"
                className="inline-flex items-center gap-1.5 rounded-full border border-[var(--border-strong)] bg-white px-5 py-3 text-sm font-semibold text-[var(--ink-primary)] transition-colors hover:border-[var(--accent-orange)] hover:text-[var(--accent-orange)]"
              >
                Explore Restaurants
              </Link>
            </div>
          </div>
        </div>
      </section>
    </main>
  );
}
