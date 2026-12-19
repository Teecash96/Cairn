export { CreditLedger } from './credit-ledger'
export { TeamCoordinator } from './team'
export { UsageLedger } from './usage'
import { budgetLeft, chargeBudget, tooFast, tooFastByKey } from './limits'
import { createChallenge, createStellarChallenge, requireSession, verifyChallenge, verifyStellarChallenge, type AuthSession } from './auth'
import { quote, readConfig } from './config'
import { CreditLedgerUnavailable, redeemCredits, readCredits, stateOf } from './credits'
import { fail, corsHeaders, isLocalHost, json, normalizeAddress, normalizeStellarAddress, normalizeWalletAddress, readJson, securityHeaders } from './http'
import { generateWithGemini, refineWithGemini } from './generate'
import { inspectPayment, type PaymentInspection } from './payments'
import {
  approveEscrowTask,
  cancelEscrowTask,
  checkEscrowTrustline,
  claimEscrowTask,
  createEscrowTask,
  escrowConfigured,
  getTestFunds,
  EscrowError,
  isValidStellarAddress,
  parseUsdc,
  prepareEscrowAction,
  prepareEscrowFunding,
  proofHashHex,
  readEscrowStatus,
  readEscrowTask,
  setEscrowWorker,
  submitEscrowProof,
  submitSignedEscrowAction,
  submitSignedEscrowFunding,
} from './escrow'
import { renderBuilderBadge } from './badge'
import { readDeliveryHistory, readEscrowEntries, syncPublicIndex } from './public-index'
import { applyPageMeta, publicPageMeta } from './public-meta'
import { runEscrowMaintenance } from './maintenance'
import { suggestRewardsWithGemini } from './rewards'
import { clampPlan, isInvalid, readPlanInput } from './shape'
import { createShare, publicPlan, readShare, revokeShare } from './share'
import { addMember, createTeam, deleteTeam, getReceiptTeam, getTeam, listTeams, recordReward, removeMember, TeamError, updateMember, updateTeamTask, updateTracker } from './team'
import { readUsage, recordUsage, type UsageEvent } from './usage'
import type { Env, PlanInput, RefineAction } from './types'

function bodyRecord(value: unknown): Record<string, unknown> | null {
  return typeof value === 'object' && value !== null ? value as Record<string, unknown> : null
}

function addressFrom(value: unknown): string | null {
  return normalizeAddress(value)
}

function refineAction(value: unknown): RefineAction | null {
  if (
    value === 'cut_mvp_scope' ||
    value === 'break_into_tasks' ||
    value === 'find_missing_risks' ||
    value === 'improve_acceptance_tests' ||
    value === 'replan_from_progress' ||
    value === 'custom'
  ) return value
  return null
}

function authenticatedAddress(raw: Record<string, unknown>, session: AuthSession): string | null {
  if (raw.address === undefined) return session.address
  const supplied = addressFrom(raw.address) ?? normalizeStellarAddress(raw.address)
  return supplied === session.address ? session.address : null
}

function authRequired(cors: Record<string, string>): Response {
  return fail('auth_required', 'Sign in with your wallet first.', 401, cors)
}

/** Convert a USDC decimal string to safe integer token units (7 decimals). */
function escrowUnits(value: unknown): number {
  const parsed = parseUsdc(value)
  return parsed ? Number(parsed.stroops) : 0
}

function teamBaseUrl(env: Env, request: Request): string {
  return readConfig(env).appUrl || new URL(request.url).origin
}

function escrowFailure(error: unknown, cors: Record<string, string>): Response {
  if (error instanceof EscrowError) return fail('escrow_failed', error.message, error.status, cors)
  throw error
}

async function handleEscrowStatus(env: Env, request: Request, cors: Record<string, string>): Promise<Response> {
  const session = await requireSession(env, request)
  if (!session) return authRequired(cors)
  if (await tooFastByKey(env, session.address, 'escrow-status', 30)) {
    return fail('rate_limited', 'Please wait before checking the escrow balance again.', 429, cors)
  }
  try {
    return json(await readEscrowStatus(env), 200, cors)
  } catch (error) {
    return escrowFailure(error, cors)
  }
}

async function handleEscrowTrustline(env: Env, request: Request, url: URL, cors: Record<string, string>): Promise<Response> {
  const session = await requireSession(env, request)
  if (!session) return authRequired(cors)
  const address = url.searchParams.get('address')?.trim() ?? ''
  const token = url.searchParams.get('token')?.trim() ?? ''
  if (
    !isValidStellarAddress(address) || !address.startsWith('G')
    || (token && (!isValidStellarAddress(token) || !token.startsWith('C')))
  ) {
    return fail('invalid_request', 'Enter a valid Stellar address and token contract.', 400, cors)
  }
  if (await tooFastByKey(env, session.address, 'escrow-trustline', 60)) {
    return fail('rate_limited', 'Please wait before checking the trustline again.', 429, cors)
  }
  try {
    return json(await checkEscrowTrustline(env, { address, ...(token ? { token } : {}) }), 200, cors)
  } catch (error) {
    return escrowFailure(error, cors)
  }
}

async function handleEscrowTasks(env: Env, cors: Record<string, string>): Promise<Response> {
  const tasks = await readEscrowEntries(env)
  return json({ tasks }, 200, { ...cors, 'cache-control': 'public, max-age=30' })
}

async function handleEscrowTestFunds(env: Env, request: Request, cors: Record<string, string>): Promise<Response> {
  const session = await requireSession(env, request)
  if (!session) return authRequired(cors)
  const raw = bodyRecord(await readJson(request, 4 * 1024))
  const address = raw && typeof raw.address === 'string' ? raw.address.trim() : ''
  if (!raw || !isValidStellarAddress(address) || !address.startsWith('G')) {
    return fail('invalid_request', 'Enter a valid Stellar address.', 400, cors)
  }
  if (await tooFastByKey(env, session.address, 'escrow-test-funds', 30)) {
    return fail('rate_limited', 'Please wait before asking for test funds again.', 429, cors)
  }
  const key = `escrow:test-funds:${address}`
  if (await env.CAIRN.get(key)) {
    return fail('rate_limited', 'This wallet already got test funds in the last 24 hours.', 429, cors)
  }
  try {
    const result = await getTestFunds(env, address)
    if (result.usdcSent) await env.CAIRN.put(key, String(Date.now()), { expirationTtl: 86_400 })
    return json(result, 200, { ...cors, 'cache-control': 'no-store' })
  } catch (error) {
    return escrowFailure(error, cors)
  }
}

async function handlePublicHistory(
  env: Env,
  scope: 'worker' | 'team',
  id: string,
  cors: Record<string, string>,
): Promise<Response> {
  if (scope === 'worker' && (!isValidStellarAddress(id) || !id.startsWith('G'))) {
    return fail('invalid_request', 'Enter a valid Stellar address.', 400, cors)
  }
  if (scope === 'team' && !/^[a-z2-9]{16,32}$/i.test(id)) {
    return fail('invalid_request', 'Enter a valid team ID.', 400, cors)
  }
  const history = await readDeliveryHistory(env, scope, id)
  return json(history, 200, { ...cors, 'cache-control': 'public, max-age=30' })
}

async function handleBuilderBadge(env: Env, address: string): Promise<Response> {
  if (!isValidStellarAddress(address)) {
    return new Response('Not found', { status: 404, headers: { 'content-type': 'text/plain; charset=utf-8' } })
  }
  const history = await readDeliveryHistory(env, 'worker', address)
  return new Response(renderBuilderBadge(history), {
    status: 200,
    headers: {
      'content-type': 'image/svg+xml; charset=utf-8',
      'cache-control': 'public, max-age=60',
      'x-content-type-options': 'nosniff',
      'referrer-policy': 'no-referrer',
      'cross-origin-resource-policy': 'cross-origin',
    },
  })
}

async function handleProofReceipt(
  env: Env,
  request: Request,
  teamId: string,
  taskId: string,
  cors: Record<string, string>,
): Promise<Response> {
  try {
    const team = await getReceiptTeam(env, teamId, taskId, teamBaseUrl(env, request))
    const milestone = team.build.milestones.find((item) => item.tasks.some((candidate) => candidate.id === taskId))
    const task = milestone?.tasks.find((candidate) => candidate.id === taskId)
    const reward = task?.reward
    if (!task || !milestone || !reward?.workerAddress || !reward.escrowTaskId || !reward.amountUsdc) {
      return fail('not_found', 'That proof receipt is not available.', 404, cors)
    }
    try {
      await syncPublicIndex(env, team, taskId)
    } catch {
      /* The receipt still works when the optional public index is unavailable. */
    }
    let onChainStatus = 'Unavailable'
    let verified = false
    if (escrowConfigured(env)) {
      try {
        const onChain = await readEscrowTask(env, reward.escrowTaskId, reward.contractId || undefined)
        onChainStatus = onChain.status
        verified = onChain.status.toLowerCase() === 'released'
          && onChain.worker === reward.workerAddress
          && (reward.proofHash ? onChain.proofHash === reward.proofHash : true)
      } catch {
        onChainStatus = 'Unavailable'
      }
    }
    return json({
      teamId: team.teamId,
      teamName: team.name,
      taskId: task.id,
      taskText: task.text,
      milestoneTitle: milestone.title,
      amountUsdc: reward.amountUsdc,
      tokenAddress: reward.tokenAddress ?? '',
      contractId: reward.contractId ?? '',
      escrowTaskId: reward.escrowTaskId,
      workerAddress: reward.workerAddress,
      ...(reward.ownerAddress ? { ownerAddress: reward.ownerAddress } : {}),
      proofHash: reward.proofHash ?? '',
      proofTransactionHash: reward.proofTransactionHash ?? '',
      releaseTransactionHash: reward.releaseTransactionHash ?? '',
      ...(reward.claimDeadline ? { claimDeadline: reward.claimDeadline } : {}),
      ...(reward.updatedAt ? { releasedAt: reward.updatedAt } : {}),
      verified,
      onChainStatus,
      explorerBase: 'https://stellar.expert/explorer/testnet',
    }, 200, cors)
  } catch (error) {
    return teamFailure(error, cors)
  }
}

function originIsLocal(request: Request): boolean {
  try { return isLocalHost(new URL(request.url).hostname) } catch { return false }
}

async function localReceiptKey(receipt: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(receipt))
  return `dev-${Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, '0')).join('')}`
}

function paymentDetails(env: Env) {
  const config = readConfig(env)
  return {
    config,
    price: config.payTo ? quote(config, config.payTo) : null,
  }
}

/**
 * Keep provider details on the Worker, but give the phone a useful next step.
 * The old generic message made key, quota, model, timeout, and malformed output
 * failures indistinguishable. Never include the provider response verbatim: it
 * can contain request metadata that is useful in logs but not to a user.
 */
function generationFailure(error: unknown, fallback: string, cors: Record<string, string>): Response {
  if (error instanceof CreditLedgerUnavailable) throw error
  const detail = error instanceof Error ? error.message.slice(0, 300) : 'unknown error'
  console.error('Cairn AI generation failed', detail)

  const status = /Gemini returned (\d{3})/i.exec(detail)?.[1]
  const keyDetail = /api[\s_-]?key|key\s+(?:is\s+)?(?:not\s+valid|invalid|rejected|not\s+found)|key.{0,40}(?:invalid|rejected|leaked)|standard key|authorization key/i.test(detail)
  const message = status === '401' || status === '403' || (status === '400' && keyDetail)
    ? 'Cairn’s Gemini key was rejected. Create a new authorization key in Google AI Studio, then update GEMINI_API_KEY in Cloudflare.'
    : status === '404'
      ? 'Cairn’s configured AI model is unavailable. Check GEMINI_MODEL in Cloudflare.'
      : status === '400'
        ? 'Cairn’s AI request was rejected. Check the Gemini model and key configuration.'
      : status === '429'
        ? 'The AI provider is out of quota or rate limited. Try again shortly.'
        : /timed out|abort/i.test(detail)
          ? 'The AI provider took too long to respond. Try again.'
          : fallback

  return fail('generation_failed', message, 502, cors)
}

async function handleAuthChallenge(env: Env, request: Request, url: URL, cors: Record<string, string>): Promise<Response> {
  const rawAddress = url.searchParams.get('address')
  const address = rawAddress && rawAddress.trim() ? addressFrom(rawAddress) : null
  if (rawAddress && rawAddress.trim() && !address) {
    return fail('invalid_request', 'Connect a valid wallet.', 400, cors)
  }
  const challenge = await createChallenge(env, request, address)
  if (!challenge) return fail('rate_limited', 'Please wait before requesting another sign in challenge.', 429, cors)
  return json(challenge, 200, cors)
}

async function handleAuthVerify(env: Env, request: Request, cors: Record<string, string>): Promise<Response> {
  const raw = await readJson(request, 8 * 1024)
  const body = bodyRecord(raw)
  if (!body) return fail('invalid_request', 'The sign in request is invalid.', 400, cors)
  const result = await verifyChallenge(env, request, body)
  if (!result) return authRequired(cors)
  await recordUsage(env, result.address, 'wallet_verified', { source: body.source })
  return json(result, 200, cors)
}

async function handleStellarAuthChallenge(env: Env, request: Request, url: URL, cors: Record<string, string>): Promise<Response> {
  const rawAddress = url.searchParams.get('address')
  const address = rawAddress ? normalizeStellarAddress(rawAddress) : null
  if (!address) return fail('invalid_request', 'Connect a valid Stellar wallet.', 400, cors)
  const challenge = await createStellarChallenge(env, request, address)
  if (!challenge) return fail('rate_limited', 'Please wait before requesting another sign in challenge.', 429, cors)
  return json(challenge, 200, cors)
}

async function handleStellarAuthVerify(env: Env, request: Request, cors: Record<string, string>): Promise<Response> {
  const raw = await readJson(request, 8 * 1024)
  const body = bodyRecord(raw)
  if (!body) return fail('invalid_request', 'The sign in request is invalid.', 400, cors)
  const result = await verifyStellarChallenge(env, request, body)
  if (!result) return authRequired(cors)
  await recordUsage(env, result.address, 'wallet_verified', { source: body.source })
  return json(result, 200, cors)
}

async function handleUsage(env: Env, cors: Record<string, string>): Promise<Response> {
  return json(await readUsage(env), 200, {
    ...cors,
    'cache-control': 'public, max-age=60',
  })
}

async function handleCredits(env: Env, request: Request, cors: Record<string, string>): Promise<Response> {
  const session = await requireSession(env, request)
  if (!session) return authRequired(cors)
  const { price } = paymentDetails(env)
  return json({ credits: stateOf(await readCredits(env, session.address)), price }, 200, cors)
}

async function handleGenerate(env: Env, request: Request, cors: Record<string, string>): Promise<Response> {
  const raw = bodyRecord(await readJson(request))
  if (!raw) return fail('invalid_request', 'The request body is invalid.', 400, cors)
  const session = await requireSession(env, request)
  if (!session) return authRequired(cors)
  const address = authenticatedAddress(raw, session)
  if (!address) return fail('invalid_request', 'Connect a valid wallet.', 400, cors)
  const input = readPlanInput(raw.input)
  if (isInvalid(input)) return fail('invalid_request', input.message, 400, cors)

  // Planning is free. The wallet session proves identity and gives Cairn a
  // stable abuse-limit key, but it never gates a successful generation.
  const config = readConfig(env)
  if (await tooFast(env, address)) return fail('rate_limited', 'Please wait a moment before generating again.', 429, cors)
  if (await budgetLeft(env, config) < 1) return fail('budget_exhausted', 'Today’s free generation limit has been reached. Try again tomorrow.', 429, cors)
  const geminiKey = env.GEMINI_API_KEY?.trim()
  if (!geminiKey) return fail('server', 'Cairn is not configured with an AI key yet.', 503, cors)

  await chargeBudget(env)
  try {
    const result = await generateWithGemini(config, geminiKey, input as PlanInput)
    await recordUsage(env, address, 'plan_generated')
    return json(result, 200, cors)
  } catch (error) {
    return generationFailure(error, 'The AI returned an incomplete plan. Try again.', cors)
  }
}

async function handleRefine(env: Env, request: Request, cors: Record<string, string>): Promise<Response> {
  const raw = bodyRecord(await readJson(request))
  if (!raw) return fail('invalid_request', 'The request body is invalid.', 400, cors)
  const session = await requireSession(env, request)
  if (!session) return authRequired(cors)
  const address = authenticatedAddress(raw, session)
  if (!address) return fail('invalid_request', 'Connect a valid wallet.', 400, cors)

  const action = refineAction(raw.action)
  if (!action) return fail('invalid_request', 'Choose a valid planner action.', 400, cors)

  let question: string | undefined
  if (raw.question !== undefined) {
    if (typeof raw.question !== 'string' || raw.question.trim().length < 8 || raw.question.length > 500) {
      return fail('invalid_request', 'Ask a question with at least a few words.', 400, cors)
    }
    question = raw.question.trim()
  }
  if (action === 'custom' && !question) {
    return fail('invalid_request', 'Ask a question with at least a few words.', 400, cors)
  }

  // Keep the owner's opaque task ids in the refinement context so the model
  // can return them and the client can preserve tracker state across renames.
  const plan = clampPlan(raw.plan, 'refine', Date.now(), { preserveTaskIds: true })
  if (isInvalid(plan)) return fail('invalid_request', plan.message, 400, cors)

  // Refinements use the same free, wallet-authenticated path as generation.
  const config = readConfig(env)
  if (await tooFast(env, address)) return fail('rate_limited', 'Please wait a moment before asking again.', 429, cors)
  if (await budgetLeft(env, config) < 1) return fail('budget_exhausted', 'Today’s free generation limit has been reached. Try again tomorrow.', 429, cors)
  const geminiKey = env.GEMINI_API_KEY?.trim()
  if (!geminiKey) return fail('server', 'Cairn is not configured with an AI key yet.', 503, cors)

  await chargeBudget(env)
  try {
    const result = await refineWithGemini(config, geminiKey, plan, action, question)
    await recordUsage(env, address, 'plan_refined')
    return json(result, 200, cors)
  } catch (error) {
    return generationFailure(error, 'The AI returned an incomplete follow up. Try again.', cors)
  }
}

async function handleRedeem(env: Env, request: Request, cors: Record<string, string>): Promise<Response> {
  const raw = bodyRecord(await readJson(request))
  if (!raw || (raw.receipt !== undefined && (typeof raw.receipt !== 'string' || raw.receipt.length < 1 || raw.receipt.length > 4096))) {
    return fail('invalid_request', 'Payment details are invalid.', 400, cors)
  }
  const session = await requireSession(env, request)
  if (!session) return authRequired(cors)
  const address = authenticatedAddress(raw, session)
  if (!address) return fail('invalid_request', 'Connect a valid wallet.', 400, cors)
  if (await tooFastByKey(env, address, 'redeem', 30)) return fail('rate_limited', 'Please wait before checking payment again.', 429, cors)

  const { config } = paymentDetails(env)
  const receipt = typeof raw.receipt === 'string' ? raw.receipt.trim() : ''
  const trusted = config.trustPaymentsInDev && originIsLocal(request)
  if (trusted && !receipt) return fail('payment_not_found', 'Payment details are required in local development.', 402, cors)
  const inspection: PaymentInspection = trusted
    ? { status: 'verified', hash: await localReceiptKey(receipt) }
    : await inspectPayment(config, address, config.priceLuna, receipt)
  if (inspection?.status === 'wrong_wallet') {
    return fail(
      'payment_wrong_wallet',
      'This payment came from a different wallet. Cairn cleared this session. Connect the wallet that sent it, then tap Check payment.',
      409,
      cors,
    )
  }
  const verifiedHash = inspection?.status === 'verified' ? inspection.hash : null
  if (!verifiedHash) {
    return fail('payment_not_found', 'Payment is not visible on the network yet.', 402, cors)
  }
  const redeemed = await redeemCredits(env, address, verifiedHash, config.plansPerPayment)
  if (!redeemed) return fail('payment_not_found', 'That payment was already used.', 402, cors)
  return json(redeemed, 200, cors)
}

async function handleShare(env: Env, request: Request, cors: Record<string, string>): Promise<Response> {
  const raw = bodyRecord(await readJson(request))
  if (!raw) return fail('invalid_request', 'The request body is invalid.', 400, cors)
  const session = await requireSession(env, request)
  if (!session) return authRequired(cors)
  const address = authenticatedAddress(raw, session)
  if (!address) return fail('invalid_request', 'Connect a valid wallet.', 400, cors)
  if (await tooFast(env, address, 'share')) return fail('rate_limited', 'Please wait a moment before sharing again.', 429, cors)
  try {
    const result = await createShare(env, readConfig(env), address, raw.plan, new URL(request.url))
    await recordUsage(env, address, 'share_created')
    return json(result, 200, cors)
  } catch (error) {
    return fail('invalid_request', error instanceof Error ? error.message : 'That plan cannot be shared.', 400, cors)
  }
}

async function handleShareRevoke(env: Env, request: Request, shareId: string, cors: Record<string, string>): Promise<Response> {
  const session = await requireSession(env, request)
  if (!session) return authRequired(cors)
  try {
    await revokeShare(env, shareId, session.address)
    return json({ revoked: true }, 200, cors)
  } catch (error) {
    return fail('forbidden', error instanceof Error ? error.message : 'That share link cannot be revoked.', 403, cors)
  }
}

function teamFailure(error: unknown, cors: Record<string, string>): Response {
  if (error instanceof TeamError) return fail(error.code, error.message, error.status, cors)
  return fail('server', 'The team service is temporarily unavailable.', 503, cors)
}

async function handleTeamCreate(env: Env, request: Request, cors: Record<string, string>): Promise<Response> {
  const raw = bodyRecord(await readJson(request, 128 * 1024))
  if (!raw) return fail('invalid_request', 'The team request is invalid.', 400, cors)
  const session = await requireSession(env, request)
  if (!session) return authRequired(cors)
  if (await tooFastByKey(env, session.address, 'team-create', 5)) return fail('rate_limited', 'Please wait before creating another team.', 429, cors)

  try {
    const result = await createTeam(env, session.address, {
      planId: raw.planId as string,
      name: raw.name as string,
      build: raw.build,
    }, teamBaseUrl(env, request))
    await recordUsage(env, session.address, 'team_created')
    return json(result, 200, cors)
  } catch (error) {
    return teamFailure(error, cors)
  }
}

async function handleTeamList(env: Env, request: Request, cors: Record<string, string>): Promise<Response> {
  const session = await requireSession(env, request)
  if (!session) return authRequired(cors)
  try {
    const teams = await listTeams(env, session.address, teamBaseUrl(env, request))
    if (teams.length) await recordUsage(env, session.address, 'team_opened')
    return json({ teams }, 200, cors)
  } catch (error) {
    return teamFailure(error, cors)
  }
}

async function handleTeamRead(env: Env, request: Request, teamId: string, cors: Record<string, string>): Promise<Response> {
  const session = await requireSession(env, request)
  if (!session) return authRequired(cors)
  try {
    const result = await getTeam(env, teamId, session.address, teamBaseUrl(env, request))
    await recordUsage(env, session.address, 'team_opened')
    return json(result, 200, cors)
  } catch (error) {
    return teamFailure(error, cors)
  }
}

async function handleTeamAddMember(env: Env, request: Request, teamId: string, cors: Record<string, string>): Promise<Response> {
  const raw = bodyRecord(await readJson(request, 16 * 1024))
  if (!raw) return fail('invalid_request', 'The member request is invalid.', 400, cors)
  const session = await requireSession(env, request)
  if (!session) return authRequired(cors)
  if (await tooFastByKey(env, session.address, 'team-member', 20)) return fail('rate_limited', 'Please wait before changing team members again.', 429, cors)
  try {
    const result = await addMember(env, teamId, session.address, raw.address, raw.role, teamBaseUrl(env, request))
    return json(result, 200, cors)
  } catch (error) {
    return teamFailure(error, cors)
  }
}

async function handleTeamUpdateMember(env: Env, request: Request, teamId: string, memberAddress: string, cors: Record<string, string>): Promise<Response> {
  const raw = bodyRecord(await readJson(request, 8 * 1024))
  if (!raw) return fail('invalid_request', 'The member request is invalid.', 400, cors)
  const session = await requireSession(env, request)
  if (!session) return authRequired(cors)
  if (await tooFastByKey(env, session.address, 'team-member', 20)) return fail('rate_limited', 'Please wait before changing team members again.', 429, cors)
  try {
    const result = await updateMember(env, teamId, session.address, memberAddress, raw.role, teamBaseUrl(env, request))
    return json(result, 200, cors)
  } catch (error) {
    return teamFailure(error, cors)
  }
}

async function handleTeamRemoveMember(env: Env, request: Request, teamId: string, memberAddress: string, cors: Record<string, string>): Promise<Response> {
  const session = await requireSession(env, request)
  if (!session) return authRequired(cors)
  if (await tooFastByKey(env, session.address, 'team-member', 20)) return fail('rate_limited', 'Please wait before changing team members again.', 429, cors)
  try {
    const result = await removeMember(env, teamId, session.address, memberAddress, teamBaseUrl(env, request))
    return json(result, 200, cors)
  } catch (error) {
    return teamFailure(error, cors)
  }
}

async function handleTeamTaskPrepare(
  env: Env,
  request: Request,
  teamId: string,
  taskId: string,
  cors: Record<string, string>,
): Promise<Response> {
  const raw = bodyRecord(await readJson(request, 8 * 1024))
  if (!raw) return fail('invalid_request', 'The Stellar action request is invalid.', 400, cors)
  const session = await requireSession(env, request)
  if (!session) return authRequired(cors)
  if (raw.operation !== 'approve' && raw.operation !== 'refund') {
    return fail('invalid_request', 'Choose a valid escrow action.', 400, cors)
  }
  const stellarAddress = typeof raw.stellarAddress === 'string' ? raw.stellarAddress.trim() : ''
  if (!isValidStellarAddress(stellarAddress) || !stellarAddress.startsWith('G')) {
    return fail('invalid_request', 'Connect a valid Stellar wallet first.', 400, cors)
  }
  if (await tooFastByKey(env, session.address, 'team-task', 40)) return fail('rate_limited', 'Please wait before preparing another Stellar action.', 429, cors)
  try {
    const team = await getTeam(env, teamId, session.address, teamBaseUrl(env, request))
    if (team.role !== 'owner') return fail('forbidden', 'Only the team owner can manage a reward.', 403, cors)
    const task = team.build.milestones.flatMap((milestone) => milestone.tasks).find((candidate) => candidate.id === taskId)
    const reward = task?.reward
    if (!task || !reward?.escrowTaskId) return fail('conflict', 'This task has no escrowed reward.', 409, cors)
    if (!reward.ownerAddress) {
      return fail('invalid_request', 'This reward uses the Cairn service signer. Connect your Stellar wallet before funding a reward to sign approvals and refunds yourself.', 400, cors)
    }
    if (reward.ownerAddress !== stellarAddress) {
      return fail('forbidden', 'Connect the Stellar wallet that owns this reward.', 403, cors)
    }
    if (raw.operation === 'approve' && reward.status !== 'proof_submitted') {
      return fail('conflict', 'This reward has no proof to approve.', 409, cors)
    }
    if (raw.operation === 'refund' && reward.status !== 'funded') {
      return fail('conflict', 'Only a funded reward with no proof can be refunded.', 409, cors)
    }
    const action = raw.operation === 'refund' ? 'cancel' : 'approve'
    const prepared = await prepareEscrowAction(env, {
      action,
      escrowTaskId: reward.escrowTaskId,
      actor: stellarAddress,
      ...(reward.contractId ? { contractId: reward.contractId } : {}),
    })
    return json(prepared, 200, cors)
  } catch (error) {
    if (error instanceof EscrowError) return fail('escrow_failed', error.message, error.status, cors)
    return teamFailure(error, cors)
  }
}

async function handleTeamTask(env: Env, request: Request, teamId: string, taskId: string, cors: Record<string, string>): Promise<Response> {
  const raw = bodyRecord(await readJson(request, 24 * 1024))
  if (!raw) return fail('invalid_request', 'The task action is invalid.', 400, cors)
  const session = await requireSession(env, request)
  if (!session) return authRequired(cors)
  const operation = raw.operation
  if (operation !== 'assign' && operation !== 'submit' && operation !== 'approve' && operation !== 'return' && operation !== 'refund' && operation !== 'claim' && operation !== 'claim-bounty') {
    return fail('invalid_request', 'Choose a valid task action.', 400, cors)
  }
  if (await tooFastByKey(env, session.address, 'team-task', 40)) return fail('rate_limited', 'Please wait before changing another task.', 429, cors)
  try {
    // Load the task first so an escrowed reward can move on Stellar before the
    // Worker records the new state in the team workspace.
    const baseUrl = teamBaseUrl(env, request)
    const team = await getTeam(env, teamId, session.address, baseUrl)
    const task = team.build.milestones.flatMap((milestone) => milestone.tasks).find((candidate) => candidate.id === taskId)
    let escrow: { status: 'proof_submitted' | 'released' | 'refunded'; transactionHash: string; proofHash?: string; claimDeadline?: number; claimed?: boolean } | undefined
    const reward = task?.reward

    if (operation === 'approve' && reward?.status === 'funded') {
      return fail('conflict', 'The teammate must submit proof before you approve the reward.', 409, cors)
    }
    if (operation === 'claim-bounty') {
      if (team.role !== 'editor') return fail('forbidden', 'Only a team Editor can claim an open bounty.', 403, cors)
      if (!reward?.openBounty || reward.status !== 'funded' || !reward.escrowTaskId || reward.workerAddress || task?.assignee) {
        return fail('conflict', 'This task is not an open bounty.', 409, cors)
      }
      const workerAddress = typeof raw.workerAddress === 'string' ? raw.workerAddress.trim() : ''
      if (!isValidStellarAddress(workerAddress) || !workerAddress.startsWith('G')) {
        return fail('invalid_request', 'Enter a valid Stellar address for the reward.', 400, cors)
      }
      try {
        const trustline = await checkEscrowTrustline(env, {
          address: workerAddress,
          ...(reward.tokenAddress ? { token: reward.tokenAddress } : {}),
          ...(reward.contractId ? { contractId: reward.contractId } : {}),
        })
        if (!trustline.trusted) {
          return fail('escrow_failed', 'Your Stellar wallet has no trustline for this bounty’s reward token yet. Add the token trustline in Freighter, then claim the bounty again.', 409, cors)
        }
        await setEscrowWorker(env, reward.escrowTaskId, workerAddress, reward.contractId || undefined)
      } catch (error) {
        if (error instanceof EscrowError) return fail('escrow_failed', error.message, error.status, cors)
        throw error
      }
    } else if (operation === 'refund') {
      if (team.role !== 'owner') return fail('forbidden', 'Only the team owner can refund a reward.', 403, cors)
      if (reward?.status !== 'funded' || !reward.escrowTaskId) {
        return fail('conflict', 'Only a funded escrow reward with no proof can be refunded.', 409, cors)
      }
      const refunded = await signedOrOperatorAction(env, raw, reward, 'cancel', cancelEscrowTask)
      escrow = { status: 'refunded', transactionHash: refunded.transactionHash }
    } else if (operation === 'submit' && reward?.status === 'funded' && reward.escrowTaskId) {
      if (typeof raw.note !== 'string' || raw.note.trim().length < 2) {
        return fail('invalid_request', 'Add a short completion note or proof link.', 400, cors)
      }
      const proofHash = await proofHashHex(raw.note.trim())
      const submitted = await submitEscrowProof(env, reward.escrowTaskId, proofHash, undefined, reward.contractId || undefined)
      escrow = { status: 'proof_submitted', transactionHash: submitted.transactionHash, proofHash, claimDeadline: submitted.claimDeadline }
    } else if (operation === 'approve' && reward?.status === 'proof_submitted' && reward.escrowTaskId) {
      const approved = await signedOrOperatorAction(env, raw, reward, 'approve', approveEscrowTask)
      escrow = { status: 'released', transactionHash: approved.transactionHash }
    } else if (operation === 'claim') {
      if (!reward?.escrowTaskId || reward.status !== 'proof_submitted') {
        return fail('conflict', 'That reward is not waiting for a deadline claim.', 409, cors)
      }
      if (!reward.claimDeadline || Math.floor(Date.now() / 1000) < reward.claimDeadline) {
        return fail('conflict', 'The claim deadline has not passed yet.', 409, cors)
      }
      const claimed = await claimEscrowTask(env, reward.escrowTaskId, reward.contractId || undefined)
      escrow = { status: 'released', transactionHash: claimed.transactionHash, claimed: true }
    }

    const result = await updateTeamTask(env, teamId, session.address, taskId, operation, {
      assignee: raw.assignee,
      note: raw.note,
      workerAddress: raw.workerAddress,
      ...(escrow ? { escrow } : {}),
    }, baseUrl)
    try {
      await syncPublicIndex(env, result, taskId)
    } catch {
      /* Public indexing is optional; the task update already succeeded. */
    }
    const usageEvent: Record<typeof operation, UsageEvent> = {
      assign: 'task_assigned',
      submit: 'work_submitted',
      approve: 'work_approved',
      return: 'work_returned',
      refund: 'reward_refunded',
      claim: 'escrow_reward_released',
      'claim-bounty': 'task_assigned',
    }
    await recordUsage(env, session.address, usageEvent[operation])
    if (operation === 'submit' && escrow?.status === 'proof_submitted') {
      await recordUsage(env, session.address, 'escrow_proof_submitted')
    }
    if ((operation === 'approve' || operation === 'claim') && escrow?.status === 'released') {
      await recordUsage(env, session.address, 'escrow_reward_released', { escrowUsdc: escrowUnits(reward?.amountUsdc) })
    }
    return json(result, 200, cors)
  } catch (error) {
    if (error instanceof EscrowError) return fail('escrow_failed', error.message, error.status, cors)
    return teamFailure(error, cors)
  }
}

/**
 * Use the user's connected Stellar wallet when the reward is owned by it;
 * otherwise use the Cairn operator signer (the default fallback).
 */
async function signedOrOperatorAction(
  env: Env,
  raw: Record<string, unknown>,
  reward: { ownerAddress?: string; escrowTaskId?: string; contractId?: string },
  action: 'approve' | 'cancel',
  operatorAction: (env: Env, escrowTaskId: string, contractId?: string) => Promise<{ transactionHash: string }>,
): Promise<{ transactionHash: string }> {
  const escrowTaskId = reward.escrowTaskId ?? ''
  const contractId = reward.contractId || undefined
  if (!reward.ownerAddress) return operatorAction(env, escrowTaskId, contractId)
  const signedXdr = typeof raw.signedXdr === 'string' ? raw.signedXdr : ''
  const preparedHash = typeof raw.preparedHash === 'string' ? raw.preparedHash : ''
  if (!signedXdr || !preparedHash || raw.signedAction !== action) {
    throw new EscrowError('Connect the Stellar wallet that owns this reward to sign the transaction.', 400)
  }
  return submitSignedEscrowAction(env, {
    action,
    escrowTaskId,
    hash: preparedHash,
    signedXdr,
    ...(contractId ? { contractId } : {}),
  })
}

async function handleTeamTracker(env: Env, request: Request, teamId: string, cors: Record<string, string>): Promise<Response> {
  const raw = bodyRecord(await readJson(request, 128 * 1024))
  if (!raw) return fail('invalid_request', 'The tracker request is invalid.', 400, cors)
  const session = await requireSession(env, request)
  if (!session) return authRequired(cors)
  if (await tooFastByKey(env, session.address, 'team-tracker', 30)) return fail('rate_limited', 'Please wait before saving more tracker changes.', 429, cors)
  try {
    const result = await updateTracker(env, teamId, session.address, raw.build, raw.revision, teamBaseUrl(env, request))
    await recordUsage(env, session.address, 'tracker_saved')
    return json(result, 200, cors)
  } catch (error) {
    return teamFailure(error, cors)
  }
}

async function handleTeamRewardPrepare(env: Env, request: Request, teamId: string, cors: Record<string, string>): Promise<Response> {
  const raw = bodyRecord(await readJson(request, 16 * 1024))
  if (!raw) return fail('invalid_request', 'The reward request is invalid.', 400, cors)
  const session = await requireSession(env, request)
  if (!session) return authRequired(cors)
  const bounty = raw.bounty === true
  const recipient = normalizeWalletAddress(raw.recipient)
  const workerAddress = typeof raw.workerAddress === 'string' ? raw.workerAddress.trim() : ''
  const ownerStellar = typeof raw.ownerAddress === 'string' ? raw.ownerAddress.trim() : ''
  const tokenAddress = typeof raw.tokenAddress === 'string' ? raw.tokenAddress.trim() : ''
  const amount = parseUsdc(raw.amountUsdc)
  const taskId = typeof raw.taskId === 'string' ? raw.taskId : ''
  if (
    !amount
    || !taskId
    || !isValidStellarAddress(ownerStellar) || !ownerStellar.startsWith('G')
    || (!bounty && (!recipient || !isValidStellarAddress(workerAddress) || !workerAddress.startsWith('G')))
    || (workerAddress && (!isValidStellarAddress(workerAddress) || !workerAddress.startsWith('G')))
    || (tokenAddress && (!isValidStellarAddress(tokenAddress) || !tokenAddress.startsWith('C')))
  ) {
    return fail('invalid_request', 'Enter a valid reward amount and Stellar address.', 400, cors)
  }
  if (env.STELLAR_OWNER_FUNDING_READY !== '1') {
    return fail('escrow_failed', 'Owner-funded escrow is not enabled on this Worker yet. Disconnect Freighter to use the service signer.', 503, cors)
  }
  if (await tooFastByKey(env, session.address, 'team-reward', 60)) return fail('rate_limited', 'Please wait before preparing another reward.', 429, cors)
  try {
    const team = await getTeam(env, teamId, session.address, teamBaseUrl(env, request))
    if (team.role !== 'owner') return fail('forbidden', 'Only the team owner can fund rewards.', 403, cors)
    if (raw.revision !== team.revision) return fail('conflict', 'This team changed. Refresh before funding the reward.', 409, cors)
    const task = team.build.milestones.flatMap((milestone) => milestone.tasks).find((candidate) => candidate.id === taskId)
    if (bounty) {
      if (task?.assignee) return fail('invalid_request', 'Open bounties must be unassigned tasks. Remove the assignee first.', 400, cors)
    } else {
      if (!recipient || !team.members.some((member) => member.address === recipient)) {
        return fail('invalid_request', 'Rewards can only be sent to a current team member.', 400, cors)
      }
      if (task?.assignee !== recipient) return fail('invalid_request', 'Reward only the assigned editor.', 400, cors)
    }
    if (!task || task.status === 'done' || task.approvalStatus === 'approved') {
      return fail('invalid_request', 'Fund the reward on an open task before approval.', 400, cors)
    }
    if (task.reward) return fail('conflict', 'That task already has a recorded reward.', 409, cors)
    if (!bounty) {
      const trustline = await checkEscrowTrustline(env, {
        address: workerAddress,
        ...(tokenAddress ? { token: tokenAddress } : {}),
      })
      if (!trustline.trusted) {
        return fail(
          'escrow_failed',
          'The teammate’s Stellar wallet has no trustline for this reward token yet. Ask them to add the token trustline in Freighter, then try again. No reward was funded.',
          409,
          cors,
        )
      }
    }
    const prepared = await prepareEscrowFunding(env, {
      owner: ownerStellar,
      stroops: amount.stroops,
      ...(tokenAddress ? { token: tokenAddress } : {}),
      ...(bounty ? { bounty: true } : { worker: workerAddress }),
    })
    return json(prepared, 200, cors)
  } catch (error) {
    if (error instanceof EscrowError) return fail('escrow_failed', error.message, error.status, cors)
    return teamFailure(error, cors)
  }
}

async function handleTeamRewardSuggest(env: Env, request: Request, teamId: string, cors: Record<string, string>): Promise<Response> {
  const session = await requireSession(env, request)
  if (!session) return authRequired(cors)
  if (await tooFastByKey(env, session.address, 'reward-suggest', 15)) {
    return fail('rate_limited', 'Please wait before asking for more reward suggestions.', 429, cors)
  }
  try {
    const team = await getTeam(env, teamId, session.address, teamBaseUrl(env, request))
    if (team.role !== 'owner') return fail('forbidden', 'Only the team owner can plan rewards.', 403, cors)
    const tasks = team.build.milestones.flatMap((milestone) => milestone.tasks
      .filter((task) => task.status !== 'done' && task.approvalStatus !== 'approved' && !task.reward)
      .map((task) => ({
        id: task.id,
        text: task.text,
        milestoneTitle: milestone.title,
        hasAssignee: Boolean(task.assignee),
      })))
    if (!tasks.length) return fail('invalid_request', 'Add an open unrewarded task first.', 400, cors)
    const config = readConfig(env)
    if (await budgetLeft(env, config) < 1) return fail('budget_exhausted', 'Today’s free AI limit has been reached. Try again tomorrow.', 429, cors)
    const geminiKey = env.GEMINI_API_KEY?.trim()
    if (!geminiKey) return fail('server', 'Cairn is not configured with an AI key yet.', 503, cors)
    await chargeBudget(env)
    try {
      const suggestions = await suggestRewardsWithGemini(config, geminiKey, tasks.slice(0, 30))
      return json({ suggestions }, 200, cors)
    } catch (error) {
      return generationFailure(error, 'The AI could not suggest rewards. Try again.', cors)
    }
  } catch (error) {
    return teamFailure(error, cors)
  }
}

async function handleTeamReward(env: Env, request: Request, teamId: string, cors: Record<string, string>): Promise<Response> {
  const raw = bodyRecord(await readJson(request, 16 * 1024))
  if (!raw) return fail('invalid_request', 'The reward request is invalid.', 400, cors)
  const session = await requireSession(env, request)
  if (!session) return authRequired(cors)
  const bounty = raw.bounty === true
  const recipient = normalizeWalletAddress(raw.recipient)
  const workerAddress = typeof raw.workerAddress === 'string' ? raw.workerAddress.trim() : ''
  const ownerStellar = typeof raw.ownerAddress === 'string' ? raw.ownerAddress.trim() : ''
  const tokenAddress = typeof raw.tokenAddress === 'string' ? raw.tokenAddress.trim() : ''
  const amount = parseUsdc(raw.amountUsdc)
  const signedXdr = typeof raw.signedXdr === 'string' ? raw.signedXdr : ''
  const preparedHash = typeof raw.preparedHash === 'string' ? raw.preparedHash.trim() : ''
  const ownerFunded = Boolean(signedXdr || preparedHash)
  if (
    !amount
    || (!bounty && (!recipient || !isValidStellarAddress(workerAddress) || !workerAddress.startsWith('G')))
    || (workerAddress && (!isValidStellarAddress(workerAddress) || !workerAddress.startsWith('G')))
    || (ownerStellar && (!isValidStellarAddress(ownerStellar) || !ownerStellar.startsWith('G')))
    || (tokenAddress && (!isValidStellarAddress(tokenAddress) || !tokenAddress.startsWith('C')))
    || (ownerFunded && (!signedXdr || !preparedHash || !ownerStellar))
  ) {
    return fail('invalid_request', 'Enter a valid reward amount and Stellar address.', 400, cors)
  }
  try {
    const team = await getTeam(env, teamId, session.address, teamBaseUrl(env, request))
    const taskId = typeof raw.taskId === 'string' ? raw.taskId : ''
    const task = team.build.milestones.flatMap((milestone) => milestone.tasks).find((candidate) => candidate.id === taskId)
    if (team.role !== 'owner') return fail('forbidden', 'Only the team owner can fund rewards.', 403, cors)
    if (bounty) {
      if (task?.assignee) return fail('invalid_request', 'Open bounties must be unassigned tasks. Remove the assignee first.', 400, cors)
    } else {
      if (!recipient || !team.members.some((member) => member.address === recipient)) {
        return fail('invalid_request', 'Rewards can only be sent to a current team member.', 400, cors)
      }
    }
    if (!task || task.status === 'done' || task.approvalStatus === 'approved') {
      return fail('invalid_request', 'Fund the reward on an open task before approval.', 400, cors)
    }
    if (!bounty && task.assignee !== recipient) return fail('invalid_request', 'Reward only the assigned editor.', 400, cors)
    if (task.reward) return fail('conflict', 'That task already has a recorded reward.', 409, cors)
  } catch (error) {
    return teamFailure(error, cors)
  }
  if (await tooFastByKey(env, session.address, 'team-reward', 60)) return fail('rate_limited', 'Please wait before funding another reward.', 429, cors)

  // Check the worker trustline before any escrow transaction moves funds.
  if (!bounty) {
    try {
      const trustline = await checkEscrowTrustline(env, {
        address: workerAddress,
        ...(tokenAddress ? { token: tokenAddress } : {}),
      })
      if (!trustline.trusted) {
        return fail(
          'escrow_failed',
          'The teammate’s Stellar wallet has no trustline for this reward token yet. Ask them to add the token trustline in Freighter, then try again. No reward was funded.',
          409,
          cors,
        )
      }
    } catch (error) {
      if (error instanceof EscrowError) return fail('escrow_failed', error.message, error.status, cors)
      throw error
    }
  }

  // Warn clearly before an operator-funded reward fails if the operator balance is too low.
  if (!ownerFunded) {
    try {
      const status = await readEscrowStatus(env)
      if (BigInt(status.balanceStroops) < BigInt(amount.stroops)) {
        return fail(
          'escrow_failed',
          `Cairn's testnet escrow balance is ${status.balanceUsdc} USDC. Add testnet USDC to the operator account before funding more rewards.`,
          503,
          cors,
        )
      }
    } catch (error) {
      if (error instanceof EscrowError && error.status === 503) {
        return fail('escrow_failed', error.message, 503, cors)
      }
      if (error instanceof EscrowError) return fail('escrow_failed', error.message, error.status, cors)
      throw error
    }
  }

  // Move the reward token into the escrow contract before recording it.
  let created: { escrowTaskId: string; transactionHash: string; contractId: string; token: string }
  try {
    if (ownerFunded) {
      if (env.STELLAR_OWNER_FUNDING_READY !== '1') {
        throw new EscrowError('Owner-funded escrow is not enabled on this Worker yet. Disconnect Freighter to use the service signer.', 503)
      }
      created = await submitSignedEscrowFunding(env, {
        hash: preparedHash,
        signedXdr,
        owner: ownerStellar,
        amountStroops: amount.stroops,
        ...(bounty ? { bounty: true } : { worker: workerAddress }),
        ...(tokenAddress ? { token: tokenAddress } : {}),
      })
    } else {
      created = await createEscrowTask(env, {
        ...(bounty ? { bounty: true } : { worker: workerAddress }),
        ...(!bounty && ownerStellar ? { owner: ownerStellar } : {}),
        ...(tokenAddress ? { token: tokenAddress } : {}),
        stroops: amount.stroops,
      })
    }
  } catch (error) {
    if (error instanceof EscrowError) return fail('escrow_failed', error.message, error.status, cors)
    throw error
  }

  try {
    const result = await recordReward(env, teamId, session.address, {
      taskId: raw.taskId,
      recipient: bounty ? '' : recipient,
      workerAddress: bounty ? '' : workerAddress,
      amountUsdc: amount.usdc,
      tokenAddress: created.token,
      ownerAddress: ownerFunded ? ownerStellar : bounty ? '' : ownerStellar,
      bounty,
      escrowTaskId: created.escrowTaskId,
      contractId: created.contractId,
      transactionHash: created.transactionHash,
      revision: raw.revision,
    }, teamBaseUrl(env, request))
    try {
      await syncPublicIndex(env, result, typeof raw.taskId === 'string' ? raw.taskId : '')
    } catch {
      /* Public indexing is optional; the funded reward is already recorded. */
    }
    await recordUsage(env, session.address, 'escrow_reward_funded', { escrowUsdc: escrowUnits(amount.usdc) })
    return json(result, 200, cors)
  } catch (error) {
    // The team record was not updated. Refund the new escrow task so the tokens
    // are not left locked in a task that Cairn does not track.
    try {
      await cancelEscrowTask(env, created.escrowTaskId, created.contractId)
    } catch {
      /* Best effort. The Worker log keeps the operation category only. */
    }
    return teamFailure(error, cors)
  }
}

async function handleTeamDelete(env: Env, request: Request, teamId: string, cors: Record<string, string>): Promise<Response> {
  const session = await requireSession(env, request)
  if (!session) return authRequired(cors)
  try {
    await deleteTeam(env, teamId, session.address, teamBaseUrl(env, request))
    return json({ deleted: true }, 200, cors)
  } catch (error) {
    return teamFailure(error, cors)
  }
}

async function route(env: Env, request: Request): Promise<Response> {
  const url = new URL(request.url)
  if (url.protocol === 'http:' && !isLocalHost(url.hostname)) {
    const target = new URL(request.url)
    target.protocol = 'https:'
    return new Response(null, {
      status: 301,
      headers: securityHeaders({ location: target.toString() }, false),
    })
  }
  const cors = corsHeaders(request)
  if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: securityHeaders(cors, url.protocol === 'https:') })
  if (url.pathname === '/api/usage' && request.method === 'GET') return handleUsage(env, cors)
  if (url.pathname === '/api/escrow/status' && request.method === 'GET') return handleEscrowStatus(env, request, cors)
  if (url.pathname === '/api/escrow/trustline' && request.method === 'GET') return handleEscrowTrustline(env, request, url, cors)
  if (url.pathname === '/api/escrow/test-funds' && request.method === 'POST') return handleEscrowTestFunds(env, request, cors)
  if (url.pathname === '/api/escrow/tasks' && request.method === 'GET') return handleEscrowTasks(env, cors)
  const workerHistoryMatch = /^\/api\/history\/worker\/([GC][A-Z2-7]{55})$/i.exec(url.pathname)
  if (workerHistoryMatch?.[1] && request.method === 'GET') return handlePublicHistory(env, 'worker', workerHistoryMatch[1], cors)
  const teamHistoryMatch = /^\/api\/history\/team\/([a-z2-9]{16,32})$/i.exec(url.pathname)
  if (teamHistoryMatch?.[1] && request.method === 'GET') return handlePublicHistory(env, 'team', teamHistoryMatch[1], cors)
  if (url.pathname.startsWith('/api/history/') && request.method === 'GET') {
    return fail('invalid_request', 'Enter a valid Stellar address or team ID.', 400, cors)
  }
  const badgeMatch = /^\/badge\/builder\/(G[A-Z2-7]{55})\.svg$/i.exec(url.pathname)
  if (badgeMatch?.[1] && request.method === 'GET') return handleBuilderBadge(env, badgeMatch[1].toUpperCase())
  const proofMatch = /^\/api\/proof\/([a-z2-9]{16,32})\/([A-Za-z0-9][A-Za-z0-9_-]{0,95})$/i.exec(url.pathname)
  if (proofMatch?.[1] && proofMatch[2] && request.method === 'GET') return handleProofReceipt(env, request, proofMatch[1], proofMatch[2], cors)
  if (url.pathname === '/api/auth/challenge' && request.method === 'GET') return handleAuthChallenge(env, request, url, cors)
  if (url.pathname === '/api/auth/verify' && request.method === 'POST') return handleAuthVerify(env, request, cors)
  if (url.pathname === '/api/auth/stellar/challenge' && request.method === 'GET') return handleStellarAuthChallenge(env, request, url, cors)
  if (url.pathname === '/api/auth/stellar/verify' && request.method === 'POST') return handleStellarAuthVerify(env, request, cors)
  if (url.pathname === '/api/credits' && request.method === 'GET') return handleCredits(env, request, cors)
  if (url.pathname === '/api/generate' && request.method === 'POST') return handleGenerate(env, request, cors)
  if (url.pathname === '/api/refine' && request.method === 'POST') return handleRefine(env, request, cors)
  if (url.pathname === '/api/redeem' && request.method === 'POST') return handleRedeem(env, request, cors)
  if (url.pathname === '/api/share' && request.method === 'POST') return handleShare(env, request, cors)
  if (url.pathname === '/api/team' && request.method === 'GET') return handleTeamList(env, request, cors)
  if (url.pathname === '/api/team' && request.method === 'POST') return handleTeamCreate(env, request, cors)
  const teamMatch = /^\/api\/team\/([a-z2-9]{16,32})$/i.exec(url.pathname)
  if (teamMatch?.[1] && request.method === 'GET') return handleTeamRead(env, request, teamMatch[1], cors)
  if (teamMatch?.[1] && request.method === 'DELETE') return handleTeamDelete(env, request, teamMatch[1], cors)
  const teamMembersMatch = /^\/api\/team\/([a-z2-9]{16,32})\/members$/i.exec(url.pathname)
  if (teamMembersMatch?.[1] && request.method === 'POST') return handleTeamAddMember(env, request, teamMembersMatch[1], cors)
  const teamMemberMatch = /^\/api\/team\/([a-z2-9]{16,32})\/members\/([^/]+)$/i.exec(url.pathname)
  if (teamMemberMatch?.[1] && teamMemberMatch[2] && request.method === 'PATCH') return handleTeamUpdateMember(env, request, teamMemberMatch[1], teamMemberMatch[2], cors)
  if (teamMemberMatch?.[1] && teamMemberMatch[2] && request.method === 'DELETE') return handleTeamRemoveMember(env, request, teamMemberMatch[1], teamMemberMatch[2], cors)
  const teamTaskPrepareMatch = /^\/api\/team\/([a-z2-9]{16,32})\/tasks\/([A-Za-z0-9][A-Za-z0-9_-]{0,95})\/prepare$/i.exec(url.pathname)
  if (teamTaskPrepareMatch?.[1] && teamTaskPrepareMatch[2] && request.method === 'POST') return handleTeamTaskPrepare(env, request, teamTaskPrepareMatch[1], teamTaskPrepareMatch[2], cors)
  const teamTaskMatch = /^\/api\/team\/([a-z2-9]{16,32})\/tasks\/([A-Za-z0-9][A-Za-z0-9_-]{0,95})$/i.exec(url.pathname)
  if (teamTaskMatch?.[1] && teamTaskMatch[2] && request.method === 'PATCH') return handleTeamTask(env, request, teamTaskMatch[1], teamTaskMatch[2], cors)
  const teamTrackerMatch = /^\/api\/team\/([a-z2-9]{16,32})\/tracker$/i.exec(url.pathname)
  if (teamTrackerMatch?.[1] && request.method === 'PUT') return handleTeamTracker(env, request, teamTrackerMatch[1], cors)
  const teamRewardPrepareMatch = /^\/api\/team\/([a-z2-9]{16,32})\/rewards\/prepare$/i.exec(url.pathname)
  if (teamRewardPrepareMatch?.[1] && request.method === 'POST') return handleTeamRewardPrepare(env, request, teamRewardPrepareMatch[1], cors)
  const teamRewardSuggestMatch = /^\/api\/team\/([a-z2-9]{16,32})\/rewards\/suggest$/i.exec(url.pathname)
  if (teamRewardSuggestMatch?.[1] && request.method === 'POST') return handleTeamRewardSuggest(env, request, teamRewardSuggestMatch[1], cors)
  const teamRewardMatch = /^\/api\/team\/([a-z2-9]{16,32})\/rewards$/i.exec(url.pathname)
  if (teamRewardMatch?.[1] && request.method === 'POST') return handleTeamReward(env, request, teamRewardMatch[1], cors)
  if (url.pathname.startsWith('/api/share/') && request.method === 'GET') {
    const id = url.pathname.slice('/api/share/'.length).replace(/[^a-z0-9]/gi, '').slice(0, 32)
    const record = id ? await readShare(env, id) : null
    if (!record) return fail('not_found', 'That share link has expired.', 404, cors)
    return json({ plan: publicPlan(record) }, 200, cors)
  }
  if (url.pathname.startsWith('/api/share/') && request.method === 'DELETE') {
    const id = url.pathname.slice('/api/share/'.length).replace(/[^a-z0-9]/gi, '').slice(0, 32)
    return id ? handleShareRevoke(env, request, id, cors) : fail('not_found', 'That share link has expired.', 404, cors)
  }
  if ((
    url.pathname === '/usage'
    || url.pathname === '/escrow'
    || /^\/proof\/[a-z2-9]{16,32}\/[A-Za-z0-9][A-Za-z0-9_-]{0,95}$/i.test(url.pathname)
    || /^\/builder\/[GC][A-Z2-7]{55}$/i.test(url.pathname)
    || /^\/team-history\/[a-z2-9]{16,32}$/i.test(url.pathname)
  ) && request.method === 'GET') {
    const appUrl = new URL('/', request.url)
    const app = await env.ASSETS.fetch(new Request(appUrl, { headers: request.headers }))
    const headers = securityHeaders(app.headers, url.protocol === 'https:')
    if (!app.ok) {
      return new Response(app.body, { status: app.status, statusText: app.statusText, headers })
    }
    const meta = await publicPageMeta(env, url, appUrl.toString())
    const html = applyPageMeta(await app.text(), meta, url.origin)
    headers.delete('content-length')
    headers.delete('etag')
    headers.set('cache-control', 'public, max-age=60')
    return new Response(html, { status: app.status, statusText: app.statusText, headers })
  }
  const asset = await env.ASSETS.fetch(request)
  if (asset.status !== 404 || url.pathname === '/404.html') {
    return new Response(asset.body, { status: asset.status, statusText: asset.statusText, headers: securityHeaders(asset.headers, url.protocol === 'https:') })
  }

  // Cloudflare's asset binding returns its own plain 404 by default. Serve the
  // branded page while preserving the 404 status, so browsers and crawlers do
  // not mistake a missing route for a valid page.
  const notFoundUrl = new URL('/404.html', request.url)
  const notFoundRequest = new Request(notFoundUrl, {
    method: 'GET',
    headers: request.headers,
  })
  const notFound = await env.ASSETS.fetch(notFoundRequest)
  return new Response(notFound.body, {
    status: 404,
    statusText: 'Not Found',
    headers: securityHeaders(notFound.headers, url.protocol === 'https:'),
  })
}

function operationOf(request: Request): string | null {
  const path = new URL(request.url).pathname
  if (!path.startsWith('/api/')) return null
  if (path.startsWith('/api/auth/')) return 'auth'
  if (path === '/api/generate') return 'generate'
  if (path === '/api/refine') return 'refine'
  if (path === '/api/usage') return 'usage'
  if (path.startsWith('/api/escrow')) return 'escrow'
  if (path.startsWith('/api/proof') || path.startsWith('/api/history')) return 'proof'
  if (path.startsWith('/api/team')) return 'team'
  if (path.startsWith('/api/share')) return 'share'
  if (path === '/api/redeem' || path === '/api/credits') return 'legacy_credit'
  return 'other_api'
}

function reportOperation(request: Request, response: Response, startedAt: number): void {
  const operation = operationOf(request)
  if (!operation) return
  // Deliberately exclude URLs, ids, wallet addresses, bodies, and network
  // addresses. Cloudflare samples these coarse service-health records.
  console.info(JSON.stringify({
    event: 'cairn_operation',
    operation,
    method: request.method,
    status: response.status,
    durationMs: Date.now() - startedAt,
  }))
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
  const startedAt = Date.now()
  try {
    const response = await route(env, request)
    reportOperation(request, response, startedAt)
    return response
  } catch (error) {
    if (error instanceof CreditLedgerUnavailable) {
      const response = fail('server', 'Credit service maintenance. Please try again later; do not send another payment.', 503, corsHeaders(request))
      reportOperation(request, response, startedAt)
      return response
    }
    const operation = operationOf(request)
    if (operation) console.error(JSON.stringify({ event: 'cairn_operation_failed', operation, durationMs: Date.now() - startedAt }))
    throw error
  }
  },
  async scheduled(_controller: unknown, env: Env): Promise<void> {
    try {
      const result = await runEscrowMaintenance(env)
      if (result.claimed.length || result.refreshed.length || result.failed.length) {
        console.info(JSON.stringify({
          event: 'cairn_maintenance',
          claimed: result.claimed.length,
          refreshed: result.refreshed.length,
          failed: result.failed.length,
        }))
      }
    } catch (error) {
      console.error(JSON.stringify({
        event: 'cairn_maintenance_failed',
        reason: error instanceof Error ? error.name : 'unknown',
      }))
    }
  },
}
