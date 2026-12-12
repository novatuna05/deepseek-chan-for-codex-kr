// Full Electron smoke check on a throwaway profile. Never open the user's DB.
const assert = require('node:assert/strict')
const { DatabaseSync } = require('node:sqlite')
const path = require('node:path')
const fs = require('node:fs')
const { setTimeout: delay } = require('node:timers/promises')
const { text } = require('../../assets/dsc-lines.json')
async function until(check, label, ms = 8000) {
  const end = Date.now() + ms
  while (Date.now() < end) {
    if (await check()) return
    await delay(100)
  }
  throw new Error('Timeout: ' + label)
}

module.exports = async ({ app, win, activity, dataDir, show, hide, poll, status, toggleStatus, send }) => {
  try {
    const db = new DatabaseSync(path.join(dataDir, 'thread_history_1.sqlite'))
    fs.mkdirSync(path.join(dataDir, 'sqlite'))
    const catalog = new DatabaseSync(path.join(dataDir, 'sqlite', 'codex.db'))
    catalog.exec(`
      CREATE TABLE local_thread_catalog(host_id, thread_id, display_title, PRIMARY KEY (host_id, thread_id));
      INSERT INTO local_thread_catalog VALUES ('local','a','작업실 귀엽게 꾸미기'),
        ('local','c','주말 여행 계획'), ('local','d','고래 키링 만들기'),
        ('local','e','긴 제목 테스트 <img src=x> 이 문자열은 텍스트로만 표시하고 말줄임표 처리'),
        ('local','f','다섯 번째 채팅');
    `)
    db.exec(`
      CREATE TABLE thread_turns(thread_id, turn_id, root_turn_id, status, started_at, completed_at);
      CREATE TABLE thread_items(thread_id, turn_id, rollout_ordinal, item_type, created_at_ms, completed_at_ms);
      INSERT INTO thread_turns VALUES ('a','b',NULL,'inProgress',unixepoch()-69,NULL);
    `)
    const bubble = () => win.webContents.executeJavaScript('window.__dsc?.bubble()')
    const footer = () => win.webContents.executeJavaScript(`(() => {
      const el = document.getElementById('dsc-pet-footer'), pill = el.querySelector('.pill')
      const box = pill.getBoundingClientRect(), body = document.querySelector('#dsc-stage').getBoundingClientRect()
      return { text: pill.innerText, visible: !!box.width, passive: getComputedStyle(pill).pointerEvents === 'none',
        dimensions: [innerWidth,innerHeight,box.left,box.top,box.right,box.bottom,body.bottom,pill.scrollWidth,pill.clientWidth],
        rows: pill.querySelectorAll('.row').length, height: el.offsetHeight, images: pill.querySelectorAll('img').length,
        clipped: [...pill.querySelectorAll('.name')].some(name => name.scrollWidth > name.clientWidth),
        fits: box.left >= 0 && box.right <= innerWidth && box.bottom <= innerHeight && box.top >= body.bottom - 1 &&
          pill.scrollWidth <= pill.clientWidth + 1 && Math.abs(box.left + box.right - innerWidth) <= 2 }
    })()`)
    const checkLabel = async label => {
      await until(async () => { const f = await footer(); return f.visible && f.text.includes(label) }, label)
      await delay(220)
      let f = await footer()
      if (!f.fits) {
        console.log('Waiting for native resize', f.dimensions, win.getBounds())
        await delay(500)
        f = await footer()
      }
      assert.ok(f.passive && f.fits, JSON.stringify(f))
    }
    await until(() => status().visible && win.isVisible(), 'visible', 40000)
    await until(async () => await bubble() === text.hello, 'greeting')
    await delay(650)
    const captured = await win.webContents.capturePage()
    const pixels = captured.toBitmap()
    let visible = 0
    for (let i = 3; i < pixels.length; i += 4) if (pixels[i] > 80) visible++
    assert.ok(visible > 4000 && visible < pixels.length / 5, 'visible subject on transparent canvas')
    const scale = await win.webContents.executeJavaScript('window.__dsc.scale()')
    assert.ok(scale.pet && scale.canvasCss > 90)
    console.log('PASS visible, transparent, greeting', visible, 'pixels', JSON.stringify(scale), JSON.stringify(win.getBounds()))
    await until(async () => status().current === 'thinking' && await bubble() === text.start, 'running')
    await checkLabel('생각 중')
    assert.match((await footer()).text, /1분/)
    assert.ok(activity.connected)
    db.exec("INSERT INTO thread_items VALUES ('a','b',1,'fileChange',unixepoch()*1000,NULL)")
    poll()
    await until(() => status().current === 'working', 'tool')
    await checkLabel('파일 수정 중')
    assert.doesNotMatch((await footer()).text, /귀엽게/)
    toggleStatus(true, true)
    await checkLabel('작업실 귀엽게 꾸미기')
    if (process.env.DSC_STATUS_PREVIEW) {
      fs.writeFileSync(process.env.DSC_STATUS_PREVIEW, (await win.webContents.capturePage()).toPNG())
    }
    toggleStatus(false)
    await until(async () => !(await footer()).visible, 'footer off')
    assert.equal(JSON.parse(fs.readFileSync(path.join(dataDir,'settings.json'))).showStatus,false)
    toggleStatus(true)
    await checkLabel('파일 수정 중')
    for (const ratio of [0.1, 1.5, 1]) {
      send({ type:'size', ratio })
      await delay(460)
      const f = await footer()
      assert.ok(f.visible && f.fits, 'footer at ' + ratio + ': ' + JSON.stringify(f))
    }
    console.log('PASS footer, toggle, privacy, time and resizing')
    db.exec(`
      UPDATE thread_items SET created_at_ms=unixepoch()*1000 WHERE thread_id='a';
      INSERT INTO thread_turns VALUES ('c','c1',NULL,'inProgress',unixepoch()-42,NULL),
        ('d','d1','d1','inProgress',unixepoch()-11,NULL),
        ('helper','x','d1','inProgress',unixepoch(),NULL);
      INSERT INTO thread_items VALUES ('c','c1',1,'webSearch',unixepoch()*1000,NULL);
    `)
    poll()
    await checkLabel('3개 진행 중')
    await checkLabel('고래 키링 만들기')
    const many = await footer()
    assert.equal(many.rows, 3)
    assert.equal(many.height, 186)
    assert.match(many.text, /주말 여행 계획/)
    assert.match(many.text, /웹 검색 중/)
    if (process.env.DSC_MULTI_PREVIEW) {
      const { width, height } = win.getContentBounds()
      const rect = { x: Math.floor(width / 2) - 156, y: 164, width: 312, height: height - 164 }
      fs.writeFileSync(process.env.DSC_MULTI_PREVIEW, (await win.webContents.capturePage(rect)).toPNG())
    }
    db.exec(`INSERT INTO thread_turns VALUES ('e','e1',NULL,'inProgress',unixepoch()-7,NULL),
                 ('f','f1',NULL,'inProgress',unixepoch()-2,NULL)`)
    poll()
    await checkLabel('5개 진행 중')
    const overflow = await footer()
    assert.equal(overflow.rows, 4)
    assert.equal(overflow.height, 234)
    assert.equal(overflow.images, 0)
    assert.equal(overflow.clipped, true)
    assert.match(overflow.text, /외 1개/)
    const allRows = () => status().menu.items.find(item => item.label.startsWith('전체 작업 목록')).submenu.items
    assert.equal(allRows().length, 5)
    assert.match(allRows()[4].label, /다섯 번째 채팅/)
    toggleStatus(true, false)
    await checkLabel('Codex 채팅 1')
    assert.ok(allRows().every(item => item.label.startsWith('Codex 채팅 ')))
    assert.doesNotMatch((await footer()).text, /귀엽게|키링|img/)
    assert.doesNotMatch(fs.readFileSync(path.join(dataDir,'settings.json'),'utf8'), /귀엽게|키링|img/)
    toggleStatus(true, true)
    db.exec("UPDATE thread_turns SET status='interrupted' WHERE thread_id NOT IN ('a','c')")
    poll()
    await checkLabel('2개 진행 중')
    assert.equal((await footer()).height, 138)
    db.exec("UPDATE thread_turns SET status='interrupted' WHERE thread_id='c'")
    poll()
    await checkLabel('작업실 귀엽게 꾸미기')
    assert.equal((await footer()).height, 70)
    console.log('PASS 1→3→5→2→1 chats, child exclusion, title privacy, clipping and overflow')
    db.exec("UPDATE thread_turns SET status='completed',completed_at=unixepoch() WHERE thread_id='a'")
    poll()
    await until(async () => await bubble() === text.done, 'done')
    await checkLabel('작업 완료')
    db.exec("UPDATE thread_turns SET status='failed',completed_at=unixepoch() WHERE thread_id='a'")
    poll()
    await until(async () => await bubble() === text.error, 'error')
    await checkLabel('오류 발생')
    db.exec("UPDATE thread_turns SET status='interrupted'")
    const relay = state => {
      fs.writeFileSync(path.join(dataDir, 'web-state.json'), JSON.stringify({ state, at: Date.now() }))
      poll()
    }
    relay('thinking')
    await until(async () => await bubble() === text.start, 'web start')
    await checkLabel('ChatGPT')
    relay('working')
    await checkLabel('답변 작성 중')
    relay('done')
    await until(async () => await bubble() === text.done, 'web result')
    await checkLabel('답변 완료')
    relay('idle')
    await until(async () => !(await footer()).visible, 'idle footer')
    console.log('PASS local web-state file to pet')
    hide()
    await until(() => !win.isVisible(), 'hidden')
    show()
    await until(() => win.isVisible(), 'shown again')
    console.log('PASS thinking, tool, done, error, hide, restore')
    catalog.close()
    db.close()
    activity.close()
    app.quit()
  } catch (err) { console.error(err); app.exit(1) }
}
