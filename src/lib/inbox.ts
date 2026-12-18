/** Pure cross-route calculations for the wallet action inbox. */
import type { TeamActivity, TeamInboxTeam } from './api'
import { titleOf, type Plan } from './plan'
import { recommendedTask, todayIso } from './tracker'

export interface InboxTarget {
  kind: 'personal' | 'team'
  id: string
}

export interface InboxTaskItem {
  id: string
  target: InboxTarget
  routeName: string
  taskText: string
  milestoneTitle: string
  label: string
  dueDate?: string
  assignee?: string
}

export interface InboxRewardItem extends InboxTaskItem {
  amountLuna?: number
  amountUsdc?: string
  transactionHash?: string
  rewardedAt?: number
  escrow?: boolean
}

export interface InboxBlockedItem {
  id: string
  target: InboxTarget
  routeName: string
  milestoneTitle: string
  openTasks: number
}

export interface InboxActivityItem extends TeamActivity {
  teamId: string
  routeName: string
  actorIsWallet: boolean
  /** Specific label for escrow reward events, when the task reward shows which step happened. */
  label?: string
}

export interface InboxReminderItem extends InboxTaskItem {
  kind: 'review_proof' | 'claim_deadline' | 'claim_ready'
  deadline: number
  claimable: boolean
  teamId: string
  taskId: string
}

export interface WalletInboxData {
  myWork: InboxTaskItem[]
  approvals: InboxTaskItem[]
  rewardsToSend: InboxRewardItem[]
  rewardsReceived: InboxRewardItem[]
  blocked: InboxBlockedItem[]
  reminders: InboxReminderItem[]
  activity: InboxActivityItem[]
}

export function emptyWalletInbox(): WalletInboxData {
  return {
    myWork: [],
    approvals: [],
    rewardsToSend: [],
    rewardsReceived: [],
    blocked: [],
    reminders: [],
    activity: [],
  }
}

function deadlineLabel(deadline: number): string {
  const date = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' }).format(deadline * 1000)
  return date
}

function walletKey(value: string | null | undefined): string {
  return typeof value === 'string' ? value.replace(/\s+/g, '').toUpperCase() : ''
}

function targetFor(team: TeamInboxTeam): InboxTarget {
  return { kind: 'team', id: team.teamId }
}

function sortTasks(items: InboxTaskItem[], today: string): void {
  items.sort((a, b) => {
    const aOverdue = Boolean(a.dueDate && a.dueDate < today)
    const bOverdue = Boolean(b.dueDate && b.dueDate < today)
    if (aOverdue !== bOverdue) return Number(bOverdue) - Number(aOverdue)
    if (a.dueDate && b.dueDate) return a.dueDate.localeCompare(b.dueDate)
    if (a.dueDate) return -1
    if (b.dueDate) return 1
    return a.routeName.localeCompare(b.routeName)
  })
}

/**
 * Combine private local routes with the public Track projection of every team
 * available to the authenticated wallet. No private PRD, notes, priority, or
 * dependency data is needed from the server.
 */
export function buildWalletInbox(
  plans: Plan[],
  teams: TeamInboxTeam[],
  wallet: string | null,
  today = todayIso(),
  nowSeconds = Math.floor(Date.now() / 1000),
): WalletInboxData {
  const inbox = emptyWalletInbox()
  const address = walletKey(wallet)
  if (!address) return inbox

  const ownerTeamPlanIds = new Set(teams.filter((team) => team.role === 'owner').map((team) => team.planId))
  const soonSeconds = nowSeconds + 3 * 24 * 60 * 60

  for (const plan of plans) {
    const next = recommendedTask(plan.build)
    if (next) {
      inbox.myWork.push({
        id: `personal:${plan.id}:${next.task.id}`,
        target: { kind: 'personal', id: plan.id },
        routeName: titleOf(plan),
        taskText: next.task.text,
        milestoneTitle: next.milestone.title,
        label: next.task.status === 'in_progress' ? 'Continue personal work' : 'Personal next move',
        ...(next.task.dueDate ? { dueDate: next.task.dueDate } : {}),
      })
    }

    // A protected owner team is fresher than the local Track snapshot because
    // it includes teammate changes made on other devices.
    if (ownerTeamPlanIds.has(plan.id)) continue
    for (const milestone of plan.build.milestones.filter((item) => item.blocked)) {
      inbox.blocked.push({
        id: `personal:${plan.id}:${milestone.id}`,
        target: { kind: 'personal', id: plan.id },
        routeName: titleOf(plan),
        milestoneTitle: milestone.title,
        openTasks: milestone.tasks.filter((task) => task.status !== 'done').length,
      })
    }
  }

  for (const team of teams) {
    const target = targetFor(team)
    for (const milestone of team.build.milestones) {
      if (milestone.blocked) {
        inbox.blocked.push({
          id: `team:${team.teamId}:${milestone.id}`,
          target,
          routeName: team.name,
          milestoneTitle: milestone.title,
          openTasks: milestone.tasks.filter((task) => task.status !== 'done').length,
        })
      }

      for (const task of milestone.tasks) {
        const taskId = `team:${team.teamId}:${task.id}`
        const common: InboxTaskItem = {
          id: taskId,
          target,
          routeName: team.name,
          taskText: task.text,
          milestoneTitle: milestone.title,
          label: '',
          ...(task.dueDate ? { dueDate: task.dueDate } : {}),
          ...(task.assignee ? { assignee: task.assignee } : {}),
        }

        if (walletKey(task.assignee) === address && task.status !== 'done' && task.approvalStatus !== 'pending') {
          inbox.myWork.push({
            ...common,
            label: task.approvalStatus === 'changes_requested'
              ? 'Changes requested'
              : task.status === 'in_progress' ? 'Continue assigned task' : 'Assigned to you',
          })
        }

        if (team.role === 'owner' && task.approvalStatus === 'pending') {
          inbox.approvals.push({ ...common, label: 'Review completion proof' })
        }

        // Escrow reminders: owners get a nudge before the claim deadline, and
        // the assigned editor gets a one-click claim once the deadline passes.
        const deadline = task.reward?.status === 'proof_submitted' ? task.reward.claimDeadline : undefined
        if (deadline) {
          if (team.role === 'owner') {
            inbox.reminders.push({
              ...common,
              kind: 'review_proof',
              deadline,
              claimable: false,
              teamId: team.teamId,
              taskId: task.id,
              label: nowSeconds >= deadline
                ? `Claim deadline passed (${deadlineLabel(deadline)}) · approve or the editor can claim`
                : `Review proof before ${deadlineLabel(deadline)}`,
            })
          } else if (walletKey(task.assignee) === address) {
            if (nowSeconds >= deadline) {
              inbox.reminders.push({
                ...common,
                kind: 'claim_ready',
                deadline,
                claimable: true,
                teamId: team.teamId,
                taskId: task.id,
                label: 'Claim deadline passed · claim your reward now',
              })
            } else if (deadline <= soonSeconds) {
              inbox.reminders.push({
                ...common,
                kind: 'claim_deadline',
                deadline,
                claimable: false,
                teamId: team.teamId,
                taskId: task.id,
                label: `Claim deadline soon · ${deadlineLabel(deadline)}`,
              })
            }
          }
        }

        if (team.role === 'editor' && task.reward?.openBounty && task.reward.status === 'funded' && !task.assignee && task.status !== 'done') {
          inbox.myWork.push({ ...common, label: 'Open bounty · claim it' })
        }

        if (team.role === 'owner' && task.reward?.openBounty && task.reward.status === 'funded') {
          inbox.rewardsToSend.push({ ...common, label: 'Open bounty · waiting for an Editor' })
        } else if (team.role === 'owner' && task.assignee && !task.reward && task.status !== 'done' && task.approvalStatus !== 'approved') {
          inbox.rewardsToSend.push({ ...common, label: 'Assigned · fund a reward' })
        }

        if (task.reward && walletKey(task.reward.recipient) === address) {
          const escrow = Boolean(task.reward.workerAddress)
          // Escrow rewards count as received only after the owner approves and
          // the contract releases the USDC. Legacy rewards stay visible.
          if (!escrow || task.reward.status === 'released') {
            inbox.rewardsReceived.push({
              ...common,
              label: escrow ? 'USDC escrow reward' : 'Legacy reward',
              amountLuna: task.reward.amountLuna,
              amountUsdc: task.reward.amountUsdc,
              transactionHash: task.reward.releaseTransactionHash ?? task.reward.transactionHash,
              rewardedAt: task.reward.updatedAt ?? task.reward.createdAt,
              escrow,
            })
          }
        }
      }
    }

    for (const entry of team.activity.filter((item) => !(item.action === 'submitted' && item.detail === 'Escrow reward proof_submitted'))) {
      let label: string | undefined
      if (entry.action === 'rewarded') {
        const rewardedTask = team.build.milestones.flatMap((milestone) => milestone.tasks)
          .find((task) => task.id === entry.taskId)
        const reward = rewardedTask?.reward
        if (reward?.workerAddress) {
          label = reward.status === 'released'
            ? 'released the escrow reward'
            : reward.status === 'refunded'
              ? 'refunded the escrow reward'
              : 'funded the escrow reward'
        }
      } else if (entry.action === 'updated' && entry.detail === 'Escrow reward refunded') {
        label = 'refunded the escrow reward'
      }
      inbox.activity.push({
        ...entry,
        teamId: team.teamId,
        routeName: team.name,
        actorIsWallet: walletKey(entry.address) === address,
        ...(label ? { label } : {}),
      })
    }
  }

  sortTasks(inbox.myWork, today)
  sortTasks(inbox.approvals, today)
  sortTasks(inbox.rewardsToSend, today)
  inbox.rewardsReceived.sort((a, b) => (b.rewardedAt ?? 0) - (a.rewardedAt ?? 0))
  inbox.blocked.sort((a, b) => a.routeName.localeCompare(b.routeName))
  inbox.reminders.sort((a, b) => {
    if (a.claimable !== b.claimable) return Number(b.claimable) - Number(a.claimable)
    return a.deadline - b.deadline || a.routeName.localeCompare(b.routeName)
  })
  inbox.activity.sort((a, b) => b.createdAt - a.createdAt)
  inbox.activity = inbox.activity.slice(0, 12)
  return inbox
}
