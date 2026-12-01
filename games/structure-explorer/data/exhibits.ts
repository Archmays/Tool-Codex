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
}, {
  id: 'tv-circuit',
  title: '电视机怎么把电变成画面和声音？',
  summary: '从 220V 电源板分路出发，看背光白光怎样穿过液晶小百叶窗和红绿蓝滤光片，顺着三路供电把线拔断排查故障。',
  action: '拆开电视机',
  preview: './structure-explorer/tv-circuit-preview.svg',
  alt: '电视机半透明机背剖面，展示电源板、主板、T-CON 排线、LED 背光灯条和双扬声器',
  entry: './structure-explorer/tv-circuit.html',
  materialIds: ['copper', 'neodymium-magnet', ...tvMaterialIds],
}, {
  id: 'fridge-cooling',
  title: '冰箱怎么把热量搬到外面？',
  summary: '拉透外壳看密封管路，跟着相变搬运工把热量从冰格抽向后背，再试一次开门漏冷和堵住散热。',
  action: '拆开冰箱',
  preview: './structure-explorer/fridge-cooling-preview.svg',
  alt: '半透明立式双门冰箱剖视：展示冷冻室蒸发器盘管、底部压缩机、后背冷凝散热网与磁吸门封条',
  entry: './structure-explorer/fridge-cooling.html',
  materialIds: ['copper', 'rubber', ...fridgeMaterialIds],
}, {
  id: 'toilet-and-water',
  title: '抽水马桶不用电怎么冲干净？',
  summary: '拉透陶瓷看水箱、浮球杠杆和 S 形虹吸弯道，按一次半冲或全冲，再看溢流管怎么防漫水。',
  action: '拆开马桶',
  preview: './structure-explorer/toilet-and-water-preview.svg',
  alt: '半透明坐式陶瓷马桶纵剖图：展示水箱浮球、排水拍盖、溢流立管、U 形防臭水封与 S 形虹吸弯道',
  entry: './structure-explorer/toilet-and-water.html',
  materialIds: ['clay', 'rubber', ...toiletMaterialIds],
}, {
  id: 'washing-machine',
  title: '洗衣机怎样自己进水、洗净又甩干？',
  summary: '拉透机壳看进水气压管、摔打提升筋、配重减震和脱水甩干，再试一次有水锁门和偏心降速。',
  action: '拆开洗衣机',
  preview: './structure-explorer/washing-machine-preview.svg',
  alt: '半透明滚筒洗衣机正前剖视：展示不锈钢多孔内筒、提升筋、底部混凝土配重块、避震弹簧、细气压水位管与排水泵',
  entry: './structure-explorer/washing-machine.html',
  materialIds: ['copper', 'rubber', ...washingMaterialIds],
}, {
  id: 'camera-optics',
  title: '相机怎样把风景变成一张照片？',
  summary: '拉透机身看凸透镜聚焦倒影、光圈开合、快门瞬间与硅芯片，再试一次忘摘镜头盖和慢快门拖影。',
  action: '拆开相机',
  preview: './structure-explorer/camera-optics-preview.svg',
  alt: '半透明微单数码相机纵剖图：展示多层光学镜片、可开合虹膜光圈、机械快门帘、CMOS 感光芯片与背面显示屏幕',
  entry: './structure-explorer/camera-optics.html',
  materialIds: ['copper', 'neodymium-magnet', ...cameraMaterialIds],
}];
