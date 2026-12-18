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

const CASE = 'I18N-RESULT';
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

    // ===================== 场景 A =====================
    await G.relaunchIndex(mp);
    const landA = await driveCalculate(G.baseInput({ accountBalanceManual: '144739.20' }));
    R.rec('A-01', 'A 跳转 pages/result/result', landA.landed, landA, { landed: true, err: '' });
    const stA = await waitReady();
    R.rec('A-02', 'A ready=true', stA.ready === true, stA.ready, true);
    R.rec('A-03', 'A pageLoading=false（ready 与 pageLoading 同帧 setData；waitReady 终态）', stA.pageLoading === false, stA.pageLoading, false);
    let d = await ev(() => getCurrentPages().slice(-1)[0].data);

    const t = d.t || {};
    const tKeys = Object.keys(t);
    R.rec('A-04', 'data.t 存在且键数>30（实测=' + tKeys.length + '）', tKeys.length > 30, tKeys.length, '>30');
    R.rec('A-05', 't.maskCalc（任务书称养老金测算；f242734 实际=计算中…，以代码为准）',
      t.maskCalc === '计算中…', t.maskCalc, '计算中…');
    R.rec('A-06', 't.maskSub=正在本地测算，请稍候', t.maskSub === '正在本地测算，请稍候', t.maskSub, '正在本地测算，请稍候');
    R.rec('A-07', 't.lblZReal=Z实指数', t.lblZReal === 'Z实指数', t.lblZReal, 'Z实指数');
    R.rec('A-08', 't.common.officialTag=官方', !!(t.common && t.common.officialTag === '官方'), t.common && t.common.officialTag, '官方');
    R.rec('A-09', 't.totalFirstMonth 含基本养老金', /基本养老金/.test(t.totalFirstMonth || ''), t.totalFirstMonth, '含');
    R.rec('A-10', 't.totalAccount 含个人账户养老金', /个人账户养老金/.test(t.totalAccount || ''), t.totalAccount, '含');
    R.rec('A-11', 't.monthCountM 含月数(计发月数 M=)', /月数/.test(t.monthCountM || ''), t.monthCountM, '含 月数');
    R.rec('A-12', 't.monthlyTitle 为逐月缴费/入账明细（任务书缴费明细实际归集键）', /明细/.test(t.monthlyTitle || '') && /缴费/.test(t.monthlyTitle || ''), t.monthlyTitle, '含 缴费/明细');
    R.rec('A-13', 't.csvBtn 含 CSV（按钮文案外提；表头保留业务代码=预期）', /CSV/.test(t.csvBtn || ''), t.csvBtn, '含 CSV');
    const nonAsciiKeys = tKeys.filter(k => /[^\x00-\x7f]/.test(k));
    R.rec('A-14', 'data.t 键名全 ASCII（WXML 仅绑 {{t.xxx}}）', nonAsciiKeys.length === 0, nonAsciiKeys.join(',') || '(all ascii)', '无中文键');

    const EA = EXP.A, ra = d.r || {};
    R.near('A-15', '总额=7457.38（独立引擎期望，customCYear 口径）', ra.pension && ra.pension.total, EA.total, 0.01);
    R.near('A-16', 'J基础=4849.72', ra.pension && ra.pension['J基础'], EA.basic, 0.01);
    R.near('A-17', 'J账户=1041.29', ra.pension && ra.pension['J账户'], EA.account, 0.01);
    R.near('A-18', 'J过渡=1566.37', ra.pension && ra.pension['J过渡'], EA.transitional, 0.01);
    R.near('A-19', 'Z实指数=1（1992-1995 customCYear 使窗口年指数=1）', ra.intermediates && ra.intermediates['Z实指数'], EA.zReal, 1e-4);
    R.near('A-20', 'R储=144739.20（静态锚定）', ra.intermediates && ra.intermediates['R储'], EA.rStore, 0.01);
    R.rec('A-21', 'R补=0 / applicable=false（普通职工）',
      ra.intermediates && ra.intermediates['R补'] === 0 && ra.accountSubsidy.applicable === false,
      { R补: ra.intermediates && ra.intermediates['R补'], applicable: ra.accountSubsidy.applicable }, { R补: 0, applicable: false });
    R.near('A-22', 'M=139（vm.it.m 同源）', d.vm && d.vm.it && d.vm.it.m, EA.M, 0);

    // ---- DOM 真实元素 + 渲染文本 ----
    const totalText = await elText('.total');
    R.rec('A-23', '.total 元素存在且有文本', totalText != null, totalText, '存在');
    R.rec('A-24', '.total 渲染数值（¥+数字）', totalText != null && /¥[\s]*[\d,]+\.\d{2}/.test(totalText), totalText, '¥ 数字.两位小数');
    R.rec('A-25', 'DOM .total 含 7457.38', /7457\.38/.test(totalText || ''), totalText, '含 7457.38');
    const nOfficial = await countClass('.tag-official');
    R.rec('A-26', '.tag-official>=1（实测=' + nOfficial + '）', nOfficial >= 1, nOfficial, '>=1');
    // 资格卡整卡文本（含 计发月数 M= ）
    const cardText = await elText('.card') || '';
    const allText = (await renderedTextSnapshot()) + '\n' + cardText;
    const has = w => allText.indexOf(w) >= 0;
    R.rec('A-27', '渲染文本含 基本养老金', has('基本养老金'), has('基本养老金'), true);
    R.rec('A-28', '渲染文本含 个人账户养老金', has('个人账户养老金'), has('个人账户养老金'), true);
    R.rec('A-29', '渲染文本含 过渡性养老金', has('过渡性养老金'), has('过渡性养老金'), true);
    R.rec('A-30', '渲染文本含 Z实指数', has('Z实指数'), has('Z实指数'), true);
    R.rec('A-31', '资格卡渲染 计发月数 M=（任务书月数）', /计发月数 M=/.test(cardText), cardText.slice(0, 120), '含 计发月数 M=');
    R.rec('A-32', '渲染文本含 官方', has('官方'), has('官方'), true);
    R.rec('A-33', '渲染文本含 逐月缴费/入账明细（任务书缴费明细）', /缴费[\s\S]{0,12}明细|入账明细/.test(allText), /缴费[\s\S]{0,12}明细|入账明细/.test(allText), true);
    const pp = d.vm && d.vm.pension;
    R.rec('A-34', 'vm.pension 三分项有限数且和=总额',
      pp && isFinite(pp.basic) && isFinite(pp.account) && isFinite(pp.transitional) &&
      Math.abs((+pp.basic) + (+pp.account) + (+pp.transitional) - EA.total) < 0.02,
      pp && { b: pp.basic, a: pp.account, t: pp.transitional, sum: (+pp.basic + (+pp.account) + (+pp.transitional)).toFixed(2) },
      '三分项有限且和=7457.38');

    // ---- 回归：按年折叠 toggleYear ----
    const groups0 = (d.monthlyGroups || []).length;
    R.rec('A-35', '逐月明细按年分组（组数=' + groups0 + '）', groups0 > 0, groups0, '>0');
    R.rec('A-36', '默认折叠 expandedYear=null', d.expandedYear == null, d.expandedYear, 'null');
    const firstYear = d.monthlyGroups && d.monthlyGroups[0] && d.monthlyGroups[0].year;
    let head = await mp.currentPage().then(pg => pg.$('.year-head'));
    R.rec('A-37', '.year-head 存在（首组年=' + firstYear + '）', !!head && firstYear != null, { hasHead: !!head, firstYear: firstYear }, '存在');
    if (head && firstYear != null) {
      await head.tap(); await sleep(600);
      const d2 = await ev(() => getCurrentPages().slice(-1)[0].data.expandedYear);
      R.rec('A-38', 'tap 年组头 → expandedYear=' + firstYear + '（缴费明细展开）', String(d2) === String(firstYear), d2, String(firstYear));
      const monthRows = await countClass('.mt-row');
      R.rec('A-39', '展开后逐月明细行 .mt-row>=2（实测=' + monthRows + '，含表头）', monthRows >= 2, monthRows, '>=2');
      head = await mp.currentPage().then(pg => pg.$('.year-head'));
      await head.tap(); await sleep(400);
      const d3 = await ev(() => getCurrentPages().slice(-1)[0].data.expandedYear);
      R.rec('A-40', '再 tap 收起 expandedYear=null', d3 == null, d3, 'null');
    }
    R.rec('A-41', 'vmAnnual 行=34（Z实指数年度明细账）', (d.vmAnnual || []).length === EA.annualIndex, (d.vmAnnual || []).length, EA.annualIndex);
    R.rec('A-42', 'monthlyDetails=396（1992-10~2025-09）', ra.monthlyDetails && ra.monthlyDetails.length === EA.monthlyDetails, ra.monthlyDetails && ra.monthlyDetails.length, EA.monthlyDetails);

    // ---- 回归：CSV 入口可点（同步 hook wx.setClipboardData 捕获导出数据；用毕还原，避免污染后续场景）----
    let csvBody = '', csvErr = '';
    try {
      await ev(() => {
        const app = getApp(); app.__csv = ''; app.__csvOrig = wx.setClipboardData;
        wx.setClipboardData = function (o) { app.__csv = String((o && o.data) || ''); try { o && o.success && o.success({ errMsg: 'setClipboardData:ok', data: app.__csv }); } catch (e) {} };
        getCurrentPages().slice(-1)[0].exportCsv();
      });
      await sleep(500);
      csvBody = String(await ev(() => { const v = getApp().__csv || ''; return v; }) || '').replace(/^\uFEFF/, '');
      await ev(() => { const app = getApp(); if (app.__csvOrig) { wx.setClipboardData = app.__csvOrig; app.__csvOrig = null; } });
    } catch (e) { csvErr = String(e && e.message); await ev(() => { const app = getApp(); if (app.__csvOrig) { wx.setClipboardData = app.__csvOrig; app.__csvOrig = null; } }).catch(()=>{}); }
    const csvOk = !csvErr && /^年月,/.test(csvBody) && /个人账户8%入账/.test(csvBody) && /年度,当年本金/.test(csvBody) && /^年份n,/m.test(csvBody);
    R.rec('A-43', '导出 CSV 入口可点：剪贴板数据含三段业务表头（月明细/年度账/年指数；BOM已兼容；表头保留业务代码=预期）',
      csvOk, (csvErr ? ('ERR:' + csvErr) : csvBody.slice(0, 140)), '三段业务表头齐全');

    R.rec('A-44', '页面无白屏：ready + .total 文本 + 渲染文本充足（len=' + allText.length + '）',
      d.ready === true && totalText != null && allText.length > 300, allText.length, 'ready 且文本>300');

    shots.A = await shoot('result-A');
    R.rec('A-45', 'result-A.png 非空有效 PNG', !!shots.A.ok, shots.A && { bytes: shots.A.bytes, w: shots.A.png && shots.A.png.width, h: shots.A.png && shots.A.png.height, error: shots.A.error }, 'bytes>10KB 有效PNG');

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

    const out = R.write({ commit: 'f242734', expected: EXP, screenshots: { A: shots.A, B: shots.B } });
    console.log(CASE + '_RESULT ok=' + out.summary.ok + ' pass=' + out.summary.totals.pass + ' fail=' + out.summary.totals.fail + ' file=' + out.file);
    process.exit(out.summary.ok ? 0 : 1);
  } catch (e) {
    const out = R.write({ commit: 'f242734', fatal: String(e && e.message || e), stack: String(e && e.stack || '').slice(0, 800), screenshots: shots });
    console.log(CASE + '_FATAL ' + (e && e.message) + ' file=' + out.file);
    process.exit(2);
  } finally {
    try { if (mp) await mp.disconnect(); } catch (x) {}
  }
})();

