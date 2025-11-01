/**
 * Validation Store Factory
 * ========================
 * 
 * Factory for creating and managing validation store instances.
 * Provides centralized configuration and dependency injection for different storage backends.
 * 
 * Supported Stores:
 * ----------------
 * - **local**: Local filesystem JSON storage (LocalValidationStore)
 * 
 * Configuration:
 * -------------
 * Stores are configured through environment variables and config files:
 * 
 * ```javascript
 * const factory = new ValidationStoreFactory();
 * 
 * // Create local store
 * const localStore = await factory.create('local');
 * 
 * // Create with custom config
 * const customStore = await factory.create('local', {
 *   resultsDir: './custom-results'
 * });
 * ```
 * 
 * Environment Configuration:
 * -------------------------
 * - METADATA_STORE_TYPE: Default store type ('local')
 * - METADATA_STORE_CONFIG: JSON config for store-specific settings
 * 
 * @class ValidationStoreFactory
 */

const LocalValidationStore = require('./local_validation_store');
const config = require('../config');

class ValidationStoreFactory {
    constructor() {
        this.stores = new Map(); // Cache for store instances
        this.defaultType = config.store.type;
        this.logger = require('../utils/logger');
    }

    /**
     * Create validation store instance
     * @param {string} type - Store type ('local')
     * @param {Object} storeConfig - Store-specific configuration
     * @returns {Promise<ValidationStoreInterface>} Initialized store instance
     */
    async create(type = null, storeConfig = {}) {
        const storeType = type || this.defaultType;
        const cacheKey = this.getCacheKey(storeType, storeConfig);
        
        // Return cached instance if available
        if (this.stores.has(cacheKey)) {
            return this.stores.get(cacheKey);
        }
        
        // Create new store instance
        let store = null;
        
        switch (storeType.toLowerCase()) {
            case 'local':
                store = await this.createLocalStore(storeConfig);
                break;
                                
            default:
                throw new Error(`Unsupported validation store type: ${storeType}. Only 'local' is supported.`);
        }
        
        // Initialize store
        await store.initialize();
        
        // Cache store instance
        this.stores.set(cacheKey, store);
        
        this.logger.debug(`✅ Created and cached ${storeType} validation store`);
        return store;
    }

    /**
     * Create local validation store
     * @private
     */
    async createLocalStore(storeConfig = {}) {
        // LocalValidationStore now handles directory resolution internally
        return new LocalValidationStore(storeConfig);
    }

    /**
     * Get default handler instance
     * @returns {Promise<ValidationStoreInterface>} Default store
     */
    async getDefault() {
        return await this.create();
    }

    /**
     * Create handler for validation context
     * @param {ValidationContext} context - Validation context
     * @returns {Promise<ValidationStoreInterface>} Appropriate store for context
     */
    async createForContext(context) {
        return await this.create('local');
    }

    /**
     * List available handler types
     * @returns {string[]} Array of supported handler types
     */
    getAvailableTypes() {
        return ['local'];
    }

    /**
     * Check if handler type is supported
     * @param {string} type - Handler type to check
     * @returns {boolean} True if supported
     */
    isSupported(type) {
        return this.getAvailableTypes().includes(type.toLowerCase());
    }

    /**
     * Clear handler cache
     */
    clearCache() {
        this.handlers.clear();
        console.log('🧹 Cleared metadata handler cache');
    }

    /**
     * Cleanup all cached handlers
     */
    async cleanup() {
        console.log('🧹 Cleaning up metadata handlers...');
        
        for (const [cacheKey, handler] of this.handlers) {
            try {
                await handler.cleanup();
            } catch (error) {
                console.warn(`⚠️ Failed to cleanup handler ${cacheKey}:`, error.message);
            }
        }
        
        this.clearCache();
        console.log('✅ All metadata handlers cleaned up');
    }

    /**
     * Get handler information
     * @param {string} type - Handler type
     * @returns {Object} Handler information
     */
    getHandlerInfo(type) {
        const info = {
            local: {
                name: 'Local Filesystem Handler',
                description: 'Stores metadata as JSON files in Results directory',
                features: ['Offline operation', 'Git-friendly', 'Direct file access', 'Fast operations'],
                requirements: ['File system access'],
                offline: true
            }
        };
        
        return info[type.toLowerCase()] || null;
    }

    /**
     * Get cache key for handler instance
     * @private
     */
    getCacheKey(type, config) {
        // Create cache key based on type and important config values
        const configHash = require('crypto')
            .createHash('md5')
            .update(JSON.stringify(config))
            .digest('hex')
            .substring(0, 8);
        
        return `${type}_${configHash}`;
    }

    /**
     * Test store connection/availability
     * @param {string} type - Store type to test
     * @param {Object} storeConfig - Store configuration
     * @returns {Promise<Object>} Test result with success status and details
     */
    async testStore(type, storeConfig = {}) {
        try {
            console.log(`🔍 Testing ${type} validation store...`);
            
            // Create store without caching
            let store = null;
            switch (type.toLowerCase()) {
                case 'local':
                    store = await this.createLocalStore(storeConfig);
                    break;
                default:
                    throw new Error(`Unsupported store type: ${type}. Only 'local' is supported.`);
            }
            
            // Test initialization
            await store.initialize();
            
            // Test basic operations
            const testMetadata = {
                workloadName: 'Test.Workload',
                validationId: 'test_' + Date.now(),
                stage: 'PUBLIC_PREVIEW'
            };
            
            // Create test entry
            await store.create(testMetadata);
            
            // Read it back
            const retrieved = await store.getById(testMetadata.validationId);
            
            // Clean up test entry
            await store.delete(testMetadata.validationId);
            
            if (!retrieved) {
                throw new Error('Failed to retrieve test metadata');
            }
            
            // Cleanup test store
            await store.cleanup();
            
            console.log(`✅ ${type} store test successful`);
            return {
                success: true,
                type: type,
                message: 'Store test completed successfully'
            };
        } catch (error) {
            console.error(`❌ ${type} store test failed:`, error.message);
            return {
                success: false,
                type: type,
                error: error.message
            };
        }
    }

    /**
     * Get factory configuration summary
     * @returns {Object} Configuration summary
     */
    getConfigSummary() {
        return {
            defaultType: this.defaultType,
            cachedStores: this.stores.size,
            availableTypes: this.getAvailableTypes(),
            environment: {
                METADATA_STORE_TYPE: process.env.METADATA_STORE_TYPE || 'not set',
                METADATA_STORE_CONFIG: process.env.METADATA_STORE_CONFIG || 'not set'
            }
        };
    }
}

// Export singleton instance
module.exports = ValidationStoreFactory;