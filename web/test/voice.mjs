// One short session against the running app. Close immediately after the reply.
import WebSocket from 'ws';
import { setDefaultResultOrder } from 'node:dns';
import { setTimeout as delay } from 'node:timers/promises';

setDefaultResultOrder('ipv4first');
const ws = new WebSocket('ws://localhost:8088/v1/realtime', { family: 4 });
const send = (type, fields = {}) => ws.send(JSON.stringify({ type, ...fields }));
let bytes = 0,
  transcript = '',
  finished = false;
const deadline = setTimeout(() => fail('Timed out waiting for Nora.'), 45000);
function fail(message) {
  if (!process.exitCode) console.error(message);
  process.exitCode = 1;
  if (ws.readyState === WebSocket.OPEN) ws.close();
  else if (ws.readyState === WebSocket.CONNECTING) ws.terminate();
}
ws.on('unexpected-response', (request, response) => {
  console.error(
    response.statusCode === 409
      ? 'Nora is already talking in another tab'
      : 'Voice service unavailable.',
  );
  process.exitCode = 1;
  response.resume();
  request.destroy();
  ws.terminate();
});
ws.on('error', () => fail('Could not connect to the voice service.'));
ws.on('message', async (raw) => {
  try {
    const event = JSON.parse(raw);
    switch (event.type) {
      case 'session.created': {
        const available = event.session.voices_available || [];
        let voice;
        if (available.includes('maeve')) voice = 'maeve';
        else if (!(await (await fetch('http://localhost:8088/voice')).json()).loaded)
          throw Error('Maeve is unavailable.');
        send('session.update', {
          session: {
            voice,
            instructions:
              'You are Nora, a friendly Irish companion for children. Introduce yourself as Nora in one short spoken sentence. No markdown or emojis.',
            turn_detection: { type: 'server_vad' },
          },
        });
        break;
      }
      case 'session.updated': {
        const silence = Buffer.alloc(4800).toString('base64');
        for (let i = 0; i < 3; i++) {
          send('input_audio_buffer.append', { audio: silence });
          await delay(100);
        }
        send('conversation.item.create', {
          item: {
            type: 'message',
            role: 'user',
            content: [{ type: 'input_text', text: 'Hello, what is your name?' }],
          },
        });
        send('response.create');
        break;
      }
      case 'response.audio.delta':
        bytes += Buffer.from(event.delta, 'base64').length;
        break;
      case 'response.audio_transcript.done':
        transcript = event.transcript;
        break;
      case 'response.done':
        if (event.response.status !== 'completed' || !bytes || !transcript)
          throw Error('The reply had no complete audio and transcript.');
        finished = true;
        console.log(`Received ${bytes} PCM bytes. Nora said: ${transcript}`);
        ws.close();
        break;
      case 'error':
        throw Error(event.error.code);
    }
  } catch (e) {
    fail(e.message);
  }
});
ws.on('close', () => {
  clearTimeout(deadline);
  if (!finished && !process.exitCode) {
    console.error('The voice session closed early.');
    process.exitCode = 1;
  }
});
