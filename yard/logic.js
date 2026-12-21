// 야드 계산 규칙 (화면·저장소와 분리, 시험 가능)
export function findIn(blocks, id) {
  for (const b of Object.values(blocks)) {
    for (let i = 0; i < b.bays.length; i++) {
      const t = b.bays[i].findIndex(c => c.id === id);
      if (t >= 0) return { block: b.id, bay: i, tier: t + 1, above: b.bays[i].length - t - 1 };
    }
  }
  return null;
}
export function blockersOf(blocks, cntr) {
  const l = findIn(blocks, cntr);
  return l ? blocks[l.block].bays[l.bay].slice(l.tier).map(c => c.id) : [];
}
export function locText(blocks, l) {
  return l ? blocks[l.block].name + ' ' + (blocks[l.block].labels[l.bay] || (l.bay + 1)) + '열 ' + l.tier + '단' : '-';
}
export function bayIssue(blocks, resIds, pick, blockId, i, rloc) {
  const b = blocks[blockId]; const st = b.bays[i];
  const lab = (b.labels[i] || (i + 1)) + '열';
  if (rloc && rloc.block === blockId && rloc.bay === i) return '반출 컨이 있는 열입니다';
  if (st.some(c => pick.indexOf(c.id) >= 0)) return '옮길 컨이 있는 열입니다';
  if (st.some(c => resIds[c.id])) return lab + '에 반출 예약 컨이 있어 위에 쌓으면 안 됩니다';
  if (st.length >= b.tiers) return lab + '은 ' + b.tiers + '단이 꽉 찼습니다';
  return '';
}
export function plan(blocks, resIds, pick, blockId, bay, cnt, rloc) {
  const b = blocks[blockId];
  if (bayIssue(blocks, resIds, pick, blockId, bay, rloc)) return null;
  const order = [bay].concat(b.bays.map((x, i) => i).filter(i => i !== bay).sort((x, y) => Math.abs(x - bay) - Math.abs(y - bay)));
  const slots = [];
  order.forEach(i => {
    if (slots.length >= cnt || bayIssue(blocks, resIds, pick, blockId, i, rloc)) return;
    for (let t = b.bays[i].length + 1; t <= b.tiers && slots.length < cnt; t++) slots.push([i, t]);
  });
  return slots.length >= cnt ? slots : null;
}
// 선택 토글: 누른 컨 하나만 선택/해제 (규격이 다르면 새로 선택)
export function togglePick(blocks, pick, id, exclude) {
  const l = findIn(blocks, id); if (!l || id === exclude) return pick;
  const curSize = pick.length ? blocks[findIn(blocks, pick[0]).block].size : null;
  let p = curSize && curSize !== blocks[l.block].size ? [] : pick.slice();
  const k = p.indexOf(id); if (k >= 0) p.splice(k, 1); else p.push(id);
  return p;
}
// 선택한 컨 위에 쌓여 있지만 선택 안 된 컨 (먼저 옮겨야 함)
export function aboveUnpicked(blocks, pick) {
  const out = [];
  pick.forEach(id => { const l = findIn(blocks, id); if (!l) return; blocks[l.block].bays[l.bay].slice(l.tier).forEach(c => { if (pick.indexOf(c.id) < 0 && out.indexOf(c.id) < 0) out.push(c.id); }); });
  return out;
}
// 이동 계산: 새 bays 상태와 기록 문구를 돌려줌 (원본은 건드리지 않음)
export function computeMove(blocks, pick, destBlock, slots, incoming) {
  const nb = {}; const touched = new Set([destBlock]);
  const clone = id => { if (!nb[id]) nb[id] = blocks[id].bays.map(st => st.slice()); return nb[id]; };
  let moved = [], fromTxt = '';
  if (incoming) moved = [incoming];
  else {
    const locs = pick.map(id => findIn(blocks, id)).filter(Boolean).sort((a, b) => b.tier - a.tier);
    if (locs.length) { const last = locs[locs.length - 1]; fromTxt = blocks[last.block].name + ' ' + (blocks[last.block].labels[last.bay] || last.bay + 1) + '열'; }
    locs.forEach(l => { touched.add(l.block); const arr = clone(l.block)[l.bay]; const top = arr[arr.length - 1]; if (!top || top.id !== blocks[l.block].bays[l.bay][l.tier - 1].id) throw new Error('order'); moved.push(arr.pop()); });
  }
  const dest = clone(destBlock);
  moved.forEach((c, k) => dest[slots[k][0]].push(c));
  const b = blocks[destBlock];
  const bays = Array.from(new Set(slots.map(x => b.labels[x[0]] || x[0] + 1))).join('·');
  const ts = slots.map(x => x[1]);
  const where = b.name + ' ' + bays + '열 ' + (ts.length > 1 ? Math.min.apply(null, ts) + '~' + Math.max.apply(null, ts) : ts[0]) + '단';
  return { newBays: nb, touched: Array.from(touched), moved, fromTxt, where };
}
