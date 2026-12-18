/**
 * Server-side metadata for public pages.
 *
 * Search engines and link previews do not run the app script. The Worker
 * fetches the app shell and fills the title, description, canonical link, and
 * social tags from the same public data that the page loads.
 */
import type { Env } from './types'
import { readDeliveryHistory, readEscrowEntries } from './public-index'
import { getReceiptTeam } from './team'

export interface PageMeta {
  title: string
  description: string
  /** Path for the canonical link, starting with a slash. */
  path: string
}

function clip(value: string, max: number): string {
  const text = value.trim().replace(/\s+/g, ' ')
  return text.length > max ? `${text.slice(0, max - 1).trimEnd()}…` : text
}

function shortAddress(address: string): string {
  return `${address.slice(0, 6)}…${address.slice(-4)}`
}

function countLabel(count: number, one: string, many: string): string {
  return `${count} ${count === 1 ? one : many}`
}

function escapeAttr(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
}

function insertBeforeHeadEnd(html: string, tag: string): string {
  return /<\/head>/i.test(html) ? html.replace(/<\/head>/i, () => `${tag}\n  </head>`) : html
}

function setMeta(html: string, attr: 'name' | 'property', key: string, content: string): string {
  const escapedKey = key.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  const pattern = new RegExp(`<meta\\b[^>]*\\b${attr}="${escapedKey}"[^>]*>`, 'i')
  const tag = `<meta ${attr}="${key}" content="${escapeAttr(content)}" />`
  return pattern.test(html) ? html.replace(pattern, () => tag) : insertBeforeHeadEnd(html, tag)
}

/** Replace the title, description, canonical link, and social tags in one HTML shell. */
export function applyPageMeta(html: string, meta: PageMeta, origin: string): string {
  const title = escapeAttr(meta.title)
  const canonicalUrl = `${origin}${meta.path}`
  let next = /<title>[\s\S]*?<\/title>/i.test(html)
    ? html.replace(/<title>[\s\S]*?<\/title>/i, () => `<title>${title}</title>`)
    : insertBeforeHeadEnd(html, `<title>${title}</title>`)
  next = setMeta(next, 'name', 'description', meta.description)
  next = setMeta(next, 'property', 'og:title', meta.title)
  next = setMeta(next, 'property', 'og:description', meta.description)
  next = setMeta(next, 'property', 'og:url', canonicalUrl)
  next = setMeta(next, 'name', 'twitter:title', meta.title)
  next = setMeta(next, 'name', 'twitter:description', meta.description)
  const canonicalPattern = /<link\b[^>]*\brel="canonical"[^>]*>/i
  const canonicalTag = `<link rel="canonical" href="${escapeAttr(canonicalUrl)}" />`
  next = canonicalPattern.test(next) ? next.replace(canonicalPattern, () => canonicalTag) : insertBeforeHeadEnd(next, canonicalTag)
  return next
}

/** Compute metadata for a public page. Data failures fall back to generic text. */
export async function publicPageMeta(env: Env, url: URL, appUrl: string): Promise<PageMeta> {
  const path = url.pathname

  if (path === '/usage') {
    return {
      title: 'Cairn public usage evidence',
      description: 'Privacy-safe evidence of verified wallets, meaningful Cairn actions, team work, and rewards for approved work.',
      path,
    }
  }

  if (path === '/escrow') {
    let description = 'Public status of every escrow task recorded by Cairn on Stellar testnet, with transaction and proof receipt links.'
    try {
      const tasks = await readEscrowEntries(env)
      if (tasks.length > 0) {
        description = `Public status of ${countLabel(tasks.length, 'escrow task', 'escrow tasks')} recorded by Cairn on Stellar testnet, with transaction and proof receipt links.`
      }
    } catch {
      /* Use the generic description. */
    }
    return { title: 'Cairn escrow status', description, path }
  }

  const builder = /^\/builder\/([GC][A-Z2-7]{55})$/i.exec(path)
  if (builder?.[1]) {
    const address = builder[1].toUpperCase()
    const canonicalPath = `/builder/${address}`
    try {
      const history = await readDeliveryHistory(env, 'worker', address)
      if (history.count > 0) {
        return {
          title: `${shortAddress(address)} — ${countLabel(history.count, 'verified delivery', 'verified deliveries')} · Cairn`,
          description: `${countLabel(history.count, 'released delivery', 'released deliveries')} totaling ${history.totalUsdc} USDC for ${shortAddress(address)}, built from public Stellar escrow proof receipts.`,
          path: canonicalPath,
        }
      }
    } catch {
      /* Use the generic description. */
    }
    return {
      title: 'Builder delivery history · Cairn',
      description: 'No released deliveries recorded for this builder yet. Public delivery history built from released Cairn escrow proof receipts.',
      path: canonicalPath,
    }
  }

  const teamHistory = /^\/team-history\/([a-z2-9]{16,32})$/i.exec(path)
  if (teamHistory?.[1]) {
    const teamId = teamHistory[1].toLowerCase()
    const canonicalPath = `/team-history/${teamId}`
    try {
      const history = await readDeliveryHistory(env, 'team', teamId)
      const teamName = history.deliveries[0]?.teamName
      if (history.count > 0 && teamName) {
        return {
          title: `${clip(teamName, 60)} — team delivery history · Cairn`,
          description: `${countLabel(history.count, 'released delivery', 'released deliveries')} totaling ${history.totalUsdc} USDC from ${clip(teamName, 80)}, built from public Stellar escrow proof receipts.`,
          path: canonicalPath,
        }
      }
    } catch {
      /* Use the generic description. */
    }
    return {
      title: 'Cairn team delivery history',
      description: 'Public delivery history built from released Cairn escrow proof receipts.',
      path: canonicalPath,
    }
  }

  const proof = /^\/proof\/([a-z2-9]{16,32})\/([A-Za-z0-9][A-Za-z0-9_-]{0,95})$/i.exec(path)
  if (proof?.[1] && proof[2]) {
    const teamId = proof[1]
    const taskId = proof[2]
    try {
      const team = await getReceiptTeam(env, teamId, taskId, appUrl)
      const milestone = team.build.milestones.find((item) => item.tasks.some((candidate) => candidate.id === taskId))
      const task = milestone?.tasks.find((candidate) => candidate.id === taskId)
      const reward = task?.reward
      if (task && reward?.workerAddress && reward.amountUsdc) {
        return {
          title: `${clip(task.text, 64)} — proof receipt · Cairn`,
          description: `${clip(team.name, 60)} released ${reward.amountUsdc} USDC for "${clip(task.text, 100)}" with a proof recorded on Stellar testnet.`,
          path,
        }
      }
    } catch {
      /* Use the generic description. */
    }
    return {
      title: 'Cairn proof receipt',
      description: 'A Cairn proof receipt: a released task reward with its proof hash and Stellar escrow transaction links.',
      path,
    }
  }

  return {
    title: 'Cairn. Turn your app idea into work your team can finish.',
    description: 'For indie builders and small product teams: turn an app idea into an editable execution plan, daily priorities, proven work, USDC escrow rewards on Stellar, and a release.',
    path: '/',
  }
}
