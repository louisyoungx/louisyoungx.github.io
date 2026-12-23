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

## 双语内容

默认路径提供英文版，中文使用 `/zh/` 前缀。浏览器首次打开默认路径时，如果首选语言是中文，跳转到相应中文页面。手动选择保存在 `blog-language` 中。清除这个键即可重新使用浏览器语言。

文章源文件仍放在 `blog/posts`，英文源稿在 tags 里标记 `english`。按文件名去掉日期和扩展名后的 slug，在 `blog/i18n/posts.json` 中填写两种语言的标题和摘要。译文保存在 `blog/i18n/en.json` 和 `zh.json`，用原文片段作键。构建时没有匹配译文的片段会保留原文并打印提示。修改正文后请检查提示，并同步更新译文。

About 使用 `blog/about/profile.md` 和 `profile.zh.md`。英文图表放在 `site/art/posts/en/`，与中文图表同名。Mermaid 英文源码保存在 `blog/i18n/diagrams.json`。构建过程无需联网或调用翻译服务。

[Apache License 2.0](LICENSE)

## 首屏与缓存

构建时把共用样式和脚本嵌入 HTML。首页在根路径内包含中英文内容，按浏览器或用户偏好选取对应版本。详情页保留独立语言 URL。文章、首页和标签页均输出 canonical、hreflang 和结构化数据。

`worker.js` 在构建时生成 `/sw.js`。页面内容变化会生成新的缓存版本。只缓存构建器列出的公开页面，录屏、接口、第三方资源和含自定义参数的请求不走这层缓存。刷新会在后台检查更新，调试时可以用 Chrome DevTools 的 Application → Service Workers → Bypass for network。Cloudflare Pages 的浏览器缓存策略由构建脚本生成的 `_headers` 控制。
