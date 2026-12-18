/**
 * Public, read-only indexes for the escrow explorer and delivery history.
 *
 * Only fields already shown on the public proof receipt are stored here:
 * team and task text, reward amount, Stellar addresses, hashes, and links.
 * Private team members, Nimiq identity, notes, and priorities never enter this
 * index.
 */
import type { Env, PublicBuildPlan, TaskReward } from './types'

const INDEX_TTL = 60 * 60 * 24 * 365
const MAX_ESCROWS = 200
const MAX_DELIVERIES = 100

export interface EscrowIndexEntry {
  contractId: string
  escrowTaskId: string
  teamId: string
  teamName: string
  taskId: string
  taskText: string
  milestoneTitle: string
  amountUsdc: string
  tokenAddress: string
  status: 'funded' | 'proof_submitted' | 'released' | 'refunded'
  openBounty: boolean
  workerAddress?: string
  ownerAddress?: string
  proofHash?: string
  transactionHash: string
  proofTransactionHash?: string
  releaseTransactionHash?: string
  refundTransactionHash?: string
  claimDeadline?: number
  updatedAt: number
}

export interface DeliveryEntry {
  teamId: string
  teamName: string
  taskId: string
  taskText: string
  milestoneTitle: string
  workerAddress: string
  amountUsdc: string
  tokenAddress: string
  proofHash: string
  proofTransactionHash: string
  releaseTransactionHash: string
  escrowTaskId: string
  contractId: string
  releasedAt: number
}

export interface PublicHistory {
  kind: 'worker' | 'team'
  id: string
  deliveries: DeliveryEntry[]
  count: number
  totalUsdc: string
}

function escrowIndexKey(): string {
  return 'escrow:index:v1'
}

function historyKey(scope: 'worker' | 'team', id: string): string {
  return `history:${scope}:${id}`
}

function normalizeKey(value: string): string {
  return value.trim().toUpperCase()
}

function sumUsdc(values: string[]): string {
  let total = 0n
  for (const value of values) {
    const match = /^(\d{1,9})(?:\.(\d{1,7}))?$/.exec(value)
    if (!match) continue
    const whole = BigInt(match[1] ?? '0')
    const fraction = BigInt(((match[2] ?? '') + '0000000').slice(0, 7))
    total += whole * 10_000_000n + fraction
  }
  const whole = total / 10_000_000n
  const fraction = (total % 10_000_000n).toString().padStart(7, '0').replace(/0+$/, '')
  return fraction ? `${whole}.${fraction}` : whole.toString()
}

export async function readEscrowEntries(env: Env): Promise<EscrowIndexEntry[]> {
  const value = await env.CAIRN.get<EscrowIndexEntry[]>(escrowIndexKey(), 'json')
  return Array.isArray(value) ? value.filter((item) => item && typeof item.contractId === 'string' && typeof item.escrowTaskId === 'string') : []
}

export async function upsertEscrowEntry(env: Env, entry: EscrowIndexEntry): Promise<void> {
  const current = await readEscrowEntries(env)
  const key = `${entry.contractId}:${entry.escrowTaskId}`
  const next = [entry, ...current.filter((item) => `${item.contractId}:${item.escrowTaskId}` !== key)]
    .sort((a, b) => b.updatedAt - a.updatedAt)
    .slice(0, MAX_ESCROWS)
  await env.CAIRN.put(escrowIndexKey(), JSON.stringify(next), { expirationTtl: INDEX_TTL })
}

export async function readDeliveryHistory(
  env: Env,
  scope: 'worker' | 'team',
  idValue: string,
): Promise<PublicHistory> {
  const id = scope === 'worker' ? normalizeKey(idValue) : idValue.trim().toLowerCase()
  const raw = await env.CAIRN.get<DeliveryEntry[]>(historyKey(scope, id), 'json')
  const deliveries = Array.isArray(raw)
    ? raw.filter((item): item is DeliveryEntry => Boolean(item && typeof item.releaseTransactionHash === 'string'))
    : []
  return {
    kind: scope,
    id,
    deliveries,
    count: deliveries.length,
    totalUsdc: sumUsdc(deliveries.map((item) => item.amountUsdc)),
  }
}

async function addDelivery(env: Env, scope: 'worker' | 'team', id: string, entry: DeliveryEntry): Promise<void> {
  const key = historyKey(scope, id)
  const raw = await env.CAIRN.get<DeliveryEntry[]>(key, 'json')
  const current = Array.isArray(raw) ? raw : []
  const next = [entry, ...current.filter((item) => `${item.teamId}:${item.taskId}` !== `${entry.teamId}:${entry.taskId}`)]
    .sort((a, b) => b.releasedAt - a.releasedAt)
    .slice(0, MAX_DELIVERIES)
  await env.CAIRN.put(key, JSON.stringify(next), { expirationTtl: INDEX_TTL })
}

function rewardStatus(value: TaskReward): EscrowIndexEntry['status'] {
  return value.status === 'proof_submitted' || value.status === 'released' || value.status === 'refunded' ? value.status : 'funded'
}

/**
 * Refresh the public escrow index and delivery history from one team task.
 * Safe to call after funding, proof, release, refund, or when a proof receipt
 * is opened.
 */
export async function syncPublicIndex(
  env: Env,
  team: { teamId: string; name: string; build: PublicBuildPlan },
  taskId: string,
): Promise<void> {
  let milestoneTitle = ''
  let task: PublicBuildPlan['milestones'][number]['tasks'][number] | undefined
  for (const milestone of team.build.milestones) {
    const found = milestone.tasks.find((candidate) => candidate.id === taskId)
    if (found) {
      milestoneTitle = milestone.title
      task = found
      break
    }
  }
  const reward = task?.reward
  if (!task || !reward?.escrowTaskId || !reward.contractId || !reward.amountUsdc || !reward.status) return
  const updatedAt = reward.updatedAt ?? reward.createdAt ?? Date.now()
  const entry: EscrowIndexEntry = {
    contractId: reward.contractId,
    escrowTaskId: reward.escrowTaskId,
    teamId: team.teamId,
    teamName: team.name,
    taskId: task.id,
    taskText: task.text,
    milestoneTitle,
    amountUsdc: reward.amountUsdc,
    tokenAddress: reward.tokenAddress ?? '',
    status: rewardStatus(reward),
    openBounty: Boolean(reward.openBounty),
    transactionHash: reward.transactionHash,
    updatedAt,
  }
  if (reward.workerAddress) entry.workerAddress = reward.workerAddress
  if (reward.ownerAddress) entry.ownerAddress = reward.ownerAddress
  if (reward.proofHash) entry.proofHash = reward.proofHash
  if (reward.proofTransactionHash) entry.proofTransactionHash = reward.proofTransactionHash
  if (reward.releaseTransactionHash) entry.releaseTransactionHash = reward.releaseTransactionHash
  if (reward.refundTransactionHash) entry.refundTransactionHash = reward.refundTransactionHash
  if (reward.claimDeadline) entry.claimDeadline = reward.claimDeadline
  await upsertEscrowEntry(env, entry)
  if (entry.status === 'released' && entry.workerAddress && entry.releaseTransactionHash && entry.proofHash && entry.proofTransactionHash) {
    const delivery: DeliveryEntry = {
      teamId: team.teamId,
      teamName: team.name,
      taskId: task.id,
      taskText: task.text,
      milestoneTitle,
      workerAddress: entry.workerAddress,
      amountUsdc: entry.amountUsdc,
      tokenAddress: entry.tokenAddress,
      proofHash: entry.proofHash,
      proofTransactionHash: entry.proofTransactionHash,
      releaseTransactionHash: entry.releaseTransactionHash,
      escrowTaskId: entry.escrowTaskId,
      contractId: entry.contractId,
      releasedAt: updatedAt,
    }
    await addDelivery(env, 'worker', normalizeKey(entry.workerAddress), delivery)
    await addDelivery(env, 'team', team.teamId.toLowerCase(), delivery)
  }
}
