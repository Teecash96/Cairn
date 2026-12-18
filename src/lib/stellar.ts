/**
 * Minimal Freighter browser-wallet bridge for optional user-signed escrow
 * actions. No package import is needed: Freighter injects its API object.
 * Cairn falls back to its Worker operator signer when no wallet is connected.
 */

export const TESTNET_PASSPHRASE = 'Test SDF Network ; September 2015'

interface FreighterResult<T> {
  address?: T
  error?: string | { message?: string }
}

interface FreighterApi {
  isConnected?: () => Promise<boolean | { isConnected?: boolean; error?: unknown }>
  requestAccess?: () => Promise<string | FreighterResult<string>>
  getAddress?: () => Promise<string | FreighterResult<string>>
  signTransaction?: (
    xdr: string,
    options?: { address?: string; networkPassphrase?: string },
  ) => Promise<string | { signedTxXdr?: string; error?: string | { message?: string } }>
  signMessage?: (
    message: string,
    options?: { address?: string; networkPassphrase?: string },
  ) => Promise<{ signedMessage?: string | null; signerAddress?: string; error?: string | { message?: string } }>
}

function api(): FreighterApi | null {
  if (typeof window === 'undefined') return null
  const win = window as unknown as { freighterApi?: FreighterApi; freighter?: FreighterApi }
  return win.freighterApi ?? win.freighter ?? null
}

export function stellarWalletAvailable(): boolean {
  return api() !== null
}

function errorText(value: unknown): string | null {
  if (!value) return null
  if (typeof value === 'string') return value
  if (typeof value === 'object' && value !== null && 'message' in value) {
    const message = (value as { message?: unknown }).message
    return typeof message === 'string' ? message : 'The Stellar wallet returned an error.'
  }
  return 'The Stellar wallet returned an error.'
}

function addressOf(value: unknown): string | null {
  if (typeof value === 'string') return /^G[A-Z2-7]{55}$/.test(value) ? value : null
  if (typeof value === 'object' && value !== null && 'address' in value) {
    const address = (value as { address?: unknown }).address
    return typeof address === 'string' && /^G[A-Z2-7]{55}$/.test(address) ? address : null
  }
  return null
}

/** Ask Freighter for the user's Stellar address. Returns null when declined. */
export async function connectStellarWallet(): Promise<string> {
  const wallet = api()
  if (!wallet) {
    throw new Error('Freighter is not installed in this browser. Install the Freighter extension, then try again.')
  }
  if (wallet.isConnected) {
    const connected = await wallet.isConnected()
    const ok = typeof connected === 'boolean' ? connected : connected.isConnected === true
    if (!ok) throw new Error('Open Freighter and unlock your Stellar wallet first.')
  }
  const raw = wallet.requestAccess
    ? await wallet.requestAccess()
    : wallet.getAddress
      ? await wallet.getAddress()
      : null
  if (typeof raw === 'object' && raw !== null && 'error' in raw) {
    const message = errorText((raw as { error?: unknown }).error)
    if (message) throw new Error(message)
  }
  const address = addressOf(raw)
  if (!address) throw new Error('Freighter did not return a Stellar address.')
  return address
}

function toBase64(value: unknown): string | null {
  if (typeof value === 'string') return value
  if (value instanceof Uint8Array) {
    let binary = ''
    for (const byte of value) binary += String.fromCharCode(byte)
    return btoa(binary)
  }
  if (value instanceof ArrayBuffer) return toBase64(new Uint8Array(value))
  return null
}

/** Result of Freighter's SEP-53 message signing. */
export interface StellarSignedMessage {
  signedMessage: string
  signerAddress: string
}

/** Sign an arbitrary message with the connected Stellar wallet (SEP-53). */
export async function signStellarMessage(
  message: string,
  options?: { address?: string; networkPassphrase?: string },
): Promise<StellarSignedMessage> {
  const wallet = api()
  if (!wallet) {
    throw new Error('Freighter is not installed in this browser. Install the Freighter extension, then try again.')
  }
  if (!wallet.signMessage) {
    throw new Error('Freighter is not available to sign this message.')
  }
  const raw = await wallet.signMessage(message, options) as unknown
  if (raw && typeof raw === 'object') {
    const record = raw as Record<string, unknown>
    if (record.error) {
      throw new Error(errorText(record.error) ?? 'Freighter rejected the signature.')
    }
    const signedValue =
      record.signedMessage ?? record.signature ?? record.signedBlob ?? record.signedMessageBase64
    const signerValue =
      record.signerAddress ?? record.address ?? record.signer ?? record.publicKey
    const signedMessage = toBase64(signedValue)
    const signerAddress = typeof signerValue === 'string' ? signerValue : null
    if (signedMessage && signerAddress) {
      return { signedMessage, signerAddress }
    }
  }
  if (typeof raw === 'string') {
    const signerAddress = options?.address
    if (signerAddress) return { signedMessage: raw, signerAddress }
  }
  throw new Error('Freighter did not return a signed message.')
}

/** Sign a prepared transaction XDR with the connected Stellar wallet. */
export async function signStellarTransaction(xdr: string, address: string): Promise<string> {
  const wallet = api()
  if (!wallet?.signTransaction) {
    throw new Error('Freighter is not available to sign this Stellar transaction.')
  }
  const raw = await wallet.signTransaction(xdr, {
    address,
    networkPassphrase: TESTNET_PASSPHRASE,
  })
  if (typeof raw === 'string') return raw
  if (raw && typeof raw === 'object') {
    if ('error' in raw && raw.error) {
      throw new Error(errorText(raw.error) ?? 'Freighter rejected the signature.')
    }
    if (typeof raw.signedTxXdr === 'string') return raw.signedTxXdr
  }
  throw new Error('Freighter did not return a signed transaction.')
}
