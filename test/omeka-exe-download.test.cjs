'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { createEnvironment } = require('./support/dom.cjs');

const SCRIPT = path.join(__dirname, '..', 'asset', 'js', 'omeka-exe-download.js');
const ORIGIN = 'https://omeka.test';
const flush = () => new Promise((resolve) => setImmediate(resolve));

const CONTAINER = '<div class="exelearning-download" data-media-id="5" data-slug="lesson"'
    + ' data-elp-url="/files/original.elpx">'
    + '<button class="exelearning-download__toggle" aria-expanded="false">Download</button>'
    + '<div class="exelearning-download__menu" hidden>'
    + '<a class="exelearning-download__item" data-format="elpx" data-suffix=".elpx">eXeLearning</a>'
    + '<a class="exelearning-download__item" data-format="pdf" data-suffix=".pdf">PDF</a>'
    + '<a class="exelearning-download__item" data-format="epub3" data-suffix=".epub">EPUB</a>'
    + '</div></div>';

function setup(options = {}) {
    const pathname = options.pathname || '/admin/item/1';
    const env = createEnvironment({
        location: { origin: ORIGIN, pathname, href: ORIGIN + pathname },
    });
    env.document.body.innerHTML = options.html === undefined ? CONTAINER : options.html;
    if (options.fetch) env.setFetch(options.fetch);
    if (options.beforeLoad) options.beforeLoad(env);
    env.loadScript(SCRIPT);
    return env;
}

function format(env, name) {
    return env.document.querySelector('[data-format="' + name + '"]');
}

function blobResponse(content = 'content') {
    return Promise.resolve({ ok: true, status: 200, blob: () => Promise.resolve(new Blob([content])) });
}

for (const [pathname, expectedBase] of [
    ['/admin/item/1', ORIGIN],
    ['/s/admin/page', ORIGIN],
    ['/omeka/admin/item/1', ORIGIN + '/omeka'],
    ['/omeka/s/admin/page', ORIGIN + '/omeka'],
    ['/api/items/1', ORIGIN],
    ['/foo/bar', ORIGIN],
    ['/foo/admin/bar', ORIGIN + '/foo'],
]) {
    test('resolves the base path for ' + pathname, () => {
        const env = setup({ pathname });

        env.fire(format(env, 'pdf'), 'click');

        const iframe = env.document.querySelector('iframe');
        assert.equal(iframe.src, expectedBase + '/exelearning/export?media_id=5');
    });
}

test('.elpx downloads the original media URL through fetch and a blob link', async () => {
    const calls = [];
    const env = setup({
        fetch: (url, options) => {
            calls.push({ url, options });
            return blobResponse();
        },
    });

    env.fire(format(env, 'elpx'), 'click');
    await flush();

    assert.equal(calls.length, 1);
    assert.equal(calls[0].url, '/files/original.elpx');
    assert.equal(calls[0].options.credentials, 'same-origin');
    assert.equal(env.createdObjectUrls.length, 1);
    assert.equal(env.document._clicks.at(-1).download, 'lesson.elpx');

    env.timers.tick(1000);
    assert.equal(env.revokedObjectUrls.length, 1);
});

test('.elpx falls back to the media slug when data-slug is missing', async () => {
    const env = setup({
        html: '<div class="exelearning-download" data-media-id="5" data-elp-url="/files/original.elpx">'
            + '<a data-format="elpx" data-suffix=".elpx">elpx</a></div>',
        fetch: () => blobResponse(),
    });

    env.fire(format(env, 'elpx'), 'click');
    await flush();

    assert.equal(env.document._clicks.at(-1).download, 'media-5.elpx');
});

test('.elpx falls back to a direct link when fetch fails', async () => {
    const env = setup({ fetch: () => Promise.reject(new Error('offline')) });

    env.fire(format(env, 'elpx'), 'click');
    await flush();

    const link = env.document._clicks.at(-1);
    assert.equal(link.href, '/files/original.elpx');
    assert.equal(link.download, 'lesson.elpx');
    assert.equal(env.createdObjectUrls.length, 0);
});

test('.elpx falls back to a direct link when the response is not ok', async () => {
    const env = setup({
        fetch: () => Promise.resolve({ ok: false, status: 404, blob: () => Promise.resolve(new Blob()) }),
    });

    env.fire(format(env, 'elpx'), 'click');
    await flush();

    assert.equal(env.document._clicks.at(-1).href, '/files/original.elpx');
});

test('.elpx uses a direct link when window.fetch is unavailable', () => {
    const env = setup();

    env.fire(format(env, 'elpx'), 'click');

    assert.equal(env.document._clicks.at(-1).href, '/files/original.elpx');
});

test('.elpx does nothing when the container has no data-elp-url', async () => {
    const env = setup({
        html: '<div class="exelearning-download" data-media-id="5">'
            + '<a data-format="elpx" data-suffix=".elpx">elpx</a></div>',
        fetch: () => blobResponse(),
    });

    env.fire(format(env, 'elpx'), 'click');
    await flush();

    assert.equal(env.document._clicks.length, 0);
});

test('editor startup does not trigger the export before an import is confirmed', async () => {
    const env = setup();
    env.fire(format(env, 'pdf'), 'click');
    const iframe = env.document.querySelector('iframe');
    const frameWindow = iframe.contentWindow;

    env.fire(env.window, 'message', { source: frameWindow, origin: ORIGIN, data: { type: 'EXELEARNING_READY' } });
    await flush();

    assert.equal(frameWindow.postedMessages.length, 0, 'export must wait for a confirmed import');

    env.fire(env.window, 'message', { source: frameWindow, origin: ORIGIN, data: { type: 'DOCUMENT_LOADED', projectImported: true } });
    await flush();

    assert.equal(frameWindow.postedMessages.length, 1);
    const sent = frameWindow.postedMessages[0];
    assert.equal(sent.message.type, 'REQUEST_EXPORT');
    assert.equal(sent.message.data.format, 'pdf');
    assert.equal(sent.message.requestId, 'exe-1');
    assert.equal(sent.targetOrigin, ORIGIN);
});

test('ignores bridge messages coming from another window', async () => {
    const env = setup();
    env.fire(format(env, 'pdf'), 'click');
    const iframe = env.document.querySelector('iframe');

    env.fire(env.window, 'message', {
        source: env.window,
        origin: ORIGIN,
        data: { type: 'DOCUMENT_LOADED', projectImported: true },
    });
    await flush();

    assert.equal(iframe.contentWindow.postedMessages.length, 0);
});

test('an export file response resolves the matching pending request', async () => {
    const env = setup();
    env.fire(format(env, 'pdf'), 'click');
    const frameWindow = env.document.querySelector('iframe').contentWindow;
    env.fire(env.window, 'message', { source: frameWindow, origin: ORIGIN, data: { type: 'DOCUMENT_LOADED', projectImported: true } });
    await flush();

    const bytes = new Uint8Array([1, 2, 3, 4]).buffer;
    env.fire(env.window, 'message', {
        source: frameWindow,
        origin: ORIGIN,
        data: {
            type: 'EXPORT_FILE',
            requestId: 'exe-1',
            bytes,
            filename: 'lesson.pdf',
            mimeType: 'application/pdf',
        },
    });
    await flush();

    assert.equal(env.document._clicks.at(-1).download, 'lesson.pdf');
    assert.equal(env.createdObjectUrls.length, 1);
    assert.equal(env.createdObjectUrls[0].blob.type, 'application/pdf');
});

test('an export error response rejects the matching pending request', async () => {
    const env = setup();
    env.fire(format(env, 'pdf'), 'click');
    const frameWindow = env.document.querySelector('iframe').contentWindow;
    env.fire(env.window, 'message', { source: frameWindow, origin: ORIGIN, data: { type: 'DOCUMENT_LOADED', projectImported: true } });
    await flush();

    env.fire(env.window, 'message', {
        source: frameWindow,
        origin: ORIGIN,
        data: { type: 'REQUEST_EXPORT_ERROR', requestId: 'exe-1', error: 'boom' },
    });
    await flush();

    assert.equal(
        env.document.querySelector('.exelearning-download__status').textContent,
        'Download failed. Please try again.'
    );
    assert.ok(env.consoleLogs.error.length > 0);

    env.timers.tick(4000);
    assert.equal(env.document.querySelector('.exelearning-download__status'), null);
});

test('uses the localised failure message', async () => {
    const env = setup();
    env.window.OMEKA_EXE_DOWNLOAD_I18N = { failed: 'Fallo de descarga' };
    env.fire(format(env, 'pdf'), 'click');
    const frameWindow = env.document.querySelector('iframe').contentWindow;
    env.fire(env.window, 'message', { source: frameWindow, origin: ORIGIN, data: { type: 'DOCUMENT_LOADED', projectImported: true } });
    await flush();

    env.fire(env.window, 'message', {
        source: frameWindow,
        origin: ORIGIN,
        data: { type: 'REQUEST_EXPORT_ERROR', requestId: 'exe-1', error: 'boom' },
    });
    await flush();

    assert.equal(
        env.document.querySelector('.exelearning-download__status').textContent,
        'Fallo de descarga'
    );
});

test('an unanswered export request times out', async () => {
    const env = setup();
    env.fire(format(env, 'pdf'), 'click');
    const frameWindow = env.document.querySelector('iframe').contentWindow;
    env.fire(env.window, 'message', { source: frameWindow, origin: ORIGIN, data: { type: 'DOCUMENT_LOADED', projectImported: true } });
    await flush();

    env.timers.tick(120000);
    await flush();

    assert.equal(
        env.document.querySelector('.exelearning-download__status').textContent,
        'Download failed. Please try again.'
    );
});

test('the export iframe times out when the bridge never reports ready', async () => {
    const env = setup();
    env.fire(format(env, 'pdf'), 'click');

    env.timers.tick(120000);
    await flush();

    assert.equal(
        env.document.querySelector('.exelearning-download__status').textContent,
        'Download failed. Please try again.'
    );
});

test('reuses the hidden iframe for a second download of the same media', async () => {
    const env = setup();
    env.fire(format(env, 'pdf'), 'click');
    const iframe = env.document.querySelector('iframe');
    env.fire(env.window, 'message', {
        source: iframe.contentWindow,
        origin: ORIGIN,
        data: { type: 'DOCUMENT_LOADED', projectImported: true },
    });
    await flush();

    env.fire(format(env, 'epub3'), 'click');
    await flush();

    assert.equal(env.document.querySelectorAll('iframe').length, 1);
    assert.equal(env.document.querySelector('iframe'), iframe);
    assert.equal(iframe.contentWindow.postedMessages.length, 2);
    assert.equal(iframe.contentWindow.postedMessages[1].message.data.format, 'epub3');
});

test('disposes the iframe after the idle period and creates a new one later', async () => {
    const env = setup();
    env.fire(format(env, 'pdf'), 'click');
    const first = env.document.querySelector('iframe');
    env.fire(env.window, 'message', {
        source: first.contentWindow,
        origin: ORIGIN,
        data: { type: 'DOCUMENT_LOADED', projectImported: true },
    });
    await flush();
    env.fire(env.window, 'message', {
        source: first.contentWindow,
        origin: ORIGIN,
        data: { type: 'EXPORT_FILE', requestId: 'exe-1', bytes: new Uint8Array([1]).buffer },
    });
    await flush();

    assert.equal(first.contentWindow.postedMessages.length, 1);
    env.timers.tick(59999);
    assert.equal(env.document.querySelector('iframe'), first);
    env.timers.tick(1);
    assert.equal(env.document.querySelectorAll('iframe').length, 0);
    assert.equal(first.parentNode, null);

    env.fire(format(env, 'pdf'), 'click');
    const second = env.document.querySelector('iframe');
    assert.notEqual(second, first);
});

test('a missing media id is reported and no iframe is created', () => {
    const env = setup({
        html: '<div class="exelearning-download"><a data-format="pdf" data-suffix=".pdf">PDF</a></div>',
    });

    env.fire(format(env, 'pdf'), 'click');

    assert.equal(env.document.querySelector('iframe'), null);
    assert.ok(env.consoleLogs.error.some((line) => line.includes('Missing media id')));
});

test('the split-button menu opens, closes and closes on Escape', () => {
    const env = setup();
    const toggle = env.document.querySelector('.exelearning-download__toggle');
    const menu = env.document.querySelector('.exelearning-download__menu');

    env.fire(toggle, 'click');
    assert.equal(menu.hidden, false);
    assert.equal(menu.getAttribute('data-open'), '1');
    assert.equal(toggle.getAttribute('aria-expanded'), 'true');

    env.fire(toggle, 'click');
    assert.equal(menu.hidden, true);
    assert.equal(menu.hasAttribute('data-open'), false);
    assert.equal(toggle.getAttribute('aria-expanded'), 'false');

    env.fire(toggle, 'click');
    env.fire(env.document, 'keydown', { key: 'Escape' });
    assert.equal(menu.hidden, true);
});

test('routes the content downloadElpx() to the original upload', async () => {
    const calls = [];
    let original;
    const env = setup({
        html: '<div class="exelearning-viewer">'
            + '<iframe class="exelearning-iframe" id="viewer-frame"></iframe>'
            + '<div class="exelearning-download" data-elp-url="/files/original.elpx"'
            + ' data-media-id="9" data-slug="pkg">'
            + '<a data-format="elpx" data-suffix=".elpx">elpx</a></div></div>',
        fetch: (url) => {
            calls.push(url);
            return blobResponse();
        },
        beforeLoad: (env) => {
            original = () => { throw new Error('original download used'); };
            env.document.getElementById('viewer-frame').contentWindow.downloadElpx = original;
        },
    });
    const frame = env.document.getElementById('viewer-frame');

    await frame.contentWindow.downloadElpx();
    await flush();

    assert.notEqual(frame.contentWindow.downloadElpx, original);
    assert.deepEqual(calls, ['/files/original.elpx']);
    assert.equal(env.document._clicks.at(-1).download, 'pkg.elpx');
});

test('does not route content downloads when the .elpx toolbar item is disabled', () => {
    const env = setup({
        html: '<div class="exelearning-viewer">'
            + '<iframe class="exelearning-iframe" id="viewer-frame"></iframe>'
            + '<div class="exelearning-download" data-elp-url="/files/original.elpx" data-media-id="9">'
            + '<a class="exelearning-download__item--disabled" data-format="elpx">elpx</a></div></div>',
        beforeLoad: (env) => {
            env.document.getElementById('viewer-frame').contentWindow.downloadElpx = () => 'original';
        },
    });
    const frame = env.document.getElementById('viewer-frame');

    assert.equal(frame.contentWindow.downloadElpx(), 'original');
});

// ---------------------------------------------------------------------------
// Export iframe lifecycle and response correlation
// ---------------------------------------------------------------------------

function iframes(env) {
    return env.document.querySelectorAll('iframe');
}

function onlyIframe(env) {
    const frames = iframes(env);
    assert.equal(frames.length, 1, 'expected exactly one export iframe');
    return frames[0];
}

function fireMessage(env, source, data, origin = ORIGIN) {
    env.fire(env.window, 'message', { source, origin, data });
}

function bridgeReady(env, iframe, origin = ORIGIN) {
    fireMessage(env, iframe.contentWindow, { type: 'DOCUMENT_LOADED', projectImported: true }, origin);
}

function postedExports(iframe) {
    return iframe.contentWindow.postedMessages
        .filter((entry) => entry.message.type === 'REQUEST_EXPORT')
        .map((entry) => entry.message);
}

test('two downloads requested before readiness share one iframe and one readiness promise', async () => {
    const env = setup();
    env.fire(format(env, 'pdf'), 'click');
    const iframe = onlyIframe(env);
    env.fire(format(env, 'epub3'), 'click');

    assert.equal(iframes(env).length, 1, 'no second iframe while the first loads');
    assert.equal(postedExports(iframe).length, 0);

    bridgeReady(env, iframe);
    await flush();

    const requests = postedExports(iframe);
    assert.equal(requests.length, 2);
    assert.notEqual(requests[0].requestId, requests[1].requestId);
    assert.deepEqual(requests.map((request) => request.data.format), ['pdf', 'epub3']);
});

test('concurrent exports settle independently and out of order', async () => {
    const env = setup();
    env.fire(format(env, 'pdf'), 'click');
    const iframe = onlyIframe(env);
    bridgeReady(env, iframe);
    await flush();
    env.fire(format(env, 'epub3'), 'click');
    await flush();

    const requests = postedExports(iframe);
    assert.equal(requests.length, 2);

    fireMessage(env, iframe.contentWindow, {
        type: 'EXPORT_FILE',
        requestId: requests[1].requestId,
        bytes: new Uint8Array([2]).buffer,
        filename: 'lesson.epub',
        mimeType: 'application/epub+zip',
    });
    await flush();
    assert.deepEqual(env.document._clicks.map((click) => click.download), ['lesson.epub']);

    fireMessage(env, iframe.contentWindow, {
        type: 'EXPORT_FILE',
        requestId: requests[0].requestId,
        bytes: new Uint8Array([1]).buffer,
        filename: 'lesson.pdf',
        mimeType: 'application/pdf',
    });
    await flush();
    assert.deepEqual(env.document._clicks.map((click) => click.download), ['lesson.epub', 'lesson.pdf']);
});

test('switching media while the iframe is loading replaces it and ignores stale readiness', async () => {
    const env = setup();
    env.fire(format(env, 'pdf'), 'click');
    const first = onlyIframe(env);

    env.document.querySelector('.exelearning-download').setAttribute('data-media-id', '6');
    env.fire(format(env, 'epub3'), 'click');
    const second = onlyIframe(env);
    assert.notEqual(second, first);

    bridgeReady(env, first);
    await flush();
    assert.equal(postedExports(second).length, 0, 'stale readiness must not unlock the new iframe');

    bridgeReady(env, second);
    await flush();
    assert.equal(postedExports(second).length, 1);
    assert.equal(postedExports(second)[0].data.format, 'epub3');
});

test('switching media while an export is pending cancels it without an error banner', async () => {
    const env = setup();
    env.fire(format(env, 'pdf'), 'click');
    const first = onlyIframe(env);
    bridgeReady(env, first);
    await flush();
    assert.equal(postedExports(first).length, 1);

    env.document.querySelector('.exelearning-download').setAttribute('data-media-id', '6');
    env.fire(format(env, 'epub3'), 'click');
    const second = onlyIframe(env);
    assert.notEqual(second, first);
    await flush();

    assert.equal(env.document.querySelector('.exelearning-download__status'), null);
    assert.equal(env.document.querySelector('.exelearning-download').getAttribute('data-busy'), '1');

    bridgeReady(env, second);
    await flush();
    fireMessage(env, second.contentWindow, {
        type: 'EXPORT_FILE',
        requestId: postedExports(second)[0].requestId,
        bytes: new Uint8Array([3]).buffer,
        filename: 'third.epub',
    });
    await flush();

    assert.equal(env.document.querySelector('.exelearning-download').getAttribute('data-busy'), null);
});

for (const data of [
    { type: 'DOCUMENT_LOAD_ERROR' },
    { type: 'DOCUMENT_LOADED' },
    { type: 'DOCUMENT_LOADED', projectImported: false },
    { type: 'DOCUMENT_LOADED', projectImported: 'true' },
]) {
    test('an unconfirmed project never downloads a blank file: ' + JSON.stringify(data), async () => {
        const env = setup();
        env.fire(format(env, 'pdf'), 'click');
        const frame = onlyIframe(env);
        const source = frame.contentWindow;
        fireMessage(env, source, data);
        await flush();
        assert.equal(source.postedMessages.length, 0);
        assert.equal(iframes(env).length, 0);
        assert.equal(env.document.querySelector('.exelearning-download').getAttribute('data-busy'), null);
    });
}

test('a readiness timeout removes the iframe and a later request succeeds', async () => {
    const env = setup();
    env.fire(format(env, 'pdf'), 'click');
    const first = onlyIframe(env);
    env.timers.tick(120000);
    await flush();

    assert.equal(iframes(env).length, 0);
    assert.equal(first.parentNode, null);

    env.fire(format(env, 'pdf'), 'click');
    const second = onlyIframe(env);
    bridgeReady(env, second);
    await flush();

    assert.equal(postedExports(second).length, 1);
});

test('an iframe load error removes the iframe and a later request succeeds', async () => {
    const env = setup();
    env.fire(format(env, 'pdf'), 'click');
    const first = onlyIframe(env);
    first.dispatchEvent({ type: 'error' });
    await flush();

    assert.equal(iframes(env).length, 0);

    env.fire(format(env, 'pdf'), 'click');
    const second = onlyIframe(env);
    bridgeReady(env, second);
    await flush();

    assert.equal(postedExports(second).length, 1);
});

test('the disposed iframe timeout cannot remove its successor', async () => {
    const env = setup();
    env.fire(format(env, 'pdf'), 'click');
    const first = onlyIframe(env);

    env.timers.tick(60000);
    env.document.querySelector('.exelearning-download').setAttribute('data-media-id', '6');
    env.fire(format(env, 'pdf'), 'click');
    const second = onlyIframe(env);

    // The first iframe's 120 s timer would fire now; the second one is only
    // 60 s old and must survive.
    env.timers.tick(60000);
    await flush();

    assert.equal(onlyIframe(env), second);
});

test('an idle-disposal timer never removes an iframe with an active export', async () => {
    const env = setup();
    env.fire(format(env, 'pdf'), 'click');
    const iframe = onlyIframe(env);
    bridgeReady(env, iframe);
    await flush();

    fireMessage(env, iframe.contentWindow, {
        type: 'EXPORT_FILE',
        requestId: postedExports(iframe)[0].requestId,
        bytes: new Uint8Array([1]).buffer,
        filename: 'lesson.pdf',
    });
    await flush();

    // Start a second export before the idle timer would fire: the timer must
    // be cancelled, not merely ignored.
    env.fire(format(env, 'epub3'), 'click');
    await flush();
    env.timers.tick(60000);

    assert.equal(onlyIframe(env), iframe);

    fireMessage(env, iframe.contentWindow, {
        type: 'EXPORT_FILE',
        requestId: postedExports(iframe)[1].requestId,
        bytes: new Uint8Array([2]).buffer,
        filename: 'lesson.epub',
    });
    await flush();
    env.timers.tick(60000);

    assert.equal(iframes(env).length, 0);
});

test('an unrelated message with a valid request id does not consume the request', async () => {
    const env = setup();
    env.fire(format(env, 'pdf'), 'click');
    const iframe = onlyIframe(env);
    bridgeReady(env, iframe);
    await flush();
    const requestId = postedExports(iframe)[0].requestId;

    fireMessage(env, iframe.contentWindow, { type: 'SOMETHING_ELSE', requestId });
    await flush();
    assert.equal(env.document._clicks.length, 0);

    fireMessage(env, iframe.contentWindow, {
        type: 'EXPORT_FILE',
        requestId,
        bytes: new Uint8Array([1]).buffer,
        filename: 'lesson.pdf',
    });
    await flush();

    assert.deepEqual(env.document._clicks.map((click) => click.download), ['lesson.pdf']);
});

test('an export response with missing or malformed bytes is rejected explicitly', async () => {
    for (const bytes of [undefined, null, { notBytes: true }]) {
        const env = setup();
        env.fire(format(env, 'pdf'), 'click');
        const iframe = onlyIframe(env);
        bridgeReady(env, iframe);
        await flush();

        fireMessage(env, iframe.contentWindow, {
            type: 'EXPORT_FILE',
            requestId: postedExports(iframe)[0].requestId,
            bytes,
        });
        await flush();

        assert.equal(env.document._clicks.length, 0);
        assert.equal(
            env.document.querySelector('.exelearning-download__status').textContent,
            'Download failed. Please try again.'
        );
    }
});

test('unknown and duplicate request ids are ignored', async () => {
    const env = setup();
    env.fire(format(env, 'pdf'), 'click');
    const iframe = onlyIframe(env);
    bridgeReady(env, iframe);
    await flush();
    const requestId = postedExports(iframe)[0].requestId;

    fireMessage(env, iframe.contentWindow, {
        type: 'EXPORT_FILE', requestId: 'exe-unknown', bytes: new Uint8Array([9]).buffer,
    });
    await flush();
    assert.equal(env.document._clicks.length, 0);

    const response = {
        type: 'EXPORT_FILE', requestId, bytes: new Uint8Array([1]).buffer, filename: 'once.pdf',
    };
    fireMessage(env, iframe.contentWindow, response);
    fireMessage(env, iframe.contentWindow, response);
    await flush();

    assert.equal(env.document._clicks.length, 1);
});

test('readiness and export responses require both the iframe source and the expected origin', async () => {
    const env = setup();
    env.fire(format(env, 'pdf'), 'click');
    const iframe = onlyIframe(env);

    bridgeReady(env, iframe, 'https://evil.test');
    await flush();
    assert.equal(postedExports(iframe).length, 0, 'wrong origin readiness ignored');

    env.fire(env.window, 'message', {
        source: env.window,
        origin: ORIGIN,
        data: { type: 'DOCUMENT_LOADED', projectImported: true },
    });
    await flush();
    assert.equal(postedExports(iframe).length, 0, 'wrong source readiness ignored');

    bridgeReady(env, iframe);
    await flush();
    const requestId = postedExports(iframe)[0].requestId;

    fireMessage(env, iframe.contentWindow, {
        type: 'EXPORT_FILE', requestId, bytes: new Uint8Array([1]).buffer,
    }, 'https://evil.test');
    await flush();
    assert.equal(env.document._clicks.length, 0, 'wrong origin response ignored');

    env.fire(env.window, 'message', {
        source: env.window,
        origin: ORIGIN,
        data: { type: 'EXPORT_FILE', requestId, bytes: new Uint8Array([1]).buffer },
    });
    await flush();
    assert.equal(env.document._clicks.length, 0, 'wrong source response ignored');

    fireMessage(env, iframe.contentWindow, {
        type: 'EXPORT_FILE', requestId, bytes: new Uint8Array([1]).buffer, filename: 'lesson.pdf',
    });
    await flush();
    assert.deepEqual(env.document._clicks.map((click) => click.download), ['lesson.pdf']);
});

test('disabled download items do nothing, including delegated clicks on nested elements', async () => {
    const env = setup({
        html: '<div class="exelearning-download" data-media-id="5" data-slug="lesson" data-elp-url="/x.elpx">'
            + '<a class="exelearning-download__item exelearning-download__item--disabled" data-format="pdf">'
            + '<span class="label">PDF</span></a>'
            + '<a class="exelearning-download__item exelearning-download__item--disabled" data-format="elpx">'
            + '<span class="label">eXeLearning</span></a></div>',
        fetch: () => blobResponse(),
    });

    env.fire(env.document.querySelector('[data-format="pdf"] .label'), 'click');
    env.fire(env.document.querySelector('[data-format="elpx"] .label'), 'click');
    await flush();

    assert.equal(iframes(env).length, 0);
    assert.equal(env.document._clicks.length, 0);
    assert.equal(env.document.querySelector('.exelearning-download').getAttribute('data-busy'), null);
});

test('busy state survives overlapping downloads and clears after each outcome', async () => {
    const env = setup();
    const container = env.document.querySelector('.exelearning-download');

    // Success.
    env.fire(format(env, 'pdf'), 'click');
    let iframe = onlyIframe(env);
    assert.equal(container.getAttribute('data-busy'), '1');
    bridgeReady(env, iframe);
    await flush();
    fireMessage(env, iframe.contentWindow, {
        type: 'EXPORT_FILE',
        requestId: postedExports(iframe)[0].requestId,
        bytes: new Uint8Array([1]).buffer,
        filename: 'a.pdf',
    });
    await flush();
    assert.equal(container.getAttribute('data-busy'), null);

    // Failure.
    env.fire(format(env, 'pdf'), 'click');
    iframe = onlyIframe(env);
    bridgeReady(env, iframe);
    await flush();
    fireMessage(env, iframe.contentWindow, {
        type: 'REQUEST_EXPORT_ERROR',
        requestId: postedExports(iframe).at(-1).requestId,
        error: 'boom',
    });
    await flush();
    assert.equal(container.getAttribute('data-busy'), null);

    // Timeout.
    env.fire(format(env, 'pdf'), 'click');
    iframe = onlyIframe(env);
    bridgeReady(env, iframe);
    await flush();
    env.timers.tick(120000);
    await flush();
    assert.equal(container.getAttribute('data-busy'), null);
});

test('disposal leaves no pending export timers or unsettled operations', async () => {
    const env = setup();
    env.fire(format(env, 'pdf'), 'click');
    const iframe = onlyIframe(env);
    bridgeReady(env, iframe);
    await flush();
    assert.equal(postedExports(iframe).length, 1);

    // Switching media disposes the old iframe and rejects its pending export.
    env.document.querySelector('.exelearning-download').setAttribute('data-media-id', '6');
    env.fire(format(env, 'pdf'), 'click');
    await flush();

    // The only remaining timers belong to the new iframe (readiness + idle),
    // never to the disposed request's 120 s export timeout.
    env.timers.tick(120000);
    await flush();
    // Let the post-operation idle timer and any status timer run out too.
    env.timers.tick(120000);

    assert.equal(env.document.querySelector('.exelearning-download').getAttribute('data-busy'), null);
    assert.equal(env.timers.pending(), 0);
});

// ---------------------------------------------------------------------------
// Strict payload, protocol, state binding and concurrency
// ---------------------------------------------------------------------------

async function readyExport(env, format = 'pdf') {
    env.fire(formatOf(env, format), 'click');
    const iframe = onlyIframe(env);
    bridgeReady(env, iframe);
    await flush();
    return { iframe, request: postedExports(iframe).at(-1) };
}

function formatOf(env, name) {
    return env.document.querySelector('[data-format="' + name + '"]');
}

async function blobBytes(env, index) {
    const blob = env.createdObjectUrls[index].blob;
    return Array.from(new Uint8Array(await blob.arrayBuffer()));
}

test('a valid ArrayBuffer payload downloads its exact bytes', async () => {
    const env = setup();
    const { iframe, request } = await readyExport(env);

    fireMessage(env, iframe.contentWindow, {
        type: 'EXPORT_FILE',
        requestId: request.requestId,
        bytes: new Uint8Array([0, 1, 254, 255]).buffer,
        mimeType: 'application/zip',
    });
    await flush();

    assert.deepEqual(await blobBytes(env, 0), [0, 1, 254, 255]);
});

test('non-ArrayBuffer payloads are rejected', async () => {
    const cases = [
        ['arbitrary string', 'not-bytes'],
        ['fabricated byteLength', { byteLength: 4 }],
        ['negative byteLength', { byteLength: -1 }],
        ['infinite byteLength', { byteLength: Infinity }],
        ['NaN byteLength', { byteLength: NaN }],
        ['missing payload', undefined],
    ];
    for (const [label, bytes] of cases) {
        const env = setup();
        const { iframe, request } = await readyExport(env);

        fireMessage(env, iframe.contentWindow, {
            type: 'EXPORT_FILE', requestId: request.requestId, bytes,
        });
        await flush();

        assert.equal(env.createdObjectUrls.length, 0, label + ' must not download');
        assert.equal(
            env.document.querySelector('.exelearning-download__status').textContent,
            'Download failed. Please try again.',
            label
        );
    }
});

test('an empty ArrayBuffer is a valid empty export', async () => {
    const env = setup();
    const { iframe, request } = await readyExport(env);

    fireMessage(env, iframe.contentWindow, {
        type: 'EXPORT_FILE', requestId: request.requestId, bytes: new ArrayBuffer(0),
    });
    await flush();

    assert.equal(env.createdObjectUrls.length, 1);
    assert.equal(env.createdObjectUrls[0].blob.size, 0);
});

test('an unrelated message with a request id and an error property does not consume the request', async () => {
    const env = setup();
    const { iframe, request } = await readyExport(env);

    fireMessage(env, iframe.contentWindow, {
        type: 'SOMETHING_ELSE',
        requestId: request.requestId,
        error: 'not the export protocol',
    });
    await flush();
    assert.equal(env.document._clicks.length, 0);

    fireMessage(env, iframe.contentWindow, {
        type: 'EXPORT_FILE',
        requestId: request.requestId,
        bytes: new Uint8Array([7]).buffer,
    });
    await flush();

    assert.equal(env.document._clicks.length, 1);
    assert.deepEqual(await blobBytes(env, 0), [7]);
});

test('an iframe replaced after readiness resolves cannot receive the queued export', async () => {
    const env = setup();
    const container = env.document.querySelector('.exelearning-download');
    env.fire(formatOf(env, 'pdf'), 'click');
    const first = onlyIframe(env);

    // Resolve readiness, then replace the iframe before the queued .then runs.
    bridgeReady(env, first);
    container.setAttribute('data-media-id', '6');
    env.fire(formatOf(env, 'epub3'), 'click');
    const second = onlyIframe(env);
    assert.notEqual(first, second);
    // Make the replacement ready before the queued first operation runs.
    bridgeReady(env, second);

    await flush();
    assert.equal(postedExports(first).length, 0, 'the old iframe must not receive the export');
    assert.equal(postedExports(second).length, 1);
    assert.equal(postedExports(second)[0].data.format, 'epub3');
});

test('overlapping exports keep the container busy until the last one settles', async () => {
    const env = setup();
    const container = env.document.querySelector('.exelearning-download');
    env.fire(formatOf(env, 'pdf'), 'click');
    const iframe = onlyIframe(env);
    bridgeReady(env, iframe);
    await flush();
    env.fire(formatOf(env, 'epub3'), 'click');
    await flush();

    const requests = postedExports(iframe);
    assert.equal(requests.length, 2);
    assert.equal(container.getAttribute('data-busy'), '1');

    fireMessage(env, iframe.contentWindow, {
        type: 'EXPORT_FILE', requestId: requests[0].requestId, bytes: new Uint8Array([1]).buffer,
    });
    await flush();
    assert.equal(container.getAttribute('data-busy'), '1', 'one export is still running');

    fireMessage(env, iframe.contentWindow, {
        type: 'EXPORT_FILE', requestId: requests[1].requestId, bytes: new Uint8Array([2]).buffer,
    });
    await flush();
    assert.equal(container.getAttribute('data-busy'), null);
});

test('an original ELPX download and a generated export share the busy count', async () => {
    let finishFetch;
    const env = setup({
        fetch: () => new Promise((resolve) => { finishFetch = resolve; }),
    });
    const container = env.document.querySelector('.exelearning-download');

    env.fire(formatOf(env, 'elpx'), 'click');
    assert.equal(container.getAttribute('data-busy'), '1');

    env.fire(formatOf(env, 'pdf'), 'click');
    const iframe = onlyIframe(env);
    bridgeReady(env, iframe);
    await flush();
    assert.equal(container.getAttribute('data-busy'), '1');

    finishFetch({ ok: true, status: 200, blob: () => Promise.resolve(new Blob(['original'])) });
    await flush();
    assert.equal(container.getAttribute('data-busy'), '1', 'the export is still running');

    fireMessage(env, iframe.contentWindow, {
        type: 'EXPORT_FILE',
        requestId: postedExports(iframe)[0].requestId,
        bytes: new Uint8Array([3]).buffer,
    });
    await flush();
    assert.equal(container.getAttribute('data-busy'), null);
});

test('out-of-order responses download the right filename and bytes', async () => {
    const env = setup();
    env.fire(formatOf(env, 'pdf'), 'click');
    const iframe = onlyIframe(env);
    bridgeReady(env, iframe);
    await flush();
    env.fire(formatOf(env, 'epub3'), 'click');
    await flush();
    const requests = postedExports(iframe);

    fireMessage(env, iframe.contentWindow, {
        type: 'EXPORT_FILE', requestId: requests[1].requestId, bytes: new Uint8Array([20]).buffer,
    });
    fireMessage(env, iframe.contentWindow, {
        type: 'EXPORT_FILE', requestId: requests[0].requestId, bytes: new Uint8Array([10]).buffer,
    });
    await flush();

    assert.deepEqual(env.document._clicks.map((click) => click.download), ['lesson.epub', 'lesson.pdf']);
    assert.deepEqual(await blobBytes(env, 0), [20]);
    assert.deepEqual(await blobBytes(env, 1), [10]);
});

test('an older status timer cannot clear a newer error message', async () => {
    const env = setup();
    env.window.OMEKA_EXE_DOWNLOAD_I18N = { failed: 'first failure' };
    let { iframe, request } = await readyExport(env);
    fireMessage(env, iframe.contentWindow, {
        type: 'REQUEST_EXPORT_ERROR', requestId: request.requestId, error: 'one',
    });
    await flush();
    assert.equal(env.document.querySelector('.exelearning-download__status').textContent, 'first failure');

    env.timers.tick(3000);
    env.window.OMEKA_EXE_DOWNLOAD_I18N = { failed: 'second failure' };
    ({ iframe, request } = await readyExport(env));
    fireMessage(env, iframe.contentWindow, {
        type: 'REQUEST_EXPORT_ERROR', requestId: request.requestId, error: 'two',
    });
    await flush();

    env.timers.tick(1000);
    assert.equal(
        env.document.querySelector('.exelearning-download__status').textContent,
        'second failure',
        'the first timer must not clear the second message'
    );
    env.timers.tick(3000);
    assert.equal(env.document.querySelector('.exelearning-download__status'), null);
});
