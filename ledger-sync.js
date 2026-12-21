/* =====================================================================
   ledger-sync.js — 모든 화면(페이지)의 데이터 연동 규칙
   ---------------------------------------------------------------------
   이 프로그램의 모든 화면은 이 파일을 불러와서 같은 규칙으로 연동해요.
   새 화면(.html)을 만들 때도 반드시 이 파일을 쓰세요. (자세한 규칙: CLAUDE.md)

   1) 데이터는 브라우저 저장소(localStorage)에 'easyLedger.'로 시작하는 이름으로만 저장해요.
      같은 데이터를 두 군데에 복사해 두지 않아요. 각 데이터의 원본은 한 곳뿐이에요.
        - easyLedger.v1                  매입매출장 (사업자 정보, 매출·매입 거래, 채번)
        - easyLedger.journal.entries     일반분개장에서 직접 입력한 전표
        - easyLedger.journal.accounts    일반분개장에서 추가한 계정과목
        - easyLedger.workOrders          작업지시서 (원가계산·법인결산 > 원가계산 > 작업지시서)
   2) 다른 화면의 데이터가 필요하면 원본을 읽어서 그때그때 계산해요.
      (예: 일반분개장의 자동 전표, 매출·매입리스트)
   3) 어느 화면에서 고치든 원본을 고쳐요. 그러면 원본을 읽는 모든 화면이 따라 바뀌어요.
   4) 각 화면은 LedgerSync.onChange(함수)로 "데이터가 바뀌었어요" 알림을 받아 다시 그려요.
      알림이 오는 때:
        - 다른 탭·창에서 데이터를 고쳤을 때
        - 다른 화면에 갔다가 '뒤로 가기'로 돌아왔을 때
        - 다른 탭을 보다가 이 탭으로 돌아왔는데 그 사이 데이터가 바뀌었을 때
   5) 이 파일을 불러오면 화면 맨 위에 모든 화면을 오가는 공통 메뉴가 자동으로 붙어요.
      새 화면을 만들면 아래 PAGES 목록에 한 줄 추가하세요.
   6) 기간을 고르는 화면은 LedgerSync.periodBar(…)를 써요. 월별·분기별·연간 버튼과
      '기간 직접 입력' 줄이 모든 화면에서 똑같은 모양으로 나와요.
   ===================================================================== */
(function () {
  "use strict";
  var PREFIX = "easyLedger.";
  var KEYS = {
    easy: "easyLedger.v1",
    journalEntries: "easyLedger.journal.entries",
    journalAccounts: "easyLedger.journal.accounts",
    workOrders: "easyLedger.workOrders",
    vatInputs: "easyLedger.vatInputs",
    altMoves: "easyLedger.altMoves",  // 대체입출고 { seq: { "YYYY-MM": 마지막 순번 }, moves: [ { id, code, date, dir, altType, itemCode, qty, note } ] }
    items: "easyLedger.items"         // 품목코드 등록 { items: [ { id, code, group, name } ] }   // 부가가치세 신고서 직접 입력 칸 { "2026-2f": { l24: { t: 100000 } }, _refund: { bank, account } }
  };
  // 프로그램 화면 목록 (공통 메뉴 순서)
  var PAGES = [
    { file: "journal.html",   icon: "📘", name: "일반분개장",     desc: "재고 구입·판매 외의 거래" },
    { file: "index.html",     icon: "📒", name: "매입매출장",     desc: "재고 구입·판매" },
    { file: "inventory.html", icon: "📦", name: "재고수불리스트", desc: "입고·출고 수불" },
    { file: "vat.html",       icon: "🧾", name: "부가가치세 신고", desc: "부가세 취합·신고서" },
    { file: "closing.html",   icon: "📊", name: "원가계산·법인결산", desc: "제조·매출원가 계산, 결산 정리·재무제표" }
  ];
  var itemCache = { raw: undefined, map: {}, list: [] };
  function findItem(code) {
    var raw = null;
    try { raw = localStorage.getItem(KEYS.items); } catch (e) { /* 저장소를 못 쓰는 환경 */ }
    if (raw !== itemCache.raw) {
      itemCache = { raw: raw, map: {}, list: [] };
      try {
        var d = JSON.parse(raw);
        ((d && Array.isArray(d.items)) ? d.items : []).forEach(function (x) { if (x && x.code) { itemCache.map[x.code] = x; itemCache.list.push(x); } });
      } catch (e) { /* 깨진 값이면 빈 목록 */ }
    }
    code = String(code == null ? "" : code).trim();
    return code ? (itemCache.map[code] || null) : null;
  }
  var listeners = [];
  var last = snapshot();

  // 지금 저장된 easyLedger.* 데이터 전체 (바뀐 것을 찾기 위해 기억해 둠)
  function snapshot() {
    var s = {};
    try {
      for (var i = 0; i < localStorage.length; i++) {
        var k = localStorage.key(i);
        if (k && k.indexOf(PREFIX) === 0) s[k] = localStorage.getItem(k);
      }
    } catch (e) { /* 저장소를 못 쓰는 환경 */ }
    return s;
  }
  // 마지막으로 본 뒤 바뀐 데이터 이름 목록
  function changedKeys() {
    var now = snapshot(), out = [], k;
    for (k in now) if (now[k] !== last[k]) out.push(k);
    for (k in last) if (!(k in now)) out.push(k);
    last = now;
    return out;
  }
  function notify(keys) {
    if (!keys.length) return;
    listeners.forEach(function (cb) {
      try { cb(keys); } catch (e) { console.error(e); }
    });
  }
  function check() { notify(changedKeys()); }

  // 다른 탭·창에서 고쳤을 때
  window.addEventListener("storage", function (ev) {
    if (ev.key === null || String(ev.key).indexOf(PREFIX) === 0) check();
  });
  // '뒤로 가기'로 돌아왔을 때 (브라우저가 예전 화면을 그대로 보여주는 경우)
  window.addEventListener("pageshow", function (ev) { if (ev.persisted) check(); });
  // 이 탭으로 돌아왔을 때
  document.addEventListener("visibilitychange", function () {
    if (document.visibilityState === "visible") check();
  });
  window.addEventListener("focus", check);

  // 저장소에서 JSON 읽기 (없거나 깨졌으면 fallback)
  function read(key, fallback) {
    try {
      var v = JSON.parse(localStorage.getItem(key));
      return v == null ? fallback : v;
    } catch (e) { return fallback; }
  }

  // ---------- 공통 메뉴 ----------
  function currentFile() {
    var f = decodeURIComponent(location.pathname.split("/").pop() || "");
    return f || "index.html";
  }
  function mountNav() {
    if (document.getElementById("ledgerNav")) return;
    var css = document.createElement("style");
    css.textContent =
      "#ledgerNav{background:#1f2933;color:#fff;font-family:'Pretendard','Apple SD Gothic Neo','Malgun Gothic','Noto Sans KR',sans-serif}" +
      "#ledgerNav .in{max-width:1200px;margin:0 auto;padding:0 12px;display:flex;align-items:stretch;gap:2px;overflow-x:auto}" +
      "#ledgerNav a{display:flex;align-items:center;gap:6px;padding:10px 14px;color:#cbd2d9;text-decoration:none;font-size:15px;white-space:nowrap;border-bottom:3px solid transparent}" +
      "#ledgerNav a:hover{color:#fff;background:rgba(255,255,255,.06)}" +
      "#ledgerNav a.on{color:#fff;font-weight:700;border-bottom-color:#5b9cff}" +
      "#ledgerNav .no{font-size:12px;opacity:.7}" +
      "@media print{#ledgerNav{display:none}}";
    document.head.appendChild(css);
    var nav = document.createElement("nav");
    nav.id = "ledgerNav";
    nav.setAttribute("aria-label", "프로그램 메뉴");
    var cur = currentFile();
    nav.innerHTML = '<div class="in">' + PAGES.map(function (p, i) {
      return '<a href="' + p.file + '"' + (p.file === cur ? ' class="on" aria-current="page"' : "") +
        ' title="' + p.desc + '"><span class="no">' + (i + 1) + "</span>" + p.icon + " " + p.name + "</a>";
    }).join("") + "</div>";
    document.body.insertBefore(nav, document.body.firstChild);
  }
  if (document.body) mountNav();
  else document.addEventListener("DOMContentLoaded", mountNav);

  // ---------------------------------------------------------------
  // 공통 기간 선택 막대 (모든 화면이 같은 모양으로 써요)
  //   1줄: [월별|분기별|연간]  ◀ 2026년 12월 ▶  오늘로
  //   2줄: 기간 직접 입력 [시작일] ~ [종료일]
  //   - 2줄의 날짜 칸에는 지금 보고 있는 기간이 늘 표시돼요. 날짜를 바꾸면 '직접 입력' 기간이 돼요.
  //   - 월별·분기별·연간 버튼을 누르면 다시 그 방식으로 돌아가요.
  // 쓰는 법: var bar = LedgerSync.periodBar(넣을요소, { mode: "month", onChange: 다시그리기함수 });
  //          bar.range() → { from: "YYYY-MM-DD", to: "YYYY-MM-DD" },  bar.text() → "2026년 12월"
  // ---------------------------------------------------------------
  var periodCss = false;
  function addPeriodCss() {
    if (periodCss) return; periodCss = true;
    var css = document.createElement("style");
    css.textContent =
      ".lp{margin-bottom:16px}" +
      ".lp-row{display:flex;align-items:center;gap:10px;flex-wrap:wrap}" +
      ".lp-row+.lp-row{margin-top:8px}" +
      ".lp button{font:inherit;border:1px solid #e4e7eb;background:#fff;border-radius:8px;padding:8px 14px;cursor:pointer;color:inherit}" +
      ".lp button:hover{background:#eef2f6}.lp button:disabled{opacity:.35;cursor:default;background:#fff}" +
      ".lp .lp-seg{display:inline-flex;border:1px solid #e4e7eb;border-radius:8px;overflow:hidden}" +
      ".lp .lp-seg button{border:0;border-radius:0}.lp .lp-seg button.on{background:#1f2933;color:#fff}" +
      ".lp .lp-label{font-size:22px;font-weight:700;min-width:170px;text-align:center}" +
      ".lp .lp-today{padding:4px 10px;font-size:14px}" +
      ".lp-custom{font-size:14px;color:#616e7c}" +
      ".lp-custom input{font:inherit;font-size:14px;padding:5px 8px;border:1px solid #cbd2d9;border-radius:8px;background:#fff;color:#1f2933;width:auto}" +
      ".lp-custom.on input{border-color:#1d64d8;background:#e8f0fd}" +
      "@media print{.lp button,.lp .lp-seg,.lp-custom{display:none!important}}";
    document.head.appendChild(css);
  }
  function p2(n) { return (n < 10 ? "0" : "") + n; }
  function lastDay(y, m) { return new Date(y, m, 0).getDate(); }
  function isDate(v) { return /^\d{4}-\d{2}-\d{2}$/.test(v || ""); }
  function dotDate(v) { return v.replace(/-/g, "."); }

  // 기간 직접 입력 줄만 따로 (부가가치세 신고처럼 기간 버튼이 다른 화면용)
  //   onPick(from, to)는 사용자가 날짜를 고쳤을 때 불려요. show(from, to, 직접입력중인가)로 칸 값을 맞춰요.
  function rangeRow(el, onPick) {
    addPeriodCss();
    var row = document.createElement("div");
    row.className = "lp-row lp-custom";
    row.innerHTML = '<span>기간 직접 입력</span>' +
      '<input type="date" class="lp-from" aria-label="시작일"> ~ <input type="date" class="lp-to" aria-label="종료일">';
    el.appendChild(row);
    var f = row.querySelector(".lp-from"), t = row.querySelector(".lp-to");
    function pick() {
      if (!isDate(f.value) || !isDate(t.value)) return;
      var a = f.value, b = t.value;
      if (a > b) { var x = a; a = b; b = x; f.value = a; t.value = b; }
      onPick(a, b);
    }
    f.addEventListener("change", pick);
    t.addEventListener("change", pick);
    return {
      show: function (from, to, on) {
        if (document.activeElement !== f) f.value = from;
        if (document.activeElement !== t) t.value = to;
        row.classList.toggle("on", !!on);
      }
    };
  }

  function periodBar(el, opt) {
    opt = opt || {};
    addPeriodCss();
    var d = new Date();
    var st = { mode: opt.mode || "month", year: d.getFullYear(), month: d.getMonth() + 1, quarter: Math.floor(d.getMonth() / 3) + 1, from: "", to: "" };
    el.classList.add("lp");
    el.innerHTML = '<div class="lp-row">' +
      '<div class="lp-seg"><button type="button" data-m="month">월별</button><button type="button" data-m="quarter">분기별</button><button type="button" data-m="year">연간</button></div>' +
      '<button type="button" class="lp-prev" aria-label="이전 기간">◀</button><div class="lp-label"></div>' +
      '<button type="button" class="lp-next" aria-label="다음 기간">▶</button><button type="button" class="lp-today">오늘로</button></div>';
    var q = function (c) { return el.querySelector(c); };
    var custom = rangeRow(el, function (a, b) { st.mode = "custom"; st.from = a; st.to = b; changed(); });

    function range() {
      if (st.mode === "custom") return { from: st.from, to: st.to };
      var y = st.year, a, b;
      if (st.mode === "month") { a = b = st.month; }
      else if (st.mode === "quarter") { a = (st.quarter - 1) * 3 + 1; b = st.quarter * 3; }
      else { a = 1; b = 12; }
      return { from: y + "-" + p2(a) + "-01", to: y + "-" + p2(b) + "-" + p2(lastDay(y, b)) };
    }
    function text() {
      if (st.mode === "custom") return dotDate(st.from) + " ~ " + dotDate(st.to);
      if (st.mode === "month") return st.year + "년 " + st.month + "월";
      if (st.mode === "quarter") return st.year + "년 " + st.quarter + "분기";
      return st.year + "년 전체";
    }
    function paint() {
      el.querySelectorAll(".lp-seg button").forEach(function (b) { b.classList.toggle("on", b.dataset.m === st.mode); });
      q(".lp-label").textContent = text();
      q(".lp-prev").disabled = q(".lp-next").disabled = st.mode === "custom";
      var r = range();
      custom.show(r.from, r.to, st.mode === "custom");
    }
    function changed() { paint(); if (opt.onChange) opt.onChange(); }
    function move(step) {
      if (st.mode === "month") {
        st.month += step;
        if (st.month < 1) { st.month = 12; st.year--; }
        if (st.month > 12) { st.month = 1; st.year++; }
      } else if (st.mode === "quarter") {
        st.quarter += step;
        if (st.quarter < 1) { st.quarter = 4; st.year--; }
        if (st.quarter > 4) { st.quarter = 1; st.year++; }
      } else if (st.mode === "year") st.year += step;
      changed();
    }
    el.querySelectorAll(".lp-seg button").forEach(function (b) {
      b.addEventListener("click", function () {
        if (st.mode === "custom") { // 직접 입력한 기간의 시작일을 기준으로 돌아가요
          st.year = +st.from.slice(0, 4); st.month = +st.from.slice(5, 7); st.quarter = Math.ceil(st.month / 3);
        }
        st.mode = b.dataset.m; changed();
      });
    });
    q(".lp-prev").addEventListener("click", function () { move(-1); });
    q(".lp-next").addEventListener("click", function () { move(1); });
    q(".lp-today").addEventListener("click", function () {
      var n = new Date();
      if (st.mode === "custom") st.mode = opt.mode || "month";
      st.year = n.getFullYear(); st.month = n.getMonth() + 1; st.quarter = Math.floor(n.getMonth() / 3) + 1;
      changed();
    });
    paint();
    return {
      range: range,
      text: text,
      mode: function () { return st.mode; },
      // 예: bar.set({ mode: "month", year: 2026, month: 12 })  (onChange도 불러요)
      set: function (o) { for (var k in o) st[k] = o[k]; if (o.month && !o.quarter) st.quarter = Math.ceil(st.month / 3); changed(); }
    };
  }

  window.LedgerSync = {
    PREFIX: PREFIX,
    KEYS: KEYS,
    PAGES: PAGES,
    read: read,
    // 데이터가 바뀌면 cb(바뀐 데이터 이름 목록)를 불러요
    onChange: function (cb) { listeners.push(cb); },
    // 이 화면이 직접 저장한 뒤 부르면, 자기 변경을 "바뀜"으로 다시 알리지 않아요
    markSeen: function () { last = snapshot(); },
    // 매입매출장 거래 편집 화면 주소 (다른 화면에서 '매입매출장에서 수정' 링크에 써요)
    editUrl: function (entryId) { return "index.html#edit=" + encodeURIComponent(entryId); },
    // 작업지시서 수정 화면 주소
    woEditUrl: function (orderId) { return "closing.html#cost-wo=" + encodeURIComponent(orderId); },
    altEditUrl: function (moveId) { return "inventory.html#alt=" + encodeURIComponent(moveId); },
    // 품목코드 등록(easyLedger.items)에서 품목 찾기: { code, group, name } 또는 null
    // 매입매출장·작업지시서·대체입출고는 품목코드만 저장하고, 품목명·품목구분은 이걸로 그때그때 찾아요 (원본은 한 곳)
    findItem: findItem,
    itemList: function () { findItem(""); return itemCache.list.slice(); },
    // 매입매출장 거래가 '세금계산서(계산서) 미발행'인지. 미발행이면 입고·출고(재고수불)만 잡히고
    // 매출·매입(요약·부가세·일반분개장 자동 전표·원가 집계)에는 들어가지 않아요. 발행하면 매출·매입이 돼요.
    isPendingInvoice: function (e) { return !!e && e.taxInv === "pending" && (e.evidence === "tax" || e.evidence === "invoice"); },
    // 매출·매입으로 잡히는 날(회계 기준일). 거래일(e.date)은 입고일·출고일이에요.
    //   세금계산서·계산서 발행 → 작성일자(e.invDate, 없으면 거래일) / 그 밖의 증빙 → 거래일 / 미발행 → "" (아직 매출·매입 아님)
    bookDate: function (e) {
      if (!e || window.LedgerSync.isPendingInvoice(e)) return "";
      return ((e.evidence === "tax" || e.evidence === "invoice") && e.invDate) ? e.invDate : (e.date || "");
    },
    // 공통 기간 선택 막대 (월별·분기별·연간 + 기간 직접 입력)
    periodBar: periodBar,
    // 기간 직접 입력 줄만 (기간 버튼이 따로 있는 화면용)
    rangeRow: rangeRow
  };
})();
