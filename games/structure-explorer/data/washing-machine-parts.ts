import type { WashingPartId } from '../washing-machine-3d';

type PartMaterial = 'copper' | 'rubber' | 'stainless-steel' | 'concrete-counterweight';
type WashingPart = { title: string; label: string; explanation: string; materials: readonly PartMaterial[] };

export const washingMaterialLabels: Record<PartMaterial, string> = {
  copper: '紫铜', rubber: '橡胶', 'stainless-steel': '不锈钢', 'concrete-counterweight': '配重块',
};

export const washingParts: Record<WashingPartId, WashingPart> = {
  'drum-and-lifters': {
    title: '内筒与提升筋', label: '内筒与提升筋',
    explanation: '三根提升筋把湿衣服带到上方。衣服掉回水里，水流带走污渍。甩干时，水还会穿过内筒的小孔。',
    materials: ['stainless-steel', 'copper'],
  },
  'air-tube-and-valve': {
    title: '气压管与进水阀', label: '气压管与进水阀',
    explanation: '水位升高时，水压紧细管里的空气。顶部传感器测到气压达标，便通知电磁阀关水。',
    materials: ['rubber', 'copper'],
  },
  'counterweight-and-springs': {
    title: '配重块与减震器', label: '配重块与减震器',
    explanation: '沉重的混凝土块让外筒更稳。上方弹簧托着外筒，下方减震器减小晃动。衣服偏到一边时，电脑先降速匀衣。',
    materials: ['concrete-counterweight', 'rubber'],
  },
  'door-lock-and-pump': {
    title: '安全门锁与排水泵', label: '门锁与排水泵',
    explanation: '排水泵把水抽到排水管里。滚筒还在转或筒内水太多时，门锁会拦住机门。排净水并停稳后，才能开门。',
    materials: ['rubber', 'copper'],
  },
};
