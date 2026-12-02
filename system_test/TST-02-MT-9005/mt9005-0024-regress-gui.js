/* TST-02-MT-9005 / BUG-02-0024 独立 GUI 取证脚本 C：零回归快速抽查（tester worker4，task-111）
 * C1 = BUG-02-0018：基本计算页退休联动 warning 不阻断（e7-wife4 女工人 2031-07 onCalculate 真跳结果页 P>0）。
 * 期望值沿用既有官方裁定（warning 非阻断），独立 GUI 取值，不引用 developer 回显。
 * 0023 年度 Z=1.5 属输入模型纯函数（developer_test/TST-02-UT-1047），GUI 年度录入交互另案；
 * 本脚本只负责 GUI 侧 0018，UT-1047 由调度侧独立 node 重跑取证。
 * 产物：logs/result-MT9005-0024-C.json + 1 张截图。
 */
'use strict';
const fs = require('fs'), path = require('path');
const L = require('../common/gui-conn-lib.js');
const sleep = L.sleep;

const PORT = parseInt(process.argv[2] || '40215', 10);
const LOGDIR = path.join(__dirname, 'logs');
fs.mkdirSync(LOGDIR, { recursive: true });
const rec = L.makeRecorder();
const tr = m => { try { fs.appendFileSync(path.join(LOGDIR, 'run-trace-0024C.log'), new Date().toISOString() + ' ' + m + '\n'); } catch (e) {} console.log(m); };
const ck = (id, t, pass, a, e) => { rec.ck(id, t, !!pass, a, e); tr((pass ? 'PASS ' : 'FAIL ') + id + ' ' + t + ' :: actual=' + a + ' expected=' + e); };
let mp = null, mpCtx = null;
const evSure = async (fn, ...a) => {
  let r;
  for (let k = 0; k < 6; k++) { r = await L.ev(mpCtx, fn, ...a); if (r !== null && r !== undefined) return r; await sleep(800); }
  throw new Error('EVAL_NULL_PERSIST');
};
const ensureIndex = async (tag) => {
  const t0 = Date.now();
  while (Date.now() - t0 < 45000) {
    let cp = null; try { cp = await mpCtx.currentPage(); } catch (e) {}
    if (cp && cp.path === 'pages/index/index') {
      let dd = null; try { dd = await cp.data(); } catch (e) {}
      if (dd && Object.keys(dd).length > 5) return true;
    } else if (cp && cp.path === 'pages/entry/entry') {
      await L.ev(mpCtx, () => { const p = getCurrentPages().slice(-1)[0]; if (typeof p.goBasic === 'function') p.goBasic(); return true; });
    } else { await mpCtx.reLaunch('/pages/index/index').catch(() => {}); }
    await sleep(1200);
  }
  throw new Error('ENSURE_INDEX_TIMEOUT@' + tag);
};

process.on('unhandledRejection', e => tr('REJ ' + (e && e.message)));
process.on('uncaughtException', e => tr('EXC ' + (e && e.message)));

(async () => {
  let fatal = false;
  const dump = { at: new Date().toISOString(), testcase: 'TST-02-MT-9005', bug: 'BUG-02-0024',
    script: 'C-regression-0018', port: PORT, baseline: '1a104b9' };
  try {
    mp = await L.connectExisting(PORT); mpCtx = mp;
    if (!await L.waitLanded(mp)) { tr('NO_PAGE_LANDED'); process.exit(4); }

    await L.clearBasicDraft(mp);
    await ensureIndex('import');
    await L.importFixture(mp, 'e7-wife4.txt', 'm9005c-0018');
    await evSure(() => { const p = getCurrentPages().slice(-1)[0];
      p.setData({ doc31Eligible: false, doc31TransferYM: '', enterpriseInsuredYM: '', subsidyExcludedText: '' }); return true; });
    await sleep(200);
    await evSure(() => { getCurrentPages().slice(-1)[0].setGender({ currentTarget: { dataset: { v: 'female' } } }); return true; });
    await sleep(500);
    await evSure(() => { getCurrentPages().slice(-1)[0].setFemaleType({ currentTarget: { dataset: { v: 'worker' } } }); return true; });
    await sleep(700);
    const pre = await evSure(() => { const p = getCurrentPages().slice(-1)[0];
      return { route: p.route, gender: p.data.gender, femaleType: p.data.femaleType, birthYM: p.data.birthYM, retireYM: p.data.retireYM, retireHint: p.data.retireHint || '', errorMsg: p.data.errorMsg || '' }; });
    dump.preCalc = pre;
    ck('M9005-C1a', '基本页 女工人 退休年月2031-07（文件值保留）',
      pre.gender === 'female' && pre.femaleType === 'worker' && pre.retireYM === '2031-07',
      JSON.stringify({ g: pre.gender, ft: pre.femaleType, r: pre.retireYM }), 'female/worker/2031-07');
    ck('M9005-C1b', '基本页提示女性口径（含2031-07、绝无2041-07）',
      /2031-07/.test(pre.retireHint) && !/2041-07/.test(pre.retireHint), 'hint=' + pre.retireHint, '含2031-07 无2041-07');

    await evSure(() => { getCurrentPages().slice(-1)[0].onCalculate(); return true; });
    const rs = await L.waitCurrentReady(mp, 'pages/result/result', d => d && d.ready === true && !!d.r, 45000);
    let errorMsg = '';
    if (!rs.ok) errorMsg = await evSure(() => getCurrentPages().slice(-1)[0].data.errorMsg || '').catch(() => '');
    const total = rs.ok ? rs.data.r.pension.total : null;
    dump.calc = { landed: rs.ok, path: rs.path, P: total, errorMsg };
    ck('M9005-C1c', '0018 零回归：warning 不阻断，真跳结果页且 P>0',
      rs.ok && isFinite(total) && total > 0,
      'landed=' + rs.ok + ' P=' + total + (errorMsg ? ' err=' + errorMsg : ''), 'result页 P>0');
    if (rs.ok) await mp.screenshot({ path: path.join(LOGDIR, 'MT9005-C1-0018-warning-not-block.png') }).catch(() => {});

    dump.finishedAt = new Date().toISOString(); dump.checks = rec.list;
    fs.writeFileSync(path.join(LOGDIR, 'result-MT9005-0024-C.json'), JSON.stringify(dump, null, 2));
  } catch (e) {
    fatal = true; tr('ABORT ' + (e && e.message));
    try { dump.aborted = String(e && e.message); dump.finishedAt = new Date().toISOString(); dump.checks = rec.list;
      fs.writeFileSync(path.join(LOGDIR, 'result-MT9005-0024-C.json'), JSON.stringify(dump, null, 2)); } catch (x) {}
  } finally { await L.disconnectQuiet(mp); }
  const t = rec.totals();
  tr('=== TST-02-MT-9005 scriptC pass=' + t.pass + ' fail=' + t.fail + (fatal ? ' fatal' : '') + ' ===');
  process.exit(t.fail ? 1 : (fatal ? 2 : 0));
})();
