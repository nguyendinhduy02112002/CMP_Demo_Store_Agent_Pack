// Dashboard T3 — dựng DOM bằng textContent (không chèn HTML từ dữ liệu).
const $ = (s) => document.querySelector(s);
function el(tag, attrs = {}, ...children) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (k === 'class') e.className = v;
    else if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
    else if (v !== undefined && v !== null && v !== false) e.setAttribute(k, v === true ? '' : v);
  }
  for (const c of children.flat()) if (c !== null && c !== undefined) e.append(c instanceof Node ? c : String(c));
  return e;
}
const tagCls = (v) => /GRANTED|VERIFIED|ALLOW|ACK_APPLIED|ACCEPTED|DELIVERED|SENT|^OK/.test(v) ? 'g'
  : /REJECTED_|BAD|CONFLICT|BLOCKED|DENY|ERROR|DROPPED/.test(v) ? 'r'
  : /WITHDRAWN|STALE|DUPLICATE/.test(v) ? 'o' : /PENDING|UNLINKED|NOT_CONFIGURED/.test(v) ? 'y' : '';
const tag = (v) => el('span', { class: `tag ${tagCls(String(v))}` }, v);
const time = (s) => (s ? new Date(s.replace(' ', 'T') + 'Z').toLocaleTimeString('vi-VN') : '');

async function post(url, body) {
  const r = await fetch(url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body || {}) });
  return r.json().catch(() => ({ status: `HTTP_${r.status}` }));
}
async function act(record_id, action) {
  const out = await post('/api/actions', { record_id, action });
  const box = $('#result');
  box.hidden = false;
  box.textContent = `${new Date().toLocaleTimeString('vi-VN')} · ${action} → ${out.status}\n${JSON.stringify(out, null, 2)}`;
  load();
}

function renderRecords(records) {
  const tb = $('#records tbody');
  tb.replaceChildren();
  $('#records-empty').hidden = records.length > 0;
  for (const r of records) {
    const actions = r.integration === 'crm'
      ? [['email', 'Gửi email'], ['sms', 'Gửi SMS'], ['ads', 'Quảng cáo (Decision)'], ['unlink', 'Hủy binding'], ['rebind', 'Bind lại'], ['conflict_test', 'Thử CONFLICT']]
      : [['analytics_report', 'Chạy báo cáo analytics']];
    tb.append(el('tr', { 'data-record': r.id },
      el('td', {}, el('strong', {}, r.integration), el('div', { class: 'muted' }, r.integration === 'crm' ? 'EXTERNAL_REF' : 'CMP_REF')),
      el('td', { class: 'mono' }, r.external_id ? el('div', {}, 'ID T3: ', el('strong', {}, r.external_id)) : null, el('div', {}, 'REF: ', r.ref)),
      el('td', {}, r.integration === 'crm'
        ? [el('div', {}, r.name || '—'), el('div', { class: 'muted' }, r.email || 'không có email'), el('div', { class: 'muted' }, r.phone || 'không có SĐT'), r.last_order ? el('div', { class: 'muted' }, `Đơn gần nhất: ${r.last_order.code}`) : null]
        : el('div', { class: 'muted' }, `${r.analytics_events} sự kiện (không có PII)`)),
      el('td', {}, tag(r.binding_status), r.binding_version ? el('div', { class: 'muted' }, `v${r.binding_version}`) : null),
      el('td', {}, r.states.length ? r.states.map((s) => el('div', {}, tag(s.state), ` ${s.purpose} v${s.state_version}`)) : el('span', { class: 'muted' }, 'Chưa nhận webhook')),
      el('td', {}, actions.map(([a, l]) => el('button', { class: 'btn', 'data-action': a, onclick: () => act(r.id, a) }, l))),
    ));
  }
}

async function load() {
  let s;
  try {
    s = await (await fetch('/api/state')).json();
  } catch {
    $('#mode').textContent = 'Mất kết nối T3';
    return;
  }
  $('#mode').textContent = `APP_MODE ${s.mode}`;
  $('#mode').className = `pill ${s.mode === 'MOCK' ? 'warn' : ''}`;
  $('#cmp').textContent = s.cmp.reachable === null ? 'CMP: NOT_CONFIGURED' : s.cmp.reachable ? 'CMP: kết nối OK' : 'CMP: không kết nối được';
  $('#cmp').className = `pill ${s.cmp.reachable ? 'ok' : 'bad'}`;
  $('#integrations').replaceChildren(...s.integrations.map((i) => el('div', { class: 'card' },
    el('h3', {}, i.name), el('div', { class: 'muted' }, `Reference mode: ${i.reference_mode} · Webhook: /webhooks/cmp/${i.id}`),
    el('div', {}, i.purposes.map((p) => el('span', { class: 'tag' }, p))),
    el('div', { class: 'muted' }, `${s.records.filter((r) => r.integration === i.id).length} bản ghi`))));
  renderRecords(s.records);
  $('#pending').replaceChildren(...(s.pending_states.length ? s.pending_states.map((p) => el('li', {}, tag(p.state), ` ${p.integration} · ${p.subject_reference} · ${p.purpose} v${p.state_version}`)) : [el('li', { class: 'muted' }, 'Không có')]));
  $('#inbox').replaceChildren(...(s.inbox.length ? s.inbox.map((i) => el('li', { class: 'mono' }, `${time(i.received_at)} `, tag(i.result), ` ${i.integration} · ${i.purpose ?? ''} ${i.state ?? ''} v${i.state_version ?? ''} · ${i.event_id.slice(0, 18)}…`)) : [el('li', { class: 'muted' }, 'Chưa có')]));
  $('#activity').replaceChildren(...s.activity.map((a) => el('li', {}, `${time(a.created_at)} [${a.integration ?? '-'}] ${a.type} `, tag(a.status), a.detail ? ` ${JSON.stringify(a.detail)}` : '')));
}

$('#reset').addEventListener('click', async () => {
  if (!confirm('Xóa toàn bộ dữ liệu local của T3?')) return;
  await post('/api/reset');
  load();
});
setInterval(() => { if ($('#auto').checked) load(); }, 3000);
load();
