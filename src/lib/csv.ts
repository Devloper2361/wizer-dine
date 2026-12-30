import { isSafeImageUrl, roundCurrency, formatOrderDate, formatOrderTime, formatOrderType, ORDER_STATUS_LABELS, PAYMENT_METHOD_LABELS, PAYMENT_STATUS_LABELS } from './billing';
import { formatCustomizationSummary } from './growth';
import type { BulkMenuImportItem, Category, CustomerRecord, Order } from '../types';

export const MENU_CSV_HEADERS = [
  'category',
  'name',
  'description',
  'price',
  'isVeg',
  'imageUrl',
  'inStock',
] as const;

export const SAMPLE_MENU_CSV = [
  MENU_CSV_HEADERS.join(','),
  'Starters,"Paneer Tikka Angara","Charcoal-grilled cottage cheese, mint chutney, and pickled onions",279,true,,true',
  'Starters,"Chicken Malai Kebab","Tender thighs marinated in cream, cheese, and green cardamom",329,false,,true',
  'Main Course,"Kadhai Paneer","Bell peppers, crushed coriander, and rich tomato gravy",309,true,,true',
  'Breads,"Garlic Butter Naan","Crisp tandoori naan brushed with roasted garlic ghee",75,true,,true',
  'Desserts,"Shahi Tukda","Saffron rabri, toasted almonds, and rose petals",169,true,,false',
].join('\n');

export interface ParsedMenuCsvRow {
  rowNumber: number;
  categoryName: string;
  name: string;
  description: string;
  price: number;
  rawPrice: string;
  isVeg: boolean;
  imageUrl: string;
  inStock: boolean;
  isNewCategory: boolean;
  errors: string[];
  valid: boolean;
}

export interface ParsedMenuCsvResult {
  rows: ParsedMenuCsvRow[];
  validItems: BulkMenuImportItem[];
  validCount: number;
  errorCount: number;
  newCategories: string[];
  headerError: string | null;
}

/**
 * RFC 4180 CSV parser supporting quoted fields, escaped quotes (""),
 * embedded commas/newlines, CRLF/LF line endings, and UTF-8 BOM stripping.
 */
export function parseCsvRows(raw: string): string[][] {
  const input = raw.replace(/^\uFEFF/, '');
  const rows: string[][] = [];
  let currentRow: string[] = [];
  let currentField = '';
  let inQuotes = false;

  for (let i = 0; i < input.length; i += 1) {
    const ch = input[i];

    if (inQuotes) {
      if (ch === '"') {
        const next = input[i + 1];
        if (next === '"') {
          currentField += '"';
          i += 1;
        } else {
          inQuotes = false;
        }
      } else {
        currentField += ch;
      }
      continue;
    }

    if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      currentRow.push(currentField);
      currentField = '';
    } else if (ch === '\r') {
      if (input[i + 1] === '\n') i += 1;
      currentRow.push(currentField);
      if (currentRow.some((cell) => cell.trim() !== '')) {
        rows.push(currentRow);
      }
      currentRow = [];
      currentField = '';
    } else if (ch === '\n') {
      currentRow.push(currentField);
      if (currentRow.some((cell) => cell.trim() !== '')) {
        rows.push(currentRow);
      }
      currentRow = [];
      currentField = '';
    } else {
      currentField += ch;
    }
  }

  // Flush final row
  currentRow.push(currentField);
  if (currentRow.some((cell) => cell.trim() !== '')) {
    rows.push(currentRow);
  }

  return rows;
}

function parseBoolFlag(value: string | undefined, defaultValue: boolean): boolean {
  const normalized = (value ?? '').trim().toLowerCase();
  if (!normalized) return defaultValue;
  if (['true', 'yes', 'y', '1', 'veg', 'in stock', 'instock', 'available'].includes(normalized)) {
    return true;
  }
  if (
    ['false', 'no', 'n', '0', 'non-veg', 'nonveg', 'non veg', 'out of stock', 'outofstock', 'sold out'].includes(
      normalized
    )
  ) {
    return false;
  }
  return defaultValue;
}

function parsePriceValue(raw: string | undefined): number {
  const cleaned = (raw ?? '')
    .trim()
    .replace(/[₹,\s]/g, '')
    .replace(/^rs\.?/i, '');
  if (!cleaned) return NaN;
  const num = Number(cleaned);
  return Number.isFinite(num) ? roundCurrency(num) : NaN;
}

export function parseMenuImportCsv(
  raw: string,
  existingCategories: Pick<Category, 'name'>[] = []
): ParsedMenuCsvResult {
  const rawRows = parseCsvRows(raw);
  if (rawRows.length === 0) {
    return {
      rows: [],
      validItems: [],
      validCount: 0,
      errorCount: 0,
      newCategories: [],
      headerError: 'CSV file is empty. Download the sample CSV to see the expected format.',
    };
  }

  const header = rawRows[0].map((col) => col.trim().toLowerCase());
  const colIndex = (name: string) => header.indexOf(name.toLowerCase());

  const idxCategory = colIndex('category');
  const idxName = colIndex('name');
  const idxDescription = colIndex('description');
  const idxPrice = colIndex('price');
  const idxIsVeg = colIndex('isveg');
  const idxImageUrl = colIndex('imageurl');
  const idxInStock = colIndex('instock');

  const missingHeaders: string[] = [];
  if (idxCategory === -1) missingHeaders.push('category');
  if (idxName === -1) missingHeaders.push('name');
  if (idxPrice === -1) missingHeaders.push('price');

  if (missingHeaders.length > 0) {
    return {
      rows: [],
      validItems: [],
      validCount: 0,
      errorCount: 0,
      newCategories: [],
      headerError: `Missing required column(s): ${missingHeaders.join(', ')}. Required headers: category, name, price.`,
    };
  }

  const existingCatKeys = new Set(
    existingCategories.map((c) => c.name.trim().toLowerCase()).filter(Boolean)
  );
  const newCategoryMap = new Map<string, string>();
  const rows: ParsedMenuCsvRow[] = [];
  const validItems: BulkMenuImportItem[] = [];

  for (let i = 1; i < rawRows.length; i += 1) {
    const cells = rawRows[i];
    const rowNumber = i + 1;
    const categoryName = (cells[idxCategory] ?? '').trim();
    const name = (cells[idxName] ?? '').trim();
    const description = idxDescription >= 0 ? (cells[idxDescription] ?? '').trim() : '';
    const rawPrice = (cells[idxPrice] ?? '').trim();
    const price = parsePriceValue(rawPrice);
    const isVeg = idxIsVeg >= 0 ? parseBoolFlag(cells[idxIsVeg], true) : true;
    const rawImageUrl = idxImageUrl >= 0 ? (cells[idxImageUrl] ?? '').trim() : '';
    const inStock = idxInStock >= 0 ? parseBoolFlag(cells[idxInStock], true) : true;

    const errors: string[] = [];
    if (!categoryName) errors.push('Missing category');
    if (!name) errors.push('Missing dish name');
    if (!rawPrice) {
      errors.push('Missing price');
    } else if (!Number.isFinite(price) || price <= 0) {
      errors.push(`Invalid price "${rawPrice}"`);
    }

    let safeImage = '';
    if (rawImageUrl) {
      if (isSafeImageUrl(rawImageUrl)) {
        safeImage = rawImageUrl;
      } else {
        errors.push('Invalid image URL (must start with http://, https://, or /)');
      }
    }

    const catKey = categoryName.toLowerCase();
    const isNewCategory = Boolean(categoryName) && !existingCatKeys.has(catKey);
    const valid = errors.length === 0;

    if (valid && isNewCategory && !newCategoryMap.has(catKey)) {
      newCategoryMap.set(catKey, categoryName);
    }

    if (valid) {
      validItems.push({
        categoryName,
        name,
        description,
        price,
        isVeg,
        imageUrl: safeImage,
        inStock,
      });
    }

    rows.push({
      rowNumber,
      categoryName,
      name,
      description,
      price: Number.isFinite(price) ? price : 0,
      rawPrice,
      isVeg,
      imageUrl: safeImage || rawImageUrl,
      inStock,
      isNewCategory,
      errors,
      valid,
    });
  }

  return {
    rows,
    validItems,
    validCount: validItems.length,
    errorCount: rows.length - validItems.length,
    newCategories: Array.from(newCategoryMap.values()),
    headerError: null,
  };
}

export function escapeCsvCell(value: string | number | boolean | null | undefined): string {
  let str = String(value ?? '');
  // Neutralize CSV / spreadsheet formula injection (=, +, -, @, tab, CR)
  if (/^[=+\-@\t\r]/.test(str) || /^[=+\-@\t\r]/.test(str.trimStart())) {
    str = `'${str}`;
  }
  if (/[",\r\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function buildOrdersCsv(orders: Order[], restaurantName: string): string {
  const headers = [
    'Restaurant',
    'Order ID',
    'Date',
    'Time',
    'Customer Name',
    'Phone',
    'Order Type',
    'Table / Address',
    'Items',
    'Subtotal (INR)',
    'Packaging Fee (INR)',
    'Delivery Fee (INR)',
    'GST (INR)',
    'Grand Total (INR)',
    'Payment Method',
    'Payment Status',
    'UPI Ref',
    'Order Status',
  ];

  const lines = [headers.map(escapeCsvCell).join(',')];

  for (const order of orders) {
    const itemsSummary = order.items
      .map((item) => {
        const custom = formatCustomizationSummary(item);
        return `${item.qty}x ${item.name}${custom ? ` [${custom}]` : ''} (${item.price})`;
      })
      .join(' | ');
    const locationDetail =
      order.orderType === 'dine_in'
        ? order.tableNumber
          ? `Table ${order.tableNumber}`
          : 'Dine-In'
        : order.deliveryAddress || '';

    const row = [
      restaurantName,
      order.id,
      formatOrderDate(order.createdAt),
      formatOrderTime(order.createdAt),
      order.customerName,
      order.customerPhone,
      formatOrderType(order.orderType),
      locationDetail,
      itemsSummary,
      order.subtotal.toFixed(2),
      order.packagingFee.toFixed(2),
      order.deliveryFee.toFixed(2),
      order.gstAmount.toFixed(2),
      order.grandTotal.toFixed(2),
      PAYMENT_METHOD_LABELS[order.paymentMethod],
      PAYMENT_STATUS_LABELS[order.paymentStatus],
      order.upiRef || '',
      ORDER_STATUS_LABELS[order.status],
    ];

    lines.push(row.map(escapeCsvCell).join(','));
  }

  return lines.join('\n');
}

export function buildCustomersCsv(
  customers: CustomerRecord[],
  restaurantName: string
): string {
  const headers = [
    'Restaurant',
    'Customer Name',
    'Phone',
    'Total Orders',
    'Total Spent (INR)',
    'Loyalty Earned (INR)',
    'Loyalty Redeemed (INR)',
    'Loyalty Balance (INR)',
    'Last Order ID',
    'Last Order Date',
    'Last Ordered Items',
  ];

  const lines = [headers.map(escapeCsvCell).join(',')];

  for (const customer of customers) {
    const lastItemsSummary = customer.lastOrderItems
      .map((item) => `${item.qty}x ${item.name}`)
      .join(' | ');
    const row = [
      restaurantName,
      customer.name,
      customer.phone,
      customer.totalOrders,
      customer.totalSpent.toFixed(2),
      customer.loyaltyEarned.toFixed(2),
      customer.loyaltyRedeemed.toFixed(2),
      customer.loyaltyBalance.toFixed(2),
      customer.lastOrderId,
      `${formatOrderDate(customer.lastOrderDate)} ${formatOrderTime(customer.lastOrderDate)}`.trim(),
      lastItemsSummary,
    ];
    lines.push(row.map(escapeCsvCell).join(','));
  }

  return lines.join('\n');
}
