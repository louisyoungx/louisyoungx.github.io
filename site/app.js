function changeTheme(update) {
  if (matchMedia("(prefers-reduced-motion: reduce)").matches || document.hidden) {
    update();
  } else if (document.startViewTransition) {
    // A second click can supersede the first capture before it is ready.
    document.startViewTransition(update).ready.catch((error) => {
      if (error.name !== "AbortError") console.warn(error);
    });
  } else {
    root.classList.add("theme-fade");
    update();
    setTimeout(() => root.classList.remove("theme-fade"), 400);
  }
}
const root = document.documentElement;
if (location.hostname === "loui.cc") {
  window._hmt = window._hmt || [];
  window._hmt.push(["_setAutoPageview", false]);
  const track = () => window._hmt.push(["_trackPageview", location.pathname + location.search]);
  track();
  addEventListener("blog:navigate", track);
  window.dataLayer = window.dataLayer || [];
  function gtag() { window.dataLayer.push(arguments); }
  gtag("js", new Date());
  gtag("config", "G-PQTY6HBG27", { page_location: location.href });
  function loadAnalytics() {
    for (const src of [
      "https://hm.baidu.com/hm.js?2e2c8699088629e7ee784fefe7da5621",
      "https://www.googletagmanager.com/gtag/js?id=G-PQTY6HBG27",
    ]) {
      const script = document.createElement("script");
      script.async = true;
      script.fetchPriority = "low";
      script.src = src;
      document.head.append(script);
    }
  }
  addEventListener("load", () => {
    if ("requestIdleCallback" in window)
      requestIdleCallback(loadAnalytics, { timeout: 2500 });
    else setTimeout(loadAnalytics, 800);
  }, { once: true });
}

let lifecycle;
function mount() {
  lifecycle?.abort();
  lifecycle = new AbortController();
  const { signal } = lifecycle;
  const zh = root.lang === "zh-CN";
  const language = document.querySelector("#language");
  function syncLink() {
    const target = new URL(language.href);
    target.search = location.search;
    target.searchParams.set("lang", language.hreflang);
    target.hash = location.hash;
    language.href = target.pathname + target.search + target.hash;
  }
  syncLink();
  addEventListener("hashchange", syncLink, { signal });
  language.addEventListener("click", syncLink);

  // Keep English across internal links even when storage is unavailable.
  if (!zh && new URLSearchParams(location.search).get("lang") === "en") {
    for (const link of document.querySelectorAll('a[href^="/"]:not(#language)')) {
      if (link.origin !== location.origin || !link.pathname.endsWith("/")) continue;
      const target = new URL(link.href);
      target.searchParams.set("lang", "en");
      link.href = target.href;
    }
  }
  const media = matchMedia("(prefers-color-scheme: dark)");
  const theme = document.querySelector("#theme");
  function applyTheme() {
    const dark = root.dataset.theme
      ? root.dataset.theme === "dark"
      : media.matches;
    theme.title =
      root.dataset.theme && dark !== media.matches
        ? zh
          ? "跟随系统"
          : "Use system theme"
        : dark
          ? zh
            ? "切换到浅色模式"
            : "Switch to light mode"
          : zh
            ? "切换到深色模式"
            : "Switch to dark mode";
    theme.setAttribute("aria-label", theme.title);
    root.style.colorScheme = dark ? "dark" : "light";
    document.querySelector(".giscus-frame")?.contentWindow.postMessage(
      {
        giscus: { setConfig: { theme: dark ? "dark" : "light" } },
      },
      "https://giscus.app",
    );
    return dark;
  }
  applyTheme();
  media.addEventListener("change", () => {
    if (root.dataset.theme) applyTheme();
    else changeTheme(applyTheme);
  }, { signal });
  theme.onclick = () => {
    changeTheme(() => {
      const dark = applyTheme();
      if (root.dataset.theme && dark !== media.matches) delete root.dataset.theme;
      else root.dataset.theme = dark ? "light" : "dark";
      try {
        if (root.dataset.theme) localStorage.theme = root.dataset.theme;
        else localStorage.removeItem("theme");
      } catch {}
      applyTheme();
    });
  };

  const search = document.querySelector("#search");
  if (search) {
    const rows = [...document.querySelectorAll(".row")];
    const status = document.querySelector("#result");
    let content = [];
    function filter() {
      const query = search.value.toLowerCase().trim();
      let count = 0;
      rows.forEach((row, i) => {
        row.hidden = !(
          row.innerText +
          " " +
          row.dataset.tags +
          " " +
          (content[i] || "")
        )
          .toLowerCase()
          .includes(query);
        if (!row.hidden) count++;
      });
      document
        .querySelectorAll("main section")
        .forEach((s) => (s.hidden = !s.querySelector(".row:not([hidden])")));
      status.textContent = query
        ? zh
          ? `找到 ${count} 篇文章`
          : `${count} ${count === 1 ? "post" : "posts"} found`
        : "";
    }
    search.oninput = filter;
    if (location.hash === "#search") search.focus();
    fetch(zh ? "/zh/search.json" : "/search.json", { signal })
      .then((r) => r.json())
      .then((data) => {
        content = data;
        filter();
      })
      .catch(
        () =>
          (search.placeholder = zh
            ? "仅支持搜索标题和标签"
            : "Search titles and tags only"),
      );
  }
  const comments = document.querySelector("#comments button");
  if (comments)
    comments.onclick = () => {
      const script = document.createElement("script");
      script.src = "https://giscus.app/client.js";
      script.crossOrigin = "anonymous";
      Object.assign(script.dataset, {
        repo: "louisyoungz/blog-giscus-comments",
        repoId: "R_kgDOG-_ggw",
        category: "Announcements",
        categoryId: "DIC_kwDOG-_gg84CODOd",
        mapping: "specific",
        term: location.pathname.replace(/^\/zh\//, "/"),
        theme: applyTheme() ? "dark" : "light",
        lang: root.lang,
        reactionsEnabled: "1",
      });
      comments.hidden = true;
      script.onerror = () => {
        comments.hidden = false;
        comments.textContent = zh ? "重新加载评论" : "Retry loading comments";
      };
      comments.after(script);
    };

  const outline = document.querySelector(".outline details");
  if (outline) {
    const compact = matchMedia("(max-width: 940px)");
    const tree = outline.querySelector(".tree");
    const items = [...tree.querySelectorAll("a")].map((link) => ({
      link,
      target: document.getElementById(decodeURIComponent(link.hash.slice(1))),
    }));
    let current;
    function resizeOutline() {
      outline.open = !compact.matches;
    }
    resizeOutline();
    compact.addEventListener("change", resizeOutline, { signal });
    tree.onclick = (e) => {
      if (compact.matches && e.target.closest("a")) outline.open = false;
    };
    function reveal() {
      if (!outline.open || !current) return;
      const box = current.getBoundingClientRect();
      const area = tree.getBoundingClientRect();
      if (box.top < area.top || box.bottom > area.bottom)
        tree.scrollTop += box.top - area.top - area.height / 3;
    }
    function mark() {
      const threshold = parseFloat(getComputedStyle(items[0].target).scrollMarginTop) + 5;
      const active = items.findLast(
        ({ target }) => target.getBoundingClientRect().top <= threshold,
      );
      const link = active?.link || items[0]?.link;
      if (link === current) return;
      current?.removeAttribute("aria-current");
      current = link;
      current?.setAttribute("aria-current", "location");
      reveal();
    }
    outline.addEventListener("toggle", reveal);
    addEventListener("scroll", mark, { passive: true, signal });
    addEventListener("resize", mark, { signal });
    mark();
  }

  warmPage();
}

let port;
const translations = new Map();
const fields = 'title,meta[name="description"],meta[property],link[rel="canonical"],link[rel="alternate"],script[type="application/ld+json"]';
function rememberPair(doc) {
  translations.clear();
  const data = doc.querySelector("#translation");
  if (!data) return;
  const route = new URL(doc.querySelector('link[rel="canonical"]').href).pathname;
  const alternate = new URL(doc.querySelector("#language").getAttribute("href"), location.href).pathname;
  const head = [...doc.head.querySelectorAll(fields + ',link[rel="stylesheet"]')];
  const body = [...doc.querySelectorAll("body > header,body > main,body > footer")];
  translations.set(route, `<html lang="${doc.documentElement.lang}"><head>${head.map(n=>n.outerHTML).join("")}</head><body>${body.map(n=>n.outerHTML).join("")}</body></html>`);
  translations.set(alternate, JSON.parse(data.textContent));
  data.remove();
}
rememberPair(document);
function warm(path) {
  if ((!translations.has(path) || path === location.pathname) && !navigator.connection?.saveData)
    (navigator.serviceWorker?.controller || port)?.postMessage({ prefetch: path });
}
function warmPage() {
  warm(document.querySelector("#language").pathname);
  const first = document.querySelector(".entry");
  if (first) warm(first.pathname);
}
if (!root.dataset.translate) mount();

if ("serviceWorker" in navigator) {
  navigator.serviceWorker.register("/sw.js").then(async () => {
    port = (await navigator.serviceWorker.ready).active;
    warmPage();
    if (!performance.getEntriesByType("navigation")[0]?.workerStart)
      warm(location.pathname);
  }).catch(() => {});
}

function internalLink(event) {
  const link = event.target.closest("a[href]");
  if (link && !link.target && !link.hasAttribute("download") &&
      link.origin === location.origin && link.pathname.endsWith("/") &&
      link.pathname !== location.pathname) return link;
}
for (const type of ["pointerover", "focusin", "touchstart"]) {
  document.addEventListener(type, event => {
    const link = internalLink(event);
    if (link) warm(link.pathname);
  }, { passive: true });
}

// Reuse the rendered document for warm public routes. A cold route, external
// URL or unsupported browser keeps the original, fully navigable link.
let currentPath = location.pathname;
let sequence = 0;
async function swap(url, push) {
  const ticket = ++sequence;
  try {
    let html = translations.get(url.pathname);
    const paired = Boolean(html);
    if (!paired) {
      const cacheName = (await caches.keys()).filter(k => k.startsWith("loui-pages-")).at(-1);
      if (!cacheName) throw Error("Cache not ready");
      const response = await caches.match(url.pathname, { cacheName });
      if (!response?.ok) throw Error("Cold page");
      html = await response.text();
    }
    const doc = new DOMParser().parseFromString(html, "text/html");
    const lang = doc.documentElement.lang === "en" ? "en" : "zh";
    const canonical = doc.querySelector('link[rel="canonical"]');
    if (!canonical || new URL(canonical.href).pathname !== url.pathname ||
        !doc.querySelector("#language") || doc.querySelector("main script"))
      throw Error("Invalid page");
    if (ticket !== sequence) return;
    if (url.searchParams.get("lang") === lang) {
      try {
        localStorage.setItem("blog-language", lang);
        if (localStorage.getItem("blog-language") === lang) url.searchParams.delete("lang");
      } catch {}
    }
    if (push) history.pushState(null, "", url);
    currentPath = url.pathname;
    if (!paired) rememberPair(doc);
    document.head.querySelectorAll(fields).forEach(node => node.remove());
    document.head.append(...doc.head.querySelectorAll(fields));
    if (doc.querySelector('link[rel="stylesheet"]') && !document.querySelector('link[href="/math/katex.min.css"]'))
      document.head.append(doc.querySelector('link[rel="stylesheet"]'));
    root.lang = doc.documentElement.lang;
    for (const tag of ["header", "main", "footer"])
      document.querySelector(tag).replaceWith(doc.querySelector(tag));
    mount();
    if (!root.dataset.translate) dispatchEvent(new Event("blog:navigate"));
    const main = document.querySelector("main");
    main.tabIndex = -1;
    if (!url.hash) main.focus({ preventScroll: true });
    if (push) scrollTo(0, 0);
    if (url.hash) document.getElementById(decodeURIComponent(url.hash.slice(1)))?.scrollIntoView();
  } catch {
    if (ticket !== sequence) return;
    if (push && location.href !== url.href) location.assign(url);
    else location.reload();
  }
}

if (root.dataset.translate) {
  const target = new URL(location.href);
  target.pathname = "/zh" + target.pathname;
  history.replaceState(history.state, "", target);
  swap(target, false).finally(() => { delete root.dataset.translate; });
}
if ("caches" in window || translations.size) {
  document.addEventListener("click", event => {
    if (event.defaultPrevented || event.button || event.altKey || event.metaKey ||
        event.ctrlKey || event.shiftKey) return;
    const link = internalLink(event);
    if (!link || (!translations.has(link.pathname) && !port && !navigator.serviceWorker?.controller)) return;
    event.preventDefault();
    swap(new URL(link.href), true);
  });
  addEventListener("popstate", () => {
    if (location.pathname !== currentPath) swap(new URL(location.href), false);
  });
}
