// Synthetic React hook/component checks; no native runtime, server or member data.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');
const ts = require('typescript');

function harness(file, mocks) {
  const slots = [], effects = [];
  let cursor = 0, queued = [], component, args;
  const react = {
    useState(initial) {
      const index = cursor++;
      if (!(index in slots)) slots[index] = typeof initial === 'function' ? initial() : initial;
      return [slots[index], (value) => { slots[index] = typeof value === 'function' ? value(slots[index]) : value; }];
    },
    useRef(initial) {
      const index = cursor++;
      return slots[index] ??= { current: initial };
    },
    useCallback(fn) { cursor++; return fn; },
    useEffect(fn, deps) {
      const index = cursor++;
      if (!effects[index] || deps.some((value, i) => value !== effects[index].deps[i])) {
        queued.push(() => {
          effects[index]?.cleanup?.();
          effects[index] = { deps, cleanup: fn() };
        });
      }
    },
    createElement(type, props, ...children) { return { type, props: { ...props, children } }; },
  };
  const exports = {};
  const compiled = ts.transpileModule(fs.readFileSync(path.join(__dirname, '..', file), 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.React, esModuleInterop: true },
  }).outputText;
  vm.runInNewContext(compiled, { exports, console, Error, setTimeout, clearTimeout,
    require(name) {
      if (name === 'react') return react;
      if (name in mocks) return mocks[name];
      throw new Error(`Unexpected dependency: ${name}`);
    },
  });
  return {
    exports,
    render(name, ...props) {
      component = name; args = props; cursor = 0; queued = [];
      const value = exports[name](...props);
      queued.forEach((effect) => effect());
      return value;
    },
    rerender() { return this.render(component, ...args); },
    unmount() { effects.forEach((effect) => effect?.cleanup?.()); },
  };
}
const flush = () => new Promise((resolve) => setImmediate(resolve));
function flatten(node) {
  if (!node || typeof node !== 'object') return [node];
  return [node, ...(node.props?.children ?? []).flat(Infinity).flatMap(flatten)];
}
function button(tree, label) {
  return flatten(tree).find((node) => node?.type === 'TouchableOpacity' && flatten(node).filter((item) => typeof item === 'string').join('').includes(label));
}
const native = Object.fromEntries(['ActivityIndicator', 'Text', 'TouchableOpacity', 'View'].map((name) => [name, name]));
native.StyleSheet = { create: (styles) => styles };
native.Linking = {};

test('failed upload keeps the same finalized clip for retry and blocks duplicate sends', async () => {
  let finalizeCount = 0, attempts = 0, release;
  const clip = { uri: 'synthetic.m4a', durationSeconds: 3 };
  const recorder = { isRecording: true, finalizeRecording: async () => { finalizeCount++; return clip; }, clearRecording: async () => {} };
  const h = harness('src/components/shared/VoiceCaptureBar.tsx', {
    'react-native': native,
    '../../hooks/useNativeVoiceRecorder': { useNativeVoiceRecorder: () => recorder },
  });
  const received = [];
  const props = { onComplete: async (recording) => {
    received.push(recording); attempts++;
    if (attempts === 1) throw new Error('Synthetic upload failure');
    await new Promise((resolve) => { release = resolve; });
  } };
  let tree = h.render('VoiceCaptureBar', props);
  button(tree, '➤ Voice').props.onPress(); await flush();
  recorder.isRecording = false;
  tree = h.rerender();
  assert(flatten(tree).includes('Synthetic upload failure'));
  const retry = button(tree, 'Retry').props.onPress;
  retry(); retry(); await flush();
  assert.equal(attempts, 2);
  assert.equal(finalizeCount, 1);
  assert.strictEqual(received[0], received[1]);
  release(); await flush();
  tree = h.rerender();
  assert(button(tree, 'Record'));
  h.unmount();
});

test('discard removes a failed recording without resending it', async () => {
  let cleared = 0;
  const recorder = { isRecording: true, finalizeRecording: async () => ({ uri: 'synthetic.m4a' }), clearRecording: async () => { cleared++; } };
  const h = harness('src/components/shared/VoiceCaptureBar.tsx', {
    'react-native': native, '../../hooks/useNativeVoiceRecorder': { useNativeVoiceRecorder: () => recorder },
  });
  let tree = h.render('VoiceCaptureBar', { onComplete: async () => { throw new Error('offline'); } });
  button(tree, '➤ Voice').props.onPress(); await flush();
  recorder.isRecording = false; tree = h.rerender();
  await button(tree, 'Discard').props.onPress(); await flush();
  assert.equal(cleared, 1);
  assert(button(h.rerender(), 'Record'));
  h.unmount();
});

test('transcripts recover across pages without an event, including failures', async () => {
  const requested = [];
  const h = harness('src/hooks/useChatTranscription.ts', {
    'react-native': { AppState: { currentState: 'active', addEventListener: () => ({ remove() {} }) } },
    '@mixtape/api/clients/chat/chatApi': { fetchMessages: async (slug, limit, offset) => {
      requested.push([slug, limit, offset]);
      if (offset === 0) return Array.from({ length: 100 }, (_, i) => ({ id: `new-${i}` }));
      return [{ id: 'voice-1', transcript_status: 'done', transcript_text: 'Synthetic words' },
        { id: 'voice-2', transcript_status: 'failed' }];
    } },
    '../services/messaging/messagingService': { messagingService: { onTranscript: () => () => {} } },
    '../services/polling/pollWithBackoff': { pollWithBackoff: async (check) => check() },
  });
  h.render('useChatTranscription', 'synthetic', ['voice-1', 'voice-2'].map((id) => ({ id, message_type: 'voice', transcript_status: 'pending' })), false, true);
  await flush();
  const patches = h.rerender();
  assert.equal(patches['voice-1'].transcript_text, 'Synthetic words');
  assert.equal(patches['voice-2'].transcript_status, 'failed');
  assert.deepEqual(requested, [['synthetic', 100, 0], ['synthetic', 100, 100]]);
  h.unmount();
});

test('transcript socket events are scoped and unsubscribe on unmount', () => {
  let handler, removed = false;
  const h = harness('src/hooks/useChatTranscription.ts', {
    'react-native': { AppState: { currentState: 'active', addEventListener: () => ({ remove() {} }) } },
    '@mixtape/api/clients/chat/chatApi': {},
    '../services/messaging/messagingService': { messagingService: { onTranscript: (fn) => { handler = fn; return () => { removed = true; }; } } },
    '../services/polling/pollWithBackoff': {},
  });
  h.render('useChatTranscription', 'synthetic', [], true, true);
  handler({ conversation_slug: 'other', message_id: 'wrong', transcript: 'Wrong' });
  handler({ conversation_slug: 'synthetic', message_id: 'right', transcript: 'Synthetic words', transcript_status: 'done' });
  const patches = h.rerender();
  assert.equal(patches.wrong, undefined);
  assert.equal(patches.right.transcript_status, 'done');
  h.unmount(); assert(removed);
});

test('offscreen and background conversations do not poll', () => {
  for (const [state, focused] of [['background', true], ['active', false]]) {
    let polls = 0;
    const h = harness('src/hooks/useChatTranscription.ts', {
      'react-native': { AppState: { currentState: state, addEventListener: () => ({ remove() {} }) } },
      '@mixtape/api/clients/chat/chatApi': {},
      '../services/messaging/messagingService': {},
      '../services/polling/pollWithBackoff': { pollWithBackoff: () => { polls++; } },
    });
    h.render('useChatTranscription', 'synthetic', [{ id: 'voice', message_type: 'voice', transcript_status: 'pending' }], false, focused);
    assert.equal(polls, 0); h.unmount();
  }
});

test('socket initialization attaches listeners after asynchronous creation and cleans up', async () => {
  let socket = null;
  const listeners = {};
  const service = {
    getRawSocket: () => socket,
    connect: async () => { await Promise.resolve(); socket = {
      connected: true, on: (event, fn) => { listeners[event] = fn; },
      off: (event) => { delete listeners[event]; },
    }; },
  };
  const h = harness('src/hooks/useSocket.ts', { '../services/socket/socketService': { socketService: service } });
  h.render('useSocket'); await flush();
  assert.equal(h.rerender().isConnected, true);
  listeners.disconnect(); assert.equal(h.rerender().isConnected, false);
  listeners.connect(); assert.equal(h.rerender().isConnected, true);
  h.unmount(); assert.deepEqual(listeners, {});
});

test('chat history translates offsets into Core page-number pagination', async () => {
  const requests = [];
  const h = harness('../../packages/api/src/clients/chat/chatApi.ts', {
    '@mixtape/api/lib/axiosInstance': { axiosInstance: { get: async (url, options) => {
      requests.push({ url, params: options.params }); return { data: { results: [] } };
    } } },
    '../../lib/utils': { unwrapListResponse: (data) => data.results },
  });
  await h.exports.fetchMessages('synthetic', 100, 200);
  assert.equal(requests[0].url, '/api/chat/conversations/synthetic/messages');
  assert.equal(requests[0].params.page_size, 100);
  assert.equal(requests[0].params.page, 3);
});
