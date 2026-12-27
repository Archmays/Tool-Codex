const animals = ["🐼", "🐸", "🐯", "🐙", "🐳", "🐥", "🐰", "🦋", "🐞"];
const animalNames = ["熊猫", "青蛙", "老虎", "章鱼", "鲸鱼", "小鸡", "兔子", "蝴蝶", "瓢虫"];

function series(folder: string, names: string[]) {
  return names.map((name, i) => ({
    name, text: "", src: import.meta.env.BASE_URL + "sudoku/" + folder + "/" + (i + 1) + ".webp",
  }));
}

const casts = {
  "嗨！道奇": series("hey-duggee", ["道奇", "海皮", "贝蒂", "伊妮德", "罗利", "塔格", "诺莉", "淘气猴", "蜘蛛"]),
  "海绵宝宝": series("spongebob", ["海绵宝宝", "派大星", "蟹老板", "章鱼哥", "小蜗", "珊迪", "痞老板", "凯伦", "泡芙阿姨"]),
  "海底小纵队": series("octonauts", ["巴克队长", "呱唧", "章教授", "突突兔", "皮医生", "小萝卜", "达西西", "谢灵通", "蓝鲸"]),
  "汪汪队立大功": series("paw-patrol", ["阿奇", "毛毛", "小砾", "天天", "灰灰", "莱德", "路马", "珠珠", "小克"]),
  "布鲁伊": series("bluey", ["布丽", "宾果", "可可", "士力架", "克洛伊", "拉斯蒂", "外公", "莱拉", "卡莉普索老师"]),
  "小猪佩奇": series("peppa-pig", ["佩奇", "小象艾米丽", "长颈鹿杰拉尔德", "小狗丹尼", "小兔瑞贝卡", "猪爸爸", "小狐狸弗雷迪", "斑马佐伊", "鼹鼠莫莉"]),
  "小马宝莉": series("my-little-pony", ["紫悦", "苹果嘉儿", "云宝", "碧琪", "穗龙", "柔柔", "珍奇", "月亮公主", "苹果丽丽"]),
  "奇妙萌可": series("teenieping", ["爱心萌可", "智慧萌可", "希望萌可", "勇猛萌可", "开心萌可", "自信萌可", "Princeping", "Jellyping", "Lemonping"]),
  "颜色积木": series("colourblocks", ["红色", "蓝色", "黄色", "绿色", "紫色", "橙色", "黑色", "粉色", "棕色"]),
  "疯狂动物城": series("zootopia", ["朱迪·霍普斯", "尼克·王尔德", "本杰明·克劳豪泽", "盖瑞", "闪电", "大先生", "博戈局长", "芬尼克", "黎明·贝尔韦瑟"]),
  "盖比的娃娃屋": series("gabbys-dollhouse", ["熊猫猫", "枕头猫", "盖比", "美人鱼猫", "蛋糕猫", "盒子宝宝", "仙女猫", "猫咪车", "猫鼠"]),
  "托马斯和朋友们": series("thomas", ["托马斯", "詹姆斯", "培西", "胖总管", "托比", "安妮", "哈罗德", "巴蒂", "唐纳德"]),
  "屁屁侦探": series("oshiri-tantei", ["屁屁侦探", "布朗", "怪盗U", "马尔济斯局长", "くびふとし", "怪盗G", "たなかメガネ", "みみとがり", "怪盗B"]),
  "工作细胞": series("cells-at-work", ["红细胞", "白细胞", "血小板", "杀手T细胞", "树突状细胞", "嗜酸性粒细胞", "巨噬细胞", "B细胞", "辅助性T细胞"]),
  "寻梦环游记": series("coco", ["米格·里韦拉", "佩皮塔", "埃琳娜奶奶", "埃克托·里韦拉", "丹丹", "恩里克·里韦拉", "伯托叔叔", "路易莎·里韦拉", "胡里奥曾祖父"]),
  "有兽焉": series("youshouyan", ["辟邪", "天禄", "葡萄", "四不像", "兔爷", "徐大山", "帝江", "小荔枝", "凤皇"]),
  "猫和老鼠": series("tom-and-jerry", ["汤姆", "杰瑞", "小鸭夸克", "布奇", "斯派克", "图多盖洛", "泰克", "泰菲", "外星人"]),
  "哆啦A梦": series("doraemon", ["哆啦A梦", "哆啦美", "大雄", "胖虎", "静香", "小夫", "可罗", "老师", "骨川夫人"]),
};

const stars = ["海绵宝宝", "海底小纵队", "哆啦A梦", "布鲁伊", "小马宝莉", "小猪佩奇", "汪汪队立大功", "嗨！道奇", "猫和老鼠"] as const;
export const themes = new Map([
  ["动画明星", stars.map(title => casts[title][0])],
  ...Object.entries(casts),
]);

export function symbol(theme: string, value: number): { name: string; text: string; src?: string } {
  if (theme === "小动物") return { text: animals[value - 1], name: animalNames[value - 1] };
  return themes.get(theme)?.[value - 1] ?? { text: String(value), name: String(value) };
}
