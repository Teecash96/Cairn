import assert from 'node:assert/strict'
import test from 'node:test'
import { Keypair } from '@stellar/stellar-sdk'
import { applyPageMeta, publicPageMeta } from '../../worker/public-meta.ts'
import { syncPublicIndex } from '../../worker/public-index.ts'
import worker from '../../worker/index.ts'
import { addressFromPublicKey } from '../../worker/http.ts'
import { addMember, createTeam, recordReward, updateTeamTask } from '../../worker/team.ts'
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
const SHELL = `<!doctype html>
<html>
  <head>
    <title>Cairn. Default</title>
    <meta name="description" content="Default description" />
    <link rel="canonical" href="https://cairn.example/" />
    <meta property="og:title" content="Default title" />
    <meta property="og:description" content="Default og description" />
    <meta property="og:url" content="https://cairn.example/" />
    <meta name="twitter:title" content="Default title" />
    <meta name="twitter:description" content="Default twitter description" />
  </head>
  <body><div id="app"></div></body>
</html>`

function env(kv: MemoryKV, shell = SHELL): Env {
  return {
    CAIRN: kv as unknown as KVNamespace,
    ASSETS: {
      fetch: async () => new Response(shell, { status: 200, headers: { 'content-type': 'text/html; charset=utf-8', etag: '"old"' } }),
    },
  } as unknown as Env
}

function address(seed: number): string {
  return addressFromPublicKey(seed.toString(16).padStart(2, '0').repeat(32)) ?? ''
}

function build() {
  return {
    mvpScope: ['Private scope'],
    risks: ['Private risk'],
    acceptanceTests: ['Private test'],
    nextAction: 'Private next action',
    milestones: [{
      title: 'First release',
      outcome: 'A useful release is ready',
      startDate: '2026-09-01',
      dueDate: '2026-09-12',
      blocked: false,
      tasks: [{
        id: 'task-one',
        text: 'Build the escrow page',
        status: 'in_progress',
        priority: 'high',
        labels: ['release'],
        notes: 'Private note',
        dueDate: '2026-09-10',
        dependsOn: [],
      }],
    }],
  }
}

test('applyPageMeta replaces the title, description, canonical link, and social tags', () => {
  const html = applyPageMeta(SHELL, {
    title: 'Ship "v1" & <test>',
    description: 'Proof & <work> for "team"',
    path: '/proof/teamabcdefghijklmn/task-one',
  }, 'https://cairn.example')

  assert.match(html, /<title>Ship &quot;v1&quot; &amp; &lt;test&gt;<\/title>/)
  assert.match(html, /<meta name="description" content="Proof &amp; &lt;work&gt; for &quot;team&quot;" \/>/)
  assert.match(html, /<meta property="og:title" content="Ship &quot;v1&quot; &amp; &lt;test&gt;" \/>/)
  assert.match(html, /<meta property="og:description" content="Proof &amp; &lt;work&gt; for &quot;team&quot;" \/>/)
  assert.match(html, /<meta property="og:url" content="https:\/\/cairn\.example\/proof\/teamabcdefghijklmn\/task-one" \/>/)
  assert.match(html, /<meta name="twitter:title" content="Ship &quot;v1&quot; &amp; &lt;test&gt;" \/>/)
  assert.match(html, /<meta name="twitter:description" content="Proof &amp; &lt;work&gt; for &quot;team&quot;" \/>/)
  assert.match(html, /<link rel="canonical" href="https:\/\/cairn\.example\/proof\/teamabcdefghijklmn\/task-one" \/>/)
  assert.equal(html.match(/<title>/g)?.length, 1)
  assert.doesNotMatch(html, /Default description/)
})

test('public pages embed live metadata in the Worker app shell', async () => {
  const kv = new MemoryKV()
  const testEnv = env(kv)
  const workerAddress = Keypair.random().publicKey()
  const buildPlan: PublicBuildPlan = {
    mvpScope: [],
    risks: [],
    acceptanceTests: [],
    nextAction: '',
    milestones: [{
      id: 'm1',
      title: 'Ship',
      outcome: '',
      blocked: false,
      tasks: [{
        id: 't1',
        text: 'Build the escrow page',
        status: 'done',
        labels: [],
        approvalStatus: 'approved',
        reward: {
          recipient: 'NQ00',
          workerAddress,
          amountUsdc: '5',
          escrowTaskId: '12',
          contractId: CONTRACT,
          status: 'released',
          transactionHash: 'ab'.repeat(32),
          proofHash: 'cd'.repeat(32),
          proofTransactionHash: 'ef'.repeat(32),
          releaseTransactionHash: '12'.repeat(32),
          updatedAt: 1_800_000_000_000,
          createdAt: 1_700_000_000_000,
        },
      }],
    }],
  }
  await syncPublicIndex(testEnv, { teamId: 'teamabcdefghijklmn', name: 'Ship team', build: buildPlan }, 't1')

  const builderResponse = await worker.fetch(new Request(`https://cairn.example/builder/${workerAddress}`), testEnv)
  assert.equal(builderResponse.status, 200)
  assert.equal(builderResponse.headers.get('cache-control'), 'public, max-age=60')
  assert.equal(builderResponse.headers.get('etag'), null)
  const builderHtml = await builderResponse.text()
  assert.match(builderHtml, /<title>G[A-Z0-9]{5}…[A-Z0-9]{4} — 1 verified delivery · Cairn<\/title>/)
  assert.match(builderHtml, /1 released delivery totaling 5 USDC/)
  assert.match(builderHtml, new RegExp(`<link rel="canonical" href="https://cairn\\.example/builder/${workerAddress}" />`))

  const teamResponse = await worker.fetch(new Request('https://cairn.example/team-history/teamabcdefghijklmn'), testEnv)
  const teamHtml = await teamResponse.text()
  assert.match(teamHtml, /<title>Ship team — team delivery history · Cairn<\/title>/)
  assert.match(teamHtml, /1 released delivery totaling 5 USDC from Ship team/)
  assert.match(teamHtml, /<link rel="canonical" href="https:\/\/cairn\.example\/team-history\/teamabcdefghijklmn" \/>/)

  const escrowResponse = await worker.fetch(new Request('https://cairn.example/escrow'), testEnv)
  const escrowHtml = await escrowResponse.text()
  assert.match(escrowHtml, /<title>Cairn escrow status<\/title>/)
  assert.match(escrowHtml, /Public status of 1 escrow task recorded by Cairn on Stellar testnet/)

  const usageResponse = await worker.fetch(new Request('https://cairn.example/usage'), testEnv)
  const usageHtml = await usageResponse.text()
  assert.match(usageHtml, /<title>Cairn public usage evidence<\/title>/)
  assert.match(usageHtml, /<link rel="canonical" href="https:\/\/cairn\.example\/usage" \/>/)

  const emptyBuilder = await worker.fetch(new Request(`https://cairn.example/builder/${Keypair.random().publicKey()}`), testEnv)
  const emptyHtml = await emptyBuilder.text()
  assert.match(emptyHtml, /<title>Builder delivery history · Cairn<\/title>/)
  assert.match(emptyHtml, /No released deliveries recorded for this builder yet/)

  // A plain shell without meta tags still serves the app content.
  const bareEnv = env(new MemoryKV(), '<html><head></head><body>bare app</body></html>')
  const bare = await worker.fetch(new Request('https://cairn.example/escrow'), bareEnv)
  assert.equal(bare.status, 200)
  assert.match(await bare.text(), /bare app/)
})

test('proof receipt page metadata uses the released task and reward', async () => {
  const kv = new MemoryKV()
  const testEnv = env(kv)
  const owner = address(40)
  const member = address(41)
  const workerAddress = Keypair.random().publicKey()
  const created = await createTeam(testEnv, owner, {
    planId: 'meta-plan',
    name: 'Proof team',
    build: build(),
  }, 'https://cairn.example')
  const joined = await addMember(testEnv, created.teamId, owner, member, 'editor', 'https://cairn.example')
  const taskId = joined.build.milestones[0]!.tasks[0]!.id
  const assigned = await updateTeamTask(testEnv, created.teamId, owner, taskId, 'assign', { assignee: member }, 'https://cairn.example')
  await recordReward(testEnv, created.teamId, owner, {
    taskId,
    recipient: member,
    workerAddress,
    amountUsdc: '7',
    escrowTaskId: '3',
    contractId: CONTRACT,
    transactionHash: 'ab'.repeat(32),
    revision: assigned.revision,
  }, 'https://cairn.example')
  await updateTeamTask(testEnv, created.teamId, member, taskId, 'submit', {
    note: 'Proof: https://example.com/work',
    escrow: { status: 'proof_submitted', proofHash: 'cd'.repeat(32), transactionHash: 'ef'.repeat(32) },
  }, 'https://cairn.example')
  await updateTeamTask(testEnv, created.teamId, owner, taskId, 'approve', {
    escrow: { status: 'released', transactionHash: '12'.repeat(32) },
  }, 'https://cairn.example')

  const response = await worker.fetch(new Request(`https://cairn.example/proof/${created.teamId}/${taskId}`), testEnv)
  assert.equal(response.status, 200)
  const html = await response.text()
  assert.match(html, /<title>Build the escrow page — proof receipt · Cairn<\/title>/)
  assert.match(html, /Proof team released 7 USDC for &quot;Build the escrow page&quot; with a proof recorded on Stellar testnet\./)
  assert.match(html, new RegExp(`<link rel="canonical" href="https://cairn\\.example/proof/${created.teamId}/${taskId}" />`))

  const missing = await worker.fetch(new Request(`https://cairn.example/proof/${created.teamId}/missing-task`), testEnv)
  assert.equal(missing.status, 200)
  const missingHtml = await missing.text()
  assert.match(missingHtml, /<title>Cairn proof receipt<\/title>/)
  assert.match(missingHtml, /A Cairn proof receipt: a released task reward/)
  assert.match(missingHtml, /<div id="app"><\/div>/)
})

test('public page metadata falls back when a data read fails', async () => {
  const failing = {
    CAIRN: {
      get: async () => { throw new Error('storage down') },
    } as unknown as KVNamespace,
    ASSETS: {
      fetch: async () => new Response(SHELL, { status: 200, headers: { 'content-type': 'text/html' } }),
    },
  } as unknown as Env
  const meta = await publicPageMeta(failing, new URL('https://cairn.example/builder/' + Keypair.random().publicKey()), 'https://cairn.example/')
  assert.equal(meta.title, 'Builder delivery history · Cairn')
  const escrowMeta = await publicPageMeta(failing, new URL('https://cairn.example/escrow'), 'https://cairn.example/')
  assert.equal(escrowMeta.title, 'Cairn escrow status')
  assert.match(escrowMeta.description, /every escrow task/)
})
