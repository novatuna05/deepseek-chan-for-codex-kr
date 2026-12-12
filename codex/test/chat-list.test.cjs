const { test } = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')
const { DatabaseSync } = require('node:sqlite')
const { Activity } = require('../activity.cjs')

function fixture(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'chan-list-'))
  const files = []
  const open = file => {
    const db = new DatabaseSync(path.join(dir, file))
    files.push(db)
    return db
  }
  let now = Math.floor(Date.now() / 1000) * 1000
  const reader = new Activity({ home: dir, dataDir: dir, clock: () => now })
  t.after(() => {
    reader.close()
    for (const db of files) db.close()
    fs.rmSync(dir, { recursive: true, force: true })
  })
  const db = open('thread_history_1.sqlite')
  db.exec(`
    CREATE TABLE thread_turns(thread_id, turn_id, root_turn_id, status, started_at, completed_at);
    CREATE TABLE thread_items(thread_id, turn_id, rollout_ordinal, item_type, created_at_ms, completed_at_ms);
  `)
  const catalog = () => {
    fs.mkdirSync(path.join(dir, 'sqlite'))
    const titles = open('sqlite/codex.db')
    titles.exec(`CREATE TABLE local_thread_catalog(
      host_id TEXT, thread_id TEXT, display_title TEXT, PRIMARY KEY(host_id,thread_id)
    )`)
    return titles
  }
  return { dir, db, reader, catalog, open, now, advance(ms) { now += ms } }
}

test('one row per active local chat even with identical titles, overlapping turns and child agents', t => {
  const { db, reader, catalog, now } = fixture(t)
  const sec = now / 1000
  db.exec(`
    INSERT INTO thread_turns VALUES
      ('a','t1','t1','inProgress',${sec - 60},NULL),
      ('a','t2','t2','inProgress',${sec - 10},NULL),
      ('a','old',NULL,'completed',${sec - 80},${sec - 1}),
      ('b','t3',NULL,'inProgress',${sec - 25},NULL),
      ('agent','child','t2','inProgress',${sec - 1},NULL),
      ('stop','t4',NULL,'interrupted',${sec - 20},${sec - 1}),
      ('stale','t5',NULL,'inProgress',${sec - 3600},NULL);
    INSERT INTO thread_items VALUES ('b','t3',1,'webSearch',${now - 500},NULL);
  `)
  catalog().exec(`
    INSERT INTO local_thread_catalog VALUES
      ('remote','a','다른 호스트'),('local','a','같은 제목'),('local','b','같은 제목'),
      ('local','agent','도우미'),('local','stop','중단'),('local','stale','오래된 작업');
  `)
  const { jobs } = reader.poll({ titles: true })
  assert.equal(jobs.length, 2)
  assert.ok(jobs.every(job => job.source === 'Codex' && job.title === '같은 제목'))
  assert.deepEqual(jobs.map(job => job.state).sort(), ['thinking', 'working'])
  assert.equal(jobs.find(job => job.state === 'working').tool, '웹 검색')
})

test('completion in one chat does not obscure a second chat, and expires independently', t => {
  const { db, reader, catalog, now, advance } = fixture(t)
  const sec = now / 1000
  db.exec(`
    INSERT INTO thread_turns VALUES ('a','ta',NULL,'inProgress',${sec - 40},NULL),
                                   ('b','tb',NULL,'completed',${sec - 20},${sec - 1});
  `)
  catalog().exec("INSERT INTO local_thread_catalog VALUES ('local','a','실행'),('local','b','끝')")
  const read = () => reader.poll({ titles: true }).jobs
  assert.deepEqual(read().map(job => [job.title, job.state]).sort(), [['끝', 'done'], ['실행', 'thinking']])
  advance(6000)
  assert.deepEqual(read().map(job => job.title), ['실행'])
  db.exec("UPDATE thread_turns SET status='interrupted' WHERE thread_id='a'")
  assert.deepEqual(read(), [])
})

test('local titles follow renames and hiding them clears prior titles immediately', t => {
  const { db, reader, catalog, advance, now } = fixture(t)
  db.exec(`INSERT INTO thread_turns VALUES ('a','ta',NULL,'inProgress',${now / 1000 - 10},NULL)`)
  const titles = catalog()
  titles.exec("INSERT INTO local_thread_catalog VALUES ('local','a','처음 제목')")
  assert.ok(!reader.poll().jobs[0].title)
  assert.equal(reader.poll({ titles: true }).jobs[0].title, '처음 제목')
  titles.exec("UPDATE local_thread_catalog SET display_title='바꾼 제목 & 새 작업'")
  advance(10000)
  assert.equal(reader.poll({ titles: true }).jobs[0].title, '바꾼 제목 & 새 작업')
  for (const snapshot of [reader.poll({ titles: false }), reader.poll()]) {
    assert.equal(snapshot.jobs.length, 1)
    assert.ok(!snapshot.jobs[0].title)
    assert.doesNotMatch(JSON.stringify(snapshot), /처음 제목|바꾼 제목/)
  }
})

test('without a catalog only a named chat may use the state database, never its raw title', t => {
  const { dir, db, reader, open, now } = fixture(t)
  db.exec(`INSERT INTO thread_turns VALUES ('a','ta',NULL,'inProgress',${now / 1000 - 10},NULL),
                                         ('b','tb',NULL,'inProgress',${now / 1000 - 15},NULL)`)
  open('state_5.sqlite').exec(`
    CREATE TABLE threads(id TEXT PRIMARY KEY,name TEXT,title TEXT);
    INSERT INTO threads VALUES ('a','저장된 이름','비공개 원문'),('b',NULL,'비공개 원문');
  `)
  const snapshot = reader.poll({ titles: true })
  assert.equal(snapshot.jobs.length, 2)
  assert.deepEqual(snapshot.jobs.map(job => job.title).filter(Boolean), ['저장된 이름'])
  assert.doesNotMatch(JSON.stringify(snapshot), /비공개 원문/)
  assert.equal(fs.existsSync(path.join(dir, 'sqlite', 'codex.db')), false)
})

test('web generation and Codex run coexist while the optional title catalog is unreadable', t => {
  const { dir, db, reader, now } = fixture(t)
  db.exec(`INSERT INTO thread_turns VALUES ('a','ta',NULL,'inProgress',${now / 1000 - 20},NULL)`)
  fs.mkdirSync(path.join(dir, 'sqlite'))
  fs.writeFileSync(path.join(dir, 'sqlite', 'codex.db'), 'unavailable')
  fs.writeFileSync(path.join(dir, 'web-state.json'), JSON.stringify({ state: 'working', at: now, title: '무시' }))
  const snapshot = reader.poll({ titles: true })
  assert.equal(reader.connected, true)
  assert.equal(snapshot.source, 'ChatGPT')
  assert.deepEqual(snapshot.jobs.map(job => job.source).sort(), ['ChatGPT', 'Codex'])
  assert.doesNotMatch(JSON.stringify(snapshot), /무시/)
})
