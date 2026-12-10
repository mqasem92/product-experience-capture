/**
 * The journey of a recording: which screens it keeps, in order. Pure: no storage, no browser.
 *
 *   journey(visits, marks, tree)  → [{ …visit, ids, marks: [], navigation?, tabName }]
 *     ids          every visit this screen stands for (a screen may show the same as one left out)
 *     tree(state)  a captured screen (awaited), read only when a mark has to be found on another screen
 *
 * Nothing is invented: screens are only left out: when the next one shows the same, or when the user removed it
 * (the next one then follows a gap).
 */
const same = (a, b) => a && b && a.tab === b.tab && a.id.split('-')[0] === b.id.split('-')[0];      // the same page load
const find = (n, id) => { if (n.attrs && n.attrs['data-capture-id'] === id) return n; for (const c of n.children || []) { const f = find(c, id); if (f) return f; } return null; };
const look = n => JSON.stringify(n, (k, v) => (k === 'data-pxc-scroll' ? undefined : v));

// fields changed on the way to a screen, when a screen between was left out
function changesOf(first, then) {
  const by = new Map((first || []).map(c => [c.field, c]));
  for (const c of then || []) by.set(c.field, by.has(c.field) && !c.redacted ? { ...c, before: by.get(c.field).before } : c);
  return [...by.values()];
}

export async function journey(all, marks = [], tree = async () => null) {
  const marked = id => marks.filter(m => m.visit === id).sort((x, y) => x.at - y.at), sorted = [...all].sort((a, b) => a.at - b.at);
  const begun = sorted.some(v => v.kind === 'action');
  let list = [], carry = [], gap = false;
  for (const v of sorted) {
    if (v.removed) { gap = gap || list.length > 0; carry = []; continue; }
    const own = marked(v.id), kind = own.length && ['provisional', 'aside'].includes(v.kind) ? 'moment' : v.kind;
    // the first screen is the one the first action was taken on
    if (['provisional', 'aside'].includes(kind) || kind === 'initial' && begun && sorted.some(x => x.kind === 'action' && x.at > v.at)) { carry.push(v); continue; }
    let changes = v.changes || [];
    for (const c of carry.filter(c => same(c, v)).reverse()) changes = changesOf(c.changes, changes);
    carry = carry.filter(c => !same(c, v));
    list.push({ ...v, ids: [v.id], kind, changes, marks: own, ...(gap ? { resumed: true } : {}) }); gap = false;
  }
  // a screen without an action, followed by the same screen with one
  for (let i = 0; i + 1 < list.length;) {
    const v = list[i], w = list[i + 1];
    let drop = !v.action && same(v, w) && v.state === w.state;
    if (!drop && v.kind === 'moment' && same(v, w)) {
      const a = await tree(v.state), b = await tree(w.state);
      drop = !!a && !!b && v.marks.every(m => { if (m.scope === 'screen') return v.url === w.url && look(a) === look(b); const x = find(a, m.target.id), y = find(b, m.target.id); return x && y && look(x) === look(y); });
    }
    if (drop) { list.splice(i, 2, { ...w, ids: [...v.ids, ...w.ids], marks: [...v.marks, ...w.marks], changes: changesOf(v.changes, w.changes), ...(v.resumed ? { resumed: true } : {}) }); if (i) i--; } else i++;
  }
  const last = list.at(-1); if (last && ['pause', 'switch'].includes(last.kind)) last.kind = 'final';
  for (const v of list) if (v !== last && v.kind === 'final') v.kind = 'pause';      // the recording ended here, and was continued later
  const tabs = [];
  return list.map((v, i) => {
    const p = list[i - 1]; if (!tabs.includes(v.tab)) tabs.push(v.tab);
    const navigation = !p ? null : p.tab !== v.tab ? 'tab' : !same(p, v) ? 'load' : p.url !== v.url ? 'spa' : null;
    return { ...v, tabName: 't' + (tabs.indexOf(v.tab) + 1), ...(navigation ? { navigation } : {}) };
  });
}
