/**
 * Stellar USDC escrow client for Cairn task rewards.
 *
 * Cairn users sign in with Nimiq wallets and cannot sign Stellar transactions.
 * The Worker therefore runs one Stellar service account (`STELLAR_ESCROW_SECRET`)
 * as the escrow operator. The Worker checks the signed Cairn session and team
 * role before it calls the contract. See contracts/task-escrow/README.md.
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

function configOf(env: Env): EscrowConfig {
  const rpcUrl = (env.STELLAR_RPC_URL ?? '').trim()
  const contractId = (env.STELLAR_ESCROW_CONTRACT ?? '').trim()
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

type ScVal = ReturnType<typeof nativeToScVal>

async function invoke(env: Env, fnName: string, args: ScVal[]): Promise<{ hash: string; value: unknown }> {
  const config = configOf(env)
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

    for (let attempt = 0; attempt < TX_POLL_ATTEMPTS; attempt += 1) {
      await new Promise((resolve) => setTimeout(resolve, TX_POLL_MS))
      const result = await server.getTransaction(sent.hash)
      if (result.status === rpc.Api.GetTransactionStatus.SUCCESS) {
        const completed = result as unknown as { returnValue?: ScVal }
        const returnValue = completed.returnValue
        return {
          hash: sent.hash,
          value: returnValue ? scValToNative(returnValue) : null,
        }
      }
      if (result.status === rpc.Api.GetTransactionStatus.FAILED) {
        throw new EscrowError(`The escrow ${fnName} transaction failed on Stellar.`)
      }
    }
    throw new EscrowError(`The escrow ${fnName} transaction is still pending. Try again shortly.`, 504)
  } catch (error) {
    if (error instanceof EscrowError) throw error
    throw new EscrowError('Could not reach the Stellar network. Try again shortly.')
  }
}

/** Fund a new escrow task. Moves USDC from the operator into the contract. */
export async function createEscrowTask(
  env: Env,
  input: { worker: string; stroops: string },
): Promise<{ escrowTaskId: string; transactionHash: string; contractId: string }> {
  if (!isValidStellarAddress(input.worker)) {
    throw new EscrowError('Enter a valid Stellar worker address.', 400)
  }
  if (!/^\d+$/.test(input.stroops) || BigInt(input.stroops) <= 0n) {
    throw new EscrowError('Enter a valid USDC amount.', 400)
  }
  const config = configOf(env)
  const result = await invoke(env, 'create_task', [
    Address.fromString(input.worker).toScVal(),
    nativeToScVal(BigInt(input.stroops), { type: 'i128' }),
  ])
  return {
    escrowTaskId: String(result.value),
    transactionHash: result.hash,
    contractId: config.contractId,
  }
}

/** Record the SHA-256 proof hash for a funded escrow task. */
export async function submitEscrowProof(
  env: Env,
  escrowTaskId: string,
  proofHash: string,
): Promise<{ transactionHash: string }> {
  if (!/^\d{1,20}$/.test(escrowTaskId)) throw new EscrowError('The escrow task ID is invalid.', 400)
  if (!/^[0-9a-f]{64}$/.test(proofHash)) throw new EscrowError('The proof hash is invalid.', 400)
  const result = await invoke(env, 'submit_proof', [
    nativeToScVal(BigInt(escrowTaskId), { type: 'u64' }),
    nativeToScVal(hexBytes(proofHash), { type: 'bytes' }),
  ])
  return { transactionHash: result.hash }
}

/** Approve a recorded proof. Releases the USDC reward to the worker. */
export async function approveEscrowTask(
  env: Env,
  escrowTaskId: string,
): Promise<{ transactionHash: string }> {
  if (!/^\d{1,20}$/.test(escrowTaskId)) throw new EscrowError('The escrow task ID is invalid.', 400)
  const result = await invoke(env, 'approve', [nativeToScVal(BigInt(escrowTaskId), { type: 'u64' })])
  return { transactionHash: result.hash }
}

/** Cancel a funded task with no proof. Refunds the operator. */
export async function cancelEscrowTask(
  env: Env,
  escrowTaskId: string,
): Promise<{ transactionHash: string }> {
  if (!/^\d{1,20}$/.test(escrowTaskId)) throw new EscrowError('The escrow task ID is invalid.', 400)
  const result = await invoke(env, 'cancel', [nativeToScVal(BigInt(escrowTaskId), { type: 'u64' })])
  return { transactionHash: result.hash }
}
