const root = document.documentElement;
const media = matchMedia("(prefers-color-scheme: dark)");
const theme = document.querySelector("#theme");
function applyTheme() {
  const dark = root.dataset.theme
    ? root.dataset.theme === "dark"
    : media.matches;
  theme.title =
    "当前为" +
    (root.dataset.theme ? (dark ? "深色" : "浅色") : "跟随系统") +
    "，点击切换";
  theme.setAttribute("aria-label", theme.title);
  document
    .querySelectorAll('source[srcset="/art/lake-night.svg"]')
    .forEach((s) => (s.media = dark ? "all" : "not all"));
  document.querySelector(".giscus-frame")?.contentWindow.postMessage(
    {
      giscus: { setConfig: { theme: dark ? "dark" : "light" } },
    },
    "https://giscus.app",
  );
  return dark;
}
applyTheme();
media.addEventListener("change", applyTheme);
theme.onclick = () => {
  const dark = applyTheme();
  if (root.dataset.theme && dark !== media.matches) delete root.dataset.theme;
  else root.dataset.theme = dark ? "light" : "dark";
  try {
    if (root.dataset.theme) localStorage.theme = root.dataset.theme;
    else localStorage.removeItem("theme");
  } catch {}
  applyTheme();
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
    status.textContent = query ? "找到 " + count + " 篇文章" : "";
  }
  search.oninput = filter;
  if (location.hash === "#search") search.focus();
  fetch("/search.json")
    .then((r) => r.json())
    .then((data) => {
      content = data;
      filter();
    })
    .catch(() => (search.placeholder = "正文索引不可用，请搜索标题或标签"));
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
      mapping: "pathname",
      theme: applyTheme() ? "dark" : "light",
      lang: "zh-CN",
      reactionsEnabled: "1",
    });
    comments.hidden = true;
    script.onerror = () => {
      comments.hidden = false;
      comments.textContent = "重新加载评论";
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
