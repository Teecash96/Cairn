/**
 * Stellar escrow client for Cairn task rewards.
 *
 * Cairn users sign in with Nimiq wallets. The Worker runs one Stellar service
 * account (`STELLAR_ESCROW_SECRET`) as the escrow operator, so Cairn works
 * without a Stellar key. Users can also connect a Stellar wallet (Freighter):
 * the Worker prepares an unsigned approval or refund, the user signs it, and
 * the Worker submits it. The contract checks the task owner's signature.
 *
 * The Worker never trusts a client-supplied transaction hash. Each function
 * here submits the transaction itself and returns the hash from Stellar RPC.
 */
import {
  Address,
  BASE_FEE,
  Contract,
  Keypair,
  Networks,
  StrKey,
  TransactionBuilder,
  nativeToScVal,
  scValToNative,
  rpc,
} from '@stellar/stellar-sdk'
import type { Env } from './types'

const USDC_DECIMALS = 7
const USDC_SCALE = 10n ** BigInt(USDC_DECIMALS)
const MAX_USDC_WHOLE = 1_000_000n
const TX_POLL_ATTEMPTS = 15
const TX_POLL_MS = 1_500
/** After proof, an inactive owner can be bypassed by the worker after 14 days. */
export const DEFAULT_CLAIM_DAYS = 14
const CLAIM_DAY_SECONDS = 24 * 60 * 60
/** Warn and block funding when the operator holds less than 10 USDC. */
const LOW_BALANCE_STROOPS = 10n * USDC_SCALE
const PREPARED_TTL = 600

export class EscrowError extends Error {
  readonly status: number

  constructor(message: string, status = 502) {
    super(message)
    this.name = 'EscrowError'
    this.status = status
  }
}

interface EscrowConfig {
  rpcUrl: string
  contractId: string
  keypair: Keypair
  networkPassphrase: string
}

function configOf(env: Env, contractOverride?: string): EscrowConfig {
  const rpcUrl = (env.STELLAR_RPC_URL ?? '').trim()
  const contractId = (contractOverride ?? env.STELLAR_ESCROW_CONTRACT ?? '').trim()
  const secret = (env.STELLAR_ESCROW_SECRET ?? '').trim()
  const networkPassphrase = (env.STELLAR_NETWORK_PASSPHRASE ?? '').trim() || Networks.TESTNET
  if (!rpcUrl || !contractId || !secret) {
    throw new EscrowError('The Stellar escrow is not configured on the Worker.', 503)
  }
  if (!StrKey.isValidContract(contractId)) {
    throw new EscrowError('The Stellar escrow contract address is invalid.', 503)
  }
  let keypair: Keypair
  try {
    keypair = Keypair.fromSecret(secret)
  } catch {
    throw new EscrowError('The Stellar escrow signer is invalid.', 503)
  }
  return { rpcUrl, contractId, keypair, networkPassphrase }
}

export function escrowConfigured(env: Env): boolean {
  try {
    configOf(env)
    return true
  } catch {
    return false
  }
}

/** True for a Stellar account address (G...) or contract address (C...). */
export function isValidStellarAddress(value: unknown): value is string {
  return typeof value === 'string'
    && (StrKey.isValidEd25519PublicKey(value) || StrKey.isValidContract(value))
}

/**
 * Parse a USDC amount typed by the owner into stroops (the token's smallest unit).
 * Accepts "25", "25.5", or a number with up to 7 decimals.
 */
export function parseUsdc(value: unknown): { stroops: string; usdc: string } | null {
  if (typeof value !== 'string' && typeof value !== 'number') return null
  const text = String(value).trim()
  if (!/^\d{1,9}(?:\.\d{1,7})?$/.test(text)) return null
  const [whole, fraction = ''] = text.split('.')
  const stroops = BigInt(whole as string) * USDC_SCALE + BigInt((fraction + '0000000').slice(0, USDC_DECIMALS))
  if (stroops <= 0n || stroops > MAX_USDC_WHOLE * USDC_SCALE) return null
  const normalizedWhole = BigInt(whole as string).toString()
  const normalizedFraction = fraction.replace(/0+$/, '')
  return {
    stroops: stroops.toString(),
    usdc: normalizedFraction ? `${normalizedWhole}.${normalizedFraction}` : normalizedWhole,
  }
}

/** Format a smallest-unit integer as a token amount with 7 decimals. */
export function formatStroops(value: bigint | string): string {
  const stroops = typeof value === 'bigint' ? value : BigInt(value)
  const whole = stroops / USDC_SCALE
  const fraction = (stroops % USDC_SCALE).toString().padStart(USDC_DECIMALS, '0').replace(/0+$/, '')
  return fraction ? `${whole}.${fraction}` : whole.toString()
}

/** SHA-256 of the completion note, as 64 lowercase hex characters. */
export async function proofHashHex(note: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(note))
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, '0')).join('')
}

function hexBytes(value: string): Uint8Array {
  const bytes = new Uint8Array(value.length / 2)
  for (let index = 0; index < bytes.length; index += 1) {
    bytes[index] = Number.parseInt(value.slice(index * 2, index * 2 + 2), 16)
  }
  return bytes
}

function bytesToHex(value: Uint8Array): string {
  return Array.from(value, (byte) => byte.toString(16).padStart(2, '0')).join('')
}

type ScVal = ReturnType<typeof nativeToScVal>

function assertEscrowTaskId(escrowTaskId: string): void {
  if (!/^\d{1,20}$/.test(escrowTaskId)) throw new EscrowError('The escrow task ID is invalid.', 400)
}

async function pollTransaction(server: rpc.Server, hash: string, fnName: string): Promise<{ hash: string; value: unknown }> {
  for (let attempt = 0; attempt < TX_POLL_ATTEMPTS; attempt += 1) {
    await new Promise((resolve) => setTimeout(resolve, TX_POLL_MS))
    const result = await server.getTransaction(hash)
    if (result.status === rpc.Api.GetTransactionStatus.SUCCESS) {
      const completed = result as unknown as { returnValue?: ScVal }
      const returnValue = completed.returnValue
      return {
        hash,
        value: returnValue ? scValToNative(returnValue) : null,
      }
    }
    if (result.status === rpc.Api.GetTransactionStatus.FAILED) {
      throw new EscrowError(`The escrow ${fnName} transaction failed on Stellar.`)
    }
  }
  throw new EscrowError(`The escrow ${fnName} transaction is still pending. Try again shortly.`, 504)
}

async function invoke(env: Env, fnName: string, args: ScVal[], contractOverride?: string): Promise<{ hash: string; value: unknown }> {
  const config = configOf(env, contractOverride)
  const server = new rpc.Server(config.rpcUrl)
  const contract = new Contract(config.contractId)

  try {
    const account = await server.getAccount(config.keypair.publicKey())
    const transaction = new TransactionBuilder(account, {
      fee: BASE_FEE,
      networkPassphrase: config.networkPassphrase,
    })
      .addOperation(contract.call(fnName, ...args))
      .setTimeout(30)
      .build()
    const prepared = await server.prepareTransaction(transaction)
    prepared.sign(config.keypair)
    const sent = await server.sendTransaction(prepared)
    if (sent.status === 'ERROR') {
      throw new EscrowError(`Stellar rejected the escrow ${fnName} transaction.`)
    }

    return await pollTransaction(server, sent.hash, fnName)
  } catch (error) {
    throw escrowRpcFailure(error)
  }
}

/** Turn common Stellar simulation failures into clear messages for people. */
export function escrowRpcFailure(error: unknown): EscrowError {
  if (error instanceof EscrowError) return error
  const message = error instanceof Error ? error.message : String(error)
  if (/trustline|Error\(Contract, #13\)/i.test(message)) {
    return new EscrowError('The worker Stellar wallet cannot receive this token yet. Add a trustline for the reward asset in that wallet, then try again.', 409)
  }
  if (/Error\(Contract, #10\)/.test(message)) {
    return new EscrowError('The escrow could not move the reward token. Check the token balance and try again.', 409)
  }
  if (/Error\(Contract, #5\)/.test(message)) {
    return new EscrowError('The escrow task is not in the right state for that action. Refresh and try again.', 409)
  }
  return new EscrowError('Could not reach the Stellar network. Try again shortly.')
}

async function simulate(
  env: Env,
  contractAddress: string,
  fnName: string,
  args: ScVal[],
): Promise<unknown> {
  const config = configOf(env)
  const server = new rpc.Server(config.rpcUrl)
  const contract = new Contract(contractAddress)

  try {
    const account = await server.getAccount(config.keypair.publicKey())
    const transaction = new TransactionBuilder(account, {
      fee: BASE_FEE,
      networkPassphrase: config.networkPassphrase,
    })
      .addOperation(contract.call(fnName, ...args))
      .setTimeout(30)
      .build()
    const result = await server.simulateTransaction(transaction) as unknown as {
      result?: { retval?: ScVal }
      error?: string
    }
    if (!result.result) {
      const missing = /not found|missing|does not exist/i.test(result.error ?? '')
      throw new EscrowError(
        missing ? 'The escrow task does not exist on Stellar.' : 'Could not read the escrow state from Stellar.',
        missing ? 404 : 502,
      )
    }
    return result.result.retval ? scValToNative(result.result.retval) : null
  } catch (error) {
    if (error instanceof EscrowError) throw error
    throw new EscrowError('Could not reach the Stellar network. Try again shortly.')
  }
}

async function defaultTokenAddress(env: Env, contractOverride?: string): Promise<string> {
  const config = configOf(env, contractOverride)
  const value = await simulate(env, config.contractId, 'token', [])
  if (!isValidStellarAddress(value) || !value.startsWith('C')) {
    throw new EscrowError('The escrow token address is invalid.', 503)
  }
  return value
}

/** True when a simulated token transfer failed because the recipient has no trustline. */
export function simulationMissingTrustline(result: { result?: unknown; error?: string }): boolean {
  return !result.result && /trustline|Error\(Contract, #13\)/i.test(result.error ?? '')
}

export interface EscrowTrustline {
  address: string
  token: string
  trusted: boolean
}

/**
 * Check whether a Stellar wallet can receive a reward token before any escrow
 * transaction. Uses a simulated token transfer of one smallest unit; it moves no
 * funds.
 */
export async function checkEscrowTrustline(
  env: Env,
  input: { address: string; token?: string; contractId?: string },
): Promise<EscrowTrustline> {
  const address = typeof input.address === 'string' ? input.address.trim() : ''
  if (!isValidStellarAddress(address) || !address.startsWith('G')) {
    throw new EscrowError('Enter a valid Stellar worker address.', 400)
  }
  const tokenInput = typeof input.token === 'string' ? input.token.trim() : ''
  if (tokenInput && (!isValidStellarAddress(tokenInput) || !tokenInput.startsWith('C'))) {
    throw new EscrowError('Enter a valid Stellar token contract address.', 400)
  }
  const config = configOf(env, input.contractId)
  const token = tokenInput || await defaultTokenAddress(env, input.contractId)
  const operator = config.keypair.publicKey()
  const server = new rpc.Server(config.rpcUrl)
  const contract = new Contract(token)
  try {
    const account = await server.getAccount(operator)
    const transaction = new TransactionBuilder(account, {
      fee: BASE_FEE,
      networkPassphrase: config.networkPassphrase,
    })
      .addOperation(contract.call(
        'transfer',
        Address.fromString(operator).toScVal(),
        Address.fromString(address).toScVal(),
        nativeToScVal(1n, { type: 'i128' }),
      ))
      .setTimeout(30)
      .build()
    const result = await server.simulateTransaction(transaction) as unknown as {
      result?: { retval?: ScVal }
      error?: string
    }
    if (result.result) return { address, token, trusted: true }
    if (simulationMissingTrustline(result)) return { address, token, trusted: false }
    throw new EscrowError('Could not check the teammate’s token trustline on Stellar. Try again shortly.', 502)
  } catch (error) {
    if (error instanceof EscrowError) throw error
    const detail = error instanceof Error ? error.message : String(error)
    if (/trustline|Error\(Contract, #13\)/i.test(detail)) return { address, token, trusted: false }
    throw new EscrowError('Could not reach the Stellar network. Try again shortly.')
  }
}

/** Fund a new escrow task. Moves the reward token from the operator into the contract. */
export async function createEscrowTask(
  env: Env,
  input: {
    worker?: string
    stroops: string
    token?: string
    owner?: string
    bounty?: boolean
  },
): Promise<{ escrowTaskId: string; transactionHash: string; contractId: string; token: string }> {
  if (!/^\d+$/.test(input.stroops) || BigInt(input.stroops) <= 0n) {
    throw new EscrowError('Enter a valid USDC amount.', 400)
  }
  const config = configOf(env)
  const amount = nativeToScVal(BigInt(input.stroops), { type: 'i128' })
  const tokenInput = input.token?.trim() ?? ''
  if (tokenInput && (!isValidStellarAddress(tokenInput) || !tokenInput.startsWith('C'))) {
    throw new EscrowError('Enter a valid Stellar token contract address.', 400)
  }
  const worker = input.worker ?? ''
  const owner = input.owner?.trim() ?? ''
  if (!input.bounty) {
    if (!isValidStellarAddress(worker) || !worker.startsWith('G')) {
      throw new EscrowError('Enter a valid Stellar worker address.', 400)
    }
    if (owner && (!isValidStellarAddress(owner) || !owner.startsWith('G'))) {
      throw new EscrowError('Enter a valid Stellar wallet for the task owner.', 400)
    }
  }
  const token = tokenInput || await defaultTokenAddress(env)

  let result: { hash: string; value: unknown }
  if (input.bounty) {
    result = await invoke(env, 'create_bounty', [
      amount,
      Address.fromString(token).toScVal(),
    ])
  } else if (owner) {
    result = await invoke(env, 'create_task_for_owner', [
      Address.fromString(owner).toScVal(),
      Address.fromString(worker).toScVal(),
      amount,
      Address.fromString(token).toScVal(),
    ])
  } else if (tokenInput) {
    result = await invoke(env, 'create_task_for', [
      Address.fromString(worker).toScVal(),
      amount,
      Address.fromString(token).toScVal(),
    ])
  } else {
    result = await invoke(env, 'create_task', [
      Address.fromString(worker).toScVal(),
      amount,
    ])
  }
  return {
    escrowTaskId: String(result.value),
    transactionHash: result.hash,
    contractId: config.contractId,
    token,
  }
}

/** Assign a worker to an open bounty before a proof is recorded. */
export async function setEscrowWorker(
  env: Env,
  escrowTaskId: string,
  worker: string,
  contractId?: string,
): Promise<{ transactionHash: string }> {
  assertEscrowTaskId(escrowTaskId)
  if (!isValidStellarAddress(worker) || !worker.startsWith('G')) {
    throw new EscrowError('Enter a valid Stellar worker address.', 400)
  }
  const result = await invoke(env, 'set_worker', [
    nativeToScVal(BigInt(escrowTaskId), { type: 'u64' }),
    Address.fromString(worker).toScVal(),
  ], contractId)
  return { transactionHash: result.hash }
}

/** Record the SHA-256 proof hash and claim deadline for a funded escrow task. */
export async function submitEscrowProof(
  env: Env,
  escrowTaskId: string,
  proofHash: string,
  claimDeadline?: number,
  contractId?: string,
): Promise<{ transactionHash: string; claimDeadline: number }> {
  assertEscrowTaskId(escrowTaskId)
  if (!/^[0-9a-f]{64}$/.test(proofHash)) throw new EscrowError('The proof hash is invalid.', 400)
  const deadline = claimDeadline ?? Math.floor(Date.now() / 1000) + DEFAULT_CLAIM_DAYS * CLAIM_DAY_SECONDS
  if (!Number.isSafeInteger(deadline) || deadline < 0) throw new EscrowError('The claim deadline is invalid.', 400)
  const result = await invoke(env, 'submit_proof', [
    nativeToScVal(BigInt(escrowTaskId), { type: 'u64' }),
    nativeToScVal(hexBytes(proofHash), { type: 'bytes' }),
    nativeToScVal(BigInt(deadline), { type: 'u64' }),
  ], contractId)
  return { transactionHash: result.hash, claimDeadline: deadline }
}

/** Approve a recorded proof. Releases the reward to the worker. Operator-signed. */
export async function approveEscrowTask(
  env: Env,
  escrowTaskId: string,
  contractId?: string,
): Promise<{ transactionHash: string }> {
  assertEscrowTaskId(escrowTaskId)
  const result = await invoke(env, 'approve', [nativeToScVal(BigInt(escrowTaskId), { type: 'u64' })], contractId)
  return { transactionHash: result.hash }
}

/** Cancel a funded task with no proof. Refunds the funder. Operator-signed. */
export async function cancelEscrowTask(
  env: Env,
  escrowTaskId: string,
  contractId?: string,
): Promise<{ transactionHash: string }> {
  assertEscrowTaskId(escrowTaskId)
  const result = await invoke(env, 'cancel', [nativeToScVal(BigInt(escrowTaskId), { type: 'u64' })], contractId)
  return { transactionHash: result.hash }
}

/** Claim a reward for the recorded worker after the claim deadline. */
export async function claimEscrowTask(
  env: Env,
  escrowTaskId: string,
  contractId?: string,
): Promise<{ transactionHash: string }> {
  assertEscrowTaskId(escrowTaskId)
  const result = await invoke(env, 'claim', [nativeToScVal(BigInt(escrowTaskId), { type: 'u64' })], contractId)
  return { transactionHash: result.hash }
}

/**
 * Submit a read call that extends a task entry TTL. The contract extends the
 * TTL when get_task loads the task, and a real transaction persists it.
 */
export async function refreshEscrowTask(
  env: Env,
  escrowTaskId: string,
  contractId?: string,
): Promise<{ transactionHash: string }> {
  assertEscrowTaskId(escrowTaskId)
  const result = await invoke(env, 'get_task', [nativeToScVal(BigInt(escrowTaskId), { type: 'u64' })], contractId)
  return { transactionHash: result.hash }
}

export interface EscrowStatus {
  configured: true
  network: string
  contractId: string
  operator: string
  token: string
  balanceStroops: string
  balanceUsdc: string
  low: boolean
  minBalanceUsdc: string
  /** True when the deployed contract can pull rewards from an owner's wallet. */
  ownerFunding: boolean
}

/** Read the operator token balance so the app can warn before a reward fails. */
export async function readEscrowStatus(env: Env): Promise<EscrowStatus> {
  const config = configOf(env)
  const token = await defaultTokenAddress(env)
  const operator = config.keypair.publicKey()
  const rawBalance = await simulate(env, token, 'balance', [Address.fromString(operator).toScVal()])
  let balance: bigint
  try {
    balance = typeof rawBalance === 'bigint' ? rawBalance : BigInt(String(rawBalance))
  } catch {
    throw new EscrowError('Could not read the escrow operator balance.', 502)
  }
  return {
    configured: true,
    network: config.networkPassphrase === Networks.TESTNET ? 'testnet' : 'custom',
    contractId: config.contractId,
    operator,
    token,
    balanceStroops: balance.toString(),
    balanceUsdc: formatStroops(balance),
    low: balance < LOW_BALANCE_STROOPS,
    minBalanceUsdc: formatStroops(LOW_BALANCE_STROOPS),
    ownerFunding: env.STELLAR_OWNER_FUNDING_READY === '1',
  }
}

export interface OnChainTask {
  owner: string
  funder: string
  worker: string | null
  amountStroops: string
  token: string
  proofHash: string | null
  status: string
  claimDeadline: number
}

function nativeString(value: unknown): string {
  return typeof value === 'string' ? value : value == null ? '' : String(value)
}

function nativeHex(value: unknown): string | null {
  if (value == null) return null
  if (typeof value === 'string') return /^[0-9a-f]{64}$/i.test(value) ? value.toLowerCase() : null
  if (value instanceof Uint8Array) {
    return Array.from(value, (byte) => byte.toString(16).padStart(2, '0')).join('')
  }
  if (Array.isArray(value) && value.every((item) => typeof item === 'number')) {
    return value.map((item) => (item as number).toString(16).padStart(2, '0')).join('')
  }
  return null
}

function statusName(value: unknown): string {
  if (typeof value === 'string') return value
  if (typeof value === 'number') {
    return ['Funded', 'ProofSubmitted', 'Released', 'Refunded'][value] ?? String(value)
  }
  if (Array.isArray(value)) return statusName(value[0])
  if (typeof value === 'object' && value !== null) {
    const raw = value as Record<string, unknown>
    if (typeof raw.tag === 'string') return raw.tag
    if (typeof raw.value === 'string') return raw.value
    if (raw.value) return statusName(raw.value)
  }
  return 'Unknown'
}

/** Read one escrow task from Stellar and decode its fields for receipt checks. */
export async function readEscrowTask(env: Env, escrowTaskId: string, contractId?: string): Promise<OnChainTask> {
  assertEscrowTaskId(escrowTaskId)
  const config = configOf(env, contractId)
  const raw = await simulate(env, config.contractId, 'get_task', [
    nativeToScVal(BigInt(escrowTaskId), { type: 'u64' }),
  ]) as Record<string, unknown> | null
  if (!raw || typeof raw !== 'object') throw new EscrowError('Could not read the escrow task.', 502)
  const workerRaw = raw.worker
  const worker = workerRaw == null ? null : nativeString(workerRaw)
  const deadlineRaw = raw.claim_deadline ?? raw.claimDeadline
  const deadline = typeof deadlineRaw === 'number' || typeof deadlineRaw === 'bigint'
    ? Number(deadlineRaw)
    : Number(nativeString(deadlineRaw) || '0')
  return {
    owner: nativeString(raw.owner),
    funder: nativeString(raw.funder),
    worker,
    amountStroops: nativeString(raw.amount),
    token: nativeString(raw.token),
    proofHash: nativeHex(raw.proof_hash ?? raw.proofHash),
    status: statusName(raw.status),
    claimDeadline: Number.isFinite(deadline) ? deadline : 0,
  }
}

export type EscrowPreparedAction = 'approve' | 'cancel' | 'create_task_from_owner' | 'create_bounty_from_owner'

export interface PreparedEscrowAction {
  xdr: string
  hash: string
  action: EscrowPreparedAction
  escrowTaskId?: string
  actor: string
  createdAt: number
  /** Contract this action was prepared for. Bound to the signed transaction. */
  contractId: string
  /** Present for owner-funded task creation. */
  token?: string
  bounty?: boolean
  amountStroops?: string
  worker?: string
}

/**
 * Build an unsigned approval or refund transaction with the user's Stellar
 * wallet as the source account. The returned XDR is signed by the wallet, then
 * passed to `submitSignedEscrowAction`.
 */
export async function prepareEscrowAction(
  env: Env,
  input: { action: 'approve' | 'cancel'; escrowTaskId: string; actor: string; contractId?: string },
): Promise<{ xdr: string; hash: string }> {
  assertEscrowTaskId(input.escrowTaskId)
  if (input.action !== 'approve' && input.action !== 'cancel') {
    throw new EscrowError('The escrow action is invalid.', 400)
  }
  if (!isValidStellarAddress(input.actor) || !input.actor.startsWith('G')) {
    throw new EscrowError('Connect a valid Stellar wallet first.', 400)
  }
  const config = configOf(env, input.contractId)
  const server = new rpc.Server(config.rpcUrl)
  const contract = new Contract(config.contractId)

  try {
    let account
    try {
      account = await server.getAccount(input.actor)
    } catch {
      throw new EscrowError(
        'The connected Stellar wallet is not active on testnet. Add a little testnet XLM for fees, then try again.',
        400,
      )
    }
    const transaction = new TransactionBuilder(account, {
      fee: BASE_FEE,
      networkPassphrase: config.networkPassphrase,
    })
      .addOperation(contract.call(input.action, nativeToScVal(BigInt(input.escrowTaskId), { type: 'u64' })))
      .setTimeout(30)
      .build()
    const prepared = await server.prepareTransaction(transaction)
    const hash = bytesToHex(prepared.hash())
    const record: PreparedEscrowAction = {
      xdr: prepared.toXDR(),
      hash,
      action: input.action,
      escrowTaskId: input.escrowTaskId,
      actor: input.actor,
      createdAt: Date.now(),
      contractId: config.contractId,
    }
    await env.CAIRN.put(`escrow:prepare:${hash}`, JSON.stringify(record), { expirationTtl: PREPARED_TTL })
    return { xdr: prepared.toXDR(), hash }
  } catch (error) {
    if (error instanceof EscrowError) throw error
    throw new EscrowError('Could not prepare the Stellar action. Try again shortly.')
  }
}

/**
 * Submit an approval or refund signed by the user's Stellar wallet. The
 * transaction must match a prepared record from this Worker.
 */
export async function submitSignedEscrowAction(
  env: Env,
  input: { action: 'approve' | 'cancel'; escrowTaskId: string; hash: string; signedXdr: string; contractId?: string },
): Promise<{ transactionHash: string }> {
  assertEscrowTaskId(input.escrowTaskId)
  if (!/^[0-9a-f]{64}$/i.test(input.hash)) throw new EscrowError('The prepared transaction hash is invalid.', 400)
  if (typeof input.signedXdr !== 'string' || input.signedXdr.length < 20 || input.signedXdr.length > 100_000) {
    throw new EscrowError('The signed Stellar transaction is invalid.', 400)
  }
  const config = configOf(env, input.contractId)
  const key = `escrow:prepare:${input.hash.toLowerCase()}`
  const record = await env.CAIRN.get<PreparedEscrowAction>(key, 'json')
  if (
    !record
    || record.action !== input.action
    || record.escrowTaskId !== input.escrowTaskId
    || record.contractId !== config.contractId
  ) {
    throw new EscrowError('That Stellar action expired or does not match. Prepare it again.', 409)
  }
  try {
    const tx = TransactionBuilder.fromXDR(input.signedXdr, config.networkPassphrase)
    const hash = bytesToHex(tx.hash())
    if (hash !== record.hash.toLowerCase()) {
      throw new EscrowError('The signed Stellar transaction does not match the prepared action.', 400)
    }
    const source = (tx as unknown as { source?: string }).source
    if (source && source !== record.actor) {
      throw new EscrowError('Sign the prepared Stellar transaction with the connected wallet.', 400)
    }
    const server = new rpc.Server(config.rpcUrl)
    const sent = await server.sendTransaction(tx)
    if (sent.status === 'ERROR') {
      throw new EscrowError('Stellar rejected the signed escrow transaction.')
    }
    const completed = await pollTransaction(server, sent.hash, input.action)
    await env.CAIRN.delete(key)
    return { transactionHash: completed.hash }
  } catch (error) {
    if (error instanceof EscrowError) throw error
    throw new EscrowError('Could not submit the signed Stellar transaction.')
  }
}

/**
 * Build an unsigned funding transaction owned by the team owner's Stellar
 * wallet. The contract pulls the reward token from that wallet into escrow.
 * The transaction must be signed in Freighter and submitted through
 * `submitSignedEscrowFunding`.
 */
export async function prepareEscrowFunding(
  env: Env,
  input: {
    owner: string
    stroops: string
    token?: string
    worker?: string
    bounty?: boolean
  },
): Promise<{ xdr: string; hash: string; token: string }> {
  const owner = input.owner.trim()
  if (!isValidStellarAddress(owner) || !owner.startsWith('G')) {
    throw new EscrowError('Connect a valid Stellar wallet first.', 400)
  }
  if (!/^\d+$/.test(input.stroops) || BigInt(input.stroops) <= 0n) {
    throw new EscrowError('Enter a valid USDC amount.', 400)
  }
  const tokenInput = input.token?.trim() ?? ''
  if (tokenInput && (!isValidStellarAddress(tokenInput) || !tokenInput.startsWith('C'))) {
    throw new EscrowError('Enter a valid Stellar token contract address.', 400)
  }
  const worker = input.worker?.trim() ?? ''
  if (!input.bounty && (!isValidStellarAddress(worker) || !worker.startsWith('G'))) {
    throw new EscrowError('Enter a valid Stellar worker address.', 400)
  }
  const config = configOf(env)
  if (env.STELLAR_OWNER_FUNDING_READY !== '1') {
    throw new EscrowError('Owner-funded escrow is not enabled on this Worker yet. Use the service signer or update the escrow contract first.', 503)
  }
  const token = tokenInput || await defaultTokenAddress(env)
  const server = new rpc.Server(config.rpcUrl)
  const contract = new Contract(config.contractId)
  const action: EscrowPreparedAction = input.bounty ? 'create_bounty_from_owner' : 'create_task_from_owner'

  try {
    let account
    try {
      account = await server.getAccount(owner)
    } catch {
      throw new EscrowError(
        'The connected Stellar wallet is not active on testnet. Add a little testnet XLM for fees, then try again.',
        400,
      )
    }
    const args = input.bounty
      ? [
          Address.fromString(owner).toScVal(),
          nativeToScVal(BigInt(input.stroops), { type: 'i128' }),
          Address.fromString(token).toScVal(),
        ]
      : [
          Address.fromString(owner).toScVal(),
          Address.fromString(worker).toScVal(),
          nativeToScVal(BigInt(input.stroops), { type: 'i128' }),
          Address.fromString(token).toScVal(),
        ]
    const transaction = new TransactionBuilder(account, {
      fee: BASE_FEE,
      networkPassphrase: config.networkPassphrase,
    })
      .addOperation(contract.call(action, ...args))
      .setTimeout(30)
      .build()
    const prepared = await server.prepareTransaction(transaction)
    const hash = bytesToHex(prepared.hash())
    const record: PreparedEscrowAction = {
      xdr: prepared.toXDR(),
      hash,
      action,
      actor: owner,
      createdAt: Date.now(),
      contractId: config.contractId,
      token,
      bounty: Boolean(input.bounty),
      amountStroops: input.stroops,
      worker: input.bounty ? '' : worker,
    }
    await env.CAIRN.put(`escrow:prepare:${hash}`, JSON.stringify(record), { expirationTtl: PREPARED_TTL })
    return { xdr: prepared.toXDR(), hash, token }
  } catch (error) {
    if (error instanceof EscrowError) throw error
    const detail = error instanceof Error ? error.message : String(error)
    if (/trustline|Error\(Contract, #13\)/i.test(detail)) {
      throw new EscrowError('The connected Stellar wallet cannot send this token yet. Add a trustline for the reward asset and enough token balance in Freighter, then try again.', 409)
    }
    if (/Error\(Contract, #10\)/.test(detail)) {
      throw new EscrowError('The connected Stellar wallet does not have enough of this token for the reward. Add testnet tokens in Freighter, then try again.', 409)
    }
    throw new EscrowError('Could not prepare the Stellar funding transaction. Check your token balance and try again.')
  }
}

/** Submit a funding transaction signed by the owner's Stellar wallet. */
export async function submitSignedEscrowFunding(
  env: Env,
  input: {
    hash: string
    signedXdr: string
    owner: string
    amountStroops: string
    worker?: string
    token?: string
    bounty?: boolean
  },
): Promise<{ escrowTaskId: string; transactionHash: string; contractId: string; token: string }> {
  if (!/^[0-9a-f]{64}$/i.test(input.hash)) throw new EscrowError('The prepared transaction hash is invalid.', 400)
  if (typeof input.signedXdr !== 'string' || input.signedXdr.length < 20 || input.signedXdr.length > 100_000) {
    throw new EscrowError('The signed Stellar transaction is invalid.', 400)
  }
  const config = configOf(env)
  const key = `escrow:prepare:${input.hash.toLowerCase()}`
  const record = await env.CAIRN.get<PreparedEscrowAction>(key, 'json')
  const expectedAction = input.bounty ? 'create_bounty_from_owner' : 'create_task_from_owner'
  if (
    !record
    || record.action !== expectedAction
    || !record.token
    || record.contractId !== config.contractId
    || record.actor !== input.owner
    || record.amountStroops !== input.amountStroops
    || (record.worker ?? '') !== (input.worker ?? '')
    || Boolean(record.bounty) !== Boolean(input.bounty)
    || (input.token ? record.token !== input.token : false)
  ) {
    throw new EscrowError('That Stellar funding action expired or does not match. Prepare it again.', 409)
  }
  try {
    const tx = TransactionBuilder.fromXDR(input.signedXdr, config.networkPassphrase)
    const hash = bytesToHex(tx.hash())
    if (hash !== record.hash.toLowerCase()) {
      throw new EscrowError('The signed Stellar transaction does not match the prepared funding action.', 400)
    }
    const source = (tx as unknown as { source?: string }).source
    if (source && source !== record.actor) {
      throw new EscrowError('Sign the prepared Stellar transaction with the connected wallet.', 400)
    }
    const server = new rpc.Server(config.rpcUrl)
    const sent = await server.sendTransaction(tx)
    if (sent.status === 'ERROR') {
      throw new EscrowError('Stellar rejected the signed escrow funding transaction.')
    }
    const completed = await pollTransaction(server, sent.hash, record.action)
    await env.CAIRN.delete(key)
    return {
      escrowTaskId: String(completed.value),
      transactionHash: completed.hash,
      contractId: config.contractId,
      token: record.token,
    }
  } catch (error) {
    if (error instanceof EscrowError) throw error
    throw new EscrowError('Could not submit the signed Stellar funding transaction.')
  }
}

const TEST_FUNDS_STROOPS = 100_000_000n
const TEST_FUNDS_USDC = '10'

export interface TestFundsResult {
  address: string
  network: 'testnet'
  xlmFunded: boolean
  trustline: boolean
  usdcSent: boolean
  amountUsdc: string
  transactionHash?: string
  message: string
}

/**
 * On Stellar testnet, add free XLM with Friendbot when the account is missing,
 * then send a small test USDC amount when the wallet already has a trustline.
 * Mainnet is refused so this helper can never send real funds.
 */
export async function getTestFunds(env: Env, addressValue: string): Promise<TestFundsResult> {
  const address = typeof addressValue === 'string' ? addressValue.trim() : ''
  if (!isValidStellarAddress(address) || !address.startsWith('G')) {
    throw new EscrowError('Enter a valid Stellar address.', 400)
  }
  const config = configOf(env)
  if (config.networkPassphrase !== Networks.TESTNET) {
    throw new EscrowError('Test funds are only available on Stellar testnet.', 403)
  }
  const server = new rpc.Server(config.rpcUrl)
  let xlmFunded = false
  let exists = true
  try {
    await server.getAccount(address)
  } catch (error) {
    const detail = error instanceof Error ? error.message : String(error)
    if (/not found|does not exist|404/i.test(detail)) exists = false
    else throw new EscrowError('Could not reach the Stellar network. Try again shortly.', 502)
  }
  if (!exists) {
    try {
      const response = await fetch(`https://friendbot.stellar.org?addr=${encodeURIComponent(address)}`)
      if (!response.ok) throw new Error('Friendbot failed')
    } catch {
      throw new EscrowError('Could not get testnet XLM from Friendbot. Try again shortly.', 502)
    }
    xlmFunded = true
    for (let attempt = 0; attempt < 6; attempt += 1) {
      try {
        await server.getAccount(address)
        break
      } catch {
        await new Promise((resolve) => setTimeout(resolve, 1_000))
      }
    }
  }
  const trustline = await checkEscrowTrustline(env, { address })
  if (!trustline.trusted) {
    return {
      address,
      network: 'testnet',
      xlmFunded,
      trustline: false,
      usdcSent: false,
      amountUsdc: TEST_FUNDS_USDC,
      message: xlmFunded
        ? 'Testnet XLM added. Add the test USDC trustline in Freighter, then click Get test funds again.'
        : 'Add the test USDC trustline in Freighter, then click Get test funds again.',
    }
  }
  try {
    const token = await defaultTokenAddress(env)
    const operator = config.keypair.publicKey()
    const sent = await invoke(env, 'transfer', [
      Address.fromString(operator).toScVal(),
      Address.fromString(address).toScVal(),
      nativeToScVal(TEST_FUNDS_STROOPS, { type: 'i128' }),
    ], token)
    return {
      address,
      network: 'testnet',
      xlmFunded,
      trustline: true,
      usdcSent: true,
      amountUsdc: TEST_FUNDS_USDC,
      transactionHash: sent.hash,
      message: `Sent ${TEST_FUNDS_USDC} test USDC to your Stellar wallet.`,
    }
  } catch (error) {
    if (error instanceof EscrowError) throw error
    throw new EscrowError('Could not send test USDC. Check the operator balance and try again.', 502)
  }
}
