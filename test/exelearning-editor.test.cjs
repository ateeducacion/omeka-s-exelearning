'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { createEnvironment, createWindowDouble } = require('./support/dom.cjs');

let instance = 0;
const flush = () => new Promise(resolve => setImmediate(resolve));
const OriginalEvent = globalThis.Event;
const originalFetch = globalThis.fetch;
test.afterEach(() => {
    globalThis.Event = OriginalEvent;
    globalThis.fetch = originalFetch;
    delete globalThis.window;
    delete globalThis.document;
});
const ORIGIN = 'https://omeka.test';
const EDITOR_URL = 'https://omeka.test/exelearning/editor/1';

async function setup(options = {}) {
    const env = createEnvironment({
        readyState: options.readyState || 'complete',
        location: { origin: ORIGIN, pathname: '/admin/media/1', href: ORIGIN + '/admin/media/1' },
    });
    if (options.html) env.document.body.innerHTML = options.html;
    Object.assign(env.window, { setTimeout: env.timers.setTimeout, clearTimeout: env.timers.clearTimeout });
    Object.assign(globalThis, { document: env.document, window: env.window });
    await import('../asset/js/exelearning-editor.js?test=' + ++instance);
    return { env, editor: env.window.ExeLearningEditor };
}

function open(env, editor, mediaId = 1, url = EDITOR_URL) {
    editor.open(mediaId, url);
    const source = editor.iframe.contentWindow;
    message(env, source, { type: 'omeka-save-config', mediaId, csrfToken: 'test-token',
        saveEndpoint: ORIGIN + '/scope/api/exelearning/save/' + mediaId });
    return source;
}

function message(env, source, data, origin = ORIGIN) {
    env.fire(env.window, 'message', { origin, source, data });
}

async function write(env, editor, source, result = {}) {
    message(env, source, { type: 'DOCUMENT_LOADED', projectImported: true, isDirty: true });
    await flush();
    globalThis.fetch = async () => Response.json({ success: true, ...result });
    const saving = editor.requestSave();
    const { requestId } = source.postedMessages.at(-1).message;
    message(env, source, { type: 'SAVE_FILE', requestId, bytes: new Uint8Array([3, 5]) });
    await saving;
}

test('handleMessage rejects messages from a foreign origin', async () => {
    const { env, editor } = await setup();
    const source = open(env, editor);

    message(env, source, { type: 'EXELEARNING_EVENT', event: 'PROJECT_DIRTY' }, 'https://evil.test');
    assert.equal(editor.hasUnsavedChanges, false);

    message(env, source, { type: 'EXELEARNING_EVENT', event: 'PROJECT_DIRTY' });
    assert.equal(editor.hasUnsavedChanges, true);
});

test('handleMessage rejects messages from a foreign iframe', async () => {
    const { env, editor } = await setup();
    open(env, editor);
    const foreign = createWindowDouble({ location: { origin: ORIGIN, pathname: '/' } });

    message(env, foreign, { type: 'EXELEARNING_EVENT', event: 'PROJECT_DIRTY' });

    assert.equal(editor.hasUnsavedChanges, false);
});

test('handleMessage ignores messages without a type and before the editor is open', async () => {
    const { env, editor } = await setup();

    // No iframe yet: even a well-formed message must be ignored.
    message(env, env.window, { type: 'EXELEARNING_EVENT', event: 'PROJECT_DIRTY' });
    assert.equal(editor.hasUnsavedChanges, false);

    const source = open(env, editor);
    message(env, source, { type: undefined });
    message(env, source, null);
    assert.equal(editor.hasUnsavedChanges, false);
});

test('editor startup configures the parent without enabling save', async () => {
    const { env, editor } = await setup();
    const source = open(env, editor);
    message(env, source, { type: 'EXELEARNING_READY' });
    editor.requestSave();
    assert.equal(source.postedMessages.length, 1);
    assert.equal(source.postedMessages[0].message.type, 'CONFIGURE');
    assert.equal(source.postedMessages[0].targetOrigin, ORIGIN);
    assert.equal(editor.saveBtn.disabled, true);
});

for (const data of [{ type: 'DOCUMENT_LOAD_ERROR' }, { type: 'DOCUMENT_LOADED' },
    { type: 'DOCUMENT_LOADED', projectImported: false }, { type: 'DOCUMENT_LOADED', projectImported: 'true' }]) {
    test('a failed import blocks save: ' + JSON.stringify(data), async () => {
        const { env, editor } = await setup();
        const source = open(env, editor);
        message(env, source, data);
        await flush();
        editor.requestSave();
        assert.equal(source.postedMessages.length, 0);
        assert.equal(editor.saveBtn.disabled, true);
        assert.equal(editor.loadingModal.classList.contains('is-visible'), true);
        assert.equal(editor.loadingModal.querySelector('.exelearning-loading-modal__error-text').textContent,
            'Error loading project');
    });
}

test('DOCUMENT_LOADED enables the save button and clears the unsaved flag', async () => {
    const { env, editor } = await setup();
    const source = open(env, editor);
    editor.saveBtn.disabled = true;
    editor.hasUnsavedChanges = true;

    message(env, source, { type: 'DOCUMENT_LOADED', projectImported: true });
    await flush();

    assert.equal(editor.saveBtn.disabled, false);
    assert.equal(editor.hasUnsavedChanges, false);
});

test('PROJECT_DIRTY marks the editor as having unsaved changes', async () => {
    const { env, editor } = await setup();
    const source = open(env, editor);
    assert.equal(editor.hasUnsavedChanges, false);

    message(env, source, { type: 'EXELEARNING_EVENT', event: 'PROJECT_DIRTY' });

    assert.equal(editor.hasUnsavedChanges, true);
});

test('an edit requires its own authorized save configuration', async () => {
    const { env, editor } = await setup();
    const opened = editor.open(2, EDITOR_URL);
    const source = editor.iframe.contentWindow;
    const valid = { type: 'omeka-save-config', mediaId: 2, csrfToken: 'test',
        saveEndpoint: ORIGIN + '/api/exelearning/save/2' };
    message(env, source, valid, 'null');
    message(env, source, { ...valid, csrfToken: '' });
    message(env, source, { ...valid, mediaId: 1 });
    message(env, source, { ...valid, saveEndpoint: 'https://other.test/api/exelearning/save/2' });
    message(env, source, { type: 'DOCUMENT_LOADED', projectImported: true });
    await opened;
    message(env, source, { type: 'REQUEST_SAVE' });
    assert.equal(source.postedMessages.length, 0);
    assert.equal(editor.saveBtn.disabled, true);
});

test('PHP and PHP-WASM receive one raw body before the matching save confirmation', async () => {
    const { env, editor } = await setup();
    const source = open(env, editor);
    message(env, source, { type: 'EXELEARNING_READY', capabilities: ['CONFIRM_SAVE'] });
    message(env, source, { type: 'DOCUMENT_LOADED', projectImported: true });
    await flush();
    const pending = Promise.withResolvers();
    const calls = [];
    globalThis.fetch = (url, options) => {
        calls.push({ url, options });
        return calls.length === 1 ? pending.promise : Promise.resolve(Response.json({ success: true }));
    };
    message(env, source, { type: 'REQUEST_SAVE' });
    editor.saveBtn.click();
    assert.equal(source.postedMessages.length, 2);
    const { type, requestId, data } = source.postedMessages.at(-1).message;
    assert.equal(type, 'REQUEST_SAVE');
    assert.equal(data.confirmSave, true);
    const file = { type: 'SAVE_FILE', requestId, bytes: new Uint8Array([8, 1, 2, 9]).subarray(1, 3) };
    message(env, source, { ...file, requestId: 'stale' });
    message(env, source, file, 'null');
    await flush();
    assert.equal(calls.length, 0);
    message(env, source, file);
    message(env, source, file);
    await flush();
    env.timers.tick(120000);
    assert.equal(editor.isSaving, true);
    assert.equal(calls.length, 1);
    const { url, options } = calls[0];
    assert.equal(url, ORIGIN + '/scope/api/exelearning/save/1');
    assert.equal(options.method, 'POST');
    assert.equal(options.mode, 'same-origin');
    assert.equal(options.credentials, 'same-origin');
    assert.equal(options.headers['X-CSRF-Token'], 'test-token');
    assert.equal(options.headers['Content-Type'], 'application/octet-stream');
    assert.deepEqual([...new Uint8Array(options.body)], [1, 2]);
    assert.equal(source.postedMessages.length, 2);
    pending.resolve(Response.json({ success: true }));
    await flush();
    assert.deepEqual(source.postedMessages.at(-1).message, { type: 'CONFIRM_SAVE', requestId });
    message(env, source, { type: 'STATE', requestId, isDirty: true });
    await flush();
    assert.equal(editor.isOpen, true);
    assert.equal(editor.isSaving, false);
    assert.equal(editor.hasUnsavedChanges, true);

    const retry = editor.requestSave();
    const id = source.postedMessages.at(-1).message.requestId;
    message(env, source, { ...file, requestId: id });
    await flush();
    message(env, source, { type: 'STATE', requestId: id, isDirty: false });
    await retry;
    assert.equal(editor.isOpen, false);
    assert.equal(calls.length, 2);
});

test('failed or late exports cannot overwrite a file and an unconfirmed write stays open', async () => {
    const { env, editor } = await setup();
    const source = open(env, editor);
    message(env, source, { type: 'EXELEARNING_READY', capabilities: ['CONFIRM_SAVE'] });
    message(env, source, { type: 'DOCUMENT_LOADED', projectImported: true });
    await flush();
    let writes = 0;
    globalThis.fetch = async () => {
        writes++;
        return Response.json({ success: true });
    };
    const exportOnly = editor.requestSave();
    const late = source.postedMessages.at(-1).message.requestId;
    env.timers.tick(60000);
    await exportOnly;
    assert.equal(editor.isSaving, false);
    assert.equal(editor.iframe.inert, false);
    message(env, source, { type: 'SAVE_FILE', requestId: late, bytes: new ArrayBuffer(8) });
    for (const data of [{ type: 'SAVE_FILE', bytes: new ArrayBuffer(0) }, { type: 'REQUEST_SAVE_ERROR' }]) {
        const failed = editor.requestSave();
        message(env, source, { ...data, requestId: source.postedMessages.at(-1).message.requestId });
        await failed;
        assert.equal(editor.saveBtn.disabled, false);
        assert.equal(editor.hasUnsavedChanges, true);
    }
    assert.equal(writes, 0);
    const retry = editor.requestSave();
    message(env, source, { type: 'SAVE_FILE', requestId: source.postedMessages.at(-1).message.requestId,
        bytes: new ArrayBuffer(8) });
    await flush();
    env.timers.tick(15000);
    await retry;
    assert.equal(writes, 1);
    assert.equal(editor.loadingModal.querySelector('.exelearning-loading-modal__error-text').textContent,
        'Saved successfully');
    assert.equal(editor.isOpen, true);
    assert.equal(editor.hasUnsavedChanges, true);
    assert.equal(editor.saveBtn.disabled, false);
});

test('a lost storage response never confirms or repeats the upload', async () => {
    const { env, editor } = await setup();
    const source = open(env, editor);
    message(env, source, { type: 'EXELEARNING_READY', capabilities: ['CONFIRM_SAVE'] });
    message(env, source, { type: 'DOCUMENT_LOADED', projectImported: true });
    await flush();
    let writes = 0;
    globalThis.fetch = async () => {
        writes++;
        throw new TypeError('Network unavailable');
    };
    const pending = editor.requestSave();
    const { requestId } = source.postedMessages.at(-1).message;
    message(env, source, { type: 'SAVE_FILE', requestId, bytes: new ArrayBuffer(8) });
    await pending;
    env.timers.tick(120000);
    assert.equal(writes, 1);
    assert.equal(source.postedMessages.at(-1).message.type, 'REQUEST_SAVE');
    assert.equal(editor.isOpen, true);
    assert.equal(editor.hasUnsavedChanges, true);
    assert.equal(editor.saveBtn.disabled, false);
    assert.equal(editor.loadingModal.querySelector('.exelearning-loading-modal__error-text').textContent, 'Error');
});

test('a late write cannot dismiss the next editor', async () => {
    const { env, editor } = await setup();
    const source = open(env, editor);
    message(env, source, { type: 'DOCUMENT_LOADED', projectImported: true });
    await flush();
    const pending = Promise.withResolvers();
    globalThis.fetch = () => pending.promise;
    const save = editor.requestSave();
    const { requestId } = source.postedMessages.at(-1).message;
    message(env, source, { type: 'SAVE_FILE', requestId, bytes: new ArrayBuffer(8) });
    await flush();
    editor.close();
    open(env, editor, 2);
    pending.resolve(Response.json({ success: true }));
    await save;
    assert.equal(editor.currentMediaId, 2);
    assert.equal(editor.isOpen, true);
});

test('save-start enters the saving state and shows the loading modal', async () => {
    const { env, editor } = await setup();
    const source = open(env, editor);

    editor.setSavingState(true);

    assert.equal(editor.isSaving, true);
    assert.equal(editor.iframe.inert, true);
    assert.equal(env.document.activeElement, editor.loadingModal);
    assert.equal(editor.saveBtn.disabled, true);
    assert.match(editor.saveBtn.innerHTML, /Saving\.\.\./);
    assert.equal(editor.loadingModal.classList.contains('is-visible'), true);
});

test('DOCUMENT_LOADED does not enable save while a save is in progress', async () => {
    const { env, editor } = await setup();
    const source = open(env, editor);

    message(env, source, { type: 'DOCUMENT_LOADED', projectImported: true });
    await flush();
    editor.requestSave();
    message(env, source, { type: 'DOCUMENT_LOADED', projectImported: true });

    assert.equal(editor.saveBtn.disabled, true);
});

test('save-complete clears state, repoints the edited viewer and closes', async () => {
    const { env, editor } = await setup({
        html: '<div class="exelearning-viewer" data-media-id="1">'
            + '<iframe data-exe-content-path="/old/index.html"></iframe>'
            + '<a data-exe-content-path="/old/index.html" href="/old/index.html">open</a>'
            + '</div>'
            + '<div class="exelearning-viewer" data-media-id="2">'
            + '<iframe data-exe-content-path="/other/index.html"></iframe>'
            + '</div>',
    });
    env.window.exelearningContentBase = 'https://cdn.test';
    const source = open(env, editor);
    await write(env, editor, source, { contentPath: '/files/ext/new/index.html' });

    assert.equal(editor.isSaving, false);
    assert.equal(editor.hasUnsavedChanges, false);
    assert.equal(editor.isOpen, false);
    assert.equal(editor.iframe, null);
    assert.equal(editor.modal.style.display, 'none');

    const first = env.document.querySelector('.exelearning-viewer[data-media-id="1"]');
    assert.equal(first.querySelector('iframe').src, 'https://cdn.test/files/ext/new/index.html');
    assert.equal(first.querySelector('a').href, 'https://cdn.test/files/ext/new/index.html');
    first.querySelectorAll('[data-exe-content-path]').forEach((element) => {
        assert.equal(element.getAttribute('data-exe-content-path'), '/files/ext/new/index.html');
    });

    const second = env.document.querySelector('.exelearning-viewer[data-media-id="2"]');
    assert.equal(second.querySelector('iframe').src, '');
    assert.equal(second.querySelector('iframe').getAttribute('data-exe-content-path'), '/other/index.html');
});

test('save-complete falls back to the page origin when no content base is set', async () => {
    const { env, editor } = await setup({
        html: '<div class="exelearning-viewer" data-media-id="3"><iframe data-exe-content-path="/old"></iframe></div>',
    });
    const source = open(env, editor, 3);

    await write(env, editor, source, { contentPath: '/files/ext/new/index.html' });

    assert.equal(
        env.document.querySelector('.exelearning-viewer[data-media-id="3"]').querySelector('iframe').src,
        ORIGIN + '/files/ext/new/index.html'
    );
});

test('save-complete without a content path still closes the editor', async () => {
    const { env, editor } = await setup();
    const source = open(env, editor);

    await write(env, editor, source);

    assert.equal(editor.isOpen, false);
});

test('save-error leaves saving state and shows the error in the loading modal', async () => {
    const { env, editor } = await setup();
    const source = open(env, editor);
    await write(env, editor, source, { success: false, message: 'disk full' });
    assert.equal(editor.iframe.inert, false);
    assert.equal(env.document.activeElement, editor.loadingModal.querySelector('button'));

    assert.equal(editor.isSaving, false);
    assert.equal(editor.saveBtn.disabled, false);
    assert.equal(editor.loadingModal.classList.contains('is-error'), true);
    assert.equal(editor.loadingModal.querySelector('.exelearning-loading-modal__error-text').textContent, 'disk full');
});

test('save-error uses a default message when none is provided', async () => {
    const { env, editor } = await setup();
    const source = open(env, editor);

    await write(env, editor, source, { success: false });

    assert.equal(
        editor.loadingModal.querySelector('.exelearning-loading-modal__error-text').textContent,
        'Save failed'
    );
});

test('close asks for confirmation only when there are unsaved changes', async () => {
    const { env, editor } = await setup();
    const asked = [];
    env.window.confirm = (text) => {
        asked.push(text);
        return true;
    };

    open(env, editor);
    editor.close();
    assert.deepEqual(asked, []);
    assert.equal(editor.isOpen, false);

    open(env, editor);
    editor.hasUnsavedChanges = true;
    editor.close();
    assert.deepEqual(asked, ['You have unsaved changes. Are you sure you want to close?']);
});

test('close keeps the editor open when the confirmation is declined', async () => {
    const { env, editor } = await setup();
    env.window.confirm = () => false;
    open(env, editor);
    editor.hasUnsavedChanges = true;

    editor.close();

    assert.equal(editor.isOpen, true);
    assert.notEqual(editor.iframe, null);
    assert.equal(editor.hasUnsavedChanges, true);
});

test('close uses the localised confirmation message', async () => {
    const { env, editor } = await setup();
    env.window.exelearningEditorI18n = { unsavedChanges: '¿Descartar los cambios?' };
    const asked = [];
    env.window.confirm = (text) => {
        asked.push(text);
        return true;
    };
    open(env, editor);
    editor.hasUnsavedChanges = true;

    editor.close();

    assert.deepEqual(asked, ['¿Descartar los cambios?']);
});

test('Escape closes an open editor', async () => {
    const { env, editor } = await setup();
    open(env, editor);

    env.fire(env.document, 'keydown', { key: 'Escape' });

    assert.equal(editor.isOpen, false);
});

test('requestSave posts to the iframe targeting the page origin, never *', async () => {
    const { env, editor } = await setup();
    const source = open(env, editor);

    message(env, source, { type: 'DOCUMENT_LOADED', projectImported: true });
    await flush();
    editor.requestSave();

    assert.equal(source.postedMessages.length, 1);
    assert.equal(source.postedMessages[0].message.type, 'REQUEST_SAVE');
    assert.equal(source.postedMessages[0].targetOrigin, ORIGIN);
});

test('requestSave does nothing while saving or without an iframe', async () => {
    const { env, editor } = await setup();
    const source = open(env, editor);
    editor.isSaving = true;
    editor.requestSave();
    assert.equal(source.postedMessages.length, 0);

    editor.isSaving = false;
    editor.iframe = null;
    editor.requestSave();
    assert.equal(source.postedMessages.length, 0);
});

test('open without arguments reports an error and builds nothing', async t => {
    const errors = t.mock.method(console, 'error', () => {});
    const { env, editor } = await setup();

    editor.open(null, EDITOR_URL);
    editor.open(1, '');

    assert.equal(editor.modal, null);
    assert.equal(errors.mock.callCount(), 2);
});

test('the loading modal close button hides the modal', async () => {
    const { env, editor } = await setup();
    const source = open(env, editor);
    editor.setSavingState(true);

    editor.loadingModal.querySelector('.exelearning-loading-modal__close').click();

    assert.equal(editor.loadingModal.classList.contains('is-visible'), false);
});

test('initialises immediately when the document is already parsed', async () => {
    const { env, editor } = await setup();
    assert.ok(env.window.ExeLearningEditor);
    assert.equal(editor.isOpen, false);
});

test('waits for DOMContentLoaded when the document is still loading', async () => {
    const { env, editor } = await setup({ readyState: 'loading' });
    editor.open(1, EDITOR_URL);
    env.fire(env.document, 'keydown', { key: 'Escape' });
    assert.equal(editor.isOpen, true, 'listeners are not bound yet');
    env.fire(env.document, 'DOMContentLoaded');
    env.fire(env.document, 'keydown', { key: 'Escape' });
    assert.equal(editor.isOpen, false);
});

test('Playground reloads locally after saving and keeps the detached media ID', async () => {
    const { env, editor } = await setup({
        html: '<div class="exelearning-viewer" data-media-id="1">'
            + '<iframe data-exe-playground="1" data-exe-content-path="/old?exe-teacher=1"></iframe>'
            + '<a data-exe-content-path="/old?exe-teacher=1&media_id=1">open</a></div>',
    });
    globalThis.Event = class { constructor(type) { this.type = type; } };
    const frame = env.document.querySelector('iframe');
    let reloads = 0;
    frame.addEventListener('exelearning-reload', () => reloads++);
    const hash = 'b'.repeat(40);
    await write(env, editor, open(env, editor), {
        contentPath: '/exelearning/content/' + hash + '/index.html',
    });
    assert.equal(reloads, 1);
    assert.equal(frame.src, '');
    assert.equal(frame.dataset.exeContentPath, '/exelearning/content/' + hash + '/index.html?exe-teacher=1');
    assert.equal(env.document.querySelector('a').href, ORIGIN + '/exelearning/viewer/' + hash + '?exe-teacher=1&media_id=1');
});

test('saving refreshes every copy and preserves each detached link and teacher flag', async () => {
    const { env, editor } = await setup({
        html: '<div class="exelearning-viewer" data-media-id="1">'
            + '<iframe data-exe-content-path="/old/index.html?exe-teacher=1"></iframe>'
            + '<a data-exe-content-path="/old?exe-teacher=1">open</a></div>'
            + '<div class="exelearning-viewer" data-media-id="1">'
            + '<iframe data-exe-content-path="/old/index.html"></iframe>'
            + '<a data-exe-content-path="/old">open</a></div>',
    });
    env.window.exelearningContentBase = ORIGIN + '/scope';
    const hash = 'a'.repeat(40);
    await write(env, editor, open(env, editor), {
        contentPath: '/exelearning/content/' + hash + '/index.html',
    });
    const [viewer, repeat] = env.document.querySelectorAll('.exelearning-viewer');
    assert.equal(repeat.querySelector('iframe').src, ORIGIN + '/scope/exelearning/content/' + hash + '/index.html');
    assert.equal(repeat.querySelector('a').href, ORIGIN + '/scope/exelearning/viewer/' + hash);
    assert.equal(viewer.querySelector('iframe').src, ORIGIN + '/scope/exelearning/content/' + hash + '/index.html?exe-teacher=1');
    assert.equal(viewer.querySelector('a').href, ORIGIN + '/scope/exelearning/viewer/' + hash + '?exe-teacher=1');
});
