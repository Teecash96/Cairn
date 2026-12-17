import { createApp } from 'vue'
import './style.css'
import App from './App.vue'
import BuilderHistory from './components/BuilderHistory.vue'
import EscrowExplorer from './components/EscrowExplorer.vue'
import ProofReceipt from './components/ProofReceipt.vue'
import UsageDashboard from './components/UsageDashboard.vue'

const usagePage = window.location.pathname === '/usage'
const escrowPage = window.location.pathname === '/escrow'
const historyPage = /^\/(?:builder\/[GC][A-Z2-7]{55}|team-history\/[a-z2-9]{16,32})$/i.test(window.location.pathname)
const proofPage = /^\/proof\/[a-z2-9]{16,32}\/[A-Za-z0-9][A-Za-z0-9_-]{0,95}$/i.test(window.location.pathname)

if (usagePage) {
  document.title = 'Cairn public usage evidence'
  document.querySelector<HTMLMetaElement>('meta[name="description"]')?.setAttribute(
    'content',
    'Privacy-safe evidence of verified wallets, meaningful Cairn actions, team work, and rewards for approved work.',
  )
  document.querySelector<HTMLLinkElement>('link[rel="canonical"]')?.setAttribute('href', `${window.location.origin}/usage`)
}

if (escrowPage) {
  document.title = 'Cairn escrow status'
  document.querySelector<HTMLMetaElement>('meta[name="description"]')?.setAttribute(
    'content',
    'Public status of every escrow task recorded by Cairn on Stellar testnet, with transaction and proof receipt links.',
  )
  document.querySelector<HTMLLinkElement>('link[rel="canonical"]')?.setAttribute('href', `${window.location.origin}/escrow`)
}

if (historyPage) {
  document.title = window.location.pathname.startsWith('/builder/')
    ? 'Cairn builder delivery history'
    : 'Cairn team delivery history'
  document.querySelector<HTMLMetaElement>('meta[name="description"]')?.setAttribute(
    'content',
    'Public delivery history built from released Cairn escrow proof receipts.',
  )
  document.querySelector<HTMLLinkElement>('link[rel="canonical"]')?.setAttribute('href', `${window.location.origin}${window.location.pathname}`)
}

if (proofPage) {
  document.title = 'Cairn proof receipt'
  document.querySelector<HTMLMetaElement>('meta[name="description"]')?.setAttribute(
    'content',
    'A Cairn proof receipt: a released task reward with its proof hash and Stellar escrow transaction links.',
  )
  const canonical = document.querySelector<HTMLLinkElement>('link[rel="canonical"]')
  canonical?.setAttribute('href', `${window.location.origin}${window.location.pathname}`)
}

const page = usagePage
  ? UsageDashboard
  : escrowPage
    ? EscrowExplorer
    : historyPage
      ? BuilderHistory
      : proofPage
        ? ProofReceipt
        : App

createApp(page).mount('#app')
