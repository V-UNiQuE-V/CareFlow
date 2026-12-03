// P5 screenshots: AI assist states (draft request, staff summaries). Usage: node tools/shoot-p5.mjs [base]
import { chromium } from '@playwright/test'
import { mkdirSync } from 'node:fs'

const base = process.argv[2] ?? 'http://localhost:3200'
const out = 'docs/screens/p5'
mkdirSync(out, { recursive: true })
const browser = await chromium.launch({ channel: 'chromium' })

async function as(uid, fn) {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } })
  await ctx.addCookies([{ name: 'cf_uid', value: uid, url: base }])
  const page = await ctx.newPage()
  await fn(page)
  await ctx.close()
}

await as('u-doc-mehta', async (p) => {
  await p.goto(`${base}/case/CF-DEMO-001/documents`)
  await p.screenshot({ path: `${out}/doc_documents_before.png`, fullPage: true })
  await p.getByRole('button', { name: /Draft with AI/ }).click()
  await p.getByText(/AI draft saved as version/).waitFor({ timeout: 60000 })
  await p.getByRole('heading', { name: 'Draft waiting for review' }).waitFor({ timeout: 60000 })
  await p.screenshot({ path: `${out}/doc_documents_ai-draft.png`, fullPage: true })
  await p.goto(`${base}/case/CF-DEMO-001`)
  await p.getByRole('button', { name: /Summarise with AI/ }).click()
  await p.getByText(/This summary changes nothing|Continue manually/).waitFor({ timeout: 60000 })
  await p.screenshot({ path: `${out}/doc_overview_summary.png`, fullPage: true })
})
await as('u-nurse-das', async (p) => {
  await p.goto(`${base}/case/CF-DEMO-001/nursing`)
  await p.getByRole('button', { name: /Summarise with AI/ }).click()
  await p.getByText(/This summary changes nothing|Continue manually/).waitFor({ timeout: 60000 })
  await p.screenshot({ path: `${out}/nurse_nursing_summary.png`, fullPage: true })
})
await as('u-bill-rao', async (p) => {
  await p.goto(`${base}/case/CF-DEMO-001/billing`)
  await p.getByRole('button', { name: /Summarise with AI/ }).click()
  await p.getByText(/This summary changes nothing|Continue manually/).waitFor({ timeout: 60000 })
  await p.screenshot({ path: `${out}/bill_billing_summary.png`, fullPage: true })
})
await browser.close()
console.log('shots in', out)
