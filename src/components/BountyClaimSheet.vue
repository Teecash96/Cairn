<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { checkEscrowTrustline } from '../lib/api'
import type { Task } from '../lib/plan'
import TrustlineHelp from './TrustlineHelp.vue'

const props = defineProps<{
  task: Task
  busy?: boolean
  error?: string | null
}>()

const emit = defineEmits<{
  claim: [address: string]
  close: []
}>()

const address = ref('')
const input = ref<HTMLInputElement | null>(null)
const addressValid = computed(() => /^G[A-Z2-7]{55}$/.test(address.value.trim()))
const amount = computed(() => props.task.reward?.amountUsdc ?? '')
const token = computed(() => props.task.reward?.tokenAddress ?? '')
const trustline = ref<'idle' | 'checking' | 'ok' | 'missing' | 'error'>('idle')
let trustlineTimer: ReturnType<typeof setTimeout> | undefined
let trustlineSeq = 0

function resetTrustline(): void {
  if (trustlineTimer !== undefined) clearTimeout(trustlineTimer)
  trustlineSeq += 1
  trustline.value = 'idle'
}

watch(address, () => {
  resetTrustline()
  const value = address.value.trim()
  if (!/^G[A-Z2-7]{55}$/.test(value)) return
  trustline.value = 'checking'
  const seq = trustlineSeq
  trustlineTimer = setTimeout(async () => {
    try {
      const result = await checkEscrowTrustline(value, token.value || undefined)
      if (seq === trustlineSeq) trustline.value = result.trusted ? 'ok' : 'missing'
    } catch {
      if (seq === trustlineSeq) trustline.value = 'error'
    }
  }, 400)
})

function submit(): void {
  if (props.busy || !addressValid.value || trustline.value === 'checking' || trustline.value === 'missing') return
  emit('claim', address.value.trim())
}

onMounted(() => input.value?.focus())
onBeforeUnmount(resetTrustline)
</script>

<template>
  <div class="claim-wrap" @keydown.esc="!busy && emit('close')">
    <div class="claim-scrim" @click="!busy && emit('close')" />
    <section class="claim-sheet" role="dialog" aria-modal="true" aria-labelledby="claim-title">
      <div class="claim-grab" aria-hidden="true" />
      <p class="eyebrow">Stellar escrow</p>
      <h2 id="claim-title">Claim this open bounty</h2>
      <p class="muted">
        {{ task.text }}<template v-if="amount"> · {{ amount }} USDC</template>.
        Enter your Stellar address. The reward pays to this wallet when the owner approves your proof.
      </p>

      <label class="field">
        <span class="field__label">Your Stellar address</span>
        <input
          ref="input"
          v-model="address"
          class="input mono"
          type="text"
          inputmode="text"
          autocomplete="off"
          placeholder="G…"
          spellcheck="false"
          :disabled="busy"
        />
        <span class="faint">Your wallet must hold a trustline for the reward token. Add testnet USDC in Freighter first.</span>
        <span v-if="address.trim() && !addressValid" class="claim-error">Use a valid Stellar address (G…).</span>
        <span v-else-if="trustline === 'checking'" class="faint" role="status">Checking this wallet’s trustline on Stellar…</span>
        <span v-else-if="trustline === 'missing'" class="claim-error" role="alert">This Stellar wallet has no trustline for this bounty’s reward token yet. Add the token trustline in Freighter, then claim the bounty again.</span>
        <TrustlineHelp v-if="trustline === 'missing'" :token="token || undefined" />
        <span v-else-if="trustline === 'ok'" class="claim-ok" role="status">Trustline found. You can claim this bounty.</span>
        <span v-else-if="trustline === 'error'" class="faint">Could not check the trustline now. Cairn checks it again before claiming.</span>
      </label>

      <p v-if="error" class="claim-error claim-error--box" role="alert">{{ error }}</p>

      <button
        type="button"
        class="btn btn--primary btn--block"
        :disabled="busy || !addressValid || trustline === 'checking' || trustline === 'missing'"
        :aria-busy="busy"
        @click="submit"
      >
        {{ busy ? 'Claiming the bounty…' : 'Claim bounty' }}
      </button>
      <button type="button" class="btn btn--ghost btn--block" :disabled="busy" @click="emit('close')">Not now</button>
    </section>
  </div>
</template>

<style scoped>
.claim-wrap { position: fixed; inset: 0; z-index: 100; display: grid; align-items: end; }
.claim-scrim { position: absolute; inset: 0; background: rgb(20 24 19 / .55); backdrop-filter: blur(3px); }
.claim-sheet { position: relative; width: min(34rem, 100%); max-height: 92dvh; margin: 0 auto; padding: var(--s5); overflow: auto; border: 1px solid var(--line-strong); border-radius: var(--r-xl) var(--r-xl) 0 0; background: var(--surface); box-shadow: 0 -20px 70px rgb(20 24 19 / .22); }
.claim-grab { width: 3.2rem; height: .3rem; margin: calc(var(--s2) * -1) auto var(--s4); border-radius: 99px; background: var(--line-strong); }
.claim-sheet h2 { margin-bottom: var(--s2); font-size: var(--text-xl); }
.claim-sheet > .muted { margin-bottom: var(--s5); font-size: var(--text-sm); line-height: var(--leading); overflow-wrap: anywhere; }
.field { display: grid; gap: var(--s2); margin-bottom: var(--s4); }
.field > .claim-error { display: block; margin-bottom: 0; }
.claim-error { padding: var(--s3); border-radius: var(--r-md); background: var(--danger-subtle); color: var(--danger); font-size: var(--text-sm); line-height: var(--leading); }
.claim-error--box { margin-bottom: var(--s3); }
.claim-ok { color: var(--success); font-size: var(--text-xs); line-height: var(--leading); }
@media (min-width: 40rem) { .claim-wrap { align-items: center; padding: var(--s4); } .claim-sheet { border-radius: var(--r-xl); } }
</style>
