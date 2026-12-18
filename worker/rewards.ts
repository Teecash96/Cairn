/**
 * AI reward suggestions for team tasks.
 *
 * The model sees only task text, milestone titles, and whether a task is
 * assigned or open. It returns a suggested USDC reward and mode per task.
 * The client lets the owner edit the amount before funding.
 */
import type { Config } from './config'

export interface RewardSuggestion {
  taskId: string
  taskText: string
  milestoneTitle: string
  suggestedUsdc: string
  mode: 'assigned' | 'open_bounty'
  reason: string
}

interface GeminiResponse {
  candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>
  error?: { message?: string }
}

const SUGGESTION_SCHEMA = {
  type: 'object',
  properties: {
    suggestions: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          taskId: { type: 'string' },
          suggestedUsdc: { type: 'string' },
          mode: { type: 'string', enum: ['assigned', 'open_bounty'] },
          reason: { type: 'string' },
        },
        required: ['taskId', 'suggestedUsdc', 'mode', 'reason'],
        additionalProperties: false,
      },
    },
  },
  required: ['suggestions'],
  additionalProperties: false,
} as const

function parseJson(value: string): unknown {
  return JSON.parse(value.trim().replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, ''))
}

function roundUsdc(value: number): string {
  const clamped = Math.min(100, Math.max(0.5, value))
  const rounded = Math.round(clamped * 2) / 2
  return Number.isInteger(rounded) ? String(rounded) : rounded.toFixed(1)
}

/** Keep only model suggestions that match a real unfunded task. */
export function clampRewardSuggestions(
  tasks: Array<{ id: string; text: string; milestoneTitle: string; hasAssignee: boolean }>,
  raw: unknown,
): RewardSuggestion[] {
  const byId = new Map(tasks.map((task) => [task.id, task]))
  const rows = typeof raw === 'object' && raw !== null
    ? (raw as { suggestions?: unknown }).suggestions
    : null
  if (!Array.isArray(rows)) throw new Error('The model returned invalid reward suggestions.')
  const seen = new Set<string>()
  const result: RewardSuggestion[] = []
  for (const row of rows) {
    if (typeof row !== 'object' || row === null) continue
    const item = row as Record<string, unknown>
    const task = typeof item.taskId === 'string' ? byId.get(item.taskId) : undefined
    if (!task || seen.has(task.id)) continue
    const amount = typeof item.suggestedUsdc === 'string' || typeof item.suggestedUsdc === 'number'
      ? Number(item.suggestedUsdc)
      : Number.NaN
    if (!Number.isFinite(amount) || amount <= 0) continue
    const mode = task.hasAssignee ? 'assigned' : 'open_bounty'
    const reason = typeof item.reason === 'string' ? item.reason.replace(/\s+/g, ' ').trim().slice(0, 180) : ''
    seen.add(task.id)
    result.push({
      taskId: task.id,
      taskText: task.text,
      milestoneTitle: task.milestoneTitle,
      suggestedUsdc: roundUsdc(amount),
      mode,
      reason: reason || 'Suggested reward for this task.',
    })
  }
  // Fill any omitted tasks with a simple deterministic suggestion so the
  // owner always sees a proposal for every open task.
  for (const task of tasks) {
    if (seen.has(task.id) || result.length >= 30) continue
    const words = task.text.trim().split(/\s+/).filter(Boolean).length
    const base = words > 12 ? 8 : words > 7 ? 5 : 3
    result.push({
      taskId: task.id,
      taskText: task.text,
      milestoneTitle: task.milestoneTitle,
      suggestedUsdc: roundUsdc(base),
      mode: task.hasAssignee ? 'assigned' : 'open_bounty',
      reason: 'Small task reward based on task scope.',
    })
  }
  return result
}

export async function suggestRewardsWithGemini(
  config: Config,
  key: string,
  tasks: Array<{ id: string; text: string; milestoneTitle: string; hasAssignee: boolean }>,
): Promise<RewardSuggestion[]> {
  const content = `You are Cairn, helping an indie builder split a small testnet USDC reward budget across tasks.
Return one suggestion per task in the input. Use USDC amounts between 0.5 and 100, rounded to 0.5. Keep the total modest. Use "open_bounty" only for an unassigned task that is suitable as an open bounty; assigned tasks must use "assigned". Give one short reason (under 20 words). Do not invent market rates. Return only valid JSON.
Input tasks:
${JSON.stringify(tasks.map((task) => ({ taskId: task.id, text: task.text, milestone: task.milestoneTitle, assigned: task.hasAssignee })))}
Return shape: {"suggestions":[{"taskId":"string","suggestedUsdc":"5","mode":"assigned|open_bounty","reason":"string"}]}`

  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(config.model)}:generateContent`
  const baseConfig: Record<string, unknown> = { temperature: 0.2, maxOutputTokens: 1600 }
  const structuredConfig: Record<string, unknown> = { ...baseConfig }
  if (/^gemini-3(?:\.|$)/i.test(config.model)) {
    structuredConfig.responseFormat = { text: { mimeType: 'application/json', schema: SUGGESTION_SCHEMA } }
  } else {
    structuredConfig.responseMimeType = 'application/json'
    structuredConfig.responseSchema = SUGGESTION_SCHEMA
  }
  const call = async (generationConfig: Record<string, unknown>): Promise<unknown> => {
    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(), 30_000)
    let response: Response
    try {
      response = await fetch(endpoint, {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'x-goog-api-key': key.trim() },
        body: JSON.stringify({
          contents: [{ role: 'user', parts: [{ text: content }] }],
          generationConfig,
        }),
        signal: controller.signal,
      })
    } finally {
      clearTimeout(timer)
    }
    const body = await response.json() as GeminiResponse
    if (!response.ok) {
      const error = new Error(`Gemini returned ${response.status}`)
      ;(error as Error & { status?: number }).status = response.status
      throw error
    }
    const output = body.candidates?.flatMap((candidate) => candidate.content?.parts ?? []).map((part) => part.text ?? '').find(Boolean)
    if (!output) throw new Error('The model returned no reward suggestions.')
    return parseJson(output)
  }
  let parsed: unknown
  try {
    parsed = await call(structuredConfig)
  } catch (error) {
    if ((error as Error & { status?: number }).status !== 400) throw error
    parsed = await call(baseConfig)
  }
  return clampRewardSuggestions(tasks, parsed)
}
