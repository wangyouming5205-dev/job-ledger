export async function connect(url) {
  const socket = new WebSocket(url), pending = new Map(), listeners = new Map(); let seq = 0;
  socket.addEventListener('message', event => { const msg = JSON.parse(event.data); if (msg.id) { const item = pending.get(msg.id); if (item) { pending.delete(msg.id); msg.error ? item.reject(Error(JSON.stringify(msg.error))) : item.resolve(msg.result); } } else for (const callback of listeners.get(msg.method) || []) callback(msg.params); });
  await new Promise((resolve, reject) => { socket.addEventListener('open', resolve, { once: true }); socket.addEventListener('error', reject, { once: true }); });
  const call = (method, params = {}) => new Promise((resolve, reject) => { const id = ++seq; const timer = setTimeout(() => { pending.delete(id); reject(Error('CDP timeout: ' + method)); }, 20000); pending.set(id, { resolve: value => { clearTimeout(timer); resolve(value); }, reject: error => { clearTimeout(timer); reject(error); } }); socket.send(JSON.stringify({ id, method, params })); });
  const evaluate = async expression => { const result = await call('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true }); if (result.exceptionDetails) throw Error(JSON.stringify(result.exceptionDetails)); return result.result.value; };
  return { call, evaluate, on: (method, callback) => { if (!listeners.has(method)) listeners.set(method, []); listeners.get(method).push(callback); }, close: () => socket.close() };
}
export const pause = ms => new Promise(resolve => setTimeout(resolve, ms));
export async function waitFor(evaluate, expression, timeout = 10000) { const until = Date.now() + timeout; while (Date.now() < until) { try { if (await evaluate(expression)) return; } catch { } await pause(80); } throw Error('等待失败：' + expression); }
