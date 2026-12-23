import { translateArticle } from "./translate.mjs";
import { createHash } from "node:crypto";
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

const css = read("site/style.css").replace(/\/\*[\s\S]*?\*\//g, "").replace(/\s+/g, " ");
const client = read("site/app.js");
const svgURL = svg => "data:image/svg+xml," + encodeURIComponent(svg);
const avatar = svgURL(read("site/art/avatar.svg"));
const lakeURL = svgURL(panorama);
const revision = createHash("sha256");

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
const diagrams = JSON.parse(read("blog/i18n/diagrams.json"));
const metadata = JSON.parse(read("blog/i18n/posts.json"));
const files = fs
  .readdirSync("blog/posts")
  .filter((f) => f.endsWith(".md"))
  .sort();
const pages = new Set(),
  links = [];
const slug = (f) => f.slice(11, -3);
const urlFor = (f) =>
  "/post/" + f.slice(0, 10).replaceAll("-", "/") + "/" + slug(f) + "/";
const missing = new Set();
for (const lang of ["en", "zh"]) {
  const zh = lang === "zh";
  const pick = (en, cn) => (zh ? cn : en);
  const prefix = zh ? "/zh" : "";
  const words = JSON.parse(read("blog/i18n/" + lang + ".json"));
  function lookup(_, s) {
    const value = words[s.trim()];
    if (typeof value === "string" && value.length) return value;
    missing.add(lang + " " + s);
    return s;
  }
  function post(file) {
    const variants = [
      "stora-reactive-storage-lib",
      "dypend-dynamic-depends",
      "renderer-module-of-vue",
    ].includes(slug(file))
      ? files.filter((f) => slug(f) === slug(file))
      : [file];
    const original = variants.length === 1 ? file : variants[Number(zh)];
    const {
      tags,
      body,
      title: originalTitle,
      subtitle,
    } = parse("blog/posts/" + original);
    const { date, hide } = parse("blog/posts/" + file);
    if (!file.startsWith(date + "-")) throw Error(file);
    const [title, summary] = metadata[slug(file)]?.[lang] ?? [
      originalTitle,
      subtitle || originalTitle,
    ];
    const url = urlFor(file);
    const parts = (
      variants.length === 2 ? body.replace(/^.*English Version.*$/m, "") : body
    ).split("<!-- more -->");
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
            katex.renderToString(
              "\\begin{gathered}" + tex + "\\end{gathered}",
              {
                displayMode: true,
              },
            ) +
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
    if (variants.length === 1 && (tags.includes("english") ? zh : !zh)) {
      translateArticle($, lang, lookup);
      $("h1,h2,h3,h4,h5,h6").each((i, h) => {
        toc[i].text = $(h).text();
      });
    }
    if (!zh) {
      const charts = $("img")
        .toArray()
        .map((n) => $(n).attr("src").split("/").pop())
        .filter((f) => diagrams[f]);
      $("code.language-mermaid").each((i, n) => $(n).text(diagrams[charts[i]]));
      $("[aria-label]").each((_, n) => {
        const label = $(n)
          .attr("aria-label")
          .replace(
            /浏览器完成 (\d+) 题，编程完成 (\d+) 题/,
            "Browser: $1, coding: $2",
          )
          .replace(/.*[一-鿿].*/, "Evaluation scenarios");
        $(n).attr("aria-label", label);
      });
      $('img[src^="/art/posts/"]').each((_, n) => {
        const file = $(n).attr("src").split("/").pop();
        if (fs.existsSync("dist/art/posts/en/" + file)) {
          const src = "/art/posts/en/" + file;
          $(n).attr("src", src).closest("a.zoom").attr("href", src);
        }
      });
    }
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
    const text =
      title + " " + summary + " " + $.root().text().replace(/\s+/g, " ");
    return {
      url,
      date,
      title,
      tags: tags.filter((t) => !["english", "chinese"].includes(t)),
      hide,
      summary,
      toc,
      html: $.html().replace(/<!-- recording-(\d+) -->/g, (_, id) => {
        const label = {
          2: pick("Stock analysis workflow", "股票分析工作流"),
          3: pick("Weather and outfit recommendations", "天气与穿衣建议"),
          4: pick("Industry report generation", "行业报告生成"),
          5: pick("News podcast generation", "新闻播客生成"),
          35: pick("Nodes covering edges", "节点与连线遮挡演示"),
          36: pick("Overlapping layers", "层级交错演示"),
        }[id];
        if (!label) throw Error("Unknown recording " + id);
        const src = "/art/demos/" + id;
        links.push([url, src + ".mp4"], [url, src + ".jpg"]);
        return `<figure class="recording" id="recording-${id}"><video controls playsinline preload="none" aria-label="${label}" poster="${src}.jpg" src="${src}.mp4"></video><figcaption>${label}</figcaption></figure>`;
      }),
      text,
      alias: variants[0] !== file,
    };
  }
  const allPosts = files.map(post).sort((a, b) => b.date.localeCompare(a.date));
  const posts = allPosts.filter((p) => !p.alias);
  const lake = `<picture><source media="(prefers-reduced-motion: reduce)" srcset="/art/west-lake-still.svg"><img class="lake" width="1200" height="330" fetchpriority="high" src="${lakeURL}" alt="${pick("A black cat by West Lake, with Leifeng Pagoda in the distance", "一只黑猫坐在西湖边，远处是雷峰塔")}"></picture>`;
  const nav = [
    ["/", pick("Posts", "文章")],
    ["/archive/", pick("Archive", "归档")],
    ["/tags/", pick("Tags", "标签")],
    ["/about/", pick("About", "关于")],
  ];
  function page(
    url,
    title,
    body,
    description = pick(
      "Louis Young’s blog · Coding for fun.",
      "Louis Young 的个人博客 · Coding for fun.",
    ),
  ) {
    const route = url;
    url = prefix + url;
    if (pages.has(url)) throw Error(url);
    pages.add(url);
    const article = route.startsWith("/post/");
    if (route === "/") description = pick(
      "Louis Young writes about coding agents, evaluation, workflow engines and software design in Hangzhou.",
      "刘洋兴的技术博客，记录编程智能体、模型评测、工作流引擎和跨端应用开发实践。",
    );
    if (route === "/archive/") description = pick("Search Louis Young’s articles by title, topic or text.", "按标题、标签或正文搜索刘洋兴的技术文章。");
    if (route.startsWith("/tags/")) description = pick("Browse Louis Young’s articles by topic", "按主题浏览刘洋兴的技术文章") + " · " + title;
    const canonical = origin + esc(url);
    const pageTitle = title + " · Louis Young";
    const schema = JSON.stringify({
      "@context": "https://schema.org",
      "@type": article ? "BlogPosting" : route === "/" ? "Blog" : "WebPage",
      url: origin + url, name: title, description, inLanguage: lang,
      author: { "@type": "Person", name: "Louis Young", url: origin + "/about/" },
      ...(article ? { headline: title, datePublished: route.slice(6,16).replaceAll("/", "-") } : {}),
    }).replaceAll("<", "\\u003c");
    const html = `<!doctype html>
<html lang="${pick("en", "zh-CN")}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(title)} · Louis Young</title>
<meta name="description" content="${esc(description)}"><link rel="canonical" href="${origin + esc(url)}">
<link rel="alternate" hreflang="en" href="${origin + esc(route)}"><link rel="alternate" hreflang="zh" href="${origin}/zh${esc(route)}">
<link rel="alternate" hreflang="x-default" href="${origin + esc(route)}">
${route === "/404.html" ? '<meta name="robots" content="noindex">' : `<meta property="og:title" content="${esc(pageTitle)}">
<meta property="og:description" content="${esc(description)}">
<meta property="og:url" content="${canonical}"><meta property="og:type" content="${article ? "article" : "website"}">
<meta property="og:locale" content="${pick("en_US", "zh_CN")}">
<script type="application/ld+json">${schema}</script>`}
<link rel="icon" href="/art/avatar.svg"><link rel="alternate" type="application/rss+xml" href="/rss.xml">
<script>
(() => {
  const current = new URL(location.href);
  const lang = document.documentElement.lang === "en" ? "en" : "zh";
  // Record the explicit choice before automatic browser-language detection.
  if (current.searchParams.get("lang") === lang) {
    try {
      localStorage.setItem("blog-language", lang);
      if (localStorage.getItem("blog-language") === lang) {
        current.searchParams.delete("lang");
        history.replaceState(history.state, "", current);
      }
    } catch {}
    return;
  }
  if (lang === "zh") return;
  let manual, browser;
  try { manual=localStorage.getItem("blog-language") } catch {}
  try { browser=navigator.language } catch {}
  if (manual === "en") return;
  if (manual==="zh" || /^zh(?:[-_]|$)/i.test(browser || "")) {
    if (location.pathname === "/") {
      document.documentElement.dataset.home = "zh";
      history.replaceState(history.state, "", "/zh/" + location.search + location.hash);
    } else if (${article}) {
      document.documentElement.dataset.translate = "zh";
    } else if (${route !== "/404.html"}) {
      location.replace("/zh"+${JSON.stringify(route)}+location.search+location.hash);
    }
  }
})();
</script>
<script>try{const t=localStorage.theme;if(t)document.documentElement.dataset.theme=t}catch{}</script>
<style>${css} html[data-translate] body{visibility:hidden}</style>${body.includes('class="katex') ? '<link rel="stylesheet" href="/math/katex.min.css">' : ""}
</head>
<body><header><a class="brand" href="/"><img src="${avatar}" width="38" height="38" alt="">Louis Young</a>
<nav aria-label="${pick("Main", "主导航")}">${nav.map(([href, name]) => `<a href="${href}" ${href === route ? 'aria-current="page"' : ""}>${name}</a>`).join("")}</nav>
<a id="language" lang="${pick("zh", "en")}" href="${esc(zh ? route : "/zh" + route)}?lang=${pick("zh", "en")}" hreflang="${pick("zh", "en")}" aria-label="${pick("中文 · 切换到中文", "EN · Switch to English")}">${pick("中文", "EN")}</a>
<a href="/archive/#search" aria-label="${pick("Search", "搜索")}"><svg viewBox="0 0 24 24"><circle cx="10" cy="10" r="7"/><path d="m16 16 5 5"/></svg></a>
<button id="theme" aria-label="${pick("Switch theme", "切换主题")}"><svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="9"/><path fill="currentColor" d="M12 3a9 9 0 0 0 0 18Z"/></svg></button></header>
<main>${body}</main>
<footer>© ${new Date().getFullYear()} Louis Young <a href="https://github.com/louisyoungx">GitHub</a><a href="/rss.xml">RSS ↗</a></footer>
<script>${client}</script></body></html>`;
    const $ = load(html);
    if (zh) {
      $('a[href^="/"]:not(#language),link[type="application/rss+xml"]').each(
        (_, a) => {
          const href = $(a).attr("href");
          if (
            /^\/(?:$|post\/|archive\/|tags\/|about\/|links\/|rss\.xml)/.test(
              href,
            )
          )
            $(a).attr("href", prefix + href);
        },
      );
    }
    $('a[href^="/"]').each((_, a) => links.push([url, $(a).attr("href")]));
    const output = $.html();
    revision.update(output);
    write(url.endsWith("/") ? url + "index.html" : url, output);
  }
  const tagLink = (tag) =>
    `<a class="tag" href="/tags/${encodeURIComponent(tag)}/">${esc(tag)}</a>`;
  const row = (p) =>
    `<a class="row" data-tags="${esc(p.tags.join(" "))}" href="${esc(p.url)}"><time>${p.date.slice(5)}</time><strong>${esc(p.title)}</strong><small>${pick("EN", "中文")}</small></a>`;
  const visible = posts.filter((p) => !p.hide);
  page(
    "/",
    pick("Posts", "文章"),
    `<section class="hero">${lake}<div><h1>Louis Young</h1><p lang="en">Coding for fun.</p></div></section>
<div class="heading"><h2>${pick("Recent posts", "最近更新")}</h2><a href="/archive/">${pick("All posts", "全部文章")} ↗</a></div>
${visible.map((p) => `<a class="entry" href="${esc(p.url)}"><time>${p.date.replaceAll("-", ".")}</time><div><h3>${esc(p.title)}</h3><p>${esc(p.summary)}</p></div><span>↗</span></a>`).join("")}`,
  );
  page(
    "/archive/",
    pick("Archive", "归档"),
    `<h1>${pick("Archive", "归档")}</h1><input id="search" type="search" placeholder="${pick("Search titles, tags, and posts…", "搜索标题、标签和正文…")}" aria-label="${pick("Search posts", "搜索文章")}"><p id="result" role="status"></p>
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
  write(
    prefix + "/search.json",
    JSON.stringify(posts.map((p) => p.text.toLowerCase())),
  );
  const tags = [...new Set(posts.flatMap((p) => p.tags))].sort();
  page(
    "/tags/",
    pick("Tags", "标签"),
    `<h1>${pick("Tags", "标签")}</h1><div class="tags">${tags.map(tagLink).join("")}</div>`,
  );
  for (const tag of tags) {
    page(
      "/tags/" + tag + "/",
      "# " + tag,
      `<a href="/tags/">← ${pick("All tags", "全部标签")}</a><h1># ${esc(tag)}</h1>${posts
        .filter((p) => p.tags.includes(tag))
        .map(row)
        .join("")}`,
    );
  }
  // Keep legacy language tag URLs reachable.
  for (const tag of ["english", "chinese"]) {
    page(
      "/tags/" + tag + "/",
      pick("Bilingual posts", "双语文章"),
      `<h1>${pick("Bilingual posts", "双语文章")}</h1>${posts.map(row).join("")}`,
    );
  }
  page(
    "/about/",
    pick("About", "关于"),
    `<article>${md.render(read(zh ? "blog/about/profile.zh.md" : "blog/about/profile.md").replaceAll("./art/", "/art/").replace("<!-- west-lake -->",lake))}</article>`,
    pick(
      "Louis Young is a software engineer in Hangzhou working on coding agents and their evaluation at ByteDance.",
      "我是 Louis Young，在杭州字节跳动做软件工程师，主要研究编程智能体和评测。",
    ),
  );
  page(
    "/links/",
    pick("Links", "链接"),
    `<h1>${pick("Bookmarks", "旧版链接收藏")}</h1>${parse(
      "blog/links/README.md",
    )
      .links.map((group) =>
        group.items
          .map(
            (i) =>
              `<p><a href="${esc(i.url)}">${esc(i.sitename)}</a>　${esc(!zh && i.desc && /[一-鿿]/.test(i.desc) ? lookup(lang, i.desc) : i.desc || "")}</p>`,
          )
          .join(""),
      )
      .join("")}`,
  );
  page(
    "/404.html",
    "404",
    pick(
      '<img src="/art/nap.svg" width="132" alt="Sleeping black cat"><h1>Page not found</h1><a href="/archive/">Browse the archive →</a>',
      '<img src="/art/nap.svg" width="132" alt="睡着的黑猫"><h1>没找到这篇文章</h1><a href="/archive/">去归档找找 →</a>',
    ),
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
    return `<aside class="outline"><details open><summary>${pick("Contents", "目录")} <small>· ${count}${zh ? " 节" : ""}</small></summary><div class="tree">${list(sections)}</div></details></aside>`;
  }

  for (const p of allPosts) {
    const next =
      posts[
        posts.findIndex(
          (item) => item.url.split("/").at(-2) === p.url.split("/").at(-2),
        ) + 1
      ];
    page(
      p.url,
      p.title,
      `<div class="reading">${p.toc.length ? outline(p.toc) : ""}<article><time>${p.date}</time><h1>${esc(p.title)}</h1><div class="tags">${p.tags.map(tagLink).join("")}</div>
  <div class="prose">${p.html}</div>
  <hr>${next ? `<a href="${esc(next.url)}">${pick("Next", "下一篇")} · ${esc(next.title)} →</a>` : ""}
  <div id="comments"><button>${pick("Load comments", "加载评论")} · GitHub</button></div></article></div>`,
      p.summary,
    );
  }
  const xml = '<?xml version="1.0" encoding="UTF-8"?>';
  write(
    prefix + "/rss.xml",
    xml +
      `<rss version="2.0"><channel><title>Louis Young</title><link>${origin}${prefix}/</link><description>Coding for fun.</description><language>${pick("en", "zh-CN")}</language>
${posts.map((p) => `<item><title>${esc(p.title)}</title><link>${origin + prefix + esc(p.url)}</link><guid>${origin + prefix + esc(p.url)}</guid><pubDate>${new Date(p.date).toUTCString()}</pubDate><description>${esc(p.summary)}</description></item>`).join("\n")}</channel></rss>`,
  );
}
// On the root URL only, include both homepages in a single response.
const home = load(read("dist/index.html"));
const cn = load(read("dist/zh/index.html"));
// Both languages share the same panorama. Include the data URL only once.
cn("img.lake").removeAttr("src");
home("style").append('html[data-home="zh"] body {visibility:hidden}');
const alternate = ["title", "meta[name=description]", "link[rel=canonical]", "meta[property]", "script[type='application/ld+json']", "link[type='application/rss+xml']", "header", "main", "footer"];
const selectors = alternate.join(",");
home("body > script").before(
  `<template id="zh-home">${cn(selectors).toString()}</template>
  <script>
  if (document.documentElement.dataset.home === "zh") {
    const content = document.getElementById("zh-home").content;
    content.querySelector("img.lake").src = document.querySelector("img.lake").src;
    for (const node of document.querySelectorAll(${JSON.stringify(selectors)})) {
      node.replaceWith(content.firstElementChild);
    }
    document.documentElement.lang = "zh-CN";
    delete document.documentElement.dataset.home;
  }
  document.getElementById("zh-home").remove();
  </script>`,
);
write("/index.html", home.html());
// Keep the second language inert. Its images, video and scripts must not run
// until the reader actually opens the translation.
for (const route of pages) {
  if (!route.startsWith("/post/")) continue;
  const pair = [route, "/zh" + route].map(path => {
    const file = "dist" + path + "index.html";
    const $ = load(read(file));
    const payload = `<html lang="${$("html").attr("lang")}"><head>${$("head").children("title,meta[name=description],meta[property],link[rel=canonical],link[rel=alternate],link[rel=stylesheet],script[type='application/ld+json']").toString()}</head><body>${$("body").children("header,main,footer").toString()}</body></html>`;
    return { $, file, payload };
  });
  pair.forEach(({ $, file }, i) => {
    $("body > script").before(`<script id="translation" type="application/json">${JSON.stringify(pair[1-i].payload).replaceAll("<", "\\u003c")}</script>`);
    fs.writeFileSync(file, $.html());
  });
}
write("/robots.txt", "User-agent: *\nAllow: /\nSitemap: " + origin + "/sitemap.xml\n");
write("/_headers", `/*
  X-Content-Type-Options: nosniff
  Referrer-Policy: strict-origin-when-cross-origin
/
  Cache-Control: public, max-age=120, stale-while-revalidate=300
/zh/*
  Cache-Control: public, max-age=120, stale-while-revalidate=300
/post/*
  Cache-Control: public, max-age=120, stale-while-revalidate=300
/about/
  Cache-Control: public, max-age=120, stale-while-revalidate=300
/archive/
  Cache-Control: public, max-age=120, stale-while-revalidate=300
/tags/*
  Cache-Control: public, max-age=120, stale-while-revalidate=300
/art/*
  Cache-Control: public, max-age=86400, stale-while-revalidate=604800
/math/*
  Cache-Control: public, max-age=604800
/sw.js
  Cache-Control: no-cache
`);
write("/sw.js", `const version = "loui-pages-${revision.digest("hex").slice(0,16)}";\n` +
  `const routes = new Set(${JSON.stringify([...pages].filter(p => p.endsWith("/")).map(p => new URL(p, origin).pathname))});\n` +
  read("worker.js"));
const visible = files.filter((f) => !parse("blog/posts/" + f).hide);
const xml = '<?xml version="1.0" encoding="UTF-8"?>';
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
  files.length,
  "article URLs per language,",
  pages.size,
  "pages,",
  links.length,
  "local links checked",
);

if (missing.size)
  console.warn("Untranslated strings:", missing.size, [...missing].slice(0, 5));
