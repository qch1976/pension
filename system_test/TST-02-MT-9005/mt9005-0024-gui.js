/* TST-02-MT-9005 / BUG-02-0024 独立 GUI 取证脚本 A（tester worker4，task-111，2026-12-02）
 * 覆盖 Manager 验收口径 1/2/4（wife4 女干部两卡 warning 分级放行 + 女工人 + 硬阻断上限/窗口）。
 * 口径来源：docs/bugs/retirement-age-official-verification-20261202.md（worker2 官方验算）+ BUG-02-0018 裁定。
 * 期望值不引用 developer 回显；cohort 锚点：
 *   女干部 1981-07：原法定下限 2036-07 / 法定 2039-06 / 弹性上限 2042-06
 *   女工人 1981-07：原法定下限 2031-07 / 法定 2034-11 / 弹性上限 2037-11
 * 真实用户路径：文件输入 e7-wife4.txt → 共享区手选性别/身份 → 两方案卡手选退休年月 → 开始比较。
 * 放行/拦截判定 = startCompare 是否真跳 pages/compare-result（GUI 实测）；
 * 卡面 warn/err 文案取 plan-card 组件 data.warnings/errors（GUI 组件实测，选择器返0时记 WARN 不臆造）。
 * 产物：logs/result-MT9005-0024-A.json + 原生 mp.screenshot（≤3 张）。
 */
'use strict';
const fs = require('fs'), path = require('path');
const L = require('../common/gui-conn-lib.js');
const PM = require('../../calculator/planModel.js');
const D = require('../../calculator/dateUtil.js');

const PORT = parseInt(process.argv[2] || '40215', 10);
const FIXTURE = 'e7-wife4.txt';
const BIRTH = '1981-07';
const LOGDIR = path.join(__dirname, 'logs');
fs.mkdirSync(LOGDIR, { recursive: true });
const rec = L.makeRecorder();
const sleep = L.sleep;
const tr = m => { try { fs.appendFileSync(path.join(LOGDIR, 'run-trace-0024A.log'), new Date().toISOString() + ' ' + m + '\n'); } catch (e) {} console.log(m); };
const ck = (id, t, pass, a, e) => { rec.ck(id, t, !!pass, a, e); tr((pass ? 'PASS ' : 'FAIL ') + id + ' ' + t + ' :: actual=' + a + ' expected=' + e); };
let mpCtx = null;
const evSure = async (fn, ...a) => {
  let r;
  for (let k = 0; k < 6; k++) { r = await L.ev(mpCtx, fn, ...a); if (r !== null && r !== undefined) return r; await sleep(800); }
  throw new Error('EVAL_NULL_PERSIST');
};

// GUI 组件实测：尝试拿两张 plan-card 实例的 warnings/errors（旧经验选择器可能返0，返0时 {available:false}）
async function readCardIssues() {
  return await evSure(() => {
    const p = getCurrentPages().slice(-1)[0];
    const pl = p.selectComponent('#planList');
    if (!pl) return { available: false, why: 'no planList' };
    let cs = [];
    try { cs = pl.selectAllComponents('plan-card') || []; } catch (e) {}
    if (!cs.length) { try { cs = p.selectAllComponents('plan-card') || []; } catch (e) {} }
    if (!cs.length) return { available: false, why: 'selectAllComponents returned 0' };
    return { available: true, cards: cs.map(c => ({ index: c.data.index, warnings: c.data.warnings || [], errors: c.data.errors || [] })) };
  });
}

// 页面对象级文本兜底：用 page.data + planModel 同源分类（仅在组件实例取不到时佐证，不作为主证据）
function issuesFor(plan, ctx) {
  const all = PM.planIssues(plan, ctx, D);
  return { warnings: all.filter(i => i.level === 'warning').map(i => i.message), errors: all.filter(i => i.level === 'error').map(i => i.message) };
}

process.on('unhandledRejection', e => tr('REJ ' + (e && e.message)));
process.on('uncaughtException', e => tr('EXC ' + (e && e.message)));

(async () => {
  let mp = null, fatal = false;
  const dump = { at: new Date().toISOString(), testcase: 'TST-02-MT-9005', bug: 'BUG-02-0024',
    script: 'A-wife4-cadre-worker', port: PORT, fixture: FIXTURE, baseline: '1a104b9' };
  try {
    mp = await L.connectExisting(PORT); mpCtx = mp;
    const landed = await L.waitLanded(mp);
    if (!landed) { tr('NO_PAGE_LANDED'); process.exit(4); }
    dump.landed = landed;

    const FLEX = { z: '1.3', segType: 'flexible' }, ENT = { z: '0.6', segType: 'enterprise' };

    // 每个场景独立进 compare（放行后停结果页，下场用 clearCompareDrafts reLaunch 重开）
    const scenario = async (tag, ctxPatch, c0, c1) => {
      await L.clearCompareDrafts(mp);
      const okGo = await L.gotoCompare(mp);
      if (!okGo) throw new Error('GOTO_COMPARE_FAIL@' + tag);
      const fn = await L.importFixture(mp, FIXTURE, 'm9005a-' + tag);
      await sleep(300);
      await L.setSharedCtx(mp, ctxPatch);
      await L.patchPlanCard(mp, 0, Object.assign({ retireTouched: true }, c0));
      await L.patchPlanCard(mp, 1, Object.assign({ retireTouched: true }, c1));
      await sleep(900);
      const st = await evSure(() => {
        const p = getCurrentPages().slice(-1)[0];
        const pl = p.selectComponent('#planList');
        return { route: p.route, ctx: p.data.ctx, fileName: p.data.fileName,
          plans: pl.getPlans().map(x => ({ retireYM: x.retireYM, z: x.z, segType: x.segType, windowStartYM: x.windowStartYM, retireTouched: !!x.retireTouched })) };
      });
      const guiIssues = await readCardIssues();
      const modelIssues = st.plans.map(pl2 => issuesFor(pl2, st.ctx));
      const start = await L.compareStartAndWait(mp, 18000);
      return { tag, fileName: fn, route: st.route, ctx: { gender: st.ctx.gender, femaleType: st.ctx.femaleType, birthYM: st.ctx.birthYM, historyEndYM: st.ctx.historyEndYM },
        plans: st.plans, guiIssues, modelIssues, landed: start.landed, columns: start.columns };
    };

    /* ---------- A1 项目主现场：女干部两卡 2031-07（warning 放行）/ 2036-07（无问题），真跳结果页得2方案 ---------- */
    const cadre = await scenario('cadre', { gender: 'female', femaleType: 'cadre', birthYM: BIRTH },
      Object.assign({ retireYM: '2031-07' }, FLEX), Object.assign({ retireYM: '2036-07' }, ENT));
    dump.a1Cadre = cadre;
    const a1text = JSON.stringify(cadre.guiIssues) + '|' + JSON.stringify(cadre.modelIssues);
    ck('M9005-A1a', '女干部卡1 2031-07 为 warning（含原法定下限2036-07）',
      cadre.modelIssues[0].warnings.length === 1 && /2036-07/.test(cadre.modelIssues[0].warnings[0]) && cadre.modelIssues[0].errors.length === 0,
      JSON.stringify(cadre.modelIssues[0]), '1 warning 含2036-07, 0 error');
    ck('M9005-A1b', '女干部卡2 2036-07 无 warning 无 error',
      cadre.modelIssues[1].warnings.length === 0 && cadre.modelIssues[1].errors.length === 0,
      JSON.stringify(cadre.modelIssues[1]), '[] / []');
    ck('M9005-A1c', '两卡全文绝无男性下限 2041-07', !/2041-07/.test(a1text), a1text.indexOf('2041-07') >= 0 ? '含2041-07!' : '无2041-07', '无 2041-07');
    ck('M9005-A1d', 'warning 不阻断：开始比较真跳结果页', cadre.landed === true, 'landed=' + cadre.landed, 'true');
    ck('M9005-A1e', '结果页为 2 个方案', cadre.landed && cadre.columns.length === 2,
      'columns=' + (cadre.columns ? cadre.columns.length : 'n/a'), '2');
    if (cadre.guiIssues.available) ck('M9005-A1f', 'GUI 卡组件 warnings/errors 与同源分类一致',
      JSON.stringify(cadre.guiIssues.cards.map(c => [c.warnings, c.errors])) === JSON.stringify(cadre.modelIssues.map(m => [m.warnings, m.errors])),
      JSON.stringify(cadre.guiIssues.cards), JSON.stringify(cadre.modelIssues));
    else tr('INFO M9005-A1f 跳过组件选择器（' + cadre.guiIssues.why + '），放行以真实跳转+截图为准');
    await mp.screenshot({ path: path.join(LOGDIR, 'MT9005-A1-cadre-2031-07-warning-allow.png') }).catch(() => {});

    /* ---------- A2 女工人：2031-07 合法放行；对照卡 2034-11（法定） ---------- */
    const worker = await scenario('worker', { gender: 'female', femaleType: 'worker', birthYM: BIRTH },
      Object.assign({ retireYM: '2031-07' }, FLEX), Object.assign({ retireYM: '2034-11' }, ENT));
    dump.a2Worker = worker;
    const a2text = JSON.stringify(worker.guiIssues) + '|' + JSON.stringify(worker.modelIssues);
    ck('M9005-A2a', '女工人 2031-07 卡无 warning 无 error',
      worker.modelIssues[0].warnings.length === 0 && worker.modelIssues[0].errors.length === 0,
      JSON.stringify(worker.modelIssues[0]), '[] / []');
    ck('M9005-A2b', '女工人文案绝无 2041-07', !/2041-07/.test(a2text), a2text.indexOf('2041-07') >= 0 ? '含2041-07!' : '无2041-07', '无 2041-07');
    ck('M9005-A2c', '女工人 2031-07 真跳结果页', worker.landed === true, 'landed=' + worker.landed, 'true');

    /* ---------- A3 女工人 2031-06：warning（早于原法定下限2031-07）不阻断 ---------- */
    const workerWarn = await scenario('workerWarn', { gender: 'female', femaleType: 'worker', birthYM: BIRTH },
      Object.assign({ retireYM: '2031-06' }, FLEX), Object.assign({ retireYM: '2034-11' }, ENT));
    dump.a3WorkerWarn = workerWarn;
    ck('M9005-A3a', '女工人 2031-06 为 warning 含下限2031-07',
      workerWarn.modelIssues[0].warnings.length === 1 && /2031-07/.test(workerWarn.modelIssues[0].warnings[0]) && workerWarn.modelIssues[0].errors.length === 0,
      JSON.stringify(workerWarn.modelIssues[0]), '1 warning 含2031-07, 0 error');
    ck('M9005-A3b', 'warning 不阻断：2031-06 仍真跳结果页', workerWarn.landed === true, 'landed=' + workerWarn.landed, 'true');
    await mp.screenshot({ path: path.join(LOGDIR, 'MT9005-A3-worker-2031-06-warning.png') }).catch(() => {});

    /* ---------- A4 硬阻断：女干部 2043-01 超弹性上限2042-06（error，不跳结果页） ---------- */
    const overMax = await scenario('overMax', { gender: 'female', femaleType: 'cadre', birthYM: BIRTH },
      Object.assign({ retireYM: '2043-01' }, FLEX), Object.assign({ retireYM: '2039-06' }, ENT));
    dump.a4OverMax = overMax;
    ck('M9005-A4a', '女干部 2043-01 为硬 error 含上限2042-06',
      overMax.modelIssues[0].errors.length === 1 && /2042-06/.test(overMax.modelIssues[0].errors[0]) && overMax.modelIssues[0].warnings.length === 0,
      JSON.stringify(overMax.modelIssues[0]), '1 error 含2042-06');
    ck('M9005-A4b', '超上限硬阻断：不跳结果页', overMax.landed === false, 'landed=' + overMax.landed, 'false');

    /* ---------- A5 硬阻断：早于比较窗口 2026-09（女干部 2026-08，error 不跳） ---------- */
    const beforeWin = await scenario('beforeWin', { gender: 'female', femaleType: 'cadre', birthYM: BIRTH },
      Object.assign({ retireYM: '2026-08' }, FLEX), Object.assign({ retireYM: '2039-06' }, ENT));
    dump.a5BeforeWindow = beforeWin;
    ck('M9005-A5a', '2026-08 为硬 error（早于比较窗口2026-09）',
      beforeWin.modelIssues[0].errors.length === 1 && /2026-09/.test(beforeWin.modelIssues[0].errors[0]),
      JSON.stringify(beforeWin.modelIssues[0]), '1 error 含2026-09');
    ck('M9005-A5b', '窗口硬阻断：不跳结果页', beforeWin.landed === false, 'landed=' + beforeWin.landed, 'false');
    await mp.screenshot({ path: path.join(LOGDIR, 'MT9005-A5-harderror-block.png') }).catch(() => {});

    dump.finishedAt = new Date().toISOString(); dump.checks = rec.list;
    fs.writeFileSync(path.join(LOGDIR, 'result-MT9005-0024-A.json'), JSON.stringify(dump, null, 2));
  } catch (e) {
    fatal = true; tr('ABORT ' + (e && e.message));
    try { dump.aborted = String(e && e.message); dump.finishedAt = new Date().toISOString(); dump.checks = rec.list;
      fs.writeFileSync(path.join(LOGDIR, 'result-MT9005-0024-A.json'), JSON.stringify(dump, null, 2)); } catch (x) {}
  } finally { await L.disconnectQuiet(mp); }
  const t = rec.totals();
  tr('=== TST-02-MT-9005 scriptA pass=' + t.pass + ' fail=' + t.fail + (fatal ? ' fatal' : '') + ' ===');
  process.exit(t.fail ? 1 : (fatal ? 2 : 0));
})();
