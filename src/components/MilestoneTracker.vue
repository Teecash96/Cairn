<script setup lang="ts">
import { computed, ref } from 'vue'
import TrackerEditorSheet from './TrackerEditorSheet.vue'
import BountyClaimSheet from './BountyClaimSheet.vue'
import { newId, type BuildPlan, type Milestone, type Task, type TaskStatus } from '../lib/plan'
import {
  allTasks,
  dateRange,
  dependencyError,
  displayDate,
  isOverdue,
  milestoneStatus,
  MILESTONE_STATUS_LABEL,
  nextStatus,
  projectStats,
  recommendedTask,
  taskIsBlocked,
  taskMap,
  TASK_STATUS_LABEL,
  type MilestoneStatus,
} from '../lib/tracker'
import { shortAddress } from '../lib/units'
import type { TeamAccess, TeamMember } from '../lib/api'

const REWARD_STATUS_LABEL: Record<NonNullable<Task['reward']>['status'] & string, string> = {
  funded: 'In escrow',
  proof_submitted: 'Proof submitted',
  released: 'Released',
  refunded: 'Refunded',
}

function rewardLabel(reward: NonNullable<Task['reward']>): string {
  if (reward.openBounty && reward.amountUsdc && reward.status) {
    return `${reward.amountUsdc} USDC · Open bounty`
  }
  if (reward.workerAddress && reward.amountUsdc && reward.status) {
    return `${reward.amountUsdc} USDC · ${REWARD_STATUS_LABEL[reward.status]}`
  }
  if (reward.amountLuna) return 'Legacy reward'
  return 'Reward'
}

function rewardLink(reward: NonNullable<Task['reward']>): string | null {
  if (!reward.escrowTaskId && !reward.workerAddress && !reward.amountUsdc && !reward.contractId) return null
  const hash = reward.releaseTransactionHash ?? reward.refundTransactionHash ?? reward.proofTransactionHash ?? reward.transactionHash
  return hash ? `https://stellar.expert/explorer/testnet/tx/${hash}` : null
}

function deadlinePassed(task: Task): boolean {
  return Boolean(task.reward?.claimDeadline && Math.floor(Date.now() / 1000) >= task.reward.claimDeadline)
}

function deadlineLabel(task: Task): string {
  if (!task.reward?.claimDeadline) return ''
  return new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' }).format(task.reward.claimDeadline * 1000)
}

const build = defineModel<BuildPlan>({ required: true })
const { readOnly = false, editing = false, teamMode = false, teamAddress = '', teamRole, teamMembers = [], teamBusy = false } = defineProps<{
  readOnly?: boolean
  editing?: boolean
  /** Team workspaces expose only the public tracker fields. */
  teamMode?: boolean
  teamAddress?: string
  teamRole?: TeamAccess
  teamMembers?: TeamMember[]
  teamBusy?: boolean
}>()

const emit = defineEmits<{
  'team-task': [taskId: string, operation: 'assign' | 'submit' | 'approve' | 'return' | 'refund' | 'claim' | 'claim-bounty', value?: string]
  'team-reward': [address: string]
}>()

type View = 'board' | 'timeline'
type Filter = 'all' | TaskStatus | 'blocked' | 'mine'
type EditorState =
  | { mode: 'task'; milestoneId: string; task?: Task }
  | { mode: 'milestone'; milestone?: Milestone }
  | null

const view = ref<View>('board')
const filter = ref<Filter>('all')
const filterOptions = computed<Filter[]>(() => teamMode ? ['all', 'mine', 'todo', 'in_progress', 'done', 'blocked'] : ['all', 'todo', 'in_progress', 'done', 'blocked'])
const editor = ref<EditorState>(null)
const claiming = ref<Task | null>(null)

const stats = computed(() => projectStats(build.value))
const recommendation = computed(() => recommendedTask(build.value))
const projectTasks = computed(() => allTasks(build.value))
const projectTaskMap = computed(() => taskMap(build.value))
const assignableMembers = computed(() => teamMembers.filter((member) => member.role === 'editor'))
const datedMilestones = computed(() => build.value.milestones.filter((milestone) => milestone.startDate || milestone.dueDate))
const undatedMilestones = computed(() => build.value.milestones.filter((milestone) => !milestone.startDate && !milestone.dueDate))
const editorMilestoneTitle = computed(() => {
  const state = editor.value
  if (!state || state.mode !== 'task') return undefined
  return build.value.milestones.find((item) => item.id === state.milestoneId)?.title
})

function cloneTask(task: Task): Task {
  return {
    id: task.id,
    text: task.text,
    status: task.status,
    priority: task.priority,
    labels: [...task.labels],
    notes: task.notes,
    ...(task.dueDate ? { dueDate: task.dueDate } : {}),
    dependsOn: [...task.dependsOn],
    ...(task.assignee ? { assignee: task.assignee } : {}),
    ...(task.approvalStatus ? { approvalStatus: task.approvalStatus } : {}),
    ...(task.completionNote ? { completionNote: task.completionNote } : {}),
    ...(task.reviewNote ? { reviewNote: task.reviewNote } : {}),
    ...(task.reward ? { reward: { ...task.reward } } : {}),
  }
}

function cloneMilestone(milestone: Milestone): Milestone {
  return {
    id: milestone.id,
    title: milestone.title,
    outcome: milestone.outcome,
    tasks: milestone.tasks.map(cloneTask),
    ...(milestone.startDate ? { startDate: milestone.startDate } : {}),
    ...(milestone.dueDate ? { dueDate: milestone.dueDate } : {}),
    blocked: milestone.blocked,
  }
}

function cloneBuild(value: BuildPlan): BuildPlan {
  return {
    mvpScope: [...value.mvpScope],
    milestones: value.milestones.map(cloneMilestone),
    risks: [...value.risks],
    acceptanceTests: [...value.acceptanceTests],
    nextAction: value.nextAction,
  }
}

function replaceBuild(mutator: (next: BuildPlan) => void): void {
  const next = cloneBuild(build.value)
  mutator(next)
  build.value = next
}

function taskBlocked(task: Task): boolean {
  return taskIsBlocked(task, projectTaskMap.value)
}

function matches(task: Task, milestone: Milestone): boolean {
  if (filter.value === 'all') return true
  if (filter.value === 'blocked') return taskBlocked(task) || milestone.blocked
  if (filter.value === 'mine') return Boolean(teamAddress) && task.assignee === teamAddress.replace(/\s+/g, '').toUpperCase()
  return task.status === filter.value
}

function filteredTasks(milestone: Milestone): Task[] {
  return milestone.tasks.filter((task) => matches(task, milestone))
}

function milestoneVisible(milestone: Milestone): boolean {
  if (filter.value === 'all') return true
  return milestone.tasks.some((task) => matches(task, milestone)) || (filter.value === 'blocked' && milestone.blocked)
}

const visibleDatedMilestones = computed(() => datedMilestones.value.filter(milestoneVisible))
const visibleUndatedMilestones = computed(() => undatedMilestones.value.filter(milestoneVisible))

function statusFor(milestone: Milestone): MilestoneStatus {
  return milestoneStatus(milestone)
}

function cycleStatus(task: Task): void {
  if (readOnly) return
  replaceBuild((next) => {
    for (const milestone of next.milestones) {
      const found = milestone.tasks.find((candidate) => candidate.id === task.id)
      if (found) found.status = nextStatus(found.status)
    }
  })
}

function openTask(milestoneId: string, task?: Task): void {
  if (readOnly || !editing) return
  editor.value = { mode: 'task', milestoneId, ...(task ? { task: cloneTask(task) } : {}) }
}

function openMilestone(milestone?: Milestone): void {
  if (readOnly || !editing) return
  editor.value = { mode: 'milestone', ...(milestone ? { milestone: cloneMilestone(milestone) } : {}) }
}

function closeEditor(): void {
  editor.value = null
}

function saveTask(task: Task): void {
  const state = editor.value
  if (!state || state.mode !== 'task') return
  const problem = dependencyError(task.id, task.dependsOn, build.value)
  if (problem) return
  replaceBuild((next) => {
    const milestone = next.milestones.find((candidate) => candidate.id === state.milestoneId)
    if (!milestone) return
    const index = milestone.tasks.findIndex((candidate) => candidate.id === task.id)
    if (index === -1) milestone.tasks.push(cloneTask(task))
    else milestone.tasks[index] = cloneTask(task)
  })
  closeEditor()
}

function saveMilestone(milestone: Milestone): void {
  const state = editor.value
  if (!state || state.mode !== 'milestone') return
  replaceBuild((next) => {
    const index = state.milestone ? next.milestones.findIndex((candidate) => candidate.id === milestone.id) : -1
    if (index === -1) next.milestones.push(cloneMilestone(milestone))
    else next.milestones[index] = { ...cloneMilestone(milestone), tasks: next.milestones[index]?.tasks ?? [] }
  })
  closeEditor()
}

function removeTask(id: string): void {
  if (!window.confirm('Remove this task?')) return
  replaceBuild((next) => {
    for (const milestone of next.milestones) milestone.tasks = milestone.tasks.filter((task) => task.id !== id)
    for (const milestone of next.milestones) {
      for (const task of milestone.tasks) task.dependsOn = task.dependsOn.filter((dependency) => dependency !== id)
    }
  })
  closeEditor()
}

function removeMilestone(id: string): void {
  if (!window.confirm('Remove this milestone and its tasks?')) return
  const removed = build.value.milestones.find((milestone) => milestone.id === id)
  const removedIds = new Set(removed?.tasks.map((task) => task.id) ?? [])
  replaceBuild((next) => {
    next.milestones = next.milestones.filter((milestone) => milestone.id !== id)
    for (const milestone of next.milestones) {
      for (const task of milestone.tasks) task.dependsOn = task.dependsOn.filter((dependency) => !removedIds.has(dependency))
    }
  })
  closeEditor()
}

function moveMilestone(index: number, direction: -1 | 1): void {
  const target = index + direction
  if (!editing || readOnly || target < 0 || target >= build.value.milestones.length) return
  replaceBuild((next) => {
    const [item] = next.milestones.splice(index, 1)
    if (item) next.milestones.splice(target, 0, item)
  })
}

function taskPosition(milestone: Milestone, taskId: string): number {
  return milestone.tasks.findIndex((task) => task.id === taskId)
}

function moveTask(milestoneId: string, taskId: string, direction: -1 | 1): void {
  if (!editing || readOnly) return
  replaceBuild((next) => {
    const milestone = next.milestones.find((candidate) => candidate.id === milestoneId)
    if (!milestone) return
    const index = taskPosition(milestone, taskId)
    const target = index + direction
    if (index < 0 || target < 0 || target >= milestone.tasks.length) return
    const [item] = milestone.tasks.splice(index, 1)
    if (item) milestone.tasks.splice(target, 0, item)
  })
}

function newTask(milestoneId: string): void {
  openTask(milestoneId, {
    id: newId(),
    text: '',
    status: 'todo',
    priority: 'medium',
    labels: [],
    notes: '',
    dependsOn: [],
  })
}

function newMilestone(): void {
  openMilestone({ id: newId(), title: '', outcome: '', tasks: [], blocked: false })
}

function assignTask(taskId: string, event: Event): void {
  const value = (event.target as HTMLSelectElement).value
  if (value) emit('team-task', taskId, 'assign', value)
}

function submitTask(task: Task): void {
  const note = window.prompt('Add a completion note or proof link for the owner.')?.trim()
  if (note) emit('team-task', task.id, 'submit', note)
}

function returnTask(task: Task): void {
  const note = window.prompt('Tell the assignee what must change.')?.trim()
  if (note) emit('team-task', task.id, 'return', note)
}

function refundReward(task: Task): void {
  const amount = task.reward?.amountUsdc ? `${task.reward.amountUsdc} USDC ` : ''
  const signer = task.reward?.ownerAddress
    ? 'Your connected Stellar wallet will sign the refund transaction.'
    : 'Cairn\'s Stellar service signer will refund the funder.'
  if (!window.confirm(`Refund the ${amount}escrow reward? This cancels the reward and returns the tokens to the funder. ${signer} This cannot be undone.`)) return
  emit('team-task', task.id, 'refund')
}

function claimBounty(task: Task): void {
  if (!task.reward?.openBounty) return
  claiming.value = task
}

function submitClaim(address: string): void {
  const task = claiming.value
  if (!task) return
  claiming.value = null
  emit('team-task', task.id, 'claim-bounty', address)
}

function claimReward(task: Task): void {
  const amount = task.reward?.amountUsdc ? `${task.reward.amountUsdc} USDC ` : ''
  if (!window.confirm(`Claim the ${amount}reward? The claim deadline passed. The reward goes to the worker Stellar address recorded on the escrow task.`)) return
  emit('team-task', task.id, 'claim')
}
</script>

<template>
  <div class="tracker" aria-labelledby="tracker-heading">
    <section class="tracker-summary" aria-labelledby="tracker-heading">
      <div>
        <p class="eyebrow">Project tracker</p>
        <h3 id="tracker-heading">Move the work forward</h3>
        <p class="muted tracker-summary__copy">Cairn seeded the structure. You own the dates and the next move.</p>
      </div>
      <div class="tracker-progress" :aria-label="`${stats.progress}% of tasks complete`">
        <strong>{{ stats.progress }}%</strong>
        <span>{{ stats.completedTasks }}/{{ stats.totalTasks }} done</span>
      </div>
    </section>

    <div class="stat-grid" aria-label="Project status">
      <div class="stat"><strong>{{ stats.totalTasks }}</strong><span>Tasks</span></div>
      <div class="stat"><strong>{{ stats.blockedTasks + stats.blockedMilestones }}</strong><span>Blocked</span></div>
      <div class="stat"><strong>{{ stats.overdueTasks }}</strong><span>Overdue</span></div>
    </div>
    <div class="progress-track" role="progressbar" :aria-valuenow="stats.progress" aria-valuemin="0" aria-valuemax="100" aria-label="Project progress">
      <span class="progress-track__fill" :style="{ width: `${stats.progress}%` }" />
    </div>

    <section v-if="!teamMode" class="next-work" aria-labelledby="next-work-heading">
      <h3 id="next-work-heading">{{ recommendation ? 'Next recommended task' : stats.totalTasks === 0 ? 'Add your first task' : stats.completedTasks === stats.totalTasks ? 'All tasks complete' : 'Resolve a blocker to continue' }}</h3>
      <template v-if="recommendation">
        <p>{{ recommendation.task.text }}</p>
        <p class="muted">{{ recommendation.milestone.title }} · {{ recommendation.reason }}</p>
        <button v-if="!readOnly && editing" type="button" class="btn btn--secondary" @click="openTask(recommendation.milestone.id, recommendation.task)">Open task</button>
      </template>
      <p v-else class="muted">{{ stats.totalTasks === 0 ? 'Create a milestone and add the work needed for your first release.' : stats.completedTasks === stats.totalTasks ? 'Review your acceptance tests before releasing.' : 'Remaining tasks have unfinished dependencies or belong to a blocked milestone.' }}</p>
    </section>

    <div class="view-toggle" role="group" aria-label="Tracker view">
      <button type="button" class="toggle" :class="{ 'toggle--on': view === 'board' }" :aria-pressed="view === 'board'" @click="view = 'board'">Board</button>
      <button type="button" class="toggle" :class="{ 'toggle--on': view === 'timeline' }" :aria-pressed="view === 'timeline'" @click="view = 'timeline'">Timeline</button>
    </div>

    <p v-if="teamMode && view === 'timeline' && teamRole === 'owner'" class="assignment-help muted">Switch to Board to assign tasks and review teammate submissions.</p>

    <div class="filters" role="group" aria-label="Filter tasks">
      <button v-for="option in filterOptions" :key="option" type="button" class="filter" :class="{ 'filter--on': filter === option }" :aria-pressed="filter === option" @click="filter = option">
        {{ option === 'all' ? 'All' : option === 'mine' ? 'My tasks' : option === 'in_progress' ? 'In progress' : option === 'todo' ? 'To do' : option === 'done' ? 'Done' : 'Blocked' }}
      </button>
    </div>

    <section v-if="view === 'board'" class="board" aria-labelledby="board-heading">
      <div class="section-heading">
        <h4 id="board-heading">Milestone lanes</h4>
        <button v-if="editing && !readOnly" type="button" class="btn btn--secondary btn--sm" @click="newMilestone">Add milestone</button>
      </div>
      <div v-if="!build.milestones.length" class="empty-track muted">No milestones yet. Add one to give the project a first lane.</div>
      <article v-for="(milestone, milestoneIndex) in build.milestones" v-show="milestoneVisible(milestone)" :key="milestone.id" class="lane" :class="{ 'lane--blocked': milestone.blocked }">
        <header class="lane__head">
          <div class="lane__title">
            <span class="step-number" aria-hidden="true">{{ milestoneIndex + 1 }}</span>
            <div>
              <h5>{{ milestone.title || `Milestone ${milestoneIndex + 1}` }}</h5>
              <p class="muted">{{ milestone.outcome || 'Add the outcome this lane should deliver.' }}</p>
              <span class="lane__meta">{{ dateRange(milestone) }} · {{ MILESTONE_STATUS_LABEL[statusFor(milestone)] }}</span>
            </div>
          </div>
          <div v-if="editing && !readOnly" class="lane__controls">
            <button type="button" class="icon-btn icon-btn--small" aria-label="Edit milestone" @click="openMilestone(milestone)">✎</button>
            <button type="button" class="icon-btn icon-btn--small" :disabled="milestoneIndex === 0" aria-label="Move milestone up" @click="moveMilestone(milestoneIndex, -1)">↑</button>
            <button type="button" class="icon-btn icon-btn--small" :disabled="milestoneIndex === build.milestones.length - 1" aria-label="Move milestone down" @click="moveMilestone(milestoneIndex, 1)">↓</button>
          </div>
        </header>

        <div class="lane__tasks">
          <article v-for="task in filteredTasks(milestone)" :key="task.id" class="track-task" :class="{ 'track-task--blocked': taskBlocked(task), 'track-task--done': task.status === 'done' }">
            <button type="button" class="task-open" :aria-label="`${editing && !readOnly ? 'Edit' : 'View'} task: ${task.text}`" @click="openTask(milestone.id, task)">
              <span class="status-dot" :class="`status-dot--${task.status}`" aria-hidden="true" />
              <span class="task-open__text">{{ task.text }}</span>
              <span v-if="taskBlocked(task) && !readOnly" class="badge badge--blocked">Blocked</span>
            </button>
            <div class="task-meta">
              <span v-for="label in task.labels" :key="label" class="badge badge--label">{{ label }}</span>
              <span v-if="teamMode && task.assignee" class="badge badge--assignee">Assigned {{ shortAddress(task.assignee) }}</span>
              <span v-if="teamMode && task.approvalStatus === 'pending'" class="badge badge--pending">Awaiting approval</span>
              <span v-if="teamMode && task.approvalStatus === 'approved'" class="badge badge--approved">Approved</span>
              <span v-if="teamMode && task.approvalStatus === 'changes_requested'" class="badge badge--blocked">Changes requested</span>
              <span v-if="task.dueDate" class="due" :class="{ 'due--late': isOverdue(task) }">{{ isOverdue(task) ? 'Overdue' : 'Due' }} {{ displayDate(task.dueDate) }}</span>
              <a v-if="task.reward && rewardLink(task.reward)" class="badge badge--reward" :href="rewardLink(task.reward) ?? undefined" target="_blank" rel="noopener noreferrer" @click.stop>{{ rewardLabel(task.reward) }} ↗</a>
              <span v-else-if="task.reward" class="badge badge--reward">{{ rewardLabel(task.reward) }}</span>
            </div>
            <div v-if="teamMode && task.reward?.openBounty && task.reward.status === 'funded'" class="task-proof"><strong>Open bounty:</strong> Any Editor can claim this task and add their Stellar address for the reward.</div>
            <div v-if="teamMode && task.reward?.status === 'proof_submitted' && task.reward.claimDeadline" class="task-proof"><strong>Claim deadline:</strong> {{ deadlineLabel(task) }}<template v-if="deadlinePassed(task)"> · Deadline passed</template></div>
            <div v-if="teamMode && task.completionNote" class="task-proof"><strong>Completion:</strong> {{ task.completionNote }}</div>
            <div v-if="teamMode && task.reviewNote" class="task-proof task-proof--return"><strong>Owner:</strong> {{ task.reviewNote }}</div>
            <div v-if="teamMode && !readOnly" class="team-task-actions">
              <select v-if="teamRole === 'owner' && assignableMembers.length" class="input assignment-select" :value="task.assignee ?? ''" :disabled="teamBusy" aria-label="Assign task to an Editor" @change="assignTask(task.id, $event)">
                <option value="" disabled>Assign an Editor</option>
                <option v-for="member in assignableMembers" :key="member.address" :value="member.address">{{ shortAddress(member.address) }}</option>
              </select>
              <span v-else-if="teamRole === 'owner'" class="assignment-empty muted">Add an Editor to assign this task.</span>
              <button v-if="teamRole === 'editor' && task.assignee === teamAddress.replace(/\s+/g, '').toUpperCase() && task.approvalStatus !== 'pending' && task.approvalStatus !== 'approved' && !(task.reward?.escrowTaskId && task.reward.status && task.reward.status !== 'funded')" type="button" class="btn btn--secondary btn--sm" :disabled="teamBusy" @click="submitTask(task)">Submit work</button>
              <button v-if="teamRole === 'editor' && task.reward?.openBounty && task.reward.status === 'funded' && !task.assignee" type="button" class="btn btn--primary btn--sm" :disabled="teamBusy" @click="claimBounty(task)">Claim bounty</button>
              <button v-if="task.reward?.status === 'proof_submitted' && deadlinePassed(task) && (teamRole === 'owner' || task.assignee === teamAddress.replace(/\s+/g, '').toUpperCase())" type="button" class="btn btn--primary btn--sm" :disabled="teamBusy" @click="claimReward(task)">Claim reward</button>
              <template v-if="teamRole === 'owner' && task.approvalStatus === 'pending'">
                <button type="button" class="btn btn--primary btn--sm" :disabled="teamBusy" @click="emit('team-task', task.id, 'approve')">Approve</button>
                <button v-if="task.reward?.status !== 'proof_submitted'" type="button" class="btn btn--secondary btn--sm" :disabled="teamBusy" @click="returnTask(task)">Return</button>
                <span v-else class="assignment-empty muted">Proof is on Stellar. Approve it, or let the claim deadline pass.</span>
              </template>
              <button
                v-if="teamRole === 'owner' && task.assignee && !task.reward && task.status !== 'done' && task.approvalStatus !== 'approved'"
                type="button"
                class="btn btn--primary btn--sm"
                :disabled="teamBusy"
                @click="emit('team-reward', task.assignee)"
              >
                Fund USDC reward
              </button>
              <button
                v-if="teamRole === 'owner' && task.reward?.status === 'funded' && task.reward.escrowTaskId"
                type="button"
                class="btn btn--secondary btn--sm"
                :disabled="teamBusy"
                @click="refundReward(task)"
              >
                Refund reward
              </button>
            </div>
            <div class="task-actions">
              <button type="button" class="status-button" :disabled="readOnly || teamMode" :aria-label="`Change status, currently ${TASK_STATUS_LABEL[task.status]}`" @click.stop="cycleStatus(task)">{{ TASK_STATUS_LABEL[task.status] }}</button>
              <template v-if="editing && !readOnly">
                <button type="button" class="icon-btn icon-btn--small" :disabled="taskPosition(milestone, task.id) === 0" aria-label="Move task up" @click="moveTask(milestone.id, task.id, -1)">↑</button>
                <button type="button" class="icon-btn icon-btn--small" :disabled="taskPosition(milestone, task.id) === milestone.tasks.length - 1" aria-label="Move task down" @click="moveTask(milestone.id, task.id, 1)">↓</button>
              </template>
            </div>
          </article>
          <p v-if="!filteredTasks(milestone).length" class="empty-lane muted">No tasks match this filter.</p>
        </div>
        <button v-if="editing && !readOnly" type="button" class="btn btn--ghost btn--block add-task" @click="newTask(milestone.id)">Add task</button>
      </article>
    </section>

    <section v-else class="timeline" aria-labelledby="timeline-heading">
      <div class="section-heading">
        <div>
          <h4 id="timeline-heading">Timeline</h4>
          <p class="muted">Dates stay empty until you choose them.</p>
        </div>
        <button v-if="editing && !readOnly" type="button" class="btn btn--secondary btn--sm" @click="newMilestone">Add milestone</button>
      </div>

        <div v-if="visibleDatedMilestones.length" class="timeline-group">
          <p class="eyebrow">Scheduled</p>
        <article v-for="milestone in visibleDatedMilestones" :key="milestone.id" class="timeline-lane">
          <div class="timeline-lane__bar" :class="`timeline-lane__bar--${statusFor(milestone)}`" />
          <div class="timeline-lane__body">
            <div class="timeline-lane__head">
              <div><h5>{{ milestone.title }}</h5><p class="muted">{{ dateRange(milestone) }}</p></div>
              <button v-if="editing && !readOnly" type="button" class="icon-btn icon-btn--small" aria-label="Edit milestone" @click="openMilestone(milestone)">✎</button>
            </div>
            <ul class="timeline-tasks">
              <li v-for="task in filteredTasks(milestone)" :key="task.id" :class="{ 'timeline-task--late': isOverdue(task) }">
                <span class="status-dot" :class="`status-dot--${task.status}`" aria-hidden="true" />
                <span>{{ task.text }}</span>
                <span v-for="label in task.labels" :key="label" class="badge badge--label">{{ label }}</span>
                <span v-if="task.dueDate" class="due">{{ isOverdue(task) ? 'Overdue' : 'Due' }} {{ displayDate(task.dueDate) }}</span>
                <span v-if="task.reward" class="badge badge--reward">{{ rewardLabel(task.reward) }}</span>
              </li>
            </ul>
          </div>
        </article>
      </div>

      <div v-if="visibleUndatedMilestones.length" class="timeline-group">
        <p class="eyebrow">Undated</p>
        <article v-for="milestone in visibleUndatedMilestones" :key="milestone.id" class="timeline-lane timeline-lane--undated">
          <div class="timeline-lane__bar timeline-lane__bar--todo" />
          <div class="timeline-lane__body">
            <div class="timeline-lane__head">
              <div><h5>{{ milestone.title || 'Untitled milestone' }}</h5><p class="muted">No milestone dates yet</p></div>
              <button v-if="editing && !readOnly" type="button" class="icon-btn icon-btn--small" aria-label="Edit milestone" @click="openMilestone(milestone)">✎</button>
            </div>
            <ul class="timeline-tasks">
              <li v-for="task in filteredTasks(milestone)" :key="task.id">
                <span class="status-dot" :class="`status-dot--${task.status}`" aria-hidden="true" />
                <span>{{ task.text }}</span>
                <span v-for="label in task.labels" :key="label" class="badge badge--label">{{ label }}</span>
                <span v-if="task.dueDate" class="due">Due {{ displayDate(task.dueDate) }}</span>
                <span v-if="task.reward" class="badge badge--reward">{{ rewardLabel(task.reward) }}</span>
              </li>
            </ul>
          </div>
        </article>
      </div>
      <p v-if="!datedMilestones.length && !undatedMilestones.length" class="empty-track muted">No milestones yet.</p>
      <p v-else-if="!visibleDatedMilestones.length && !visibleUndatedMilestones.length" class="empty-track muted">No items match this filter.</p>
    </section>

    <p v-if="readOnly" class="shared-note faint">Shared view shows progress, dates, and labels. Notes, priorities, and dependency details stay private.</p>

    <BountyClaimSheet
      v-if="claiming"
      :key="claiming.id"
      :task="claiming"
      @claim="submitClaim"
      @close="claiming = null"
    />

    <TrackerEditorSheet
      v-if="editor"
      :key="editor.mode === 'task' ? `task-${editor.task?.id ?? 'new'}` : `milestone-${editor.milestone?.id ?? 'new'}`"
      :mode="editor.mode"
      :task="editor.mode === 'task' ? editor.task : undefined"
      :milestone="editor.mode === 'milestone' ? editor.milestone : undefined"
      :milestone-title="editorMilestoneTitle"
      :all-tasks="projectTasks"
      :public-only="teamMode"
      @close="closeEditor"
      @save-task="saveTask"
      @save-milestone="saveMilestone"
      @remove-task="removeTask"
      @remove-milestone="removeMilestone"
    />
  </div>
</template>

<style scoped>
.next-work { display: grid; gap: var(--s3); padding: var(--s4); background: var(--accent-subtle); border: 1px solid var(--accent-line); border-radius: var(--r-md); overflow-wrap: anywhere; }
.next-work h3 { font-size: 1rem; }
.next-work p { font-size: 1rem; line-height: var(--leading); }
.next-work .muted { font-size: .875rem; }
.next-work button { justify-self: start; }
.tracker { display: flex; flex-direction: column; gap: var(--s4); }
.eyebrow { margin: 0 0 var(--s1); color: var(--accent); font-size: var(--text-xs); font-weight: 750; letter-spacing: .08em; text-transform: uppercase; }
.tracker-summary { display: flex; align-items: flex-start; justify-content: space-between; gap: var(--s4); }
.tracker-summary h3 { font-size: var(--text-lg); }
.tracker-summary__copy { margin-top: var(--s2); max-width: 34rem; font-size: var(--text-sm); line-height: var(--leading); }
.tracker-progress { display: flex; flex: 0 0 auto; flex-direction: column; align-items: flex-end; color: var(--text-muted); font-size: var(--text-xs); }
.tracker-progress strong { color: var(--text); font-size: var(--text-xl); letter-spacing: -.03em; }
.stat-grid { display: grid; grid-template-columns: repeat(3, 1fr); gap: var(--s2); }
.stat { display: flex; flex-direction: column; gap: 2px; padding: var(--s3); border: 1px solid var(--line); border-radius: var(--r-md); background: var(--surface-sunken); }
.stat strong { font-size: var(--text-lg); }
.stat span { color: var(--text-muted); font-size: var(--text-xs); }
.progress-track { height: 6px; overflow: hidden; border-radius: var(--r-full); background: var(--surface-sunken); }
.progress-track__fill { display: block; height: 100%; border-radius: inherit; background: var(--accent); transition: width 220ms ease; }
.view-toggle { display: flex; gap: var(--s1); padding: 3px; border: 1px solid var(--line); border-radius: var(--r-md); background: var(--surface-sunken); }
.assignment-help { padding: var(--s3); border: 1px solid var(--accent-line); border-radius: var(--r-sm); background: var(--accent-subtle); font-size: var(--text-xs); line-height: var(--leading); }
.toggle { flex: 1; min-height: 38px; border-radius: var(--r-sm); color: var(--text-muted); font-size: var(--text-sm); font-weight: 650; }
.toggle--on { background: var(--surface); color: var(--text); box-shadow: 0 1px 2px rgb(16 18 27 / 7%); }
.filters { display: flex; gap: var(--s2); overflow-x: auto; padding-bottom: 2px; }
.filter { flex: 0 0 auto; min-height: 36px; padding: 0 var(--s3); border: 1px solid var(--line); border-radius: var(--r-full); color: var(--text-muted); font-size: var(--text-xs); font-weight: 650; white-space: nowrap; }
.filter--on { border-color: var(--accent-line); background: var(--accent-subtle); color: var(--accent); }
.board, .timeline { display: flex; flex-direction: column; gap: var(--s3); }
.section-heading { display: flex; align-items: center; justify-content: space-between; gap: var(--s3); }
.section-heading h4 { font-size: var(--text-md); }
.empty-track { padding: var(--s6) var(--s4); border: 1px dashed var(--line-strong); border-radius: var(--r-md); text-align: center; font-size: var(--text-sm); }
.lane { display: flex; flex-direction: column; gap: var(--s3); padding: var(--s4); border: 1px solid var(--line); border-radius: var(--r-md); background: var(--surface); }
.lane--blocked { border-color: color-mix(in srgb, var(--danger) 35%, var(--line)); }
.lane__head { display: flex; align-items: flex-start; justify-content: space-between; gap: var(--s3); }
.lane__title { display: flex; align-items: flex-start; gap: var(--s3); min-width: 0; }
.step-number { display: grid; flex: 0 0 26px; place-items: center; width: 26px; height: 26px; border-radius: 50%; background: var(--accent-subtle); color: var(--accent); font-size: var(--text-xs); font-weight: 750; }
.lane h5, .timeline-lane h5 { font-size: var(--text-md); }
.lane p { margin-top: var(--s1); font-size: var(--text-sm); line-height: var(--leading); }
.lane__meta { display: block; margin-top: var(--s2); color: var(--text-faint); font-size: var(--text-xs); }
.lane__controls, .task-actions { display: flex; align-items: center; gap: var(--s1); }
.icon-btn { display: grid; flex: 0 0 40px; place-items: center; width: 40px; height: 40px; border-radius: 50%; color: var(--text-muted); font-size: 20px; line-height: 1; }
.icon-btn:hover:not(:disabled) { background: var(--surface-sunken); color: var(--text); }
.icon-btn--small { flex-basis: 32px; width: 32px; height: 32px; font-size: var(--text-md); }
.lane__tasks { display: flex; flex-direction: column; gap: var(--s2); }
.track-task { display: grid; grid-template-columns: 1fr auto; gap: var(--s1) var(--s2); padding: var(--s3); border: 1px solid var(--line); border-radius: var(--r-sm); background: var(--surface-sunken); }
.track-task--blocked { border-color: color-mix(in srgb, var(--danger) 35%, var(--line)); }
.track-task--done { opacity: .76; }
.task-open { display: flex; align-items: flex-start; gap: var(--s2); min-width: 0; padding: 0; text-align: left; }
.task-open__text { min-width: 0; color: var(--text); font-size: var(--text-sm); line-height: var(--leading); }
.track-task--done .task-open__text { color: var(--text-muted); text-decoration: line-through; }
.status-dot { display: block; flex: 0 0 9px; width: 9px; height: 9px; margin-top: .42em; border-radius: 50%; background: var(--line-strong); }
.status-dot--in_progress { background: var(--accent); }
.status-dot--done { background: var(--success); }
.badge--blocked { color: var(--danger); background: var(--danger-subtle); border-color: color-mix(in srgb, var(--danger) 35%, var(--line)); }
.task-meta { display: flex; flex-wrap: wrap; grid-column: 1 / -1; gap: var(--s1); padding-left: calc(9px + var(--s2)); }
.badge--label { text-transform: none; letter-spacing: 0; }
.due { color: var(--text-muted); font-size: var(--text-xs); }
.due--late, .timeline-task--late .due { color: var(--danger); font-weight: 650; }
.status-button { min-height: 32px; padding: 0 var(--s2); border: 1px solid var(--line); border-radius: var(--r-sm); color: var(--text-muted); font-size: var(--text-xs); font-weight: 650; white-space: nowrap; }
.status-button:not(:disabled):hover { border-color: var(--accent-line); color: var(--accent); }
.empty-lane { padding: var(--s2) 0; font-size: var(--text-xs); }
.add-task { align-self: stretch; }
.assignment-empty { font-size: var(--text-xs); line-height: var(--leading); }
.timeline { gap: var(--s5); }
.timeline-group { display: flex; flex-direction: column; gap: var(--s3); }
.timeline-lane { display: grid; grid-template-columns: 4px 1fr; gap: var(--s3); }
.timeline-lane__bar { border-radius: var(--r-full); background: var(--accent); }
.timeline-lane__bar--done { background: var(--success); }
.timeline-lane__bar--blocked { background: var(--danger); }
.timeline-lane__bar--todo { background: var(--line-strong); }
.timeline-lane__body { display: flex; flex-direction: column; gap: var(--s3); padding: var(--s3); border: 1px solid var(--line); border-radius: var(--r-md); background: var(--surface); }
.timeline-lane__head { display: flex; align-items: flex-start; justify-content: space-between; gap: var(--s3); }
.timeline-lane p { margin-top: var(--s1); font-size: var(--text-sm); }
.timeline-tasks { display: flex; flex-direction: column; gap: var(--s2); margin: 0; padding: 0; list-style: none; }
.timeline-tasks li { display: flex; align-items: flex-start; gap: var(--s2); color: var(--text-muted); font-size: var(--text-sm); line-height: var(--leading); }
.timeline-tasks li > span:nth-child(2) { flex: 1; }
.timeline-lane--undated .timeline-lane__body { background: var(--surface-sunken); }
.shared-note { padding-top: var(--s2); border-top: 1px solid var(--line); font-size: var(--text-xs); line-height: var(--leading); }

@media (max-width: 25rem) {
  .lane__head { flex-direction: column; }
  .lane__controls { align-self: flex-end; }
  .track-task { grid-template-columns: 1fr; }
  .task-actions { justify-content: space-between; }
}
@media (prefers-reduced-motion: reduce) { .progress-track__fill { transition: none; } }
.badge--assignee { background: var(--accent-soft); color: var(--accent); }
.badge--pending { background: var(--warning-subtle); color: var(--text); }
.badge--approved { background: var(--success-subtle); color: var(--text); }
.team-task-actions { display: flex; flex-wrap: wrap; gap: var(--s2); align-items: center; min-width: 0; }
.assignment-select { width: auto; min-width: 0; max-width: 100%; height: 36px; padding-block: 0; font-size: var(--text-xs); }
.task-proof { min-width: 0; padding: var(--s2) var(--s3); border-radius: var(--r-sm); background: var(--surface-sunken); font-size: var(--text-xs); line-height: var(--leading); overflow-wrap: anywhere; }
.task-proof--return { border-left: 3px solid var(--danger); }
</style>
