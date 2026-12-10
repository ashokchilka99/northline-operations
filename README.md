# Northline Operations

Northline is a commerce operations dashboard built in the [Mazer Bootstrap 5 template](https://github.com/zuramai/mazer) for a front-end customization assessment. It brings sales and fulfillment metrics together with an order queue driven by a single JSON feed.

[Open the live dashboard](https://ashokchilka99.github.io/northline-operations/)

![Northline desktop dashboard with KPI cards, revenue trend, channel breakdown, and orders](docs/northline-desktop.png)

## Run locally

Use Node.js 20 or newer and Yarn Classic 1.22.

```sh
git clone https://github.com/ashokchilka99/northline-operations.git
cd northline-operations
yarn install --frozen-lockfile --ignore-scripts
yarn dev
```

Open the URL printed by Vite, normally `http://localhost:5173`.

```sh
yarn test       # Run the data and CSV tests
yarn build      # Build the static site into dist/
yarn preview    # Serve the built site locally
```

## What changed

- The dashboard extends Mazer's existing Nunjucks master layout. It reuses the Bootstrap styles, modal, icons, Mazer sidebar behavior, and persisted theme switch. The Northline styles are scoped so the other template pages still use their original styles.
- The 7-, 14-, and 30-day controls update four KPIs, the revenue chart, channel shares, and available orders together. To inspect daily values, hover or tap the chart, or focus it and use the arrow keys, Home, and End.
- Search matches order ID, customer, or channel. Search and status filters apply together. Select an order ID to inspect its details. CSV export includes every matching row in the selected reporting period.
- The dashboard handles loading, request errors, empty reports, and filters with no matches. It retries failed loads and uses the sample data's reporting date, so a reviewer can reproduce the same results later.

## Data source and metric rules

Vite serves [`src/static/data/orders.json`](src/static/data/orders.json) as `data/orders.json`. The fixture contains 315 fictional orders from October 1 through November 30, 2026. Set `VITE_ORDERS_URL` in `.env.local` to point to an HTTP JSON endpoint with the same shape. Restart Vite or rebuild after changing the setting. An endpoint on a different origin must allow requests from the dashboard's origin.

```json
{
  "asOf": "2026-11-30",
  "currency": "USD",
  "orders": [
    {
      "id": "NL-1715",
      "date": "2026-11-30",
      "customer": "Tess Ford",
      "channel": "Online store",
      "status": "Delivered",
      "amount": 175.41
    }
  ]
}
```

Reporting windows are inclusive UTC days ending at `asOf`. Each comparison uses the immediately preceding window of the same length. Net revenue and channel shares exclude returned orders. Average order value divides net revenue by the number of non-returned orders. Total orders include every status. Delivery rate is delivered orders divided by total orders, and its change is shown in percentage points. Relative comparisons require a nonzero prior value.

| File | Responsibility |
| --- | --- |
| [`src/index.html`](src/index.html) | Dashboard markup and Mazer layout slots |
| [`src/assets/scss/northline.scss`](src/assets/scss/northline.scss) | Dashboard-specific theme and responsive layout |
| [`src/assets/js/northline/data.mjs`](src/assets/js/northline/data.mjs) | Feed validation, aggregation, filtering, and CSV generation |
| [`src/assets/js/northline/dashboard.js`](src/assets/js/northline/dashboard.js) | Fetching, rendering, and control state |
| [`src/assets/js/northline/chart.js`](src/assets/js/northline/chart.js) | Responsive SVG chart and pointer/keyboard interactions |

A quick review starts with the 30-day report. It shows **$38,242.52** net revenue and **170 orders**. Switch to 7 days and check for **$10,295.96** and **46 orders**, then filter the queue to **Returned** and export the matching rows.

Mazer is MIT-licensed. Its attribution and license are included in [`LICENSE`](LICENSE).
