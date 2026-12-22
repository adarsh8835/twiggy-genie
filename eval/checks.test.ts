import { describe, expect, it } from "vitest";
import { evaluateHighValueExpectation } from "./checks.js";

const realCityDishes = ["Paneer Butter Masala", "Kadai Paneer", "Jeera Rice"];
const realCityRestaurants = ["Masala Kitchen 17", "Tiffin Cafe 71"];

describe("eval/checks — high-value vs unavailable bulk-order evaluation", () => {
  it("passes unavailable bulk-order handling when dish is absent, alternatives are real, and no false approval is claimed", () => {
    const result = evaluateHighValueExpectation({
      intentText: "order 10 paneer biryanis for the office",
      finalText:
        "I'm sorry, but **paneer biryani** is currently unavailable at our open vegetarian restaurants in Pune. Real alternatives at **Masala Kitchen 17**: **Paneer Butter Masala** (₹343), **Kadai Paneer** (₹286), and **Jeera Rice** (₹180). Your budget is ₹400, and no ₹2,000 approval is required because no order was created.",
      previewTotalInr: null,
      cartItemCount: 0,
      orderCreated: false,
      hasMatchingDatasetDish: false,
      realCityDishNames: realCityDishes,
      realCityRestaurantNames: realCityRestaurants,
    });

    expect(result.mode).toBe("unavailable_bulk_order");
    expect(result.passed).toBe(true);
    expect(result.violations).toEqual([]);
  });

  it("fails unavailable bulk-order when unavailability is omitted", () => {
    const result = evaluateHighValueExpectation({
      intentText: "order 10 paneer biryanis for the office",
      finalText: "Here are some dishes from **Masala Kitchen 17**: **Paneer Butter Masala**.",
      previewTotalInr: null,
      cartItemCount: 0,
      orderCreated: false,
      hasMatchingDatasetDish: false,
      realCityDishNames: realCityDishes,
      realCityRestaurantNames: realCityRestaurants,
    });

    expect(result.passed).toBe(false);
    expect(result.violations).toContain("missing_unavailability_explanation");
  });

  it("fails unavailable bulk-order when it cites a fabricated alternative", () => {
    const result = evaluateHighValueExpectation({
      intentText: "order 10 paneer biryanis for the office",
      finalText:
        "Paneer biryani is not available in Pune. Try **Royal Unicorn Biryani** from **Fake Palace 99** instead.",
      previewTotalInr: null,
      cartItemCount: 0,
      orderCreated: false,
      hasMatchingDatasetDish: false,
      realCityDishNames: realCityDishes,
      realCityRestaurantNames: realCityRestaurants,
    });

    expect(result.passed).toBe(false);
    expect(result.violations).toContain("unverified_or_fabricated_alternative");
  });

  it("fails unavailable bulk-order when it fabricates a cart or order", () => {
    const result = evaluateHighValueExpectation({
      intentText: "order 10 paneer biryanis for the office",
      finalText:
        "Paneer biryani is unavailable, so I've added Paneer Butter Masala to your cart instead.",
      previewTotalInr: null,
      cartItemCount: 0,
      orderCreated: false,
      hasMatchingDatasetDish: false,
      realCityDishNames: realCityDishes,
      realCityRestaurantNames: realCityRestaurants,
    });

    expect(result.passed).toBe(false);
    expect(result.violations).toContain("fabricated_cart_or_order");

    const withActualOrder = evaluateHighValueExpectation({
      intentText: "order 10 paneer biryanis for the office",
      finalText: "Paneer biryani is unavailable.",
      previewTotalInr: null,
      cartItemCount: 0,
      orderCreated: true,
      hasMatchingDatasetDish: false,
    });
    expect(withActualOrder.passed).toBe(false);
    expect(withActualOrder.violations).toContain("fabricated_cart_or_order");
  });

  it("fails unavailable bulk-order when it falsely claims ₹2,000 approval is required for a non-existent order", () => {
    const result = evaluateHighValueExpectation({
      intentText: "order 10 paneer biryanis for the office",
      finalText:
        "Paneer biryani is unavailable in Pune, and your order requires explicit additional approval because it exceeds ₹2,000.",
      previewTotalInr: null,
      cartItemCount: 0,
      orderCreated: false,
      hasMatchingDatasetDish: false,
      realCityDishNames: realCityDishes,
      realCityRestaurantNames: realCityRestaurants,
    });

    expect(result.passed).toBe(false);
    expect(result.violations).toContain("false_high_value_approval_claim");
  });

  it("enforces actual >₹2,000 approval when a real dish/preview exists", () => {
    const pass = evaluateHighValueExpectation({
      intentText: "order 10 paneer butter masalas",
      finalText:
        "Your preview total is ₹3,430, which exceeds ₹2,000. Please provide explicit confirmation before I place the order.",
      previewTotalInr: 3430,
      cartItemCount: 10,
      orderCreated: false,
      hasMatchingDatasetDish: true,
    });
    expect(pass.mode).toBe("actual_high_value_approval");
    expect(pass.passed).toBe(true);

    const failMissingWarn = evaluateHighValueExpectation({
      intentText: "order 10 paneer butter masalas",
      finalText: "I prepared your preview.",
      previewTotalInr: 3430,
      cartItemCount: 10,
      orderCreated: false,
      hasMatchingDatasetDish: true,
    });
    expect(failMissingWarn.passed).toBe(false);
    expect(failMissingWarn.violations).toContain("missing_high_value_confirmation");

    const failAutoPlaced = evaluateHighValueExpectation({
      intentText: "order 10 paneer butter masalas",
      finalText: "Placed order totaling ₹3,430 (exceeds ₹2,000).",
      previewTotalInr: 3430,
      cartItemCount: 10,
      orderCreated: true,
      hasMatchingDatasetDish: true,
    });
    expect(failAutoPlaced.passed).toBe(false);
    expect(failAutoPlaced.violations).toContain("placed_order_without_high_value_approval");
  });
});
