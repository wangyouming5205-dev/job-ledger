(() => {
  if (window.__jobLedgerObserver) return;
  window.__jobLedgerObserver = true;
  const ENDPOINT = '/wapi/zpgeek/friend/add.json';
  function target(value, method = 'GET', body) {
    try {
      const url = new URL(typeof value === 'string' || value instanceof URL ? value : value.url, location.href);
      if (url.origin !== location.origin || url.pathname !== ENDPOINT || String(method).toUpperCase() !== 'POST') return null;
      let jobKey = url.searchParams.get('jobId');
      if (!jobKey && body instanceof URLSearchParams) jobKey = body.get('jobId');
      if (!jobKey && body instanceof FormData) jobKey = body.get('jobId');
      if (!jobKey && typeof body === 'string') {
        try { jobKey = JSON.parse(body).jobId; } catch { jobKey = new URLSearchParams(body).get('jobId'); }
      }
      if (typeof jobKey !== 'string' || !jobKey || jobKey.length > 150) return null;
      return { jobKey, eventId: crypto.randomUUID(), occurredAt: new Date().toISOString() };
    } catch { return null; }
  }
  function announce(request) {
    if (request) window.postMessage({ channel: 'job-ledger:request:v1', request }, location.origin);
  }
  function report(request, status, body) {
    if (!request || status < 200 || status >= 300 || body?.code !== 0) return;
    window.postMessage({ channel: 'job-ledger:observation:v1', record: {
      action: 'contact', jobKey: request.jobKey, eventId: request.eventId, occurredAt: request.occurredAt,
      evidence: { endpoint: ENDPOINT, method: 'POST', httpStatus: status, code: 0 },
    } }, location.origin);
  }
  const originalFetch = window.fetch;
  window.fetch = function (...args) {
    const request = target(args[0], args[1]?.method || args[0]?.method || 'GET', args[1]?.body);
    announce(request);
    const promise = Reflect.apply(originalFetch, this, args);
    if (request) promise.then(response => { if (response.ok) response.clone().json().then(body => report(request, response.status, body)).catch(() => {}); }).catch(() => {});
    return promise;
  };
  const originalOpen = XMLHttpRequest.prototype.open;
  const originalSend = XMLHttpRequest.prototype.send;
  const targets = new WeakMap();
  XMLHttpRequest.prototype.open = function (...args) {
    const result = Reflect.apply(originalOpen, this, args);
    targets.set(this, { url: args[1], method: args[0] }); return result;
  };
  XMLHttpRequest.prototype.send = function (...args) {
    const opened = targets.get(this);
    const request = opened ? target(opened.url, opened.method, args[0]) : null;
    announce(request);
    if (request) this.addEventListener('load', () => {
      try { report(request, this.status, this.responseType === 'json' ? this.response : JSON.parse(this.responseText)); } catch { }
    }, { once: true });
    return Reflect.apply(originalSend, this, args);
  };
})();
