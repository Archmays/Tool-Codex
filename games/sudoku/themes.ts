export type Theme = { name: string; items: { name: string; src: string }[] };
export const packKey = "sudoku-characters-v1";
export const animals = ["🐼", "🐸", "🐯", "🐙", "🐳", "🐥", "🐰", "🦋", "🐞"];
const animalNames = ["熊猫", "青蛙", "老虎", "章鱼", "鲸鱼", "小鸡", "兔子", "蝴蝶", "瓢虫"];

export function parsePack(raw: string): Theme[] {
  const sets: Theme[] = JSON.parse(raw);
  const names = new Set(["数字", "小动物"]);
  const label = (s: string) => typeof s === "string" && s.length <= 36 && s.trim().length > 0;
  if (!Array.isArray(sets) || !sets.length || sets.length > 40) throw new Error("角色包无效");
  for (const set of sets) {
    if (!label(set.name) || names.has(set.name) || !Array.isArray(set.items) || set.items.length !== 9
      || set.items.some(item => !label(item.name) || typeof item.src !== "string"
        || !/^data:image\/webp;base64,[A-Za-z0-9+/]+=*$/.test(item.src))
      || new Set(set.items.map(item => item.src)).size !== 9) throw new Error("角色包无效");
    names.add(set.name);
  }
  return sets;
}

export function symbol(theme: string, sets: Theme[], value: number) {
  const item = sets.find(s => s.name === theme)?.items[value - 1];
  if (item) return { text: "", name: item.name, src: item.src };
  if (theme === "小动物") return { text: animals[value - 1], name: animalNames[value - 1] };
  return { text: String(value), name: String(value) };
}
