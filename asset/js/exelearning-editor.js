/**
 * eXeLearning Editor Modal Handler for Omeka S
 *
 * Opens the editor page in a fullscreen modal for editing .elpx files.
 */
import { EmbeddingClient } from './EmbeddingClient.js';

(function() {

    var ExeLearningEditor = {
        modal: null,
        iframe: null,
        client: null,
        saveConfig: null,
        saveBtn: null,
        closeBtn: null,
        loadingModal: null,
        currentMediaId: null,
        isOpen: false,
        isSaving: false,
        hasUnsavedChanges: false,

        /**
         * Initialize the editor.
         */
        init: function() {
            this.bindEvents();
        },

        /**
         * Build the modal on first use. The edit button can appear on any
         * page that renders the media (admin or public), so the markup lives
         * here rather than in a page-specific template.
         */
        ensureModal: function() {
            if (this.modal) {
                return;
            }
            var self = this;
            var i18n = window.exelearningEditorI18n || {};

            var modal = document.createElement('div');
            modal.id = 'exelearning-editor-modal';
            modal.className = 'exelearning-editor-modal';

            var header = document.createElement('div');
            header.className = 'exelearning-editor-header';

            var title = document.createElement('div');
            title.className = 'exelearning-editor-title';
            var icon = document.createElement('span');
            icon.className = 'icon';
            icon.setAttribute('aria-hidden', 'true');
            icon.textContent = '\u270E';
            var titleText = document.createElement('span');
            titleText.textContent = i18n.title || 'Edit eXeLearning File';
            title.appendChild(icon);
            title.appendChild(titleText);

            var actions = document.createElement('div');
            actions.className = 'exelearning-editor-actions';
            var saveBtn = document.createElement('button');
            saveBtn.type = 'button';
            saveBtn.id = 'exelearning-editor-save';
            saveBtn.className = 'button button-primary';
            var closeBtn = document.createElement('button');
            closeBtn.type = 'button';
            closeBtn.id = 'exelearning-editor-close';
            closeBtn.className = 'button button-secondary';
            closeBtn.textContent = i18n.close || 'Close';
            actions.appendChild(saveBtn);
            actions.appendChild(closeBtn);

            header.appendChild(title);
            header.appendChild(actions);
            modal.appendChild(header);
            document.body.appendChild(modal);

            this.modal = modal;
            this.saveBtn = saveBtn;
            this.closeBtn = closeBtn;

            saveBtn.addEventListener('click', function() { self.requestSave(); });
            closeBtn.addEventListener('click', function() { self.close(); });

            // Start save button as disabled (enabled on DOCUMENT_LOADED)
            saveBtn.disabled = true;
            this.updateSaveButtonContent(false);
        },

        /**
         * Bind page-wide event handlers.
         */
        bindEvents: function() {
            var self = this;

            document.addEventListener('keydown', function(e) {
                if (e.key === 'Escape' && self.isOpen) {
                    self.close();
                }
            });
        },

        /**
         * Update save button content with icon.
         *
         * @param {boolean} saving Whether save is in progress.
         */
        updateSaveButtonContent: function(saving) {
            if (!this.saveBtn) {
                return;
            }
            var i18n = window.exelearningEditorI18n || {};
            var label = saving
                ? (i18n.saving || 'Saving...')
                : (i18n.saveButton || 'Save to Omeka');
            this.saveBtn.innerHTML =
                '<span class="o-icon-upload" aria-hidden="true"></span> ' + label;
        },

        async requestSave() {
            const client = this.client;
            const config = this.saveConfig;
            if (this.isSaving || !client || !config || this.saveBtn.disabled) return;

            this.setSavingState(true);
            let phase = 'export';
            try {
                const project = await client.requestSave();
                if (client !== this.client) return;
                // PHP-WASM may not populate $_FILES for multipart uploads.
                phase = 'write';
                const response = await fetch(config.saveEndpoint, {
                    method: 'POST',
                    mode: 'same-origin',
                    credentials: 'same-origin',
                    headers: { 'Content-Type': 'application/octet-stream', 'X-CSRF-Token': config.csrfToken },
                    body: project.bytes,
                });
                const result = await response.json();
                if (client !== this.client) return;
                if (!response.ok || result?.success !== true) {
                    this.hasUnsavedChanges = true;
                    this.setSavingState(false);
                    this.showLoadingError(result?.message || 'Save failed');
                    return;
                }
                phase = 'confirm';
                this.onSaveComplete(result);
                const clean = await project.confirm();
                if (client !== this.client) return;
                this.hasUnsavedChanges = !clean;
                this.setSavingState(false);
                if (clean) this.close();
            } catch (error) {
                if (client !== this.client) return;
                this.hasUnsavedChanges = true;
                this.setSavingState(false);
                const i18n = window.exelearningEditorI18n || {};
                if (phase === 'confirm') this.showLoadingError(i18n.saved || 'Saved successfully');
                else if (phase === 'write') this.showLoadingError(i18n.error || 'Error');
                else this.showLoadingError(error.message);
            }
        },

        /**
         * Create the loading modal element.
         */
        createLoadingModal: function() {
            if (this.loadingModal) {
                return;
            }
            var i18n = window.exelearningEditorI18n || {};
            var savingText = i18n.saving || 'Saving...';
            var waitText = i18n.savingWait || 'Please wait while the file is being saved.';
            var closeText = i18n.close || 'Close';

            var div = document.createElement('div');
            div.className = 'exelearning-loading-modal';
            div.id = 'exelearning-loading-modal';
            div.tabIndex = -1;
            div.setAttribute('role', 'status');
            div.innerHTML =
                '<div class="exelearning-loading-modal__content">' +
                    '<div class="exelearning-loading-modal__spinner"></div>' +
                    '<h3 class="exelearning-loading-modal__title">' + savingText + '</h3>' +
                    '<p class="exelearning-loading-modal__message">' + waitText + '</p>' +
                    '<div class="exelearning-loading-modal__error">' +
                        '<p class="exelearning-loading-modal__error-text"></p>' +
                        '<button type="button" class="button exelearning-loading-modal__close">' + closeText + '</button>' +
                    '</div>' +
                '</div>';
            document.body.appendChild(div);
            this.loadingModal = div;

            var self = this;
            div.querySelector('.exelearning-loading-modal__close').addEventListener('click', function() {
                self.hideLoadingModal();
            });
        },

        /**
         * Show the loading modal.
         */
        showLoadingModal: function() {
            this.createLoadingModal();
            this.loadingModal.classList.remove('is-error');
            this.loadingModal.classList.add('is-visible');
            this.loadingModal.focus();
        },

        /**
         * Hide the loading modal.
         */
        hideLoadingModal: function() {
            if (this.loadingModal) {
                this.loadingModal.classList.remove('is-visible', 'is-error');
            }
        },

        /**
         * Remove the loading modal from DOM.
         */
        removeLoadingModal: function() {
            if (this.loadingModal) {
                this.loadingModal.remove();
                this.loadingModal = null;
            }
        },

        /**
         * Show error in the loading modal.
         *
         * @param {string} message The error message.
         */
        showLoadingError: function(message) {
            this.createLoadingModal();
            this.loadingModal.classList.add('is-error', 'is-visible');
            var errorText = this.loadingModal.querySelector('.exelearning-loading-modal__error-text');
            if (errorText) {
                errorText.textContent = message;
            }
            this.loadingModal.querySelector('.exelearning-loading-modal__close').focus();
        },

        /**
         * Set saving state and update button.
         *
         * @param {boolean} saving Whether save is in progress.
         */
        setSavingState: function(saving) {
            this.isSaving = saving;
            if (this.iframe) {
                this.iframe.inert = saving;
            }
            if (this.saveBtn) {
                this.saveBtn.disabled = saving;
                this.updateSaveButtonContent(saving);
            }
            if (saving) {
                this.showLoadingModal();
            } else {
                this.hideLoadingModal();
            }
        },

        /**
         * Open the editor modal.
         *
         * @param {number} mediaId The media ID.
         * @param {string} editorUrl The editor URL.
         */
        async open(mediaId, editorUrl) {
            if (!mediaId || !editorUrl) {
                console.error('ExeLearningEditor: Missing mediaId or editorUrl');
                return;
            }

            if (this.isOpen) return;
            this.currentMediaId = mediaId;
            this.hasUnsavedChanges = false;
            this.ensureModal();

            // Recreate iframe if it was destroyed by a previous close/save
            if (!this.iframe) {
                var iframe = document.createElement('iframe');
                iframe.id = 'exelearning-editor-iframe';
                iframe.className = 'exelearning-editor-iframe';
                this.modal.appendChild(iframe);
                this.iframe = iframe;
            }

            this.modal.style.display = 'flex';
            this.isOpen = true;
            this.saveBtn.disabled = true;
            const client = new EmbeddingClient(this.iframe);
            this.client = client;
            client.onMessage(data => this.handleMessage(data));
            const loading = client.ready('DOCUMENT_LOADED');
            this.iframe.src = editorUrl;
            document.body.classList.add('exelearning-editor-open');

            const data = await loading.catch(() => null);
            if (client !== this.client) return;
            if (data?.projectImported !== true || !this.saveConfig) {
                this.showLoadingError(window.exelearningEditorI18n?.errorLoading || 'Error loading project');
                return;
            }
            this.saveBtn.disabled = false;
            this.hasUnsavedChanges = data.isDirty === true;
        },

        /**
         * Close the editor modal.
         */
        close: function() {
            if (!this.isOpen) {
                return;
            }

            // Check for unsaved changes
            if (this.hasUnsavedChanges) {
                var i18n = window.exelearningEditorI18n || {};
                var message = i18n.unsavedChanges ||
                    'You have unsaved changes. Are you sure you want to close?';
                if (!window.confirm(message)) {
                    return;
                }
            }

            this.client.destroy();
            this.client = null;
            this.saveConfig = null;
            this.setSavingState(false);
            this.removeLoadingModal();
            this.destroyIframe();

            // Hide modal
            if (this.modal) {
                this.modal.style.display = 'none';
            }
            this.isOpen = false;
            this.hasUnsavedChanges = false;

            // Remove body class
            document.body.classList.remove('exelearning-editor-open');

            // Reset state
            this.currentMediaId = null;
        },

        // EmbeddingClient verifies both the active frame and its exact origin.
        handleMessage: function(data) {
            switch (data.type) {
                case 'omeka-save-config':
                    if (!this.saveConfig && data.mediaId === this.currentMediaId && data.csrfToken &&
                        typeof data.saveEndpoint === 'string' &&
                        data.saveEndpoint.startsWith(window.location.origin + '/') &&
                        data.saveEndpoint.endsWith('/api/exelearning/save/' + this.currentMediaId)) {
                        this.saveConfig = data;
                    }
                    break;
                case 'EXELEARNING_READY':
                    this.saveBtn.disabled = true;
                    this.client.configure({});
                    break;
                case 'REQUEST_SAVE':
                    this.requestSave();
                    break;
                case 'exelearning-close':
                    this.close();
                    break;
                case 'EXELEARNING_EVENT':
                    if (data.event === 'PROJECT_DIRTY') this.hasUnsavedChanges = true;
                    break;
            }
        },

        /**
         * Destroy the iframe to prevent beforeunload dialogs.
         */
        destroyIframe: function() {
            if (!this.iframe) {
                return;
            }
            try {
                // Remove beforeunload handlers from the iframe's window
                this.iframe.contentWindow.onbeforeunload = null;
            } catch (e) {
                // Cross-origin or already detached
            }
            // Remove the iframe from DOM entirely - this prevents
            // any addEventListener('beforeunload') handlers from firing
            this.iframe.remove();
            this.iframe = null;
        },

        /**
         * Handle save complete.
         *
         * @param {object} data The message data.
         */
        onSaveComplete: function(data) {
            // Save replaces the extraction hash. Refresh every copy of this media,
            // including detached links, and preserve the Playground scope.
            if (data.contentPath) {
                var base = window.exelearningContentBase || window.location.origin;
                var viewer = '.exelearning-viewer[data-media-id="' + Number(this.currentMediaId) + '"]';
                document.querySelectorAll(viewer + ' [data-exe-content-path]').forEach(function(el) {
                    var path = data.contentPath;
                    if (el.tagName === 'A') {
                        path = path.replace(/\/content\/([a-f0-9]{40})\/index\.html/, '/viewer/$1');
                    }
                    var query = el.getAttribute('data-exe-content-path').split('?')[1];
                    if (query) path += '?' + query;
                    el.setAttribute('data-exe-content-path', path);
                    if (el.dataset?.exePlayground) {
                        el.dispatchEvent(new Event('exelearning-reload'));
                    } else {
                        el[el.tagName === 'IFRAME' ? 'src' : 'href'] = base + path;
                    }
                });
            }
        }
    };

    // Initialize on DOM ready
    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', function() {
            ExeLearningEditor.init();
        });
    } else {
        ExeLearningEditor.init();
    }

    // Expose globally
    window.ExeLearningEditor = ExeLearningEditor;

})();
