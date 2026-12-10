const $ = id => document.getElementById(id);
const labels = { contact: '发起沟通', resume: '发送简历', confirmed: '已确认', pending: '待补充', failed: '失败' };
let token, bootstrap, records = [], version = 0, clientId;
const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
function localTime(iso) {
  const parts = Object.fromEntries(new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Shanghai', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(new Date(iso)).map(p => [p.type, p.value]));
  return `${parts.year}-${parts.month}-${parts.day}T${parts.hour}:${parts.minute}`;
}
function toast(message) { $('toast').textContent = message; $('toast').hidden = false; clearTimeout(toast.timer); toast.timer = setTimeout(() => $('toast').hidden = true, 6000); }
function error(message) { $('error').textContent = message; $('error').hidden = !message; }
async function api(route, data, method = 'POST') {
  const response = await fetch(route, { method: data === undefined ? 'GET' : method, headers: { 'Content-Type': 'application/json', 'X-Recorder-Token': token || '' }, ...(data === undefined ? {} : { body: JSON.stringify(data) }) });
  const result = await response.json(); if (!response.ok) throw Error(result.error || '操作失败'); return result;
}
async function load() {
  const stamp = ++version; error('');
  try {
    const date = $('date').value;
    const query = new URLSearchParams({ date, action: $('action-filter').value, status: $('status-filter').value, search: $('search').value });
    const [summary, result] = await Promise.all([api('/api/summary?date=' + date), api('/api/records?' + query)]);
    if (stamp !== version) return;
    records = result.records;
    $('contact-count').textContent = summary.contact; $('resume-count').textContent = summary.resume; $('pending-count').textContent = summary.pending;
    $('day-heading').textContent = date === bootstrap.date ? '今天的记录' : '当天记录';
    $('date-caption').textContent = new Intl.DateTimeFormat('zh-CN', { weekday: 'long', timeZone: 'Asia/Shanghai' }).format(new Date(date + 'T12:00:00+08:00'));
    renderTrend(summary.trend); renderRecords();
    document.querySelectorAll('[data-filter]').forEach(card => card.classList.toggle('selected', card.dataset.filter === ($('status-filter').value === 'pending' ? 'pending' : $('status-filter').value === 'confirmed' ? $('action-filter').value : '')));
  } catch (e) { error(e.message); }
}
function renderTrend(trend) {
  const max = Math.max(1, ...trend.flatMap(d => [d.contact, d.resume]));
  $('trend').innerHTML = trend.map(d => `<div class="trend-column" title="${d.date}：沟通 ${d.contact}，简历 ${d.resume}"><div class="bar-pair"><i class="bar contact-color" style="height:${Math.max(2, d.contact / max * 68)}px"></i><i class="bar resume-color" style="height:${Math.max(2, d.resume / max * 68)}px"></i></div><span class="trend-label">${d.date.slice(5).replace('-', '/')}</span></div>`).join('');
}
function renderRecords() {
  $('record-total').textContent = records.length;
  $('records').innerHTML = records.map(r => `<tr><td class="job-cell"><strong>${esc(r.company || '公司待补充')}</strong>${r.url ? `<a href="${esc(r.url)}" target="_blank" rel="noopener noreferrer">${esc(r.title || '岗位信息待补充')} ↗</a>` : esc(r.title || '岗位信息待补充')}</td><td>${labels[r.action]}</td><td>${localTime(r.occurredAt).slice(11)}</td><td><span class="pill ${r.status}">${labels[r.status]}</span></td><td><div class="row-actions">${r.status === 'pending' ? `<button class="confirm" data-action="confirm" data-id="${r.id}">核对</button>` : ''}<button data-action="edit" data-id="${r.id}">查看</button><button class="delete" data-action="delete" data-id="${r.id}">删除</button></div></td></tr>`).join('');
  $('empty').hidden = records.length > 0;
  $('empty').querySelector('h3').textContent = $('search').value || $('status-filter').value || $('action-filter').value ? '没有符合条件的记录' : '这一天还没有记录';
}
function openRecord(record, confirm = false) {
  $('record-form').reset(); $('record-id').value = record?.id || ''; clientId = crypto.randomUUID();
  $('form-title').textContent = record ? (confirm ? '核对这条记录' : '查看与修改') : '手动补记';
  $('company').value = record?.company || ''; $('job-title').value = record?.title || '';
  $('record-action').value = record?.action || 'contact'; $('record-status').value = confirm ? 'confirmed' : record?.status || 'confirmed';
  $('occurred-at').value = record ? localTime(record.occurredAt) : $('date').value + localTime(new Date().toISOString()).slice(10);
  $('job-url').value = record?.url || ''; $('note').value = record?.note || '';
  $('record-evidence').hidden = !record;
  $('record-evidence').textContent = record?.source === 'observed'
    ? (record.evidence?.kind === 'server-response-success' ? '记录依据：BOSS 沟通接口返回成功，已按岗位编号匹配公司和岗位，自动计入沟通数量。' : '记录依据：沟通接口返回成功，但缺少完整的岗位匹配信息。补全并核对后可计入数量。')
    : '记录依据：本人手动补记或核对。';
  $('form-error').hidden = true; $('record-dialog').showModal();
}
$('record-form').addEventListener('submit', async event => {
  event.preventDefault(); $('save-button').disabled = true; $('form-error').hidden = true;
  try {
    const data = { company: $('company').value, title: $('job-title').value, action: $('record-action').value, status: $('record-status').value, occurredAt: new Date($('occurred-at').value + ':00+08:00').toISOString(), url: $('job-url').value, note: $('note').value, clientId };
    const id = $('record-id').value;
    await api(id ? '/api/records/' + id : '/api/records', data, id ? 'PATCH' : 'POST');
    $('record-dialog').close(); toast('记录已保存，统计已更新。'); await load();
  } catch (e) { $('form-error').textContent = e.message; $('form-error').hidden = false; }
  finally { $('save-button').disabled = false; }
});
$('records').addEventListener('click', async event => {
  const button = event.target.closest('button[data-action]'); if (!button) return;
  const record = records.find(r => r.id === button.dataset.id); if (!record) return;
  if (button.dataset.action === 'delete') {
    if (!confirm(`删除「${record.company || '待补充公司'} · ${record.title || '待补充岗位'}」这条记录？删除后当天统计会相应更新。`)) return;
    try { await api('/api/records/' + record.id, {}, 'DELETE'); toast('记录已删除。'); await load(); } catch (e) { error(e.message); }
  } else openRecord(record, button.dataset.action === 'confirm');
});
document.querySelectorAll('.close-dialog').forEach(button => button.addEventListener('click', () => button.closest('dialog').close()));
$('add-button').onclick = $('empty-add').onclick = () => openRecord();
$('setup-button').onclick = () => $('setup-dialog').showModal();
$('copy-extensions-url').onclick = async () => { await navigator.clipboard.writeText('chrome://extensions/'); toast('地址已复制，请粘贴到 Chrome 地址栏。'); };
$('copy-extension-path').onclick = async () => { await navigator.clipboard.writeText(bootstrap.extensionPath); toast('插件文件夹路径已复制。'); };
$('date').onchange = load;
$('previous-day').onclick = () => moveDay(-1); $('next-day').onclick = () => moveDay(1);
function moveDay(offset) { const date = new Date($('date').value + 'T12:00:00+08:00'); date.setTime(date.getTime() + offset * 86400000); $('date').value = localTime(date.toISOString()).slice(0, 10); load(); }
$('today-button').onclick = () => { $('date').value = localTime(new Date().toISOString()).slice(0, 10); load(); };
document.querySelectorAll('[data-filter]').forEach(button => button.onclick = () => {
  const pending = button.dataset.filter === 'pending'; $('action-filter').value = pending ? '' : button.dataset.filter; $('status-filter').value = pending ? 'pending' : 'confirmed'; load();
});
$('all-button').onclick = () => { $('search').value = ''; $('action-filter').value = ''; $('status-filter').value = ''; load(); };
$('action-filter').onchange = $('status-filter').onchange = load;
$('search').oninput = () => { clearTimeout(load.timer); load.timer = setTimeout(load, 200); };
$('export-button').onclick = async () => { try { const result = await api('/api/export', { date: $('date').value }); toast(`已导出 ${result.count} 条，文件保存在：${result.path}`); } catch (e) { error(e.message); } };
async function initialize() {
  try { bootstrap = await api('/api/bootstrap'); token = bootstrap.token; $('date').value = bootstrap.date; $('extension-path').textContent = bootstrap.extensionPath; await load(); window.__ledgerReady = true; }
  catch (e) { error('无法连接本地记录器：' + e.message); }
}
async function connection() {
  try {
    const data = await api('/api/bootstrap');
    const previousToday = bootstrap.date;
    bootstrap.date = data.date;
    if ($('date').value === previousToday && previousToday !== data.date) $('date').value = data.date;
    const active = data.collectorAt && Date.now() - Date.parse(data.collectorAt) < 120000;
    $('collector-state').textContent = active ? '采集器已连接' : '采集器尚未连接';
    if (!document.querySelector('dialog[open]')) await load();
  } catch { $('collector-state').textContent = '本地连接中断'; }
}
initialize(); setInterval(connection, 10000);
