<script setup lang="ts">
import { onMounted, ref } from 'vue'
import { shortAddress } from '../lib/units'
import { getTestFunds } from '../lib/api'
import TrustlineHelp from './TrustlineHelp.vue'
import type { EscrowStatus, TeamMember, TeamRole } from '../lib/api'

const {
  teamId = null,
  owner = '',
  role = 'owner',
  members = [],
  inviteUrl = '',
  loading = false,
  error = null,
  syncing = false,
  completedTasks = [],
  stellarAddress = null,
  escrowStatus = null,
} = defineProps<{
  teamId?: string | null
  owner?: string
  role?: 'owner' | TeamRole
  members?: TeamMember[]
  inviteUrl?: string
  loading?: boolean
  error?: string | null
  syncing?: boolean
  completedTasks?: Array<{ id: string; text: string; rewarded: boolean; assignee?: string; fundable: boolean; openBounty: boolean }>
  stellarAddress?: string | null
  escrowStatus?: EscrowStatus | null
}>()

const emit = defineEmits<{
  create: []
  add: [address: string, role: TeamRole]
  update: [address: string, role: TeamRole]
  remove: [address: string]
  copy: [url: string]
  reward: [address: string]
  'reward-open': []
  'reward-plan': []
  'connect-stellar': []
  delete: []
  'open-track': []
}>()

const address = ref('')
// Teammates who receive work need Editor access. Viewer remains available for
// stakeholders who only need to follow progress.
const memberRole = ref<TeamRole>('editor')
const confirming = ref<string | null>(null)
const confirmingDelete = ref(false)
// Freighter is a desktop browser extension. On phones, show the service-signer
// fallback instead of a button that cannot connect.
const compactDevice = ref(false)
onMounted(() => {
  compactDevice.value = window.matchMedia('(pointer: coarse)').matches || window.innerWidth < 640
})
const testFundsBusy = ref(false)
const testFundsMessage = ref('')
const testFundsError = ref('')

async function requestTestFunds(): Promise<void> {
  if (!stellarAddress || testFundsBusy.value) return
  testFundsBusy.value = true
  testFundsMessage.value = ''
  testFundsError.value = ''
  try {
    const result = await getTestFunds(stellarAddress)
    testFundsMessage.value = result.usdcSent && result.transactionHash
      ? `${result.message} Transaction: ${result.transactionHash.slice(0, 10)}…`
      : result.message
  } catch (error) {
    testFundsError.value = error instanceof Error ? error.message : 'Could not get test funds. Try again shortly.'
  } finally {
    testFundsBusy.value = false
  }
}

function add(): void {
  const value = address.value.trim()
  if (!value || loading) return
  emit('add', value, memberRole.value)
  address.value = ''
}

function changeRole(member: TeamMember, event: Event): void {
  const value = (event.target as HTMLSelectElement).value
  if (value === 'viewer' || value === 'editor') emit('update', member.address, value)
}

function confirmRemove(member: TeamMember): void {
  if (confirming.value === member.address) {
    confirming.value = null
    emit('remove', member.address)
    return
  }
  confirming.value = member.address
}
</script>

<template>
  <section class="team" aria-labelledby="team-heading">
    <header class="team__intro">
      <p class="eyebrow">Team workspace</p>
      <h3 id="team-heading">Share the work, keep the brief private</h3>
      <p class="muted">Invite a wallet to the Track board. The PRD, flow, notes, priorities, and blockers stay with you.</p>
    </header>

    <div v-if="error" class="team-error" role="alert">{{ error }}</div>

    <div v-if="!teamId" class="team-start card">
      <p><strong>Create a protected team board</strong></p>
      <p class="muted">Members open a link and sign in with their own wallet. You choose whether each person can view or edit Track.</p>
      <button type="button" class="btn btn--primary btn--block" :disabled="loading" @click="emit('create')">
        {{ loading ? 'Creating team…' : 'Create team workspace' }}
      </button>
    </div>

    <template v-else>
      <div class="team-link card">
        <div>
          <p class="team-link__title">Invite link</p>
          <p class="muted">Send this link to a wallet you trust. The link alone gives no access.</p>
          <span v-if="syncing" class="badge badge--accent">Saving Track changes…</span>
        </div>
        <div class="team-link__row">
          <input class="input mono" :value="inviteUrl" readonly aria-label="Protected team invite link" />
          <button type="button" class="btn btn--secondary btn--sm" :disabled="!inviteUrl" @click="emit('copy', inviteUrl)">Copy</button>
        </div>
      </div>

      <form class="member-form card" @submit.prevent="add">
        <div>
          <h4>Add a member</h4>
          <p class="muted">Use the full wallet address. Choose Editor for anyone who will receive and submit tasks.</p>
        </div>
        <label class="field">
          <span class="field__label">Wallet address</span>
          <input v-model="address" class="input mono" inputmode="text" autocomplete="off" placeholder="Paste address" aria-describedby="team-address-help" />
        </label>
        <p id="team-address-help" class="faint">The member must open the invite with this wallet.</p>
        <label class="field">
          <span class="field__label">Permission</span>
          <select v-model="memberRole" class="input">
            <option value="editor">Editor · can change Track</option>
            <option value="viewer">Viewer · can only see Track</option>
          </select>
        </label>
        <button type="submit" class="btn btn--primary btn--block" :disabled="loading || !address.trim()">Add member</button>
      </form>

      <section class="member-list" aria-labelledby="member-list-heading">
        <div class="section-heading">
          <h4 id="member-list-heading">People with access</h4>
          <span class="badge">{{ members.length }}</span>
        </div>
        <div class="member-row member-row--owner">
          <div>
            <strong>{{ role === 'owner' ? 'You' : shortAddress(owner) }}</strong>
            <span class="muted">Owner</span>
          </div>
          <span class="badge badge--accent">Full access</span>
        </div>
        <div v-for="member in members" :key="member.address" class="member-row">
          <div class="member-row__identity">
            <strong class="mono">{{ shortAddress(member.address) }}</strong>
            <span class="muted">Wallet member</span>
          </div>
          <div class="member-row__actions">
            <button v-if="role === 'owner'" type="button" class="btn btn--secondary btn--sm" :disabled="loading || !completedTasks.some((task) => task.fundable && task.assignee === member.address)" @click="emit('reward', member.address)">Fund reward</button>
            <select class="role-select" :value="member.role" aria-label="Member permission" :disabled="loading" @change="changeRole(member, $event)">
              <option value="viewer">Viewer</option>
              <option value="editor">Editor</option>
            </select>
            <button type="button" class="btn btn--ghost btn--sm" :class="{ 'btn--danger': confirming === member.address }" :disabled="loading" @click="confirmRemove(member)">
              {{ confirming === member.address ? 'Confirm remove' : 'Remove' }}
            </button>
          </div>
        </div>
        <p v-if="!members.length" class="empty-team muted">No members yet. Copy the link after adding someone.</p>
      </section>

      <div v-if="role === 'owner'" class="team-assign card">
        <div>
          <strong>Assign the work</strong>
          <p class="muted">Open Track in Board view. Each task will list the Editors who can complete and submit it.</p>
        </div>
        <button type="button" class="btn btn--primary btn--sm" :disabled="loading || !members.some((member) => member.role === 'editor')" @click="emit('open-track')">
          {{ members.some((member) => member.role === 'editor') ? 'Open Track' : 'Add an Editor first' }}
        </button>
      </div>

      <div v-if="role === 'owner'" class="team-bounty card">
        <div>
          <strong>Open bounty</strong>
          <p class="muted">Fund an unassigned task. Any Editor can claim it, add a Stellar address, and submit proof.</p>
        </div>
        <button type="button" class="btn btn--secondary btn--sm" :disabled="loading || !completedTasks.some((task) => task.openBounty)" @click="emit('reward-open')">
          {{ completedTasks.some((task) => task.openBounty) ? 'Fund open bounty' : 'Add an unassigned task first' }}
        </button>
      </div>

      <div v-if="role === 'owner'" class="team-reward-plan card">
        <div>
          <strong>AI reward planner</strong>
          <p class="muted">Suggest a USDC reward and mode for every open task. You review and edit each amount before funding.</p>
        </div>
        <button type="button" class="btn btn--secondary btn--sm" :disabled="loading || !completedTasks.some((task) => !task.rewarded && (task.fundable || task.openBounty))" @click="emit('reward-plan')">
          {{ completedTasks.some((task) => !task.rewarded && (task.fundable || task.openBounty)) ? 'Suggest rewards' : 'Add an open task first' }}
        </button>
      </div>

      <div v-if="role === 'owner'" class="team-stellar card">
        <div>
          <strong>Your Stellar wallet</strong>
          <p class="muted">
            <template v-if="stellarAddress">Connected: <span class="mono">{{ shortAddress(stellarAddress) }}</span>. {{ escrowStatus?.ownerFunding ? 'You sign funding, approvals, and refunds from your wallet.' : 'You sign reward approvals and refunds in Freighter.' }}</template>
            <template v-else-if="compactDevice">Freighter is a desktop browser extension. On a phone, Cairn's service signer handles funding, approvals, and refunds. To fund from your own wallet, open Cairn in a desktop browser with Freighter.</template>
            <template v-else>Connect Freighter to fund from your own wallet and sign approvals and refunds yourself. Without it, Cairn's service signer is the fallback.</template>
          </p>
          <p v-if="escrowStatus?.low" class="team-stellar__warn" role="status">
            Testnet escrow balance is {{ escrowStatus.balanceUsdc }} USDC (below {{ escrowStatus.minBalanceUsdc }} USDC). Top up the operator account before funding.
          </p>
          <p v-else-if="escrowStatus" class="team-stellar__balance">Testnet escrow balance: {{ escrowStatus.balanceUsdc }} USDC</p>
          <p v-if="testFundsMessage" class="team-stellar__status" role="status">{{ testFundsMessage }}</p>
          <p v-if="testFundsError" class="team-stellar__warn" role="alert">{{ testFundsError }}</p>
        </div>
        <div class="team-stellar__actions">
          <button v-if="stellarAddress" type="button" class="btn btn--secondary btn--sm" :disabled="testFundsBusy || loading" @click="requestTestFunds">
            {{ testFundsBusy ? 'Getting test funds…' : 'Get test funds' }}
          </button>
          <button v-if="!stellarAddress && !compactDevice" type="button" class="btn btn--secondary btn--sm" :disabled="loading" @click="emit('connect-stellar')">Connect Freighter</button>
          <span v-else-if="!stellarAddress" class="badge">Service signer</span>
          <span v-else class="badge badge--accent">Connected</span>
        </div>
        <div v-if="stellarAddress" class="team-stellar__help">
          <TrustlineHelp />
        </div>
      </div>

      <section v-if="role === 'owner'" class="team-danger card">
        <div><strong>Delete team workspace</strong><p class="muted">This revokes the protected link and removes the server copy of Track.</p></div>
        <div v-if="confirmingDelete" class="team-danger__actions">
          <button type="button" class="btn btn--danger btn--sm" :disabled="loading" @click="emit('delete')">Confirm delete</button>
          <button type="button" class="btn btn--ghost btn--sm" :disabled="loading" @click="confirmingDelete = false">Keep team</button>
        </div>
        <button v-else type="button" class="btn btn--ghost btn--sm" @click="confirmingDelete = true">Delete workspace</button>
      </section>
    </template>
  </section>
</template>

<style scoped>
.team { display: flex; flex-direction: column; gap: var(--s5); }
.eyebrow { margin: 0 0 var(--s1); color: var(--accent); font-size: var(--text-xs); font-weight: 750; letter-spacing: .08em; text-transform: uppercase; }
.team__intro { display: flex; flex-direction: column; gap: var(--s2); }
.team__intro h3 { font-size: var(--text-lg); letter-spacing: -.015em; }
.team__intro p:last-child { max-width: 38rem; font-size: var(--text-sm); line-height: var(--leading); }
.team-error { padding: var(--s3); border: 1px solid var(--danger); border-radius: var(--r-md); background: var(--danger-subtle); color: var(--danger); font-size: var(--text-sm); line-height: var(--leading); }
.team-start, .team-link, .member-form { display: flex; flex-direction: column; gap: var(--s3); }
.team-start p, .member-form p { font-size: var(--text-sm); line-height: var(--leading); }
.team-start p + p { margin-top: calc(var(--s2) * -1); }
.team-link__title { font-weight: 700; }
.team-link__row { display: flex; gap: var(--s2); }
.team-link__row .input { min-width: 0; flex: 1; font-size: var(--text-xs); }
.member-form h4, .member-list h4 { font-size: var(--text-md); }
.member-form .faint { margin-top: calc(var(--s2) * -1); }
.member-list { display: flex; flex-direction: column; gap: var(--s2); }
.member-row { display: flex; align-items: center; justify-content: space-between; gap: var(--s3); padding: var(--s3); border: 1px solid var(--line); border-radius: var(--r-md); background: var(--surface-sunken); }
.member-row--owner { background: var(--accent-subtle); border-color: var(--accent-line); }
.member-row > div, .member-row__identity { display: flex; min-width: 0; flex-direction: column; gap: 2px; }
.member-row strong { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.member-row .muted { font-size: var(--text-xs); }
.member-row__actions { display: flex; align-items: center; gap: var(--s2); }
.role-select { min-height: 38px; padding: 0 var(--s2); border: 1px solid var(--line); border-radius: var(--r-sm); background: var(--surface); color: var(--text); font-size: var(--text-xs); }
.empty-team { padding: var(--s3); font-size: var(--text-sm); text-align: center; }
.team-assign { display: flex; align-items: center; justify-content: space-between; gap: var(--s3); }
.team-assign > div { min-width: 0; }
.team-assign p { margin-top: var(--s1); font-size: var(--text-xs); line-height: var(--leading); }
.team-assign .btn { flex: 0 0 auto; }
.team-bounty, .team-reward-plan, .team-stellar { display: flex; align-items: center; justify-content: space-between; gap: var(--s3); }
.team-stellar { flex-wrap: wrap; }
.team-bounty > div, .team-reward-plan > div, .team-stellar > div { min-width: 0; }
.team-stellar__actions { display: flex; flex-wrap: wrap; align-items: center; gap: var(--s2); flex: 0 0 auto; }
.team-stellar__help { flex-basis: 100%; }
.team-stellar__status { color: var(--success); }
.team-bounty p, .team-reward-plan p, .team-stellar p { margin-top: var(--s1); font-size: var(--text-xs); line-height: var(--leading); overflow-wrap: anywhere; }
.team-bounty .btn, .team-reward-plan .btn, .team-stellar .btn { flex: 0 0 auto; }
.team-stellar__warn { color: var(--danger); }
.team-stellar__balance { color: var(--text-muted); }
.team-danger { display: flex; align-items: center; justify-content: space-between; gap: var(--s3); border-color: color-mix(in srgb, var(--danger) 35%, var(--line)); }
.team-danger p { margin-top: var(--s1); font-size: var(--text-xs); }
.team-danger__actions { display: flex; gap: var(--s2); }
@media (max-width: 28rem) {
  .member-row { align-items: flex-start; flex-direction: column; }
  .member-row__actions { align-self: stretch; justify-content: flex-end; }
  .team-assign, .team-bounty, .team-reward-plan, .team-stellar { align-items: stretch; flex-direction: column; }
}
</style>
