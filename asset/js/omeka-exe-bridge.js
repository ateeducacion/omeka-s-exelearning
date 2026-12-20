/** Save the imported project to Omeka. eXe handles the import and background exports. */
(function() {
    'use strict';

    var config = window.__OMEKA_EXE_CONFIG__;
    if (!config) {
        console.error('[Omeka-EXE Bridge] Configuration not found');
        return;
    }

    // Origins we trust for parent<->iframe messaging. The editor iframe is
    // embedded same-origin, so the parent origin equals our own; fall back to
    // it when the embedding config is absent. Used to (a) target every
    // postMessage to the real parent instead of '*' (so exported package bytes
    // never leak to a hostile framing origin) and (b) reject inbound messages
    // that do not come from the parent window at a trusted origin.
    var EMBED = window.__EXE_EMBEDDING_CONFIG__ || {};
    var TRUSTED_ORIGINS = (Array.isArray(EMBED.trustedOrigins) && EMBED.trustedOrigins.length)
        ? EMBED.trustedOrigins
        : [EMBED.parentOrigin || window.location.origin];
    var PARENT_ORIGIN = TRUSTED_ORIGINS[0] || window.location.origin;

    function isTrustedMessage(event) {
        return event.source === window.parent
            && TRUSTED_ORIGINS.indexOf(event.origin) !== -1;
    }

    if (config.exportOnly || !config.saveEndpoint) {
        return;
    }
    var saving = false;

    /**
     * Save project to Omeka-S
     */
    async function saveToOmeka() {
        var project = window.eXeLearning?.app?.project;
        if (saving || project?.embeddedProjectLoaded !== true) {
            return;
        }
        saving = true;
        if (window.parent !== window) {
            window.parent.postMessage({ type: 'exelearning-save-start' }, PARENT_ORIGIN);
        }

        try {
            var yjsBridge = project?._yjsBridge
                || window.YjsModules?.getBridge?.()
                || project?.bridge;

            if (!yjsBridge) {
                throw new Error('Project bridge not available');
            }

            // Export using quickExport or legacy createExporter
            var blob;
            if (window.SharedExporters?.quickExport) {
                var result = await window.SharedExporters.quickExport(
                    'elpx',
                    yjsBridge.documentManager,
                    null,
                    yjsBridge.resourceFetcher,
                    {},
                    yjsBridge.assetManager
                );
                if (!result.success || !result.data) {
                    throw new Error('Export failed');
                }
                blob = new Blob([result.data], { type: 'application/zip' });
            } else if (window.SharedExporters?.createExporter) {
                var exporter = window.SharedExporters.createExporter(
                    'elpx',
                    yjsBridge.documentManager,
                    yjsBridge.assetCache,
                    yjsBridge.resourceFetcher,
                    yjsBridge.assetManager
                );
                var exportResult = await exporter.export();
                if (!exportResult.success || !exportResult.data) {
                    throw new Error('Export failed');
                }
                blob = new Blob([exportResult.data], { type: 'application/zip' });
            } else {
                throw new Error('No exporter available');
            }
            if (!blob.size) {
                throw new Error('Empty export');
            }

            // Use raw binary body — this works in both standard PHP and php-wasm
            // (where multipart/FormData file uploads may not populate $_FILES).

            var saveHeaders = { 'Content-Type': 'application/octet-stream' };
            if (config.csrfToken) {
                saveHeaders['X-CSRF-Token'] = config.csrfToken;
            }

            var saveResponse = await fetch(config.saveEndpoint, {
                method: 'POST',
                credentials: 'same-origin',
                headers: saveHeaders,
                body: blob
            });

            var saveResult = await saveResponse.json();

            if (saveResponse.ok && saveResult.success) {
                showNotification('success', config.i18n?.saved || 'Saved successfully!');

                // Notify parent window
                if (window.parent !== window) {
                    window.parent.postMessage({
                        type: 'exelearning-save-complete',
                        mediaId: config.mediaId,
                        contentPath: saveResult.contentPath
                    }, PARENT_ORIGIN);
                }
            } else {
                throw new Error(saveResult.message || 'Save failed');
            }
        } catch (error) {
            console.error('[Omeka-EXE Bridge] Save failed:', error);
            showNotification('error', (config.i18n?.error || 'Error') + ': ' + error.message);

            // Notify parent window that save failed
            if (window.parent !== window) {
                window.parent.postMessage({ type: 'exelearning-save-error', message: error.message }, PARENT_ORIGIN);
            }
        } finally {
            saving = false;
        }
    }

    /**
     * Show notification to user
     */
    function showNotification(type, message) {
        var existing = document.getElementById('omeka-exe-notification');
        if (existing) {
            existing.remove();
        }

        var notification = document.createElement('div');
        notification.id = 'omeka-exe-notification';
        notification.className = 'omeka-exe-notification omeka-exe-notification--' + type;
        notification.textContent = message;
        document.body.appendChild(notification);

        setTimeout(function() {
            notification.classList.add('omeka-exe-notification--fade');
            setTimeout(function() { notification.remove(); }, 300);
        }, 3000);
    }

    document.addEventListener('keydown', function(event) {
        if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 's') {
            event.preventDefault();
            saveToOmeka();
        }
    });

    window.addEventListener('message', function(event) {
        if (isTrustedMessage(event) && event.data?.type === 'exelearning-request-save') {
            saveToOmeka();
        }
    });

    window.omekaExeBridge = { config: config, save: saveToOmeka };
})();
