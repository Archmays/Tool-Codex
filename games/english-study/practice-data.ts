export const lessons = [
  '短音 a 和 e', '短音 i 和 o', '听清开头和结尾', '两个字母一个音',
  '相邻的辅音', '长音 a 和 i', '尾音和不出声的 e', '元音搭档',
];

// A bracketed spelling unit is the focus. Split vowels have two linked parts.
const groups = [
  ['c[a]t 猫', '[a]t 在', 'c[a]n 能够', 'm[a]n 男人', 'b[e]d 床', 'r[e]d 红色'],
  ['b[i]g 大的', '[i]n 在里面', '[i]t 它', 't[e]n 十', 'h[o]t 热的', 'd[o]g 狗'],
  ['[u]p 向上', 'le[t] 让', 'ge[t] 得到', '[y]es 是的', 'o[n] 在上面', 'an[d] 和'],
  ['fi[sh] 鱼', '[th]is 这个', '[th]in 薄的', '[ch]eck 检查', 'lun[ch] 午餐', 'su[ch] 这样的'],
  ['bla[ck] 黑色', 'mi[lk] 牛奶', 'de[sk] 书桌', 'te[st] 测验', 'we[st] 西边', 're[st] 休息'],
  ['m[a]k[e] 制作', 'l[a]k[e] 湖', 'n[a]m[e] 名字', 'b[i]k[e] 自行车', 'l[i]k[e] 喜欢', 'k[i]t[e] 风筝'],
  ['h[o]m[e] 家', 'h[o]p[e] 希望', 'n[o]t[e] 便条', 'r[i]d[e] 骑', 't[i]m[e] 时间', 'n[i]n[e] 九'],
  ['b[oa]t 小船', 'r[oa]d 路', 'g[oa]l 目标', 'pl[ay] 玩', 'st[ay] 留下', 'tr[ai]n 火车'],
];

const sounds: Record<string, string> = {
  a: '短音 /æ/，嘴巴张大一点。', e: '短音 /ɛ/，听听它和 cat 中间有什么不同。',
  i: '短音 /ɪ/，轻轻读，不拖长。', o: '听短 o，注意嘴巴张开的样子。',
  u: '先发 /ʌ/，再合上双唇。', t: '舌尖轻轻收住 /t/，后面不加元音。',
  y: '开头的 /j/，像说英语的 you。', n: '末尾 /n/，舌尖抵住上齿龈。',
  d: '最后还有很轻的 /d/，别漏掉。', sh: '两个字母合起来发 /ʃ/，像轻声请人安静。',
  th: '舌尖放在上下牙之间，轻轻吹气 /θ/。', ch: '两个字母合起来发 /tʃ/。听它在开头还是结尾。',
  ck: '写两个字母，只发一个 /k/。', lk: '先 /l/ 再 /k/，两个音都要留住。',
  sk: '先 /s/ 再 /k/，和 black 的结尾比一比。', st: '先 /s/ 再 /t/，别漏掉最后一下。',
  a_e: '中间读字母 A 的名字 /eɪ/，末尾 e 不出声。',
  i_e: '中间读字母 I 的名字 /aɪ/，末尾 e 不出声。',
  o_e: '中间读字母 O 的名字 /oʊ/，末尾 e 不出声。',
  oa: '两个字母一起读 /oʊ/，和 home 的元音一样。',
  ay: '这里 /eɪ/ 在词尾，用 ay。', ai: '这里 /eɪ/ 在词中，用 ai。和 play 比一比。',
};

export const sets = groups.map(group => group.map(line => {
  const [pattern, meaning] = line.split(' ');
  const pieces = pattern.split(/(\[[a-z]+\])/).filter(Boolean);
  const parts = pieces.flatMap(part => part.startsWith('[')
    ? [{ text: part.slice(1,-1), focus: true }]
    : Array.from(part, text => ({ text, focus: false })));
  const word = parts.map(p => p.text).join('');
  const focus = parts.filter(p => p.focus).map(p => p.text).join('_');
  const tip = word === 'this' ? '舌尖放在上下牙之间，喉咙振动，发 /ð/。'
    : word === 'dog' ? '听中间的元音。不同口音里，它和 hot 不一定押韵。' : sounds[focus];
  return { word, meaning, parts, tip, focus, missing: focus.replace('_', '') };
}));
export type PracticeWord = typeof sets[number][number];
export const bank = new Map(sets.flat().map(item => [item.word, item]));

export function shuffled(items: PracticeWord[]): PracticeWord[] {
  const result = [...items];
  for (let i = result.length-1; i > 0; i--) {
    const j = Math.floor(Math.random()*(i+1));
    [result[i],result[j]] = [result[j],result[i]];
  }
  return result;
}
