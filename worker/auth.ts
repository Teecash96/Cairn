import { verifyAsync } from '@noble/ed25519'
import { sha256 } from '@noble/hashes/sha2.js'
import { StrKey } from '@stellar/stellar-sdk'
import { clientIp, addressFromPublicKey, normalizeAddress, normalizeStellarAddress, token } from './http'
import { tooFastByKey } from './limits'
import type { AuthChallengeRecord, Env, SessionRecord, WalletKind } from './types'

const CHALLENGE_TTL = 5 * 60
const SESSION_TTL = 12 * 60 * 60

export interface AuthChallenge {
  challenge: string
  message: string
  expiresAt: number
}
export interface AuthResult {
  token: string
  address: string
  expiresAt: number
  wallet: WalletKind
}

function hexBytes(value: unknown, length: number): Uint8Array | null {
  if (typeof value !== 'string' || value.length !== length * 2 || !/^[0-9a-f]+$/i.test(value)) return null
  const bytes = new Uint8Array(length)
  for (let index = 0; index < length; index += 1) {
    bytes[index] = Number.parseInt(value.slice(index * 2, index * 2 + 2), 16)
  }
  return bytes
}

function signedMessageHash(message: string): Uint8Array {
  // Nimiq's signed message format is a one byte prefix length, the literal
  // prefix, the decimal message length, then the message itself. Challenge
  // messages are ASCII, so JS length and UTF-8 byte length are identical.
  const payload = `\x16Nimiq Signed Message:\n${message.length}${message}`
  return sha256(new TextEncoder().encode(payload))
}

const SEP53_PREFIX = 'Stellar Signed Message:\n'

function stellarSignedMessageHash(message: string): Uint8Array {
  // SEP-53 signs SHA-256 of the fixed prefix followed by the UTF-8 message.
  return sha256(new TextEncoder().encode(`${SEP53_PREFIX}${message}`))
}

/** Freighter returns base64; accept hex too for other Stellar wallets. */
function stellarSignature(value: unknown): Uint8Array | null {
  if (typeof value !== 'string') return null
  const compact = value.trim()
  if (/^[0-9a-f]{128}$/i.test(compact)) return hexBytes(compact, 64)
  if (!/^[A-Za-z0-9+/]+={0,2}$/.test(compact)) return null
  try {
    const binary = atob(compact)
    if (binary.length !== 64) return null
    return Uint8Array.from(binary, (character) => character.charCodeAt(0))
  } catch {
    return null
  }
}

function challengeKey(challenge: string): string {
  return `auth:challenge:${challenge}`
}

function sessionKey(value: string): string {
  return `auth:session:${value}`
}

export async function createChallenge(env: Env, request: Request, addressValue: unknown): Promise<AuthChallenge | null> {
  const address = normalizeAddress(addressValue)
  const hasAddress = addressValue !== null && addressValue !== undefined && addressValue !== ''
  if ((hasAddress && !address) || await tooFastByKey(env, clientIp(request), 'auth-challenge', 5)) return null

  const challenge = token(24)
  const expiresAt = Date.now() + CHALLENGE_TTL * 1000
  const message = `Sign in to Cairn\nNonce: ${challenge}\nExpires: ${expiresAt}`
  const record: AuthChallengeRecord = { address, message, expiresAt, ip: clientIp(request), wallet: 'nimiq' }
  await env.CAIRN.put(challengeKey(challenge), JSON.stringify(record), { expirationTtl: CHALLENGE_TTL })
  return { challenge, message, expiresAt }
}

export async function createStellarChallenge(env: Env, request: Request, addressValue: unknown): Promise<AuthChallenge | null> {
  const address = normalizeStellarAddress(addressValue)
  if (!address || await tooFastByKey(env, clientIp(request), 'auth-challenge', 5)) return null

  const challenge = token(24)
  const expiresAt = Date.now() + CHALLENGE_TTL * 1000
  // The wallet label keeps a Stellar signature from being replayed through the
  // Nimiq verify route and the other way around.
  const message = `Sign in to Cairn\nWallet: Stellar\nNonce: ${challenge}\nExpires: ${expiresAt}`
  const record: AuthChallengeRecord = { address, message, expiresAt, ip: clientIp(request), wallet: 'stellar' }
  await env.CAIRN.put(challengeKey(challenge), JSON.stringify(record), { expirationTtl: CHALLENGE_TTL })
  return { challenge, message, expiresAt }
}

export async function verifyChallenge(
  env: Env,
  request: Request,
  raw: unknown,
): Promise<AuthResult | null> {
  if (await tooFastByKey(env, clientIp(request), 'auth-verify', 8)) return null
  if (typeof raw !== 'object' || raw === null) return null
  const body = raw as Record<string, unknown>
  const address = normalizeAddress(body.address)
  const challenge = typeof body.challenge === 'string' ? body.challenge.trim().slice(0, 64) : ''
  const publicKey = hexBytes(body.publicKey, 32)
  const signature = hexBytes(body.signature, 64)
  if (body.address !== undefined && !address) return null
  if (!/^[a-z0-9]{24}$/i.test(challenge) || !publicKey || !signature) return null

  const record = await env.CAIRN.get<AuthChallengeRecord>(challengeKey(challenge), 'json')
  if (!record || record.used || record.expiresAt <= Date.now()) return null
  if ((record.wallet ?? 'nimiq') !== 'nimiq') return null
  const ip = clientIp(request)
  if (record.ip !== 'unknown' && ip !== 'unknown' && record.ip !== ip) return null

  try {
    const valid = await verifyAsync(signature, signedMessageHash(record.message), publicKey)
    if (!valid) return null
  } catch {
    return null
  }

  const publicKeyHex = Array.from(publicKey, (byte) => byte.toString(16).padStart(2, '0')).join('')
  const derivedAddress = addressFromPublicKey(publicKeyHex)
  if (!derivedAddress) return null
  if (record.address && record.address !== derivedAddress) return null
  if (address && address !== derivedAddress) return null

  // KV has no compare-and-swap. Marking used before issuing the session makes a
  // replay fail in the common case; a simultaneous duplicate can only create
  // another session for the same wallet, never another wallet's session.
  record.used = true
  await env.CAIRN.put(challengeKey(challenge), JSON.stringify(record), { expirationTtl: CHALLENGE_TTL })

  const session = token(48)
  const expiresAt = Date.now() + SESSION_TTL * 1000
  const sessionRecord: SessionRecord = { address: derivedAddress, createdAt: Date.now(), expiresAt, wallet: 'nimiq' }
  await env.CAIRN.put(sessionKey(session), JSON.stringify(sessionRecord), { expirationTtl: SESSION_TTL })
  return { token: session, address: derivedAddress, expiresAt, wallet: 'nimiq' }
}

export async function verifyStellarChallenge(
  env: Env,
  request: Request,
  raw: unknown,
): Promise<AuthResult | null> {
  if (await tooFastByKey(env, clientIp(request), 'auth-verify', 8)) return null
  if (typeof raw !== 'object' || raw === null) return null
  const body = raw as Record<string, unknown>
  const address = normalizeStellarAddress(body.address)
  const challenge = typeof body.challenge === 'string' ? body.challenge.trim().slice(0, 64) : ''
  const signature = stellarSignature(body.signature)
  if (!address || !/^[a-z0-9]{24}$/i.test(challenge) || !signature) return null

  const record = await env.CAIRN.get<AuthChallengeRecord>(challengeKey(challenge), 'json')
  if (!record || record.used || record.expiresAt <= Date.now()) return null
  if (record.wallet !== 'stellar' || record.address !== address) return null
  const ip = clientIp(request)
  if (record.ip !== 'unknown' && ip !== 'unknown' && record.ip !== ip) return null

  let publicKey: Uint8Array
  try {
    publicKey = new Uint8Array(StrKey.decodeEd25519PublicKey(address))
  } catch {
    return null
  }
  try {
    const valid = await verifyAsync(signature, stellarSignedMessageHash(record.message), publicKey)
    if (!valid) return null
  } catch {
    return null
  }

  record.used = true
  await env.CAIRN.put(challengeKey(challenge), JSON.stringify(record), { expirationTtl: CHALLENGE_TTL })

  const session = token(48)
  const expiresAt = Date.now() + SESSION_TTL * 1000
  const sessionRecord: SessionRecord = { address, createdAt: Date.now(), expiresAt, wallet: 'stellar' }
  await env.CAIRN.put(sessionKey(session), JSON.stringify(sessionRecord), { expirationTtl: SESSION_TTL })
  return { token: session, address, expiresAt, wallet: 'stellar' }
}

export interface AuthSession {
  token: string
  address: string
  wallet: WalletKind
}

export async function requireSession(env: Env, request: Request): Promise<AuthSession | null> {
  const header = request.headers.get('authorization') ?? ''
  const match = /^Bearer ([a-z0-9]{32,96})$/i.exec(header.trim())
  if (!match) return null
  const value = match[1]
  if (!value) return null
  const record = await env.CAIRN.get<SessionRecord>(sessionKey(value), 'json')
  if (!record || record.expiresAt <= Date.now()) return null
  return { token: value, address: record.address, wallet: record.wallet === 'stellar' ? 'stellar' : 'nimiq' }
}
