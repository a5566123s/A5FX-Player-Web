import assert from 'node:assert/strict';
import test from 'node:test';
import { compositor } from '../src/subtitle/compositor.mjs';

function setup() {
  const layers = new Map();
  const requests = [];
  const rect = () => ({ left: 0, top: 0, width: 8, height: 4 });
  const viewport = {
    getBoundingClientRect: rect,
    insertBefore: layer => layers.set(layer.dataset.overlay, layer),
  };
  const elements = {
    '[data-viewport]': viewport,
    '[data-dual]': { getBoundingClientRect: rect },
    '[data-zoom]': { addEventListener() {} },
  };
  class Observer { observe() {} }
  Object.assign(globalThis, {
    MutationObserver: Observer,
    ResizeObserver: Observer,
    getComputedStyle: () => ({ borderRadius: '0' }),
    document: {
      createElement() {
        const canvas = { dataset: {}, style: {} };
        canvas.getContext = () => ({ drawImage: image => { canvas.content = image.content; } });
        return canvas;
      },
    },
  });
  const root = { querySelector: selector => elements[selector] };
  const video = { videoWidth: 8, videoHeight: 4, readyState: 2, dataset: {}, getBoundingClientRect: rect };
  const view = compositor(root, video, new AbortController().signal, assert.fail);
  view.bind({ postMessage: request => requests.push(request) }, 8, 4);
  function reply(content) {
    assert.ok(requests.length, 'worker received a draw request');
    let closed = false;
    const image = { content, width: 8, height: 4, close() { closed = true; } };
    view.commit({ serial: requests.shift().serial, image });
    assert.ok(closed, 'worker bitmap was closed');
  }
  view.enqueue(1, 'video', { content: 'video 1' });
  reply('subtitles 1');
  return { view, reply, held: layers.get('paired-video'), source: layers.get('original') };
}

test('holds the displayed pair through invalidation and discards the stale reply', () => {
  const { view, reply, held, source } = setup();
  const displayed = () => [held.style.display, held.content, source.style.display, source.content];
  const oldPair = ['block', 'video 1', 'block', 'subtitles 1'];
  assert.deepEqual(displayed(), oldPair);
  assert.equal(view.waiting, false);

  view.enqueue(2, 'video', { content: 'video 2' });
  view.invalidate(true);
  assert.deepEqual(displayed(), oldPair);
  assert.ok(view.waiting && view.holding);

  view.enqueue(3, 'video', { content: 'video 3' });
  reply('subtitles 2');
  assert.deepEqual(displayed(), oldPair);
  // The replacement is now in flight. No additional seek fallback is
  // needed, but automatic stepping must still wait for the paired bitmap.
  assert.equal(view.waiting, false);
  assert.equal(view.holding, true);

  reply('subtitles 3');
  assert.deepEqual(displayed(), ['block', 'video 3', 'block', 'subtitles 3']);
  assert.equal(view.waiting, false);
  assert.equal(view.holding, false);
});

test('invalidate(false) hides the displayed pair', () => {
  const { view, held, source } = setup();
  const visibility = () => [held.style.display, source.style.display];
  assert.deepEqual(visibility(), ['block', 'block']);
  view.invalidate(false);
  assert.deepEqual(visibility(), ['none', 'none']);
});
