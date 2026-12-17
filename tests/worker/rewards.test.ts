import assert from 'node:assert/strict'
import test from 'node:test'
import { clampRewardSuggestions } from '../../worker/rewards.ts'

const tasks = [
  { id: 't1', text: 'Build the landing page', milestoneTitle: 'Launch', hasAssignee: true },
  { id: 't2', text: 'Write API tests', milestoneTitle: 'Quality', hasAssignee: false },
]

test('keeps valid AI reward suggestions and clamps amounts and modes', () => {
  const result = clampRewardSuggestions(tasks, {
    suggestions: [
      { taskId: 't1', suggestedUsdc: '250', mode: 'open_bounty', reason: 'Big task' },
      { taskId: 't2', suggestedUsdc: '0.01', mode: 'assigned', reason: 'Small task' },
      { taskId: 'unknown', suggestedUsdc: '5', mode: 'assigned', reason: 'Ignore me' },
    ],
  })
  assert.equal(result.length, 2)
  assert.equal(result[0]?.taskId, 't1')
  assert.equal(result[0]?.suggestedUsdc, '100')
  assert.equal(result[0]?.mode, 'assigned', 'assigned tasks cannot become open bounties')
  assert.equal(result[1]?.taskId, 't2')
  assert.equal(result[1]?.suggestedUsdc, '0.5')
  assert.equal(result[1]?.mode, 'open_bounty', 'unassigned tasks become open bounties')
})

test('fills omitted tasks with a deterministic suggestion and rejects malformed output', () => {
  const filled = clampRewardSuggestions(tasks, { suggestions: [] })
  assert.equal(filled.length, 2)
  assert.equal(filled.every((item) => /^\d+(?:\.\d)?$/.test(item.suggestedUsdc)), true)
  assert.throws(() => clampRewardSuggestions(tasks, { suggestions: 'nope' }))
})
