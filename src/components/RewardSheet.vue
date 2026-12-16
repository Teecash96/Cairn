<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { shortAddress } from '../lib/units'

const props = defineProps<{
  /** Nimiq address of the teammate who did the approved work. */
  recipient: string
  tasks: Array<{ id: string; text: string }>
  busy?: boolean
  status?: string
  error?: string | null
}>()

const emit = defineEmits<{
  send: [value: { taskId: string; amountUsdc: string; workerAddress: string }]
  close: []
}>()

const taskId = ref(props.tasks[0]?.id ?? '')
const amount = ref('1')
const workerAddress = ref('')
const select = ref<HTMLSelectElement | null>(null)
const amountValid = computed(() => /^\d{1,9}(?:\.\d{1,7})?$/.test(amount.value.trim()) && Number(amount.value) > 0 && Number(amount.value) <= 1_000_000)
const workerValid = computed(() => /^G[A-Z2-7]{55}$/.test(workerAddress.value.trim()))
const valid = computed(() => Boolean(taskId.value) && amountValid.value && workerValid.value)

onMounted(() => select.value?.focus())
</script>

<template>
  <div class="reward-wrap" @keydown.esc="!busy && emit('close')">
    <div class="reward-scrim" @click="!busy && emit('close')" />
    <section class="reward-sheet" role="dialog" aria-modal="true" aria-labelledby="reward-title">
      <div class="reward-grab" aria-hidden="true" />
      <p class="eyebrow">Stellar USDC escrow</p>
      <h2 id="reward-title">Fund a task reward</h2>
      <p class="muted">USDC goes into the Cairn escrow contract on Stellar. It is released to the Stellar address you enter for {{ shortAddress(recipient) }} only after the proof is submitted and you approve it.</p>

      <label class="field">
        <span class="field__label">Open assigned task</span>
        <select ref="select" v-model="taskId" class="input" :disabled="busy">
          <option v-for="task in tasks" :key="task.id" :value="task.id">{{ task.text }}</option>
        </select>
      </label>
      <label class="field">
        <span class="field__label">Reward amount</span>
        <div class="amount-row">
          <input v-model="amount" class="input" type="text" inputmode="decimal" placeholder="25" :disabled="busy" />
          <strong>USDC</strong>
        </div>
      </label>
      <label class="field">
        <span class="field__label">Teammate's Stellar address</span>
        <input v-model="workerAddress" class="input mono" type="text" inputmode="text" autocomplete="off" placeholder="G…" spellcheck="false" :disabled="busy" />
        <span class="faint">The reward is paid to this Stellar wallet when you approve the proof.</span>
      </label>

      <p v-if="status" class="reward-status" role="status"><span class="payment-spinner" aria-hidden="true" />{{ status }}</p>
      <p v-if="error" class="reward-error" role="alert">{{ error }}</p>

      <button type="button" class="btn btn--primary btn--block" :disabled="busy || !valid" :aria-busy="busy" @click="emit('send', { taskId, amountUsdc: amount.trim(), workerAddress: workerAddress.trim() })">
        {{ busy ? 'Funding the escrow on Stellar…' : `Fund ${amount || '0'} USDC reward` }}
      </button>
      <button type="button" class="btn btn--ghost btn--block" :disabled="busy" @click="emit('close')">Not now</button>
    </section>
  </div>
</template>

<style scoped>
.reward-wrap { position: fixed; inset: 0; z-index: 100; display: grid; align-items: end; }
.reward-scrim { position: absolute; inset: 0; background: rgb(20 24 19 / .55); backdrop-filter: blur(3px); }
.reward-sheet { position: relative; width: min(38rem, 100%); max-height: 92dvh; margin: 0 auto; padding: var(--s5); overflow: auto; border: 1px solid var(--line-strong); border-radius: var(--r-xl) var(--r-xl) 0 0; background: var(--surface); box-shadow: 0 -20px 70px rgb(20 24 19 / .22); }
.reward-grab { width: 3.2rem; height: .3rem; margin: calc(var(--s2) * -1) auto var(--s4); border-radius: 99px; background: var(--line-strong); }
.reward-sheet h2 { margin-bottom: var(--s2); font-size: var(--text-xl); }
.reward-sheet > .muted { margin-bottom: var(--s5); font-size: var(--text-sm); line-height: var(--leading); }
.field { display: grid; gap: var(--s2); margin-bottom: var(--s4); }
.amount-row { display: grid; grid-template-columns: 1fr auto; align-items: center; gap: var(--s3); }
.reward-status, .reward-error { margin-bottom: var(--s3); padding: var(--s3); border-radius: var(--r-md); font-size: var(--text-sm); }
.reward-status { display: flex; align-items: center; gap: var(--s2); background: var(--accent-subtle); color: var(--text); }
.reward-error { background: var(--danger-subtle); color: var(--danger); }
.payment-spinner { width: 1rem; height: 1rem; border: 2px solid currentColor; border-right-color: transparent; border-radius: 50%; animation: spin .75s linear infinite; }
@keyframes spin { to { transform: rotate(360deg); } }
@media (min-width: 40rem) { .reward-wrap { align-items: center; padding: var(--s4); } .reward-sheet { border-radius: var(--r-xl); } }
</style>
