/**
 * Browser Manager - Singleton
 * 
 * Centralized browser management for all validation tools.
 * Provides a single Edge browser instance with proper lifecycle management.
 * 
 * Features:
 * - Singleton pattern - only one browser instance
 * - Automatic cleanup on process exit
 * - Isolated user profile for validation
 * - DevTools Protocol support
 * - Shared between manifest downloader and validators
 */

const puppeteer = require('puppeteer');
const CDP = require('chrome-remote-interface');
const fs = require('fs').promises;
const path = require('path');
const { spawn, execSync } = require('child_process');
const ValidationContext = require('../orchestrators/validation_context');
const config = require('../config');
const logger = require('./logger');

class BrowserManager {
    constructor() {
        if (BrowserManager.instance) {
            return BrowserManager.instance;
        }

        this.browser = null;
        this.cdpClient = null;
        this.browserProcess = null;
        this.isConnected = false;
        this.debugPort = config.browser.debugPort;
        this.userDataDir = path.join(ValidationContext._getProjectDirectory(), 'browser-data');
        
        // Register cleanup handlers
        this._registerCleanupHandlers();
        
        BrowserManager.instance = this;
    }

    /**
     * Get or create browser instance
     * @param {Object} options - Browser options
     * @returns {Promise<Browser>} Puppeteer browser instance
     */
    async getBrowser(options = {}) {
        if (this.browser && this.isConnected) {
            return this.browser;
        }

        await this._initializeBrowser(options);
        return this.browser;
    }

    /**
     * Get CDP client for DevTools Protocol
     * @returns {Promise<CDPClient>} Chrome DevTools Protocol client
     */
    async getCDPClient() {
        if (this.cdpClient) {
            return this.cdpClient;
        }

        try {
            this.cdpClient = await CDP({ port: this.debugPort });
            return this.cdpClient;
        } catch (error) {
            // Ensure browser is running first
            await this.getBrowser();
            this.cdpClient = await CDP({ port: this.debugPort });
            return this.cdpClient;
        }
    }

    /**
     * Get or create a page for browser interaction
     * @returns {Promise<Page>} Puppeteer page instance
     */
    async getPage() {
        const browser = await this.getBrowser();
        const pages = await browser.pages();
        
        if (pages.length > 0) {
            // Return existing page and ensure good viewport
            const page = pages[0];
            await page.setViewport({ width: 1920, height: 1080 });
            return page;
        } else {
            // Create new page with optimal viewport for manual testing
            const page = await browser.newPage();
            await page.setViewport({ width: 1920, height: 1080 });
            return page;
        }
    }

    /**
     * Initialize browser instance
     * @private
     */
    async _initializeBrowser(options = {}) {
        const browserURL = `http://localhost:${this.debugPort}`;
        
        try {
            // Try connecting to existing browser first
            this.browser = await puppeteer.connect({
                browserURL,
                defaultViewport: null
            });
            this.isConnected = true;
            logger.browserInfo(`✅ Connected to existing browser on port ${this.debugPort}`);
            return;
        } catch (connectError) {
            logger.browserInfo(`🔄 No existing browser found, launching new instance...`);
        }

        // Launch new browser instance
        await this._launchNewBrowser(options);
    }

    /**
     * Launch new isolated browser instance
     * @private
     */
    async _launchNewBrowser(options = {}) {
        const os = require('os');
        const platform = os.platform();
        
        let browserPaths = [];
        let browserName = 'browser';
        
        if (platform === 'win32') {
            // Windows paths for Microsoft Edge
            browserPaths = [
                'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
                'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe'
            ];
            browserName = 'Microsoft Edge';
        } else if (platform === 'darwin') {
            // macOS paths for Microsoft Edge and Chrome as fallback
            browserPaths = [
                '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge',
                '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
                '/System/Applications/Safari.app/Contents/MacOS/Safari' // Safari as last resort
            ];
            browserName = 'Microsoft Edge, Chrome, or Safari';
        } else if (platform === 'linux') {
            // Linux paths for Edge and Chrome
            browserPaths = [
                '/usr/bin/microsoft-edge',
                '/usr/bin/microsoft-edge-stable',
                '/usr/bin/google-chrome',
                '/usr/bin/google-chrome-stable',
                '/usr/bin/chromium-browser'
            ];
            browserName = 'Microsoft Edge or Chrome';
        }

        let browserPath = browserPaths.find(p => {
            try {
                require('fs').accessSync(p);
                return true;
            } catch {
                return false;
            }
        });

        if (!browserPath) {
            throw new Error(`${browserName} not found at expected locations. Checked paths: ${browserPaths.join(', ')}`);
        }

        logger.browserInfo(`🌐 Launching isolated ${browserName} instance...`);
        logger.browserInfo(`   Port: ${this.debugPort}`);
        logger.browserInfo(`   Profile: ${this.userDataDir}`);
        logger.browserInfo(`   Executable: ${browserPath}`);

        try {
            // Platform-specific launch arguments
            let launchArgs = [
                '--no-first-run',
                '--no-default-browser-check',
                `--remote-debugging-port=${this.debugPort}`,
                '--window-size=1920,1080',
                '--start-maximized'
            ];

            // Add platform-specific arguments
            if (platform === 'darwin') {
                // macOS - keep it simple, no additional flags needed
            } else if (platform === 'linux') {
                // Linux specific arguments
                launchArgs.push(
                    '--no-sandbox',
                    '--disable-setuid-sandbox'
                );
            }

            // Use puppeteer to launch for better control
            this.browser = await puppeteer.launch({
                headless: options.headless || false,
                executablePath: browserPath,
                userDataDir: this.userDataDir,
                defaultViewport: null, // Let page control viewport
                args: launchArgs
            });

            this.isConnected = true;
            logger.browserInfo('✅ Browser launched successfully');

            // Navigate to Fabric if URL provided
            if (options.initialUrl) {
                const page = await this.browser.newPage();
                await page.goto(options.initialUrl);
                logger.browserInfo(`🎯 Navigated to: ${options.initialUrl}`);
            }

        } catch (launchError) {
            logger.browserError('❌ Failed to launch browser:', launchError.message);
            throw launchError;
        }
    }

    /**
     * Navigate to Fabric Workload Hub
     * @param {string} workloadName - Optional specific workload name
     * @returns {Promise<Page>} Puppeteer page
     */
    async navigateToFabric(workloadName = null) {
        const browser = await this.getBrowser();
        const page = await browser.newPage();
        
        let url = `${config.browser.fabricBaseUrl}workloadhub/my?experience=fabric-developer`;
        if (workloadName) {
            url = `${config.browser.fabricBaseUrl}workloadhub/detail/${workloadName}.Product?experience=fabric-developer`;
        }

        logger.browserInfo(`🎯 Navigating to: ${url}`);
        await page.goto(url, { waitUntil: 'networkidle0', timeout: 30000 });
        
        return page;
    }

    /**
     * Close browser and cleanup
     * @param {boolean} force - Force close without graceful shutdown
     */
    async close(force = false) {
        logger.browserInfo('🔄 Closing browser manager...');

        try {
            if (this.cdpClient) {
                await this.cdpClient.close();
                this.cdpClient = null;
            }
        } catch (error) {
            logger.browserWarn('⚠️ Error closing CDP client:', error.message);
        }

        try {
            if (this.browser) {
                // Get all pages and close them first
                const pages = await this.browser.pages();
                for (const page of pages) {
                    try {
                        await page.close();
                    } catch (error) {
                        // Ignore page close errors
                    }
                }
                
                // Close the browser
                await this.browser.close();
                this.browser = null;
            }
        } catch (error) {
            logger.browserWarn('⚠️ Error closing browser:', error.message);
        }

        this.isConnected = false;
        logger.browserInfo('✅ Browser manager closed');
        
        // If force close, exit the process
        if (force) {
            process.exit(0);
        }
    }

    /**
     * Register cleanup handlers for graceful shutdown
     * @private
     */
    _registerCleanupHandlers() {
        const cleanup = async (signal) => {
            logger.browserInfo(`\n⚡ Received ${signal}, cleaning up browser...`);
            await this.close(true); // Force close and exit
        };

        // Handle various exit scenarios
        process.on('SIGINT', () => cleanup('SIGINT'));   // Ctrl+C
        process.on('SIGTERM', () => cleanup('SIGTERM'));  // Termination signal
        
        // Handle uncaught exceptions
        process.on('uncaughtException', async (error) => {
            logger.browserError('❌ Uncaught exception:', error);
            await this.close(true);
        });

        process.on('unhandledRejection', async (reason, promise) => {
            logger.browserError('❌ Unhandled rejection at:', promise, 'reason:', reason);
            await this.close(true);
        });
        
        // Handle normal exit
        process.on('exit', () => {
            logger.browserInfo('🔄 Process exiting, browser should be closed...');
        });
    }

    /**
     * Reset singleton instance (for testing)
     * @static
     */
    static reset() {
        if (BrowserManager.instance) {
            BrowserManager.instance.close();
            BrowserManager.instance = null;
        }
    }
}

// Singleton instance
BrowserManager.instance = null;

module.exports = BrowserManager;