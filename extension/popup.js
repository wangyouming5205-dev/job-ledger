async function check() {
  const status = document.getElementById('status'); status.textContent = '正在检查连接…';
  try { const data = await chrome.runtime.sendMessage({ type: 'status' }); status.textContent = data.connected ? '已连接，沟通成功且岗位匹配后会自动记录。' : '本地服务未启动。请双击项目里的「启动记录器.cmd」。' + (data.pending ? ` 暂存 ${data.pending} 条，关闭浏览器前请同步。` : ''); }
  catch { status.textContent = '连接失败，请刷新 BOSS 页面并重新打开插件。'; }
}
document.getElementById('open').onclick = () => chrome.tabs.create({ url: 'http://127.0.0.1:4317/' });
document.getElementById('sync').onclick = check;
check();
