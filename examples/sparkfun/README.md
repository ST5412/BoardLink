# SparkFun · JP1 端点摘录

这里只保存与 JP1 直接同网的引脚事实，按 BoardLink 的 JSON 输入结构组织。没有包含设计图、布线或完整器件库。两个来源分别署名、分别沿用各自硬件许可，以下链接也用于获取固定版本的上游工程。

- [mini.json](mini.json) 来自 [Arduino Pro Mini 328](https://github.com/sparkfun/Arduino_Pro_Mini_328/tree/bcf8de441f8ebe9e21377c4a0d12794670dc2551)。原始 Arduino Mini 设计由 Team Arduino 完成，Pro Mini 设计由 SparkFun Electronics 的 Nathan Seidle 完成，Pete Lewis 修订。[CC BY-SA 3.0](https://creativecommons.org/licenses/by-sa/3.0/)。
- [ftdi.json](ftdi.json) 来自 [FTDI Basic Breakout 3.3V](https://github.com/sparkfun/FTDI_Basic_Breakout-3.3V/tree/7f19f16b62e3f3e857c6f2e4e682809e38ac6ba8)。作者为 SparkFun Electronics。[CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/)。

两个 JSON 均由 [提取脚本](../../tools/sparkfun.py) 从 .sch 映射到焊盘号，再与 .brd 核对。原始网络未调换。模拟改版仅在内存副本交换 B 侧 JP1 的 4 和 5 两脚所接网络，与上游产品版本无关。

## 从固定版本复现

下载 [Pro Mini ZIP](https://codeload.github.com/sparkfun/Arduino_Pro_Mini_328/zip/bcf8de441f8ebe9e21377c4a0d12794670dc2551) 和 [FTDI ZIP](https://codeload.github.com/sparkfun/FTDI_Basic_Breakout-3.3V/zip/7f19f16b62e3f3e857c6f2e4e682809e38ac6ba8) 到项目的 work/v011-sparkfun 目录。依次改名为 Arduino_Pro_Mini_328.zip 和 FTDI_Basic_Breakout-3.3V.zip。无需解压。使用 Python 3.9 或更高版本在项目根目录运行。

```powershell
python tools/sparkfun.py work/v011-sparkfun
```

脚本仅使用标准库，先验证四个文件的 SHA-256，再读取 .sch 的器件库映射、符号引脚和网络，独立比对 .brd 中每个 JP1 相关的焊盘。预期 A 为 5 个网络、38 个焊盘，B 为 6 个网络、21 个焊盘，两份 JSON 都应显示 verified。加上 `--out work/new-snapshots` 可另存副本到新目录。详情见[核针对照表](../../docs/V0.1.1-公开工程核针对照.md)。

## 嘉立创 EDA 接口工程

[mini.enet](mini.enet) 和 [ftdi.enet](ftdi.enet) 来自两份按上述 JSON 重建的嘉立创专业版接口原理图，分别沿用原工程资料许可。已去除本机 projectId。两个文件都只有 JP1 相关网络，未还原原图布局、封装和其余电路。工作台的三个公开示例读取这两份网表。

只核对包内文件时运行以下命令。

```powershell
node tools/check-fixture.cjs mini examples/sparkfun/mini.enet
node tools/check-fixture.cjs ftdi examples/sparkfun/ftdi.enet
```

已安装嘉立创专业版且 CLI 可用时，在项目根目录分别执行以下命令。每条命令在 work 新建一份 .eprj3 接口工程，开启临时无界面会话，导出网表并逐脚比对，最后关闭该会话。新文件的标识和时间会变化。判定比较的是位号、焊盘、引脚名和网络。

```powershell
.\tools\verify-eda.ps1 -Board mini
.\tools\verify-eda.ps1 -Board ftdi
```
