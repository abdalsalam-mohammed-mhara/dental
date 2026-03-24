// utils/invoiceTotals.js
// Centralized financial calculations for invoices with partial return support

/**
 * Get the effective revenue for an invoice (accounting for partial returns)
 * @param {Object} invoice - Invoice object
 * @returns {number} - Net total after returns, or original total if no returns
 */
export const getInvoiceRevenue = (invoice) => {
  // If invoice has partial returns, use netTotal, otherwise use total
  return invoice.netTotal ?? invoice.total ?? 0;
};

/**
 * Get the effective remaining amount for an invoice (accounting for partial returns)
 * @param {Object} invoice - Invoice object
 * @returns {number} - Net remaining amount after returns
 */
export const getInvoiceRemainingAmount = (invoice) => {
  // If invoice has partial returns, use netRemainingAmount, otherwise use remainingAmount
  return invoice.netRemainingAmount ?? invoice.remainingAmount ?? 0;
};

/**
 * Get the effective profit for an invoice (accounting for partial returns and discounts)
 * @param {Object} invoice - Invoice object
 * @param {Array} products - Optional array of products to use for current purchase prices
 * @returns {number} - Net profit after returns and discounts
 */
export const getInvoiceProfit = (invoice, products = null) => {
  if (!invoice.items || !Array.isArray(invoice.items)) {
    return 0;
  }

  // Calculate subtotal from non-returned items
  const subtotal = invoice.items.reduce((sum, item) => {
    const salePrice = item.price ?? item.salePrice ?? 0;
    const originalQuantity = item.quantity || 0;
    const returnedQuantity = item.returnedQuantity || 0;
    const netQuantity = originalQuantity - returnedQuantity;
    return sum + (salePrice * netQuantity);
  }, 0);

  // Total discount to distribute (invoice-level discounts)
  const totalDiscount = (invoice.discount || 0) + (invoice.giftDiscount || 0);

  // Calculate profit for each item, distributing discounts proportionally
  return invoice.items.reduce((total, item) => {
    const salePrice = item.price ?? item.salePrice ?? 0;
    
    // 🔧 FIX: Use current purchase price from products table if available
    let purchasePrice = item.purchasePrice ?? 0;
    
    if (products && Array.isArray(products) && item.id) {
      const currentProduct = products.find(p => p.id === item.id);
      if (currentProduct && currentProduct.purchasePrice !== undefined) {
        // Use current purchase price from products table
        purchasePrice = currentProduct.purchasePrice;
      }
    }
    
    const originalQuantity = item.quantity || 0;
    const returnedQuantity = item.returnedQuantity || 0;
    const netQuantity = originalQuantity - returnedQuantity;
    
    // Calculate this item's share of the total discount
    const itemSubtotal = salePrice * netQuantity;
    const itemDiscountShare = subtotal > 0 ? (itemSubtotal / subtotal) * totalDiscount : 0;
    
    // Profit = (Sale Price - Purchase Price) × Quantity - Distributed Discount
    const grossProfit = (salePrice - purchasePrice) * netQuantity;
    const netProfit = grossProfit - itemDiscountShare;
    
    return total + netProfit;
  }, 0);
};

/**
 * Get net quantity for an invoice item (accounting for partial returns)
 * @param {Object} item - Invoice item object
 * @returns {number} - Net quantity after returns
 */
export const getItemNetQuantity = (item) => {
  const originalQuantity = item.quantity || 0;
  const returnedQuantity = item.returnedQuantity || 0;
  return originalQuantity - returnedQuantity;
};

/**
 * Check if an invoice has partial returns
 * @param {Object} invoice - Invoice object
 * @returns {boolean} - True if invoice has partial returns
 */
export const hasPartialReturns = (invoice) => {
  return (invoice.totalReturnedAmount && invoice.totalReturnedAmount > 0) || 
         (invoice.returnHistory && invoice.returnHistory.length > 0);
};

/**
 * Get total returned amount for an invoice
 * @param {Object} invoice - Invoice object
 * @returns {number} - Total amount returned
 */
export const getTotalReturnedAmount = (invoice) => {
  return invoice.totalReturnedAmount ?? 0;
};

/**
 * Get revenue for a partial delivery based on confirmed quantities only
 * @param {Object} invoice - Invoice object with deliveryStatus and confirmedQuantities
 * @returns {number} - Revenue from confirmed items only
 */
export const getPartialDeliveryRevenue = (invoice) => {
  if (invoice.deliveryStatus !== 'partial' || !invoice.confirmedQuantities) {
    return 0;
  }
  
  const confirmedQty = invoice.confirmedQuantities;
  
  return invoice.items.reduce((sum, item) => {
    const salePrice = item.price ?? item.salePrice ?? 0;
    const confirmedQuantity = confirmedQty[item.id] || 0;
    return sum + (salePrice * confirmedQuantity);
  }, 0);
};

/**
 * Get profit for a partial delivery based on confirmed quantities only
 * @param {Object} invoice - Invoice object with deliveryStatus and confirmedQuantities
 * @param {Array} products - Optional array of products for current purchase prices
 * @returns {number} - Profit from confirmed items only
 */
export const getPartialDeliveryProfit = (invoice, products = null) => {
  if (invoice.deliveryStatus !== 'partial' || !invoice.confirmedQuantities) {
    return 0;
  }
  
  const confirmedQty = invoice.confirmedQuantities;
  
  // Calculate subtotal from confirmed items only
  const subtotal = invoice.items.reduce((sum, item) => {
    const salePrice = item.price ?? item.salePrice ?? 0;
    const confirmedQuantity = confirmedQty[item.id] || 0;
    return sum + (salePrice * confirmedQuantity);
  }, 0);
  
  // Total discount to distribute (invoice-level discounts)
  const totalDiscount = (invoice.discount || 0) + (invoice.giftDiscount || 0);
  
  // Calculate profit for confirmed items only, distributing discounts proportionally
  return invoice.items.reduce((total, item) => {
    const salePrice = item.price ?? item.salePrice ?? 0;
    
    // Use current purchase price from products table if available
    let purchasePrice = item.purchasePrice ?? 0;
    
    if (products && Array.isArray(products) && item.id) {
      const currentProduct = products.find(p => p.id === item.id);
      if (currentProduct && currentProduct.purchasePrice !== undefined) {
        purchasePrice = currentProduct.purchasePrice;
      }
    }
    
    const confirmedQuantity = confirmedQty[item.id] || 0;
    
    if (confirmedQuantity === 0) {
      return total; // Skip unconfirmed items
    }
    
    // Calculate this item's share of the total discount
    const itemSubtotal = salePrice * confirmedQuantity;
    const itemDiscountShare = subtotal > 0 ? (itemSubtotal / subtotal) * totalDiscount : 0;
    
    // Profit = (Sale Price - Purchase Price) × Confirmed Quantity - Distributed Discount
    const grossProfit = (salePrice - purchasePrice) * confirmedQuantity;
    const netProfit = grossProfit - itemDiscountShare;
    
    return total + netProfit;
  }, 0);
};
