// The Assistant tab: a project's conversation with xe-agent (through the app's server, src/Assistant.php). The person
// writes and adds pictures (button, paste or drop); the assistant answers, and for a case it writes the whole design,
// which is checked with normalize(), applied at once (with Undo) and, when "Check its work" is on and an agent can see
// pictures, rendered and shown back to it to correct (up to twice). Ideas come back as cards to pick from.

import { api, get, post, remove } from './api.js';
import { el } from './dom.js';

const MAX_PICTURES = 4;
const PICTURE_SIZE = 1568; // the longest side sent: what vision models look at anyway
const REVIEWS = 2;

// A picture (a File or Blob, or a data: URL) → a JPEG data: URL no bigger than PICTURE_SIZE.
export async function shrinkPicture(source) {
  const blob = typeof source === 'string' ? await (await fetch(source)).blob() : source;
  const bitmap = await createImageBitmap(blob);
  const scale = Math.min(1, PICTURE_SIZE / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(bitmap.width * scale));
  canvas.height = Math.max(1, Math.round(bitmap.height * scale));
  const g = canvas.getContext('2d');
  g.fillStyle = '#fff'; // transparent PNGs (sketches, logos) on white, not black
  g.fillRect(0, 0, canvas.width, canvas.height);
  g.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close?.();
  return canvas.toDataURL('image/jpeg', 0.86);
}

// host: {desktop, project(), facts() → {design?, problems, parts?}, boards(), apply(design) → problems,
//        restore(design), renders() → data: URL | null, toast(text, kind)}
export function assistantPanel(root, host) {
  let status = { state: 'off', label: 'AI: checking…', vision: false };
  let messages = [];
  let pictures = []; // data: URLs waiting to be sent
  let busy = false;
  let projectId = null;
  const undo = new Map(); // message id → the design before it was applied
  const undone = new Set();

  // ---- The parts of the tab ----
  const dot = el('span', { class: 'dot', 'aria-hidden': 'true' });
  const label = el('span', { class: 'agent-label' });
  const connect = el('button', { type: 'button', class: 'button small', onclick: () => refresh(true) }, 'Connect');
  const clear = el('button', { type: 'button', class: 'button small', title: 'Forget this conversation (the design stays)', onclick: clearChat }, 'Clear');
  const head = el('div', { class: 'agent-status row' }, dot, label, el('span', { class: 'spacer' }), connect, clear);
  const list = el('div', { class: 'chat', 'aria-live': 'polite' });
  const tray = el('div', { class: 'chat-pictures' });
  const input = el('textarea', { class: 'input chat-input', rows: '3', placeholder: 'Describe what you are building, or what to change. Add pictures of the device, a sketch or a case you like.', 'aria-label': 'Message to the assistant' });
  const file = el('input', { type: 'file', accept: 'image/jpeg,image/png,image/gif,image/webp', multiple: true, hidden: true });
  const addPicture = el('button', { type: 'button', class: 'button small', title: 'Add pictures: the device, a sketch, a case you like (or paste or drop them here)', onclick: pickPictures }, 'Add picture');
  const ideas = el('button', { type: 'button', class: 'button small', title: 'A few different directions for this case', onclick: () => send('ideas') }, 'Ideas');
  const checkBox = el('input', { type: 'checkbox', checked: localStorage.getItem('xefab.check') !== 'no' });
  const check = el('label', { class: 'check small', title: 'After each design, the assistant looks at renders of it and fixes what doesn\'t match (needs an agent that sees pictures)' }, checkBox, ' Check its work');
  const sendButton = el('button', { type: 'button', class: 'button primary small', onclick: () => send('chat') }, 'Send');
  const composer = el('div', { class: 'composer' }, tray, input, el('div', { class: 'row' }, addPicture, ideas, check, el('span', { class: 'spacer' }), sendButton), file);
  root.append(head, list, composer);

  checkBox.addEventListener('change', () => localStorage.setItem('xefab.check', checkBox.checked ? 'yes' : 'no'));
  input.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); send('chat'); }
  });
  file.addEventListener('change', async () => { await addFiles([...file.files]); file.value = ''; });
  root.addEventListener('paste', (e) => {
    const files = [...(e.clipboardData?.files || [])].filter((f) => f.type.startsWith('image/'));
    if (files.length) { e.preventDefault(); addFiles(files); }
  });
  root.addEventListener('dragover', (e) => { if ([...e.dataTransfer.items].some((i) => i.type.startsWith('image/'))) { e.preventDefault(); root.classList.add('dropping'); } });
  root.addEventListener('dragleave', () => root.classList.remove('dropping'));
  root.addEventListener('drop', (e) => {
    const files = [...e.dataTransfer.files].filter((f) => f.type.startsWith('image/'));
    root.classList.remove('dropping');
    if (files.length) { e.preventDefault(); addFiles(files); }
  });

  // ---- Status ----
  async function refresh(reconnect = false) {
    try {
      status = reconnect ? await post('/agent/connect', {}) : await get('/agent');
    } catch {
      status = { state: 'off', label: 'AI: unavailable', vision: false };
    }
    drawStatus();
  }

  function drawStatus() {
    head.className = 'agent-status row ' + status.state;
    label.textContent = status.label;
    connect.hidden = status.state === 'on';
    check.hidden = !status.vision || host.project()?.kind !== 'case';
    const case_ = host.project()?.kind === 'case';
    ideas.hidden = !case_;
    input.placeholder = case_
      ? 'Describe what you are building, or what to change. Add pictures of the device, a sketch or a case you like.'
      : 'Ask about printing, materials or ordering this model. Pictures help.';
    for (const b of [sendButton, ideas, addPicture]) b.disabled = busy || !projectId;
  }

  // ---- Pictures waiting to be sent ----
  async function addFiles(files) {
    for (const f of files) {
      if (pictures.length >= MAX_PICTURES) { host.toast(`${MAX_PICTURES} pictures at a time.`); break; }
      try { pictures.push(await shrinkPicture(f)); } catch { host.toast(`${f.name || 'That picture'} couldn't be read.`, 'error'); }
    }
    drawTray();
  }

  async function pickPictures() {
    if (!host.desktop) { file.click(); return; }
    try {
      const r = await post('/files/images', {}, 'The pictures could not be read.');
      if (r.cancelled) return;
      for (const url of r.images) {
        if (pictures.length >= MAX_PICTURES) break;
        pictures.push(await shrinkPicture(url));
      }
      drawTray();
    } catch (err) {
      host.toast(err.message, 'error');
    }
  }

  function drawTray() {
    tray.replaceChildren(...pictures.map((url, i) => el('span', { class: 'chat-thumb' },
      el('img', { src: url, alt: 'Picture to send' }),
      el('button', { type: 'button', class: 'button small icon', title: 'Leave this picture out', 'aria-label': 'Leave this picture out', onclick: () => { pictures.splice(i, 1); drawTray(); } }, '×'))));
    tray.hidden = !pictures.length;
  }

  // ---- The conversation ----
  async function open(project) {
    projectId = project ? project.id : null;
    messages = [];
    undo.clear();
    undone.clear();
    pictures = [];
    drawTray();
    drawStatus();
    draw();
    if (!projectId) return;
    try {
      const got = await get(`/projects/${projectId}/chat`);
      if (projectId === project.id) { messages = got; draw(); }
    } catch (err) {
      host.toast(err.message, 'error');
    }
  }

  function draw(thinking = '') {
    const items = messages.map(message);
    if (!messages.length) items.push(intro());
    if (thinking) items.push(el('div', { class: 'msg assistant thinking' }, el('span', { class: 'spinner', 'aria-hidden': 'true' }), ' ' + thinking));
    list.replaceChildren(...items);
    list.scrollTop = list.scrollHeight;
  }

  function intro() {
    const kind = host.project()?.kind;
    if (kind === 'model') return el('div', { class: 'msg hint muted small' }, 'Ask about printing this model: which material, how to orient it, what a service will charge, what to check before ordering.');
    return el('div', { class: 'msg hint muted small' },
      el('p', {}, 'Tell the assistant about the project: what the board is for, what else goes in the case (a display, buttons, a sensor, a battery), where it will live and the look you want. Pictures of the device, a sketch or a case you like help a lot.'),
      el('p', {}, 'It writes the design, the app builds it, and it can look at the result and fix it. Or press Ideas for a few directions.'),
      el('div', { class: 'row wrap' }, ...[
        'A weatherproof-looking case for an outdoor weather station, with vents and a mounting tab',
        'Make it look retro, like an old radio, with a speaker grille',
        'Add a 0.96" OLED window and two buttons on the lid, labelled',
      ].map((t) => el('button', { type: 'button', class: 'button small suggestion', onclick: () => { input.value = t; input.focus(); } }, t))));
  }

  function message(m) {
    const box = el('div', { class: `msg ${m.role}${m.error ? ' error' : ''}${m.review ? ' review' : ''}` });
    if (m.images?.length) box.append(el('div', { class: 'msg-pictures' }, ...m.images.map((n) => el('a', { href: `/projects/${projectId}/chat/${n}`, target: '_blank', rel: 'noopener' }, el('img', { src: `/projects/${projectId}/chat/${n}`, alt: 'Picture sent', loading: 'lazy' })))));
    for (const para of String(m.text || '').split(/\n{2,}/)) if (para.trim()) box.append(el('p', {}, para.trim()));
    if (m.note) box.append(el('p', { class: 'note small' }, m.note));
    if (m.design) {
      const applied = undo.has(m.id) && !undone.has(m.id);
      const row = el('div', { class: 'row msg-actions' }, el('span', { class: 'badge ready' }, m.review ? 'Corrected' : 'Design'));
      if (undo.has(m.id)) {
        row.append(applied
          ? el('button', { type: 'button', class: 'button small', onclick: () => { host.restore(undo.get(m.id)); undone.add(m.id); draw(); } }, 'Undo')
          : el('button', { type: 'button', class: 'button small', onclick: () => { host.apply(m.design); undone.delete(m.id); draw(); } }, 'Apply again'));
      } else {
        row.append(el('button', { type: 'button', class: 'button small', title: 'Use this design again', onclick: () => { undo.set(m.id, host.facts().design); host.apply(m.design); draw(); } }, 'Use this design'));
      }
      if (m.problems?.length) row.append(el('span', { class: 'muted small', title: m.problems.join('\n') }, `${m.problems.length} adjusted`));
      box.append(row);
    }
    if (m.ideas?.length) {
      box.append(el('div', { class: 'ideas' }, ...m.ideas.map((x) => el('div', { class: 'idea' },
        el('strong', {}, x.title), el('p', { class: 'small' }, x.pitch),
        el('button', { type: 'button', class: 'button small primary', disabled: busy, onclick: () => { input.value = x.prompt; send('chat'); } }, 'Make this')))));
    }
    if (m.cost) box.title = `Cost about $${Number(m.cost).toFixed(3)}`;
    return box;
  }

  async function send(mode) {
    if (busy || !projectId) return;
    if (status.state !== 'on') {
      await refresh(true);
      if (status.state !== 'on') { host.toast(status.label.replace(/^AI: /, '') + '.', 'error'); return; }
    }
    const text = input.value.trim();
    if (mode === 'chat' && !text && !pictures.length) { input.focus(); return; }
    const id = projectId;
    const facts = host.facts();
    const body = { text, images: pictures, mode, design: facts.design, problems: facts.problems, parts: facts.parts, boards: host.boards() };
    // Shown at once; replaced by the saved message when the answer comes.
    messages.push({ id: 'pending', role: 'user', text: text || (mode === 'ideas' ? 'Give me some ideas for this case.' : ''), pending: pictures.slice() });
    input.value = '';
    const sent = pictures;
    pictures = [];
    drawTray();
    setBusy(true, mode === 'ideas' ? 'Thinking of ideas…' : 'Thinking… (xe-agent may ask you to approve it first)');
    try {
      const r = await api(`/projects/${id}/chat`, { method: 'POST', body, failure: 'The assistant could not be asked.' });
      if (id !== projectId) return;
      messages = messages.filter((m) => m.id !== 'pending');
      messages.push(r.mine, r.reply);
      if (r.reply.design) await applyReply(r.reply, id);
    } catch (err) {
      messages = messages.filter((m) => m.id !== 'pending');
      if (id === projectId) { input.value = text; pictures = sent; drawTray(); }
      host.toast(err.message, 'error');
      refresh();
    } finally {
      setBusy(false);
    }
  }

  // A design from the assistant: applied (normalize() inside host.apply), then checked against renders if asked.
  async function applyReply(reply, id, round = 0) {
    undo.set(reply.id, host.facts().design);
    reply.problems = host.apply(reply.design);
    draw();
    if (!checkBox.checked || !status.vision || round >= REVIEWS) return;
    setBusy(true, 'Looking at what it made…');
    await new Promise((r) => setTimeout(r, 60)); // let the view draw the new case first
    const render = await host.renders();
    if (!render || id !== projectId) return;
    const facts = host.facts();
    try {
      const r = await api(`/projects/${id}/chat/review`, { method: 'POST', body: { render, design: facts.design, problems: facts.problems, boards: host.boards() }, failure: 'The design could not be checked.' });
      if (id !== projectId) return;
      messages.push(r);
      if (r.design) await applyReply(r, id, round + 1);
      else draw();
    } catch (err) {
      host.toast(err.message, 'error');
    }
  }

  function setBusy(on, thinking = '') {
    busy = on;
    drawStatus();
    // Pictures still waiting for an answer show in the pending message.
    draw(on ? thinking : '');
    const pending = messages.find((m) => m.id === 'pending');
    if (pending?.pending?.length) {
      const last = [...list.querySelectorAll('.msg.user')].pop();
      last?.prepend(el('div', { class: 'msg-pictures' }, ...pending.pending.map((u) => el('img', { src: u, alt: 'Picture sent' }))));
    }
  }

  async function clearChat() {
    if (!projectId || !messages.length || busy) return;
    if (!confirm('Forget this conversation and its pictures? The design stays as it is.')) return;
    try {
      await remove(`/projects/${projectId}/chat`);
      messages = [];
      undo.clear();
      draw();
    } catch (err) {
      host.toast(err.message, 'error');
    }
  }

  // Sends a first request on its own (the new-case sheet's description).
  function ask(text) {
    input.value = text;
    return send('chat');
  }

  refresh();
  return { open, refresh, ask, status: () => status, busy: () => busy };
}
