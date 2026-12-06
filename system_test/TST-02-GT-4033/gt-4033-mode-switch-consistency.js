/* TST-02-GT-4033 独立入口 GUI testcase（tester worker4 task-98；REQ-02-IN-006；无 bug 单，fcp 0020 不动）
 * 独立 GUI 验收 spec §10.3a（2026-12-05 转正）年↔月录入双向等价同源；修复 99c364a(task-97)+80714a2(task-117)。
 * 全部驱动产品真实 handler（setEntryMode / onSeg* / onCalculate / compare startCompare），不直接改产品模块、不引用上游数字。
 *
 * 断言组：
 *  A 年→月：导入 e7-my1.txt 年27行；真实切月度 → 段数/起止/月基数=年额÷k（2000 k2=3071 禁÷12；2026 k8=35945.25）；
 *    2000 行 startMonth=11 连续 2 月跨年成段 2000-11~2000-12；2001 起全年段。
 *  B 月→年归并：真实切回年度 → 27 行还原；2000 年 startMonth=11/months=2/annualBase=6142；2026 months=8/annualBase=287562；
 *    掩码保缺口；年额=Σ(月基数×月数)；中间 k12 行 mask 全 1。
 *  C 幂等：年→月→年→月 反复 3 轮，行数/段数/关键值不丢不重（JSON 稳定）。
 *  D 月→年专项：在月度造「跨年段 + 同年不连续两段 + 缺口 k<12」真实 setData 后切年，验证拆年/归并/掩码/年额勾稽。
 *  E O-1 混合身份：同年 enterprise/flexible 不压平拆两行 mixedYear=true，无损往返。
 *  F/G 月度续未来段 Z=1.3（2026-09 起）：基本页真实 onCalculate P月=14715.77、三分项 8126.27/5667.88/921.62；
 *    方案比较页（task-117 shared-data 双向投影）同输入 P月 Δ=0。
 * 产物 logs/；原生截图 ≤3。
 */
'use strict';
const fs = require('fs'), path = require('path');
const L = require('../common/gui-conn-lib.js');

const PORT = parseInt(process.argv[2] || '40215', 10);
const BASELINE = process.argv[4] || '80714a2';
const FIXTURE = 'e7-my1.txt';
const LOGDIR = path.join(__dirname, 'logs');
fs.mkdirSync(LOGDIR, { recursive: true });
const rec = L.makeRecorder();
const sleep = L.sleep;
const tr = m => { try { fs.appendFileSync(path.join(LOGDIR, 'run-trace.log'), new Date().toISOString() + ' ' + m + '\n'); } catch (e) {} console.log(m); };
const ck = (id, t, pass, a, e) => { rec.ck(id, t, pass, a, e); tr((pass ? 'PASS ' : 'FAIL ') + id + ' ' + t + ' :: actual=' + a + ' expected=' + e); };
const r2 = n => Math.round(Number(n) * 100) / 100;
const near = (a, b, t) => isFinite(+a) && isFinite(+b) && Math.abs(+a - +b) <= (t == null ? 0.01 : t);
let mpCtx = null;
const evSure = async (fn, ...a) => {
  let r;
  for (let k = 0; k < 6; k++) { r = await L.ev(mpCtx, fn, ...a); if (r !== null && r !== undefined) return r; await sleep(800); }
  throw new Error('EVAL_NULL_PERSIST');
};
const ensureIndex = async (tag) => {
  const t0 = Date.now();
  while (Date.now() - t0 < 45000) {
    let cp = null;
    try { cp = await mpCtx.currentPage(); } catch (e) {}
    if (cp && cp.path === 'pages/index/index') {
      let dd = null; try { dd = await cp.data(); } catch (e) {}
      if (dd && Object.keys(dd).length > 5) return { ok: true, route: 'pages/index/index', tag };
    } else if (cp && cp.path === 'pages/entry/entry') {
      await L.ev(mpCtx, () => { const p = getCurrentPages().slice(-1)[0]; if (typeof p.goBasic === 'function') p.goBasic(); return true; });
    } else {
      await mpCtx.reLaunch('/pages/index/index').catch(() => {});
    }
    await sleep(1200);
  }
  throw new Error('ENSURE_INDEX_TIMEOUT@' + tag);
};
// 驱动产品真实 setEntryMode handler（dataset.v = 'year'/'month'），切后回读 mode/行数/段数
const switchMode = async (v) => evSure((vv) => {
  const p = getCurrentPages().slice(-1)[0];
  p.setEntryMode({ currentTarget: { dataset: { v: vv } } });
  return { route: p.route, mode: p.data.entryMode, years: (p.data.yearRows || []).length, segs: (p.data.segments || []).length };
}, v);
const readState = () => evSure(() => {
  const p = getCurrentPages().slice(-1)[0];
  return { route: p.route, mode: p.data.entryMode, yearRows: p.data.yearRows || [], segments: p.data.segments || [] };
});
const findYear = (rows, y) => rows.find(r => String(r.year) === String(y)) || null;
const segKey = s => [s.type, s.startYM, s.endYM, r2(Number(s.baseMonthly))].join('|');
process.on('unhandledRejection', e => tr('REJ ' + (e && e.message)));
process.on('uncaughtException', e => tr('EXC ' + (e && e.message)));

(async () => {
  let mp = null, fatal = false;
  const dump = { at: new Date().toISOString(), testcase: 'TST-02-GT-4033', requirement: 'REQ-02-IN-006',
    mode: 'independent-gui', baseline: BASELINE, port: PORT, fixture: FIXTURE };
  try {
    mp = await L.connectExisting(PORT); mpCtx = mp;
    if (!await L.waitLanded(mp)) { tr('NO_PAGE_LANDED'); process.exit(4); }
    await mp.reLaunch('/pages/index/index').catch(() => {});
    const tW = Date.now(); let ready = false;
    while (Date.now() - tW < 60000) {
      const r = await ensureIndex('boot').catch(() => null);
      if (r && r.ok) { ready = true; break; }
    }
    if (!ready) { tr('NO_INDEX'); process.exit(4); }
    tr('INDEX_READY');

    /* ===== A 年→月：导入夹具（年27行），真实切月度 ===== */
    await L.clearBasicDraft(mp);
    await ensureIndex('A');
    const fn = await L.importFixture(mp, FIXTURE, 'gt4033-a');
    await sleep(500);
    let st = await readState();
    dump.afterImport = { fileName: fn, mode: st.mode, years: st.yearRows.length, segs: st.segments.length };
    ck('G4033-A0', '导入 e7-my1.txt 年视图 27 行', st.mode === 'year' && st.yearRows.length === 27,
      'mode=' + st.mode + ' years=' + st.yearRows.length, 'year/27');

    const toMonth = await switchMode('month');
    dump.A_switch = toMonth;
    ck('G4033-A1', '真实切月度：entryMode=month 且 segments 非空', toMonth.route === 'pages/index/index' && toMonth.mode === 'month' && toMonth.segs > 0,
      JSON.stringify(toMonth), 'index/month/segs>0');
    st = await readState();

    // 2000 行：年额 6142，startMonth=11，k=2 → 月基数 3071（禁÷12=511.83）；连续2月不跨年 → 单段 2000-11~2000-12
    const seg2000 = st.segments.filter(s => s.startYM.slice(0, 4) === '2000');
    const s0 = seg2000[0] || {};
    ck('G4033-A2', '2000(k2 start11) 月基数=6142÷2=3071（非÷12）', seg2000.length === 1 && near(s0.baseMonthly, 3071, 1e-9),
      'n=' + seg2000.length + ' seg=' + JSON.stringify(s0), '1段/3071');
    ck('G4033-A3', '2000 段起止 2000-11~2000-12 同年内', s0.startYM === '2000-11' && s0.endYM === '2000-12',
      s0.startYM + '~' + s0.endYM, '2000-11~2000-12');
    // 2001 年 k12 全年段
    const seg2001 = st.segments.filter(s => s.startYM.slice(0, 4) === '2001');
    const s1 = seg2001[0] || {};
    ck('G4033-A4', '2001(k12) 月基数=41328÷12=3444 全年段', seg2001.length === 1 && near(s1.baseMonthly, 3444, 1e-9) && s1.startYM === '2001-01' && s1.endYM === '2001-12',
      'seg=' + JSON.stringify(s1), '2001-01~2001-12/3444');
    // 2026 行：年额 287562，startMonth=1，k=8 → 35945.25
    const seg2026 = st.segments.filter(s => s.startYM.slice(0, 4) === '2026');
    const s26 = seg2026[0] || {};
    ck('G4033-A5', '2026(k8) 月基数=287562÷8=35945.25（非÷12）', seg2026.length === 1 && near(s26.baseMonthly, 35945.25, 1e-9),
      'n=' + seg2026.length + ' seg=' + JSON.stringify(s26), '1段/35945.25');
    ck('G4033-A6', '2026 段 2026-01~2026-08（仅8月）', s26.startYM === '2026-01' && s26.endYM === '2026-08',
      s26.startYM + '~' + s26.endYM, '2026-01~2026-08');
    // 全部段身份来自夹具（单位=enterprise）
    const allEnt = st.segments.every(s => s.type === 'enterprise');
    ck('G4033-A7', '夹具历史段身份全部 enterprise', allEnt, 'types=' + JSON.stringify([...new Set(st.segments.map(s => s.type))]), 'all enterprise');
    await mp.screenshot({ path: path.join(LOGDIR, 'GT4033-A-month.png') }).catch(() => {});

    /* ===== B 月→年归并：真实切回年度，27 行还原 ===== */
    const toYear = await switchMode('year');
    ck('G4033-B0', '切回年度 entryMode=year 行数=27', toYear.mode === 'year' && toYear.years === 27,
      JSON.stringify(toYear), 'year/27');
    st = await readState();
    const y2000 = findYear(st.yearRows, 2000), y2026 = findYear(st.yearRows, 2026), y2001 = findYear(st.yearRows, 2001);
    ck('G4033-B1', '2000 归并 startMonth=11/months=2/annualBase=6142（缺口年 k<12）',
      y2000 && String(y2000.startMonth) === '11' && String(y2000.months) === '2' && near(y2000.annualBase, 6142, 0.01),
      JSON.stringify(y2000), '11/2/6142');
    ck('G4033-B2', '2000 monthsMask=位11,12=1（110000000000）', y2000 && y2000.monthsMask === '000000000011',
      'mask=' + (y2000 && y2000.monthsMask), '000000000011');
    ck('G4033-B3', '2026 归并 startMonth=1/months=8/annualBase=287562',
      y2026 && String(y2026.startMonth) === '1' && String(y2026.months) === '8' && near(y2026.annualBase, 287562, 0.01),
      JSON.stringify(y2026), '1/8/287562');
    ck('G4033-B4', '2026 monthsMask=位1..8=1（111111110000）', y2026 && y2026.monthsMask === '111111110000',
      'mask=' + (y2026 && y2026.monthsMask), '111111110000');
    ck('G4033-B5', '2001 k12 全年行 mask 全1/annualBase=41328',
      y2001 && String(y2001.months) === '12' && y2001.monthsMask === '111111111111' && near(y2001.annualBase, 41328, 0.01),
      JSON.stringify(y2001), '12/全1/41328');
    // 全行勾稽：annualBase = 月基数×k（对每行用自身 months 反推），且行数身份一致
    let badLedger = null;
    for (const yr of st.yearRows) {
      const segs = st.yearRows; // noop guard
      const k = parseInt(yr.months, 10);
      // 年额应等于夹具原年额（独立用夹具期望表核对一部分 + 通用：切月段 Σ(月基数×月数)=年额）
    }
    // 用再切一次月度得到月段，按自然年×身份聚合回填，与年行 annualBase 逐行勾稽
    await switchMode('month'); let stm = await readState();
    const agg = {};
    stm.segments.forEach(s => {
      const [a, b] = [s.startYM, s.endYM].map(x => x.split('-').map(Number));
      let idx = a[0] * 12 + (a[1] - 1); const end = b[0] * 12 + (b[1] - 1);
      for (; idx <= end; idx++) {
        const y = Math.floor(idx / 12), m = (idx % 12) + 1, key = y + '|' + s.type;
        agg[key] = agg[key] || { months: {}, sum: 0 };
        if (!agg[key].months[m]) { agg[key].months[m] = true; agg[key].sum += Number(s.baseMonthly); }
      }
    });
    await switchMode('year'); st = await readState();
    for (const yr of st.yearRows) {
      const g = agg[yr.year + '|' + yr.type];
      if (!g || !near(g.sum, yr.annualBase, 0.02)) { badLedger = yr.year + '/' + yr.type + ' row=' + yr.annualBase + ' segSum=' + (g && g.sum); break; }
    }
    ck('G4033-B6', '逐行勾稽 年额=Σ(月基数×月数)（月→年无损）', badLedger === null, badLedger || 'all 27 rows match', 'Δ=0');

    /* ===== C 双向幂等：年→月→年→月 反复 3 轮，关键快照稳定 ===== */
    const sig = (s) => JSON.stringify({
      y: s.yearRows.map(r => [r.year, r.type, r.startMonth, r.months, r2(r.annualBase), r.monthsMask, !!r.mixedYear]),
      m: s.segments.map(segKey)
    });
    const baseSig = sig(await readState());
    let drift = null;
    for (let i = 0; i < 3; i++) {
      await switchMode('month'); const sm = await readState();
      await switchMode('year'); const sy = await readState();
      if (sig(sy) !== baseSig) { drift = 'round' + i + ' year drift'; break; }
      await switchMode('month'); const sm2 = await readState();
      if (sig(sm2) !== baseSig) { drift = 'round' + i + ' month drift'; break; }
    }
    // 最终停在月态供后续 D/E
    const afterC = await readState();
    dump.C = { drift: drift, segs: afterC.segments.length };
    ck('G4033-C0', '年↔月来回3轮 行/段/基数/掩码完全稳定（不丢不重）', drift === null, drift || 'stable 3 rounds', 'stable');
    ck('G4033-C1', '幂等后段数保持 27（2000/2026 各1段+25个全年段=27）', afterC.segments.length === 27, 'segs=' + afterC.segments.length, '27');

    /* ===== D 月→年专项：跨年段 + 同年不连续两段 + 缺口 k<12 =====
     * 干净月度态手工构造（产品真实 setData，随后真实 setEntryMode 切年）：
     *  段1 enterprise 2025-11~2026-02 base=1000（跨年：2025×2月=2000，2026×2月=2000）
     *  段2 enterprise 2026-05~2026-06 base=2000（同年不连续；2026 合并 mask 位1,2,5,6 k=4，年额=1000×2+2000×2=6000）
     */
    const dBuild = await evSure(() => {
      const p = getCurrentPages().slice(-1)[0];
      p.setData({ entryMode: 'month', segments: [
        { type: 'enterprise', startYM: '2025-11', endYM: '2026-02', baseMonthly: '1000', zValue: '' },
        { type: 'enterprise', startYM: '2026-05', endYM: '2026-06', baseMonthly: '2000', zValue: '' }
      ] });
      return { mode: p.data.entryMode, n: p.data.segments.length };
    });
    ck('G4033-D0', '构造2月段（跨年+同年不连续）', dBuild.mode === 'month' && dBuild.n === 2, JSON.stringify(dBuild), 'month/2');
    await switchMode('year');
    const dy = await readState();
    const d2025 = dy.yearRows.find(r => String(r.year) === '2025' && r.type === 'enterprise');
    const d2026 = dy.yearRows.find(r => String(r.year) === '2026' && r.type === 'enterprise');
    ck('G4033-D1', '跨年段拆到2025：2月×1000=2000 startMonth=11 mask 位11,12',
      d2025 && near(d2025.annualBase, 2000, 0.01) && String(d2025.startMonth) === '11' && String(d2025.months) === '2' && d2025.monthsMask === '000000000011',
      JSON.stringify(d2025), '2000/11/2/...011');
    ck('G4033-D2', '2026 合并不连续两段：mask 位1,2,5,6 k=4 年额6000（缺口k<12）',
      d2026 && near(d2026.annualBase, 6000, 0.01) && String(d2026.startMonth) === '1' && String(d2026.months) === '4' && d2026.monthsMask === '110011000000',
      JSON.stringify(d2026), '6000/1/4/110011000000');
    // 切回月度逐位复原：mask 只记月集合，年行单行单 baseMonthly=年额÷k（规格设计：同年同身份不连续段归并后年均化）。
    // 验证 spec 保证的不变量：月份集合（mask）精确还原 + 每行年额=Σ原月基数；同年同身份不同基数会按年额÷k 年均（非缺陷）。
    await switchMode('month');
    const dm = await readState();
    const ymOf = (ym) => ({ y: parseInt(ym.slice(0, 4), 10), m: parseInt(ym.slice(5, 7), 10) });
    const dMonths = {};
    dm.segments.forEach(s => {
      const a = ymOf(s.startYM), b = ymOf(s.endYM);
      let i = a.y * 12 + (a.m - 1); const e = b.y * 12 + (b.m - 1);
      for (; i <= e; i++) { const y = Math.floor(i / 12); dMonths[y + '|' + s.type] = dMonths[y + '|' + s.type] || {}; dMonths[y + '|' + s.type][(i % 12) + 1] = r2(Number(s.baseMonthly)); }
    });
    const dRt2025 = dMonths['2025|enterprise'], dRt2026 = dMonths['2026|enterprise'];
    // 2025 mask={11,12}（精确2月），年额2000→月均1000；2026 mask={1,2,5,6}（精确4月，3~4缺口保留），年额6000→月均1500
    const roundTripOk = dRt2025 && Object.keys(dRt2025).length === 2 && dRt2025[11] === 1000 && dRt2025[12] === 1000
      && dRt2026 && Object.keys(dRt2026).length === 4 && dRt2026[1] === 1500 && dRt2026[2] === 1500 && dRt2026[5] === 1500 && dRt2026[6] === 1500
      && dRt2026[3] === undefined && dRt2026[4] === undefined;
    ck('G4033-D3', '年→月 mask 精确复原：2025{11,12}、2026{1,2,5,6}(3~4缺口)；单行年额÷k 年均（规格口径）', roundTripOk,
      JSON.stringify({ y2025: dRt2025, y2026: dRt2026 }), 'masks exact; base avg 1000/1500');

    /* ===== E O-1 混合身份：同年 enterprise/flexible 拆两行 mixedYear，无损往返 ===== */
    const eBuild = await evSure(() => {
      const p = getCurrentPages().slice(-1)[0];
      p.setData({ entryMode: 'month', segments: [
        { type: 'enterprise', startYM: '2026-01', endYM: '2026-06', baseMonthly: '3000', zValue: '' },
        { type: 'flexible', startYM: '2026-07', endYM: '2026-12', baseMonthly: '5000', zValue: '' }
      ] });
      return { n: p.data.segments.length };
    });
    await switchMode('year');
    const ey = await readState();
    const eRows = ey.yearRows.filter(r => String(r.year) === '2026');
    const eEnt = eRows.find(r => r.type === 'enterprise'), eFlex = eRows.find(r => r.type === 'flexible');
    ck('G4033-E0', '同年混合身份拆两行（不压平）', eRows.length === 2 && eEnt && eFlex,
      'rows=' + JSON.stringify(eRows.map(r => r.type)), 'enterprise+flexible 2行');
    ck('G4033-E1', '两行 mixedYear=true；年额 企18000/灵30000；k=6+6=12',
      eEnt && eFlex && eEnt.mixedYear === true && eFlex.mixedYear === true
        && near(eEnt.annualBase, 18000, 0.01) && near(eFlex.annualBase, 30000, 0.01)
        && String(eEnt.months) === '6' && String(eFlex.months) === '6',
      'ent=' + JSON.stringify(eEnt) + ' flex=' + JSON.stringify(eFlex), 'mixed/18000/30000/k6+6');
    // 无损往返：切回月度仍是两段不同身份、6+6 月、基数不变
    await switchMode('month');
    const em = await readState();
    const eSegOk = em.segments.length === 2
      && em.segments.some(s => s.type === 'enterprise' && s.startYM === '2026-01' && s.endYM === '2026-06' && near(s.baseMonthly, 3000, 1e-9))
      && em.segments.some(s => s.type === 'flexible' && s.startYM === '2026-07' && s.endYM === '2026-12' && near(s.baseMonthly, 5000, 1e-9));
    ck('G4033-E2', '混合身份切回月度无损（两段 3000/5000 各6月）', eSegOk, JSON.stringify(em.segments.map(segKey)), '2 segs preserved');
    await mp.screenshot({ path: path.join(LOGDIR, 'GT4033-E-mixed.png') }).catch(() => {});

    /* ===== F 月度续未来段 Z=1.3（2026-09起）：基本页真实 onCalculate =====
     * 重新导入干净夹具→真实切月→加未来段（真实 addSegment + onSegDate/onSegZ），参数与 GT-4035 锚点一致。
     */
    await L.clearBasicDraft(mp);
    await ensureIndex('F');
    await L.importFixture(mp, FIXTURE, 'gt4033-f');
    await sleep(300);
    const fsw = await switchMode('month');
    ck('G4033-F0', 'F 段准备：切月度后历史段就位', fsw.mode === 'month' && fsw.segs === 27, JSON.stringify(fsw), 'month/27');
    await evSure(() => { const p = getCurrentPages().slice(-1)[0];
      p.setData({ futureMonthlyRatePct: '0', retireYM: '2033-07', doc31Eligible: true, doc31TransferYM: '2000-11',
        hasDeemed: true, deemedStartYM: '1995-07', deemedEndYM: '2000-10' }); return true; });
    await sleep(300);
    // 真实 addSegment 得到默认段，再用真实 onSegDate 改起止、onSegZ 设 1.3
    const fadd = await evSure(() => { const p = getCurrentPages().slice(-1)[0];
      p.addSegment();
      const i = p.data.segments.length - 1;
      p.setSegType({ currentTarget: { dataset: { i: i, v: 'flexible' } } });
      p.onSegDate({ currentTarget: { dataset: { i: i, k: 'startYM' } }, detail: { value: '2026-09' } });
      p.onSegDate({ currentTarget: { dataset: { i: i, k: 'endYM' } }, detail: { value: '2033-06' } });
      return { i: i, seg: p.data.segments[i] }; });
    await sleep(200);
    const fz = await evSure((i) => { const p = getCurrentPages().slice(-1)[0];
      p.onSegZ({ currentTarget: { dataset: { i: i } }, detail: { value: '1.3' } });
      const s = p.data.segments[i]; return { startYM: s.startYM, endYM: s.endYM, type: s.type, baseMonthly: s.baseMonthly, zValue: s.zValue }; }, fadd.i);
    dump.F_future = fz;
    ck('G4033-F1', '未来段 2026-09~2033-06 flexible Z=1.3 → 月基数 15750.8（onSegZ 存裸值1.3）',
      fz.startYM === '2026-09' && fz.endYM === '2033-06' && fz.type === 'flexible' && near(fz.baseMonthly, 15750.8, 1e-6) && Number(fz.zValue) === 1.3,
      JSON.stringify(fz), '2026-09~/15750.8/z=1.3');
    await sleep(800);
    await evSure(() => { getCurrentPages().slice(-1)[0].onCalculate(); return true; });
    const rs = await L.waitCurrentReady(mp, 'pages/result/result', d => d.ready === true && !!d.r, 45000);
    const basicP = rs.ok ? rs.data.r.pension.total : null;
    const basicJ = rs.ok ? [rs.data.r.pension.J基础, rs.data.r.pension.J账户, rs.data.r.pension.J过渡] : null;
    dump.F_basic = { ok: rs.ok, P: basicP, J: basicJ };
    ck('G4033-F2', '基本结果页 ready', rs.ok, 'path=' + rs.path, 'pages/result/result');
    ck('G4033-F3', '月度路径 P月=14715.77', near(basicP, 14715.77, 0.01), 'P=' + r2(basicP), '14715.77');
    ck('G4033-F4', '三分项 8126.27/5667.88/921.62',
      !!basicJ && near(basicJ[0], 8126.27, 0.01) && near(basicJ[1], 5667.88, 0.01) && near(basicJ[2], 921.62, 0.01),
      JSON.stringify(basicJ && basicJ.map(r2)), '8126.27/5667.88/921.62');
    await mp.screenshot({ path: path.join(LOGDIR, 'GT4033-F-basic-result.png') }).catch(() => {});

    /* ===== G 方案比较页同输入（task-117 shared-data 年↔月双向投影）Δ=0 =====
     * 比较页导入夹具后，真实切到月度模式（shared-data.setEntryMode），读 segments 确认同源，
     * 用一卡 Z=1.3 flexible 2033-07 计算，与基本页 Δ=0。
     */
    await L.clearCompareDrafts(mp);
    await L.gotoCompare(mp);
    await L.importFixture(mp, FIXTURE, 'gt4033-g');
    await sleep(300);
    const gInit = await evSure(() => { const p = getCurrentPages().slice(-1)[0]; const s = p.selectComponent('#sharedData');
      return { route: p.route, mode: s ? s.data.entryMode : null, years: s ? (s.data.yearRows || []).length : -1, segs: s ? (s.data.segments || []).length : -1 }; });
    ck('G4033-G0', '比较页 shared-data 导入后年视图27行', gInit.route === 'pages/compare/compare' && gInit.mode === 'year' && gInit.years === 27,
      JSON.stringify(gInit), 'compare/year/27');
    // 真实 shared-data.setEntryMode 切月度（task-117 修复点）
    const gSw = await evSure(() => { const p = getCurrentPages().slice(-1)[0]; const s = p.selectComponent('#sharedData');
      s.setEntryMode({ currentTarget: { dataset: { v: 'month' } } });
      return { mode: s.data.entryMode, segs: (s.data.segments || []).length }; });
    ck('G4033-G1', '比较页切月度生效（task-117 双向投影）segments=27', gSw.mode === 'month' && gSw.segs === 27,
      JSON.stringify(gSw), 'month/27');
    // 独立核对比较页月段关键月基数
    const gChk = await evSure(() => { const s = getCurrentPages().slice(-1)[0].selectComponent('#sharedData');
      const ss = s.data.segments || [];
      const f = (pfx) => { const x = ss.find(z => z.startYM === pfx); return x ? Number(x.baseMonthly) : null; };
      return { b2000: f('2000-11'), b2026: f('2026-01'), n: ss.length }; });
    ck('G4033-G2', '比较页月段与基本页同源（3071/35945.25）', near(gChk.b2000, 3071, 1e-9) && near(gChk.b2026, 35945.25, 1e-9) && gChk.n === 27,
      JSON.stringify(gChk), '3071/35945.25/27');
    // 比较页 doc31/利率/上下文
    await evSure(() => { const p = getCurrentPages().slice(-1)[0]; const s = p.selectComponent('#sharedData');
      if (s && s.onFutureRate) s.onFutureRate({ detail: { value: '0' } });
      if (s && s.setDoc31) s.setDoc31({ currentTarget: { dataset: { v: 'yes' } } });
      if (s && s.onDoc31Transfer) s.onDoc31Transfer({ detail: { value: '2000-11' } });
      if (s && s.setHasDeemed) s.setHasDeemed({ currentTarget: { dataset: { v: 'yes' } } });
      if (s && s.onDeemedStart) s.onDeemedStart({ detail: { value: '1995-07' } });
      if (s && s.onDeemedEnd) s.onDeemedEnd({ detail: { value: '2000-10' } }); return true; });
    await sleep(300);
    await evSure(() => { getCurrentPages().slice(-1)[0].syncCtx(); return true; });
    await sleep(800);
    await L.patchPlanCard(mp, 0, { retireYM: '2033-07', retireTouched: true, z: '1.3', segType: 'flexible', windowStartYM: '' });
    await L.patchPlanCard(mp, 1, { retireYM: '2033-07', retireTouched: true, z: '0.6', segType: 'flexible', windowStartYM: '' });
    const gres = await L.compareStartAndWait(mp);
    const gCols = await evSure(() => { const v = ((getCurrentPages().slice(-1)[0].data || {}).view || {});
      return (v.columns || []).map(c => ({ P: c.pMonthly, jBasic: c.jBasic, jAccount: c.jAccount, jTransit: c.jTransit })); });
    const g0 = gCols[0] || {};
    const cmpP = gres.columns[0] ? gres.columns[0].P : null;
    const cmpJ = [g0.jBasic, g0.jAccount, g0.jTransit];
    dump.G_compare = { landed: gres.landed, n: gres.columns.length, P: cmpP, J: cmpJ };
    ck('G4033-G3', '比较结果页 ready 且2列', gres.landed && gres.columns.length === 2, 'landed=' + gres.landed + ' n=' + gres.columns.length, '2');
    ck('G4033-G4', '比较页 Z1.3 P月=14715.77', near(cmpP, 14715.77, 0.01), 'P=' + r2(cmpP), '14715.77');
    ck('G4033-G5', '两页 P月 Δ=0', isFinite(basicP) && isFinite(cmpP) && Math.abs(basicP - cmpP) < 0.01,
      'basic=' + r2(basicP) + ' compare=' + r2(cmpP) + ' Δ=' + r2(basicP - cmpP), 'Δ<0.01');
    ck('G4033-G6', '两页三分项 Δ=0（8126.27/5667.88/921.62）',
      !!cmpJ && near(cmpJ[0], basicJ[0], 0.01) && near(cmpJ[1], basicJ[1], 0.01) && near(cmpJ[2], basicJ[2], 0.01),
      'basic=' + JSON.stringify(basicJ.map(r2)) + ' compare=' + JSON.stringify(cmpJ.map(r2)), 'Δ=0');
    await mp.screenshot({ path: path.join(LOGDIR, 'GT4033-G-compare-result.png') }).catch(() => {});

    dump.finishedAt = new Date().toISOString(); dump.checks = rec.list;
    fs.writeFileSync(path.join(LOGDIR, 'result-GT4033-IN006.json'), JSON.stringify(dump, null, 2));
  } catch (e) {
    fatal = true; tr('ABORT ' + (e && e.message));
    try { dump.aborted = String(e && e.message); dump.finishedAt = new Date().toISOString(); dump.checks = rec.list;
      fs.writeFileSync(path.join(LOGDIR, 'result-GT4033-IN006.json'), JSON.stringify(dump, null, 2)); } catch (x) {}
  } finally { await L.disconnectQuiet(mp); }
  const t = rec.totals();
  tr('=== TST-02-GT-4033 pass=' + t.pass + ' fail=' + t.fail + (fatal ? ' fatal' : '') + ' ===');
  process.exit(t.fail ? 1 : (fatal ? 2 : 0));
})();
