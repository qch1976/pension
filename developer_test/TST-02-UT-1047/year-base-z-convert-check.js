// developer_test/TST-02-UT-1047/year-base-z-convert-check.js
// TST-02-UT-1047（BUG-02-0022 / BUG-02-0023 / REQ-02-IN-008）：年度录入模式 缴费基数↔Z 双向转换纯函数断言。
// BUG-02-0023 修正口径（与 spec 4.5 / pensionEngine 年值法同源）：
//   Z 为全年缴费工资指数，按整年 12 个月对齐，年内缴费月数不进 Z 分母（未缴月指数计0、分母仍12）：
//     Z = 年缴费基数 ÷ (C_year × 12)；反向 年缴费基数 = Z × C_year × 12（与月数无关）；
//     实际缴费月数只决定实缴月基数 = 年缴费基数 ÷ 月数（展开月段/8% 入账用）。
//   Z=0.6 -> 月基数 7270（最低档 roundLowestToYuan 取整到元）；
//   Z=1.3 -> 月基数 15750.8（不强制取整，保留裸值）；
//   Z=3.0 -> 月基数 36348；
//   不足 12 月场景按整年对齐：218088/6 个月 -> Z=1.5（非 3.0）。
'use strict';
var path = require('path');
var ROOT = path.join(__dirname, '..', '..');
var M = require(path.join(ROOT, 'calculator', 'inputPageModel.js'));
var A = require(path.join(ROOT, 'developer_test', 'common', 'assert-ok.js')).create('TST-02-UT-1047');

function near(a, b, t) { return isFinite(+a) && isFinite(+b) && Math.abs(+a - +b) <= (t == null ? 1e-6 : t); }
function yr(year, months, annualBase) {
  return { year: String(year), startMonth: '1', months: String(months), annualBase: annualBase == null ? '' : String(annualBase) };
}

// 当前权威 C2026（若 policyData 变更则以引擎同源于准；12116 为需求给定冻结值）
var C2026 = 12116;
var C2027 = C2026; // 2027+ 未公布，Q7 沿用 12116，denominatorForYear 同源

// ===== Z -> 月基数（12 个月年行），三档取整规则（回归红线，不得回退） =====
console.log('== Z -> 月基数/年基数（整年12月） ==');
var t06 = M.yearAnnualFromZ('0.6', yr(2026, 12), null);
A.eq(t06.monthly, 7270, 'Z=0.6 -> 月基数 7270（最低档取整到元）');
A.eq(t06.annual, 7270 * 12, 'Z=0.6 -> 年基数 7270×12=' + (7270 * 12));
var t13 = M.yearAnnualFromZ('1.3', yr(2026, 12), null);
A.ok(near(t13.monthly, 15750.8, 1e-6), 'Z=1.3 -> 月基数 15750.8（不取整，实测 ' + t13.monthly + '）');
A.ok(near(t13.annual, 15750.8 * 12, 1e-6), 'Z=1.3 -> 年基数 15750.8×12=' + (15750.8 * 12));
var t30 = M.yearAnnualFromZ('3.0', yr(2026, 12), null);
A.eq(t30.monthly, 36348, 'Z=3.0 -> 月基数 36348');
A.eq(t30.annual, 36348 * 12, 'Z=3.0 -> 年基数 36348×12=' + (36348 * 12));

// ===== Z 与月度模式同源（整年12月）：yearAnnualFromZ 的月基数 === inputPageModel.baseFromZ =====
console.log('== 与月度模式同源（12月） ==');
[['0.6', 7270], ['1.3', 15750.8], ['3.0', 36348]].forEach(function (kv) {
  var monthlyFromYear = M.yearAnnualFromZ(kv[0], yr(2026, 12), null).monthly;
  var monthlyFromMonth = M.baseFromZ(kv[0], 2026, null);
  A.eq(monthlyFromYear, monthlyFromMonth,
    'Z=' + kv[0] + ' 年度模式月基数 === 月度模式 baseFromZ（同源，0 误差）');
});

// ===== BUG-02-0023：不足 12 月按整年 12 个月对齐（核心验收） =====
console.log('== BUG-02-0023 不足12月按整年对齐 ==');
// 项目主验收例：2027 年总额 218088、1-6 月（6 个月）-> Z=218088/(12116×12)=1.5（修复前误算 3.0）
A.eq(M.yearZFromAnnual(yr(2027, 6, 218088), null).toFixed(4), '1.5000',
  '2027 年 218088/6个月 -> Z=1.5000（整年对齐，实测 ' + M.yearZFromAnnual(yr(2027, 6, 218088), null) + '）');
// 同一笔年总额，月数不影响 Z
A.eq(M.yearZFromAnnual(yr(2027, 12, 218088), null).toFixed(4), '1.5000',
  '2027 年 218088/12个月 -> Z=1.5000（与6个月一致，实测 ' + M.yearZFromAnnual(yr(2027, 12, 218088), null) + '）');
// 反向：Z=1.5 -> 年缴费基数 = Z×C×12 = 218088，与月数无关
var b6 = M.yearAnnualFromZ('1.5', yr(2027, 6), null);
A.ok(near(b6.annual, 1.5 * C2027 * 12, 1e-6), 'Z=1.5/6月 反向年基数=' + (1.5 * C2027 * 12) + '（实测 ' + b6.annual + '）');
var b12 = M.yearAnnualFromZ('1.5', yr(2027, 12), null);
A.ok(near(b12.annual, 1.5 * C2027 * 12, 1e-6), 'Z=1.5/12月 反向年基数=' + (1.5 * C2027 * 12) + '（实测 ' + b12.annual + '）');
A.eq(b6.annual, b12.annual, '反向年基数与缴费月数无关（6月==12月）');
// 实缴月基数 = 年基数 ÷ 月数（仅影响该段金额/8%入账）；6个月每月 218088/6=36348
A.ok(near(b6.monthly, 218088 / 6, 1e-6), 'Z=1.5/6月 实缴月基数=年基数÷6=36348（实测 ' + b6.monthly + '）');
A.ok(near(b12.monthly, 218088 / 12, 1e-6), 'Z=1.5/12月 实缴月基数=年基数÷12=18174（实测 ' + b12.monthly + '）');

// ===== 非 12 个月年行：三档 Z 反向年基数恒定（=月基数×12），实缴月基数=年基数÷months =====
console.log('== 非 12 个月年行三档 ==');
[['0.6', 1, 7270], ['0.6', 6, 7270], ['1.3', 7, 15750.8], ['3.0', 3, 36348]].forEach(function (kv) {
  var o = M.yearAnnualFromZ(kv[0], yr(2026, kv[1]), null);
  A.ok(near(o.annual, kv[2] * 12, 0.01), '月数' + kv[1] + ' Z=' + kv[0] + ' 年基数=' + kv[2] + '×12（整年对齐，实测 ' + o.annual + '）');
  A.ok(near(o.monthly, kv[2] * 12 / kv[1], 0.01), '月数' + kv[1] + ' Z=' + kv[0] + ' 实缴月基数=年基数÷' + kv[1] + '（实测 ' + o.monthly + '）');
});

// ===== 年基数 -> Z（4 位小数），含月数非 12（整年对齐） =====
console.log('== 年基数 -> Z（整年对齐） ==');
A.eq(M.yearZFromAnnual(yr(2026, 12, 15750.8 * 12), null).toFixed(4), '1.3000', '年基数 15750.8×12 -> Z=1.3000');
A.eq(M.yearZFromAnnual(yr(2026, 12, 7270 * 12), null).toFixed(4), '0.6000', '年基数 7270×12 -> Z=0.6000');
A.eq(M.yearZFromAnnual(yr(2026, 12, 36348 * 12), null).toFixed(4), '3.0000', '年基数 36348×12 -> Z=3.0000');
// BUG-02-0023：6 个月录同一「全年基数」15750.8×12 -> Z 仍 1.3（月数不稀释）
A.eq(M.yearZFromAnnual(yr(2026, 6, 15750.8 * 12), null).toFixed(4), '1.3000',
  '6个月年行年基数 15750.8×12 -> Z=1.3000（整年对齐，实测 ' + M.yearZFromAnnual(yr(2026, 6, 15750.8 * 12), null) + '）');
// 对比：6 个月只缴一半总额 15750.8×6 -> Z=0.65（未缴6月指数计0，分母仍12）
A.eq(M.yearZFromAnnual(yr(2026, 6, 15750.8 * 6), null).toFixed(4), '0.6500',
  '6个月年行年基数 15750.8×6 -> Z=0.6500（未缴月计0稀释，实测 ' + M.yearZFromAnnual(yr(2026, 6, 15750.8 * 6), null) + '）');

// ===== 往返一致（Z -> 年基数 -> Z；年基数与月数无关） =====
console.log('== 往返一致 ==');
['0.6', '1.3', '3.0'].forEach(function (z) {
  [12, 6, 3, 1].forEach(function (mo) {
    var o = M.yearAnnualFromZ(z, yr(2026, mo), null);
    var back = M.yearZFromAnnual(yr(2026, mo, o.annual), null);
    A.eq(back.toFixed(4), Number(z).toFixed(4), 'Z=' + z + ' 月数' + mo + ' 往返一致');
  });
});

// ===== 与需求冻结 C2026=12116 勾稽（Z=月基数/C） =====
console.log('== C2026 勾稽 ==');
A.ok(near(7270 / C2026, 0.6, 1e-4), '7270/12116 ≈ 0.6000（最低档取整后）');
A.ok(near(15750.8 / C2026, 1.3, 1e-6), '15750.8/12116 = 1.3');
A.ok(near(36348 / C2026, 3.0, 1e-6), '36348/12116 = 3.0');

// ===== 非法输入返回 null（不抛错、不产 NaN） =====
console.log('== 非法输入 ==');
A.eq(M.yearZFromAnnual(yr(2026, 12, ''), null), null, '空年基数 -> null');
A.eq(M.yearZFromAnnual(yr(2026, 12, 0), null), null, '年基数 0 -> null');
A.eq(M.yearZFromAnnual(yr(2026, 12, -100), null), null, '负年基数 -> null');
A.eq(M.yearZFromAnnual(yr('', 12, 87240), null), null, '缺年份 -> null');
A.eq(M.yearZFromAnnual(yr(2026, 0, 87240), null), null, '月数 0 -> null');
A.eq(M.yearZFromAnnual(yr(2026, 13, 87240), null), null, '月数 13 -> null');
A.eq(M.yearAnnualFromZ('abc', yr(2026, 12), null), null, '非法 Z -> null');
A.eq(M.yearAnnualFromZ('0', yr(2026, 12), null), null, 'Z=0（<=0 不可算）-> null');
// 注：baseFromZ 不做 0.6~3 区间拦截（与月度模式一致），越界提示归 caseValidator（zValue 0.60~3.00）
// 与 boundWarnings，转换函数本身不抛错；Z=5 仍给出裸转换值。
var o5 = M.yearAnnualFromZ('5', yr(2026, 12), null);
A.ok(near(o5.monthly, 5 * 12116, 1e-6), 'Z=5 转换不抛错（区间校验归 validator；实测月基数 ' + o5.monthly + '）');

// ===== 年度实缴月基数辅助函数（年基数÷实际缴费月数，仅供展开月段入账） =====
console.log('== yearRowMonthly（实缴月基数） ==');
A.ok(near(M.yearRowMonthly(yr(2026, 12, 189009.6)), 15750.8, 1e-6), 'yearRowMonthly 189009.6/12=15750.8');
A.eq(M.yearRowMonthly(yr(2026, 6, 7270 * 6)), 7270, 'yearRowMonthly 6 个月年行=7270');
A.ok(near(M.yearRowMonthly(yr(2027, 6, 218088)), 36348, 1e-6), 'yearRowMonthly 218088/6=36348（实缴月基数）');
A.eq(M.yearRowMonthly(yr(2026, 12, '')), null, 'yearRowMonthly 空值 null');

A.finish();
