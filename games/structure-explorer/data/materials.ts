export const pencilMaterialIds = ["wood", "graphite", "clay", "lacquer", "glue", "paper-fiber", "rubber"] as const;
export const wiringMaterialIds = ["copper", "pvc-insulation", "breaker-mechanism", "earth-ground"] as const;
export const evMaterialIds = ["lithium-cell", "silicon-carbide", "neodymium-magnet"] as const;
export const elevatorMaterialIds = ['steel-wire-rope', 'infrared-sensor'] as const;
export const materialIds = [...pencilMaterialIds, ...wiringMaterialIds, ...evMaterialIds, ...elevatorMaterialIds] as const;
export type MaterialId = typeof materialIds[number];

export interface Material {
  id: MaterialId;
  shortName: string;
  name: string;
  category: string;
  swatchColor: string;
  traits: readonly string[];
  sourceHeadline: string;
  originSteps: readonly { iconId: string; stage: string; title: string; detail: string }[];
  whyThisMaterial: { question: string; answer: string };
  usedInExhibits: readonly string[];
  scienceNote: string;
}

export const materials: Record<MaterialId, Material> = {
  "wood": {
    id: "wood",
    shortName: "木材",
    name: "软质直纹木材（如香柏、椴木）",
    category: "来自森林植物",
    swatchColor: "#ce9b65",
    traits: ["质地较软好削", "木纹笔直不易弯", "轻巧不压手"],
    sourceHeadline: "来自森林里专门培育的树木（常见如雪松/香柏、椴木）。",
    originSteps: [
      { iconId: "tree", stage: "原料", title: "森林原木", detail: "挑选木纹笔直、质地偏软的树干（如香柏或椴木），采伐后运到木材厂。" },
      { iconId: "slats", stage: "准备", title: "锯板烘干", detail: "把原木锯成薄薄的窄木板，再烘干去掉多余水分，这样以后不容易弯翘开裂。" },
      { iconId: "groove", stage: "加工", title: "刨出凹槽", detail: "用机器在木板表面刨出整齐的半圆形长凹槽，刚好能稳稳放进细细的笔芯。" },
      { iconId: "press", stage: "成形", title: "夹芯成形", detail: "涂上胶水放进笔芯，盖上另一片开槽木板压紧，再刨切打磨成六角形或圆形笔杆。" },
    ],
    whyThisMaterial: {
      question: "如果把木壳换成硬铁管或很硬的橡木，会发生什么？",
      answer: "卷笔刀会根本削不动，而且拿在手里又重又滑！软质直纹木既能保护里面脆弱的笔芯不断，又能让卷笔刀顺着木纹轻松削出尖尖的笔头。",
    },
    usedInExhibits: ['pencil'],
    scienceNote: "工厂实际生产时会用宽木板一次开出多条槽，压合后再切分成多支铅笔；这里用单支上下两片木壳展示相同的“三明治夹芯”原理。",
  },
  "graphite": {
    id: "graphite",
    shortName: "石墨",
    name: "石墨（天然碳矿物）",
    category: "来自地下矿藏（也可工业高温制得）",
    swatchColor: "#444951",
    traits: ["颜色深黑", "层状结构很滑溜", "摩擦易脱落留痕"],
    sourceHeadline: "来自地底下的石墨矿石（由碳元素组成），不是金属铅。",
    originSteps: [
      { iconId: "mine", stage: "原料", title: "开采石墨矿", detail: "工人从地下的石墨矿脉里开采出灰黑色、摸起来滑滑的石墨矿石（部分也可由含碳原料高温制成）。" },
      { iconId: "sieve", stage: "准备", title: "粉碎淘洗", detail: "把矿石碾碎成非常细腻的黑色粉末，洗掉里面混杂的砂石杂质。" },
      { iconId: "mix", stage: "加工", title: "混合黏土", detail: "把石墨粉和黏土粉按配方比例加水揉匀——石墨越多，笔芯就越软、写出来越黑。" },
      { iconId: "kiln", stage: "成形", title: "挤条烧结", detail: "把黑泥挤成细长的圆条，烘干后送进高温窑炉烧结定型，再浸少量蜡让写字更顺滑。" },
    ],
    whyThisMaterial: {
      question: "为什么叫“铅笔”，里面却不用真的金属铅？",
      answer: "几百年前人们刚发现石墨矿时，误以为它是一种黑铅，所以沿用了“铅笔”的名字。金属铅既重又有毒，而石墨安全无毒，它的微观结构像一叠很容易滑开的薄纸片，轻轻一蹭就能在纸上留下黑印。",
    },
    usedInExhibits: ['pencil'],
    scienceNote: "现代铅笔芯有时也会使用人造石墨；高温烧结温度与浸蜡配方因厂家而异，此处讲的是通用制造原理。",
  },
  "clay": {
    id: "clay",
    shortName: "黏土",
    name: "细黏土（如高岭土）",
    category: "来自地层黏土矿",
    swatchColor: "#ae765f",
    traits: ["加水可塑形", "高温烧后变坚硬", "调节笔芯软硬"],
    sourceHeadline: "来自地下的黏土矿层，和烧制陶瓷用的是同一类细黏土。",
    originSteps: [
      { iconId: "mine", stage: "原料", title: "采掘黏土", detail: "从天然黏土矿层中挖出细腻的黏土原料。" },
      { iconId: "sieve", stage: "准备", title: "水洗提纯", detail: "加水搅拌沉淀，筛掉粗砂粒，只留下极细滑的黏土泥浆。" },
      { iconId: "mix", stage: "加工", title: "与石墨配比", detail: "和石墨粉按比例混合——想做硬笔芯（如 2H）就多放黏土，想做软笔芯（如 2B）就少放黏土。" },
      { iconId: "kiln", stage: "成形", title: "窑炉烧硬", detail: "混合挤成细丝后，在高温窑炉里烧结，黏土会变硬，像“骨架”一样把石墨粉牢牢拉在一起。" },
    ],
    whyThisMaterial: {
      question: "如果笔芯里 100% 全是石墨、一点黏土都不加，会怎样？",
      answer: "纯石墨太软也太容易碎，稍微一用力就会折断，还会把手指和纸面蹭得黑乎乎的。加入黏土烧结，就像给石墨搭了坚固的骨架，还能调出从硬到软的不同型号。",
    },
    usedInExhibits: ['pencil'],
    scienceNote: "不同厂家会调整黏土种类、配方和烧制条件。",
  },
  "lacquer": {
    id: "lacquer",
    shortName: "漆膜",
    name: "颜料与树脂漆膜",
    category: "矿物/合成颜料 + 树脂调配",
    swatchColor: "#ddac28",
    traits: ["防潮防脏", "表面光滑不扎手", "颜色醒目易辨认"],
    sourceHeadline: "由着色的颜料和能结成薄膜的树脂在工厂调配而成。",
    originSteps: [
      { iconId: "mix", stage: "原料", title: "准备颜料与树脂", detail: "把负责上色的矿物或有机颜料，与负责结膜保护的树脂（水性或油性漆基）混合调匀。" },
      { iconId: "coat", stage: "准备", title: "多次薄涂", detail: "把打磨好的裸木笔杆一次次穿过涂漆槽，让漆液均匀裹在木头表面。" },
      { iconId: "kiln", stage: "加工", title: "烘干固化", detail: "每涂一层就烘干，通常会涂好几层，形成光滑紧贴木头的薄保护膜。" },
      { iconId: "stamp", stage: "成形", title: "印上标记", detail: "在干透的漆面上压印型号（如 HB、2B），方便一眼认出这支笔的软硬。" },
    ],
    whyThisMaterial: {
      question: "不刷漆的裸木铅笔也能写字，为什么要多加这一层漆？",
      answer: "这层薄漆像给木头穿上雨衣：手心的汗水不容易浸进木头让笔杆发潮变形，表面更光滑不会有小木刺，也能清楚印上型号标志。",
    },
    usedInExhibits: ['pencil'],
    scienceNote: "漆膜牢固附着在木壳表面；3D 中把涂层剥开展示，仅是为了看清它很薄，现实中不能整片拆下。",
  },
  "glue": {
    id: "glue",
    shortName: "木工胶",
    name: "木工胶黏剂（如白胶）",
    category: "化工合成树脂乳液",
    swatchColor: "#ae9870",
    traits: ["干后牢固粘合", "把两片木壳合二为一", "固定笔芯不滑动"],
    sourceHeadline: "工厂用化工原料合成的水性树脂胶液（常见如木工白胶）。",
    originSteps: [
      { iconId: "mix", stage: "原料", title: "合成胶液", detail: "在化工厂将树脂原料制成乳白色、带黏性的水性木工胶。" },
      { iconId: "coat", stage: "准备", title: "涂布槽面", detail: "将胶水均匀涂在刨好凹槽的木板表面和槽内。" },
      { iconId: "press", stage: "加工", title: "合盖加压", detail: "放入笔芯后盖上另一片木板，用压力机紧紧压合。" },
      { iconId: "slats", stage: "成形", title: "固化定型", detail: "胶水干透变硬后，两片木壳和笔芯就紧紧粘成一个整体，只在端面留下一条极细的接合缝。" },
    ],
    whyThisMaterial: {
      question: "如果不涂胶水，只把两片木头拼在一起包住笔芯，写字时会怎样？",
      answer: "一用力写字，两片木头就会错开散架，笔芯也会往笔杆里面缩进去！胶水把三个零件变成了一支结实的笔。",
    },
    usedInExhibits: ['pencil'],
    scienceNote: "这条线表示接合位置，线宽不是胶层的实际厚度。",
  },
  "paper-fiber": {
    id: "paper-fiber",
    shortName: "纸纤维",
    name: "植物纤维（纤维素）",
    category: "来自树木与回收废纸",
    swatchColor: "#e8dfc7",
    traits: ["纤维交错成网", "微观表面有凹凸", "能磨下石墨颗粒"],
    sourceHeadline: "主要来自森林树木的木浆纤维，也可以来自回收再利用的旧纸。",
    originSteps: [
      { iconId: "tree", stage: "原料", title: "木材切片", detail: "树干去掉树皮后切成小木片（或收集分类好的回收废纸）。" },
      { iconId: "mix", stage: "准备", title: "制浆分散", detail: "通过蒸煮或机械研磨，把木片分散成无数根极细的植物纤维，混在水里变成纸浆。" },
      { iconId: "sieve", stage: "加工", title: "抄网脱水", detail: "把纸浆均匀铺在细密的滤网上，沥掉大部分水，纤维就纵横交错地贴在一起。" },
      { iconId: "press", stage: "成形", title: "压榨烘干", detail: "经过热滚筒压平烘干，变成看起来平整、放大后其实凹凸不平的纸张。" },
    ],
    whyThisMaterial: {
      question: "为什么铅笔在纸上很容易写出黑线，在光滑的玻璃上却几乎写不出来？",
      answer: "纸由无数植物纤维交错压成，放大看像微小的山丘和山谷，正好能把铅笔芯上的石墨颗粒磨下来卡在缝隙里；玻璃太光滑了，磨不下石墨。",
    },
    usedInExhibits: ['pencil'],
    scienceNote: "纸面的凹凸是放大示意；不同纸张的纤维和表面处理会不同。",
  },
  "rubber": {
    id: "rubber",
    shortName: "橡皮",
    name: "天然橡胶或合成橡胶/软质塑料",
    category: "橡胶树乳汁 或 石油化工合成",
    swatchColor: "#cc8e92",
    traits: ["柔软有弹性", "摩擦易黏附颗粒", "边擦边卷成屑"],
    sourceHeadline: "传统橡皮来自热带橡胶树的白色乳汁，现代学生橡皮也常用石油提炼的合成橡胶或软质塑料（如聚氯乙烯或热塑性橡胶）制成。",
    originSteps: [
      { iconId: "tree", stage: "原料", title: "获取原料", detail: "从橡胶树割取白色天然乳胶，或在化工厂合成弹性橡胶/软塑颗粒。" },
      { iconId: "mix", stage: "准备", title: "加入配料", detail: "混入软化剂、细微填料和颜料，让橡皮既不会太硬划破纸，也不会太黏糊成一团。" },
      { iconId: "press", stage: "加工", title: "加热压模", detail: "把混好的橡皮料加热软化，压制成方块或长条形状。" },
      { iconId: "stamp", stage: "成形", title: "切割包装", detail: "冷却定型后切成趁手的大小，就能用来把纸面上的石墨颗粒粘走。" },
    ],
    whyThisMaterial: {
      question: "橡皮把黑字擦掉后，那些黑色是“消失不见”了吗？",
      answer: "没有消失！橡皮比纸更能“抓住”石墨颗粒，摩擦时橡皮表层会裹着石墨一起搓成灰黑色的橡皮屑掉下来，只是把石墨从纸面转移走了。",
    },
    usedInExhibits: ['pencil'],
    scienceNote: "天然橡胶、合成橡胶和软质塑料橡皮的配方与工艺各有不同。摩擦使接触处变形并裹走石墨，橡皮不必熔化。",
  },
  "copper": {
    id: "copper",
    shortName: "紫铜",
    name: "紫铜（高纯度电解铜）",
    category: "来自地下铜矿与电解精炼",
    swatchColor: "#c86d44",
    traits: ["很容易导电", "能拉成长细丝", "表面呈红棕色"],
    sourceHeadline: "铜和铅笔里的石墨都能导电。铜更容易让电流通过，所以常用来做电线的芯。",
    originSteps: [
      { iconId: "mine", stage: "原料", title: "开采铜矿", detail: "从矿石中取得含铜的原料。" },
      { iconId: "sieve", stage: "准备", title: "磨碎选矿", detail: "把矿石磨碎，分离出含铜较多的部分。" },
      { iconId: "electrolysis", stage: "加工", title: "冶炼和精炼", detail: "常见工艺先制成粗铜，再用电解使高纯度的铜沉积在金属板上。" },
      { iconId: "wire-die", stage: "成形", title: "拉出铜丝", detail: "将铜杆通过模孔拉细，制成能够导电的细长铜芯。" },
    ],
    whyThisMaterial: {
      question: "为什么电线里常用铜芯？",
      answer: "铜的电阻很小，也能拉成细丝。同样长、同样粗的铜芯，比石墨更容易让电流通过。",
    },
    usedInExhibits: ['house-wiring', 'ev-circuit', 'elevator-circuit'],
    scienceNote: "电线所用铜材和股数因用途而异。铜芯外还需要保护层。",
  },
  "pvc-insulation": {
    id: "pvc-insulation",
    shortName: "PVC 绝缘层",
    name: "阻燃 PVC 绝缘护套与穿线管",
    category: "化工合成高分子材料",
    swatchColor: "#d9826c",
    traits: ["不易让电流通过", "配方可减缓火焰蔓延", "管内留有穿线空间"],
    sourceHeadline: "由聚氯乙烯树脂与添加剂制成。软质塑料能包住铜芯，硬质塑料可制成保护导线的空心管。",
    originSteps: [
      { iconId: "mix", stage: "原料", title: "合成树脂", detail: "工厂制成聚氯乙烯树脂，简称 PVC。" },
      { iconId: "sieve", stage: "准备", title: "调配颗粒", detail: "按绝缘层或穿线管的用途，调配软硬程度和阻燃性能。" },
      { iconId: "extrude", stage: "加工", title: "加热挤出", detail: "做绝缘层时让塑料包住铜芯，做管时用环形模口挤出空心圆管。" },
      { iconId: "slats", stage: "成形", title: "冷却定形", detail: "冷却后的绝缘层把导体与外界隔开。穿线管保护暗线，维修时专业人员可按条件更换导线。" },
    ],
    whyThisMaterial: {
      question: "铜芯外为什么要包一层塑料？",
      answer: "完好的绝缘层能把导电的铜芯与外界隔开。发现电线破皮时，离远一点，马上告诉大人。",
    },
    usedInExhibits: ['house-wiring'],
    scienceNote: "绝缘层与穿线管各有作用。阻燃材料可以减缓火焰蔓延，仍可能在高温下损坏。",
  },
  "breaker-mechanism": {
    id: "breaker-mechanism",
    shortName: "脱扣机构",
    name: "双金属片与电磁铁脱扣机构",
    category: "热膨胀合金 + 紫铜线圈",
    swatchColor: "#6e7f8d",
    traits: ["受热会弯曲", "大电流能产生强磁力", "触发后弹开触点"],
    sourceHeadline: "常见热磁式空气开关用两个机构应对过载和短路。",
    originSteps: [
      { iconId: "slats", stage: "原料", title: "选金属和铜线", detail: "准备受热伸长程度不同的两种金属，以及绕线圈用的铜线。" },
      { iconId: "press", stage: "准备", title: "压合双金属片", detail: "把两层金属贴合在一起。受热时一层伸长较多，金属片就弯了。" },
      { iconId: "coil", stage: "加工", title: "绕电磁线圈", detail: "把铜线绕在铁芯周围。很大的电流能让电磁铁迅速拉动脱扣机构。" },
      { iconId: "latch", stage: "成形", title: "装配开关", detail: "把安全机构和触点、弹簧装在外壳内。任一机构触发时，弹簧让触点分开。" },
    ],
    whyThisMaterial: {
      question: "过载和短路时，哪一件会先让空气开关跳闸？",
      answer: "过载会持续发热，让双金属片慢慢弯曲。短路的电流通常突然变得很大，电磁铁能很快使开关断开。",
    },
    usedInExhibits: ['house-wiring'],
    scienceNote: "过载要持续一段时间才会触发热脱扣，时间取决于电流大小与器件特性。展品缩短了这个等待过程。",
  },
  "earth-ground": {
    id: "earth-ground",
    shortName: "保护地线",
    name: "黄绿保护地线与接地极",
    category: "铜芯导线 + 埋地金属电极",
    swatchColor: "#5b8c6a",
    traits: ["黄绿相间容易辨认", "不承载正常用电电流", "为故障电流提供保护通路"],
    sourceHeadline: "保护地线把电器金属外壳接入建筑保护接地系统。故障时，电流有了预先准备好的通路。",
    originSteps: [
      { iconId: "mine", stage: "原料", title: "准备导电金属", detail: "地线常用铜芯，接地极可由耐用的金属制成。" },
      { iconId: "extrude", stage: "准备", title: "加上识别色", detail: "在铜芯外加黄绿相间的绝缘层，帮助专业人员识别保护地线。" },
      { iconId: "ground-rod", stage: "加工", title: "形成接地系统", detail: "专业人员把接地极与建筑的保护接地系统连成一体。" },
      { iconId: "continuity", stage: "成形", title: "连通并检查", detail: "保护线连接需要接地的外壳。专业人员检查保护通路与保护器能否正常工作。" },
    ],
    whyThisMaterial: {
      question: "金属外壳漏电时，保护地线怎样帮忙？",
      answer: "一旦外壳意外带电，保护通路可以分流。漏电保护器检测到火线与零线电流不相等，超过动作条件就会切断电源。",
    },
    usedInExhibits: ['house-wiring'],
    scienceNote: "不同建筑的故障回路可能经过保护导体或大地。模型中的接地极简化了建筑保护系统。",
  },
  "lithium-cell": {
    id: "lithium-cell",
    shortName: "锂离子电芯",
    name: "锂离子电芯",
    category: "正极锂化合物 + 石墨负极 + 电解液",
    swatchColor: "#4a7c9b",
    traits: ["能反复存入和释放能量", "锂离子在两极间移动", "多节串联可提高电压"],
    sourceHeadline: "电芯的正极用含锂材料，负极常用石墨。石墨也在铅笔芯里。在电芯里，它能让锂离子待在层与层之间。",
    originSteps: [
      { iconId: "mine", stage: "原料", title: "制备正负极材料", detail: "把含锂原料制成正极材料，为负极准备经处理的电池级石墨。" },
      { iconId: "coat", stage: "准备", title: "涂出两种电极片", detail: "将不同的电极材料分别涂到金属薄箔上，再烘干、压平，制成薄薄的正负极片。" },
      { iconId: "electrodes", stage: "加工", title: "把两极隔开", detail: "隔膜夹在正负极之间，防止两极直接接触。隔膜的微小孔道让电解液里的锂离子通过。" },
      { iconId: "cell-case", stage: "成形", title: "装壳密封并检测", detail: "将电极和隔膜装进壳体，注入电解液，密封后进行首次充电和检测。" },
    ],
    whyThisMaterial: {
      question: "充电时，锂离子搬到哪里？",
      answer: "充电时，锂离子从正极移向负极。用车时，它们移回正极，电子沿外面的电路让设备工作。",
    },
    usedInExhibits: ['ev-circuit'],
    scienceNote: "电芯的正、负极有多种材料路线。图鉴举例使用石墨负极。电芯只能在模型里拆开观察。",
  },
  "silicon-carbide": {
    id: "silicon-carbide",
    shortName: "功率芯片",
    name: "功率半导体芯片（如碳化硅开关）",
    category: "高纯硅 / 碳化硅晶圆封装",
    swatchColor: "#5c6b73",
    traits: ["能快速接通和断开电流", "能受控地转换电能", "工作时需要散热"],
    sourceHeadline: "功率芯片像受电脑控制的电子开关。车内的逆变器让一组开关按顺序快速动作，把电池直流电变成可调的三相交流电。",
    originSteps: [
      { iconId: "crystal", stage: "原料", title: "生长晶体", detail: "制作碳化硅芯片时，先得到高纯度的碳化硅晶体。" },
      { iconId: "wafer", stage: "准备", title: "切成晶圆", detail: "把晶体切成薄圆片，表面磨得很平，再做出适合制造器件的薄层。" },
      { iconId: "chip", stage: "加工", title: "在晶圆上做开关", detail: "通过光刻等工序在晶圆上制成许多个微小的功率开关，再逐个检测。" },
      { iconId: "stamp", stage: "成形", title: "分切并封装", detail: "把晶圆分切成芯片，接好电路端子并装在便于散热的基板上。" },
    ],
    whyThisMaterial: {
      question: "开关怎么控制电机快慢？",
      answer: "逆变器有时每秒切换上万次。电脑调整各组开关通电的时长与先后，电机线圈便得到需要的电流和频率。",
    },
    usedInExhibits: ['ev-circuit'],
    scienceNote: "功率开关也可以用硅制造。不同车型的逆变器开关频率和散热方式各有不同。",
  },
  "neodymium-magnet": {
    id: "neodymium-magnet",
    shortName: "稀土永磁体",
    name: "稀土永磁体（钕铁硼磁铁）",
    category: "稀土金属合金烧结磁体",
    swatchColor: "#8b6f5c",
    traits: ["体积小也有较强磁性", "能长期保有磁性", "常用在永磁电机转子上"],
    sourceHeadline: "常见永磁驱动电机的转子装有强磁铁。外圈线圈依次通电，变化的磁场带着转子转动。",
    originSteps: [
      { iconId: "mine", stage: "原料", title: "取得稀土金属", detail: "提取含钕的原料，并准备铁、硼等材料。" },
      { iconId: "mix", stage: "准备", title: "制成合金细粉", detail: "将材料熔合，再把合金加工成细小粉末。" },
      { iconId: "press", stage: "加工", title: "排列、压实和烧结", detail: "用磁场帮助粉末排列，再压成形并高温烧结，让颗粒结合在一起。" },
      { iconId: "magnet", stage: "成形", title: "整形并充磁", detail: "按转子需要加工形状，通常还要加防护层，最后用强磁场使磁体获得所需的磁性。" },
    ],
    whyThisMaterial: {
      question: "下坡时轮子还在向前滚，电机怎么能发电？",
      answer: "车轮带着转子继续转动，磁铁让线圈里的磁场不断变化，线圈便能发电。这个过程会给车轮一个减缓转动的力。",
    },
    usedInExhibits: ['ev-circuit', 'elevator-circuit'],
    scienceNote: "回收能量时车轮和电机无须倒转。有些电动汽车使用不含永磁体的电机，也可以动能回收。",
  },
  "steel-wire-rope": {
    id: "steel-wire-rope",
    shortName: "钢丝绳",
    name: "高强度多股钢丝绳",
    category: "高碳钢丝多股拧合",
    swatchColor: "#6d7882",
    traits: ["多股一起分担拉力", "能弯着绕过曳引轮", "适合反复弯折"],
    sourceHeadline: "一根钢丝绳里有许多细钢丝。每根细丝容易弯，拧成的绳又能一起承重。",
    originSteps: [
      { iconId: "slats", stage: "原料", title: "准备高碳钢", detail: "制作钢丝绳先要准备强度合适的钢材，再轧成长长的钢线材。" },
      { iconId: "wire-die", stage: "准备", title: "拉成细钢丝", detail: "把较粗的钢线依次穿过越来越小的模孔，拉出粗细均匀的细钢丝。" },
      { iconId: "strand", stage: "加工", title: "把钢丝绕成股", detail: "多根细钢丝按一定角度绕在一起，组成一股。几股一起承担轿厢和对重的拉力。" },
      { iconId: "rope", stage: "成形", title: "合股成绳", detail: "把多股钢丝绕在绳芯周围，做成完整的钢丝绳，再检查尺寸和承载性能。" },
    ],
    whyThisMaterial: {
      question: "为什么电梯不用一根同样粗的铁棒？",
      answer: "铁棒很难跟着曳引轮反复弯曲。钢丝绳里的细钢丝能弯，许多股又能合力承重。",
    },
    usedInExhibits: ['elevator-circuit'],
    scienceNote: "展品用一条线画出钢丝绳的走向。实际电梯使用的绳数、绕法及承重部件随设计而异。",
  },
  "infrared-sensor": {
    id: "infrared-sensor",
    shortName: "光幕与磁感应",
    name: "红外光幕与磁感应开关",
    category: "红外光电二极管 + 霍尔磁敏元件",
    swatchColor: "#3d8b88",
    traits: ["红外线肉眼看不见", "遮住光束会改变信号", "能感知楼层位置"],
    sourceHeadline: "门边的光幕感知遮挡。井道里的位置传感器帮控制器知道轿厢在哪里。",
    originSteps: [
      { iconId: "wafer", stage: "原料", title: "准备半导体", detail: "用半导体制作能发出或接收红外线的器件，也用它制作能感知磁场的芯片。" },
      { iconId: "chip", stage: "准备", title: "接入控制电路", detail: "把器件装到电路板上。红外接收器判断光束有没有到达，霍尔元件检测磁场变化。" },
      { iconId: "beam", stage: "加工", title: "排成一列光束", detail: "在门两边装上相对的发射器和接收器。有人经过挡住光线，控制器便能知道门口有遮挡。" },
      { iconId: "magnet", stage: "成形", title: "安装并校准位置", detail: "安装并调试光幕。使用磁感应定位的电梯会读取井道磁尺，让轿厢地板停得和楼层接近平齐。" },
    ],
    whyThisMaterial: {
      question: "光幕发现门口有人时，门会怎样？",
      answer: "当人挡住了它能检测到的光束，控制器会让关闭中的门重新打开。",
    },
    usedInExhibits: ['elevator-circuit'],
    scienceNote: "光幕覆盖范围和位置检测方式因设备而异。门快关上时，请等下一趟。",
  },
};
