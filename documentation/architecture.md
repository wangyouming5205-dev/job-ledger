# 系统结构

个人单账号、本机运行。Chrome 插件被动采集候选；Node 服务只监听 127.0.0.1:4317；SQLite 与导出文件在 D 盘。

| 部分 | 入口 | 职责 |
| --- | --- | --- |
| 网页观察 | extension/observer.js | 保留原 fetch 返回对象，旁路观察特定响应；同时覆盖 XHR |
| 页面桥接 | extension/content.js | 校验候选结构，尝试补充岗位信息，提示保存结果 |
| 插件后台 | extension/background.js | 校验来源，只调用本地固定接口；离线候选暂存于会话内存 |
| 本地服务 | server.mjs | Host/Origin/令牌检查，接收候选、人工记录、修改和导出 |
| 数据层 | lib/store.mjs | 输入校验、去重、审计、软删除、北京时间汇总 |
| 记录页 | public/ | 日期、数字、趋势、明细、手动核对与安装引导 |

服务端从组合证据决定 observed 状态：指定接口的 POST 2xx/code=0，加上完整公司、岗位及匹配的岗位编号，自动 confirmed；证据不足保留 pending。采集插件不能通过 PATCH 直接改状态，也不能只传入 confirmed 强制成功。没有读取 Cookie、聊天或简历附件；请求体仅提取岗位编号，不保存其他参数。

当前已知边界：本机单账号；BOSS 接口和页面结构会变化；会话暂存不跨浏览器重启；node:sqlite 在本机版本中为实验性 API；成功识别必须继续通过真实样本验证。

没有邮件、定时任务、公共 SEO 页面或 AI Agent，因此不生成对应的条件文档。

## 相关文档

- [权限与写入流程](flows.md)
- [权限矩阵](permissions.md)
- [配置与凭证](variables.md)
- [验证覆盖](tests.md)
- [被动采集边界](automation.md)
