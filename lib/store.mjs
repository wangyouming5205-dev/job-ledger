import { DatabaseSync } from 'node:sqlite';
import { randomUUID } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

export function guardPath(target, root) {
  const absolute = path.resolve(target);
  if (/^c:/i.test(absolute) || (root && absolute !== path.resolve(root) && !absolute.startsWith(path.resolve(root) + path.sep))) throw new Error('输出路径必须位于本项目的非 C 盘目录');
  return absolute;
}
export function dayOf(value = new Date()) {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Shanghai', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(value));
}
export function checkDay(day) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day || '') || Number.isNaN(Date.parse(day + 'T00:00:00+08:00')) || dayOf(day + 'T00:00:00+08:00') !== day) throw new Error('日期格式不正确');
  return day;
}
function clean(value, limit = 200) { return String(value ?? '').trim().slice(0, limit); }
function normalize(input, source = 'manual') {
  if (!['contact', 'resume'].includes(input.action)) throw new Error('请选择沟通或发送简历');
  const occurred = new Date(input.occurredAt || Date.now());
  if (Number.isNaN(occurred.getTime()) || occurred.getTime() > Date.now() + 300000) throw new Error('记录时间不正确');
  const url = clean(input.url, 1000);
  if (url) { const parsed = new URL(url); if (!['http:', 'https:'].includes(parsed.protocol) || parsed.username || parsed.password) throw new Error('岗位链接不正确'); }
  const company = clean(input.company);
  const title = clean(input.title);
  const jobKey = clean(input.jobKey, 150);
  if (source === 'manual' && (!company || !title)) throw new Error('请填写公司和岗位');
  const evidence = source === 'observed' ? {
    kind: 'server-response-candidate', endpoint: '/wapi/zpgeek/friend/add.json',
    httpStatus: Number(input.evidence?.httpStatus) || 0,
    code: typeof input.evidence?.code === 'number' ? input.evidence.code : null,
    method: clean(input.evidence?.method, 10).toUpperCase(),
    metadataJobKey: clean(input.evidence?.metadataJobKey, 150),
    metadataSource: clean(input.evidence?.metadataSource, 30),
    note: '沟通接口返回成功，但岗位匹配信息不足，请补充核对。',
  } : { kind: 'manual', note: '由本人手动补记或核对。' };
  const automatic = source === 'observed' && input.action === 'contact' && company && title && jobKey &&
    input.evidence?.endpoint === evidence.endpoint && evidence.method === 'POST' &&
    evidence.httpStatus >= 200 && evidence.httpStatus < 300 && evidence.code === 0 &&
    evidence.metadataJobKey === jobKey && ['job-card', 'job-detail'].includes(evidence.metadataSource);
  const status = source === 'observed' ? (automatic ? 'confirmed' : 'pending') : (input.status || 'confirmed');
  if (!['pending', 'confirmed', 'failed'].includes(status)) throw new Error('记录状态不正确');
  if (automatic) { evidence.kind = 'server-response-success'; evidence.note = 'BOSS 沟通接口返回成功，已按岗位编号匹配公司与岗位并自动记录。'; }
  return { action: input.action, status, occurredAt: occurred.toISOString(), company, title, url, jobKey, source, evidence, note: clean(input.note, 1000) };
}
export function createStore(directory, root) {
  guardPath(directory, root);
  fs.mkdirSync(directory, { recursive: true });
  const db = new DatabaseSync(guardPath(path.join(directory, 'ledger.sqlite'), root));
  db.exec(`PRAGMA journal_mode=WAL; PRAGMA busy_timeout=3000;
    CREATE TABLE IF NOT EXISTS records (
      id TEXT PRIMARY KEY, dedupe_key TEXT UNIQUE NOT NULL, action TEXT NOT NULL,
      status TEXT NOT NULL, company TEXT NOT NULL, title TEXT NOT NULL, url TEXT NOT NULL,
      job_key TEXT NOT NULL, occurred_at TEXT NOT NULL, source TEXT NOT NULL,
      evidence TEXT NOT NULL, note TEXT NOT NULL, updated_at TEXT NOT NULL, deleted_at TEXT
    );
    CREATE INDEX IF NOT EXISTS records_time ON records(occurred_at);
    CREATE TABLE IF NOT EXISTS audit (id INTEGER PRIMARY KEY, record_id TEXT, action TEXT, at TEXT, previous TEXT);
  `);
  function decode(row) {
    if (!row) return null;
    return { id: row.id, action: row.action, status: row.status, company: row.company, title: row.title, url: row.url, jobKey: row.job_key, occurredAt: row.occurred_at, source: row.source, evidence: JSON.parse(row.evidence), note: row.note, updatedAt: row.updated_at };
  }
  function audit(id, action, old) { db.prepare('INSERT INTO audit(record_id,action,at,previous) VALUES(?,?,?,?)').run(id, action, new Date().toISOString(), JSON.stringify(old || null)); }
  function add(input, source = 'manual') {
    const record = normalize(input, source);
    if (source === 'observed' && (record.action !== 'contact' || !record.jobKey || record.evidence.code !== 0 || record.evidence.httpStatus < 200 || record.evidence.httpStatus >= 300)) throw new Error('自动采集必须有岗位编号和成功响应依据');
    const dedupe = source === 'observed' ? 'boss:contact:' + record.jobKey : 'manual:' + clean(input.clientId || randomUUID(), 100);
    const old = db.prepare('SELECT * FROM records WHERE dedupe_key=?').get(dedupe);
    if (old) {
      const previous = decode(old);
      if (!old.deleted_at && old.source === 'observed' && old.status === 'pending' && previous.evidence.reviewedBy !== 'manual' && record.status === 'confirmed') {
        audit(old.id, 'auto-confirm', previous);
        db.prepare('UPDATE records SET status=?,company=?,title=?,url=?,occurred_at=?,evidence=?,updated_at=? WHERE id=?').run('confirmed', record.company, record.title, record.url, record.occurredAt, JSON.stringify(record.evidence), new Date().toISOString(), old.id);
        return { record: get(old.id), duplicate: true, upgraded: true };
      }
      return { record: previous, duplicate: true, deleted: Boolean(old.deleted_at) };
    }
    const id = randomUUID(), now = new Date().toISOString();
    db.prepare('INSERT INTO records VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,NULL)').run(id, dedupe, record.action, record.status, record.company, record.title, record.url, record.jobKey, record.occurredAt, source, JSON.stringify(record.evidence), record.note, now);
    audit(id, 'create', null);
    return { record: get(id), duplicate: false };
  }
  function get(id) { return decode(db.prepare('SELECT * FROM records WHERE id=? AND deleted_at IS NULL').get(id)); }
  function list({ date, status, action, search = '' } = {}) {
    if (date) checkDay(date);
    return db.prepare('SELECT * FROM records WHERE deleted_at IS NULL ORDER BY occurred_at DESC, rowid DESC').all().map(decode).filter(r => (!date || dayOf(r.occurredAt) === date) && (!status || r.status === status) && (!action || r.action === action) && (!search || [r.company, r.title, r.note].join(' ').toLowerCase().includes(search.toLowerCase())));
  }
  function update(id, input) {
    const old = get(id); if (!old) throw new Error('记录不存在');
    const record = normalize({ ...old, ...input }, 'manual');
    audit(id, 'edit', old);
    const evidence = { ...old.evidence, reviewedBy: 'manual' };
    db.prepare('UPDATE records SET action=?,status=?,company=?,title=?,url=?,occurred_at=?,note=?,evidence=?,updated_at=? WHERE id=?').run(record.action, record.status, record.company, record.title, record.url, record.occurredAt, record.note, JSON.stringify(evidence), new Date().toISOString(), id);
    return get(id);
  }
  function remove(id) {
    const old = get(id); if (!old) throw new Error('记录不存在');
    audit(id, 'delete', old);
    db.prepare('UPDATE records SET deleted_at=? WHERE id=?').run(new Date().toISOString(), id);
  }
  function summary(date = dayOf()) {
    checkDay(date); const rows = list({ date });
    const count = action => rows.filter(r => r.status === 'confirmed' && r.action === action).length;
    const trend = [];
    for (let i = 6; i >= 0; i--) { const d = dayOf(new Date(Date.parse(date + 'T12:00:00+08:00') - i * 86400000)); const records = list({ date: d }); trend.push({ date: d, contact: records.filter(r => r.status === 'confirmed' && r.action === 'contact').length, resume: records.filter(r => r.status === 'confirmed' && r.action === 'resume').length }); }
    return { date, contact: count('contact'), resume: count('resume'), pending: rows.filter(r => r.status === 'pending').length, total: rows.length, trend };
  }
  return { add, get, list, update, remove, summary, close: () => db.close() };
}
