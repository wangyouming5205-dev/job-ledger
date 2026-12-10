import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { createRecorder, ROOT, extensionId } from '../server.mjs';
import { createStore, dayOf, guardPath } from '../lib/store.mjs';

const isolatedRoot = () => guardPath(path.join(ROOT, '.runtime', 'tests-' + randomUUID()), ROOT);
const manual = (extra = {}) => ({ company: '验证用公司', title: 'AI 产品经理', action: 'contact', occurredAt: '2026-12-01T04:00:00.000Z', ...extra });
const evidenceFor = jobKey => ({ endpoint: '/wapi/zpgeek/friend/add.json', method: 'POST', code: 0, httpStatus: 200, metadataJobKey: jobKey, metadataSource: 'job-card' });

test('明确成功并匹配公司岗位时自动入账，重试不重复计数', () => {
  const root = isolatedRoot(), store = createStore(path.join(root, 'data'), ROOT);
  try {
    const input = manual({ jobKey: 'auto-job', status: 'pending', evidence: evidenceFor('auto-job') });
    const first = store.add(input, 'observed');
    assert.equal(first.record.status, 'confirmed');
    assert.equal(first.record.evidence.kind, 'server-response-success');
    assert.equal(store.summary('2026-12-01').contact, 1);
    assert.equal(store.summary('2026-12-01').pending, 0);
    assert.equal(store.add(input, 'observed').duplicate, true);
    assert.equal(store.summary('2026-12-01').contact, 1);
    store.remove(first.record.id);
    assert.equal(store.add(input, 'observed').deleted, true);
    assert.equal(store.summary('2026-12-01').contact, 0);
  } finally { store.close(); }
});

test('名称和点击本身不构成成功，缺失或串岗证据保留待确认', () => {
  const root = isolatedRoot(), store = createStore(path.join(root, 'data'), ROOT);
  try {
    const cases = [
      { company: '' }, { title: '' },
      { evidence: { ...evidenceFor('mismatch'), metadataJobKey: 'a-different-job' } },
      { evidence: { ...evidenceFor('method'), method: 'GET' } },
      { evidence: { ...evidenceFor('endpoint'), endpoint: '/unrelated' } },
    ];
    for (const [i, change] of cases.entries()) {
      const key = 'incomplete-' + i;
      const result = store.add(manual({ jobKey: key, evidence: evidenceFor(key), ...change }), 'observed');
      assert.equal(result.record.status, 'pending');
    }
    assert.equal(store.summary('2026-12-01').contact, 0);
    assert.equal(store.summary('2026-12-01').pending, cases.length);
  } finally { store.close(); }
});

test('新成功响应可补全未审核候选，尊重本人纠错', () => {
  const root = isolatedRoot(), store = createStore(path.join(root, 'data'), ROOT);
  try {
    const partial = manual({ jobKey: 'upgrade', evidence: { code: 0, httpStatus: 200 } });
    const first = store.add(partial, 'observed');
    const result = store.add({ ...partial, evidence: evidenceFor('upgrade') }, 'observed');
    assert.equal(result.upgraded, true);
    assert.equal(result.record.id, first.record.id);
    assert.equal(store.summary('2026-12-01').contact, 1);
    assert.equal(store.summary('2026-12-01').total, 1);
    const reviewed = store.add(manual({ jobKey: 'reviewed', evidence: { code: 0, httpStatus: 200 } }), 'observed');
    store.update(reviewed.record.id, { status: 'pending', note: '本人决定暂缓确认' });
    const duplicate = store.add(manual({ jobKey: 'reviewed', evidence: evidenceFor('reviewed') }), 'observed');
    assert.equal(duplicate.record.status, 'pending');
    assert.equal(duplicate.record.note, '本人决定暂缓确认');
  } finally { store.close(); }
});

test('计数来自已确认明细，候选去重、人工核对和重启恢复', () => {
  const root = isolatedRoot(); let store = createStore(path.join(root, 'data'), ROOT);
  try {
    const candidate = { ...manual(), jobKey: 'fixture-job', status: 'confirmed', evidence: { code: 0, httpStatus: 200, secret: 'must-not-save' } };
    const first = store.add(candidate, 'observed');
    assert.equal(first.record.status, 'pending');
    assert.equal(JSON.stringify(first.record).includes('must-not-save'), false);
    assert.equal(store.add(candidate, 'observed').duplicate, true);
    assert.equal(store.summary('2026-12-01').contact, 0);
    assert.equal(store.summary('2026-12-01').pending, 1);
    store.update(first.record.id, { status: 'confirmed' });
    assert.equal(store.summary('2026-12-01').contact, 1);
    assert.equal(store.summary('2026-12-01').pending, 0);
    store.add(manual({ action: 'resume', clientId: 'resume-1' }));
    store.add(manual({ action: 'resume', clientId: 'resume-1' }));
    store.add(manual({ status: 'failed' }));
    assert.equal(store.summary('2026-12-01').resume, 1);
    assert.equal(store.summary('2026-12-01').contact, 1);
    store.close(); store = createStore(path.join(root, 'data'), ROOT);
    assert.equal(store.summary('2026-12-01').total, 3);
    assert.equal(store.summary('2026-12-01').contact, 1);
    store.remove(first.record.id);
    assert.equal(store.summary('2026-12-01').contact, 0);
    assert.equal(store.add(candidate, 'observed').deleted, true);
    assert.equal(store.summary('2026-12-01').total, 2);
  } finally { store.close(); }
});
test('北京时间日期边界与输出范围约束', () => {
  assert.equal(dayOf('2026-12-01T15:59:59Z'), '2026-12-01');
  assert.equal(dayOf('2026-12-01T16:00:00Z'), '2026-12-02');
  assert.throws(() => guardPath('C:\\temp\\ledger.sqlite', ROOT));
  assert.throws(() => guardPath(path.join(ROOT, '..', 'outside'), ROOT));
  const root = isolatedRoot(), store = createStore(path.join(root, 'data'), ROOT);
  try {
    assert.throws(() => store.add(manual({ url: 'javascript:alert(1)' })));
    assert.throws(() => store.add({ ...manual(), action: 'resume', jobKey: 'x', evidence: { code: 0, httpStatus: 200 } }, 'observed'));
    assert.throws(() => store.add({ ...manual(), jobKey: 'x', evidence: { code: 1, httpStatus: 200 } }, 'observed'));
    assert.throws(() => store.summary('2026-02-31'));
  } finally { store.close(); }
});
test('本地接口拒绝未知来源和缺失凭证，CSV 仅写入 D 盘测试目录', async () => {
  const stateRoot = isolatedRoot();
  const { server } = createRecorder({ stateRoot });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const base = 'http://127.0.0.1:' + server.address().port;
  try {
    assert.equal((await fetch(base + '/healthz')).status, 200);
    const { token } = await (await fetch(base + '/api/bootstrap')).json();
    assert.equal((await fetch(base + '/api/records')).status, 401);
    const send = (origin, input, credential = token) => fetch(base + '/api/records', { method: 'POST', headers: { Origin: origin, 'Content-Type': 'application/json', 'X-Recorder-Token': credential }, body: JSON.stringify(input) });
    assert.equal((await send('https://untrusted.example', manual())).status, 403);
    assert.equal((await send(base, manual(), 'wrong')).status, 401);
    const captured = await (await send('chrome-extension://' + extensionId, { ...manual(), jobKey: 'server-fixture', evidence: { code: 0, httpStatus: 200 } })).json();
    assert.equal(captured.record.status, 'pending');
    const automatic = await (await send('chrome-extension://' + extensionId, { ...manual(), jobKey: 'server-auto', evidence: evidenceFor('server-auto') })).json();
    assert.equal(automatic.record.status, 'confirmed');
    assert.equal((await fetch(base + '/api/records/' + captured.record.id, { method: 'PATCH', headers: { Origin: 'chrome-extension://' + extensionId, 'Content-Type': 'application/json', 'X-Recorder-Token': token }, body: JSON.stringify({ status: 'confirmed' }) })).status, 403);
    const created = await (await send(base, manual({ company: '=1+2' }))).json();
    assert.equal(created.record.status, 'confirmed');
    const response = await fetch(base + '/api/export', { method: 'POST', headers: { Origin: base, 'Content-Type': 'application/json', 'X-Recorder-Token': token }, body: JSON.stringify({ date: '2026-12-01' }) });
    const result = await response.json();
    assert.equal(result.count, 3); assert.ok(result.path.startsWith(path.join(stateRoot, 'exports')));
    assert.ok(fs.readFileSync(result.path, 'utf8').includes("'=1+2"));
    assert.equal((await fetch(base + '/api/summary?date=bad', { headers: { 'X-Recorder-Token': token } })).status, 400);
  } finally { await new Promise(resolve => server.close(resolve)); }
});
