import assert from 'node:assert/strict'
import test from 'node:test'
import { Keypair } from '@stellar/stellar-sdk'
import {
  approveEscrowTask,
  cancelEscrowTask,
  checkEscrowTrustline,
  createEscrowTask,
  escrowConfigured,
  escrowRpcFailure,
  EscrowError,
  formatStroops,
  isValidStellarAddress,
  parseUsdc,
  proofHashHex,
  simulationMissingTrustline,
  submitEscrowProof,
} from '../../worker/escrow.ts'
import type { Env } from '../../worker/types.ts'

const CONTRACT_ID = 'CBIELTK6YBZJU5UP2WWQEUCYKLPU6AUNZ2BQ4WWFEIE3USCIHMXQDAMA'

function escrowEnv(overrides: Partial<Env> = {}): Env {
  return {
    STELLAR_RPC_URL: 'https://soroban-testnet.stellar.org',
    STELLAR_ESCROW_CONTRACT: CONTRACT_ID,
    STELLAR_ESCROW_SECRET: Keypair.random().secret(),
    ...overrides,
  } as Env
}

test('parses USDC decimal amounts into 7-decimal stroops', () => {
  assert.deepEqual(parseUsdc('25'), { stroops: '250000000', usdc: '25' })
  assert.deepEqual(parseUsdc('1.5'), { stroops: '15000000', usdc: '1.5' })
  assert.deepEqual(parseUsdc('0.0000001'), { stroops: '1', usdc: '0.0000001' })
  assert.deepEqual(parseUsdc('0025.5000000'), { stroops: '255000000', usdc: '25.5' })
  assert.deepEqual(parseUsdc(10), { stroops: '100000000', usdc: '10' })
})

test('rejects invalid, zero, negative, over-precise, and huge USDC amounts', () => {
  for (const value of ['', '0', '0.0000000', '-1', '1.12345678', '1e5', 'abc', '1000000.1', '1000001', null, undefined, {}]) {
    assert.equal(parseUsdc(value), null, `expected ${String(value)} to be rejected`)
  }
})

test('explains trustline and escrow state errors clearly', () => {
  const trustline = escrowRpcFailure(new Error('HostError: Error(Contract, #13)'))
  assert.equal(trustline.status, 409)
  assert.match(trustline.message, /trustline/)
  const state = escrowRpcFailure(new Error('transaction simulation failed: Error(Contract, #5)'))
  assert.match(state.message, /right state/)
  const network = escrowRpcFailure(new Error('fetch failed'))
  assert.equal(network.status, 502)
})

test('detects a missing trustline from a simulated token transfer', () => {
  assert.equal(simulationMissingTrustline({ error: 'HostError: Error(Contract, #13)' }), true)
  assert.equal(simulationMissingTrustline({ error: 'trustline missing' }), true)
  assert.equal(simulationMissingTrustline({ result: { retval: null } }), false)
  assert.equal(simulationMissingTrustline({ error: 'Error(Contract, #10)' }), false)
  assert.equal(simulationMissingTrustline({}), false)
})

test('trustline checks reject bad addresses before any network request', async () => {
  const env = escrowEnv()
  await assert.rejects(
    () => checkEscrowTrustline(env, { address: 'bad-address' }),
    (error: unknown) => error instanceof EscrowError && error.status === 400,
  )
  await assert.rejects(
    () => checkEscrowTrustline(env, { address: CONTRACT_ID }),
    (error: unknown) => error instanceof EscrowError && error.status === 400,
  )
  await assert.rejects(
    () => checkEscrowTrustline(env, { address: Keypair.random().publicKey(), token: 'bad-token' }),
    (error: unknown) => error instanceof EscrowError && error.status === 400,
  )
  await assert.rejects(
    () => checkEscrowTrustline({} as Env, { address: Keypair.random().publicKey() }),
    (error: unknown) => error instanceof EscrowError && error.status === 503,
  )
})

test('formats token units without trailing zeros', () => {
  assert.equal(formatStroops('250000000'), '25')
  assert.equal(formatStroops(12_500_000n), '1.25')
  assert.equal(formatStroops('1'), '0.0000001')
  assert.equal(formatStroops('0'), '0')
})

test('hashes a completion note to a 32-byte lowercase hex digest', async () => {
  const hash = await proofHashHex('Proof: https://example.com/work')
  assert.match(hash, /^[0-9a-f]{64}$/)
  assert.equal(hash, await proofHashHex('Proof: https://example.com/work'))
  assert.notEqual(hash, await proofHashHex('Proof: https://example.com/other'))
})

test('validates Stellar worker addresses', () => {
  const account = Keypair.random().publicKey()
  assert.equal(isValidStellarAddress(account), true)
  assert.equal(isValidStellarAddress(CONTRACT_ID), true)
  assert.equal(isValidStellarAddress('G' + 'A'.repeat(55)), false)
  assert.equal(isValidStellarAddress('NQ19E39QY9EQ937EYQYC13D24LCCUPTN3VPS'), false)
  assert.equal(isValidStellarAddress(''), false)
  assert.equal(isValidStellarAddress(null), false)
})

test('reports configuration state without throwing', () => {
  assert.equal(escrowConfigured(escrowEnv()), true)
  assert.equal(escrowConfigured(escrowEnv({ STELLAR_ESCROW_CONTRACT: '' })), false)
  assert.equal(escrowConfigured(escrowEnv({ STELLAR_ESCROW_SECRET: '' })), false)
  assert.equal(escrowConfigured(escrowEnv({ STELLAR_ESCROW_CONTRACT: 'not-a-contract' })), false)
  assert.equal(escrowConfigured(escrowEnv({ STELLAR_ESCROW_SECRET: 'not-a-secret' })), false)
})

test('escrow calls fail closed when the Worker is not configured', async () => {
  const empty = {} as Env
  await assert.rejects(
    () => createEscrowTask(empty, { worker: Keypair.random().publicKey(), stroops: '250000000' }),
    (error: unknown) => error instanceof EscrowError && error.status === 503,
  )
  await assert.rejects(
    () => submitEscrowProof(empty, '0', 'ab'.repeat(32)),
    (error: unknown) => error instanceof EscrowError && error.status === 503,
  )
  await assert.rejects(
    () => approveEscrowTask(empty, '0'),
    (error: unknown) => error instanceof EscrowError && error.status === 503,
  )
  await assert.rejects(
    () => cancelEscrowTask(empty, '0'),
    (error: unknown) => error instanceof EscrowError && error.status === 503,
  )
})

test('escrow calls reject bad input before any network request', async () => {
  const env = escrowEnv()
  await assert.rejects(
    () => createEscrowTask(env, { worker: 'bad-address', stroops: '250000000' }),
    (error: unknown) => error instanceof EscrowError && error.status === 400,
  )
  await assert.rejects(
    () => createEscrowTask(env, { worker: Keypair.random().publicKey(), stroops: '0' }),
    (error: unknown) => error instanceof EscrowError && error.status === 400,
  )
  await assert.rejects(
    () => createEscrowTask(env, { worker: Keypair.random().publicKey(), stroops: '10000000', owner: 'bad-owner' }),
    (error: unknown) => error instanceof EscrowError && error.status === 400,
  )
  await assert.rejects(
    () => createEscrowTask(env, { bounty: true, stroops: '10000000', token: 'bad-token' }),
    (error: unknown) => error instanceof EscrowError && error.status === 400,
  )
  await assert.rejects(
    () => submitEscrowProof(env, '0', 'not-a-hash'),
    (error: unknown) => error instanceof EscrowError && error.status === 400,
  )
  await assert.rejects(
    () => approveEscrowTask(env, 'abc'),
    (error: unknown) => error instanceof EscrowError && error.status === 400,
  )
  await assert.rejects(
    () => cancelEscrowTask(env, 'abc'),
    (error: unknown) => error instanceof EscrowError && error.status === 400,
  )
})

test('reports a network failure as an escrow error', async () => {
  const originalFetch = globalThis.fetch
  globalThis.fetch = (async () => { throw new Error('offline') }) as typeof fetch
  try {
    await assert.rejects(
      () => createEscrowTask(escrowEnv(), { worker: Keypair.random().publicKey(), stroops: '10000000' }),
      (error: unknown) => error instanceof EscrowError && error.status === 502,
    )
  } finally {
    globalThis.fetch = originalFetch
  }
})
