/**
 * Minimal Freighter browser-wallet bridge for optional user-signed escrow
 * actions. No package import is needed for the desktop extension: Freighter
 * injects its API object. Cairn falls back to its Worker operator signer
 * when no wallet is connected.
 */

export const TESTNET_PASSPHRASE = 'Test SDF Network ; September 2015'
export const TESTNET_CHAIN = 'stellar:testnet'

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
  const win = window as unknown as { freighterApi?: FreighterApi; freighter?: FreighterApi; stellar?: FreighterApi }
  return win.freighterApi ?? win.freighter ?? win.stellar ?? null
}

function walletConnectProjectId(): string {
  if (typeof import.meta === 'undefined') return ''
  const env = (import.meta as { env?: Record<string, string | undefined> }).env
  return env?.VITE_WALLETCONNECT_PROJECT_ID ?? ''
}

export function walletConnectConfigured(): boolean {
  return walletConnectProjectId() !== ''
}

export function stellarWalletAvailable(): boolean {
  return api() !== null || walletConnectConfigured()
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

function messageOf(error: unknown): string {
  if (error instanceof Error) return error.message
  if (typeof error === 'string') return error
  return 'Something went wrong.'
}

function addressOf(value: unknown): string | null {
  if (typeof value === 'string') return /^G[A-Z2-7]{55}$/.test(value) ? value : null
  if (typeof value === 'object' && value !== null && 'address' in value) {
    const address = (value as { address?: unknown }).address
    return typeof address === 'string' && /^G[A-Z2-7]{55}$/.test(address) ? address : null
  }
  return null
}

function isStellarAddress(value: string): boolean {
  return /^G[A-Z2-7]{55}$/.test(value)
}

let wcInitPromise: Promise<{ provider: any; modal: any } | null> | null = null
let wcAddress: string | null = null

async function initWalletConnect(): Promise<{ provider: any; modal: any } | null> {
  const projectId = walletConnectProjectId()
  if (!projectId || typeof window === 'undefined') return null
  if (wcInitPromise) return wcInitPromise
  wcInitPromise = (async () => {
    try {
      const { UniversalProvider } = await import('@walletconnect/universal-provider')
      const { createAppKit } = await import('@reown/appkit/core')
      const { mainnet } = await import('@reown/appkit/networks')
      const provider = await UniversalProvider.init({
        projectId,
        metadata: {
          name: 'Cairn',
          description: 'Cairn Stellar wallet sign-in',
          url: window.location.origin,
          icons: [],
        },
      })
      const modal = createAppKit({
        projectId,
        networks: [mainnet],
        universalProvider: provider as any,
        manualWCControl: true,
      })
      return { provider, modal }
    } catch (error) {
      wcInitPromise = null
      throw error
    }
  })()
  return wcInitPromise
}

/** Ask Freighter for the user's Stellar address. Returns null when declined. */
export async function connectStellarWallet(): Promise<string> {
  const wallet = api()
  if (wallet) {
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

  const wc = await initWalletConnect()
  if (!wc) {
    throw new Error('Freighter is not installed in this browser. Install the Freighter extension, then try again.')
  }
  try {
    wc.modal.open()
    const session = await wc.provider.connect({
      namespaces: {
        stellar: {
          methods: ['stellar_signXDR', 'stellar_signAndSubmitXDR', 'stellar_signMessage', 'stellar_signAuthEntry'],
          chains: [TESTNET_CHAIN],
          events: ['accountsChanged'],
        },
      },
    })
    wc.modal.close()
    const account = session?.namespaces?.stellar?.accounts?.[0]
    const address = typeof account === 'string' ? account.split(':')[2] : null
    if (!address || !isStellarAddress(address)) {
      throw new Error('WalletConnect did not return a Stellar address.')
    }
    wcAddress = address
    return address
  } catch (error) {
    try {
      wc.modal.close()
    } catch {
      // Ignore close errors.
    }
    throw new Error(messageOf(error))
  }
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
  if (wallet) {
    if (!wallet.signMessage) {
      throw new Error('Freighter is not available to sign this message.')
    }
    const raw = await wallet.signMessage(message, options)
    if (raw && typeof raw === 'object') {
      if (raw.error) {
        throw new Error(errorText(raw.error) ?? 'Freighter rejected the signature.')
      }
      if (typeof raw.signedMessage === 'string' && typeof raw.signerAddress === 'string') {
        return { signedMessage: raw.signedMessage, signerAddress: raw.signerAddress }
      }
    }
    throw new Error('Freighter did not return a signed message.')
  }

  const wc = await initWalletConnect()
  if (!wc) {
    throw new Error('Freighter is not installed in this browser. Install the Freighter extension, then try again.')
  }
  if (!wcAddress || !wc.provider.session) {
    await connectStellarWallet()
  }
  if (options?.address && wcAddress && options.address !== wcAddress) {
    throw new Error('Wallet address mismatch.')
  }
  try {
    const result = await wc.provider.request(
      {
        method: 'stellar_signMessage',
        params: { message },
      },
      TESTNET_CHAIN,
    )
    const signature = result?.signature
    if (typeof signature !== 'string') {
      throw new Error('WalletConnect did not return a signed message.')
    }
    return { signedMessage: signature, signerAddress: wcAddress as string }
  } catch (error) {
    throw new Error(messageOf(error))
  }
}

/** Sign a prepared transaction XDR with the connected Stellar wallet. */
export async function signStellarTransaction(xdr: string, address: string): Promise<string> {
  const wallet = api()
  if (wallet?.signTransaction) {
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

  const wc = await initWalletConnect()
  if (!wc) {
    throw new Error('Freighter is not available to sign this Stellar transaction.')
  }
  if (!wcAddress || !wc.provider.session) {
    await connectStellarWallet()
  }
  if (wcAddress && wcAddress !== address) {
    throw new Error('Wallet address mismatch.')
  }
  try {
    const result = await wc.provider.request(
      {
        method: 'stellar_signXDR',
        params: { xdr },
      },
      TESTNET_CHAIN,
    )
    const signed = result?.signedXDR
    if (typeof signed !== 'string') {
      throw new Error('WalletConnect did not return a signed transaction.')
    }
    return signed
  } catch (error) {
    throw new Error(messageOf(error))
  }
}
