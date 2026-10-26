/**
 * ModuleTemplateStore - Runtime template bundle loader and cache
 * Provides primary lookup from bundled templates with fallback to individual fetches
 */

const CommonUtils = {
    getNodeId: (node) => {
        if (!node || typeof node.getAttribute !== "function") return null;
        return node.getAttribute(node.hasAttribute("del_id") ? "del_id" : "id") || null;
    },

    handleSelectionAndNode: (editor, node) => {
        const selection = IMPACT_SELECTION;
        if (IMPACT.USER_ENV_INFO.isSafari && selection.NODE) {
            return editor.document.getById(IMP_SAFARI.TARGET.closest("div").id);
        } else if (selection.NODE) {
            return selection.NODE.getAscendant({
                div: 1
            });
        }
        return node;
    },

    createParams: (action, id) => {
        const baseParams = {
            INSERT_MODE: (action === "open" || !id),
            EDIT_MODE: ((action === "edit" || action === "reorder") && !!id),
            FROM_QRY: (action == "query" && !!id)
        };
        return baseParams;
    },
};

const ModuleTemplateStore = {
    // Cache state
    _bundleLoaded: false,
    _bundleLoading: null,
    _templateCache: new Map(),

    /**
     * Normalize template path for consistent lookup
     * Handles: ./figures/template.html, figures/template.html, figures\\template.html
     */
    _normalizePath(templatePath) {
        if (!templatePath) return null;
        return templatePath
            // Windows slashes
            .replace(/\\/g, '/')
            // Remove leading ./
            .replace(/^\.\//, '');
    },

    _isViteDevelopment() {
        return typeof import.meta !== 'undefined' &&
            import.meta.env &&
            import.meta.env.DEV === true;
    },

    _bundleRoot() {
        return (typeof DOMAIN_ROOT !== 'undefined' ? DOMAIN_ROOT : '') +
            (typeof IS_LOCAL_HOST !== 'undefined' && IS_LOCAL_HOST ? '/dist' : '');
    },

    _bundleVersion() {
        return typeof iVersion !== 'undefined' ? iVersion : 'v5.00.25';
    },

    async _importTemplateMap(url) {
        // Keep Vite from rewriting a versioned public asset URL.
        return new Function('url', 'return import(url)')(url);
    },

    _cacheTemplateMap(templates) {
        if (!templates || typeof templates !== 'object' || Array.isArray(templates)) {
            return 0;
        }
        let count = 0;
        Object.entries(templates).forEach(([path, html]) => {
            const normalizedPath = this._normalizePath(path);
            if (!normalizedPath || typeof html !== 'string') return;
            this._templateCache.set(normalizedPath, html);
            count += 1;
        });
        return count;
    },

    async _loadImportedBundle(root, version) {
        const moduleUrl = `${root}/assets/${version}/modules/templates.js`;
        const module = await this._importTemplateMap(moduleUrl);
        const count = this._cacheTemplateMap(module.default || module.templates);
        if (count === 0) {
            throw new Error(`Template module exported no templates: ${moduleUrl}`);
        }
        console.log(`✅ Template module imported: ${count} templates`);
        return true;
    },

    async _loadHtmlBundle(root, version) {
        const timestamp = new Date().getTime();
        const bundleUrl = `${root}/assets/${version}/modules/templates.html?_=${timestamp}`;
        const response = await fetch(bundleUrl);
        if (!response.ok) {
            throw new Error(`Template HTML bundle unavailable (${response.status})`);
        }
        const parser = new DOMParser();
        const doc = parser.parseFromString(await response.text(), 'text/html');
        const templates = doc.querySelectorAll('template[data-template-path]');
        templates.forEach(template => {
            const path = template.getAttribute('data-template-path');
            const normalizedPath = this._normalizePath(path);
            if (normalizedPath) this._templateCache.set(normalizedPath, template.innerHTML);
        });
        if (templates.length === 0) {
            throw new Error(`Template HTML bundle contains no templates: ${bundleUrl}`);
        }
        console.info(`Template module unavailable; loaded HTML fallback: ${templates.length} templates`);
        return true;
    },

    /**
     * Load the template bundle once
     */
    async _loadBundle() {
        if (this._bundleLoaded) return true;
        if (this._bundleLoading) return this._bundleLoading;

        this._bundleLoading = (async () => {
            try {
                const root = this._bundleRoot();
                const version = this._bundleVersion();
                let importError = null;
                if (!this._isViteDevelopment()) {
                    try {
                        await this._loadImportedBundle(root, version);
                        this._bundleLoaded = true;
                        return true;
                    } catch (error) {
                        importError = error;
                    }
                }
                try {
                    await this._loadHtmlBundle(root, version);
                } catch (htmlError) {
                    if (importError) {
                        throw new Error(
                            `Template module import failed (${importError.message}); HTML fallback failed (${htmlError.message})`
                        );
                    }
                    throw htmlError;
                }
                this._bundleLoaded = true;
                return true;

            } catch (error) {
                console.warn('Failed to load template bundle:', error.message);
                return false;
            } finally {
                this._bundleLoading = null;
            }
        })();

        return this._bundleLoading;
    },

    /**
     * Get template HTML by path
     * @param {string} templatePath - Path like './figures/template.html'
     * @returns {Promise<string|null>} Template HTML or null if not found
     */
    async getTemplate(templatePath) {
        const normalizedPath = this._normalizePath(templatePath);

        // 1. Check cache first
        if (this._templateCache.has(normalizedPath)) {
            return this._templateCache.get(normalizedPath);
        }

        // 2. Try to load bundle and check again
        const bundleAvailable = await this._loadBundle();
        if (bundleAvailable && this._templateCache.has(normalizedPath)) {
            return this._templateCache.get(normalizedPath);
        }

        // 3. Return null to trigger fallback fetch
        return null;
    },

    /**
     * Check if template exists in bundle without fetching
     * @param {string} templatePath - Path like './figures/template.html'
     */
    hasTemplate(templatePath) {
        const normalizedPath = this._normalizePath(templatePath);
        return this._templateCache.has(normalizedPath);
    },

    /**
     * Preload the bundle early (call during app initialization)
     */
    preload() {
        this._loadBundle().then(() => {
            console.log('Template bundle preloaded');
        });
    }
};

export default ModuleTemplateStore;
export { ModuleTemplateStore, CommonUtils };

if (typeof window !== 'undefined') {
    window.ModuleTemplateStore = ModuleTemplateStore;
}

// Auto-preload when DOM is ready
if (typeof document !== 'undefined') {
    document.addEventListener('DOMContentLoaded', () => {
        setTimeout(() => {
            ModuleTemplateStore.preload();
        }, 100);
    });
}
