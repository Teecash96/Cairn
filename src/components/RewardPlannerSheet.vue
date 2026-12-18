<script setup lang="ts">
import type { RewardSuggestion } from '../lib/api'

const props = defineProps<{
  suggestions: RewardSuggestion[]
  loading?: boolean
  error?: string | null
}>()

const emit = defineEmits<{
  select: [suggestion: RewardSuggestion]
  retry: []
  close: []
}>()
</script>

<template>
  <div class="planner-wrap" @keydown.esc="emit('close')">
    <div class="planner-scrim" @click="emit('close')" />
    <section class="planner-sheet" role="dialog" aria-modal="true" aria-labelledby="planner-title">
      <div class="planner-grab" aria-hidden="true" />
      <p class="eyebrow">AI reward planner</p>
      <h2 id="planner-title">Suggested rewards for open tasks</h2>
      <p class="muted">Suggestions use only task text and milestone names. Edit the amount in the next step before you fund anything.</p>

      <p v-if="loading" class="planner-status" role="status"><span class="spinner" aria-hidden="true" />Asking the AI planner for reward suggestions…</p>
      <div v-else-if="error" class="planner-error" role="alert">
        <p>{{ error }}</p>
        <button type="button" class="btn btn--secondary btn--sm" @click="emit('retry')">Try again</button>
      </div>
      <ul v-else-if="props.suggestions.length" class="suggestion-list">
        <li v-for="suggestion in props.suggestions" :key="suggestion.taskId" class="suggestion">
          <div class="suggestion__head">
            <strong>{{ suggestion.taskText }}</strong>
            <span class="badge">{{ suggestion.suggestedUsdc }} USDC · {{ suggestion.mode === 'open_bounty' ? 'Open bounty' : 'Assigned' }}</span>
          </div>
          <p class="faint">{{ suggestion.milestoneTitle }}</p>
          <p class="muted">{{ suggestion.reason }}</p>
          <button type="button" class="btn btn--secondary btn--sm" @click="emit('select', suggestion)">Use this suggestion</button>
        </li>
      </ul>
      <p v-else class="faint">No open tasks need a reward right now.</p>

      <button type="button" class="btn btn--ghost btn--block" @click="emit('close')">Not now</button>
    </section>
  </div>
</template>

<style scoped>
.planner-wrap { position: fixed; inset: 0; z-index: 100; display: grid; align-items: end; }
.planner-scrim { position: absolute; inset: 0; background: rgb(20 24 19 / .55); backdrop-filter: blur(3px); }
.planner-sheet { position: relative; width: min(38rem, 100%); max-height: 92dvh; margin: 0 auto; padding: var(--s5); overflow: auto; border: 1px solid var(--line-strong); border-radius: var(--r-xl) var(--r-xl) 0 0; background: var(--surface); box-shadow: 0 -20px 70px rgb(20 24 19 / .22); }
.planner-grab { width: 3.2rem; height: .3rem; margin: calc(var(--s2) * -1) auto var(--s4); border-radius: 99px; background: var(--line-strong); }
.planner-sheet h2 { margin-bottom: var(--s2); font-size: var(--text-xl); }
.planner-sheet > .muted { margin-bottom: var(--s4); font-size: var(--text-sm); line-height: var(--leading); }
.planner-status, .planner-error { margin-bottom: var(--s3); padding: var(--s3); border-radius: var(--r-md); font-size: var(--text-sm); }
.planner-status { display: flex; align-items: center; gap: var(--s2); background: var(--accent-subtle); }
.planner-error { display: flex; align-items: center; justify-content: space-between; gap: var(--s3); background: var(--danger-subtle); color: var(--danger); }
.suggestion-list { display: grid; gap: var(--s2); margin: 0 0 var(--s4); padding: 0; list-style: none; }
.suggestion { display: grid; gap: var(--s2); padding: var(--s3); border: 1px solid var(--line); border-radius: var(--r-sm); background: var(--surface-sunken); }
.suggestion__head { display: flex; align-items: flex-start; justify-content: space-between; flex-wrap: wrap; gap: var(--s2); }
.suggestion__head strong { min-width: 0; overflow-wrap: anywhere; font-size: var(--text-sm); }
.suggestion p { font-size: var(--text-xs); line-height: var(--leading); }
.suggestion .muted { color: var(--text-muted); }
.suggestion .btn { justify-self: start; }
.spinner { width: 1rem; height: 1rem; border: 2px solid currentColor; border-right-color: transparent; border-radius: 50%; animation: spin .75s linear infinite; }
@keyframes spin { to { transform: rotate(360deg); } }
@media (min-width: 40rem) { .planner-wrap { align-items: center; padding: var(--s4); } .planner-sheet { border-radius: var(--r-xl); } }
</style>
