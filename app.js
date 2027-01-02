/* 화면을 그리는 프로그램입니다. 내용은 data.js에서 고치세요.
   주소 형식: #게시판id  /  #게시판id/페이지  /  #search/검색어/페이지 */
(function () {
  "use strict";
  const $ = (id) => document.getElementById(id);

  // 태그 만들기 (글자는 항상 텍스트로만 넣습니다)
  function el(tag, attrs, ...children) {
    const e = document.createElement(tag);
    for (const k in attrs || {}) {
      if (k === "onclick") e.addEventListener("click", attrs[k]);
      else if (attrs[k] !== undefined && attrs[k] !== "") e.setAttribute(k, attrs[k]);
    }
    e.append(...children.filter((c) => c !== null && c !== undefined));
    return e;
  }

  // 메뉴 id → 상위 경로
  const PATH = {};
  (function walk(list, parents) {
    for (const m of list) {
      PATH[m.id] = [...parents, m];
      if (m.sub) walk(m.sub, PATH[m.id]);
    }
  })(MENU, []);

  let toastTimer;
  function toast(msg) {
    $("toast").textContent = msg;
    $("toast").classList.add("show");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => $("toast").classList.remove("show"), 1800);
  }

  // 검색어를 글자와 숫자로 나눕니다: "고린도 100", "고린도전서 #100", "고린도100" → 글자 + 100
  function tokens(word) {
    return (word || "").normalize("NFC").toLowerCase().match(/\d+|\p{L}+/gu) || [];
  }
  const isNum = (t) => /^\d/.test(t);

  // 모든 조각이 제목에 있어야 합니다. 글자는 띄어쓰기와 기호를 무시하고,
  // 숫자는 번호 전체가 같아야 합니다 (10으로 100을 찾지 않고, 94로 #094를 찾습니다)
  function matches(title, toks) {
    const text = title.toLowerCase().replace(/[^\p{L}\p{N}]/gu, "");
    const nums = (title.match(/\d+/g) || []).map(Number);
    return toks.length > 0 && toks.every((t) => (isNum(t) ? nums.includes(Number(t)) : text.includes(t)));
  }

  // 찾은 부분에 노란색 표시
  function highlight(text, word) {
    const out = document.createDocumentFragment();
    const on = new Array(text.length).fill(false);
    for (const t of tokens(word)) {
      const re = isNum(t) ? /\d+/g : new RegExp([...t].join("[^\\p{L}\\p{N}]*"), "giu");
      for (const m of text.matchAll(re))
        if (!isNum(t) || Number(m[0]) === Number(t)) on.fill(true, m.index, m.index + m[0].length);
    }
    for (let i = 0, j; i < text.length; i = j) {
      for (j = i; j < text.length && on[j] === on[i]; j++);
      out.append(on[i] ? el("mark", null, text.slice(i, j)) : text.slice(i, j));
    }
    return out;
  }

  function subject(post, word) {
    const [title, , , link] = post;
    return link
      ? el("a", { class: "play", href: link, target: "_blank", rel: "noopener" }, highlight(title, word))
      : el("span", null, highlight(title, word));
  }

  function drawMenu(id) {
    const path = PATH[id] || [];
    $("gnb").replaceChildren(...MENU.map((m) =>
      el("li", { class: m === path[0] ? "on" : "" }, el("a", { href: "#" + m.id }, m.name))));

    const subs = path[0] ? path[0].sub : [];
    $("lnb").replaceChildren(...subs.map((s) => {
      const on = s === path[1];
      const li = el("li", { class: on ? "on" : "" }, el("a", { href: "#" + s.id }, s.name));
      if (on && s.sub) {
        li.append(el("ul", null, ...s.sub.map((t) =>
          el("li", { class: t === path[2] ? "on" : "" }, el("a", { href: "#" + t.id }, t.name)))));
      }
      return li;
    }));
    $("left").classList.toggle("none", !subs.length);
    // 휴대폰: 아래에 더 고를 메뉴가 있으면 바로 펼치고, 글 목록까지 왔으면 접어 둡니다
    const here = path[path.length - 1];
    openSub(!!(here && here.sub));
  }

  function openSub(open) {
    $("left").classList.toggle("open", open);
    $("subToggle").setAttribute("aria-expanded", open);
    $("subToggle").textContent = open ? "하위 메뉴 닫기" : "하위 메뉴 보기";
  }

  function drawPage(page) {
    const body = el("div", { class: "pageText" });
    let ul = null;
    for (const line of page.text) {
      if (line.startsWith("- ")) {
        if (!ul) body.append(ul = el("ul"));
        ul.append(el("li", null, line.slice(2)));
      } else {
        ul = null;
        body.append(el("p", null, line));
      }
    }
    return [el("h1", { class: "pageTitle" }, page.title), body];
  }

  // 목록 아래 페이지 번호 (한 번에 10개까지)
  function paging(base, now, last) {
    const link = (p, label) => el("a", { href: `#${base}/${p}` }, label);
    const from = Math.max(1, Math.min(now - 5, last - 9)), to = Math.min(last, from + 9);
    const nums = [];
    for (let p = from; p <= to; p++) nums.push(p === now ? el("strong", { "aria-current": "page" }, String(p)) : link(p, String(p)));
    return el("nav", { class: "paging", "aria-label": "페이지 이동" }, link(1, "« 첫 페이지"), ...nums, link(last, "끝 페이지 »"));
  }

  function table(heads, rows, emptyText) {
    return el("table", { class: "board" },
      el("thead", null, el("tr", null, ...heads.map(([h, c]) => el("th", { scope: "col", class: c }, h)))),
      el("tbody", null, ...(rows.length ? rows : [el("tr", null, el("td", { class: "empty", colspan: heads.length }, emptyText))])));
  }

  function slice(list, page) {
    const size = SITE.postsPerPage, last = Math.max(1, Math.ceil(list.length / size));
    const now = Math.min(Math.max(1, parseInt(page, 10) || 1), last);
    return { now, last, items: list.slice((now - 1) * size, now * size) };
  }

  function drawBoard(id, page) {
    const b = BOARDS[id], s = slice(b.posts, page);
    const rows = s.items.map((p) => el("tr", null, el("td", { class: "subject" }, subject(p))));
    return [
      el("h1", { class: "boardTitle" }, el("span", null, b.title)),
      b.desc ? el("p", { class: "boardDesc" }, b.desc) : null,
      table([["제목"]], rows, "등록된 글이 없습니다."),
      el("div", { class: "boardBottom" }, el("a", { class: "btn", href: "#" + id }, "목록"), paging(id, s.now, s.last))
    ];
  }

  function drawSearch(word, page) {
    const toks = tokens(word), found = [];
    if (toks.length) for (const id in PATH) if (BOARDS[id]) for (const p of BOARDS[id].posts)
      if (matches(p[0], toks)) found.push([id, p]);
    const s = slice(found, page);
    const rows = s.items.map(([id, p]) => el("tr", null,
      el("td", { class: "subject" }, subject(p, word)),
      el("td", { class: "where" }, el("a", { href: "#" + id }, PATH[id][0].name + " › " + PATH[id][PATH[id].length - 1].name))));
    return [
      el("h1", { class: "boardTitle" }, el("span", null, "검색 결과")),
      el("p", { class: "boardDesc" }, toks.length ? `"${word}" 제목 검색: ${found.length}건` : "검색할 글자나 번호를 입력하세요."),
      table([["제목"], ["게시판", "where"]], rows, "찾은 글이 없습니다."),
      found.length ? el("div", { class: "boardBottom" }, el("span"), paging("search/" + encodeURIComponent(word), s.now, s.last)) : null
    ];
  }

  function drawLatest() {
    const cfg = SITE.latest || {}, b = BOARDS[cfg.board];
    if (!b) return null;
    const p = b.posts.filter((x) => x[3]).pop();
    if (!p) return null;
    return el("div", { class: "latest" },
      el("span", { class: "latestLabel" }, cfg.label || "최신 설교"),
      el("a", { class: "latestLink play", href: p[3], target: "_blank", rel: "noopener" }, p[0]),
      el("a", { class: "latestMore", href: "#" + cfg.board }, b.title + " 전체 보기 ›"));
  }

  function decode(s) { try { return decodeURIComponent(s); } catch (e) { return s; } }

  function route(first) {
    const [id, a, b] = location.hash.slice(1).split("/");
    let title = "", view;
    $("keyword").value = id === "search" ? decode(a || "") : "";
    drawMenu(id);
    if (id === "search") { title = "검색 결과"; view = drawSearch(decode(a || "").trim(), b); }
    else if (PATH[id] && BOARDS[id]) { title = BOARDS[id].title; view = drawBoard(id, a); }
    else if (PATH[id] && PAGES[id]) { title = PAGES[id].title; view = drawPage(PAGES[id]); }
    else if (PATH[id]) { title = PATH[id][PATH[id].length - 1].name; view = drawPage({ title, text: ["(준비 중)"] }); }
    else view = [el("h1", { class: "welcome" }, SITE.welcome), drawLatest()];
    $("content").replaceChildren(...view.filter(Boolean));
    document.title = title ? `${title} : ${SITE.name}` : SITE.name;
    if (first !== true) { window.scrollTo(0, 0); $("content").focus({ preventScroll: true }); }
  }

  $("logoKo").textContent = SITE.name;
  $("logoEn").textContent = SITE.nameEn;
  $("footer").append(
    el("p", null, `${SITE.name} ${SITE.nameEn} `, el("strong", null, SITE.copyright)),
    ...SITE.footer.map((t) => el("p", null, t)));
  $("subToggle").addEventListener("click", () => openSub(!$("left").classList.contains("open")));
  $("search").addEventListener("submit", (e) => {
    e.preventDefault();
    const w = $("keyword").value.trim();
    if (!w) { toast("검색어를 입력하세요."); return; }
    location.hash = "search/" + encodeURIComponent(w);
  });
  window.addEventListener("hashchange", route);
  route(true);
})();
