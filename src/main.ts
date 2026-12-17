import { createApp } from 'vue'
import './style.css'
import App from './App.vue'
import ProofReceipt from './components/ProofReceipt.vue'
import UsageDashboard from './components/UsageDashboard.vue'

const usagePage = window.location.pathname === '/usage'
const proofPage = /^\/proof\/[a-z2-9]{16,32}\/[A-Za-z0-9][A-Za-z0-9_-]{0,95}$/i.test(window.location.pathname)

if (usagePage) {
  document.title = 'Cairn public usage evidence'
  document.querySelector<HTMLMetaElement>('meta[name="description"]')?.setAttribute(
    'content',
    'Privacy-safe evidence of verified wallets, meaningful Cairn actions, team work, and rewards for approved work.',
  )
  document.querySelector<HTMLLinkElement>('link[rel="canonical"]')?.setAttribute('href', `${window.location.origin}/usage`)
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

createApp(usagePage ? UsageDashboard : proofPage ? ProofReceipt : App).mount('#app')
