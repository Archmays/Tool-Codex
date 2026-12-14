import { AirPen, gesture, type Point } from './pen';
import type { HandLandmarker } from '@mediapipe/tasks-vision';
import './style.css';

export interface Unit { text: string; after?: string; before?: string; }
export function openAir(units: Unit[], english: boolean, signal: AbortSignal, letters = false) {
  const dialog = document.createElement('dialog');
  dialog.className = 'air-room' + (english ? ' air-en' : '');
  if (letters) dialog.classList.add('air-letters');
  dialog.setAttribute('aria-label', '书空练习');
  dialog.innerHTML = `
    <div class="air-row"><strong>书空</strong><span data-count></span><button data-exit>退出书空</button></div>
    <div class="air-sentence"></div>
    <div class="air-practice">
      <div class="air-layout">
        <aside><div class="air-target"></div>
          <div class="air-preview"><video muted playsinline></video><i></i></div>
          <button data-hide>隐藏预览</button>
        </aside>
        <section><canvas aria-label="我的书写"></canvas><div class="air-row"><b data-state role="status"></b><span data-ink></span></div></section>
      </div>
      <p>先伸食指和中指，移动圆点。收起中指写一笔，再伸出中指换位置。握拳暂停。</p>
      <div class="air-row">
        <button data-retry hidden>重新开启摄像头</button>
        <button data-undo>撤销一笔</button><button data-clear>清空重写</button>
        <label>活动范围 <select><option value=".52">小</option><option selected value=".72">中</option><option value=".92">大</option></select></label>
        <button data-prev>上一个</button><button data-next class="air-main">下一个</button>
      </div>
      <small>摄像头只在本机识别手势。退出后不保留画面和笔迹。</small>
    </div>
    <div class="air-final" hidden><h3>我的书写</h3><div></div><button data-back>返回练习</button></div>`;
  const get = <T extends HTMLElement = HTMLElement>(s: string) => dialog.querySelector<T>(s)!;
  const video = get<HTMLVideoElement>('video'), board = get<HTMLCanvasElement>('canvas');
  const pen = new AirPen(), drawings = units.map(() => [] as Point[][]);
  const labels = units.map(u => {
    const label = document.createElement('span');
    label.textContent = (u.before ?? '') + u.text + (u.after ?? '');
    get('.air-sentence').append(label);
    return label;
  });
  let index = 0, generation = 0, frame = 0, stream: MediaStream | undefined, tracker: HandLandmarker | undefined;
  let lastSide = '';
  const state = (s: string) => { if (get('[data-state]').textContent !== s) get('[data-state]').textContent = s; };
  function draw(canvas: HTMLCanvasElement, at: number, cursor?: Point) {
    const w = canvas.width, h = canvas.height;
    const c = canvas.getContext('2d')!;
    c.clearRect(0,0,w,h);
    c.beginPath();
    c.strokeStyle = '#b9cec9'; c.lineWidth = 2;
    if (english) {
      for (const y of [13,51,90,129]) { c.moveTo(0,h*y/142); c.lineTo(w,h*y/142); }
    } else {
      c.setLineDash([12,10]); c.moveTo(w/2,0); c.lineTo(w/2,h); c.moveTo(0,h/2); c.lineTo(w,h/2);
    }
    c.stroke(); c.setLineDash([]);
    c.strokeStyle = '#203d42'; c.lineWidth = english ? 8 : 15; c.lineJoin = c.lineCap = 'round';
    drawings[at].forEach((line,i) => {
      const first = line[0];
      c.beginPath(); c.moveTo(w*first.x,h*first.y); c.lineTo(w*first.x+.01,h*first.y);
      for (const p of line) c.lineTo(w*p.x,h*p.y);
      if (cursor && i === drawings[at].length-1) for (const p of pen.preview()) c.lineTo(w*p.x,h*p.y);
      c.stroke();
    });
    if (cursor) {
      c.beginPath(); c.arc(w*cursor.x,h*cursor.y,english ? 12 : 16,0,2*Math.PI);
      c.fillStyle = pen.writing ? '#c14d1e' : '#008575'; c.fill(); c.strokeStyle = 'white'; c.lineWidth = 3; c.stroke();
    }
    if (canvas === board) {
      const n = drawings[at].length;
      get('[data-ink]').textContent = n + ' 笔';
      get<HTMLButtonElement>('[data-undo]').disabled = get<HTMLButtonElement>('[data-clear]').disabled = !n;
    }
  }
  function reset(message?: string) {
    pen.reset(); draw(board,index);
    if (message && tracker) state(message);
  }
  function show(i: number) {
    index = i;
    get('[data-count]').textContent = (i+1) + ' / ' + units.length;
    labels.forEach((node,k) => node.classList.toggle('current',k === i));
    get('.air-target').textContent = units[i].text;
    get<HTMLButtonElement>('[data-prev]').disabled = !i;
    get('[data-next]').textContent = i === units.length-1 ? '完成' : letters ? '下一个字母' : english ? '下一个词' : '下一个字';
    board.width = letters ? 400 : 1000; board.height = english ? 400 : 1000;
    reset('伸出两指定位');
  }
  function stop() {
    generation++;
    cancelAnimationFrame(frame);
    stream?.getTracks().forEach(t => t.stop()); stream = undefined;
    video.srcObject = null;
    get('.air-preview').hidden = get('[data-hide]').hidden = true;
    tracker?.close(); tracker = undefined;
    lastSide = ''; reset();
  }
  function finish() {
    stop();
    get('.air-practice').hidden = true; get('.air-final').hidden = false;
    labels[index].classList.remove('current');
    const result = get('.air-final div'); result.replaceChildren();
    units.forEach((u,i) => {
      const sheet = document.createElement('canvas');
      sheet.width = board.width; sheet.height = board.height;
      draw(sheet,i);
      sheet.setAttribute('aria-label',u.text + '的书空结果');
      const part = document.createElement('span');
      part.append(u.before ?? '',sheet,u.after ?? ''); result.append(part);
    });
    get('[data-back]').focus();
  }
  function bounds() {
    const aspect = video.videoWidth / video.videoHeight;
    const scale = Number(get<HTMLSelectElement>('select').value);
    const width = scale * Math.min(1, board.width / board.height / aspect);
    const height = width * aspect * board.height / board.width;
    const rect = get('i');
    rect.style.width = width * 100 + '%'; rect.style.height = height * 100 + '%';
    return {aspect,width,height};
  }
  function read(now: number) {
    const {aspect,width,height} = bounds();
    const result = tracker!.detectForVideo(video,now);
    if (result.landmarks.length !== 1) {
      lastSide = '';
      return reset(result.landmarks.length ? '只留书写的那只手' : '请把手放到画面里');
    }
    const hand = result.landmarks[0], side = result.handedness[0][0].categoryName;
    if (lastSide && lastSide !== side) pen.reset();
    lastSide = side;
    const point = {x: .5 + (.5-hand[8].x)/width, y: .5 + (hand[8].y-.5)/height};
    if (point.x<0 || point.x>1 || point.y<0 || point.y>1) return reset('把指尖移回框内');
    const mode = gesture(hand,aspect);
    if (mode === 'stop' && !pen.writing && !pen.ready) return reset('暂停，伸出两指定位');
    pen.sample(mode,point,now,drawings[index]);
    state(pen.writing ? '正在书写' : mode === 'stop' ? '暂停' : !pen.ready ? '先伸出食指和中指定位' : mode === 'lift' ? '已抬笔，可以移动' : '准备落笔');
    draw(board,index,mode === 'stop' ? undefined : point);
  }
  function fail(message: string) {
    stop(); state(message); get('[data-retry]').hidden = false;
  }
  async function start() {
    stop();
    const id = generation;
    get('[data-retry]').hidden = true;
    if (!navigator.mediaDevices?.getUserMedia) return fail('请用本机 localhost、127.0.0.1 或 HTTPS 打开书房，并允许摄像头。');
    state('请允许使用摄像头');
    try {
      const camera = await navigator.mediaDevices.getUserMedia({video:{facingMode:'user',width:{ideal:640},height:{ideal:480}},audio:false});
      if (id !== generation) { camera.getTracks().forEach(t => t.stop()); return; }
      stream = camera;
      camera.getVideoTracks()[0].onended = () => { if (id === generation) fail('摄像头已断开'); };
      video.srcObject = camera; await video.play();
      if (id !== generation) return;
      get('[data-hide]').hidden = false;
      get('.air-preview').hidden = get('[data-hide]').textContent === '显示预览';
      state('正在加载本机手势识别…');
      const { createTracker } = await import('./tracker');
      if (id !== generation) return;
      const model = await createTracker();
      if (id !== generation) { model.close(); return; }
      tracker = model;
      let previous = -1, last = performance.now();
      function tick(now: number) {
        if (id !== generation) return;
        try {
          if (video.readyState >= 2 && previous !== video.currentTime) {
            previous = video.currentTime; last = now; read(now);
          } else if (now-last > 600) reset('画面停住了，请重新定位');
          frame = requestAnimationFrame(tick);
        } catch { fail('手势识别中断，请重试'); }
      }
      frame = requestAnimationFrame(tick);
    } catch (error) {
      if (id === generation) fail(error instanceof DOMException && error.name === 'NotAllowedError'
        ? '摄像头未获允许，请在浏览器中允许后重试' : stream ? '手势模型或画面加载失败，请重试' : '请检查摄像头是否连接或被占用');
    }
  }
  get('[data-retry]').onclick = start;
  get('[data-hide]').onclick = () => {
    const preview = get('.air-preview'); preview.hidden = !preview.hidden;
    get('[data-hide]').textContent = preview.hidden ? '显示预览' : '隐藏预览';
  };
  get('select').onchange = () => reset('伸出两指重新定位');
  get('[data-undo]').onclick = () => { drawings[index].pop(); reset('伸出两指重新定位'); };
  get('[data-clear]').onclick = () => { drawings[index] = []; reset('伸出两指重新定位'); };
  get('[data-prev]').onclick = () => show(index-1);
  get('[data-next]').onclick = () => index+1 < units.length ? show(index+1) : finish();
  get('[data-back]').onclick = () => {
    get('.air-final').hidden = true; get('.air-practice').hidden = false; show(index); void start();
  };
  const lifetime = new AbortController(), opts = {signal:lifetime.signal};
  function close() {
    if (lifetime.signal.aborted) return;
    lifetime.abort(); stop(); dialog.close(); dialog.remove();
  }
  get('[data-exit]').onclick = close;
  dialog.oncancel = close;
  signal.addEventListener('abort',close,opts);
  window.addEventListener('pagehide',close,opts);
  window.addEventListener('popstate',close,opts);
  document.addEventListener('visibilitychange',() => {
    if (document.hidden && !get('.air-practice').hidden) fail('摄像头已暂停，笔迹已保留');
  },opts);
  document.body.append(dialog); dialog.showModal(); show(0); void start();
}
