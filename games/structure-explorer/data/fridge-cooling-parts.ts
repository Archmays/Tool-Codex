import type { FridgePartId } from '../fridge-cooling-3d';
import type { MaterialId } from './materials';

type FridgePart = { title:string; label:string; explanation:string; materials:readonly MaterialId[] };
export const fridgeParts: Record<FridgePartId, FridgePart> = {
  'evaporator-coil': {title:'箱内蒸发器',label:'蒸发器',explanation:'低压制冷剂在盘管里蒸发，从箱内吸热。食物和周围的空气便慢慢降温。',materials:['refrigerant','copper']},
  'compressor-unit': {title:'底部压缩机',label:'压缩机',explanation:'电机费力挤压制冷剂气体，让气体升温、升压。带着热量的气体接着流向后背。',materials:['copper']},
  'condenser-grid': {title:'后背冷凝管',label:'后背冷凝管',explanation:'高温制冷剂把热量传给房间里的空气，同时逐渐变成液体。空气流通，热量才容易散开。',materials:['copper','refrigerant']},
  'foam-and-gasket': {title:'保温夹层与磁吸门封',label:'保温层与门封',explanation:'泡沫夹层减慢热量传进箱内。四周的门封贴紧外壳，减少冷热空气交换。',materials:['polyurethane-foam','rubber']},
};
