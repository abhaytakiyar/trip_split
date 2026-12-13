import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { suppressContextMenus } from './contextMenu.js';

test('suppresses context menus outside editable fields', (t) => {
  const previousDocument = globalThis.document;
  const previousElement = globalThis.Element;
  const listeners = new Map();
  class Element {
    constructor({ field = false, editable = false } = {}) {
      this.field = field;
      this.isContentEditable = editable;
    }
    closest() { return this.field ? this : null; }
  }
  globalThis.Element = Element;
  globalThis.document = { addEventListener: (type, handler) => listeners.set(type, handler) };
  t.after(() => {
    globalThis.document = previousDocument;
    globalThis.Element = previousElement;
  });
  suppressContextMenus();

  const fire = (type, target, extra = {}) => {
    const event = { target, ...extra, defaultPrevented: false, preventDefault() { this.defaultPrevented = true; } };
    listeners.get(type)(event);
    return event.defaultPrevented;
  };
  const item = new Element();
  const field = new Element({ field: true });
  const editable = new Element({ editable: true });
  assert.equal(fire('contextmenu', item, { pointerType: 'touch' }), true);
  assert.equal(fire('contextmenu', item, { pointerType: 'mouse' }), true);
  assert.equal(fire('contextmenu', item), true);
  assert.equal(fire('contextmenu', field, { pointerType: 'touch' }), false);
  assert.equal(fire('contextmenu', field, { pointerType: 'mouse' }), false);
  assert.equal(fire('contextmenu', editable, { pointerType: 'touch' }), false);
  assert.equal(fire('contextmenu', editable, { pointerType: 'mouse' }), false);
});
