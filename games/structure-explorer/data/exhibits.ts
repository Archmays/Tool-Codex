import { cameraMaterialIds, elevatorMaterialIds, evMaterialIds, fridgeMaterialIds, pencilMaterialIds, toiletMaterialIds, tvMaterialIds, washingMaterialIds, wiringMaterialIds, type MaterialId } from './materials';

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
  summary: '拆开木壳，找一找笔芯。',
  action: '探索铅笔',
  preview: './structure-explorer/pencil-preview.svg',
  alt: '六角木杆铅笔的整笔、纵剖和尾端放大图',
  entry: './structure-explorer/pencil.html',
  materialIds: pencilMaterialIds,
}, {
  id: 'house-wiring',
  title: '墙里的电线通向哪里？',
  summary: '按下开关，看电流走哪条路。',
  action: '探索房屋电路',
  preview: './structure-explorer/house-wiring-preview.svg',
  alt: '去掉前墙的中国家庭剖面屋：展示电表、强电箱和墙内红蓝黄绿暗线规律',
  entry: './structure-explorer/house-wiring.html',
  materialIds: wiringMaterialIds,
}, {
  id: 'ev-circuit',
  title: '电动汽车里面有什么电路？',
  summary: '踩下电门，看谁给电机送电。',
  action: '探索电动汽车',
  preview: './structure-explorer/ev-circuit-preview.svg',
  alt: '半透明纯电动汽车剖视：展示底盘电池包、橙色高压线束、电控逆变器与前舱 12V 小电瓶',
  entry: './structure-explorer/ev-circuit.html',
  materialIds: ['copper', ...evMaterialIds],
}, {
  id: 'elevator-circuit',
  title: '电梯是怎么听话又安全的？',
  summary: '按下楼层键，看对重往哪儿走。',
  action: '探索电梯电路',
  preview: './structure-explorer/elevator-circuit-preview.svg',
  alt: '四层竖向剖面电梯井道：展示顶部曳引机与抱闸、对重块、随行电缆及各层门锁信号',
  entry: './structure-explorer/elevator-circuit.html',
  materialIds: ['copper', 'neodymium-magnet', ...elevatorMaterialIds],
}, {
  id: 'tv-circuit',
  title: '电视机怎么把电变成画面和声音？',
  summary: '关掉背光，还能看见画面吗？',
  action: '拆开电视机',
  preview: './structure-explorer/tv-circuit-preview.svg',
  alt: '电视机半透明机背剖面，展示电源板、主板、T-CON 排线、LED 背光灯条和双扬声器',
  entry: './structure-explorer/tv-circuit.html',
  materialIds: ['copper', 'neodymium-magnet', ...tvMaterialIds],
}, {
  id: 'fridge-cooling',
  title: '冰箱怎么把热量搬到外面？',
  summary: '打开冰箱门，看热量往哪儿去。',
  action: '拆开冰箱',
  preview: './structure-explorer/fridge-cooling-preview.svg',
  alt: '半透明立式双门冰箱剖视：展示冷冻室蒸发器盘管、底部压缩机、后背冷凝散热网与磁吸门封条',
  entry: './structure-explorer/fridge-cooling.html',
  materialIds: ['copper', 'rubber', ...fridgeMaterialIds],
}, {
  id: 'toilet-and-water',
  title: '抽水马桶不用电怎么冲干净？',
  summary: '按下冲水键，看浮球怎么动。',
  action: '拆开马桶',
  preview: './structure-explorer/toilet-and-water-preview.svg',
  alt: '半透明坐式陶瓷马桶纵剖图：展示水箱浮球、排水拍盖、溢流立管、U 形防臭水封与 S 形虹吸弯道',
  entry: './structure-explorer/toilet-and-water.html',
  materialIds: ['clay', 'rubber', ...toiletMaterialIds],
}, {
  id: 'washing-machine',
  title: '洗衣机怎样自己进水、洗净又甩干？',
  summary: '跟着一件衣服，看滚筒怎样洗衣。',
  action: '拆开洗衣机',
  preview: './structure-explorer/washing-machine-preview.svg',
  alt: '半透明滚筒洗衣机正前剖视：展示不锈钢多孔内筒、提升筋、底部混凝土配重块、避震弹簧、细气压水位管与排水泵',
  entry: './structure-explorer/washing-machine.html',
  materialIds: ['copper', 'rubber', ...washingMaterialIds],
}, {
  id: 'camera-optics',
  title: '相机怎样把风景变成一张照片？',
  summary: '调一调镜头位置，让照片清晰起来。',
  action: '拆开相机',
  preview: './structure-explorer/camera-optics-preview.svg',
  alt: '半透明微单数码相机纵剖图：展示多层光学镜片、可开合虹膜光圈、机械快门帘、CMOS 感光芯片与背面显示屏幕',
  entry: './structure-explorer/camera-optics.html',
  materialIds: ['copper', 'neodymium-magnet', ...cameraMaterialIds],
}];
