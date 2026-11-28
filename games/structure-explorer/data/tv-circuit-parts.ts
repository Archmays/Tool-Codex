import type { TvPartId } from '../tv-circuit-3d';
import type { MaterialId } from './materials';

type TvPart = { title:string; label:string; explanation:string; material:MaterialId };
export const tvParts: Record<TvPartId,TvPart> = {
  'psu-board': {title:'电源板',label:'电源板',explanation:'墙插送来 220 V 交流电。经过保险丝与隔离降压，电源板分出待机、主板和背光所需的电。',material:'copper'},
  'main-board': {title:'主板',label:'主板',explanation:'主板从 HDMI 等入口接收声音和图像。它把图像送给逻辑板，把音频送往扬声器。',material:'copper'},
  'tcon-board': {title:'T-CON 逻辑板',label:'逻辑板',explanation:'这块板用扁平排线把图像信号送到屏幕，让每格液晶调整能透过多少光。',material:'liquid-crystal'},
  'backlight-and-speakers': {title:'LED 背光与双扬声器',label:'背光与扬声器',explanation:'LED 灯阵为液晶屏提供白光。扬声器里的音圈和磁体推动振膜，把音频信号变成声音。',material:'led-semiconductor'},
};
