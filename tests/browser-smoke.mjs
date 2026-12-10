import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createRecorder, ROOT, extensionId } from '../server.mjs';
import { guardPath } from '../lib/store.mjs';
import { connect, pause, waitFor } from '../qa/cdp.mjs';
const qa = guardPath(path.join(ROOT, '.runtime', 'browser-qa-' + Date.now()), ROOT);
for (const name of ['temp', 'profile', 'cache', 'crashes']) fs.mkdirSync(path.join(qa, name), { recursive: true });
const report = { checks: [], errors: [], screenshots: [], productionDataTouched: false };
const { server } = createRecorder({ stateRoot: qa });
await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
const base = 'http://127.0.0.1:' + server.address().port;
const child = spawn('C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe', ['--headless=new', '--remote-debugging-port=0', '--user-data-dir=' + path.join(qa, 'profile'), '--disk-cache-dir=' + path.join(qa, 'cache'), '--crash-dumps-dir=' + path.join(qa, 'crashes'), '--no-first-run', '--no-default-browser-check', '--disable-background-networking', '--disable-sync', '--window-size=1360,1040', 'about:blank'], { cwd: ROOT, windowsHide: true, env: { ...process.env, TEMP: path.join(qa, 'temp'), TMP: path.join(qa, 'temp'), TMPDIR: path.join(qa, 'temp') }, stdio: ['ignore', 'ignore', 'pipe'] });
let stderr = '', browser, page;
child.stderr.on('data', data => stderr = (stderr + data).slice(-3000));
async function screen(name) { const shot = await page.call('Page.captureScreenshot', { format: 'png', captureBeyondViewport: false }); fs.writeFileSync(path.join(qa, name), Buffer.from(shot.data, 'base64')); report.screenshots.push(path.join(qa, name)); }
try {
  let info; for (let i = 0; i < 100; i++) { try { info = fs.readFileSync(path.join(qa, 'profile/DevToolsActivePort'), 'utf8').trim().split(/\r?\n/); if (info[1]) break; } catch { } await pause(100); }
  assert.ok(info?.[1], stderr); browser = await connect('ws://127.0.0.1:' + info[0] + info[1]);
  const tabs = await (await fetch('http://127.0.0.1:' + info[0] + '/json/list')).json(); page = await connect(tabs.find(t => t.type === 'page').webSocketDebuggerUrl);
  const evaluate = page.evaluate;
  page.on('Runtime.exceptionThrown', data => report.errors.push(data.exceptionDetails.text));
  page.on('Runtime.consoleAPICalled', data => { if (data.type === 'error') report.errors.push(data.args.map(a => a.value || a.description).join(' ')); });
  await page.call('Page.enable'); await page.call('Runtime.enable');
  await page.call('Emulation.setDeviceMetricsOverride', { width: 1360, height: 1040, deviceScaleFactor: 1, mobile: false });
  await page.call('Page.navigate', { url: base }); await waitFor(evaluate, 'window.__ledgerReady===true');
  assert.equal(await evaluate('document.getElementById("contact-count").textContent'), '0'); report.checks.push('真实空数据为零，无演示记录进入生产库');
  await screen('01-empty-desktop.png');
  await evaluate(`document.getElementById('add-button').click();document.getElementById('company').value='验证专用·星河科技';document.getElementById('job-title').value='AI 产品经理';document.getElementById('record-action').value='resume';document.getElementById('save-button').click()`);
  await waitFor(evaluate, 'document.getElementById("resume-count").textContent==="1"'); report.checks.push('通过实际表单补记简历，数量与明细同步更新');
  const { token, date } = await (await fetch(base + '/api/bootstrap')).json();
  const candidate = await fetch(base + '/api/records', { method: 'POST', headers: { Origin: 'chrome-extension://' + extensionId, 'Content-Type': 'application/json', 'X-Recorder-Token': token }, body: JSON.stringify({ company: '验证专用·远山科技', title: '产品经理', action: 'contact', jobKey: 'fixture-only', evidence: { code: 0, httpStatus: 200 } }) });
  assert.equal(candidate.status, 200);
  await evaluate('document.getElementById("all-button").click()'); await waitFor(evaluate, 'document.getElementById("pending-count").textContent==="1"');
  assert.equal(await evaluate('document.getElementById("contact-count").textContent'), '0'); report.checks.push('自动候选不会被误计为成功投递');
  await evaluate('document.getElementById("pending-card").click()'); await waitFor(evaluate, 'document.querySelectorAll("#records tr").length===1');
  await evaluate('document.querySelector("button[data-action=confirm]").click();document.getElementById("save-button").click()'); await waitFor(evaluate, 'document.getElementById("contact-count").textContent==="1"&&document.getElementById("pending-count").textContent==="0"'); report.checks.push('核对后才计数，待确认同步减少');
  await evaluate('document.getElementById("all-button").click()'); await waitFor(evaluate, 'document.querySelectorAll("#records tr").length===2');
  await screen('02-records-desktop-fixture.png');
  await page.call('Page.reload'); await waitFor(evaluate, 'window.__ledgerReady===true&&document.getElementById("resume-count").textContent==="1"'); report.checks.push('刷新后记录和统计一致');
  await evaluate('document.getElementById("previous-day").click()'); await waitFor(evaluate, 'document.getElementById("contact-count").textContent==="0"');
  await evaluate('document.getElementById("today-button").click()'); await waitFor(evaluate, 'document.getElementById("contact-count").textContent==="1"'); report.checks.push('按北京时间切换日期，历史与当天分别统计');
  await evaluate(`bootstrap.date='1999-01-01';document.getElementById('date').value='1999-01-01';connection()`);
  assert.equal(await evaluate('document.getElementById("date").value'), date); report.checks.push('日期滚动后跟随新的今天，统计仍从明细计算');
  await evaluate('document.getElementById("setup-button").click()'); assert.equal(await evaluate('document.getElementById("extension-path").textContent'), path.join(ROOT, 'extension')); await evaluate('document.querySelector("#setup-dialog .close-dialog").click()'); report.checks.push('安装引导提供真实 D 盘插件路径');
  await page.call('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 1, mobile: false }); await pause(200);
  assert.ok(await evaluate('document.documentElement.scrollWidth<=innerWidth+1')); await screen('03-mobile-fixture.png'); report.checks.push('390px 宽度页面无整体横向溢出');
  const target = await browser.call('Target.createTarget', { url: base + '/healthz' });
  let list; for (let i = 0; i < 30; i++) { list = await (await fetch('http://127.0.0.1:' + info[0] + '/json/list')).json(); if (list.some(t => t.id === target.targetId)) break; await pause(100); }
  const fixture = await connect(list.find(t => t.id === target.targetId).webSocketDebuggerUrl);
  await waitFor(fixture.evaluate, 'document.readyState==="complete"');
  await fixture.evaluate(`window.events=[];window.addEventListener('message',e=>{if(e.data?.channel==='job-ledger:observation:v1')window.events.push(e.data.record)});window.resultCode=0;window.fetch=function(){const p=Promise.resolve(new Response(JSON.stringify({code:window.resultCode}),{status:200,headers:{'Content-Type':'application/json'}}));window.expected=p;return p;}`);
  await fixture.evaluate(fs.readFileSync(path.join(ROOT, 'extension/observer.js'), 'utf8'));
  assert.equal(await fixture.evaluate(`window.fetch('/wapi/zpgeek/friend/add.json?jobId=test-success&securityId=do-not-record',{method:'POST'})===window.expected`), true);
  await waitFor(fixture.evaluate, 'window.events.length===1');
  assert.equal(await fixture.evaluate('window.events[0].evidence.method'), 'POST');
  assert.equal(await fixture.evaluate('JSON.stringify(window.events).includes("do-not-record")'), false);
  await fixture.evaluate(`window.resultCode=1;window.fetch('/wapi/zpgeek/friend/add.json?jobId=test-failed',{method:'POST'});window.fetch('/unrelated')`); await pause(200);
  assert.equal(await fixture.evaluate('window.events.length'), 1); report.checks.push('采集脚本保留原 fetch 返回对象，失败与无关请求不记录，不保留安全凭证');
  await fixture.evaluate(`window.events=[];window.__jobLedgerObserver=false;window.xhrCode=0;window.XMLHttpRequest=class extends EventTarget {open(){} send(){this.status=200;this.responseType='json';this.response={code:window.xhrCode};this.dispatchEvent(new Event('load'))}}`);
  await fixture.evaluate(fs.readFileSync(path.join(ROOT, 'extension/observer.js'), 'utf8'));
  await fixture.evaluate(`const xhr=new XMLHttpRequest();xhr.open('POST','/wapi/zpgeek/friend/add.json?jobId=xhr-fixture');xhr.send()`);
  await waitFor(fixture.evaluate, 'window.events.length===1');
  await fixture.evaluate(`window.xhrCode=1;const failedXhr=new XMLHttpRequest();failedXhr.open('POST','/wapi/zpgeek/friend/add.json?jobId=xhr-failed');failedXhr.send()`); await pause(100);
  assert.equal(await fixture.evaluate('window.events.length'), 1); report.checks.push('XMLHttpRequest 的成功响应可捕捉，失败不计数');
  await fixture.call('Runtime.addBinding', { name: '__captureRecord' });
  fixture.on('Runtime.bindingCalled', async event => {
    if (event.name !== '__captureRecord') return;
    const message = JSON.parse(event.payload);
    try {
      const response = await fetch(base + '/api/records', { method: 'POST', headers: { Origin: 'chrome-extension://' + extensionId, 'Content-Type': 'application/json', 'X-Recorder-Token': token }, body: JSON.stringify(message.record) });
      const result = await response.json();
      await fixture.evaluate(`window.__captureReplies[${JSON.stringify(message.id)}](${JSON.stringify({ saved: response.ok, status: result.record?.status, duplicate: result.duplicate, upgraded: result.upgraded })})`);
    } catch (e) { await fixture.evaluate(`window.__captureReplies[${JSON.stringify(message.id)}](${JSON.stringify({ saved: false, error: e.message })})`); }
  });
  await fixture.evaluate(`
    window.__captured=[];window.__captureReplies={};window.__requests=[];window.__jobLedgerObserver=false;window.resultCode=0;window.fixtureStatus=200;window.delayResponse=false;
    window.addEventListener('message',e=>{if(e.data?.channel==='job-ledger:request:v1')window.__requests.push(e.data.request)});
    window.chrome.runtime={sendMessage:message=>new Promise(resolve=>{window.__captured.push(message.record);const id=crypto.randomUUID();window.__captureReplies[id]=resolve;window.__captureRecord(JSON.stringify({id,record:message.record}))})};
    window.fetch=function(){const p=new Promise(resolve=>{const done=()=>resolve(new Response(JSON.stringify({code:window.resultCode}),{status:window.fixtureStatus,headers:{'Content-Type':'application/json'}}));if(window.delayResponse)window.resolveResponse=done;else done()});window.expected=p;return p};
    document.body.innerHTML='<div class="job-card-wrapper"><div class="job-primary"><a class="job-name" href="/job_detail/snapshot-job.html">正确岗位</a></div><a href="/gongsi/right-company/">正确公司</a></div>';
  `);
  await fixture.evaluate(fs.readFileSync(path.join(ROOT, 'extension/content.js'), 'utf8'));
  await fixture.evaluate(fs.readFileSync(path.join(ROOT, 'extension/observer.js'), 'utf8'));
  await fixture.evaluate(`window.delayResponse=true;window.fetch('/wapi/zpgeek/friend/add.json?jobId=snapshot-job',{method:'POST'});void 0`);
  await waitFor(fixture.evaluate, 'window.__requests.some(r=>r.jobKey==="snapshot-job")');
  await fixture.evaluate(`document.body.innerHTML='<div class="job-card-wrapper"><a class="job-name" href="/job_detail/another-job.html">其他岗位</a><span class="company-name">其他公司</span></div>';window.resolveResponse()`);
  await waitFor(fixture.evaluate, 'window.__captured.length===1');
  let observedRecords;
  for (let i=0;i<50;i++) { observedRecords = (await (await fetch(base+'/api/records',{headers:{'X-Recorder-Token':token}})).json()).records; if (observedRecords.some(r=>r.jobKey==='snapshot-job')) break; await pause(80); }
  const automaticRecord=observedRecords.find(r=>r.jobKey==='snapshot-job');
  assert.equal(automaticRecord.status,'confirmed');assert.equal(automaticRecord.company,'正确公司');assert.equal(automaticRecord.title,'正确岗位');
  report.checks.push('读取外层公司信息并按请求开始时的岗位快照自动计数，切换岗位不串名');
  await fixture.evaluate(`window.delayResponse=false;window.resultCode=0;window.fetch('/wapi/zpgeek/friend/add.json?jobId=unknown-job',{method:'POST'})`);
  await waitFor(fixture.evaluate,'window.__captured.length===2');
  assert.equal(await fixture.evaluate('window.__captured[1].company'),'');
  for (let i=0;i<50;i++) { observedRecords = (await (await fetch(base+'/api/records',{headers:{'X-Recorder-Token':token}})).json()).records; if (observedRecords.some(r=>r.jobKey==='unknown-job')) break; await pause(80); }
  assert.equal(observedRecords.find(r=>r.jobKey==='unknown-job').status,'pending');report.checks.push('匹配不到岗位时才保留待确认，不借用当前另一家公司的名字');
  await fixture.evaluate(`document.body.innerHTML='<div class="job-card-wrapper"><a class="job-name" href="/job_detail/short-id-extra.html">相似编号岗位</a><span class="company-name">相似编号公司</span></div>';window.fetch('/wapi/zpgeek/friend/add.json?jobId=short-id',{method:'POST'})`);
  await waitFor(fixture.evaluate,'window.__captured.length===3');assert.equal(await fixture.evaluate('window.__captured[2].company'),'');report.checks.push('岗位编号完整匹配，编号前缀相同不会误认');
  await fixture.evaluate(`window.resultCode=1;window.fetch('/wapi/zpgeek/friend/add.json?jobId=failed',{method:'POST'});window.resultCode=0;window.fetch('/wapi/zpgeek/friend/add.json?jobId=only-get');window.fixtureStatus=500;window.fetch('/wapi/zpgeek/friend/add.json?jobId=server-error',{method:'POST'})`);
  await pause(200);assert.equal(await fixture.evaluate('window.__captured.length'),3);report.checks.push('失败响应、只读请求和服务器错误均不自动入账');
  await fixture.evaluate(`window.fixtureStatus=200;window.resultCode=0;document.body.innerHTML='<div class="job-card-wrapper"><div class="job-primary"><a class="job-name" href="/job_detail/body-job.html">请求体岗位</a></div><div class="company-name">请求体公司</div></div>';window.fetch('/wapi/zpgeek/friend/add.json',{method:'POST',body:'jobId=body-job&securityId=do-not-record'})`);
  await waitFor(fixture.evaluate,'window.__captured.length===4');assert.equal(await fixture.evaluate('window.__captured[3].jobKey'),'body-job');assert.equal(await fixture.evaluate('JSON.stringify(window.__captured).includes("do-not-record")'),false);report.checks.push('支持表单请求体中的岗位编号，不保存其他请求参数');
  for (let i=0;i<50;i++) { observedRecords=(await(await fetch(base+'/api/records',{headers:{'X-Recorder-Token':token}})).json()).records;if(observedRecords.some(r=>r.jobKey==='body-job'))break;await pause(80); }
  assert.equal(observedRecords.find(r=>r.jobKey==='body-job').status,'confirmed');
  await evaluate('document.getElementById("all-button").click()');
  await waitFor(evaluate,'document.getElementById("contact-count").textContent==="3"&&document.getElementById("pending-count").textContent==="2"');
  report.checks.push('完整成功记录直接更新页面沟通数量，未点击人工确认');
  fixture.close();
  assert.equal(report.errors.length, 0, JSON.stringify(report.errors)); report.checks.push('记录页无脚本异常或控制台错误');
  report.passed = true; report.fixtureDate = date;
} catch (error) { report.passed = false; report.failure = error.stack; console.error(error.stack); process.exitCode = 1; }
finally {
  fs.writeFileSync(path.join(qa, 'report.json'), JSON.stringify(report, null, 2));
  fs.writeFileSync(path.join(ROOT, 'qa/latest-browser.json'), JSON.stringify({ directory: qa, ...report }, null, 2));
  try { await browser?.call('Browser.close'); } catch { } page?.close(); browser?.close(); if (child.exitCode === null) child.kill();
  await new Promise(resolve => server.close(resolve)); console.log(JSON.stringify(report, null, 2));
}
