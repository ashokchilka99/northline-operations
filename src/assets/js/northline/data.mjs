export const CHANNELS = Object.freeze(['Online store', 'Marketplace', 'Wholesale']);
export const STATUSES = Object.freeze(['Delivered', 'In transit', 'Processing', 'Returned']);
export const RANGE_DAYS = Object.freeze([7, 14, 30]);

const millisecondsPerDay = 86_400_000;
const datePattern = /^\d{4}-\d{2}-\d{2}$/;

function isIsoDate(date) {
    if (typeof date !== 'string' || !datePattern.test(date)) return false;
    const milliseconds = Date.parse(date);
    return Number.isFinite(milliseconds) && new Date(milliseconds).toISOString().slice(0, 10) === date;
}

function offsetDate(date, days) {
    return new Date(Date.parse(date) + days * millisecondsPerDay).toISOString().slice(0, 10);
}

function isNonemptyText(value) {
    return typeof value === 'string' && value.trim().length > 0;
}

export function validateDataset(dataset) {
    if (!dataset || !isIsoDate(dataset.asOf) || dataset.currency !== 'USD' || !Array.isArray(dataset.orders)) {
        throw new TypeError('Expected an as-of date, USD currency, and an orders array.');
    }

    const ids = new Set();
    let totalCents = 0;
    const orders = dataset.orders.map((order, index) => {
        const cents = typeof order?.amount === 'number' ? Math.round(order.amount * 100) : NaN;
        if (!isNonemptyText(order?.id) || !isNonemptyText(order.customer) ||
            !isIsoDate(order.date) || order.date > dataset.asOf ||
            !CHANNELS.includes(order.channel) || !STATUSES.includes(order.status) ||
            !Number.isSafeInteger(cents) || cents < 0 || cents / 100 !== order.amount) {
            throw new TypeError(`Invalid data in order ${index + 1}.`);
        }
        if (ids.has(order.id)) throw new TypeError(`Duplicate order ID: ${order.id}.`);
        ids.add(order.id);
        totalCents += cents;
        if (!Number.isSafeInteger(totalCents)) throw new TypeError('Order amounts exceed the supported total.');

        const { id, date, customer, channel, status, amount } = order;
        return { id, date, customer, channel, status, amount };
    });

    orders.sort((first, second) => second.date.localeCompare(first.date) || second.id.localeCompare(first.id));
    return { asOf: dataset.asOf, currency: dataset.currency, orders };
}

function recognizedCents(order) {
    return order.status === 'Returned' ? 0 : Math.round(order.amount * 100);
}

function periodTotals(orders) {
    let revenueCents = 0;
    let revenueOrders = 0;
    let delivered = 0;
    for (const order of orders) {
        revenueCents += recognizedCents(order);
        if (order.status !== 'Returned') revenueOrders++;
        if (order.status === 'Delivered') delivered++;
    }

    return {
        revenueCents,
        revenue: revenueCents / 100,
        orders: orders.length,
        averageOrderValue: revenueOrders ? revenueCents / 100 / revenueOrders : 0,
        deliveryRate: orders.length ? delivered / orders.length : 0,
    };
}

function comparison(value, previous) {
    return { value, previous, change: previous ? (value - previous) / previous : null };
}

export function getDashboard(dataset, rangeDays) {
    if (!RANGE_DAYS.includes(rangeDays)) throw new RangeError('Unsupported order date range.');

    const endDate = dataset.asOf;
    const startDate = offsetDate(endDate, 1 - rangeDays);
    const previousEndDate = offsetDate(startDate, -1);
    const previousStartDate = offsetDate(previousEndDate, 1 - rangeDays);
    const orders = dataset.orders.filter(({ date }) => date >= startDate && date <= endDate);
    const previousOrders = dataset.orders.filter(({ date }) => date >= previousStartDate && date <= previousEndDate);
    const current = periodTotals(orders);
    const previous = periodTotals(previousOrders);

    const byDay = new Map();
    for (let day = 0; day < rangeDays; day++) {
        const date = offsetDate(startDate, day);
        byDay.set(date, { date, revenueCents: 0, orders: 0 });
    }
    const byChannel = new Map(CHANNELS.map(name => [name, { name, revenueCents: 0, orders: 0 }]));
    for (const order of orders) {
        const day = byDay.get(order.date);
        const channel = byChannel.get(order.channel);
        const revenueCents = recognizedCents(order);
        day.revenueCents += revenueCents;
        day.orders++;
        channel.revenueCents += revenueCents;
        channel.orders++;
    }

    return {
        startDate,
        endDate,
        previousStartDate,
        previousEndDate,
        metrics: {
            revenue: comparison(current.revenue, previous.revenue),
            orders: comparison(current.orders, previous.orders),
            averageOrderValue: comparison(current.averageOrderValue, previous.averageOrderValue),
            deliveryRate: {
                value: current.deliveryRate,
                previous: previous.deliveryRate,
                change: current.orders && previous.orders ? current.deliveryRate - previous.deliveryRate : null,
            },
        },
        daily: Array.from(byDay.values(), ({ date, revenueCents, orders }) => ({ date, revenue: revenueCents / 100, orders })),
        channels: Array.from(byChannel.values(), ({ name, revenueCents, orders }) => ({
            name,
            revenue: revenueCents / 100,
            orders,
            share: current.revenueCents ? revenueCents / current.revenueCents : 0,
        })),
        orders,
    };
}

export function filterOrders(orders, { search = '', status = 'all' } = {}) {
    const query = search.trim().toLowerCase();
    return orders.filter(order => (status === 'all' || order.status === status) &&
        (!query || [order.id, order.customer, order.channel].some(text => text.toLowerCase().includes(query))));
}

function csvText(text) {
    // Keep spreadsheet applications from evaluating values from external data as formulas.
    const safe = /^(?:[\t\r\n]|\s*[=+\-@])/.test(text) ? `'${text}` : text;
    return `"${safe.replaceAll('"', '""')}"`;
}

export function ordersToCsv(orders) {
    const rows = ['Order ID,Date,Customer,Channel,Status,Amount (USD)'];
    for (const { id, date, customer, channel, status, amount } of orders) {
        rows.push([...[id, date, customer, channel, status].map(csvText), amount.toFixed(2)].join(','));
    }
    return `${rows.join('\r\n')}\r\n`;
}
