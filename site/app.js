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
addEventListener("hashchange", syncLink);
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
});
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
  fetch(zh ? "/zh/search.json" : "/search.json")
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

if (location.hostname === "loui.cc") {
  window.dataLayer = window.dataLayer || [];
  function gtag() { window.dataLayer.push(arguments); }
  gtag("js", new Date());
  gtag("config", "G-PQTY6HBG27");
  addEventListener("load", () => {
    const script = document.createElement("script");
    script.fetchPriority = "low";
    script.src = "https://www.googletagmanager.com/gtag/js?id=G-PQTY6HBG27";
    document.head.append(script);
  }, { once: true });
}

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
  compact.addEventListener("change", resizeOutline);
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
  addEventListener("scroll", mark, { passive: true });
  addEventListener("resize", mark);
  mark();
}

// Warm only documents a visitor is likely to open. Links still work natively
// when service workers or persistent storage are disabled.
if ("serviceWorker" in navigator) {
  navigator.serviceWorker.register("/sw.js").then(async () => {
    const { active } = await navigator.serviceWorker.ready;
    if (!active || navigator.connection?.saveData) return;
    const sent = new Set();
    function warm(path) {
      if (sent.has(path)) return;
      sent.add(path);
      (navigator.serviceWorker.controller || active).postMessage({ prefetch: path });
    }
    function intent(event) {
      const link = event.target.closest("a");
      if (link?.origin === location.origin && link.pathname !== location.pathname)
        warm(link.pathname);
    }
    for (const event of ["pointerover", "focusin", "touchstart"])
      document.addEventListener(event, intent, { passive: true });
    warm(language.pathname);
    if (!navigator.serviceWorker.controller || !performance.getEntriesByType("navigation")[0]?.workerStart)
      warm(location.pathname);
    const first = document.querySelector(".entry");
    if (first) warm(first.pathname);
  }).catch(() => {});
}
