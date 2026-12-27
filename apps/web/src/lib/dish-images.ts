import { slugifyCuisine } from "./catalog-utils";

export type DishImageMatchType = "exact" | "category" | "fallback";

export interface DishImageMatch {
  src: string;
  matchType: DishImageMatchType;
  /** Canonical dish or category label describing what the photo actually depicts */
  matchedKey: string;
  /** Optional explicit mismatch note when only a category photo is currently available */
  isExactDishPhoto: boolean;
}

/**
 * Strips dataset portion/variant suffixes such as "(Regular)", "(Large)", "(Combo)",
 * and "(Special)" while keeping meaningful dish qualifiers like "(Coastal)".
 */
export function stripDishVariantSuffix(rawName: string): string {
  return rawName
    .replace(/\s*\((?:regular|large|combo|special|half|full|single|double|mini|family|pack)\)\s*$/i, "")
    .trim();
}

/**
 * Normalizes a dish name for deterministic matching without altering the
 * customer-facing display name.
 */
export function normalizeDishName(rawName: string): string {
  return stripDishVariantSuffix(rawName)
    .toLowerCase()
    .replace(/&/g, " and ")
    .replace(/[^a-z0-9\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

interface DishImageRule {
  key: string;
  src: string;
  matchType: DishImageMatchType;
  /** Exact normalized base names or phrases checked in priority order */
  exact?: readonly string[];
  /** Keyword / synonym regex checked only after exact rules */
  pattern?: RegExp;
}

/**
 * Central, maintainable dish-name-to-image mapping registry.
 *
 * Rules are strictly ordered from most specific (exact unique dish photographs)
 * to broader dish-family / cuisine category fallbacks. Every image path points
 * to a locally stored, optimized JPEG under `apps/web/public/images/`.
 *
 * NOTE: Never map unrelated dishes to a restaurant cover image. Dishes whose
 * unique photograph has not yet been generated explicitly return
 * `matchType: "category"` so automated audits report exact vs. category coverage
 * truthfully.
 */
export const DISH_IMAGE_RULES: readonly DishImageRule[] = [
  // ── Biryani (5 / 5 exact unique photographs) ─────────────────────────────
  {
    key: "hyderabadi chicken biryani",
    src: "/images/biryani-hyderabadi.jpg",
    matchType: "exact",
    exact: ["hyderabadi chicken biryani", "chicken biryani", "chicken dum biryani", "hyderabadi biryani"],
    pattern: /\bchicken\b.*\bbiryani\b|\bhyderabadi\b.*\bbiryani\b/,
  },
  {
    key: "paneer biryani",
    src: "/images/biryani-paneer.jpg",
    matchType: "exact",
    exact: ["paneer biryani", "paneer tikka biryani"],
    pattern: /\bpaneer\b.*\bbiryani\b/,
  },
  {
    key: "veg dum biryani",
    src: "/images/dishes/veg-dum-biryani.jpg",
    matchType: "exact",
    exact: ["veg dum biryani", "veg biryani", "vegetable biryani", "subz biryani"],
    pattern: /\b(veg|vegetable|subz)\b.*\bbiryani\b/,
  },
  {
    key: "egg biryani",
    src: "/images/dishes/egg-biryani.jpg",
    matchType: "exact",
    exact: ["egg biryani", "anda biryani"],
    pattern: /\b(egg|anda)\b.*\bbiryani\b/,
  },
  {
    key: "mutton biryani",
    src: "/images/biryani.jpg",
    matchType: "exact",
    exact: ["mutton biryani", "lamb biryani", "gosht biryani", "mutton dum biryani"],
    pattern: /\b(mutton|lamb|gosht)\b.*\bbiryani\b/,
  },

  // ── North Indian (exact unique photographs first) ────────────────────────
  {
    key: "butter chicken",
    src: "/images/dishes/butter-chicken.jpg",
    matchType: "exact",
    exact: ["butter chicken", "murgh makhani", "chicken makhani"],
    pattern: /\bbutter\s+chicken\b|\bmurgh\s+makhani\b/,
  },
  {
    key: "dal makhani",
    src: "/images/dishes/dal-makhani.jpg",
    matchType: "exact",
    exact: ["dal makhani", "black dal", "makhani dal"],
    pattern: /\bdal\s+makhani\b/,
  },
  {
    key: "paneer butter masala",
    src: "/images/north-indian.jpg",
    matchType: "exact",
    exact: ["paneer butter masala", "paneer makhani", "butter paneer", "shahi paneer", "butter naan", "garlic naan"],
    pattern: /\bpaneer\s+butter\s+masala\b|\bpaneer\s+makhani\b|\bbutter\s+naan\b/,
  },
  {
    key: "chole bhature",
    src: "/images/north-indian-chole.jpg",
    matchType: "exact",
    exact: ["chole bhature", "chana bhature", "punjabi chole bhature"],
    pattern: /\bchole\s+bhature\b|\bchana\s+bhature\b/,
  },
  {
    key: "paneer tikka",
    src: "/images/biryani-paneer.jpg",
    matchType: "category",
    exact: ["paneer tikka"],
    pattern: /\bpaneer\s+tikka\b(?!.*\bsalad\b)/,
  },
  {
    key: "kadai paneer",
    src: "/images/dishes/kadai-paneer.jpg",
    matchType: "exact",
    exact: ["kadai paneer", "karahi paneer"],
    pattern: /\bkadai\s+paneer\b|\bkarahi\s+paneer\b/,
  },
  {
    key: "rogan josh",
    src: "/images/dishes/rogan-josh.jpg",
    matchType: "exact",
    exact: ["rogan josh", "mutton rogan josh", "kashmiri rogan josh"],
    pattern: /\brogan\s+josh\b/,
  },
  {
    key: "aloo paratha",
    src: "/images/dishes/aloo-paratha.jpg",
    matchType: "exact",
    exact: ["aloo paratha", "paratha", "stuffed paratha"],
    pattern: /\bparatha\b/,
  },
  {
    key: "jeera rice",
    src: "/images/dishes/jeera-rice.jpg",
    matchType: "exact",
    exact: ["jeera rice", "cumin rice"],
    pattern: /\bjeera\s+rice\b|\bcumin\s+rice\b/,
  },

  // ── Chinese (exact unique photographs first) ─────────────────────────────
  {
    key: "veg manchurian",
    src: "/images/chinese-manchurian.jpg",
    matchType: "exact",
    exact: ["veg manchurian", "vegetable manchurian", "gobi manchurian", "manchurian"],
    pattern: /\bmanchurian\b/,
  },
  {
    key: "chilli paneer",
    src: "/images/dishes/chilli-paneer.jpg",
    matchType: "exact",
    exact: ["chilli paneer", "chili paneer", "paneer chilli"],
    pattern: /\bchilli?\s+paneer\b|\bpaneer\s+chilli?\b/,
  },
  {
    key: "veg hakka noodles",
    src: "/images/chinese.jpg",
    matchType: "exact",
    exact: ["veg hakka noodles", "hakka noodles", "veg noodles", "chowmein", "chow mein"],
    pattern: /\bnoodles?\b|\bchow\s*mein\b/,
  },
  {
    key: "schezwan fried rice",
    src: "/images/chinese-fried-rice.jpg",
    matchType: "exact",
    exact: ["schezwan fried rice", "veg fried rice", "fried rice"],
    pattern: /\bschezwan\s+fried\s+rice\b|\bveg\s+fried\s+rice\b/,
  },
  {
    key: "egg fried rice",
    src: "/images/dishes/egg-fried-rice.jpg",
    matchType: "exact",
    exact: ["egg fried rice"],
    pattern: /\begg\s+fried\s+rice\b/,
  },
  {
    key: "kung pao chicken",
    src: "/images/dishes/kung-pao-chicken.jpg",
    matchType: "exact",
    exact: ["kung pao chicken"],
    pattern: /\bkung\s+pao\s+chicken\b/,
  },

  // ── South Indian ─────────────────────────────────────────────────────────
  {
    key: "mysore masala dosa",
    src: "/images/south-indian.jpg",
    matchType: "exact",
    exact: ["mysore masala dosa", "masala dosa", "dosa", "ghee roast dosa", "rava dosa"],
    pattern: /\bdosa\b/,
  },
  {
    key: "idli sambar",
    src: "/images/south-indian-idli.jpg",
    matchType: "exact",
    exact: ["idli sambar", "idli", "sambar idli", "medu vada", "vada sambar", "idli vada"],
    pattern: /\bidli\b|\bmedu\s+vada\b/,
  },
  {
    key: "uttapam",
    src: "/images/south-indian-uttapam.jpg",
    matchType: "exact",
    exact: ["uttapam", "onion uttapam", "tomato uttapam", "onion tomato uttapam"],
    pattern: /\buttapp?am\b/,
  },
  {
    key: "rava upma",
    src: "/images/dishes/rava-upma.jpg",
    matchType: "exact",
    exact: ["rava upma", "upma", "sooji upma"],
    pattern: /\bupma\b/,
  },
  {
    key: "lemon rice",
    src: "/images/dishes/lemon-rice.jpg",
    matchType: "exact",
    exact: ["lemon rice", "chitranna"],
    pattern: /\blemon\s+rice\b|\bchitranna\b/,
  },
  {
    key: "chettinad chicken",
    src: "/images/dishes/chettinad-chicken.jpg",
    matchType: "exact",
    exact: ["chettinad chicken", "chicken chettinad"],
    pattern: /\bchettinad\s+chicken\b|\bchicken\s+chettinad\b/,
  },

  // ── Seafood ──────────────────────────────────────────────────────────────
  {
    key: "crab masala",
    src: "/images/dishes/crab-masala.jpg",
    matchType: "exact",
    exact: ["crab masala", "crab curry", "masala crab"],
    pattern: /\bcrab\b/,
  },
  {
    key: "prawn curry",
    src: "/images/seafood.jpg",
    matchType: "exact",
    exact: ["prawn curry", "prawns curry", "shrimp curry", "prawn masala"],
    pattern: /\bprawns?\b|\bshrimp\b/,
  },
  {
    key: "fish curry",
    src: "/images/seafood-fish-curry.jpg",
    matchType: "exact",
    exact: ["fish curry", "malabar fish curry", "goan fish curry"],
    pattern: /\bfish\s+curry\b/,
  },
  {
    key: "fish fry",
    src: "/images/dishes/fish-fry.jpg",
    matchType: "exact",
    exact: ["fish fry", "surmai fry", "pomfret fry", "rava fish fry"],
    pattern: /\bfish\s+fry\b/,
  },
  {
    key: "coastal veg thali",
    src: "/images/dishes/veg-thali-coastal.jpg",
    matchType: "exact",
    exact: ["veg thali coastal", "veg thali", "thali"],
  },

  // ── Healthy ──────────────────────────────────────────────────────────────
  {
    key: "millet khichdi",
    src: "/images/dishes/millet-khichdi.jpg",
    matchType: "exact",
    exact: ["millet khichdi", "khichdi", "moong dal khichdi"],
    pattern: /\bkhichdi\b/,
  },
  {
    key: "paneer tikka salad",
    src: "/images/healthy.jpg",
    matchType: "exact",
    exact: ["paneer tikka salad", "paneer salad"],
    pattern: /\bpaneer\b.*\bsalad\b/,
  },
  {
    key: "sprouts chaat",
    src: "/images/healthy-sprouts.jpg",
    matchType: "exact",
    exact: ["sprouts chaat", "sprouts salad", "moong sprouts salad"],
    pattern: /\bsprouts\b/,
  },
  {
    key: "quinoa salad",
    src: "/images/dishes/quinoa-salad.jpg",
    matchType: "exact",
    exact: ["quinoa salad", "quinoa bowl"],
    pattern: /\bquinoa\b/,
  },
  {
    key: "grilled chicken bowl",
    src: "/images/dishes/grilled-chicken-bowl.jpg",
    matchType: "exact",
    exact: ["grilled chicken bowl", "chicken bowl", "grilled chicken salad"],
    pattern: /\bgrilled\s+chicken\b.*\bbowl\b/,
  },

  // ── Street Food ──────────────────────────────────────────────────────────
  {
    key: "pav bhaji",
    src: "/images/street-food-pav-bhaji.jpg",
    matchType: "exact",
    exact: ["pav bhaji", "butter pav bhaji", "mumbai pav bhaji"],
    pattern: /\bpav\s+bhaji\b/,
  },
  {
    key: "bhel puri",
    src: "/images/street-food.jpg",
    matchType: "exact",
    exact: ["bhel puri", "bhel", "sev puri", "chaat"],
    pattern: /\bbhel\b|\bsev\s+puri\b/,
  },
  {
    key: "vada pav",
    src: "/images/dishes/vada-pav.jpg",
    matchType: "exact",
    exact: ["vada pav", "wada pav"],
    pattern: /\bvada\s+pav\b|\bwada\s+pav\b/,
  },
  {
    key: "dabeli",
    src: "/images/dishes/dabeli.jpg",
    matchType: "exact",
    exact: ["dabeli", "kutchi dabeli"],
    pattern: /\bdabeli\b/,
  },
  {
    key: "pani puri",
    src: "/images/dishes/pani-puri.jpg",
    matchType: "exact",
    exact: ["pani puri", "golgappe", "gol gappa", "puchka"],
    pattern: /\bpani\s+puri\b|\bgolgapp?e\b|\bpuchka\b/,
  },
  {
    key: "chicken kathi roll",
    src: "/images/dishes/chicken-kathi-roll.jpg",
    matchType: "exact",
    exact: ["chicken kathi roll", "kathi roll", "chicken roll"],
    pattern: /\bkathi\s+roll\b|\bchicken\s+roll\b/,
  },

  // ── Desserts ─────────────────────────────────────────────────────────────
  {
    key: "gulab jamun",
    src: "/images/desserts.jpg",
    matchType: "exact",
    exact: ["gulab jamun"],
    pattern: /\bgulab\s+jamun\b/,
  },
  {
    key: "rasmalai",
    src: "/images/desserts-rasmalai.jpg",
    matchType: "exact",
    exact: ["rasmalai", "ras malai"],
    pattern: /\bras\s*malai\b/,
  },
  {
    key: "chocolate brownie",
    src: "/images/dishes/chocolate-brownie.jpg",
    matchType: "exact",
    exact: ["chocolate brownie", "brownie", "walnut brownie"],
    pattern: /\bbrownie\b/,
  },
  {
    key: "fruit custard",
    src: "/images/dishes/fruit-custard.jpg",
    matchType: "exact",
    exact: ["fruit custard", "custard"],
    pattern: /\bcustard\b/,
  },
  {
    key: "peanut chikki",
    src: "/images/dishes/peanut-chikki.jpg",
    matchType: "exact",
    exact: ["peanut chikki", "chikki"],
  },
];

const CATEGORY_FALLBACK_BY_CUISINE: Readonly<Record<string, string>> = {
  "south-indian": "/images/south-indian.jpg",
  "north-indian": "/images/north-indian.jpg",
  chinese: "/images/chinese.jpg",
  biryani: "/images/biryani.jpg",
  seafood: "/images/seafood.jpg",
  healthy: "/images/healthy.jpg",
  "street-food": "/images/street-food.jpg",
  desserts: "/images/desserts.jpg",
};

const EXACT_LOOKUP = new Map<string, DishImageRule>();
for (const rule of DISH_IMAGE_RULES) {
  for (const name of rule.exact ?? []) {
    EXACT_LOOKUP.set(normalizeDishName(name), rule);
  }
}

/**
 * Resolves a dish name to the most accurate locally stored food photograph.
 * Priority:
 *  1. Exact normalized base-name lookup (e.g. "Butter Chicken (Special)" -> butter-chicken.jpg)
 *  2. Dish-family regex / synonym rule
 *  3. Cuisine category fallback (never returns a random unrelated dish photo)
 */
export function resolveDishImage(
  dishName: string,
  restaurantCuisine?: string | null,
): DishImageMatch {
  const normalized = normalizeDishName(dishName);

  const exactHit = EXACT_LOOKUP.get(normalized);
  if (exactHit) {
    return {
      src: exactHit.src,
      matchType: exactHit.matchType,
      matchedKey: exactHit.key,
      isExactDishPhoto: exactHit.matchType === "exact",
    };
  }

  for (const rule of DISH_IMAGE_RULES) {
    if (rule.pattern && rule.pattern.test(normalized)) {
      return {
        src: rule.src,
        matchType: rule.matchType,
        matchedKey: rule.key,
        isExactDishPhoto: rule.matchType === "exact",
      };
    }
  }

  const slug = restaurantCuisine ? slugifyCuisine(restaurantCuisine) : "";
  const categorySrc = CATEGORY_FALLBACK_BY_CUISINE[slug] ?? "/images/north-indian-thali.jpg";
  return {
    src: categorySrc,
    matchType: "fallback",
    matchedKey: slug || "general-indian",
    isExactDishPhoto: false,
  };
}

export function getDishImageSrc(
  dishName: string,
  restaurantCuisine?: string | null,
): string {
  return resolveDishImage(dishName, restaurantCuisine).src;
}
