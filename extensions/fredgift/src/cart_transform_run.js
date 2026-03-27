// @ts-check

/**
 * @typedef {import("../generated/api").RunInput} RunInput
 * @typedef {import("../generated/api").CartTransformRunResult} CartTransformRunResult
 * @typedef {import("../generated/api").Operation} Operation
 */

/** @type {CartTransformRunResult} */
const NO_CHANGES = { operations: [] };

/**
 * Entry point for cart.transform.run
 *
 * @param {RunInput} input
 * @returns {CartTransformRunResult}
 */
export function cartTransformRun(input) {
  const { presentmentCurrencyRate, cart } = input;

  const operations = cart.lines.reduce(
    /** @param {Operation[]} acc */
    (acc, cartLine) => {
      const expandOperation = optionallyBuildExpandOperation(cartLine, presentmentCurrencyRate);

      if (expandOperation) {
        return [...acc, { lineExpand: expandOperation }];
      }

      return acc;
    },
    []
  );

  return operations.length > 0 ? { operations } : NO_CHANGES;
}

/**
 * Build a lineExpand operation for a single cart line, or return null if
 * conditions are not met.
 *
 * @param {RunInput['cart']['lines'][number]} cartLine
 * @param {RunInput['presentmentCurrencyRate']} presentmentCurrencyRate
 */
function optionallyBuildExpandOperation(
  { id: cartLineId, merchandise, cost },
  presentmentCurrencyRate
) {
  // Only handle product variants
  if (merchandise.__typename !== "ProductVariant") {
    return null;
  }

  const product = merchandise.product;

  // Check if product has gift wrap metadata (cost and variant ref)
  // If it does, automatically add gift wrap on add to cart
  if (!product.giftWrapCost?.value || !product.giftWrapVariantRef?.value) {
    return null;
  }

  let giftWrapCost = 0;
  try {
    // Parse gift wrap cost from JSON string
    // Example: "{\"amount\":\"20.0\",\"currencyCode\":\"USD\"}"
    const parsed = JSON.parse(product.giftWrapCost.value);
    giftWrapCost = parseFloat(parsed.amount);
  } catch {
    // If JSON is malformed, skip this product
    return null;
  }

  if (!Number.isFinite(giftWrapCost) || giftWrapCost <= 0) {
    return null;
  }

  // Get gift-wrap variant ID
  // value: "gid://shopify/ProductVariant/52277644624148"
  const giftWrapVariantId = product.giftWrapVariantRef.value;
  return {
    cartLineId,
    title: merchandise.title ?? undefined,
    expandedCartItems: [
      // Original line
      {
        merchandiseId: merchandise.id,
        quantity: 1,
        price: {
          adjustment: {
            fixedPricePerUnit: {
              amount: cost.amountPerQuantity.amount,
            },
          },
        },
      },
      // Gift-wrap line
      {
        merchandiseId: giftWrapVariantId,
        quantity: 1,
        price: {
          adjustment: {
            fixedPricePerUnit: {
              amount: (giftWrapCost * presentmentCurrencyRate).toFixed(2),
            },
          },
        },
      },
    ],
  };
}