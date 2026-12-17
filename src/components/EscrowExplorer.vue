<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import CairnMark from './CairnMark.vue'
import { ApiError, getEscrowTasks, type PublicEscrowTask } from '../lib/api'
import { shortAddress } from '../lib/units'

const tasks = ref<PublicEscrowTask[]>([])
const loading = ref(true)
const error = ref('')

const STATUS_LABEL: Record<PublicEscrowTask['status'], string> = {
  funded: 'In escrow',
  proof_submitted: 'Proof submitted',
  released: 'Released',
  refunded: 'Refunded',
}

const totals = computed(() => {
  const count = (status: PublicEscrowTask['status']) => tasks.value.filter((task) => task.status === status).length
  return { all: tasks.value.length, funded: count('funded'), proof: count('proof_submitted'), released: count('released'), refunded: count('refunded') }
})

function dateLabel(timestamp: number): string {
  return new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' }).format(timestamp)
}

function deadlineLabel(deadline: number): string {
  return new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' }).format(deadline * 1000)
}

async function load(): Promise<void> {
  loading.value = true
  error.value = ''
  try {
    tasks.value = (await getEscrowTasks()).tasks
  } catch (cause) {
    error.value = cause instanceof ApiError ? cause.message : 'Could not load the escrow tasks.'
  } finally {
    loading.value = false
  }
}

onMounted(load)
</script>

<template>
  <main class="escrow-shell">
    <header class="escrow-header">
      <a class="brand" href="/" aria-label="Cairn home"><CairnMark :size="28" /><span>Cairn</span></a>
      <div class="escrow-nav">
        <a href="/usage">Usage</a>
        <a href="/escrow" aria-current="page">Escrow</a>
        <a href="/">Open app</a>
      </div>
    </header>

    <section class="escrow-hero">
      <p class="eyebrow">PUBLIC ESCROW STATUS</p>
      <h1>Every tracked escrow, in one place.</h1>
      <p class="escrow-lede">This page lists funded tasks recorded by Cairn on Stellar testnet. Each row links to the funding or release transaction. A released row links to its public proof receipt.</p>
    </section>

    <section v-if="loading" class="state-card" role="status" aria-live="polite">
      <span class="spinner" aria-hidden="true"></span>Loading escrow tasks…
    </section>
    <section v-else-if="error" class="state-card state-card--error" role="alert">
      <p>{{ error }}</p>
      <button type="button" class="btn btn--primary" @click="load">Try again</button>
    </section>
    <template v-else>
      <div class="totals" aria-label="Escrow counts">
        <div><strong>{{ totals.all }}</strong><span>Tracked tasks</span></div>
        <div><strong>{{ totals.funded }}</strong><span>In escrow</span></div>
        <div><strong>{{ totals.proof }}</strong><span>Proof submitted</span></div>
        <div><strong>{{ totals.released }}</strong><span>Released</span></div>
        <div><strong>{{ totals.refunded }}</strong><span>Refunded</span></div>
      </div>

      <section v-if="tasks.length" class="task-list" aria-label="Escrow tasks">
        <article v-for="task in tasks" :key="`${task.contractId}:${task.escrowTaskId}`" class="escrow-task">
          <div class="escrow-task__head">
            <div>
              <p class="eyebrow">{{ task.teamName }} · {{ task.milestoneTitle }}</p>
              <h2>{{ task.taskText }}</h2>
            </div>
            <span class="badge" :class="{ 'badge--released': task.status === 'released', 'badge--refunded': task.status === 'refunded' }">{{ STATUS_LABEL[task.status] }}</span>
          </div>
          <dl class="escrow-task__grid">
            <div><dt>Reward</dt><dd>{{ task.amountUsdc }} USDC{{ task.openBounty ? ' · Open bounty' : '' }}</dd></div>
            <div><dt>Escrow task</dt><dd class="mono">#{{ task.escrowTaskId }}</dd></div>
            <div v-if="task.workerAddress"><dt>Worker</dt><dd class="mono">{{ shortAddress(task.workerAddress) }}</dd></div>
            <div v-if="task.ownerAddress"><dt>Owner</dt><dd class="mono">{{ shortAddress(task.ownerAddress) }}</dd></div>
            <div v-if="task.claimDeadline"><dt>Claim deadline</dt><dd>{{ deadlineLabel(task.claimDeadline) }}</dd></div>
            <div><dt>Last update</dt><dd>{{ dateLabel(task.updatedAt) }}</dd></div>
          </dl>
          <div class="escrow-task__links">
            <a :href="`https://stellar.expert/explorer/testnet/tx/${task.transactionHash}`" target="_blank" rel="noopener noreferrer">Funding tx ↗</a>
            <a v-if="task.proofTransactionHash" :href="`https://stellar.expert/explorer/testnet/tx/${task.proofTransactionHash}`" target="_blank" rel="noopener noreferrer">Proof tx ↗</a>
            <a v-if="task.releaseTransactionHash" :href="`https://stellar.expert/explorer/testnet/tx/${task.releaseTransactionHash}`" target="_blank" rel="noopener noreferrer">Release tx ↗</a>
            <a v-if="task.refundTransactionHash" :href="`https://stellar.expert/explorer/testnet/tx/${task.refundTransactionHash}`" target="_blank" rel="noopener noreferrer">Refund tx ↗</a>
            <a v-if="task.status === 'released' && task.workerAddress" :href="`/proof/${task.teamId}/${task.taskId}`">Proof receipt →</a>
            <a v-if="task.status === 'released' && task.workerAddress" :href="`/builder/${task.workerAddress}`">Builder history →</a>
          </div>
        </article>
      </section>
      <section v-else class="state-card">
        <p>No escrow tasks are indexed yet. Funded rewards appear here after Cairn records them.</p>
      </section>
    </template>
  </main>
</template>

<style scoped>
.escrow-shell { width: min(100%, 960px); min-height: 100vh; margin: 0 auto; padding: max(var(--s4), var(--safe-top)) var(--s4) var(--s12); overflow-x: hidden; }
.escrow-header, .brand, .escrow-nav { display: flex; align-items: center; }
.escrow-header { flex-wrap: wrap; justify-content: space-between; gap: var(--s3) var(--s4); padding-bottom: var(--s6); }
.brand { gap: var(--s2); color: var(--text); font-size: var(--text-lg); font-weight: 800; text-decoration: none; }
.escrow-nav { flex-wrap: wrap; gap: var(--s3); }
.escrow-nav a { color: var(--accent); font-weight: 800; text-decoration: none; padding: var(--s2) var(--s3); border: 1px solid var(--line-strong); border-radius: var(--r-sm); }
.escrow-hero { max-width: 720px; padding: var(--s4) 0 var(--s6); }
.eyebrow { color: var(--accent); font-family: var(--font-mono); font-size: var(--text-xs); font-weight: 800; letter-spacing: .12em; }
h1 { max-width: 700px; margin-top: var(--s3); font-family: var(--font-display); font-size: clamp(2rem, 8vw, 3.6rem); line-height: 1.04; overflow-wrap: anywhere; }
.escrow-lede { max-width: 640px; margin-top: var(--s4); color: var(--text-muted); font-size: var(--text-lg); line-height: var(--leading); }
.totals { display: grid; grid-template-columns: repeat(5, minmax(0, 1fr)); gap: var(--s2); margin-bottom: var(--s4); }
.totals div { display: grid; gap: var(--s1); padding: var(--s3); border: 1px solid var(--line); border-radius: var(--r-sm); background: var(--surface-sunken); }
.totals strong { font-family: var(--font-display); font-size: var(--text-xl); }
.totals span { color: var(--text-muted); font-size: var(--text-xs); }
.task-list { display: grid; gap: var(--s3); }
.escrow-task, .state-card { min-width: 0; padding: var(--s4); border: 1px solid var(--line); border-radius: var(--r-md); background: var(--surface); }
.escrow-task__head { display: flex; align-items: flex-start; justify-content: space-between; gap: var(--s3); }
.escrow-task h2 { margin-top: var(--s1); font-size: var(--text-lg); overflow-wrap: anywhere; }
.escrow-task__grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: var(--s2); margin-top: var(--s3); }
.escrow-task__grid > div { min-width: 0; padding: var(--s2); border: 1px solid var(--line); border-radius: var(--r-sm); background: var(--surface-sunken); }
.escrow-task__grid dt { color: var(--text-muted); font-size: var(--text-xs); font-weight: 700; }
.escrow-task__grid dd { margin-top: 2px; font-size: var(--text-sm); overflow-wrap: anywhere; }
.escrow-task__links { display: flex; flex-wrap: wrap; gap: var(--s3); margin-top: var(--s3); font-size: var(--text-xs); font-weight: 750; }
.escrow-task__links a { color: var(--accent); text-decoration: underline; text-underline-offset: 2px; }
.badge--released { background: var(--success-subtle); color: var(--text); }
.badge--refunded { background: var(--warning-subtle); color: var(--text); }
.state-card { display: flex; align-items: center; gap: var(--s3); }
.state-card--error { align-items: flex-start; justify-content: space-between; }
.spinner { width: 20px; height: 20px; border: 2px solid var(--line-strong); border-top-color: var(--accent); border-radius: 50%; animation: spin .8s linear infinite; }
@keyframes spin { to { transform: rotate(360deg); } }
@media (max-width: 720px) { .totals { grid-template-columns: repeat(2, minmax(0, 1fr)); } .escrow-task__grid { grid-template-columns: 1fr; } }
@media (prefers-reduced-motion: reduce) { .spinner { animation: none; } }
</style>
