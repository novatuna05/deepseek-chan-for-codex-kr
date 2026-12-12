'use strict';

// A live port represents one generating document. No URL, input or tab ID is stored.
const active = new Map();
const running = new Set(['thinking', 'working']);
const terminal = new Set(['idle', 'done', 'error']);
let host = null, tick = null, closeTimer = null;
function badge(ok) {
  chrome.action.setBadgeText({text:ok ? '' : '!'});
  chrome.action.setTitle({title:ok ? '딥시크짱 · 맥 연결됨 · 클릭해서 인사하기' : '웹 연결을 확인해 주세요. Mac에서 웹_연동_등록.command를 실행한 뒤 다시 시도해 주세요.'});
}
function emit(state) {
  clearTimeout(closeTimer);
  if (!host) {
    let opened;
    try { opened = chrome.runtime.connectNative('kr.deepseekchan.codex'); }
    catch { badge(false); return; }
    host = opened;
    opened.onMessage.addListener(reply => { if (host === opened) badge(reply?.ok === true); });
    opened.onDisconnect.addListener(() => {
      const failed = !!chrome.runtime.lastError;
      if (host === opened) {
        host = null;
        if (failed || active.size) badge(false);
      }
    });
  }
  try { host.postMessage({state}); }
  catch { host = null; badge(false); }
  if (!active.size) {
    closeTimer = setTimeout(() => {
      const old = host;
      host = null;
      old?.disconnect();
    }, 2200);
  }
}
// A local connection test never submits a prompt or overwrites an active response.
function greet() {
  if (active.size) pulse();
  else emit('hello');
}
chrome.runtime.onInstalled.addListener(greet);
chrome.action.onClicked.addListener(greet);
function pulse() {
  if (active.size) emit([...active.values()].includes('working') ? 'working' : 'thinking');
}
function finish(port, state) {
  if (!active.delete(port)) return;
  if (active.size) { pulse(); return; }
  clearInterval(tick);
  tick = null;
  emit(state);
}
chrome.runtime.onConnect.addListener(port => {
  const sender = port.sender;
  if (port.name !== 'chatgpt-state-v1' || sender?.id !== chrome.runtime.id ||
      sender?.frameId !== 0 || !sender?.url?.startsWith('https://chatgpt.com/')) {
    port.disconnect();
    return;
  }
  port.onDisconnect.addListener(() => { void chrome.runtime.lastError; finish(port, 'idle'); });
  port.onMessage.addListener(msg => {
    if (!msg || typeof msg !== 'object' || Object.keys(msg).length !== 1) return;
    if (running.has(msg.state)) {
      if (active.get(port) === msg.state) return;
      active.set(port, msg.state);
      pulse();
      if (!tick) tick = setInterval(pulse, 4000);
    } else if (terminal.has(msg.state)) {
      finish(port, msg.state);
      port.disconnect();
    }
  });
});
