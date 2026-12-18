import assert from 'node:assert/strict'
import test from 'node:test'
import { Keypair } from '@stellar/stellar-sdk'
import worker from '../../worker/index.ts'
import { addressFromPublicKey } from '../../worker/http.ts'
import { refreshEscrowTask } from '../../worker/escrow.ts'
import { escrowEntryId, isClaimDue, runEscrowMaintenance, touchKey } from '../../worker/maintenance.ts'
import { readDeliveryHistory, type EscrowIndexEntry } from '../../worker/public-index.ts'
import { addMember, createTeam, recordDeadlineClaim, recordReward, TeamError, updateTeamTask } from '../../worker/team.ts'
import type { Env, PublicBuildPlan } from '../../worker/types.ts'

class MemoryKV {
  readonly values = new Map<string, string>()

  async get<T = unknown>(key: string, type?: 'json'): Promise<T | string | null> {
    const value = this.values.get(key)
    if (value === undefined) return null
    return type === 'json' ? JSON.parse(value) as T : value
  }

  async put(key: string, value: string): Promise<void> { this.values.set(key, value) }
  async delete(key: string): Promise<void> { this.values.delete(key) }
}

const CONTRACT = 'CBIELTK6YBZJU5UP2WWQEUCYKLPU6AUNZ2BQ4WWFEIE3USCIHMXQDAMA'
const APP_URL = 'https://cairn.example'

function address(seed: number): string {
  return addressFromPublicKey(seed.toString(16).padStart(2, '0').repeat(32)) ?? ''
}

function teamBuild(taskText = 'Ship the release') {
  return {
    mvpScope: ['Scope'],
    risks: ['Risk'],
    acceptanceTests: ['Test'],
    nextAction: 'Next',
    milestones: [{
      title: 'First release',
      outcome: 'A useful release is ready',
      startDate: '2026-09-01',
      dueDate: '2026-09-12',
      blocked: false,
      tasks: [{
        id: 'task-one',
        text: taskText,
        status: 'in_progress',
        priority: 'high',
        labels: ['release'],
        notes: '',
        dueDate: '2026-09-10',
        dependsOn: [],
      }],
    }],
  }
}

function escrowEntry(overrides: Partial<EscrowIndexEntry>): EscrowIndexEntry {
  return {
    contractId: CONTRACT,
    escrowTaskId: '1',
    teamId: 'teamabcdefghijklmn',
    teamName: 'Ship team',
    taskId: 'task-one',
    taskText: 'Ship the release',
    milestoneTitle: 'First release',
    amountUsdc: '5',
    tokenAddress: '',
    status: 'funded',
    openBounty: false,
    transactionHash: 'ab'.repeat(32),
    updatedAt: 1_000,
    ...overrides,
  }
}

function releasedBuild(workerAddress: string, escrowTaskId: string, transactionHash: string): PublicBuildPlan {
  return {
    mvpScope: [],
    risks: [],
    acceptanceTests: [],
    nextAction: '',
    milestones: [{
      id: 'm1',
      title: 'First release',
      outcome: '',
      blocked: false,
      tasks: [{
        id: 'task-one',
        text: 'Ship the release',
        status: 'done',
        labels: [],
        approvalStatus: 'approved',
        reward: {
          recipient: 'NQ00',
          workerAddress,
          amountUsdc: '5',
          escrowTaskId,
          contractId: CONTRACT,
          status: 'released',
          transactionHash: 'ab'.repeat(32),
          proofHash: 'cd'.repeat(32),
          proofTransactionHash: 'ef'.repeat(32),
          releaseTransactionHash: transactionHash,
          updatedAt: 200_000,
          createdAt: 100_000,
        },
      }],
    }],
  }
}

test('isClaimDue requires a submitted proof, a worker address, and a passed deadline', () => {
  const workerAddress = Keypair.random().publicKey()
  assert.equal(isClaimDue(escrowEntry({ status: 'proof_submitted', workerAddress, claimDeadline: 100 }), 100_000), true)
  assert.equal(isClaimDue(escrowEntry({ status: 'proof_submitted', workerAddress, claimDeadline: 100 }), 99_999), false)
  assert.equal(isClaimDue(escrowEntry({ status: 'funded', workerAddress, claimDeadline: 100 }), 200_000), false)
  assert.equal(isClaimDue(escrowEntry({ status: 'proof_submitted', claimDeadline: 100 }), 200_000), false)
  assert.equal(isClaimDue(escrowEntry({ status: 'proof_submitted', workerAddress }), 200_000), false)
})

test('scheduled maintenance claims due rewards, publishes them, and refreshes open task TTLs once per interval', async () => {
  const kv = new MemoryKV()
  const env = { CAIRN: kv as unknown as KVNamespace, APP_URL } as Env
  const workerAddress = Keypair.random().publicKey()
  const due = escrowEntry({ escrowTaskId: '1', status: 'proof_submitted', workerAddress, claimDeadline: 100 })
  const open = escrowEntry({ escrowTaskId: '2', taskId: 'task-two', status: 'funded' })
  const future = escrowEntry({ escrowTaskId: '3', taskId: 'task-three', status: 'proof_submitted', workerAddress, claimDeadline: 10_000 })
  const released = escrowEntry({ escrowTaskId: '4', taskId: 'task-four', status: 'released', releaseTransactionHash: '12'.repeat(32) })
  await kv.put('escrow:index:v1', JSON.stringify([released, due, open, future]))

  const claimCalls: string[] = []
  const refreshCalls: string[] = []
  const hooks = {
    now: () => 200_000,
    claim: async (entry: EscrowIndexEntry) => {
      claimCalls.push(entry.escrowTaskId)
      return { transactionHash: 'aa'.repeat(32) }
    },
    refresh: async (entry: EscrowIndexEntry) => {
      refreshCalls.push(entry.escrowTaskId)
      return { transactionHash: 'bb'.repeat(32) }
    },
    record: async (entry: EscrowIndexEntry) => {
      assert.equal(entry.escrowTaskId, '1')
      return { teamId: entry.teamId, name: entry.teamName, build: releasedBuild(workerAddress, '1', 'aa'.repeat(32)) }
    },
  }

  const first = await runEscrowMaintenance(env, hooks)
  assert.deepEqual(first.claimed, [escrowEntryId(due)])
  assert.deepEqual(first.refreshed, [escrowEntryId(open), escrowEntryId(future)])
  assert.deepEqual(first.failed, [])
  assert.deepEqual(claimCalls, ['1'])
  assert.deepEqual(refreshCalls, ['2', '3'])
  assert.equal(await kv.get(touchKey(due)), null)
  assert.ok(await kv.get(touchKey(open)))
  assert.ok(await kv.get(touchKey(future)))
  assert.equal(await kv.get(touchKey(released)), null)

  const entries = JSON.parse((await kv.get('escrow:index:v1')) as string) as EscrowIndexEntry[]
  const updated = entries.find((entry) => entry.escrowTaskId === '1')
  assert.equal(updated?.status, 'released')
  assert.equal(updated?.releaseTransactionHash, 'aa'.repeat(32))
  const history = await readDeliveryHistory(env, 'worker', workerAddress)
  assert.equal(history.count, 1)
  assert.equal(history.totalUsdc, '5')
  assert.equal(history.deliveries[0]?.releaseTransactionHash, 'aa'.repeat(32))

  // A second run in the same refresh interval does not claim or touch again.
  const second = await runEscrowMaintenance(env, hooks)
  assert.deepEqual(second.claimed, [])
  assert.deepEqual(second.refreshed, [])
  assert.deepEqual(claimCalls, ['1'])
  assert.deepEqual(refreshCalls, ['2', '3'])
})

test('scheduled maintenance keeps working after one entry fails', async () => {
  const kv = new MemoryKV()
  const env = { CAIRN: kv as unknown as KVNamespace } as Env
  const workerAddress = Keypair.random().publicKey()
  const due = escrowEntry({ escrowTaskId: '5', status: 'proof_submitted', workerAddress, claimDeadline: 100 })
  const open = escrowEntry({ escrowTaskId: '6', taskId: 'task-two', status: 'funded' })
  await kv.put('escrow:index:v1', JSON.stringify([due, open]))
  const refreshed: string[] = []
  const result = await runEscrowMaintenance(env, {
    now: () => 200_000,
    claim: async () => { throw new Error('RPC down') },
    refresh: async (entry) => { refreshed.push(entry.escrowTaskId); return { transactionHash: 'bb'.repeat(32) } },
  })
  assert.deepEqual(result.claimed, [])
  assert.deepEqual(result.refreshed, [escrowEntryId(due), escrowEntryId(open)])
  assert.ok(result.failed.includes(escrowEntryId(due)))
  assert.deepEqual(refreshed, ['5', '6'])
})

test('refreshEscrowTask validates the task ID before any network call', async () => {
  await assert.rejects(
    () => refreshEscrowTask({} as Env, 'not-a-task'),
    (error: unknown) => error instanceof Error && error.message === 'The escrow task ID is invalid.',
  )
})

test('records an automatic deadline claim on the team and updates the proof and history', async () => {
  const kv = new MemoryKV()
  const env = { CAIRN: kv as unknown as KVNamespace } as Env
  const owner = address(60)
  const member = address(61)
  const workerAddress = Keypair.random().publicKey()
  const created = await createTeam(env, owner, { planId: 'maintenance-plan', name: 'Maintenance team', build: teamBuild() }, APP_URL)
  const joined = await addMember(env, created.teamId, owner, member, 'editor', APP_URL)
  const taskId = joined.build.milestones[0]!.tasks[0]!.id
  const assigned = await updateTeamTask(env, created.teamId, owner, taskId, 'assign', { assignee: member }, APP_URL)
  await recordReward(env, created.teamId, owner, {
    taskId, recipient: member, workerAddress, amountUsdc: '5', escrowTaskId: '21', contractId: CONTRACT,
    transactionHash: 'ab'.repeat(32), revision: assigned.revision,
  }, APP_URL)
  await updateTeamTask(env, created.teamId, member, taskId, 'submit', {
    note: 'Proof: https://example.com/work',
    escrow: { status: 'proof_submitted', proofHash: 'cd'.repeat(32), transactionHash: 'ef'.repeat(32), claimDeadline: 1 },
  }, APP_URL)

  const released = await recordDeadlineClaim(env, created.teamId, taskId, '12'.repeat(32), APP_URL)
  const task = released.build.milestones[0]!.tasks[0]!
  assert.equal(task.reward?.status, 'released')
  assert.equal(task.reward?.releaseTransactionHash, '12'.repeat(32))
  assert.equal(task.status, 'done')
  assert.equal(task.approvalStatus, 'approved')
  assert.equal(released.activity.at(-1)?.action, 'rewarded')
  assert.equal(released.activity.at(-1)?.detail, 'Escrow reward released')

  await assert.rejects(
    () => recordDeadlineClaim(env, created.teamId, taskId, '34'.repeat(32), APP_URL),
    (error: unknown) => error instanceof TeamError && error.code === 'conflict',
  )

  await assert.rejects(
    () => recordDeadlineClaim(env, 'teamabcdefghijklmn', taskId, '12'.repeat(32), APP_URL),
    (error: unknown) => error instanceof TeamError && error.code === 'not_found',
  )
})

test('rejects an automatic claim before the claim deadline', async () => {
  const kv = new MemoryKV()
  const env = { CAIRN: kv as unknown as KVNamespace } as Env
  const owner = address(62)
  const member = address(63)
  const workerAddress = Keypair.random().publicKey()
  const created = await createTeam(env, owner, { planId: 'early-plan', name: 'Early team', build: teamBuild() }, APP_URL)
  const joined = await addMember(env, created.teamId, owner, member, 'editor', APP_URL)
  const taskId = joined.build.milestones[0]!.tasks[0]!.id
  const assigned = await updateTeamTask(env, created.teamId, owner, taskId, 'assign', { assignee: member }, APP_URL)
  await recordReward(env, created.teamId, owner, {
    taskId, recipient: member, workerAddress, amountUsdc: '5', escrowTaskId: '22', contractId: CONTRACT,
    transactionHash: 'ab'.repeat(32), revision: assigned.revision,
  }, APP_URL)
  const future = Math.floor(Date.now() / 1000) + 3600
  await updateTeamTask(env, created.teamId, member, taskId, 'submit', {
    note: 'Proof: https://example.com/work',
    escrow: { status: 'proof_submitted', proofHash: 'cd'.repeat(32), transactionHash: 'ef'.repeat(32), claimDeadline: future },
  }, APP_URL)
  await assert.rejects(
    () => recordDeadlineClaim(env, created.teamId, taskId, '12'.repeat(32), APP_URL),
    (error: unknown) => error instanceof TeamError && error.code === 'conflict' && error.status === 409,
  )
})

test('the Worker exports a scheduled handler that is a no-op with no indexed escrows', async () => {
  assert.equal(typeof worker.scheduled, 'function')
  await worker.scheduled({}, { CAIRN: new MemoryKV() as unknown as KVNamespace } as Env)
})
