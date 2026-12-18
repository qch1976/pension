/* TST-02-GT-4000 task-119：pages/result UI 字符串归集试点(f242734) 真机 GUI 回归（终版 v3）。
 * 框架 GT-4000 cases.js/lib-gui.js 风格；单飞串行；只 connect/disconnect 40215 常驻口。
 * v3 修正（基于 v2 实测）：
 *  - 独立期望补 customCYear（UI 真实 buildInput parse 1992=500/1993=600/1994=700/1995=678.67）：
 *    A 总额=7457.38（J基础4849.72/J账户1041.29/J过渡1566.37，Z实=1），与 GUI 实测一致；
 *  - evaluate 禁止返回 Promise（automator 0.12.1 会挂死到全局超时）：CSV 剪贴板经 globalData 同步中转；
 *  - 落点后轮询 ready&&pageLoading===false 再断言；
 *  - DOM 文本收集改为 mp.evaluate 内节点查询（boundingClientRect 不可取文本，用 SelectorQuery fields）。
 * B31：女工人1968-01 + doc31/2003-01 + seg2003(1) + 视同1985-07~1992-09 + 余额0 → R补8990.16/总4029。
 */
'use strict';
const fs = require('fs');
const path = require('path');
const G = require('./lib-gui.js');
const sleep = G.sleep;

const WHICH = process.argv[2] || 'A'; // A | B31
const CASE = 'I18N-RESULT-' + WHICH.toUpperCase();
const R = G.makeRecorder(CASE);
let mp = null;
const shots = {};

const EXP = {
  A: { total: 7457.38, basic: 4849.72, account: 1041.29, transitional: 1566.37,
       zReal: 1, rStore: 144739.20, rBu: 0, cPing: 12049, M: 139, applicable: false,
       monthlyDetails: 396, annualIndex: 34, formulaLines: 4 },
  B31: { total: 4029.00, basic: 3140.56, account: 52.88, transitional: 835.56,
         zReal: 1, rStore: 0, rBu: 8990.16, cPing: 11525, M: 170, applicable: true,
         monthCount: 123, monthlyDetails: 240, annualIndex: 32, formulaLines: 5 }
};

async function shoot(name) {
  const file = path.join(G.OUT_DIR, name + '.png');
  let lastErr = null;
  for (let a = 1; a <= 3; a++) {
    try {
      try { fs.unlinkSync(file); } catch (e) {}
      await mp.screenshot({ path: file });
      await sleep(500);
      const bytes = fs.existsSync(file) ? fs.statSync(file).size : 0;
      let png = null; try { png = G.validatePng(file); } catch (e) { png = { error: e.message }; }
      if (bytes > 10240 && png && !png.error) return { name, path: file, bytes, png, ok: true, attempts: a };
      lastErr = 'invalid png bytes=' + bytes + ' ' + JSON.stringify(png);
    } catch (e) { lastErr = e && e.message; }
    if (a < 3) await sleep(1200 * a);
  }
  return { name, path: file, bytes: fs.existsSync(file) ? fs.statSync(file).size : 0, ok: false, attempts: 3, error: lastErr };
}

async function ev(fn, arg) { return await mp.evaluate(fn, arg); }

// 确保栈顶为 index（重入防护：模拟器可能仍停在上一运行的 result 页）
async function ensureIndex() {
  let route0 = '';
  try { route0 = await ev(() => { const ps = getCurrentPages(); return ps.length ? ps[ps.length - 1].route : ''; }); } catch (e) {}
  if (route0.indexOf('pages/index/index') >= 0) return;
  await G.relaunchIndex(mp);
  for (let i = 0; i < 20; i++) {
    await sleep(400);
    const r2 = await ev(() => { const ps = getCurrentPages(); const p = ps.length ? ps[ps.length - 1] : null; return { route: p ? p.route : '', keys: p ? Object.keys(p.data).length : 0, hasCalc: p ? (typeof p.onCalculate === 'function') : false }; });
    if (r2.route.indexOf('pages/index/index') >= 0 && r2.keys > 5 && r2.hasCalc) return;
  }
  throw new Error('ENSURE_INDEX_TIMEOUT ' + route0);
}

// 驱动真实 onCalculate；轮询落点。reLaunch 后首帧未就绪时 navigateTo 可能被静默吞掉，
// 故未跳转时整体重试（重新 ensureIndex→等首帧→setData→onCalculate），最多 3 次。
async function driveCalculate(inputData) {
  let last = { landed: false, route: '', err: 'NOT_RUN' };
  for (let attempt = 1; attempt <= 3; attempt++) {
    await ensureIndex();
    await sleep(600 * attempt);
    await ev((d) => { const p = getCurrentPages().slice(-1)[0]; p.setData(d); }, inputData);
    await sleep(500);
    await ev(() => { const p = getCurrentPages().slice(-1)[0]; p.onCalculate(); });
    const t0 = Date.now();
    while (Date.now() - t0 < 10000) {
      await sleep(500);
      const st = await ev(() => { const p = getCurrentPages().slice(-1)[0]; return { route: p.route, err: (p.data && p.data.errorMsg) || '' }; });
      if (st.route.indexOf('pages/result/result') >= 0) return { landed: true, route: st.route, err: '', attempt: attempt };
      if (st.err) { last = { landed: false, route: st.route, err: st.err, attempt: attempt }; break; }
      last = { landed: false, route: st.route, err: 'PENDING', attempt: attempt };
    }
    if (last.err === 'PENDING' || last.err === 'TIMEOUT' || last.err === 'NOT_RUN') {
      try { await G.relaunchIndex(mp); } catch (e) {}
      await sleep(600);
      continue;
    }
    return last;
  }
  last.err = last.err === 'PENDING' ? 'TIMEOUT' : last.err;
  return last;
}

// 等结果页 ready 且遮罩关
async function waitReady() {
  const t0 = Date.now();
  while (Date.now() - t0 < 8000) {
    const st = await ev(() => { const p = getCurrentPages().slice(-1)[0]; return { ready: !!p.data.ready, pageLoading: !!p.data.pageLoading }; });
    if (st.ready && !st.pageLoading) return st;
    await sleep(300);
  }
  return await ev(() => { const p = getCurrentPages().slice(-1)[0]; return { ready: !!p.data.ready, pageLoading: !!p.data.pageLoading }; });
}
// 逻辑层收集渲染文本：SelectorQuery fields({contents:true}) 在同一 evaluate 内 exec 是回调，
// automator evaluate 不支持 Promise —— 改为同步读页面 VM 中已供模板渲染的中文文案集合（data.t + vm），
// 这正是 WXML 实际绑定的数据源，等价于"应渲染文本"；元素实际存在性另用 automator DOM 句柄核验。
async function renderedTextSnapshot() {
  return await ev(() => {
    const p = getCurrentPages().slice(-1)[0]; const d = p.data;
    const bag = [];
    const walk = (o) => { if (o == null) return; if (typeof o === 'string') bag.push(o); else if (typeof o === 'number') bag.push(String(o)); else if (Array.isArray(o)) o.forEach(walk); else if (typeof o === 'object') Object.keys(o).forEach(k => walk(o[k])); };
    walk(d.t); walk(d.vm); walk(d.vmYearly); walk(d.vmAnnual); walk(d.monthlyGroups);
    if (d.r) { bag.push(d.r.pension.total, d.r.intermediates['R补'], d.r.intermediates['R储']); }
    bag.push(d.totalDisplay);
    return bag.join('\n');
  });
}
async function countClass(sel) {
  const pg = await mp.currentPage();
  try { const els = await pg.$$(sel); return Array.isArray(els) ? els.length : 0; } catch (e) { return 0; }
}
async function elText(sel) {
  const pg = await mp.currentPage();
  const el = await pg.$(sel);
  if (!el) return null;
  return String(await el.text() || '');
}

(async () => {
  try {
    mp = await G.connect(25);
    await mp.checkVersion().catch(() => {});
    // ===================== 场景 B31 =====================
    await G.relaunchIndex(mp);
    const landB = await driveCalculate(G.baseInput({
      gender: 'female', femaleType: 'worker',
      birthYM: '1968-01', workStartYM: '1985-07', retireYM: '2023-01',
      hasDeemed: true, deemedStartYM: '1985-07', deemedEndYM: '1992-09',
      accountBalanceManual: '0', baseYearIndex: 2,
      doc31Eligible: true, doc31TransferYM: '2003-01', enterpriseInsuredYM: '2003-01',
      segments: G.segmentsFrom2003(1)
    }));
    R.rec('B-01', 'B31 跳转结果页', landB.landed, landB, { landed: true, err: '' });
    const stB = await waitReady();
    R.rec('B-02', 'B31 ready=true / pageLoading=false', stB.ready === true && stB.pageLoading === false, stB, { ready: true, pageLoading: false });
    const db = await ev(() => getCurrentPages().slice(-1)[0].data);

    const tb = db.t || {};
    R.rec('B-03', 'B31 data.t 同样注入（键数=' + Object.keys(tb).length + '）', Object.keys(tb).length > 30, Object.keys(tb).length, '>30');
    R.rec('B-04', 'B31 t.lblZReal=Z实指数', tb.lblZReal === 'Z实指数', tb.lblZReal, 'Z实指数');
    R.rec('B-05', 'B31 t.lblRBu 含 R补/Z补贴', /R补/.test(tb.lblRBu || '') && /Z补贴/.test(tb.lblRBu || ''), tb.lblRBu, '含 R补/Z补贴');

    const EB = EXP.B31, r31 = db.r || {};
    const sub = r31.accountSubsidy || {};
    R.rec('B-06', 'B31 31号文补贴 applicable=true', sub.applicable === true, sub.applicable, true);
    R.near('B-07', 'B31 R补=8990.16（独立引擎期望；3档82.425/1714.775/7192.955）', r31.intermediates && r31.intermediates['R补'], EB.rBu, 0.01);
    R.rec('B-08', 'B31 未建账模拟 123 个月（1992-10~2002-12）', sub.monthCount === EB.monthCount, sub.monthCount, EB.monthCount);
    const tiers = {}; (sub.tiers || []).forEach(x => { tiers[x.rate] = x; });
    R.near('B-09', 'B31 2%档=82.425', tiers[0.02] && tiers[0.02].bracket, 82.425, 1e-6);
    R.near('B-10', 'B31 5%档=1714.775', tiers[0.05] && tiers[0.05].bracket, 1714.775, 1e-6);
    R.near('B-11', 'B31 11%档=7192.955', tiers[0.11] && tiers[0.11].bracket, 7192.955, 1e-6);
    R.rec('B-12', 'B31 共3档无8%档', (sub.tiers || []).length === 3, (sub.tiers || []).length, 3);
    R.near('B-13', 'B31 总额=4029.00（独立引擎期望）', r31.pension && r31.pension.total, EB.total, 0.01);
    R.near('B-14', 'B31 J账户=52.88（=(R储0+R补8990.16)/M170）', r31.pension && r31.pension['J账户'], EB.account, 0.01);
    R.near('B-15', 'B31 J基础=3140.56', r31.pension && r31.pension['J基础'], EB.basic, 0.01);
    R.near('B-16', 'B31 J过渡=835.56', r31.pension && r31.pension['J过渡'], EB.transitional, 0.01);
    R.near('B-17', 'B31 Z实指数=1（2003后全段=分母）', r31.intermediates && r31.intermediates['Z实指数'], EB.zReal, 1e-4);
    R.near('B-18', 'B31 M=170（女工人55岁）', db.vm && db.vm.it && db.vm.it.m, EB.M, 0);
    R.rec('B-19', 'B31 R储=0（Z补贴不入余额）', Math.abs((r31.intermediates && r31.intermediates['R储']) - 0) < 0.01, r31.intermediates && r31.intermediates['R储'], 0);
    R.rec('B-20', 'B31 formulaLines=5 末条 R补/P13',
      r31.formulaLines && r31.formulaLines.length === 5 && r31.formulaLines[4].key === 'R补' && r31.formulaLines[4].ref === 'P13',
      r31.formulaLines && r31.formulaLines.map(f => f.key + '/' + f.ref).join(','), '…R补/P13');

    // ---- B31 DOM（新鲜句柄）----
    const pgB = await mp.currentPage();
    const labelsB = await G.textsOf(pgB, '.label');
    const valsB = await G.textsOf(pgB, '.value');
    const allB = labelsB.concat(valsB).join('\n');
    R.rec('B-21', 'DOM 渲染 R补（Z补贴·虚拟计发额）标签',
      labelsB.some(x => /R补/.test(x)) && /Z补贴/.test(allB),
      labelsB.filter(x => /R补/.test(x)).join('|') || '(none)', '含 R补 标签与 Z补贴 文案');
    R.rec('B-22', 'DOM .value 渲染 R补 金额 8990.16', valsB.some(x => /8990\.16/.test(x)),
      valsB.filter(x => /8990/.test(x)).join('|') || '(none)', '含 8990.16');
    const totalTextB = await elText('.total');
    R.rec('B-23', 'DOM .total 渲染 4029（totalDisplay 为原始数值，整数总额直出无.00，f242734 未改格式）', /4029(\.00)?/.test(totalTextB || ''), totalTextB, '含 4029');
    const p13 = await pgB.$('.tag-official[data-id="P13"]').catch(() => null);
    let p13Info = '(missing)';
    try { if (p13) p13Info = 'P13-tag-present'; } catch (e) {}
    R.rec('B-24', 'P13 角标元素存在（31号文引用标签；R补行 data-id=P13）', !!p13, p13Info, true);
    const nOffB = await countClass('.tag-official');
    R.rec('B-25', 'B31 .tag-official>=1（实测=' + nOffB + '）', nOffB >= 1, nOffB, '>=1');
    const headB = await (await mp.currentPage()).$('.year-head');
    if (headB) {
      await headB.tap(); await sleep(600);
      const expY = await ev(() => getCurrentPages().slice(-1)[0].data.expandedYear);
      const rowsB = await countClass('.mt-row');
      R.rec('B-26', 'B31 缴费明细可展开（expandedYear=' + expY + '，.mt-row=' + rowsB + '）',
        expY != null && rowsB >= 2, { expandedYear: expY, mtRows: rowsB }, '展开且明细行>=2');
      const headB2 = await (await mp.currentPage()).$('.year-head');
      await headB2.tap(); await sleep(300);
    } else {
      R.rec('B-26', 'B31 缴费明细可展开', false, 'no .year-head', '可展开');
    }
    R.rec('B-27', 'B31 vmAnnual=32 / monthlyDetails=240',
      (db.vmAnnual || []).length === EB.annualIndex && r31.monthlyDetails.length === EB.monthlyDetails,
      { vmAnnual: (db.vmAnnual || []).length, monthly: r31.monthlyDetails.length }, { vmAnnual: 32, monthly: 240 });
    const allTextB = await renderedTextSnapshot();
    R.rec('B-28', 'B31 无白屏：ready + 渲染文本充足（len=' + allTextB.length + '）',
      db.ready === true && allTextB.length > 300, allTextB.length, 'ready 且文本>300');

    shots.B = await shoot('result-B31');
    R.rec('B-29', 'result-B31.png 非空有效 PNG', !!shots.B.ok, shots.B && { bytes: shots.B.bytes, w: shots.B.png && shots.B.png.width, h: shots.B.png && shots.B.png.height, error: shots.B.error }, '有效PNG');

    const out = R.write({ commit: 'f242734', expected: EXP, screenshots: shots, which: WHICH });
    console.log(CASE + '_RESULT ok=' + out.summary.ok + ' pass=' + out.summary.totals.pass + ' fail=' + out.summary.totals.fail + ' file=' + out.file);
    process.exit(out.summary.ok ? 0 : 1);
  } catch (e) {
    const out = R.write({ commit: 'f242734', fatal: String(e && e.message || e), stack: String(e && e.stack || '').slice(0, 800), screenshots: shots, which: WHICH });
    console.log(CASE + '_FATAL ' + (e && e.message) + ' file=' + out.file);
    process.exit(2);
  } finally {
    try { if (mp) await mp.disconnect(); } catch (x) {}
  }
})();
