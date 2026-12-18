import assert from 'node:assert/strict'
import { afterEach, describe, it } from 'node:test'
import { signStellarMessage } from '../../src/lib/stellar.ts'

const originalWindow = globalThis.window

function mockFreighter(signMessage: (message: string, options?: unknown) => unknown): void {
  Object.defineProperty(globalThis, 'window', {
    configurable: true,
    value: { freighterApi: { signMessage } },
  })
}

afterEach(() => {
  Object.defineProperty(globalThis, 'window', { configurable: true, value: originalWindow })
})

describe('signStellarMessage', () => {
  it('returns the documented Freighter response', async () => {
    mockFreighter(async () => ({ signedMessage: 'signed-message', signerAddress: 'GABC' }))
    const result = await signStellarMessage('hello', { address: 'GABC' })
    assert.deepEqual(result, { signedMessage: 'signed-message', signerAddress: 'GABC' })
  })

  it('throws when Freighter returns an error', async () => {
    mockFreighter(async () => ({ signedMessage: null, signerAddress: '', error: 'Rejected' }))
    await assert.rejects(() => signStellarMessage('hello', { address: 'GNOP' }), /Rejected/)
  })

  it('throws when Freighter is missing', async () => {
    Object.defineProperty(globalThis, 'window', { configurable: true, value: {} })
    await assert.rejects(() => signStellarMessage('hello', { address: 'GQRS' }), /Freighter is not installed/)
  })
})