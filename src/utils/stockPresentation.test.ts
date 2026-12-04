import test from 'node:test';
import assert from 'node:assert/strict';
import { getMaxOrderQuantity, getStockPresentation } from './stockPresentation';

test('getMaxOrderQuantity handles undefined, 0, 1, and 25 remaining units', () => {
  assert.equal(getMaxOrderQuantity({ remainingUnits: undefined }), 20);
  assert.equal(getMaxOrderQuantity({}), 20);
  assert.equal(getMaxOrderQuantity({ remainingUnits: 0 }), 1);
  assert.equal(getMaxOrderQuantity({ remainingUnits: 1 }), 1);
  assert.equal(getMaxOrderQuantity({ remainingUnits: 25 }), 20);
});

test('getStockPresentation returns expected badges for stock levels', () => {
  const labels = {
    inStock: 'In stock',
    lowStock: 'Low stock',
    outOfStock: 'Out of stock',
  };
  assert.equal(getStockPresentation({ level: 'out_of_stock' }, labels).label, 'Out of stock');
  assert.equal(
    getStockPresentation({ level: 'low_stock', remainingUnits: 3 }, labels, true).label,
    'Low stock (3 left)'
  );
  assert.equal(getStockPresentation({ level: 'in_stock' }, labels).label, 'In stock');
});
