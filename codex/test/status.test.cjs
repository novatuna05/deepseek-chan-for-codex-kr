const { test } = require('node:test')
const assert = require('node:assert/strict')
const { createStatus } = require('../status.cjs')
const { selectActivity } = require('../activity.cjs')

const now = 1800000000000
const current = { state: 'working', source: 'Codex', tool: '편집', start: now - 72000 }

test('footer shows an allowlisted activity, with total turn time across tool changes', () => {
  const status = createStatus()
  assert.deepEqual(status({ ...current, title: 'secret', command: 'secret' }, now),
    { source: 'Codex', action: '파일 수정 중', time: '1분 12초', state: 'working' })
  assert.equal(status({ ...current, tool: 'secret' }, now).action, '작업 중')
  assert.equal(status({ ...current, source: 'secret' }, now), null)
  assert.equal(status({ ...current, state: 'thinking' }, now + 1000).time, '1분 13초')
  assert.equal(status({ ...current, start: now + 1 }, now).time, '0초')
  assert.equal(status({ ...current, start: now - 3600000 }, now).time, '1시간 0분')
  assert.equal(status({ state:'idle' }, now), null)
  assert.equal(status(null, now), null)
})

test('completed or failed turns freeze at their duration then disappear', () => {
  for (const result of ['completed','failed']) {
    const status = createStatus()
    const turn = { status:result, started_at:(now-72000)/1000, completed_at:now/1000 }
    const terminal = status(selectActivity([turn],null,now+2300),now+2300)
    assert.equal(terminal.action,result === 'completed' ? '작업 완료' : '오류 발생')
    assert.equal(terminal.time,'1분 12초')
    assert.equal(status(selectActivity([turn],null,now+6000),now+6000),null)
  }
})

test('web heartbeat does not reset the clock, or transfer it to another job', () => {
  const status = createStatus()
  const web = (state, t) => status({ state, at:now+t, source:'ChatGPT' },now+t)
  assert.equal(web('thinking',0).time,'0초')
  assert.equal(web('working',4000).time,'4초')
  assert.equal(web('working',8000).action,'답변 작성 중')
  assert.equal(web('done',9000).time,'9초')
  assert.equal(web('working',9500).time,'0초')
  assert.equal(status({ state:'idle' },now+9600),null)
  assert.equal(web('working',10000).time,'0초')
  assert.equal(status(current,now+10000).time,'1분 22초')
})

test('the board keeps concurrent timers independent, counts only active jobs and strips private fields', () => {
  const { createBoard } = require('../status.cjs')
  const board = createBoard()
  const web = { source: 'ChatGPT', state: 'thinking', at: now, title: 'ignored' }
  const chat = { ...current, title: '작업 목록', threadId: 'secret', message: 'secret' }
  const ended = { ...current, start: now - 10000, state: 'done', at: now - 1000 }
  const start = board([chat,web,ended],now)
  assert.equal(start.running, 2)
  assert.equal(start.total, 3)
  assert.deepEqual(start.tasks.map(t => t.title), ['작업 목록','ChatGPT 웹','Codex 채팅 2'])
  assert.doesNotMatch(JSON.stringify(start), /ignored|secret/)
  const next = board([chat,{ ...web, at: now + 5000 }], now + 5000)
  assert.deepEqual(next.tasks.map(t => t.time), ['1분 17초','5초'])
  assert.equal(board([]),null)
})
