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
      (예: 일반분개장의 자동 전표, 매입매출장 요약의 분개장 금액)
   3) 어느 화면에서 고치든 원본을 고쳐요. 그러면 원본을 읽는 모든 화면이 따라 바뀌어요.
   4) 각 화면은 LedgerSync.onChange(함수)로 "데이터가 바뀌었어요" 알림을 받아 다시 그려요.
      알림이 오는 때:
        - 다른 탭·창에서 데이터를 고쳤을 때
        - 다른 화면에 갔다가 '뒤로 가기'로 돌아왔을 때
        - 다른 탭을 보다가 이 탭으로 돌아왔는데 그 사이 데이터가 바뀌었을 때
   5) 이 파일을 불러오면 화면 맨 위에 모든 화면을 오가는 공통 메뉴가 자동으로 붙어요.
      새 화면을 만들면 아래 PAGES 목록에 한 줄 추가하세요.
   ===================================================================== */
(function () {
  "use strict";
  var PREFIX = "easyLedger.";
  var KEYS = {
    easy: "easyLedger.v1",
    journalEntries: "easyLedger.journal.entries",
    journalAccounts: "easyLedger.journal.accounts",
    workOrders: "easyLedger.workOrders"
  };
  // 프로그램 화면 목록 (공통 메뉴 순서)
  var PAGES = [
    { file: "journal.html",   icon: "📘", name: "일반분개장",     desc: "재고 구입·판매 외의 거래" },
    { file: "index.html",     icon: "📒", name: "매입매출장",     desc: "재고 구입·판매" },
    { file: "inventory.html", icon: "📦", name: "재고수불리스트", desc: "입고·출고 수불" },
    { file: "vat.html",       icon: "🧾", name: "부가가치세 신고", desc: "부가세 취합·신고서" },
    { file: "closing.html",   icon: "📊", name: "원가계산·법인결산", desc: "제조·매출원가 계산, 결산 정리·재무제표" }
  ];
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
    woEditUrl: function (orderId) { return "closing.html#cost-wo=" + encodeURIComponent(orderId); }
  };
})();
