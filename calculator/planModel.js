// calculator/planModel.js
// Phase-1 方案卡纯函数模型与校验：不依赖 wx，node 可断言。
// 关联 REQ-01-PLN-000~004（输入部分）、REQ-01-LEG-000/001。
// 方案差异仅 3 项：退休年月、2026-09 起 Z 值、缴费性质（spec §3 SCOPE-002 / §6 PLN）。
'use strict';

var Schedule = require('./retireSchedule.js');
var Asm = require('./planAssembler.js');

var MAX_PLANS = 3;
var MIN_PLANS_TO_COMPARE = 2;
var WINDOW_START_YM = '2026-09'; // 比较窗口起点（退休年月不得早于此）
var Z_MIN = 0.60;
var Z_MAX = 3.00;

// 共享上下文是否足以确定退休合法区间（需性别/出生年月；女性还需身份）
function hasContext(ctx) {
  if (!ctx || !ctx.gender || !ctx.birthYM) return false;
  if (ctx.gender === 'female' && !ctx.femaleType) return false;
  return true;
}

// 法定退休年月（方案卡默认值）；上下文不足返回 ''
function defaultRetireYM(ctx) {
  if (!hasContext(ctx)) return '';
  var key = Schedule.keyOf(ctx.gender, ctx.femaleType);
  return Schedule.statutoryRetireYM(key, ctx.birthYM);
}

// 退休年月合法区间（年月字符串）；下限 = flexibleRange.min 与比较窗口起点 2026-09 取严。
// 返回 { minYM, maxYM, statutoryYM } 或 null（上下文不足）。
function legalRange(ctx, D) {
  if (!hasContext(ctx)) return null;
  var key = Schedule.keyOf(ctx.gender, ctx.femaleType);
  var range = Schedule.flexibleRange(key, ctx.birthYM);
  var minIdx = Math.max(range.min, D.toIndex(WINDOW_START_YM));
  return {
    minIdx: minIdx,
    maxIdx: range.max,
    minYM: D.toYM(minIdx),
    maxYM: D.toYM(range.max),
    statutoryYM: D.toYM(range.statutory)
  };
}

// 一张空白方案卡（retireYM 预填法定退休年月；Z/性质留空；windowStartYM 留空=动态缺省历史末月+1）
function emptyPlan(ctx) {
  return {
    retireYM: defaultRetireYM(ctx),
    z: '',
    segType: '',
    windowStartYM: '', // BUG-02-0004：缴费起始月（可编辑）；空＝缺省=实际缴费最后月+1
    retireTouched: false // UI 态：用户是否手改过退休年月（避免上下文刷新覆盖）
  };
}

// 默认方案卡列表（2 张）
function initialPlans(ctx) {
  return [emptyPlan(ctx), emptyPlan(ctx)];
}

// BUG-02-0008：对未手改退休年月（retireTouched=false）的卡，以最新 ctx 的法定退休月重算。
// 用户手选过（retireTouched=true）的卡原样保留；ctx 不足（want=''）或新法定值与现值相同则不改。
// 返回 { plans: 新数组, changed: 是否有卡被刷新 }，供 plan-list observer 在 changed 时 applyPlans/persist。
function syncUnspecifiedRetire(plans, ctx) {
  var changed = false;
  var next = (plans || []).map(function (p) {
    if (p.retireTouched) return p;
    var want = defaultRetireYM(ctx); // hasContext=false 时返回 ''
    if (want && want !== p.retireYM) {
      changed = true;
      return Object.assign({}, p, { retireYM: want });
    }
    return p;
  });
  return { plans: next, changed: changed };
}

// 空卡判定：3 项录入全部为空（PLN-004：不计入方案数）。
// 注：retireYM 在上下文充足时会预填法定值，故仅当 retireYM 也为空才算全空。
function isEmptyPlan(plan) {
  plan = plan || {};
  return !plan.retireYM && (plan.z === '' || plan.z == null) && !plan.segType;
}

// 校验 Z：允许空（空由“未填全/空卡”处理）；非空则须数字、有限、0.60~3.00（PLN-002）。
// 返回错误文案或 null。
function validateZ(z) {
  if (z === '' || z == null) return null;
  var n = Number(z);
  if (String(z).trim() === '' || !isFinite(n)) {
    return 'Z 值须为数字（目标月缴费指数）';
  }
  // 规范化比较：0.60 与 0.6 等价；保留两位口径
  if (n < Z_MIN - 1e-9 || n > Z_MAX + 1e-9) {
    return 'Z 值须在 0.60~3.00 之间（当前 ' + n + '），越界不能比较';
  }
  return null;
}

// 校验缴费性质：空合法（空卡/未填全）；非空须 enterprise|flexible（PLN-003）。
function validateSegType(segType) {
  if (!segType) return null;
  if (segType !== 'enterprise' && segType !== 'flexible') {
    return '缴费性质取值非法';
  }
  return null;
}

// 退休年月问题分级（BUG-02-0024，项目主 0018 裁定）：
//  - 返回 { level:'warning', message }：早于【原法定退休月】的弹性提前下限——仅提示，不阻断「开始比较」
//    （《办法》第三条：弹性提前不低于原法定年龄；满足最低缴费年限为前提，资格与协商要件另算。）
//  - 返回 { level:'error', message }：格式非法 / 晚于弹性延迟上限 / 早于比较窗口起点 2026-09 / 上下文不足——硬错误。
//  - null：无问题。
// 注意：下限提示中的年月必须是该卡 ctx 对应身份的原法定月（女性场景绝不能出现男性值）。
function retireIssue(retireYM, ctx, D) {
  if (!retireYM) return null;
  if (!/^\d{4}-\d{2}$/.test(retireYM)) return { level: 'error', message: '退休年月格式应为 YYYY-MM' };
  if (!hasContext(ctx)) {
    return { level: 'error', message: '请先在共享数据区填写性别、出生年月（女性含身份），以确定退休区间' };
  }
  var key = Schedule.keyOf(ctx.gender, ctx.femaleType);
  var range = Schedule.flexibleRange(key, ctx.birthYM);
  var idx = D.toIndex(retireYM);
  // 硬错误优先：晚于弹性延迟上限 / 早于比较窗口起点（窗口晚于原法定下限时仍为硬错）
  if (idx > range.max) {
    return { level: 'error', message: '退休年月 ' + retireYM + ' 晚于合法上限 ' + D.toYM(range.max) + '（弹性延迟最多 3 年），不能比较' };
  }
  if (idx < D.toIndex(WINDOW_START_YM)) {
    return { level: 'error', message: '退休年月 ' + retireYM + ' 早于比较窗口起点 ' + WINDOW_START_YM + '，不能比较' };
  }
  // 非阻断 warning：早于【本身份】原法定退休月（项目主 0018 裁定）
  var origYM = D.toYM(range.min);
  if (idx < range.min) {
    return {
      level: 'warning',
      message: '退休年月 ' + retireYM + ' 早于原法定退休年月 ' + origYM +
        '（弹性提前不得低于原法定年龄；如满足最低缴费年限等经办条件，不阻断比较，请自行确认资格）'
    };
  }
  return null;
}

// 退休年月校验：保留旧签名（返回错误/警告文案字符串或 null），供既有 UT 与文案断言使用。
// 调用方需要区分阻断/非阻断语义时改用 retireIssue / hardPlanErrors。
function validateRetireYM(retireYM, ctx, D) {
  var issue = retireIssue(retireYM, ctx, D);
  return issue ? issue.message : null;
}

// BUG-02-0004（Q2=A）：缴费起始月缺省＝实际缴费最后月+1（ctx.historyEndYM 由共享区提供）。
// 无历史末月时回退 planAssembler 的 2026-09。
function defaultWindowStartYM(ctx, D) {
  var h = ctx && ctx.historyEndYM;
  if (/^\d{4}-\d{2}$/.test(h || '')) return D.toYM(D.toIndex(h) + 1);
  return Asm.WINDOW_START_YM;
}

// 校验缴费起始月：可留空（动态缺省）；非空时下界＝历史末月+1（历史末月当月不合法），上界＝退休前一月（含端点）。返回错误文案或 null。
function validateWindowStartYM(windowStartYM, ctx, retireYM, D) {
  if (windowStartYM === '' || windowStartYM == null) return null;
  if (!/^\d{4}-\d{2}$/.test(windowStartYM)) return '缴费起始时间格式应为 YYYY-MM';
  var h = ctx && ctx.historyEndYM;
  // BUG-02-0009：下界改为 <=，windowStartYM==h 即拦截（等价须 >= h+1），与 planAssembler.validateWindowStart 同源。
  if (/^\d{4}-\d{2}$/.test(h || '') && D.toIndex(windowStartYM) <= D.toIndex(h)) {
    return '缴费起始时间 ' + windowStartYM + ' 不得早于最后缴费月 ' + h + ' 的次月';
  }
  if (/^\d{4}-\d{2}$/.test(retireYM || '')) {
    if (D.toIndex(windowStartYM) > D.toIndex(retireYM) - 1) {
      return '缴费起始时间 ' + windowStartYM + ' 不得晚于退休前一月（退休 ' + retireYM + '）';
    }
  }
  return null;
}

// 单卡完整问题清单（含 warning 与 error，用于卡面红字提示）。空卡返回 []。
function planIssues(plan, ctx, D) {
  var issues = [];
  var e;
  if ((e = validateZ(plan.z))) issues.push({ level: 'error', message: e });
  if ((e = validateSegType(plan.segType))) issues.push({ level: 'error', message: e });
  if ((e = retireIssue(plan.retireYM, ctx, D))) issues.push(e);
  if ((e = validateWindowStartYM(plan.windowStartYM, ctx, plan.retireYM, D))) issues.push({ level: 'error', message: e });
  return issues;
}

// 兼容旧调用：planErrors 返回纯文案数组（warning 与 error 都包含，卡面展示用）。
function planErrors(plan, ctx, D) {
  return planIssues(plan, ctx, D).map(function (i) { return i.message; });
}

// 仅硬错误文案（warning 不计入；开始比较的有效性判定用这个，落实 0018 非阻断裁定）。
function hardPlanErrors(plan, ctx, D) {
  return planIssues(plan, ctx, D).filter(function (i) { return i.level === 'error'; }).map(function (i) { return i.message; });
}

// 退休下限非阻断警告（无则 null），供 UI 分色/统计。
function retireLowerWarning(plan, ctx, D) {
  var issue = retireIssue(plan && plan.retireYM, ctx, D);
  return issue && issue.level === 'warning' ? issue.message : null;
}

// 非空但未填全判定（PLN-004 反面：有任意一项但 3 项未齐）。
function isPartialPlan(plan) {
  plan = plan || {};
  if (isEmptyPlan(plan)) return false;
  var zOk = !(validateZ(plan.z));
  var hasZ = plan.z !== '' && plan.z != null && zOk;
  return !plan.retireYM || !hasZ || !plan.segType;
}

// 一张卡是否“有效可比较”：非空 + 三项填全 + 无【硬错误】。
// BUG-02-0024（0018 裁定）：退休年月早于原法定下限的弹性提前属于 warning，不阻断比较。
function isValidPlan(plan, ctx, D) {
  plan = plan || {};
  if (isEmptyPlan(plan)) return false;
  if (hardPlanErrors(plan, ctx, D).length) return false;
  // 三项须填全：z 非空且合法（validateZ 对空不报错，需在此显式要求）、退休年月/性质齐全
  var zFilled = plan.z !== '' && plan.z != null && validateZ(plan.z) === null;
  return !!plan.retireYM && zFilled && !!plan.segType;
}

// 方案区：是否可再添加（未达 3 张）
function canAdd(count) { return count < MAX_PLANS; }

// 删除后是否低于比较所需数量（用于提示，不阻止删除）
function belowCompareAfterRemove(count) {
  return (count - 1) < MIN_PLANS_TO_COMPARE;
}

// ---- REQ-01-DUP-000~002 方案去重纯函数（node 可断言）----
function normStr(v) {
  return String(v == null ? '' : v).trim();
}

// 方案差异指纹 = (退休年月, Z, 缴费性质)。三项一致视为同一方案（REQ-01-DUP-000）。
// Z 数值归一：trim 后非空且为有限数则按 Number 归一（'0.60' 与 '0.6' 视为同一 Z）；非数字回退原串。
function planFingerprint(plan) {
  plan = plan || {};
  var retireYM = normStr(plan.retireYM);
  var zRaw = normStr(plan.z);
  var zKey = zRaw;
  if (zRaw !== '') {
    var n = Number(zRaw);
    if (isFinite(n)) zKey = String(n);
  }
  var segType = normStr(plan.segType);
  return retireYM + '|' + zKey + '|' + segType;
}

// 去重：按指纹保留首次出现的方案，相同方案丢弃。返回 { distinct, duplicates }。
// duplicates 记录被去掉的 { index, fingerprint }（供 UI 置灰/提示，REQ-01-DUP-001）。
function dedupPlans(plans) {
  var seen = {};
  var distinct = [];
  var duplicates = [];
  (plans || []).forEach(function (p, i) {
    var k = planFingerprint(p);
    if (seen[k]) {
      duplicates.push({ index: i, fingerprint: k });
    } else {
      seen[k] = 1;
      distinct.push(p);
    }
  });
  return { distinct: distinct, duplicates: duplicates };
}

// 去重后仍需 >= MIN_PLANS_TO_COMPARE 个不同方案才可比较（REQ-01-DUP-002）。
function canCompareDistinct(plans) {
  return dedupPlans(plans).distinct.length >= MIN_PLANS_TO_COMPARE;
}

module.exports = {
  MAX_PLANS: MAX_PLANS,
  MIN_PLANS_TO_COMPARE: MIN_PLANS_TO_COMPARE,
  WINDOW_START_YM: WINDOW_START_YM,
  Z_MIN: Z_MIN,
  Z_MAX: Z_MAX,
  hasContext: hasContext,
  defaultRetireYM: defaultRetireYM,
  defaultWindowStartYM: defaultWindowStartYM,
  validateWindowStartYM: validateWindowStartYM,
  legalRange: legalRange,
  retireIssue: retireIssue,
  hardPlanErrors: hardPlanErrors,
  planIssues: planIssues,
  retireLowerWarning: retireLowerWarning,
  emptyPlan: emptyPlan,
  initialPlans: initialPlans,
  syncUnspecifiedRetire: syncUnspecifiedRetire,
  isEmptyPlan: isEmptyPlan,
  isPartialPlan: isPartialPlan,
  isValidPlan: isValidPlan,
  validateZ: validateZ,
  validateSegType: validateSegType,
  validateRetireYM: validateRetireYM,
  planErrors: planErrors,
  canAdd: canAdd,
  belowCompareAfterRemove: belowCompareAfterRemove,
  planFingerprint: planFingerprint,
  dedupPlans: dedupPlans,
  canCompareDistinct: canCompareDistinct
};
