import type { ElevatorPartId } from '../elevator-circuit-3d';
import type { MaterialId } from './materials';

interface ElevatorPart {
  title: string;
  label: string;
  explanation: string;
  prompt: string;
  material: MaterialId;
}

export const elevatorParts: Record<ElevatorPartId, ElevatorPart> = {
  machine: {title:'永磁曳引机',label:'曳引机',explanation:'控制柜确认安全后，给曳引机送电。它带动曳引轮转动，让轿厢与对重反向移动。',prompt:'去 4 楼时，另一边的对重往哪儿走？',material:'neodymium-magnet'},
  brake: {title:'失电抱闸',label:'电磁抱闸',explanation:'停稳时，弹簧把两边的闸瓦压紧。准备开动时，电磁铁通电克服弹簧力，让闸瓦松开。',prompt:'试试停电，看看弹簧和制动轮。',material:'copper'},
  controller: {title:'顶部控制柜',label:'控制柜',explanation:'按钮把 24 V 控制信号送到这里。安全链闭合后，控制柜才能用强电驱动马达。',prompt:'一扇门没有锁好，控制柜还会让电梯开动吗？',material:'copper'},
  counterweight: {title:'另一边的对重块',label:'对重块',explanation:'对重约等于空轿厢加一半额定载重。它抵消大部分重量，马达只需克服差额和摩擦。',prompt:'像跷跷板一样，一边升起时，另一边会怎样？',material:'steel-wire-rope'},
  travelCable: {title:'跟轿厢一起弯曲的电缆',label:'随行电缆',explanation:'轿厢移动时，U 形电缆随它收拢或展开。轿内按钮的信号经过它，再传到控制柜。',prompt:'换个楼层，看看电缆的弯弧怎样变。',material:'copper'},
  curtain: {title:'轿门两侧的红外光幕',label:'红外光幕',explanation:'两边的装置发射并接收红外光。进出的人挡住光，电梯会保持开门或重新开门。',prompt:'到安全实验里挡一下光幕，再试着呼梯。',material:'infrared-sensor'},
  rope: {title:'绕过曳引轮的钢丝绳',label:'钢丝绳',explanation:'多股细钢丝拧成既结实又能弯曲的绳索。一边牵轿厢，另一边牵着对重。',prompt:'沿绳子从轿厢向上找，另一端在哪儿？',material:'steel-wire-rope'},
  hallLock: {title:'层门锁和位置传感器',label:'层门锁',explanation:'门锁确认层门关好，传感器帮助轿厢停平。模型里的四个层门锁都接在串联安全链上。',prompt:'只断开一层门锁，整条安全链会怎样？',material:'infrared-sensor'},
};
