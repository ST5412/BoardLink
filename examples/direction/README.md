# 方向核对案例

两个文件仅摘录核对所需的针脚、网络和端点。保留了足以区分串口、复用功能、多芯片和中间器件的连接。电源和地网只取部分端点。单板试填只影响本次弹窗。完整线束示例另有人工构造的对端。

## ESP32-EVB Rev L

[uext.json](uext.json) 依据 [OLIMEX ESP32-EVB Rev L 固定版本](https://github.com/OLIMEX/ESP32-EVB/tree/a3ec2f448109cb8f35ce7cb21a027bb7c837ab61/HARDWARE/REV-L) 的原理图和 PCB 手工整理。[仓库许可文件](https://github.com/OLIMEX/ESP32-EVB/blob/a3ec2f448109cb8f35ce7cb21a027bb7c837ab61/LICENSE)。用途对照 [MOD-LCD2.8RTP 的示例板型](https://github.com/OLIMEX/MOD-LCD2.8RTP/blob/fc0f4fef674d5dedef82f0480e5199f7c1e549d4/SOFTWARE/Arduino/graphicstest_olimex_NS2009/Board_Pinout.h#L4-L15)。

| UEXT1 针号 | V0.1.1 提示 | 屏幕案例中的实际用途或线索 | V0.1.2 未确认时 |
|---|---|---|---|
| 3 | TX | 网名 /GPIO4/U1TXD 指向串口候选，端点含 EMAC_TX_ER | 显示网名依据，功能待选 |
| 5 | RX | 触摸 SCL，芯片复用名称有 U2RXD | 功能待选 |
| 6 | RX | 触摸 SDA，含 EMAC_RX_ER | 功能待选 |
| 7 | RX | 显示 D/C，含 EMAC_RXD3 | 功能待选 |
| 9 | TX | 显示时钟，含 EMAC_TXD2 | 功能待选 |
| 10 | TX | 显示片选，含 U2TXD | 功能待选 |

“旧提示”仅作历史对照。当前提示每次从 components 计算。试填全部 10 针时只填入第 2 针的 GND。当前版本没有实现 I²C、SPI 或显示屏功能检查。

## MicroMod SAMD51

[micromod.json](micromod.json) 摘录 [SparkFun 处理器设计](https://github.com/sparkfun/MicroMod_Processor_Board-SAMD51/tree/7c85c41de81b93d6da49c199ea8284b18e1392d6/Hardware) 的 J2.1、17、19。硬件资料署名 SparkFun Electronics，摘录按其[硬件许可 CC BY-SA 4.0](https://github.com/sparkfun/MicroMod_Processor_Board-SAMD51/blob/7c85c41de81b93d6da49c199ea8284b18e1392d6/LICENSE.md)标注。这里只取端点事实并改成 BoardLink 输入结构。[官方引脚表](https://learn.sparkfun.com/tutorials/micromod-samd51-processor-board-hookup-guide/hardware-overview)、[variant.cpp 引脚索引](https://github.com/sparkfun/MicroMod_Processor_Board-SAMD51/blob/7c85c41de81b93d6da49c199ea8284b18e1392d6/Arduino%20Board%20Files/SparkFun_SAMD51_MicroMod/variant.cpp#L76-L80)及 [variant.h 串口方向宏](https://github.com/sparkfun/MicroMod_Processor_Board-SAMD51/blob/7c85c41de81b93d6da49c199ea8284b18e1392d6/Arduino%20Board%20Files/SparkFun_SAMD51_MicroMod/variant.h#L168-L169)是人工录入方向的依据。

| 接口 | 芯片脚 | 引脚表 | 仓库板包 | 预期 |
|---|---|---|---|---|
| J2.17 | U2.60 · PB31 / 32 | TX | RX | 资料冲突 |
| J2.19 | U2.59 · PB30 / 33 | RX | TX | 资料冲突 |

这组分歧只针对核对的资料版本。工具没有读取用户的编译环境，也无法根据分歧判定原板损坏或实际固件有误。

## 复现两板判断

直接在工作台用“打开方案”载入 [完整案例](micromod-conflict.bl.json)。也可以从空白的两份输入重新录入。

1. 先保存自己的工作。将 [micromod.json](micromod.json) 导入 A 板，选择 J2。点“填入方向提示”。本地网表导入只读取元件信息，内置试填使用的方向资料需在此手动重录。
2. 将 17 选为 TX、19 选为 RX。分别在“对照引脚表和板包”录入上表两列。点“确认并检查”。
3. 将 [uart-peer.json](uart-peer.json) 导入 B 板，选 J5，点“填入方向提示”并确认。这个对端专为测试构造。
4. 在逐针表中设置 1 → 1、17 → 3、19 → 2，锁定地线。两根信号的线序刻意设为按引脚表看会同向相接。资料分歧尚未解决，应显示 2 项待确认，不能提供换线建议。
5. 点“路径”查看双方依据，导出结果与[实跑报告](../../docs/v0.1.2/micromod-conflict.html)对照。只有在试验副本里模拟资料一致并为两脚填写复用依据后，才应出现交换两根信号线的预览。真实工程须先核实实际配置。
