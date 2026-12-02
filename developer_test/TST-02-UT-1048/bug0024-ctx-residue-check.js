// developer_test/TST-02-UT-1048/bug0024-ctx-residue-check.js
// TST-02-UT-1048（BUG-02-0024，owner=developer）node 断言，纯逻辑不依赖微信运行时。
// 覆盖项目主裁定的 6 条修复契约：
//   ① 三身份（男/女工人/女干部）退休法定月与弹性区间上/下限官方锚点，含 male 1973-07=2035-09、
//      1976-09 63 岁封顶边界；无 63/58/55 岁硬编码常数路径；
//   ② 早于【本身份】原法定退休月：warning 文案且 isValidPlan 放行（0018 口径），晚于弹性上限、
//      早于比较窗口（窗口晚于原法定下限时）仍为硬 error 阻断；女性卡文案绝不出现男性下限 2041-07；
//   ③ 双方案卡逐卡独立：同页两卡仅共享性别/身份 ctx，退休年月互不串值，重复校验幂等无缓存污染；
//   ④ 文件仅初始回填：导入新案重置方案卡，旧文件手选退休年月（retireTouched）不残留；
//      反复 load 不同文件，法定值跟随最新 ctx 不漂移；
//   ⑤ 手选覆盖：文件/默认值回填后用户手选退休年月保留，界面值为唯一计算/校验权威（REQ-02-IN-007）；
//   ⑥ shared-data 在性别/女身份/出生/历史末月等 ctx 相关字段变化时主动 triggerEvent('contextchange')，
//      页面对比 compare 不再只靠 onReady/onShow/文件导入末尾才 syncCtx（修复女性误报 2041-07 的事件根因）。
'use strict';
var path = require('path');
var ROOT = path.join(__dirname, '..', '..');
var S = require(path.join(ROOT, 'calculator', 'retireSchedule.js'));
var PM = require(path.join(ROOT, 'calculator', 'planModel.js'));
var D = require(path.join(ROOT, 'calculator', 'dateUtil.js'));
var A = require(path.join(ROOT, 'developer_test', 'common', 'assert-ok.js')).create('TST-02-UT-1048');

// ---------- ① 官方锚点 ----------
var w81 = { gender: 'female', femaleType: 'worker', birthYM: '1981-07' };
var c81 = { gender: 'female', femaleType: 'cadre', birthYM: '1981-07' };
var m81 = { gender: 'male', femaleType: '', birthYM: '1981-07' };
A.eq(S.statutoryRetireYM('worker', '1981-07'), '2034-11', '女工人 1981-07 法定 2034-11');
A.eq(PM.legalRange(w81, D).minYM, '2031-07', '女工人下限 2031-07');
A.eq(PM.legalRange(w81, D).maxYM, '2037-11', '女工人上限 2037-11');
A.eq(S.statutoryRetireYM('cadre', '1981-07'), '2039-06', '女干部 1981-07 法定 2039-06');
A.eq(PM.legalRange(c81, D).minYM, '2036-07', '女干部下限 2036-07');
A.eq(PM.legalRange(c81, D).maxYM, '2042-06', '女干部上限 2042-06');
A.eq(S.statutoryRetireYM('male', '1981-07'), '2044-07', '男 1981-07 法定 2044-07');
A.eq(PM.legalRange(m81, D).minYM, '2041-07', '男 1981-07 下限 2041-07');
A.eq(PM.legalRange(m81, D).maxYM, '2047-07', '男 1981-07 上限 2047-07');
var m73 = { gender: 'male', femaleType: '', birthYM: '1973-07' };
A.eq(PM.defaultRetireYM(m73), '2035-09', '男 1973-07 法定 2035-09（延迟26月，非2036-07）');
A.eq(PM.legalRange(m73, D).minYM, '2033-07', '男 1973-07 下限 2033-07（原法定月）');
A.eq(PM.legalRange(m73, D).maxYM, '2038-09', '男 1973-07 上限 2038-09');
A.eq(PM.defaultRetireYM({ gender: 'male', femaleType: '', birthYM: '1976-09' }), '2039-09', '男 1976-09 法定 2039-09（63岁封顶起）');
A.eq(PM.defaultRetireYM({ gender: 'male', femaleType: '', birthYM: '1976-08' }), '2039-07', '男 1976-08 法定 2039-07（62岁11月未封顶）');

// ---------- ② warning/error 分级（0018）----------
var cardA = { retireYM: '2031-07', retireTouched: true, z: '1.3', segType: 'flexible' };
var cardB = { retireYM: '2036-07', retireTouched: true, z: '0.6', segType: 'enterprise' };
var iA = PM.retireIssue('2031-07', c81, D);
A.eq(iA.level, 'warning', '女干部 2031-07 = warning');
A.ok(/2036-07/.test(iA.message), 'warning 文案含女干部下限 2036-07');
A.ok(!/2041-07/.test(iA.message), '女性卡文案绝无男性下限 2041-07');
A.eq(PM.retireIssue('2036-07', c81, D), null, '女干部 2036-07 无问题');
A.eq(PM.hardPlanErrors(cardA, c81, D).length, 0, '2031-07 卡无硬错误');
A.ok(PM.isValidPlan(cardA, c81, D), 'warning 卡仍可比较（不阻断）');
A.ok(PM.isValidPlan(cardB, c81, D), '2036-07 卡可比较');
var n = [cardA, cardB].filter(function (p) { return PM.isValidPlan(p, c81, D); }).length;
A.eq(n, 2, '项目主现场两卡开始比较过滤得 2 个方案');
var iW = PM.retireIssue('2031-06', w81, D);
A.eq(iW.level, 'warning', '女工人 2031-06 = warning');
A.ok(/2031-07/.test(iW.message) && !/2041-07/.test(iW.message), '女工 warning 文案锚 2031-07 无 2041-07');
A.ok(PM.isValidPlan({ retireYM: '2031-06', z: '1', segType: 'enterprise' }, w81, D), '女工 2031-06 warning 不阻断');
A.eq(PM.retireIssue('2043-01', c81, D).level, 'error', '女干部 2043-01 超上限=硬错');
A.ok(!PM.isValidPlan({ retireYM: '2043-01', z: '1', segType: 'enterprise' }, c81, D), '超上限阻断');
var near = { gender: 'male', femaleType: '', birthYM: '1966-06' };
A.eq(PM.retireIssue('2026-08', near, D).level, 'error', '早于比较窗口 2026-09（窗口晚于原法定下限）=硬错');
A.eq(PM.retireIssue('2026-09', near, D), null, '恰 2026-09 合法');
A.eq(PM.retireIssue('bad', c81, D).level, 'error', '格式非法=硬错');

// ---------- ③ 双卡逐卡独立 ----------
var pA = { retireYM: '2036-07', retireTouched: true, z: '1.0', segType: 'enterprise' };
var pB = { retireYM: '2042-06', retireTouched: true, z: '2.0', segType: 'flexible' };
A.ok(PM.isValidPlan(pA, c81, D) && PM.isValidPlan(pB, c81, D), '女干部两卡 2036-07/2042-06 各自独立合法');
A.eq(JSON.stringify(PM.planIssues(pA, c81, D)), JSON.stringify(PM.planIssues(pA, c81, D)), '同卡重复校验幂等');
A.eq(PM.legalRange(m81, D).minYM, '2041-07', '男卡下限独立取值 2041-07');
A.eq(PM.legalRange(c81, D).minYM, '2036-07', '女干卡下限独立取值 2036-07');

// ---------- ④ 文件导入重置 + 反复 load 无残留（模拟 compare.onChooseCaseFile 修复链路）----------
function importReset(ctx) { return PM.initialPlans(ctx); } // compare 调 planList.resetPlansForCtx
var wife = [
  { retireYM: '2031-07', retireTouched: true, z: '1.3', segType: 'flexible' },
  { retireYM: '2036-07', retireTouched: true, z: '0.6', segType: 'enterprise' }
];
// load e7-my1（男 1973-07；文件无性别字段，界面当前为女干部 → female/cadre/1973-07）
var step1Ctx = { gender: 'female', femaleType: 'cadre', birthYM: '1973-07', historyEndYM: '2026-08' };
var step1 = importReset(step1Ctx);
A.ok(step1[0].retireYM !== '2031-07' && step1[0].retireYM !== '2036-07', '导入新案重建卡：旧手选 2031-07/2036-07 不残留');
A.eq(step1[0].retireYM, PM.defaultRetireYM(step1Ctx), '重建卡=当前 ctx 法定值');
// 用户点「男」：shared-data contextchange → compare 更新 ctx → 未手改卡联动重算
var maleCtx = { gender: 'male', femaleType: 'worker', birthYM: '1973-07', historyEndYM: '2026-08' };
var step2 = PM.syncUnspecifiedRetire(step1, maleCtx).plans;
A.eq(step2[0].retireYM, '2035-09', '点男后未手改卡联动到男 1973-07 法定 2035-09');
A.eq(step2[1].retireYM, '2035-09', '第二张卡同样联动 2035-09');
// 再 load 1981-07 文件（界面保持男）
var step3Ctx = { gender: 'male', femaleType: 'worker', birthYM: '1981-07', historyEndYM: '2025-12' };
var step3 = importReset(step3Ctx);
A.eq(step3[0].retireYM, '2044-07', '再 load 1981-07 文件：卡按男重建默认 2044-07');
A.eq(PM.legalRange(step3Ctx, D).minYM, '2041-07', '男性下限恒 2041-07 不漂移');
// 再 load 回 1973-07
A.eq(importReset({ gender: 'male', femaleType: 'worker', birthYM: '1973-07' })[0].retireYM, '2035-09', '第三次 load 回 1973-07 法定值正确（反复 load 无残留）');

// ---------- ⑤ 手选覆盖（REQ-02-IN-007）----------
var def = PM.initialPlans(c81);
A.eq(def[0].retireYM, '2039-06', '文件回填后默认卡=女干部法定 2039-06');
var touched = def.map(function (p, i) {
  return i === 0 ? Object.assign({}, p, { retireYM: '2036-07', retireTouched: true }) : p;
});
var s = PM.syncUnspecifiedRetire(touched, c81);
A.eq(s.plans[0].retireYM, '2036-07', '手选 2036-07 不被联动覆盖');
A.eq(s.plans[1].retireYM, '2039-06', '未手选卡维持法定 2039-06');

// ---------- ⑥ shared-data 主动 contextchange（轻量 harness，stub Component 全局）----------
var events = [];
var savedComponent = global.Component;
global.Component = function (cfg) { global.__SD_CFG__ = cfg; };
delete require.cache[require.resolve(path.join(ROOT, 'components', 'shared-data', 'shared-data.js'))];
require(path.join(ROOT, 'components', 'shared-data', 'shared-data.js'));
global.Component = savedComponent;
var cfg = global.__SD_CFG__;
function makeInst(initialData) {
  var inst = {
    data: JSON.parse(JSON.stringify(cfg.data)),
    setData: function (patch, cb) {
      Object.keys(patch).forEach(function (k) {
        if (k.indexOf('[') === -1) { inst.data[k] = patch[k]; return; }
        var mm = k.match(/^([^\[]+)\[(\d+)\]\.(.+)$/);
        if (mm) inst.data[mm[1]][+mm[2]][mm[3]] = patch[k];
      });
      if (cb) cb();
    },
    triggerEvent: function (name, detail) { events.push({ name: name, detail: detail }); }
  };
  Object.keys(cfg).forEach(function (k) {
    if (typeof cfg[k] === 'function') inst[k] = cfg[k].bind(inst);
  });
  Object.keys(cfg.methods || {}).forEach(function (k) { inst[k] = cfg.methods[k].bind(inst); });
  if (initialData) Object.assign(inst.data, initialData);
  return inst;
}
var sd = makeInst();
sd.setGender({ currentTarget: { dataset: { v: 'female' } } });
A.eq(events.filter(function (e) { return e.name === 'contextchange'; }).length, 1, 'setGender 触发 contextchange');
sd.setFemaleType({ currentTarget: { dataset: { v: 'cadre' } } });
A.eq(events.filter(function (e) { return e.name === 'contextchange'; }).length, 2, 'setFemaleType 触发 contextchange');
sd.onBirth({ detail: { value: '1981-07' } });
A.eq(events.filter(function (e) { return e.name === 'contextchange'; }).length, 3, 'onBirth 触发 contextchange');
var last = events[events.length - 1];
A.eq(last.detail.ctx.gender, 'female', 'contextchange 载荷 ctx.gender=界面当前值 female');
A.eq(last.detail.ctx.femaleType, 'cadre', 'contextchange 载荷 ctx.femaleType=cadre');
A.eq(last.detail.ctx.birthYM, '1981-07', 'contextchange 载荷 ctx.birthYM=1981-07');
// 用该 ctx 直接校验 2031-07 卡：必须得到女干部 warning，而非男性 2041-07 硬错（端到端事件→校验）
var liveIssue = PM.retireIssue('2031-07', last.detail.ctx, D);
A.eq(liveIssue.level, 'warning', '事件载荷 ctx 下 2031-07=warning（根因修复：旧兼底 male 不再致 2041-07）');
A.ok(!/2041-07/.test(liveIssue.message), '事件链路文案无 2041-07');

A.finish();
