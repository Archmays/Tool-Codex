export const benches = new WeakMap<HTMLElement, { canPick(): boolean; name(id: string): string; miss(): void }>();

export function discovery(host: HTMLElement, heading: HTMLElement) {
  const bar = document.createElement('div');
  bar.className = 'discovery';
  bar.hidden = true;
  bar.innerHTML = '<span role="status"></span><button type="button">详情</button>';
  host.append(bar);
  const button = bar.querySelector('button')!;
  button.onclick = e => {
    e.stopPropagation();
    heading.tabIndex = -1;
    heading.focus({preventScroll:true});
    heading.scrollIntoView({block:'center'});
  };
  return (name?: string, detail = '') => {
    bar.hidden = !name;
    if (!name) return;
    host.classList.add('explored');
    const text = name + ' · ' + detail.split(/[。！？；]/)[0];
    if (bar.firstChild!.textContent !== text) bar.firstChild!.textContent = text;
  };
}
