(() => {
  const requests = new Map();
  function jobId(link) {
    try { const match = new URL(link, location.href).pathname.match(/^\/job_detail\/([^/]+)\.html$/); return match ? decodeURIComponent(match[1]) : ''; } catch { return ''; }
  }
  function details(jobKey) {
    const read = (root, selector) => root?.querySelector(selector)?.textContent?.trim().slice(0, 200) || '';
    for (const link of document.querySelectorAll('a[href*="/job_detail/"]')) {
      if (jobId(link.href) !== jobKey) continue;
      for (let card = link.parentElement; card && card !== document.body; card = card.parentElement) {
        if (!card.matches('.job-card-wrapper,.job-card-box,.job-card-body,.job-primary,.job-card')) continue;
        if ([...card.querySelectorAll('a[href*="/job_detail/"]')].some(a => jobId(a.href) && jobId(a.href) !== jobKey)) break;
        const company = read(card, '.company-name,.brand-name,.company-info .name,.company-text .name,a[href*="/gongsi/"]');
        const title = read(card, '.job-name,.job-title,.job-info .name,h1');
        if (company && title) return { company, title, metadataJobKey: jobKey, metadataSource: 'job-card' };
      }
    }
    if (jobId(location.href) === jobKey) {
      const root = document.querySelector('.job-detail-container,.job-detail-wrapper,.job-banner') || document;
      const company = read(root, '.company-name,.brand-name,.company-info .name,a[href*="/gongsi/"]') || read(document, '.sider-company .company-name,.sider-company .company-info .name,.sider-company a[href*="/gongsi/"],.job-company .name,.job-company a[href*="/gongsi/"]');
      const title = read(root, '.job-name,.job-title,h1') || read(document, '.job-banner h1,.job-detail-header h1');
      if (company && title) return { company, title, metadataJobKey: jobKey, metadataSource: 'job-detail' };
    }
    return { company: '', title: '', metadataJobKey: '', metadataSource: '' };
  }
  function toast(message) {
    const host = document.createElement('div');
    host.style.cssText = 'position:fixed;right:20px;bottom:24px;z-index:2147483647;max-width:340px';
    const shadow = host.attachShadow({ mode: 'closed' });
    const box = document.createElement('div');
    box.style.cssText = 'padding:13px 18px;border:1px solid #b8d1c4;border-radius:12px;background:#f5faf7;color:#254939;box-shadow:0 8px 30px #0002;font:14px/1.6 Microsoft YaHei,sans-serif';
    box.textContent = message; shadow.append(box); (document.body || document.documentElement).append(host); setTimeout(() => host.remove(), 5000);
  }
  window.addEventListener('message', async event => {
    if (event.source !== window || event.origin !== location.origin) return;
    if (event.data?.channel === 'job-ledger:request:v1') {
      const request = event.data.request;
      if (typeof request?.eventId !== 'string' || request.eventId.length > 100 || typeof request.jobKey !== 'string' || !request.jobKey || request.jobKey.length > 150) return;
      for (const [id, value] of requests) if (Date.now() - value.at > 120000) requests.delete(id);
      if (requests.size >= 100) requests.delete(requests.keys().next().value);
      requests.set(request.eventId, { jobKey: request.jobKey, details: details(request.jobKey), at: Date.now() }); return;
    }
    if (event.data?.channel !== 'job-ledger:observation:v1') return;
    const record = event.data.record;
    if (record?.action !== 'contact' || typeof record.jobKey !== 'string' || !record.jobKey || record.jobKey.length > 150 || record.evidence?.code !== 0 || record.evidence?.method !== 'POST' || record.evidence?.endpoint !== '/wapi/zpgeek/friend/add.json') return;
    const snapshot = requests.get(record.eventId);
    requests.delete(record.eventId);
    const metadata = snapshot?.jobKey === record.jobKey && snapshot.details.metadataJobKey === record.jobKey ? snapshot.details : details(record.jobKey);
    try {
      const result = await chrome.runtime.sendMessage({ type: 'capture', record: {
        action: 'contact', jobKey: record.jobKey, occurredAt: record.occurredAt,
        company: metadata.company, title: metadata.title,
        url: 'https://www.zhipin.com/job_detail/' + encodeURIComponent(record.jobKey) + '.html',
        evidence: { endpoint: record.evidence.endpoint, method: 'POST', code: 0, httpStatus: Number(record.evidence.httpStatus) || 0, metadataJobKey: metadata.metadataJobKey, metadataSource: metadata.metadataSource },
      } });
      const message = result.deleted ? '这个岗位的记录已删除，本次未恢复。' : result.status === 'confirmed' ? '沟通成功，已自动记录。' : '已保存沟通结果，岗位信息不足，请到记录页补充。';
      toast(result.saved ? (result.deleted ? message : result.duplicate && !result.upgraded ? '这个岗位已记录，本次没有重复计数。' : message) : '记录已暂存，启动本地记录器后点击插件同步。');
    } catch { toast('记录器连接已失效，请刷新本页后重试。'); }
  });
})();
