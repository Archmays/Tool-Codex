import type { MaterialId } from './materials';

interface WiringPart {
  name: string;
  detail: string;
  question: string;
  material: MaterialId;
}

export const wiringParts: Record<string, WiringPart> = {
  meter: { name: '入户电表', detail: '模型显示这一刻全家用电的总功率。用得越久，累计用电量越大。', question: '只开一盏灯时，电表上的功率有多大？', material: 'copper' },
  main: { name: '2P 总开关', detail: '总开关同时断开进户火线与零线。关掉它，各条支路都停止供电。', question: '合上总开以后，原来关着的灯会亮吗？', material: 'breaker-mechanism' },
  lighting: { name: 'C10 照明分路', detail: '客厅灯和卧室灯都从这里取得电能。它们各自成环，开关接在火线上。', question: '关卧室灯时，客厅灯会怎样？', material: 'breaker-mechanism' },
  living: { name: 'C16 客厅插座漏保', detail: '台灯和风扇共用一条插座分路，但可以分别打开。', question: '关掉这条分路，顶灯也会熄灭吗？', material: 'breaker-mechanism' },
  kitchen: { name: 'C20 厨房专线漏保', detail: '厨房的大功率电器同时工作，电流会相加。模型超过 20 A 时让这一路跳闸。', question: '厨房跳闸后，哪一盏灯还亮着？', material: 'breaker-mechanism' },
  bath: { name: 'C16 洗衣机漏保', detail: '漏保比较从火线流出的电流和从零线返回的电流。差值超过设定值时会切断这一分路。', question: '外壳漏电时，少回来的电流去了哪里？', material: 'breaker-mechanism' },
  livingLight: { name: '客厅顶灯 · 额定 12 W', detail: '墙上的单控开关合上，火线、顶灯与零线连成一圈，灯就亮了。', question: '试试只切断照明分路。', material: 'pvc-insulation' },
  bedroomLight: { name: '卧室顶灯 · 12 W', detail: '门口和床头的开关都能改变灯的状态。', question: '试试在门口开，在床头关。', material: 'copper' },
  bedroomA: { name: '卧室门口开关', detail: '它让火线公共端接到两根跨接线中的一根。两端选中同一根时，灯才亮。', question: '扳动床头开关，灯会怎样？', material: 'copper' },
  bedroomB: { name: '卧室床头开关', detail: '它给同一盏灯切换跨接线，门口开关无论在什么位置，扳一下都能改变灯的状态。', question: '两个开关都扳一次，灯回到原来的状态了吗？', material: 'copper' },
  socket: { name: '单相五孔插座', detail: '面对三孔面板看，左零、右火、上接地。接地触点在正常工作时不承担负载电流。', question: '三脚插头上，哪一根脚先接到里面？', material: 'earth-ground' },
  deskLamp: { name: '台灯 · 10 W', detail: '台灯从客厅插座分路获得电能。', question: '打开台灯，再关顶灯，看看台灯是否继续亮。', material: 'copper' },
  fan: { name: '风扇 · 55 W', detail: '风扇和台灯各有自己的回路，转动时会计入总功率。', question: '都打开时，电表多了多少瓦？', material: 'copper' },
  kettle: { name: '烧水壶 · 2000 W', detail: '烧水壶工作时约用 9.1 A，占厨房专线额定电流的一大部分。', question: '同时开微波炉时，电流条走到了哪里？', material: 'copper' },
  microwave: { name: '微波炉 · 1200 W', detail: '模型把微波炉的功率与同一路上的其他电器相加。', question: '再开一台烤箱，厨房这一路会怎样？', material: 'copper' },
  oven: { name: '电烤箱 · 1500 W', detail: '模型中的三台厨房电器都开时，总功率达到 4700 W。', question: '关掉一台，厨房支路能重新合上吗？', material: 'copper' },
  washer: { name: '滚筒洗衣机 · 500 W', detail: '金属外壳接到保护地线。模型可以演示绝缘破损时，漏保怎样断电。', question: '普通运行时，保护地线上有负载电流吗？', material: 'earth-ground' },
  ground: { name: 'PE 保护地线', detail: '黄绿导线供保护使用。模型用接地极示意保护通路，真实接地方式因建筑供电系统而异。', question: '为什么三脚插头把地脚做得更长？', material: 'earth-ground' },
};
