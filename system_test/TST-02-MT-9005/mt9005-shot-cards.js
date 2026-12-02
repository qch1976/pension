/* TST-02-MT-9005 补充卡面证据：滚动到方案卡截 warning 蓝条 / error 红条（≤2 张） */
'use strict';
const path = require('path');
const L = require('../common/gui-conn-lib.js');
const sleep = L.sleep;
const PORT = parseInt(process.argv[2] || '40215', 10);
const LOGDIR = path.join(__dirname, 'logs');
let mp = null, mpCtx = null;
const evSure = async (fn, ...a) => {
  let r;
  for (let k = 0; k < 6; k++) { r = await L.ev(mpCtx, fn, ...a); if (r !== null && r !== undefined) return r; await sleep(800); }
  throw new Error('EVAL_NULL_PERSIST');
};
const scrollToPlan = () => evSure(() => new Promise(res => {
  // 优先 selector 滚动；不支持时回退固定距离
  try {
    wx.pageScrollTo({ selector: '.plan-list', duration: 0, success: () => setTimeout(() => res('selector'), 600),
      fail: () => { wx.pageScrollTo({ scrollTop: 950, duration: 0 }); setTimeout(() => res('fixed'), 600); } });
  } catch (e) { wx.pageScrollTo({ scrollTop: 950, duration: 0 }); setTimeout(() => res('ex'), 600); }
}));

(async () => {
  mp = await L.connectExisting(PORT); mpCtx = mp;
  if (!await L.waitLanded(mp)) { console.log('NO_PAGE'); process.exit(4); }
  const FIX = 'e7-wife4.txt';

  // 场景1：女干部 卡1 2031-07 warning / 卡2 2036-07 正常
  await L.clearCompareDrafts(mp);
  await L.gotoCompare(mp);
  await L.importFixture(mp, FIX, 'shot-warn');
  await sleep(300);
  await L.setSharedCtx(mp, { gender: 'female', femaleType: 'cadre', birthYM: '1981-07' });
  await L.patchPlanCard(mp, 0, { retireYM: '2031-07', retireTouched: true, z: '1.3', segType: 'flexible' });
  await L.patchPlanCard(mp, 1, { retireYM: '2036-07', retireTouched: true, z: '0.6', segType: 'enterprise' });
  await sleep(1000);
  const how1 = await scrollToPlan();
  await sleep(800);
  await mp.screenshot({ path: path.join(LOGDIR, 'MT9005-S1-cadre-warning-card.png') });
  console.log('S1 scrolled=' + how1);

  // 场景2：女干部 2043-01 超上限硬 error
  await L.patchPlanCard(mp, 0, { retireYM: '2043-01', retireTouched: true });
  await sleep(1000);
  const how2 = await scrollToPlan();
  await sleep(800);
  await mp.screenshot({ path: path.join(LOGDIR, 'MT9005-S2-cadre-overmax-error-card.png') });
  console.log('S2 scrolled=' + how2);

  await L.disconnectQuiet(mp);
  console.log('SHOTS_DONE');
})().catch(async e => { console.error('SHOT_FAIL ' + (e && e.message || e)); await L.disconnectQuiet(mp); process.exit(1); });
