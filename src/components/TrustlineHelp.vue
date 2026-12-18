<script setup lang="ts">
import { computed, ref } from 'vue'
import { copyText } from '../lib/clipboard'

const props = defineProps<{
  /** Token contract address when the owner picked a custom reward asset. */
  token?: string
}>()

const DEFAULT_ISSUER = 'GBREHRWVVFSDONHUV6RU6TLWJSUF5YJNI2CSMUO3EZWYONEO2HX4CMRW'
const DEFAULT_CONTRACT = 'CAXJIGGVNQRUDNEBWL5PRYENFCGLXSDS4GSS7KU36K7R6RQGBJVCRYQF'
const copied = ref<'asset' | 'issuer' | 'contract' | null>(null)
let timer: ReturnType<typeof setTimeout> | undefined
const custom = computed(() => Boolean(props.token && props.token !== DEFAULT_CONTRACT))
const contract = computed(() => props.token || DEFAULT_CONTRACT)

async function copy(what: 'asset' | 'issuer' | 'contract', value: string): Promise<void> {
  if (!(await copyText(value))) return
  copied.value = what
  if (timer !== undefined) clearTimeout(timer)
  timer = setTimeout(() => { copied.value = null }, 2500)
}
</script>

<template>
  <div class="trustline-help" role="note">
    <strong>How to add the token trustline in Freighter</strong>
    <ol>
      <li>Open Freighter and switch to <b>Testnet</b>.</li>
      <li>Choose <b>Add asset</b>, then <b>Add classic asset</b>.</li>
      <li v-if="!custom">Asset code: <b>USDC</b>. Issuer: <span class="mono">{{ DEFAULT_ISSUER }}</span></li>
      <li v-else>Use the reward asset that matches this Stellar asset contract: <span class="mono">{{ contract }}</span></li>
      <li>Save the asset, then return to Cairn and check the address again.</li>
    </ol>
    <div class="trustline-help__actions">
      <button v-if="!custom" type="button" class="btn btn--secondary btn--sm" @click="copy('issuer', DEFAULT_ISSUER)">
        {{ copied === 'issuer' ? 'Issuer copied' : 'Copy issuer' }}
      </button>
      <span v-else class="trustline-help__copied">{{ copied === 'contract' ? 'Contract copied' : '' }}</span>
      <button v-if="!custom" type="button" class="btn btn--ghost btn--sm" @click="copy('asset', 'USDC')">
        {{ copied === 'asset' ? 'Code copied' : 'Copy code' }}
      </button>
      <button type="button" class="btn btn--ghost btn--sm" @click="copy('contract', contract)">
        {{ copied === 'contract' ? 'Contract copied' : 'Copy token contract' }}
      </button>
      <a class="trustline-help__link" href="https://www.freighter.app/" target="_blank" rel="noopener noreferrer">Open Freighter ↗</a>
    </div>
  </div>
</template>

<style scoped>
.trustline-help { display: grid; gap: var(--s2); margin-top: var(--s2); padding: var(--s3); border: 1px solid var(--line); border-radius: var(--r-sm); background: var(--surface-sunken); font-size: var(--text-xs); line-height: var(--leading); overflow-wrap: anywhere; }
.trustline-help ol { display: grid; gap: .2rem; margin: 0; padding-left: 1.2rem; color: var(--text-muted); }
.trustline-help b { color: var(--text); }
.trustline-help__actions { display: flex; flex-wrap: wrap; align-items: center; gap: var(--s2); }
.trustline-help__link { color: var(--accent); font-weight: 750; text-decoration: underline; text-underline-offset: 2px; }
.trustline-help__copied { color: var(--success); font-weight: 700; }
</style>
