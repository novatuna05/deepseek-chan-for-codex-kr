// In-process transport for pet/main.cjs. Nothing listens on a TCP port, and
// the isolated renderer has no access to the Codex profile or Node APIs.
const electron = require('electron')
const { app, Menu, screen, dialog } = electron
const { createTray } = require('./tray.cjs')
const path = require('node:path')
const fs = require('node:fs')
const { Activity, active } = require('./activity.cjs')
const { commands, cleanOutfit } = require('./reactions.cjs')
const { createBoard } = require('./status.cjs')

const testing = process.argv.includes('--codex-smoke')
const dataDir = testing ? fs.mkdtempSync(path.join(process.env.DSC_SMOKE_TEMP || app.getPath('temp'), 'dsc-check-'))
  : path.join(app.getPath('appData'), 'DeepSeekChan Codex')
const profile = path.join(dataDir, 'profile')
fs.mkdirSync(profile, { recursive: true, mode: 0o700 })
app.setPath('userData', profile)
app.commandLine.appendSwitch('user-data-dir', profile)
if (!app.requestSingleInstanceLock()) app.exit(0)
const configPath = path.join(dataDir, 'settings.json')
const activity = new Activity({ dataDir, home: testing ? dataDir : undefined })
let prefs = {}
try { prefs = JSON.parse(fs.readFileSync(configPath, 'utf8')) || {} } catch {}
let outfit = cleanOutfit(prefs.outfit), showText = prefs.showText !== false
let showStatus = prefs.showStatus !== false, page, latestStatus = null, lastStatus, startupAnchor
let showTitles = prefs.showTitles === true
const describe = createBoard()
let send, tray, trayMenu, ready = false, visible = false, seq = 0, previous, greetingUntil = 0
let timer, watchdog, lastTool = 0, first = true, lastMenu = '', idleSince = 0
const names = { hello: '연결 확인', idle: '대기 중', thinking: '생각 중', working: '작업 중', done: '완료', error: '오류' }
const command = list => { if (list.length) send({ type: 'cmd', list }) }

function save() {
  try {
    fs.writeFileSync(configPath + '.new', JSON.stringify({ outfit, showText, showStatus, showTitles }), { mode: 0o600 })
    fs.renameSync(configPath + '.new', configPath)
  } catch { console.warn('설정을 저장하지 못했습니다.') }
}

function show() {
  if (!ready) return
  const area = screen.getPrimaryDisplay().workArea
  const k = Math.min(0.66, area.height / 1400)
  const right = area.x + area.width - Math.min(192, area.width * 0.22)
  const [x, y] = (first && startupAnchor) || [right, area.y + area.height - 80]
  const from = { k, x: Math.round(x - 150 * k), y: Math.round(y - 300 * k) }
  previous = null
  const workArea = screen.getDisplayNearestPoint({ x: Math.round(x), y: Math.round(y) }).workArea
  send({ type: 'open', seq: ++seq, from, to: from, workArea, follow: false })
}
function hide() {
  visible = false
  updateStatus(null)
  activity.close()
  send({ type: 'hide' })
  refresh()
}

function updateStatus(current) {
  latestStatus = describe(current?.jobs)
  displayStatus()
}
function displayStatus() {
  const payload = visible && showStatus && latestStatus
    ? { ...latestStatus, tasks: latestStatus.tasks.slice(0, 4) } : null
  const signature = JSON.stringify(payload)
  if (signature === lastStatus || page.isDestroyed()) return
  lastStatus = signature
  page.send('codex-status', payload)
}
function toggleStatus(checked, titles = showTitles) {
  showStatus = checked
  showTitles = titles
  // Immediately clear old titles even during the idle grace period.
  lastStatus = undefined
  if (visible) updateStatus(activity.poll({ titles: showStatus && showTitles }))
  else updateStatus(null)
  save()
  refresh()
}

function refresh(current = previous) {
  if (!tray) return
  const headline = !ready ? '캐릭터 불러오는 중…' : !visible ? '잠시 숨겼어요'
    : (current?.source ? current.source + ' · ' : '') + (names[current?.state] || '대기 중')
  const note = !visible ? '상태 확인 일시 정지' : activity.connected ? 'Codex 연결됨' : 'Codex 기록 대기 중'
  const tasks = visible && showStatus && latestStatus ? latestStatus.tasks : []
  const menuRows = tasks.map(task => task.title + '  ·  ' + task.action)
  const signature = JSON.stringify([headline, note, showText, showStatus, showTitles, visible, ready, menuRows])
  if (signature === lastMenu) return
  lastMenu = signature
  tray.setToolTip('딥시크짱 · ' + headline)
  trayMenu = Menu.buildFromTemplate([
    { label: '딥시크짱  ·  ' + headline, enabled: false },
    { label: note, enabled: false },
    ...(menuRows.length ? [{
      label: '전체 작업 목록  ·  ' + latestStatus.running + '개 진행 중',
      submenu: menuRows.map(label => ({ label: process.platform === 'win32' ? label.replaceAll('&', '&&') : label, enabled: false })),
    }] : []),
    { type: 'separator' },
    { label: visible ? '잠시 숨기기' : '다시 부르기', enabled: ready, click: () => visible ? hide() : show() },
    { label: '화면 오른쪽 아래로 옮기기', enabled: ready, click: show },
    { label: '크기와 옷 설정…', enabled: visible, click: () => send({ type: 'panel', open: true }) },
    { label: '발밑 작업 표시줄', type: 'checkbox', checked: showStatus, click: item => toggleStatus(item.checked) },
    { label: '채팅 제목 표시', type: 'checkbox', checked: showTitles, enabled: showStatus,
      click: item => toggleStatus(showStatus, item.checked) },
    { label: '작업 말풍선', type: 'checkbox', checked: showText, click: item => {
      showText = item.checked
      if (!showText) command([['hush', []]])
      save()
      refresh()
    } },
    { type: 'separator' },
    { label: '딥시크짱 종료', click: () => app.quit() },
  ])
  tray.setContextMenu(trayMenu)
}

function poll() {
  if (quitting || !visible || !ready) return
  const current = activity.poll({ titles: showStatus && showTitles })
  const now = Date.now()
  if (current.state === 'idle' && active(previous?.state)) {
    if (!idleSince) idleSince = now
    if (now - idleSince < 1500) return
  } else idleSince = 0
  updateStatus(current)
  refresh(current)
  if (now < greetingUntil && !['done', 'error'].includes(current.state)) return
  const repeated = previous?.state === current.state && previous.source === current.source && previous.tool === current.tool
  if (repeated && (active(current.state) || previous.at === current.at)) return
  const talk = !active(current.state) || !active(previous?.state) || now - lastTool >= 5000
  command(commands(current, previous, showText && talk))
  if (active(current.state) && talk && (current.state === 'working' || !active(previous?.state))) lastTool = now
  // Reactions never need the list or its titles.
  previous = { ...current, jobs: undefined }
}

function receive(message) {
  switch (message.type) {
    case 'ready':
      clearTimeout(watchdog)
      lastStatus = undefined
      ready = true
      command([['outfit', [outfit]], ['drag', ['', true]]])
      show()
      break
    case 'shown':
      visible = true
      if (first) {
        first = false
        greetingUntil = Date.now() + 3200
        command(commands({ state: 'hello' }, null, showText))
      }
      poll()
      break
    case 'config':
      if (!Array.isArray(message.list)) break
      for (const pair of message.list) {
        if (!Array.isArray(pair)) continue
        const [key, value] = pair
        if (key === 'character' && value === false) return hide()
        if (typeof key === 'string' && Object.hasOwn(outfit, key)) outfit[key] = value
      }
      outfit = cleanOutfit(outfit)
      command([['outfit', [outfit]]])
      save()
      break
    case 'attach': return hide()
    case 'hidden':
      visible = false
      refresh()
      break
    case 'log':
      if (message.level === 'error' || testing) console.warn(String(message.text).slice(0, 500))
      break
  }
}

let quitting = false
function stop() {
  quitting = true
  clearInterval(timer)
  clearTimeout(watchdog)
  activity.close()
  tray?.destroy()
  tray = null
}

function fail(message) {
  stop()
  if (testing) console.error(message)
  else dialog.showErrorBox('딥시크짱', message)
  app.exit(1)
}

function start(dispatch, win) {
  send = dispatch
  page = win.webContents
  // Start on the previous monitor so the renderer clamps the feet to the right work area.
  const anchor = process.argv.find(arg => /^--codex-anchor=-?\d+,-?\d+$/.test(arg))
  if (anchor) {
    const [x, y] = anchor.split('=')[1].split(',').map(Number)
    const area = screen.getAllDisplays().map(d => d.workArea).find(a =>
      x >= a.x && x < a.x + a.width && y >= a.y && y <= a.y + a.height)
    if (area) {
      startupAnchor = [x, y]
      win.setPosition(area.x, area.y)
    }
  }
  // The companion uses local files only. Block web requests and device prompts.
  const session = win.webContents.session
  session.setPermissionCheckHandler(() => false)
  session.setPermissionRequestHandler((_contents, _permission, callback) => callback(false))
  session.webRequest.onBeforeRequest({ urls: ['http://*/*', 'https://*/*', 'ws://*/*', 'wss://*/*'] },
    (_request, callback) => callback({ cancel: true }))
  send({ type: 'perf', textureQuality: 'balanced', renderScale: 'balanced', fpsMode: 'adaptive' })
  send({ type: 'avatar' })
  tray = createTray(electron, () => { if (ready) { if (visible) hide(); else show() } })
  refresh()
  app.on('second-instance', show)
  // A crashed transparent window cannot be reached from the taskbar.
  win.webContents.once('render-process-gone', (_event, details) => {
    if (quitting || details.reason === 'clean-exit') return
    fail('펫 창이 예기치 않게 닫혔어요. 딥시크짱을 다시 실행해 주세요.')
  })
  timer = setInterval(poll, 1000)
  watchdog = setTimeout(() => {
    if (ready) return
    fail('캐릭터를 불러오지 못했어요. 저장소 전체를 내려받았는지 확인해 주세요.')
  }, 45000)
  app.once('before-quit', stop)
  if (testing) require('./test/smoke.cjs')({ app, win, activity, dataDir, show, hide, poll, toggleStatus, send,
    status: () => ({ ready, visible, current: previous?.state, menu: trayMenu }) })
}

module.exports = { receive, start }
