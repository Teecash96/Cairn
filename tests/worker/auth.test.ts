import assert from 'node:assert/strict'
import test from 'node:test'
import { getPublicKeyAsync, signAsync } from '@noble/ed25519'
import { sha256 } from '@noble/hashes/sha2.js'
import { Keypair } from '@stellar/stellar-sdk'
import worker from '../../worker/index.ts'
import { createChallenge, createStellarChallenge, requireSession, verifyChallenge, verifyStellarChallenge } from '../../worker/auth.ts'
import { addressFromPublicKey } from '../../worker/http.ts'
import type { Env } from '../../worker/types.ts'

function sep53(message: string): Uint8Array {
  return sha256(new TextEncoder().encode(`Stellar Signed Message:\n${message}`))
}

function signSep53(keypair: Keypair, message: string, encoding: 'base64' | 'hex' = 'base64'): string {
  return Buffer.from(keypair.sign(Buffer.from(sep53(message)))).toString(encoding)
}

class MemoryKV {
  readonly values = new Map<string, string>()

  async get<T = unknown>(key: string, type?: 'json'): Promise<T | string | null> {
    const value = this.values.get(key)
    if (value === undefined) return null
    return type === 'json' ? JSON.parse(value) as T : value
  }

  async put(key: string, value: string): Promise<void> {
    this.values.set(key, value)
  }
}

function env(kv: MemoryKV): Env {
  return { CAIRN: kv as unknown as KVNamespace } as Env
}

function hex(bytes: Uint8Array): string {
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('')
}

test('wallet challenge verifies an Ed25519 signature and creates a session', async () => {
  const secret = Uint8Array.from({ length: 32 }, (_, index) => index + 1)
  const publicKey = await getPublicKeyAsync(secret)
  const publicKeyHex = hex(publicKey)
  const address = addressFromPublicKey(publicKeyHex)
  assert.ok(address)

  const kv = new MemoryKV()
  const request = new Request(`https://cairn.example/api/auth/challenge?address=${address}`, {
    headers: { 'cf-connecting-ip': '198.51.100.10' },
  })
  const challenge = await createChallenge(env(kv), request, address)
  assert.ok(challenge)

  const payload = `\x16Nimiq Signed Message:\n${challenge?.message.length}${challenge?.message}`
  const signature = await signAsync(sha256(new TextEncoder().encode(payload)), secret)
  const verifyRequest = new Request('https://cairn.example/api/auth/verify', {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'cf-connecting-ip': '198.51.100.10' },
    body: JSON.stringify({ address, challenge: challenge?.challenge, publicKey: publicKeyHex, signature: hex(signature) }),
  })
  const result = await verifyChallenge(env(kv), verifyRequest, await verifyRequest.clone().json())
  assert.ok(result)
  assert.equal(result?.address, address)

  assert.equal(result?.wallet, 'nimiq')
  const session = await requireSession(env(kv), new Request('https://cairn.example/api/generate', {
    headers: { authorization: `Bearer ${result?.token}` },
  }))
  assert.deepEqual(session, { token: result?.token, address, wallet: 'nimiq' })

  const replay = await verifyChallenge(env(kv), verifyRequest, await verifyRequest.clone().json())
  assert.equal(replay, null)
})

test('addressless challenge binds the session to the Hub signer', async () => {
  const secret = Uint8Array.from({ length: 32 }, (_, index) => index + 33)
  const publicKey = await getPublicKeyAsync(secret)
  const publicKeyHex = hex(publicKey)
  const address = addressFromPublicKey(publicKeyHex)
  assert.ok(address)

  const kv = new MemoryKV()
  const challengeRequest = new Request('https://cairn.example/api/auth/challenge', {
    headers: { 'cf-connecting-ip': '198.51.100.11' },
  })
  const challenge = await createChallenge(env(kv), challengeRequest, null)
  assert.ok(challenge)

  const payload = `\x16Nimiq Signed Message:\n${challenge?.message.length}${challenge?.message}`
  const signature = await signAsync(sha256(new TextEncoder().encode(payload)), secret)
  const verifyRequest = new Request('https://cairn.example/api/auth/verify', {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'cf-connecting-ip': '198.51.100.11' },
    body: JSON.stringify({ challenge: challenge?.challenge, publicKey: publicKeyHex, signature: hex(signature) }),
  })
  const result = await verifyChallenge(env(kv), verifyRequest, await verifyRequest.clone().json())
  assert.ok(result)
  assert.equal(result?.address, address)
})

test('old sessions without a wallet field still work as Nimiq sessions', async () => {
  const kv = new MemoryKV()
  const token = 'b'.repeat(48)
  await kv.put(`auth:session:${token}`, JSON.stringify({
    address: 'NQ19E39QY9EQ937EYQYC13D24LCCUPTN3VPS',
    createdAt: Date.now(),
    expiresAt: Date.now() + 60_000,
  }))
  const session = await requireSession(env(kv), new Request('https://cairn.example/api/credits', {
    headers: { authorization: `Bearer ${token}` },
  }))
  assert.deepEqual(session, {
    token,
    address: 'NQ19E39QY9EQ937EYQYC13D24LCCUPTN3VPS',
    wallet: 'nimiq',
  })
})

test('Stellar challenge verifies a SEP-53 signature and creates a Stellar session', async () => {
  const keypair = Keypair.random()
  const address = keypair.publicKey()
  const kv = new MemoryKV()
  const request = new Request(`https://cairn.example/api/auth/stellar/challenge?address=${address}`, {
    headers: { 'cf-connecting-ip': '198.51.100.20' },
  })
  const challenge = await createStellarChallenge(env(kv), request, address)
  assert.ok(challenge)
  assert.match(challenge?.message ?? '', /Wallet: Stellar/)

  const signature = signSep53(keypair, challenge?.message ?? '')
  const verifyRequest = new Request('https://cairn.example/api/auth/stellar/verify', {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'cf-connecting-ip': '198.51.100.20' },
    body: JSON.stringify({ address, challenge: challenge?.challenge, signature }),
  })
  const result = await verifyStellarChallenge(env(kv), verifyRequest, await verifyRequest.clone().json())
  assert.ok(result)
  assert.equal(result?.address, address)
  assert.equal(result?.wallet, 'stellar')

  const session = await requireSession(env(kv), new Request('https://cairn.example/api/credits', {
    headers: { authorization: `Bearer ${result?.token}` },
  }))
  assert.deepEqual(session, { token: result?.token, address, wallet: 'stellar' })

  const replay = await verifyStellarChallenge(env(kv), verifyRequest, await verifyRequest.clone().json())
  assert.equal(replay, null)
})

test('Stellar verify also accepts a hex signature', async () => {
  const keypair = Keypair.random()
  const address = keypair.publicKey()
  const kv = new MemoryKV()
  const challenge = await createStellarChallenge(
    env(kv),
    new Request(`https://cairn.example/api/auth/stellar/challenge?address=${address}`, {
      headers: { 'cf-connecting-ip': '198.51.100.21' },
    }),
    address,
  )
  assert.ok(challenge)
  const signature = signSep53(keypair, challenge?.message ?? '', 'hex')
  const verifyRequest = new Request('https://cairn.example/api/auth/stellar/verify', {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'cf-connecting-ip': '198.51.100.21' },
    body: JSON.stringify({ address, challenge: challenge?.challenge, signature }),
  })
  const result = await verifyStellarChallenge(env(kv), verifyRequest, await verifyRequest.clone().json())
  assert.ok(result)
  assert.equal(result?.wallet, 'stellar')
})

test('Stellar verify rejects bad signatures, wrong wallets, and Nimiq challenges', async () => {
  const keypair = Keypair.random()
  const other = Keypair.random()
  const address = keypair.publicKey()
  const kv = new MemoryKV()
  const challenge = await createStellarChallenge(
    env(kv),
    new Request(`https://cairn.example/api/auth/stellar/challenge?address=${address}`, {
      headers: { 'cf-connecting-ip': '198.51.100.22' },
    }),
    address,
  )
  assert.ok(challenge)
  const message = challenge?.message ?? ''

  const wrongSigner = signSep53(other, message)
  const wrongSignature = signSep53(keypair, `${message} extra`)
  const valid = signSep53(keypair, message)
  const cases = [
    { address: other.publicKey(), signature: wrongSigner },
    { address, signature: wrongSignature },
    { address, signature: valid, challenge: 'a'.repeat(24) },
  ]
  for (const body of cases) {
    const request = new Request('https://cairn.example/api/auth/stellar/verify', {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'cf-connecting-ip': '198.51.100.22' },
      body: JSON.stringify({ address, challenge: challenge?.challenge, ...body }),
    })
    assert.equal(await verifyStellarChallenge(env(kv), request, await request.clone().json()), null)
  }

  // A Nimiq challenge cannot be verified as a Stellar challenge.
  const nimiqChallenge = await createChallenge(env(kv), new Request('https://cairn.example/api/auth/challenge?address=NQ19E39QY9EQ937EYQYC13D24LCCUPTN3VPS', {
    headers: { 'cf-connecting-ip': '198.51.100.22' },
  }), null)
  assert.ok(nimiqChallenge)
  const crossRequest = new Request('https://cairn.example/api/auth/stellar/verify', {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'cf-connecting-ip': '198.51.100.22' },
    body: JSON.stringify({ address, challenge: nimiqChallenge?.challenge, signature: valid }),
  })
  assert.equal(await verifyStellarChallenge(env(kv), crossRequest, await crossRequest.clone().json()), null)

  // A Stellar challenge cannot be verified through the Nimiq route.
  const stellarRecord = await kv.get<{ record?: unknown }>(`auth:challenge:${challenge?.challenge}`, 'json')
  assert.ok(stellarRecord)
  const nimiqRequest = new Request('https://cairn.example/api/auth/verify', {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'cf-connecting-ip': '198.51.100.22' },
    body: JSON.stringify({ challenge: challenge?.challenge, publicKey: '00'.repeat(32), signature: '00'.repeat(64) }),
  })
  assert.equal(await verifyChallenge(env(kv), nimiqRequest, await nimiqRequest.clone().json()), null)
})

test('Stellar auth routes validate addresses and issue a session', async () => {
  const kv = new MemoryKV()
  const testEnv = env(kv)
  const keypair = Keypair.random()
  const address = keypair.publicKey()
  const headers = { 'cf-connecting-ip': '198.51.100.23' }

  const missing = await worker.fetch(new Request('https://cairn.example/api/auth/stellar/challenge', { headers }), testEnv)
  assert.equal(missing.status, 400)
  assert.equal((await missing.json() as { error: string }).error, 'invalid_request')

  const bad = await worker.fetch(new Request('https://cairn.example/api/auth/stellar/challenge?address=not-an-address', { headers }), testEnv)
  assert.equal(bad.status, 400)

  const challengeResponse = await worker.fetch(
    new Request(`https://cairn.example/api/auth/stellar/challenge?address=${address}`, { headers }),
    testEnv,
  )
  assert.equal(challengeResponse.status, 200)
  const challenge = await challengeResponse.json() as { challenge: string; message: string }

  const rejected = await worker.fetch(new Request('https://cairn.example/api/auth/stellar/verify', {
    method: 'POST',
    headers: { ...headers, 'content-type': 'application/json' },
    body: JSON.stringify({ address, challenge: challenge.challenge, signature: 'AAAA' }),
  }), testEnv)
  assert.equal(rejected.status, 401)
  assert.equal((await rejected.json() as { error: string }).error, 'auth_required')

  const signature = signSep53(keypair, challenge.message)
  const verified = await worker.fetch(new Request('https://cairn.example/api/auth/stellar/verify', {
    method: 'POST',
    headers: { ...headers, 'content-type': 'application/json' },
    body: JSON.stringify({ address, challenge: challenge.challenge, signature, source: 'test' }),
  }), testEnv)
  assert.equal(verified.status, 200)
  const session = await verified.json() as { token: string; address: string; wallet: string }
  assert.equal(session.address, address)
  assert.equal(session.wallet, 'stellar')
  assert.ok(session.token)
})
