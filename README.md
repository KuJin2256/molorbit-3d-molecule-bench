# MolOrbit 3D — 多构象有机与生物分子三维空间解析实验室

> **B1 Visual Coding 3D 场景 · 分子结构 · 专家（Order `#13032`）**  
> 100% 原创、全离线可运行、四件套齐全、三维二元可验证基准题。

## 仓库四件套结构

```text
.
├── 01_prompt/                      # 三轮真实渐进式委托需求
│   ├── round1_molecular_topology.md
│   ├── round2_modes_cloud_vibration.md
│   └── round3_measurement_probe_polish.md
├── 02_inputs/                      # 原创输入素材（SVG 构图规范 + 4 分子精确坐标）
│   ├── mol_spec.svg
│   └── molecules.json
├── 03_reference_solution/          # Three.js + Vite 全离线 3D 分子交互实验室
│   ├── index.html
│   ├── package.json
│   ├── package-lock.json
│   ├── vite.config.js
│   ├── README.md
│   └── src/
│       ├── core/chem_math.js       # 零 DOM 纯化学几何数学核
│       ├── data/molecules.json     # 与 02_inputs/molecules.json 字节完全一致
│       ├── scene/mol_builder.js    # CPK 原子球、多键型正交基、电子云与简正振动
│       ├── scene/stage.js          # 工作室 PBR 照明、Raycasting 测量仪与 2D 标注
│       ├── ui/panel.js             # 1280×720 零溢出实验台界面
│       ├── styles.css
│       └── main.js                 # 状态协调与只读 window.__MOL_LAB__ 探针
├── 04_rubric/                      # 三维二元 Rubric 与全自动可复现验收套件
│   ├── package.json
│   ├── package-lock.json
│   ├── rubric.json
│   ├── rubric.md
│   ├── verify_rubric.mjs           # 纯化学几何与拓扑单测
│   ├── verify_ui.mjs               # Playwright SwiftShader WebGL E2E 实测
│   ├── check_scope_and_manifest.mjs# 合规、去重与 SHA-256 指纹核验
│   └── evidence/                   # 实测 JSON 报告与 4 张实拍 PNG 截图
├── metadata.json
├── ATTRIBUTION_AND_RIGHTS.md
├── THIRD_PARTY_NOTICES.md
├── UNIQUENESS_AND_SCOPE_CHECK.md
├── manifest.sha256
├── LICENSE
└── .gitignore
```

## 核心特性
- **4 套精确三维笛卡尔坐标分子**：咖啡因（`C8H10N4O2`）、阿司匹林（`C9H8O4`，含真实 74° 立体扭转酯基）、苯环共轭体系（`C6H6`，严格 `C-C = 1.397 Å`、`120.00°`）、A-T 碱基对（`C10H11N7O2`，含 2 条沃森-克里克氢键 `2.900 Å` 与 `2.850 Å`）。
- **多键型 3D 正交基建模**：双色单键、平面内平行双键、外实内虚芳香共轭键、青金色发光虚线氢键。
- **三模态展示与动力学**：球棍模型（Ball & Stick）、空间填充（CPK 范德华半径）、骨架线框（Wireframe），支持半透明电负性电子云包络、连续谐振简正热振动及 CPK 元素高亮过滤。
- **交互式三维几何测量仪**：Raycasting 点选 2 原子实时输出欧氏键长（`Å`）与 3D 虚线标注，点选 3 原子输出三维键角（`°`）与夹角弧线。

## 干净环境一键复现与验收命令

前置环境：Node.js `>= 20`、npm `>= 10`（全离线运行，无需 GPU 或外部 API）。

```bash
# 1. 校验项目作用域、零密钥泄露与全仓库 SHA-256 指纹（mismatched === 0）
node 04_rubric/check_scope_and_manifest.mjs

# 2. 安装依赖、生产构建并运行化学几何纯数学单测（failed === 0）
cd 03_reference_solution && npm ci && npm run build && node ../04_rubric/verify_rubric.mjs

# 3. 运行 Playwright SwiftShader 无头 WebGL E2E 验收并产出 4 张实拍截图（failed === 0）
cd ../04_rubric && npm ci && npm run verify:ui
```

本地交互试玩：
```bash
cd 03_reference_solution && npm run preview
```
