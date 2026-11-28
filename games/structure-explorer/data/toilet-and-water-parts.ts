import type { ToiletPartId } from '../toilet-and-water-3d';
import type { MaterialId } from './materials';

type PartMaterial='clay'|'rubber'|'glazed-ceramic'|'buoyant-polymer';
type ToiletPart={title:string;label:string;explanation:string;materials:readonly PartMaterial[]};
export const toiletMaterialLabels:Record<PartMaterial & MaterialId,string>={
  clay:'细黏土',rubber:'橡胶', 'glazed-ceramic':'施釉瓷','buoyant-polymer':'浮球塑料',
};
export const toiletParts:Record<ToiletPartId,ToiletPart>={
  'float-valve':{title:'浮球与进水杠杆',label:'浮球与进水阀',explanation:'水少时，浮球落下，杠杆打开进水阀。水面把浮球顶高后，杠杆压紧阀门，补水就停了。',materials:['buoyant-polymer','rubber']},
  'flapper-and-overflow':{title:'排水拍盖与溢流管',label:'拍盖与溢流管',explanation:'拍盖一抬，水从高处冲入便盆。水箱太满时，中央溢流管给多余的水留了一条排水路。',materials:['rubber']},
  'siphon-bend':{title:'越过高点的 S 形弯道',label:'S 形虹吸弯道',explanation:'水灌满弯道后，下行水柱把盆里的水带走。水位落低，空气进来，虹吸便结束。',materials:['clay','glazed-ceramic']},
  'odor-water-seal':{title:'U 形防臭水封',label:'U 形防臭水封',explanation:'虹吸结束后，小股补水留在 U 弯里。只要水封还在，下水道的臭气就很难穿过。',materials:['glazed-ceramic']},
};
