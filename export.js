// Exports the feeding log as an Excel file in the layout and colours of the owner's workbook:
// one sheet per feeding day, named DD.MM, plus a plain list of every entry.
{
const EXCELJS = 'https://cdnjs.cloudflare.com/ajax/libs/exceljs/4.4.0/exceljs.min.js';
const SRI = 'sha384-Pqp51FUN2/qzfxZxBCtF0stpc9ONI6MYZpVqmo8m20SoaQCzf+arZvACkLkirlPz';
const IN_WORKBOOK = '2026-12-13'; // last day the owner's workbook already had
const COLOR = { double: 'FF4E95D9', single: 'FF00B050', eating: 'FFE97132', refused: 'FFFF0000', up: 'FF196B24' };
const SWATCH = { 80: 'FFFFFF00', 100: 'FF7030A0', 120: 'FFDCEAF7', 150: 'FFFBE3D6' };
const ROWS = { // the owner's own rows, so sheets line up
  B: { ace: 13, amun: 14, aragon: 15, aton: 16, caramel: 17, cody: 18, gigi: 19, hermes: 20, kaa: 21, kassandra: 22, pepper: 23, yukon: 24, salt: 25 },
  C: { indy: 14, ivy: 15, kali: 16, luna: 17, salem: 18 },
  H: { daenerys: 14, honey: 15, obsidian: 16, dragon: 19, sunny: 20, rhea: 21, pixel: 22 },
  I: { ari: 14, mya: 15, venus: 16 },
  J: { easy: 13, lego: 14, xenia: 15, nagini: 17, trudy: 18, socks: 19 },
};
const COLUMN = { 14: { 80: 'B', 100: 'C' }, 30: { 100: 'G', 120: 'H', 150: 'I', 200: 'J' } };
const SPELLING = { aragon: 'Arogon' };
const label = s => SPELLING[s.id] || s.name;

function colour(f, usual) {
  if (f.result === 'refused') return COLOR.refused;
  if (f.result === 'given') return COLOR.eating;
  if (f.count > 1) return COLOR.double;
  if (f.grams > usual) return COLOR.up;
  if (f.grams < usual) return SWATCH[f.grams] || COLOR.single;
  return COLOR.single;
}
function daySheet(wb, day, snakes, feeds) {
  const [y, m, d] = day.split('-'), short = `${d}.${m}`;
  const ws = wb.addWorksheet(wb.getWorksheet(short) ? `${short}.${y}` : short, { properties: { defaultRowHeight: 14.4 } });
  const font = { name: 'Aptos Narrow', size: 11 }, thin = { style: 'thin' };
  const put = (a, v, fill, bold) => { const c = ws.getCell(a); c.value = v; c.font = { ...font, bold: !!bold }; if (fill) c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: fill } }; return c; };
  ws.getColumn('C').width = 10.4; ws.getColumn('O').width = 10.3;
  put('B1', 'Feeding Chart', 0, 1); put('B3', 'Weekly', 0, 1); put('B10', '2 Weekly ', 0, 1); put('G10', 'Monthly', 0, 1);
  const table = (cols, heads, top, end) => cols.forEach((c, i) => {
    put(c + top, heads[i]);
    for (let r = top; r <= end; r++) ws.getCell(c + r).border = { ...(r > top && { top: thin }), ...(r < end && { bottom: thin }), ...(i && { left: thin }), ...(i < cols.length - 1 && { right: thin }) };
  });
  table([...'BCDEFGH'], ['1-2g', '3-4g', '5-10g', '10-20g', '20-30g', '30-40g', '50g'], 5, 7);
  put('A6', 1);

  const at = {}, other = [], late = [], now = new Map(feeds.map(f => [f.snake, f]));
  const list = snakes.filter(s => s.active || now.has(s.id)).sort((a, b) => a.name.localeCompare(b.name));
  for (const s of list) {
    const c = COLUMN[s.every]?.[s.size];
    if (!c) other.push(s); else if (ROWS[c]?.[s.id]) at[c + ROWS[c][s.id]] = s; else late.push([c, s]);
  }
  for (const [c, s] of late) { let r = 13; while (at[c + r]) r++; at[c + r] = s; }
  const end = Math.max(27, ...Object.keys(at).map(a => +a.slice(1)));
  table(['B', 'C'], ['80g', '100g'], 12, end);
  table([...'GHIJ'], ['100g', '120g', '150g', '200g'], 12, end + 1);
  for (let r = 13; r <= end; r++) { put('A' + r, r - 12); if (r < 23) put('F' + r, r - 12); }
  const fill = s => now.has(s.id) ? colour(now.get(s.id), s.size) : 0;
  for (const a in at) put(a, label(at[a]), fill(at[a]));
  if (other.length) {
    put('B' + (end + 3), 'Other portions or intervals', 0, 1);
    other.forEach((s, i) => { put('B' + (end + 4 + i), label(s), fill(s)); put('C' + (end + 4 + i), `${s.size}g, every ${s.every} days`); });
  }
  [80, 100, 120, 150, 200].forEach((g, i) => { put('M' + (8 + i), g + 'g'); put('N' + (8 + i), list.filter(s => s.size === g).length); });
  [['double feed', 'double'], ['single feed', 'single'], ['eating', 'eating'], ['refused', 'refused'], ['1 size up', 'up']].forEach(([t, k], i) => put('O' + (16 + i), t, COLOR[k]));
  if (feeds.some(f => f.result === 'fed' && f.count === 1 && f.grams < (snakes.find(s => s.id === f.snake)?.size ?? 0))) put('O21', 'pale or other colour: smaller portion, see Feeding log');
}
function build(ExcelJS, snakes, feeds, from, to) {
  const wb = new ExcelJS.Workbook(), rows = feeds.filter(f => f.date >= from && f.date <= to);
  const days = [...new Set(rows.map(f => f.date))].sort().reverse();
  for (const d of days) daySheet(wb, d, snakes, rows.filter(f => f.date === d));
  const ws = wb.addWorksheet('Feeding log', { views: [{ state: 'frozen', ySplit: 1 }] });
  ws.columns = [['Date', 12], ['Snake', 14], ['Result', 10], ['Portion (g)', 12], ['Number', 9], ['Usual portion (g)', 17], ['Note', 44]].map(([header, width]) => ({ header, width }));
  ws.getRow(1).font = { bold: true };
  const who = Object.fromEntries(snakes.map(s => [s.id, s]));
  rows.sort((a, b) => a.date < b.date ? -1 : a.date > b.date ? 1 : a.snake.localeCompare(b.snake)).forEach(f => {
    const s = who[f.snake];
    ws.addRow([new Date(f.date + 'T00:00:00Z'), s ? label(s) : f.snake, f.result, f.grams, f.count, s?.size ?? '', f.note || '']);
  });
  ws.getColumn(1).numFmt = 'dd.mm.yyyy';
  ws.autoFilter = 'A1:G1';
  return { wb, days, count: rows.length };
}
if (typeof module !== 'undefined') module.exports = { build };
else {
  const $ = i => document.getElementById(i);
  const load = () => load.p ||= new Promise((ok, no) => {
    const s = document.createElement('script'); s.src = EXCELJS; s.integrity = SRI; s.crossOrigin = 'anonymous';
    s.onload = () => ok(window.ExcelJS); s.onerror = () => { load.p = null; s.remove(); no(); }; document.head.append(s);
  });
  const next = d => { const x = new Date(d + 'T12:00:00Z'); x.setUTCDate(x.getUTCDate() + 1); return x.toISOString().slice(0, 10); };
  const count = () => {
    const { feeds } = window.feedingData(), n = feeds.filter(f => f.date >= $('x-from').value && f.date <= $('x-to').value), days = new Set(n.map(f => f.date)).size;
    $('x-note').textContent = n.length ? `${n.length} ${n.length === 1 ? 'entry' : 'entries'} on ${days} feeding ${days === 1 ? 'day' : 'days'}` : 'Nothing was logged in these dates.';
    $('x-go').disabled = !n.length;
  };
  $('export').onclick = () => {
    const { feeds, today } = window.feedingData(); if (!feeds) return;
    let last = ''; try { last = localStorage.snakeExported || ''; } catch {}
    $('x-from').value = last || next(IN_WORKBOOK); $('x-to').value = today; count(); $('x-dlg').showModal();
  };
  $('x-from').onchange = $('x-to').onchange = count;
  $('x-no').onclick = () => $('x-dlg').close();
  $('x-dlg').querySelector('form').onsubmit = async e => {
    e.preventDefault(); $('x-go').disabled = true; $('x-note').textContent = 'Making the file…';
    try {
      const lib = await load(), { snakes, feeds } = window.feedingData(), from = $('x-from').value, to = $('x-to').value;
      const buf = await build(lib, snakes, feeds, from, to).wb.xlsx.writeBuffer();
      const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([buf], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }));
      a.download = `snake-feeding_${from}_${to}.xlsx`; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 60000);
      try { localStorage.snakeExported = to; } catch {}
      $('x-dlg').close();
    } catch { $('x-note').textContent = 'The file could not be made. Check the connection and try again.'; $('x-go').disabled = false; }
  };
}
}
