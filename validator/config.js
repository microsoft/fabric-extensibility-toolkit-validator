/**
 * Configuration Module
 * 
 * Centralized configuration management for the validation system.
 * Loads settings from environment variables with sensible defaults.
 * 
 * Usage:
 *   const config = require('./config');
 */

require('dotenv').config();

/**
 * Parse boolean environment variable
 * @param {string} value - Environment variable value
 * @param {boolean} defaultValue - Default value if not set
 * @returns {boolean}
 */
function parseBoolean(value, defaultValue) {
    if (value === undefined || value === null || value === '') {
        return defaultValue;
    }
    return value.toLowerCase() === 'true' || value === '1';
}

/**
 * Parse integer environment variable
 * @param {string} value - Environment variable value
 * @param {number} defaultValue - Default value if not set
 * @returns {number}
 */
function parseInteger(value, defaultValue) {
    if (value === undefined || value === null || value === '') {
        return defaultValue;
    }
    const parsed = parseInt(value, 10);
    return isNaN(parsed) ? defaultValue : parsed;
}

/**
 * Configuration object with all settings
 */
const config = {
    // ====================  STORE  ====================
    store: {
        type: process.env.METADATA_STORE_TYPE || 'local', 
        local : {
            resultsDir: process.env.METADATA_RESULT_DIR || process.env.RESULTS_DIR || 'Results',
        }
    },

    // ==================== VALIDATION ====================
    validation: {
        defaultStage: process.env.DEFAULT_VALIDATION_STAGE || 'Preview',
        skipInteractiveTestsDefault: parseBoolean(process.env.SKIP_INTERACTIVE_TESTS_DEFAULT, false),
        skipPassedTestsDefault: parseBoolean(process.env.SKIP_PASSED_TESTS_DEFAULT, true),
        fabricTenantId: process.env.FABRIC_TENANT || ''
    },

    // ==================== BROWSER AUTOMATION ====================
    browser: {
        debugPort: parseInteger(process.env.BROWSER_DEBUG_PORT, 9222),
        timeout: parseInteger(process.env.BROWSER_TIMEOUT, 60000), // Increased from 30s to 60s
        fabricBaseUrl: process.env.FABRIC_BASE_URL || 'https://app.fabric.microsoft.com/'
    },

    // ==================== FILE PATHS ====================
    paths: {
        resultsDir: process.env.RESULTS_DIR || 'Results',
        specificationsDir: process.env.SPECIFICATIONS_DIR || './validator/_spec/',
    },


    // ==================== DEBUGGING ====================
    debug: {
        enabled: parseBoolean(process.env.DEBUG, false),
        verbose: parseBoolean(process.env.VERBOSE, false)
    },

    // ==================== MANIFEST DOWNLOAD ====================
    manifest: {
        downloadTimeout: parseInteger(process.env.MANIFEST_DOWNLOAD_TIMEOUT, 60000), // Increased from 30s to 60s
        networkWaitTime: parseInteger(process.env.NETWORK_WAIT_TIME, 8000), // Increased from 5s to 8s
        discoverTimeout: parseInteger(process.env.DISCOVER_TIMEOUT, 45000) // New configurable discover timeout
    },

    // ==================== REPORTS ====================
    reports: {
        generateHtml: parseBoolean(process.env.GENERATE_HTML_REPORTS, true),
        generatePdf: parseBoolean(process.env.GENERATE_PDF_REPORTS, false),
        documentationLinks: {
            workload: 'https://learn.microsoft.com/fabric/extensibility-toolkit/publishing-requirements-workload',
            item: 'https://learn.microsoft.com/fabric/extensibility-toolkit/publishing-requirements-item'
        }
    },

};

/**
 * Get configuration value by dot-notation path
 * @param {string} path - Dot-notation path (e.g., 'ado.organization')
 * @returns {*} Configuration value
 */
config.get = function(path) {
    const parts = path.split('.');
    let value = config;
    for (const part of parts) {
        if (value[part] === undefined) {
            return undefined;
        }
        value = value[part];
    }
    return value;
};

/**
 * Check if running in debug mode
 * @returns {boolean}
 */
config.isDebug = function() {
    return this.debug.enabled;
};

/**
 * Check if running in verbose mode
 * @returns {boolean}
 */
config.isVerbose = function() {
    return this.debug.verbose;
};

/**
 * Print configuration summary (masks sensitive values)
 */
config.printSummary = function() {
    console.log('\n📋 Configuration Summary:');
    console.log(`   Default Stage: ${this.validation.defaultStage}`);
    console.log(`   Skip Interactive Tests: ${this.validation.skipInteractiveTestsDefault}`);
    console.log(`   Browser Debug Port: ${this.browser.debugPort}`);
    console.log(`   Fabric Base URL: ${this.browser.fabricBaseUrl}`);
    console.log(`   Generate HTML Reports: ${this.reports.generateHtml}`);
    console.log(`   Generate PDF Reports: ${this.reports.generatePdf}`);
    console.log(`   Debug Mode: ${this.debug.enabled}`);
};

module.exports = config;
