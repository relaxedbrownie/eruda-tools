// ==UserScript==
// @name         Eruda + Elements 선택·복사·수정·검색
// @namespace    eruda-select-patch
// @version      1.9.0
// @description  페이지에 Eruda를 띄우고, Elements 탭의 글자를 길게 눌러 선택·복사할 수 있게 하며, ✎ 버튼으로 선택한 노드(HTML·속성·텍스트)를 직접 수정하고, 🔍 버튼으로 글자·속성·CSS 선택자를 검색할 수 있게 합니다. 톱니 버튼을 길게 누르면 숨기고(화면을 건드리면 잠깐 보였다 사라짐), 다시 길게 누르면 보입니다. 북마클릿으로 Eruda를 켜고 끌 수 있습니다. '바로가기' 탭에서는 페이지 코드 안에만 있는, 특정 칸으로 바로 가는 주소를 찾아 줍니다. '분석' 탭에서는 고른 요소에 붙은 코드, 검색어가 나오는 함수·JS, 요청 주소 등을 모아 복사할 수 있게 해 줍니다. Console 탭의 '모두 복사' 버튼으로 로그 전체를 한 번에 복사할 수 있습니다. 진단 결과는 Eruda > Info 탭에 표시됩니다.
// @match        *://*/*
// @require      https://cdn.jsdelivr.net/npm/eruda@3.4.3/eruda.js
// @grant        none
// @run-at       document-end
// @noframes
// ==/UserScript==

(function () {
  'use strict';

  // ───── 설정 ─────
  // true  : 이 스크립트가 Eruda를 직접 띄움 (보통은 이대로)
  // false : Eruda는 북마클릿 등 다른 방법으로 띄우고, 이 스크립트는 '선택 가능' 패치만 함
  //         (이 경우 실행 환경이 달라서 ✎ 수정 기능은 못 쓸 수 있음 — 진단에 표시됨)
  var LOAD_ERUDA = true;
  // 길게 눌러도 선택이 안 되는 기기가 있으면 false로 바꿔 보세요 (Eruda를 Shadow DOM 없이 띄움)
  var USE_SHADOW_DOM = true;

  var VERSION = '1.9.0';
  var TAG = '[Eruda 선택·수정·검색 v' + VERSION + ']';
  var STYLE_ID = 'eruda-select-patch-style';
  var EDITOR_ID = 'esp-editor';
  var SEARCH_ID = 'esp-search';
  var SC_ID = 'esp-sc'; // 바로가기 탭
  var AN_ID_CSS = 'esp-an'; // 분석 탭 (CSS용 — 분석 탭 코드의 AN_ID와 같아야 함)
  // 아이콘 (선 굵기·크기 통일, 색은 Eruda 툴바 글자색을 따라감)
  var ICON_ATTR = 'viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"';
  var ICON_FIND = '<svg ' + ICON_ATTR + '><circle cx="6.9" cy="6.9" r="4.6"/><path d="M10.3 10.3 14 14"/></svg>';
  var ICON_EDIT = '<svg ' + ICON_ATTR + '><path d="M2.5 13.5 3.2 10.6 10.8 3 13 5.2 5.4 12.8Z"/><path d="M9.4 4.4 11.6 6.6"/></svg>';
  var SEARCH_MAX = 1000; // 결과가 너무 많으면 여기서 끊음 (휴대폰 성능)
  var LONG_PRESS_MS = 600; // 톱니 버튼을 이만큼 누르고 있으면 숨김/보이기
  var RING_DELAY_MS = 150; // 길게 누르기 진행 테두리는 이만큼 누른 뒤부터 보임 (짧은 탭에선 안 보이게)
  var PEEK_MS = 1000; // 숨긴 톱니: 화면을 건드리면 보였다가, 마지막으로 건드린 뒤 이만큼 지나면 다시 사라짐

  // Eruda 원본 CSS는 ".eruda-container * { user-select: none }"로 전부 막아 두고
  // 콘솔·네트워크 등 일부만 예외로 풀어 둠. Elements 탭은 예외에 없어서 선택이 안 됨.
  // → Elements 탭 안쪽만 다시 선택 가능하게 하고, 아이콘·버튼은 그대로 둠.
  var CSS = [
    '#eruda-elements, #eruda-elements * {',
    '  -webkit-user-select: text !important;',
    '  user-select: text !important;',
    '  -webkit-touch-callout: default !important;',
    '}',
    '#eruda-elements .eruda-control,',
    '#eruda-elements .eruda-control *,',
    '#eruda-elements [class*="eruda-icon"],',
    '#eruda-elements [class*="luna-dom-viewer-icon"],',
    '#eruda-elements .luna-dom-viewer-toggle,',
    '#eruda-elements .eruda-section h2 .eruda-btn,',
    '#eruda-elements .esp-btn, #eruda-elements .esp-head {',
    '  -webkit-user-select: none !important;',
    '  user-select: none !important;',
    '  -webkit-touch-callout: none !important;',
    '}',
    // 🔍·✎ 버튼: 같은 선 아이콘(16px) + 같은 누름 영역(32×40). 왼쪽 묶음은 32px 간격으로
    // 선택(가운데 18px) → 검색(50px) → 수정(82px) — Web Inspector 확장과 같은 배치
    '#eruda-elements .esp-find, #eruda-elements .esp-edit {',
    '  display: inline-block; position: absolute; top: 0; box-sizing: border-box; width: 32px; height: 40px;',
    '  padding: 12px 8px; line-height: 0; cursor: pointer; z-index: 1;',
    '}',
    '#eruda-elements .esp-find svg, #eruda-elements .esp-edit svg { display: block; width: 16px; height: 16px; }',
    '#eruda-elements .esp-find:active, #eruda-elements .esp-edit:active { opacity: .5; }',
    '#eruda-elements .eruda-elements > .eruda-control .esp-find { left: 34px; }',
    '#eruda-elements .eruda-elements > .eruda-control .esp-edit { left: 66px; }',
    '#eruda-elements .eruda-detail > .eruda-control .esp-edit { right: 34px; }',
    // 편집 창 — Eruda의 var(--background) 등은 Eruda가 자기 CSS를 넣을 때만 실제 색으로 바뀜(진짜 CSS 변수가 아님).
    // 그래서 편집 창은 열 때 Eruda 화면에서 실제 색을 읽어 --esp-* 로 넣어 씀 (어두운 테마도 따라감).
    '#' + EDITOR_ID + ' {',
    '  position: absolute; left: 0; top: 0; width: 100%; height: 100%; z-index: 30; display: flex; flex-direction: column;',
    '  background: var(--esp-bg, #fff); color: var(--esp-fg, #333); box-sizing: border-box;',
    '  padding-bottom: env(safe-area-inset-bottom);',
    '}',
    '#' + EDITOR_ID + ' .esp-head { flex: none; padding: 10px; font-size: 13px; line-height: 20px; background: var(--esp-dark, #f3f3f3); border-bottom: 1px solid var(--esp-border, #ccc); color: var(--esp-primary, #333); overflow: hidden; white-space: nowrap; text-overflow: ellipsis; }',
    // 입력칸 글자는 Elements 트리와 같은 크기로 보이게 함. 아이폰은 16px보다 작은 입력칸을 누르면 화면을 확대해 버려서
    // 글자 크기는 16px로 두고 입력칸 전체를 줄여 보이게 함 (--esp-ta-scale = 트리 글자 크기 ÷ 16, 보통 12px → 0.75)
    '#' + EDITOR_ID + ' .esp-ta-wrap { flex: 1; min-height: 0; position: relative; overflow: hidden; }',
    '#' + EDITOR_ID + ' textarea {',
    '  position: absolute; left: 0; top: 0; transform-origin: 0 0; transform: scale(var(--esp-ta-scale, .75));',
    '  width: calc(100% / var(--esp-ta-scale, .75)); height: calc(100% / var(--esp-ta-scale, .75));',
    '  box-sizing: border-box; margin: 0; padding: calc(8px / var(--esp-ta-scale, .75)) calc(10px / var(--esp-ta-scale, .75)); border: 0; border-radius: 0; outline: 0; resize: none;',
    '  font-family: var(--esp-mono, ui-monospace, SFMono-Regular, Menlo, Consolas, monospace); font-size: 16px; line-height: 1.3333; white-space: pre-wrap; word-break: break-all; overflow: auto;',
    '  background: var(--esp-bg, #fff); color: var(--esp-fg, #333); -webkit-appearance: none;',
    '}',
    '#' + EDITOR_ID + ' .esp-msg { flex: none; padding: 6px 10px; font-size: 12px; line-height: 16px; border-bottom: 1px solid var(--esp-border, #ccc); min-height: 16px; white-space: pre-wrap; }',
    '#' + EDITOR_ID + ' .esp-msg.esp-err { color: #e53935; }',
    '#' + EDITOR_ID + ' .esp-bar { flex: none; display: flex; gap: 6px; padding: 6px 10px; border-bottom: 1px solid var(--esp-border, #ccc); background: var(--esp-dark, #f3f3f3); }',
    '#' + EDITOR_ID + ' .esp-btn { flex: 1; padding: 8px 0; font-size: 14px; text-align: center; border: 1px solid var(--esp-border, #ccc); border-radius: 4px; cursor: pointer; color: var(--esp-fg, #333); background: var(--esp-bg, #fff); }',
    '#' + EDITOR_ID + ' .esp-btn:active { background: var(--esp-hi, #eaeaea); }',
    '#' + EDITOR_ID + ' .esp-btn.esp-primary { color: #fff; background: var(--esp-accent, #1a73e8); border-color: var(--esp-accent, #1a73e8); }',
    '#' + EDITOR_ID + ' .esp-btn.esp-off { opacity: .4; }',
    // 🔍 검색 — 툴바 아래 두 번째 줄로 열림 (✎ 등 기존 버튼은 그대로 쓸 수 있게)
    '#eruda-elements .esp-find.esp-on { color: var(--esp-accent, #1a73e8); }',
    '#eruda-elements .eruda-elements.esp-searching { padding-top: 80px !important; }',
    '#' + SEARCH_ID + ' {',
    '  position: absolute; left: 0; top: 40px; width: 100%; height: 40px; box-sizing: border-box; z-index: 5;',
    '  display: flex; align-items: center; gap: 2px; padding: 0 4px 0 8px; font-size: 14px;',
    '  background: var(--esp-dark, #f3f3f3); color: var(--esp-fg, #333); border-bottom: 1px solid var(--esp-border, #ccc);',
    '}',
    '#' + SEARCH_ID + ' input {',
    '  flex: 1; min-width: 0; height: 28px; box-sizing: border-box; margin: 0; padding: 0 8px; font-size: 16px;',
    '  border: 1px solid var(--esp-border, #ccc); border-radius: 4px; outline: 0; -webkit-appearance: none;',
    '  background: var(--esp-bg, #fff); color: var(--esp-fg, #333);',
    '}',
    '#' + SEARCH_ID + ' input:focus { border-color: var(--esp-accent, #1a73e8); }',
    // 입력칸 기본 지우기(✕)는 숨김 — 오른쪽 닫기 ✕와 헷갈리지 않게
    '#' + SEARCH_ID + ' input::-webkit-search-cancel-button, #' + SEARCH_ID + ' input::-webkit-search-decoration { -webkit-appearance: none; display: none; }',
    '#' + SEARCH_ID + ' .esp-count { flex: none; min-width: 44px; padding: 0 4px; font-size: 12px; text-align: center; white-space: nowrap; }',
    '#' + SEARCH_ID + ' .esp-count.esp-none { color: #e53935; }',
    '#' + SEARCH_ID + ' .esp-sbtn { flex: none; padding: 8px 9px; font-size: 14px; line-height: 16px; cursor: pointer; }',
    '#' + SEARCH_ID + ' .esp-sbtn:active { opacity: .5; }',
    '#' + SEARCH_ID + ' .esp-sbtn.esp-off { opacity: .3; }',
    '#' + SEARCH_ID + ', #' + SEARCH_ID + ' .esp-count, #' + SEARCH_ID + ' .esp-sbtn { -webkit-user-select: none !important; user-select: none !important; }',
    '#' + SEARCH_ID + ' input { -webkit-user-select: text !important; user-select: text !important; }',
    // 톱니 버튼 숨김 — 안 보이게만 하고 자리는 그대로 (탭하면 Eruda 열고 닫기, 길게 누르면 다시 보임)
    '.eruda-entry-btn { -webkit-touch-callout: none !important; }',
    '.eruda-entry-btn.esp-gear-hidden, .eruda-entry-btn.esp-gear-hidden:active, .eruda-entry-btn.esp-gear-hidden.eruda-active { opacity: 0 !important; }',
    // 숨긴 톱니가 잠깐 보이는 동안 — Eruda 원래 투명도(평소 .3, 누를 때 .8)로 되돌림, 나타나고 사라질 때는 Eruda의 .3초 전환 효과를 그대로 씀
    '.eruda-entry-btn.esp-gear-hidden.esp-gear-peek { opacity: .3 !important; }',
    '.eruda-entry-btn.esp-gear-hidden.esp-gear-peek:active, .eruda-entry-btn.esp-gear-hidden.esp-gear-peek.eruda-active { opacity: .8 !important; }',
    // 길게 누르기 진행 테두리 — 누르는 동안 톱니 둘레가 차오르고, 다 차는 순간 숨김/보이기가 바뀜
    // (시작 지연·채우는 시간은 --esp-ring-delay / --esp-ring-dur 로 LONG_PRESS_MS와 맞춤)
    '.eruda-entry-btn .esp-ring { position: absolute; left: -5px; top: -5px; width: 50px; height: 50px; overflow: visible; pointer-events: none; opacity: 0; }',
    '.eruda-entry-btn .esp-ring rect { fill: none; stroke: var(--esp-accent, #1a73e8); stroke-width: 3; stroke-linecap: round; stroke-dasharray: 100; stroke-dashoffset: 100; }',
    '.eruda-entry-btn.esp-holding .esp-ring { opacity: 1; transition: opacity 0s linear var(--esp-ring-delay, .15s); }',
    '.eruda-entry-btn.esp-holding .esp-ring rect { animation: esp-ring-fill var(--esp-ring-dur, .45s) linear var(--esp-ring-delay, .15s) forwards; }',
    '@keyframes esp-ring-fill { from { stroke-dashoffset: 100; } to { stroke-dashoffset: 0; } }',
    '.eruda-entry-btn.esp-hold-done .esp-ring { opacity: 1; }',
    '.eruda-entry-btn.esp-hold-done .esp-ring rect { stroke-dashoffset: 0; animation: none; }',
    // 바뀌는 순간 '톡' 커졌다 돌아오기
    '.eruda-entry-btn.esp-hold-pop { animation: esp-hold-pop .25s ease-out; }',
    '@keyframes esp-hold-pop { 0% { transform: scale(1); } 40% { transform: scale(1.18); } 100% { transform: scale(1); } }',
    // 바로가기 탭 — 색은 편집 창처럼 열 때 Eruda 화면에서 읽어 --esp-* 로 넣음
    '#' + SC_ID + ' {',
    '  position: absolute; left: 0; top: 0; width: 100%; height: 100%; box-sizing: border-box; overflow-y: auto; -webkit-overflow-scrolling: touch;',
    '  font-size: 13px; line-height: 18px; background: var(--esp-bg, #fff); color: var(--esp-fg, #333); padding-bottom: env(safe-area-inset-bottom);',
    '}',
    '#' + SC_ID + ' .esp-sc-bar { position: sticky; top: 0; z-index: 1; display: flex; gap: 6px; padding: 6px 10px; background: var(--esp-dark, #f3f3f3); border-bottom: 1px solid var(--esp-border, #ccc); }',
    '#' + SC_ID + ' .esp-sc-btn { flex: 1; padding: 8px 0; font-size: 14px; text-align: center; border: 1px solid var(--esp-border, #ccc); border-radius: 4px; cursor: pointer; color: var(--esp-fg, #333); background: var(--esp-bg, #fff); }',
    '#' + SC_ID + ' .esp-sc-btn.esp-primary { color: #fff; background: var(--esp-accent, #1a73e8); border-color: var(--esp-accent, #1a73e8); }',
    '#' + SC_ID + ' .esp-sc-btn.esp-off { opacity: .4; }',
    '#' + SC_ID + ' .esp-sc-msg { padding: 8px 10px; white-space: pre-wrap; border-bottom: 1px solid var(--esp-border, #ccc); }',
    '#' + SC_ID + ' .esp-sc-msg.esp-err { color: #e53935; }',
    '#' + SC_ID + ' .esp-sc-h { padding: 10px 10px 4px; font-weight: bold; }',
    '#' + SC_ID + ' .esp-sc-sub, #' + SC_ID + ' .esp-sc-none { font-weight: normal; opacity: .6; font-size: 12px; }',
    '#' + SC_ID + ' .esp-sc-none { padding: 0 10px 6px; }',
    '#' + SC_ID + ' .esp-sc-list { max-height: 30vh; overflow-y: auto; -webkit-overflow-scrolling: touch; margin: 0 10px; border: 1px solid var(--esp-border, #ccc); border-radius: 4px; }',
    '#' + SC_ID + ' .esp-sc-pick { display: flex; gap: 6px; align-items: baseline; padding: 7px 8px; border-bottom: 1px solid var(--esp-border, #ccc); cursor: pointer; white-space: nowrap; overflow: hidden; }',
    '#' + SC_ID + ' .esp-sc-pick:last-child { border-bottom: 0; }',
    '#' + SC_ID + ' .esp-sc-pick.esp-on { background: var(--esp-hi, #eaeaea); box-shadow: inset 3px 0 0 var(--esp-accent, #1a73e8); }',
    '#' + SC_ID + ' .esp-sc-pick span { opacity: .6; overflow: hidden; text-overflow: ellipsis; }',
    '#' + SC_ID + ' i { flex: none; font-style: normal; font-size: 11px; padding: 0 5px; border-radius: 3px; color: var(--esp-accent, #1a73e8); border: 1px solid var(--esp-accent, #1a73e8); }',
    '#' + SC_ID + ' .esp-sc-row { margin: 6px 10px; padding: 8px; border: 1px solid var(--esp-border, #ccc); border-radius: 4px; }',
    '#' + SC_ID + ' .esp-sc-row.esp-ok { border-color: #2e7d32; box-shadow: inset 3px 0 0 #2e7d32; }',
    '#' + SC_ID + ' .esp-sc-name { display: flex; flex-wrap: wrap; gap: 4px; align-items: center; }',
    '#' + SC_ID + ' .esp-sc-name em { font-style: normal; font-size: 12px; margin-left: auto; }',
    '#' + SC_ID + ' .esp-sc-url { margin: 6px 0; font-family: var(--esp-mono, ui-monospace, Menlo, monospace); font-size: 12px; word-break: break-all; opacity: .8; }',
    '#' + SC_ID + ' .esp-sc-url, #' + SC_ID + ' .esp-sc-tip { -webkit-user-select: text !important; user-select: text !important; -webkit-touch-callout: default !important; }',
    '#' + SC_ID + ' .esp-sc-btns { display: flex; gap: 6px; }',
    '#' + SC_ID + ' .esp-sc-btns span { flex: 1; padding: 6px 0; text-align: center; border: 1px solid var(--esp-border, #ccc); border-radius: 4px; cursor: pointer; }',
    '#' + SC_ID + ' .esp-sc-btns span:active, #' + SC_ID + ' .esp-sc-pick:active, #' + SC_ID + ' .esp-sc-btn:active { opacity: .6; }',
    '#' + SC_ID + ' .esp-sc-tip { margin: 10px; padding: 8px; font-size: 12px; opacity: .75; border-radius: 4px; background: var(--esp-dark, #f3f3f3); word-break: break-all; }',
    '#' + SC_ID + ' .esp-sc-ta { position: absolute; left: 0; bottom: 0; width: 1px; height: 1px; opacity: 0; border: 0; padding: 0; font-size: 16px; }',
    // 분석 탭 — 색은 바로가기 탭처럼 열 때 Eruda 화면에서 읽어 --esp-* 로 넣음
    '#' + AN_ID_CSS + ' {',
    '  position: absolute; left: 0; top: 0; width: 100%; height: 100%; box-sizing: border-box; overflow-y: auto; -webkit-overflow-scrolling: touch;',
    '  font-size: 13px; line-height: 18px; background: var(--esp-bg, #fff); color: var(--esp-fg, #333); padding-bottom: env(safe-area-inset-bottom);',
    '}',
    '#' + AN_ID_CSS + ' .esp-an-bar { position: sticky; top: 0; z-index: 1; display: flex; gap: 6px; padding: 6px 10px; background: var(--esp-dark, #f3f3f3); border-bottom: 1px solid var(--esp-border, #ccc); }',
    '#' + AN_ID_CSS + ' .esp-an-btn { flex: 1; padding: 8px 0; font-size: 14px; text-align: center; border: 1px solid var(--esp-border, #ccc); border-radius: 4px; cursor: pointer; color: var(--esp-fg, #333); background: var(--esp-bg, #fff); }',
    '#' + AN_ID_CSS + ' .esp-an-btn.esp-primary { color: #fff; background: var(--esp-accent, #1a73e8); border-color: var(--esp-accent, #1a73e8); }',
    '#' + AN_ID_CSS + ' .esp-an-btn.esp-off { opacity: .4; }',
    '#' + AN_ID_CSS + ' .esp-an-btn:active { opacity: .6; }',
    '#' + AN_ID_CSS + ' .esp-an-opt { display: flex; gap: 8px; align-items: center; padding: 6px 10px; border-bottom: 1px solid var(--esp-border, #ccc); }',
    '#' + AN_ID_CSS + ' .esp-an-opt input[type="search"] { flex: 1; min-width: 0; height: 32px; box-sizing: border-box; margin: 0; padding: 0 8px; font-size: 16px; border: 1px solid var(--esp-border, #ccc); border-radius: 4px; outline: 0; -webkit-appearance: none; background: var(--esp-bg, #fff); color: var(--esp-fg, #333); -webkit-user-select: text !important; user-select: text !important; }',
    '#' + AN_ID_CSS + ' .esp-an-opt input[type="search"]:focus { border-color: var(--esp-accent, #1a73e8); }',
    '#' + AN_ID_CSS + ' .esp-an-opt label { flex: none; font-size: 12px; white-space: nowrap; display: flex; align-items: center; gap: 3px; }',
    '#' + AN_ID_CSS + ' .esp-an-msg { padding: 8px 10px; white-space: pre-wrap; border-bottom: 1px solid var(--esp-border, #ccc); font-size: 12px; }',
    '#' + AN_ID_CSS + ' .esp-an-msg.esp-err { color: #e53935; }',
    '#' + AN_ID_CSS + ' .esp-an-out { margin: 0; padding: 8px 10px; white-space: pre-wrap; word-break: break-all; font-family: var(--esp-mono, ui-monospace, Menlo, monospace); font-size: 11px; line-height: 15px; -webkit-user-select: text !important; user-select: text !important; -webkit-touch-callout: default !important; }',
    '#' + AN_ID_CSS + ' .esp-an-out:empty { display: none; }',
    '#' + AN_ID_CSS + ' .esp-an-ta { position: absolute; left: 0; bottom: 0; width: 1px; height: 1px; opacity: 0; border: 0; padding: 0; font-size: 16px; }',
    // Console 탭 '모두 복사' 버튼: 거르기(깔때기) 아이콘 왼쪽. 거르기 글자 표시는 그만큼 왼쪽으로 옮김
    '#eruda-console .eruda-control .esp-cc { position: absolute; top: 10px; right: 62px; height: 20px; line-height: 18px; box-sizing: border-box;',
    '  padding: 0 6px; font-size: 12px; white-space: nowrap; border: 1px solid currentColor; border-radius: 4px; cursor: pointer;',
    '  -webkit-user-select: none; user-select: none; -webkit-touch-callout: none; }',
    '#eruda-console .eruda-control .esp-cc:active { opacity: .5; }',
    '#eruda-console .eruda-control .esp-cc.esp-ok { color: #2e9d5b; }',
    '#eruda-console .eruda-control .esp-cc.esp-err { color: #e53935; }',
    '#eruda-console .eruda-control[data-esp-cc] .eruda-filter-text { right: 154px; max-width: 76px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }',
    '#eruda-console .esp-cc-ta { position: absolute; left: 0; bottom: 0; width: 1px; height: 1px; opacity: 0; border: 0; padding: 0; font-size: 16px; }'
  ].join('\n');

  var st = {
    source: '-',        // Eruda를 누가 띄웠는지
    initError: '',      // 초기화 실패 사유
    applyCount: 0,      // 패치 스타일을 넣은 횟수(호스트가 새로 생길 때마다 +1)
    observing: false,
    lastEdit: '없음',   // 마지막 수정 결과
    editCount: 0
  };
  var undoStack = [];   // 수정 되돌리기용 (최근 20개)

  function log() {
    try { console.log.apply(console, [TAG].concat([].slice.call(arguments))); } catch (e) {}
  }

  function getEruda() {
    try { if (typeof eruda !== 'undefined' && eruda && typeof eruda.init === 'function') return eruda; } catch (e) {}
    try { if (window.eruda && typeof window.eruda.init === 'function') return window.eruda; } catch (e) {}
    return null;
  }

  function getHost() { return document.getElementById('eruda'); }
  function getRoot() { var h = getHost(); return h ? (h.shadowRoot || document) : null; }
  function q(sel) { var r = getRoot(); return r ? r.querySelector(sel) : null; }

  // ───── 1. 선택·복사: 스타일 삽입 ─────
  // Eruda 호스트(#eruda)의 shadowRoot(없으면 document.head)에 스타일 삽입.
  // DOM을 통해 넣기 때문에 Eruda가 다른 실행 환경(북마클릿 등)에서 떴어도 적용됨.
  function applyPatch() {
    var host = getHost();
    if (!host) return false;
    var root = host.shadowRoot || document.head || document.documentElement;
    if (!root.querySelector('#' + STYLE_ID)) {
      var style = document.createElement('style');
      style.id = STYLE_ID;
      style.textContent = CSS;
      root.appendChild(style);
      st.applyCount++;
    }
    addEditButtons();
    bindGear();
    fixIconFonts();
    fixConsoleLevels();
    addConsoleCopy();
    return true;
  }

  // ───── 2. 수정: ✎ 버튼 ─────
  function addEditButtons() {
    var bars = [
      ['main', q('#eruda-elements .eruda-elements > .eruda-control')],
      ['detail', q('#eruda-elements .eruda-detail > .eruda-control')]
    ];
    for (var i = 0; i < bars.length; i++) {
      var bar = bars[i][1];
      if (!bar || bar.querySelector('.esp-edit')) continue;
      var b = document.createElement('span');
      b.className = 'esp-edit';
      b.innerHTML = ICON_EDIT;
      b.title = '선택한 노드 수정';
      b.setAttribute('role', 'button');
      b.setAttribute('data-where', bars[i][0]);
      b.addEventListener('click', function (e) {
        e.stopPropagation();
        openEditor();
      });
      bar.appendChild(b);
    }
    // 🔍 버튼은 트리 쪽 막대에만
    var main = bars[0][1];
    if (main && !main.querySelector('.esp-find')) {
      var f = document.createElement('span');
      f.className = 'esp-find';
      f.title = 'Elements 검색';
      f.setAttribute('role', 'button');
      f.innerHTML = ICON_FIND;
      f.addEventListener('click', function (e) {
        e.stopPropagation();
        if (q('#' + SEARCH_ID)) closeSearch(); else openSearch();
      });
      main.appendChild(f);
    }
  }

  function hasEditButtons() {
    return {
      main: !!q('#eruda-elements .eruda-elements > .eruda-control .esp-edit'),
      detail: !!q('#eruda-elements .eruda-detail > .eruda-control .esp-edit'),
      find: !!q('#eruda-elements .eruda-elements > .eruda-control .esp-find')
    };
  }

  // Eruda가 지금 선택해 둔 노드 (Eruda 내부 값 — 같은 실행 환경일 때만 보임)
  function getCurNode() {
    var er = getEruda();
    if (!er) return { err: '이 실행 환경에서는 Eruda 내부에 접근할 수 없음 (LOAD_ERUDA=true로 쓰면 해결)' };
    var els;
    try { els = er.get('elements'); } catch (e) { return { err: 'Elements 도구를 못 찾음' }; }
    var n = els && els._curNode;
    if (!n) return { err: '선택된 노드가 없음 — 트리에서 노드를 먼저 누르세요' };
    if (!n.isConnected && n.ownerDocument && !n.ownerDocument.contains(n)) return { err: '선택된 노드가 이미 페이지에서 사라짐' };
    return { node: n, els: els };
  }

  function nodeLabel(n) {
    if (!n) return '-';
    if (n.nodeType === 1) {
      var s = '<' + n.localName;
      if (n.id) s += '#' + n.id;
      if (typeof n.className === 'string' && n.className.trim()) s += '.' + n.className.trim().split(/\s+/).slice(0, 3).join('.');
      return s + '>';
    }
    if (n.nodeType === 3) return '텍스트 "' + n.nodeValue.trim().slice(0, 20) + (n.nodeValue.trim().length > 20 ? '…' : '') + '"';
    if (n.nodeType === 8) return '주석';
    return n.nodeName;
  }

  // 이 노드를 통째로 바꾸면 Eruda나 페이지 뼈대가 날아가는 경우 → 여는 태그(속성)만 수정
  function isAttrOnly(n) {
    var host = getHost();
    return n === document.documentElement || n === document.head || n === document.body ||
      (host && n.contains && n.contains(host));
  }

  function startTag(el) {
    var s = '<' + el.localName;
    for (var i = 0; i < el.attributes.length; i++) {
      var a = el.attributes[i];
      s += ' ' + a.name + '="' + a.value.replace(/&/g, '&amp;').replace(/"/g, '&quot;') + '"';
    }
    return s + '>';
  }

  // 원래 자리와 같은 문맥(부모 태그·SVG 여부)에서 HTML을 해석. 스크립트는 실행되지 않음.
  function parseLike(old, html) {
    var p = old.parentNode;
    var ctx;
    if (p && p.nodeType === 1) {
      var ns = p.namespaceURI;
      var name = p.localName;
      // 사용자 정의 요소는 만들 때 생성자가 돌 수 있어서 div로 대신
      if (ns === 'http://www.w3.org/1999/xhtml' && (name.indexOf('-') >= 0 || name === 'template')) name = 'div';
      ctx = document.createElementNS(ns, name);
    } else {
      ctx = document.createElement('div');
    }
    ctx.innerHTML = html;
    return ctx;
  }

  function attrsOf(el) {
    var out = [];
    for (var i = 0; i < el.attributes.length; i++) {
      var a = el.attributes[i];
      out.push([a.namespaceURI, a.name, a.value]);
    }
    return out;
  }

  function setAttrs(el, list) {
    var keep = {};
    for (var i = 0; i < list.length; i++) keep[list[i][1]] = true;
    for (var j = el.attributes.length - 1; j >= 0; j--) {
      var a = el.attributes[j];
      if (!keep[a.name]) el.removeAttributeNode(a);
    }
    for (var k = 0; k < list.length; k++) {
      var it = list[k];
      if (el.getAttribute(it[1]) === it[2]) continue;
      if (it[0]) el.setAttributeNS(it[0], it[1], it[2]); else el.setAttribute(it[1], it[2]);
    }
  }

  function pushUndo(u) {
    undoStack.push(u);
    if (undoStack.length > 20) undoStack.shift();
  }

  // 수정 적용. 결과 { node, msg } 또는 { err }
  // beforeRemove(node): 노드를 페이지에서 빼기 직전에 호출 (Eruda 버그 회피용, moveSelectionOff 참고)
  function applyEdit(node, mode, text, beforeRemove) {
    if (mode === 'text') {
      var before = node.nodeValue;
      if (before === text) return { node: node, msg: '바뀐 내용 없음' };
      node.nodeValue = text;
      pushUndo({ kind: 'text', node: node, before: before });
      return { node: node, msg: '텍스트 수정됨' };
    }

    if (mode === 'attrs') {
      var m = /^\s*<\s*([^\s>\/]+)([\s\S]*?)\/?\s*>\s*$/.exec(text);
      if (!m) return { err: '여는 태그 하나만 적어 주세요. 예) <body class="a">' };
      if (m[1].toLowerCase() !== node.localName.toLowerCase()) return { err: '이 요소는 태그 이름을 바꿀 수 없음 (' + node.localName + ')' };
      var tpl = document.createElement('template');
      tpl.innerHTML = '<div' + m[2] + '></div>';
      var probe = tpl.content.firstElementChild;
      if (!probe) return { err: '속성을 해석하지 못함' };
      var prevA = attrsOf(node);
      setAttrs(node, attrsOf(probe));
      pushUndo({ kind: 'sync', el: node, attrs: prevA, children: null });
      return { node: node, msg: '속성 수정됨' };
    }

    // mode === 'html' : 요소 통째(outerHTML) 수정
    var src = text.replace(/^\s+|\s+$/g, '');
    if (!src) return { err: '내용이 비어 있음 — 노드를 지우려면 트리 위쪽의 ✕(삭제) 버튼을 쓰세요' };
    if (src === node.outerHTML) return { node: node, msg: '바뀐 내용 없음' };
    var ctx = parseLike(node, src);
    var parsed = [];
    for (var i = 0; i < ctx.childNodes.length; i++) parsed.push(ctx.childNodes[i]);
    if (!parsed.length) return { err: '해석 결과가 비어 있음 (이 자리에 올 수 없는 태그일 수 있음)' };

    var one = parsed.length === 1 && parsed[0].nodeType === 1 ? parsed[0] : null;
    if (one && one.namespaceURI === node.namespaceURI && one.localName === node.localName && node.localName !== 'template') {
      // 같은 태그면 요소는 그대로 두고 속성·내용만 바꿈 → 이 요소에 걸린 이벤트가 유지됨
      var undo = { kind: 'sync', el: node, attrs: attrsOf(node), children: null };
      setAttrs(node, attrsOf(one));
      if (node.innerHTML !== one.innerHTML) {
        undo.children = [];
        while (node.firstChild) undo.children.push(node.removeChild(node.firstChild));
        while (one.firstChild) node.appendChild(one.firstChild);
      }
      pushUndo(undo);
      return { node: node, msg: undo.children ? '속성·내용 수정됨 (안쪽 요소는 새로 만들어짐)' : '속성 수정됨' };
    }
    // 태그가 바뀌었거나 여러 개가 됨 → 통째로 교체
    var parent = node.parentNode;
    if (!parent) return { err: '부모가 없는 노드라 교체할 수 없음' };
    if (beforeRemove) beforeRemove(node);
    for (var j = 0; j < parsed.length; j++) parent.insertBefore(parsed[j], node);
    parent.removeChild(node);
    pushUndo({ kind: 'replace', old: node, added: parsed });
    var firstEl = null;
    for (var k = 0; k < parsed.length; k++) if (parsed[k].nodeType === 1) { firstEl = parsed[k]; break; }
    return { node: firstEl || parsed[0], msg: '요소를 새로 교체함 (' + parsed.length + '개 노드)' };
  }

  function undoLast(beforeRemove) {
    var u = undoStack.pop();
    if (!u) return { err: '되돌릴 수정이 없음' };
    try {
      if (u.kind === 'text') { u.node.nodeValue = u.before; return { node: u.node, msg: '되돌림 (텍스트)' }; }
      if (u.kind === 'sync') {
        setAttrs(u.el, u.attrs);
        if (u.children) {
          if (beforeRemove && u.el.firstChild) beforeRemove(u.el.firstChild); // 안쪽 노드가 선택돼 있어도 안전하게
          while (u.el.firstChild) u.el.removeChild(u.el.firstChild);
          for (var i = 0; i < u.children.length; i++) u.el.appendChild(u.children[i]);
        }
        return { node: u.el, msg: '되돌림 (원래 요소 그대로 복원)' };
      }
      if (u.kind === 'replace') {
        var anchor = null;
        for (var j = 0; j < u.added.length; j++) if (u.added[j].parentNode) { anchor = u.added[j]; break; }
        if (!anchor) return { err: '교체한 노드가 이미 페이지에 없어서 되돌릴 수 없음' };
        if (beforeRemove) beforeRemove(anchor);
        anchor.parentNode.insertBefore(u.old, anchor);
        for (var k = 0; k < u.added.length; k++) if (u.added[k].parentNode) u.added[k].parentNode.removeChild(u.added[k]);
        return { node: u.old, msg: '되돌림 (원래 요소 그대로 복원)' };
      }
    } catch (e) {
      return { err: '되돌리기 실패: ' + (e && e.message ? e.message : e) };
    }
    return { err: '알 수 없는 되돌리기 항목' };
  }

  function reselect(els, node) {
    try { if (els && node && node.nodeType === 1 && node.isConnected !== false && typeof els.select === 'function') els.select(node); } catch (e) {}
  }

  // Eruda 3.4.3 버그: 지금 선택된 노드가 페이지에서 빠지면 내부에서 없는 함수(e.set)를 불러 오류가 남.
  // → 빼기 전에 선택을 부모로 옮겨 둠. 새 노드 선택은 Eruda가 트리를 다시 그린 뒤(setTimeout)에 함.
  function moveSelectionOff(els) {
    return function (n) {
      var p = n && n.parentNode;
      while (p && p.nodeType !== 1) p = p.parentNode || p.host;
      if (p) reselect(els, p);
    };
  }

  function copyText(ta, text, done) {
    function fallback() {
      try {
        ta.focus();
        ta.setSelectionRange(0, ta.value.length); // iOS는 select()만으론 부족
        var ok = document.execCommand('copy');
        done(ok ? '복사됨' : '복사 실패 — 글자를 길게 눌러 직접 복사하세요');
      } catch (e) { done('복사 실패 — 글자를 길게 눌러 직접 복사하세요'); }
    }
    try {
      if (navigator.clipboard && navigator.clipboard.writeText && window.isSecureContext) {
        navigator.clipboard.writeText(text).then(function () { done('복사됨'); }, fallback);
        return;
      }
    } catch (e) {}
    fallback();
  }

  function themeColors() {
    function pick(sel, prop, fb) {
      var e = q(sel);
      var v = e ? getComputedStyle(e)[prop] : '';
      return (!v || v === 'transparent' || /rgba\([^)]*,\s*0\)$/.test(v)) ? fb : v;
    }
    var ctl = '#eruda-elements .eruda-elements > .eruda-control';
    return {
      '--esp-bg': pick('#eruda-elements .eruda-detail', 'backgroundColor', '#fff'),
      '--esp-fg': pick('#eruda-elements .eruda-detail', 'color', '#333'),
      '--esp-dark': pick(ctl, 'backgroundColor', '#f3f3f3'),
      '--esp-border': pick(ctl, 'borderBottomColor', '#ccc'),
      '--esp-primary': pick(ctl, 'color', '#333'),
      '--esp-accent': pick('.luna-tab-slider', 'backgroundColor', '#1a73e8'),
      '--esp-hi': pick('#eruda-elements .luna-dom-viewer-selection', 'backgroundColor', '#eaeaea'),
      // 수정 입력칸 글자 모양·크기를 Elements 트리와 똑같이
      '--esp-mono': pick('#eruda-elements .luna-dom-viewer', 'fontFamily', 'ui-monospace, SFMono-Regular, Menlo, Consolas, monospace'),
      '--esp-ta-scale': String(Math.min(1, (parseFloat(pick('#eruda-elements .luna-dom-viewer', 'fontSize', '12px')) || 12) / 16))
    };
  }

  function closeEditor() {
    var ed = q('#' + EDITOR_ID);
    if (ed && ed.parentNode) ed.parentNode.removeChild(ed);
  }

  function openEditor() {
    closeEditor();
    var panel = q('#eruda-elements');
    if (!panel) return;
    var cur = getCurNode();

    var ed = document.createElement('div');
    ed.id = EDITOR_ID;
    var tc = themeColors();
    for (var k in tc) ed.style.setProperty(k, tc[k]);
    var head = document.createElement('div');
    head.className = 'esp-head';
    var ta = document.createElement('textarea');
    ta.setAttribute('autocapitalize', 'off');
    ta.setAttribute('autocorrect', 'off');
    ta.setAttribute('autocomplete', 'off');
    ta.setAttribute('spellcheck', 'false');
    var msg = document.createElement('div');
    msg.className = 'esp-msg';
    var bar = document.createElement('div');
    bar.className = 'esp-bar';

    function btn(label, cls, fn) {
      var b = document.createElement('span');
      b.className = 'esp-btn' + (cls ? ' ' + cls : '');
      b.textContent = label;
      b.setAttribute('role', 'button');
      b.addEventListener('click', function (e) { e.stopPropagation(); fn(); });
      bar.appendChild(b);
      return b;
    }
    function say(t, isErr) {
      msg.textContent = t;
      msg.className = 'esp-msg' + (isErr ? ' esp-err' : '');
    }

    var node = cur.node, els = cur.els, mode = null;
    function load(n) {
      node = n;
      if (!n) { mode = null; ta.value = ''; ta.disabled = true; head.textContent = '수정할 노드 없음'; return; }
      ta.disabled = false;
      if (n.nodeType === 3 || n.nodeType === 8 || n.nodeType === 4) {
        mode = 'text'; ta.value = n.nodeValue;
        head.textContent = '✎ ' + nodeLabel(n) + ' — 글자 수정';
      } else if (n.nodeType === 1 && isAttrOnly(n)) {
        mode = 'attrs'; ta.value = startTag(n);
        head.textContent = '✎ ' + nodeLabel(n) + ' — 여는 태그(속성)만 수정 가능';
      } else if (n.nodeType === 1) {
        mode = 'html'; ta.value = n.outerHTML;
        head.textContent = '✎ ' + nodeLabel(n) + ' — HTML 수정';
      } else {
        mode = null; ta.value = ''; ta.disabled = true;
        head.textContent = '이 종류의 노드는 수정할 수 없음 (' + n.nodeName + ')';
      }
    }
    load(node);
    if (cur.err) say(cur.err, true);
    else if (mode === 'html') say('같은 태그면 요소는 유지하고 속성·내용만 바꿉니다. 태그를 바꾸면 통째로 교체됩니다.');
    else say('');

    var undoBtn;
    function refreshUndo() { undoBtn.className = 'esp-btn' + (undoStack.length ? '' : ' esp-off'); }
    function report(r, where) {
      if (r.err) { st.lastEdit = '❌ ' + where + ': ' + r.err; say(r.err, true); log(where + ' 실패:', r.err); return; }
      st.editCount++;
      st.lastEdit = '✅ ' + where + ': ' + r.msg + ' → ' + nodeLabel(r.node);
      var target = r.node;
      setTimeout(function () { reselect(els, target); }, 30);
      load(r.node);
      say(r.msg);
      refreshUndo();
    }

    btn('적용', 'esp-primary', function () {
      if (!node || !mode) { say(cur.err || '수정할 노드 없음', true); return; }
      var r;
      try { r = applyEdit(node, mode, ta.value, moveSelectionOff(els)); }
      catch (e) { r = { err: '적용 중 오류: ' + (e && e.message ? e.message : e) }; }
      report(r, '적용');
    });
    btn('복사', '', function () { copyText(ta, ta.value, function (t) { say(t, t.indexOf('실패') >= 0); }); });
    undoBtn = btn('되돌리기', '', function () { report(undoLast(moveSelectionOff(els)), '되돌리기'); });
    btn('닫기', '', closeEditor);
    refreshUndo();

    // 입력 중인 글자가 사이트 단축키(예: 동영상 사이트의 k, f)로 새지 않게 막음
    ['keydown', 'keyup', 'keypress'].forEach(function (t) {
      ta.addEventListener(t, function (e) {
        e.stopPropagation();
        if (t === 'keydown' && e.key === 'Escape') closeEditor();
        if (t === 'keydown' && e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); bar.firstChild.click(); }
      });
    });

    // 버튼은 위쪽에: 아이폰 키보드가 올라와도 가려지지 않고, Eruda 톱니 버튼과도 안 겹침
    ed.appendChild(head);
    ed.appendChild(bar);
    ed.appendChild(msg);
    var taWrap = document.createElement('div');
    taWrap.className = 'esp-ta-wrap';
    taWrap.appendChild(ta);
    ed.appendChild(taWrap);
    panel.appendChild(ed);
  }

  // ───── 3. 검색 ─────
  // Eruda 트리는 펼친 부분만 그려 두므로, 화면이 아니라 실제 페이지 DOM 전체를 뒤짐.
  // 찾는 대상: 태그·속성(예: class="btn"), 글자 내용, 주석, 그리고 CSS 선택자(예: #id, .cls, div > a)
  var srch = { q: '', list: [], idx: -1, capped: false, selector: false, last: '없음' };

  function openTagText(el) {
    var s = '<' + el.localName;
    for (var i = 0; i < el.attributes.length; i++) s += ' ' + el.attributes[i].name + '="' + el.attributes[i].value + '"';
    return s + '>';
  }

  function isErudaStyle(n) {
    return n.nodeType === 1 && n.localName === 'style' && n.parentNode === document.head &&
      /font-family:\s*eruda-icon|^\s*\.eruda-/.test(n.textContent || '');
  }

  // 한 요소가 아직 검색어에 맞는지 (수정 후 결과가 바뀌었는지 확인용)
  function stillMatches(el, query) {
    if (!el || !el.isConnected) return false;
    var ql = query.toLowerCase();
    try { if (el.matches(query)) return true; } catch (e) {}
    if (openTagText(el).toLowerCase().indexOf(ql) >= 0) return true;
    for (var c = el.firstChild; c; c = c.nextSibling) {
      if ((c.nodeType === 3 || c.nodeType === 8) && c.nodeValue && c.nodeValue.toLowerCase().indexOf(ql) >= 0) return true;
    }
    return false;
  }

  // Eruda는 노드를 선택하면 트리 줄로 포커스를 옮김 → 아이폰에선 검색 키보드가 닫혀 버림.
  // 검색으로 이동할 때만 그 순간 포커스 이동을 막음 (동기 실행 동안만, 바로 원래대로 복구)
  function selectKeepFocus(els, el) {
    var P = window.HTMLElement && HTMLElement.prototype;
    var orig = P && P.focus;
    try {
      if (P) P.focus = function () {};
      reselect(els, el);
    } finally {
      if (P) P.focus = orig;
    }
  }

  function findMatches(query) {
    var host = getHost();
    var ql = query.toLowerCase();
    var bySel = null;
    try { bySel = document.querySelectorAll(query); } catch (e) {} // 선택자가 아니면 그냥 글자로만 찾음
    var selSet = null;
    if (bySel && bySel.length) { selSet = new Set(); for (var s = 0; s < bySel.length; s++) selSet.add(bySel[s]); }

    var root = document.documentElement;
    var out = [], seen = new Set(), capped = false;
    var walker = document.createTreeWalker(root, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT | NodeFilter.SHOW_COMMENT, {
      acceptNode: function (n) {
        if (n === host) return NodeFilter.FILTER_REJECT; // Eruda 자체는 제외
        if (n.nodeType === 1 && n.classList && n.classList.contains('__chobitsu-hide__')) return NodeFilter.FILTER_REJECT;
        if (isErudaStyle(n)) return NodeFilter.FILTER_REJECT; // Eruda가 <head>에 넣는 아이콘 글꼴·강조 스타일
        return NodeFilter.FILTER_ACCEPT;
      }
    });
    for (var n = root; n; n = walker.nextNode()) {
      var hit = null;
      if (n.nodeType === 1) {
        if ((selSet && selSet.has(n)) || openTagText(n).toLowerCase().indexOf(ql) >= 0) hit = n;
      } else if (n.nodeValue && n.nodeValue.toLowerCase().indexOf(ql) >= 0) {
        hit = n.parentElement; // 글자가 맞으면 그 글자를 담은 요소로 이동
      }
      if (hit && !seen.has(hit)) {
        seen.add(hit);
        out.push(hit);
        if (out.length >= SEARCH_MAX) { capped = true; break; }
      }
    }
    // 글자 일치는 부모 요소로 바뀌어 순서가 섞일 수 있어서 문서 순서로 정렬
    out.sort(function (a, b) {
      return a === b ? 0 : (a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING ? -1 : 1);
    });
    return { list: out, capped: capped, selector: !!selSet };
  }

  // 선택된 줄이 보이도록 트리 스크롤 (페이지 자체는 안 움직이게 직접 계산)
  function scrollToSelected() {
    var item = q('#eruda-elements .luna-dom-viewer-selected');
    var box = q('#eruda-elements .eruda-dom-viewer-container');
    if (!item || !box) return;
    var ir = item.getBoundingClientRect(), br = box.getBoundingClientRect();
    if (ir.top < br.top + 8 || ir.bottom > br.bottom - 8) {
      box.scrollTop += (ir.top - br.top) - (br.height / 2) + (ir.height / 2);
    }
    if (ir.left < br.left || ir.left > br.right - 40) box.scrollLeft += ir.left - br.left - 20;
  }

  function closeSearch() {
    var bar = q('#' + SEARCH_ID);
    if (bar && bar.parentNode) bar.parentNode.removeChild(bar);
    var wrap = q('#eruda-elements .eruda-elements');
    if (wrap) wrap.classList.remove('esp-searching');
    var f = q('#eruda-elements .esp-find');
    if (f) f.classList.remove('esp-on');
  }

  function openSearch() {
    var wrap = q('#eruda-elements .eruda-elements');
    if (!wrap) return;
    closeSearch();
    var er = getEruda();
    var els = null;
    try { els = er && er.get('elements'); } catch (e) {}

    var bar = document.createElement('div');
    bar.id = SEARCH_ID;
    var tc = themeColors();
    for (var k in tc) bar.style.setProperty(k, tc[k]);
    var f = q('#eruda-elements .esp-find');
    if (f) { f.style.setProperty('--esp-accent', tc['--esp-accent']); f.classList.add('esp-on'); }

    var input = document.createElement('input');
    input.type = 'search';
    input.placeholder = '글자·속성·선택자 검색';
    input.setAttribute('enterkeyhint', 'search');
    input.setAttribute('autocapitalize', 'off');
    input.setAttribute('autocorrect', 'off');
    input.setAttribute('autocomplete', 'off');
    input.setAttribute('spellcheck', 'false');
    input.value = srch.q;
    var count = document.createElement('span');
    count.className = 'esp-count';

    function sbtn(label, title, fn, keepFocus) {
      var b = document.createElement('span');
      b.className = 'esp-sbtn';
      b.textContent = label;
      b.title = title;
      b.setAttribute('role', 'button');
      if (keepFocus) {
        // ▲▼를 눌러도 입력칸 포커스가 안 빠지게 → 아이폰 키보드가 내려갔다 올라오지 않음
        // (touchend를 막으면 뒤따르는 click이 안 생기므로 여기서 바로 실행)
        b.addEventListener('mousedown', function (e) { e.preventDefault(); });
        b.addEventListener('touchend', function (e) { if (e.cancelable) { e.preventDefault(); e.stopPropagation(); fn(); } });
      }
      b.addEventListener('click', function (e) { e.stopPropagation(); fn(); });
      bar.appendChild(b);
      return b;
    }

    function showCount() { // 검색 결과 수(예: 2/5) 표시
      var n = srch.list.length;
      if (!els) { count.textContent = '사용 불가'; count.className = 'esp-count esp-none'; }
      else if (!srch.q) { count.textContent = ''; count.className = 'esp-count'; }
      else if (!n) { count.textContent = '0건'; count.className = 'esp-count esp-none'; }
      else { count.textContent = (srch.idx + 1) + '/' + n + (srch.capped ? '+' : ''); count.className = 'esp-count'; }
      prev.className = next.className = 'esp-sbtn' + (n > 1 ? '' : ' esp-off');
    }

    function run(noJump) {
      srch.q = input.value.trim();
      srch.idx = -1;
      if (!srch.q || !els) { srch.list = []; showCount(); return; }
      var t0 = Date.now(), r;
      try { r = findMatches(srch.q); } catch (e) { r = { list: [], capped: false, selector: false }; log('검색 오류', e); }
      srch.list = r.list; srch.capped = r.capped; srch.selector = r.selector;
      srch.last = '"' + srch.q + '" → ' + r.list.length + (r.capped ? '+' : '') + '건' + (r.selector ? ' (선택자 포함)' : '') + ', ' + (Date.now() - t0) + 'ms';
      if (srch.list.length && !noJump) go(1); else showCount();
    }

    function go(delta) {
      if (!els) { showCount(); return; }
      if (!srch.list.length) { if (input.value.trim()) run(); return; }
      // 수정·삭제로 결과가 바뀌었으면 다시 검색하고, 지금 위치 바로 다음(이전) 결과부터 이어감
      for (var v = 0; v < srch.list.length; v++) {
        if (stillMatches(srch.list[v], srch.q)) continue;
        var from = srch.list[srch.idx], keep = srch.idx;
        run(true);
        var L = srch.list;
        if (!L.length) return;
        var pos = -1, i;
        if (from && from.isConnected) {
          if (delta > 0) {
            for (i = 0; i < L.length; i++) if (L[i] !== from && (from.compareDocumentPosition(L[i]) & Node.DOCUMENT_POSITION_FOLLOWING)) { pos = i; break; }
            if (pos < 0) pos = 0;
          } else {
            for (i = L.length - 1; i >= 0; i--) if (L[i] !== from && (from.compareDocumentPosition(L[i]) & Node.DOCUMENT_POSITION_PRECEDING)) { pos = i; break; }
            if (pos < 0) pos = L.length - 1;
          }
        } else { // 지금 결과가 지워졌으면: ▼는 그 자리를 채운 다음 결과, ▲는 바로 앞 결과
          pos = delta > 0 ? Math.min(Math.max(keep, 0), L.length - 1) : (Math.max(keep, 0) - 1 + L.length) % L.length;
        }
        srch.idx = pos - delta; // 아래에서 delta만큼 움직이면 pos에 도착
        break;
      }
      var n = srch.list.length;
      srch.idx = ((srch.idx + delta) % n + n) % n;
      var el = srch.list[srch.idx];
      selectKeepFocus(els, el);
      showCount();
      setTimeout(scrollToSelected, 30);
    }

    var timer = null;
    input.addEventListener('input', function () {
      clearTimeout(timer);
      timer = setTimeout(run, 300); // 글자 칠 때마다 바로 뒤지지 않고 잠깐 멈추면 검색
    });
    ['keydown', 'keyup', 'keypress'].forEach(function (t) {
      input.addEventListener(t, function (e) {
        e.stopPropagation(); // 사이트 단축키로 새지 않게
        if (t !== 'keydown') return;
        if (e.key === 'Enter') {
          e.preventDefault();
          if (srch.q !== input.value.trim()) { clearTimeout(timer); run(); }
          else go(e.shiftKey ? -1 : 1);
        } else if (e.key === 'Escape') {
          closeSearch();
        }
      });
    });

    bar.appendChild(input);
    bar.appendChild(count);
    var prev = sbtn('▲', '이전', function () { go(-1); }, true);
    var next = sbtn('▼', '다음', function () { go(1); }, true);
    sbtn('✕', '검색 닫기', closeSearch);

    wrap.appendChild(bar);
    wrap.classList.add('esp-searching');
    showCount();
    if (!els) count.title = '이 실행 환경에서는 Eruda 내부에 접근할 수 없음 (LOAD_ERUDA=true로 쓰면 해결)';
    try { input.focus(); } catch (e) {}
    if (srch.q && els) run(); // 다시 열면 이전 검색어로 바로 검색
  }

  // ───── 4. 톱니 버튼 길게 눌러 숨기기 ─────
  var gear = { hidden: false, bound: null, pressing: false, lastTouchEnd: 0, toggles: 0, peeks: 0, clickBlock: '-' };
  var peekTimer = null;

  function setGearHidden(h) {
    gear.hidden = !!h;
    clearTimeout(peekTimer);
    var btn = q('.eruda-entry-btn');
    if (btn) {
      btn.classList.toggle('esp-gear-hidden', gear.hidden);
      btn.classList.remove('esp-gear-peek');
    }
  }

  // 숨긴 톱니: 화면을 건드리면(탭·스크롤 등) 잠깐 보였다가 저절로 다시 사라짐
  // → 숨긴 위치를 잊어도 되고, 아무것도 안 건드리는 스크린샷 순간에는 안 보임
  function peekGear(e) {
    if (!gear.hidden || gear.pressing) return; // 톱니를 누르고 있는 동안(길게 눌러 숨기는 중 등)은 손 떨림으로 다시 보이지 않게
    if (e && e.isTrusted === false) return; // 사이트 스크립트가 만든 가짜 이벤트는 무시
    if (e && e.type === 'mousedown' && Date.now() - gear.lastTouchEnd < 1000) return; // 손가락을 뗀 직후 브라우저가 덧붙이는 마우스 이벤트(같은 터치)
    var btn = gear.bound;
    if (!btn || !btn.isConnected) return;
    if (!btn.classList.contains('esp-gear-peek')) { btn.classList.add('esp-gear-peek'); gear.peeks++; }
    clearTimeout(peekTimer);
    peekTimer = setTimeout(function () { btn.classList.remove('esp-gear-peek'); }, PEEK_MS);
  }
  // 사람이 직접 건드린 것만 셈 (손가락·마우스·휠·키보드). 'scroll' 이벤트는 쓰지 않음 —
  // 사이트가 저절로 넘기는 슬라이드 등에서도 생겨서, 아무것도 안 건드려도 톱니가 보이게 되기 때문
  // capture: 페이지가 이벤트를 막아도 먼저 받음 / passive: 스크롤을 늦추지 않음
  ['touchstart', 'touchmove', 'pointerdown', 'mousedown', 'wheel', 'keydown'].forEach(function (t) {
    window.addEventListener(t, peekGear, { capture: true, passive: true });
  });
  ['touchend', 'touchcancel', 'mouseup'].forEach(function (t) {
    window.addEventListener(t, function () {
      gear.pressing = false;
      if (t !== 'mouseup') gear.lastTouchEnd = Date.now();
    }, { capture: true, passive: true });
  });

  function toggleGear() {
    setGearHidden(!gear.hidden);
    gear.toggles++;
    log('톱니 버튼 ' + (gear.hidden ? '숨김' : '보임'));
    return gear.hidden;
  }

  function bindGear() {
    var btn = q('.eruda-entry-btn');
    if (!btn || btn === gear.bound) return;
    // 다른 쪽(북마클릿·다른 실행 환경의 이 스크립트)이 이미 맡았으면 겹쳐 달지 않음 → 길게 누르기가 두 번 처리되지 않게
    if (btn.getAttribute('data-esp-gear')) return;
    btn.setAttribute('data-esp-gear', VERSION);
    gear.bound = btn;
    if (gear.hidden) btn.classList.add('esp-gear-hidden'); // Eruda를 껐다 켜도 숨김 유지

    // 길게 누르기 진행 테두리 (톱니와 같은 둥근 네모, 둘레를 100으로 잡아 채움)
    var SVGNS = 'http://www.w3.org/2000/svg';
    var ring = document.createElementNS(SVGNS, 'svg');
    ring.setAttribute('class', 'esp-ring');
    ring.setAttribute('viewBox', '0 0 50 50');
    var edge = document.createElementNS(SVGNS, 'rect');
    edge.setAttribute('x', '2'); edge.setAttribute('y', '2');
    edge.setAttribute('width', '46'); edge.setAttribute('height', '46');
    edge.setAttribute('rx', '13'); edge.setAttribute('pathLength', '100');
    ring.appendChild(edge);
    btn.appendChild(ring);
    btn.style.setProperty('--esp-ring-delay', RING_DELAY_MS + 'ms');
    btn.style.setProperty('--esp-ring-dur', (LONG_PRESS_MS - RING_DELAY_MS) + 'ms');
    btn.style.setProperty('--esp-accent', themeColors()['--esp-accent']);

    var timer = null, sx = 0, sy = 0, popTimer = null;
    function ringOff() { btn.classList.remove('esp-holding', 'esp-hold-done'); }
    function pop() {
      clearTimeout(popTimer);
      btn.classList.remove('esp-hold-pop');
      void btn.offsetWidth; // 효과를 처음부터 다시 재생
      btn.classList.add('esp-hold-pop');
      popTimer = setTimeout(function () { btn.classList.remove('esp-hold-pop'); }, 300);
    }
    function pt(e) {
      var t = (e.touches && e.touches[0]) || (e.changedTouches && e.changedTouches[0]) || e;
      return [t.clientX, t.clientY];
    }
    function stop() {
      clearTimeout(timer);
      timer = null;
      ringOff(); // 손을 떼거나 끌기 시작하면 테두리 지움
      document.removeEventListener('touchmove', move, true);
      document.removeEventListener('mousemove', move, true);
      document.removeEventListener('touchend', stop, true);
      document.removeEventListener('touchcancel', stop, true);
      document.removeEventListener('mouseup', stop, true);
    }
    function move(e) {
      var p = pt(e);
      if (Math.abs(p[0] - sx) > 8 || Math.abs(p[1] - sy) > 8) stop(); // 끌어서 옮기는 중이면 취소
    }
    function start(e) {
      if (e.type === 'mousedown' && (e.button !== 0 || timer)) return;
      gear.pressing = true; // 숨긴 톱니라면 누르는 순간(touchstart)에는 이미 잠깐 보이기가 처리된 뒤
      stop();
      var p = pt(e);
      sx = p[0]; sy = p[1];
      document.addEventListener('touchmove', move, true);
      document.addEventListener('mousemove', move, true);
      document.addEventListener('touchend', stop, true);
      document.addEventListener('touchcancel', stop, true);
      document.addEventListener('mouseup', stop, true);
      void btn.offsetWidth; // 테두리 채우기를 처음부터 다시 재생
      btn.classList.add('esp-holding');
      timer = setTimeout(function () {
        timer = null;
        btn.classList.remove('esp-holding');
        btn.classList.add('esp-hold-done'); // 다 찬 테두리는 손을 뗄 때까지 유지 → "이제 떼도 됨"
        toggleGear();
        pop();
        // 손을 뗄 때 Eruda가 '탭'으로 알아듣고 창을 열고 닫지 않게
        var er = getEruda();
        try {
          if (er && er._entryBtn) { er._entryBtn._isClick = false; gear.clickBlock = '가능'; }
          else gear.clickBlock = '불가 (다른 실행 환경 — 길게 누르면 창도 같이 열리고 닫힘)';
        } catch (x) { gear.clickBlock = '불가'; }
      }, LONG_PRESS_MS);
    }
    btn.addEventListener('touchstart', start, { passive: true });
    btn.addEventListener('mousedown', start);
  }

  // ───── 6. 아이콘 글꼴 살리기 ─────
  // Eruda 아이콘(톱니·휴지통·화살표 등)은 data: 주소로 넣은 글꼴로 그림. GitHub처럼 보안 정책(CSP)이
  // 글꼴 주소를 제한하는 사이트에선 이 글꼴이 막혀 아이콘이 네모로 보임.
  // → 막힌 글꼴만, 같은 글꼴 데이터를 브라우저에 직접 넘겨 등록(FontFace) — 주소로 불러오는 게 아니라 CSP에 안 걸림
  var fonts = { host: null, checked: {}, blocked: 0, fixed: 0, failed: 0 };
  var FONT_RE = /@font-face\s*\{[^}]*?font-family:\s*['"]?([\w-]+)['"]?[^}]*?url\(\s*['"]?data:[^,]*?;base64,([A-Za-z0-9+\/=]+)/g;

  function addFontData(family, b64, wasBlocked) {
    try {
      var bin = atob(b64), bytes = new Uint8Array(bin.length);
      for (var i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
      var face = new FontFace(family, bytes.buffer);
      face.load().then(function () { document.fonts.add(face); if (wasBlocked) fonts.fixed++; }, function () { fonts.failed++; });
    } catch (e) { fonts.failed++; }
  }

  function checkFont(family, b64) {
    if (fonts.checked[family] || !/^(eruda|luna)-/.test(family)) return; // Eruda 글꼴만, 한 번씩
    fonts.checked[family] = true;
    document.fonts.load('16px "' + family + '"').then(function (list) {
      for (var i = 0; i < list.length; i++) if (list[i].status === 'loaded') return; // 정상
      addFontData(family, b64, false); // 페이지 쪽에 등록이 안 된 글꼴(Shadow DOM 안에만 선언된 것) — 똑같은 글꼴을 등록만 함
    }, function () {
      fonts.blocked++; // 보안 정책(CSP)에 막힘
      addFontData(family, b64, true);
    });
  }

  function fixIconFonts() {
    var host = getHost();
    if (!host || host === fonts.host || !document.fonts || typeof FontFace === 'undefined' || typeof atob === 'undefined') return;
    fonts.host = host;
    var styles = [].slice.call(document.querySelectorAll('style'));
    if (host.shadowRoot) styles = styles.concat([].slice.call(host.shadowRoot.querySelectorAll('style')));
    for (var i = 0; i < styles.length; i++) {
      var t = styles[i].textContent || '', m;
      if (t.indexOf('@font-face') < 0) continue;
      FONT_RE.lastIndex = 0;
      while ((m = FONT_RE.exec(t))) checkFont(m[1], m[2]);
    }
  }

  // ───── 7. Console 탭 All/Info/Warning/Error 음영 고치기 ─────
  // Eruda 3.4.3 버그: 버튼을 누르면 거르기는 되는데, 내부에서 고른 단계를 목록(['error'])으로 넘기고
  // 음영 처리는 글자('error')로 비교해서 늘 All에만 음영이 남음 → 누른 버튼으로 음영을 옮김
  function fixConsoleLevels() {
    var bar = q('#eruda-console .eruda-control');
    if (!bar || bar.getAttribute('data-esp-level')) return; // 막대마다 한 번만 (다른 실행 환경의 이 스크립트와도 겹치지 않게)
    bar.setAttribute('data-esp-level', VERSION);
    bar.addEventListener('click', function (e) {
      var btn = e.target && e.target.closest ? e.target.closest('.eruda-level') : null;
      if (!btn || !bar.contains(btn)) return;
      setTimeout(function () { // Eruda가 음영을 (잘못) 바꾼 다음에 바로잡음
        var all = bar.querySelectorAll('.eruda-level');
        for (var i = 0; i < all.length; i++) all[i].classList.toggle('eruda-active', all[i] === btn);
      }, 0);
    });
  }

  // ───── 7-1. Console 탭 '모두 복사' 버튼 ─────
  // Eruda의 복사 버튼(맨 오른쪽)은 고른 줄 하나만 복사함 → 로그 전체를 한 번에 복사하는 버튼을 더함.
  //  - Eruda는 화면에 보이는 줄만 그려 두므로 화면 글자가 아니라 Eruda 내부 로그 목록에서 읽음
  //  - 화면 표시는 긴 문자열을 5,000자에서 자르므로, 문자열·객체는 원래 값에서 다시 만듦
  //  - All/Info/Warning/Error와 거르기 글자는 그대로 따름(지금 목록에 나올 줄만). 접힌 그룹 안의 줄은 포함
  // 내부 목록은 Eruda와 같은 실행 환경에서만 보이므로, 그 쪽 스크립트만 버튼을 붙임
  var CC_MAX = 2000000;   // 복사 글자 수 상한
  var CC_ARG_MAX = 200000; // 객체 하나를 글로 만들 때 상한
  var cc = { state: '아직', bar: null, copies: 0, last: '없음' };

  function ccLogger(bar) {
    var er = getEruda(), con = null;
    try { con = er && er.get('console'); } catch (e) {}
    if (!con || !con._logger || !Array.isArray(con._logger.logs)) return null;
    // 이 막대가 이 실행 환경의 Eruda 것인지 (북마클릿·유저스크립트가 따로 떴을 때 구분)
    var ctl = con._$control && con._$control[0];
    if (ctl && ctl !== bar) return null;
    return con._logger;
  }

  function addConsoleCopy() {
    var bar = q('#eruda-console .eruda-control');
    if (!bar) return;
    if (bar.getAttribute('data-esp-cc')) { if (cc.bar !== bar) cc.state = '다른 쪽 스크립트가 담당'; return; }
    if (!ccLogger(bar)) { cc.state = '이 실행 환경에선 로그 목록이 안 보임 (다른 쪽 스크립트를 기다림)'; return; }
    bar.setAttribute('data-esp-cc', VERSION);
    var b = document.createElement('span');
    b.className = 'esp-cc';
    b.textContent = '모두 복사';
    b.title = '지금 목록에 나오는 로그 전체를 복사';
    b.setAttribute('role', 'button');
    var timer = 0;
    function show(t, cls) {
      clearTimeout(timer);
      b.textContent = t;
      b.className = 'esp-cc' + (cls ? ' ' + cls : '');
      timer = setTimeout(function () { b.textContent = '모두 복사'; b.className = 'esp-cc'; }, 2000);
    }
    b.addEventListener('click', function (e) {
      e.stopPropagation();
      var lg = ccLogger(bar), r;
      if (!lg) { show('읽기 실패', 'esp-err'); cc.last = '실패: 로그 목록을 못 읽음'; return; }
      try { r = ccText(lg); } catch (x) { show('복사 실패', 'esp-err'); cc.last = '실패: ' + (x && x.message || x); return; }
      if (!r.count) { show('로그 없음'); cc.last = '로그 없음'; return; }
      var panel = q('#eruda-console') || bar.parentNode;
      var ta = panel.querySelector('.esp-cc-ta');
      if (!ta) {
        ta = document.createElement('textarea');
        ta.className = 'esp-cc-ta';
        ta.readOnly = true;
        ta.setAttribute('tabindex', '-1');
        ta.setAttribute('aria-hidden', 'true');
        panel.appendChild(ta);
      }
      ta.value = r.text;
      copyText(ta, r.text, function (t) {
        try { ta.blur(); } catch (x) {}
        var ok = t === '복사됨';
        cc.copies += ok ? 1 : 0;
        cc.last = ok ? (r.count + '줄, ' + r.text.length.toLocaleString() + '자' + (r.cut ? ' (상한에서 자름)' : '')) : t;
        show(ok ? '✓ 복사했어요' : '복사 실패', ok ? 'esp-ok' : 'esp-err');
        if (!ok) log('모두 복사 실패: ' + t);
      });
    });
    bar.appendChild(b);
    cc.bar = bar;
    cc.state = '붙음';
  }

  // 로그 목록 → 글
  function ccText(lg) {
    var logs = lg.logs.filter(function (l) {
      try { return typeof lg.filterLog === 'function' ? lg.filterLog(l) : true; } catch (e) { return true; }
    });
    var out = [], len = 0, cut = false;
    for (var i = 0; i < logs.length; i++) {
      var line = ccLine(logs[i]);
      if (len + line.length > CC_MAX) { out.push('… (' + (logs.length - i) + '줄 더 있음 — 글자 수 상한에서 자름)'); cut = true; break; }
      out.push(line);
      len += line.length + 1;
    }
    return { text: out.join('\n'), count: logs.length, cut: cut };
  }

  var CC_MARK = { input: '> ', output: '< ', error: '[error] ', warn: '[warn] ', info: '[info] ', debug: '[debug] ' };

  function ccLine(l) {
    var body;
    try { body = ccBody(l); } catch (e) { body = null; }
    if (body == null) { try { body = l.text(); } catch (e) { body = ''; } }
    var depth = 0;
    try { depth = (l.group && l.group.indentLevel) || 0; } catch (e) {}
    var pad = new Array(depth + 1).join('  ');
    var mark = CC_MARK[l.type] || '';
    return pad + mark + String(body).replace(/\n/g, '\n' + pad + (mark ? new Array(mark.length + 1).join(' ') : ''));
  }

  // 원래 값에서 글 만들기. 못 만들면 null → Eruda 화면 글자(l.text())를 씀
  function ccBody(l) {
    var a = l.args;
    if (!a || !a.length) return null;
    if (l.type === 'input') return String(a[0]);
    // console.log('%c글자', 'color:red') 같은 서식 문자열은 Eruda가 정리한 글자를 씀
    if (l.type !== 'output' && typeof a[0] === 'string' && /%[sdifoOcj]/.test(a[0]) && a.length > 1) return null;
    var parts = [];
    for (var i = 0; i < a.length; i++) parts.push(ccVal(a[i]));
    return parts.join(' ');
  }

  function ccVal(v) {
    if (typeof v === 'string') return v;
    if (v === null || typeof v !== 'object' && typeof v !== 'function') return String(v);
    if (typeof v === 'function') return ccFn(v);
    if (v instanceof Error || (v && typeof v.stack === 'string' && typeof v.message === 'string')) return v.stack && v.stack.indexOf(v.message) >= 0 ? v.stack : String(v) + (v.stack ? '\n' + v.stack : '');
    if (typeof Node !== 'undefined' && v instanceof Node) return v.nodeType === 1 ? v.outerHTML.slice(0, 2000) + (v.outerHTML.length > 2000 ? '…' : '') : nodeLabel(v);
    return ccJson(v);
  }

  function ccFn(f) {
    var s = '';
    try { s = Function.prototype.toString.call(f); } catch (e) {}
    return s.length > 300 ? s.slice(0, 300) + '…' : (s || 'function');
  }

  // 객체 → JSON 비슷한 글 (순환 참조·깊이·개수 제한, 함수·노드는 이름만)
  function ccJson(root) {
    var seen = [], total = 0, ARR_MAX = 200, KEY_MAX = 200, DEPTH = 6;
    function ind(n) { return new Array(n + 1).join('  '); }
    function go(v, d) {
      if (total > CC_ARG_MAX) return '…';
      if (v === null) return 'null';
      var t = typeof v;
      if (t === 'string') { total += v.length; return JSON.stringify(v); }
      if (t === 'number' || t === 'boolean') return String(v);
      if (t === 'undefined') return 'undefined';
      if (t === 'bigint') return String(v) + 'n';
      if (t === 'symbol') return String(v);
      if (t === 'function') return 'ƒ ' + (v.name || '(익명)') + '()';
      if (typeof Node !== 'undefined' && v instanceof Node) return nodeLabel(v);
      if (v instanceof Error) return JSON.stringify(String(v));
      if (v instanceof Date) return JSON.stringify(isNaN(v) ? 'Invalid Date' : v.toISOString());
      if (v instanceof RegExp) return String(v);
      if (seen.indexOf(v) >= 0) return '"[순환 참조]"';
      if (d >= DEPTH) return Array.isArray(v) ? '[…]' : '{…}';
      seen.push(v);
      var res, items = [];
      try {
        if (Array.isArray(v) || (typeof ArrayBuffer !== 'undefined' && ArrayBuffer.isView && ArrayBuffer.isView(v) && typeof v.length === 'number')) {
          for (var i = 0; i < v.length && i < ARR_MAX; i++) items.push(ind(d + 1) + go(v[i], d + 1));
          if (v.length > ARR_MAX) items.push(ind(d + 1) + '… (' + (v.length - ARR_MAX) + '개 더)');
          res = items.length ? '[\n' + items.join(',\n') + '\n' + ind(d) + ']' : '[]';
        } else {
          var src = v, keys;
          if (typeof Map !== 'undefined' && v instanceof Map) { src = {}; keys = []; v.forEach(function (val, k) { var kk = typeof k === 'string' ? k : String(k); keys.push(kk); src[kk] = val; }); }
          else if (typeof Set !== 'undefined' && v instanceof Set) { var arr = []; v.forEach(function (x) { arr.push(x); }); seen.pop(); return go(arr, d); }
          else keys = Object.keys(v);
          for (var k = 0; k < keys.length && k < KEY_MAX; k++) {
            var val;
            try { val = src[keys[k]]; } catch (e) { val = '[읽기 오류]'; }
            items.push(ind(d + 1) + JSON.stringify(keys[k]) + ': ' + go(val, d + 1));
          }
          if (keys.length > KEY_MAX) items.push(ind(d + 1) + '… (' + (keys.length - KEY_MAX) + '개 더)');
          res = items.length ? '{\n' + items.join(',\n') + '\n' + ind(d) + '}' : '{}';
        }
      } finally { seen.pop(); }
      return res;
    }
    return go(root, 0);
  }

  // ───── 8. 바로가기 탭: 페이지 안의 특정 칸으로 바로 가는 주소 찾기 ─────
  // 링크로는 안 보이고 페이지 코드(JS) 안에만 있는 '이동용 주소'를 찾아 줌.
  //  ① 이동할 칸: id가 붙은 큰 요소(섹션 등). 탭 메뉴 속 칸은 그 메뉴를 먼저 눌러야 생김
  //  ② 주소 후보: 페이지가 불러온 JS 파일을 다시 받아서, 주소에서 값을 읽는 코드와 이동용으로 보이는 이름을 골라 ?이름=id 로 조합
  //  ③ 자동 시험: 후보 주소를 보이지 않는 창(iframe)에 띄워 보고, 그 칸이 화면 위쪽으로 오는지 확인
  // 한계: 이름이 이동과 관계없는 단어거나, 파라미터 여러 개를 같이 써야 하거나, 아직 안 불러온 JS에 있으면 못 찾을 수 있음
  var SC_NAME = '바로가기';
  var SC_MAX_FILE = 6 * 1024 * 1024; // 이보다 큰 JS는 건너뜀
  var SC_SHOW_MAX = 12;              // 주소 후보는 점수 높은 순으로 이만큼만 보임
  var SC_TEST_MAX = 8;               // 자동 시험은 후보 위에서부터 이만큼까지
  var SC_TEST_MS = 9000;             // 주소 하나를 시험할 때 최대 대기
  // 이동용으로 보이는 이름 (점수 더함) — 강한 단어는 더 많이
  var SC_NAV_STRONG_RE = /anchor|section|jump|goto|scrollto|moveto/i;
  var SC_NAV_RE = /scroll|move|focus|target|tab|menu|pos|^id$/i;
  // 이 단어가 들어간 문자열은 변수에 숨겨 둔 파라미터 이름일 수 있어서 따로 모음 (예: "eventAnchor")
  var SC_KEY_RE = /["'`]([a-z][\w$]{0,30}(?:[Aa]nchor|[Ss]ection|[Jj]ump|[Gg]o[Tt]o|[Ss]croll[Tt]o|[Mm]ove[Tt]o)[\w$]{0,30})["'`]/g;
  // 위에 걸리지만 주소 파라미터가 아닌 것 (화면 부품·브라우저 기능 이름)
  var SC_NOISE_RE = /^(anchor(El|Els|Origin|Position|Reference|Point|s|Ref|Node)?|offsetAnchor|scroll(Top|Left|Height|Width|X|Y|IntoView(IfNeeded)?|To|By|Behavior|bar\w*|end|snap\w*|Margin\w*|Padding\w*|ing|Restoration|Timeline|able|Container|Ref|Lock)?|onscroll\w*|query(Key|Hash|Fn|Client|Cache)|state|options|meta|data|status|error|observers|promise|gcTime)$/;
  // 시험 삼아 열면 안 되는 이름 (로그아웃·결제·외부 이동 등) — 목록에는 보이되 자동 시험에서 뺌
  var SC_UNSAFE_RE = /logout|signout|delete|remove|pay|order|buy|checkout|cart|token|auth|login|redirect|callback|return|next|url|uri|href|link|share|action|cmd/i;
  var SC_SKIP_TAGS = /^(html|body|head|script|style|link|meta|template|noscript|svg|path|g|defs|clippath|mask|symbol|use|input|textarea|select|option|button|iframe|img|picture|source|video|audio|canvas|br|hr)$/i;
  var sc = {
    reg: '아직',        // 탭 등록 상태
    root: null,         // 탭 화면
    url: '',            // 마지막으로 검사한 페이지 주소
    busy: false,
    scans: 0,
    files: 0, read: 0, failed: [], csp: 0, inline: 0,
    targets: [],        // ① 이동할 칸
    sel: '',            // 고른 칸 id
    params: [],         // ② 주소 후보 [{ name, score, kinds }]
    hash: false,        // 페이지 코드가 주소의 # 뒤를 읽는지
    results: {},        // 시험 결과 { 주소: { ok, why, top } }
    testing: '',        // 지금 시험 중인 주소
    last: '없음'        // 진단용 마지막 결과
  };

  function scLabel(el) {
    var h = el.querySelector('h1,h2,h3,h4,h5,strong,[class*="title"],[class*="Title"]');
    var t = ((h && h.textContent) || el.textContent || '').replace(/\s+/g, ' ').trim();
    return t.length > 28 ? t.slice(0, 28) + '…' : t;
  }

  // ① id가 붙은 큰 요소 (보이는 것만, 문서 순서)
  function scTargets() {
    var host = getHost(), out = [], all = document.querySelectorAll('[id]');
    for (var i = 0; i < all.length; i++) {
      var el = all[i], id = el.id;
      if (!id || id.length > 60 || SC_SKIP_TAGS.test(el.localName)) continue;
      if (/^:.*:$|^_R_\w*_$/.test(id) || /^(__next|__nuxt|root|app|eruda)$/i.test(id) || id.indexOf('esp-') === 0) continue; // 자동 생성 id(React 등)·뼈대
      if (host && host.contains(el)) continue;
      if (el.closest && el.closest('svg')) continue;
      var r = el.getBoundingClientRect();
      if (/^h[1-6]$/i.test(el.localName) ? r.height < 8 : (r.height < 60 || r.width < 120)) continue; // 제목은 작아도 넣음
      out.push({ id: id, top: Math.round(r.top + window.pageYOffset), h: Math.round(r.height), label: scLabel(el), el: el });
    }
    out.sort(function (a, b) { return a.top - b.top || b.h - a.h; });
    return out;
  }

  // 지금 화면 위쪽에 걸쳐 있는 칸 중 가장 작은 것 (미리 골라 둠)
  function scCurrent(list) {
    var line = window.innerHeight * 0.3, best = null;
    for (var i = 0; i < list.length; i++) {
      var r = list[i].el.getBoundingClientRect();
      if (r.top <= line && r.bottom > line && (!best || r.height < best.h)) best = { id: list[i].id, h: r.height };
    }
    return best ? best.id : '';
  }

  // 페이지가 불러온 JS 파일 주소 (Eruda와 이 도구 자신은 뺌)
  function scScriptUrls() {
    var seen = {}, list = [];
    function add(u) {
      try { u = new URL(u, location.href).href; } catch (e) { return; }
      if (!/^https?:/.test(u) || seen[u] || /\/npm\/eruda@|relaxedbrownie\/eruda-tools/.test(u)) return;
      seen[u] = 1; list.push(u);
    }
    try {
      performance.getEntriesByType('resource').forEach(function (e) {
        if (e.initiatorType === 'script' || /\.m?js(\?|#|$)/i.test(e.name)) add(e.name);
      });
    } catch (e) {}
    for (var i = 0; i < document.scripts.length; i++) if (document.scripts[i].src) add(document.scripts[i].src);
    return list;
  }

  // JS 글 안에서 주소 파라미터 이름 후보 모으기
  function scAnalyze(text, found) {
    function add(name, kind, pts) {
      if (!name || name.length > 40 || SC_NOISE_RE.test(name) || /__[A-Za-z0-9]{5,}$/.test(name)) return; // 끝의 __abc12는 CSS 클래스 이름
      var f = found[name] || (found[name] = { name: name, score: 0, kinds: Object.create(null) }); // constructor 같은 이름도 안전하게
      if (!f.kinds[kind]) { f.kinds[kind] = 1; f.score += pts; }
    }
    var m, re;
    // 주소에서 값을 읽는 코드: url.searchParams.get("x"), new URLSearchParams(location.search).get("x"), getQueryParam("x") 등
    re = /(?:searchParams|URLSearchParams\([^()]{0,80}\))\.get\(\s*["'`]([\w$.-]{1,40})["'`]/g;
    while ((m = re.exec(text))) add(m[1], '주소에서 읽음', 4);
    re = /\bget(?:Query|Url|URL)?Param(?:eter)?s?\(\s*["'`]([\w$.-]{1,40})["'`]/g;
    while ((m = re.exec(text))) add(m[1], '주소에서 읽음', 4);
    // Next.js 등 라우터: router.query.x
    re = /\.query\.([A-Za-z_$][\w$]{1,30})\b/g;
    while ((m = re.exec(text))) add(m[1], '라우터', 1);
    // 변수에 따로 적어 둔 이름 (예: const P = "eventAnchor"; ... searchParams.get(P))
    SC_KEY_RE.lastIndex = 0;
    // 단어 첫머리에 올 때만 (intersection·search_section_id 같은 분석용 이름은 뺌)
    while ((m = SC_KEY_RE.exec(text))) {
      if (/^(anchor|section|jump|goto|scrollTo|moveTo)|[a-z0-9](Anchor|Section|Jump|GoTo|Goto|ScrollTo|MoveTo)/.test(m[1])) add(m[1], '이름에 이동 단어', 2);
    }
    if (/location\.hash|\.hash\.(?:slice|substr|substring|replace|split)\(/.test(text)) sc.hash = true;
  }

  function scFetch(url) {
    var job = fetch(url, { cache: 'force-cache', credentials: 'same-origin' }).then(function (r) {
      if (!r.ok) throw new Error('HTTP ' + r.status);
      var len = +r.headers.get('content-length') || 0;
      if (len > SC_MAX_FILE) throw new Error('너무 큼');
      return r.text();
    });
    // 응답이 끝없이 늦어도 검사가 멈추지 않게
    var late = new Promise(function (ok, no) { setTimeout(function () { no(new Error('15초 초과')); }, 15000); });
    return Promise.race([job, late]);
  }

  function scScan() {
    if (sc.busy) return;
    sc.busy = true; sc.scans++;
    sc.url = location.href; sc.results = {}; sc.hash = false; sc.failed = []; sc.csp = 0; sc.read = 0; sc.inline = 0;
    sc.targets = scTargets();
    var cur = scCurrent(sc.targets);
    if (!sc.sel || !sc.targets.some(function (t) { return t.id === sc.sel; })) sc.sel = cur || (sc.targets[0] && sc.targets[0].id) || '';
    scSay('JS 파일을 읽는 중…');
    scRender();
    var found = Object.create(null);
    // 페이지 안에 바로 적힌 스크립트
    for (var i = 0; i < document.scripts.length; i++) {
      var s = document.scripts[i];
      // Eruda·이 도구 자신이 페이지에 바로 들어간 경우는 뺌
      if (!s.src && s.textContent && !/eruda-select-patch|luna-dom-viewer/.test(s.textContent)) { try { scAnalyze(s.textContent, found); } catch (e) {} sc.inline++; }
    }
    var urls = scScriptUrls();
    sc.files = urls.length;
    function onCsp(e) { if (/connect-src|default-src/.test(e.violatedDirective || e.effectiveDirective || '')) sc.csp++; }
    document.addEventListener('securitypolicyviolation', onCsp);
    var jobs = urls.map(function (u) {
      return scFetch(u).then(function (t) { sc.read++; try { scAnalyze(t, found); } catch (e) { log('바로가기 분석 오류', u, e); } },
        function (e) { sc.failed.push(u.replace(/^https?:\/\//, '').slice(0, 80) + ' (' + (e && e.message ? e.message : e) + ')'); });
    });
    Promise.all(jobs).then(function () {
      document.removeEventListener('securitypolicyviolation', onCsp);
      try { scFinish(found); } catch (e) {
        sc.busy = false; sc.last = '검사 오류: ' + (e && e.message ? e.message : e);
        scSay(sc.last, true); log('바로가기', sc.last, e);
      }
    });
  }

  function scFinish(found) {
    var list = [];
    for (var k in found) {
      var f = found[k];
      f.score += SC_NAV_STRONG_RE.test(f.name) ? 5 : SC_NAV_RE.test(f.name) ? 2 : 0;
      list.push(f);
    }
    list.sort(function (a, b) { return b.score - a.score || (a.name < b.name ? -1 : 1); });
    // 주소 끝 #id — 브라우저 기본 이동 방식이라 늘 맨 앞에 두고 먼저 시험
    list.unshift({ name: '#', score: 99, kinds: { '주소 끝 # (기본)': 1 } });
    sc.params = list;
    sc.busy = false;
    sc.last = '검사 ' + sc.scans + '회: 칸 ' + sc.targets.length + '개, 후보 ' + (list.length - 1) + '개 (JS ' + sc.read + '/' + sc.files + '개 읽음)';
    scSay(sc.targets.length ? '칸을 고르고 [자동 시험]을 누르세요. 이 칸으로 바로 가는 주소를 찾아 줘요.'
      : 'id가 붙은 칸이 없어요. 메뉴·탭을 눌러 원하는 칸이 나오게 한 뒤 [다시 검사]를 누르세요.', !sc.targets.length);
    scRender();
    log('바로가기 검사', sc.last);
  }

  function scUrl(param, id) {
    var u = new URL(location.href);
    u.hash = '';
    if (param === '#') u.hash = id;
    else u.searchParams.set(param, id);
    return u.href;
  }

  // 보이지 않는 창에 주소를 띄워 그 칸이 화면 위쪽으로 오는지 확인. sandbox: 바깥 페이지 이동·팝업·알림창은 막음
  function scTestOne(url, id, done) {
    var fr = document.createElement('iframe');
    fr.setAttribute('sandbox', 'allow-scripts allow-same-origin');
    fr.setAttribute('aria-hidden', 'true');
    fr.tabIndex = -1;
    fr.style.cssText = 'position:fixed;left:0;top:0;border:0;opacity:0;pointer-events:none;z-index:-1;' +
      'width:' + window.innerWidth + 'px;height:' + window.innerHeight + 'px;';
    var t0 = Date.now(), lastY = null, stable = 0, ended = false, sawEl = false, loadedAt = 0, firstTop = null;
    var timer = setInterval(check, 300);
    function end(r) {
      if (ended) return;
      ended = true; clearInterval(timer);
      setTimeout(function () { try { fr.src = 'about:blank'; } catch (e) {} if (fr.parentNode) fr.parentNode.removeChild(fr); }, 0);
      done(r);
    }
    function check() {
      var win = null, doc = null, href = '';
      try { win = fr.contentWindow; doc = fr.contentDocument; href = doc ? doc.location.href : ''; } catch (e) {}
      var now = Date.now(), late = now - t0 > SC_TEST_MS;
      if (doc && href && href !== 'about:blank' && doc.readyState === 'complete' && !loadedAt) loadedAt = now;
      // 다 뜬 뒤 4초가 지나도 그 칸이 위로 안 오면 더 기다리지 않음 (사이트 이동 코드는 보통 1초 안에 움직임)
      if (loadedAt && now - loadedAt > 4000) late = true;
      if (!doc || href === 'about:blank' || !href) { // 아직 안 떴거나, 사이트가 다른 창 안에 뜨는 걸 막음
        if (late) end({ ok: false, why: doc ? '안 열림' : '사이트가 막음', blocked: !doc });
        return;
      }
      var el = doc.getElementById(id);
      if (el) {
        sawEl = true;
        var top = el.getBoundingClientRect().top, y = win.pageYOffset;
        if (firstTop === null) firstTop = top;
        // 창 전체가 내려갔거나(y), 안쪽 상자만 스크롤돼서 칸이 위로 올라왔으면 이동한 것
        var near = top > -10 && top < win.innerHeight * 0.45 && (y > 10 || firstTop - top > 50);
        y = y + Math.round(firstTop - top); // 안정 판정용 (안쪽 상자 스크롤도 반영)
        if (near) {
          stable = (lastY !== null && Math.abs(lastY - y) < 2) ? stable + 1 : 0;
          if (stable >= 2) return end({ ok: true, top: Math.round(top) });
        } else stable = 0;
        lastY = y;
      }
      if (late) end({ ok: false, why: sawEl ? '그 칸으로 안 감' : '그 칸이 안 생김' });
    }
    // 다 떴는데 안을 볼 수 없거나 빈 화면이면 사이트가 다른 창 안에 뜨는 걸 막은 것 (X-Frame-Options·CSP)
    fr.onload = function () {
      var doc = null, href = '';
      try { doc = fr.contentDocument; href = doc ? doc.location.href : ''; } catch (e) {}
      if (!doc || !href || href === 'about:blank') end({ ok: false, why: '사이트가 막음', blocked: true });
    };
    fr.src = url; // 붙이기 전에 주소를 넣어야 빈 화면(about:blank)의 load로 오해하지 않음
    (document.body || document.documentElement).appendChild(fr);
  }

  function scTargetInfo() {
    for (var i = 0; i < sc.targets.length; i++) if (sc.targets[i].id === sc.sel) return sc.targets[i];
    return null;
  }

  // 원래 페이지 위쪽에 있는 칸이면 주소 없이도 '위쪽'으로 보여서 결과가 확실하지 않음
  function scNatural(t) { return !!t && t.top < window.innerHeight * 0.45; }

  function scTestList(rows) {
    if (sc.busy || !sc.sel) return;
    var t = scTargetInfo(), natural = scNatural(t), id = sc.sel, i = 0, n = rows.length;
    if (!n) return;
    // 원래 페이지 맨 위쪽에 있는 칸은 주소 없이 열어도 보여서 시험이 의미 없음 (아무 주소나 성공으로 보임)
    if (natural) {
      sc.last = '시험 "' + id + '": 원래 위쪽 칸이라 시험 안 함';
      scSay('이 칸은 원래 페이지 맨 위쪽이라 그냥 열어도 보여요. 아래쪽에 있는 칸을 고르세요.', true);
      return;
    }
    var blocked = false;
    sc.busy = true;
    (function next() {
      if (i >= n) {
        sc.busy = false; sc.testing = '';
        var ok = rows.filter(function (u) { return sc.results[u] && sc.results[u].ok; });
        sc.last = '시험 "' + id + '": ' + (ok.length ? '✅ ' + ok[0] : blocked ? '❌ 사이트가 자동 시험을 막음' : '❌ 바로 가는 주소 없음 (' + n + '개 시험)');
        scSay(ok.length ? '✅ 찾았어요. 초록색 주소로 열면 그 칸으로 바로 가요.'
          : blocked ? '❌ 이 사이트는 다른 창 안에 뜨는 걸 막아서 자동 시험을 할 수 없어요. 후보 주소를 [열기]로 하나씩 직접 확인하세요.'
          : '❌ 시험한 주소로는 그 칸에 안 가요. 아래 안내를 보세요.', !ok.length);
        scRender();
        log('바로가기', sc.last);
        return;
      }
      var url = rows[i++];
      sc.testing = url;
      scSay('시험 중 ' + i + '/' + n + '… (주소 하나에 몇 초씩 걸려요)');
      scRender();
      scTestOne(url, id, function (r) {
        sc.results[url] = r;
        if (r.ok && rows.length > 1) i = n; // 하나 찾으면 나머지는 시험하지 않음
        if (r.blocked) { blocked = true; i = n; } // 같은 사이트라 나머지도 막힘
        next();
      });
    })();
  }

  function scRows() {
    return sc.params.slice(0, SC_SHOW_MAX).map(function (p) { return { p: p, url: scUrl(p.name, sc.sel) }; });
  }

  function scTestAll() {
    var urls = scRows().filter(function (r) { return r.p.name === '#' || !SC_UNSAFE_RE.test(r.p.name); })
      .slice(0, SC_TEST_MAX).map(function (r) { return r.url; });
    scTestList(urls);
  }

  function scSay(t, isErr) {
    var m = sc.root && sc.root.querySelector('.esp-sc-msg');
    if (m) { m.textContent = t; m.className = 'esp-sc-msg' + (isErr ? ' esp-err' : ''); }
  }

  function scRender() {
    var body = sc.root && sc.root.querySelector('.esp-sc-body');
    if (!body) return;
    var h = [], cur = scCurrent(sc.targets);
    h.push('<div class="esp-sc-h">① 이동할 칸 <span class="esp-sc-sub">id가 붙은 큰 요소 ' + sc.targets.length + '개</span></div>');
    if (!sc.targets.length) h.push('<div class="esp-sc-none">없음</div>');
    h.push('<div class="esp-sc-list">');
    sc.targets.slice(0, 80).forEach(function (t) {
      h.push('<div class="esp-sc-pick' + (t.id === sc.sel ? ' esp-on' : '') + '" data-act="sel" data-id="' + esc(t.id) + '">' +
        '<b>' + esc(t.id) + '</b>' + (t.id === cur ? '<i>지금 화면</i>' : '') + '<span>' + esc(t.label) + '</span></div>');
    });
    h.push('</div>');
    var rows = sc.sel ? scRows() : [];
    h.push('<div class="esp-sc-h">② 주소 후보' + (sc.sel ? ' — <b>' + esc(sc.sel) + '</b>' : '') +
      ' <span class="esp-sc-sub">JS ' + sc.read + '/' + sc.files + '개 읽음' + (sc.failed.length ? ', 실패 ' + sc.failed.length : '') + '</span></div>');
    if (!sc.params.length) h.push('<div class="esp-sc-none">' + (sc.busy ? '읽는 중…' : '없음') + '</div>');
    rows.forEach(function (r) {
      var res = sc.results[r.url], unsafe = r.p.name !== '#' && SC_UNSAFE_RE.test(r.p.name);
      var mark = sc.testing === r.url ? '⏳ 시험 중' : res ? (res.ok ? '✅ 바로 가요' : '❌ ' + res.why) : (unsafe ? '⚠️ 자동 시험에서 뺌' : '');
      h.push('<div class="esp-sc-row' + (res && res.ok ? ' esp-ok' : '') + '">' +
        '<div class="esp-sc-name"><b>' + esc(r.p.name === '#' ? '#id' : r.p.name) + '</b>' +
        Object.keys(r.p.kinds).map(function (k) { return '<i>' + esc(k) + '</i>'; }).join('') +
        (mark ? '<em>' + esc(mark) + '</em>' : '') + '</div>' +
        '<div class="esp-sc-url">' + esc(r.url) + '</div>' +
        '<div class="esp-sc-btns"><span data-act="try" data-url="' + esc(r.url) + '">시험</span>' +
        '<span data-act="open" data-url="' + esc(r.url) + '">열기</span>' +
        '<span data-act="copy" data-url="' + esc(r.url) + '">복사</span></div></div>');
    });
    h.push('<div class="esp-sc-tip">못 찾았을 때<br>' +
      '• 메뉴·탭을 눌러 원하는 칸이 화면에 나오게 한 뒤 [다시 검사] — 그때 새로 불러온 JS까지 읽어요<br>' +
      '• ✅가 없으면 이 사이트에 주소로 이동하는 기능이 없거나, 파라미터 여러 개를 같이 써야 할 수 있어요' +
      (sc.hash ? '<br>• 이 페이지 코드는 주소의 # 뒤도 읽어요 (#이름_번호 같은 다른 형식일 수 있음)' : '') +
      (sc.csp ? '<br>• 사이트 보안 정책(CSP)이 JS 다시 받기를 ' + sc.csp + '번 막았어요 — 유저스크립트 앱 설정에 따라 다를 수 있어요' : '') +
      '</div>');
    if (sc.failed.length) h.push('<div class="esp-sc-tip">못 읽은 JS ' + sc.failed.length + '개<br>' + sc.failed.slice(0, 20).map(esc).join('<br>') + '</div>');
    body.innerHTML = h.join('');
    var bar = sc.root.querySelectorAll('.esp-sc-bar span');
    for (var i = 0; i < bar.length; i++) bar[i].className = 'esp-sc-btn' + (i === 1 ? ' esp-primary' : '') + (sc.busy ? ' esp-off' : '');
  }

  function scBuild(el) {
    if (!el) return;
    var root = document.createElement('div');
    root.id = SC_ID;
    root.innerHTML = '<div class="esp-sc-bar"><span data-act="scan">다시 검사</span><span data-act="test">자동 시험</span></div>' +
      '<div class="esp-sc-msg">이 탭을 열면 검사해요.</div><div class="esp-sc-body"></div>' +
      '<textarea class="esp-sc-ta" readonly tabindex="-1" aria-hidden="true"></textarea>';
    root.addEventListener('click', function (e) {
      var b = e.target && e.target.closest ? e.target.closest('[data-act]') : null;
      if (!b || !root.contains(b)) return;
      var act = b.getAttribute('data-act'), url = b.getAttribute('data-url');
      if (act === 'scan') scScan();
      else if (act === 'test') scTestAll();
      else if (act === 'sel') { if (!sc.busy) { sc.sel = b.getAttribute('data-id'); sc.results = {}; scRender(); } }
      else if (act === 'try') scTestList([url]);
      else if (act === 'open') location.href = url;
      else if (act === 'copy') {
        var ta = root.querySelector('.esp-sc-ta');
        ta.value = url;
        copyText(ta, url, function (t) { scSay(t, t.indexOf('실패') >= 0); });
      }
    });
    el.appendChild(root);
    sc.root = root;
    scRender();
  }

  function scShown() {
    if (!sc.root) return;
    var c = themeColors();
    for (var k in c) sc.root.style.setProperty(k, c[k]);
    if (!sc.busy && sc.url !== location.href) scScan(); // 처음 열 때·주소가 바뀌었을 때만 자동 검사
  }

  function addShortcutTool(er) {
    if (!er || typeof er.add !== 'function') { sc.reg = '불가 — 이 실행 환경에선 Eruda가 안 보임'; return; }
    try { if (er.get(SC_NAME)) { sc.reg = '등록됨'; return; } } catch (e) {}
    sc.root = null; sc.url = ''; // Eruda를 껐다 켜면 탭 화면이 새로 만들어짐
    try {
      er.add({
        name: SC_NAME,
        init: function ($el) { this._$el = $el; scBuild($el && ($el.get ? $el.get(0) : $el[0])); },
        show: function () { this._$el.show(); scShown(); return this; },
        hide: function () { this._$el.hide(); return this; },
        destroy: function () { this._$el.remove(); sc.root = null; }
      });
      sc.reg = sc.root ? '등록됨' : '등록됐지만 화면을 못 만듦';
    } catch (e) { sc.reg = '실패 — ' + (e && e.message ? e.message : e); log('바로가기 탭 등록 실패', e); }
  }

  // ───── 9. 분석 탭: 페이지 구조를 모아 복사하기 좋은 글로 만들기 ─────
  // 버튼이 눌렸을 때 무슨 코드가 도는지, 어떤 함수·주소가 있는지 휴대폰에서 한 번에 모아 Claude 등에 붙여 넣으려고 만든 탭.
  //  - 선택한 요소: Elements 탭에서 고른 노드와 그 조상에 붙은 클릭 코드(onclick 속성·jQuery·React·Vue)
  //  - 검색어: 화면 요소 / 사이트가 만든 전역 함수의 코드 / 페이지가 불러온 JS 파일에서 검색어가 나오는 곳
  //  - 그 밖에: 사용 기술, 사이트 전역 객체 목록, 클릭 코드가 걸린 요소, 페이지가 보낸 요청 주소, 저장소 이름
  // 개인정보: 주소 뒤 ?값·쿠키 값·저장소 값은 넣지 않음 (이름만)
  // 한계: addEventListener로 붙인 클릭 코드는 브라우저가 목록을 안 보여 줘서 못 꺼냄 → 검색어로 함수 코드를 찾음
  var AN_ID = AN_ID_CSS;
  var AN_NAME = '분석';
  var AN_MAX_OUT = 80000;     // 보고서 전체 글자 수 상한
  var AN_SNIP = 140;          // 검색어 앞뒤로 보여 줄 글자 수
  var AN_FN_MAX = 30;         // 함수 코드 일치 최대 개수
  var AN_JS_MAX = 40;         // JS 파일 일치 최대 개수
  var AN_EL_MAX = 15;         // 검색어가 나오는 화면 요소 최대 개수
  var AN_SKIP_GLOBAL_RE = /^(eruda|__erudaSelectPatch|GM_\w*|GM|unsafeWindow|__esp\w*)$/;
  // 분석·광고 스크립트로 보이는 전역 (목록 맨 끝에 이름만)
  var AN_TRACKER_RE = /^(gtag|dataLayer|google_tag_\w+|ga|gaplugins|gaGlobal|GoogleAnalyticsObject|_gaq|fbq|_fbq|ttq|TiktokAnalyticsObject|clarity|_satellite|criteo_q|kakaoPixel|wcs|wcs_add|wcs_do|_hj\w*|hj|_paq|naver_\w+|_nasa|mixpanel|Sentry|__SENTRY__|_linkedin\w*|twq|pintrk|snaptr|adsbygoogle|googletag|__tcfapi|__gpp\w*)$/;
  // 널리 쓰는 라이브러리 전역 (사이트 코드가 아니므로 이름만)
  var AN_LIB_RE = /^(\$|jQuery|React|ReactDOM|Vue|_|lodash|moment|dayjs|axios|Swiper|gsap|TweenMax|TweenLite|TimelineMax|ScrollTrigger|ScrollMagic|Hammer|Kakao|naver|google|Handlebars|Mustache|Backbone|angular|Lottie|lottie|bodymovin|anime|Chart|d3|THREE|io|SockJS|Stomp|CryptoJS|Cookies|Sortable|IScroll|Splide|Glide|Flickity|PhotoSwipe|lazySizes|lazysizes|LazyLoad|Promise|regeneratorRuntime|core|__core-js_shared__|Popper|bootstrap|tippy|dayjs_plugin_\w+)$/;
  var an = {
    reg: '아직',     // 탭 등록 상태
    root: null,
    busy: false,
    runs: 0,
    report: '',
    world: '',       // 이 스크립트가 페이지와 같은 실행 환경인지
    jsNote: '',      // JS 파일 읽은 결과 요약
    last: '없음'     // 진단용
  };

  function anClip(s, n) {
    s = String(s == null ? '' : s).replace(/\s+/g, ' ').trim();
    return s.length > n ? s.slice(0, n) + '…' : s;
  }

  // 주소에서 ?뒤 값은 숨기고 이름만 남김 (개인정보·토큰 보호)
  function anUrl(u) {
    try {
      var x = new URL(u, location.href), keys = [];
      x.searchParams.forEach(function (v, k) { if (keys.indexOf(k) < 0) keys.push(k); });
      return x.origin + x.pathname + (keys.length ? ' ?' + keys.join('&') : '') + (x.hash ? ' #' + anClip(x.hash.slice(1), 30) : '');
    } catch (e) { return anClip(u, 120); }
  }

  function anRe(words) {
    var list = String(words || '').split(/[,|]/).map(function (w) { return w.trim(); }).filter(Boolean);
    if (!list.length) return null;
    return new RegExp(list.map(function (w) { return w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'); }).join('|'), 'gi');
  }

  function anLabel(el) {
    if (!el || el.nodeType !== 1) return nodeLabel(el);
    var s = el.localName;
    if (el.id) s += '#' + el.id;
    var c = typeof el.className === 'string' ? el.className.trim() : (el.getAttribute && el.getAttribute('class')) || '';
    if (c) s += '.' + c.split(/\s+/).slice(0, 3).join('.');
    return s;
  }

  function anPath(el) {
    var out = [];
    for (var n = el, i = 0; n && n.nodeType === 1 && i < 6; n = n.parentElement, i++) out.unshift(anLabel(n));
    if (n && n.nodeType === 1) out.unshift('…');
    return out.join(' > ');
  }

  function anVisible(el) {
    try {
      var r = el.getBoundingClientRect(), c = getComputedStyle(el);
      if (!r.width || !r.height || c.visibility === 'hidden' || c.display === 'none') return '안 보임';
      return '보임 ' + Math.round(r.width) + '×' + Math.round(r.height);
    } catch (e) { return '?'; }
  }

  function anFnSrc(f, n) {
    try { return anClip(Function.prototype.toString.call(f), n || 300); } catch (e) { return '(코드를 못 읽음)'; }
  }

  // 요소 하나에 직접 붙은 클릭 코드들
  function anHandlers(el) {
    var out = [], i, k;
    if (!el || el.nodeType !== 1) return out;
    for (i = 0; i < el.attributes.length; i++) {
      var a = el.attributes[i];
      if (/^on/i.test(a.name)) out.push(a.name + '="' + anClip(a.value, 300) + '"');
    }
    var href = el.getAttribute('href');
    if (href && /^\s*javascript:/i.test(href)) out.push('href="' + anClip(href, 300) + '"');
    // 속성 없이 JS로 넣은 el.onclick = function…
    ['onclick', 'ontouchstart', 'ontouchend', 'onmousedown', 'onpointerdown', 'onsubmit', 'onchange'].forEach(function (p) {
      try {
        // React는 iOS 클릭 문제 때문에 빈 함수(function(){})를 넣어 둠 → 뺌
        if (typeof el[p] === 'function' && !el.hasAttribute(p) && !/^function\s*[\w$]*\s*\(\s*\)\s*\{\s*\}$/.test(anFnSrc(el[p], 80)))
          out.push('[' + p + ' (JS로 넣음)] ' + anFnSrc(el[p], 300));
      } catch (e) {}
    });
    // jQuery (.on으로 붙인 것 — 조상에 붙은 위임 코드는 selector와 같이 보임)
    try {
      var jq = window.jQuery || window.$;
      var ev = jq && jq._data && jq._data(el, 'events');
      if (ev) for (k in ev) ev[k].forEach(function (h) {
        out.push('[jQuery ' + k + (h.selector ? ' → ' + h.selector : '') + '] ' + anFnSrc(h.handler, 300));
      });
    } catch (e) {}
    // React (__reactProps$… 안의 onClick 등)
    try {
      for (k in el) {
        if (k.indexOf('__reactProps$') === 0 && el[k]) {
          var p = el[k];
          for (var pk in p) if (/^on[A-Z]/.test(pk) && typeof p[pk] === 'function') out.push('[React ' + pk + '] ' + anFnSrc(p[pk], 300));
        }
      }
    } catch (e) {}
    // Vue 3 (_vei: 붙여 둔 이벤트) / Vue 2 (__vue__.$listeners)
    try {
      if (el._vei) for (k in el._vei) { var inv = el._vei[k]; if (inv && inv.value) out.push('[Vue ' + k + '] ' + anFnSrc(inv.value, 300)); }
      if (el.__vue__ && el.__vue__.$el === el && el.__vue__.$listeners) {
        var ls = el.__vue__.$listeners;
        for (k in ls) out.push('[Vue2 @' + k + '] ' + anFnSrc(ls[k], 300));
      }
    } catch (e) {}
    return out;
  }

  // React 컴포넌트 이름 (요소에서 위로 올라가며)
  function anReactNames(el) {
    try {
      var fk = null;
      for (var k in el) if (k.indexOf('__reactFiber$') === 0) { fk = k; break; }
      if (!fk) return '';
      var names = [], f = el[fk];
      for (var i = 0; f && i < 60 && names.length < 6; f = f.return, i++) {
        var t = f.type, nm = t && typeof t !== 'string' ? (t.displayName || t.name || (t.render && (t.render.displayName || t.render.name))) : '';
        if (nm && names.indexOf(nm) < 0) names.push(nm);
      }
      return names.join(' < ');
    } catch (e) { return ''; }
  }

  function anTech() {
    var t = [];
    try { if (window.__NEXT_DATA__ || window.next) t.push('Next.js' + (window.next && window.next.version ? ' ' + window.next.version : '') + (window.__NEXT_DATA__ && window.__NEXT_DATA__.page ? ' (페이지 ' + window.__NEXT_DATA__.page + ')' : '')); } catch (e) {}
    try {
      var react = !!(window.React || document.querySelector('[data-reactroot]'));
      if (!react) {
        var c = document.querySelector('#__next, #root, #app, body > div');
        for (var n = c, i = 0; n && i < 4 && !react; n = n.firstElementChild, i++) for (var k in n) if (/^__react(Fiber|Container|Props)\$/.test(k)) { react = true; break; }
      }
      if (react) t.push('React' + (window.React && window.React.version ? ' ' + window.React.version : ''));
    } catch (e) {}
    try { if (window.__NUXT__ || window.$nuxt) t.push('Nuxt'); } catch (e) {}
    try {
      if (window.Vue) t.push('Vue ' + (window.Vue.version || ''));
      else if (document.querySelector('[data-v-app]') || (document.querySelector('#app') && document.querySelector('#app').__vue_app__)) t.push('Vue 3');
      else if (document.querySelector('[data-server-rendered]')) t.push('Vue 2');
    } catch (e) {}
    try { if (window.jQuery && window.jQuery.fn) t.push('jQuery ' + window.jQuery.fn.jquery); } catch (e) {}
    try { var ng = document.querySelector('[ng-version]'); if (ng) t.push('Angular ' + ng.getAttribute('ng-version')); else if (window.angular) t.push('AngularJS ' + ((window.angular.version && window.angular.version.full) || '')); } catch (e) {}
    try { if (document.querySelector('[class*="svelte-"]')) t.push('Svelte'); } catch (e) {}
    try { var wp = Object.keys(window).filter(function (k) { return /^webpackChunk|^webpackJsonp/.test(k); }); if (wp.length) t.push('webpack(' + wp.join(', ') + ')'); } catch (e) {}
    return t.length ? t.join(', ') : '못 알아냄';
  }

  // 이 스크립트가 페이지와 같은 실행 환경인지 (격리돼 있으면 사이트 함수·React 정보가 안 보임)
  function anWorld() {
    if (an.world) return an.world;
    var k = '__espWorld' + Math.random().toString(36).slice(2), same = false, tried = false;
    try {
      var s = document.createElement('script');
      s.textContent = 'window["' + k + '"]=1;';
      (document.head || document.documentElement).appendChild(s);
      if (s.parentNode) s.parentNode.removeChild(s);
      tried = true;
      same = window[k] === 1;
      try { delete window[k]; } catch (e) {}
    } catch (e) {}
    if (same) return (an.world = '페이지와 같음');
    // 시험 스크립트가 막혔을 때: 사이트가 만든 전역이 보이면 같은 환경으로 봄
    if (anGlobals().own.length) return (an.world = '페이지와 같음 (추정)');
    return (an.world = tried ? '격리됐거나 사이트 보안 정책이 확인을 막음 — 사이트 함수·React·jQuery 정보가 비어 있으면 북마클릿으로 띄워 보세요' : '확인 불가');
  }

  // 사이트가 만든 전역 (빈 창의 기본 전역과 비교)
  var anBase = null;
  function anGlobals() {
    if (!anBase) {
      anBase = Object.create(null);
      try {
        var f = document.createElement('iframe');
        f.style.display = 'none';
        (document.body || document.documentElement).appendChild(f);
        Object.getOwnPropertyNames(f.contentWindow).forEach(function (k) { anBase[k] = 1; });
        f.parentNode.removeChild(f);
      } catch (e) {}
    }
    var own = [], trackers = [], libs = [], keys = [];
    try { keys = Object.keys(window); } catch (e) {}
    keys.forEach(function (k) {
      if (anBase[k] || /^\d+$/.test(k) || AN_SKIP_GLOBAL_RE.test(k) || /^webpackChunk|^webpackJsonp|^on[a-z]+$/.test(k)) return;
      var v; try { v = window[k]; } catch (e) { return; }
      if (v == null || (typeof v !== 'object' && typeof v !== 'function')) return;
      if (v === window || (typeof Node !== 'undefined' && v instanceof Node)) return;
      if (typeof v === 'function' && /\[native code\]/.test(anFnSrc(v, 200))) return;
      (AN_TRACKER_RE.test(k) ? trackers : AN_LIB_RE.test(k) ? libs : own).push(k);
    });
    return { own: own, trackers: trackers, libs: libs };
  }

  function anKeys(o) { try { return Object.keys(o); } catch (e) { return []; } }

  function anDescribe(name, v, depth, lines) {
    if (lines.length > 120) return;
    var pad = new Array(depth + 1).join('  ');
    if (typeof v === 'function') {
      var src = anFnSrc(v, 60);
      var stat = anKeys(v).filter(function (k) { return k !== 'prototype'; });
      var proto = [];
      try { if (v.prototype) proto = Object.getOwnPropertyNames(v.prototype).filter(function (k) { return k !== 'constructor'; }); } catch (e) {}
      lines.push(pad + name + ' (' + (/^class\b/.test(src) ? '클래스' : '함수') + ', 인자 ' + v.length + '개)' +
        (stat.length ? ' 정적: ' + anClip(stat.join(', '), 200) : '') + (proto.length ? ' 메서드: ' + anClip(proto.join(', '), 300) : ''));
      return;
    }
    if (Array.isArray(v)) { lines.push(pad + name + ' (배열 ' + v.length + '개)'); return; }
    var keys = anKeys(v), fns = [], objs = [], vals = 0;
    keys.forEach(function (k) {
      var x; try { x = v[k]; } catch (e) { return; }
      if (typeof x === 'function') fns.push(k);
      else if (x && typeof x === 'object' && !(typeof Node !== 'undefined' && x instanceof Node) && x !== window) objs.push(k);
      else vals++;
    });
    lines.push(pad + name + ' (객체: 함수 ' + fns.length + ', 객체 ' + objs.length + ', 값 ' + vals + ')' +
      (fns.length ? ' 함수: ' + anClip(fns.join(', '), 600) : ''));
    if (depth < 1) objs.slice(0, 15).forEach(function (k) { var x; try { x = v[k]; } catch (e) { return; } anDescribe('.' + k, x, depth + 1, lines); });
  }

  // 검색어가 나오는 곳 앞뒤 글
  function anSnips(text, re, max) {
    var out = [], m, last = -1;
    re.lastIndex = 0;
    while ((m = re.exec(text)) && out.length < max) {
      if (m.index < last) continue; // 앞 조각과 겹치면 건너뜀
      var a = Math.max(0, last, m.index - AN_SNIP), b = Math.min(text.length, m.index + m[0].length + AN_SNIP);
      out.push((a > 0 ? '…' : '') + text.slice(a, b).replace(/\s+/g, ' ') + (b < text.length ? '…' : ''));
      last = b;
      if (!m[0].length) re.lastIndex++;
    }
    return out;
  }

  function anCount(text, re) {
    var n = 0;
    re.lastIndex = 0;
    while (re.exec(text)) { n++; if (n > 9999) break; }
    return n;
  }

  // 전역 객체를 3단계까지 내려가며 함수 코드에서 검색어 찾기
  function anSearchFns(re, roots) {
    var out = [], seen = typeof WeakSet !== 'undefined' ? new WeakSet() : null, seenArr = [], visited = 0;
    function mark(o) { if (seen) { if (seen.has(o)) return false; seen.add(o); return true; } if (seenArr.indexOf(o) >= 0) return false; seenArr.push(o); return true; }
    function walk(path, v, depth) {
      if (out.length >= AN_FN_MAX || visited > 4000 || v == null) return;
      if (typeof v !== 'object' && typeof v !== 'function') return;
      if (v === window || v === document || (typeof Node !== 'undefined' && v instanceof Node)) return;
      if (!mark(v)) return;
      visited++;
      if (typeof v === 'function') {
        var src = ''; try { src = Function.prototype.toString.call(v); } catch (e) {}
        if (src && !/\[native code\]/.test(src) && src.length < 400000) {
          var nameHit = (re.lastIndex = 0, re.test(path));
          var snips = anSnips(src, re, 2);
          if (snips.length || nameHit) out.push({ path: path, n: snips.length ? anCount(src, re) : 0, len: src.length, snips: snips.length ? snips : [anClip(src, AN_SNIP * 2)] });
        }
      }
      if (depth >= 3 || Array.isArray(v)) return;
      anKeys(v).slice(0, 400).forEach(function (k) { var x; try { x = v[k]; } catch (e) { return; } walk(path + '.' + k, x, depth + 1); });
      if (typeof v === 'function' && v.prototype && depth < 3) {
        var pk = []; try { pk = Object.getOwnPropertyNames(v.prototype); } catch (e) {}
        pk.slice(0, 200).forEach(function (k) { if (k === 'constructor') return; var x; try { x = Object.getOwnPropertyDescriptor(v.prototype, k).value; } catch (e) { return; } walk(path + '.prototype.' + k, x, depth + 1); });
      }
    }
    roots.forEach(function (k) { var v; try { v = window[k]; } catch (e) { return; } walk(k, v, 0); });
    return out;
  }

  // 화면 요소 중 검색어가 나오는 것 (자기 글자·속성 기준, 깊은 요소부터)
  function anFindEls(re) {
    var host = getHost(), out = [];
    var all = document.body ? document.body.getElementsByTagName('*') : [];
    for (var i = 0; i < all.length && out.length < 200; i++) {
      var el = all[i];
      if (/^(script|style|noscript|template)$/i.test(el.localName) || (host && host.contains(el))) continue;
      var own = '';
      for (var c = el.firstChild; c; c = c.nextSibling) if (c.nodeType === 3) own += c.nodeValue;
      var hit = (re.lastIndex = 0, re.test(own)), where = hit ? '글자' : '';
      if (!hit) for (var j = 0; j < el.attributes.length; j++) {
        var a = el.attributes[j];
        if (a.name === 'style') continue;
        re.lastIndex = 0;
        if (re.test(a.value) || (re.lastIndex = 0, re.test(a.name))) { hit = true; where = '속성 ' + a.name; break; }
      }
      if (hit) out.push({ el: el, where: where, vis: anVisible(el) });
    }
    // 보이는 것 먼저
    out.forEach(function (x, i) { x.i = i; });
    out.sort(function (a, b) {
      return ((a.vis.indexOf('보임') === 0 ? 0 : 2) + (a.where === '글자' ? 0 : 1)) - ((b.vis.indexOf('보임') === 0 ? 0 : 2) + (b.where === '글자' ? 0 : 1)) || a.i - b.i;
    });
    return out;
  }

  // 요소와 조상(최대 8단계)에 붙은 클릭 코드
  function anElBlock(el, lines) {
    lines.push('경로: ' + anPath(el));
    var oh = ''; try { oh = el.outerHTML; } catch (e) {}
    lines.push('HTML: ' + anClip(oh, 400));
    lines.push('글자: ' + anClip(el.textContent, 120) + ' / ' + anVisible(el));
    var rn = anReactNames(el);
    if (rn) lines.push('React 컴포넌트: ' + rn);
    var any = false;
    for (var n = el, d = 0; n && n.nodeType === 1 && d < 9; n = n.parentElement, d++) {
      var hs = anHandlers(n);
      if (!hs.length) continue;
      any = true;
      lines.push('  ' + (d ? '조상 ' + d + '단계 ' : '자기 ') + '<' + anLabel(n) + '>');
      hs.forEach(function (h) { lines.push('    ' + h); });
    }
    if (!any) lines.push('  붙은 클릭 코드 없음 (addEventListener로 붙였을 수 있음 → 검색어로 함수 코드 찾기)');
  }

  function anInlineHandlers() {
    var host = getHost(), map = Object.create(null), order = [];
    var all = document.body ? document.body.getElementsByTagName('*') : [];
    for (var i = 0; i < all.length; i++) {
      var el = all[i];
      if (host && host.contains(el)) continue;
      for (var j = 0; j < el.attributes.length; j++) {
        var a = el.attributes[j], v = '';
        if (/^on/i.test(a.name)) v = a.name + '=' + a.value;
        else if (a.name === 'href' && /^\s*javascript:/i.test(a.value) && !/^\s*javascript:\s*(void\s*\(?\s*0\s*\)?\s*;?|;)?\s*$/i.test(a.value)) v = 'href=' + a.value;
        if (!v) continue;
        v = anClip(v, 200);
        if (!map[v]) { map[v] = { n: 0, el: el }; order.push(v); }
        map[v].n++;
      }
    }
    return order.map(function (v) { return { code: v, n: map[v].n, el: map[v].el }; });
  }

  function anRequests() {
    var out = [], seen = Object.create(null);
    try {
      performance.getEntriesByType('resource').forEach(function (e) {
        if (!/^(xmlhttprequest|fetch|beacon|other)$/.test(e.initiatorType)) return;
        if (e.initiatorType === 'other' && !/\.(do|json|php|asp|aspx|jsp)(\?|$)|\/api\//i.test(e.name)) return;
        var u = anUrl(e.name);
        if (seen[u]) { seen[u].n++; return; }
        seen[u] = { u: u, t: e.initiatorType, n: 1 };
        out.push(seen[u]);
      });
    } catch (e) {}
    return out;
  }

  function anStorageNames() {
    var r = [];
    try { var ck = document.cookie ? document.cookie.split(/;\s*/).map(function (c) { return c.split('=')[0]; }) : []; r.push('쿠키 ' + ck.length + '개: ' + anClip(ck.join(', '), 600)); } catch (e) { r.push('쿠키: 못 읽음'); }
    [['localStorage', 'localStorage'], ['sessionStorage', 'sessionStorage']].forEach(function (p) {
      try { var s = window[p[1]], ks = []; for (var i = 0; i < s.length; i++) if (!/^eruda/.test(s.key(i))) ks.push(s.key(i)); r.push(p[0] + ' ' + ks.length + '개: ' + anClip(ks.join(', '), 600)); } catch (e) { r.push(p[0] + ': 못 읽음'); }
    });
    return r;
  }

  function anSay(t, isErr) {
    var m = an.root && an.root.querySelector('.esp-an-msg');
    if (m) { m.textContent = t; m.className = 'esp-an-msg' + (isErr ? ' esp-err' : ''); }
  }

  function anRun() {
    if (an.busy || !an.root) return;
    var input = an.root.querySelector('input[type="search"]');
    var words = input ? input.value.trim() : '';
    var withJs = !!(an.root.querySelector('input[type="checkbox"]') || {}).checked;
    var re = anRe(words);
    an.busy = true; an.runs++;
    anBar();
    anSay('모으는 중…');
    var L = [], t0 = Date.now();
    function sec(t) { L.push('', '## ' + t); }
    function part() {
      var d = new Date();
      L.push('[Eruda 분석 v' + VERSION + '] ' + d.getFullYear() + '-' + ('0' + (d.getMonth() + 1)).slice(-2) + '-' + ('0' + d.getDate()).slice(-2) + ' ' + ('0' + d.getHours()).slice(-2) + ':' + ('0' + d.getMinutes()).slice(-2));
      L.push('주소: ' + anUrl(location.href) + '  (?뒤는 이름만, 값은 뺌)');
      L.push('제목: ' + anClip(document.title, 100));
      L.push('UA: ' + navigator.userAgent);
      L.push('화면: ' + window.innerWidth + '×' + window.innerHeight + ', 배율 ' + (window.devicePixelRatio || 1) + ', 스크롤 ' + Math.round(window.pageYOffset));
      L.push('기술: ' + anTech());
      L.push('실행 환경: ' + anWorld() + ' / Eruda를 띄운 쪽: ' + st.source);
      L.push('검색어: ' + (words || '(없음)') + (re ? (withJs ? ' / JS 파일까지 검색' : ' / JS 파일은 안 찾음') : ''));

      var cur = getCurNode(), el = cur.node;
      if (el && el.nodeType !== 1) el = el.parentElement;
      sec('선택한 요소 (Elements 탭에서 고른 노드)');
      if (el) anElBlock(el, L); else L.push(cur.err || '없음');

      if (re) {
        var els = anFindEls(re);
        sec('검색어가 나오는 화면 요소 (' + els.length + (els.length >= 200 ? '+' : '') + '개 중 ' + Math.min(els.length, AN_EL_MAX) + '개, 보이는 것·글자 일치 먼저)');
        if (!els.length) L.push('없음');
        els.slice(0, AN_EL_MAX).forEach(function (x, i) {
          L.push((i + 1) + '. [' + x.where + '] ' + anPath(x.el) + ' / ' + x.vis);
          L.push('   글자: ' + anClip(x.el.textContent, 80));
          var hs = [];
          for (var n = x.el, d = 0; n && n.nodeType === 1 && d < 5; n = n.parentElement, d++) anHandlers(n).forEach(function (h) { hs.push((d ? '(조상 ' + d + ') ' : '') + h); });
          hs.slice(0, 4).forEach(function (h) { L.push('   ' + anClip(h, 260)); });
        });
      }

      var ih = anInlineHandlers();
      sec('클릭 코드가 적힌 요소 (onclick 등 속성, 같은 코드는 하나로) ' + ih.length + '종');
      if (!ih.length) L.push('없음 (React·Vue 사이트는 보통 속성 대신 코드로 붙임)');
      ih.slice(0, 50).forEach(function (h) { L.push('- ' + h.code + (h.n > 1 ? '  ×' + h.n : '') + '  @' + anLabel(h.el)); });
      if (ih.length > 50) L.push('… 외 ' + (ih.length - 50) + '종');

      var g = anGlobals();
      sec('사이트가 만든 전역 ' + g.own.length + '개');
      var gl = [];
      g.own.slice(0, 60).forEach(function (k) { var v; try { v = window[k]; } catch (e) { return; } anDescribe(k, v, 0, gl); });
      L.push.apply(L, gl.length ? gl : ['없음 (실행 환경이 격리돼 있거나, 사이트가 전역을 안 씀)']);
      if (g.own.length > 60) L.push('… 외 ' + (g.own.length - 60) + '개: ' + anClip(g.own.slice(60).join(', '), 400));
      if (g.libs.length) L.push('라이브러리 전역 (자세한 내용 생략): ' + g.libs.join(', '));
      if (g.trackers.length) L.push('분석·광고용으로 보이는 전역: ' + g.trackers.join(', '));

      if (re) {
        var fh = anSearchFns(re, g.own);
        sec('함수 코드에서 검색어 (' + fh.length + (fh.length >= AN_FN_MAX ? '+' : '') + '개)');
        if (!fh.length) L.push('없음');
        fh.forEach(function (f) {
          L.push('- ' + f.path + ' (' + (f.n ? f.n + '곳' : '이름 일치') + ', 코드 ' + f.len + '자)');
          f.snips.forEach(function (s) { L.push('    ' + s); });
        });
      }

      var rq = anRequests();
      sec('페이지가 보낸 요청 (XHR·fetch, ?뒤는 이름만) ' + rq.length + '개');
      if (!rq.length) L.push('없음');
      rq.slice(0, 60).forEach(function (r) { L.push('- [' + r.t + '] ' + r.u + (r.n > 1 ? '  ×' + r.n : '')); });

      sec('저장소 이름 (값은 뺌)');
      L.push.apply(L, anStorageNames());
    }

    function finish(jsLines) {
      if (jsLines) L.push.apply(L, jsLines);
      L.push('', '(모으는 데 ' + ((Date.now() - t0) / 1000).toFixed(1) + '초)');
      var text = L.join('\n');
      if (text.length > AN_MAX_OUT) text = text.slice(0, AN_MAX_OUT) + '\n…(너무 길어서 ' + AN_MAX_OUT + '자에서 자름)';
      an.report = text;
      an.busy = false;
      an.last = text.length + '자' + (words ? ' / 검색어 "' + anClip(words, 20) + '"' : '') + (jsLines ? ' / ' + an.jsNote : '');
      var out = an.root && an.root.querySelector('.esp-an-out');
      if (out) out.textContent = text;
      anBar();
      anSay('완료 — ' + text.length.toLocaleString() + '자. [복사]를 눌러 붙여 넣으세요.' + (text.length > 30000 ? '\n길면 검색어를 더 좁혀 보세요.' : ''));
    }

    try { part(); } catch (e) {
      L.push('', '(모으다가 오류: ' + (e && e.message ? e.message : e) + ')');
      log('분석 오류', e);
    }
    if (!re || !withJs) { finish(null); return; }

    // 페이지가 불러온 JS 파일·페이지 안 스크립트에서 검색어 찾기
    anSay('JS 파일에서 찾는 중…');
    var hits = [], read = 0, failed = [];
    for (var i = 0; i < document.scripts.length; i++) {
      var s = document.scripts[i];
      if (s.src || !s.textContent || /eruda-select-patch|luna-dom-viewer/.test(s.textContent)) continue;
      var sn = anSnips(s.textContent, re, 3);
      if (sn.length) hits.push({ name: '페이지 안 스크립트 #' + i + (s.id ? ' (id=' + s.id + ')' : '') + (s.type && s.type !== 'text/javascript' ? ' [' + s.type + ']' : ''), n: anCount(s.textContent, re), snips: sn });
    }
    var urls = scScriptUrls();
    var jobs = urls.map(function (u) {
      return scFetch(u).then(function (t) {
        read++;
        var sn = anSnips(t, re, 3);
        if (sn.length) hits.push({ name: anUrl(u), n: anCount(t, re), snips: sn });
      }, function (e) { failed.push(anUrl(u) + ' (' + (e && e.message ? e.message : e) + ')'); });
    });
    Promise.all(jobs).then(function () {
      var J = [];
      an.jsNote = 'JS ' + read + '/' + urls.length + '개 읽음' + (failed.length ? ', 실패 ' + failed.length : '');
      J.push('', '## JS에서 검색어 (' + an.jsNote + ', 일치 ' + hits.length + '곳)');
      if (!hits.length) J.push('없음');
      var shown = 0;
      hits.sort(function (a, b) { return b.n - a.n; }).forEach(function (h) {
        if (shown >= AN_JS_MAX) return;
        J.push('- ' + h.name + ' (' + h.n + '곳)');
        h.snips.forEach(function (s) { J.push('    ' + s); });
        shown++;
      });
      if (hits.length > AN_JS_MAX) J.push('… 외 ' + (hits.length - AN_JS_MAX) + '개 파일');
      if (failed.length) J.push('못 읽은 JS: ' + failed.slice(0, 10).join(' / '));
      finish(J);
    });
  }

  function anBar() {
    if (!an.root) return;
    var b = an.root.querySelectorAll('.esp-an-bar span');
    for (var i = 0; i < b.length; i++) {
      var act = b[i].getAttribute('data-act');
      b[i].className = 'esp-an-btn' + (act === 'run' ? ' esp-primary' : '') + ((an.busy || (act === 'copy' && !an.report)) ? ' esp-off' : '');
    }
  }

  function anBuild(el) {
    if (!el) return;
    var root = document.createElement('div');
    root.id = AN_ID;
    root.innerHTML =
      '<div class="esp-an-bar"><span data-act="run">분석하기</span><span data-act="copy">복사</span></div>' +
      '<div class="esp-an-opt"><input type="search" placeholder="찾을 글자 (예: 쿠폰, coupon) — 비워도 됨" autocapitalize="off" autocorrect="off" spellcheck="false">' +
      '<label><input type="checkbox" checked> JS 파일까지</label></div>' +
      '<div class="esp-an-msg">Elements 탭에서 궁금한 요소를 먼저 고르면 그 요소에 붙은 코드도 모아요. 검색어는 쉼표로 여러 개.</div>' +
      '<pre class="esp-an-out"></pre>' +
      '<textarea class="esp-an-ta" readonly tabindex="-1" aria-hidden="true"></textarea>';
    root.addEventListener('click', function (e) {
      var b = e.target && e.target.closest ? e.target.closest('[data-act]') : null;
      if (!b || !root.contains(b)) return;
      var act = b.getAttribute('data-act');
      if (act === 'run') anRun();
      else if (act === 'copy' && an.report && !an.busy) {
        var ta = root.querySelector('.esp-an-ta');
        ta.value = an.report;
        copyText(ta, an.report, function (t) { anSay(t === '복사됨' ? '복사됨 (' + an.report.length.toLocaleString() + '자)' : t, t.indexOf('실패') >= 0); });
      }
    });
    root.querySelector('input[type="search"]').addEventListener('keydown', function (e) {
      if (e.key === 'Enter') { e.preventDefault(); this.blur(); anRun(); }
    });
    el.appendChild(root);
    an.root = root;
    anBar();
  }

  function anShown() {
    if (!an.root) return;
    var c = themeColors();
    for (var k in c) an.root.style.setProperty(k, c[k]);
  }

  function addAnalyzeTool(er) {
    if (!er || typeof er.add !== 'function') { an.reg = '불가 — 이 실행 환경에선 Eruda가 안 보임'; return; }
    try { if (er.get(AN_NAME)) { an.reg = '등록됨'; return; } } catch (e) {}
    an.root = null;
    try {
      er.add({
        name: AN_NAME,
        init: function ($el) { this._$el = $el; anBuild($el && ($el.get ? $el.get(0) : $el[0])); },
        show: function () { this._$el.show(); anShown(); return this; },
        hide: function () { this._$el.hide(); return this; },
        destroy: function () { this._$el.remove(); an.root = null; }
      });
      an.reg = an.root ? '등록됨' : '등록됐지만 화면을 못 만듦';
    } catch (e) { an.reg = '실패 — ' + (e && e.message ? e.message : e); log('분석 탭 등록 실패', e); }
  }

  // ───── 감시: Eruda가 나중에 뜨거나 다시 켜질 때 / Elements가 늦게 그려질 때 ─────
  var lastHost = null, innerObs = null;
  function watchInner() {
    var host = getHost();
    if (!host || host === lastHost || typeof MutationObserver === 'undefined') return;
    lastHost = host;
    if (innerObs) innerObs.disconnect();
    var root = host.shadowRoot || host;
    innerObs = new MutationObserver(function () {
      var hb = hasEditButtons();
      if (!q('#' + STYLE_ID) || !hb.main || !hb.find) applyPatch();
    });
    innerObs.observe(root, { childList: true, subtree: true });
  }

  function watchHost() {
    if (st.observing || typeof MutationObserver === 'undefined') return;
    var target = document.documentElement;
    if (!target) return;
    new MutationObserver(function (records) {
      for (var i = 0; i < records.length; i++) {
        var added = records[i].addedNodes;
        for (var j = 0; j < added.length; j++) {
          if (added[j].id === 'eruda') {
            // Eruda를 껐다 켜면 Info·Snippets 탭도 새로 만들어지므로 진단·메뉴도 다시 등록
            setTimeout(function () { applyPatch(); watchInner(); registerDiag(getEruda()); }, 0);
            return;
          }
        }
      }
    }).observe(target, { childList: true }); // 직계 자식만 감시(가벼움). #eruda는 <html> 바로 아래에 붙음
    st.observing = true;
  }

  // ───── 진단 ─────
  function probe(el) {
    if (!el) return null;
    var c = getComputedStyle(el);
    return {
      sel: c.webkitUserSelect || c.userSelect || '',
      callout: c.webkitTouchCallout || '(미지원)'
    };
  }

  function fmt(p) {
    if (!p) return '요소 없음 (Elements 탭을 한 번 열고 다시 확인)';
    return 'user-select=' + p.sel + ', touch-callout=' + p.callout;
  }

  function diagnose() {
    var host = getHost();
    var sr = host && host.shadowRoot;
    var er = getEruda();
    var gi = null;
    try { if (typeof GM_info !== 'undefined') gi = GM_info; } catch (e) {}

    var styleOk = !!(host && q('#' + STYLE_ID));
    var tree = probe(q('#eruda-elements .luna-dom-viewer-tree-item'));
    var attr = probe(q('#eruda-elements .eruda-attributes'));
    var styles = probe(q('#eruda-elements .eruda-styles'));
    var btns = host ? hasEditButtons() : { main: false, detail: false, find: false };
    var cur = host ? getCurNode() : { err: '-' };
    var canEdit = !!er;

    var selOk = styleOk && tree && tree.sel === 'text';
    var ok = selOk && btns.main && btns.find && canEdit;
    var verdict;
    if (!host) verdict = '❌ Eruda 화면이 없음 — ' + (st.initError || '아직 안 뜸');
    else if (!styleOk) verdict = '❌ 패치 스타일이 안 들어감';
    else if (!tree) verdict = '⚠️ Elements 탭이 아직 그려지지 않음 — 탭을 연 뒤 다시 확인';
    else if (!selOk) verdict = '❌ 스타일은 들어갔지만 선택 불가로 계산됨';
    else if (!btns.main || !btns.find) verdict = '⚠️ 선택은 정상, ✎/🔍 버튼이 안 붙음';
    else if (!canEdit) verdict = '⚠️ 선택은 정상, 수정·검색은 불가 — Eruda가 다른 실행 환경에서 뜸';
    else verdict = '✅ 정상 — 선택·복사·수정·검색 가능';

    return {
      ok: ok,
      lines: [
        ['판정', verdict],
        ['패치 버전', VERSION],
        ['스크립트 관리자', gi ? ((gi.scriptHandler || '?') + ' ' + (gi.version || '')) : 'GM_info 없음'],
        ['Eruda', er ? ('v' + (er.version || '?')) : '이 실행 환경에선 안 보임'],
        ['Eruda를 띄운 쪽', st.source],
        ['초기화 오류', st.initError || '없음'],
        ['Shadow DOM', host ? (sr ? '사용' : '미사용') : '-'],
        ['패치 스타일', styleOk ? ('있음 (삽입 ' + st.applyCount + '회)') : '없음'],
        ['DOM 트리', fmt(tree)],
        ['속성 패널', fmt(attr)],
        ['스타일 패널', fmt(styles)],
        ['✎ 버튼', '트리 ' + (btns.main ? '있음' : '없음') + ' / 상세 ' + (btns.detail ? '있음' : '없음')],
        ['🔍 버튼', btns.find ? '있음' : '없음'],
        ['마지막 검색', srch.last],
        ['바로가기 탭', sc.reg + ' / ' + sc.last + (sc.failed.length ? ' / 못 읽은 JS ' + sc.failed.length + '개' : '') + (sc.csp ? ' / CSP 막힘 ' + sc.csp + '회' : '')],
        ['Console 모두 복사', cc.state + ' / 복사 ' + cc.copies + '회 / 마지막: ' + cc.last],
        ['분석 탭', an.reg + ' / 마지막: ' + an.last + ' / 실행 환경: ' + (an.world || '아직 확인 안 함')],
        ['톱니 버튼', (gear.hidden ? '숨김' : '보임') + ' (길게 눌러 전환 ' + gear.toggles + '회, 건드려서 잠깐 보임 ' + gear.peeks + '회, 연결 ' + (gear.bound && gear.bound.isConnected ? '됨' : (q('.eruda-entry-btn[data-esp-gear]') ? '다른 쪽 스크립트가 담당' : '안 됨')) + ', 탭 막기 ' + gear.clickBlock + ')'],
        ['선택된 노드', cur.node ? nodeLabel(cur.node) : cur.err],
        ['수정 횟수', st.editCount + '회 (되돌리기 ' + undoStack.length + '개 대기)'],
        ['마지막 수정', st.lastEdit],
        ['호스트 감시', st.observing ? '켜짐' : '꺼짐'],
        ['아이콘 글꼴', fonts.blocked ? ('보안 정책(CSP)에 막힘 ' + fonts.blocked + '개 → 직접 넣어 살림 (성공 ' + fonts.fixed + ', 실패 ' + fonts.failed + ')')
          : (fonts.failed ? '실패 ' + fonts.failed + '개' : '정상')],
        ['UA', navigator.userAgent]
      ]
    };
  }

  function esc(s) {
    return String(s).replace(/[&<>"]/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c];
    });
  }

  function diagText() {
    return diagnose().lines.map(function (l) { return l[0] + ': ' + l[1]; }).join('\n');
  }

  function registerDiag(er) {
    // 콘솔에서 직접 부를 수 있게
    try {
      window.__erudaSelectPatch = {
        version: VERSION, diagnose: diagnose, text: diagText, reapply: applyPatch,
        edit: openEditor, undo: undoLast, _apply: applyEdit,
        search: openSearch, _find: findMatches, toggleGear: toggleGear,
        shortcut: { scan: scScan, testAll: scTestAll, state: sc },
        analyze: { run: anRun, text: function () { return an.report; }, state: an },
        consoleCopy: { text: function () { var b = q('#eruda-console .eruda-control'), lg = b && ccLogger(b); return lg ? ccText(lg).text : null; }, state: { get state() { return cc.state; }, get copies() { return cc.copies; }, get last() { return cc.last; } } }
      };
    } catch (e) {}
    if (!er) return;
    addShortcutTool(er);
    addAnalyzeTool(er);
    // Info·Snippets 탭마다 한 번만 등록 (Eruda를 껐다 켜면 탭이 새로 만들어지므로 그때는 다시 등록)
    var info = null, snip = null;
    try { info = er.get('info'); snip = er.get('snippets'); } catch (e) {}
    // Eruda > Info 탭에 진단 항목 추가 (Info 탭을 열 때마다 새로 계산)
    if (info && !info.__espDiag) try {
      info.__espDiag = VERSION;
      info.add('선택·수정·검색 패치 진단', function () {
        return diagnose().lines.map(function (l) {
          return '<b>' + esc(l[0]) + '</b>: ' + esc(l[1]);
        }).join('<br>');
      });
    } catch (e) { log('Info 탭 등록 실패', e); }
    // Eruda > Snippets 탭에 '다시 적용 + 진단' 버튼 추가 — 찾기 쉽게 맨 위로
    if (snip && !snip.__espSnip) try {
      snip.__espSnip = VERSION;
      var SNIP_NAME = '선택·수정·검색 패치: 다시 적용 + 진단';
      snip.add(SNIP_NAME, function () {
        applyPatch();
        log('\n' + diagText());
      }, '패치를 다시 넣고 진단 결과를 Console 탭에 출력');
      // Eruda의 add()는 항상 맨 아래에 붙임 → 내부 목록에서 맨 앞으로 옮기고 다시 그림 (내부 구조가 바뀌면 그냥 맨 아래에 둠)
      var list = snip._snippets;
      if (Array.isArray(list) && typeof snip._render === 'function') {
        for (var i = list.length - 1; i > 0; i--) {
          if (list[i].name === SNIP_NAME) { list.unshift(list.splice(i, 1)[0]); snip._render(); break; }
        }
      }
    } catch (e) { log('Snippets 등록 실패', e); }
  }

  // ───── 5. 북마클릿으로 켜고 끄기 ─────
  // 북마클릿은 DOM 이벤트로 신호만 보냄 → 실행 환경이 달라도(wBlock 격리 환경 등) 이 스크립트가 직접 켜고 끔
  var IS_BM = typeof __ESP_BOOKMARKLET__ !== 'undefined'; // 북마클릿 버전은 감싸는 코드에서 정의함

  function turnOn() {
    if (getHost()) return;
    var e = getEruda();
    if (!e) return; // 이 스크립트가 Eruda를 못 받은 경우(AMD 사이트 등) → 북마클릿이 받아 온 뒤 다시 신호를 보냄
    try { e.init({ useShadowDom: USE_SHADOW_DOM }); }
    catch (x) { st.initError = 'eruda.init() 오류: ' + (x && x.message ? x.message : x); return; }
    if (st.initError && st.initError.indexOf('해결됨') < 0) st.initError += ' → 북마클릿으로 해결됨';
    st.source = IS_BM ? '북마클릿' : '북마클릿 신호로 이 유저스크립트가 띄움';
    setGearHidden(false); // 켤 때는 톱니가 보이게
    applyPatch();
    watchInner();
    registerDiag(e);
    log('Eruda 켬 (북마클릿)');
  }

  function turnOff() {
    var e = getEruda();
    if (!e || !getHost()) return;
    try { e.destroy(); } catch (x) { log('Eruda 끄기 실패', x); return; }
    if (innerObs) innerObs.disconnect();
    innerObs = null; lastHost = null; gear.bound = null;
    st.source = '꺼짐 (북마클릿)';
    log('Eruda 끔 (북마클릿)');
  }

  document.addEventListener('esp-eruda-on', turnOn);
  document.addEventListener('esp-eruda-off', turnOff);

  // ───── 실행 ─────
  var er = getEruda();
  if (getHost()) {
    st.source = '이미 페이지에 있음 (다른 방법으로 로드됨)';
  } else if (LOAD_ERUDA) {
    if (!er) {
      var amd = false;
      try { amd = typeof define === 'function' && !!define.amd; } catch (e) {}
      st.source = '로드 실패';
      st.initError = amd
        ? '이 사이트가 AMD(define)를 써서 Eruda가 전역에 안 잡힘'
        : '@require로 Eruda를 못 받음 (네트워크·차단 앱 확인)';
    } else {
      try {
        er.init({ useShadowDom: USE_SHADOW_DOM });
        st.source = IS_BM ? '북마클릿' : '이 유저스크립트 (@require)';
      } catch (e) {
        st.initError = 'eruda.init() 오류: ' + (e && e.message ? e.message : e);
      }
    }
  } else {
    st.source = '대기 중 (LOAD_ERUDA=false — 다른 방법으로 띄우면 자동 적용)';
  }

  applyPatch();
  watchHost();
  watchInner();
  registerDiag(getHost() ? er : null);

  var d = diagnose();
  log(diagText().split('\n').slice(0, 8).join(' | '));
})();
