import assert from 'node:assert/strict';
import test from 'node:test';
import { exhibits } from '../games/structure-explorer/data/exhibits.ts';
import { cameraMaterialIds, elevatorMaterialIds, evMaterialIds, fridgeMaterialIds, materialIds, materials, pencilMaterialIds, toiletMaterialIds, tvMaterialIds, washingMaterialIds, wiringMaterialIds } from '../games/structure-explorer/data/materials.ts';
import { pencilParts } from '../games/structure-explorer/data/pencil-parts.ts';

test('all twenty-six materials have complete, ordered provenance and reciprocal exhibit references', () => {
  assert.deepEqual(Object.keys(materials), materialIds);
  assert.equal(materialIds.length, 26);
  assert.deepEqual(exhibits.map(exhibit => exhibit.id), ['pencil', 'house-wiring', 'ev-circuit', 'elevator-circuit', 'tv-circuit', 'fridge-cooling', 'toilet-and-water', 'washing-machine', 'camera-optics']);
  assert.deepEqual(pencilMaterialIds, ['wood', 'graphite', 'clay', 'lacquer', 'glue', 'paper-fiber', 'rubber']);
  assert.deepEqual(wiringMaterialIds, ['copper', 'pvc-insulation', 'breaker-mechanism', 'earth-ground']);
  assert.deepEqual(evMaterialIds, ['lithium-cell', 'silicon-carbide', 'neodymium-magnet']);
  assert.deepEqual(elevatorMaterialIds, ['steel-wire-rope', 'infrared-sensor']);
  assert.deepEqual(tvMaterialIds, ['led-semiconductor', 'liquid-crystal']);
  assert.deepEqual(fridgeMaterialIds, ['refrigerant', 'polyurethane-foam']);
  assert.deepEqual(toiletMaterialIds, ['glazed-ceramic', 'buoyant-polymer']);
  assert.deepEqual(washingMaterialIds, ['stainless-steel', 'concrete-counterweight']);
  assert.deepEqual(cameraMaterialIds, ['optical-glass', 'cmos-silicon']);
  assert.deepEqual(exhibits.map(exhibit => exhibit.materialIds), [
    pencilMaterialIds, wiringMaterialIds, ['copper', ...evMaterialIds],
    ['copper', 'neodymium-magnet', ...elevatorMaterialIds],
    ['copper', 'neodymium-magnet', ...tvMaterialIds],
    ['copper', 'rubber', ...fridgeMaterialIds],
    ['clay', 'rubber', ...toiletMaterialIds],
    ['copper', 'rubber', ...washingMaterialIds],
    ['copper', 'neodymium-magnet', ...cameraMaterialIds],
  ]);
  assert.deepEqual(materials.copper.usedInExhibits, ['house-wiring', 'ev-circuit', 'elevator-circuit', 'tv-circuit', 'fridge-cooling', 'washing-machine', 'camera-optics']);
  assert.deepEqual(materials.rubber.usedInExhibits, ['pencil', 'fridge-cooling', 'toilet-and-water', 'washing-machine']);
  assert.deepEqual(materials.clay.usedInExhibits, ['pencil', 'toilet-and-water']);
  assert.deepEqual(materials['neodymium-magnet'].usedInExhibits, ['ev-circuit', 'elevator-circuit', 'tv-circuit', 'camera-optics']);
  for (const exhibit of exhibits) {
    assert.equal(new Set(exhibit.materialIds).size, exhibit.materialIds.length);
    for (const id of exhibit.materialIds) assert.ok(materials[id].usedInExhibits.includes(exhibit.id));
  }
  for (const [id, material] of Object.entries(materials)) {
    assert.equal(material.id, id);
    assert.ok(material.usedInExhibits.length);
    for (const exhibit of material.usedInExhibits) {
      assert.ok(exhibits.find(item => item.id === exhibit)?.materialIds.includes(id));
    }
    assert.equal(material.originSteps.length, 4);
    assert.deepEqual(material.originSteps.map(step => step.stage), ['原料', '准备', '加工', '成形']);
    assert.ok(material.traits.length >= 2 && material.traits.length <= 3);
    assert.match(material.swatchColor, /^#[a-f0-9]{6}$/);
  }
});

test('all seven part selections plus the whole pencil use registered materials', () => {
  assert.deepEqual(Object.keys(pencilParts), [
    'all', 'wood-upper', 'wood-lower', 'core', 'paint-upper', 'paint-lower', 'seam', 'tip',
  ]);
  for (const part of Object.values(pencilParts)) {
    assert.ok(part.materialIds.length);
    for (const id of part.materialIds) assert.ok(exhibits[0].materialIds.includes(id));
  }
});

test('learning data fields are populated and contain no identifying record fields or formats', () => {
  function check(value) {
    if (typeof value === 'string') {
      assert.ok(value.trim());
      assert.doesNotMatch(value, /身份证|出生日期|真实姓名|学校名称|\d{4}-\d{2}-\d{2}|\b1[3-9]\d{9}\b|[\w.-]+@[\w.-]+\.[a-z]{2,}/iu);
      return;
    }
    assert.ok(value && Object.values(value).length);
    Object.values(value).forEach(check);
  }
  [materials, exhibits, pencilParts].forEach(check);
});
