<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import CairnMark from './CairnMark.vue'
import { ApiError, getProofReceipt, type ProofReceipt as Receipt } from '../lib/api'

const pathMatch = /^\/proof\/([a-z2-9]{16,32})\/([A-Za-z0-9][A-Za-z0-9_-]{0,95})$/i.exec(window.location.pathname)
const teamId = pathMatch?.[1] ?? ''
const taskId = pathMatch?.[2] ?? ''

const receipt = ref<Receipt | null>(null)
const loading = ref(true)
const error = ref('')

const released = computed(() => receipt.value?.releasedAt
  ? new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' }).format(receipt.value.releasedAt)
  : '')

async function load(): Promise<void> {
  if (!teamId || !taskId) {
    error.value = 'This proof receipt link is not valid.'
    loading.value = false
    return
  }
  loading.value = true
  error.value = ''
  try {
    receipt.value = await getProofReceipt(teamId, taskId)
  } catch (cause) {
    error.value = cause instanceof ApiError ? cause.message : 'Could not load this proof receipt.'
  } finally {
    loading.value = false
  }
}

onMounted(load)
</script>

<template>
  <main class="receipt-shell">
    <header class="receipt-header">
      <a class="brand" href="/" aria-label="Cairn home">
        <CairnMark :size="28" />
        <span>Cairn</span>
      </a>
      <a class="back-link" href="/">Open app</a>
    </header>

    <section class="receipt-hero">
      <p class="eyebrow">PUBLIC PROOF RECEIPT</p>
      <h1>Work proved. Reward released.</h1>
      <p class="receipt-lede">This receipt shows a task reward that was paid through Cairn's Stellar escrow contract. The page checks the task on Stellar testnet when it opens.</p>
    </section>

    <section v-if="loading" class="state-card" role="status" aria-live="polite">
      <span class="spinner" aria-hidden="true"></span>
      Checking the proof receipt on Stellar…
    </section>

    <section v-else-if="error" class="state-card state-card--error" role="alert">
      <p>{{ error }}</p>
      <button type="button" class="btn btn--primary" @click="load">Try again</button>
    </section>

    <template v-else-if="receipt">
      <section class="receipt-card" aria-labelledby="receipt-task">
        <div class="receipt-status">
          <span class="status-dot" :class="receipt.verified ? 'status-dot--done' : 'status-dot--in_progress'" aria-hidden="true" />
          <strong>{{ receipt.verified ? 'Verified on Stellar testnet' : `Saved receipt · on-chain status: ${receipt.onChainStatus}` }}</strong>
          <span class="badge badge--reward">{{ receipt.amountUsdc }} USDC · Released</span>
        </div>
        <p class="eyebrow">{{ receipt.teamName }} · {{ receipt.milestoneTitle }}</p>
        <h2 id="receipt-task">{{ receipt.taskText }}</h2>
        <p v-if="released" class="muted">Released {{ released }}</p>

        <dl class="receipt-grid">
          <div>
            <dt>Reward</dt>
            <dd>{{ receipt.amountUsdc }} USDC</dd>
          </div>
          <div>
            <dt>Worker Stellar address</dt>
            <dd class="mono">{{ receipt.workerAddress }}</dd>
          </div>
          <div v-if="receipt.ownerAddress">
            <dt>Owner Stellar address</dt>
            <dd class="mono">{{ receipt.ownerAddress }}</dd>
          </div>
          <div>
            <dt>Escrow task ID</dt>
            <dd class="mono">#{{ receipt.escrowTaskId }}</dd>
          </div>
          <div>
            <dt>Proof hash (SHA-256)</dt>
            <dd class="mono">{{ receipt.proofHash }}</dd>
          </div>
          <div v-if="receipt.tokenAddress">
            <dt>Reward token contract</dt>
            <dd class="mono">{{ receipt.tokenAddress }}</dd>
          </div>
        </dl>

        <div class="receipt-links">
          <a v-if="receipt.releaseTransactionHash" :href="`${receipt.explorerBase}/tx/${receipt.releaseTransactionHash}`" target="_blank" rel="noopener noreferrer">Release transaction ↗</a>
          <a v-if="receipt.proofTransactionHash" :href="`${receipt.explorerBase}/tx/${receipt.proofTransactionHash}`" target="_blank" rel="noopener noreferrer">Proof transaction ↗</a>
          <a v-if="receipt.contractId" :href="`${receipt.explorerBase}/contract/${receipt.contractId}`" target="_blank" rel="noopener noreferrer">Escrow contract ↗</a>
          <a :href="`/builder/${receipt.workerAddress}`">Builder history →</a>
          <a :href="`/team-history/${receipt.teamId}`">Team history →</a>
          <a href="/escrow">All escrow tasks →</a>
        </div>
        <p class="receipt-note">Cairn stores only the proof hash on-chain. The completion note stays in the private team workspace. Anyone can share this receipt link; it shows no wallet addresses from the team login and no private task notes.</p>
      </section>
    </template>
  </main>
</template>

<style scoped>
.receipt-shell { width: min(100%, 900px); min-height: 100vh; margin: 0 auto; padding: max(var(--s4), var(--safe-top)) var(--s4) var(--s12); overflow-x: hidden; }
.receipt-header, .brand, .receipt-status, .receipt-links { display: flex; align-items: center; }
.receipt-header { justify-content: space-between; gap: var(--s4); padding-bottom: var(--s6); }
.brand { gap: var(--s2); color: var(--text); font-size: var(--text-lg); font-weight: 800; text-decoration: none; }
.back-link, .receipt-links a { color: var(--accent); font-weight: 800; text-decoration: none; }
.back-link { padding: var(--s2) var(--s3); border: 1px solid var(--line-strong); border-radius: var(--r-sm); }
.receipt-hero { max-width: 720px; padding: var(--s6) 0 var(--s8); }
.eyebrow { color: var(--accent); font-family: var(--font-mono); font-size: var(--text-xs); font-weight: 800; letter-spacing: .12em; }
h1 { max-width: 700px; margin-top: var(--s3); font-family: var(--font-display); font-size: clamp(2rem, 8vw, 3.6rem); line-height: 1.04; overflow-wrap: anywhere; }
.receipt-lede { max-width: 640px; margin-top: var(--s4); color: var(--text-muted); font-size: var(--text-lg); line-height: var(--leading); }
.receipt-card, .state-card { min-width: 0; border: 1px solid var(--line); border-radius: var(--r-md); background: var(--surface); padding: var(--s5); }
.receipt-status { flex-wrap: wrap; gap: var(--s2); margin-bottom: var(--s4); }
.receipt-status strong { min-width: 0; overflow-wrap: anywhere; }
.receipt-card h2 { margin-top: var(--s2); font-size: var(--text-xl); overflow-wrap: anywhere; }
.receipt-card > .muted { margin-top: var(--s2); font-size: var(--text-sm); }
.receipt-grid { display: grid; gap: var(--s3); margin-top: var(--s5); }
.receipt-grid > div { min-width: 0; padding: var(--s3); border: 1px solid var(--line); border-radius: var(--r-sm); background: var(--surface-sunken); }
.receipt-grid dt { color: var(--text-muted); font-size: var(--text-xs); font-weight: 700; }
.receipt-grid dd { margin-top: 4px; font-size: var(--text-sm); overflow-wrap: anywhere; }
.receipt-links { flex-wrap: wrap; gap: var(--s4); margin-top: var(--s4); }
.receipt-note { margin-top: var(--s4); color: var(--text-muted); font-size: var(--text-xs); line-height: var(--leading); }
.state-card { display: flex; align-items: center; gap: var(--s3); }
.state-card--error { align-items: flex-start; justify-content: space-between; }
.spinner { width: 20px; height: 20px; border: 2px solid var(--line-strong); border-top-color: var(--accent); border-radius: 50%; animation: spin .8s linear infinite; }
@keyframes spin { to { transform: rotate(360deg); } }
@media (min-width: 720px) { .receipt-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); } }
@media (prefers-reduced-motion: reduce) { .spinner { animation: none; } }
</style>
