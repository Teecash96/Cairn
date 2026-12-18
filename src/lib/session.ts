/**
 * Session state: are we inside Nimiq Pay, and whose wallet is this?
 *
 * Two runtime modes:
 *  - `nimiq`   — running in the Nimiq Pay WebView with native wallet identity.
 *  - `preview` — a normal browser. Production uses Nimiq Hub for wallet
 *                authentication. Only the local Vite preview uses
 *                the synthetic wallet and offline generator.
 *
 * Nothing here prompts at boot. The landing-page connect action selects the
 * wallet address. A protected action then signs a one-time challenge. Planning
 * never requires a payment. Direct teammate rewards use the same wallet bridge.
 */
import { computed, readonly, ref } from 'vue'
import { clearAuthToken, getAuthChallenge, getStellarAuthChallenge, hasAuthToken, setAuthToken, verifyAuth, verifyStellarAuth } from './api'
import { acquisitionSource } from './acquisition'
import { connectStellarWallet, signStellarMessage } from './stellar'
import {
  ProviderError,
  chooseAddressInBrowser,
  connectWallet,
  detectLanguage,
  getChainStatus,
  getProvider,
  isInsideNimiqPay,
  sendPayment,
  sendPaymentInBrowser,
  signMessage,
  signMessageInBrowser,
  type NimiqProvider,
} from './nimiq'

export type SessionMode = 'booting' | 'nimiq' | 'preview'

export interface SessionPayment {
  receipt: string
  sender: string
}

const mode = ref<SessionMode>('booting')
const address = ref<string | null>(null)
const connecting = ref(false)
const language = ref('en')
const blockHeight = ref<number | null>(null)
const consensus = ref(false)
const lastError = ref<string | null>(null)

/**
 * Browser Hub needs two user gestures: choose the address, then sign for it.
 * Keep the selected address in memory between those gestures so the challenge
 * cannot silently fall back to another Hub account.
 */
const browserSigner = ref<string | null>(null)

let provider: NimiqProvider | null = null
let bootPromise: Promise<void> | null = null

/** Synthetic address used in preview mode so the whole flow stays walkable. */
const PREVIEW_ADDRESS = 'NQ07 0000 0000 0000 0000 0000 0000 0000 PRVW'
const localPreview = Boolean(import.meta.env?.DEV) && !import.meta.env?.VITE_API_BASE

export function useSession() {
  async function boot(): Promise<void> {
    if (bootPromise) return bootPromise
    bootPromise = (async () => {
      language.value = detectLanguage()

      // A normal browser must never wait for the Mini App provider. Some
      // wallet extensions expose similarly named globals, so the synchronous
      // host check is the source of truth for choosing Nimiq Pay or Hub.
      if (!isInsideNimiqPay()) {
        mode.value = 'preview'
        return
      }

      try {
        provider = await getProvider()
        mode.value = 'nimiq'
        void refreshChain()
      } catch {
        // `init()` times out outside Nimiq Pay. Expected on desktop.
        mode.value = 'preview'
      }
    })()
    return bootPromise
  }

  async function refreshChain(): Promise<void> {
    if (!provider) return
    try {
      const status = await getChainStatus(provider)
      consensus.value = status.consensus
      blockHeight.value = status.blockHeight
    } catch {
      /* read-only, non-fatal */
    }
  }

  function isStellarAddress(value: string): boolean {
    return /^G[A-Z2-7]{55}$/.test(value.replace(/\s+/g, ''))
  }

  /** Returns the connected address, or null if the user declined. */
  async function connect(): Promise<string | null> {
    if (mode.value === 'booting') {
      // Keep the original tap's user activation in standalone browsers. Hub
      // must open its popup before the asynchronous provider probe finishes.
      if (isInsideNimiqPay()) await boot()
      else {
        mode.value = 'preview'
        void boot()
      }
    }

    // A mobile WebView can inject its native bridge after the first paint.
    if (mode.value === 'preview' && isInsideNimiqPay()) {
      bootPromise = null
      mode.value = 'booting'
      await boot()
    }

    if (address.value) return address.value
    lastError.value = null

    if (mode.value === 'preview' && localPreview) {
      address.value = PREVIEW_ADDRESS
      return address.value
    }
    if (mode.value === 'preview') {
      connecting.value = true
      try {
        const selected = await chooseAddressInBrowser()
        browserSigner.value = selected
        address.value = selected
        return selected
      } catch (error) {
        lastError.value =
          error instanceof ProviderError && error.isDenied
            ? 'Choose a wallet to continue.'
            : error instanceof Error
              ? error.message
              : 'Could not reach your wallet.'
        return null
      } finally {
        connecting.value = false
      }
    }
    if (!provider) return null

    connecting.value = true
    try {
      address.value = await connectWallet(provider)
      return address.value
    } catch (error) {
      lastError.value =
        error instanceof ProviderError && error.isDenied
          ? 'Connect your wallet to continue.'
          : error instanceof Error
            ? error.message
            : 'Could not reach your wallet.'
      return null
    } finally {
      connecting.value = false
    }
  }

  /** Establish a short lived server session by signing a one time challenge. */
  async function authenticate(minBalance?: number): Promise<string | null> {
    if (mode.value === 'booting') {
      // Preserve the click's user activation for Hub. The browser path does
      // not need the provider poll, and waiting for it would block the popup.
      if (isInsideNimiqPay()) await boot()
      else {
        mode.value = 'preview'
        void boot()
      }
    }
    if (localPreview) return connect()

    // A few mobile WebViews inject their host bridge after the first paint.
    // If boot classified that first paint as a browser, re-check on the user's
    // tap and switch to the native provider before opening a Hub popup.
    if (mode.value === 'preview' && isInsideNimiqPay()) {
      bootPromise = null
      mode.value = 'booting'
      await boot()
    }

    // A previous successful auth is enough. In browser mode the address is
    // already known from the Hub signer; in Pay mode it came from listAccounts.
    if (address.value && hasAuthToken(address.value)) return address.value

    // Stellar identities authenticate with a SEP-53 challenge instead of Nimiq.
    if (address.value && isStellarAddress(address.value)) {
      return await authenticateStellar()
    }

    try {
      const compact = (value: string): string => value.replace(/\s+/g, '').toUpperCase()

      if (mode.value === 'preview') {
        // Nimiq Hub is the standalone Chrome path. Choose the account in one
        // request, then sign the challenge for that exact address on the next
        // tap. Opening a second popup after an awaited Hub request is blocked
        // by modern browsers, so this explicit two-step flow is intentional.
        lastError.value = null
        const signer = browserSigner.value ?? address.value
        if (!signer) {
          const selected = await chooseAddressInBrowser(minBalance)
          browserSigner.value = selected
          address.value = selected
          lastError.value = 'Wallet selected. Tap the action again to verify it with Cairn.'
          return null
        }
        const challengePromise = getAuthChallenge(signer)
        const signed = await signMessageInBrowser(
          challengePromise.then((challenge) => challenge.message),
          signer,
        )
        if (compact(signed.address) !== compact(signer)) {
          throw new Error('The wallet returned a different address. Choose the funded account again.')
        }
        const challenge = await challengePromise
        if (hasAuthToken(signed.address)) {
          address.value = signed.address
          return signed.address
        }
        const result = await verifyAuth({
          address: signed.address,
          challenge: challenge.challenge,
          publicKey: signed.publicKey,
          signature: signed.signature,
          source: acquisitionSource(),
        })
        if (compact(result.address) !== compact(signed.address)) {
          throw new Error('The wallet session did not match the connected wallet.')
        }
        address.value = result.address
        setAuthToken(result.token, result.address)
        return result.address
      }

      const wallet = await connect()
      if (!wallet || !provider) return null
      if (hasAuthToken(wallet)) return wallet

      lastError.value = null
      const challenge = await getAuthChallenge(wallet)
      const signed = await signMessage(provider, challenge.message)
      const result = await verifyAuth({
        address: wallet,
        challenge: challenge.challenge,
        publicKey: signed.publicKey,
        signature: signed.signature,
        source: acquisitionSource(),
      })
      if (compact(result.address) !== compact(wallet)) {
        throw new Error('The wallet session did not match the connected wallet.')
      }
      address.value = result.address
      setAuthToken(result.token, result.address)
      return result.address
    } catch (error) {
      clearAuthToken()
      lastError.value =
        error instanceof ProviderError && error.isDenied
          ? 'Sign the Cairn message to continue.'
          : error instanceof Error
            ? error.message
            : 'Could not verify your wallet.'
      return null
    }
  }

  /** Connect a Stellar wallet as the Cairn identity. */
  async function connectStellar(): Promise<string | null> {
    if (mode.value === 'booting') {
      mode.value = 'preview'
      void boot()
    }
    if (address.value && isStellarAddress(address.value)) return address.value
    lastError.value = null
    connecting.value = true
    try {
      const selected = await connectStellarWallet()
      address.value = selected
      return selected
    } catch (error) {
      lastError.value = error instanceof Error ? error.message : 'Could not reach your wallet.'
      return null
    } finally {
      connecting.value = false
    }
  }

  /** Establish a short lived server session with a Stellar wallet. */
  async function authenticateStellar(): Promise<string | null> {
    if (mode.value === 'booting') {
      mode.value = 'preview'
      void boot()
    }
    if (localPreview) return connectStellar()
    if (address.value && hasAuthToken(address.value)) return address.value

    if (!address.value || !isStellarAddress(address.value)) {
      const connected = await connectStellar()
      if (!connected) return null
    }
    const signer = address.value
    if (!signer) return null

    const compact = (value: string): string => value.replace(/\s+/g, '').toUpperCase()
    try {
      lastError.value = null
      const challenge = await getStellarAuthChallenge(signer)
      console.debug('[Cairn Stellar debug] challenge message:', challenge.message)
      const signed = await signStellarMessage(challenge.message, { address: signer })
      console.debug('[Cairn Stellar debug] Freighter signer:', signed.signerAddress)
      console.debug('[Cairn Stellar debug] Freighter signature:', signed.signedMessage)
      if (compact(signed.signerAddress) !== compact(signer)) {
        throw new Error('The wallet returned a different address. Choose the funded account again.')
      }
      const result = await verifyStellarAuth({
        address: signed.signerAddress,
        challenge: challenge.challenge,
        signature: signed.signedMessage,
        source: acquisitionSource(),
      })
      if (compact(result.address) !== compact(signer)) {
        throw new Error('The wallet session did not match the connected wallet.')
      }
      address.value = result.address
      setAuthToken(result.token, result.address)
      return result.address
    } catch (error) {
      clearAuthToken()
      lastError.value = error instanceof Error ? error.message : 'Could not verify your wallet.'
      return null
    }
  }

  async function pay(recipient: string, valueLuna: number, note: string): Promise<SessionPayment | null> {
    if (mode.value === 'booting') await boot()
    lastError.value = null
    try {
      if (mode.value === 'nimiq' && provider) {
        const connected = await connectWallet(provider)
        const canonical = (value: string): string => value.replace(/\s+/g, '').toUpperCase()
        if (address.value && canonical(connected) !== canonical(address.value)) {
          throw new ProviderError('The connected wallet changed. Sign in again before paying.', 'WalletChanged')
        }
        return {
          receipt: await sendPayment(provider, recipient, valueLuna, note),
          sender: connected,
        }
      }
      if (mode.value === 'preview' && !localPreview) {
        return await sendPaymentInBrowser(recipient, valueLuna, note, address.value ?? undefined)
      }
      return null
    } catch (error) {
      lastError.value =
        error instanceof ProviderError && error.isDenied
          ? 'Payment cancelled.'
          : error instanceof Error
            ? error.message
            : 'Payment failed.'
      return null
    }
  }

  /** Clear the in memory wallet session so a different wallet can reconnect. */
  function disconnect(): void {
    clearAuthToken()
    address.value = null
    browserSigner.value = null
    lastError.value = null
  }

  return {
    mode: readonly(mode),
    address: readonly(address),
    connecting: readonly(connecting),
    language: readonly(language),
    blockHeight: readonly(blockHeight),
    consensus: readonly(consensus),
    lastError,
    isConnected: computed(() => address.value !== null),
    isPreview: computed(() => mode.value === 'preview'),
    boot,
    connect,
    connectStellar,
    authenticate,
    authenticateStellar,
    pay,
    disconnect,
    refreshChain,
  }
}
