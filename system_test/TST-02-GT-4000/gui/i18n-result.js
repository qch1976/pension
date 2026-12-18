/* TST-02-GT-4000 task-119：pages/result UI 字符串归集试点(f242734) 真机 GUI 回归。
 * 在既有 GT-4000 cases.js/lib-gui.js 框架风格下编写（非 Manager 临时脚本）。
 * 场景A：男企业职工 baseInput 默认；场景B31：女工人1968-01 + doc31/2003 + seg2003(1)。
 * 单飞串行；只 connect/disconnect；40215 常驻口；正式产物落 TST-02-GT-4000/logs。
 * 独立取值：驱动真实 onCalculate，读真实 page.data 与渲染 DOM；期望值锚定引擎/框架基线。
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
      const ok = bytes > 10240 && png && !png.error;
      const info = { name, path: file, bytes, png, ok, attempts: a };
      if (ok) return info;
      lastErr = 'invalid png bytes=' + bytes + ' ' + JSON.stringify(png);
    } catch (e) { lastErr = e && e.message; }
    if (a < 3) await sleep(1200 * a);
  }
  return { name, path: file, bytes: fs.existsSync(file) ? fs.statSync(file).size : 0, ok: false, attempts: 3, error: lastErr };
}

// 小程序逻辑层无 DOM document；用 automator page.$(sel)+element.text() 取真实渲染文本。
async function countClass(pg, sel) {
  try { const els = await pg.$$(sel); return Array.isArray(els) ? els.length : 0; }
  catch (e) { return 0; }
}

(async () => {
  try {
    mp = await G.connect(25);
    await mp.checkVersion().catch(()=>{});

    // ===================== 场景 A：男企业职工默认基线 =====================
    let indexPage = await G.relaunchIndex(mp);
    await indexPage.setData(G.baseInput());
    await sleep(400);
    let resultPage = await G.openResult(mp, indexPage);
    R.rec('A-01', 'A 跳转 pages/result/result', resultPage.path === 'pages/result/result', resultPage.path, 'pages/result/result');
    let d = await resultPage.data();
    R.rec('A-02', 'A ready=true', d.ready === true, d.ready, true);

    // ---- data.t 注入 ----
    const t = d.t || {};
    const tKeys = Object.keys(t);
    R.rec('A-03', 'data.t 存在且键数>30（实测=' + tKeys.length + '）', tKeys.length > 30, tKeys.length, '>30');
    R.rec('A-04', 't.maskCalc=计算中…（f242734 实际值；任务书"养老金测算"与代码不符，以代码为准）',
      t.maskCalc === '计算中…', t.maskCalc, '计算中…');
    R.rec('A-05', 't.lblZReal=Z实指数', t.lblZReal === 'Z实指数', t.lblZReal, 'Z实指数');
    R.rec('A-06', 't.common.officialTag=官方', t.common && t.common.officialTag === '官方', t.common && t.common.officialTag, '官方');
    R.rec('A-07', 't.totalFirstMonth 含 基本养老金', /基本养老金/.test(t.totalFirstMonth||''), t.totalFirstMonth, '含 基本养老金');
    R.rec('A-08', 't.totalAccount 含 个人账户养老金', /个人账户养老金/.test(t.totalAccount||''), t.totalAccount, '含 个人账户养老金');
    R.rec('A-09', 't.monthCountM 含 月数', /月数/.test(t.monthCountM||''), t.monthCountM, '含 月数');
    R.rec('A-10', 't.csvBtn 为 CSV 导出文案（表头仍在业务代码，属预期）', /CSV/.test(t.csvBtn||''), t.csvBtn, '含 CSV');

    // ---- DOM 真实渲染 ----
    const totalEl = await resultPage.$('.total');
    const totalText = totalEl ? String(await totalEl.text()||'') : '';
    R.rec('A-11', '.total 元素存在', !!totalEl, !!totalEl, true);
    R.rec('A-12', '.total 渲染数值（¥ + 数字）', /¥s*[d,]+.d{2}/.test(totalText), totalText, '¥ 数字.两位小数');
    // 独立总额：锚定框架 C1 既有基线 7457.38（同 baseInput，男企业默认）
    const totalA = d.r && d.r.pension && d.r.pension.total;
    R.rec('A-13', '总额=既有基线 7457.38（独立驱动 onCalculate 实测）',
      typeof totalA === 'number' && Math.abs(totalA - 7457.38) < 0.01, totalA, 7457.38);
    R.rec('A-14', 'DOM .total 文本含 7457.38', /7457.38/.test(totalText), totalText, '含 7457.38');

    const nOfficial = await countClass(resultPage, '.tag-official');
    R.rec('A-15', '.tag-official 至少 1 个（实测=' + nOfficial + '）', nOfficial >= 1, nOfficial, '>=1');

    // 渲染含词（在真实渲染文本里查，页面用 data.t 渲染故应出现中文值）
    const labels = await G.textsOf(resultPage, '.label').catch(()=>[]);
    const muted = await G.textsOf(resultPage, '.muted').catch(()=>[]);
    const cardTitles = await G.textsOf(resultPage, '.card-title').catch(()=>[]);
    const allText = labels.concat(muted).concat(cardTitles).concat([totalText]).join('\n');
    const has = w => allText.indexOf(w) >= 0;
    R.rec('A-16', 'DOM 渲染 基本养老金', has('基本养老金'), has('基本养老金'), true);
    R.rec('A-17', 'DOM 渲染 个人账户养老金', has('个人账户养老金'), has('个人账户养老金'), true);
    R.rec('A-18', 'DOM 渲染 Z实指数', has('Z实指数'), has('Z实指数'), true);
    R.rec('A-19', 'DOM 渲染 官方（tag-official 文案）', has('官方'), has('官方'), true);
    R.rec('A-20', 'DOM 渲染 月数（计发月数 M=）', has('月数'), has('月数'), true);
    // 任务书"缴费明细"：f242734 实际归集键为 monthlyTitle「逐月缴费/指数/入账明细…」
    R.rec('A-21', 'DOM 渲染 逐月缴费/指数/入账明细（任务书"缴费明细"对应键）', /缴费.*明细|入账明细/.test(allText), /缴费.*明细|入账明细/.test(allText), true);

    // 三分项 vm 注入正常
    const pp = d.vm && d.vm.pension;
    R.rec('A-22', 'vm.pension 三分项均为数值',
      pp && isFinite(pp.basic) && isFinite(pp.account) && isFinite(pp.transitional),
      pp && JSON.stringify({b:pp.basic,a:pp.account,t:pp.transitional}), '三分项数值');
    R.rec('A-23', '三分项和≈总额（J基础+J账户+J过渡）',
      pp && Math.abs((+pp.basic)+(+pp.account)+(+pp.transitional) - totalA) < 0.02,
      pp && ((+pp.basic)+(+pp.account)+(+pp.transitional)).toFixed(2), String(totalA));

    // ---- 回归3：月↔年（按年折叠展开 toggleYear）+ 明细 + CSV 可点 ----
    const groups0 = (d.monthlyGroups||[]).length;
    R.rec('A-24', '逐月明细按年分组存在（组数=' + groups0 + '）', groups0 > 0, groups0, '>0');
    const firstYear = d.monthlyGroups && d.monthlyGroups[0] && d.monthlyGroups[0].year;
    R.rec('A-25', '默认折叠 expandedYear=null', d.expandedYear === null || d.expandedYear === undefined, d.expandedYear, 'null/undefined');
    if (firstYear != null) {
      const head = await resultPage.$('.year-head');
      R.rec('A-26', '.year-head 可点元素存在', !!head, !!head, true);
      if (head) {
        await head.tap(); await sleep(600);
        const d2 = await resultPage.data();
        R.rec('A-27', 'tap 年组头 → expandedYear 展开为 ' + firstYear, String(d2.expandedYear) === String(firstYear), d2.expandedYear, String(firstYear));
        const monthRows = await countClass(resultPage, '.mt-row');
        R.rec('A-28', '展开后逐月明细行渲染（.mt-row 实测=' + monthRows + '，含表头）', monthRows >= 2, monthRows, '>=2');
        await head.tap(); await sleep(400); // 收起
      }
    } else {
      R.rec('A-26', '.year-head（无分组，跳过）', false, 'no groups', '存在');
    }
    // 年度明细账 vmAnnual（年视图）回归
    R.rec('A-29', 'Z实指数年度明细账 vmAnnual 有行（年视图数据，实测=' + ((d.vmAnnual||[]).length) + '）', (d.vmAnnual||[]).length > 0, (d.vmAnnual||[]).length, '>0');

    // CSV 入口可点：直接调真实 exportCsv，校验不抛错且剪贴板被写入（setClipboardData）
    let csvOk = false, csvSample = '';
    try {
      await resultPage.callMethod('exportCsv');
      await sleep(600);
      const clip = await mp.callWxMethod('getClipboardData', {}).catch(()=>null);
      csvSample = clip && (clip.data || (clip.result && clip.result.data)) || '';
      csvOk = /年月/.test(csvSample) && /个人账户8%入账|8%入账/.test(csvSample);
    } catch (e) { csvSample = 'EX:' + (e && e.message); }
    R.rec('A-30', '导出 CSV 入口可点且剪贴板写入业务表头（表头来自业务代码=预期）',
      csvOk, String(csvSample).slice(0, 120), '含 年月/8%入账 表头');

    // 无渲染报错/白屏：ready 且 .total 在且 body 有足够文本
    R.rec('A-31', '页面无白屏（ready + .total + DOM 文本充分）',
      d.ready === true && !!totalEl && allText.length > 200, 'len=' + allText.length, 'ready 且文本>200');

    shots.A = await shoot('result-A');
    R.rec('A-32', 'result-A.png 非空有效 PNG', !!shots.A.ok, shots.A && {bytes:shots.A.bytes,png:shots.A.png,error:shots.A.error}, 'bytes>10KB 有效PNG');

    // ===================== 场景 B31：女工人 doc31 =====================
    let idxB = await G.relaunchIndex(mp);
    await idxB.setData(G.baseInput({
      gender: 'female', femaleType: 'worker',
      birthYM: '1968-01', workStartYM: '1985-07', retireYM: '2023-01',
      hasDeemed: true, deemedStartYM: '1985-07', deemedEndYM: '1992-09',
      doc31Eligible: true, doc31TransferYM: '2003-01', enterpriseInsuredYM: '2003-01',
      segments: G.segmentsFrom2003(1)
    }));
    await sleep(400);
    let rb = await G.openResult(mp, idxB);
    R.rec('B-01', 'B31 跳转结果页', rb.path === 'pages/result/result', rb.path, 'pages/result/result');
    const db = await rb.data();
    R.rec('B-02', 'B31 ready=true', db.ready === true, db.ready, true);
    const sub = db.r && db.r.accountSubsidy;
    R.rec('B-03', 'B31 31号文补贴 applicable=true', !!(sub && sub.applicable === true), sub && sub.applicable, true);
    R.rec('B-04', 'B31 data.t 同样注入（键数=' + Object.keys(db.t||{}).length + '）', db.t && Object.keys(db.t).length > 30, db.t && Object.keys(db.t).length, '>30');
    R.rec('B-05', 'B31 t.lblZReal=Z实指数', db.t && db.t.lblZReal === 'Z实指数', db.t && db.t.lblZReal, 'Z实指数');
    const rbu = db.r && db.r.intermediates && db.r.intermediates['R补'];
    R.rec('B-06', 'B31 R补=8990.16（引擎独立复算一致：3档 82.425/1714.775/7192.955）',
      typeof rbu === 'number' && Math.abs(rbu - 8990.16) < 0.01, rbu, 8990.16);
    // DOM：Z补贴 标签 与 R补 金额行
    const labelsB = await G.textsOf(rb, '.label').catch(()=>[]);
    const valsB = await G.textsOf(rb, '.value').catch(()=>[]);
    const allB = labelsB.concat(valsB).join('\n');
    R.rec('B-07', 'DOM 渲染 R补（Z补贴）标签', /R补|Z补贴/.test(allB), labelsB.filter(x=>/R补|Z补贴/.test(x)).join('|') || '(none)', '含 R补/Z补贴');
    R.rec('B-08', 'DOM 渲染 R补 金额 8990.16', valsB.some(x=>/8990.16/.test(x)), valsB.filter(x=>/8990/.test(x)).join('|') || '(none)', '含 8990.16');
    const nOffB = await countClass(rb, '.tag-official');
    R.rec('B-09', 'B31 .tag-official>=1（含 P13 官方标签，实测=' + nOffB + '）', nOffB >= 1, nOffB, '>=1');
    // 女性/工人退休月数与总额取自真实引擎（独立取值，不强加男性基线）
    const totalB = db.r && db.r.pension && db.r.pension.total;
    R.rec('B-10', 'B31 总额为有限正数（真实引擎值，记录不复用男性基线）',
      typeof totalB === 'number' && isFinite(totalB) && totalB > 0, totalB, '有限正数');
    R.rec('B-11', 'B31 无白屏 ready 且 total 渲染', db.ready === true && !!(await rb.$('.total')), 'ready+total', true);

    shots.B = await shoot('result-B31');
    R.rec('B-12', 'result-B31.png 非空有效 PNG', !!shots.B.ok, shots.B && {bytes:shots.B.bytes,error:shots.B.error}, '有效PNG');

    const out = R.write({ screenshots: { A: shots.A, B: shots.B } });
    console.log(CASE + '_RESULT ok=' + out.summary.ok + ' pass=' + out.summary.totals.pass + ' fail=' + out.summary.totals.fail + ' file=' + out.file);
    process.exit(out.summary.ok ? 0 : 1);
  } catch (e) {
    const out = R.write({ fatal: String(e && e.message || e), stack: String(e && e.stack || '').slice(0, 800), screenshots: shots });
    console.log(CASE + '_FATAL ' + (e && e.message) + ' file=' + out.file);
    process.exit(2);
  } finally {
    try { if (mp) await mp.disconnect(); } catch (x) {}
  }
})();
