# task-114 双门禁实测报告（D3 重排：IN-006 规格细化 + IN-007 作废 + 删 GT-4034）

- 执行人：architect worker2
- 时间：2026-12-04
- 仓库：dev box 权威仓 `C:\Users\Administrator\Desktop\Wechat projects\pension`
- 基线 HEAD：`99c364a`（worker3 task-97 之后），本次仅文档、本地 commit、**不 push**
- 被测文档：`docs/specifications/specification-phase2.md`、`docs/requirement_coverage/phase2-final-coverage-matrix.md`

## 改动范围（仅文档）
1. spec §10.3a 重写 REQ-02-IN-006 年↔月双向转换算法（canonical 数据模型、年→月÷实际 k、月→年自然年×身份归并、幂等、边界、与 IN-008 衔接、开放点 O-1/O-2）。
2. REQ-02-IN-007 作废标注：需求总表 L96 brief 追加作废语、§10.3b 顶部作废横幅（原文保留）、§11.0 索引、§11.1 owner 表、42 行 REQ 叙述（41 有效 + 1 作废）。
3. 矩阵删除 TST-02-GT-4034 整行（85→84 行）；GT-4033 行保留并按新 §10.3a 更新 requirement/testcase brief 与 script 描述，**result/bug 维持项目主手改 `-`/`-` 未动**。

## matrix-gate（改后实测）
```
MATRIX GATE: PASS  2026-12-04T08:26:38.294Z
spec (baseline)=docs\requirement_coverage\phase2-final-coverage-matrix.md
REQ index=0  final rows=84  unique TST=84  initial matrix=absent
```
- final rows 由基线 85 → **84**（删 GT-4034），unique TST=84。
- GT-4033 result=`-`、bug=`-` 被门禁接受（暂停的 tester task-98 GUI 验收后再转 PASS；本次不为凑绿改结果）。
- WARNINGS 仅 3 条既有项（UT-1015/1016 历史一脚本多用例 folder 名；architect initial matrix 缺省跳过覆盖完整性），均非本次引入。

## bug-gate（改后实测）
```
BUG GATE: PASS  2026-12-04T08:26:38.393Z
tickets=21  status tally=closed:18  cnn:1  fcp:2
```
- BUG-02-0020/0021 维持 **fcp:2** 终态；删除 GT-4034 矩阵行后，bug-gate 只校验矩阵实际引用的 bug，**BUG-02-0021 fcp 终态不受影响**。
- 未改动 `docs/bugs/Customer-Bug-List.md`（0020/0021 零动作，红线遵守）。

## 独立 node 反证（规格算法依据，非引用上游回显）
`temp/probe114.js` 独立 require `calculator/inputPageModel.js`，10 项断言全 PASS：
- 年→月 ÷实际 k：2027 年 218088、k=6 ⇒ 月基数 36348（非 ÷12）；旧手工无掩码自 startMonth 连续 k 月可跨年。
- 月→年：不连续同年合并 k=去重月数、年基数=Σ(月基数×月数)；跨年月段拆两年（2025:2/2026:2）。
- 混合身份同年拆 2 行均 mixedYear=true；重叠月后段覆盖（annual=12000）。
- 幂等：月→年掩码稳定、年(掩码)→月→年掩码与年基数逐位保持。
（探针属 temp/，不提交。）

## 结论
双门禁 PASS；红线全部遵守（不动产品码、不动 Customer-Bug-List.md、不 push、不覆盖项目主矩阵手改、不 commit temp/）。本提交为**草案**，待 Manager 复核后报项目主批准；开放点 O-1（混合身份年视图表达）、O-2（GT-4034 占位目录去留）需项目主裁定。
