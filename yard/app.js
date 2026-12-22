import { hasFirebase, demoStore, firebaseStore, today, hhmm, baysKey } from './store.js?v=20261222-1';
import { DEFAULT_SITE, SUPER_ADMIN } from './config.js?v=20261222-1';
import { SHEET_LAYOUT } from './layout.js?v=20261222-1';
import { findIn, blockersOf, locText, bayIssue, plan, togglePick, computeMove, aboveUnpicked } from './logic.js?v=20261222-1';

const DEF_SH = {
  AT: { n: '셀라니즈AT', bg: '#2F6DB5', fg: '#FFFFFF' }, EM: { n: '셀라니즈EM(9076·9391)', bg: '#1C7F7B', fg: '#FFFFFF' },
  MM: { n: '셀라니즈MM', bg: '#6E56B0', fg: '#FFFFFF' }, KEP: { n: '셀라니즈KEP', bg: '#3B4C9B', fg: '#FFFFFF' },
  KH: { n: '금호석유', bg: '#8F5A17', fg: '#FFFFFF' }, BA: { n: '바스프', bg: '#3E7F3A', fg: '#FFFFFF' },
  WL: { n: '웨스트레이크', bg: '#A83E72', fg: '#FFFFFF' }, PO: { n: 'POM', bg: '#5B6E1E', fg: '#FFFFFF' },
  MR: { n: 'MER', bg: '#4F4F7A', fg: '#FFFFFF' }, SY: { n: '세양', bg: '#1F4E5F', fg: '#FFFFFF' },
  LS: { n: '리징(반납보류)', bg: '#A7B0BC', fg: '#1B2433' }, MT: { n: '공컨', bg: '#C8D8C2', fg: '#1B2433' },
  NA: { n: '화주 미지정', bg: '#D9DEE5', fg: '#1B2433' }
};
let SH = Object.assign({}, DEF_SH);
const PALETTE = ['#2F6DB5', '#1C7F7B', '#6E56B0', '#3B4C9B', '#8F5A17', '#3E7F3A', '#A83E72', '#5B6E1E', '#4F4F7A', '#1F4E5F', '#C0392B', '#D35400', '#B7950B', '#117A65', '#1A5276', '#7D3C98', '#AF601A', '#566573', '#0E6655', '#922B21', '#2874A6', '#239B56', '#E67E22', '#F1C40F', '#48C9B0', '#5DADE2', '#AF7AC5', '#EC7063', '#A9CCE3', '#F5B7B1', '#D7BDE2', '#ABEBC6', '#F9E79F', '#C8D8C2', '#A7B0BC', '#D9DEE5'];
function fgFor(hex) { const h = hex.replace('#', ''); const r = parseInt(h.substr(0, 2), 16), g = parseInt(h.substr(2, 2), 16), b = parseInt(h.substr(4, 2), 16); return (0.299 * r + 0.587 * g + 0.114 * b) > 150 ? '#1B2433' : '#FFFFFF'; }
function buildSH(site) { const m = Object.assign({}, DEF_SH); const c = (site && site.shippers) || {}; Object.keys(c).forEach(k => { m[k] = Object.assign({}, m[k] || {}, c[k], { fg: fgFor(c[k].bg || (m[k] || {}).bg || '#D9DEE5') }); }); return m; }
const shKeys = () => Object.keys(SH).filter(k => !SH[k].hidden);
const shOf = k => SH[k] || SH.NA;
const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const ROLE_N = { admin: '관리자', office: '사무실', equip: '장비', view: '보기 전용' };

let store; const S = {
  user: null, role: null, siteId: (new URLSearchParams(location.search).get('site')) || DEFAULT_SITE.id,
  data: { site: null, blocks: {}, jobs: [], res: [], logs: [] }, ready: false, err: '',
  tab: 'eq', sel: null, pick: [], dest: null, arm: false, toast: '', panelHidden: false, busy: false,
  zoom: 1.2, tvZoom: 1, resDay: 0, resDate: today(0), resQ: '', inForm: { car: '', cntr: '', size: '20', sh: 'NA' }, members: null
};
const $app = document.getElementById('app');
const set = p => { Object.assign(S, p); render(); };

/* ---------- 계산 ---------- */
function resMap() { const m = {}; S.data.res.filter(r => r.status !== '상차완료').forEach(r => { m[r.cntr] = r; }); return m; }
function ctx() {
  const B = S.data.blocks;
  const job = S.sel && S.sel.t === 'in' ? S.data.jobs.find(j => j.id === S.sel.id && j.status === '도착') || null : null;
  const rsel = S.sel && S.sel.t !== 'in' ? S.data.res.find(r => r.id === S.sel.id && r.status !== '상차완료') || null : null;
  const rloc = rsel ? findIn(B, rsel.cntr) : null;
  return { B, job, rsel, rloc };
}
function dayOff(date) { const a = new Date(date + 'T00:00:00'), b = new Date(today(0) + 'T00:00:00'); return Math.round((a - b) / 86400000); }
function dayTag(date) { const d = dayOff(date); return d <= 0 ? (d < 0 ? '지연' : '긴급') : 'D-' + d; }
function dayColor(date) { const d = dayOff(date); return d <= 0 ? '#D62828' : (d === 1 ? '#E07010' : '#B5730A'); }
function canEdit() { return S.role === 'admin' || S.role === 'office' || S.role === 'equip'; }
function isOffice() { return S.role === 'admin' || S.role === 'office'; }

/* ---------- 저장 ---------- */
async function commit(ch, okMsg) {
  if (S.busy) return; S.busy = true; render();
  try { await store.commit(S.siteId, ch); S.busy = false; set({ toast: okMsg || '' }); }
  catch (e) { S.busy = false; set({ toast: e.message === 'conflict' || e.message === 'order' ? '다른 장비가 먼저 바꿨습니다. 화면을 확인하고 다시 해 주세요' : '저장 실패: ' + (e.code || '') + ' ' + (e.message || e) , dest: null }); }
}
function expectOf(ids) { const o = {}; ids.forEach(id => { o[id] = baysKey(S.data.blocks[id].bays); }); return o; }
function blocksOut(nb) { const o = {}; Object.keys(nb).forEach(id => { o[id] = nb[id]; }); return o; }

function confirmAction() {
  const { B, job, rsel, rloc } = ctx(); const rm = resMap();
  if (rsel && rloc && S.arm && rloc.above === 0 && rsel.status === '도착') {
    const nb = B[rloc.block].bays.map(st => st.slice()); nb[rloc.bay].pop();
    S.sel = null; S.pick = []; S.arm = false;
    return commit({ expect: expectOf([rloc.block]), blocks: { [rloc.block]: nb }, res: { [rsel.id]: { status: '상차완료', open: false, doneAt: Date.now() } }, log: rsel.cntr + ' 상차 완료 (' + locText(B, rloc) + ')' }, '상차 완료');
  }
  if (!S.dest) return;
  const cnt = job ? 1 : S.pick.length;
  const slots = plan(B, rm, S.pick, S.dest.block, S.dest.bay, cnt, rloc); if (!slots) return;
  let mv;
  try { mv = computeMove(B, S.pick, S.dest.block, slots, job ? { id: job.cntr, sh: job.sh || 'NA', note: '', inAt: today(0) } : null); }
  catch (e) { return set({ toast: '화면이 바뀌었습니다. 다시 선택해 주세요', dest: null, pick: [] }); }
  const ch = { expect: expectOf(mv.touched), blocks: blocksOut(mv.newBays) };
  let msg;
  if (job) { ch.jobs = { [job.id]: { status: '적재', open: false, loc: mv.where, doneAt: Date.now() } }; ch.log = job.cntr + ' 반입 적재 → ' + mv.where; msg = '적재 완료'; S.sel = null; S.pick = []; }
  else {
    ch.log = mv.moved.length + '개 ' + mv.fromTxt + ' → ' + mv.where + ' (' + mv.moved.map(c => c.id).join(', ') + ')';
    msg = mv.moved.length + '개 이동 완료'; S.pick = [];
    if (rsel) { const after = Object.assign({}, B); Object.keys(mv.newBays).forEach(id => { after[id] = Object.assign({}, B[id], { bays: mv.newBays[id] }); });
      const rest = blockersOf(after, rsel.cntr); S.pick = rest;
      if (!rest.length) { if (rsel.status === '도착') msg = '막힌 컨 정리 완료 · 반출 컨을 두 번 누르면 상차'; else { S.sel = null; msg = '사전작업 완료 · 바로 상차 가능'; } } }
  }
  S.dest = null; S.arm = false; S.panelHidden = false;
  return commit(ch, msg);
}
function onCell(blockId, i, t, id) {
  if (!canEdit()) return;
  const { B, job, rsel, rloc } = ctx(); const rm = resMap();
  if (S.dest) {
    const slots = plan(B, rm, S.pick, S.dest.block, S.dest.bay, job ? 1 : S.pick.length, rloc);
    if (slots && S.dest.block === blockId && slots.some(x => x[0] === i && x[1] === t)) return confirmAction();
  }
  if (id) {
    if (rsel && id === rsel.cntr) {
      if (rloc.above > 0) return set({ toast: '막고 있는 컨 ' + rloc.above + '개를 먼저 옮기세요' });
      if (rsel.status !== '도착') return set({ toast: '사전작업 완료 · 기사가 도착하면 상차합니다' });
      if (S.arm) return confirmAction();
      return set({ arm: true, dest: null, toast: '' });
    }
    const sel = job ? null : S.sel;
    return set({ sel, pick: togglePick(B, job ? [] : S.pick, id, rsel ? rsel.cntr : null), dest: null, arm: false, toast: '', panelHidden: false });
  }
  const cnt = job ? 1 : S.pick.length;
  if (!job && cnt) { const ab = aboveUnpicked(B, S.pick); if (ab.length) return set({ toast: '선택한 컨 위에 ' + ab.length + '개가 쌓여 있어 이대로는 옮길 수 없습니다 · 노란 점선 컨도 함께 선택하세요' }); }
  if (!cnt) return set({ toast: rsel ? '먼저 옮길 컨을 누르세요' : '옮길 컨을 먼저 누르세요 · 반입 하차는 왼쪽에서 반입 건을 고르세요' });
  const need = job ? job.size : B[findIn(B, S.pick[0]).block].size;
  if (B[blockId].size !== need) return set({ toast: need + 'ft 컨은 ' + need + 'ft 구역에만 놓을 수 있습니다' });
  const issue = bayIssue(B, rm, S.pick, blockId, i, rloc); if (issue) return set({ toast: issue });
  if (!plan(B, rm, S.pick, blockId, i, cnt, rloc)) return set({ toast: B[blockId].name + '에 ' + cnt + '개 놓을 공간이 부족합니다' });
  set({ dest: { block: blockId, bay: i }, arm: false, toast: '' });
}
function selectTask(t, id) {
  if (S.sel && S.sel.id === id) return set({ sel: null, pick: [], dest: null, arm: false, toast: '', panelHidden: false });
  const r = t !== 'in' ? S.data.res.find(x => x.id === id) : null;
  set({ sel: { t, id }, pick: r ? blockersOf(S.data.blocks, r.cntr) : [], dest: null, arm: false, toast: '', panelHidden: false });
}

/* ---------- 화면 조각 ---------- */
function blocksSorted() { return Object.values(S.data.blocks).sort((a, b) => a.order - b.order); }
function mapHTML(mode) {
  const { B, job, rsel, rloc } = ctx(); const rm = resMap();
  const z = mode === 'tv' ? S.tvZoom : S.zoom;
  const absMode = Object.values(S.data.blocks).some(b => b.gx !== null);
  const zr = absMode && z < 1 ? 1 : z, sc = absMode && z < 1 ? z : 1;
  const cw = Math.round(56 * zr), ch = Math.round(30 * zr), fs = z >= 1.5 ? 11 : (z >= 0.8 ? 10 : 9), bw = z >= 1.5 ? 3 : 2;
  const cnt = job ? 1 : S.pick.length;
  const slots = mode !== 'tv' && S.dest ? plan(B, rm, S.pick, S.dest.block, S.dest.bay, cnt, rloc) || [] : [];
  const need = mode === 'tv' ? null : (job ? job.size : (S.pick.length ? B[findIn(B, S.pick[0]).block].size : null));
  const blockers = (rsel ? blockersOf(B, rsel.cntr) : []).concat(mode === 'tv' ? [] : aboveUnpicked(B, S.pick));
  const newToday = new Set(S.data.jobs.filter(j => j.status === '적재').map(j => j.cntr));
  const tv = mode === 'tv';
  const list = blocksSorted(); const useAbs = list.some(b => b.gx !== null);
  const uw = cw + 3, uh = Math.round((ch + 3) * 1.12); const pos = {}; let W = 0, H = 0;
  if (useAbs) {
    let maxY = 0; list.forEach(b => { if (b.gx !== null) maxY = Math.max(maxY, b.gy + b.tiers + 3); });
    let fx = 0, fy = maxY + 2;
    list.forEach(b => { let gx = b.gx, gy = b.gy;
      if (gx === null) { if (fx + b.bays.length > 60) { fx = 0; fy += 8; } gx = fx; gy = fy; fx += b.bays.length + 3; }
      pos[b.id] = [gx * uw, gy * uh]; const w = b.bays.length * cw + (b.bays.length - 1) * 3 + 20;
      W = Math.max(W, gx * uw + w + 10); H = Math.max(H, gy * uh + (b.tiers + 2) * (ch + 3) + 60); });
  } else { W = 0; }
  if (tv) { S._tvW = W * sc; } else { S._mapW = W * sc; S._uw = uw; S._uh = uh; S._sc = sc; }
  return (useAbs ? '<div style="width:' + Math.ceil(W * sc) + 'px;height:' + Math.ceil(H * sc) + 'px"><div class="map abs" style="width:' + W + 'px;height:' + H + 'px;transform:scale(' + sc + ');transform-origin:0 0">' : '<div class="map">') + list.map(b => {
    const brk = b.br && !useAbs ? '<div class="brk"></div>' : '';
    const nb = b.bays.length; const w = nb * cw + (nb - 1) * 3 + 20;
    const focus = !tv && ((rloc && rloc.block === b.id) || (S.dest && S.dest.block === b.id));
    const dim = need && b.size !== need && !(rloc && rloc.block === b.id);
    const free = b.bays.reduce((a, st) => a + b.tiers - st.length, 0);
    const ps = useAbs ? 'position:absolute;left:' + pos[b.id][0] + 'px;top:' + pos[b.id][1] + 'px;' : '';
    let h = '<div class="blk' + (tv ? ' tv' : '') + (focus ? ' focus' : '') + '" style="' + ps + 'width:' + w + 'px;opacity:' + (dim ? 0.4 : 1) + '">';
    h += '<div class="bh' + (S.layEdit && !tv ? ' drag' : '') + '"' + (S.layEdit && !tv ? ' data-drag="' + b.id + '"' : '') + '><b>' + esc(b.name) + '</b>' + (S.layEdit && !tv ? '<button class="ren" data-a="rename" data-id="' + b.id + '">이름 변경</button>' : '') + '<span>' + b.size + 'ft · 빈 ' + free + '</span></div><div class="bays">';
    b.bays.forEach((st, i) => {
      h += '<div class="bay" style="width:' + cw + 'px">';
      for (let t = b.tiers; t >= 1; t--) {
        const c = st[t - 1];
        let bg, fg, bd, bs = 'solid', txt = '';
        if (!c) {
          const k = S.dest && S.dest.block === b.id ? slots.findIndex(x => x[0] === i && x[1] === t) : -1;
          if (k >= 0) { bg = '#D7F2E5'; fg = '#0B5A3C'; bd = '#0B7A50'; bs = 'dashed'; txt = k === slots.length - 1 ? '완료' : String(k + 1); }
          else { bg = tv ? '#26374D' : '#F4F6F9'; fg = '#5B6778'; bd = tv ? '#26374D' : '#E1E6ED'; }
        } else {
          const sh = shOf(c.sh); const r = rm[c.id]; let tag = '';
          bg = sh.bg; fg = sh.fg; bd = sh.bg;
          if (newToday.has(c.id) || c.inAt === today(0)) bd = '#2FB36B';
          if (r) { bd = dayOff(r.date) <= 0 ? '#D62828' : '#F08A24'; tag = dayTag(r.date); }
          if (!tv) {
            if (rsel && c.id === rsel.cntr) { bd = '#D62828'; tag = S.arm ? '한번 더' : '반출'; }
            else if (S.pick.indexOf(c.id) >= 0) { bd = '#0B3D91'; bg = '#DCE7FA'; fg = '#0B3D91'; tag = '선택'; }
            else if (blockers.indexOf(c.id) >= 0) { bd = '#E0A800'; bs = 'dashed'; tag = '막음'; }
          }
          const noId = c.id.indexOf('미상') === 0; const last = noId ? ((c.note || '미상').slice(0, 3)) : c.id.slice(-4), full = noId ? (c.note || '번호 미상') : c.id.slice(0, 4) + '\n' + c.id.slice(4);
          txt = z < 0.8 ? (tag || '') : z < 1 ? (tag || last) : (z >= 1.5 && tag ? tag + '\n' + full : full);
          if (!tv && rsel && c.id === rsel.cntr && S.arm) txt = '한번 더';
        }
        const st2 = 'height:' + ch + 'px;border:' + bw + 'px ' + bs + ' ' + bd + ';background:' + bg + ';color:' + fg + ';font-size:' + fs + 'px';
        h += tv ? '<div class="cell" style="' + st2 + '">' + esc(txt) + '</div>'
          : '<button class="cell" style="' + st2 + '" data-a="cell" data-b="' + b.id + '" data-i="' + i + '" data-t="' + t + '" data-id="' + esc(c ? c.id : '') + '" title="' + esc(c ? c.id + ' ' + (c.note || '') : '') + '">' + esc(txt) + '</button>';
      }
      h += '<span class="bl">' + esc(b.labels[i]) + '</span></div>';
    });
    h += '</div>';
    const showBar = !tv && ((S.dest && S.dest.block === b.id && slots.length) || (S.arm && rloc && rloc.block === b.id));
    if (showBar) {
      const ids = S.dest ? (job ? [job.cntr] : S.pick).join(' · ') : '';
      const label = S.arm ? '상차 완료' : (job ? '적재 완료' : S.pick.length + '개 이동 완료');
      const where = S.dest ? (() => { const bs2 = Array.from(new Set(slots.map(x => b.labels[x[0]]))).join('·'); const ts = slots.map(x => x[1]); return b.name + ' ' + bs2 + '열 ' + (ts.length > 1 ? Math.min.apply(null, ts) + '~' + Math.max.apply(null, ts) : ts[0]) + '단'; })() : '';
      h += '<div class="bar"><span><b>' + esc(S.arm ? rsel.cntr + ' 상차' : (cnt + '개 → ' + where)) + '</b><small>' + esc(ids) + '</small></span><button class="btn" data-a="barCancel">취소</button><button class="btn pri" style="background:' + (S.arm ? '#C2560C' : job ? '#0B7A50' : '#0B3D91') + '" data-a="barOk">' + label + '</button></div>';
    }
    return brk + h + '</div>';
  }).join('') + '</div>' + (useAbs ? '</div>' : '');
}
function legendHTML() {
  return '<div class="legend">' + shKeys().map(k => '<span><i style="background:' + SH[k].bg + '"></i>' + SH[k].n + '</span>').join('') +
    '<span class="sep"></span><span><i class="b" style="border-color:#D62828"></i>반출 긴급</span><span><i class="b" style="border-color:#F08A24"></i>반출 예약</span><span><i class="b" style="border-color:#2FB36B"></i>오늘 반입</span><span><i class="b" style="border-color:#E0A800;border-style:dashed"></i>막고 있는 컨</span><span><i class="b" style="border-color:#0B3D91;background:#DCE7FA"></i>선택</span></div>';
}
function guideText() {
  const { B, job, rsel, rloc } = ctx();
  if (S.toast) return [S.toast, /완료/.test(S.toast) ? '#0B5A3C' : '#8B1A1A'];
  if (!canEdit()) return ['보기 전용 화면입니다', '#5B6778'];
  if (job) return S.dest ? ['초록 칸을 한 번 더 누르면 적재 완료', '#0B5A3C'] : [job.cntr + ' 하차 (' + job.size + 'ft) · 맵에서 빈 칸을 누르세요', '#0B5A3C'];
  if (S.pick.length && !S.dest) { const ab = aboveUnpicked(B, S.pick); if (ab.length) return ['선택 ' + S.pick.length + '개 · 위에 ' + ab.length + '개(노란 점선)가 쌓여 있어 함께 선택해야 옮길 수 있습니다', '#8A3B00']; }
  if (S.pick.length) return S.dest ? ['초록 칸을 한 번 더 누르면 ' + S.pick.length + '개 이동 완료', '#0B3D91'] : ['선택 ' + S.pick.length + '개 · 옮길 곳의 빈 칸을 누르세요', '#0B3D91'];
  if (rsel && rloc) {
    if (rloc.above > 0) return ['막고 있는 컨을 누르세요', '#8A3B00'];
    if (rsel.status === '도착') return [S.arm ? '반출 컨을 한 번 더 누르면 상차 완료' : rsel.cntr + ' 맨 위 · 빨간 반출 컨을 두 번 누르면 상차', '#8A3B00'];
    return [rsel.cntr + ' 사전작업 완료 · 기사 도착 대기', '#0B5A3C'];
  }
  if (rsel && !rloc) return [rsel.cntr + ' 은(는) 야드맵에 없습니다. 번호를 확인해 주세요', '#8B1A1A'];
  return ['이적 작업: 옮길 컨을 누르세요 · 반입·반출은 왼쪽에서 골라 진행', '#1B2433'];
}
function tasksHTML() {
  const { B, job, rsel } = ctx();
  const ins = S.data.jobs.filter(j => j.status === '도착' || j.status === '등록').sort((a, b) => (a.status === '도착' ? 0 : 1) - (b.status === '도착' ? 0 : 1));
  const outs = S.data.res.filter(r => r.status !== '상차완료').sort((a, b) => (a.status === '도착' ? 0 : 1) - (b.status === '도착' ? 0 : 1) || a.date.localeCompare(b.date));
  let h = '<div class="sec in"><b>반입</b><span>대기 ' + ins.length + '</span></div>';
  h += ins.map(j => { const here = j.status === '도착', on = job && job.id === j.id;
    return '<button class="task' + (on ? ' on in' : '') + '" data-a="task" data-t="in" data-id="' + j.id + '" data-here="' + (here ? 1 : 0) + '"><span class="tt"><em style="background:' + (here ? '#0B7A50' : '#C9D1DC') + ';color:' + (here ? '#fff' : '#3A4659') + '">' + (here ? '하차 대기' : '도착 전') + '</em><b>' + esc(j.cntr) + '</b></span><small>' + esc(j.car) + ' · ' + j.size + 'ft · ' + esc(shOf(j.sh).n) + '</small></button>'; }).join('') || '<div class="empty">반입 대기 없음</div>';
  h += '<div class="sec out"><b>반출</b><span>예약 ' + outs.length + '</span></div>';
  h += outs.map(r => { const l = findIn(B, r.cntr), ab = l ? l.above : 0, on = rsel && rsel.id === r.id;
    let sub, sc; if (!l) { sub = '야드맵에 없음 · 번호 확인'; sc = '#8B1A1A'; } else if (r.status === '도착') { sub = ab ? '기사 도착 · 막은 컨 ' + ab + '개 먼저 이동' : '기사 도착 · 바로 상차'; sc = ab ? '#8B1A1A' : '#0B5A3C'; } else if (ab) { sub = '사전작업 필요 · 막은 컨 ' + ab + '개'; sc = '#8A3B00'; } else { sub = '상차 준비 완료 · 기사 도착 대기'; sc = '#0B5A3C'; }
    return '<button class="task' + (on ? ' on out' : '') + '" data-a="task" data-t="' + (r.status === '도착' ? 'out' : 'pre') + '" data-id="' + r.id + '"><span class="tt"><em style="background:' + (r.status === '도착' ? '#C2560C' : dayColor(r.date)) + ';color:#fff">' + (r.status === '도착' ? '상차' : dayTag(r.date)) + '</em><b>' + esc(r.cntr) + '</b></span><small>' + esc(shOf(r.sh).n) + ' · ' + esc(locText(B, l)) + '</small><small style="color:' + sc + '">' + sub + '</small></button>'; }).join('') || '<div class="empty">반출 예약 없음</div>';
  return h;
}
function panelHTML() {
  const { B, job } = ctx();
  let rows = [], title, sub;
  if (job) { rows = [{ no: 1, id: job.cntr, sh: job.sh, loc: job.car + ' 차량 · ' + job.size + 'ft', rm: false }]; title = '하차할 컨 1개'; sub = '차량 위 컨테이너 번호와 같은지 확인'; }
  else {
    rows = S.pick.map(id => ({ id, l: findIn(B, id) })).filter(x => x.l).sort((a, b) => (a.l.block === b.l.block ? a.l.bay - b.l.bay : a.l.block < b.l.block ? -1 : 1) || b.l.tier - a.l.tier)
      .map((x, k) => { const c = B[x.l.block].bays[x.l.bay][x.l.tier - 1]; return { no: k + 1, id: x.id, sh: c.sh, note: c.note, loc: locText(B, x.l), rm: true, l: x.l }; });
    title = '들어올릴 컨 ' + rows.length + '개'; sub = '1번(맨 위)부터 순서대로';
  }
  if (!rows.length || S.dest) return '';
  if (S.panelHidden) return '<button class="chip" data-a="panelOpen">번호 보기 ' + rows.length + '개</button>';
  let h = '<div class="panel"><div class="ph"><div><b>' + title + '</b><small>' + sub + '</small></div><button class="x" data-a="panelClose" aria-label="창 닫기">✕</button></div>';
  h += rows.map(r => '<div class="pr"><span class="no">' + r.no + '</span><span class="sw" style="background:' + shOf(r.sh).bg + '"></span><div><b>' + esc(r.id) + '</b><small>' + esc(shOf(r.sh).n) + ' · ' + esc(r.loc) + (r.note ? ' · ' + esc(r.note) : '') + '</small></div>' + (r.rm ? '<button class="x s" data-a="cell" data-b="' + r.l.block + '" data-i="' + r.l.bay + '" data-t="' + r.l.tier + '" data-id="' + esc(r.id) + '" aria-label="선택 해제">✕</button>' : '') + '</div>').join('');
  if (!job && isOffice()) h += '<div class="shset"><small>화주 지정 (선택한 컨 전체)</small><div>' + shKeys().map(k => '<button class="shb" style="background:' + SH[k].bg + ';color:' + SH[k].fg + '" data-a="setSh" data-k="' + k + '">' + SH[k].n + '</button>').join('') + '</div></div>';
  return h + '<p class="hint">번호를 확인한 뒤 맵에서 옮길 곳의 빈 칸을 누르면 이 창이 닫힙니다.</p></div>';
}
function eqHTML() {
  const [g, gc] = guideText();
  const showClear = S.sel || S.pick.length || S.dest;
  return '<div class="eq"><aside class="left">' + panelHTML() + '<div class="lh"><b>작업 목록</b></div><div class="scroll">' + tasksHTML() + '</div></aside>' +
    '<section class="main"><div class="top"><div class="guide" style="color:' + gc + '">' + esc(g) + (S.busy ? ' · 저장 중…' : '') + '</div>' +
    (showClear ? '<button class="btn" data-a="clear">선택 해제</button>' : '') +
    (S.role === 'admin' ? '<button class="btn' + (S.layEdit ? ' pri' : '') + '" data-a="layEdit">' + (S.layEdit ? '배치 편집 끝' : '배치 편집') + '</button>' : '') + '<button class="btn sq" data-a="zoom" data-d="-1" aria-label="축소">−</button><span class="zp">' + Math.round(S.zoom * 100) + '%</span><button class="btn sq" data-a="zoom" data-d="1" aria-label="확대">+</button><button class="btn" data-a="zoomFit">전체 보기</button></div>' +
    '<div class="mapwrap">' + mapHTML('eq') + '</div></section></div>';
}
function tvHTML() {
  const B = S.data.blocks;
  const ins = S.data.jobs, outs = S.data.res.filter(r => r.status !== '상차완료').sort((a, b) => a.date.localeCompare(b.date));
  return '<div class="tvw"><section class="tvmain"><div class="top"><b class="tvt">야드맵 실시간 재고</b><span class="tvs">100% 이상 전체 번호 · 80%는 끝 4자리</span><button class="btn dk sq" data-a="tvzoom" data-d="-1">−</button><span class="zp">' + Math.round(S.tvZoom * 100) + '%</span><button class="btn dk sq" data-a="tvzoom" data-d="1">+</button><button class="btn dk" data-a="tvFit">전체 보기</button></div><div class="mapwrap">' + mapHTML('tv') + '</div></section>' +
    '<aside class="tvside"><div class="ts in"><b>반입</b><span>대기 ' + ins.length + '</span></div>' +
    ins.map(j => '<div class="tr"><div><b>' + esc(j.cntr) + '</b><em class="st ' + (j.status === '도착' ? 'y' : 'g') + '">' + (j.status === '도착' ? '하차 대기' : '도착 전') + '</em></div><small>' + esc(j.car) + ' · ' + esc(shOf(j.sh).n) + '</small></div>').join('') +
    '<div class="ts out"><b>반출</b><span>예약 ' + outs.length + '</span></div>' +
    outs.map(r => { const l = findIn(B, r.cntr); return '<div class="tr"><div><b><i style="color:' + dayColor(r.date) + '">' + dayTag(r.date) + '</i> ' + esc(r.cntr) + '</b><em class="st ' + (l && l.above ? 'o' : 'gn') + '">' + (r.status === '도착' ? '상차 대기' : l && l.above ? '사전작업 ' + l.above + '개' : '준비 완료') + '</em></div><small>' + esc(shOf(r.sh).n) + ' · ' + esc(locText(B, l)) + '</small></div>'; }).join('') +
    '<div class="ts"><b>장비 이동 기록</b></div>' + S.data.logs.slice(0, 5).map(l => '<div class="tr"><small><i style="color:#8FB8FF">' + hhmm(l.t) + '</i> ' + esc(l.txt) + '</small></div>').join('') + '</aside></div>';
}
function resHTML() {
  const B = S.data.blocks; const rm = resMap();
  const q = S.resQ.trim().toUpperCase().replace(/\s/g, '');
  const found = [];
  if (q.length >= 3) Object.values(B).forEach(b => b.bays.forEach((st, i) => st.forEach((c, t) => { if (found.length < 8 && c.id.toUpperCase().indexOf(q) >= 0) found.push({ c, l: { block: b.id, bay: i, tier: t + 1, above: st.length - t - 1 } }); })));
  const chips = [0, 1, 2].map(k => '<button class="btn' + (S.resDay === k ? ' pri' : '') + '" data-a="resDay" data-k="' + k + '">' + ['오늘(긴급)', '내일', '모레'][k] + ' ' + today(k).slice(5).replace('-', '/') + '</button>').join('');
  let h = '<div class="two"><div class="card"><h2>반출 예약 등록</h2><p class="muted">며칠 전 미리, 긴급은 당일 등록 · 등록 즉시 장비 태블릿에 사전작업이 뜹니다</p>' +
    '<label>반출일</label><div class="row">' + chips + '<input type="date" data-a="resDate" value="' + S.resDate + '"></div>' +
    '<label for="rq">컨테이너 번호 (3자 이상)</label><input id="rq" class="inp" data-a="resQ" value="' + esc(S.resQ) + '" placeholder="CAIU2858433 또는 끝자리 2858" autocomplete="off">' +
    '<div class="list">' + (q.length < 3 ? '<p class="muted">번호를 입력하면 야드에 있는 컨테이너가 나옵니다</p>' : found.map(f => { const r = rm[f.c.id]; return '<div class="li"><span class="sw" style="background:' + shOf(f.c.sh).bg + '"></span><div><b>' + esc(f.c.id) + '</b><small>' + esc(shOf(f.c.sh).n) + ' · ' + esc(locText(B, f.l)) + ' · ' + (r ? '이미 예약 (' + r.date + ')' : f.l.above ? '위 ' + f.l.above + '개 · 사전작업 필요' : '맨 위 · 바로 상차 가능') + '</small></div>' + (r ? '<span class="muted">예약됨</span>' : '<button class="btn pri" data-a="reserve" data-id="' + esc(f.c.id) + '" data-sh="' + f.c.sh + '">예약</button>') + '</div>'; }).join('') || '<p class="muted">야드맵에 없는 번호입니다</p>') + '</div></div>';
  const groups = {}; S.data.res.forEach(r => { (groups[r.date] = groups[r.date] || []).push(r); });
  h += '<div class="card"><h2>반출 예약 현황</h2>' + (Object.keys(groups).sort().map(d => '<h3 style="color:' + dayColor(d) + '">' + d.slice(5).replace('-', '/') + ' ' + dayTag(d) + ' · ' + groups[d].length + '건</h3>' + groups[d].map(r => { const l = findIn(B, r.cntr); const badge = r.status === '도착' ? '기사 도착' : !l ? '야드에 없음' : l.above ? '사전작업 필요 · 위 ' + l.above + '개' : '바로 상차 가능';
    return '<div class="li"><span class="sw" style="background:' + shOf(r.sh).bg + '"></span><div><b>' + esc(r.cntr) + '</b><small>' + esc(locText(B, l)) + '</small></div><em class="badge">' + badge + '</em>' + (r.status === '예약' ? '<button class="btn" data-a="arrive" data-id="' + r.id + '">기사 도착</button><button class="btn" data-a="resCancel" data-id="' + r.id + '">취소</button>' : '') + '</div>'; }).join('')).join('') || '<p class="muted">예약 없음</p>') + '</div></div>';
  return h;
}
function inHTML() {
  const f = S.inForm;
  let h = '<div class="two"><div class="card"><h2>반입 예정 등록</h2><p class="muted">QR 출입 연동 전까지는 사무실에서 등록 · 도착 처리합니다</p>' +
    '<label for="ic">차량번호</label><input id="ic" class="inp" data-a="inF" data-k="car" value="' + esc(f.car) + '" placeholder="82가 1234">' +
    '<label for="in">컨테이너 번호</label><input id="in" class="inp" data-a="inF" data-k="cntr" value="' + esc(f.cntr) + '" placeholder="CAIU1234567">' +
    '<label>규격</label><div class="row"><button class="btn' + (f.size === '20' ? ' pri' : '') + '" data-a="inSize" data-k="20">20ft</button><button class="btn' + (f.size === '40' ? ' pri' : '') + '" data-a="inSize" data-k="40">40ft</button></div>' +
    '<label>화주</label><div class="row wrap">' + shKeys().filter(k => k !== 'LS').map(k => '<button class="shb' + (f.sh === k ? ' on' : '') + '" style="background:' + SH[k].bg + ';color:' + SH[k].fg + '" data-a="inSh" data-k="' + k + '">' + SH[k].n + '</button>').join('') + '</div>' +
    '<button class="btn pri big" data-a="inAdd">반입 예정 등록</button></div>';
  h += '<div class="card"><h2>반입 현황</h2>' + (S.data.jobs.map(j => '<div class="li"><span class="sw" style="background:' + shOf(j.sh).bg + '"></span><div><b>' + esc(j.car) + ' · ' + esc(j.cntr) + '</b><small>' + j.size + 'ft · ' + esc(shOf(j.sh).n) + '</small></div>' + (j.status === '등록' ? '<button class="btn pri" data-a="inArrive" data-id="' + j.id + '">도착 처리</button><button class="btn" data-a="inDel" data-id="' + j.id + '">삭제</button>' : '<em class="badge">' + j.status + '</em>') + '</div>').join('') || '<p class="muted">반입 예정 없음</p>') + '</div></div>';
  return h;
}
function adminHTML() {
  const site = S.data.site || {}; const n = Object.keys(S.data.blocks).length;
  const members = S.members || Object.assign({}, site.members || {});
  let h = '<div class="two"><div class="card"><h2>사업장 · 초기 재고</h2><p>사업장: <b>' + esc(site.name || S.siteId) + '</b> (' + esc(S.siteId) + ')</p><p>등록된 구역: <b>' + n + '</b>개 · 컨테이너 <b>' + Object.values(S.data.blocks).reduce((a, b) => a + b.bays.reduce((x, s) => x + s.length, 0), 0) + '</b>개</p>' +
    (n ? '<p class="muted">초기 재고는 이미 올라가 있습니다.</p>' : '<p class="muted">「신대륙_초기재고.json」 파일을 골라 처음 재고로 올립니다. (원본 시트는 바뀌지 않습니다)</p><input type="file" id="seedFile" accept=".json"><button class="btn pri big" data-a="seed">초기 재고 올리기</button>') + '</div>';
  h += '<div class="card"><h2>직원 계정 권한</h2><p class="muted">계정 자체는 파이어베이스 콘솔 「Authentication → 사용자 추가」에서 만들고, 여기에 이메일과 권한을 넣어 저장합니다.</p>' +
    Object.keys(members).sort().map(e => '<div class="li"><div><b>' + esc(e) + '</b></div><select data-a="mRole" data-e="' + esc(e) + '">' + Object.keys(ROLE_N).map(r => '<option value="' + r + '"' + (members[e] === r ? ' selected' : '') + '>' + ROLE_N[r] + '</option>').join('') + '<option value="">삭제</option></select></div>').join('') +
    '<div class="row"><input class="inp" id="newE" placeholder="직원 이메일"><button class="btn" data-a="mAdd">추가</button></div><button class="btn pri big" data-a="mSave">권한 저장</button></div></div>';
  h += shipperHTML();
  h = '<div class="adm">' + h;
  return h + editorHTML() + '</div>';
}
function shipperHTML() {
  const E = S.shEdit || (S.shEdit = JSON.parse(JSON.stringify(SH)));
  const keys = Object.keys(E).filter(k => !E[k].hidden);
  const sel = S.shSel && E[S.shSel] ? S.shSel : null;
  let h = '<div class="two" style="padding-top:0"><div class="card"><h2>화주 관리</h2><p class="muted">「색 고르기」를 누르고 아래 색 중에서 고르거나, 왼쪽 색 칸을 눌러 원하는 색을 직접 고릅니다. 다 고치면 「화주 저장」.</p><div class="list">';
  h += keys.map(k => '<div class="li' + (sel === k ? ' sel' : '') + '"><input type="color" data-a="shColor" data-k="' + k + '" value="' + E[k].bg + '" aria-label="색"><input class="inp" data-a="shName" data-k="' + k + '" value="' + esc(E[k].n) + '"><button class="btn" data-a="shPick" data-k="' + k + '">' + (sel === k ? '선택됨' : '색 고르기') + '</button>' + (k === 'NA' ? '' : '<button class="btn" data-a="shHide" data-k="' + k + '">숨기기</button>') + '</div>').join('');
  h += '</div>' + (sel ? '<div class="pal"><small>' + esc(E[sel].n) + ' 색 고르기</small><div>' + PALETTE.map(c => '<button class="sw2" style="background:' + c + '" data-a="shPal" data-c="' + c + '" aria-label="' + c + '"></button>').join('') + '</div></div>' : '');
  h += '<div class="row"><input class="inp" id="newSh" placeholder="새 화주 이름 (예: 롯데케미칼)"><button class="btn" data-a="shAdd">화주 추가</button></div>';
  const hidden = Object.keys(E).filter(k => E[k].hidden);
  if (hidden.length) h += '<p class="muted">숨긴 화주: ' + hidden.map(k => '<button class="btn" data-a="shShow" data-k="' + k + '">' + esc(E[k].n) + ' 다시 쓰기</button>').join(' ') + '</p>';
  return h + '<button class="btn pri big" data-a="shSave">화주 저장</button><p class="muted">숨긴 화주라도 이미 그 화주로 지정된 컨테이너는 색이 그대로 보입니다.</p></div></div>';
}
function editorHTML() {
  const list = blocksSorted();
  let h = '<div class="two" style="padding-top:0"><div class="card"><h2>구역 편집</h2><p class="muted">맵 위치는 「시트 배치 적용」으로 시트와 같게 놓고, 장비 태블릿 화면의 「배치 편집」에서 구역 이름 줄을 끌어 옮깁니다. (위치가 없는 새 구역은 맵 맨 아래에 놓입니다)</p><button class="btn pri" data-a="sheetLayout">시트 배치 적용 (신대륙 야드 시트 위치대로)</button><div class="list">';
  h += list.map((b, k) => { const n = b.bays.reduce((a, st) => a + st.length, 0);
    return '<div class="li' + (S.edit === b.id ? ' sel' : '') + '"><div><b>' + esc(b.name) + (b.br ? ' <em class="badge">새 줄</em>' : '') + '</b><small>' + b.size + 'ft · ' + b.bays.length + '열 · ' + b.tiers + '단 · 컨 ' + n + '개</small></div>' +
      '<button class="btn sq" data-a="bMove" data-id="' + b.id + '" data-d="-1" aria-label="위로"' + (k === 0 ? ' disabled' : '') + '>▲</button><button class="btn sq" data-a="bMove" data-id="' + b.id + '" data-d="1" aria-label="아래로"' + (k === list.length - 1 ? ' disabled' : '') + '>▼</button><button class="btn" data-a="bEdit" data-id="' + b.id + '">편집</button></div>'; }).join('');
  h += '</div><button class="btn pri big" data-a="bNew">+ 새 구역 추가</button></div>';
  if (S.edit) {
    const f = S.ef;
    h += '<div class="card"><h2>' + (S.edit === 'new' ? '새 구역' : '구역 수정 · ' + esc((S.data.blocks[S.edit] || {}).name || '')) + '</h2>' +
      '<label for="efn">구역 이름</label><input id="efn" class="inp" data-a="ef" data-k="name" value="' + esc(f.name) + '">' +
      '<label>규격</label><div class="row"><button class="btn' + (f.size === '20' ? ' pri' : '') + '" data-a="efSize" data-k="20">20ft</button><button class="btn' + (f.size === '40' ? ' pri' : '') + '" data-a="efSize" data-k="40">40ft</button></div>' +
      '<label>단수 (높이)</label><div class="row">' + [1, 2, 3, 4, 5, 6].map(t => '<button class="btn sq' + (f.tiers === t ? ' pri' : '') + '" data-a="efTier" data-k="' + t + '">' + t + '</button>').join('') + '</div>' +
      '<label>열 (' + f.bays.length + '개) · 이름은 칸을 눌러 고칩니다</label><div class="row wrap">' + f.labels.map((l, i) => '<input class="inp lab" data-a="efLab" data-i="' + i + '" value="' + esc(l) + '" title="' + f.bays[i].length + '개 적재">').join('') + '</div>' +
      '<div class="row wrap"><button class="btn" data-a="efBay" data-k="addL">◀ 왼쪽에 열 추가</button><button class="btn" data-a="efBay" data-k="addR">오른쪽에 열 추가 ▶</button><button class="btn" data-a="efBay" data-k="delL">왼쪽 끝 열 삭제</button><button class="btn" data-a="efBay" data-k="delR">오른쪽 끝 열 삭제</button></div>' +
      '<label class="row"><input type="checkbox" data-a="efBr"' + (f.br ? ' checked' : '') + '> 이 구역부터 새 줄에 놓기</label>' +
      '<p class="muted">컨이 있는 열은 지울 수 없고, 쌓인 높이보다 단수를 낮출 수 없습니다.</p>' +
      '<div class="row"><button class="btn pri big" data-a="efSave">저장</button><button class="btn big" data-a="efCancel">닫기</button></div>' +
      (S.edit !== 'new' ? '<button class="btn big danger" data-a="efDel">이 구역 삭제 (빈 구역만)</button>' : '') + '</div>';
  }
  return h + '</div>';
}
function render() {
  if (!S.ready) { $app.innerHTML = '<div class="center">' + (S.err ? esc(S.err) : '불러오는 중…') + '</div>'; return; }
  if (!S.user) { $app.innerHTML = loginHTML(); return; }
  const tabs = [];
  if (isOffice()) tabs.push(['res', '반출 예약'], ['in', '반입 등록']);
  tabs.push(['eq', '장비 태블릿'], ['tv', 'TV 야드맵']);
  if (S.role === 'admin') tabs.push(['admin', '관리']);
  if (!tabs.some(t => t[0] === S.tab)) S.tab = tabs[0][0];
  const outToday = S.data.res.filter(r => r.date === today(0));
  const head = '<header><b>' + esc((S.data.site && S.data.site.name) || DEFAULT_SITE.name) + ' 야드관리</b>' + (store.mode === 'demo' ? '<em class="demo">데모 모드 · 저장 안 됨</em>' : '<em class="live">● 실시간</em>') +
    '<span class="kpi in">반입 대기 ' + S.data.jobs.length + '</span><span class="kpi out">오늘 반출 대기 ' + outToday.length + '</span><nav>' +
    tabs.map(t => '<button class="' + (S.tab === t[0] ? 'on' : '') + '" data-a="tab" data-k="' + t[0] + '">' + t[1] + '</button>').join('') + '</nav><span class="me">버전 1222-1 · ' + esc(S.user.email) + ' (' + (ROLE_N[S.role] || '권한 없음') + ')</span><button class="btn dk" data-a="logout">로그아웃</button></header>';
  let body = '';
  if (!S.role) body = '<div class="center">이 계정(' + esc(S.user.email) + ')은 아직 ' + esc(S.siteId) + ' 사업장 권한이 없습니다. 관리자에게 등록을 요청하세요.</div>';
  else if (S.tab === 'eq') body = eqHTML(); else if (S.tab === 'tv') body = tvHTML(); else if (S.tab === 'res') body = resHTML(); else if (S.tab === 'in') body = inHTML(); else body = adminHTML();
  const keep = document.activeElement && document.activeElement.id; const pos = keep && document.activeElement.selectionStart;
  const sc = document.querySelector('.mapwrap'); const st = sc ? [sc.scrollLeft, sc.scrollTop] : null;
  $app.innerHTML = head + (S.tab === 'tv' || S.tab === 'eq' ? legendHTML() : '') + '<main>' + body + '</main>';
  if (keep) { const el = document.getElementById(keep); if (el) { el.focus(); try { el.setSelectionRange(pos, pos); } catch (e) {} } }
  const sc2 = document.querySelector('.mapwrap'); if (sc2 && st) { sc2.scrollLeft = st[0]; sc2.scrollTop = st[1]; }
}
function loginHTML() {
  return '<div class="login"><h1>야드관리 로그인</h1>' + (store.mode === 'demo' ? '<p class="muted">파이어베이스 설정 전이라 데모 모드입니다. 누른 내용은 저장되지 않습니다.</p><button class="btn pri big" data-a="demo">데모로 보기</button>' :
    '<label for="le">이메일</label><input id="le" class="inp" type="email" autocomplete="username"><label for="lp">비밀번호</label><input id="lp" class="inp" type="password" autocomplete="current-password"><button class="btn pri big" data-a="login">로그인</button><p class="err">' + esc(S.err) + '</p>') + '</div>';
}

/* ---------- 이벤트 ---------- */
const ZS = [0.4, 0.5, 0.6, 0.7, 0.8, 1, 1.2, 1.5, 1.8, 2.2];
const zstep = (v, d) => { let i = 0; ZS.forEach((x, k) => { if (Math.abs(x - v) < Math.abs(ZS[i] - v)) i = k; }); if (d > 0 && ZS[i] > v) i--; if (d < 0 && ZS[i] < v) i++; return ZS[Math.max(0, Math.min(ZS.length - 1, i + d))]; };
const fitZoom = (cur, mapW) => { const el = document.querySelector('.mapwrap'); if (!el || !mapW) return 1; return Math.max(0.4, Math.min(2.2, Math.floor(cur * (el.clientWidth - 12) / mapW * 20) / 20)); };
const H = {
  tab: d => set({ tab: d.k, toast: '' }),
  cell: d => onCell(d.b, +d.i, +d.t, d.id || null),
  barOk: () => confirmAction(), barCancel: () => set({ dest: null, arm: false, toast: '', panelHidden: false }),
  clear: () => set({ sel: null, pick: [], dest: null, arm: false, toast: '', panelHidden: false }),
  panelClose: () => set({ panelHidden: true }), panelOpen: () => set({ panelHidden: false }),
  zoom: d => set({ zoom: zstep(S.zoom, +d.d) }), zoomFit: () => set({ zoom: fitZoom(S.zoom, S._mapW) }), tvFit: () => set({ tvZoom: fitZoom(S.tvZoom, S._tvW) }),
  rename: d => { const b = S.data.blocks[d.id]; if (!b) return; const nm = (prompt('새 구역 이름', b.name) || '').trim(); if (!nm || nm === b.name) return;
    if (Object.values(S.data.blocks).some(x => x.name === nm && x.id !== b.id)) return set({ toast: '같은 이름의 구역이 있습니다' });
    commit({ blockSet: { [b.id]: { name: nm } }, log: '구역 이름 변경 · ' + b.name + ' → ' + nm }, '이름 변경 완료'); },
  layEdit: () => set({ layEdit: !S.layEdit, toast: S.layEdit ? '' : '배치 편집: 구역 이름 줄을 끌어서 옮기면 바로 저장됩니다' }),
  sheetLayout: () => { const L = SHEET_LAYOUT[S.siteId]; if (!L) return set({ toast: '이 사업장의 시트 배치 자료가 없습니다' }); const bs = {}; Object.keys(L).forEach(id => { if (S.data.blocks[id]) bs[id] = { gx: L[id][0], gy: L[id][1] }; }); if (!confirm(Object.keys(bs).length + '개 구역을 시트 배치대로 놓을까요?')) return; commit({ blockSet: bs, log: '야드맵을 시트 배치로 맞춤' }, '시트 배치 적용 완료'); }, tvzoom: d => set({ tvZoom: zstep(S.tvZoom, +d.d) }),
  task: d => { if (d.t === 'in' && d.here !== '1') return set({ toast: '아직 도착 전 · 도착 처리 후 작업 가능' }); selectTask(d.t, d.id); },
  setSh: d => { const B = S.data.blocks; const byBlock = {}; S.pick.forEach(id => { const l = findIn(B, id); if (l) (byBlock[l.block] = byBlock[l.block] || []).push(id); });
    const nb = {}; Object.keys(byBlock).forEach(b => { nb[b] = B[b].bays.map(st => st.map(c => byBlock[b].indexOf(c.id) >= 0 ? Object.assign({}, c, { sh: d.k }) : c)); });
    const n = S.pick.length; S.pick = []; commit({ expect: expectOf(Object.keys(nb)), blocks: nb, log: n + '개 화주 지정 → ' + SH[d.k].n }, '화주 지정 완료'); },
  resDay: d => set({ resDay: +d.k, resDate: today(+d.k) }),
  reserve: d => { const id = store.newId('r'); commit({ res: { [id]: { cntr: d.id, sh: d.sh, date: S.resDate, status: '예약', open: true, createdAt: Date.now() } }, log: d.id + ' 반출 예약 (' + S.resDate + ')' }, '반출 예약 완료'); },
  arrive: d => commit({ res: { [d.id]: { status: '도착', arrivedAt: Date.now() } }, log: (S.data.res.find(r => r.id === d.id) || {}).cntr + ' 반출 기사 도착' }, '장비에 알림'),
  resCancel: d => { if (confirm('이 반출 예약을 취소할까요?')) commit({ res: { [d.id]: { status: '취소', open: false } }, log: (S.data.res.find(r => r.id === d.id) || {}).cntr + ' 반출 예약 취소' }, '취소됨'); },
  inSize: d => { S.inForm.size = d.k; render(); }, inSh: d => { S.inForm.sh = d.k; render(); },
  inAdd: () => { const f = S.inForm; const cntr = f.cntr.trim().toUpperCase().replace(/\s/g, '');
    if (!f.car.trim() || !/^[A-Z]{4}\d{7}$/.test(cntr)) return set({ toast: '차량번호와 컨테이너 번호(영문 4자+숫자 7자)를 확인하세요', tab: 'in' });
    if (findIn(S.data.blocks, cntr)) return set({ toast: '이미 야드에 있는 번호입니다' });
    const id = store.newId('j'); S.inForm = { car: '', cntr: '', size: f.size, sh: f.sh };
    commit({ jobs: { [id]: { car: f.car.trim(), cntr, size: f.size, sh: f.sh, status: '등록', open: true, createdAt: Date.now() } }, log: cntr + ' 반입 예정 등록 (' + f.car.trim() + ')' }, '반입 예정 등록'); },
  inArrive: d => commit({ jobs: { [d.id]: { status: '도착', arrivedAt: Date.now() } }, log: (S.data.jobs.find(j => j.id === d.id) || {}).cntr + ' 반입 차량 도착' }, '도착 처리'),
  inDel: d => commit({ jobs: { [d.id]: { status: '삭제', open: false } } }, '삭제됨'),
  seed: () => { const f = document.getElementById('seedFile'); if (!f || !f.files[0]) return set({ toast: '초기 재고 파일을 먼저 고르세요' });
    const rd = new FileReader(); rd.onload = async () => { try { const seed = JSON.parse(rd.result); if (!Array.isArray(seed) || !seed[0] || !seed[0].bays) throw new Error('형식'); if (!confirm(seed.length + '개 구역을 올릴까요?')) return; await store.seed(S.siteId, DEFAULT_SITE.name, seed); set({ toast: '초기 재고 올리기 완료' }); } catch (e) { set({ toast: '파일 오류: ' + e.message }); } }; rd.readAsText(f.files[0]); },
  mRole: (d, el) => { S.members = S.members || Object.assign({}, (S.data.site || {}).members || {}); if (el.value) S.members[d.e] = el.value; else delete S.members[d.e]; render(); },
  mAdd: () => { const e = (document.getElementById('newE').value || '').trim().toLowerCase(); if (!e) return; S.members = S.members || Object.assign({}, (S.data.site || {}).members || {}); S.members[e] = S.members[e] || 'equip'; render(); },
  shPick: d => set({ shSel: S.shSel === d.k ? null : d.k }),
  shPal: d => { if (!S.shSel) return; S.shEdit[S.shSel].bg = d.c; S.shEdit[S.shSel].fg = fgFor(d.c); render(); },
  shHide: d => { S.shEdit[d.k].hidden = true; if (S.shSel === d.k) S.shSel = null; render(); },
  shShow: d => { delete S.shEdit[d.k].hidden; render(); },
  shAdd: () => { const n = (document.getElementById('newSh').value || '').trim(); if (!n) return; if (Object.values(S.shEdit).some(x => x.n === n)) return set({ toast: '같은 이름의 화주가 있습니다' });
    const used = new Set(Object.values(S.shEdit).map(x => x.bg)); const c = PALETTE.find(x => !used.has(x)) || PALETTE[0];
    const k = 'S' + Date.now().toString(36); S.shEdit[k] = { n, bg: c, fg: fgFor(c) }; S.shSel = k; render(); },
  shSave: async () => { const out = {}; Object.keys(S.shEdit).forEach(k => { const x = S.shEdit[k]; out[k] = { n: x.n, bg: x.bg }; if (x.hidden) out[k].hidden = true; });
    try { await store.saveField(S.siteId, 'shippers', out); set({ shEdit: null, shSel: null, toast: '화주 저장 완료' }); } catch (e) { set({ toast: '저장 실패: ' + (e.code || e.message) }); } },
  mSave: async () => { await store.saveMembers(S.siteId, S.members || {}); set({ members: null, toast: '권한 저장 완료' }); },
  bEdit: d => { const b = S.data.blocks[d.id]; if (!b) return; set({ edit: d.id, ef: { name: b.name, size: b.size, tiers: b.tiers, labels: b.labels.slice(), bays: b.bays.map(st => st.slice()), br: !!b.br, orig: baysKey(b.bays) } }); },
  bNew: () => set({ edit: 'new', ef: { name: '', size: '20', tiers: 5, labels: ['1', '2', '3', '4', '5'], bays: [[], [], [], [], []], br: false, orig: null } }),
  efCancel: () => set({ edit: null, ef: null }),
  efSize: d => { S.ef.size = d.k; render(); },
  efTier: d => { const hmax = Math.max(0, ...S.ef.bays.map(st => st.length)); if (+d.k < hmax) return set({ toast: '이미 ' + hmax + '단까지 쌓여 있어 낮출 수 없습니다' }); S.ef.tiers = +d.k; render(); },
  efBay: d => { const f = S.ef;
    if (d.k === 'addL') { f.bays.unshift([]); f.labels.unshift(''); }
    else if (d.k === 'addR') { f.bays.push([]); f.labels.push(String(f.bays.length)); }
    else { if (f.bays.length <= 1) return set({ toast: '열은 1개 이상이어야 합니다' }); const i = d.k === 'delL' ? 0 : f.bays.length - 1; if (f.bays[i].length) return set({ toast: '그 열에 컨 ' + f.bays[i].length + '개가 있어 지울 수 없습니다' }); f.bays.splice(i, 1); f.labels.splice(i, 1); }
    render(); },
  efSave: () => { const f = S.ef; const name = f.name.trim(); if (!name) return set({ toast: '구역 이름을 넣으세요' });
    if (Object.values(S.data.blocks).some(b => b.name === name && b.id !== S.edit)) return set({ toast: '같은 이름의 구역이 있습니다' });
    if (f.bays.some(st => st.length) && S.edit !== 'new') { const old = S.data.blocks[S.edit]; if (old.size !== f.size && old.bays.some(st => st.length)) return set({ toast: '컨이 있는 구역은 규격을 바꿀 수 없습니다' }); }
    const labels = f.labels.map((l, i) => (l || '').trim() || String(i + 1));
    const isNew = S.edit === 'new'; const id = isNew ? store.newId('b') : S.edit;
    const order = isNew ? Math.max(0, ...Object.values(S.data.blocks).map(b => b.order)) + 1 : S.data.blocks[id].order;
    const old = isNew ? {} : S.data.blocks[id]; const keep = (old && old.gx !== null && old.gx !== undefined) ? { gx: old.gx, gy: old.gy } : {};
    const ch = { blockSet: { [id]: Object.assign({ name, size: f.size, tiers: f.tiers, labels, order, br: !!f.br, bays: f.bays }, keep) }, log: (isNew ? '구역 추가 · ' : '구역 수정 · ') + name };
    if (!isNew) ch.expect = { [id]: f.orig };
    S.edit = null; S.ef = null; commit(ch, '구역 저장 완료'); },
  efDel: () => { const b = S.data.blocks[S.edit]; if (b.bays.some(st => st.length)) return set({ toast: '컨이 남아 있는 구역은 삭제할 수 없습니다' }); if (!confirm(b.name + ' 구역을 삭제할까요?')) return; const id = S.edit; S.edit = null; S.ef = null; commit({ blockDel: [id], expect: { [id]: baysKey(b.bays) }, log: '구역 삭제 · ' + b.name }, '구역 삭제 완료'); },
  bMove: d => { const list = blocksSorted(); const k = list.findIndex(b => b.id === d.id); const j = k + (+d.d); if (j < 0 || j >= list.length) return;
    const a = list[k], b = list[j]; commit({ blockSet: { [a.id]: { order: b.order }, [b.id]: { order: a.order } } }); },
  login: async () => { try { await store.signIn(document.getElementById('le').value, document.getElementById('lp').value); set({ err: '' }); } catch (e) { set({ err: '로그인 실패: 이메일·비밀번호를 확인하세요' }); } },
  demo: () => { S.user = { email: '데모' }; S.role = 'admin'; start(); },
  logout: async () => { await store.signOut(); location.reload(); }
};
document.addEventListener('click', e => { if (S._skipClick) { S._skipClick = false; return; } const el = e.target.closest('[data-a]'); if (!el && S.tab === 'eq' && (S.pick.length || S.dest || S.arm) && !e.target.closest('button, input, select, label, .left, .bar')) { set({ pick: [], dest: null, arm: false, toast: '', panelHidden: false }); return; } if (!el || el.tagName === 'INPUT' || el.tagName === 'SELECT') return; const f = H[el.dataset.a]; if (f) f(el.dataset, el); });
document.addEventListener('input', e => { const el = e.target; if (el.dataset.a === 'resQ') { S.resQ = el.value; render(); } else if (el.dataset.a === 'inF') { S.inForm[el.dataset.k] = el.value; } else if (el.dataset.a === 'ef') { S.ef[el.dataset.k] = el.value; } else if (el.dataset.a === 'shName') { S.shEdit[el.dataset.k].n = el.value; } else if (el.dataset.a === 'shColor') { S.shEdit[el.dataset.k].bg = el.value; S.shEdit[el.dataset.k].fg = fgFor(el.value); } else if (el.dataset.a === 'efLab') { S.ef.labels[+el.dataset.i] = el.value; } else if (el.dataset.a === 'resDate') { S.resDate = el.value; S.resDay = -1; render(); } });
document.addEventListener('change', e => { const el = e.target; if (el.dataset.a === 'mRole') H.mRole(el.dataset, el); else if (el.dataset.a === 'efBr') { S.ef.br = el.checked; } });
document.addEventListener('keydown', e => { if (e.key === 'Enter' && (e.target.id === 'lp' || e.target.id === 'le')) H.login(); });

let drag = null;
document.addEventListener('pointerdown', e => { if (e.target.closest('button')) return; const h = e.target.closest('[data-drag]'); if (!h) return; const el = h.parentElement; drag = { id: h.dataset.drag, el, sx: e.clientX, sy: e.clientY, l: parseFloat(el.style.left) || 0, t: parseFloat(el.style.top) || 0 }; el.style.zIndex = 5; el.style.boxShadow = '0 6px 18px rgba(0,0,0,.2)'; e.preventDefault(); });
document.addEventListener('pointermove', e => { if (!drag) return; const k = S._sc || 1; drag.el.style.left = (drag.l + (e.clientX - drag.sx) / k) + 'px'; drag.el.style.top = (drag.t + (e.clientY - drag.sy) / k) + 'px'; });
document.addEventListener('pointerup', e => { if (!drag) return; const d = drag; drag = null;
  if (Math.abs(e.clientX - d.sx) < 4 && Math.abs(e.clientY - d.sy) < 4) { render(); return; }
  const k = S._sc || 1; const gx = Math.max(0, Math.round((d.l + (e.clientX - d.sx) / k) / S._uw)), gy = Math.max(0, Math.round((d.t + (e.clientY - d.sy) / k) / S._uh));
  commit({ blockSet: { [d.id]: { gx, gy } } }, (S.data.blocks[d.id] || {}).name + ' 위치 저장'); });

/* 드래그로 여러 컨 선택 (마우스: 바로 끌기 / 터치: 0.3초 누른 뒤 끌기) */
let sd = null;
function sdEnd(apply) {
  if (!sd) return; clearTimeout(sd.timer); const d = sd; sd = null;
  document.querySelectorAll('.cell.dsel').forEach(x => x.classList.remove('dsel'));
  if (!apply || !d.active || d.ids.length < 2) return;
  const B = S.data.blocks; const { rsel } = ctx();
  const size = B[findIn(B, d.ids[0]).block].size;
  const ids = d.ids.filter(id => { const l = findIn(B, id); return l && B[l.block].size === size && !(rsel && id === rsel.cntr); });
  let pick = S.pick.length && B[findIn(B, S.pick[0]).block].size !== size ? [] : S.pick.slice();
  if (d.remove) pick = pick.filter(x => ids.indexOf(x) < 0); else ids.forEach(x => { if (pick.indexOf(x) < 0) pick.push(x); });
  S._skipClick = true; setTimeout(() => { S._skipClick = false; }, 400);
  const job = ctx().job;
  set({ sel: job ? null : S.sel, pick, dest: null, arm: false, toast: '', panelHidden: false });
}
function sdAdd(el) { if (!sd || !el || !el.dataset.id) return; if (sd.ids.indexOf(el.dataset.id) < 0) sd.ids.push(el.dataset.id); el.classList.add('dsel'); }
document.addEventListener('pointerdown', e => {
  if (S.layEdit || !canEdit() || S.tab !== 'eq') return;
  const el = e.target.closest('button.cell'); if (!el || !el.dataset.id) return;
  sd = { ids: [], sx: e.clientX, sy: e.clientY, active: e.pointerType === 'mouse', remove: S.pick.indexOf(el.dataset.id) >= 0, first: el };
  if (sd.active) sdAdd(el);
  else sd.timer = setTimeout(() => { if (!sd) return; sd.active = true; sdAdd(sd.first); if (navigator.vibrate) navigator.vibrate(15); }, 300);
});
document.addEventListener('pointermove', e => {
  if (!sd) return;
  if (!sd.active) { if (Math.abs(e.clientX - sd.sx) + Math.abs(e.clientY - sd.sy) > 10) { clearTimeout(sd.timer); sd = null; } return; }
  const t = document.elementFromPoint(e.clientX, e.clientY); sdAdd(t && t.closest('button.cell'));
});
document.addEventListener('pointerup', () => sdEnd(true));
document.addEventListener('pointercancel', () => sdEnd(false));
document.addEventListener('touchmove', e => { if (sd && sd.active) e.preventDefault(); }, { passive: false });
document.addEventListener('contextmenu', e => { if (sd) e.preventDefault(); });

/* 확대·축소: PC는 마우스 휠, 태블릿은 두 손가락 벌리기/오므리기. PC는 빈 곳을 끌어 화면 이동 */
const ZMIN = 0.4, ZMAX = 2.2;
function zKey() { return S.tab === 'tv' ? 'tvZoom' : 'zoom'; }
function zoomAt(newZ, cx, cy) {
  const k = zKey(); const old = S[k]; newZ = Math.max(ZMIN, Math.min(ZMAX, Math.round(newZ * 100) / 100)); if (newZ === old) return;
  const w = document.querySelector('.mapwrap'); if (!w) { S[k] = newZ; render(); return; }
  const r = w.getBoundingClientRect(); const px = cx - r.left, py = cy - r.top; const f = newZ / old;
  const nl = (w.scrollLeft + px) * f - px, nt = (w.scrollTop + py) * f - py;
  S[k] = newZ; render();
  const w2 = document.querySelector('.mapwrap'); if (w2) { w2.scrollLeft = nl; w2.scrollTop = nt; }
}
let wheelRaf = null, wheelZ = null;
document.addEventListener('wheel', e => {
  const w = e.target.closest && e.target.closest('.mapwrap'); if (!w || e.shiftKey) return;
  e.preventDefault();
  const k = zKey(); if (wheelZ === null) wheelZ = S[k];
  wheelZ = Math.max(ZMIN, Math.min(ZMAX, wheelZ * (e.deltaY < 0 ? 1.1 : 1 / 1.1)));
  const cx = e.clientX, cy = e.clientY;
  if (!wheelRaf) wheelRaf = requestAnimationFrame(() => { wheelRaf = null; const z = wheelZ; wheelZ = null; zoomAt(z, cx, cy); });
}, { passive: false });
let pinch = null;
function tdist(t) { return Math.hypot(t[0].clientX - t[1].clientX, t[0].clientY - t[1].clientY); }
document.addEventListener('touchstart', e => {
  if (e.touches.length !== 2) return; const w = e.target.closest && e.target.closest('.mapwrap'); if (!w) return;
  if (sd) { clearTimeout(sd.timer); sd = null; }
  const m = w.querySelector('.map'); const r = w.getBoundingClientRect();
  const cx = (e.touches[0].clientX + e.touches[1].clientX) / 2, cy = (e.touches[0].clientY + e.touches[1].clientY) / 2;
  pinch = { d0: tdist(e.touches), z0: S[zKey()], cx, cy, m, ox: cx - r.left + w.scrollLeft, oy: cy - r.top + w.scrollTop, f: 1 };
  if (m) m.style.transformOrigin = pinch.ox + 'px ' + pinch.oy + 'px';
  e.preventDefault();
}, { passive: false });
document.addEventListener('touchmove', e => {
  if (!pinch || e.touches.length !== 2) return; e.preventDefault();
  pinch.f = Math.max(ZMIN / pinch.z0, Math.min(ZMAX / pinch.z0, tdist(e.touches) / pinch.d0));
  const m = pinch.m; if (m) { const base = m.dataset.base || ''; if (!m.dataset.baseSet) { m.dataset.base = m.style.transform || ''; m.dataset.baseSet = '1'; } m.style.transform = (m.dataset.base + ' scale(' + pinch.f + ')').trim(); }
}, { passive: false });
document.addEventListener('touchend', e => {
  if (!pinch || e.touches.length >= 2) return; const p = pinch; pinch = null;
  S._skipClick = true; setTimeout(() => { S._skipClick = false; }, 400);
  zoomAt(p.z0 * p.f, p.cx, p.cy);
});
let pan = null;
document.addEventListener('pointerdown', e => {
  if (e.pointerType !== 'mouse' || e.button !== 0) return; const w = e.target.closest('.mapwrap'); if (!w) return;
  const cell = e.target.closest('button.cell'); if (cell && cell.dataset.id) return; if (e.target.closest('[data-drag], .bar, .ren')) return;
  pan = { w, x: e.clientX, y: e.clientY, sl: w.scrollLeft, st: w.scrollTop, moved: false };
});
document.addEventListener('pointermove', e => { if (!pan) return; const dx = e.clientX - pan.x, dy = e.clientY - pan.y; if (Math.abs(dx) + Math.abs(dy) > 5) { pan.moved = true; pan.w.style.cursor = 'grabbing'; } if (pan.moved) { pan.w.scrollLeft = pan.sl - dx; pan.w.scrollTop = pan.st - dy; } });
document.addEventListener('pointerup', () => { if (!pan) return; if (pan.moved) { S._skipClick = true; setTimeout(() => { S._skipClick = false; }, 300); } pan.w.style.cursor = ''; pan = null; });

/* ---------- 시작 ---------- */
let unsub = null;
function roleFor(email) {
  if (!email) return null;
  if (store.mode === 'demo') return 'admin';
  if (email === SUPER_ADMIN) return 'admin';
  const m = (S.data.site && S.data.site.members) || {};
  return m[email] || null;
}
function start() {
  if (unsub) unsub();
  unsub = store.subscribe(S.siteId, d => { S.data = d; SH = buildSH(d.site); S.role = roleFor(S.user && S.user.email); render(); }, e => { S.err = '권한이 없거나 연결 오류: ' + (e.code || e.message); render(); });
  render();
}
(async function boot() {
  try {
    if (hasFirebase) store = await firebaseStore();
    else { const seed = await (await fetch('./data/layout_demo.json')).json(); store = demoStore(seed); }
    S.ready = true;
    store.onAuth(u => { S.user = u; if (u) { S.role = roleFor(u.email); start(); } else render(); });
    if (store.mode === 'demo') render();
  } catch (e) { S.ready = false; S.err = '시작 오류: ' + e.message; render(); }
})();
