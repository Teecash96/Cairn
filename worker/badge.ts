/**
 * Small SVG badge for a builder's public delivery history.
 *
 * The badge shows only the released delivery count and total USDC from the
 * public history index, the same data already shown on /builder/<address>.
 */
import type { PublicHistory } from './public-index'

function escapeXml(value: string): string {
  return value.replace(/[<>&"']/g, (character) => {
    switch (character) {
      case '<': return '&lt;'
      case '>': return '&gt;'
      case '&': return '&amp;'
      case '"': return '&quot;'
      default: return '&apos;'
    }
  })
}

function textWidth(value: string): number {
  return Math.round(value.length * 6.2)
}

function badgeMessage(history: Pick<PublicHistory, 'count' | 'totalUsdc'>): string {
  if (history.count <= 0) return 'no deliveries yet'
  return `${history.count} ${history.count === 1 ? 'delivery' : 'deliveries'} · ${history.totalUsdc} USDC`
}

export function renderBuilderBadge(history: Pick<PublicHistory, 'count' | 'totalUsdc'>): string {
  const label = 'Cairn verified'
  const message = badgeMessage(history)
  const leftWidth = textWidth(label) + 14
  const rightWidth = textWidth(message) + 14
  const width = leftWidth + rightWidth
  const title = escapeXml(`Cairn verified deliveries: ${message}`)
  const fill = history.count > 0 ? '#1a7f37' : '#6e7781'
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="20" viewBox="0 0 ${width} 20" role="img">`
    + `<title>${title}</title>`
    + `<defs><clipPath id="cairn-badge-clip"><rect width="${width}" height="20" rx="3"/></clipPath></defs>`
    + `<g clip-path="url(#cairn-badge-clip)"><rect width="${leftWidth}" height="20" fill="#24292f"/><rect x="${leftWidth}" width="${rightWidth}" height="20" fill="${fill}"/></g>`
    + `<g fill="#ffffff" font-family="Verdana,Geneva,DejaVu Sans,sans-serif" font-size="11" text-anchor="middle">`
    + `<text x="${(leftWidth / 2).toFixed(1)}" y="14">${escapeXml(label)}</text>`
    + `<text x="${(leftWidth + rightWidth / 2).toFixed(1)}" y="14">${escapeXml(message)}</text>`
    + '</g></svg>'
}
