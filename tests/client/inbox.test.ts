import assert from 'node:assert/strict'
import test from 'node:test'
import { createExamplePlan } from '../../src/lib/example.ts'
import { buildWalletInbox } from '../../src/lib/inbox.ts'
import { publicTrackOf } from '../../src/lib/plan.ts'
import type { TeamInboxTeam } from '../../src/lib/api.ts'

const wallet = 'NQ00 WALLET MEMBER'
const teammate = 'NQ11 TEAM MEMBER'

function teamFrom(
  plan: ReturnType<typeof createExamplePlan>,
  teamId: string,
  role: TeamInboxTeam['role'],
  activity: TeamInboxTeam['activity'] = [],
): TeamInboxTeam {
  return {
    teamId,
    planId: plan.id,
    name: plan.name || plan.input.name,
    role,
    updatedAt: 1_800_000_000_000,
    build: publicTrackOf(plan.build),
    activity,
  }
}

test('combines local next moves with wallet assignments, reviews, rewards, blockers, and activity', () => {
  const personal = createExamplePlan()
  personal.name = 'Personal launch'
  personal.build.milestones[0]!.tasks[0]!.dueDate = '2026-09-20'

  const editorPlan = createExamplePlan()
  editorPlan.name = 'Editor route'
  const editorTasks = editorPlan.build.milestones[0]!.tasks
  Object.assign(editorTasks[0]!, { assignee: wallet, status: 'in_progress' })
  Object.assign(editorTasks[1]!, {
    assignee: wallet,
    status: 'done',
    approvalStatus: 'approved',
    reward: { recipient: wallet, amountLuna: 125_000, transactionHash: 'reward-hash', createdAt: 200 },
  })

  const ownerPlan = createExamplePlan()
  ownerPlan.name = 'Owner route'
  ownerPlan.build.milestones[1]!.blocked = true
  const ownerTasks = ownerPlan.build.milestones[0]!.tasks
  Object.assign(ownerTasks[0]!, { assignee: teammate, status: 'done', approvalStatus: 'pending' })
  // Open assigned work can be funded with a reward before approval.
  Object.assign(ownerTasks[1]!, { assignee: teammate, status: 'in_progress' })

  const teams = [
    teamFrom(editorPlan, 'team-editor', 'editor', [{
      id: 'activity-old', address: teammate, action: 'assigned', taskText: editorTasks[0]!.text, createdAt: 100,
    }]),
    teamFrom(ownerPlan, 'team-owner', 'owner', [{
      id: 'activity-new', address: wallet, action: 'approved', taskText: ownerTasks[1]!.text, createdAt: 300,
    }]),
  ]

  const inbox = buildWalletInbox([personal, ownerPlan], teams, wallet, '2026-09-22')

  assert.equal(inbox.myWork.length, 3)
  assert.equal(inbox.myWork[0]?.routeName, 'Personal launch')
  assert.equal(inbox.myWork.some((item) => item.target.kind === 'team' && item.target.id === 'team-editor'), true)
  assert.equal(inbox.approvals.length, 1)
  assert.equal(inbox.approvals[0]?.target.id, 'team-owner')
  assert.equal(inbox.rewardsToSend.length, 1)
  assert.equal(inbox.rewardsReceived[0]?.amountLuna, 125_000)
  assert.equal(inbox.blocked.length, 1, 'owner Track is not duplicated by the local plan snapshot')
  assert.equal(inbox.activity[0]?.actorIsWallet, true)
  assert.equal(inbox.activity[0]?.id, 'activity-new')
})

test('shows open funded bounties to Editors and unreleased amounts do not count as received', () => {
  const plan = createExamplePlan()
  const task = plan.build.milestones[0]!.tasks[0]!
  Object.assign(task, {
    reward: {
      recipient: '', amountUsdc: '4', escrowTaskId: '1', contractId: 'C'.padEnd(56, 'A'),
      status: 'funded', openBounty: true, transactionHash: 'ab'.repeat(32), createdAt: 200,
    },
  })
  const inbox = buildWalletInbox([], [teamFrom(plan, 'team-bounty', 'editor')], wallet)
  assert.equal(inbox.myWork.some((item) => item.label === 'Open bounty · claim it'), true)
  assert.equal(inbox.rewardsReceived.length, 0)
})

test('returns no wallet actions until an identity is connected', () => {
  const plan = createExamplePlan()
  const inbox = buildWalletInbox([plan], [], null)
  assert.deepEqual(inbox, {
    myWork: [], approvals: [], rewardsToSend: [], rewardsReceived: [], blocked: [], reminders: [], activity: [],
  })
})

test('adds escrow deadline reminders for owners and editors, including a claimable reminder', () => {
  const plan = createExamplePlan()
  const task = plan.build.milestones[0]!.tasks[0]!
  Object.assign(task, {
    assignee: wallet,
    status: 'in_progress',
    approvalStatus: 'pending',
    reward: {
      recipient: wallet, workerAddress: 'G'.padEnd(56, 'A'), amountUsdc: '4',
      escrowTaskId: '1', contractId: 'C'.padEnd(56, 'A'), status: 'proof_submitted',
      proofHash: 'ab'.repeat(32), claimDeadline: Math.floor(Date.parse('2026-09-22T10:00:00Z') / 1000),
      transactionHash: 'cd'.repeat(32), createdAt: 200,
    },
  })

  // The deadline passed earlier today. Reminders must follow the current time,
  // not the start of the day, so the claim action is available right away.
  const afternoon = Math.floor(Date.parse('2026-09-22T12:00:00Z') / 1000)
  const ownerInbox = buildWalletInbox([], [teamFrom(plan, 'team-owner', 'owner')], teammate, '2026-09-22', afternoon)
  assert.equal(ownerInbox.reminders.length, 1)
  assert.equal(ownerInbox.reminders[0]?.kind, 'review_proof')
  assert.equal(ownerInbox.reminders[0]?.claimable, false)
  assert.match(ownerInbox.reminders[0]?.label ?? '', /Claim deadline passed/)

  const editorInbox = buildWalletInbox([], [teamFrom(plan, 'team-editor', 'editor')], wallet, '2026-09-22', afternoon)
  assert.equal(editorInbox.reminders.length, 1)
  assert.equal(editorInbox.reminders[0]?.kind, 'claim_ready')
  assert.equal(editorInbox.reminders[0]?.claimable, true)
  assert.equal(editorInbox.reminders[0]?.teamId, 'team-editor')
  assert.equal(editorInbox.reminders[0]?.taskId, task.id)

  // Before the deadline, the editor sees a due-soon reminder, not a claimable one.
  const upcoming = buildWalletInbox(
    [], [teamFrom(plan, 'team-editor', 'editor')], wallet, '2026-09-20',
    Math.floor(Date.parse('2026-09-20T12:00:00Z') / 1000),
  )
  assert.equal(upcoming.reminders[0]?.kind, 'claim_deadline')
  assert.equal(upcoming.reminders[0]?.claimable, false)
})
