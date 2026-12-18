// pages/result/result.js
// 结果页：spec 第8章——总额+三分项+全部中间变量+公式溯源+逐月明细（按年折叠，含当年利息/年末余额/利率来源）
// 第二轮修复（wxml-round2）：微信 wcc 不允许 {{}} 表达式内出现非 ASCII 标识符/字面量，
// 引擎 pensionEngine.js 的中文输出键保持不变（兼容 developer_test/common/oracle.js 与全部既有断言），
// 本页在 onLoad 中为模板构造纯 ASCII 键视图模型 vm / vmYearly / ui，WXML 只绑定 ASCII 键。
// 批次3（#12a/#12b/#13）：
//  - R储 说明改写为 buildRStoreVm（明确本金起算月=锚定月次月；数字与引擎汇总一致）；
//  - 删除挂在 R补 下重复的“本金/利息”行（WXML 已删，rPrincipalText/rInterestText 旧键不再使用）；
//  - Z实指数年度明细账：引擎 result.annualIndex -> vmAnnual（只格式化不另算）。
// UI 字符串归集试点：界面文案统一来自 constants/uiStrings.js（含变量经 ui-format.format 拼好）；
// 本页仍保留的中文字面量仅限 CSV 导出表头/取值（导出数据，非界面）与代码注释。
var app = getApp();
var REFS = require('../../constants/policyRefs.js');
var D = require('../../calculator/dateUtil.js');
var reportShare = require('../../services/reportShare.js');
var T = require('../../constants/uiStrings.js');
var format = require('../../constants/ui-format.js');

// ---------------------------------------------------------------------------
// #12a R储 政策说明视图
//  - 月滚模式（account.manual=true 且 yearly 为 future-monthly）：
//    本金/利息仅指 锚定月次月~退休前一月 的未来段；起算月=锚定月次月（本案2026-09）；
//    锚定余额不拆分历史本金/利息、不重复计算。
//  - 静态锚定（manual=true 无滚动）：R储 即录入余额，不单列本金/利息。
//  - 历史重建（manual=false，node 交叉验证路径，UI 不可达）：本金/利息自最早缴费月起算。
// ---------------------------------------------------------------------------
function rFmt(n) { return n == null ? T.common.dash : String(Math.round(n * 100) / 100); }
function buildRStoreVm(result) {
  var it = result.intermediates;
  var acct = result.account || {};
  var inp = result.inputs || {};
  var isFutureRoll = !!acct.manual && (acct.yearly || []).some(function (a) {
    return a.rateSource === 'future-monthly';
  });
  var vm = {
    total: it.R储,
    principal: it.R储本金,
    interest: it.R储利息,
    principalText: rFmt(it.R储本金),
    interestText: rFmt(it.R储利息),
    kind: '', anchor: '', anchorYM: '', fromYM: '', toYM: '', months: 0,
    ratePct: '', explain: ''
  };
  if (isFutureRoll) {
    var first = acct.yearly[0];
    // 锚定余额 = R储-本金-利息（恒等式反推，避免依赖快照未存字段）
    var anchorVal = it.R储 - it.R储本金 - it.R储利息;
    // 起算月=锚定月次月；inputs 快照无锚点月时由年表起点前一月推
    var anchorIdx;
    if (inp.manualBalanceYM) anchorIdx = D.toIndex(inp.manualBalanceYM);
    else anchorIdx = D.toIndex(first.year + '-01') - 1;
    var fromIdx = anchorIdx + 1;
    var toIdx = D.toIndex(inp.retireYM || result.monthlyDetails[result.monthlyDetails.length - 1].ym) - 1;
    var months = toIdx - fromIdx + 1;
    vm.kind = 'future-roll';
    vm.anchor = rFmt(anchorVal);
    vm.anchorYM = D.toYM(anchorIdx);
    vm.fromYM = D.toYM(fromIdx);
    vm.toYM = D.toYM(toIdx);
    vm.months = months;
    vm.ratePct = first.rate != null ? (first.rate * 100).toFixed(2) : '';
    vm.explain = format(T.resultTpl.rStoreFuture, {
      anchor: vm.anchor, anchorYM: vm.anchorYM, fromYM: vm.fromYM, toYM: vm.toYM,
      months: months, principal: rFmt(it.R储本金), ratePct: vm.ratePct,
      interest: rFmt(it.R储利息), total: rFmt(it.R储)
    });
  } else if (acct.manual) {
    vm.kind = 'static';
    vm.explain = format(T.resultTpl.rStoreStatic, { total: rFmt(it.R储) });
  } else {
    vm.kind = 'reconstruct';
    vm.explain = format(T.resultTpl.rStoreReconstruct, {
      principal: rFmt(it.R储本金), interest: rFmt(it.R储利息), total: rFmt(it.R储)
    });
  }
  return vm;
}

// ---------------------------------------------------------------------------
// Bug24 O-1：N应缴注释按身份动态生成（严禁写死 2000-11）。
// ---------------------------------------------------------------------------
function buildNShouldNote(result) {
  var it = result.intermediates;
  var inp = result.inputs || {};
  var head = format(T.resultTpl.nShouldHead, {
    n: it.N应缴, months: it.K应缴月, start: inp.windowStartYM, end: inp.windowEndYM
  });
  if (inp.doc31Eligible) {
    return head + format(T.resultTpl.nShouldTail31, { start: inp.windowStartYM });
  }
  return head + format(T.resultTpl.nShouldTailNormal, { start: inp.windowStartYM });
}

// Bug24 O-2：边界年动态串，如“2003年4个月、2031年6个月”（取 partialYear 行）。
function buildPartialYearsText(result) {
  var parts = (result.annualIndex || []).filter(function (a) { return a.partialYear; })
    .map(function (a) { return format(T.resultTpl.partialYearItem, { year: a.year, months: a.windowMonths }); });
  return parts.length ? parts.join('、') : T.resultTpl.partialFullYear;
}

// Bug24 O-2：年表卡头说明，边界年/窗口年行数动态，12116 为制度值保留。
function buildAnnualHeadNote(result) {
  var yearCount = (result.annualIndex || []).filter(function (a) { return a.windowMonths > 0; }).length;
  return format(T.resultTpl.annualHead, { partial: buildPartialYearsText(result), count: yearCount });
}

// Bug24 O-3：勾稽脚注全动态。
function buildLedgerReconcileNote(result) {
  var it = result.intermediates;
  var sumZ = 0, yearCount = 0;
  (result.annualIndex || []).forEach(function (a) {
    if (a.zYear != null && a.windowMonths > 0) { sumZ += a.zYear; yearCount++; }
  });
  sumZ = Math.round(sumZ * 10000) / 10000;
  return format(T.resultTpl.ledger, {
    count: yearCount, nShould: it.N应缴, sumZ: sumZ, zReal: it.Z实指数
  });
}

// Bug24 O-4：封顶脚注按本案 monthlyDetails.zCapped 聚合（无封顶月→明说）。
function buildCapNote(result) {
  var it = result.intermediates;
  var cappedMonths = [];
  var byYear = {};
  result.monthlyDetails.forEach(function (d) {
    if (d.zCapped) {
      cappedMonths.push(d.ym);
      byYear[d.ym.slice(0, 4)] = (byYear[d.ym.slice(0, 4)] || 0) + 1;
    }
  });
  var head = T.resultTpl.capHead;
  if (!cappedMonths.length) {
    return head + format(T.resultTpl.capNone, { zReal: it.Z实指数 });
  }
  var sumRaw = 0;
  result.monthlyDetails.forEach(function (d) { sumRaw += d.zRaw || d.z || 0; });
  var preZ = Math.round((sumRaw / it.K应缴月) * 10000) / 10000;
  var yearText = Object.keys(byYear).sort().map(function (y) {
    return format(T.resultTpl.capYearItem, { year: y, months: byYear[y] });
  }).join('、');
  return head + format(T.resultTpl.capSome, { yearText: yearText, preZ: preZ, zReal: it.Z实指数 });
}

// #13 年度明细账视图：只做格式化，不另算。
function buildAnnualVm(rows) {
  return (rows || []).map(function (r) {
    var sourceText;
    switch (r.denomSource) {
      case 'official': sourceText = T.resultEnum.srcOfficial; break;
      case 'assumed': sourceText = T.resultEnum.srcAssumed; break;
      case 'custom': sourceText = T.resultEnum.srcCustom; break;
      case 'missing': sourceText = T.resultEnum.srcMissing; break;
      case 'mixed': sourceText = T.resultEnum.srcMixed; break;
      default: sourceText = r.denomSource;
    }
    return {
      year: r.year,
      paidMonths: r.paidMonths,
      windowMonths: r.windowMonths,
      xText: r.xAnnual.toFixed(2),
      cText: r.cPrevAnnual == null ? T.common.dash : r.cPrevAnnual.toFixed(2),
      zYearText: r.zYear == null ? T.common.dash : r.zYear.toFixed(4),
      partial: !!r.partialYear, // 边界年标记（数据审计/CSV用；Bug21起页面不再显示“月均”）
      capped: false, // BUG-18：在 onLoad 中按 monthlyDetails.zCapped 精确打标
      source: r.denomSource,
      sourceText: sourceText
    };
  });
}

// R补（Z补贴）结果视图：所有中文文案在 JS 侧生成，WXML 仅绑定 ASCII 键（wcc 表达式禁非 ASCII）
function buildSubsidyVm(result) {
  var info = result.accountSubsidy || {};
  var subsidy = result.intermediates.R补 || 0;
  var claimed = result.inputs && result.inputs.doc31Eligible;
  var tiers = (info.tiers || []).map(function (t) {
    var ratePct = (t.rate * 100) + '%';
    return {
      ratePct: ratePct, months: t.months, sumCWage: t.sumCWage, bracket: t.bracket,
      rowText: format(T.result.tierRow, { rate: ratePct, months: t.months, sum: t.sumCWage, bracket: t.bracket })
    };
  });
  var vm = {
    claimed: !!claimed,
    applicable: !!info.applicable,
    amount: subsidy,
    tiers: tiers,
    zReal: info.zRealUsed == null ? null : (Math.round(info.zRealUsed * 10000) / 10000),
    bracketSum: info.bracketSumRaw == null ? null : (Math.round(info.bracketSumRaw * 100) / 100),
    periodText: info.periodStartYM && info.periodEndYM ? (info.periodStartYM + '~' + info.periodEndYM) : null,
    monthCount: info.monthCount || 0,
    excludedMonths: info.excludedMonths || 0,
    missingYears: (info.missingYears || []).join('、'),
    statusText: '',
    detailText: '',
    notIncludedNote: T.resultTpl.notIncludedNote,
    showFormula: false
  };
  if (!claimed) {
    vm.statusText = T.resultTpl.subsidyNotClaimed;
  } else if (info.applicable) {
    vm.statusText = format(T.resultTpl.subsidyStatus, {
      rStore: result.intermediates.R储, subsidy: subsidy, m: result.intermediates.M
    });
    var excluded = vm.excludedMonths
      ? format(T.resultTpl.subsidyExcludedPart, { months: vm.excludedMonths }) : '';
    vm.detailText = format(T.resultTpl.subsidyDetail, {
      period: vm.periodText, monthCount: vm.monthCount, excluded: excluded,
      bracketSum: vm.bracketSum, zReal: vm.zReal, subsidy: subsidy
    });
    vm.showFormula = true;
  } else {
    vm.statusText = format(T.resultTpl.subsidyZero, {
      reason: (info.ineligibleReason || info.warning || info.reason || T.resultTpl.subsidyFallbackReason)
    });
  }
  return vm;
}

function yearsText(v) {
  if (v == null) return T.common.dash;
  var y = Math.floor(v);
  var m = Math.round((v - y) * 12);
  return y + '年' + m + '个月（' + v.toFixed(4) + '年）';
}

Page({
  data: {
    ready: false,
    pageLoading: true, // BUG-16：onLoad→首帧渲染完成前显示连续遮罩，就绪后同帧关闭
    r: null,
    t: Object.assign({ common: T.common }, T.result), // 结果页静态文案（含 common），供 WXML {{ t.xxx }}
    vm: null,          // 纯 ASCII 键视图模型（pension / intermediates / yearsText / 文案）
    vmYearly: [],      // 个人账户按年表视图（rateText 等中文字面量在 JS 侧预置）
    vmAnnual: [],      // #13 Z实指数年度明细账视图
    monthlyGroups: [],
    expandedYear: null,
    refDetail: null,
    formulaRefs: {},
    totalDisplay: 0,
    showIneligible: false,
    reportBusy: false,
    ui: { collapse: T.result.collapse, expand: T.result.expand } // 模板内三元文案外置，保证 {{}} 内无中文
  },

  onLoad: function () {
    var result = app.globalData.lastResult;
    if (!result) {
      // BUG-16：异常路径必须先关遮罩，避免遮罩卡死
      this.setData({ pageLoading: false });
      wx.showToast({ title: T.toast.notFound, icon: 'none' });
      return;
    }
    var it = result.intermediates;
    var pn = result.pension;

    // 延退对照表：延迟/提前方向文案在 JS 侧预置（offsetWord 为 ASCII 键）
    var sched = result.meta.retireSchedule;
    var chosenText = null;
    if (sched) {
      sched.offsetWord = sched.chosenOffsetMonths >= 0 ? T.resultEnum.delay : T.resultEnum.advance;
      var n = sched.chosenOffsetMonths === 0 ? 0
        : (sched.chosenOffsetMonths > 0 ? sched.chosenOffsetMonths : -sched.chosenOffsetMonths);
      chosenText = format(T.resultTpl.scheduleChosenText, { ym: sched.chosenYM, word: sched.offsetWord, n: n });
    }

    var vm = {
      pension: {
        basic: pn.J基础,        // J基础 基础养老金
        account: pn.J账户,      // J账户 个人账户养老金
        transitional: pn.J过渡  // J过渡 过渡性养老金
      },
      it: {
        m: it.M,
        cPing: it.C平,          // C平 计发基数
        zReal: it.Z实指数,      // Z实指数
        zDeemed: it.Z同指数,    // Z同指数
        nShould: it.N应缴,      // N应缴
        kShouldMonths: it.K应缴月,
        nRealDeemed: it.N实同,  // N实+同
        nDeemed: it.N同,        // N同
        n98: it.N实98,          // N实98
        gDeemed: it.G同,        // G同
        gReal: it.G实           // G实
      },
      rStore: buildRStoreVm(result), // #12a R储 说明（起算口径+数字）
      subsidy: buildSubsidyVm(result),
      yearsText: {
        nShould: yearsText(it.N应缴),
        nRealDeemed: yearsText(it.N实同),
        nDeemed: yearsText(it.N同),
        n98: yearsText(it.N实98)
      },
      // 分区口径说明（Bug24：全部动态绑定当前 case，无案号/他案数值）
      notes: {
        // O-1：按身份分支；窗口起止取 inputs.windowStartYM/windowEndYM（引擎当前案实算）
        nShould: buildNShouldNote(result),
        // O-2/O-3/O-4：年表卡头/勾稽/封顶全动态
        annualHead: buildAnnualHeadNote(result),
        ledgerReconcile: buildLedgerReconcileNote(result),
        cap: buildCapNote(result),
        nRealDeemed: format(T.resultTpl.nRealDeemed, {
          n: it.N实同, paid: it.actualPaidMonths, deemed: it.deemedMonths
        }),
        // O-6：baseYear/C平/退休年均绑当前案
        cPing: format(T.resultTpl.cPing, {
          v: it.C平, baseYear: result.inputs.baseYear,
          retireYear: result.inputs.retireYM.slice(0, 4)
        }),
        rBu: T.resultTpl.rBu,
        // O-7：按身份分支（31号文人员 vs 无视同普通/新人）
        gTongZero: result.inputs.doc31Eligible
          ? T.resultTpl.gTongZero31 : T.resultTpl.gTongZeroNormal,
        n98: format(T.resultTpl.n98, { n: it.N实98 })
      },
      eligibleText: result.meta.eligible ? T.resultTpl.eligibleYes : T.resultTpl.eligibleNo,
      // WXML 直接绑定的预计算整串（避免在 {{}} 内做含中文的拼接）
      metaLine: format(T.resultTpl.metaMonthsLine, {
        paid: it.actualPaidMonths, deemed: it.deemedMonths,
        total: result.meta.totalMonths, min: result.meta.minRequiredMonths
      }),
      chosenText: chosenText,
      labelCPing: 'C平（' + result.inputs.baseYear + '年度计发基数）',
      totalNote: format(T.resultTpl.totalNote, {
        basic: pn.J基础, account: pn.J账户, transitional: pn.J过渡,
        gTong: it.G同, gReal: it.G实
      }),
      footerNote: format(T.resultTpl.footerNote, { version: result.meta.policyDataVersion })
    };

    // 账户按年数据：利息/年末余额/利率及来源（FR-11 / BUG-012 / GAP-02）
    var accountByYear = {};
    var vmYearly = (result.account.yearly || []).map(function (a) {
      var view = {
        year: a.year,
        interest: a.interest,
        endBalance: a.endBalance,
        rateText: a.rate == null ? T.resultEnum.noInterest : a.rate,
        rateSource: a.rateSource
      };
      accountByYear[a.year] = {
        interest: a.interest,
        endBalance: a.endBalance,
        rateText: a.rate == null ? T.resultEnum.noInterest : (a.rate * 100).toFixed(2) + '%',
        rateSource: a.rateSource
      };
      return view;
    });

    // #13 Z实指数年度明细账（引擎产出，本层只格式化）；
    // BUG-18：用 monthlyDetails 的封顶事实给年表行打 capped 标记（精确到月）
    var cappedYearMap = {};
    result.monthlyDetails.forEach(function (d) {
      if (d.zCapped) cappedYearMap[d.ym.slice(0, 4)] = true;
    });
    var vmAnnual = buildAnnualVm(result.annualIndex);
    vmAnnual.forEach(function (row) {
      if (cappedYearMap[String(row.year)]) row.capped = true;
    });

    // 逐月明细按年分组（默认折叠，保证性能 spec NFR-05）
    var groupMap = {};
    result.monthlyDetails.forEach(function (d) {
      var y = d.ym.slice(0, 4);
      if (!groupMap[y]) groupMap[y] = { year: y, items: [], principalSum: 0 };
      groupMap[y].items.push({
        ym: d.ym,
        typeText: d.type === 'enterprise' ? T.resultEnum.typeEnterprise
          : (d.type === 'flexible' ? T.resultEnum.typeFlexible : T.resultEnum.typeGap),
        base: d.base || 0,
        c: d.cDenominator == null ? T.resultEnum.cMissing : d.cDenominator,
        cSource: d.denomSource,
        z: d.z ? d.z.toFixed(4) : '0.0000',
        zRawText: d.zRaw ? d.zRaw.toFixed(4) : '0.0000', // BUG-18：封顶前原值（供审计）
        capped: !!d.zCapped,                              // BUG-18：月指数封顶标记
        capText: d.zCapped ? T.resultEnum.capValue : T.common.dash, // ASCII 外置：封顶文案（避免 {{}} 内中文/全角）
        p8: d.principal8
      });
      groupMap[y].principalSum += d.principal8;
    });
    var groups = Object.keys(groupMap).sort().map(function (k) {
      var g = groupMap[k];
      g.principalSum = Math.round(g.principalSum * 100) / 100;
      g.account = accountByYear[k] || null;
      g.headText = format(T.resultTpl.groupHead, { year: k, n: g.items.length, sum: g.principalSum });
      return g;
    });

    // 公式溯源（BUG-002：引擎 ref 已与 policyRefs 键统一为 P02/P04）
    var refMap = {};
    result.formulaLines.forEach(function (f) { refMap[f.key] = REFS[f.ref] || REFS[f.ref.replace('-', '')]; });

    var totalDisplay = result.pension.total;

    this.setData({
      ready: true,
      r: result,
      vm: vm,
      vmYearly: vmYearly,
      vmAnnual: vmAnnual,
      monthlyGroups: groups,
      formulaRefs: refMap,
      totalDisplay: totalDisplay,
      showIneligible: result.meta.eligible === false,
      pageLoading: false // BUG-16：与业务数据同一次提交，遮罩在内容首帧同帧关闭
    });
  },

  toggleYear: function (e) {
    var y = e.currentTarget.dataset.y;
    this.setData({ expandedYear: this.data.expandedYear === y ? null : y });
  },

  showRef: function (e) {
    var id = e.currentTarget.dataset.id;
    var ref = REFS[id] || REFS[String(id).replace('-', '')];
    if (ref) this.setData({ refDetail: ref });
  },
  closeRef: function () { this.setData({ refDetail: null }); },
  noop: function () {},

  back: function () { wx.navigateBack(); },

  // E6：生成 txt 报告 → 写沙箱 → 分享到所选会话（成功/取消均正常，不影响已生成文件 OUT-003）
  onShareReport: function () {
    var self = this;
    if (this.data.reportBusy || !this.data.r) return;
    this.setData({ reportBusy: true });
    reportShare.exportAndShare('basic', this.data.r, {}).then(function (st) {
      self.setData({ reportBusy: false });
      var title;
      if (st.shared) title = T.toast.reportShared;
      else if (st.shareCancelled) title = T.toast.shareCancelled;
      else title = T.toast.reportSavedSandbox;
      wx.showToast({ title: title, icon: 'none', duration: 2200 });
    }).catch(function () {
      self.setData({ reportBusy: false });
      wx.showToast({ title: T.toast.reportFail, icon: 'none' });
    });
  },

  // E6/NFR-003：保存到电脑（仅 PC/开发工具可用）；不可用时安静降级并提示
  onSaveReportToDisk: function () {
    var self = this;
    if (this.data.reportBusy || !this.data.r) return;
    this.setData({ reportBusy: true });
    reportShare.exportAndShare('basic', this.data.r, { share: false, askSaveToDisk: true })
      .then(function (st) {
        self.setData({ reportBusy: false });
        if (st.savedToDisk) wx.showToast({ title: T.toast.savedToDisk, icon: 'none' });
        else if (!st.diskAvailable) wx.showToast({ title: T.toast.noDisk, icon: 'none' });
        else wx.showToast({ title: T.toast.saveCancelled, icon: 'none' });
      }).catch(function () {
        self.setData({ reportBusy: false });
        wx.showToast({ title: T.toast.reportFail, icon: 'none' });
      });
  },

  // FR-11 / GAP-06：导出逐月/按年明细 + #13 年度指数 CSV（写入剪贴板）
  exportCsv: function () {
    var r = this.data.r;
    if (!r) return;
    // 下列中文为 CSV 导出表头/取值（导出数据，非界面文案），按归集规则保留在业务代码
    var lines = ['年月,身份,月缴费基数,指数分母C年,分母来源,月缴费指数,个人账户8%入账'];
    r.monthlyDetails.forEach(function (d) {
      lines.push([d.ym,
        d.type === 'enterprise' ? '单位' : (d.type === 'flexible' ? '灵活就业' : '断缴'),
        d.base || 0,
        d.cDenominator == null ? '' : d.cDenominator,
        d.denomSource,
        d.z.toFixed(6),
        d.principal8].join(','));
    });
    lines.push('');
    lines.push('年度,当年本金,当年利息,年末本息余额,记账利率,利率来源');
    (r.account.yearly || []).forEach(function (a) {
      lines.push([a.year, a.principal, a.interest, a.endBalance,
        a.rate == null ? '' : a.rate, a.rateSource].join(','));
    });
    lines.push('');
    lines.push('年份n,应缴月数,实缴月数,Xn年工资,C(n-1)年分母,Z年=Σ月z/12(年值法),非整年口径,分母来源');
    (r.annualIndex || []).forEach(function (a) {
      lines.push([a.year, a.windowMonths, a.paidMonths, a.xAnnual,
        a.cPrevAnnual == null ? '' : a.cPrevAnnual,
        a.zYear == null ? '' : a.zYear,
        a.partialYear ? '是（分子仅窗口月，分母12）' : '否',
        a.denomSource].join(','));
    });
    var csv = '﻿' + lines.join('\n');
    wx.setClipboardData({
      data: csv,
      success: function () { wx.showToast({ title: T.toast.csvCopied, icon: 'none', duration: 2500 }); }
    });
  },

  onShareAppMessage: function () {
    return { title: T.common.shareTitle, path: '/pages/index/index' };
  }
});
