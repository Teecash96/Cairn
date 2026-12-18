<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import CairnMark from './CairnMark.vue'
import { ApiError, getPublicHistory, type PublicHistory } from '../lib/api'
import { copyText } from '../lib/clipboard'

const workerMatch = /^\/builder\/([GC][A-Z2-7]{55})$/i.exec(window.location.pathname)
const teamMatch = /^\/team-history\/([a-z2-9]{16,32})$/i.exec(window.location.pathname)
const scope: 'worker' | 'team' = workerMatch?.[1] ? 'worker' : 'team'
const id = workerMatch?.[1] ?? teamMatch?.[1] ?? ''

const history = ref<PublicHistory | null>(null)
const loading = ref(true)
const error = ref('')
const copyMessage = ref('')
let copyTimer: ReturnType<typeof setTimeout> | undefined

const title = computed(() => scope === 'worker' ? 'Builder delivery history' : 'Team delivery history')
const lede = computed(() => scope === 'worker'
  ? 'Released escrow tasks for this Stellar wallet. Each row links to the public proof receipt and its Stellar transaction.'
  : 'Released escrow tasks for this team. Each row links to the public proof receipt and its Stellar transaction.')
const siteOrigin = window.location.origin
const builderId = id.toUpperCase()
const badgeUrl = `${siteOrigin}/badge/builder/${builderId}.svg`
const builderUrl = `${siteOrigin}/builder/${builderId}`
const badgeLabel = computed(() => {
  const current = history.value
  if (!current || current.count === 0) return 'Cairn verified deliveries'
  return `Cairn verified deliveries: ${current.count} · ${current.totalUsdc} USDC`
})
const markdownSnippet = computed(() => `[![${badgeLabel.value}](${badgeUrl})](${builderUrl})`)

async function copySnippet(): Promise<void> {
  const ok = await copyText(markdownSnippet.value)
  copyMessage.value = ok ? 'Copied.' : 'Could not copy. Select the snippet and copy it.'
  if (copyTimer) clearTimeout(copyTimer)
  copyTimer = setTimeout(() => { copyMessage.value = '' }, 3000)
}

function dateLabel(timestamp: number): string {
  return new Intl.DateTimeFormat(undefined, { dateStyle: 'medium' }).format(timestamp)
}

function short(value: string): string {
  return value.length > 18 ? `${value.slice(0, 8)}…${value.slice(-6)}` : value
}

async function load(): Promise<void> {
  loading.value = true
  error.value = ''
  try {
    history.value = await getPublicHistory(scope, id)
  } catch (cause) {
    error.value = cause instanceof ApiError ? cause.message : 'Could not load the delivery history.'
  } finally {
    loading.value = false
  }
}

onMounted(load)
onBeforeUnmount(() => {
  if (copyTimer) clearTimeout(copyTimer)
})
</script>

<template>
  <main class="history-shell">
    <header class="history-header">
      <a class="brand" href="/" aria-label="Cairn home"><CairnMark :size="28" /><span>Cairn</span></a>
      <div class="history-nav">
        <a href="/escrow">Escrow status</a>
        <a href="/">Open app</a>
      </div>
    </header>

    <section class="history-hero">
      <p class="eyebrow">PUBLIC DELIVERY HISTORY</p>
      <h1>{{ title }}</h1>
      <p class="history-id mono">{{ id }}</p>
      <p class="history-lede">{{ lede }}</p>
    </section>

    <section v-if="loading" class="state-card" role="status" aria-live="polite">
      <span class="spinner" aria-hidden="true"></span>Loading released deliveries…
    </section>
    <section v-else-if="error" class="state-card state-card--error" role="alert">
      <p>{{ error }}</p>
      <button type="button" class="btn btn--primary" @click="load">Try again</button>
    </section>
    <template v-else-if="history">
      <div class="history-totals">
        <div><strong>{{ history.count }}</strong><span>Released {{ history.count === 1 ? 'task' : 'tasks' }}</span></div>
        <div><strong>{{ history.totalUsdc }}</strong><span>Total USDC paid</span></div>
      </div>

      <section v-if="scope === 'worker'" class="embed-card" aria-labelledby="embed-heading">
        <div class="embed-card__head">
          <div>
            <p class="eyebrow">EMBED THIS BADGE</p>
            <h2 id="embed-heading">Show your verified deliveries</h2>
            <p class="embed-note">Add this Markdown to a README or profile. The badge updates when a new reward is released.</p>
          </div>
          <img class="embed-badge" :src="badgeUrl" :alt="badgeLabel" />
        </div>
        <div class="embed-snippet">
          <code>{{ markdownSnippet }}</code>
          <button type="button" class="btn btn--secondary btn--sm" @click="copySnippet">Copy Markdown</button>
        </div>
        <p v-if="copyMessage" class="embed-status" role="status">{{ copyMessage }}</p>
      </section>

      <ol v-if="history.deliveries.length" class="delivery-list">
        <li v-for="item in history.deliveries" :key="`${item.teamId}:${item.taskId}`" class="delivery">
          <div class="delivery__head">
            <div>
              <p class="eyebrow">{{ item.teamName }} · {{ item.milestoneTitle || 'Milestone' }}</p>
              <h2>{{ item.taskText }}</h2>
            </div>
            <span class="badge">{{ item.amountUsdc }} USDC</span>
          </div>
          <p class="muted">Released {{ dateLabel(item.releasedAt) }}<template v-if="scope === 'team'"> · Worker <span class="mono">{{ short(item.workerAddress) }}</span></template></p>
          <div class="delivery__links">
            <a :href="`/proof/${item.teamId}/${item.taskId}`">Proof receipt →</a>
            <a :href="`/builder/${item.workerAddress}`">Builder history →</a>
            <a :href="`https://stellar.expert/explorer/testnet/tx/${item.releaseTransactionHash}`" target="_blank" rel="noopener noreferrer">Release tx ↗</a>
          </div>
        </li>
      </ol>
      <section v-else class="state-card">
        <p>No released escrow rewards are recorded for this {{ scope }} yet.</p>
      </section>
    </template>
  </main>
</template>

<style scoped>
.history-shell { width: min(100%, 900px); min-height: 100vh; margin: 0 auto; padding: max(var(--s4), var(--safe-top)) var(--s4) var(--s12); overflow-x: hidden; }
.history-header, .brand, .history-nav { display: flex; align-items: center; }
.history-header { flex-wrap: wrap; justify-content: space-between; gap: var(--s3) var(--s4); padding-bottom: var(--s6); }
.brand { gap: var(--s2); color: var(--text); font-size: var(--text-lg); font-weight: 800; text-decoration: none; }
.history-nav { flex-wrap: wrap; gap: var(--s3); }
.history-nav a { color: var(--accent); font-weight: 800; text-decoration: none; padding: var(--s2) var(--s3); border: 1px solid var(--line-strong); border-radius: var(--r-sm); }
.history-hero { padding: var(--s6) 0 var(--s6); }
.eyebrow { color: var(--accent); font-family: var(--font-mono); font-size: var(--text-xs); font-weight: 800; letter-spacing: .12em; }
h1 { margin-top: var(--s3); font-family: var(--font-display); font-size: clamp(2rem, 8vw, 3.6rem); line-height: 1.04; overflow-wrap: anywhere; }
.history-id { margin-top: var(--s3); font-size: var(--text-xs); color: var(--text-muted); overflow-wrap: anywhere; }
.history-lede { max-width: 640px; margin-top: var(--s4); color: var(--text-muted); font-size: var(--text-lg); line-height: var(--leading); }
.history-totals { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: var(--s3); margin-bottom: var(--s4); }
.history-totals div { display: grid; gap: var(--s1); padding: var(--s4); border: 1px solid var(--line); border-radius: var(--r-sm); background: var(--surface-sunken); }
.history-totals strong { font-family: var(--font-display); font-size: var(--text-2xl); }
.history-totals span { color: var(--text-muted); font-size: var(--text-xs); }
.embed-card { margin-bottom: var(--s4); padding: var(--s4); border: 1px solid var(--line); border-radius: var(--r-md); background: var(--surface); }
.embed-card__head { display: flex; flex-wrap: wrap; align-items: flex-start; justify-content: space-between; gap: var(--s3); }
.embed-card h2 { margin-top: var(--s1); font-size: var(--text-lg); }
.embed-note { max-width: 520px; margin-top: var(--s2); color: var(--text-muted); font-size: var(--text-sm); line-height: var(--leading); }
.embed-badge { display: block; width: auto; max-width: 100%; height: 20px; margin-top: var(--s2); }
.embed-snippet { display: flex; flex-wrap: wrap; align-items: center; gap: var(--s3); margin-top: var(--s3); }
.embed-snippet code { flex: 1 1 16rem; min-width: 0; padding: var(--s2) var(--s3); border: 1px solid var(--line); border-radius: var(--r-sm); background: var(--surface-sunken); color: var(--text-muted); font-family: var(--font-mono); font-size: var(--text-xs); line-height: var(--leading); white-space: pre-wrap; overflow-wrap: anywhere; }
.embed-status { margin-top: var(--s2); color: var(--text-muted); font-size: var(--text-xs); }
.delivery-list { display: grid; gap: var(--s3); margin: 0; padding: 0; list-style: none; }
.delivery, .state-card { min-width: 0; padding: var(--s4); border: 1px solid var(--line); border-radius: var(--r-md); background: var(--surface); }
.delivery__head { display: flex; align-items: flex-start; justify-content: space-between; gap: var(--s3); }
.delivery h2 { margin-top: var(--s1); font-size: var(--text-lg); overflow-wrap: anywhere; }
.delivery .muted { margin-top: var(--s2); color: var(--text-muted); font-size: var(--text-sm); line-height: var(--leading); }
.delivery__links { display: flex; flex-wrap: wrap; gap: var(--s3); margin-top: var(--s3); font-size: var(--text-xs); font-weight: 750; }
.delivery__links a { color: var(--accent); text-decoration: underline; text-underline-offset: 2px; }
.state-card { display: flex; align-items: center; gap: var(--s3); }
.state-card--error { align-items: flex-start; justify-content: space-between; }
.spinner { width: 20px; height: 20px; border: 2px solid var(--line-strong); border-top-color: var(--accent); border-radius: 50%; animation: spin .8s linear infinite; }
@keyframes spin { to { transform: rotate(360deg); } }
@media (prefers-reduced-motion: reduce) { .spinner { animation: none; } }
</style>
