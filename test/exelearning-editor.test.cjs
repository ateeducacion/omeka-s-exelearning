'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { createEnvironment, createWindowDouble } = require('./support/dom.cjs');

const SCRIPT = path.join(__dirname, '..', 'asset', 'js', 'exelearning-editor.js');
const ORIGIN = 'https://omeka.test';
const EDITOR_URL = 'https://omeka.test/exelearning/editor/1';

function setup(options = {}) {
    const env = createEnvironment({
        readyState: options.readyState || 'complete',
        location: { origin: ORIGIN, pathname: '/admin/media/1', href: ORIGIN + '/admin/media/1' },
    });
    if (options.html) env.document.body.innerHTML = options.html;
    env.loadScript(SCRIPT);
    return { env, editor: env.window.ExeLearningEditor };
}

function open(env, editor, mediaId = 1, url = EDITOR_URL) {
    editor.open(mediaId, url);
    return editor.iframe.contentWindow;
}

function message(env, source, data, origin = ORIGIN) {
    env.fire(env.window, 'message', { origin, source, data });
}

test('handleMessage rejects messages from a foreign origin', () => {
    const { env, editor } = setup();
    const source = open(env, editor);

    message(env, source, { type: 'EXELEARNING_EVENT', event: 'PROJECT_DIRTY' }, 'https://evil.test');
    assert.equal(editor.hasUnsavedChanges, false);

    message(env, source, { type: 'EXELEARNING_EVENT', event: 'PROJECT_DIRTY' });
    assert.equal(editor.hasUnsavedChanges, true);
});

test('handleMessage rejects messages from a foreign iframe', () => {
    const { env, editor } = setup();
    open(env, editor);
    const foreign = createWindowDouble({ location: { origin: ORIGIN, pathname: '/' } });

    message(env, foreign, { type: 'EXELEARNING_EVENT', event: 'PROJECT_DIRTY' });

    assert.equal(editor.hasUnsavedChanges, false);
});

test('handleMessage ignores messages without a type and before the editor is open', () => {
    const { env, editor } = setup();

    // No iframe yet: even a well-formed message must be ignored.
    message(env, env.window, { type: 'EXELEARNING_EVENT', event: 'PROJECT_DIRTY' });
    assert.equal(editor.hasUnsavedChanges, false);

    const source = open(env, editor);
    message(env, source, { type: undefined });
    message(env, source, null);
    assert.equal(editor.hasUnsavedChanges, false);
});

test('editor startup configures the parent without enabling save', () => {
    const { env, editor } = setup();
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
    test('a failed import blocks save: ' + JSON.stringify(data), () => {
        const { env, editor } = setup();
        const source = open(env, editor);
        message(env, source, data);
        editor.requestSave();
        assert.equal(source.postedMessages.length, 0);
        assert.equal(editor.saveBtn.disabled, true);
        assert.equal(editor.loadingModal.classList.contains('is-visible'), true);
        assert.equal(editor.loadingModal.querySelector('.exelearning-loading-modal__error-text').textContent,
            'Error loading project');
    });
}

test('DOCUMENT_LOADED enables the save button and clears the unsaved flag', () => {
    const { env, editor } = setup();
    const source = open(env, editor);
    editor.saveBtn.disabled = true;
    editor.hasUnsavedChanges = true;

    message(env, source, { type: 'DOCUMENT_LOADED', projectImported: true });

    assert.equal(editor.saveBtn.disabled, false);
    assert.equal(editor.hasUnsavedChanges, false);
});

test('PROJECT_DIRTY marks the editor as having unsaved changes', () => {
    const { env, editor } = setup();
    const source = open(env, editor);
    assert.equal(editor.hasUnsavedChanges, false);

    message(env, source, { type: 'EXELEARNING_EVENT', event: 'PROJECT_DIRTY' });

    assert.equal(editor.hasUnsavedChanges, true);
});

test('save-start enters the saving state and shows the loading modal', () => {
    const { env, editor } = setup();
    const source = open(env, editor);

    message(env, source, { type: 'exelearning-save-start' });

    assert.equal(editor.isSaving, true);
    assert.equal(editor.iframe.inert, true);
    assert.equal(env.document.activeElement, editor.loadingModal);
    assert.equal(editor.saveBtn.disabled, true);
    assert.match(editor.saveBtn.innerHTML, /Saving\.\.\./);
    assert.equal(editor.loadingModal.classList.contains('is-visible'), true);
});

test('DOCUMENT_LOADED does not enable save while a save is in progress', () => {
    const { env, editor } = setup();
    const source = open(env, editor);

    message(env, source, { type: 'exelearning-save-start' });
    message(env, source, { type: 'DOCUMENT_LOADED', projectImported: true });

    assert.equal(editor.saveBtn.disabled, true);
});

test('save-complete clears state, repoints the edited viewer and closes', () => {
    const { env, editor } = setup({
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
    message(env, source, { type: 'exelearning-save-start' });

    message(env, source, { type: 'exelearning-save-complete', contentPath: '/files/ext/new/index.html' });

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

test('save-complete falls back to the page origin when no content base is set', () => {
    const { env, editor } = setup({
        html: '<div class="exelearning-viewer" data-media-id="3"><iframe data-exe-content-path="/old"></iframe></div>',
    });
    const source = open(env, editor, 3);

    message(env, source, { type: 'exelearning-save-complete', contentPath: '/files/ext/new/index.html' });

    assert.equal(
        env.document.querySelector('.exelearning-viewer[data-media-id="3"]').querySelector('iframe').src,
        ORIGIN + '/files/ext/new/index.html'
    );
});

test('save-complete without a content path still closes the editor', () => {
    const { env, editor } = setup();
    const source = open(env, editor);

    message(env, source, { type: 'exelearning-save-complete' });

    assert.equal(editor.isOpen, false);
});

test('save-error leaves saving state and shows the error in the loading modal', () => {
    const { env, editor } = setup();
    const source = open(env, editor);
    message(env, source, { type: 'exelearning-save-start' });

    message(env, source, { type: 'exelearning-save-error', message: 'disk full' });
    assert.equal(editor.iframe.inert, false);
    assert.equal(env.document.activeElement, editor.loadingModal.querySelector('button'));

    assert.equal(editor.isSaving, false);
    assert.equal(editor.saveBtn.disabled, false);
    assert.equal(editor.loadingModal.classList.contains('is-error'), true);
    assert.equal(editor.loadingModal.querySelector('.exelearning-loading-modal__error-text').textContent, 'disk full');
    assert.ok(env.consoleLogs.error.some((line) => line.includes('disk full')));
});

test('save-error uses a default message when none is provided', () => {
    const { env, editor } = setup();
    const source = open(env, editor);

    message(env, source, { type: 'exelearning-save-error' });

    assert.equal(
        editor.loadingModal.querySelector('.exelearning-loading-modal__error-text').textContent,
        'Save failed'
    );
});

test('close asks for confirmation only when there are unsaved changes', () => {
    const { env, editor } = setup();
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

test('close keeps the editor open when the confirmation is declined', () => {
    const { env, editor } = setup();
    env.window.confirm = () => false;
    open(env, editor);
    editor.hasUnsavedChanges = true;

    editor.close();

    assert.equal(editor.isOpen, true);
    assert.notEqual(editor.iframe, null);
    assert.equal(editor.hasUnsavedChanges, true);
});

test('close uses the localised confirmation message', () => {
    const { env, editor } = setup();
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

test('Escape closes an open editor', () => {
    const { env, editor } = setup();
    open(env, editor);

    env.fire(env.document, 'keydown', { key: 'Escape' });

    assert.equal(editor.isOpen, false);
});

test('requestSave posts to the iframe targeting the page origin, never *', () => {
    const { env, editor } = setup();
    const source = open(env, editor);

    message(env, source, { type: 'DOCUMENT_LOADED', projectImported: true });
    editor.requestSave();

    assert.equal(source.postedMessages.length, 1);
    assert.equal(source.postedMessages[0].message.type, 'exelearning-request-save');
    assert.equal(source.postedMessages[0].targetOrigin, ORIGIN);
});

test('requestSave does nothing while saving or without an iframe', () => {
    const { env, editor } = setup();
    const source = open(env, editor);
    editor.isSaving = true;
    editor.requestSave();
    assert.equal(source.postedMessages.length, 0);

    editor.isSaving = false;
    editor.iframe = null;
    editor.requestSave();
    assert.equal(source.postedMessages.length, 0);
});

test('open without arguments reports an error and builds nothing', () => {
    const { env, editor } = setup();

    editor.open(null, EDITOR_URL);
    editor.open(1, '');

    assert.equal(editor.modal, null);
    assert.equal(env.consoleLogs.error.length, 2);
});

test('the loading modal close button hides the modal', () => {
    const { env, editor } = setup();
    const source = open(env, editor);
    message(env, source, { type: 'exelearning-save-start' });

    editor.loadingModal.querySelector('.exelearning-loading-modal__close').click();

    assert.equal(editor.loadingModal.classList.contains('is-visible'), false);
});

test('initialises immediately when the document is already parsed', () => {
    const { env, editor } = setup();
    assert.ok(env.window.ExeLearningEditor);
    assert.equal(editor.isOpen, false);
});

test('waits for DOMContentLoaded when the document is still loading', () => {
    const { env, editor } = setup({ readyState: 'loading' });
    editor.open(1, EDITOR_URL);
    const source = editor.iframe.contentWindow;

    message(env, source, { type: 'EXELEARNING_EVENT', event: 'PROJECT_DIRTY' });
    assert.equal(editor.hasUnsavedChanges, false, 'listeners are not bound yet');

    env.fire(env.document, 'DOMContentLoaded');
    message(env, source, { type: 'EXELEARNING_EVENT', event: 'PROJECT_DIRTY' });
    assert.equal(editor.hasUnsavedChanges, true);
});

test('Playground reloads locally after saving and keeps the detached media ID', () => {
    const { env, editor } = setup({
        html: '<div class="exelearning-viewer" data-media-id="1">'
            + '<iframe data-exe-playground="1" data-exe-content-path="/old?exe-teacher=1"></iframe>'
            + '<a data-exe-content-path="/old?exe-teacher=1&media_id=1">open</a></div>',
    });
    env.context.Event = class { constructor(type) { this.type = type; } };
    const frame = env.document.querySelector('iframe');
    let reloads = 0;
    frame.addEventListener('exelearning-reload', () => reloads++);
    const hash = 'b'.repeat(40);
    message(env, open(env, editor), {
        type: 'exelearning-save-complete', contentPath: '/exelearning/content/' + hash + '/index.html',
    });
    assert.equal(reloads, 1);
    assert.equal(frame.src, '');
    assert.equal(frame.dataset.exeContentPath, '/exelearning/content/' + hash + '/index.html?exe-teacher=1');
    assert.equal(env.document.querySelector('a').href, ORIGIN + '/exelearning/viewer/' + hash + '?exe-teacher=1&media_id=1');
});

test('saving refreshes every copy and preserves each detached link and teacher flag', () => {
    const { env, editor } = setup({
        html: '<div class="exelearning-viewer" data-media-id="1">'
            + '<iframe data-exe-content-path="/old/index.html?exe-teacher=1"></iframe>'
            + '<a data-exe-content-path="/old?exe-teacher=1">open</a></div>'
            + '<div class="exelearning-viewer" data-media-id="1">'
            + '<iframe data-exe-content-path="/old/index.html"></iframe>'
            + '<a data-exe-content-path="/old">open</a></div>',
    });
    env.window.exelearningContentBase = ORIGIN + '/scope';
    const hash = 'a'.repeat(40);
    message(env, open(env, editor), {
        type: 'exelearning-save-complete', contentPath: '/exelearning/content/' + hash + '/index.html',
    });
    const [viewer, repeat] = env.document.querySelectorAll('.exelearning-viewer');
    assert.equal(repeat.querySelector('iframe').src, ORIGIN + '/scope/exelearning/content/' + hash + '/index.html');
    assert.equal(repeat.querySelector('a').href, ORIGIN + '/scope/exelearning/viewer/' + hash);
    assert.equal(viewer.querySelector('iframe').src, ORIGIN + '/scope/exelearning/content/' + hash + '/index.html?exe-teacher=1');
    assert.equal(viewer.querySelector('a').href, ORIGIN + '/scope/exelearning/viewer/' + hash + '?exe-teacher=1');
});
