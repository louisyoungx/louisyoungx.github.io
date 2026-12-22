import fs from "node:fs";
import path from "node:path";
import MarkdownIt from "markdown-it";
import hljs from "highlight.js";
import yaml from "js-yaml";
import katex from "katex";
import { imageSize } from "image-size";
import { load } from "cheerio";

const origin = "https://loui.cc";
const read = (file) => fs.readFileSync(file, "utf8");
const write = (file, data) => {
  fs.mkdirSync(path.dirname("dist" + file), { recursive: true });
  fs.writeFileSync("dist" + file, data);
};
fs.rmSync("dist", { recursive: true, force: true });
for (const src of ["blog/.vuepress/public", "site"])
  fs.cpSync(src, "dist", { recursive: true });
for (const file of ["fonts", "katex.min.css"])
  fs.cpSync("node_modules/katex/dist/" + file, "dist/math/" + file, {
    recursive: true,
  });

// External SVG images don't inherit the reduced-motion setting in every browser.
const panorama = read("site/art/west-lake.svg");
write(
  "/art/west-lake-still.svg",
  panorama.replace("</style>", "*{animation:none!important}.cross{transform:translateX(585px)}.far{transform:translateX(843px)}</style>"),
);

const md = new MarkdownIt({
  html: true,
  highlight(code, lang) {
    if (hljs.getLanguage(lang))
      return hljs.highlight(code, { language: lang }).value;
    return "";
  },
});
const esc = md.utils.escapeHtml;
function parse(file) {
  const [, header, body] = read(file).match(
    /^---\n([\s\S]*?)\n---\s*\n([\s\S]*)$/,
  );
  return { ...yaml.load(header, { schema: yaml.JSON_SCHEMA }), body };
}
function post(file) {
  const { title, date, tags, body, subtitle, hide } = parse(
    "blog/posts/" + file,
  );
  if (!file.startsWith(date + "-")) throw Error(file);
  const url =
    "/post/" + date.replaceAll("-", "/") + "/" + file.slice(11, -3) + "/";
  const parts = body.split("<!-- more -->");
  const intro =
    parts.length > 1
      ? load(md.render(parts[0])).text().trim().split("\n")[0]
      : "";
  const summary =
    (intro &&
    !/English Version|点击查看|Linux基础知识/.test(intro) &&
    intro.length < 155
      ? intro
      : subtitle) || title;
  let source = parts.join("\n");
  // Older entries often repeat the one-line excerpt verbatim as a heading.
  if (
    parts.length === 2 &&
    parts[1].trimStart().startsWith("# " + parts[0].trim() + "\n")
  )
    source = parts[1];
  if (source.includes("$$\n")) {
    source = source
      .replace(
        /^\$\$\n([\s\S]*?)\n\$\$/gm,
        (_, tex) =>
          "\n<div>" +
          katex.renderToString("\\begin{gathered}" + tex + "\\end{gathered}", {
            displayMode: true,
          }) +
          "</div>\n",
      )
      .replace(/\$([^$\n]+)\$/g, (_, tex) => katex.renderToString(tex));
  }
  const $ = load(md.render(source), null, false);
  if ($("script").length) throw Error(file);
  const toc = [],
    ids = new Set();
  $("h1,h2,h3,h4,h5,h6").each((i, h) => {
    const text = $(h).text();
    let id = text
      .trim()
      .toLowerCase()
      .replace(/[^\p{L}\p{N}_-]+/gu, "-")
      .replace(/^-|-$/g, "");
    if (/^\d/.test(id)) id = "_" + id;
    const base = id || "section";
    id = base;
    for (let n = 1; ids.has(id); n++) id = base + "-" + n;
    ids.add(id);
    $(h).attr("id", id);
    toc.push({ id, text, level: Number(h.name[1]), children: [] });
    if (h.name === "h1") h.name = "h2";
  });
  $("table").wrap('<div class="scroll"></div>');
  $("img").each((i, img) => {
    const src = $(img).attr("src");
    const { width, height } = imageSize(
      fs.readFileSync("dist" + decodeURI(src)),
    );
    $(img)
      .removeAttr("style")
      .attr({ width, height, loading: "lazy", decoding: "async" });
    if (!$(img).closest("a,picture").length)
      $(img).wrap(`<a class="zoom" href="${esc(src)}"></a>`);
  });
  const text = summary + " " + $.root().text().replace(/\s+/g, " ");
  return { url, date, title, tags, hide, summary, toc, html: $.html(), text };
}
const posts = fs
  .readdirSync("blog/posts")
  .filter((f) => f.endsWith(".md"))
  .sort()
  .map(post)
  .sort((a, b) => b.date.localeCompare(a.date));
const pages = new Set();
const links = [];
const lake = `<picture><source media="(prefers-reduced-motion: reduce)" srcset="/art/west-lake-still.svg"><img class="lake" width="1200" height="330" fetchpriority="high" src="/art/west-lake.svg" alt="黑猫坐在西湖边，远处是雷峰塔"></picture>`;
const nav = [
  ["/", "文章"],
  ["/archive/", "归档"],
  ["/tags/", "标签"],
  ["/about/", "关于"],
];
function page(
  url,
  title,
  body,
  description = "Louis Young 的个人博客 · Coding for fun.",
) {
  if (pages.has(url)) throw Error(url);
  pages.add(url);
  const html = `<!doctype html>
<html lang="zh-CN"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(title)} · Louis Young</title>
<meta name="description" content="${esc(description)}"><link rel="canonical" href="${origin + esc(url)}">
<link rel="icon" href="/art/avatar.svg"><link rel="alternate" type="application/rss+xml" href="/rss.xml">
<script>try{const t=localStorage.theme;if(t)document.documentElement.dataset.theme=t}catch{}</script>
<link rel="stylesheet" href="/style.css">${body.includes('class="katex') ? '<link rel="stylesheet" href="/math/katex.min.css">' : ""}
<script defer src="/app.js"></script></head>
<body><header><a class="brand" href="/"><img src="/art/avatar.svg" width="38" height="38" alt="">Louis Young</a>
<nav>${nav.map(([href, name]) => `<a href="${href}" ${href === url ? 'aria-current="page"' : ""}>${name}</a>`).join("")}</nav>
<a href="/archive/#search" aria-label="搜索"><svg viewBox="0 0 24 24"><circle cx="10" cy="10" r="7"/><path d="m16 16 5 5"/></svg></a>
<button id="theme" aria-label="切换主题"><svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="9"/><path fill="currentColor" d="M12 3a9 9 0 0 0 0 18Z"/></svg></button></header>
<main>${body}</main>
<footer>© ${new Date().getFullYear()} Louis Young <a href="https://github.com/louisyoungx">GitHub</a><a href="/rss.xml">RSS ↗</a></footer>
</body></html>`;
  const $ = load(html);
  $('a[href^="/"]').each((_, a) => links.push([url, $(a).attr("href")]));
  write(url.endsWith("/") ? url + "index.html" : url, html);
}
const tagLink = (tag) =>
  `<a class="tag" href="/tags/${encodeURIComponent(tag)}/">${esc(tag)}</a>`;
const row = (p) =>
  `<a class="row" data-tags="${esc(p.tags.join(" "))}" href="${esc(p.url)}"><time>${p.date.slice(5)}</time><strong>${esc(p.title)}</strong><small>${p.tags.includes("english") ? "EN" : "中文"}</small></a>`;
const visible = posts.filter((p) => !p.hide);
page(
  "/",
  "文章",
  `<section class="hero">${lake}<div><h1>Louis Young</h1><p>Coding for fun.</p></div></section>
<div class="heading"><h2>最近更新</h2><a href="/archive/">全部文章 ↗</a></div>
${visible.map((p) => `<a class="entry" href="${esc(p.url)}"><time>${p.date.replaceAll("-", ".")}</time><div><h3>${esc(p.title)}</h3><p>${esc(p.summary)}</p></div><span>↗</span></a>`).join("")}`,
);
page(
  "/archive/",
  "归档",
  `<h1>文章归档</h1><input id="search" type="search" placeholder="搜索标题、标签和正文…" aria-label="搜索文章"><p id="result" role="status"></p>
${[...new Set(posts.map((p) => p.date.slice(0, 4)))]
  .map(
    (y) =>
      `<section><h2>${y}</h2>${posts
        .filter((p) => p.date.startsWith(y))
        .map(row)
        .join("")}</section>`,
  )
  .join("")}`,
);
write("/search.json", JSON.stringify(posts.map((p) => p.text.toLowerCase())));
const tags = [...new Set(posts.flatMap((p) => p.tags))].sort();
page(
  "/tags/",
  "标签",
  `<h1>标签</h1><div class="tags">${tags.map(tagLink).join("")}</div>`,
);
for (const tag of tags) {
  page(
    "/tags/" + tag + "/",
    "# " + tag,
    `<a href="/tags/">← 所有标签</a><h1># ${esc(tag)}</h1>${posts
      .filter((p) => p.tags.includes(tag))
      .map(row)
      .join("")}`,
  );
}
page(
  "/about/",
  "关于",
  `<article><h1>你好，我是 Louis。<img width="54" src="/art/peek.svg" alt=""></h1>
<p>我在杭州，任职于字节跳动。最近在做 coding agent 和评测，想弄清楚 AI 在实际的软件工程任务里能做到哪一步，又会在哪里卡住。</p>${lake}
<p>现在我很少亲手写代码了，更多时候在想怎么把问题说清楚，设计实验，再看看结果到底怎么样。</p>
<p>工作之外，我喜欢摄影、画画、看书，偶尔折腾家里的服务器。最近对机器人和具身智能也挺感兴趣。</p>
<p><a href="https://github.com/louisyoungx">GitHub ↗</a></p></article>`,
);
page(
  "/links/",
  "链接",
  `<h1>旧版链接收藏</h1>${parse("blog/links/README.md")
    .links.map((group) =>
      group.items
        .map(
          (i) =>
            `<p><a href="${esc(i.url)}">${esc(i.sitename)}</a>　${esc(i.desc || "")}</p>`,
        )
        .join(""),
    )
    .join("")}`,
);
page(
  "/404.html",
  "404",
  '<img src="/art/nap.svg" width="132" alt="睡着的黑猫"><h1>没找到这篇文章</h1><a href="/archive/">去归档找找 →</a>',
);
function outline(headings) {
  const root = { level: 0, children: [] };
  const stack = [root];
  for (const heading of headings) {
    while (stack.at(-1).level >= heading.level) stack.pop();
    stack.at(-1).children.push(heading);
    stack.push(heading);
  }
  const sections =
    root.children.length === 1 &&
    root.children[0].level === 1 &&
    headings.length > 1
      ? root.children[0].children
      : root.children;
  function list(items) {
    if (!items.length) return "";
    return (
      "<ol>" +
      items
        .map(
          ({ id, text, children }) =>
            `<li><a href="#${id}" title="${esc(text)}">${esc(text)}</a>${list(children)}</li>`,
        )
        .join("") +
      "</ol>"
    );
  }
  const count = headings.length - (sections === root.children ? 0 : 1);
  return `<aside class="outline"><details open><summary>目录 <small>· ${count} 节</small></summary><div class="tree">${list(sections)}</div></details></aside>`;
}

for (const [i, p] of posts.entries()) {
  const next = posts[i + 1];
  page(
    p.url,
    p.title,
    `<div class="reading">${p.toc.length ? outline(p.toc) : ""}<article><time>${p.date}</time><h1>${esc(p.title)}</h1><div class="tags">${p.tags.map(tagLink).join("")}</div>
  <div class="prose">${p.html}</div>
  <hr>${next ? `<a href="${esc(next.url)}">下一篇 · ${esc(next.title)} →</a>` : ""}
  <div id="comments"><button>加载评论 · GitHub</button></div></article></div>`,
    p.summary,
  );
}
const xml = '<?xml version="1.0" encoding="UTF-8"?>';
write(
  "/rss.xml",
  xml +
    `<rss version="2.0"><channel><title>Louis Young</title><link>${origin}/</link><description>Coding for fun.</description><language>zh-CN</language>
${posts.map((p) => `<item><title>${esc(p.title)}</title><link>${origin + esc(p.url)}</link><guid>${origin + esc(p.url)}</guid><pubDate>${new Date(p.date).toUTCString()}</pubDate><description>${esc(p.summary)}</description></item>`).join("\n")}</channel></rss>`,
);
write(
  "/sitemap.xml",
  xml +
    `<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${[...pages]
      .filter((p) => p.endsWith("/"))
      .map((p) => `<url><loc>${origin + esc(p)}</loc></url>`)
      .join("")}</urlset>`,
);
write(
  "/_redirects",
  "/page/ /archive/ 301\n" +
    Array.from(
      { length: Math.ceil(visible.length / 5) },
      (_, i) => `/page/${i + 1}/ /archive/ 301`,
    ).join("\n"),
);
for (const [from, href] of links) {
  const file = decodeURI(href.split(/[?#]/)[0]);
  if (!fs.existsSync("dist" + file)) throw Error(from + " → " + href);
}
console.log(
  posts.length,
  "articles,",
  pages.size,
  "pages,",
  links.length,
  "local links checked",
);
