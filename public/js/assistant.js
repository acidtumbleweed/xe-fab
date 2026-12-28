// The Assistant tab: a project's conversation with xe-agent (through the app's server, src/Assistant.php). The person
// writes and adds pictures (button, paste or drop); the assistant answers. For a case it writes the whole design, for
// a model its edits; either is checked, made at once (with Undo) and, when "Check its work" is on and the agent can see
// pictures, rendered and shown back to it to correct (up to twice). For a model it may first ask to see sections,
// which are drawn and sent back to it. Ideas come back as cards to pick from. Pictures of the project as it is now
// go with each message when the agent can see them.

import { api, get, post, remove } from './api.js';
import { ask as confirmed, el } from './dom.js';

const MAX_PICTURES = 4;
const PICTURE_SIZE = 1568; // the longest side sent: what vision models look at anyway
const REVIEWS = 2;
const LOOKS = 3; // rounds of sections the assistant may ask for before it must answer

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

// A reply's text as paragraphs and lists, with **bold** and `code`: built from elements, never as HTML.
export function prose(text) {
  const inline = (line) => {
    const out = [];
    for (const piece of String(line).split(/(\*\*[^*\n]+\*\*|`[^`\n]+`)/)) {
      if (!piece) continue;
      if (piece.startsWith('**') && piece.endsWith('**') && piece.length > 4) out.push(el('strong', {}, piece.slice(2, -2)));
      else if (piece.startsWith('`') && piece.endsWith('`') && piece.length > 2) out.push(el('code', {}, piece.slice(1, -1)));
      else out.push(piece);
    }
    return out;
  };
  const blocks = [];
  for (const block of String(text || '').replace(/\r/g, '').split(/\n{2,}/)) {
    const lines = block.split('\n').filter((l) => l.trim());
    if (!lines.length) continue;
    // A list, possibly after a line that introduces it.
    const first = lines.findIndex((l) => /^\s*([-*•]|\d+[.)])\s+/.test(l));
    if (first >= 0 && lines.slice(first).every((l) => /^\s*([-*•]|\d+[.)])\s+/.test(l) || /^\s{2,}\S/.test(l))) {
      if (first > 0) blocks.push(el('p', {}, ...inline(lines.slice(0, first).join('\n'))));
      const ordered = /^\s*\d/.test(lines[first]);
      const items = [];
      for (const l of lines.slice(first)) {
        if (/^\s*([-*•]|\d+[.)])\s+/.test(l)) items.push(l.replace(/^\s*([-*•]|\d+[.)])\s+/, ''));
        else items[items.length - 1] += ' ' + l.trim();
      }
      blocks.push(el(ordered ? 'ol' : 'ul', {}, ...items.map((t) => el('li', {}, ...inline(t)))));
    } else {
      blocks.push(el('p', {}, ...inline(lines.map((l) => l.replace(/^#{1,4}\s+/, '')).join('\n'))));
    }
  }
  return blocks;
}

// A conversation as saved, and what was added here while it was loading (a message just sent) after it, once.
export function joined(saved, shown) {
  const last = saved[saved.length - 1];
  return [...saved, ...shown.filter((m) => !saved.some((x) => x.id === m.id) && !(m.id === 'pending' && last?.role === 'user' && last.text === m.text))];
}

// How long something has been going: 0:07, 2:15.
export const elapsed = (ms) => { const n = Math.max(0, Math.floor(ms / 1000)); return `${Math.floor(n / 60)}:${String(n % 60).padStart(2, '0')}`; };

// host: {desktop, project(), facts() → {design?, problems, parts?, edits?}, boards(),
//        apply({design} | {edits}) → Promise of what checking it changed, state() → the same for Undo,
//        views() → Promise of pictures of the project now (data: URLs), sections([{axis, at}]) → Promise of a picture,
//        ready() → Promise: the project is opened and made (its pictures can be taken),
//        working({text, time} | null): what's going on for the open project, to show outside the tab too,
//        toast(text, kind)}
export function assistantPanel(root, host) {
  let status = { state: 'off', label: 'AI: checking…', vision: false };
  let messages = [];
  let pictures = []; // data: URLs waiting to be sent
  let busy = false;
  let task = null; // what's going on: {id: its project, name, text, since, mine: the message sent, until it's saved}
  let ticking = 0;
  let projectId = null;
  let looks = 0;
  const undo = new Map(); // message id → the design before it was applied
  const undone = new Set();
  const unsent = new Map(); // project id → {text, pictures}: a message that couldn't go because the project was closed

  // ---- The parts of the tab ----
  const dot = el('span', { class: 'dot', 'aria-hidden': 'true' });
  const label = el('span', { class: 'agent-label' });
  const connect = el('button', { type: 'button', class: 'button small', onclick: () => refresh(true) }, 'Connect');
  const clear = el('button', { type: 'button', class: 'button small', title: 'Forget this conversation (the design stays)', onclick: clearChat }, 'Clear');
  const head = el('div', { class: 'agent-status row' }, dot, label, el('span', { class: 'spacer' }), connect, clear);
  const list = el('div', { class: 'chat', 'aria-live': 'polite' });
  // What's going on, under the conversation: always in sight, however far the list is scrolled.
  const nowText = el('span', { role: 'status' }), nowTime = el('span', { class: 'now-time', 'aria-hidden': 'true' }), nowHint = el('span', { class: 'now-hint' });
  const now = el('div', { class: 'now', hidden: true }, el('span', { class: 'spinner', 'aria-hidden': 'true' }), nowText, nowTime, nowHint);
  const tray = el('div', { class: 'chat-pictures' });
  const input = el('textarea', { class: 'input chat-input', rows: '3', placeholder: 'Describe what you are building, or what to change. Add pictures of the device, a sketch or a case you like.', 'aria-label': 'Message to the assistant' });
  const file = el('input', { type: 'file', accept: 'image/jpeg,image/png,image/gif,image/webp', multiple: true, hidden: true });
  const addPicture = el('button', { type: 'button', class: 'button small', title: 'Add pictures: the device, a sketch, a case you like (or paste or drop them here)', onclick: pickPictures }, 'Add picture');
  const ideas = el('button', { type: 'button', class: 'button small', title: 'A few different directions for this case', onclick: () => send('ideas') }, 'Ideas');
  const checkBox = el('input', { type: 'checkbox', checked: localStorage.getItem('xefab.check') !== 'no' });
  const check = el('label', { class: 'check small', title: 'After each design, the assistant looks at renders of it and fixes what doesn\'t match (needs an agent that sees pictures)' }, checkBox, ' Check its work');
  const sendButton = el('button', { type: 'button', class: 'button primary small', onclick: () => send('chat') }, 'Send');
  const composer = el('div', { class: 'composer' }, tray, input, el('div', { class: 'row' }, addPicture, ideas, check, el('span', { class: 'spacer' }), sendButton), file);
  root.append(head, list, now, composer);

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
    check.hidden = !status.vision;
    const kind = host.project()?.kind;
    ideas.hidden = kind !== 'case' && kind !== 'build';
    ideas.title = kind === 'build' ? 'A few different directions for it' : 'A few different directions for this case';
    input.placeholder = kind === 'case'
      ? 'Describe what you are building, or what to change. Add pictures of the device, a sketch or a case you like.'
      : kind === 'build'
        ? 'Describe what to make or what to change: the character, the pose, the style, the size, how it prints. Sketches help.'
        : 'Say what to change (move a mount, fill a hole, add a boss, engrave a name) or ask about printing it. Pictures help.';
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
    // Back to the project the assistant is still working on: its message isn't saved yet.
    messages = task && task.id === projectId && task.mine ? [task.mine] : [];
    undo.clear();
    undone.clear();
    const kept = unsent.get(projectId);
    unsent.delete(projectId);
    if (kept) input.value = kept.text;
    pictures = kept ? kept.pictures : [];
    drawTray();
    drawStatus();
    draw();
    drawNow();
    if (!projectId) return;
    try {
      const got = await get(`/projects/${projectId}/chat`);
      if (projectId === project.id) { messages = joined(got, messages); draw(); }
    } catch (err) {
      host.toast(err.message, 'error');
    }
  }

  function draw() {
    const items = messages.map(message);
    if (!messages.length) items.push(intro());
    list.replaceChildren(...items);
    list.scrollTop = list.scrollHeight;
  }

  // The line under the conversation, and what the rest of the window shows (host.working).
  function drawNow() {
    const here = task && task.id === projectId, time = task ? Date.now() - task.since : 0;
    now.hidden = !task || !projectId;
    if (task) {
      const text = here ? task.text : `Still working on “${task.name}”. It can be asked about this one after that.`;
      if (nowText.textContent !== text) nowText.textContent = text; // only when it changes: it's read out
      nowTime.textContent = elapsed(time);
      nowHint.textContent = here && time > 15000 ? 'A detailed figure can take several minutes. You can look around meanwhile.' : '';
    }
    host.working(here ? { text: task.text, time: elapsed(time) } : null);
  }

  function intro() {
    const kind = host.project()?.kind;
    const chips = (list) => el('div', { class: 'row wrap' }, ...list.map((t) => el('button', { type: 'button', class: 'button small suggestion', onclick: () => { input.value = t; input.focus(); } }, t)));
    if (kind === 'build') return el('div', { class: 'msg hint muted small' },
      el('p', {}, 'The assistant makes this from shapes: figures and miniatures, game pieces, dolls, kit parts with pegs and ball joints, holders, ornaments. Describe the character or the thing, its size and style, and how it will be printed; sketches help.'),
      el('p', {}, 'It writes the recipe, the app makes a smooth mesh at once, and it can look at the result and fix it. Each separate piece is its own part. Or press Ideas for a few directions.'),
      chips(['A 32 mm fantasy ranger miniature on a 25 mm base, cloak and bow on the back', 'A set of six chunky game tokens with numbers 1-6, 25 mm', 'An original little robot kit: body, head and arms on ball joints, for FDM']));
    if (kind === 'model') return el('div', { class: 'msg hint muted small' },
      el('p', {}, 'The assistant can change this model: fill a hole or a pocket, move a mount, add a boss, a foot or a rib, cut a slot, engrave a name. It sees the model from every side and in sections with rulers, and measures before it cuts. It can also answer questions about printing and ordering it.'),
      el('p', {}, 'Changes show in the Parts tab, where each one can be switched off or removed; the file itself stays as it came.'),
      chips(['Move the tripod mount to the bottom so the camera stands upright', 'Engrave my name on the back, 5 mm letters', 'Which material and orientation should I order this in?']));
    return el('div', { class: 'msg hint muted small' },
      el('p', {}, 'Tell the assistant about the project: what the board is for, what else goes in the case (a display, buttons, a sensor, a battery), where it will live and the look you want. Pictures of the device, a sketch or a case you like help a lot.'),
      el('p', {}, 'It writes the design, the app builds it, and it can look at the result and fix it. Or press Ideas for a few directions.'),
      chips([
        'A weatherproof-looking case for an outdoor weather station, with vents and a mounting tab',
        'Make it look retro, like an old radio, with a speaker grille',
        'Add a 0.96" OLED window and two buttons on the lid, labelled',
      ]));
  }

  // What a message changes, if anything: {design}, {build, parts?} or {edits?, parts?}.
  const changeOf = (m) => (m.design ? { design: m.design }
    : m.build ? { build: m.build, ...(m.parts ? { parts: m.parts } : {}) }
      : m.edits || m.parts ? { ...(m.edits ? { edits: m.edits } : {}), ...(m.parts ? { parts: m.parts } : {}) } : null);
  const badge = (m) => {
    if (m.review) return 'Corrected';
    if (m.design) return 'Design';
    if (m.build) return `${m.build.parts?.length || 0} ${m.build.parts?.length === 1 ? 'part' : 'parts'} made`;
    const bits = [];
    if (m.edits) bits.push(`${m.edits.length} ${m.edits.length === 1 ? 'edit' : 'edits'}`);
    const hid = (m.parts || []).filter((p) => p.hidden === true).length, shown = (m.parts || []).filter((p) => p.hidden === false).length;
    if (hid) bits.push(`${hid} ${hid === 1 ? 'part' : 'parts'} hidden`);
    if (shown) bits.push(`${shown} shown`);
    if (m.parts && !hid && !shown) bits.push('parts renamed');
    return bits.join(', ');
  };

  function message(m) {
    const box = el('div', { class: `msg ${m.role}${m.error ? ' error' : ''}${m.review ? ' review' : ''}${m.auto ? ' auto' : ''}` });
    if (m.pending?.length) box.append(el('div', { class: 'msg-pictures' }, ...m.pending.map((u) => el('img', { src: u, alt: 'Picture sent' }))));
    if (m.images?.length) box.append(el('div', { class: 'msg-pictures' }, ...m.images.map((n) => el('a', { href: `/projects/${projectId}/chat/${n}`, target: '_blank', rel: 'noopener' }, el('img', { src: `/projects/${projectId}/chat/${n}`, alt: m.auto ? 'Sections xe-fab drew' : 'Picture sent', loading: 'lazy' })))));
    box.append(...prose(m.text));
    if (m.note) box.append(el('p', { class: 'note small' }, m.note));
    if (m.retry && m === messages[messages.length - 1])
      box.append(el('div', { class: 'row msg-actions' }, el('button', { type: 'button', class: 'button small primary', disabled: busy, onclick: () => send('again') }, 'Ask again')));
    const change = changeOf(m);
    if (change) {
      const applied = undo.has(m.id) && !undone.has(m.id);
      const row = el('div', { class: 'row msg-actions' }, el('span', { class: 'badge ready' }, badge(m)));
      if (undo.has(m.id)) {
        row.append(applied
          ? el('button', { type: 'button', class: 'button small', disabled: busy, onclick: async () => { await host.apply(undo.get(m.id)); undone.add(m.id); draw(); } }, 'Undo')
          : el('button', { type: 'button', class: 'button small', disabled: busy, onclick: async () => { await host.apply(change); undone.delete(m.id); draw(); } }, 'Apply again'));
      } else {
        row.append(el('button', { type: 'button', class: 'button small', disabled: busy, title: m.design ? 'Use this design again' : m.build ? 'Make this again' : 'Make these changes again', onclick: async () => { undo.set(m.id, host.state()); await host.apply(change); draw(); } }, m.design ? 'Use this design' : m.build ? 'Use this' : 'Use these changes'));
      }
      if (m.problems?.length) row.append(el('span', { class: 'muted small', title: m.problems.join('\n') }, `${m.problems.length} adjusted`));
      box.append(row);
    }
    if (m.sections?.length) box.append(el('p', { class: 'muted small' }, 'Asked to see sections at ' + m.sections.map((x) => `${x.axis} = ${x.at}`).join(', ') + '.'));
    if (m.ideas?.length) {
      box.append(el('div', { class: 'ideas' }, ...m.ideas.map((x) => el('div', { class: 'idea' },
        el('strong', {}, x.title), el('p', { class: 'small' }, x.pitch),
        el('button', { type: 'button', class: 'button small primary', disabled: busy, onclick: () => { input.value = x.prompt; send('chat'); } }, 'Make this')))));
    }
    if (m.cost) box.title = `Cost about $${Number(m.cost).toFixed(3)}`;
    return box;
  }

  // The project as the assistant gets it: the facts, and pictures of it as it is now when the agent can see them.
  async function context(mode) {
    const facts = host.facts();
    const body = { mode, design: facts.design, library: facts.library, problems: facts.problems, parts: facts.parts, edits: facts.edits, boards: host.boards() };
    if (status.vision && mode !== 'ideas') {
      try { body.views = (await host.views()).filter(Boolean); } catch { /* sent without them */ }
    }
    return body;
  }

  // mode: chat (the person's message), ideas, look (sections the assistant asked for, sent for it), again (the last
  // message asked again after an answer that failed or came back empty).
  async function send(mode, extra = {}) {
    if ((busy && mode !== 'look') || !projectId) return;
    if (status.state !== 'on') {
      await refresh(true);
      if (status.state !== 'on') { host.toast(status.label.replace(/^AI: /, '') + '.', 'error'); return; }
    }
    const text = mode === 'look' || mode === 'again' ? '' : input.value.trim();
    if (mode === 'chat' && !text && !pictures.length) { input.focus(); return; }
    if (mode !== 'look') looks = 0;
    const id = projectId;
    const own = mode === 'chat' || mode === 'ideas';
    const sent = mode === 'look' ? extra.images : own ? pictures : [];
    // The failed answer goes; the person's message stays and is asked again.
    if (mode === 'again') messages = messages.filter((m, i) => !(m.error && i === messages.length - 1));
    // Shown at once; replaced by the saved message when the answer comes.
    const mine = mode === 'again' ? null : { id: 'pending', role: 'user', auto: mode === 'look', text: text || (mode === 'ideas' ? (host.project()?.kind === 'case' ? 'Give me some ideas for this case.' : 'Give me some ideas for this.') : mode === 'look' ? 'Here are the sections you asked for.' : ''), pending: sent.slice() };
    if (mine) messages.push(mine);
    if (own) { input.value = ''; pictures = []; drawTray(); }
    const what = mode === 'ideas' ? 'Thinking of ideas…' : mode === 'look' ? 'Looking at the sections…' : 'Working on your request… (xe-agent may ask you to approve it first)';
    busy = true;
    let opened = false;
    const ready = host.ready().then(() => { opened = true; });
    await Promise.race([ready, new Promise((ok) => setTimeout(ok, 30))]);
    setBusy(true, opened ? what : 'Got your request. Making the starting point first…', mine);
    try {
      if (!opened) {
        await ready;
        if (id !== projectId) {
          if (own) unsent.set(id, { text, pictures: sent });
          throw new Error('That project was closed before the assistant was asked. Your message is kept in its Assistant tab.');
        }
        setBusy(true, what, mine);
      }
      const body = { ...(await context(mode)), text, images: sent };
      const r = await api(`/projects/${id}/chat`, { method: 'POST', body, failure: 'The assistant could not be asked.' });
      if (id !== projectId) return;
      messages = messages.filter((m) => m.id !== 'pending');
      messages = joined(messages, [...(r.mine ? [r.mine] : []), r.reply]);
      await handle(r.reply, id);
    } catch (err) {
      messages = messages.filter((m) => m.id !== 'pending');
      if (id === projectId && own) { input.value = text; pictures = sent; drawTray(); }
      host.toast(err.message, 'error');
      refresh();
    } finally {
      if (mode !== 'look') setBusy(false);
    }
  }

  // A reply that changes something or asks to see more: made, looked at, checked.
  async function handle(reply, id, round = 0) {
    const change = changeOf(reply);
    if (change) {
      undo.set(reply.id, host.state());
      setBusy(true, reply.edits ? 'Making the changes…' : reply.build ? 'Making it…' : 'Building it…');
      reply.problems = await host.apply(change);
      if (id !== projectId) return;
      draw();
    }
    if (reply.sections?.length && looks < LOOKS) {
      looks++;
      const picture = await host.sections(reply.sections);
      if (picture && id === projectId) await send('look', { images: [picture] });
      return;
    }
    if (change) await review(reply, id, round);
  }

  // The assistant looks at what it made and corrects it, up to REVIEWS times.
  async function review(reply, id, round) {
    if (!checkBox.checked || !status.vision || round >= REVIEWS) return;
    setBusy(true, 'Looking at what it made…');
    await new Promise((r) => setTimeout(r, 60)); // let the view draw the change first
    const renders = (await host.views()).filter(Boolean);
    if (!renders.length || id !== projectId) return;
    try {
      const body = { ...(await context('chat')), renders };
      delete body.views;
      const r = await api(`/projects/${id}/chat/review`, { method: 'POST', body, failure: 'It could not be checked.' });
      if (id !== projectId) return;
      messages.push(r);
      if (changeOf(r)) await handle(r, id, round + 1);
      else draw();
    } catch (err) {
      host.toast(err.message, 'error');
    }
  }

  function setBusy(on, text = '', mine = null) {
    busy = on;
    task = on ? { id: projectId, name: host.project()?.name || '', since: Date.now(), ...task, text, mine } : null;
    clearInterval(ticking);
    if (on) ticking = setInterval(drawNow, 1000);
    drawStatus();
    draw();
    drawNow();
  }

  async function clearChat() {
    if (!projectId || !messages.length || busy) return;
    if (!await confirmed('Forget this conversation and its pictures? The design stays as it is.', 'Forget', { danger: true })) return;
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
