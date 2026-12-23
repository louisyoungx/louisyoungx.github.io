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
language.addEventListener("click", (event) => {
  if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
  event.preventDefault();
  const target = new URL(language.href);
  target.hash = location.hash;
  target.search = location.search;
  target.searchParams.delete("lang");
  try {
    localStorage.setItem("blog-language", zh ? "en" : "zh");
  } catch {
    if (zh) target.searchParams.set("lang", "en");
  }
  location.assign(target);
});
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
  const add = (src) => {
    const script = document.createElement("script");
    script.src = src;
    document.head.append(script);
  };
  window._hmt = window._hmt || [];
  add("https://hm.baidu.com/hm.js?2e2c8699088629e7ee784fefe7da5621");
  window.dataLayer = window.dataLayer || [];
  function gtag() {
    window.dataLayer.push(arguments);
  }
  gtag("js", new Date());
  gtag("config", "G-PQTY6HBG27");
  add("https://www.googletagmanager.com/gtag/js?id=G-PQTY6HBG27");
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
