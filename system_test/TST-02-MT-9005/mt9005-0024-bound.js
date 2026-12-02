/* TST-02-MT-9005 / task-111 脚本E：下限前一月「warning 不阻断」边界 GUI 取证（tester worker4, 2026-12-03）
 * 依据 calculator/planModel.js L111-136：早于【原法定退休月】= warning 非阻断；硬 error 仅 格式/超上限/早于窗口2026-09。
 * 覆盖 Manager 点名边界：
 *   女干部 1981-07：原法定下限 2036-07 -> 2036-06 为 warning（含2036-07），仍真跳结果页；
 *   男 1973-07(e7-my1)：原法定下限 2033-07 -> 2033-06 为 warning（含2033-07），仍真跳结果页；且无 2041-07/2036-07。
 * 期望值来源：官方验算报告 + planModel 现行分级；独立 GUI 取值。
 * 产物：logs/result-MT9005-0024-E-bound.json + 2 张截图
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
const tr = m => { try { fs.appendFileSync(path.join(LOGDIR, 'run-trace-0024E.log'), new Date().toISOString() + ' ' + m + '\n'); } catch (e) {} console.log(m); };
const ck = (id, t, pass, a, e) => { rec.ck(id, t, !!pass, String(a), String(e)); tr((pass ? 'PASS ' : 'FAIL ') + id + ' ' + t + ' :: actual=' + a + ' expected=' + e); };
let mp = null, mpCtx = null;
const evSure = async (fn, ...a) => {
  let r;
  for (let k = 0; k < 6; k++) { r = await L.ev(mpCtx, fn, ...a); if (r !== null && r !== undefined) return r; await sleep(800); }
  throw new Error('EVAL_NULL_PERSIST');
};
const issuesFor = (plan, ctx) => {
  const all = PM.planIssues(plan, ctx, D);
  return { warnings: all.filter(i => i.level === 'warning').map(i => i.message), errors: all.filter(i => i.level === 'error').map(i => i.message) };
};

process.on('unhandledRejection', e => tr('REJ ' + (e && e.message)));
process.on('uncaughtException', e => tr('EXC ' + (e && e.message)));

const dump = { startedAt: new Date().toISOString(), checks: null, finishedAt: null };
let fatal = false;
(async () => {
  try {
    mp = await L.connectExisting(PORT); mpCtx = mp;
    const FLEX = { z: '1.3', segType: 'flexible' }, ENT = { z: '0.6', segType: 'enterprise' };

    const scenario = async (tag, fixture, ctxPatch, c0, c1) => {
      await L.clearCompareDrafts(mp);
      const okGo = await L.gotoCompare(mp);
      if (!okGo) throw new Error('GOTO_COMPARE_FAIL@' + tag);
      await L.importFixture(mp, fixture, 'm9005e-' + tag);
      await sleep(300);
      await L.setSharedCtx(mpCtx, ctxPatch);
      await L.patchPlanCard(mp, 0, Object.assign({ retireTouched: true }, c0));
      await L.patchPlanCard(mp, 1, Object.assign({ retireTouched: true }, c1));
      await sleep(900);
      const st = await evSure(() => {
        const p = getCurrentPages().slice(-1)[0];
        const pl = p.selectComponent('#planList');
        return { ctx: p.data.ctx, plans: pl.getPlans().map(x => ({ retireYM: x.retireYM, z: x.z, segType: x.segType, windowStartYM: x.windowStartYM, retireTouched: !!x.retireTouched })) };
      });
      const modelIssues = st.plans.map(x => issuesFor(x, st.ctx));
      const start = await L.compareStartAndWait(mp, 18000);
      return { tag, ctx: { gender: st.ctx.gender, femaleType: st.ctx.femaleType, birthYM: st.ctx.birthYM }, plans: st.plans, modelIssues, landed: start.landed, columns: start.columns };
    };

    // E1 女干部 1981-07：2036-06 warning（含2036-07）不阻断；对照卡 2036-07 干净
    const cadre = await scenario('cadre2036-06', 'e7-wife4.txt',
      { gender: 'female', femaleType: 'cadre', birthYM: '1981-07' },
      Object.assign({ retireYM: '2036-06' }, FLEX), Object.assign({ retireYM: '2036-07' }, ENT));
    dump.e1 = cadre;
    const e1text = JSON.stringify(cadre.modelIssues);
    ck('M9005-E1a', '女干部2036-06=warning含下限2036-07/0error',
      cadre.modelIssues[0].warnings.length === 1 && /2036-07/.test(cadre.modelIssues[0].warnings[0]) && cadre.modelIssues[0].errors.length === 0,
      e1text, '1 warning 含2036-07');
    ck('M9005-E1b', '对照卡2036-07干净', cadre.modelIssues[1].warnings.length === 0 && cadre.modelIssues[1].errors.length === 0, JSON.stringify(cadre.modelIssues[1]), '[]/[]');
    ck('M9005-E1c', '无男性2041-07', !/2041-07/.test(e1text), /2041-07/.test(e1text) ? '有2041-07' : '无', '无2041-07');
    ck('M9005-E1d', 'warning不阻断：真跳结果页', cadre.landed === true, 'landed=' + cadre.landed, 'true');
    await mp.screenshot({ path: path.join(LOGDIR, 'MT9005-E1-cadre-2036-06-warning-allow.png') }).catch(() => {});

    // E2 男 1973-07：2033-06 warning（含2033-07）不阻断；对照卡 2033-07 干净；无2041-07/2036-07
    const male = await scenario('male2033-06', 'e7-my1.txt',
      { gender: 'male', birthYM: '1973-07' },
      Object.assign({ retireYM: '2033-06' }, FLEX), Object.assign({ retireYM: '2033-07' }, ENT));
    dump.e2 = male;
    const e2text = JSON.stringify(male.modelIssues);
    ck('M9005-E2a', '男2033-06=warning含下限2033-07/0error',
      male.modelIssues[0].warnings.length === 1 && /2033-07/.test(male.modelIssues[0].warnings[0]) && male.modelIssues[0].errors.length === 0,
      e2text, '1 warning 含2033-07');
    ck('M9005-E2b', '对照卡2033-07干净', male.modelIssues[1].warnings.length === 0 && male.modelIssues[1].errors.length === 0, JSON.stringify(male.modelIssues[1]), '[]/[]');
    ck('M9005-E2c', '男性文案无2041-07且无2036-07误套', !/2041-07/.test(e2text) && !/2036-07/.test(e2text), /2041-07|2036-07/.test(e2text) ? '有错误上限字样' : '无', '无2041-07/2036-07');
    ck('M9005-E2d', 'warning不阻断：真跳结果页', male.landed === true, 'landed=' + male.landed, 'true');
    await mp.screenshot({ path: path.join(LOGDIR, 'MT9005-E2-male-2033-06-warning-allow.png') }).catch(() => {});

    dump.finishedAt = new Date().toISOString(); dump.checks = rec.list;
    fs.writeFileSync(path.join(LOGDIR, 'result-MT9005-0024-E-bound.json'), JSON.stringify(dump, null, 2));
  } catch (e) {
    fatal = true; tr('ABORT ' + (e && e.message));
    try { dump.aborted = String(e && e.message); dump.finishedAt = new Date().toISOString(); dump.checks = rec.list;
      fs.writeFileSync(path.join(LOGDIR, 'result-MT9005-0024-E-bound.json'), JSON.stringify(dump, null, 2)); } catch (x) {}
  } finally { await L.disconnectQuiet(mp); }
  const t = rec.totals();
  tr('=== scriptE boundary pass=' + t.pass + ' fail=' + t.fail + (fatal ? ' fatal' : '') + ' ===');
  process.exit(t.fail ? 1 : (fatal ? 2 : 0));
})();
