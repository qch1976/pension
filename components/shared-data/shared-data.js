// components/shared-data/shared-data.js
// Phase-1 三方案共用的「共享历史数据区（≤2026-08，只录一次，裁定 Q1）」组件。
// 关联 REQ-01-SHR-000~003。
// 复用：inputPageModel（初始/重置模型、草稿用户字段挑选）、policyData、dateUtil、retireSchedule、
//       inputValidator（与 Phase-0 buildInput 一致的校验）；不复制任何计发计算路径。
// 草稿：独立 key pension_compare_input_v1，与 Phase-0 pension_input_v1 隔离（REQ-01-SHR-003）。
var P = require('../../constants/policyData.js');
var Schedule = require('../../calculator/retireSchedule.js');
var D = require('../../calculator/dateUtil.js');
var Model = require('../../calculator/inputPageModel.js');
var V = require('../../calculator/inputValidator.js');

var DRAFT_KEY = 'pension_compare_input_v1';

Component({
  options: { styleIsolation: 'apply-shared' },
  data: Model.buildInitialData(P),

  lifetimes: {
    attached: function () {
      var saved = wx.getStorageSync(DRAFT_KEY);
      if (saved) {
        var base = Model.buildInitialData(P);
        var merged = Object.assign({}, base, Model.pickUserData(saved), { errorMsg: '' });
        // storage 迁移：旧草稿无 hasDeemed 时按非空起止派生（与 Phase-0 一致，不凭空改状态）
        if (saved.hasDeemed == null) {
          merged.hasDeemed = !!(saved.deemedStartYM || saved.deemedEndYM);
        }
        if (!merged.hasDeemed) {
          merged.deemedStartYM = '';
          merged.deemedEndYM = '';
        }
        this.setData(merged);
      }
      this.recomputeWarnings();
    }
  },

  methods: {
    // ---- 草稿（独立 key） ----
    saveDraft: function () {
      wx.setStorageSync(DRAFT_KEY, V.pickShared(this.data));
    },

    // ---- ① 基本信息 ----
    // BUG-02-0024：性别/身份/出生变化后必须通知 compare 页刷新 ctx（triggerEvent），
    // 否则页面 data.ctx 停留在导入时的兼底 male，方案卡按男性下限 2041-07 误报并阻断比较。
    setGender: function (e) { this.setData({ gender: e.currentTarget.dataset.v }, this.notifyCtxChange); },
    setFemaleType: function (e) { this.setData({ femaleType: e.currentTarget.dataset.v }, this.notifyCtxChange); },
    onBirth: function (e) { this.setData({ birthYM: e.detail.value }, this.notifyCtxChange); },
    onWorkStart: function (e) { this.setData({ workStartYM: e.detail.value }); },

    // ---- ② 视同 ----
    setHasDeemed: function (e) {
      var has = e.currentTarget.dataset.v === 'yes';
      if (has) this.setData({ hasDeemed: true });
      else this.setData({ hasDeemed: false, deemedStartYM: '', deemedEndYM: '' });
    },
    onDeemedStart: function (e) { this.setData({ deemedStartYM: e.detail.value }); },
    onDeemedEnd: function (e) { this.setData({ deemedEndYM: e.detail.value }); },

    // ---- ③ 缴费记录：模式/月段/年度 ----
    // REQ-02-IN-006 task-117（spec §10.3a (9)）：比较页复用本组件，切模式必须与基本页
    // pages/index 同源双向投影（inputPageModel.entryModeSwitchPatch 为唯一出口）。
    setEntryMode: function (e) {
      var target = e.currentTarget.dataset.v;
      if (target === this.data.entryMode) return;
      var self = this;
      var patch = Model.entryModeSwitchPatch(this.data, target, { withZ: false });
      this.setData(patch, function () {
        self.recomputeWarnings();
        // 历史末月可能随投影恢复的段变化，通知页面重刷 ctx/方案卡缺省起始月。
        self.notifyCtxChange();
        try { self.saveDraft(); } catch (err) {}
      });
    },
    setSegType: function (e) {
      var i = e.currentTarget.dataset.i;
      this.setData({ ['segments[' + i + '].type']: e.currentTarget.dataset.v }, this.recomputeWarnings);
    },
    onSegDate: function (e) {
      var i = e.currentTarget.dataset.i, k = e.currentTarget.dataset.k;
      var self = this;
      this.setData({ ['segments[' + i + '].' + k]: e.detail.value }, function () { self.recomputeWarnings(); self.notifyCtxChange(); });
    },
    onSegBase: function (e) {
      var i = e.currentTarget.dataset.i;
      this.setData({ ['segments[' + i + '].baseMonthly']: e.detail.value }, this.recomputeWarnings);
    },
    addSegment: function () {
      var list = this.data.segments.concat([{ type: 'enterprise', startYM: '2000-01', endYM: '2000-12', baseMonthly: '' }]);
      this.setData({ segments: list }, this.notifyCtxChange);
    },
    delSegment: function (e) {
      var list = this.data.segments.slice();
      list.splice(e.currentTarget.dataset.i, 1);
      var self = this;
      this.setData({ segments: list }, function () { self.recomputeWarnings(); self.notifyCtxChange(); });
    },
    copyLastSegment: function () {
      var list = this.data.segments;
      if (!list.length) { this.addSegment(); return; }
      var last = list[list.length - 1];
      var ns = D.toIndex(last.startYM) + 12, ne = D.toIndex(last.endYM) + 12;
      list = list.concat([{ type: last.type, startYM: D.toYM(ns), endYM: D.toYM(ne), baseMonthly: last.baseMonthly }]);
      var self = this;
      this.setData({ segments: list }, function () { self.recomputeWarnings(); self.notifyCtxChange(); });
      wx.showToast({ title: '已复制一段（起止+12个月）', icon: 'none' });
    },

    addYearRow: function () {
      var rows = this.data.yearRows;
      var nextYear = rows.length ? String(+rows[rows.length - 1].year + 1) : String(new Date().getFullYear() - 1);
      rows = rows.concat([{ year: nextYear, startMonth: '1', type: 'enterprise', annualBase: '', months: '12' }]);
      this.setData({ yearRows: rows }, this.notifyCtxChange);
    },
    delYearRow: function (e) {
      var rows = this.data.yearRows.slice();
      rows.splice(e.currentTarget.dataset.i, 1);
      this.setData({ yearRows: rows }, this.notifyCtxChange);
    },
    setYearRowType: function (e) {
      var i = e.currentTarget.dataset.i;
      this.setData({ ['yearRows[' + i + '].type']: e.currentTarget.dataset.v }, this.recomputeWarnings);
    },
    onYearRow: function (e) {
      var i = e.currentTarget.dataset.i, k = e.currentTarget.dataset.k;
      // REQ-02-IN-006 task-117：与基本页一致，用完整行对象整体替换（不依赖路径 setData 合并语义）；
      // 手改年份/起始月/月数后月→年投影的 monthsMask 不再可靠，清掩码回到连续语义。
      var cur = (this.data.yearRows || [])[i] || {};
      var next = Object.assign({}, cur);
      next[k] = e.detail.value;
      if (k === 'year' || k === 'startMonth' || k === 'months') {
        delete next.monthsMask;
        next.mixedYear = false;
      }
      var patch = {};
      patch['yearRows[' + i + ']'] = next;
      this.setData(patch, this.notifyCtxChange);
    },

    // ---- ④ 账户 / 31号文 ----
    onManualBalance: function (e) { this.setData({ accountBalanceManual: e.detail.value }); },
    onManualBalanceYM: function (e) { this.setData({ manualBalanceYM: e.detail.value }); },
    // BUG-02-0005（Q1=B）：共享区单一记账年利率（三方案共用），缺省 1.5%
    onFutureRate: function (e) { this.setData({ futureMonthlyRatePct: e.detail.value }); },
    setDoc31: function (e) { this.setData({ doc31Eligible: e.currentTarget.dataset.v === 'yes' }); },
    onDoc31Transfer: function (e) { this.setData({ doc31TransferYM: e.detail.value }); },
    onEnterpriseInsured: function (e) { this.setData({ enterpriseInsuredYM: e.detail.value }); },
    onSubsidyExcluded: function (e) { this.setData({ subsidyExcludedText: e.detail.value }); },

    // ---- ⑤ C平 / 缺口年度 ----
    onBaseYearChange: function (e) { this.setData({ baseYearIndex: +e.detail.value }); },
    onCPing: function (e) { this.setData({ cPingOverride: e.detail.value }); },
    onCustomCYear: function (e) { this.setData({ customCYearText: e.detail.value }); },

    // ---- E-05 越界提示 ----
    recomputeWarnings: function () {
      try {
        var w = this.data.entryMode === 'year'
          ? V.collectYearRowWarnings(P, this.data.yearRows)
          : V.collectBoundWarnings(P, this.data.segments);
        this.setData({ boundWarnings: w });
      } catch (e) {}
    },

    // ---- 对外：保存草稿 ----
    persist: function () { this.saveDraft(); },

    // ---- 对外：构造并校验共享引擎输入（规则同 Phase-0 buildInput + ≤2026-08 边界） ----
    // 返回 { ok, input } 或 { ok:false, error }，供 compare 页 / D4 调用。
    buildValidatedInput: function () {
      try {
        this.saveDraft();
        var input = V.buildSharedInput(P, D, this.data);
        if (!input.segments.length && input.accountBalanceManual == null) {
          return { ok: false, error: '请至少录入一段实际缴费基数，或直接填写个人账户累计储存额' };
        }
        return { ok: true, input: input };
      } catch (e) {
        return { ok: false, error: e.message };
      }
    },

    // ---- 对外：读取共享上下文（性别/女性身份/出生/历史末月），供方案卡确定退休区间与缴费起始月缺省 ----
    getContext: function () {
      var d = this.data;
      return {
        gender: d.gender,
        femaleType: d.femaleType,
        birthYM: d.birthYM,
        historyEndYM: this.getHistoryEndYM()
      };
    },

    // ---- 对外：读取历史缴费记录最后缴费月（供方案卡缺省缴费起始月=末月+1） ----
    getHistoryEndYM: function () {
      var D2 = D;
      var raw = this.data.entryMode === 'year'
        ? V.expandYearRows(D2, this.data.yearRows)
        : this.data.segments;
      var last = '';
      (raw || []).forEach(function (s) {
        if (s && s.endYM && s.endYM > last) last = s.endYM;
      });
      return last;
    },

    // BUG-02-0024：共享上下文（性别/身份/出生/历史末月）变化后主动通知页面，
    // 页面据此 setData ctx 绑定给方案卡（替代只在 onReady/onShow/文件导入时同步的旧路径）。
    notifyCtxChange: function () {
      this.triggerEvent('contextchange', { ctx: this.getContext() });
    },

    // ---- 对外：读取已持久化的共享草稿（独立 key），供三方案一致引用 ----
    readDraft: function () {
      return wx.getStorageSync(DRAFT_KEY);
    },

    // ---- E4：文件导入 common 后回填同一套共享表单（只覆盖出现的键） ----
    applyPrefill: function (pageData) {
      var base = Model.buildInitialData(P);
      var patch = {};
      Object.keys(pageData || {}).forEach(function (k) {
        // 只接受页面模型已有键，避免注入静态/未知字段
        if (Object.prototype.hasOwnProperty.call(base, k)) patch[k] = pageData[k];
      });
      // BUG-02-0018/0019：.txt 普遍不带性别字段，pageData 的 male/worker 只是兼底默认值，
      // 不得用空值或兼底值覆盖用户在界面上已选的性别（否则女/女干部会被导航回男性口径）。
      if (!pageData || pageData.genderFromFile === false) delete patch.gender;
      if (!pageData || pageData.femaleTypeFromFile === false) delete patch.femaleType;
      delete patch.genderFromFile;
      delete patch.femaleTypeFromFile;
      // 共享区不承载方案级 retire/future 利率差异项，剔除
      delete patch.retireYM;
      var self = this;
      // REQ-02-IN-006 task-117：文件导入后按导入的 entryMode 做同源投影，
      // 确保月度模式不残留旧占位段（与 pages/index.applyImportResult 同口径）。
      var modeAfter = patch.entryMode || this.data.entryMode || 'year';
      var postPatch = null;
      if (modeAfter === 'month') {
        var yrSrc = patch.yearRows || this.data.yearRows;
        if (patch.yearRows || this.data.entryMode !== 'month') {
          postPatch = Model.entryModeSwitchPatch(
            { yearRows: yrSrc }, 'month', { withZ: false });
          delete postPatch.entryMode;
        }
      } else if (patch.segments && !patch.yearRows) {
        // 文件给的是月段而当前处于年度模式：反向归并出年行，避免年视图空白。
        postPatch = Model.entryModeSwitchPatch(
          { segments: patch.segments }, 'year', { withZ: false });
        delete postPatch.entryMode;
      }
      this.setData(patch, function () {
        if (postPatch) self.setData(postPatch, function () { self.recomputeWarnings(); self.notifyCtxChange(); });
        else { self.recomputeWarnings(); self.notifyCtxChange(); }
      });
      try { this.saveDraft(); } catch (e) {}
    },

    // BUG-02-0024：清空后同样通知页面刷新 ctx，避免性别/出生清空后方案卡仍按旧 ctx 校验
    clearShared: function () {
      var self = this;
      this.setData(Model.buildResetData(P), function () { self.recomputeWarnings(); self.notifyCtxChange(); });
      try { wx.removeStorageSync(DRAFT_KEY); } catch (e) {}
    }
  }
});
