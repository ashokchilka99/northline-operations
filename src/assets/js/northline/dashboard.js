import { renderRevenueChart } from './chart.js';
import { filterOrders, getDashboard, ordersToCsv, STATUSES, validateDataset } from './data.mjs';

const byId = (id) => document.getElementById(id);
const rangeButtons = [...document.querySelectorAll('[data-range]')];
const search = byId('order-search');
const statusFilter = byId('order-status');
const report = byId('report');
const loading = byId('report-loading');
const loadError = byId('report-error');
const retry = byId('retry-report');
const ordersEmpty = byId('orders-empty');
const ordersTable = document.querySelector('.nl-table-wrap');
const exportButton = byId('export-orders');
const previousPage = byId('previous-page');
const nextPage = byId('next-page');
const clearFilters = byId('clear-filters');
const pageSize = 8;
const asNumber = new Intl.NumberFormat('en-US');
const asMoney = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' });
const asPercent = new Intl.NumberFormat('en-US', { style: 'percent', maximumFractionDigits: 1 });
const signedPercent = new Intl.NumberFormat('en-US', {
    style: 'percent', minimumFractionDigits: 1, maximumFractionDigits: 1, signDisplay: 'exceptZero',
});
const signedPoints = new Intl.NumberFormat('en-US', {
    minimumFractionDigits: 1, maximumFractionDigits: 1, signDisplay: 'exceptZero',
});
const shortDate = new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' });
const fullDate = new Intl.DateTimeFormat('en-US', {
    month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC',
});
const metricFormat = {
    revenue: asMoney,
    orders: asNumber,
    averageOrderValue: asMoney,
    deliveryRate: asPercent,
};
const channelTones = ['indigo', 'teal', 'blue'];

let dataset;
let dashboard;
let selectedRange = 30;
let currentPage = 1;
let filteredOrders = [];

function element(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
}

function renderMetrics() {
    for (const card of document.querySelectorAll('[data-metric]')) {
        const key = card.dataset.metric;
        const { value, change } = dashboard.metrics[key];
        const indicator = card.querySelector('[data-delta]');
        const comparison = card.querySelector('[data-comparison]');
        card.querySelector('[data-value]').textContent = metricFormat[key].format(value);
        const direction = change > 0 ? 'up' : change < 0 ? 'down' : 'flat';
        indicator.dataset.direction = direction;
        indicator.dataset.tone = { up: 'good', down: 'bad', flat: 'neutral' }[direction];
        indicator.textContent = change === null ? '—' : key === 'deliveryRate'
            ? signedPoints.format(change * 100) + ' pp'
            : signedPercent.format(change);
        comparison.textContent = change === null ? 'No prior comparison' : 'vs. prior ' + selectedRange + ' days';
    }
}

function renderChannels() {
    const mix = byId('channel-mix');
    const list = byId('channels');
    mix.replaceChildren();
    list.replaceChildren();

    dashboard.channels.forEach(({ name, revenue, orders, share }, index) => {
        const segment = element('span', 'nl-channel-fill');
        segment.dataset.tone = channelTones[index];
        segment.style.flexBasis = (share * 100) + '%';
        mix.append(segment);

        const row = element('li', 'nl-channel');
        const label = element('div', 'nl-channel-label');
        const dot = element('span', 'nl-channel-dot');
        dot.dataset.tone = channelTones[index];
        dot.setAttribute('aria-hidden', 'true');
        label.append(dot, element('span', '', name));
        const values = element('div', 'nl-channel-meta');
        const orderCount = asNumber.format(orders) + (orders === 1 ? ' order' : ' orders');
        values.append(element('span', 'nl-channel-value', asMoney.format(revenue)),
            element('span', '', asPercent.format(share) + ' · ' + orderCount));
        row.append(label, values);
        list.append(row);
    });
}

function statusBadge(status) {
    const badge = element('span', 'nl-status', status);
    badge.dataset.status = status.toLowerCase().replaceAll(' ', '-');
    return badge;
}

function showOrder(order, trigger) {
    const modal = byId('order-detail');
    byId('detail-title').textContent = 'Order ' + order.id;
    const details = {
        customer: order.customer,
        channel: order.channel,
        date: fullDate.format(new Date(order.date)),
        status: statusBadge(order.status),
        amount: asMoney.format(order.amount),
    };
    for (const field of modal.querySelectorAll('[data-detail]')) {
        field.replaceChildren(details[field.dataset.detail]);
    }
    modal.addEventListener('hidden.bs.modal', () => trigger.focus(), { once: true });
    window.bootstrap.Modal.getOrCreateInstance(modal).show(trigger);
}

function renderOrder(order) {
    const row = element('tr');
    const id = element('th', 'nl-order-id');
    id.scope = 'row';
    const details = element('button', 'nl-order-link', order.id);
    details.type = 'button';
    details.setAttribute('aria-label', 'View order ' + order.id);
    details.addEventListener('click', () => showOrder(order, details));
    id.append(details);

    const status = element('td');
    status.append(statusBadge(order.status));
    row.append(id, element('td', 'nl-customer', order.customer), element('td', '', order.channel),
        element('td', '', shortDate.format(new Date(order.date))), status,
        element('td', 'text-end fw-semibold', asMoney.format(order.amount)));
    return row;
}

function renderOrders() {
    filteredOrders = filterOrders(dashboard.orders, { search: search.value, status: statusFilter.value });
    const count = filteredOrders.length;
    const pageCount = Math.max(1, Math.ceil(count / pageSize));
    currentPage = Math.min(pageCount, Math.max(1, currentPage));
    const start = (currentPage - 1) * pageSize;
    const end = Math.min(start + pageSize, count);

    byId('order-rows').replaceChildren(...filteredOrders.slice(start, end).map(renderOrder));
    byId('order-count').textContent = count
        ? 'Showing ' + (start + 1) + '–' + end + ' of ' + asNumber.format(count) + (count === 1 ? ' order' : ' orders')
        : '0 orders';
    byId('page-number').textContent = currentPage + ' / ' + pageCount;
    byId('pagination').hidden = pageCount <= 1;
    previousPage.disabled = currentPage === 1;
    nextPage.disabled = currentPage === pageCount;
    exportButton.disabled = !count;
    ordersEmpty.hidden = count > 0;
    ordersTable.hidden = !count;
    if (!count) {
        const hasOrders = dashboard.orders.length > 0;
        byId('empty-heading').textContent = hasOrders ? 'No matching orders' : 'No orders in this period';
        byId('empty-description').textContent = hasOrders ? 'Try another search or status.' : 'Select a different reporting period.';
        clearFilters.hidden = !hasOrders;
    }
}

function renderReport() {
    dashboard = getDashboard(dataset, selectedRange);
    const start = new Date(dashboard.startDate);
    const end = new Date(dashboard.endDate);
    byId('report-dates').textContent = fullDate.formatRange
        ? fullDate.formatRange(start, end)
        : shortDate.format(start) + ' – ' + fullDate.format(end);
    rangeButtons.forEach((button) => {
        button.setAttribute('aria-pressed', String(Number(button.dataset.range) === selectedRange));
    });
    currentPage = 1;
    renderMetrics();
    renderChannels();
    renderRevenueChart(byId('revenue-chart'), dashboard.daily, { currency: dataset.currency, label: 'Daily net revenue' });
    renderOrders();
}

async function loadReport({ fromRetry = false } = {}) {
    loadError.hidden = true;
    loading.hidden = false;
    report.hidden = true;
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 10_000);

    try {
        const endpoint = import.meta.env.VITE_ORDERS_URL || import.meta.env.BASE_URL + 'data/orders.json';
        const response = await fetch(endpoint, { signal: controller.signal, cache: 'no-cache' });
        if (!response.ok) throw new Error('Order data request failed with HTTP ' + response.status);
        dataset = validateDataset(await response.json());
        report.hidden = false;
        renderReport();
        rangeButtons.forEach((button) => { button.disabled = false; });
        if (fromRetry) document.querySelector('[data-range][aria-pressed="true"]').focus();
        if (location.hash === '#orders' || location.hash === '#performance') {
            byId(location.hash.slice(1)).scrollIntoView();
        }
    } catch (error) {
        console.error('Unable to load the Northline report.', error);
        report.hidden = true;
        byId('report-dates').textContent = 'Dates unavailable';
        loadError.hidden = false;
        if (fromRetry) retry.focus();
    } finally {
        clearTimeout(timeout);
        loading.hidden = true;
    }
}

function downloadOrders() {
    const file = new Blob([ordersToCsv(filteredOrders)], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(file);
    const link = element('a');
    link.href = url;
    link.download = 'northline-orders-' + dashboard.startDate + '-to-' + dashboard.endDate + '.csv';
    document.body.append(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1_000);
}

function setupNavigation() {
    const sidebar = byId('sidebar');
    const navigation = byId('workspace-navigation');
    const open = byId('open-navigation');
    const close = navigation.querySelector('.sidebar-hide');
    const links = [...navigation.querySelectorAll('.sidebar-link')];
    const desktop = window.matchMedia('(min-width: 1200px)');
    const main = byId('main');
    let previousOpen = false;
    let sectionToFocus;

    function syncSidebar() {
        const isOpen = !desktop.matches && sidebar.classList.contains('active');
        const hadSidebarFocus = navigation.contains(document.activeElement);
        navigation.inert = !desktop.matches && !isOpen;
        main.inert = isOpen;
        open.setAttribute('aria-expanded', String(isOpen));
        if (isOpen && !previousOpen) {
            requestAnimationFrame(() => {
                if (open.getAttribute('aria-expanded') === 'true') close.focus({ preventScroll: true });
            });
        }
        if (!desktop.matches && !isOpen && previousOpen) {
            const destination = sectionToFocus || (hadSidebarFocus ? open : null);
            requestAnimationFrame(() => {
                if (open.getAttribute('aria-expanded') === 'false') destination?.focus({ preventScroll: true });
            });
        }
        sectionToFocus = null;
        previousOpen = isOpen;
    }

    function selectSection() {
        const current = links.find((link) => link.hash === location.hash) || links[0];
        links.forEach((link) => {
            link.parentElement.classList.toggle('active', link === current);
            if (link === current) link.setAttribute('aria-current', 'location');
            else link.removeAttribute('aria-current');
        });
        byId('active-section').textContent = current.textContent.trim();
    }

    new MutationObserver(syncSidebar).observe(sidebar, { attributes: true, attributeFilter: ['class'] });
    desktop.addEventListener('change', syncSidebar);
    document.addEventListener('keydown', (event) => {
        if (event.key === 'Escape' && open.getAttribute('aria-expanded') === 'true') {
            event.preventDefault();
            close.click();
        }
    });
    navigation.addEventListener('click', (event) => {
        const link = event.target.closest('a[href^="#"]');
        if (!link) return;
        const destination = byId(link.hash.slice(1));
        if (open.getAttribute('aria-expanded') === 'true') {
            sectionToFocus = destination.closest('[hidden]') ? open : destination;
            close.click();
        } else {
            requestAnimationFrame(() => destination.focus({ preventScroll: true }));
        }
    });
    window.addEventListener('hashchange', selectSection);
    syncSidebar();
    selectSection();
}

for (const status of STATUSES) statusFilter.append(new Option(status, status));
rangeButtons.forEach((button) => button.addEventListener('click', () => {
    selectedRange = Number(button.dataset.range);
    renderReport();
}));

function resetPage() {
    currentPage = 1;
    renderOrders();
}

function movePage(amount) {
    currentPage += amount;
    renderOrders();
    if (amount > 0 && nextPage.disabled) previousPage.focus();
    if (amount < 0 && previousPage.disabled) nextPage.focus();
}

search.addEventListener('input', resetPage);
statusFilter.addEventListener('change', resetPage);
clearFilters.addEventListener('click', () => {
    search.value = '';
    statusFilter.value = 'all';
    resetPage();
    search.focus();
});
previousPage.addEventListener('click', () => movePage(-1));
nextPage.addEventListener('click', () => movePage(1));
exportButton.addEventListener('click', downloadOrders);
retry.addEventListener('click', () => loadReport({ fromRetry: true }));
setupNavigation();
loadReport();
