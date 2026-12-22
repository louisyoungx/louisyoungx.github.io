---
title: 个人主页和 GitHub，改一次就够了
date: 2026-12-22
tags: [GitHub, SVG, Web]
---

两边的自我介绍一开始是一样的。后来改了几次，一边还写着学生时代的事，另一边的图片已经挂了。

<!-- more -->

这次改主页，我给自己留了个很简单的测试。假如哪天我想把「最近在做什么」那一段删掉，要改几个文件？

现在只改一个 [README.md](https://github.com/louisyoungx/louisyoungx/blob/master/README.md)。GitHub 负责把它显示在 Profile 上，[个人网站](https://rocke.top/) 跟着同一份代码部署，自己读一遍。

## 先让 GitHub 选图

我画过一只黑猫，一直拿来当头像。这次让它坐在西湖边上。白天和晚上的湖面是两张 SVG，下面这张图默认跟着系统主题走，也可以用博客右上角的按钮切换。

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="/art/lake-night.svg">
  <img src="/art/lake-day.svg" alt="坐在西湖边的黑猫">
</picture>

GitHub 的 README 里可以直接这么写。

```html
<picture>
  <source media="(prefers-color-scheme: dark)" srcset="./art/lake-night.svg">
  <img src="./art/lake-day.svg" width="100%" alt="西湖边的黑猫">
</picture>
```

这里有两个容易漏掉的地方。

- 路径是相对的。网页、README 和 art 目录放在同一级，两个地方都能找到图片。把 README 搬到另一个页面里渲染时，得留意浏览器是相对哪个 URL 去找图的。
- 图片内部有自己的样式。想让船停下来，要把 `prefers-reduced-motion` 写进 SVG。网页上的 CSS 选不到一张外链图片里面的船。

## 同样的字，怎么多了一行

如果两个窗口看着差不多，一切换标签页，最后两个字就跑到了下一行，我会先量正文有多宽。

```js
const article = document.querySelector('article.markdown-body')
const style = getComputedStyle(article)
const width = article.clientWidth
  - parseFloat(style.paddingLeft)
  - parseFloat(style.paddingRight)
console.log(width, style.fontFamily, style.lineHeight)
```

侧栏宽一点、边框多一像素、左右各多一点 padding，留给文字的地方就变了。对齐以后再看字体。中文和英文还可能落到不同的系统字体上，所以我也没给某一句话手动补换行。

## 哪些东西值得同步

自我介绍和插图放在仓库里。贡献记录单独请求，拿不到就把这块收起来。要是把贡献图截下来放进 README，过半年再看，最后一次写代码永远是半年前。

最后还可以做个很小的检查。断掉统计请求，刷新主页，看看那只猫和下面那几段话还在不在。
