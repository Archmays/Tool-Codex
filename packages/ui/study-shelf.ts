export interface StoragePort {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

export interface ShelfData { version: 1; recent: string[]; favorites: string[] }

export class StudyShelf<T extends ShelfData> {
  notice = '';
  writable = true;
  private stored: string | null = null;

  constructor(private storage: StoragePort, private key: string, readonly state: T,
              private accepts: (value: string) => boolean) {
    try {
      this.stored = storage.getItem(key);
      if (this.stored === null) return;
      const data = JSON.parse(this.stored);
      const list = (a: unknown, limit: number) => Array.isArray(a) && a.length <= limit &&
        a.every(item => typeof item === 'string' && accepts(item));
      // Older character shelves can contain up to 128 recent entries.
      const grid = 'grid' in state;
      if (data?.version !== 1 || !list(data.recent, grid ? 128 : 24) || !list(data.favorites, 128)
          || (grid && typeof data.grid !== 'boolean')) throw Error('Unknown shelf format');
      if (grid) state.grid = data.grid;
      state.recent = data.recent.slice(0, 24);
      state.favorites = data.favorites;
    } catch {
      this.writable = false;
      this.notice = '本地记录暂不可读，原记录已保留。本次更改只在当前页面有效。';
    }
  }

  save() {
    if (!this.writable) return;
    try {
      if (this.storage.getItem(this.key) !== this.stored) {
        this.writable = false;
        this.notice = '本地记录已被其他页面或保险箱更新。请刷新查看，本页不会覆盖它。';
        return;
      }
      const raw = JSON.stringify(this.state);
      if (raw !== this.stored) this.storage.setItem(this.key, raw);
      this.stored = raw;
      this.notice = '';
    } catch {
      this.writable = false;
      this.notice = '无法保存本地记录，本次更改只在当前页面有效。';
    }
  }

  visit(item: string) {
    if (!this.accepts(item)) return;
    this.state.recent = [item, ...this.state.recent.filter(x => x !== item)].slice(0, 24);
    this.save();
  }

  favorite(item: string) {
    if (!this.accepts(item)) return;
    const list = this.state.favorites;
    if (list.includes(item)) this.state.favorites = list.filter(x => x !== item);
    else if (list.length < 128) list.push(item);
    else { if (this.writable) this.notice = '已收藏 128 项，请先移除一些收藏。'; return; }
    this.save();
  }
}
