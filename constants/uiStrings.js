// constants/uiStrings.js
// 界面文案唯一数据源（Single Source of Truth）。
// 规则：
//  - 只有“会输出到界面”的字符串才放这里；注释、内部日志、CSV 导出表头不放。
//  - .js 直接 require 本文件；含变量的文案用 ui-format.format(tpl, vars) 拼好再 setData。
//  - .wxml 不能 require，由页面/组件 JS 把所需命名空间挂到 data.t，模板用 {{ t.key }}。
//  - 本试点仅覆盖 pages/result；其余页面后续按域追加同层 key。
var T = {
  common: {
    dot: '·',
    dash: '—',
    officialTag: '官方',
    shareTitle: '北京市企业职工养老金测算器'
  },

  toast: {
    notFound: '未找到测算结果，请返回重新测算',
    reportShared: '已分享，报告也已存沙箱',
    shareCancelled: '已取消分享，报告已存沙箱',
    reportSavedSandbox: '报告已存沙箱',
    reportFail: '报告生成失败，请重试',
    savedToDisk: '已保存到电脑',
    noDisk: '当前环境不支持存电脑，已存沙箱',
    saveCancelled: '已取消，报告仍存沙箱',
    csvCopied: 'CSV已复制，可粘贴到Excel/微信'
  },

  // 结果页 JS 侧枚举/短词
  resultEnum: {
    srcOfficial: '官方',
    srcAssumed: '预估',
    srcCustom: '手录',
    srcMissing: '缺分母',
    srcMixed: '混合',
    noInterest: '不计息',
    typeEnterprise: '单位',
    typeFlexible: '灵活',
    typeGap: '断缴',
    cMissing: '缺',
    delay: '延迟',
    advance: '提前',
    capValue: '3.0'
  },

  // 结果页 WXML 静态文案（挂到 data.t = T.result）
  result: {
    // 计算遮罩
    maskCalc: '计算中…',
    maskSub: '正在本地测算，请稍候',

    // 资格卡
    retireAge: '退休年龄',
    yearsOld: '岁',
    monthCountM: '计发月数 M=',
    // 延迟退休对照
    scheduleTitle: '法定退休年龄对照（P-05）',
    scheduleStatutory: '对照表法定退休年月',
    scheduleChosen: '本次拟退休年月',
    scheduleFlexible: '弹性退休允许区间',
    scheduleMuted: '依据全国人大常委会《关于实施渐进式延迟法定退休年龄的决定》（2025-01-01施行）：男/原55岁女职工每4个月延1个月、原50岁女职工每2个月延1个月；弹性提前/延迟各不超过3年，提前不低于原法定年龄。M 按本次实际退休年龄（满整岁）取计发月数表。',

    // 总额卡
    totalFirstMonth: '退休首月基本养老金（元/月）',
    totalBasic: '基础养老金 J基础',
    totalAccount: '个人账户养老金 J账户',
    totalTransitional: '过渡性养老金 J过渡',

    // 中间变量卡
    midTitle: '中间变量（精确到月）',
    lblZReal: 'Z实指数',
    lblZDeemed: 'Z同指数',
    lblNShould: 'N应缴（Z实分母口径）',
    lblNRealDeemed: 'N实同（基础养老金年限）',
    lblNTong: 'N同（1992-09前视同）',
    lblN98: 'N实98（连续工龄口径）',
    lblRStore: 'R储（个人账户累计储存额）',
    lblRBu: 'R补（Z补贴·虚拟计发额）',
    lblGTong: 'G同',
    lblGReal: 'G实',
    tagOfficialP10: '官方 P10',
    tagP03: '29号文 P03',
    tagOfficialP02: '官方 P02',
    tagOfficialP04: '官方 P04',
    tagP13: '31号文 P13',
    tagOfficialP12: '官方 P12',
    tierRow: '档 {rate}：{months}个月，月模拟额合计 ¥{sum}，分档值 ¥{bracket}',

    // 公式溯源卡
    formulaTitle: '计算步骤与政策引用（点标签查文号/原文）',

    // 灵活就业卡
    flexTitle: '灵活就业段信息（不进入计发公式，仅成本提示）',
    flexMonths: '灵活就业月数',
    flexMonthUnit: '月',
    flexCost: '累计缴费成本（按20%）',
    flexRatio: '其中入账比例',
    flexRatioText: '8% 入个人账户',

    // 个人账户按年卡
    acctTitle: '个人账户按年记账（当年利息 / 年末本息余额）',
    thYear: '年度',
    thInterest: '当年利息',
    thEndBalance: '年末本息余额',
    thRate: '记账利率',
    tagFixed: '固定',
    tagPending: '待官方核实',
    tagMonthly: '月滚工程',
    acctWarn: '· 标【待官方核实】年度为人社部尚未公布记账利率，采用预估利率（工程假设）；2022年网络另有6.12%版本，本规格采官方公布4.12%（待确认 T-03）；2025年利率2.62%为媒体口径，待官方发布（待确认 T-04）。',

    // Z实指数年度明细账
    annualTitle: 'Z实指数 年度明细账（Xn / C(n−1)）',
    thYear2: '年份',
    thShould: '应缴月',
    thPaid: '实缴月',
    thX: 'Xn(元/年)',
    thC: 'C(n−1)(元/年)',
    thZ: 'Z年指数',
    thKoujing: '口径',
    thSource: '来源',
    cap3: '封顶3.0',
    yearValue: '年值',
    srcAssumedTag: '预估',
    srcCustomTag: '手录',
    srcMissingTag: '缺分母',

    // 逐月明细卡
    monthlyTitle: '逐月缴费/指数/入账明细（按年展开，含当年利息与年末余额）',
    collapse: '收起 ▲',
    expand: '展开 ▼',
    yearInterest: '当年利息：',
    endBalance: '年末本息余额：',
    rateLabel: '利率：',
    thYm: '年月',
    thType: '身份',
    thBase: '基数',
    thCYear: 'C年',
    thZMonth: '月指数',
    thCap: '封顶',
    thP8: '8%入账',
    rawPrefix: '原',
    csvBtn: '导出明细 CSV（复制到剪贴板，可粘贴 Excel/微信）',

    // 假设提示卡
    warnTitle: '数据提示与假设说明',

    // 底部操作
    btnShareTxt: '导出 txt 报告并分享到微信',
    btnSavePc: '保存报告到电脑（PC/开发工具）',
    btnShareFriend: '分享给朋友',
    btnBack: '返回修改',

    // 空态
    emptyTitle: '未找到测算结果',
    emptyHint: '请返回首页完成录入并点击“开始测算”。',
    btnBackHome: '返回首页',

    // 政策引用弹窗
    modalDocNo: '文号：',
    modalClause: '条款：',
    modalEffective: '生效：',
    modalUrl: 'URL：',
    btnGotIt: '知道了'
  },

  // 结果页含变量文案（JS 用 format 渲染）；长政策说明也在此，与 policyData/policyRefs 同属 constants
  resultTpl: {
    metaMonthsLine: '实缴{paid}月 + 视同{deemed}月 = {total}月；最低要求 {min}月',
    scheduleChosenText: '{ym}（{word} {n} 个月）',
    totalNote: '总额 = J基础 + J账户 + J过渡 = {basic} + {account} + {transitional}；过渡性养老金 = G同(¥{gTong}) + G实(¥{gReal})，仅中人享有；J账户 对31号文人员已按（R储+R补）÷M 计入（见下）。',
    footerNote: '政策参数版本：{version}；数据来源见各引用标签（官方/工程假设/待确认三级标注）。测算结果仅供参考，以北京市社保经办机构核定为准。',
    groupHead: '{year} 年（{n}个月，入账合计¥{sum}）',

    eligibleYes: '符合按月领取条件（具体以经办核定为准）',
    eligibleNo: '⚠ 不满足按月领取最低年限条件，以下仅为数学测算值',

    partialYearItem: '{year}年{months}个月',
    partialFullYear: '各窗口年均为整年12个月',

    rStoreFuture: 'R储 对应官方「个人账户累计储存额」（京劳社养发〔2007〕21号文）。本结果以您录入的真实余额 {anchor} 元（{anchorYM} 末）为起点，不再拆分其中历史本金与利息、也不重复计算；其后 {fromYM}~{toYM}（{months}个月）按月滚动：新增本金（月基数×8%）{principal} 元 + 记账利息（年利率 {ratePct}% 折月复利，工程口径【预估】）{interest} 元。故 R储 = {anchor} + {principal} + {interest} = {total} 元。',
    rStoreStatic: 'R储 对应官方「个人账户累计储存额」（京劳社养发〔2007〕21号文）。本次直接采用您录入的账户余额 {total} 元，未做未来段滚动，故不再单列本金与利息。',
    rStoreReconstruct: 'R储 对应官方「个人账户累计储存额」（京劳社养发〔2007〕21号文）。本结果由缴费明细按历史记账利率重建：累计本金 {principal} 元 + 记账利息 {interest} 元 = {total} 元（自最早缴费月起算，node 交叉验证路径）。',

    nShouldHead: 'N应缴={n}（{months}个月）：Z实指数分母口径（29号文第16条，窗口 {start}~{end}，含断缴月）。',
    nShouldTail31: '31号文人员自企业批准参保月 {start} 起。',
    nShouldTailNormal: '普通参保人员自参加工作月 {start} 起（窗口起点=max(1992-10, 参加工作月)）。',

    annualHead: '逐年列出实际缴费工资 Xn、上一年本市职工月平均工资折算的年分母 C(n−1) 及缴费工资指数 Z年。Z年 = Xn ÷ C年 = 当年各月（已按300%封顶）缴费指数之和 ÷ 12；窗口外月份为0，故非整年（{partial}）按全年12个月分母折算为年值，各窗口年（共 {count} 个）Z年可直接相加。无缴费年指数为0；分母缺失（1992~1995口径缺口）显示“—”，可在首页「缺口年度C年手工录入」补录。2026年 C=12116 元/月（官方全口径值），2027年起沿用 12116 为工程假设【待官方核实】。',
    ledger: '勾稽（官方字面口径）：Z年=Σ月z/12=Xn/C年（C年=12×C月）；Σ({count}个窗口年 Xn/Cn−1) ÷ N应缴({nShould}) = Z实指数；本案 {sumZ}÷{nShould}={zReal}。',
    capHead: '封顶口径：月指数已按缴费基数300%上限在月指数层封顶 z月=min(3, B月/C月)，依据《北京市基本养老保险规定》（政府令183号）第十二条及国办发〔2019〕13号第三条；“月指数封顶”为与基数上限对齐的工程口径（官方未逐字写指数封顶），封顶前原值见逐月明细。',
    capNone: '本案无触发月层封顶的月份；Z实指数封顶前后均为 {zReal}。',
    capSome: '本案 {yearText} 被封顶；Z实指数 封顶前 {preZ} → 封顶后 {zReal}。',
    capYearItem: '{year}年{months}个月',

    nRealDeemed: 'N实同={n}：基础养老金计发年限（实缴{paid}月+认定视同{deemed}月），与N应缴是两个并存口径。',
    cPing: 'C平={v}：按{baseYear}年度计发口径，当事人{retireYear}年退休，实际计发基数以官方公布为准。',
    rBu: 'R补=Z补贴为虚拟计发额，不计入账户实际余额（31号文第二条(三)）。',
    gTongZero31: 'G同=0：无1992-09（含）以前连续工龄；认定的视同月均为1992-10后连续工龄，按31号文进G实/R补。',
    gTongZeroNormal: 'G同=0：无视同缴费年限（N同=0）。',
    n98: 'N实98={n}：1992-10~1998-06连续工龄（含视同/实际缴费，31号口径），进G实。',

    notIncludedNote: 'Z补贴 为虚拟计发额度，只用于 J账户=(R储+R补)÷M，不计入个人账户实际储存额、继承额与账户冲抵（31号文第二条(三)）。',
    subsidyNotClaimed: '不适用（非京劳社养发〔2007〕31号第一条人员），R补=0，J账户=R储÷M',
    subsidyStatus: '适用，已计入 J账户：J账户=（R储 {rStore} + R补 {subsidy}）÷ M({m})',
    subsidyDetail: '未建账模拟期间 {period} 共 {monthCount} 个月{excluded}，分档模拟额合计 {bracketSum} 元 × 参保后Z实指数 {zReal} = {subsidy} 元',
    subsidyExcludedPart: '（已扣除一次性补贴年限 {months} 个月）',
    subsidyZero: '已申报31号文人员身份，但本次 R补=0：{reason}',
    subsidyFallbackReason: '不满足计发条件'
  }
};

if (typeof module !== 'undefined' && module.exports) {
  module.exports = T;
}
