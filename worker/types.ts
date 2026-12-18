/**
 * The Worker's environment, and the shapes it exchanges with the client.
 *
 * ---------------------------------------------------------------------------
 * These domain types are DUPLICATED from `src/lib/plan.ts` (Plan, Prd, FlowStep,
 * PlanInput) and `src/lib/api.ts` (ApiErrorCode and the
 * result shapes). They are copied rather than imported because those files are
 * typed against the DOM — localStorage, Crypto, Intl — and a Worker project must
 * not have DOM globals in scope.
 *
 * There is no compiler check tying the two copies together. If you change a
 * shape, change it in both places.
 * ---------------------------------------------------------------------------
 */

export interface Env {
  /** Shares, wallet sessions, team records, rate limits, and budget counters. */
  CAIRN: KVNamespace
  CREDIT_LEDGER: DurableObjectNamespace
  TEAM_COORDINATOR?: DurableObjectNamespace
  /** Privacy-safe aggregate product usage. Raw wallet addresses never persist here. */
  USAGE_LEDGER?: DurableObjectNamespace
  /** Explicit cutover gate; legacy KV must be frozen before enabling. */
  CREDIT_LEDGER_READY?: string
  /** The built app. Used for static asset fallback. */
  ASSETS: Fetcher

  /** Encrypted secret binding. Never in the repo. */
  GEMINI_API_KEY: string
  GEMINI_MODEL?: string

  PAY_TO: string
  PRICE_LUNA: string
  PLANS_PER_PAYMENT: string
  NIMIQ_RPC_URL: string
  DEV_TRUST_PAYMENTS?: string

  /** Stellar Soroban RPC URL for the task reward escrow. */
  STELLAR_RPC_URL?: string
  /** Deployed task escrow contract ID (C...). */
  STELLAR_ESCROW_CONTRACT?: string
  /** Secret key of the escrow operator account. Encrypted secret, never in the repo. */
  STELLAR_ESCROW_SECRET?: string
  /** Optional network passphrase. Defaults to Stellar testnet. */
  STELLAR_NETWORK_PASSPHRASE?: string
  /** Set to 1 after a contract with owner-funded creation methods is deployed. */
  STELLAR_OWNER_FUNDING_READY?: string

  /** Numbers arrive as strings; the config parser validates them. */
  DAILY_BUDGET: string
  APP_URL: string
}

// -- domain (mirrors src/lib/plan.ts) ---------------------------------------

export interface PlanInput {
  name: string
  idea: string
  targetUser?: string
  problem?: string
  goal?: string
}

export interface Prd {
  summary: string
  problem: string
  targetUser: string
  userGoal: string
  coreFeatures: string[]
  userStories: string[]
  successCriteria: string[]
  assumptions: string[]
  outOfScope: string[]
}

export type FlowStepKind = 'entry' | 'action' | 'decision' | 'success' | 'exit'

export interface FlowBranch {
  label: string
  result: string
}

export interface FlowStep {
  kind: FlowStepKind
  title: string
  action: string
  result: string
  branches?: [FlowBranch, FlowBranch]
}

/** New tasks may be text only; refinements may carry a validated stable id. */
export interface BuildTaskDraft {
  id?: string
  text: string
}

export interface BuildMilestoneDraft {
  title: string
  outcome: string
  tasks: Array<string | BuildTaskDraft>
}

export interface BuildPlanDraft {
  mvpScope: string[]
  milestones: BuildMilestoneDraft[]
  risks: string[]
  acceptanceTests: string[]
  nextAction: string
}

export type TaskApprovalStatus = 'none' | 'pending' | 'approved' | 'changes_requested'

export interface Task {
  id: string
  text: string
  status: 'todo' | 'in_progress' | 'done'
  priority: 'low' | 'medium' | 'high'
  labels: string[]
  notes: string
  dueDate?: string
  dependsOn: string[]
  assignee?: string
  approvalStatus?: TaskApprovalStatus
  completionNote?: string
  reviewNote?: string
  reward?: TaskReward
}

export type RewardStatus = 'funded' | 'proof_submitted' | 'released' | 'refunded'

export interface TaskReward {
  /** Nimiq address of the teammate who did the work. Empty for an open bounty. */
  recipient: string
  /** Stellar address that receives the reward on approval. */
  workerAddress?: string
  /** Reward amount as a decimal string, for example "25". */
  amountUsdc?: string
  /** Reward token contract. Defaults to the escrow contract's token. */
  tokenAddress?: string
  /** Task ID in the escrow contract. */
  escrowTaskId?: string
  /** Escrow contract ID on Stellar. */
  contractId?: string
  /** Escrow lifecycle state. Absent on legacy direct NIM rewards. */
  status?: RewardStatus
  /** True while the task is an open bounty with no worker yet. */
  openBounty?: boolean
  /** Stellar wallet that signs approval and refund. Absent for operator-signed tasks. */
  ownerAddress?: string
  /** Unix seconds after which the worker can claim after proof. */
  claimDeadline?: number
  /** Transaction that funded the escrow task (or the legacy NIM payment). */
  transactionHash: string
  /** SHA-256 of the completion note, recorded on-chain. */
  proofHash?: string
  proofTransactionHash?: string
  releaseTransactionHash?: string
  refundTransactionHash?: string
  createdAt: number
  updatedAt?: number
  /** Legacy direct NIM reward amount. */
  amountLuna?: number
}

export interface Milestone {
  id: string
  title: string
  outcome: string
  tasks: Task[]
  startDate?: string
  dueDate?: string
  blocked: boolean
}

export interface BuildPlan {
  mvpScope: string[]
  milestones: Milestone[]
  risks: string[]
  acceptanceTests: string[]
  nextAction: string
}

/** Fields intentionally exposed by a shared snapshot. */
export interface PublicTask {
  id: string
  text: string
  status: 'todo' | 'in_progress' | 'done'
  labels: string[]
  dueDate?: string
  assignee?: string
  approvalStatus?: TaskApprovalStatus
  completionNote?: string
  reviewNote?: string
  reward?: TaskReward
}

export interface PublicMilestone {
  id: string
  title: string
  outcome: string
  tasks: PublicTask[]
  startDate?: string
  dueDate?: string
  blocked: boolean
}

export interface PublicBuildPlan {
  mvpScope: string[]
  milestones: PublicMilestone[]
  risks: string[]
  acceptanceTests: string[]
  nextAction: string
}

export type PublicPlan = Omit<Plan, 'build'> & { build: PublicBuildPlan }

export type RealityPriority = 'high' | 'medium' | 'low'

export interface RealityCheckItem {
  priority: RealityPriority
  concern: string
  why: string
  fix: string
}

export interface Plan {
  id: string
  name: string
  createdAt: number
  updatedAt: number
  input: PlanInput
  prd: Prd
  flow: FlowStep[]
  build: BuildPlan
  realityCheck: RealityCheckItem[]
  shareId?: string
}

export type RefineAction =
  | 'cut_mvp_scope'
  | 'break_into_tasks'
  | 'find_missing_risks'
  | 'improve_acceptance_tests'
  | 'replan_from_progress'
  | 'custom'

export interface PlanChanges {
  prd?: Partial<Prd>
  flow?: FlowStep[]
  build?: Partial<BuildPlanDraft>
  realityCheck?: RealityCheckItem[]
}

// -- wire shapes (mirrors src/lib/api.ts) -----------------------------------

export type WalletKind = 'nimiq' | 'stellar'

export interface AuthChallengeRecord {
  /** Optional when the challenge was requested before Hub returns its signer. */
  address: string | null
  message: string
  expiresAt: number
  ip: string
  used?: boolean
  /** Missing on old Nimiq records; those records are valid Nimiq challenges. */
  wallet?: WalletKind
}

export interface SessionRecord {
  address: string
  createdAt: number
  expiresAt: number
  /** Missing on old Nimiq sessions; those sessions are valid Nimiq sessions. */
  wallet?: WalletKind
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

// -- stored records ---------------------------------------------------------

export interface CreditRecord {
  paid: number
  createdAt: number
}

/** `share:<shareId>` */
export interface ShareRecord {
  plan: PublicPlan
  /** Normalized address of whoever shared it. */
  by: string
  createdAt: number
}

// -- protected teams --------------------------------------------------------

export type TeamRole = 'viewer' | 'editor'

export interface TeamMember {
  address: string
  role: TeamRole
  createdAt: number
}

/** `team:<teamId>` — only the public Track projection is stored here. */
export interface TeamActivity {
  id: string
  address: string
  action: 'updated' | 'assigned' | 'submitted' | 'approved' | 'returned' | 'rewarded'
  taskId?: string
  taskText?: string
  detail?: string
  createdAt: number
}

export interface TeamRecord {
  id: string
  planId: string
  name: string
  owner: string
  members: TeamMember[]
  build: PublicBuildPlan
  revision: number
  activity?: TeamActivity[]
  createdAt: number
  updatedAt: number
  deletedAt?: number
}
