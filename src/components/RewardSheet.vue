<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { shortAddress } from '../lib/units'
import { checkEscrowTrustline, type EscrowStatus } from '../lib/api'
import TrustlineHelp from './TrustlineHelp.vue'

const props = defineProps<{
  /** Nimiq address of the teammate who will receive the reward. Empty for an open bounty. */
  recipient?: string
  /** True when funding an unassigned task that any Editor can claim. */
  bounty?: boolean
  tasks: Array<{ id: string; text: string }>
  busy?: boolean
  status?: string
  error?: string | null
  escrowStatus?: EscrowStatus | null
  stellarAddress?: string | null
  initialTaskId?: string
  initialAmount?: string
}>()

const emit = defineEmits<{
  send: [value: {
    taskId: string
    amountUsdc: string
    workerAddress: string
    ownerAddress: string
    tokenAddress: string
    bounty: boolean
  }]
  close: []
}>()

const taskId = ref(props.initialTaskId && props.tasks.some((task) => task.id === props.initialTaskId) ? props.initialTaskId : (props.tasks[0]?.id ?? ''))
const amount = ref(props.initialAmount || '1')
const workerAddress = ref('')
const tokenAddress = ref('')
const select = ref<HTMLSelectElement | null>(null)
const amountValid = computed(() => /^\d{1,9}(?:\.\d{1,7})?$/.test(amount.value.trim()) && Number(amount.value) > 0 && Number(amount.value) <= 1_000_000)
const workerValid = computed(() => props.bounty === true || /^G[A-Z2-7]{55}$/.test(workerAddress.value.trim()))
const tokenValid = computed(() => tokenAddress.value.trim() === '' || /^C[A-Z2-7]{55}$/.test(tokenAddress.value.trim()))
const valid = computed(() => Boolean(taskId.value) && amountValid.value && workerValid.value && tokenValid.value)
const balanceUsdc = computed(() => {
  const raw = props.escrowStatus?.balanceUsdc
  const value = raw === undefined ? Number.NaN : Number(raw)
  return Number.isFinite(value) ? value : null
})
const ownerFunds = computed(() => Boolean(props.escrowStatus?.ownerFunding && props.stellarAddress))
const insufficient = computed(() => !ownerFunds.value && amountValid.value && balanceUsdc.value !== null && Number(amount.value) > balanceUsdc.value)
const lowBalance = computed(() => !ownerFunds.value && Boolean(props.escrowStatus?.low))
const trustline = ref<'idle' | 'checking' | 'ok' | 'missing' | 'error'>('idle')
const trustlineToken = computed(() => tokenAddress.value.trim() || undefined)
let trustlineTimer: ReturnType<typeof setTimeout> | undefined
let trustlineSeq = 0

function resetTrustline(): void {
  if (trustlineTimer !== undefined) clearTimeout(trustlineTimer)
  trustlineSeq += 1
  trustline.value = 'idle'
}

watch([workerAddress, tokenAddress, () => props.bounty], () => {
  resetTrustline()
  const address = workerAddress.value.trim()
  const token = tokenAddress.value.trim()
  if (props.bounty || !/^G[A-Z2-7]{55}$/.test(address) || (token !== '' && !/^C[A-Z2-7]{55}$/.test(token))) return
  trustline.value = 'checking'
  const seq = trustlineSeq
  trustlineTimer = setTimeout(async () => {
    try {
      const result = await checkEscrowTrustline(address, token || undefined)
      if (seq === trustlineSeq) trustline.value = result.trusted ? 'ok' : 'missing'
    } catch {
      if (seq === trustlineSeq) trustline.value = 'error'
    }
  }, 400)
})

onMounted(() => select.value?.focus())
onBeforeUnmount(resetTrustline)
</script>

<template>
  <div class="reward-wrap" @keydown.esc="!busy && emit('close')">
    <div class="reward-scrim" @click="!busy && emit('close')" />
    <section class="reward-sheet" role="dialog" aria-modal="true" aria-labelledby="reward-title">
      <div class="reward-grab" aria-hidden="true" />
      <p class="eyebrow">Stellar escrow</p>
      <h2 id="reward-title">{{ bounty ? 'Fund an open bounty' : 'Fund a task reward' }}</h2>
      <p v-if="bounty" class="muted">The reward goes into the Cairn escrow contract on Stellar. Any team Editor can claim this unassigned task, enter their Stellar address, submit proof, and get paid when you approve.</p>
      <p v-else class="muted">The reward goes into the Cairn escrow contract on Stellar. It is released to the Stellar address you enter for {{ recipient ? shortAddress(recipient) : 'the teammate' }} only after the proof is submitted and you approve it.</p>

      <p v-if="ownerFunds" class="reward-signer">
        <strong>Owner-funded escrow:</strong> you will sign this funding transaction in Freighter. The reward moves directly from your Stellar wallet into the escrow contract. Your wallet needs enough testnet USDC and a little XLM for fees.
      </p>

      <p v-if="escrowStatus && !ownerFunds && (lowBalance || escrowStatus)" class="reward-balance" :class="{ 'reward-balance--low': lowBalance || insufficient }">
        <template v-if="insufficient">Cairn's testnet escrow balance is {{ escrowStatus.balanceUsdc }} USDC. That is less than this reward. Top up the operator account before funding.</template>
        <template v-else-if="lowBalance">Cairn's testnet escrow balance is {{ escrowStatus.balanceUsdc }} USDC. It is below the {{ escrowStatus.minBalanceUsdc }} USDC safety line.</template>
        <template v-else>Cairn's testnet escrow balance: {{ escrowStatus.balanceUsdc }} USDC.</template>
      </p>

      <label class="field">
        <span class="field__label">{{ bounty ? 'Open unassigned task' : 'Open assigned task' }}</span>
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
      <label v-if="!bounty" class="field">
        <span class="field__label">Teammate's Stellar address</span>
        <input v-model="workerAddress" class="input mono" type="text" inputmode="text" autocomplete="off" placeholder="G…" spellcheck="false" :disabled="busy" />
        <span class="faint">The reward is paid to this Stellar wallet when you approve the proof or after the claim deadline. The wallet must hold a trustline for the reward asset (add testnet USDC in Freighter first).</span>
        <span v-if="trustline === 'checking'" class="faint" role="status">Checking this wallet’s trustline on Stellar…</span>
        <span v-else-if="trustline === 'missing'" class="reward-error" role="alert">This Stellar wallet has no trustline for the reward token yet. Ask the teammate to add the token trustline in Freighter before you fund. No funds were moved.</span>
        <TrustlineHelp v-if="trustline === 'missing'" :token="trustlineToken" />
        <span v-else-if="trustline === 'error'" class="faint">Could not check the trustline now. Cairn checks it again before funding.</span>
      </label>
      <label class="field">
        <span class="field__label">Reward token contract (optional)</span>
        <input v-model="tokenAddress" class="input mono" type="text" inputmode="text" autocomplete="off" placeholder="Leave empty for USDC" spellcheck="false" :disabled="busy" />
        <span class="faint">Enter a Stellar asset contract to pay a different token for this task. Supports any Stellar asset.</span>
        <span v-if="!tokenValid" class="reward-error">Use a valid Stellar contract address (C…).</span>
      </label>
      <p v-if="stellarAddress" class="reward-signer">
        <strong>Your Stellar wallet:</strong> <span class="mono">{{ shortAddress(stellarAddress) }}</span>.
        {{ ownerFunds ? 'You sign the funding, approval, and refund in Freighter.' : 'You sign approval and refund in Freighter. If you disconnect it, Cairn\'s service signer is the fallback.' }}
      </p>
      <p v-else-if="!bounty" class="reward-signer muted">No Stellar wallet connected. Cairn's service signer will fund, approve, and refund this reward. Connect Freighter in Team to sign them yourself.</p>
      <p v-else class="reward-signer muted">No Stellar wallet connected. Cairn's service signer will fund and manage this bounty. Connect Freighter in Team to fund from your own wallet.</p>

      <p v-if="status" class="reward-status" role="status"><span class="payment-spinner" aria-hidden="true" />{{ status }}</p>
      <p v-if="error" class="reward-error" role="alert">{{ error }}</p>

      <button
        type="button"
        class="btn btn--primary btn--block"
        :disabled="busy || !valid || insufficient || (!bounty && (trustline === 'checking' || trustline === 'missing'))"
        :aria-busy="busy"
        @click="emit('send', { taskId, amountUsdc: amount.trim(), workerAddress: workerAddress.trim(), ownerAddress: stellarAddress ?? '', tokenAddress: tokenAddress.trim(), bounty: Boolean(bounty) })"
      >
        {{ busy ? 'Funding the escrow on Stellar…' : ownerFunds ? (bounty ? `Sign & fund ${amount || '0'} USDC bounty` : `Sign & fund ${amount || '0'} USDC reward`) : bounty ? `Fund ${amount || '0'} USDC bounty` : `Fund ${amount || '0'} USDC reward` }}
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
.reward-balance, .reward-signer { margin-bottom: var(--s3); padding: var(--s2) var(--s3); border: 1px solid var(--line); border-radius: var(--r-sm); background: var(--surface-sunken); font-size: var(--text-xs); line-height: var(--leading); overflow-wrap: anywhere; }
.reward-balance--low { border-color: color-mix(in srgb, var(--danger) 40%, var(--line)); background: var(--danger-subtle); color: var(--danger); }
.reward-status, .reward-error { margin-bottom: var(--s3); padding: var(--s3); border-radius: var(--r-md); font-size: var(--text-sm); }
.reward-status { display: flex; align-items: center; gap: var(--s2); background: var(--accent-subtle); color: var(--text); }
.reward-error { background: var(--danger-subtle); color: var(--danger); }
.field > .reward-error { display: block; margin-bottom: 0; }
.payment-spinner { width: 1rem; height: 1rem; border: 2px solid currentColor; border-right-color: transparent; border-radius: 50%; animation: spin .75s linear infinite; }
@keyframes spin { to { transform: rotate(360deg); } }
@media (min-width: 40rem) { .reward-wrap { align-items: center; padding: var(--s4); } .reward-sheet { border-radius: var(--r-xl); } }
</style>
