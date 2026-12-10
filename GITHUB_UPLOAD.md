# 上传到 GitHub

本文件夹可作为新仓库的根目录。上传文件夹内的源码，而不是把 ZIP 当作仓库的唯一内容。ZIP 也可以作为 GitHub Release 的附件供下载。

## 网页方式

1. 在 GitHub 创建空仓库。
2. 使用“uploading an existing file”或“Add file → Upload files”上传本文件夹中的源码和文档，保留目录结构。
3. 确认 README.md 位于仓库根目录；隐藏文件 .gitignore 和 .npmrc 也应一并上传。
4. 填写提交说明并提交。

## Git 方式

打开本目录下的终端，按顺序执行：

~~~powershell
git init -b main
git add .
git diff --cached --stat
git commit -m "Release job-ledger 0.2.0"
git remote add origin https://github.com/YOUR_NAME/YOUR_REPO.git
git push -u origin main
~~~

将 YOUR_NAME 和 YOUR_REPO 换成自己的 GitHub 用户名和仓库名。首次使用 Git 时，可能需要先完成 Git 用户信息和 GitHub 身份验证。

提交前检查没有 .local/、data/、exports/ 或 .runtime/ 文件。当前包的测试报告和个人数据均不在源码内。维护者需要明确源码授权条款；此包未预设开源许可证。

本包是插件与本地服务的完整源码，不是 Chrome 商店直接安装包。使用者仍需按照 README 启动本地服务并加载 extension/。
