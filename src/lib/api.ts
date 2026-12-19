/**
 * Typed client for the Cairn Worker.
 *
 * In production one Cloudflare Worker serves both the static app and `/api/*`,
 * so requests are same-origin and no base URL is needed. During `vite dev` the
 * Worker isn't there — set `VITE_API_BASE` to a `wrangler dev` URL to talk to
 * it, or leave it unset and the caller falls back to the offline stub generator
 * in `lib/stub.ts`.
 */
import type {
  BuildPlanDraft,
  FlowStep,
  Plan,
  PlanChanges,
  PlanInput,
  PublicBuildPlan,
  Prd,
  RealityCheckItem,
} from './plan'

export interface GenerateResult {
  prd: Prd
  flow: FlowStep[]
  build: BuildPlanDraft
  realityCheck: RealityCheckItem[]
  /** Present only for legacy payment responses. New planning is free. */
  credits?: CreditState
}

export interface CreditState {
  paid: number
  total: number
}

export interface PriceQuote {
  priceLuna: number
  plans: number
  payTo: string
}

export interface CreditsResult {
  credits: CreditState
  price: PriceQuote | null
}

export interface RedeemResult {
  credits: CreditState
  granted: number
}

export interface ShareResult {
  shareId: string
  /** Absolute URL for the read only snapshot. */
  url: string
}

export interface SharedPlanResult {
  plan: Plan
}

export interface AuthChallenge {
  challenge: string
  message: string
  expiresAt: number
}

export interface AuthResult {
  token: string
  address: string
  expiresAt: number
  /** Which wallet proved this session. Old sessions may omit it. */
  wallet?: 'nimiq' | 'stellar'
}

export interface UsageSummary {
  updatedAt: number
  verifiedWallets: number
  activatedWallets: number
  repeatWallets: number
  activeToday: number
  active7Days: number
  plansGenerated: number
  planRefinements: number
  sharesCreated: number
  teamWorkspaces: number
  teamParticipants: number
  teamActions: number
  rewardsConfirmed: number
  rewardedLuna: number
  escrowRewardsFunded: number
  escrowProofsSubmitted: number
  escrowRewardsReleased: number
  escrowUsdcReleased: string
  sources: Array<{ source: string; wallets: number }>
}

export type TeamRole = 'viewer' | 'editor'

export interface TeamMember {
  address: string
  role: TeamRole
  createdAt: number
}

export type TeamAccess = 'owner' | TeamRole

export interface TeamActivity {
  id: string
  address: string
  action: 'updated' | 'assigned' | 'submitted' | 'approved' | 'returned' | 'rewarded'
  taskId?: string
  taskText?: string
  detail?: string
  createdAt: number
}

/** Compact protected data used to build the cross-route wallet inbox. */
export interface TeamInboxTeam {
  teamId: string
  planId: string
  name: string
  role: TeamAccess
  updatedAt: number
  build: PublicBuildPlan
  activity: TeamActivity[]
}

/** Protected team state. Only the public Track projection is returned. */
export interface TeamResult {
  teamId: string
  planId: string
  name: string
  owner: string
  role: TeamAccess
  members: TeamMember[]
  build: PublicBuildPlan
  revision: number
  updatedAt: number
  inviteUrl: string
  activity: TeamActivity[]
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
  ownerFunding: boolean
}

export interface PublicEscrowTask {
  contractId: string
  escrowTaskId: string
  teamId: string
  teamName: string
  taskId: string
  taskText: string
  milestoneTitle: string
  amountUsdc: string
  tokenAddress: string
  status: 'funded' | 'proof_submitted' | 'released' | 'refunded'
  openBounty: boolean
  workerAddress?: string
  ownerAddress?: string
  proofHash?: string
  transactionHash: string
  proofTransactionHash?: string
  releaseTransactionHash?: string
  refundTransactionHash?: string
  claimDeadline?: number
  updatedAt: number
}

export interface DeliveryEntry {
  teamId: string
  teamName: string
  taskId: string
  taskText: string
  milestoneTitle: string
  workerAddress: string
  amountUsdc: string
  tokenAddress: string
  proofHash: string
  proofTransactionHash: string
  releaseTransactionHash: string
  escrowTaskId: string
  contractId: string
  releasedAt: number
}

export interface PublicHistory {
  kind: 'worker' | 'team'
  id: string
  deliveries: DeliveryEntry[]
  count: number
  totalUsdc: string
}

export interface RewardSuggestion {
  taskId: string
  taskText: string
  milestoneTitle: string
  suggestedUsdc: string
  mode: 'assigned' | 'open_bounty'
  reason: string
}

export interface EscrowTrustline {
  address: string
  token: string
  trusted: boolean
}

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

export interface ProofReceipt {
  teamId: string
  teamName: string
  taskId: string
  taskText: string
  milestoneTitle: string
  amountUsdc: string
  tokenAddress: string
  contractId: string
  escrowTaskId: string
  workerAddress: string
  ownerAddress?: string
  proofHash: string
  proofTransactionHash: string
  releaseTransactionHash: string
  claimDeadline?: number
  releasedAt?: number
  verified: boolean
  onChainStatus: string
  explorerBase: string
}

export type RefineAction =
  | 'cut_mvp_scope'
  | 'break_into_tasks'
  | 'find_missing_risks'
  | 'improve_acceptance_tests'
  | 'replan_from_progress'
  | 'custom'

export interface RefineRequest {
  address: string
  plan: Plan
  action: RefineAction
  question?: string
}

export interface RefineResult {
  /** Direct answer for a custom question, when requested. */
  answer?: string
  /** Short explanation of the proposed targeted changes. */
  explanation: string
  changes: PlanChanges
  /** Present only for legacy payment responses. New planning is free. */
  credits?: CreditState
}

/**
 * Error codes the server can return. Each maps to a distinct UI state, which is
 * why they are a closed set rather than free-text messages.
 */
export type ApiErrorCode =
  | 'payment_required'
  | 'payment_not_found'
  | 'payment_wrong_wallet'
  | 'rate_limited'
  | 'budget_exhausted'
  | 'invalid_request'
  | 'not_found'
  | 'generation_failed'
  | 'network'
  | 'auth_required'
  | 'forbidden'
  | 'conflict'
  | 'escrow_failed'
  | 'server'

export class ApiError extends Error {
  readonly code: ApiErrorCode
  readonly status: number
  readonly credits: CreditState | null
  readonly price: PriceQuote | null
  constructor(
    code: ApiErrorCode,
    message: string,
    status = 0,
    details: { credits?: CreditState; price?: PriceQuote | null } = {},
  ) {
    super(message)
    this.name = 'ApiError'
    this.code = code
    this.status = status
    this.credits = details.credits ?? null
    this.price = details.price ?? null
  }

  /** True when nothing reached the server — the only case a stub can cover. */
  get isOffline(): boolean {
    return this.code === 'network'
  }

  get needsPayment(): boolean {
    return this.code === 'payment_required'
  }
}

const BASE: string = (import.meta.env?.VITE_API_BASE as string | undefined)?.replace(/\/+$/, '') ?? ''

// Sessions are deliberately memory-only. A short-lived bearer token is safer
// here than a persistent cookie because the mini app has no account system and
// must not leave wallet authority in localStorage.
let authToken: string | null = null
let authAddress: string | null = null

function canonicalAddress(value: string): string {
  return value.replace(/\s+/g, '').toUpperCase()
}

export function setAuthToken(token: string, address: string): void {
  authToken = token
  authAddress = canonicalAddress(address)
}

export function clearAuthToken(): void {
  authToken = null
  authAddress = null
}

export function hasAuthToken(address: string): boolean {
  return Boolean(authToken && authAddress === canonicalAddress(address))
}

/** Generation can take a while; everything else should be quick. */
const TIMEOUT_MS = { generate: 60_000, payment: 20_000, team: 45_000, default: 15_000 }

interface ErrorBody {
  error?: string
  message?: string
  credits?: CreditState
  price?: PriceQuote | null
}

function isErrorCode(value: unknown): value is ApiErrorCode {
  return (
    typeof value === 'string' &&
    [
      'rate_limited',
      'payment_required',
      'payment_not_found',
      'payment_wrong_wallet',
      'budget_exhausted',
      'invalid_request',
      'not_found',
      'generation_failed',
      'network',
      'auth_required',
      'forbidden',
      'conflict',
      'escrow_failed',
      'server',
    ].includes(value)
  )
}

async function request<T>(
  path: string,
  init: RequestInit & { timeoutMs?: number; auth?: boolean } = {},
): Promise<T> {
  const { timeoutMs = TIMEOUT_MS.default, auth = false, ...options } = init

  if (auth && !authToken) throw new ApiError('auth_required', 'Sign in with your wallet first.', 401)

  // AbortSignal.timeout is not in every WebView; fall back to a manual controller.
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), timeoutMs)

  let response: Response
  try {
    response = await fetch(`${BASE}/api${path}`, {
      ...options,
      signal: controller.signal,
      headers: {
        'content-type': 'application/json',
        ...(authToken && auth ? { authorization: `Bearer ${authToken}` } : {}),
        ...options.headers,
      },
    })
  } catch (error) {
    // Network failure, CORS, or our own abort — indistinguishable and all offline.
    const aborted = error instanceof DOMException && error.name === 'AbortError'
    throw new ApiError('network', aborted ? 'That took too long.' : 'Could not reach Cairn.')
  } finally {
    clearTimeout(timer)
  }

  if (response.ok) {
    try {
      return (await response.json()) as T
    } catch {
      throw new ApiError('server', 'Cairn sent back something unreadable.', response.status)
    }
  }

  let body: ErrorBody = {}
  try {
    body = (await response.json()) as ErrorBody
  } catch {
    /* Non-JSON error body. The status is enough. */
  }

  const code: ApiErrorCode = isErrorCode(body.error)
    ? body.error
    : response.status === 404
      ? 'not_found'
      : response.status === 429
        ? 'rate_limited'
        : 'server'

  if (code === 'auth_required') clearAuthToken()

  throw new ApiError(code, body.message ?? 'Something went wrong.', response.status, {
    credits: body.credits,
    price: body.price,
  })
}

export interface GenerateRequest {
  /** The connected wallet is used only to authenticate the request. */
  address: string
  input: PlanInput
}

/** Generate a plan after a signed Nimiq wallet session. Planning is free. */
export function generatePlan(body: GenerateRequest): Promise<GenerateResult> {
  return request<GenerateResult>('/generate', {
    method: 'POST',
    body: JSON.stringify(body),
    timeoutMs: TIMEOUT_MS.generate,
    auth: true,
  })
}

export function getAuthChallenge(address?: string): Promise<AuthChallenge> {
  if (!address) return request<AuthChallenge>('/auth/challenge')
  const params = new URLSearchParams({ address })
  return request<AuthChallenge>(`/auth/challenge?${params.toString()}`)
}

export function verifyAuth(body: {
  address: string
  challenge: string
  publicKey: string
  signature: string
  source?: string
}): Promise<AuthResult> {
  return request<AuthResult>('/auth/verify', {
    method: 'POST',
    body: JSON.stringify(body),
  })
}

/** Request a sign in message for a Stellar wallet address. */
export function getStellarAuthChallenge(address: string): Promise<AuthChallenge> {
  const params = new URLSearchParams({ address })
  return request<AuthChallenge>(`/auth/stellar/challenge?${params.toString()}`)
}

/** Verify a SEP-53 Stellar wallet signature and create a short lived session. */
export function verifyStellarAuth(body: {
  address: string
  challenge: string
  signature: string
  source?: string
}): Promise<AuthResult> {
  return request<AuthResult>('/auth/stellar/verify', {
    method: 'POST',
    body: JSON.stringify(body),
  })
}

/** Public aggregate evidence. It contains no addresses, hashes, or project data. */
export function getUsageSummary(): Promise<UsageSummary> {
  return request<UsageSummary>('/usage')
}

export function getCredits(): Promise<CreditsResult> {
  return request<CreditsResult>('/credits', { auth: true })
}

export function redeemPayment(address: string, receipt?: string): Promise<RedeemResult> {
  return request<RedeemResult>('/redeem', {
    method: 'POST',
    body: JSON.stringify({ address, ...(receipt ? { receipt } : {}) }),
    timeoutMs: TIMEOUT_MS.payment,
    auth: true,
  })
}

/** Publish a read-only snapshot. Explicit user action — never automatic. */
export function sharePlan(address: string, plan: Plan): Promise<ShareResult> {
  return request<ShareResult>('/share', {
    method: 'POST',
    body: JSON.stringify({ address, plan }),
    auth: true,
  })
}

export function getSharedPlan(shareId: string): Promise<SharedPlanResult> {
  return request<SharedPlanResult>(`/share/${encodeURIComponent(shareId)}`)
}

export function revokeSharedPlan(shareId: string): Promise<{ revoked: true }> {
  return request<{ revoked: true }>(`/share/${encodeURIComponent(shareId)}`, { method: 'DELETE', auth: true })
}

/** Run a targeted planner action after wallet authentication. Refinement is free. */
export function refinePlan(body: RefineRequest): Promise<RefineResult> {
  return request<RefineResult>('/refine', {
    method: 'POST',
    body: JSON.stringify(body),
    timeoutMs: TIMEOUT_MS.generate,
    auth: true,
  })
}

/** Create or recover the owner's protected team workspace for a plan. */
export function createTeam(body: {
  planId: string
  name: string
  build: PublicBuildPlan
}): Promise<TeamResult> {
  return request<TeamResult>('/team', {
    method: 'POST',
    body: JSON.stringify(body),
    auth: true,
  })
}

/** Discover every current team for the authenticated wallet. */
export async function listTeams(): Promise<TeamInboxTeam[]> {
  const result = await request<{ teams: TeamInboxTeam[] }>('/team', { auth: true })
  return result.teams
}

/** Read a protected team. The wallet session determines access and role. */
export function getTeam(teamId: string): Promise<TeamResult> {
  return request<TeamResult>(`/team/${encodeURIComponent(teamId)}`, { auth: true })
}

export function addTeamMember(teamId: string, address: string, role: TeamRole): Promise<TeamResult> {
  return request<TeamResult>(`/team/${encodeURIComponent(teamId)}/members`, {
    method: 'POST',
    body: JSON.stringify({ address, role }),
    auth: true,
  })
}

export function updateTeamMember(teamId: string, address: string, role: TeamRole): Promise<TeamResult> {
  return request<TeamResult>(`/team/${encodeURIComponent(teamId)}/members/${encodeURIComponent(address)}`, {
    method: 'PATCH',
    body: JSON.stringify({ role }),
    auth: true,
  })
}

export function removeTeamMember(teamId: string, address: string): Promise<TeamResult> {
  return request<TeamResult>(`/team/${encodeURIComponent(teamId)}/members/${encodeURIComponent(address)}`, {
    method: 'DELETE',
    auth: true,
  })
}

export function updateTeamTask(teamId: string, taskId: string, body: {
  operation: 'assign' | 'submit' | 'approve' | 'return' | 'refund' | 'claim' | 'claim-bounty'
  assignee?: string
  note?: string
  workerAddress?: string
  signedXdr?: string
  preparedHash?: string
  signedAction?: 'approve' | 'cancel'
}): Promise<TeamResult> {
  return request<TeamResult>(`/team/${encodeURIComponent(teamId)}/tasks/${encodeURIComponent(taskId)}`, {
    method: 'PATCH',
    body: JSON.stringify(body),
    timeoutMs: TIMEOUT_MS.team,
    auth: true,
  })
}

/** Update only the public Track projection. `revision` prevents stale writes. */
export function updateTeamTracker(
  teamId: string,
  build: PublicBuildPlan,
  revision: number,
): Promise<TeamResult> {
  return request<TeamResult>(`/team/${encodeURIComponent(teamId)}/tracker`, {
    method: 'PUT',
    body: JSON.stringify({ build, revision }),
    auth: true,
  })
}

/** Fund a USDC escrow task on Stellar for an approved teammate. */
export function recordTeamReward(teamId: string, body: {
  taskId: string
  recipient: string
  workerAddress?: string
  amountUsdc: string
  tokenAddress?: string
  ownerAddress?: string
  bounty?: boolean
  revision: number
  signedXdr?: string
  preparedHash?: string
}): Promise<TeamResult> {
  return request<TeamResult>(`/team/${encodeURIComponent(teamId)}/rewards`, {
    method: 'POST',
    body: JSON.stringify(body),
    timeoutMs: TIMEOUT_MS.team,
    auth: true,
  })
}

/** Prepare a funding transaction for the owner's Freighter wallet to sign. */
export function prepareTeamReward(teamId: string, body: {
  taskId: string
  recipient: string
  workerAddress?: string
  amountUsdc: string
  tokenAddress?: string
  ownerAddress: string
  bounty?: boolean
  revision: number
}): Promise<{ xdr: string; hash: string; token: string }> {
  return request<{ xdr: string; hash: string; token: string }>(`/team/${encodeURIComponent(teamId)}/rewards/prepare`, {
    method: 'POST',
    body: JSON.stringify(body),
    timeoutMs: TIMEOUT_MS.team,
    auth: true,
  })
}

/** Ask the AI planner to suggest a reward and mode for every unfunded task. */
export function suggestTeamRewards(teamId: string): Promise<{ suggestions: RewardSuggestion[] }> {
  return request<{ suggestions: RewardSuggestion[] }>(`/team/${encodeURIComponent(teamId)}/rewards/suggest`, {
    method: 'POST',
    body: JSON.stringify({}),
    timeoutMs: TIMEOUT_MS.generate,
    auth: true,
  })
}

/** Public list of escrow tasks for the escrow status page. */
export function getEscrowTasks(): Promise<{ tasks: PublicEscrowTask[] }> {
  return request<{ tasks: PublicEscrowTask[] }>('/escrow/tasks')
}

/** Public builder or team delivery history built from released proof receipts. */
export function getPublicHistory(scope: 'worker' | 'team', id: string): Promise<PublicHistory> {
  return request<PublicHistory>(`/history/${scope}/${encodeURIComponent(id)}`)
}

export function deleteTeamWorkspace(teamId: string): Promise<{ deleted: true }> {
  return request<{ deleted: true }>(`/team/${encodeURIComponent(teamId)}`, { method: 'DELETE', auth: true })
}

/** Read Cairn's escrow operator balance so the app can warn before funding fails. */
export function getEscrowStatus(): Promise<EscrowStatus> {
  return request<EscrowStatus>('/escrow/status', { auth: true })
}

/** Check whether a Stellar wallet has a trustline for the reward token before funding. */
export function checkEscrowTrustline(address: string, token?: string): Promise<EscrowTrustline> {
  const params = new URLSearchParams({ address })
  if (token) params.set('token', token)
  return request<EscrowTrustline>(`/escrow/trustline?${params.toString()}`, { auth: true })
}

/** On testnet, add free XLM with Friendbot and send 10 test USDC when the trustline exists. */
export function getTestFunds(address: string): Promise<TestFundsResult> {
  return request<TestFundsResult>('/escrow/test-funds', {
    method: 'POST',
    body: JSON.stringify({ address }),
    auth: true,
  })
}

/** Prepare an approval or refund transaction for the user's own Stellar wallet to sign. */
export function prepareTeamEscrowAction(teamId: string, taskId: string, body: {
  operation: 'approve' | 'refund'
  stellarAddress: string
}): Promise<{ xdr: string; hash: string }> {
  return request<{ xdr: string; hash: string }>(`/team/${encodeURIComponent(teamId)}/tasks/${encodeURIComponent(taskId)}/prepare`, {
    method: 'POST',
    body: JSON.stringify(body),
    timeoutMs: TIMEOUT_MS.team,
    auth: true,
  })
}

/** Public proof receipt for a released escrow reward. */
export function getProofReceipt(teamId: string, taskId: string): Promise<ProofReceipt> {
  return request<ProofReceipt>(`/proof/${encodeURIComponent(teamId)}/${encodeURIComponent(taskId)}`)
}
