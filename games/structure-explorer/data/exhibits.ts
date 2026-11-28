import { elevatorMaterialIds, evMaterialIds, pencilMaterialIds, wiringMaterialIds, type MaterialId } from './materials';

export interface Exhibit {
  id: string;
  title: string;
  summary: string;
  action: string;
  preview: string;
  alt: string;
  entry: string;
  materialIds: readonly MaterialId[];
}

export const exhibits: readonly Exhibit[] = [{
  id: 'pencil',
  title: '铅笔为什么能写字？',
  summary: '看里面、找材料、写一写、擦一擦。',
  action: '探索铅笔',
  preview: './structure-explorer/pencil-preview.svg',
  alt: '六角木杆铅笔的整笔、纵剖和尾端放大图',
  entry: './structure-explorer/pencil.html',
  materialIds: pencilMaterialIds,
}, {
  id: 'house-wiring',
  title: '墙后面的电：家里电路怎么走？',
  summary: '拉透墙皮看暗线、开关与插座规律，再试一次安全跳闸。',
  action: '探索房屋电路',
  preview: './structure-explorer/house-wiring-preview.svg',
  alt: '去掉前墙的中国家庭剖面屋：展示电表、强电箱和墙内红蓝黄绿暗线规律',
  entry: './structure-explorer/house-wiring.html',
  materialIds: wiringMaterialIds,
}, {
  id: 'ev-circuit',
  title: '电动汽车里面有什么电路？',
  summary: '拉透车壳看电池包、橙色高压线、小电瓶和动能回收。',
  action: '探索电动汽车',
  preview: './structure-explorer/ev-circuit-preview.svg',
  alt: '半透明纯电动汽车剖视：展示底盘电池包、橙色高压线束、电控逆变器与前舱 12V 小电瓶',
  entry: './structure-explorer/ev-circuit.html',
  materialIds: ['copper', ...evMaterialIds],
}, {
  id: 'elevator-circuit',
  title: '电梯是怎么听话又安全的？',
  summary: '拉透井道看曳引机、对重块、串联门锁和停电抱闸。',
  action: '探索电梯电路',
  preview: './structure-explorer/elevator-circuit-preview.svg',
  alt: '四层竖向剖面电梯井道：展示顶部曳引机与抱闸、对重块、随行电缆及各层门锁信号',
  entry: './structure-explorer/elevator-circuit.html',
  materialIds: ['copper', 'neodymium-magnet', ...elevatorMaterialIds],
}];
