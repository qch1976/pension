// calculator/inputPageModel.js
// 输入页数据模型纯函数（批次2 #6/#11）：不依赖 wx，可在 node 直接断言。
//  - buildInitialData：首次进入页面的默认数据（带示例默认值）；
//  - buildResetData：点击「清空本地录入数据」后的空数据（全部用户录入项归空，静态选项/占位文案保留）；
//  - enterCalculating / exitCalculating：计算遮罩开关（#11）。
'use strict';

function emptySegment() {
  return { type: '', startYM: '', endYM: '', baseMonthly: '' };
}
function emptyYearRow() {
  return { year: '', startMonth: '1', annualBase: '', months: '12', zValue: '' };
}

function staticPart(P) {
  return {
    // 非用户录入：选项/字典/占位文案，重置后仍保留
    // Bug24 I-2：占位文案删具体案例月份（1995-07/2000-10 是旧案数据）
    deemedStartPh: '请选择起始年月（含当月）',
    deemedEndPh: '请选择终止年月（含当月）',
    // Bug24 I-3：删“本案 2026-08”
    manualBalancePh: '请选择余额所在年月',
    doc31TransferPh: '请选择（不早于1998-01）',
    enterpriseInsuredPh: '请选择参保起始年月',
    baseYearOptions: ['2025', '2024', '2023', '2022', '2021', '2020'],
    baseYearIndex: 0,
    pensionBase: P.pensionBaseByYear,
    policyVersion: P.version
  };
}

function userEntryPart(withDefaults) {
  // withDefaults=true（首次进入）：带示例默认值；false（#6 清空）：全部用户录入项归空
  return {
    gender: withDefaults ? 'male' : '',
    femaleType: withDefaults ? 'worker' : '',
    birthYM: withDefaults ? '1965-10' : '',
    workStartYM: withDefaults ? '1985-07' : '',
    retireYM: withDefaults ? '2025-10' : '',
    retireHint: '',
    // Bug22：是否有经档案认定的视同缴费年限（显式有/无状态，默认无）；
    // 仅 hasDeemed=true 时起止可录；切回 false 时起止立即清空。
    hasDeemed: false,
    deemedStartYM: '',
    deemedEndYM: '',
    entryMode: 'year', // BUG-15：缺省改为年度模式录入（已存 storage 草稿中的 entryMode 仍按草稿回填）
    segments: withDefaults
      ? [{ type: 'enterprise', startYM: '1992-10', endYM: '2025-09', baseMonthly: '' }]
      : [emptySegment()],
    yearRows: withDefaults
      ? [{ year: '2024', startMonth: '1', annualBase: '', months: '12', zValue: '' }]
      : [emptyYearRow()],
    // #8 账户三项
    accountBalanceManual: '',
    manualBalanceYM: '',
    futureMonthlyRatePct: withDefaults ? '1.5' : '',
    // #10 / 31号文
    doc31Eligible: false,
    doc31TransferYM: '',
    // Bug26/V1.8：通用基本信息（section ①，所有人员可填）——企业（制度内）首次实际参保缴费年月；
    // 非 doc31 人员填写时作为 N应缴窗口优先锚点，留空回退参工月；doc31 人员继续用于窗口与 Z补贴。
    enterpriseInsuredYM: '',
    subsidyExcludedText: '',
    cPingOverride: '',
    customCYearText: '',
    boundWarnings: [],
    errorMsg: '',
    // #11 计算遮罩
    calculating: false
  };
}

function buildInitialData(P) {
  return Object.assign(userEntryPart(true), staticPart(P));
}

// #6 清空：全部用户录入字段为空（含批次1新改的起止年月/账户累计额/未来年利率/年度记录），
// 静态选项与占位文案保留。
function buildResetData(P) {
  return Object.assign(userEntryPart(false), staticPart(P));
}

// #11 遮罩开关（纯函数；真正的重运算在页面 setTimeout 让出一帧后执行）
function enterCalculating(data) {
  return Object.assign({}, data, { calculating: true, errorMsg: '' });
}
function exitCalculating(data) {
  return Object.assign({}, data, { calculating: false });
}

// ---------------------------------------------------------------------------
// BUG-02-0017（方案乙）：基本计算页 Z值 ↔ 月缴费基数 双向转换。
// 严格与方案比较页同源：
//   - C（缴费指数分母）统一走 planAssembler.denominatorForYear（内部即引擎同源），禁魔法数；
//   - 基数取整统一走 planAssembler.roundLowestToYuan（仅最低档 Z=0.6 到元，其余裸值不取整）；
//   - Z 保留 4 位小数。
// 纯函数、不依赖 wx，node 可直接断言。
// ---------------------------------------------------------------------------
var AsmRef = require('./planAssembler.js');
var Z_DECIMALS = 4;

// 四位小数归一（去掉浮点尾巴，返回 number）。
function normZ(z) {
  var n = Number(z);
  if (!isFinite(n)) return NaN;
  return Math.round(n * Math.pow(10, Z_DECIMALS)) / Math.pow(10, Z_DECIMALS);
}

// Z -> 月缴费基数（与方案比较页 buildAutoSegments 完全同源）。
// yearY：用于取当年 C 的缴费年度；customCYear：自定义 C 年（页面「缺口年度C年手工录入」）。
function baseFromZ(z, yearY, customCYear) {
  var zz = normZ(z);
  if (!isFinite(zz) || zz <= 0) return null;
  var c = AsmRef.denominatorForYear(yearY, customCYear);
  if (!(typeof c === 'number' && isFinite(c) && c > 0)) return null;
  return AsmRef.roundLowestToYuan(zz * c, zz);
}

// 月缴费基数 -> Z（保留 4 位小数）。
function zFromBase(base, yearY, customCYear) {
  var b = Number(base);
  if (!isFinite(b) || b <= 0) return null;
  var c = AsmRef.denominatorForYear(yearY, customCYear);
  if (!(typeof c === 'number' && isFinite(c) && c > 0)) return null;
  return normZ(b / c);
}

// ---------------------------------------------------------------------------
// BUG-02-0022（REQ-02-IN-008）：年度录入模式缴费基数 ↔ Z 值双向转换。
// BUG-02-0023 修正（与 spec 4.5 / pensionEngine.buildAnnualIndexLedger 年值法同源）：
//   Z 是「全年缴费工资指数」，按整年 12 个月对齐，年内缴费月数 months 不进 Z 的分母
//   （未缴费月份指数计 0、分母仍计 12 个月）：
//     Z = 年缴费基数 annualBase ÷ (C_year × 12)；
//     反向 年缴费基数 = Z × C_year × 12（与 months 无关）；
//   实际缴费月数 months 只影响展开后月段：月基数 = annualBase ÷ months（见 expandYearRows）
//   及该段 8% 入账金额，不影响 Z。
//   C 走 denominatorForYear（当前年 C2026=12116，2027+ 沿用），Z 保留 4 位小数。
// 纯函数、不依赖 wx，node 可直接断言。
// ---------------------------------------------------------------------------

// 年度行实缴月基数（裸值，未取整）= 年缴费基数 ÷ 实际缴费月数；仅用于展开月段入账，
// 不用于 Z 计算（BUG-02-0023：Z 按整年对齐）。年份/年基数/月数不合法时返回 null。
function yearRowMonthly(yr) {
  var annual = Number(yr.annualBase);
  var months = parseInt(yr.months, 10);
  if (!isFinite(annual) || annual <= 0 || !(months >= 1 && months <= 12)) return null;
  return annual / months;
}

// 年缴费基数 → Z（4 位小数），按整年 12 个月对齐：Z = annualBase ÷ (C_year × 12)；
// 年内缴费月数不参与（未缴月指数 0、分母 12，spec 4.5）。不可算时返回 null。
function yearZFromAnnual(yr, customCYear) {
  var annual = Number(yr.annualBase);
  var months = parseInt(yr.months, 10);
  var yearY = parseInt(yr.year, 10);
  if (!isFinite(annual) || annual <= 0 || !(months >= 1 && months <= 12) || !yearY) return null;
  var c = AsmRef.denominatorForYear(yearY, customCYear);
  if (!(typeof c === 'number' && isFinite(c) && c > 0)) return null;
  return normZ(annual / (c * 12));
}

// Z → { monthly, annual }：annual 为年缴费基数（= Z×C×12，整年对齐，与 months 无关）；
// monthly 为实缴月基数（= annual ÷ months，供展开月段/8% 入账）。不可算返回 null。
// 最低档 Z=0.6 的年基数按「取整后月基数×12」口径，保证整年 12 月场景与回归红线一致。
function yearAnnualFromZ(z, yr, customCYear) {
  var months = parseInt(yr.months, 10);
  var yearY = parseInt(yr.year, 10);
  if (!(months >= 1 && months <= 12) || !yearY) return null;
  var monthlyFull = baseFromZ(z, yearY, customCYear); // 整年口径月基数（最低档取整到元）
  if (monthlyFull == null) return null;
  var annual = monthlyFull * 12;                       // 年缴费基数 = Z×C×12
  return { monthly: annual / months, annual: annual };
}

// BUG-27：政策静态字段随代码/政策文件发布而变，必须始终取 constants/policyData.js 的最新值，
// 绝不能被 storage 旧草稿回填覆盖（否则改 version/计发基数后模拟器仍显示旧值）。
var STATIC_KEYS = [
  'policyVersion', 'pensionBase', 'baseYearOptions',
  'deemedStartPh', 'deemedEndPh', 'manualBalancePh', 'doc31TransferPh', 'enterpriseInsuredPh'
];

// 从页面 data / 已存草稿中剔除静态政策字段，仅保留用户录入与选择，用于 storage 读写。
function pickUserData(data) {
  var out = {};
  Object.keys(data || {}).forEach(function (k) {
    if (STATIC_KEYS.indexOf(k) === -1) out[k] = data[k];
  });
  return out;
}

// ---------------------------------------------------------------------------
// REQ-02-IN-006：年度录入 ↔ 分段月度录入 双向等价同源（D3 重排，项目主 2026-12-04 拍板）。
//
// 口径（与 expandYearRows / REQ-02-IN-008 Z 整年对齐一致）：
//   年→月：月缴费基数 = 年缴费基数(年总额) ÷ 当年实际缴费月数 k（k=去重缴费月总数，
//          不连续同样取实际月数；禁止 ÷12）。
//   月→年：按自然年切分归并，年基数 = Σ(月基数 × 落在本自然年内月数)；同年多段
//          （含不连续）按身份分别归并，k=去重缴费月总数（有缺口 k<12），起始月=最早缴费月；
//          跨年月段拆入两年。
//   幂等：来回切换不丢段、不重复累计。为在「同年不连续缴费」时也能逐位复原，
//        年行携带 monthsMask（12 位 0/1，位 i=1 表示当年第 i+1 月有缴费，最高位=12月）。
//        掩码由月→年投影生成；年→月展开时优先按掩码复原（保留缺口），无掩码的旧年行
//        （既有年度手工流程）仍按 startMonth 起连续排 months 个月，行为零变化。
//   混合身份：同一年既有 enterprise 又有 flexible 缴费时，归并产出 2 个年行
//        （同年×身份），各自 type 明确，均带 mixedYear=true 标记；不压平、不丢数据。
//        （task-114 开放点：年视图最终呈现待项目主批准，底层先保数据。）
//   重叠：同一月被多段覆盖时按月段先后顺序“后段覆盖”，与 pensionEngine.buildMonthMap 一致。
// 纯函数、不依赖 wx，node 可直接断言。
// ---------------------------------------------------------------------------

var VALID_TYPES = ['enterprise', 'flexible'];

// 绝对月序号 -> YYYY-MM（与 dateUtil.toYM 同口径，本地复制避免页面外依赖）。
function D2YM(idx) {
  var y = Math.floor(idx / 12), m = (idx % 12) + 1;
  return y + '-' + (m < 10 ? '0' + m : '' + m);
}

function typeRank(t) { var i = VALID_TYPES.indexOf(t); return i < 0 ? 99 : i; }

// 12 位缴费月掩码：setMonths 为 1..12 的月序号集合。
function maskFromMonths(monthSet) {
  var bits = '';
  for (var m = 1; m <= 12; m++) bits += monthSet[m] ? '1' : '0';
  return bits;
}

// 掩码 -> 升序月序号数组。
function monthsFromMask(mask) {
  var out = [];
  String(mask || '').split('').forEach(function (ch, i) { if (ch === '1') out.push(i + 1); });
  return out;
}

// 掩码中 1 的个数。
function maskCount(mask) {
  var n = 0;
  String(mask || '').split('').forEach(function (ch) { if (ch === '1') n++; });
  return n;
}

// 年→月：单行年缴费记录展开为 0..n 个连续月段（掩码多段时按相邻月自动拆段）。
// 返回 [{type,startYM,endYM,baseMonthly}]。无效行返回 []。
function yearRowToSegments(yr) {
  var y = parseInt(yr && yr.year, 10);
  var k = Math.max(1, Math.min(12, parseInt(yr.months, 10) || 0));
  var sm = Math.max(1, Math.min(12, parseInt(yr.startMonth, 10) || 1));
  var annualBase = parseFloat(yr && yr.annualBase);
  if (!y || !isFinite(annualBase) || annualBase <= 0) return [];
  var type = VALID_TYPES.indexOf(yr.type) >= 0 ? yr.type : 'enterprise';

  // 缴费月集合（绝对月序号 y*12+(m-1)）：
  //  - 有 monthsMask（月→年投影）：按掩码复原缺口/不连续，仅本自然年内；
  //  - 旧年度手工行：自 startMonth 起连续排 k 个月，允许跨入下一自然年（REQ-02-IN-006）。
  var startAbs = y * 12 + (sm - 1);
  var absMonths = [];
  if (yr.monthsMask && /^[01]{12}$/.test(String(yr.monthsMask)) && maskCount(yr.monthsMask) > 0) {
    monthsFromMask(yr.monthsMask).forEach(function (m) { absMonths.push(y * 12 + (m - 1)); });
  } else {
    for (var i = 0; i < k; i++) absMonths.push(startAbs + i);
  }
  // 实际 k 以去重月总数为准（不连续也取实际月数），禁止 ÷12。
  var realK = absMonths.length;
  var baseMonthly = annualBase / realK;

  // 把升序绝对月按相邻性切成连续段（跨年自然成段）。
  var segs = [];
  var runStart = absMonths[0], prev = absMonths[0];
  function flush(last) {
    segs.push({ type: type, startYM: D2YM(runStart), endYM: D2YM(last), baseMonthly: baseMonthly });
  }
  for (var j = 1; j < absMonths.length; j++) {
    if (absMonths[j] === prev + 1) { prev = absMonths[j]; continue; }
    flush(prev);
    runStart = prev = absMonths[j];
  }
  flush(prev);
  return segs;
}

// 年→月（整表）：逐行展开并顺序拼接；不主动去重，重叠语义与 buildInput 既有 expandYearRows 一致
// （后行/后段在引擎里覆盖）。
function yearRowsToSegments(rows) {
  var segs = [];
  (rows || []).forEach(function (r) {
    yearRowToSegments(r).forEach(function (s) { segs.push(s); });
  });
  return segs;
}

// 月→年：把月段按「自然年 × 身份」归并为年行。
// 跨年月段拆入两年；同年同身份的多段（含不连续、有缺口）合并为一行，
// monthsMask 记录具体缴费月（保证切回月度逐位复原），annualBase=Σ(月基数×月数)。
// 同一月被多段覆盖时按数组顺序后段覆盖（与引擎 buildMonthMap 一致）。
// 返回排序后的年行数组（年份升序；同年 enterprise 在前 flexible 在后）。
function segmentsToYearRows(segments) {
  // monthMap[yearIdx] -> { '1': {type,base}, ... }（键为月序号 1..12）
  var monthMap = {};
  (segments || []).forEach(function (s) {
    var base = parseFloat(s.baseMonthly);
    if (!s.startYM || !s.endYM || !isFinite(base) || base < 0) return;
    if (VALID_TYPES.indexOf(s.type) < 0) return;
    var p = String(s.startYM).split('-');
    var y0 = parseInt(p[0], 10), m0 = parseInt(p[1], 10);
    var startIdx = y0 * 12 + (m0 - 1);
    var n = parseInt(String(s.endYM).split('-')[0], 10) * 12 +
            (parseInt(String(s.endYM).split('-')[1], 10) - 1) - startIdx + 1;
    for (var i = 0; i < n; i++) {
      var idx = startIdx + i;
      var yy = Math.floor(idx / 12), mm = (idx % 12) + 1;
      if (!monthMap[yy]) monthMap[yy] = {};
      monthMap[yy][mm] = { type: s.type, base: base }; // 后段覆盖
    }
  });

  // 按 年×身份 聚合。
  var groups = {}; // key year|type -> {year,type,monthSet,annual,first}
  Object.keys(monthMap).forEach(function (yk) {
    var year = parseInt(yk, 10);
    var mm = monthMap[yk];
    for (var m = 1; m <= 12; m++) {
      if (!mm[m]) continue;
      var type = mm[m].type, base = mm[m].base;
      var key = year + '|' + type;
      if (!groups[key]) groups[key] = { year: year, type: type, monthSet: {}, annual: 0, first: m };
      groups[key].monthSet[m] = true;
      groups[key].annual += base;
      if (m < groups[key].first) groups[key].first = m;
    }
  });

  var years = Object.keys(monthMap).map(Number).sort(function (a, b) { return a - b; });
  var rows = [];
  years.forEach(function (year) {
    var typesHere = Object.keys(groups).filter(function (k) {
      return groups[k].year === year;
    }).map(function (k) { return groups[k].type; });
    var mixed = typesHere.length > 1;
    typesHere.sort(function (a, b) { return typeRank(a) - typeRank(b); });
    typesHere.forEach(function (type) {
      var g = groups[year + '|' + type];
      var mask = maskFromMonths(g.monthSet);
      var k = maskCount(mask);
      rows.push({
        year: String(year),
        startMonth: String(g.first),
        months: String(k),
        annualBase: String(Math.round(g.annual * 100) / 100),
        type: type,
        zValue: '',
        monthsMask: mask,
        mixedYear: mixed
      });
    });
  });
  return rows;
}

// REQ-02-IN-006 task-117：年↔月切换投影的唯一出口（pages/index 与 components/shared-data 同源共用）。
// 以「被离开模式」当前值为权威源投影到目标模式，两页行为一致、双向幂等（见 spec §10.3a (4)(9)）。
// opts.withZ=true 时（基本页，月段/年行带 Z 值编辑）同步回算 zValue；
// shared-data 年视图无 Z 编辑，传 false 只投影数据本身。
function entryModeSwitchPatch(data, target, opts) {
  opts = opts || {};
  var patch = { entryMode: target };
  if (target === 'month') {
    patch.segments = yearRowsToSegments(data.yearRows || []).map(function (s) {
      var seg = { type: s.type, startYM: s.startYM, endYM: s.endYM, baseMonthly: String(s.baseMonthly) };
      if (opts.withZ) {
        var cc = opts.parseCustomCYear ? opts.parseCustomCYear(data.customCYearText) : (opts.customCYear || {});
        var zSeg = zFromBase(s.baseMonthly, parseInt(s.startYM.slice(0, 4), 10), cc);
        seg.zValue = (zSeg == null ? '' : zSeg.toFixed(Z_DECIMALS));
      }
      return seg;
    });
  } else {
    patch.yearRows = segmentsToYearRows(data.segments || []).map(function (yr) {
      if (opts.withZ) {
        var cc2 = opts.parseCustomCYear ? opts.parseCustomCYear(data.customCYearText) : (opts.customCYear || {});
        var zYr = yearZFromAnnual(yr, cc2);
        yr.zValue = (zYr == null ? '' : zYr.toFixed(Z_DECIMALS));
      }
      return yr;
    });
  }
  return patch;
}

module.exports = {
  buildInitialData: buildInitialData,
  buildResetData: buildResetData,
  enterCalculating: enterCalculating,
  exitCalculating: exitCalculating,
  pickUserData: pickUserData,
  Z_DECIMALS: Z_DECIMALS,
  baseFromZ: baseFromZ,
  zFromBase: zFromBase,
  yearRowMonthly: yearRowMonthly,
  yearZFromAnnual: yearZFromAnnual,
  yearAnnualFromZ: yearAnnualFromZ,
  // REQ-02-IN-006 年↔月双向同源
  yearRowToSegments: yearRowToSegments,
  yearRowsToSegments: yearRowsToSegments,
  segmentsToYearRows: segmentsToYearRows,
  entryModeSwitchPatch: entryModeSwitchPatch,
  maskFromMonths: maskFromMonths,
  monthsFromMask: monthsFromMask,
  maskCount: maskCount
};
