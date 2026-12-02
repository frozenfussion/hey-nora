import './style.css';
import { Avatar } from './avatar';
import { VoiceAudio } from './audio';
import { Realtime } from './realtime';

const el = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const notes: Record<string, string> = {
  Friendly: 'Warm and chatty, like a good mate.',
  Funny: 'Cracks jokes and loves a bit of banter. Always kind, never rude.',
  Teacher: 'Explains things step by step, with simple examples.',
  Storyteller: 'Turns answers into short stories. Great for younger kids.',
};
let persona = localStorage.getItem('nora-personality') || 'Friendly';
if (!Object.hasOwn(notes, persona)) persona = 'Friendly';
const instructions = () =>
  `You are Nora, a friendly Irish companion. Always call yourself Nora. Children use this app. Keep every answer kind, age-appropriate and family-friendly. Reply in one or two short spoken sentences. Use plain speech without emojis, markdown or lists. Your personality is ${persona}. ${notes[persona]} Remember details when asked.`;

let avatar: Avatar | undefined;
let active = '',
  pendingReply = false,
  playing = false,
  busy = false;
let cancelledBeforeCreated = 0;
let responseHadOutput = false,
  retried = false,
  recovering = false,
  turnVersion = 0;
const restoredItems = new Set<string>();
const messages = new Map<string, HTMLElement>();
const settings = el<HTMLDialogElement>('settings');
const hint = el('hint');
const mic = el<HTMLButtonElement>('mic');
const typeBox = el<HTMLInputElement>('typeBox');
function caption(who: string, text: string) {
  el('speaker').textContent = who + ':';
  el('caption').textContent = text;
}
function bubble(id: string, role: string, text: string, append = false) {
  let node = messages.get(id);
  if (!node) {
    node = document.createElement('div');
    node.className = 'message ' + role;
    el('messages').append(node);
    messages.set(id, node);
  }
  const joined = (append ? node.textContent || '' : '') + text;
  node.textContent = role === 'assistant' ? joined.replace(/([.!?])(?=[A-Z])/g, '$1 ') : joined;
  el('messages').scrollTop = el('messages').scrollHeight;
  return node.textContent;
}
function state() {
  const mode = playing ? 'talking' : audio.listening ? 'listening' : 'ready';
  el('status').dataset.mode = mode;
  el('status').lastElementChild!.textContent = playing
    ? 'Nora is talking'
    : audio.listening
      ? 'Listening…'
      : 'Ready';
  mic.setAttribute('aria-pressed', String(audio.listening));
  mic.setAttribute(
    'aria-label',
    playing ? 'Interrupt and talk' : audio.listening ? 'Stop listening' : 'Start talking',
  );
  hint.textContent = playing
    ? 'Just start talking to cut in.'
    : pendingReply || active
      ? 'Nora is thinking…'
      : audio.listening
        ? 'Listening… speak now.'
        : 'Tap to talk. You can interrupt Nora any time.';
}
function cancel() {
  turnVersion++;
  recovering = false;
  if (pendingReply) cancelledBeforeCreated++;
  active = '';
  pendingReply = false;
  playing = false;
  audio.flush();
  realtime.send('response.cancel');
  state();
}
const audio = new VoiceAudio(
  (chunk) => realtime.send('input_audio_buffer.append', { audio: chunk }),
  () => {
    playing = false;
    state();
  },
);
async function retryEmptyTurn() {
  // Vui can close a new response on a late turn_done from the preceding turn.
  // Starting with a fresh adapter resets its counters. History items alone do
  // not generate speech. Only the final response.create starts a reply.
  const history = Array.from(messages).filter(([id, node]) => id !== 'welcome' && node.textContent);
  const last = history.at(-1);
  if (retried || !last || !last[1].classList.contains('user')) {
    hint.textContent = 'Nora returned an empty reply. Please try again.';
    return;
  }
  retried = true;
  recovering = true;
  const version = ++turnVersion;
  hint.textContent = 'Reconnecting to finish Nora’s reply…';
  try {
    await realtime.releaseForRetry();
    // Give the engine time to finish the turn whose output it lost.
    for (let i = 0; i < 12; i++) {
      await new Promise((resolve) => setTimeout(resolve, 250));
      if (version !== turnVersion) return;
      if ((await api('/voice')).ready) break;
    }
    await realtime.connect();
    if (version !== turnVersion) return;
    for (const [id, node] of history) {
      restoredItems.add(id);
      const role = node.classList.contains('user') ? 'user' : 'assistant';
      realtime.send('conversation.item.create', {
        item: { id, type: 'message', role, content: [{ type: 'input_text', text: node.textContent }] },
      });
    }
    pendingReply = true;
    realtime.send('response.create');
    state();
  } catch (e) {
    if (version === turnVersion) hint.textContent = (e as Error).message;
  } finally {
    if (version === turnVersion) recovering = false;
  }
}

const realtime = new Realtime(
  instructions,
  (e) => {
    if (e.type === 'response.done') {
      if (!active || e.response?.id !== active) return;
      const empty = !responseHadOutput && e.response.status === 'completed';
      active = '';
      pendingReply = false;
      state();
      if (empty) void retryEmptyTurn();
      if (e.response?.status === 'failed')
        hint.textContent = 'Nora could not finish that reply. Please try again.';
      return;
    }
    // Only the active turn owns the speaker and assistant caption. Late packets
    // can arrive even after a cancelled turn's final response.done.
    if (e.type.startsWith('response.audio') && (!active || e.response_id !== active)) return;
    switch (e.type) {
      case 'input_audio_buffer.speech_started':
        retried = false;
        if (active || playing || pendingReply) cancel();
        caption('You', '…');
        break;
      case 'conversation.item.created': {
        if (e.item && restoredItems.delete(e.item.id)) break;
        const text = e.item?.content?.find((c) => c.type === 'input_text')?.text;
        if (text && e.item?.role === 'user') bubble(e.item.id, 'user', text);
        break;
      }
      case 'conversation.item.input_audio_transcription.delta':
      case 'conversation.item.input_audio_transcription.completed': {
        const text = bubble(
          e.item_id!,
          'user',
          e.transcript ?? e.delta ?? '',
          e.type.endsWith('.delta'),
        );
        caption('You', text);
        break;
      }
      case 'conversation.item.deleted':
        messages.get(e.item_id!)?.remove();
        messages.delete(e.item_id!);
        break;
      case 'response.created':
        if (cancelledBeforeCreated > 0) {
          cancelledBeforeCreated--;
          return;
        }
        responseHadOutput = false;
        active = e.response!.id;
        pendingReply = false;
        state();
        break;
      case 'response.audio.delta':
        if (e.delta) {
          responseHadOutput = true;
          audio.play(e.delta);
          playing = true;
          state();
        }
        break;
      case 'response.audio_transcript.delta':
      case 'response.audio_transcript.done': {
        const chunk = e.transcript ?? e.delta;
        if (!chunk) break;
        responseHadOutput = true;
        const text = bubble(e.item_id!, 'assistant', chunk, e.type.endsWith('.delta'));
        if (text) {
          caption('Nora', text);
          avatar?.expression(text);
        }
        break;
      }
      case 'error':
        if (e.error?.code !== 'no_active_response') {
          pendingReply = false;
          state();
          hint.textContent = 'Nora could not complete that request. Please try again.';
        }
    }
  },
  (message) => {
    audio.mute();
    audio.flush();
    active = '';
    cancelledBeforeCreated = 0;
    pendingReply = false;
    playing = false;
    state();
    hint.textContent = message;
  },
);
bubble(
  'welcome',
  'assistant',
  "Hiya! I'm Nora. I live right here on your computer, so no internet needed. What shall we chat about?",
);
window.addEventListener('pagehide', () => {
  turnVersion++;
  audio.mute();
  audio.flush();
  realtime.close();
});

async function action(run: () => Promise<void>) {
  if (busy || recovering) return;
  busy = true;
  try {
    await run();
  } catch (err) {
    const e = err as Error;
    hint.textContent =
      e.name === 'NotAllowedError'
        ? 'Mic access was blocked. Allow the mic in your browser or type instead.'
        : e.name === 'NotFoundError'
          ? 'No microphone found. Plug one in or type instead.'
          : e.message;
  } finally {
    busy = false;
  }
}
mic.onclick = () =>
  void action(async () => {
    if (playing || active) {
      cancel();
      if (audio.listening) return;
    } else if (audio.listening) {
      audio.mute();
      realtime.send('input_audio_buffer.clear');
      state();
      return;
    }
    if (!window.isSecureContext) throw Error('Open Nora on localhost or trusted HTTPS to use the mic.');
    hint.textContent = 'Connecting to Nora…';
    await audio.init();
    await audio.listen();
    try {
      await realtime.connect();
    } catch (e) {
      audio.mute();
      throw e;
    }
    state();
  });
el('stop').onclick = cancel;
el('composer').onsubmit = (e) => {
  e.preventDefault();
  void action(async () => {
    const text = typeBox.value.trim();
    if (!text) return;
    retried = false;
    await audio.init();
    await realtime.connect();
    if (active || playing || pendingReply) cancel();
    realtime.send('conversation.item.create', {
      item: { type: 'message', role: 'user', content: [{ type: 'input_text', text }] },
    });
    realtime.send('response.create');
    pendingReply = true;
    typeBox.value = '';
    state();
  });
};
el('clear').onclick = () => {
  el('messages').replaceChildren();
  messages.clear();
};
el('chat-toggle').onclick = () => {
  const open = document.body.classList.toggle('chat-open');
  el('chat-toggle').setAttribute('aria-expanded', String(open));
  el('chat-toggle').textContent = open ? 'Close conversation' : 'Conversation · Or type instead…';
  if (open) typeBox.focus();
};
function settingMessage(text = '') {
  el('settings-error').textContent = text;
  el('settings-error').hidden = !text;
}
function drawPersonas() {
  el('personas').replaceChildren();
  for (const name of Object.keys(notes)) {
    const b = document.createElement('button');
    b.textContent = name;
    b.classList.toggle('selected-chip', name === persona);
    b.setAttribute('aria-pressed', String(name === persona));
    b.onclick = () => {
      persona = name;
      localStorage.setItem('nora-personality', name);
      drawPersonas();
      realtime.update();
      b.blur();
      el('personas').querySelector<HTMLButtonElement>('[aria-pressed=true]')?.focus();
    };
    el('personas').append(b);
  }
  el('persona-note').textContent = notes[persona];
}
drawPersonas();
el('forget').onclick = async () => {
  if (!confirm('Erase all saved memories from the voice server on this computer?')) return;
  try {
    await api('/memories/clear', {});
    settingMessage('Nora’s saved memories have been erased.');
  } catch {
    settingMessage('Could not erase memories. Check the voice server and try again.');
  }
};
const speed = el<HTMLInputElement>('speed');
const rates = [0.8, 0.9, 1, 1.1, 1.25],
  labels = ['Slowest', 'Slower', 'Normal', 'Faster', 'Fastest'];
speed.value = localStorage.getItem('nora-speed') || '3';
const sample = new Audio('/prompt-audio');
sample.preload = 'none';
speed.oninput = () => {
  const index = Number(speed.value) - 1;
  el('speed-label').textContent = labels[index];
  audio.setSpeed(rates[index]);
  sample.playbackRate = rates[index];
  localStorage.setItem('nora-speed', speed.value);
};
speed.dispatchEvent(new Event('input'));
el('sample').onclick = async () => {
  if (!sample.paused) {
    sample.pause();
    sample.currentTime = 0;
    return;
  }
  try {
    await sample.play();
    el('sample').textContent = 'Stop sample';
  } catch {
    settingMessage('The Maeve sample is unavailable. Check the voice server.');
  }
};
sample.onpause = () => {
  el('sample').textContent = 'Play sample';
};
el('done').onclick = () => settings.close();
settings.onclose = () => {
  sample.pause();
};
el('settings-open').onclick = () => {
  settingMessage();
  settings.showModal();
  void loadModels();
};

async function api(path: string, body?: object) {
  const r = await fetch(
    path,
    body
      ? { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }
      : { cache: 'no-store' },
  );
  if (!r.ok) throw Error('Voice server unavailable.');
  const data = await r.json();
  if (data.ok === false) throw Error('The voice server could not apply this change.');
  return data;
}
const displayModel = (name: string) => (name === 'qwen3.5:4b' ? 'Qwen 3.5 4B' : name);
async function loadSelect(id: 'brain' | 'ears', path: string) {
  const select = el<HTMLSelectElement>(id);
  const label = document.querySelector<HTMLLabelElement>('label[for=' + id + ']')!;
  try {
    const data = await api(path + '/models');
    let names: string[] = data.models;
    if (id === 'ears') {
      const gpu =
        names.find((v) => v === data.current && v.startsWith('fwhisper.')) ??
        names.find((v) => v.startsWith('fwhisper.'));
      const cpu =
        names.find((v) => v === data.current && v.startsWith('moonshine.')) ??
        names.find((v) => v === 'moonshine.small') ??
        names.find((v) => v.startsWith('moonshine.'));
      if (!gpu || !cpu) {
        select.hidden = label.hidden = true;
        return;
      }
      names = [gpu, cpu];
    }
    select.replaceChildren();
    for (const value of names) {
      const title =
        id === 'ears'
          ? value.startsWith('moonshine.')
            ? 'Processor (saves graphics memory)'
            : 'Graphics card (fastest)'
          : value === 'qwen3.5:4b'
            ? 'Qwen 3.5 4B (recommended, about 3 GB)'
            : value;
      select.add(new Option(title, value));
    }
    select.value = data.current;
    select.hidden = label.hidden = false;
    select.disabled = data.can_switch === false;
    if (id === 'brain') el('footer-model').textContent = displayModel(data.current);
    select.onchange = async () => {
      select.disabled = true;
      try {
        await api(path + '/model', { model: select.value });
        data.current = select.value;
        settingMessage();
        if (id === 'brain') el('footer-model').textContent = displayModel(select.value);
      } catch {
        select.value = data.current;
        settingMessage('Model change failed. The previous selection is shown.');
      } finally {
        select.disabled = false;
      }
    };
  } catch {
    if (id === 'ears') select.hidden = label.hidden = true;
    else {
      select.replaceChildren(new Option('Voice server unavailable'));
      select.disabled = true;
      settingMessage('Could not load AI models. Check the voice server.');
    }
  }
}
async function loadModels() {
  await Promise.all([loadSelect('brain', '/ollama'), loadSelect('ears', '/asr')]);
}
const file = el<HTMLInputElement>('vrm-file'),
  custom = el('custom-char'),
  standard = el('default-char');
async function character(chosen?: File) {
  const url = chosen ? URL.createObjectURL(chosen) : '/assets/nora.vrm';
  try {
    if (!avatar) throw Error('3D needs WebGL. Enable graphics acceleration and reload.');
    if (!(await avatar.load(url))) return;
    el('loading').hidden = true;
    standard.classList.toggle('selected', !chosen);
    custom.classList.toggle('selected', !!chosen);
    standard.querySelector('small')!.textContent = chosen ? 'Use Nora' : 'In use';
    custom.querySelector('b')!.textContent = chosen ? chosen.name : 'Add your own character';
    custom.querySelector('small')!.textContent = chosen
      ? 'In use · choose another'
      : 'Drop in a VRoid model (.vrm)';
    settingMessage();
  } catch {
    const msg = chosen
      ? 'Could not load that character. Choose a self-contained VRM 1.0 file.'
      : 'Could not load Nora in 3D. Check WebGL and assets/nora.vrm.';
    if (chosen) settingMessage(msg);
    else el('loading').textContent = msg;
  } finally {
    if (chosen) URL.revokeObjectURL(url);
  }
}
custom.onclick = () => file.click();
standard.onclick = () => void character();
custom.ondragover = (e) => e.preventDefault();
custom.ondrop = (e) => {
  e.preventDefault();
  if (e.dataTransfer?.files[0]) void character(e.dataTransfer.files[0]);
};
file.onchange = () => {
  if (file.files?.[0]) void character(file.files[0]);
  file.value = '';
};
try {
  avatar = new Avatar(el('view'), () => audio.mouth());
  void character();
} catch {
  el('loading').textContent = '3D needs WebGL. Enable graphics acceleration and reload.';
}
