// Translate prose as complete phrases. Leave executable code, URLs, and math alone.
export function translateArticle($, lang, lookup) {
  const needs = (s) =>
    lang === "en" ? /[\p{Script=Han}]/u.test(s) : /[a-zA-Z]{2,}/.test(s);
  const tr = (s) => (needs(s) ? lookup(lang, s) : s);
  const update = (n, s) => {
    n.data = s.replace(/\S(?:.*\S)?/gu, (t) => tr(t));
  };
  $("img").each((_, img) => {
    for (const k of ["alt", "title"])
      if ($(img).attr(k)) $(img).attr(k, tr($(img).attr(k)));
  });
  $("pre").each((_, e) => {
    const cls = $(e).find("code").attr("class") || "";
    if (/language-(mermaid|zpy)/i.test(cls)) return;
    const prose = /language-(Markdown|text|YAML)/i.test(cls) || !cls;
    const walk = (el) => {
      for (const n of el.children || []) {
        if (n.type !== "text") {
          walk(n);
          continue;
        }
        if (!needs(n.data)) continue;
        const comment = $(n.parent).hasClass("hljs-comment");
        n.data = n.data
          .split("\n")
          .map((line) => {
            if (!needs(line)) return line;
            if (comment || prose) {
              const m = line.match(
                /^(\s*(?:(?:[-#*>]+|\/\/|\d+\.)\s+|[\w-]+:\s+)*)(.*?)(\s*)$/,
              );
              if (m && needs(m[2]) && !/[{}]/.test(m[2]))
                return m[1] + tr(m[2]) + m[3];
            }
            if (lang === "en")
              return line.replace(
                /[一-鿿][一-鿿，。、（）：；！“” ]*/gu,
                (s) => tr(s.trimEnd()) + s.slice(s.trimEnd().length),
              );
            return line;
          })
          .join("\n");
      }
    };
    walk(e);
  });
  function walk(el) {
    const children = [...(el.children || [])];
    // Send inline emphasis and code along with their sentence to keep word order.
    if (
      children.length > 1 &&
      children.every(
        (n) =>
          n.type === "text" ||
          (["strong", "b", "em", "a", "code", "i", "s"].includes(n.name) &&
            n.children.every((t) => t.type === "text")),
      )
    ) {
      const marker = (n) => (n.name === "strong" ? "b" : n.name);
      const src = children
        .map((n) =>
          n.type === "text"
            ? n.data
            : "<" + marker(n) + ">" + $(n).text() + "</" + marker(n) + ">",
        )
        .join("")
        .trim();
      if (needs(src) && src.length < 850) {
        const output = tr(src);
        const parts = output.split(
          /(<(?:b|a|em|i|s|code)>.*?<\/(?:b|a|em|i|s|code)>)/gs,
        );
        const nodes = children.filter((n) => n.type === "tag");
        if (
          output !== src &&
          parts.length === 2 * nodes.length + 1 &&
          nodes.every(
            (n, i) =>
              parts[2 * i + 1].startsWith("<" + marker(n) + ">") &&
              parts[2 * i + 1].endsWith("</" + marker(n) + ">"),
          )
        ) {
          $(el).empty();
          parts.forEach((s, i) => {
            if (i % 2) {
              const n = nodes[(i - 1) / 2];
              if (n.name !== "code")
                $(n).text(s.slice(marker(n).length + 2, -marker(n).length - 3));
              $(el).append(n);
            } else $(el).append($("<span>").text(s).contents());
          });
          return;
        }
      }
    }
    for (const n of children) {
      if (
        n.type === "tag" &&
        !["pre", "code", "math", "svg", "style"].includes(n.name) &&
        !$(n).hasClass("katex")
      )
        walk(n);
      if (n.type === "text" && needs(n.data)) update(n, n.data);
    }
  }
  walk($.root()[0]);
}
