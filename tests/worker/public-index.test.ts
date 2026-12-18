import assert from 'node:assert/strict'
import test from 'node:test'
import { Keypair } from '@stellar/stellar-sdk'
import { readDeliveryHistory, readEscrowEntries, syncPublicIndex } from '../../worker/public-index.ts'
import worker from '../../worker/index.ts'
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

function env(kv: MemoryKV): Env {
  return { CAIRN: kv as unknown as KVNamespace } as Env
}

const CONTRACT = 'CBIELTK6YBZJU5UP2WWQEUCYKLPU6AUNZ2BQ4WWFEIE3USCIHMXQDAMA'

test('indexes escrow tasks and released delivery history for public pages', async () => {
  const kv = new MemoryKV()
  const testEnv = env(kv)
  const agent = Keypair.random().publicKey()
  const workerAddress = Keypair.random().publicKey()
  const build: PublicBuildPlan = {
    mvpScope: [],
    risks: [],
    acceptanceTests: [],
    nextAction: '',
    milestones: [{
      id: 'm1', title: 'Ship', outcome: '', blocked: false,
      tasks: [{
        id: 't1', text: 'Build the escrow page', status: 'done', labels: [], approvalStatus: 'approved',
        reward: {
          recipient: 'NQ00', workerAddress, amountUsdc: '5', escrowTaskId: '12', contractId: CONTRACT,
          status: 'released', transactionHash: 'ab'.repeat(32), proofHash: 'cd'.repeat(32),
          proofTransactionHash: 'ef'.repeat(32), releaseTransactionHash: '12'.repeat(32),
          updatedAt: 1_800_000_000_000, createdAt: 1_700_000_000_000,
        },
      }],
    }],
  }
  await syncPublicIndex(testEnv, { teamId: 'teamabcdefghijklmn', name: 'Ship team', build }, 't1')

  const escrows = await readEscrowEntries(testEnv)
  assert.equal(escrows.length, 1)
  assert.equal(escrows[0]?.escrowTaskId, '12')
  assert.equal(escrows[0]?.status, 'released')

  const workerHistory = await readDeliveryHistory(testEnv, 'worker', workerAddress)
  assert.equal(workerHistory.count, 1)
  assert.equal(workerHistory.totalUsdc, '5')
  assert.equal(workerHistory.deliveries[0]?.taskText, 'Build the escrow page')
  const teamHistory = await readDeliveryHistory(testEnv, 'team', 'teamabcdefghijklmn')
  assert.equal(teamHistory.count, 1)

  const escrowResponse = await worker.fetch(new Request('https://cairn.example/api/escrow/tasks'), testEnv)
  assert.equal(escrowResponse.status, 200)
  assert.equal((await escrowResponse.json() as { tasks: unknown[] }).tasks.length, 1)

  const historyResponse = await worker.fetch(new Request(`https://cairn.example/api/history/worker/${workerAddress}`), testEnv)
  assert.equal(historyResponse.status, 200)
  assert.equal((await historyResponse.json() as { count: number }).count, 1)
  const badHistory = await worker.fetch(new Request('https://cairn.example/api/history/worker/not-an-address'), testEnv)
  assert.equal(badHistory.status, 400)

  const badgeResponse = await worker.fetch(new Request(`https://cairn.example/badge/builder/${workerAddress}.svg`), testEnv)
  assert.equal(badgeResponse.status, 200)
  assert.equal(badgeResponse.headers.get('content-type'), 'image/svg+xml; charset=utf-8')
  assert.equal(badgeResponse.headers.get('cache-control'), 'public, max-age=60')
  assert.equal(badgeResponse.headers.get('cross-origin-resource-policy'), 'cross-origin')
  assert.match(await badgeResponse.text(), /1 delivery · 5 USDC/)

  const emptyBadge = await worker.fetch(new Request(`https://cairn.example/badge/builder/${Keypair.random().publicKey()}.svg`), testEnv)
  assert.equal(emptyBadge.status, 200)
  assert.match(await emptyBadge.text(), /no deliveries yet/)

  const badBadge = await worker.fetch(new Request(`https://cairn.example/badge/builder/G${'A'.repeat(55)}.svg`), testEnv)
  assert.equal(badBadge.status, 404)
})

test('escrow explorer and history pages rewrite to the app shell', async () => {
  const kv = new MemoryKV()
  const testEnv = {
    CAIRN: kv as unknown as KVNamespace,
    ASSETS: { fetch: async () => new Response('<html>app</html>', { status: 200, headers: { 'content-type': 'text/html' } }) },
  } as unknown as Env
  for (const path of ['/escrow', `/builder/${Keypair.random().publicKey()}`, '/team-history/teamabcdefghijklmn']) {
    const response = await worker.fetch(new Request(`https://cairn.example${path}`), testEnv)
    assert.equal(response.status, 200, path)
    assert.match(await response.text(), /app/)
  }
})
