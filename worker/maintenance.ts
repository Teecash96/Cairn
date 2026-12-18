/**
 * Scheduled escrow maintenance.
 *
 * Every run looks at the public escrow index and:
 * 1. claims rewards whose claim deadline passed for the recorded worker, then
 *    records the release on the team and public receipt index;
 * 2. touches each open task on Stellar once every 14 days, so its contract
 *    storage TTL stays alive (the contract extends it on get_task).
 */
import type { Env, PublicBuildPlan } from './types'
import type { EscrowIndexEntry } from './public-index'
import { readEscrowEntries, syncPublicIndex } from './public-index'
import { claimEscrowTask, refreshEscrowTask } from './escrow'
import { recordDeadlineClaim } from './team'

/** Refresh open task TTLs once every 14 days, well inside the ~30-day TTL. */
export const TTL_REFRESH_INTERVAL_MS = 14 * 24 * 60 * 60 * 1000

export interface MaintenanceResult {
  claimed: string[]
  refreshed: string[]
  failed: string[]
}

export interface MaintenanceHooks {
  now?: () => number
  claim?: (entry: EscrowIndexEntry) => Promise<{ transactionHash: string }>
  refresh?: (entry: EscrowIndexEntry) => Promise<{ transactionHash: string }>
  record?: (entry: EscrowIndexEntry, transactionHash: string) => Promise<{ teamId: string; name: string; build: PublicBuildPlan }>
}

export function escrowEntryId(entry: EscrowIndexEntry): string {
  return `${entry.contractId}:${entry.escrowTaskId}`
}

export function isClaimDue(entry: EscrowIndexEntry, nowMs: number): boolean {
  return entry.status === 'proof_submitted'
    && Boolean(entry.workerAddress)
    && typeof entry.claimDeadline === 'number'
    && entry.claimDeadline > 0
    && Math.floor(nowMs / 1000) >= entry.claimDeadline
}

export function touchKey(entry: EscrowIndexEntry): string {
  return `escrow:touch:${entry.contractId}:${entry.escrowTaskId}`
}

export async function runEscrowMaintenance(env: Env, hooks: MaintenanceHooks = {}): Promise<MaintenanceResult> {
  const nowMs = hooks.now ? hooks.now() : Date.now()
  const appUrl = (env.APP_URL ?? '').trim() || 'https://cairn.cairn-planner.workers.dev'
  const claim = hooks.claim ?? ((entry: EscrowIndexEntry) => claimEscrowTask(env, entry.escrowTaskId, entry.contractId))
  const refresh = hooks.refresh ?? ((entry: EscrowIndexEntry) => refreshEscrowTask(env, entry.escrowTaskId, entry.contractId))
  const record = hooks.record
    ?? ((entry: EscrowIndexEntry, transactionHash: string) => recordDeadlineClaim(env, entry.teamId, entry.taskId, transactionHash, appUrl))
  const entries = await readEscrowEntries(env)
  const result: MaintenanceResult = { claimed: [], refreshed: [], failed: [] }

  for (const entry of entries) {
    const id = escrowEntryId(entry)
    if (entry.status === 'proof_submitted' && isClaimDue(entry, nowMs)) {
      try {
        const claimed = await claim(entry)
        const team = await record(entry, claimed.transactionHash)
        await syncPublicIndex(env, team, entry.taskId)
        result.claimed.push(id)
        continue
      } catch (error) {
        result.failed.push(id)
        console.error(JSON.stringify({
          event: 'cairn_maintenance_claim_failed',
          entry: id,
          reason: error instanceof Error ? error.name : 'unknown',
        }))
      }
    }

    if (entry.status !== 'funded' && entry.status !== 'proof_submitted') continue
    try {
      if (await env.CAIRN.get(touchKey(entry))) continue
      await refresh(entry)
      await env.CAIRN.put(touchKey(entry), String(nowMs), { expirationTtl: Math.floor(TTL_REFRESH_INTERVAL_MS / 1000) })
      result.refreshed.push(id)
    } catch (error) {
      result.failed.push(id)
      console.error(JSON.stringify({
        event: 'cairn_maintenance_refresh_failed',
        entry: id,
        reason: error instanceof Error ? error.name : 'unknown',
      }))
    }
  }

  return result
}
