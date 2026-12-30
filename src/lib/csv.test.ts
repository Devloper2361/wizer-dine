import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  parseCsvRows,
  parseMenuImportCsv,
  SAMPLE_MENU_CSV,
  buildOrdersCsv,
  escapeCsvCell,
} from './csv';
import type { Order } from '../types';

describe('CSV parser & menu importer', () => {
  it('parses quoted commas, escaped quotes, CRLF, BOM, and skips blank rows', () => {
    const raw =
      '\uFEFFcategory,name,description,price,isVeg,imageUrl,inStock\r\n' +
      'Mains,"Paneer ""Royal"" Masala","Velvety tomato, cashew, and butter gravy",295,true,,true\r\n' +
      '\r\n' +
      '   ,  ,  ,  ,  ,  ,  \r\n' +
      'Sides,"Garlic Naan","Crisp, flaky naan",69,yes,,no\r\n';

    const rows = parseCsvRows(raw);
    assert.equal(rows.length, 3);
    assert.equal(rows[1][1], 'Paneer "Royal" Masala');
    assert.equal(rows[1][2], 'Velvety tomato, cashew, and butter gravy');
    assert.equal(rows[2][1], 'Garlic Naan');
  });

  it('parses SAMPLE_MENU_CSV with zero errors and detects new categories', () => {
    const result = parseMenuImportCsv(SAMPLE_MENU_CSV, [{ name: 'starters' }]);
    assert.equal(result.headerError, null);
    assert.equal(result.validCount, 5);
    assert.equal(result.errorCount, 0);
    // Starters matches existing case-insensitively, so only 3 new categories are created
    assert.deepEqual(result.newCategories, ['Main Course', 'Breads', 'Desserts']);
    assert.equal(result.validItems[1].isVeg, false);
    assert.equal(result.validItems[4].inStock, false);
  });

  it('flags missing required fields, bad prices, and unsafe URLs per row', () => {
    const raw = [
      'category,name,description,price,isVeg,imageUrl,inStock',
      'Starters,,Missing dish name,199,true,,true',
      'Starters,Bad Price Dish,Desc,-50,true,,true',
      'Starters,Empty Price Dish,Desc,,true,,true',
      'Starters,Unsafe Url Dish,Desc,120,true,javascript:alert(1),true',
      'Starters,Valid Dish,"Rich, creamy","₹1,250",non-veg,https://example.com/a.jpg,1',
    ].join('\n');

    const result = parseMenuImportCsv(raw, []);
    assert.equal(result.headerError, null);
    assert.equal(result.validCount, 1);
    assert.equal(result.errorCount, 4);
    assert.equal(result.rows[0].valid, false);
    assert.match(result.rows[0].errors.join(' '), /Missing dish name/i);
    assert.match(result.rows[1].errors.join(' '), /Invalid price/i);
    assert.match(result.rows[2].errors.join(' '), /Missing price/i);
    assert.match(result.rows[3].errors.join(' '), /Invalid image URL/i);
    assert.equal(result.validItems[0].price, 1250);
    assert.equal(result.validItems[0].isVeg, false);
  });

  it('returns headerError when required columns are missing', () => {
    const result = parseMenuImportCsv('title,cost\nDosa,120', []);
    assert.ok(result.headerError);
    assert.match(result.headerError, /category/i);
    assert.match(result.headerError, /name/i);
    assert.match(result.headerError, /price/i);
  });

  it('exports orders CSV with proper quoting and Indian billing columns', () => {
    const orders: Order[] = [
      {
        id: 'ORD-5001',
        restaurantId: 'rest_spice_route',
        customerName: 'Kavya, Iyer',
        customerPhone: '+91 98450 11111',
        orderType: 'dine_in',
        tableNumber: '5',
        items: [
          { menuItemId: 'i1', name: 'Paneer Tikka', price: 250, qty: 2, isVeg: true },
        ],
        subtotal: 500,
        deliveryFee: 0,
        packagingFee: 25,
        gstAmount: 26.25,
        grandTotal: 551.25,
        status: 'delivered',
        paymentMethod: 'upi_qr',
        paymentStatus: 'paid',
        upiRef: '7742',
        createdAt: '2026-12-28T10:15:00.000Z',
      },
    ];

    const csv = buildOrdersCsv(orders, 'Spice Route Kitchen');
    assert.match(csv, /^Restaurant,Order ID,/);
    assert.match(csv, /"Kavya, Iyer"/);
    assert.match(csv, /551\.25/);
    assert.match(csv, /7742/);
  });

  it('neutralizes CSV formula injection characters on export', () => {
    assert.equal(escapeCsvCell('=CMD|\' /C calc\'!A0'), `'=CMD|' /C calc'!A0`);
    assert.equal(escapeCsvCell('+1+1'), `'+1+1`);
    assert.equal(escapeCsvCell('-2+3'), `'-2+3`);
    assert.equal(escapeCsvCell('@SUM(1+1)'), `'@SUM(1+1)`);
    assert.equal(escapeCsvCell('\t=1+1'), `'\t=1+1`);
    assert.equal(escapeCsvCell('\r=1+1'), `"\'\r=1+1"`);
    assert.equal(escapeCsvCell('  =HYPERLINK("http://x")'), `"  =HYPERLINK(""http://x"")"`.replace('"  =', `"'  =`));
    assert.equal(escapeCsvCell('Paneer Tikka'), 'Paneer Tikka');
  });
});
