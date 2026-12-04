// developer_test/TST-02-UT-1045/year-month-bidirectional-check.js
// REQ-02-IN-006（D3 重排）：年度录入 ↔ 分段月度录入 双向等价同源。
// 纯函数单测（calculator/inputPageModel.js），node 独立入口：
//   node developer_test/TST-02-UT-1045/year-month-bidirectional-check.js
// 覆盖：年→月年额÷实际月数 k（k<12/不连续/跨年，禁÷12）、月→年自然年归并（跨年拆分、
//       同年多段、缺口 k<12、重叠后段覆盖、金额加权）、双向幂等 Δ=0、混合身份保数据不压平、
//       旧年行（无 monthsMask）既有连续手工流程零回归。
'use strict';
var assert = require('assert');
var path = require('path');
var M = require(path.resolve(__dirname, '../../calculator/inputPageModel.js'));

var pass = 0;
function ok(cond, msg) { assert.ok(cond, msg); pass++; }
function eq(actual, expected, msg) { assert.deepStrictEqual(actual, expected, msg); pass++; }
function approxEq(a, b, eps, msg) { assert.ok(Math.abs(a - b) <= eps, msg + ' (got ' + a + ', want ' + b + ')'); pass++; }

// ---- 1. 年→月：年额 ÷ 实际缴费月数 k（禁 ÷12） ----
(function () {
  // e7-my1 2026：年 287562，1~8 月 k=8 → 月 35945.25（不是 287562/12）
  var s = M.yearRowsToSegments([
    { year: '2026', startMonth: '1', months: '8', annualBase: '287562', type: 'enterprise' }
  ]);
  eq(s, [{ type: 'enterprise', startYM: '2026-01', endYM: '2026-08', baseMonthly: 35945.25 }],
    '年→月 2026 k=8 ÷8=35945.25');
  approxEq(s[0].baseMonthly, 287562 / 8, 1e-9, '严禁 ÷12');

  // 2000 年起始月 11、k=2 → 2000-11~2000-12，月 500
  var s2 = M.yearRowsToSegments([
    { year: '2000', startMonth: '11', months: '2', annualBase: '1000', type: 'enterprise' }
  ]);
  eq(s2, [{ type: 'enterprise', startYM: '2000-11', endYM: '2000-12', baseMonthly: 500 }],
    '年→月 2000 k=2 startMonth=11');
})();

// ---- 2. 年→月：旧年行可跨年连续排月（REQ-02-IN-006 修正：不再截断到 12 月） ----
(function () {
  // IN-008 锚点：2027 总额 218088，9 月起 k=6 → 月 36348，段 2027-09~2028-02
  var s = M.yearRowsToSegments([
    { year: '2027', startMonth: '9', months: '6', annualBase: '218088', type: 'enterprise' }
  ]);
  eq(s, [{ type: 'enterprise', startYM: '2027-09', endYM: '2028-02', baseMonthly: 36348 }],
    '年→月跨年 2027-09 k=6 → 2028-02 月36348（非÷12）');
})();

// ---- 3. 月→年：跨年月段按自然年拆两年 ----
(function () {
  var rows = M.segmentsToYearRows([
    { type: 'enterprise', startYM: '2025-11', endYM: '2026-02', baseMonthly: 1000 }
  ]);
  eq(rows, [
    { year: '2025', startMonth: '11', months: '2', annualBase: '2000', type: 'enterprise',
      zValue: '', monthsMask: '000000000011', mixedYear: false },
    { year: '2026', startMonth: '1', months: '2', annualBase: '2000', type: 'enterprise',
      zValue: '', monthsMask: '110000000000', mixedYear: false }
  ], '月→年跨年段拆为两年各 k=2 年额2000');
})();

// ---- 4. 月→年：同年不连续多段归并一行，k=去重月数（缺口 k<12） ----
(function () {
  var rows = M.segmentsToYearRows([
    { type: 'enterprise', startYM: '2030-03', endYM: '2030-03', baseMonthly: 3000 },
    { type: 'enterprise', startYM: '2030-05', endYM: '2030-05', baseMonthly: 3000 },
    { type: 'enterprise', startYM: '2030-07', endYM: '2030-07', baseMonthly: 3000 }
  ]);
  eq(rows.length, 1, '不连续三段同年同身份归并一行');
  eq(rows[0].months, '3', 'k=去重月总数3（缺口 k<12）');
  eq(rows[0].startMonth, '3', '起始月=最早缴费月');
  eq(rows[0].annualBase, '9000', '年基数=Σ(月基数×月数)=9000');
  eq(rows[0].monthsMask, '001010100000', '掩码记录 3/5/7 月（位3/5/7）');
})();

// ---- 5. 年→月：按掩码逐位复原不连续段（不丢月、不错位） ----
(function () {
  var rows = [{ year: '2030', startMonth: '3', months: '3', annualBase: '9000',
    type: 'enterprise', monthsMask: '001010100000', mixedYear: false, zValue: '' }];
  var segs = M.yearRowsToSegments(rows);
  eq(segs, [
    { type: 'enterprise', startYM: '2030-03', endYM: '2030-03', baseMonthly: 3000 },
    { type: 'enterprise', startYM: '2030-05', endYM: '2030-05', baseMonthly: 3000 },
    { type: 'enterprise', startYM: '2030-07', endYM: '2030-07', baseMonthly: 3000 }
  ], '掩码复原不连续三段，月基数=年额/实际k=3000');
})();

// ---- 6. 双向幂等：年→月→年→月 完全一致（不丢段/不重复累计） ----
(function () {
  var yearRows = [
    { year: '2000', startMonth: '11', months: '2', annualBase: '1000', type: 'enterprise' },
    { year: '2026', startMonth: '1', months: '8', annualBase: '287562', type: 'enterprise' }
  ];
  var segA = M.yearRowsToSegments(yearRows);
  var yrA = M.segmentsToYearRows(segA);
  var segB = M.yearRowsToSegments(yrA);
  var yrB = M.segmentsToYearRows(segB);
  eq(segA, segB, '幂等：月段来回投影一致');
  eq(yrA, yrB, '幂等：年行来回投影一致');
  // 年总额守恒：展开后所有月段 月基数×月数之和 = 年额之和
  var totalAnnual = 1000 + 287562;
  var totalFromSeg = segA.reduce(function (sum, s) {
    var n = (require(path.resolve(__dirname, '../../calculator/dateUtil.js'))).monthsBetween(s.startYM, s.endYM);
    return sum + s.baseMonthly * n;
  }, 0);
  approxEq(totalFromSeg, totalAnnual, 1e-6, '金额守恒 Σ月基数×月数=年额');
})();

// ---- 7. 混合身份同年：按 年×身份 拆两行并标 mixedYear，不压平不丢数据 ----
(function () {
  var rows = M.segmentsToYearRows([
    { type: 'enterprise', startYM: '2030-01', endYM: '2030-06', baseMonthly: 1000 },
    { type: 'flexible', startYM: '2030-07', endYM: '2030-12', baseMonthly: 2000 }
  ]);
  eq(rows.length, 2, '混合身份产出 2 行');
  ok(rows.every(function (r) { return r.mixedYear === true; }), '两行均标 mixedYear');
  eq(rows[0].type, 'enterprise', '首行 enterprise（k=6 年额6000）');
  eq(rows[0].annualBase, '6000', 'enterprise 年额 6000');
  eq(rows[1].type, 'flexible', '次行 flexible（k=6 年额12000）');
  eq(rows[1].annualBase, '12000', 'flexible 年额 12000');
  // 还原回月段仍为两种身份、金额不丢
  var back = M.yearRowsToSegments(rows);
  eq(back.map(function (s) { return s.type; }), ['enterprise', 'flexible'], '混合身份还原');
  approxEq(back[0].baseMonthly, 1000, 1e-9, 'enterprise 月基数还原 1000');
  approxEq(back[1].baseMonthly, 2000, 1e-9, 'flexible 月基数还原 2000');
})();

// ---- 8. 重叠月段：后段覆盖（与引擎 buildMonthMap 一致），年额不重复累计 ----
(function () {
  var rows = M.segmentsToYearRows([
    { type: 'enterprise', startYM: '2030-01', endYM: '2030-03', baseMonthly: 1000 },
    { type: 'enterprise', startYM: '2030-03', endYM: '2030-04', baseMonthly: 2000 }
  ]);
  eq(rows.length, 1, '重叠同年同身份归并一行');
  eq(rows[0].months, '4', '覆盖后去重月数 4（1,2,3,4）');
  eq(rows[0].annualBase, '6000', '后段覆盖：1000×2+2000×2=6000（3月按2000）');
})();

// ---- 9. 同年两段不同月基数：年额加权求和，往返月基数=加权均值 ----
(function () {
  var rows = M.segmentsToYearRows([
    { type: 'enterprise', startYM: '2030-01', endYM: '2030-06', baseMonthly: 1000 },
    { type: 'enterprise', startYM: '2030-07', endYM: '2030-12', baseMonthly: 3000 }
  ]);
  eq(rows[0].annualBase, '24000', '加权年额 6×1000+6×3000=24000');
  var segs = M.yearRowsToSegments(rows);
  approxEq(segs[0].baseMonthly, 2000, 1e-9, '往返月基数=年额/k=2000（加权均值，金额守恒）');
})();

// ---- 10. 无效/空数据安全处理 ----
(function () {
  eq(M.yearRowsToSegments([]), [], '空年行→空月段');
  eq(M.segmentsToYearRows([]), [], '空月段→空年行');
  eq(M.yearRowsToSegments([
    { year: '', startMonth: '1', months: '12', annualBase: '', type: 'enterprise' }
  ]), [], '空白年行跳过');
  eq(M.segmentsToYearRows([
    { type: 'enterprise', startYM: '', endYM: '', baseMonthly: '' }
  ]), [], '空白月段跳过');
  // 掩码工具
  eq(M.maskFromMonths({ 1: true, 12: true }), '100000000001', 'mask 1月+12月');
  eq(M.monthsFromMask('100000000001'), [1, 12], 'unmask 1月+12月');
  eq(M.maskCount('001010100000'), 3, 'maskCount=3');
})();

console.log('TST-02-UT-1045 pass=' + pass + ' fail=0');
