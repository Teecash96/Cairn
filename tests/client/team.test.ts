import assert from 'node:assert/strict'
import test from 'node:test'
import { applyTeamBuild, emptyExecutionState, hydratePublicBuild, publicTrackOf, type BuildPlan, type Plan, type PublicBuildPlan } from '../../src/lib/plan.ts'

function privateBuild(): BuildPlan {
  return {
    mvpScope: ['Private scope'],
    risks: ['Private risk'],
    acceptanceTests: ['Private test'],
    nextAction: 'Private next action',
    milestones: [{
      id: 'm1',
      title: 'Release',
      outcome: 'Ship it',
      blocked: true,
      tasks: [{
        id: 't1',
        text: 'Ship it',
        status: 'done',
        priority: 'high',
        labels: ['release'],
        notes: 'Keep private',
        dueDate: '2026-09-10',
        dependsOn: ['t0'],
      }],
    }],
  }
}

test('team projection exposes Track fields and drops private builder data', () => {
  const projection = publicTrackOf(privateBuild())
  assert.deepEqual(projection.mvpScope, [])
  assert.deepEqual(projection.risks, [])
  assert.deepEqual(projection.acceptanceTests, [])
  assert.equal(projection.nextAction, '')
  const task = projection.milestones[0]?.tasks[0]
  assert.equal(task?.status, 'done')
  assert.deepEqual(task?.labels, ['release'])
  assert.equal(task?.dueDate, '2026-09-10')
  assert.equal('priority' in (task ?? {}), false)
  assert.equal('notes' in (task ?? {}), false)
  assert.equal('dependsOn' in (task ?? {}), false)
})

test('team projection hydrates with safe local defaults', () => {
  const build = hydratePublicBuild({
    mvpScope: [],
    risks: [],
    acceptanceTests: [],
    nextAction: '',
    milestones: [{
      id: 'server-m1',
      title: 'Release',
      outcome: 'Ship it',
      blocked: false,
      tasks: [{ id: 'server-t1', text: 'Ship it', status: 'todo', labels: ['release'] }],
    }],
  })
  const task = build.milestones[0]?.tasks[0]
  assert.equal(task?.id, 'server-t1')
  assert.equal(task?.priority, 'medium')
  assert.equal(task?.notes, '')
  assert.deepEqual(task?.dependsOn, [])
})

test('team build sync copies server task ids and keeps private task fields', () => {
  const build: BuildPlan = {
    mvpScope: ['Private scope'],
    risks: [],
    acceptanceTests: [],
    nextAction: '',
    milestones: [{
      id: 'local-m1',
      title: 'Release',
      outcome: 'Ship it',
      blocked: false,
      tasks: [
        { id: 'local-t1', text: 'Ship it', status: 'todo', priority: 'high', labels: ['release'], notes: 'Keep private', dependsOn: ['local-t2'] },
        { id: 'local-t2', text: 'Test it', status: 'in_progress', priority: 'medium', labels: [], notes: 'Private too', dependsOn: [] },
      ],
    }],
  }
  const plan: Plan = {
    id: 'plan-1',
    name: 'Team plan',
    createdAt: 1,
    updatedAt: 1,
    input: { name: 'Team plan', idea: 'A shared team plan for a release' },
    prd: { summary: '', problem: '', targetUser: '', userGoal: '', coreFeatures: [], userStories: [], successCriteria: [], assumptions: [], outOfScope: [] },
    flow: [],
    build,
    realityCheck: [],
    execution: emptyExecutionState(build),
  }
  plan.execution.focusTaskId = 'local-t1'
  plan.execution.journal.push({ id: 'j1', createdAt: 1, kind: 'task_started', title: 'Ship it', taskId: 'local-t1' })
  plan.execution.taskStates = { 'local-t1': 'todo', 'local-t2': 'in_progress' }

  const serverBuild: PublicBuildPlan = {
    mvpScope: [],
    risks: [],
    acceptanceTests: [],
    nextAction: '',
    milestones: [{
      id: 'teamabc-m1',
      title: 'Release',
      outcome: 'Ship it',
      blocked: false,
      tasks: [
        { id: 'teamabc-m1-t1', text: 'Ship it', status: 'todo', labels: ['release'], assignee: 'NQ86JSLAH6PBKXXSQBAM535DAAJTKBGKU4UP', approvalStatus: 'pending', completionNote: 'Proof link' },
        { id: 'teamabc-m1-t2', text: 'Test it', status: 'done', labels: [], approvalStatus: 'approved' },
      ],
    }],
  }

  applyTeamBuild(plan, serverBuild)

  const [first, second] = plan.build.milestones[0]?.tasks ?? []
  assert.equal(first?.id, 'teamabc-m1-t1')
  assert.equal(second?.id, 'teamabc-m1-t2')
  assert.equal(first?.status, 'todo')
  assert.equal(first?.assignee, 'NQ86JSLAH6PBKXXSQBAM535DAAJTKBGKU4UP')
  assert.equal(first?.approvalStatus, 'pending')
  assert.equal(first?.completionNote, 'Proof link')
  assert.equal(second?.status, 'done')
  assert.equal(second?.approvalStatus, 'approved')
  assert.equal(first?.priority, 'high')
  assert.equal(first?.notes, 'Keep private')
  assert.deepEqual(first?.dependsOn, ['teamabc-m1-t2'])
  assert.equal(plan.execution.focusTaskId, 'teamabc-m1-t1')
  assert.equal(plan.execution.journal[0]?.taskId, 'teamabc-m1-t1')
  assert.deepEqual(plan.execution.taskStates, { 'teamabc-m1-t1': 'todo', 'teamabc-m1-t2': 'in_progress' })
})
