// 펫 창 페이지에 window.dscPet 을 넣는다. 페이지가 듣기 전에 온 메시지는 모아 두었다가 넘긴다.
const { contextBridge, ipcRenderer } = require('electron')
let listener = null
const queue = []
// Separate from the renderer's single DSH listener. This channel has no renderer-to-host API.
ipcRenderer.on('codex-status', (_event, status) => {
  const footer = document.getElementById('dsc-pet-footer')
  if (!footer) return
  const list = footer.querySelector('.tasks')
  const tasks = status?.tasks || []
  const set = (parent, selector, value) => {
    const el = parent.querySelector(selector)
    if (el.textContent !== value) el.textContent = value
  }
  if (!tasks.length) {
    delete footer.dataset.rows
    list.replaceChildren()
    return
  }
  if (footer.dataset.rows !== String(tasks.length)) footer.dataset.rows = String(tasks.length)
  const rest = status.total - tasks.length
  set(footer, '.count', status.running ? status.running + '개 진행 중' : '최근 작업')
  set(footer, '.extra', rest ? '외 ' + rest + '개  ·  🐳 전체 목록' : '경과 시간')
  while (list.childElementCount > tasks.length) list.lastElementChild.remove()
  tasks.forEach((task, i) => {
    if (!list.children[i]) list.append(document.getElementById('task-row').content.cloneNode(true))
    const row = list.children[i]
    if (row.dataset.state !== task.state) row.dataset.state = task.state
    set(row, '.name', task.title)
    set(row, '.source', task.source === 'Codex' && task.title !== 'Codex' ? task.source : '')
    set(row, '.action', task.action)
    set(row, '.time', task.time)
  })
})
ipcRenderer.on('dsc', (_event, message) => { if (listener) listener(message); else queue.push(message) })
/** 메인 프로세스로 메시지 보내기 ('dsc' 채널) */
const send = (message) => ipcRenderer.send('dsc', message)
contextBridge.exposeInMainWorld('dscPet', {
  /** 메인 프로세스 메시지 듣기 등록 (그동안 모아 둔 메시지부터 넘김) */
  on(fn) { listener = fn; for (const message of queue.splice(0)) fn(message) },
  send,
  /** 펫 창 왼쪽 위를 화면 좌표 (x, y)로 옮기기. walk = 산책 중 여부 (true면 메인 프로세스가 실제 창 bounds를 회신) */
  move: (x, y, walk) => send({ type: 'move', x, y, walk: !!walk }),
  /** 누르는 중 여부 알리기 (true인 동안은 커서가 몸 밖이어도 클릭 받음) */
  press: (on) => send({ type: 'press', on: !!on }),
  /** 우클릭 메뉴 띄우기 */
  menu: () => send({ type: 'menu' }),
  /** 페이지 시작 설정 (3D 모델 여부·외곽선, 호스트 설정을 메인 프로세스가 전달) */
  config: () => ipcRenderer.invoke('dsc-config'),
})
