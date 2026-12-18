import assert from 'node:assert/strict'
import { afterEach, describe, it } from 'node:test'
import { clearAuthToken, hasAuthToken } from '../../src/lib/api.ts'
import { useSession } from '../../src/lib/session.ts'

const STELLAR = 'G' + 'A'.repeat(55)
const OTHER = 'G' + 'B'.repeat(55)

const originalWindow = globalThis.window
const originalFetch = globalThis.fetch

function mockWindow(freighter: Record<string, unknown>): void {
  Object.defineProperty(globalThis, 'window', {
    configurable: true,
    value: {
      location: { search: '' },
      sessionStorage: {
        getItem: () => null,
        setItem: () => undefined,
      },
      freighterApi: freighter,
    },
  })
}

function jsonResponse(value: unknown, status = 200): Response {
  return new Response(JSON.stringify(value), {
    status,
    headers: { 'content-type': 'application/json' },
  })
}

afterEach(() => {
  const session = useSession()
  session.disconnect()
  Object.defineProperty(globalThis, 'window', { configurable: true, value: originalWindow })
  globalThis.fetch = originalFetch
  clearAuthToken()
})


describe('Stellar session connect', () => {
  it('connects a Stellar wallet through Freighter', async () => {
    mockWindow({ requestAccess: async () => STELLAR })
    const session = useSession()
    const address = await session.connectStellar()
    assert.equal(address, STELLAR)
    assert.equal(session.address.value, STELLAR)
  })

  it('records a Freighter error when connect is declined', async () => {
    mockWindow({ requestAccess: async () => ({ error: 'User rejected' }) })
    const session = useSession()
    const address = await session.connectStellar()
    assert.equal(address, null)
    assert.match(session.lastError.value ?? '', /User rejected/)
  })
})

describe('Stellar session authenticate', () => {
  it('authenticates a Stellar wallet end to end', async () => {
    mockWindow({
      requestAccess: async () => STELLAR,
      signMessage: async () => ({ signedMessage: 'signed-message', signerAddress: STELLAR }),
    })
    globalThis.fetch = async (input: RequestInfo | URL) => {
      const url = String(input)
      if (url.includes('/auth/stellar/challenge')) {
        return jsonResponse({ challenge: 'challenge-1', message: 'sign me', expiresAt: Date.now() + 1000 })
      }
      if (url.includes('/auth/stellar/verify')) {
        return jsonResponse({ token: 't'.repeat(48), address: STELLAR, expiresAt: Date.now() + 1000, wallet: 'stellar' })
      }
      return jsonResponse({}, 404)
    }

    const session = useSession()
    const address = await session.authenticateStellar()
    assert.equal(address, STELLAR)
    assert.equal(session.address.value, STELLAR)
    assert.equal(hasAuthToken(STELLAR), true)
  })

  it('rejects a Freighter signature from a different signer', async () => {
    mockWindow({
      requestAccess: async () => STELLAR,
      signMessage: async () => ({ signedMessage: 'signed-message', signerAddress: OTHER }),
    })
    globalThis.fetch = async (input: RequestInfo | URL) => {
      const url = String(input)
      if (url.includes('/auth/stellar/challenge')) {
        return jsonResponse({ challenge: 'challenge-2', message: 'sign me', expiresAt: Date.now() + 1000 })
      }
      return jsonResponse({}, 404)
    }

    const session = useSession()
    const address = await session.authenticateStellar()
    assert.equal(address, null)
    assert.match(session.lastError.value ?? '', /different address/)
  })

  it('records a Freighter error during authentication', async () => {
    mockWindow({
      requestAccess: async () => STELLAR,
      signMessage: async () => ({ signedMessage: null, signerAddress: '', error: 'Rejected' }),
    })
    globalThis.fetch = async (input: RequestInfo | URL) => {
      const url = String(input)
      if (url.includes('/auth/stellar/challenge')) {
        return jsonResponse({ challenge: 'challenge-3', message: 'sign me', expiresAt: Date.now() + 1000 })
      }
      return jsonResponse({}, 404)
    }

    const session = useSession()
    const address = await session.authenticateStellar()
    assert.equal(address, null)
    assert.match(session.lastError.value ?? '', /Rejected/)
  })
})