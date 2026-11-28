import type { MaterialId } from './materials';

interface EvPart { title: string; explanation: string; question: string; material: MaterialId }

export const evParts: Record<string, EvPart> = {
  battery: {title:'底盘大电池 · 384 V', explanation:'许多电芯组成扁平的电池包，储存驱动车轮所需的能量。粗橙线从电池包通往高压系统。', question:'停好车，试试把车壳拉到全透。', material:'lithium-cell'},
  bms: {title:'BMS · 电池管家', explanation:'它监测电芯电压、温度和整包状态。发现严重异常时，安全系统会断开高压连接。', question:'断开连接后，大电池里的电能还在吗？', material:'silicon-carbide'},
  contactor: {title:'高压主继电器', explanation:'它是受控制的高压开关。模型里的 12 V 系统唤醒控制器，才能接通它。', question:'小电瓶没电，大电池还能带动车轮吗？', material:'copper'},
  lowBattery: {title:'前舱小电瓶 · 12 V', explanation:'小电瓶为车灯、屏幕和电脑供电，还负责唤醒高压系统。', question:'关灯后，小电瓶还有什么工作？', material:'copper'},
  dcDc: {title:'DC-DC 降压盒', explanation:'高压系统工作时，它把高压直流变成适合低压系统的电，为小电瓶补充能量。', question:'它供应的是电机，还是车灯和电脑这一侧？', material:'silicon-carbide'},
  obc: {title:'OBC · 车载充电机', explanation:'交流慢充先经过它，把交流电变成大电池能接受的直流电。', question:'换成直流快充时，还要经过它吗？', material:'silicon-carbide'},
  inverter: {title:'电控逆变器', explanation:'踏板传来的是小信号。逆变器按指令把电池的直流变成可控制的三相交流，送给电机。', question:'踏板传送的是信号，还是驱动车轮的能量？', material:'silicon-carbide'},
  motor: {title:'三相交流驱动电机', explanation:'行驶时，电机用电推动车轮。回收时，转动的车轮带动电机发电。', question:'能量回收时，橙色箭头朝哪里？', material:'neodymium-magnet'},
  port: {title:'充电口', explanation:'本模型按工况显示交流与直流两条充电路径。车辆停止后才能进行这两种充电演示。', question:'哪条路径绕过车载充电机？', material:'copper'},
  headlights: {title:'车灯 · 低压用电', explanation:'车灯属于 12 V 这一侧。高压系统断开时，如果 12 V 还有电，模型车灯依然可以亮。', question:'试试模拟高压绝缘故障，再看车灯。', material:'copper'},
  pedal: {title:'加速踏板 · 控制信号', explanation:'踏板把开度告诉控制电脑，电脑再指挥逆变器调节电机输出。', question:'踩得更深，模型显示的输出功率怎样变？', material:'copper'},
};
