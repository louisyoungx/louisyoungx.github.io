# [Louis Young](https://loui.cc/)

使用 Node.js 22、Yarn Classic 和 Python 3。

```sh
yarn install --frozen-lockfile
yarn start
```

本地预览 http://127.0.0.1:4173/ 。修改后重新运行 `yarn build`。推送 master 后，GitHub Actions 会构建并发布 dist 到 Cloudflare Pages。

## 写文章

在 blog/posts 新建 YYYY-MM-DD-slug.md。发布日期和文件名决定永久链接，发布后请保持不变。

```markdown
---
title: 文章标题
date: 2026-12-22
tags: [SVG, Web]
---

首页和 RSS 的摘要。

<!-- more -->

正文从这里开始。
```

同一系列的分篇可设 `hide: true`，只从首页隐藏。正文图片放在 blog/.vuepress/public/img/in-post 下，沿用 /img/in-post/... 的绝对路径。该目录保留旧链接，旧版 VuePress 主题配置不参与构建。site 存放 HTML 引用的脚本、样式和 SVG。构建时会检查图片、重复路径和站内链接。只发布可信 Markdown，正文支持原始 HTML。

[Apache License 2.0](LICENSE)
