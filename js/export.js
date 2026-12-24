// Your matches as a table for a spreadsheet, newest first. Port of MatchExport.swift.
const HEAD = ['Date', 'Game', 'Opponent', 'Result', 'Score', 'Average', 'Darts', 'Highest visit', 'Visits of 100+', '180s', 'Checkouts', 'Checkout chances', 'Highest checkout'];
/** A name can hold anything. Quotes keep it in one column, and a spreadsheet must never read it as a formula. */
const text = s => `"${/^[=+\-@\t\r]/.test(s) ? "'" : ''}${s.replaceAll('"', '""')}"`;
const day = at => { const d = new Date(at), two = n => String(n).padStart(2, '0'); return `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}`; };
export function matchTable(history) {
  const rows = [...history].sort((a, b) => b.at - a.at).map(m => {
    const s = m.stats[0], o = m.players[1];
    return [day(m.at), m.settings.start, text(o?.name ?? 'Practice'), o ? m.winner === 0 ? 'Won' : 'Lost' : '', o ? m.score.join('-') : '', s.avg?.toFixed(1) ?? '', s.darts, s.best, s.n100, s.n180, s.outs, s.chances, s.bestOut];
  });
  return [HEAD, ...rows].map(r => r.join(',')).join('\r\n') + '\r\n';
}
