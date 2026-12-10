# 配置与凭证

| 名称 | 使用方 | 来源与保存位置 | 说明 |
| --- | --- | --- | --- |
| 4317 | 服务、插件 | 源码固定 | 修改时必须同步扩展 host permission 与后台 BASE |
| extension key / ID | Chrome、服务 | extension/manifest.json 公钥 | 公钥不是秘密；服务从公钥推导允许的扩展来源 |
| 本地令牌 | 服务与已授权页面/插件 | .local/token | 随机 32 字节；启动时加载，运行时读取到内存，不嵌入源码 |
| TEMP/TMP/TMPDIR | 启动、浏览器测试 | .runtime/temp | 禁止默认 C 盘临时输出 |
| NODE_COMPILE_CACHE | Node | .runtime/temp/node-compile-cache | 启动脚本显式设置 |
| npm cache | npm | .npmrc 与 .runtime/npm-cache | 无第三方依赖；禁止默认 C 盘缓存 |
| SQLite | 服务 | data/ledger.sqlite | 不上传，备份前停止服务并复制 data 整个目录 |

源码中没有打包本地令牌或第三方 API Key。令牌会在运行时进入授权客户端内存；如需轮换，停止服务后重命名 .local/token，再启动并刷新页面/插件。

可用性门槛：本机 Node 支持 node:sqlite；端口空闲；数据路径为 D 盘；服务端必须核验组合证据，证据不足继续 pending。真实平台验证状态独立记录，不能冒充已完成。
