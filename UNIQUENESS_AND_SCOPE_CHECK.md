# 场景匹配与零跨单复用核查说明（Uniqueness & Scope Check）

## 1. 题目定位与场景对齐
- **订单编号**：`#13032`（任务编号 `#04021`）
- **赛道与题型**：`B1 Visual Coding 3D 场景 · 分子结构 · 专家`
- **选题名称**：《MolOrbit 3D：多构象有机与生物分子三维空间解析实验室》
- **核心复杂度**：精确三维笛卡尔化学几何（苯环 `1.397 Å / 120.00°`、阿司匹林 `74°` 立体扭转酯基、A-T 碱基对 2 条 `2.85–2.90 Å` 沃森-克里克氢键）、正交基多键型建模、CPK 范德华空间填充切换、电子云外包络、谐振热振动及 Raycasting 键长/键角测量仪。

## 2. 零跨单复用承诺（`zero_cross_order_reuse: true`）
本仓库专属 `#13032`，与作者过往任何交付项目（包括消费电子音箱展台 `#12809` 或网页节奏音游 `#10134`）保持 **100% 物理与代码隔离**：
- 零共享业务代码、零复用 3D 场景构建器、零复用着色/贴图资产、零复用 UI 模板与提示词文案；
- 独立的数据模型（`molecules.json`）、独立的计算化学数学内核（`chem_math.js`）、独立的只读探针命名空间（`window.__MOL_LAB__`）与独立的评测脚本。

## 3. 自动化核验闭环
运行 `node 04_rubric/check_scope_and_manifest.mjs` 自动校验：
1. `metadata.json` 中 `problem_id === 13032` 且 `zero_cross_order_reuse === true`；
2. `01_prompt/`、`02_inputs/`、`03_reference_solution/`、`04_rubric/` 四目录齐全；
3. 全仓库文本零密钥/令牌模式泄露；
4. 全部受控文件与 `manifest.sha256` 哈希逐一比对 `mismatched === 0`。
