const svgNamespace = 'http://www.w3.org/2000/svg'
const chartObservers = new WeakMap()
let nextChartId = 0

const shortDate = new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' })
const longDate = new Intl.DateTimeFormat('en-US', { dateStyle: 'full', timeZone: 'UTC' })

function svg(tag, attributes = {}, content) {
  const element = document.createElementNS(svgNamespace, tag)
  for (const [name, value] of Object.entries(attributes)) {
    element.setAttribute(name, value)
  }
  if (content !== undefined) element.textContent = content
  return element
}

function readableScale(peak) {
  if (peak === 0) return { step: 25, top: 100 }
  const magnitude = 10 ** Math.floor(Math.log10(peak / 4))
  const step = [1, 2, 2.5, 5, 10].find((factor) => factor * magnitude >= peak / 4) * magnitude
  return { step, top: Math.ceil(peak / step) * step }
}

function axisIndices(length, width) {
  const count = Math.min(length, Math.max(2, Math.floor((width - 72) / 66)))
  if (count === 1) return [0]
  return Array.from({ length: count }, (_, i) => Math.round((i * (length - 1)) / (count - 1)))
}

function curveThrough(points) {
  const [start, ...remaining] = points
  let path = `M ${start.x} ${start.y}`
  let previous = start
  for (const point of remaining) {
    const midpoint = (previous.x + point.x) / 2
    path += ` C ${midpoint} ${previous.y}, ${midpoint} ${point.y}, ${point.x} ${point.y}`
    previous = point
  }
  return path
}

export function renderRevenueChart(host, series, { currency = 'USD', label = 'Daily revenue' } = {}) {
  chartObservers.get(host)?.disconnect()
  chartObservers.delete(host)

  const root = document.createElement('div')
  root.className = 'nl-chart-control'
  const canvas = svg('svg', { class: 'nl-chart-svg', 'aria-hidden': 'true', focusable: 'false' })
  root.append(canvas)
  host.replaceChildren(root)

  const compactMoney = new Intl.NumberFormat('en-US', {
    style: 'currency', currency, notation: 'compact', maximumFractionDigits: 2,
  })
  const fullMoney = new Intl.NumberFormat('en-US', { style: 'currency', currency })
  const points = series.map(({ date, revenue }) => ({ date: new Date(`${date}T00:00:00Z`), revenue }))
  const scale = readableScale(Math.max(0, ...points.map(({ revenue }) => revenue)))
  const chartId = `nl-revenue-${++nextChartId}`
  const gradientId = `${chartId}-fill`
  let selected = Math.max(0, points.length - 1)
  let active = false
  let layout
  let marker
  let lastWidth

  if (points.length) {
    root.tabIndex = 0
    root.setAttribute('role', 'slider')
    root.setAttribute('aria-label', label)
    root.setAttribute('aria-valuemin', '1')
    root.setAttribute('aria-valuemax', String(points.length))
    root.setAttribute('aria-describedby', `${chartId}-help`)
    const help = document.createElement('span')
    help.id = `${chartId}-help`
    help.className = 'visually-hidden'
    help.textContent = 'Use the arrow keys to explore daily revenue. Home and End jump to the first and last day.'
    root.append(help)
  } else {
    root.setAttribute('role', 'img')
    root.setAttribute('aria-label', `${label}. No revenue data for this period.`)
  }

  function updateSelection(index, show) {
    if (!marker) return
    selected = Math.max(0, Math.min(points.length - 1, index))
    active = show
    const point = layout.points[selected]
    const date = shortDate.format(point.date)
    const amount = fullMoney.format(point.revenue)
    root.setAttribute('aria-valuenow', String(selected + 1))
    root.setAttribute('aria-valuetext', `${longDate.format(point.date)}, ${amount}`)
    marker.group.setAttribute('visibility', show ? 'visible' : 'hidden')
    if (!show) return

    marker.line.setAttribute('x1', point.x)
    marker.line.setAttribute('x2', point.x)
    marker.dot.setAttribute('cx', point.x)
    marker.dot.setAttribute('cy', point.y)
    const tooltipX = point.x + 14 + 124 < layout.width ? point.x + 14 : point.x - 138
    const tooltipY = Math.max(2, Math.min(point.y - 48, layout.bottom - 51))
    marker.tooltip.setAttribute('transform', `translate(${Math.max(2, tooltipX)}, ${tooltipY})`)
    marker.date.textContent = date
    marker.amount.textContent = amount
  }

  function draw(measuredWidth) {
    const width = Math.max(220, Math.round(measuredWidth || host.clientWidth || 420))
    if (width === lastWidth) return
    lastWidth = width
    const height = width < 440 ? 210 : 230
    canvas.setAttribute('viewBox', `0 0 ${width} ${height}`)
    canvas.setAttribute('width', width)
    canvas.setAttribute('height', height)

    if (!points.length) {
      canvas.replaceChildren(svg('text', {
        x: width / 2, y: height / 2, class: 'nl-chart-label nl-chart-empty', 'text-anchor': 'middle',
      }, 'No revenue data for this period'))
      return
    }

    const left = width < 440 ? 43 : 54
    const right = width - 28
    const top = 15
    const bottom = height - 32
    const plotWidth = right - left
    const y = (value) => bottom - (value / scale.top) * (bottom - top)
    layout = {
      width, left, right, bottom,
      points: points.map((point, index) => ({
        ...point,
        x: points.length === 1 ? left + plotWidth / 2 : left + (index / (points.length - 1)) * plotWidth,
        y: y(point.revenue),
      })),
    }

    const gradient = svg('linearGradient', { id: gradientId, x1: '0%', x2: '0%', y1: '0%', y2: '100%' })
    gradient.append(
      svg('stop', { offset: '0%', 'stop-color': '#6658f4', 'stop-opacity': '.23', class: 'nl-chart-area-start' }),
      svg('stop', { offset: '100%', 'stop-color': '#6658f4', 'stop-opacity': '.02', class: 'nl-chart-area-end' }),
    )
    const defs = svg('defs')
    defs.append(gradient)

    const axes = svg('g')
    for (let i = 0; i <= Math.round(scale.top / scale.step); i += 1) {
      const value = scale.step * i
      const position = y(value)
      axes.append(
        svg('line', {
          x1: left, x2: right, y1: position, y2: position,
          class: i === 0 ? 'nl-chart-baseline' : 'nl-chart-grid',
          stroke: i === 0 ? '#dce1eb' : '#edf0f5',
        }),
        svg('text', {
          x: left - 8, y: position + 4, class: 'nl-chart-label',
          fill: '#687690', 'font-size': 11, 'text-anchor': 'end',
        }, compactMoney.format(value)),
      )
    }
    for (const index of axisIndices(points.length, width)) {
      const point = layout.points[index]
      axes.append(svg('text', {
        x: point.x, y: height - 8, class: 'nl-chart-label',
        fill: '#687690', 'font-size': 11, 'text-anchor': 'middle',
      }, shortDate.format(point.date)))
    }

    const [first] = layout.points
    const last = layout.points.at(-1)
    const seriesPath = curveThrough(layout.points)
    const area = svg('path', {
      d: `${seriesPath} L ${last.x} ${bottom} L ${first.x} ${bottom} Z`,
      fill: `url(#${gradientId})`,
      class: 'nl-chart-area',
    })
    const stroke = svg('path', {
      d: seriesPath, fill: 'none', stroke: '#5c4ff4', 'stroke-width': 3,
      'stroke-linecap': 'round', 'stroke-linejoin': 'round', class: 'nl-chart-stroke',
    })
    const finalDot = svg('circle', { cx: last.x, cy: last.y, r: 3.5, class: 'nl-chart-marker', fill: 'white', stroke: '#5c4ff4', 'stroke-width': 2 })

    const markerGroup = svg('g', { 'pointer-events': 'none' })
    const markerLine = svg('line', {
      y1: top, y2: bottom, stroke: '#8d82ec', 'stroke-dasharray': '4 4', class: 'nl-chart-marker-line',
    })
    const markerDot = svg('circle', { r: 5, fill: 'white', stroke: '#5c4ff4', 'stroke-width': 3, class: 'nl-chart-marker' })
    const tooltip = svg('g')
    const tooltipDate = svg('text', { x: 12, y: 17, fill: '#cbd5f3', 'font-size': 11, class: 'nl-chart-tooltip-date' })
    const tooltipAmount = svg('text', { x: 12, y: 35, fill: 'white', 'font-size': 14, 'font-weight': 700, class: 'nl-chart-tooltip-value' })
    tooltip.append(
      svg('rect', { width: 124, height: 45, rx: 8, fill: '#182448', class: 'nl-chart-tooltip' }),
      tooltipDate, tooltipAmount,
    )
    markerGroup.append(markerLine, markerDot, tooltip)
    marker = { group: markerGroup, line: markerLine, dot: markerDot, tooltip, date: tooltipDate, amount: tooltipAmount }

    canvas.replaceChildren(defs, area, axes, stroke, finalDot, markerGroup)
    updateSelection(selected, active)
  }

  if (points.length) {
    function selectAtPointer(event) {
      const bounds = canvas.getBoundingClientRect()
      if (bounds.width === 0) return
      const chartX = (event.clientX - bounds.left) * (layout.width / bounds.width)
      const fraction = (chartX - layout.left) / (layout.right - layout.left)
      updateSelection(Math.round(fraction * (points.length - 1)), true)
    }

    root.addEventListener('pointermove', (event) => {
      if (event.pointerType !== 'touch') selectAtPointer(event)
    })
    root.addEventListener('click', selectAtPointer)
    root.addEventListener('pointerleave', () => updateSelection(selected, document.activeElement === root))
    root.addEventListener('focus', () => updateSelection(selected, true))
    root.addEventListener('blur', () => updateSelection(selected, false))
    root.addEventListener('keydown', (event) => {
      const nextIndex = {
        ArrowLeft: selected - 1,
        ArrowDown: selected - 1,
        ArrowRight: selected + 1,
        ArrowUp: selected + 1,
        Home: 0,
        End: points.length - 1,
      }[event.key]
      if (event.key === 'Escape') {
        updateSelection(selected, false)
      } else if (nextIndex !== undefined) {
        event.preventDefault()
        updateSelection(nextIndex, true)
      }
    })
  }

  draw(host.clientWidth)
  if (typeof ResizeObserver !== 'undefined') {
    const observer = new ResizeObserver(([entry]) => draw(entry.contentRect.width))
    observer.observe(root)
    chartObservers.set(host, observer)
  }
}
