# MoView 浏览器回归测试

这里的脚本用真实 Chrome 打开 `../mol3d/index.html`，验证 JavaScript 单元测试覆盖不到的三维查看器、可点击界面、键盘操作和响应式布局。脚本路径是相对定位的，整个交接包解压到哪里都能运行。

## 准备

- Node.js ≥ 20（本次打包用 Node 24 验证）。
- 已安装 Google Chrome。Windows 默认安装位置会自动查找；其他位置或其他系统请先设置 `CHROME_PATH` 指向可执行文件。
- 在本目录运行一次 `npm install`（只会安装 `playwright-core`，不会下载浏览器，因为直接使用本机 Chrome）。

Windows PowerShell：

```powershell
cd browser-tests
npm install
npm test
```

若 Chrome 不在默认位置：

```powershell
$env:CHROME_PATH = 'D:\Apps\Google\Chrome\Application\chrome.exe'
npm test
```

也可以分别运行某一项，例如 `node test-week17.mjs`。截图会写入本目录的 `artifacts/`（该目录是运行产物，不属于交接源文件）。

## 各项测试

| 命令 | 覆盖内容 |
| --- | --- |
| `node test-week17.mjs` | 方程式的三段式 / 键贴合、阶段快捷键、点击/键盘追踪原子、0.5× 慢放、切换反应清空状态等；使用可暂停的浏览器时钟，当前共 24 项断言，并保存追踪截图 |
| `node test-playback.mjs` | 播放、暂停、继续、重播、循环停顿与切换反应不残留定时器，共 12 项断言；使用可控时钟避免无 GPU 环境节流 `requestAnimationFrame` |
| `node test-labs.mjs` | 较完整地走查 LAB 01（3D 画布指针选原子、元素批量选、高亮、剩余骨架预览）与 LAB 02（切换全部内置反应、列表键盘方向键）；需要软件 WebGL，耗时相对较长 |
| `node state-check.mjs` | 对 LAB 01 的五个内置分子分别检查去掉全部氢后的剩余骨架与计数，并在离线模式下查询 C2H6O / C6H12O6 的候选数量 |
| `node responsive-check.mjs` | 390 / 768 / 1440 px 三档视口的横向溢出、控件文字裁切、方程式舞台适配、页面脚本错误 |

## 改功能后哪些断言可能要同步

- 增删内置反应后：更新 `mol3d/tools/validate.mjs` 里“期望 7 个内置反应”的检查，以及 `test-labs.mjs`、`test-week17.mjs` 中写死的列表长度 / `data-eq` 编号。
- 改变三段式边界（目前 0–22% / 22–78% / 78–100%）：同步更新 `mol3d/tools/test-animation.mjs`、`test-week17.mjs` 的 11% / 22% / 50% / 78% / 89% 等取样断言，以及 `mol3d/README.md` 的说明。
- 改变按钮文字（例如“慢放 0.5×”“重播”）：同步更新测试中的文本断言。

这些测试不替代 `mol3d/tools/validate.mjs`（数据与 DOM 引用校验）和 `mol3d/tools/test-animation.mjs`（纯逻辑逐帧 7007 帧检查），三者一起构成完整回归。

本次打包在解压目录的副本上逐项验证：`test-week17.mjs` 24/24、`test-playback.mjs` 12/12、`test-labs.mjs` 32/32，`state-check.mjs` 与 `responsive-check.mjs` 通过，页面错误均为 0。测试截图只写入本目录的 `artifacts/`，不会修改网站源文件。
