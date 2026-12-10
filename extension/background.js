const BASE = 'http://127.0.0.1:4317';
let token;
async function session() {
  const response = await fetch(BASE + '/api/bootstrap', { signal: AbortSignal.timeout(3000) });
  if (!response.ok) throw Error('本地服务未启动');
  const data = await response.json(); token = data.token; return data;
}
async function api(route, body) {
  if (!token) await session();
  let response = await fetch(BASE + route, { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Recorder-Token': token }, body: JSON.stringify(body), signal: AbortSignal.timeout(4000) });
  if (response.status === 401) { await session(); response = await fetch(BASE + route, { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Recorder-Token': token }, body: JSON.stringify(body), signal: AbortSignal.timeout(4000) }); }
  if (!response.ok) throw Error('暂时无法保存记录');
  return response.json();
}
async function queue(record) {
  const { pending = [] } = await chrome.storage.session.get('pending');
  if (!pending.some(r => r.jobKey === record.jobKey)) pending.push(record);
  await chrome.storage.session.set({ pending: pending.slice(-100) });
  await chrome.action.setBadgeText({ text: '!' }); await chrome.action.setBadgeBackgroundColor({ color: '#a7772f' });
}
let syncing = null;
async function flush() {
  if (syncing) return syncing;
  syncing = (async () => {
    const { pending = [] } = await chrome.storage.session.get('pending');
    for (const record of pending) {
      await api('/api/records', record);
      const current = (await chrome.storage.session.get('pending')).pending || [];
      await chrome.storage.session.set({ pending: current.filter(r => r.jobKey !== record.jobKey) });
    }
    await chrome.action.setBadgeText({ text: '' });
  })();
  try { return await syncing; } finally { syncing = null; }
}
let capturing = Promise.resolve();
chrome.runtime.onMessage.addListener((message, sender, respond) => {
  if (message?.type === 'capture') {
    if (!sender.url?.startsWith('https://www.zhipin.com/') || message.record?.action !== 'contact' || typeof message.record.jobKey !== 'string' || message.record.jobKey.length > 150 || message.record.evidence?.code !== 0) { respond({ error: '记录来源不正确' }); return; }
    capturing = capturing.catch(() => {}).then(async () => {
      try { await flush(); const result = await api('/api/records', message.record); respond({ saved: true, duplicate: result.duplicate, upgraded: result.upgraded, deleted: result.deleted, status: result.record?.status }); }
      catch { await queue(message.record); respond({ saved: false, queued: true }); }
    });
    return true;
  }
  if (message?.type === 'status' && sender.id === chrome.runtime.id && sender.url?.startsWith(chrome.runtime.getURL(''))) {
    (async () => {
      try { await session(); await flush(); await api('/api/collector/ping', {}); respond({ connected: true, pending: 0 }); }
      catch { const { pending = [] } = await chrome.storage.session.get('pending'); respond({ connected: false, pending: pending.length }); }
    })();
    return true;
  }
});
