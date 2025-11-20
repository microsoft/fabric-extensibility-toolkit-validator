/**
 * Interactive Base Validator Module
 * ==================================
 * 
 * Base class for validators requiring browser interaction or user input.
 * Provides unified Puppeteer-based browser management and interactive prompts.
 * 
 * Architecture:
 * ------------
 * InteractiveBaseValidator (this class)
 *   ├─> ManualValidator - Human-in-the-loop UX testing with prompts
 *   ├─> UXValidator - Automated UX testing (CSS selectors, XPath, visual validation)
 *   └─> AttestationValidator - Document review and attestation verification
 * 
 * Key Features:
 * ------------
 * 1. **Unified Browser Management**: Single Puppeteer-based approach
 *    - Connect to existing Edge on port 9222 (preferred)
 *    - Launch new Edge with authentication persistence
 *    - Smart browser lifecycle (close if launched, disconnect if connected)
 * 
 * 2. **Browser State Management**:
 *    - URL caching (avoid unnecessary page reloads)
 *    - Iframe caching (reuse iframe references)
 *    - Connection validation (detect and recover from disconnects)
 *    - Frame detachment detection
 * 
 * 3. **Interactive Prompts**:
 *    - Standardized validation prompts (PASS/FAIL/WARNING/SKIP)
 *    - Keep-current-status option (re-validation support)
 *    - Test requirement display (REQUIRED/OPTIONAL badges)
 *    - Evidence collection (findings, actions, extracted values)
 * 
 * Browser Management Flow:
 * -----------------------
 * 1. initialize() - Connect to existing browser OR launch new browser
 * 2. _navigateToURL() - Navigate to workload page (with caching)
 * 3. _findAndEnterIframe() - Enter workload iframe context (optional)
 * 4. performValidation() - Execute validation logic (automated or interactive)
 * 5. cleanup() - Close browser if launched, disconnect if connected
 * 
 * Browser Connection Strategy:
 * ---------------------------
 * - **Preferred**: Connect to existing Edge browser (msedge --remote-debugging-port=9222)
 *   - Preserves existing authentication
 *   - Allows manual navigation and inspection
 *   - Validator disconnects on cleanup (browser stays open)
 * 
 * - **Fallback**: Launch new Edge with user data directory
 *   - Uses persistent profile for authentication
 *   - Automatically closes on cleanup
 *   - Slower startup but more reliable
 * 
 * Configuration:
 * -------------
 * - debugPort: Port for remote debugging (default: 9222)
 * - useExistingBrowser: Try connecting to existing browser first (default: true)
 * - headless: Run browser in headless mode (default: false - shows UI)
 * 
 * @module validator/validators/interactive_base_validator
 * @extends BaseValidator
 */

const BaseValidator = require('./base_validator');
const TestStatus = require('./test_status');
const puppeteer = require('puppeteer');
const path = require('path');
const BrowserManager = require('../utils/browser_manager');
const logger = require('../utils/logger');

/**
 * InteractiveBaseValidator
 * ========================
 * 
 * Abstract base class for interactive validators. Provides:
 * - Puppeteer browser lifecycle management
 * - URL and iframe caching for performance
 * - Browser connection validation and recovery
 * - Interactive prompt infrastructure
 * - Standardized cleanup with resource tracking
 * 
 * @class InteractiveBaseValidator
 * @extends BaseValidator
 * @abstract
 */
class InteractiveBaseValidator extends BaseValidator {
    /**
     * Create an interactive validator
     * @param {string} method - Validation method name
     * @param {Object} config - Validator configuration
     * @param {number} config.debugPort - Remote debugging port (default: 9222)
     * @param {boolean} config.useExistingBrowser - Try connecting to existing browser (default: true)
     * @param {boolean} config.headless - Run browser in headless mode (default: false)
     */
    constructor(method, config = {}) {
        super(method, config);
        this.isInteractive = true;
        
        // Browser management via singleton
        this.browserManager = new BrowserManager();
        this.page = null; // Current page/tab
        this.cachedTargetURL = null; // Last navigated URL (avoid reloads)
        this.cachedIframe = null; // Last accessed iframe
    }

    /**
     * Get standard validation prompt choices
     * @param {Object} currentResult - Current test result (optional)
     * @returns {Array<Object>}
     */
    getStandardPromptChoices(currentResult = null) {
        const choices = [];
        
        // If there's a current result, add "Keep current state" as first option
        if (currentResult && currentResult.status) {
            const statusIcon = TestStatus.getIcon(currentResult.status);
            // Display first finding from array for preview
            const firstFinding = currentResult.findings && currentResult.findings.length > 0 ? currentResult.findings[0] : '';
            const preview = firstFinding ? ` (${firstFinding.substring(0, 50)}${firstFinding.length > 50 ? '...' : ''})` : '';
            choices.push({
                name: `🔒 KEEP CURRENT - ${statusIcon} ${currentResult.status}${preview}`,
                value: 'KEEP_CURRENT'
            });
            choices.push({ name: '─────────────────────────────────', value: 'separator', disabled: true });
        }
        
        // Add standard choices
        choices.push(
            { name: `${TestStatus.getIcon(TestStatus.PASS)} PASS - Test passed`, value: TestStatus.PASS },
            { name: `${TestStatus.getIcon(TestStatus.FAIL)} FAIL - Test failed`, value: TestStatus.FAIL },
            { name: `❌ FAIL & SKIP ALL - Fail this test and skip remaining tests in this validator`, value: 'FAIL_AND_SKIP_ALL' },
            { name: `${TestStatus.getIcon(TestStatus.PENDING)} SKIP - Skip this test`, value: TestStatus.PENDING },
            { name: `${TestStatus.getIcon(TestStatus.WARNING)} WARNING - Issue found but not critical`, value: TestStatus.WARNING }
        );
        
        return choices;
    }

    /**
     * Display test information in standardized format
     * @param {Object} testCase - Test case to display
     * @param {string} additionalInfo - Additional information to display
     */
    displayTestInfo(context, additionalInfo = '') {
        const testCase = context.testCase;
        const chalk = require('chalk');
        
        // Extract type and name from options (validation run context) instead of config (method config)
        const validationType = context.options?.type || 'Unknown';
        const validationName = context.options?.name || testCase.testNumber;
        
        // Determine if test is required or optional based on current stage
        const stage = context.context?._metadata?.stage;
        const requirement = testCase.requirement?.[stage];
        const isRequired = requirement?.required === true; // Only required if explicitly set to true
        const requirementBadge = isRequired ? 'REQUIRED' : 'OPTIONAL';

        console.log(chalk.cyan('\n━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━'));
        console.log(chalk.cyan.bold(`${validationType} - ${validationName}`));
        console.log(chalk.cyan.bold(`📋 Test: ${testCase.testNumber} [${requirementBadge}]`));
        console.log(chalk.cyan(`   ${testCase.name || testCase.description}`));
        
        if (testCase.description && testCase.description !== testCase.name) {
            console.log(chalk.dim(`   ${testCase.description}`));
        }
        
        if (context.config.instructions) {
            const instructions = context.config.instructions;
            if (Array.isArray(instructions)) {
                console.log(chalk.yellow(`   Instructions:`));
                instructions.forEach((instruction, index) => {
                    console.log(chalk.yellow(`     ${index + 1}. ${instruction}`));
                });
            } else {
                console.log(chalk.yellow(`   Instructions: ${instructions}`));
            }
        }
        
        if (additionalInfo) {
            console.log(chalk.blue(`   ${additionalInfo}`));
        }
        
        console.log(chalk.cyan('━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━'));
    }

    /**
     * Connect to Existing Browser (Preferred Method)
     * ==============================================
     * 
     * Connects to an existing Edge browser launched with remote debugging:
     *   msedge --remote-debugging-port=9222
     * 
     * Benefits:
     * - Preserves existing authentication (user already signed in)
     * - Allows manual navigation and inspection during validation
     * - Faster startup (no browser launch overhead)
     * - Browser persists after validation (for review/debugging)
     * 
     * Prerequisites:
     * - Edge must be running with --remote-debugging-port=9222
     * - Browser must be accessible on localhost
     * 
     * Connection Strategy:
     * - Connect via Puppeteer CDP (Chrome DevTools Protocol)
     * - Reuse existing tab if available, or create new tab
     * - Set launchedBrowser=false (so cleanup disconnects, not closes)
     * 
     * @returns {Promise<void>}
     * @throws {Error} If connection fails (browser not running or port in use)
     * @private
     */
    /**
     * Connect to Browser (via BrowserManager)
     * =======================================
     * 
     * Uses BrowserManager singleton to get browser connection.
     * Handles connection to existing browser or launching new one.
     * 
     * @returns {Promise<void>}
     * @private
     */
    async _connectToBrowser() {
        // Get browser from manager (handles connection/launch logic)
        const browser = await this.browserManager.getBrowser();
        
        // Get page (manager handles page creation if needed)
        this.page = await this.browserManager.getPage();
        
        this._setupPageListeners();
    }    /**
     * Launch Browser with Authentication (via BrowserManager)
     * =======================================================
     * 
     * Simplified method that delegates to BrowserManager singleton.
     * Maintains compatibility with existing code while using unified browser management.
     * 
     * @returns {Promise<void>}
     * @private
     * @deprecated Use _connectToBrowser() instead
     */
    async _launchBrowserWithAuth() {
        // Delegate to unified browser connection method
        await this._connectToBrowser();
    }

    /**
     * Setup page event listeners for debugging
     * @private
     */
    _setupPageListeners() {
        if (!this.page) return;
        
        // Enable console logging for errors only (filter out common 404s)
        this.page.on('console', msg => {
            if (msg.type() === 'error') {
                const text = msg.text();
                // Filter out common 404 errors that don't affect functionality
                if (!text.includes('404') && !text.includes('Failed to load resource')) {
                    logger.browserError(`🌐 Browser error: ${text}`);
                }
            }
        });
        
        // Log failed requests only if they're critical
        this.page.on('requestfailed', request => {
            const url = request.url();
            // Only log critical failures, not 404s for assets
            if (!url.includes('.png') && !url.includes('.jpg') && !url.includes('.svg') && !url.includes('.ico')) {
                logger.browserWarn(`Request failed: ${url}`);
            }
        });
    }

    /**
     * Navigate to Target URL
     * =====================
     * 
     * Navigates browser to specified URL with robust error handling.
     * Waits for network idle before proceeding to ensure page is loaded.
     * 
     * Features:
     * - Network idle detection (waits for last 2 connections to close)
     * - Additional wait time for dynamic content (default: 2000ms)
     * - HTTP status validation (logs warnings for 4xx/5xx)
     * - 30 second timeout with clear error messages
     * 
     * Wait Strategy:
     * 1. navigate.goto() with 'networkidle2' (wait for network activity to finish)
     * 2. Additional delay for dynamic content (SPAs, lazy loading)
     * 3. Total typical wait: 3-5 seconds depending on page complexity
     * 
     * Error Handling:
     * - Throws clear error with URL and reason
     * - Logs HTTP error statuses
     * - Preserves error stack for debugging
     * 
     * @param {string} url - Target URL to navigate to
     * @param {number} waitFor - Additional wait time after navigation (ms, default: 2000)
     * @returns {Promise<void>}
     * @throws {Error} If navigation fails or times out
     * @private
     */
    async _navigateToURL(url, waitFor = 2000) {
        if (!this.page) {
            throw new Error('Browser page not initialized. Call _connectToBrowser() first.');
        }
        
        try {
            // Navigate to the URL
            const response = await this.page.goto(url, {
                waitUntil: 'networkidle2',
                timeout: 30000,
            });
            
            // Wait additional time for dynamic content
            await new Promise(resolve => setTimeout(resolve, waitFor));
            
            // Only log if there's an error status
            const status = response?.status();
            if (status && status >= 400) {
                logger.warn(`Navigation returned status: ${status}`);
            }
        } catch (error) {
            logger.error(`Navigation failed: ${error.message}`);
            throw new Error(`Failed to navigate to ${url}: ${error.message}`);
        }
    }

    /**
     * Find and Enter Iframe
     * =====================
     * 
     * Locates iframe by name attribute and returns frame object for interaction.
     * Microsoft Fabric workloads render in iframes with predictable naming.
     * 
     * Iframe Naming Convention:
     * - Pattern: `iframe-page-{itemName}` or `iframe-{itemName}`
     * - Example: `iframe-page-Decision` for Decision item
     * - Fallback: searches all frames for name match
     * 
     * Frame Detection Strategy:
     * 1. Wait for iframe to appear in DOM (5 second timeout)
     * 2. Get all frames using page.frames()
     * 3. Match by name attribute (case-insensitive)
     * 4. Return frame object for subsequent operations
     * 
     * Usage:
     * ```javascript
     * const frame = await this._findAndEnterIframe('Decision');
     * if (frame) {
     *     await frame.waitForSelector('.my-element');
     *     const text = await frame.$eval('.my-element', el => el.textContent);
     * }
     * ```
     * 
     * Error Handling:
     * - Returns null if iframe not found (non-fatal)
     * - Logs warnings for debugging
     * - Handles frame detachment gracefully
     * 
     * @param {string} itemName - Item name to look for in iframe name attribute
     * @returns {Promise<Frame|null>} - Iframe frame object or null if not found
     * @private
     */
    async _findAndEnterIframe(itemName) {
        try {
            // Try to wait for the iframe element with a timeout
            let iframeElement = null;
            try {
                await this.page.waitForSelector(`iframe[name="iframe-page-${itemName}"]`, {
                    timeout: 10000,
                    visible: false
                });
                
                // Additional wait for iframe to be ready
                await new Promise(resolve => setTimeout(resolve, 2000));
                
                // Get the iframe element
                iframeElement = await this.page.$(`iframe[name="iframe-page-${itemName}"]`);
            } catch (waitError) {
                // Fallback: try to find it anyway after a delay
                await new Promise(resolve => setTimeout(resolve, 3000));
                iframeElement = await this.page.$(`iframe[name="iframe-page-${itemName}"]`);
                
                if (!iframeElement) {
                    // Try without "iframe-page-" prefix
                    iframeElement = await this.page.$(`iframe[name="${itemName}"]`);
                }
            }
            
            // Get all frames on the page
            const frames = this.page.frames();
            
            // Check if iframe element was found
            if (!iframeElement) {
                // Only log detailed info if iframe is expected but not found
                const availableIframes = await this.page.evaluate(() => {
                    const iframes = Array.from(document.querySelectorAll('iframe'));
                    return iframes.map(iframe => ({
                        name: iframe.name || '(no name)',
                        id: iframe.id || '(no id)'
                    }));
                });
                
                console.log(`   ⚠️  Iframe "iframe-page-${itemName}" not found`);
                if (availableIframes.length > 0) {
                    console.log(`   ℹ️  Available: ${availableIframes.map(i => i.name).join(', ')}`);
                }
                return null;
            }
            
            // Get the frame URL or name from the iframe element
            const iframeInfo = await this.page.evaluate((selector) => {
                const iframe = document.querySelector(selector);
                if (!iframe) return null;
                return {
                    src: iframe.src,
                    name: iframe.name,
                    id: iframe.id
                };
            }, `iframe[name="iframe-page-${itemName}"]`);
            
            // Find the matching frame from page.frames()
            let targetFrame = null;
            
            for (const frame of frames) {
                if (frame === this.page.mainFrame()) continue;
                
                const frameUrl = frame.url();
                const frameName = frame.name();
                
                // Match by URL or name
                if ((iframeInfo?.src && frameUrl === iframeInfo.src) ||
                    (iframeInfo?.name && frameName === iframeInfo.name)) {
                    targetFrame = frame;
                    break;
                }
            }
            
            // Fallback: try contentFrame() method
            if (!targetFrame) {
                targetFrame = await iframeElement.contentFrame();
            }
            
            if (!targetFrame) {
                console.log(`   ⚠️  Iframe found but content not accessible (cross-origin or not loaded)`);
                return null;
            }
            
            // Wait for iframe content to load
            await new Promise(resolve => setTimeout(resolve, 2000));
            
            // Try to verify iframe is accessible (silent check)
            try {
                await targetFrame.evaluate(() => document.readyState);
            } catch (evalError) {
                logger.warn(`Iframe may not be fully accessible: ${evalError.message}`);
            }
            
            return targetFrame;
            
        } catch (error) {
            logger.error(`Error finding iframe: ${error.message}`);
            return null;
        }
    }

    /**
     * Prompt user for target URL interactively using inquirer
     * @param {string} testName - Name of the test being validated
     * @returns {Promise<string>} - User-provided URL
     * @private
     */
    async _promptForTargetURL(testName, optional = false) {
        const inquirer = require('inquirer');
        const chalk = require('chalk');
        
        console.log(chalk.yellow(`\n   ⚠️  No target URL configured for test: ${testName}`));
        
        const answer = await inquirer.prompt([
            {
                type: 'input',
                name: 'url',
                message: '🌐 Please enter the target URL for UX validation:',
                validate: (input) => {
                    if (optional && (!input || !input.trim())) {
                        return true; // Allow empty input if optional
                    }
                    if (!input || !input.trim()) {
                        return 'URL cannot be empty';
                    }
                    // Basic URL validation
                    try {
                        new URL(input.trim());
                        return true;
                    } catch (e) {
                        return 'Please enter a valid URL (e.g., https://example.com)';
                    }
                }
            }
        ]);
        
        const url = answer.url.trim();
        if (url) {
            console.log(chalk.green(`   ✅ Using URL: ${url}`));
            this.cachedTargetURL = url; // Cache for next validation
        }
        
        return url;
    }

    /**
     * Cleanup browser resources (via BrowserManager)
     * Override this in subclasses if needed, or call super.cleanup()
     * @param {boolean} silent - If false, logs cleanup actions (default: true)
     * @param {boolean} preserveTargetURL - If true, preserves cached target URL for next test (default: true)
     * @returns {Promise<void>}
     */
    async cleanup(silent = true, preserveTargetURL = true) {
        const chalk = !silent ? require('chalk') : null;
        
        // Only clear cached URL if explicitly requested (e.g., when validation session ends)
        if (!preserveTargetURL) {
            this.cachedTargetURL = null;
        }
        this.cachedIframe = null;
        this.page = null;
        
        // Cleanup is handled by BrowserManager singleton
        // Browser stays alive for other validators to use
        if (!silent) {
            logger.debug('   🔄 Releasing browser connection...');
        }
    }

    /**
     * Prompt user for validation result with intelligent current state handling
     * @param {Object} context - Validation context containing test case and current result
     * @returns {Promise<Object>} Validation result object
     */
    async promptValidation(context) {
        const inquirer = require('inquirer');
        const chalk = require('chalk');
        
        // Get current result from context if it exists
        const currentResult = context.currentResult || null;
        
        // Display current state if it exists
        if (currentResult && currentResult.status) {
            console.log(chalk.blue(`\n   ℹ️  Current State: ${TestStatus.getIcon(currentResult.status)} ${currentResult.status}`));
            // Display findings array
            const findings = currentResult.findings || [];
            if (findings.length > 0) {
                console.log(chalk.dim(`   Findings: ${findings.join('; ')}`));
            }
            // Display actions required array
            const actionsRequired = currentResult.actionsRequired || [];
            if (actionsRequired.length > 0) {
                console.log(chalk.dim(`   Actions Required: ${actionsRequired.join('; ')}`));
            }
        }
        
        // Display test information using base class method
        this.displayTestInfo(context);

        // First, prompt for status only
        const statusAnswer = await inquirer.prompt([
            {
            type: 'list',
            name: 'status',
            message: `What is the result for test ${context.testCase.testNumber}?`,
            choices: this.getStandardPromptChoices(currentResult),
            default: currentResult ? 'KEEP_CURRENT' : TestStatus.PASS
            }
        ]);
        
        // If user chose to keep current state, return the current result immediately
        if (statusAnswer.status === 'KEEP_CURRENT') {
            console.log(chalk.green(`   ✓ Keeping current state: ${currentResult.status}`));
            return currentResult;
        }
        
        // If user chose to fail and skip all, handle that specially
        if (statusAnswer.status === 'FAIL_AND_SKIP_ALL') {
            console.log(chalk.red(`   ❌ Failing current test and skipping remaining tests in this validator`));
            
            // Ask for failure reason
            const failureAnswers = await inquirer.prompt([
                {
                    type: 'input',
                    name: 'finding',
                    message: 'Reason for failure (required):',
                    validate: (input) => {
                        if (!input || !input.trim()) {
                            return 'Please provide a reason for the failure';
                        }
                        return true;
                    }
                },
                {
                    type: 'input',
                    name: 'actionRequired',
                    message: 'Action required to fix this issue:',
                    default: 'Address the critical issue that prevents further testing'
                }
            ]);
            
            return {
                status: TestStatus.FAIL,
                findings: [failureAnswers.finding],
                actionsRequired: [failureAnswers.actionRequired],
                evidence: {
                    manualValidation: true,
                    validatedBy: 'user',
                    timestamp: new Date().toISOString()
                },
                skipRemainingTests: true // Special flag to signal skipping remaining tests
            };
        }
        
        // Otherwise, ask follow-up questions based on the new status
        const followUpAnswers = await inquirer.prompt([
            {
            type: 'input',
            name: 'finding',
            message: 'Finding/observation (optional):',
            when: () => TestStatus.isPassing(statusAnswer.status)
            },
            {
            type: 'input',
            name: 'actionRequired',
            message: 'Action required (if failed/warning):',
            when: () =>  TestStatus.isFailing(statusAnswer.status) || TestStatus.isWarning(statusAnswer.status)
            }
        ]);
        
        // Merge answers
        const answers = { ...statusAnswer, ...followUpAnswers };
        
        // Return validation result with findings and actionsRequired as arrays
        return {
            status: answers.status,
            findings: answers.finding ? [answers.finding] : [],
            actionsRequired: answers.actionRequired ? [answers.actionRequired] : [],
            evidence: {
            manualValidation: true,
            validatedBy: 'user',
            timestamp: new Date().toISOString()
            }
        };
    }

}

module.exports = InteractiveBaseValidator;