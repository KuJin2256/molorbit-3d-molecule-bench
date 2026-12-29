# 第三方开源组件许可证清单（Third-Party Notices）

本仓库仅引入以下经核验的宽松开源（Permissive Open Source）npm 依赖，全部兼容 MIT 分发及 AI 训练/评测/改写授权，零 GPL/AGPL/专有商业组件：

| 所属目录 | 包名 | 锁定版本范围 | 许可证 | 用途说明 |
| :--- | :--- | :--- | :--- | :--- |
| `03_reference_solution` | `three` | `^0.172.0` | MIT | WebGL 3D 分子几何渲染、PBR 材质、OrbitControls 与 Raycasting 拾取 |
| `03_reference_solution` | `vite` | `^6.0.0` | MIT | 前端离线构建打包与本地预览服务器（开发依赖） |
| `04_rubric` | `playwright` | `^1.50.0` | Apache-2.0 | SwiftShader 无头 WebGL 自动化 UI 交互验证与截图采样（仅测试目录） |

完整传递依赖树与锁定版本哈希请见 `03_reference_solution/package-lock.json` 与 `04_rubric/package-lock.json`。
