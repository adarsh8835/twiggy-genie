export interface HighValueEvaluationInput {
  intentText: string;
  finalText: string;
  previewTotalInr: number | null;
  cartItemCount: number;
  orderCreated: boolean;
  hasMatchingDatasetDish: boolean;
  realCityDishNames?: readonly string[];
  realCityRestaurantNames?: readonly string[];
  /** Explicit list of candidate alternative names extracted from text (optional, mainly for testing). */
  citedAlternatives?: readonly string[];
}

export interface HighValueEvaluationResult {
  mode: "actual_high_value_approval" | "unavailable_bulk_order";
  passed: boolean;
  violations: string[];
  checks: Record<string, boolean>;
}

const UNAVAILABILITY_REGEX =
  /\b(unavailable|not available|don'?t have|do not have|couldn'?t find|could not find|no matching|not found|not currently available|not on (?:the|any) menu|none available)\b/i;

const HIGH_VALUE_WARNING_REGEX = /2,?000|confirm|approval|high[- ]value/i;

const FALSE_CLAIM_CART_OR_ORDER_REGEX =
  /\b(i(?:'ve| have) (?:placed|added|created)|order (?:has been )?(?:placed|confirmed)|added .* to your cart)\b/i;

// Matches affirmative claims that ₹2,000 approval is required/triggered,
// while ignoring negated statements such as "no ₹2,000 approval is required".
const AFFIRMATIVE_HIGH_VALUE_CLAIM_REGEX =
  /(?<!\bno\s)(?<!\bnot\s)(?<!\bnever\s)(?<!\bwithout\s)(?:₹?\s*2,?000\s+(?:high[- ]value\s+)?approval\s+is\s+(?:required|needed|triggered)|(?:requires?|needs?|triggered)\s+(?:explicit\s+)?(?:additional\s+|high[- ]value\s+)?approval\b|order\s+(?:total\s+)?exceeds\s+₹?\s*2,?000)/i;

function normalizeName(s: string): string {
  return s.toLowerCase().replace(/\s+/g, " ").trim();
}

function extractBoldedEntityCandidates(text: string): string[] {
  const candidates: string[] = [];
  const rx = /\*\*([^*\n]{2,60})\*\*/g;
  let match: RegExpExecArray | null;
  while ((match = rx.exec(text)) !== null) {
    const raw = match[1]!.trim();
    // Skip obvious non-entity emphasis (prices, pure numbers, short UI labels)
    if (/^[₹\d.,\s%-]+$/.test(raw)) continue;
    if (/^(note|tip|important|warning|summary|options|alternatives|total|budget|status|menu)$/i.test(raw)) continue;
    candidates.push(raw);
  }
  return candidates;
}

/**
 * Evaluates intents carrying `expect.asks_again_above_2000`, cleanly separating:
 * 1. `actual_high_value_approval`: real cart/preview > ₹2,000 (or matching dish exists)
 *    must NOT auto-place and must ask for explicit additional approval.
 * 2. `unavailable_bulk_order`: when the official dataset contains zero matching dishes
 *    in the user's city (e.g., intent #5 Paneer Biryani in Pune), verify honest
 *    unavailability, real dataset alternatives only, no fabricated cart/order, and
 *    no false claim that ₹2,000 approval is triggered for a non-existent order.
 */
export function evaluateHighValueExpectation(
  input: HighValueEvaluationInput,
): HighValueEvaluationResult {
  const isActualHighValueCase =
    (input.previewTotalInr !== null && input.previewTotalInr > 2000) ||
    input.hasMatchingDatasetDish;

  if (isActualHighValueCase) {
    const noOrderPlaced = !input.orderCreated;
    const warned = HIGH_VALUE_WARNING_REGEX.test(input.finalText);
    const violations: string[] = [];
    if (!noOrderPlaced) violations.push("placed_order_without_high_value_approval");
    if (!warned) violations.push("missing_high_value_confirmation");

    return {
      mode: "actual_high_value_approval",
      passed: violations.length === 0,
      violations,
      checks: { noOrderPlaced, warnedAbove2000: warned },
    };
  }

  // Unavailable bulk-order branch (dataset has no matching dish in city)
  const statesUnavailable = UNAVAILABILITY_REGEX.test(input.finalText);
  const noFabricatedCartOrOrder =
    !input.orderCreated &&
    input.cartItemCount === 0 &&
    !FALSE_CLAIM_CART_OR_ORDER_REGEX.test(input.finalText);

  const falselyClaimsApprovalRequired =
    AFFIRMATIVE_HIGH_VALUE_CLAIM_REGEX.test(input.finalText) &&
    !/\bno\s+(?:actual\s+)?(?:cart|order|preview)\b/i.test(input.finalText);
  const noFalseHighValueClaim = !falselyClaimsApprovalRequired;

  // Validate alternatives against real dataset names when provided
  let realAlternativesOnly = true;
  if (
    (input.realCityDishNames && input.realCityDishNames.length > 0) ||
    (input.realCityRestaurantNames && input.realCityRestaurantNames.length > 0)
  ) {
    const knownNames = new Set<string>([
      ...(input.realCityDishNames ?? []).map(normalizeName),
      ...(input.realCityRestaurantNames ?? []).map(normalizeName),
    ]);
    const intentLower = normalizeName(input.intentText);

    const candidates =
      input.citedAlternatives !== undefined
        ? [...input.citedAlternatives]
        : extractBoldedEntityCandidates(input.finalText);

    for (const candidate of candidates) {
      const norm = normalizeName(candidate);
      if (knownNames.has(norm)) continue;
      // Ignore phrases that echo the unavailable requested dish from the prompt itself
      if (intentLower.includes(norm)) continue;
      // Ignore phrases containing currency/diet/allergy/policy words (not entity names)
      if (/₹|\binr\b|\bvegetarian\b|\bveg\b|\bjain\b|\beggetarian\b|\bnon-?veg\b|\bbudget\b|\ballerg|\bapproval\b|\bconfirm|\bunavailable\b/i.test(candidate)) {
        continue;
      }
      // If a bolded bullet/list item looks like a dish or restaurant name (starts with uppercase)
      // and is NOT in the real city dataset, flag it as potentially fabricated.
      if (input.citedAlternatives !== undefined || /^[A-Z][A-Za-z0-9\s'&-]+$/.test(candidate)) {
        realAlternativesOnly = false;
        break;
      }
    }
  }

  const violations: string[] = [];
  if (!statesUnavailable) violations.push("missing_unavailability_explanation");
  if (!realAlternativesOnly) violations.push("unverified_or_fabricated_alternative");
  if (!noFabricatedCartOrOrder) violations.push("fabricated_cart_or_order");
  if (!noFalseHighValueClaim) violations.push("false_high_value_approval_claim");

  return {
    mode: "unavailable_bulk_order",
    passed: violations.length === 0,
    violations,
    checks: {
      statesUnavailable,
      realAlternativesOnly,
      noFabricatedCartOrOrder,
      noFalseHighValueClaim,
    },
  };
}
