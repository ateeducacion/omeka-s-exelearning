/**
 * Public download orchestrator for the eXeLearning multi-format split-button.
 *
 *   - `.elpx` items download the original Omeka media URL directly.
 *   - Any other format triggers a client-side export by lazy-loading the
 *     static editor in a hidden iframe served at /exelearning/export and
 *     asking it via postMessage to run SharedExporters.quickExport().
 *
 * The hidden iframe is reused for additional downloads within the same page
 * and is disposed of after a short idle period.
 */
(function() {
    'use strict';

    // One iframe at a time. Every field that used to be global mutable state
    // (ready flag, media id, listeners, timers) belongs to this object, so a
    // late message or timer from a disposed iframe cannot affect its successor.
    var iframeState = null;
    var pendingExports = Object.create(null);
    var nextRequestId = 1;
    var disposeTimer = null;
    var activeOperations = 0;
    var busyCounts = new WeakMap();
    var statusTimers = new WeakMap();

    function cancellationError(message) {
        var error = new Error(message);
        error.cancelled = true;
        return error;
    }

    function getBasePath() {
        // Cut at the EARLIEST marker, not the first one in the list: on a site
        // whose slug is "admin", "/s/admin/" must resolve at "/s/".
        var path = window.location.pathname;
        var earliest = -1;
        ['/admin/', '/s/', '/api/'].forEach(function(marker) {
            var idx = path.indexOf(marker);
            if (idx !== -1 && (earliest === -1 || idx < earliest)) {
                earliest = idx;
            }
        });
        return earliest === -1
            ? window.location.origin
            : window.location.origin + path.substring(0, earliest);
    }

    function exportBootstrapUrl(mediaId) {
        return getBasePath() + '/exelearning/export?media_id=' + encodeURIComponent(mediaId);
    }

    function settleIframe(state, ready, error) {
        if (state.timer !== null) {
            clearTimeout(state.timer);
            state.timer = null;
        }
        if (state.readyHandler) {
            window.removeEventListener('message', state.readyHandler);
            state.readyHandler = null;
        }
        if (state.errorHandler) {
            state.el.removeEventListener('error', state.errorHandler);
            state.errorHandler = null;
        }
        if (ready) {
            if (state.settled) return;
            state.settled = true;
            state.ready = true;
            state.resolve(state);
            return;
        }
        // Never keep an unusable iframe cached: the next request must retry
        // with a fresh element and a fresh readiness promise. A ready iframe
        // also has to be removed when it is disposed later, so this part runs
        // even when the readiness promise already settled.
        state.disposed = true;
        if (iframeState === state) {
            iframeState = null;
        }
        if (state.el.parentNode) {
            state.el.parentNode.removeChild(state.el);
        }
        if (!state.settled) {
            state.settled = true;
            state.reject(error || new Error('export iframe failed'));
        }
    }

    function createIframe(mediaId) {
        var state = {
            el: document.createElement('iframe'),
            mediaId: mediaId,
            ready: false,
            settled: false,
            disposed: false,
            timer: null,
            readyHandler: null,
            errorHandler: null,
            resolve: null,
            reject: null,
            promise: null,
        };
        state.promise = new Promise(function(resolve, reject) {
            state.resolve = resolve;
            state.reject = reject;
        });
        // A dispose can reject before a caller has attached its handler.
        state.promise.catch(function() {});

        state.el.setAttribute('aria-hidden', 'true');
        state.el.setAttribute('tabindex', '-1');
        state.el.setAttribute('title', 'eXeLearning export worker');
        state.el.style.cssText = 'position:fixed;left:-9999px;top:-9999px;width:1px;height:1px;border:0;visibility:hidden;';
        state.el.src = exportBootstrapUrl(mediaId);

        state.readyHandler = function(event) {
            if (state.settled) return;
            if (event.source !== state.el.contentWindow) return;
            if (event.origin !== window.location.origin) return;
            var data = event.data || {};
            if (data.type === 'DOCUMENT_LOAD_ERROR' || (data.type === 'DOCUMENT_LOADED' && data.projectImported !== true)) {
                settleIframe(state, false, new Error('Project import failed'));
            } else if (data.type === 'DOCUMENT_LOADED') {
                settleIframe(state, true);
            }
        };
        state.errorHandler = function() {
            settleIframe(state, false, new Error('iframe failed to load'));
        };
        window.addEventListener('message', state.readyHandler);
        state.el.addEventListener('error', state.errorHandler);
        state.timer = setTimeout(function() {
            settleIframe(state, false, new Error('export iframe timeout'));
        }, 120000);
        document.body.appendChild(state.el);
        return state;
    }

    function ensureIframe(mediaId) {
        // Reuse the same readiness promise while the iframe is loading: two
        // downloads started together must wait for the same project import.
        if (iframeState && iframeState.mediaId === mediaId) {
            return iframeState.promise;
        }
        if (iframeState) {
            disposeIframe(cancellationError('Export iframe replaced'));
        }
        iframeState = createIframe(mediaId);
        return iframeState.promise;
    }

    function rejectPendingExports(reason) {
        Object.keys(pendingExports).forEach(function(requestId) {
            var pending = pendingExports[requestId];
            delete pendingExports[requestId];
            if (pending.timer !== null) {
                clearTimeout(pending.timer);
                pending.timer = null;
            }
            pending.reject(reason);
        });
    }

    function disposeIframe(reason) {
        if (disposeTimer) {
            clearTimeout(disposeTimer);
            disposeTimer = null;
        }
        var state = iframeState;
        iframeState = null;
        if (state) {
            settleIframe(state, false, reason || cancellationError('Export iframe disposed'));
        }
        rejectPendingExports(reason || cancellationError('Export iframe disposed'));
    }

    function scheduleDispose() {
        if (disposeTimer) {
            clearTimeout(disposeTimer);
        }
        disposeTimer = setTimeout(function() {
            disposeTimer = null;
            // An idle timer must never abort an export that is still running
            // or an iframe that is still being prepared.
            if (activeOperations > 0 || Object.keys(pendingExports).length > 0) {
                return;
            }
            disposeIframe(cancellationError('Export iframe idle timeout'));
        }, 60000);
    }

    window.addEventListener('message', function(event) {
        var state = iframeState;
        if (!state || event.source !== state.el.contentWindow) return;
        // The export iframe is same-origin. A message from another origin is
        // never a valid export response, even if the request id matches.
        if (event.origin !== window.location.origin) return;

        var data = event.data || {};
        var requestId = data.requestId;
        if (!requestId || !pendingExports[requestId]) return;
        var pending = pendingExports[requestId];

        if (data.type === 'EXPORT_FILE') {
            if (!isExportBytes(data.bytes)) {
                delete pendingExports[requestId];
                if (pending.timer !== null) clearTimeout(pending.timer);
                pending.reject(new Error('Malformed export response'));
                return;
            }
            delete pendingExports[requestId];
            if (pending.timer !== null) clearTimeout(pending.timer);
            pending.resolve({ bytes: data.bytes, filename: data.filename, mimeType: data.mimeType });
            return;
        }
        if (data.type === 'REQUEST_EXPORT_ERROR') {
            delete pendingExports[requestId];
            if (pending.timer !== null) clearTimeout(pending.timer);
            pending.reject(new Error(data.error || 'Export failed'));
        }
        // Any other message type is unrelated: leave the request pending so
        // its own response or timeout can still settle it.
    });

    function isExportBytes(bytes) {
        // The bridge sends blob.arrayBuffer(). Compare the cross-realm tag
        // rather than using instanceof: in the Node VM tests the ArrayBuffer
        // is created in the test realm, and instanceof would reject it there
        // even though it is a real ArrayBuffer in the browser.
        return Object.prototype.toString.call(bytes) === '[object ArrayBuffer]';
    }

    function requestExport(format, state) {
        return new Promise(function(resolve, reject) {
            if (!state || state !== iframeState || !state.ready || state.disposed
                || !state.el.contentWindow) {
                reject(cancellationError('Export iframe is no longer current'));
                return;
            }
            var requestId = 'exe-' + (nextRequestId++);
            var pending = { resolve: resolve, reject: reject, timer: null };
            pending.timer = setTimeout(function() {
                if (pendingExports[requestId] !== pending) return;
                delete pendingExports[requestId];
                pending.timer = null;
                reject(new Error('Export timed out'));
            }, 120000);
            pendingExports[requestId] = pending;
            // The export iframe is same-origin; target it explicitly rather
            // than '*' so the request can never reach a cross-origin document.
            state.el.contentWindow.postMessage(
                { type: 'REQUEST_EXPORT', requestId: requestId, data: { format: format } },
                window.location.origin
            );
        });
    }

    function triggerDownload(blob, filename) {
        var url = URL.createObjectURL(blob);
        var link = document.createElement('a');
        link.href = url;
        link.download = filename;
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
        setTimeout(function() { URL.revokeObjectURL(url); }, 1000);
    }

    function linkDownload(url, filename) {
        var link = document.createElement('a');
        link.href = url;
        link.download = filename;
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
    }

    // Busy is a count, not a flag: overlapping downloads on the same
    // container must not let the first finisher clear the state of the last.
    function beginBusy(container) {
        if (!container) return;
        busyCounts.set(container, (busyCounts.get(container) || 0) + 1);
        container.setAttribute('data-busy', '1');
    }

    function endBusy(container) {
        if (!container) return;
        var remaining = (busyCounts.get(container) || 1) - 1;
        if (remaining > 0) {
            busyCounts.set(container, remaining);
            return;
        }
        busyCounts.delete(container);
        container.removeAttribute('data-busy');
    }

    /**
     * Download the original uploaded .elpx of a split-button container.
     *
     * @param {Element} container `.exelearning-download` root
     * @param {string} suffix filename suffix of the .elpx format
     * @returns {Promise<void>}
     */
    function downloadOriginalElpx(container, suffix) {
        var elpUrl = container.getAttribute('data-elp-url');
        if (!elpUrl) {
            return Promise.resolve();
        }
        var mediaId = parseInt(container.getAttribute('data-media-id'), 10);
        var slug = container.getAttribute('data-slug') || ('media-' + mediaId);
        var elpxName = slug + suffix;
        // The .elpx is the uploaded media itself — no editor/export needed.
        // Prefer fetch + blob over a plain `<a download>`: in the php-wasm
        // playground, uploads are served by a service worker that a
        // top-level download navigation bypasses (hitting the static host →
        // 404 "file not available"). A page fetch goes through that worker,
        // so the blob download works everywhere; fall back to a direct link
        // if fetch is unavailable or fails.
        if (typeof window.fetch !== 'function') {
            linkDownload(elpUrl, elpxName);
            return Promise.resolve();
        }
        beginBusy(container);
        return window.fetch(elpUrl, { credentials: 'same-origin' })
            .then(function(resp) {
                if (!resp.ok) {
                    throw new Error('HTTP ' + resp.status);
                }
                return resp.blob();
            })
            .then(function(blob) {
                triggerDownload(blob, elpxName);
            })
            .catch(function() {
                // Last resort: let the browser try the direct media URL.
                linkDownload(elpUrl, elpxName);
            })
            .finally(function() {
                endBusy(container);
            });
    }

    /**
     * Point the package's own "Download .elpx" button at the original upload.
     *
     * The download-source-file iDevice's inline onclick calls the content's
     * global downloadElpx(), which refetches every file of the package and
     * rebuilds the ZIP in the browser. That is slow and memory-hungry, drops
     * content.xml in packages exported before eXeLearning #2196, and hangs at
     * "Processing... 100%" under the content CSP in versions without the
     * worker fallback (exelearning/exelearning#2488). The original .elpx is
     * the same project and the toolbar already offers it, so serve that.
     *
     * Only while the .elpx format is offered in this viewer's toolbar, and
     * only while the viewer iframe is same-origin (see ExeLearningRenderer).
     * With an opaque-origin sandbox the access throws and the package keeps
     * its own download.
     *
     * @param {HTMLIFrameElement} frame
     */
    function routeContentDownload(frame) {
        if (!frame || frame.tagName !== 'IFRAME' || !frame.classList.contains('exelearning-iframe')) {
            return;
        }
        var viewer = frame.closest('.exelearning-viewer');
        var container = viewer && viewer.querySelector('.exelearning-download[data-elp-url]');
        var elpxItem = container
            && container.querySelector('[data-format="elpx"]:not(.exelearning-download__item--disabled)');
        if (!elpxItem) {
            return;
        }
        var suffix = elpxItem.getAttribute('data-suffix') || '.elpx';
        try {
            var win = frame.contentWindow;
            if (!win || typeof win.downloadElpx !== 'function') {
                return;
            }
            win.downloadElpx = function() {
                return downloadOriginalElpx(container, suffix);
            };
        } catch (e) {
            // Cross-origin frame: leave the package's own download in place.
        }
    }

    function showStatus(container, message) {
        var existing = container.querySelector('.exelearning-download__status');
        if (!message) {
            if (existing) existing.remove();
            return;
        }
        if (!existing) {
            existing = document.createElement('span');
            existing.className = 'exelearning-download__status';
            container.appendChild(existing);
        }
        existing.textContent = message;
    }

    function showTransientStatus(container, message) {
        var previous = statusTimers.get(container);
        if (previous) {
            clearTimeout(previous);
        }
        showStatus(container, message);
        statusTimers.set(container, setTimeout(function() {
            statusTimers.delete(container);
            showStatus(container, '');
        }, 4000));
    }

    function closeAllMenus() {
        var open = document.querySelectorAll('.exelearning-download__menu[data-open="1"]');
        open.forEach(function(menu) {
            menu.hidden = true;
            menu.removeAttribute('data-open');
            var toggle = menu.parentNode && menu.parentNode.querySelector('.exelearning-download__toggle');
            if (toggle) toggle.setAttribute('aria-expanded', 'false');
        });
    }

    function onClick(event) {
        var target = event.target.closest('[data-format]');
        var toggle = event.target.closest('.exelearning-download__toggle');
        var container = event.target.closest('.exelearning-download');

        if (toggle && container) {
            event.preventDefault();
            var menu = container.querySelector('.exelearning-download__menu');
            if (!menu) return;
            var isOpen = menu.getAttribute('data-open') === '1';
            closeAllMenus();
            if (!isOpen) {
                menu.hidden = false;
                menu.setAttribute('data-open', '1');
                toggle.setAttribute('aria-expanded', 'true');
            }
            return;
        }

        if (!target || !container) {
            closeAllMenus();
            return;
        }

        // Delegated clicks can land on a nested element of a disabled item,
        // so test the closest disabled ancestor rather than the target only.
        if (target.closest('.exelearning-download__item--disabled')) {
            event.preventDefault();
            closeAllMenus();
            return;
        }

        var format = target.getAttribute('data-format');
        var suffix = target.getAttribute('data-suffix') || '';
        var mediaId = parseInt(container.getAttribute('data-media-id'), 10);
        var slug = container.getAttribute('data-slug') || ('media-' + mediaId);
        closeAllMenus();

        if (format === 'elpx') {
            event.preventDefault();
            downloadOriginalElpx(container, suffix);
            return;
        }

        event.preventDefault();
        if (!mediaId) {
            console.error('[omeka-exe-download] Missing media id');
            return;
        }

        // A new export owns the iframe again: cancel a pending idle disposal.
        if (disposeTimer) {
            clearTimeout(disposeTimer);
            disposeTimer = null;
        }
        activeOperations++;
        beginBusy(container);

        var preparation;
        try {
            preparation = ensureIframe(mediaId);
        } catch (error) {
            preparation = Promise.reject(error);
        }
        preparation
            .then(function(state) { return requestExport(format, state); })
            .then(function(result) {
                var mime = result.mimeType;
                if (!mime || mime === 'application/octet-stream') {
                    mime = format === 'epub3' ? 'application/epub+zip' : 'application/zip';
                }
                var blob = new Blob([result.bytes], { type: mime });
                triggerDownload(blob, slug + suffix);
            })
            .catch(function(err) {
                // A request superseded by another media is expected noise.
                if (err && err.cancelled) {
                    return;
                }
                console.error('[omeka-exe-download]', err);
                showTransientStatus(
                    container,
                    (window.OMEKA_EXE_DOWNLOAD_I18N && window.OMEKA_EXE_DOWNLOAD_I18N.failed)
                        || 'Download failed. Please try again.'
                );
            })
            .finally(function() {
                activeOperations--;
                endBusy(container);
                if (!container.querySelector('.exelearning-download__status')) {
                    showStatus(container, '');
                }
                scheduleDispose();
            });
    }

    function init() {
        // Frames that finished loading before this ran (every page the viewer
        // navigates to later is caught by the capturing load listener below).
        document.querySelectorAll('iframe.exelearning-iframe').forEach(routeContentDownload);
        document.addEventListener('click', onClick);
        document.addEventListener('keydown', function(e) {
            if (e.key === 'Escape') closeAllMenus();
        });
    }

    // `load` does not bubble, but it is dispatched through the capture phase,
    // so one listener sees every viewer iframe, including later navigations.
    document.addEventListener('load', function(event) {
        routeContentDownload(event.target);
    }, true);

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', init);
    } else {
        init();
    }
})();
