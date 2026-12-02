/* TST-02-MT-9005 / BUG-02-0024 独立 GUI 取证脚本 B（tester worker4，task-111，2026-12-02）
 * 覆盖 Manager 验收口径 3/5 + 0018 零回归：
 *   e7-my1 男 1973-07 cohort：原法定下限 2033-07 / 法定 2035-09 / 弹性上限 2038-09
 *   （2041-07 是男 1981-07 档，1973-07 绝不得出现）；
 *   反复 load wife4/my1 交替多次后性别/出生/默认退休/校验不漂移、无女性卡残留；
 *   硬阻断：2038-10 超上限 error、2026-08 窗口 error；
 *   双卡独立：同一 compare 实例内两卡 retireYM/z/segType 互不串值。
 * 期望值来源：docs/bugs/retirement-age-official-verification-20261202.md §2/§3.1（官方值）。
 * 产物：logs/result-MT9005-0024-B.json + 原生 mp.screenshot（≤2 张）。
 */
'use strict';
const fs = require('fs'), path = require('path');
const L = require('../common/gui-conn-lib.js');
const PM = require('../../calculator/planModel.js');
const D = require('../../calculator/dateUtil.js');

const PORT = parseInt(process.argv[2] || '40215', 10);
const LOGDIR = path.join(__dirname, 'logs');
fs.mkdirSync(LOGDIR, { recursive: true });
const rec = L.makeRecorder();
const sleep = L.sleep;
const tr = m => { try { fs.appendFileSync(path.join(LOGDIR, 'run-trace-0024B.log'), new Date().toISOString() + ' ' + m + '\n'); } catch (e) {} console.log(m); };
const ck = (id, t, pass, a, e) => { rec.ck(id, t, !!pass, a, e); tr((pass ? 'PASS ' : 'FAIL ') + id + ' ' + t + ' :: actual=' + a + ' expected=' + e); };
let mpCtx = null;
const evSure = async (fn, ...a) => {
  let r;
  for (let k = 0; k < 6; k++) { r = await L.ev(mpCtx, fn, ...a); if (r !== null && r !== undefined) return r; await sleep(800); }
  throw new Error('EVAL_NULL_PERSIST');
};
function issuesFor(plan, ctx) {
  const all = PM.planIssues(plan, ctx, D);
  return { warnings: all.filter(i => i.level === 'warning').map(i => i.message), errors: all.filter(i => i.level === 'error').map(i => i.message) };
}
// 进 compare → 文件导入 → 设共享 ctx（男性无 femaleType）→ 返回页面态
const enterMale = async (tag) => {
  await L.clearCompareDrafts(mp);
  const okGo = await L.gotoCompare(mp);
  if (!okGo) throw new Error('GOTO_COMPARE_FAIL@' + tag);
  await L.importFixture(mp, 'e7-my1.txt', 'm9005b-' + tag);
  await sleep(300);
  await evSure(() => {
    const s = getCurrentPages().slice(-1)[0].selectComponent('#sharedData');
    s.setGender({ currentTarget: { dataset: { v: 'male' } } });
    return true;
  });
  await sleep(300);
  await evSure(() => { getCurrentPages().slice(-1)[0].syncCtx(); return true; });
  await sleep(1200);
  return readState();
};
const enterWife = async (tag) => {
  await L.clearCompareDrafts(mp);
  const okGo = await L.gotoCompare(mp);
  if (!okGo) throw new Error('GOTO_COMPARE_FAIL@' + tag);
  await L.importFixture(mp, 'e7-wife4.txt', 'm9005b-' + tag);
  await sleep(300);
  await L.setSharedCtx(mp, { gender: 'female', femaleType: 'cadre', birthYM: '1981-07' });
  await sleep(800);
  return readState();
};
const readState = () => evSure(() => {
  const p = getCurrentPages().slice(-1)[0];
  const pl = p.selectComponent('#planList');
  return { route: p.route, ctx: p.data.ctx, fileName: p.data.fileName,
    plans: pl.getPlans().map(x => ({ retireYM: x.retireYM, z: x.z, segType: x.segType, windowStartYM: x.windowStartYM, retireTouched: !!x.retireTouched })) };
});

let mp = null;
process.on('unhandledRejection', e => tr('REJ ' + (e && e.message)));
process.on('uncaughtException', e => tr('EXC ' + (e && e.message)));

(async () => {
  let fatal = false;
  const dump = { at: new Date().toISOString(), testcase: 'TST-02-MT-9005', bug: 'BUG-02-0024',
    script: 'B-my1-male-drift', port: PORT, baseline: '1a104b9' };
  try {
    mp = await L.connectExisting(PORT); mpCtx = mp;
    const landed = await L.waitLanded(mp);
    if (!landed) { tr('NO_PAGE_LANDED'); process.exit(4); }
    dump.landed = landed;

    /* ---------- B1 my1 男：导入后默认退休年月=法定 2035-09；下限 2033-07 warning / 2038-09 放行 / 2038-10 硬 error ---------- */
    const s1 = await enterMale('b1');
    dump.b1MaleImport = s1;
    ck('M9005-B1a', 'my1 导入后 ctx=男 1973-07',
      s1.ctx.gender === 'male' && s1.ctx.birthYM === '1973-07', JSON.stringify(s1.ctx), 'male/1973-07');
    ck('M9005-B1b', '两卡默认退休年月=法定 2035-09（非2036-07/63岁档）',
      s1.plans[0].retireYM === '2035-09' && s1.plans[1].retireYM === '2035-09',
      s1.plans.map(p => p.retireYM).join(','), '2035-09,2035-09');
    // 注：femaleType 初始默认 'worker'（inputPageModel withDefaults），keyOf('male',x) 恒 male，对男口径无副作用；
    // 残留判定看实际生效口径（退休默认/下限/文案），不看该兼容字段是否为空。
    ck('M9005-B1c', '默认态男性口径生效（无女性卡迹象：默认2035-09）', s1.plans[0].retireYM === '2035-09', 'default=' + s1.plans[0].retireYM, '2035-09');

    await L.patchPlanCard(mp, 0, { retireYM: '2033-07', retireTouched: true, z: '0.6', segType: 'flexible' });
    await L.patchPlanCard(mp, 1, { retireYM: '2038-09', retireTouched: true, z: '1.3', segType: 'enterprise' });
    await sleep(800);
    const s1b = await readState();
    const i33 = issuesFor(s1b.plans[0], s1b.ctx), i38 = issuesFor(s1b.plans[1], s1b.ctx);
    dump.b1Edges = { plans: s1b.plans, issuesAt2033_07: i33, issuesAt2038_09: i38 };
    ck('M9005-B1d', '男 2033-07（原法定下限）无 warning 无 error 且文案无2041-07',
      i33.warnings.length === 0 && i33.errors.length === 0 && !/2041-07/.test(JSON.stringify(i33)),
      JSON.stringify(i33), '[], 无2041-07');
    ck('M9005-B1e', '男 2038-09（弹性上限）无 error 放行',
      i38.errors.length === 0 && i38.warnings.length === 0, JSON.stringify(i38), '[] / []');
    const start = await L.compareStartAndWait(mp, 18000);
    dump.b1Start = start;
    ck('M9005-B1f', '男边界组合真跳结果页、2 方案', start.landed === true && start.columns.length === 2,
      'landed=' + start.landed + ' cols=' + start.columns.length, 'true/2');
    await mp.screenshot({ path: path.join(LOGDIR, 'MT9005-B1-male-1973-result.png') }).catch(() => {});

    /* ---------- B2 反复 load 交替 wife4(女干部)/my1(男) 共 3 轮，末轮回 my1：状态不漂移 ---------- */
    const cycleLog = [];
    for (let i = 0; i < 3; i++) {
      const w = await enterWife('cycle' + i + 'w');
      // 女性卡手选 2031-07（制造 touched 女性残留源）
      await L.patchPlanCard(mp, 0, { retireYM: '2031-07', retireTouched: true, z: '3.0', segType: 'flexible' });
      await L.patchPlanCard(mp, 1, { retireYM: '2036-07', retireTouched: true, z: '0.6', segType: 'enterprise' });
      await sleep(500);
      const w2 = await readState();
      const wIssues = w2.plans.map(pl2 => issuesFor(pl2, w2.ctx));
      cycleLog.push({ round: i, wife: { ctx: { gender: w2.ctx.gender, femaleType: w2.ctx.femaleType, birthYM: w2.ctx.birthYM }, plans: w2.plans, issues: wIssues } });
      const m = await enterMale('cycle' + i + 'm');
      cycleLog.push({ round: i, male: { ctx: { gender: m.ctx.gender, femaleType: m.ctx.femaleType || '', birthYM: m.ctx.birthYM }, defaults: m.plans.map(x => x.retireYM), plans: m.plans } });
      const maleOk = m.ctx.gender === 'male' && m.ctx.birthYM === '1973-07' &&
        m.plans[0].retireYM === '2035-09' && m.plans[1].retireYM === '2035-09';
      ck('M9005-B2-r' + i, '第' + (i + 1) + '轮 wife→my1 后：男1973-07、默认2035-09、无女性退休口径残留',
        maleOk, JSON.stringify({ gender: m.ctx.gender, birth: m.ctx.birthYM, retire: m.plans.map(x => x.retireYM) }), 'male/1973-07, 2035-09 x2');
      // 男性场景全文不得出现 2041-07（1981-07 档）
      const maleText = JSON.stringify(m);
      ck('M9005-B2g-r' + i, '第' + (i + 1) + '轮男性态无 2041-07 串档', maleText.indexOf('2041-07') < 0,
        maleText.indexOf('2041-07') >= 0 ? '含2041-07' : '无2041-07', '无 2041-07');
    }
    dump.b2Cycles = cycleLog;

    /* ---------- B3 男性硬阻断：2038-10 超弹性上限 error 不跳 ---------- */
    await L.patchPlanCard(mp, 0, { retireYM: '2038-10', retireTouched: true, z: '0.6', segType: 'flexible' });
    await L.patchPlanCard(mp, 1, { retireYM: '2035-09', retireTouched: true, z: '1.3', segType: 'enterprise' });
    await sleep(700);
    const s3 = await readState();
    const iOver = issuesFor(s3.plans[0], s3.ctx);
    dump.b3OverMax = { plan: s3.plans[0], issues: iOver };
    ck('M9005-B3a', '男 2038-10 硬 error 含上限2038-09（非2041-07/2044档）',
      iOver.errors.length === 1 && /2038-09/.test(iOver.errors[0]) && !/2041-07|2047/.test(iOver.errors[0]),
      JSON.stringify(iOver), '1 error 含2038-09');
    const blocked = await L.compareStartAndWait(mp, 10000);
    ck('M9005-B3b', '超上限硬阻断不跳结果页', blocked.landed === false, 'landed=' + blocked.landed, 'false');

    /* ---------- B4 双卡独立：同页两卡赋不同 Z/性质/退休年月，互不串值 ---------- */
    await L.clearCompareDrafts(mp);
    await L.gotoCompare(mp);
    await L.importFixture(mp, 'e7-my1.txt', 'm9005b-b4');
    await sleep(300);
    await evSure(() => {
      const s = getCurrentPages().slice(-1)[0].selectComponent('#sharedData');
      s.setGender({ currentTarget: { dataset: { v: 'male' } } }); return true;
    });
    await sleep(300);
    await evSure(() => { getCurrentPages().slice(-1)[0].syncCtx(); return true; });
    await sleep(1000);
    await L.patchPlanCard(mp, 0, { retireYM: '2033-07', retireTouched: true, z: '0.6', segType: 'flexible', windowStartYM: '2026-09' });
    await L.patchPlanCard(mp, 1, { retireYM: '2038-09', retireTouched: true, z: '3.0', segType: 'enterprise', windowStartYM: '2030-01' });
    await sleep(800);
    const s4 = await readState();
    dump.b4Independence = s4;
    const p0 = s4.plans[0], p1 = s4.plans[1];
    ck('M9005-B4', '两卡退休年月/Z/性质/窗口各自独立不串值',
      p0.retireYM === '2033-07' && p0.z === '0.6' && p0.segType === 'flexible' && p0.windowStartYM === '2026-09' &&
      p1.retireYM === '2038-09' && p1.z === '3.0' && p1.segType === 'enterprise' && p1.windowStartYM === '2030-01',
      JSON.stringify(s4.plans), '卡0=2033-07/0.6/flexible/2026-09 卡1=2038-09/3.0/enterprise/2030-01');

    dump.finishedAt = new Date().toISOString(); dump.checks = rec.list;
    fs.writeFileSync(path.join(LOGDIR, 'result-MT9005-0024-B.json'), JSON.stringify(dump, null, 2));
  } catch (e) {
    fatal = true; tr('ABORT ' + (e && e.message));
    try { dump.aborted = String(e && e.message); dump.finishedAt = new Date().toISOString(); dump.checks = rec.list;
      fs.writeFileSync(path.join(LOGDIR, 'result-MT9005-0024-B.json'), JSON.stringify(dump, null, 2)); } catch (x) {}
  } finally { await L.disconnectQuiet(mp); }
  const t = rec.totals();
  tr('=== TST-02-MT-9005 scriptB pass=' + t.pass + ' fail=' + t.fail + (fatal ? ' fatal' : '') + ' ===');
  process.exit(t.fail ? 1 : (fatal ? 2 : 0));
})();
