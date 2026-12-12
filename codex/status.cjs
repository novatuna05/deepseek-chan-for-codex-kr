// Never forward a DB row. Titles are added separately after the user enables them.
const labels = new Map([
  ['명령 실행', '명령 실행 중'], ['편집', '파일 수정 중'], ['웹 검색', '웹 검색 중'],
  ['하위 에이전트 만들기', '도우미와 작업 중'], ['워크플로 실행', '도구 사용 중'],
  ['그림 작업', '그림 만드는 중'], ['이미지 읽기', '이미지 확인 중'],
])

function elapsed(ms) {
  const seconds = Math.floor(Math.max(0, ms) / 1000)
  if (seconds < 60) return seconds + '초'
  const minutes = Math.floor(seconds / 60)
  if (minutes < 60) return minutes + '분 ' + String(seconds % 60).padStart(2, '0') + '초'
  return Math.floor(minutes / 60) + '시간 ' + minutes % 60 + '분'
}

function createStatus() {
  // ChatGPT heartbeats carry the observation time, not the start of the request.
  let webStart = 0, webEnded = false
  return function status(current, now = Date.now()) {
    const { state, source, tool, start, at } = current || {}
    const web = source === 'ChatGPT'
    const running = state === 'working' || state === 'thinking'
    const ended = state === 'done' || state === 'error'
    if (!web || (!running && !ended)) webStart = 0
    if ((!running && !ended) || (!web && source !== 'Codex')) return null
    if (web && running && (!webStart || webEnded)) webStart = at || now
    webEnded = web && ended
    const since = web ? webStart : start
    const until = ended ? at : now
    const time = since > 0 && Number.isFinite(until - since) ? elapsed(until - since) : ''
    const action = state === 'done' ? (web ? '답변 완료' : '작업 완료')
      : state === 'error' ? '오류 발생' : state === 'thinking' ? '생각 중'
      : web ? '답변 작성 중' : labels.get(tool) || '작업 중'
    return { state, source, action, time }
  }
}

// Keep the web timer independent when Codex has concurrent tasks.
function createBoard() {
  const local = createStatus(), web = createStatus()
  return function board(jobs = [], now = Date.now()) {
    const tasks = []
    let running = 0, hasWeb = false, localIndex = 0
    for (const job of jobs) {
      const isWeb = job.source === 'ChatGPT'
      const line = isWeb ? web(job, now) : local(job, now)
      if (!line) continue
      if (isWeb) hasWeb = true
      else localIndex++
      if (line.state === 'working' || line.state === 'thinking') running++
      const title = isWeb ? 'ChatGPT 웹' : job.title || (jobs.length > 1 ? 'Codex 채팅 ' + localIndex : 'Codex')
      tasks.push({ ...line, title })
    }
    if (!hasWeb) web(null, now)
    if (!tasks.length) return null
    return { running, total: tasks.length, tasks }
  }
}
module.exports = { createStatus, createBoard }
