import type { CameraPartId } from '../camera-optics-3d';

type PartMaterial = 'copper' | 'neodymium-magnet' | 'optical-glass' | 'cmos-silicon';
type Part = { title: string; label: string; explanation: string; materials: readonly PartMaterial[] };

export const cameraMaterialLabels: Record<PartMaterial, string> = {
  copper: '紫铜', 'neodymium-magnet': '钕铁硼磁铁', 'optical-glass': '光学玻璃', 'cmos-silicon': '感光硅片',
};
export const cameraParts: Record<CameraPartId, Part> = {
  'convex-lens-group': {
    title: '凸透镜对焦镜组', label: '凸透镜镜组',
    explanation: '镜片把光折向一起。音圈马达会把镜组向前或向后移，让清楚的像正好落在芯片上。景物靠近时，镜组通常要往前移。',
    materials: ['optical-glass', 'copper', 'neodymium-magnet'],
  },
  'aperture-iris': {
    title: '虹膜光圈叶片', label: '虹膜光圈',
    explanation: '薄叶片围成一个孔。孔开大，每一秒进的光就多。数值越小，孔越大。试试 f/2 和 f/8 的差别。',
    materials: [],
  },
  'shutter-and-cmos': {
    title: '机械快门帘与 CMOS 芯片', label: '快门与感光芯片',
    explanation: '快门决定光照多久。芯片在短时间里收下光，画面在这里上下、左右都倒了过来。',
    materials: ['cmos-silicon', 'copper'],
  },
  'screen-and-processor': {
    title: '取景屏与处理芯片', label: '屏幕与主控板',
    explanation: '处理芯片把感光格的信号合成彩色图，再把倒像转正。背屏显示的就是这张正过来的照片。',
    materials: ['cmos-silicon', 'copper'],
  },
};
