import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { filterOrders, getDashboard, ordersToCsv, validateDataset } from '../src/assets/js/northline/data.mjs';

const order = (id, date, amount, status = 'Delivered') => ({
    id, date, amount, status, customer: 'Avery Chen', channel: 'Online store',
});

const example = {
    asOf: '2026-11-30',
    currency: 'USD',
    orders: [
        order('NL-1', '2026-11-24', 0.10),
        order('NL-2', '2026-11-23', 0.40),
        order('NL-3', '2026-11-30', 0.20, 'In transit'),
        order('NL-4', '2026-11-30', 2.50, 'Returned'),
        order('NL-5', '2026-11-16', 9.07),
    ],
};

test('compares equal UTC windows, zero-fills dates, and excludes returns from revenue', () => {
    const dashboard = getDashboard(validateDataset(example), 7);
    assert.deepEqual([dashboard.startDate, dashboard.endDate], ['2026-11-24', '2026-11-30']);
    assert.deepEqual([dashboard.previousStartDate, dashboard.previousEndDate], ['2026-11-17', '2026-11-23']);
    assert.deepEqual(dashboard.daily.map(day => day.revenue), [0.10, 0, 0, 0, 0, 0, 0.20]);
    assert.equal(dashboard.metrics.revenue.value, 0.30);
    assert.equal(dashboard.metrics.revenue.previous, 0.40);
    assert.equal(dashboard.metrics.orders.value, 3);
    assert.equal(dashboard.metrics.averageOrderValue.value, 0.15);
    assert.equal(dashboard.metrics.deliveryRate.value, 1 / 3);
    assert.equal(dashboard.channels[0].share, 1);
    assert.equal(dashboard.channels[0].orders, 3);
    assert.deepEqual(dashboard.orders.map(item => item.id), ['NL-4', 'NL-3', 'NL-1']);
});

test('returns chart points and unavailable comparisons for an empty dataset', () => {
    const dashboard = getDashboard(validateDataset({ ...example, orders: [] }), 30);
    assert.equal(dashboard.daily.length, 30);
    assert.equal(dashboard.daily[0].date, '2026-11-01');
    assert.equal(dashboard.previousStartDate, '2026-10-02');
    assert.equal(dashboard.metrics.revenue.change, null);
    assert.equal(dashboard.metrics.deliveryRate.change, null);
    assert.ok(dashboard.channels.every(channel => channel.share === 0));
    assert.equal(dashboard.orders.length, 0);
});

test('validates IDs, dates, statuses, and cent precision before aggregation', () => {
    const invalidOrders = [
        [order('NL-1', '2026-11-31', 10)],
        [order('NL-1', '2026-12-01', 10)],
        [order('NL-1', '2026-11-30', 10.001)],
        [order('NL-1', '2026-11-30', -5)],
        [order('NL-1', '2026-11-30', 10, 'Shipped')],
        [example.orders[0], example.orders[0]],
    ];
    for (const orders of invalidOrders) {
        assert.throws(() => validateDataset({ ...example, orders }), TypeError);
    }
    assert.throws(() => getDashboard(validateDataset(example), 60), RangeError);
});

test('combines case-insensitive text search with exact status filtering', () => {
    const { orders } = getDashboard(validateDataset(example), 7);
    assert.deepEqual(filterOrders(orders, { search: '  aVerY  ', status: 'In transit' }).map(item => item.id), ['NL-3']);
    assert.deepEqual(filterOrders(orders, { search: 'NL-3', status: 'Delivered' }), []);
    assert.equal(filterOrders(orders, { search: 'online store' }).length, 3);
});

test('quotes commas and newlines and neutralizes spreadsheet formulas in CSV', () => {
    const orders = [{ ...example.orders[0], id: '=1+1', customer: 'West, "Central"\nShop' }];
    const csv = ordersToCsv(orders);
    assert.match(csv, /"'=1\+1","2026-11-24","West, ""Central""\nShop"/);
    assert.match(csv, /,0\.10\r\n$/);
});

test('bundled fixture includes useful comparison data and all filter options', () => {
    const fixture = validateDataset(JSON.parse(readFileSync(new URL('../src/static/data/orders.json', import.meta.url), 'utf8')));
    const { metrics, orders } = getDashboard(fixture, 30);
    assert.ok(metrics.orders.previous > 0);
    assert.ok(metrics.revenue.value > 0);
    assert.equal(new Set(orders.map(item => item.status)).size, 4);
    assert.equal(new Set(orders.map(item => item.channel)).size, 3);
});

