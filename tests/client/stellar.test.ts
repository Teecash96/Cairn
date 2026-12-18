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

describe('signStellarMessage response shapes', () => {
  it('returns signedMessage and signerAddress', async () => {
    mockFreighter(async () => ({ signedMessage: 'sig-1', signerAddress: 'GABC' }))
    const result = await signStellarMessage('hello', { address: 'GABC' })
    assert.deepEqual(result, { signedMessage: 'sig-1', signerAddress: 'GABC' })
  })

  it('accepts signature and signer fields', async () => {
    mockFreighter(async () => ({ signature: 'sig-2', signer: 'GDEF' }))
    const result = await signStellarMessage('hello', { address: 'GDEF' })
    assert.deepEqual(result, { signedMessage: 'sig-2', signerAddress: 'GDEF' })
  })

  it('accepts signedBlob and address fields', async () => {
    mockFreighter(async () => ({ signedBlob: 'sig-3', address: 'GHIJ' }))
    const result = await signStellarMessage('hello', { address: 'GHIJ' })
    assert.deepEqual(result, { signedMessage: 'sig-3', signerAddress: 'GHIJ' })
  })

  it('converts a Uint8Array signature to base64', async () => {
    const bytes = Uint8Array.from([1, 2, 3])
    mockFreighter(async () => ({ signedMessage: bytes, signerAddress: 'GKLM' }))
    const result = await signStellarMessage('hello', { address: 'GKLM' })
    assert.equal(result.signerAddress, 'GKLM')
    assert.equal(result.signedMessage, btoa(String.fromCharCode(1, 2, 3)))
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