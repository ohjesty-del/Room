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
        - easyLedger.workOrders          작업지시서 (원가계산 > 작업지시서, cost.html)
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
   7) 엑셀 양식 받기·업로드는 LedgerSync.excelTools(…)를 써요. 공통 메뉴 오른쪽 같은 자리에 버튼이 붙고,
      업로드한 자료도 각 화면의 원본(easyLedger.*)에 바로 추가돼요.
   ===================================================================== */
(function () {
  "use strict";
  var PREFIX = "easyLedger.";
  var KEYS = {
    easy: "easyLedger.v1",
    journalEntries: "easyLedger.journal.entries",
    journalAccounts: "easyLedger.journal.accounts",
    journalMgmtAccts: "easyLedger.journal.mgmtAccts", // 계정별 관리항목 [ { id: 계정코드, code, items: [ { key, req } ] } ]
    journalMgmtTypes: "easyLedger.journal.mgmtTypes", // 사용자가 추가한 관리항목 종류 [ { id, key, name, input: text|number|date } ]
    workOrders: "easyLedger.workOrders",
    vatInputs: "easyLedger.vatInputs",
    altMoves: "easyLedger.altMoves",  // 대체입출고 { seq: { "YYYY-MM": 마지막 순번 }, moves: [ { id, code, date, dir, altType, itemCode, qty, note, countId? } ] } (countId = 재고조정의 근거 실사)
    stockCounts: "easyLedger.stockCounts", // 실사등록 { seq: { "YYYY-MM": 마지막 순번 }, counts: [ { id, code, date, lines: [ { itemCode, qty, note } ] } ] }
    closing: "easyLedger.closing",
    partners: "easyLedger.partners",  // 거래처 관리 { items: [ { id, code, name, idType, idNo, ceo, zip, addr, phone, bank, account, holder, status, taxType, closeDate, checkedAt } ] }
    settings: "easyLedger.settings",  // 설정 { ntsServiceKey: 공공데이터포털 인증키 (사업자등록상태조회) }    // 마감 { journal: { date, history: [ { date, at } ] }, easy: { … } }  (date까지 수정 불가)
    items: "easyLedger.items"         // 품목 등록 { items: [ { id, code, group, name } ] }   // 부가가치세 신고서 직접 입력 칸 { "2026-2f": { l24: { t: 100000 } }, _refund: { bank, account } }
  };
  // 프로그램 화면 목록 (공통 메뉴 순서)
  var PAGES = [
    { file: "journal.html",   icon: "📘", name: "일반분개장",     desc: "재고 구입·판매 외의 거래" },
    { file: "index.html",     icon: "📒", name: "매입매출장",     desc: "재고 구입·판매" },
    { file: "inventory.html", icon: "📦", name: "재고 관리", desc: "품목·수불·실사·재고조정" },
    { file: "vat.html",       icon: "🧾", name: "부가가치세 신고", desc: "부가세 취합·신고서" },
    { file: "cost.html",      icon: "🏭", name: "원가계산",       desc: "원가 집계·작업지시서" },
    { file: "closing.html",   icon: "📊", name: "법인결산",       desc: "결산 순서·정리·재무제표" },
    { file: "partners.html",  icon: "🤝", name: "거래처 관리",     desc: "거래처 등록·조회, 사업자등록상태조회" }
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
      "#ledgerNav .in{max-width:1400px;margin:0 auto;padding:0 8px;display:flex;align-items:stretch;gap:0;overflow-x:auto}" +
      "#ledgerNav a{display:flex;align-items:center;gap:4px;padding:9px 9px;color:#cbd2d9;text-decoration:none;font-size:13px;white-space:nowrap;border-bottom:3px solid transparent}" +
      "#ledgerNav a:hover{color:#fff;background:rgba(255,255,255,.06)}" +
      "#ledgerNav a.on{color:#fff;font-weight:700;border-bottom-color:#5b9cff}" +
      "#ledgerNav .no{font-size:11px;opacity:.7}" +
      // 화면 안 메뉴(화면 전환·하위 메뉴·탭)도 공통 메뉴와 같은 글씨 크기(13px)·같은 박스 크기로 통일 (사용자 요청)
      "body .viewnav,body .subtabs,body .tabs{gap:4px}" +
      "body .viewnav button,body .subtabs button,body .tabs button{font-family:'Pretendard','Apple SD Gothic Neo','Malgun Gothic','Noto Sans KR',sans-serif;font-size:13px;line-height:1.4;font-weight:400;padding:6px 10px;border-radius:6px;white-space:nowrap}" +
      "body .viewnav button.on,body .viewnav button[aria-pressed=true],body .subtabs button.on,body .tabs button.on{font-weight:700}" +
      "body .tabs button small{font-size:11px}" +
      "body .formbar .more,body .formbar .more select{font-size:13px}" +
      // 입력칸·버튼도 모두 13px, 박스는 글씨에 맞게 (사용자 요청). :not(#ledgerNav *)는 화면별 CSS보다 우선하게 하려는 것 (:where는 우선순위를 더하지 않음)
      "body :where(button,select,textarea,input:not([type=checkbox]):not([type=radio]):not(.vin)):not(#ledgerNav *){font-size:13px;line-height:1.4;border-radius:6px}" +
      "body :where(button):not(#ledgerNav *){padding:6px 10px;min-height:0;height:auto}" +
      "body :is(button.small,button.sm,.btn.sm):not(#ledgerNav *){padding:3px 8px}" +
      "body :where(select,textarea,input:not([type=checkbox]):not([type=radio]):not(.vin)):not(#ledgerNav *){padding:6px 8px;min-height:0}" +
      "body :where(select,input:not([type=checkbox]):not([type=radio]):not(.vin)):not(#ledgerNav *){height:32px;box-sizing:border-box}" +
      "body :is(.lp-seg button,.seg button):not(#ledgerNav *){border-radius:0}" +
      "body .codebox{font-size:13px;line-height:1.4;padding:6px 8px;min-height:32px;box-sizing:border-box;border-radius:6px}" +
      // ---- 모든 화면 공통 디자인 (사용자 요청 "모든 메뉴 화면을 같은 디자인으로") ----
      // 글꼴·바탕·본문 폭·머리줄·화면 전환 메뉴·패널 모양을 한 곳에서 정해요. 화면마다 따로 바꾸지 말 것.
      "body{font-family:'Pretendard','Apple SD Gothic Neo','Malgun Gothic','Noto Sans KR',sans-serif;background:#f5f7fa;color:#1f2933}" +
      "body>main{max-width:1240px;margin:0 auto;padding:20px 20px 48px;box-sizing:border-box}" +
      "body>header{background:#fff;border-bottom:1px solid #e4e7eb;padding:14px 20px}" +
      "body>header h1{font-size:20px;font-weight:700;margin:0;line-height:1.4}" +
      "body>header .biz{color:#616e7c;font-size:15px}" +
      // 본문 맨 위 화면 전환(하위 메뉴): 같은 자리·같은 모양, 아래 구분선
      "body main>.viewnav,body main>.subtabs{display:flex;flex-wrap:wrap;gap:4px;margin:0 0 16px;padding:0 0 12px;border-bottom:1px solid #e4e7eb}" +
      // 메뉴·탭에서 고른 버튼은 모든 화면에서 같은 색 (어두운 남색)
      "body :is(.viewnav,.subtabs,.tabs) button:is(.on,[aria-pressed=true]){background:#1f2933;color:#fff;border-color:#1f2933}" +
      "body :is(.viewnav,.subtabs,.tabs) button{background:#fff;color:#1f2933;border:1px solid #e4e7eb}" +
      "body :is(.viewnav,.subtabs,.tabs) button:not(.on):not([aria-pressed=true]):hover{background:#eef2f6}" +
      // 패널(흰 상자)
      "body .panel{background:#fff;border:1px solid #e4e7eb;border-radius:12px}" +
      "body .panel h2{font-size:18px;font-weight:700}" +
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
      ".lp .lp-seg{display:inline-flex;border:1px solid #e4e7eb;border-radius:6px;overflow:hidden}" +
      // 기간 막대 버튼도 메뉴와 같은 13px·같은 박스 크기 (사용자 요청)
      ".lp button{font-family:inherit;font-size:13px;line-height:1.4;padding:6px 10px;border-radius:6px}" +
      ".lp .lp-seg button{border:0;border-radius:0}.lp .lp-seg button.on{background:#1f2933;color:#fff}" +
      ".lp .lp-label{font-size:17px;font-weight:700;min-width:120px;text-align:center}" +
      ".lp .lp-today{padding:6px 10px;font-size:13px}" +
      ".lp-custom{font-size:13px;color:#616e7c}" +
      ".lp-custom input{font:inherit;font-size:13px;padding:4px 8px;border:1px solid #cbd2d9;border-radius:6px;background:#fff;color:#1f2933;width:auto}" +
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


  // ---------------------------------------------------------------
  // 엑셀 양식 받기 · 엑셀 업로드 (모든 화면 공통, 인터넷 연결 없이 동작)
  //   - 화면 맨 위 공통 메뉴 오른쪽에 [📥 엑셀 양식] [📤 엑셀 업로드] 버튼이 붙어요 (모든 화면 같은 자리).
  //   - 양식(.xlsx): 입력 시트(머리글 1줄) + 작성방법 시트(칸마다 필수·설명·예시) + 예시 시트 + 참고 목록 시트
  //   - 업로드: .xlsx 또는 .csv. 오류가 한 줄이라도 있으면 아무것도 저장하지 않고 오류 줄을 보여 줘요.
  // 쓰는 법: LedgerSync.excelTools({ file, sheets:[{ name, cols:[{ h, req, note, ex, text, w }], examples }], refs, upload })
  //   upload(book) → { errors:[문장…], summary:"…", apply:function(){ 저장; return "결과 문장"; } }
  //   book.rows("시트이름") → [ { _row: 엑셀 행 번호, "머리글": 값, … } ] (시트가 없으면 null)
  // ---------------------------------------------------------------
  var crcT = null;
  function crc32(u8) {
    if (!crcT) {
      crcT = new Uint32Array(256);
      for (var n = 0; n < 256; n++) { var c = n; for (var k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; crcT[n] = c >>> 0; }
    }
    var x = 0xFFFFFFFF;
    for (var i = 0; i < u8.length; i++) x = crcT[(x ^ u8[i]) & 255] ^ (x >>> 8);
    return (x ^ 0xFFFFFFFF) >>> 0;
  }
  // 압축하지 않은 zip (xlsx 파일은 zip이에요)
  function zipStore(files, type) {
    var enc = new TextEncoder(), parts = [], central = [], off = 0;
    files.forEach(function (f) {
      var nm = enc.encode(f.name), d = typeof f.data === "string" ? enc.encode(f.data) : f.data, crc = crc32(d);
      var h = new DataView(new ArrayBuffer(30));
      h.setUint32(0, 0x04034b50, true); h.setUint16(4, 20, true); h.setUint16(6, 0x0800, true);
      h.setUint16(12, 0x21, true); h.setUint32(14, crc, true); h.setUint32(18, d.length, true); h.setUint32(22, d.length, true);
      h.setUint16(26, nm.length, true);
      parts.push(new Uint8Array(h.buffer), nm, d);
      var c = new DataView(new ArrayBuffer(46));
      c.setUint32(0, 0x02014b50, true); c.setUint16(4, 20, true); c.setUint16(6, 20, true); c.setUint16(8, 0x0800, true);
      c.setUint16(14, 0x21, true); c.setUint32(16, crc, true); c.setUint32(20, d.length, true); c.setUint32(24, d.length, true);
      c.setUint16(28, nm.length, true); c.setUint32(42, off, true);
      central.push(new Uint8Array(c.buffer), nm);
      off += 30 + nm.length + d.length;
    });
    var size = central.reduce(function (t, x) { return t + x.length; }, 0);
    var e = new DataView(new ArrayBuffer(22));
    e.setUint32(0, 0x06054b50, true); e.setUint16(8, files.length, true); e.setUint16(10, files.length, true);
    e.setUint32(12, size, true); e.setUint32(16, off, true);
    return new Blob(parts.concat(central, [new Uint8Array(e.buffer)]), { type: type });
  }
  function xesc(v) {
    return String(v == null ? "" : v).replace(/[\x00-\x08\x0B\x0C\x0E-\x1F]/g, "")
      .replace(/[&<>"]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]; });
  }
  function colName(i) { var s = ""; i++; while (i > 0) { var m = (i - 1) % 26; s = String.fromCharCode(65 + m) + s; i = Math.floor((i - 1) / 26); } return s; }
  // 셀 모양: 0 기본 / 1 머리글 / 2 필수 머리글 / 3 줄바꿈 / 4 제목 / 5 텍스트 칸(날짜·코드를 글자 그대로)
  var XL_STYLES = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    '<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">' +
    '<fonts count="3"><font><sz val="11"/><name val="맑은 고딕"/><family val="2"/></font><font><b/><sz val="11"/><name val="맑은 고딕"/><family val="2"/></font><font><b/><sz val="14"/><name val="맑은 고딕"/><family val="2"/></font></fonts>' +
    '<fills count="4"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill>' +
    '<fill><patternFill patternType="solid"><fgColor rgb="FFDCE8F5"/><bgColor indexed="64"/></patternFill></fill>' +
    '<fill><patternFill patternType="solid"><fgColor rgb="FFFCE1CF"/><bgColor indexed="64"/></patternFill></fill></fills>' +
    '<borders count="2"><border><left/><right/><top/><bottom/><diagonal/></border>' +
    '<border><left style="thin"><color rgb="FFB7C3D0"/></left><right style="thin"><color rgb="FFB7C3D0"/></right><top style="thin"><color rgb="FFB7C3D0"/></top><bottom style="thin"><color rgb="FFB7C3D0"/></bottom><diagonal/></border></borders>' +
    '<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>' +
    '<cellXfs count="6"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>' +
    '<xf numFmtId="49" fontId="1" fillId="2" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center" wrapText="1"/></xf>' +
    '<xf numFmtId="49" fontId="1" fillId="3" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center" wrapText="1"/></xf>' +
    '<xf numFmtId="0" fontId="0" fillId="0" borderId="1" xfId="0" applyBorder="1" applyAlignment="1"><alignment vertical="top" wrapText="1"/></xf>' +
    '<xf numFmtId="0" fontId="2" fillId="0" borderId="0" xfId="0" applyFont="1"/>' +
    '<xf numFmtId="49" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/></cellXfs>' +
    '<cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>';
  // sheets: [{ name, rows: [[값 또는 {v, s}]], widths: [너비…], textCols: [열 번호…], freeze: true }]
  function writeXlsx(sheets) {
    var files = [], NS = 'xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"';
    var RNS = 'xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"';
    files.push({ name: "[Content_Types].xml", data: '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">' +
      '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/>' +
      '<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>' +
      '<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>' +
      sheets.map(function (sh, i) { return '<Override PartName="/xl/worksheets/sheet' + (i + 1) + '.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>'; }).join("") + "</Types>" });
    files.push({ name: "_rels/.rels", data: '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>' });
    files.push({ name: "xl/workbook.xml", data: '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><workbook ' + NS + " " + RNS + "><sheets>" +
      sheets.map(function (sh, i) { return '<sheet name="' + xesc(sh.name) + '" sheetId="' + (i + 1) + '" r:id="rId' + (i + 1) + '"/>'; }).join("") + "</sheets></workbook>" });
    files.push({ name: "xl/_rels/workbook.xml.rels", data: '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
      sheets.map(function (sh, i) { return '<Relationship Id="rId' + (i + 1) + '" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet' + (i + 1) + '.xml"/>'; }).join("") +
      '<Relationship Id="rId' + (sheets.length + 1) + '" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>' });
    files.push({ name: "xl/styles.xml", data: XL_STYLES });
    sheets.forEach(function (sh, i) {
      var widths = sh.widths || [], text = sh.textCols || [], ncol = Math.max(widths.length, sh.rows.reduce(function (m, r) { return Math.max(m, r.length); }, 0));
      var cols = "";
      for (var c = 0; c < ncol; c++) cols += '<col min="' + (c + 1) + '" max="' + (c + 1) + '" width="' + (widths[c] || 14) + '" customWidth="1"' + (text.indexOf(c) >= 0 ? ' style="5"' : "") + "/>";
      var data = sh.rows.map(function (r, ri) {
        return '<row r="' + (ri + 1) + '">' + r.map(function (cell, ci) {
          if (cell == null || cell === "") return "";
          var v = (typeof cell === "object") ? cell.v : cell, st = (typeof cell === "object" && cell.s) ? ' s="' + cell.s + '"' : (text.indexOf(ci) >= 0 ? ' s="5"' : "");
          var ref = colName(ci) + (ri + 1);
          if (typeof v === "number" && isFinite(v)) return '<c r="' + ref + '"' + st + "><v>" + v + "</v></c>";
          return '<c r="' + ref + '" t="inlineStr"' + st + '><is><t xml:space="preserve">' + xesc(v) + "</t></is></c>";
        }).join("") + "</row>";
      }).join("");
      files.push({ name: "xl/worksheets/sheet" + (i + 1) + ".xml", data: '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet ' + NS + " " + RNS + ">" +
        (sh.freeze ? '<sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews>' : "") +
        (cols ? "<cols>" + cols + "</cols>" : "") + "<sheetData>" + data + "</sheetData></worksheet>" });
    });
    return zipStore(files, "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");
  }
  // ----- 읽기 (.xlsx · .csv) -----
  function inflateRaw(u8) {
    if (typeof DecompressionStream === "undefined") return Promise.reject(new Error("이 브라우저는 엑셀 파일 읽기를 지원하지 않아요. 엑셀에서 'CSV UTF-8'로 저장해서 올리거나, 최신 크롬·엣지를 써 주세요."));
    return new Response(new Blob([u8]).stream().pipeThrough(new DecompressionStream("deflate-raw"))).arrayBuffer().then(function (b) { return new Uint8Array(b); });
  }
  function unzip(buf) {
    var u8 = new Uint8Array(buf), dv = new DataView(buf), eocd = -1;
    for (var i = u8.length - 22; i >= Math.max(0, u8.length - 66000); i--) if (dv.getUint32(i, true) === 0x06054b50) { eocd = i; break; }
    if (eocd < 0) return Promise.reject(new Error("엑셀(.xlsx) 파일이 아니에요."));
    var n = dv.getUint16(eocd + 10, true), p = dv.getUint32(eocd + 16, true), dec = new TextDecoder(), out = {}, jobs = [];
    for (var k = 0; k < n; k++) {
      if (dv.getUint32(p, true) !== 0x02014b50) break;
      var method = dv.getUint16(p + 10, true), csize = dv.getUint32(p + 20, true), nlen = dv.getUint16(p + 28, true);
      var elen = dv.getUint16(p + 30, true), clen = dv.getUint16(p + 32, true), loff = dv.getUint32(p + 42, true);
      var name = dec.decode(u8.subarray(p + 46, p + 46 + nlen));
      var start = loff + 30 + dv.getUint16(loff + 26, true) + dv.getUint16(loff + 28, true), raw = u8.subarray(start, start + csize);
      if (/\.(xml|rels)$/i.test(name)) {
        (function (nm, m, r) {
          jobs.push((m === 0 ? Promise.resolve(r) : m === 8 ? inflateRaw(r) : Promise.reject(new Error("읽을 수 없는 압축 방식이에요."))).then(function (d) { out[nm] = dec.decode(d); }));
        })(name, method, raw);
      }
      p += 46 + nlen + elen + clen;
    }
    return Promise.all(jobs).then(function () { return out; });
  }
  function tags(el, name) { return Array.prototype.slice.call(el.getElementsByTagNameNS("*", name)); }
  function xml(s) { return new DOMParser().parseFromString(s, "application/xml"); }
  function colIndex(ref) { var m = /^([A-Z]+)/.exec(ref || ""), n = 0; if (!m) return -1; for (var i = 0; i < m[1].length; i++) n = n * 26 + m[1].charCodeAt(i) - 64; return n - 1; }
  function siText(si) { // 한글 엑셀의 '윗주(rPh)'는 빼고 글자만
    return tags(si, "t").filter(function (t) { var p = t.parentNode; return !(p && p.localName === "rPh"); }).map(function (t) { return t.textContent; }).join("");
  }
  function readXlsx(buf) {
    return unzip(buf).then(function (f) {
      if (!f["xl/workbook.xml"]) throw new Error("엑셀(.xlsx) 파일이 아니에요.");
      var shared = f["xl/sharedStrings.xml"] ? tags(xml(f["xl/sharedStrings.xml"]), "si").map(siText) : [];
      var rels = {};
      if (f["xl/_rels/workbook.xml.rels"]) tags(xml(f["xl/_rels/workbook.xml.rels"]), "Relationship").forEach(function (r) {
        var t = r.getAttribute("Target") || ""; rels[r.getAttribute("Id")] = t.charAt(0) === "/" ? t.slice(1) : "xl/" + t.replace(/^\.\//, "");
      });
      return tags(xml(f["xl/workbook.xml"]), "sheet").map(function (sh, i) {
        var rid = sh.getAttributeNS("http://schemas.openxmlformats.org/officeDocument/2006/relationships", "id") || sh.getAttribute("r:id");
        var path = rels[rid] || ("xl/worksheets/sheet" + (i + 1) + ".xml"), rows = [];
        if (f[path]) tags(xml(f[path]), "row").forEach(function (row, ri) {
          var rn = (+row.getAttribute("r") || ri + 1) - 1, line = rows[rn] = [], next = 0;
          tags(row, "c").forEach(function (c) {
            var ci = c.getAttribute("r") ? colIndex(c.getAttribute("r")) : next; next = ci + 1;
            var t = c.getAttribute("t"), v = tags(c, "v")[0], vs = v ? v.textContent : "";
            line[ci] = t === "s" ? (shared[+vs] || "") : t === "inlineStr" ? tags(c, "is").map(siText).join("") :
              t === "b" ? vs === "1" : (t === "str" || t === "e") ? vs : vs === "" ? "" : Number(vs);
          });
        });
        return { name: sh.getAttribute("name") || "", rows: rows };
      });
    });
  }
  function readCsv(buf) {
    var text = new TextDecoder("utf-8").decode(buf);
    if (text.indexOf("\uFFFD") >= 0) { try { text = new TextDecoder("euc-kr").decode(buf); } catch (e) { /* 그대로 */ } } // 엑셀 기본 CSV(한글 윈도우)
    text = text.replace(/^\uFEFF/, "");
    var rows = [], row = [], cur = "", q = false;
    for (var i = 0; i < text.length; i++) {
      var ch = text[i];
      if (q) { if (ch === '"') { if (text[i + 1] === '"') { cur += '"'; i++; } else q = false; } else cur += ch; }
      else if (ch === '"') q = true;
      else if (ch === ",") { row.push(cur); cur = ""; }
      else if (ch === "\n" || ch === "\r") { if (ch === "\r" && text[i + 1] === "\n") i++; row.push(cur); rows.push(row); row = []; cur = ""; }
      else cur += ch;
    }
    if (cur || row.length) { row.push(cur); rows.push(row); }
    return [{ name: "", rows: rows }];
  }
  function readBook(file) {
    return file.arrayBuffer().then(function (buf) {
      if (/\.csv$/i.test(file.name)) return readCsv(buf);
      if (/\.xls$/i.test(file.name)) throw new Error("예전 엑셀 형식(.xls)은 읽을 수 없어요. 엑셀에서 '다른 이름으로 저장 → Excel 통합 문서(.xlsx)'로 저장해서 올려 주세요.");
      return readXlsx(buf);
    });
  }
  // ----- 값 바꾸기 도우미 (각 화면의 업로드에서 써요) -----
  function hkey(h) { return String(h == null ? "" : h).replace(/[\s*]/g, ""); }
  function xlStr(v) { return v == null ? "" : String(v).trim(); }
  function xlNum(v) { // 빈칸 → null, 숫자가 아니면 NaN
    if (typeof v === "number") return v;
    var t = xlStr(v).replace(/[,\s원]/g, "").replace(/^△/, "-");
    if (t === "") return null;
    var n = Number(t); return isFinite(n) ? n : NaN;
  }
  function xlDate(v) { // 빈칸 → "", 날짜가 아니면 null, 맞으면 "YYYY-MM-DD"
    if (typeof v === "number") {
      if (v < 20000 || v > 80000) return null; // 엑셀 날짜 숫자
      var d = new Date(Date.UTC(1899, 11, 30) + Math.round(v) * 86400000);
      return d.getUTCFullYear() + "-" + p2(d.getUTCMonth() + 1) + "-" + p2(d.getUTCDate());
    }
    var t = xlStr(v); if (!t) return "";
    var m = /^(\d{4})\s*[-./년]\s*(\d{1,2})\s*[-./월]\s*(\d{1,2})\s*일?$/.exec(t) || /^(\d{4})(\d{2})(\d{2})$/.exec(t);
    if (!m) return null;
    var y = +m[1], mo = +m[2], da = +m[3];
    if (mo < 1 || mo > 12 || da < 1 || da > lastDay(y, mo)) return null;
    return y + "-" + p2(mo) + "-" + p2(da);
  }
  // 시트 하나를 머리글로 찾아 { _row, 머리글: 값 } 목록으로
  function sheetObjects(sh, cols) {
    var want = cols.map(function (c) { return hkey(c.h); }), req = cols.filter(function (c) { return c.req; }).map(function (c) { return hkey(c.h); });
    for (var r = 0; r < Math.min(sh.rows.length, 15); r++) {
      var line = (sh.rows[r] || []).map(hkey);
      var hit = want.filter(function (w) { return line.indexOf(w) >= 0; }).length;
      if (hit && req.every(function (w) { return line.indexOf(w) >= 0; })) {
        var idx = {}; line.forEach(function (h, i) { if (h && !(h in idx)) idx[h] = i; });
        var out = [];
        for (var k = r + 1; k < sh.rows.length; k++) {
          var row = sh.rows[k] || [], o = { _row: k + 1 }, any = false;
          cols.forEach(function (c) { var i = idx[hkey(c.h)], v = i == null ? "" : row[i]; if (v != null && String(v).trim() !== "") any = true; o[c.h] = v == null ? "" : v; });
          if (any) out.push(o);
        }
        return out;
      }
    }
    return null;
  }
  // ----- 화면 (공통 메뉴 오른쪽 버튼 + 결과 창) -----
  var xlCss = false;
  function addXlCss() {
    if (xlCss) return; xlCss = true;
    var css = document.createElement("style");
    css.textContent =
      "#ledgerNav .xl{margin-left:auto;display:flex;align-items:center;gap:4px;padding:0 0 0 8px}" +
      // 화면마다 다른 button 모양이 섞이지 않도록 !important로 고정
      "#ledgerNav .xl button{font-family:inherit!important;font-size:12px!important;font-weight:400!important;line-height:1.4!important;white-space:nowrap;border:1px solid rgba(255,255,255,.35)!important;background:transparent!important;color:#fff!important;border-radius:6px!important;padding:3px 7px!important;margin:0!important;height:auto!important;min-height:0!important;box-shadow:none!important;cursor:pointer}" +
      "#ledgerNav .xl button:hover{background:rgba(255,255,255,.12)!important}" +
      "#ledgerNav .xl .cl-btn.on{border-color:#f0b429!important;color:#ffd166!important}" +
      "#lsModal{position:fixed;inset:0;background:rgba(15,23,32,.45);display:flex;align-items:center;justify-content:center;z-index:9999;font-family:'Pretendard','Apple SD Gothic Neo','Malgun Gothic','Noto Sans KR',sans-serif}" +
      "#lsModal .box{background:#fff;color:#1f2933;border-radius:12px;max-width:640px;width:calc(100% - 32px);max-height:80vh;display:flex;flex-direction:column;box-shadow:0 10px 40px rgba(0,0,0,.25)}" +
      "#lsModal h3{margin:0;padding:16px 20px;font-size:18px;border-bottom:1px solid #e4e7eb}" +
      "#lsModal .bd{padding:14px 20px;overflow:auto;font-size:15px;line-height:1.6}" +
      "#lsModal .bd ul{margin:6px 0;padding-left:20px}#lsModal .bd li{margin:2px 0}#lsModal .err{color:#c0392b}" +
      "#lsModal .ft{padding:12px 20px;border-top:1px solid #e4e7eb;display:flex;justify-content:flex-end;gap:8px}" +
      "#lsModal .ft button{font:inherit;border:1px solid #cbd2d9;background:#fff;border-radius:8px;padding:8px 16px;cursor:pointer}" +
      "#lsModal .ft button.ok{background:#1f6feb;border-color:#1f6feb;color:#fff;font-weight:700}" +
      "@media print{#ledgerNav .xl,#lsModal{display:none}}";
    document.head.appendChild(css);
  }
  function hesc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); }
  function modal(title, html, okText, onOk) {
    addXlCss();
    var old = document.getElementById("lsModal"); if (old) old.remove();
    var m = document.createElement("div"); m.id = "lsModal";
    m.innerHTML = '<div class="box" role="dialog" aria-modal="true"><h3></h3><div class="bd"></div><div class="ft">' +
      (okText ? '<button type="button" class="cancel">취소</button><button type="button" class="ok"></button>' : '<button type="button" class="cancel">닫기</button>') + "</div></div>";
    m.querySelector("h3").textContent = title; m.querySelector(".bd").innerHTML = html;
    if (okText) m.querySelector(".ok").textContent = okText;
    document.body.appendChild(m);
    var close = function () { m.remove(); };
    m.querySelector(".cancel").addEventListener("click", close);
    m.addEventListener("click", function (e) { if (e.target === m) close(); });
    if (okText) m.querySelector(".ok").addEventListener("click", function () { close(); onOk(); });
    (m.querySelector(".ok") || m.querySelector(".cancel")).focus();
  }
  function downloadBlob(blob, name) {
    var a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = name;
    document.body.appendChild(a); a.click();
    setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 200);
  }
  function templateBook(spec) {
    var sheets = [], guide = [[{ v: spec.file + " 엑셀 업로드 양식 — 작성방법", s: 4 }], [],
      ["1. 입력 시트(" + spec.sheets.map(function (s) { return "'" + s.name + "'"; }).join(", ") + ")의 1행 머리글 아래(2행부터)에 한 줄씩 적어요. 머리글은 지우거나 바꾸지 마세요."],
      ["2. 주황색 머리글(*)은 꼭 적어야 하는 칸이에요. 파란색은 비워도 돼요."],
      ["3. 날짜는 2026-12-01 처럼 적어요 (2026.12.01, 20261201, 엑셀 날짜도 돼요). 금액·수량은 숫자만 (쉼표 가능)."],
      ["4. 다 적었으면 저장하고, 프로그램 화면 맨 위 '📤 엑셀 업로드'로 이 파일을 올려요. 오류가 한 줄이라도 있으면 아무것도 저장되지 않고, 몇 행이 왜 틀렸는지 알려 줘요."],
      [(spec.replace ? "5. 업로드하면 적은 칸의 값이 엑셀 값으로 바뀌어요 (비운 칸은 그대로)." : "5. 업로드는 기존 자료에 '추가'돼요. 같은 파일을 두 번 올리면 두 번 들어가니 주의하세요.") + (spec.notice ? " " + spec.notice : "")],
      ["6. '예시-' 시트와 '참고-' 시트는 보기용이에요 (업로드할 때 읽지 않아요)."]];
    (spec.guide || []).forEach(function (g) { guide.push([g]); });
    spec.sheets.forEach(function (sh) {
      var text = [];
      sh.cols.forEach(function (c, i) { if (c.text) text.push(i); });
      sheets.push({ name: sh.name, freeze: true, textCols: text, widths: sh.cols.map(function (c) { return c.w || 14; }),
        rows: [sh.cols.map(function (c) { return { v: c.h + (c.req ? " *" : ""), s: c.req ? 2 : 1 }; })] });
      guide.push([], [{ v: "[" + sh.name + "] 시트" + (sh.note ? " — " + sh.note : ""), s: 4 }], [{ v: "칸", s: 1 }, { v: "필수", s: 1 }, { v: "설명 (무엇을 적는지)", s: 1 }, { v: "예시", s: 1 }]);
      sh.cols.forEach(function (c) { guide.push([{ v: c.h, s: 3 }, { v: c.req ? "필수" : "선택", s: 3 }, { v: c.note || "", s: 3 }, { v: c.ex == null ? "" : String(c.ex), s: 3 }]); });
    });
    sheets.splice(spec.sheets.length, 0, { name: "작성방법", rows: guide, widths: [22, 8, 70, 26] });
    spec.sheets.forEach(function (sh) {
      if (!sh.examples || !sh.examples.length) return;
      var text = []; sh.cols.forEach(function (c, i) { if (c.text) text.push(i); });
      sheets.push({ name: ("예시-" + sh.name).slice(0, 31), freeze: true, textCols: text, widths: sh.cols.map(function (c) { return c.w || 14; }),
        rows: [sh.cols.map(function (c) { return { v: c.h + (c.req ? " *" : ""), s: c.req ? 2 : 1 }; })].concat(sh.examples) });
    });
    (spec.refs ? spec.refs() : []).forEach(function (r) {
      sheets.push({ name: ("참고-" + r.name).slice(0, 31), freeze: true, widths: r.widths, rows: [r.head.map(function (h) { return { v: h, s: 1 }; })].concat(r.rows) });
    });
    return sheets;
  }
  function excelTools(spec) {
    function mount() {
      addXlCss();
      var nav = document.getElementById("ledgerNav");
      if (!nav) { mountNav(); nav = document.getElementById("ledgerNav"); }
      var box = nav.querySelector(".xl");
      if (!box) { box = document.createElement("div"); box.className = "xl"; nav.querySelector(".in").appendChild(box); }
      box.insertAdjacentHTML("beforeend", '<button type="button" class="xl-tpl" title="' + hesc(spec.file) + ' 업로드 양식(.xlsx) 받기">📥 엑셀 양식</button>' +
        '<button type="button" class="xl-up" title="양식에 적은 ' + hesc(spec.file) + ' 자료를 한 번에 올리기">📤 엑셀 업로드</button>' +
        '<input type="file" accept=".xlsx,.csv" hidden>');
      var input = box.querySelector("input");
      box.querySelector(".xl-tpl").addEventListener("click", function () {
        downloadBlob(writeXlsx(templateBook(spec)), spec.file + "_업로드양식.xlsx");
      });
      box.querySelector(".xl-up").addEventListener("click", function () { input.value = ""; input.click(); });
      input.addEventListener("change", function () {
        var file = input.files[0]; if (!file) return;
        readBook(file).then(function (book) {
          var found = 0;
          var api = {
            rows: function (name) {
              var sh = spec.sheets.filter(function (s) { return s.name === name; })[0]; if (!sh) return null;
              var ws = book.filter(function (b) { return b.name === name; })[0], objs = ws ? sheetObjects(ws, sh.cols) : null;
              if (!objs) { // 시트 이름이 다르거나 CSV면 머리글로 찾기
                for (var i = 0; i < book.length && !objs; i++) if (book[i].name.indexOf("예시-") !== 0 && book[i].name.indexOf("참고-") !== 0) objs = sheetObjects(book[i], sh.cols);
              }
              if (objs) found++;
              return objs;
            }
          };
          var res = spec.upload(api);
          if (!found) { modal("엑셀 업로드", '<p class="err">이 파일에서 ' + hesc(spec.file) + " 양식의 머리글을 찾지 못했어요.</p><p>'📥 엑셀 양식'으로 받은 파일에 적어서 올려 주세요. 머리글(1행)은 지우거나 바꾸면 안 돼요.</p>"); return; }
          if (res.errors && res.errors.length) {
            var list = res.errors.slice(0, 60).map(function (e) { return "<li>" + hesc(e) + "</li>"; }).join("");
            modal("엑셀 업로드 — 고칠 곳이 있어요", '<p class="err"><b>아무것도 저장하지 않았어요.</b> 아래를 고친 뒤 다시 올려 주세요.</p><ul>' + list + "</ul>" +
              (res.errors.length > 60 ? "<p>… 외 " + (res.errors.length - 60) + "곳</p>" : ""));
            return;
          }
          if (!res.count) { modal("엑셀 업로드", "<p>올릴 내용이 없어요. 입력 시트 2행부터 적었는지 확인해 주세요.</p>"); return; }
          modal("엑셀 업로드 — 확인", "<p>" + hesc(file.name) + "</p><p><b>" + hesc(res.summary) + "</b></p>" + (spec.replace ? "<p>적은 칸의 값을 엑셀 값으로 <b>바꿀까요?</b></p>" : "<p>지금 자료에 <b>추가</b>할까요? (같은 파일을 두 번 올리면 두 번 들어가요)</p>"), spec.replace ? "반영하기" : "추가하기", function () {
            var msg;
            try { msg = res.apply(); } catch (e) { modal("엑셀 업로드", '<p class="err">저장하지 못했어요: ' + hesc(e && e.message || e) + "</p>"); return; }
            window.LedgerSync.markSeen();
            modal("엑셀 업로드 — 완료", "<p>" + hesc(msg || "저장했어요.") + "</p>");
          });
        }).catch(function (e) { modal("엑셀 업로드", '<p class="err">' + hesc(e && e.message || e) + "</p>"); });
      });
    }
    if (document.body) mount(); else document.addEventListener("DOMContentLoaded", mount);
  }


  // ---------------------------------------------------------------
  // 마감 (일반분개장 = "journal", 매입매출장 = "easy", 재고 관리 = "inventory")
  //   - 재고 마감은 그날까지의 수불 수량을 고정해요: 대체입출고(일자), 작업지시서(지시일), 매입매출장 거래(거래일)를 잠가요.
  //   - 마감일을 정하면 그날까지(그날 포함)의 자료는 추가·수정·삭제할 수 없어요.
  //   - 원본: easyLedger.closing = { journal: { date: "YYYY-MM-DD", history: [ { date, at } ] }, easy: { … } }
  //   - 마감 취소는 바로 앞 마감일로 되돌려요 (처음 마감이면 마감 없음).
  //   - 각 화면은 저장·삭제 전에 LedgerSync.isClosed(장부, 날짜)로 확인해요.
  // ---------------------------------------------------------------
  var BOOK_NAME = { journal: "일반분개장", easy: "매입매출장", inventory: "재고 관리" };
  function closeInfo(book) { var c = read(KEYS.closing, {}) || {}; var b = c[book]; return (b && b.date) ? b : { date: "", history: [] }; }
  function closedDate(book) { return closeInfo(book).date || ""; }
  function isClosed(book, date) { var d = closedDate(book); return !!(d && date && String(date) <= d); }
  function writeClose(book, info) {
    var c = read(KEYS.closing, {}) || {};
    if (info) c[book] = info; else delete c[book];
    localStorage.setItem(KEYS.closing, JSON.stringify(c));
    window.LedgerSync.markSeen();
  }
  function todayYmd() { var d = new Date(); return d.getFullYear() + "-" + p2(d.getMonth() + 1) + "-" + p2(d.getDate()); }
  function closingTools(opt) {
    var book = opt.book, name = BOOK_NAME[book] || book, btn;
    function label() { var d = closedDate(book); btn.textContent = d ? "🔒 " + dotDate(d) + "까지 마감" : "🔓 마감"; btn.classList.toggle("on", !!d); btn.title = d ? name + " " + d + "까지 마감됨 (누르면 마감 바꾸기)" : name + " 마감하기"; }
    function open() {
      var info = closeInfo(book), cur = info.date, prev = (info.history || []).slice(-2, -1)[0];
      modal(name + " 마감",
        "<p>마감일을 정하면 <b>그날까지(그날 포함)</b>의 " + name + " 자료는 <b>추가·수정·삭제할 수 없어요</b>." + (opt.note ? " " + hesc(opt.note) : "") + "</p>" +
        "<p>지금: " + (cur ? "<b>" + dotDate(cur) + "까지 마감됨</b>" : "마감 안 됨") + "</p>" +
        '<p><label>마감일 <input type="date" class="cl-date" value="' + (cur && cur >= todayYmd() ? cur : todayYmd()) + '" style="font:inherit;padding:6px 8px;border:1px solid #cbd2d9;border-radius:6px"></label> ' +
        '<button type="button" class="cl-do" style="font:inherit;background:#1f6feb;color:#fff;border:1px solid #1f6feb;border-radius:8px;padding:6px 14px;cursor:pointer;font-weight:700">🔒 마감하기</button></p>' +
        (cur ? '<p style="margin-top:14px;padding-top:12px;border-top:1px solid #e4e7eb">잘못 마감했다면 <button type="button" class="cl-undo" style="font:inherit;background:#fff;color:#c0392b;border:1px solid #e3a7a0;border-radius:8px;padding:6px 14px;cursor:pointer">마감 취소</button> ' +
          (prev ? "→ 바로 앞 마감일 " + dotDate(prev.date) + "로 되돌려요." : "→ 마감이 모두 풀려요.") + "</p>" : ""));
      var m = document.getElementById("lsModal");
      m.querySelector(".cl-do").addEventListener("click", function () {
        var d = m.querySelector(".cl-date").value;
        if (!d) { alert("마감일을 골라 주세요."); return; }
        if (cur && d <= cur) { alert("이미 " + dotDate(cur) + "까지 마감돼 있어요. 그보다 뒤 날짜를 고르세요.\n앞 날짜로 줄이려면 '마감 취소'를 쓰세요."); return; }
        if (opt.check) { var why = opt.check(d); if (why) { alert(why); return; } }
        if (!confirm(dotDate(d) + "까지 " + name + "을(를) 마감할까요?\n마감하면 그날까지의 자료를 추가·수정·삭제할 수 없어요.")) return;
        var h = (info.history || []).concat([{ date: d, at: new Date().toISOString() }]);
        writeClose(book, { date: d, history: h });
        m.remove(); label(); if (opt.onChange) opt.onChange();
      });
      var u = m.querySelector(".cl-undo");
      if (u) u.addEventListener("click", function () {
        if (!confirm(name + " 마감(" + dotDate(cur) + "까지)을 취소할까요?" + (prev ? "\n" + dotDate(prev.date) + "까지 마감으로 되돌아가요." : ""))) return;
        var h = (info.history || []).slice(0, -1);
        writeClose(book, h.length ? { date: h[h.length - 1].date, history: h } : null);
        m.remove(); label(); if (opt.onChange) opt.onChange();
      });
    }
    function mount() {
      addXlCss();
      var nav = document.getElementById("ledgerNav");
      if (!nav) { mountNav(); nav = document.getElementById("ledgerNav"); }
      var box = nav.querySelector(".xl");
      if (!box) { box = document.createElement("div"); box.className = "xl"; nav.querySelector(".in").appendChild(box); }
      btn = document.createElement("button"); btn.type = "button"; btn.className = "cl-btn";
      box.insertBefore(btn, box.firstChild);
      btn.addEventListener("click", open);
      label();
      listeners.push(function (keys) { if (keys.indexOf(KEYS.closing) >= 0) label(); });
    }
    if (document.body) mount(); else document.addEventListener("DOMContentLoaded", mount);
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
    woEditUrl: function (orderId) { return "cost.html#wo=" + encodeURIComponent(orderId); },
    altEditUrl: function (moveId) { return "inventory.html#alt=" + encodeURIComponent(moveId); },
    // 실사등록 수정 화면 주소
    countEditUrl: function (countId) { return "inventory.html#count=" + encodeURIComponent(countId); },
    // 품목 등록(easyLedger.items)에서 품목 찾기: { code, group, name } 또는 null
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
    rangeRow: rangeRow,
    // 엑셀 양식 받기·업로드 버튼 (공통 메뉴 오른쪽). 값 바꾸기 도우미: xl.str / xl.num / xl.date
    excelTools: excelTools,
    // 마감: closingTools({ book: "journal"|"easy", note, check, onChange }) 버튼(공통 메뉴 오른쪽),
    //       closedDate(장부) → "YYYY-MM-DD" 또는 "",  isClosed(장부, 날짜) → 그날이 마감됐는지
    closingTools: closingTools,
    closedDate: closedDate,
    isClosed: isClosed,
    xl: { str: xlStr, num: xlNum, date: xlDate, write: writeXlsx, read: readBook }
  };
})();
