/* TST-02-MT-9005 / task-111 脚本D：法定退休年月上限锚点 独立 node 采样（tester worker4, 2026-12-03）
 * 期望值唯一来源：docs/bugs/retirement-age-official-verification-20261202.md（worker2 task-112 官方验算）
 * 独立取值，不引用 developer 回显。直接 require 产品模块 retireSchedule.js。
 * 输出：system_test/TST-02-MT-9005/logs/result-MT9005-0024-D-anchor.json
 */
'use strict';
const fs = require('fs');
const path = require('path');
const Sched = require('../../calculator/retireSchedule.js');

const LOGDIR = path.join(__dirname, 'logs');
fs.mkdirSync(LOGDIR, { recursive: true });
const D = require('../../calculator/dateUtil.js');
const checks = [];
const ck = (id, t, pass, a, e) => { checks.push({ id, t, pass: !!pass, actual: String(a), expected: String(e) }); console.log((pass ? 'PASS ' : 'FAIL ') + id + ' ' + t + ' :: actual=' + a + ' expected=' + e); };
const idxToYM = (idx) => D.toYM(idx);

// 官方锚点期望值（报告 §2/§3 + round1-fixes UT 锁定值）
const cases = [
  // [key, birth, statutory, delay, flexMin, flexMax, note]
  ['male',  '1965-01', '2025-02', 1,  '2025-01', '2028-02', '男 起点锚点'],
  ['male',  '1973-07', '2035-09', 26, '2033-07', '2038-09', '男 my1 核心 cohort（62岁2月，非2036-07/63岁）'],
  ['male',  '1976-09', '2039-09', 36, '2036-09', '2042-09', '男 封顶 cohort（63岁）'],
  ['cadre', '1970-01', '2025-02', 1,  '2025-01', '2028-02', '女干部 起点锚点'],
  ['cadre', '1981-09', '2039-09', 36, '2036-09', '2042-09', '女干部 封顶 cohort（58岁）'],
  ['worker','1975-01', '2025-02', 1,  '2025-01', '2028-02', '女工人 起点锚点'],
  ['worker','1984-11', '2039-11', 60, '2034-11', '2042-11', '女工人 封顶 cohort（55岁；工人过渡末档延迟60月，非36）'],
];

const dump = { script: 'D-anchor', startedAt: new Date().toISOString(), head: null, samples: [], finishedAt: null };
try {
  for (const [key, birth, statE, delayE, minE, maxE, note] of cases) {
    const stat = Sched.statutoryRetireYM(key, birth);
    const delay = Sched.delayMonths(key, birth);
    const fr = Sched.flexibleRange(key, birth);
    const min = idxToYM(fr.min), max = idxToYM(fr.max);
    dump.samples.push({ key, birth, statutory: stat, delay, flexMin: min, flexMax: max, note });
    ck('M9005-D-' + key + '-' + birth, note + ' 法定退休年月', stat === statE, stat, statE);
    ck('M9005-D-' + key + '-' + birth + '-d', note + ' 延迟月数', delay === delayE, delay, delayE);
    ck('M9005-D-' + key + '-' + birth + '-lo', note + ' 弹性下限', min === minE, min, minE);
    ck('M9005-D-' + key + '-' + birth + '-hi', note + ' 弹性上限', max === maxE, max, maxE);
  }
  // 明确否定 2036-07 / 63 岁错套到 1973-07
  const bad = Sched.statutoryRetireYM('male', '1973-07');
  ck('M9005-D-deny2036', '男1973-07 绝不得 2036-07/63岁一刀切', bad !== '2036-07', bad, '!=2036-07');
} catch (e) {
  dump.aborted = String(e && e.message || e);
  console.log('ABORT ' + (e && e.message));
}
const pass = checks.filter(c => c.pass).length;
const fail = checks.length - pass;
dump.finishedAt = new Date().toISOString();
dump.checks = checks;
fs.writeFileSync(path.join(LOGDIR, 'result-MT9005-0024-D-anchor.json'), JSON.stringify(dump, null, 2));
console.log('=== scriptD anchor pass=' + pass + ' fail=' + fail + ' ===');
process.exit(fail ? 1 : 0);
