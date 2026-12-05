// developer_test/TST-02-UT-1046/shared-entry-mode-projection-check.js
// TST-02-UT-1046（REQ-02-IN-006 task-117，owner=developer）node 断言，纯逻辑不依赖微信运行时。
// 背景：方案比较页 pages/compare 复用 components/shared-data/shared-data；task-97(99c364a)
//   只在 pages/index.setEntryMode 接了双向投影，shared-data.setEntryMode 仅 setData，
//   导致比较页年↔月切换不生效（spec §10.3a (9) 已列为 task-117 缺口）。
// 覆盖契约：
//   ① inputPageModel.entryModeSwitchPatch 是两页唯一同源出口：withZ 开关分别服务基本页/共享组件，
//      年→月÷当年实际 k（禁÷12）、月→年按自然年×身份归并（mask/跨年/混合身份）、双向幂等；
//   ② shared-data 组件 setEntryMode 切换瞬间双向投影（yearRows↔segments 同步变化），
//      同模式重复点击幂等不投影、不丢段；切换后 contextchange 通知页面；
//   ③ shared-data.applyPrefill 导入文件后：月度模式同步投影消除占位段、年度模式给月段时反向归并；
//      onYearRow 手改年份/月数清 monthsMask 回连续语义；
//   ④ inputValidator.expandYearRows（比较页 buildSharedInput 年度模式展开）已改走
//      inputPageModel.yearRowsToSegments，支持 monthsMask；年度/月度两条构造路径引擎 segments Δ=0；
//   ⑤ 同输入下 buildSharedInput 两种 entryMode 得到的引擎入参逐字段一致（跨页 Δ=0 的数据前提）。
'use strict';
var path = require('path');
var ROOT = path.join(__dirname, '..', '..');
var M = require(path.join(ROOT, 'calculator', 'inputPageModel.js'));
var V = require(path.join(ROOT, 'calculator', 'inputValidator.js'));
var D = require(path.join(ROOT, 'calculator', 'dateUtil.js'));
var P = require(path.join(ROOT, 'constants', 'policyData.js'));
var A = require(path.join(ROOT, 'developer_test', 'common', 'assert-ok.js')).create('TST-02-UT-1046');

function j(o) { return JSON.stringify(o); }

// ---------- ① entryModeSwitchPatch：同源出口 ----------
// 年→月（共享组件 withZ=false）：2027 年额 218088、k=6 自 9 月起跨年
(function () {
  var data = {
    entryMode: 'year',
    yearRows: [
      { year: '2027', startMonth: '9', months: '6', annualBase: '218088', type: 'enterprise', zValue: '' }
    ],
    segments: []
  };
  var patch = M.entryModeSwitchPatch(data, 'month', { withZ: false });
  A.eq(patch.entryMode, 'month', '① patch.entryMode=month');
  A.eq(patch.segments.length, 1, '① 年→月展开 1 段');
  A.eq(patch.segments[0].startYM, '2027-09', '① 段起 2027-09');
  A.eq(patch.segments[0].endYM, '2028-02', '① 段跨年止 2028-02');
  A.approx(patch.segments[0].baseMonthly, 36348, 1e-6, '① 月基数=218088÷6=36348（严禁÷12）');
  A.ok(!('zValue' in patch.segments[0]), '① withZ=false 月段不引入 zValue');
})();

// 年→月（基本页 withZ=true）：月段带 Z；2027 年 36348 → Z=1.5（整年 C×12 对齐）
(function () {
  var data = {
    entryMode: 'year',
    customCYearText: '',
    yearRows: [
      { year: '2027', startMonth: '9', months: '6', annualBase: '218088', type: 'enterprise', zValue: '1.5' }
    ],
    segments: []
  };
  var patch = M.entryModeSwitchPatch(data, 'month', { withZ: true, parseCustomCYear: function () { return {}; } });
  A.ok('zValue' in patch.segments[0], '① withZ=true 月段带 zValue');
  A.approx(Number(patch.segments[0].zValue), 3.0, 1e-3, '① 月段 Z=36348÷C≈3.0（段级指数；年 Z 整年对齐=1.5 见 §10.3a(6)，两口径各管一段）');
})();

// 月→年（withZ=false）：跨年段拆两年 + 缺口 mask
(function () {
  var data = {
    entryMode: 'month',
    segments: [
      { type: 'enterprise', startYM: '2025-11', endYM: '2026-02', baseMonthly: '1000' }
    ],
    yearRows: []
  };
  var patch = M.entryModeSwitchPatch(data, 'year', { withZ: false });
  A.eq(patch.entryMode, 'year', '① 月→年 patch.entryMode=year');
  A.eq(patch.yearRows.length, 2, '① 跨年段拆成 2 个自然年行');
  A.eq(patch.yearRows[0].year, '2025', '① 首行 2025');
  A.eq(patch.yearRows[0].months, '2', '① 2025 落 2 个月（11/12）');
  A.eq(patch.yearRows[0].annualBase, '2000', '① 2025 年额 2000');
  A.eq(patch.yearRows[1].year, '2026', '① 次行 2026');
  A.eq(patch.yearRows[1].months, '2', '① 2026 落 2 个月（1/2）');
  A.eq(patch.yearRows[1].annualBase, '2000', '① 2026 年额 2000');
  A.eq(patch.yearRows[1].monthsMask, '110000000000', '① mask 记 1/2 月');
})();

// 月→年（withZ=true）年行回填 zValue
(function () {
  var data = {
    entryMode: 'month',
    customCYearText: '',
    segments: [{ type: 'enterprise', startYM: '2024-01', endYM: '2024-12', baseMonthly: '10827' }],
    yearRows: []
  };
  var patch = M.entryModeSwitchPatch(data, 'year', { withZ: true, parseCustomCYear: function () { return {}; } });
  A.eq(patch.yearRows.length, 1, '① withZ=true 归并 1 行');
  A.eq(typeof patch.yearRows[0].zValue, 'string', '① 年行 zValue 为字符串');
  A.ok(patch.yearRows[0].zValue !== '', '① 年行 zValue 已回算非空');
})();

// 双向幂等（withZ=false，模拟比较页连切两次）：月→年→月段集合一致
(function () {
  var seg0 = [
    { type: 'enterprise', startYM: '2000-11', endYM: '2000-12', baseMonthly: '500' },
    { type: 'enterprise', startYM: '2026-01', endYM: '2026-08', baseMonthly: '35945.25' },
    { type: 'flexible', startYM: '2026-03', endYM: '2026-06', baseMonthly: '9000' }
  ];
  var toYear = M.entryModeSwitchPatch({ entryMode: 'month', segments: seg0 }, 'year', { withZ: false });
  var toMonth = M.entryModeSwitchPatch({ entryMode: 'year', yearRows: toYear.yearRows }, 'month', { withZ: false });
  var toYear2 = M.entryModeSwitchPatch({ entryMode: 'month', segments: toMonth.segments }, 'year', { withZ: false });
  A.eq(j(toYear.yearRows), j(toYear2.yearRows), '① 月→年→月→年：年行幂等（不丢段/不重复累计）');
  // 金额守恒：后段覆盖语义下 2026-03~06 被 flexible 9000 覆盖 enterprise
  var monthMap = {};
  toMonth.segments.forEach(function (s) {
    var p0 = s.startYM.split('-'), p1 = s.endYM.split('-');
    var i0 = +p0[0] * 12 + (+p0[1] - 1), i1 = +p1[0] * 12 + (+p1[1] - 1);
    for (var i = i0; i <= i1; i++) monthMap[i] = { type: s.type, base: s.baseMonthly };
  });
  var keys = Object.keys(monthMap).map(Number).sort(function (a, b) { return a - b; });
  A.eq(keys.length, 10, '① 去重后总缴费月=10（2000 两月 + 2026 八个月位；重叠 2026-03~06 后段覆盖不重复）');
  A.eq(Number(monthMap[2026 * 12 + 2].base), 9000, '① 重叠 2026-03 后段 flexible 9000 覆盖');
  A.eq(monthMap[2026 * 12 + 2].type, 'flexible', '① 重叠月身份随后段');
})();

// ---------- ②③④ shared-data 组件 harness ----------
var events = [];
var savedComponent = global.Component;
global.Component = function (cfg) { global.__SD_CFG117__ = cfg; };
delete require.cache[require.resolve(path.join(ROOT, 'components', 'shared-data', 'shared-data.js'))];
require(path.join(ROOT, 'components', 'shared-data', 'shared-data.js'));
global.Component = savedComponent;
var cfg = global.__SD_CFG117__;

// 简易 wx stub（storage 内存化）
var storage = {};
global.wx = {
  getStorageSync: function (k) { return storage[k]; },
  setStorageSync: function (k, v) { storage[k] = v; },
  removeStorageSync: function (k) { delete storage[k]; },
  showToast: function () {}
};

function makeInst(initialData) {
  var inst = {
    data: JSON.parse(JSON.stringify(cfg.data)),
    setData: function (patch, cb) {
      Object.keys(patch).forEach(function (k) {
        if (k.indexOf('[') === -1) { inst.data[k] = patch[k]; return; }
        var mm = k.match(/^([^\[]+)\[(\d+)\]\.?(.*)$/);
        if (mm) {
          if (mm[3] === '') { inst.data[mm[1]][+mm[2]] = patch[k]; }
          else { inst.data[mm[1]][+mm[2]][mm[3]] = patch[k]; }
        }
      });
      if (cb) cb();
    },
    triggerEvent: function (name, detail) { events.push({ name: name, detail: detail }); }
  };
  Object.keys(cfg.methods || {}).forEach(function (k) { inst[k] = cfg.methods[k].bind(inst); });
  if (initialData) Object.assign(inst.data, JSON.parse(JSON.stringify(initialData)));
  return inst;
}
function tap(v) { return { currentTarget: { dataset: { v: v } } }; }

// ② 年→月切换：组件内 yearRows 投影到 segments
events.length = 0;
(function () {
  var sd = makeInst({
    entryMode: 'year',
    yearRows: [
      { year: '2024', startMonth: '1', months: '12', annualBase: '120000', type: 'enterprise', zValue: '' },
      { year: '2025', startMonth: '3', months: '3', annualBase: '30000', type: 'flexible', zValue: '',
        monthsMask: '001010100000', mixedYear: false }
    ],
    segments: [{ type: '', startYM: '', endYM: '', baseMonthly: '' }]
  });
  sd.setEntryMode(tap('month'));
  A.eq(sd.data.entryMode, 'month', '② 切到月度 entryMode=month');
  // 2024 连续 12 月 10000；2025 mask 3/5/7 月各 10000
  var segs = sd.data.segments;
  A.eq(segs.length, 4, '② 投影：2024 一段 + 2025 掩码三段 = 4 段');
  A.eq(segs[0].startYM, '2024-01', '② 2024 段起 2024-01');
  A.eq(segs[0].endYM, '2024-12', '② 2024 段止 2024-12');
  A.approx(segs[0].baseMonthly, 10000, 1e-6, '② 2024 月基数 10000');
  A.eq(segs[1].startYM, '2025-03', '② 掩码首段 2025-03');
  A.eq(segs[2].startYM, '2025-05', '② 掩码次段 2025-05');
  A.eq(segs[3].startYM, '2025-07', '② 掩码三段 2025-07');
  A.approx(segs[3].baseMonthly, 10000, 1e-6, '② 2025 月基数 30000÷3=10000');
  A.ok(events.some(function (e) { return e.name === 'contextchange'; }), '② 切换后 triggerEvent(contextchange)');
  var ctxEvt = events.filter(function (e) { return e.name === 'contextchange'; }).pop();
  A.eq(ctxEvt.detail.ctx.historyEndYM, '2025-07', '② contextchange 历史末月=投影段末月 2025-07');

  // 月→年切回：年行还原（2025 mask 保持，2024 连续）
  sd.setEntryMode(tap('year'));
  A.eq(sd.data.entryMode, 'year', '② 切回年度 entryMode=year');
  var rows = sd.data.yearRows;
  A.eq(rows.length, 2, '② 切回后 2 行');
  var r2025 = rows.filter(function (r) { return r.year === '2025'; })[0];
  A.eq(r2025.monthsMask, '001010100000', '② 切回 2025 mask 逐位保持');
  A.eq(r2025.annualBase, '30000', '② 切回 2025 年额 30000 不变');
  A.eq(r2025.type, 'flexible', '② 切回 2025 身份 flexible 不串');

  // 再切月：段数仍 4，幂等
  sd.setEntryMode(tap('month'));
  A.eq(sd.data.segments.length, 4, '② 年→月再次切换段数 4 幂等');
})();

// ② 同模式重复点击：直接 return，不重复通知/不投影
(function () {
  var sd = makeInst({ entryMode: 'year' });
  var before = events.length;
  sd.setEntryMode(tap('year'));
  A.eq(events.length, before, '② 同年模式点击不触发任何动作');
})();

// ③ applyPrefill：月度模式下文件回填 yearRows，segments 必须同步投影（消除占位段）
(function () {
  var sd = makeInst({
    entryMode: 'month',
    segments: [{ type: 'enterprise', startYM: '2000-01', endYM: '2000-12', baseMonthly: '1' }]
  });
  sd.applyPrefill({
    entryMode: 'year',
    genderFromFile: true,
    gender: 'male',
    yearRows: [
      { year: '2020', startMonth: '1', months: '12', annualBase: '60000', type: 'enterprise' }
    ]
  });
  A.eq(sd.data.entryMode, 'year', '③ 文件带 entryMode=year → 切到年度');
  A.eq(sd.data.yearRows.length, 1, '③ yearRows 已回填');
  A.eq(sd.data.yearRows[0].annualBase, '60000', '③ 年额 60000');
})();

// ③ applyPrefill：停留月度模式 + 文件给 yearRows → segments 同步
(function () {
  var sd = makeInst({ entryMode: 'month', segments: [] });
  sd.applyPrefill({
    entryMode: 'month',
    genderFromFile: true,
    gender: 'male',
    yearRows: [
      { year: '2021', startMonth: '1', months: '6', annualBase: '42000', type: 'enterprise' }
    ]
  });
  A.eq(sd.data.entryMode, 'month', '③ 保持月度模式');
  A.eq(sd.data.segments.length, 1, '③ 月度模式 segments 同步投影 1 段');
  A.eq(sd.data.segments[0].startYM, '2021-01', '③ 投影段起 2021-01');
  A.eq(sd.data.segments[0].endYM, '2021-06', '③ 投影段止 2021-06');
  A.approx(sd.data.segments[0].baseMonthly, 7000, 1e-6, '③ 月基数=42000÷6=7000');
})();

// ③ onYearRow：手改月数清 monthsMask/mixedYear
(function () {
  var sd = makeInst({
    entryMode: 'year',
    yearRows: [{ year: '2025', startMonth: '3', months: '3', annualBase: '30000',
      type: 'flexible', zValue: '', monthsMask: '001010100000', mixedYear: true }]
  });
  sd.onYearRow({ currentTarget: { dataset: { i: 0, k: 'months' } }, detail: { value: '4' } });
  var row = sd.data.yearRows[0];
  A.ok(!('monthsMask' in row), '③ 手改月数后 monthsMask 已清除');
  A.eq(row.mixedYear, false, '③ mixedYear 复位 false');
  A.eq(row.months, '4', '③ 月数更新为 4');
  // 改年额不清 mask（年额不影响落位）
  sd.onYearRow({ currentTarget: { dataset: { i: 0, k: 'annualBase' } }, detail: { value: '40000' } });
  A.eq(sd.data.yearRows[0].annualBase, '40000', '③ 年额更新 40000');
})();

// ---------- ④ inputValidator.expandYearRows 走 mask 同源展开 ----------
(function () {
  var rows = [{ year: '2025', startMonth: '3', months: '3', annualBase: '30000',
    type: 'enterprise', monthsMask: '001010100000' }];
  var segs = V.expandYearRows(D, rows);
  A.eq(segs.length, 3, '④ validator 展开 mask 为 3 段');
  A.eq(segs.map(function (s) { return s.startYM; }).join(','), '2025-03,2025-05,2025-07', '④ 段落 3/5/7 月');
  A.approx(segs[0].baseMonthly, 10000, 1e-6, '④ validator 月基数=年额÷实际k=10000');
  A.eq(j(segs), j(M.yearRowsToSegments(rows)), '④ validator 展开与 Model.yearRowsToSegments 逐字节同源');
})();

// ---------- ⑤ buildSharedInput：年/月两模式引擎 segments Δ=0（跨页一致数据前提）----------
(function () {
  var base = M.buildInitialData(P);
  var yearRows = [
    { year: '2000', startMonth: '11', months: '2', annualBase: '3071', type: 'enterprise', zValue: '' },
    { year: '2026', startMonth: '1', months: '8', annualBase: '287562', type: 'enterprise', zValue: '' }
  ];
  // 年模式入参
  var dataYear = Object.assign({}, base, {
    gender: 'male', femaleType: 'worker', birthYM: '1973-07', workStartYM: '1992-10',
    entryMode: 'year', yearRows: yearRows,
    accountBalanceManual: '100000', manualBalanceYM: '2026-08'
  });
  var inYear = V.buildSharedInput(P, D, dataYear);
  // 投影到月模式再构造
  var segs = M.entryModeSwitchPatch({ yearRows: yearRows }, 'month', { withZ: false }).segments;
  var dataMonth = Object.assign({}, base, {
    gender: 'male', femaleType: 'worker', birthYM: '1973-07', workStartYM: '1992-10',
    entryMode: 'month', segments: segs,
    accountBalanceManual: '100000', manualBalanceYM: '2026-08'
  });
  var inMonth = V.buildSharedInput(P, D, dataMonth);
  A.eq(inYear.segments.length, inMonth.segments.length, '⑤ 两模式段数相同');
  A.eq(j(inMonth.segments), j(inYear.segments), '⑤ 年/月两模式引擎 segments 逐字段 Δ=0');
  // 关键金额：2000 跨年段 2000-11~2000-12 月 1535.5；2026 段 1~8 月 35945.25
  A.eq(inYear.segments[0].startYM, '2000-11', '⑤ 2000 段起 2000-11');
  A.eq(inYear.segments[0].endYM, '2000-12', '⑤ 2000 段止 2000-12');
  A.approx(inYear.segments[0].baseMonthly, 1535.5, 1e-6, '⑤ 2000 月基数 3071÷2=1535.5（非÷12）');
  A.eq(inYear.segments[1].endYM, '2026-08', '⑤ 2026 段止 2026-08（共享窗口内）');
  A.approx(inYear.segments[1].baseMonthly, 35945.25, 1e-6, '⑤ 2026 月基数 287562÷8=35945.25');

  // 引擎端到端：两种入参 calculate 三分项一致
  var Engine = require(path.join(ROOT, 'calculator', 'pensionEngine.js'));
  function calc(input) {
    var x = Object.assign({}, input, { retireYM: '2035-09' });
    return Engine.calculate(x);
  }
  var rY = calc(inYear), rM = calc(inMonth);
  ['J基础', 'J账户', 'J过渡', 'total'].forEach(function (k) {
    var a = rY.pension[k], b = rM.pension[k];
    A.ok(typeof a === 'number' && typeof b === 'number', '⑤ 引擎输出 ' + k + ' 均为数值');
    A.approx(a, b, 1e-6, '⑤ 年/月两模式 ' + k + ' Δ=0（' + a + ' vs ' + b + '）');
  });
})();

A.finish();
