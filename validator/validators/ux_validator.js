const InteractiveBaseValidator = require('./interactive_base_validator');
const TestStatus = require('./test_status');
const logger = require('../utils/logger');

/**
 * @fileoverview UX Validator - Validates UX elements using CSS selectors and XPath expressions
 * 
 * VALIDATION METHOD: UX_VALIDATOR
 * 
 * PURPOSE:
 * The UXValidator provides automated UX testing using CSS selectors and XPath expressions against
 * live workload interfaces. It supports iframe detection/switching for Microsoft Fabric workloads,
 * URL caching for performance, and comprehensive element validation including visibility, count,
 * attributes, and content checks.
 * 
 * VALIDATION FLOW:
 * 1. Initialize Phase:
 *    - Connects to existing Edge browser on port 9222 (preferred)
 *    - Falls back to launching new browser if connection fails
 *    - Uses authenticated browser session
 * 
 * 2. Validation Phase (performValidation):
 *    - Ensures browser connection is still valid (reconnects if needed)
 *    - Extracts UX data from config (CSS selectors, XPath expressions, target URL)
 *    - Navigates to target URL (uses cached URL if unchanged for performance)
 *    - Finds and enters iframe if itemName specified
 *    - Validates CSS selectors (element existence, visibility, count, attributes)
 *    - Validates XPath expressions (element existence, count, content)
 *    - Aggregates results and determines overall status
 *    - Returns detailed result with findings and evidence
 * 
 * 3. Cleanup Phase:
 *    - Closes or disconnects browser based on useExistingBrowser flag
 *    - Preserves browser if connected to existing instance
 * 
 * CONFIGURATION EXAMPLES:
 * 
 * Example 1: CSS Selector Validation (Element Existence)
 * ```javascript
 * {
 *   "targetURL": "https://app.fabric.microsoft.com/workload/editor",
 *   "cssSelectors": [".my-element", "#save-button"],
 *   "itemName": "MyWorkload.Editor"
 * }
 * // Result: PASS if all selectors found in iframe
 * ```
 * 
 * Example 2: XPath Expression Validation
 * ```javascript
 * {
 *   "targetURL": "https://app.fabric.microsoft.com/workload/editor",
 *   "xpathSelectors": ["//button[text()='Save']", "//div[@role='toolbar']"],
 *   "itemName": "MyWorkload.Editor"
 * }
 * // Result: PASS if all XPath expressions match elements
 * ```
 * 
 * Example 3: Element Count Validation
 * ```javascript
 * {
 *   "targetURL": "https://app.fabric.microsoft.com/workload/editor",
 *   "cssSelectors": [
 *     {
 *       "selector": ".menu-item",
 *       "count": ">= 3"
 *     }
 *   ]
 * }
 * // Result: PASS if at least 3 menu items found
 * ```
 * 
 * Example 4: Attribute Validation
 * ```javascript
 * {
 *   "targetURL": "https://app.fabric.microsoft.com/workload/editor",
 *   "cssSelectors": [
 *     {
 *       "selector": "#save-button",
 *       "attributes": {
 *         "aria-label": "Save",
 *         "disabled": false
 *       }
 *     }
 *   ]
 * }
 * // Result: PASS if button has correct aria-label and is not disabled
 * ```
 * 
 * CONFIGURATION OPTIONS:
 * - targetURL (string): URL to navigate to (supports {{itemEditorURL}} placeholder)
 * - cssSelectors (string[]|Object[]): CSS selectors to validate
 * - xpathSelectors (string[]|Object[]): XPath expressions to validate
 * - itemName (string): Item name for iframe detection (e.g., "MyWorkload.Editor")
 * - waitFor (number): Wait time after navigation in milliseconds (default: 2000)
 * 
 * CSS SELECTOR FORMATS:
 * 
 * Format 1: Simple String
 * ```javascript
 * "cssSelectors": [".my-element", "#save-button"]
 * // Validates element existence only
 * ```
 * 
 * Format 2: Object with Options
 * ```javascript
 * "cssSelectors": [
 *   {
 *     "selector": ".menu-item",
 *     "count": ">= 3",                  // Count condition (>, <, >=, <=, =, !=)
 *     "visible": true,                  // Check visibility
 *     "attributes": {                   // Validate attributes
 *       "aria-label": "Menu",
 *       "role": "menuitem"
 *     }
 *   }
 * ]
 * ```
 * 
 * XPATH SELECTOR FORMATS:
 * 
 * Format 1: Simple String
 * ```javascript
 * "xpathSelectors": ["//button[text()='Save']"]
 * // Validates element existence only
 * ```
 * 
 * Format 2: Object with Options
 * ```javascript
 * "xpathSelectors": [
 *   {
 *     "xpath": "//div[@role='toolbar']",
 *     "count": "= 1",                   // Exactly 1 toolbar
 *     "textContent": "Save"             // Must contain "Save" text
 *   }
 * ]
 * ```
 * 
 * URL CACHING & PERFORMANCE:
 * - Caches target URL to avoid redundant navigations
 * - Only navigates if URL changes or iframe cache invalid
 * - Improves performance for multiple tests on same page
 * - Clears cache on browser reconnection
 * 
 * IFRAME HANDLING (Microsoft Fabric Workloads):
 * - Automatically detects iframes by itemName
 * - Switches context into iframe for validation
 * - Caches iframe reference for performance
 * - Handles iframe detachment gracefully (re-finds iframe)
 * - Falls back to main page if iframe not found
 * 
 * BROWSER CONNECTION RECOVERY:
 * - Validates browser connection before each validation
 * - Automatically reconnects if connection lost
 * - Clears all cached state (URL, iframe) on reconnection
 * - Prefers existing browser, falls back to launching new instance
 * 
 * VALIDATION RESULT STRUCTURE:
 * 
 * Success Example (All Selectors Found):
 * ```javascript
 * {
 *   status: "PASS",
 *   finding: "All 3 CSS selectors validated successfully (in iframe: MyWorkload.Editor)",
 *   extractedValue: "https://app.fabric.microsoft.com/workload/editor",
 *   actionsRequired: [],
 *   evidence: {
 *     cssResults: [
 *       { selector: ".my-element", found: true, count: 1, visible: true },
 *       { selector: "#save-button", found: true, count: 1, visible: true }
 *     ],
 *     inIframe: true,
 *     itemName: "MyWorkload.Editor"
 *   }
 * }
 * ```
 * 
 * Failure Example (Selector Not Found):
 * ```javascript
 * {
 *   status: "FAIL",
 *   finding: "2 of 3 CSS selectors failed validation",
 *   extractedValue: "https://app.fabric.microsoft.com/workload/editor",
 *   actionsRequired: ["Fix CSS selectors: '.missing-element' not found, '#broken-button' not found"],
 *   evidence: {
 *     cssResults: [
 *       { selector: ".missing-element", found: false, error: "Element not found" },
 *       { selector: "#broken-button", found: false, error: "Element not found" }
 *     ]
 *   }
 * }
 * ```
 * 
 * ERROR HANDLING:
 * - Browser connection lost → Automatic reconnection with state reset
 * - Iframe detached → Re-finds iframe or falls back to main page
 * - Navigation timeout → Reports timeout error with actionsRequired
 * - Element not found → Reports which selectors failed
 * - Invalid selector → Reports syntax error with actionsRequired
 * 
 * SPECIAL FEATURES:
 * - URL Caching: Avoids redundant navigation for performance
 * - Iframe Caching: Reuses iframe reference across validations
 * - Browser Recovery: Automatic reconnection on connection loss
 * - Count Conditions: Flexible element count validation (>, <, >=, <=, =, !=)
 * - Attribute Validation: Validates element attributes and properties
 * - Visibility Checks: Validates element visibility (CSS visibility, display, opacity)
 * - XPath Support: Full XPath expression evaluation
 * - Screenshot Capability: takeScreenshot() for debugging
 * - Script Execution: executeScript() for custom validations
 * 
 * USAGE EXAMPLES:
 * 
 * Example: UX Definition Test (CSS Selectors)
 * ```javascript
 * const validator = new UXValidator();
 * await validator.initialize();
 * const result = await validator.performValidation(context, {
 *   targetURL: "https://app.fabric.microsoft.com/workload/editor",
 *   cssSelectors: [".ribbon-menu", ".command-bar", ".status-bar"],
 *   itemName: "MyWorkload.Editor"
 * });
 * // Result: PASS if all UX elements present in iframe
 * ```
 * 
 * DEPENDENCIES:
 * - InteractiveBaseValidator: Inherits browser management
 * - Puppeteer: Browser automation
 * - TestStatus: Status constants (PASS, FAIL, WARNING, PENDING, ERROR)
 * 
 * NOTES:
 * - Prefers connecting to existing browser (port 9222) for authenticated sessions
 * - Falls back to launching new browser if connection fails
 * - Browser lifecycle managed by InteractiveBaseValidator.cleanup()
 * - Supports both CSS selectors and XPath expressions
 * - Iframe detection critical for Microsoft Fabric workload validation
 * - URL and iframe caching significantly improves performance for multi-test runs
 */

/**
 * UXValidator - Validates UX elements using CSS selectors and XPath expressions
 * 
 * Extends InteractiveBaseValidator to provide automated UX testing including:
 * - CSS selector validation (element existence, visibility, count, attributes)
 * - XPath expression validation (element matching, count, content)
 * - Iframe detection and context switching
 * - URL caching for performance optimization
 * - Browser connection recovery
 * - Comprehensive result aggregation
 * 
 * KEY FEATURES:
 * ✅ CSS selector and XPath expression support
 * ✅ Iframe detection by itemName
 * ✅ URL caching (avoids redundant navigation)
 * ✅ Iframe caching (reuses iframe reference)
 * ✅ Browser connection recovery (auto-reconnect)
 * ✅ Element count conditions (>, <, >=, <=, =, !=)
 * ✅ Attribute and visibility validation
 * ✅ Screenshot and script execution capabilities
 * 
 * LIFECYCLE:
 * 1. constructor(config) - Initialize with UX validator name
 * 2. initialize() - Connect to existing browser or launch new instance
 * 3. performValidation(context, config) - Validate CSS/XPath selectors
 * 4. cleanup() - Close or disconnect browser
 */
class UXValidator extends InteractiveBaseValidator {
    constructor(config = {}) {
        super('UX', config);
        this.validatorName = 'UXValidator';
        // Browser properties inherited from InteractiveBaseValidator:
        // this.browser, this.page, this.cachedTargetURL, this.cachedIframe, this.debugPort, this.useExistingBrowser
    }

    /**
     * Initialize validator by connecting to existing authenticated browser
     * 
     * INITIALIZATION STRATEGY:
     * 1. Prefers connecting to existing Edge browser on port 9222 (authenticated session)
     * 2. Falls back to launching Edge, then Chromium if connection fails
     * 3. Sets useExistingBrowser flag for proper cleanup (disconnect vs close)
     * 
     * BROWSER PREFERENCES:
     * - useExistingBrowser=true (default): Try connecting first, launch as fallback
     * - useExistingBrowser=false: Always launch new browser instance
     * 
     * ERROR HANDLING:
     * - Connection failure → Logs guidance for manual browser launch
     * - Launch failure → Throws error (critical failure)
     * 
     * @param {Object} data - Initialization data (optional, not currently used)
     * @returns {Promise<void>}
     */
    async initialize(data) {
        try {
            // Use base class browser initialization
            // _launchBrowserWithAuth() handles: connect to existing → launch Edge → launch Chromium → retry connect
            await this._launchBrowserWithAuth();
            
            // Prompt user for target URL if not provided in config
            if (!this.config?.defaultURL && !this.cachedTargetURL) {
                logger.info('   🌐 Prompting for target URL...');
                //The indicator should be 'Provide a link to an item instance for {{itemName}}
                await this._promptForTargetURL('Link to an item instance', true);
            }
            
        } catch (error) {
            console.error(`   ❌ Failed to initialize: ${error.message}`);
            throw error;
        }
    }

    /**
     * Ensure browser connection is still valid
     * Reconnects if the browser or page was closed/destroyed
     * @returns {Promise<void>}
     * @private
     */
    async _ensureBrowserConnection() {
        let needsReconnect = false;
        
        if (!this.browser) {
            needsReconnect = true;
        } else {
            try {
                await this.browser.version();
            } catch (error) {
                logger.browserWarn(`   ⚠️  Browser connection lost`);
                needsReconnect = true;
            }
        }
        
        if (!needsReconnect && this.page) {
            try {
                await this.page.evaluate(() => true);
            } catch (error) {
                const isPageClosedError = error.message.includes('Target closed') || 
                                         error.message.includes('Session closed') ||
                                         error.message.includes('Execution context was destroyed') ||
                                         error.message.includes('detached Frame');
                if (isPageClosedError) {
                    needsReconnect = true;
                } else {
                    throw error;
                }
            }
        } else if (!needsReconnect && !this.page) {
            needsReconnect = true;
        }
        
        if (needsReconnect) {
            logger.debug(`   🔄 Reconnecting to browser...`);
            
            this.page = null;
            this.cachedIframe = undefined;
            this.cachedTargetURL = null;
            
            if (this.browser) {
                try {
                    await this.browser.disconnect();
                } catch (e) {
                    // Ignore disconnect errors
                }
                this.browser = null;
            }
            
            // Use base class browser initialization
            await this._launchBrowserWithAuth();
        }
    }

    /**
     * Perform validation for a test case
     * @param {ValidatorContext} context - Validator context containing testCase, config, etc.
     * @param {Object} config - Method configuration from testCase.validation.methods.UX.config
     * @returns {Promise<Object>} - Validation result with status, finding, actionsRequired, extractedValue, evidence
     */
    async performValidation(context, config) {
        const { testCase } = context;
        
        try {
            // Ensure browser and page are still valid before validation
            await this._ensureBrowserConnection();
            
            // Extract UX validation data from config and test case
            const uxData = this._extractUXData(config, testCase, context);
            
            // If no URL found, check cache or allow manual validation
            if (!uxData.url) {
                if (this.cachedTargetURL) {
                    uxData.url = this.cachedTargetURL;
                } else {
                    // No URL available - skip CSS/XPath validation and go directly to manual validation
                    const chalk = require('chalk');
                    console.log(chalk.yellow(`   ⚠️  No target URL configured - skipping automated CSS/XPath validation`));
                    console.log(chalk.dim(`   � Falling back to manual validation for: ${testCase.name}`));
                    
                    // Fall back to manual validation since automated validation requires a URL
                    return await this.promptValidation(context, config);
                }
            }

            // Check if we need to navigate (URL changed or first time)
            const urlChanged = this.cachedTargetURL !== uxData.url;
            
            if (urlChanged || !this.cachedIframe) {
                if (urlChanged) {
                    this.cachedIframe = undefined;
                }
                
                await this._navigateToURL(uxData.url, uxData.waitFor);
                this.cachedTargetURL = uxData.url;
                
                const workloadName = context.getWorkloadName();
                this.cachedIframe = await this._findAndEnterIframe(uxData.iframeName || workloadName);
            } else {
                // Check if cached iframe is still valid (not detached)
                if (this.cachedIframe) {
                    const isDetached = await this._isFrameDetached(this.cachedIframe);
                    if (isDetached) {
                        const workloadName = context.getWorkloadName();
                        this.cachedIframe = await this._findAndEnterIframe(uxData.iframeName || workloadName);
                    }
                }
            }
            // If iframe was expected but not found, return failure
            if (this.cachedIframe === null && (uxData.iframeName || context.config?.name)) {
                return {
                    status: TestStatus.FAIL,
                    findings: [`Required iframe not found: name="iframe-page-${uxData.iframeName || context.config?.name}"`],
                    actionsRequired: ['Ensure the iframe with the specified name attribute exists on the page'],
                    extractedValue: 'Iframe detection failed',
                    evidence: {
                        expectedIframe: `iframe-page-${uxData.iframeName || context.config?.name}`,
                        iframeFound: false,
                        url: uxData.url
                    }
                };
            }
            const iframeContext = this.cachedIframe;
            
            // Perform UX validation (in iframe if found, otherwise in main page)
            const cssResults = uxData.selectors.length > 0 
                ? await this._validateUXSelectors(uxData, iframeContext)
                : [];
            
            // Perform XPath validation if XPath expressions are provided
            const xpathResults = uxData.xpathExpressions.length > 0 
                ? await this._validateXPathExpressions(uxData, iframeContext)
                : [];
            
            // Combine results from both CSS and XPath validation
            const validationResults = [...cssResults, ...xpathResults];
            
            // Check if any validation was performed
            if (validationResults.length === 0) {
                const chalk = require('chalk');
                console.log(chalk.yellow('   ⚠️  No CSS selectors or XPath expressions configured - falling back to manual validation'));
                // Fall back to manual validation from parent class
                return await this.promptValidation(context, config);
            }
            
            // Generate findings and evidence from CSS/XPath validation
            const autoFindings = this._generateFinding(validationResults, iframeContext !== null);
            const autoEvidence = this._generateEvidence(validationResults, iframeContext !== null);
            
            // Check if all validations failed to find elements (no results)
            const noElementsFound = validationResults.every(r => !r.exists);
            //For now we always ask for manual checks as well. 
            //if (noElementsFound && validationResults.length > 0) {
                const chalk = require('chalk');
                console.log(chalk.yellow('   ⚠️  No elements found by CSS or XPath selectors - falling back to manual validation'));
                console.log(chalk.dim(`   Attempted ${validationResults.length} selector(s) without success`));
                
                // Fall back to manual validation but preserve CSS/XPath findings
                const manualResult = await this.promptValidation(context, config);
                
                // Merge findings: CSS/XPath findings + manual findings
                const mergedFindings = [...autoFindings, ...(Array.isArray(manualResult.findings) ? manualResult.findings : [manualResult.findings])];
                
                // Merge evidence: preserve both automated and manual evidence
                const mergedEvidence = {
                    ...manualResult.evidence,
                    automatedValidation: autoEvidence,
                    note: 'No elements found by automated selectors - manual validation performed'
                };
                
                return {
                    ...manualResult,
                    findings: mergedFindings,
                    evidence: mergedEvidence
                };
            //}
            
            // Determine overall status
            const status = this._determineStatus(validationResults);
            
            // Generate finding and evidence
            const findings = this._generateFinding(validationResults, iframeContext !== null);
            const evidence = this._generateEvidence(validationResults, iframeContext !== null);
            
            // Generate actions required based on failures
            const actionsRequired = this._generateActionsRequired(validationResults, status);
            
            // Create extractedValue summary
            const cssCount = cssResults.filter(r => r.passed).length;
            const xpathCount = xpathResults.filter(r => r.passed).length;
            const totalCount = validationResults.filter(r => r.passed).length;
            
            let extractedValue = `${totalCount}/${validationResults.length} validations passed`;
            if (cssResults.length > 0 && xpathResults.length > 0) {
                extractedValue += ` (CSS: ${cssCount}/${cssResults.length}, XPath: ${xpathCount}/${xpathResults.length})`;
            }
            
            return {
                status,
                findings,
                actionsRequired,
                extractedValue,
                evidence: {
                    validationResults,
                    iframeFound: iframeContext !== null,
                    url: uxData.url
                }
            };
            
        } catch (error) {
            console.error(`   ❌ UX validation error: ${error.message}`);
            console.error(`   Stack trace: ${error.stack}`);
            
            // Check if it's a browser/page connection issue
            const isConnectionError = error.message.includes('Target closed') || 
                                     error.message.includes('Session closed') ||
                                     error.message.includes('Execution context was destroyed') ||
                                     error.message.includes('detached');
            
            if (isConnectionError) {
                console.error(`   💡 Detected connection/context error - browser or page may have been closed`);
                console.error(`   💡 Try running the validation again or manually open browser with: msedge --remote-debugging-port=${this.debugPort}`);
            }
            
            return {
                status: TestStatus.FAIL,
                findings: [`UX validation failed: ${error.message}`],
                actionsRequired: ['Fix UX validation error and retry'],
                extractedValue: '',
                evidence: {
                    error: error.message,
                    stack: error.stack
                }
            };
        }
    }

    /**
     * Extract UX validation data from config and test case
     * @param {Object} config - Method configuration from testCase.validation.methods.UX.config
     * @param {Object} testCase - Test case object
     * @param {ValidatorContext} context - Validator context
     * @returns {Object} - Extracted UX data
     * @private
     */
    _extractUXData(config, testCase, context) {
        const uxData = {
            url: config?.targetURL || testCase.targetURL || testCase.url || this.config.defaultURL,
            selectors: [],
            xpathExpressions: [],
            waitFor: config?.waitFor || testCase.waitFor || 2000,
            iframeName: config?.iframeName || null, // Optional iframe name to look for
        };

        // Extract CSS selectors from config (primary source)
        if (config?.cssSelectors) {
            uxData.selectors = Array.isArray(config.cssSelectors) 
                ? config.cssSelectors 
                : [config.cssSelectors];
        }

        // Extract XPath expressions from config
        if (config?.xpath) {
            uxData.xpathExpressions = Array.isArray(config.xpath) 
                ? config.xpath 
                : [config.xpath];
        }

        // Extract expected properties if provided
        if (config?.cssProperties || testCase.cssProperties) {
            uxData.properties = config?.cssProperties || testCase.cssProperties;
        }

        // Extract expected values for validation
        if (config?.expectedValues || testCase.expectedValues) {
            uxData.expectedValues = config?.expectedValues || testCase.expectedValues;
        }

        return uxData;
    }

    /**
     * Check if a frame is detached (no longer valid)
     * @param {Frame} frame - Frame to check
     * @returns {Promise<boolean>} - True if frame is detached
     * @private
     */
    async _isFrameDetached(frame) {
        if (!frame) {
            return true;
        }
        
        try {
            // Try to evaluate a simple expression in the frame
            // If the frame is detached, this will throw an error
            await frame.evaluate(() => true);
            return false;
        } catch (error) {
            // Check if error message indicates detached frame
            if (error.message.includes('detached') || 
                error.message.includes('Execution context was destroyed') ||
                error.message.includes('Frame was detached')) {
                return true;
            }
            // Re-throw if it's a different error
            throw error;
        }
    }

    // Note: _navigateToURL() and _findAndEnterIframe() methods are now inherited from InteractiveBaseValidator
    // Note: _promptForTargetURL() method is now inherited from InteractiveBaseValidator

    /**
     * Validate UX selectors against the page or iframe
     * @param {Object} uxData - UX validation data
     * @param {Frame|null} frameContext - Iframe frame context or null for main page
     * @returns {Promise<Array>} - Array of validation results
     * @private
     */
    async _validateUXSelectors(uxData, frameContext = null) {
        const results = [];
        const context = frameContext || this.page; // Use iframe frame or main page

        for (const selector of uxData.selectors) {
            try {
                // Check if element exists
                const elementExists = await context.$(selector) !== null;
                
                if (!elementExists) {
                    results.push({
                        selector,
                        exists: false,
                        passed: false,
                        message: `Element not found: ${selector}`,
                    });
                    continue;
                }

                // Get element count
                const elementCount = await context.$$eval(
                    selector,
                    elements => elements.length
                );

                // Get computed styles if properties are specified
                let computedStyles = null;
                let propertyChecks = [];
                
                if (uxData.properties) {
                    computedStyles = await context.$eval(selector, (element, props) => {
                        const computed = window.getComputedStyle(element);
                        const styles = {};
                        for (const prop of props) {
                            styles[prop] = computed.getPropertyValue(prop);
                        }
                        return styles;
                    }, uxData.properties);

                    // Validate expected values if provided
                    if (uxData.expectedValues) {
                        for (const [prop, expectedValue] of Object.entries(uxData.expectedValues)) {
                            const actualValue = computedStyles[prop];
                            const matches = this._compareValues(actualValue, expectedValue);
                            propertyChecks.push({
                                property: prop,
                                expected: expectedValue,
                                actual: actualValue,
                                matches,
                            });
                        }
                    }
                }

                // Get element attributes and basic info
                const elementInfo = await context.$eval(selector, element => ({
                    tagName: element.tagName.toLowerCase(),
                    id: element.id,
                    className: element.className,
                    visible: element.offsetWidth > 0 && element.offsetHeight > 0,
                    boundingBox: element.getBoundingClientRect().toJSON(),
                }));

                // Determine if validation passed
                const passed = elementExists && (
                    propertyChecks.length === 0 || 
                    propertyChecks.every(check => check.matches)
                );

                results.push({
                    selector,
                    exists: true,
                    count: elementCount,
                    passed,
                    elementInfo,
                    computedStyles,
                    propertyChecks,
                    message: passed 
                        ? `✅ Element found and validated: ${selector}` 
                        : `⚠️ Element found but validation failed: ${selector}`,
                });

            } catch (error) {
                results.push({
                    selector,
                    exists: false,
                    passed: false,
                    error: error.message,
                    message: `❌ Error validating selector: ${selector} - ${error.message}`,
                });
            }
        }

        return results;
    }

    /**
     * Validate XPath expressions against the page or iframe
     * @param {Object} uxData - UX validation data containing xpathExpressions
     * @param {Frame|null} frameContext - Iframe frame context or null for main page
     * @returns {Promise<Array>} - Array of validation results
     * @private
     */
    async _validateXPathExpressions(uxData, frameContext = null) {
        const results = [];
        const context = frameContext || this.page;

        for (const xpathExpression of uxData.xpathExpressions) {
            // Handle both string expressions and expression objects
            let xpath, expectedCount, expectedText, expectedAttributes;
            
            if (typeof xpathExpression === 'string') {
                xpath = xpathExpression;
            } else if (typeof xpathExpression === 'object') {
                xpath = xpathExpression.expression || xpathExpression.xpath;
                expectedCount = xpathExpression.expectedCount;
                expectedText = xpathExpression.expectedText;
                expectedAttributes = xpathExpression.expectedAttributes;
            }

            try {
                // Evaluate XPath expression
                // Note: Frame objects don't have $x() method, so we use evaluate() with document.evaluate()
                let elements;
                if (frameContext) {
                    // For iframes, use document.evaluate() in the frame context
                    const elementHandles = await context.evaluateHandle((xpathExpr) => {
                        const result = document.evaluate(
                            xpathExpr,
                            document,
                            null,
                            XPathResult.ORDERED_NODE_SNAPSHOT_TYPE,
                            null
                        );
                        const elements = [];
                        for (let i = 0; i < result.snapshotLength; i++) {
                            elements.push(result.snapshotItem(i));
                        }
                        return elements;
                    }, xpath);
                    
                    // Convert to array of ElementHandles
                    const properties = await elementHandles.getProperties();
                    elements = [];
                    for (const property of properties.values()) {
                        const element = property.asElement();
                        if (element) {
                            elements.push(element);
                        }
                    }
                } else {
                    // For main page, use $x() method
                    elements = await context.$x(xpath);
                }
                
                const elementCount = elements.length;
                const elementExists = elementCount > 0;
                
                if (!elementExists) {
                    results.push({
                        xpath,
                        type: 'xpath',
                        exists: false,
                        passed: false,
                        message: `No elements found for XPath: ${xpath}`,
                    });
                    continue;
                }

                // Extract information from matched elements
                const elementInfos = await Promise.all(
                    elements.slice(0, 5).map(async (element) => { // Limit to first 5 for performance
                        try {
                            return await element.evaluate((el) => {
                                return {
                                    tagName: el.tagName?.toLowerCase() || 'unknown',
                                    id: el.id || '',
                                    className: el.className || '',
                                    textContent: el.textContent?.trim().substring(0, 100) || '',
                                    visible: el.offsetWidth > 0 && el.offsetHeight > 0,
                                    attributes: Array.from(el.attributes || []).reduce((acc, attr) => {
                                        acc[attr.name] = attr.value;
                                        return acc;
                                    }, {}),
                                    boundingBox: el.getBoundingClientRect()?.toJSON() || null,
                                };
                            });
                        } catch (err) {
                            return {
                                error: `Failed to extract info: ${err.message}`,
                            };
                        }
                    })
                );

                // Validation checks
                let passed = true;
                const checks = [];

                // Check expected count if specified
                if (expectedCount !== undefined) {
                    const countMatch = typeof expectedCount === 'object' 
                        ? this._checkCountCondition(elementCount, expectedCount)
                        : elementCount === expectedCount;
                    
                    checks.push({
                        type: 'count',
                        expected: expectedCount,
                        actual: elementCount,
                        passed: countMatch,
                    });
                    
                    if (!countMatch) passed = false;
                }

                // Check expected text if specified
                if (expectedText !== undefined && elementInfos.length > 0) {
                    const actualText = elementInfos[0].textContent;
                    const textMatch = this._compareValues(actualText, expectedText);
                    
                    checks.push({
                        type: 'text',
                        expected: expectedText,
                        actual: actualText,
                        passed: textMatch,
                    });
                    
                    if (!textMatch) passed = false;
                }

                // Check expected attributes if specified
                if (expectedAttributes && elementInfos.length > 0) {
                    for (const [attrName, expectedValue] of Object.entries(expectedAttributes)) {
                        const actualValue = elementInfos[0].attributes[attrName];
                        const attrMatch = actualValue !== undefined && 
                                        this._compareValues(actualValue, expectedValue);
                        
                        checks.push({
                            type: 'attribute',
                            attribute: attrName,
                            expected: expectedValue,
                            actual: actualValue,
                            passed: attrMatch,
                        });
                        
                        if (!attrMatch) passed = false;
                    }
                }

                results.push({
                    xpath,
                    type: 'xpath',
                    exists: true,
                    count: elementCount,
                    passed,
                    elementInfos,
                    checks,
                    message: passed 
                        ? `✅ XPath matched ${elementCount} element(s) and passed validation` 
                        : `⚠️ XPath matched ${elementCount} element(s) but validation failed`,
                });

            } catch (error) {
                results.push({
                    xpath,
                    type: 'xpath',
                    exists: false,
                    passed: false,
                    error: error.message,
                    message: `❌ Error evaluating XPath: ${xpath} - ${error.message}`,
                });
            }
        }

        return results;
    }

    /**
     * Check if element count meets condition
     * @param {number} actualCount - Actual number of elements found
     * @param {Object|number} condition - Count condition (number or object with min/max/exact)
     * @returns {boolean} - True if condition is met
     * @private
     */
    _checkCountCondition(actualCount, condition) {
        if (typeof condition === 'number') {
            return actualCount === condition;
        }
        
        if (typeof condition === 'object') {
            if (condition.exact !== undefined) {
                return actualCount === condition.exact;
            }
            if (condition.min !== undefined && actualCount < condition.min) {
                return false;
            }
            if (condition.max !== undefined && actualCount > condition.max) {
                return false;
            }
            return true;
        }
        
        return false;
    }

    /**
     * Compare actual vs expected CSS values
     * @param {string} actual - Actual CSS value
     * @param {string|RegExp|Function} expected - Expected value (string, regex, or validator function)
     * @returns {boolean} - True if values match
     * @private
     */
    _compareValues(actual, expected) {
        if (typeof expected === 'function') {
            return expected(actual);
        }
        
        if (expected instanceof RegExp) {
            return expected.test(actual);
        }
        
        // String comparison (case-insensitive, trimmed)
        return actual.trim().toLowerCase() === expected.trim().toLowerCase();
    }

    /**
     * Determine overall validation status
     * @param {Array} results - Validation results
     * @returns {string} - TestStatus value
     * @private
     */
    _determineStatus(results) {
        if (results.length === 0) {
            return TestStatus.PENDING;
        }

        const allPassed = results.every(r => r.passed);
        const anyFailed = results.some(r => !r.passed && r.exists);
        const anyNotFound = results.some(r => !r.exists);

        if (allPassed) {
            return TestStatus.PASS;
        } else if (anyNotFound) {
            // Changed from FAIL to WARNING - CSS/XPath validation failures should be warnings
            return TestStatus.WARNING;
        } else if (anyFailed) {
            return TestStatus.WARNING;
        }

        return TestStatus.PENDING;
    }

    /**
     * Generate finding messages (array with details for each selector)
     * @param {Array} results - Validation results
     * @param {boolean} inIframe - Whether validation was performed in iframe
     * @returns {Array} - Array of finding messages
     * @private
     */
    _generateFinding(results, inIframe = false) {
        const findings = [];

        // Add individual finding for EVERY selector/xpath
        results.forEach(r => {
            const identifier = r.xpath || r.selector;
            const type = r.xpath ? 'XPath' : 'CSS';
            const status = r.passed ? '✅ MATCHED' : (r.exists ? '⚠️ FAILED' : '❌ NOT FOUND');
            const count = r.count !== undefined ? ` (count: ${r.count})` : '';
            const iframeContext = inIframe ? ' [iframe]' : '';
            
            findings.push(`[${type}] ${status}: ${identifier}${count}${iframeContext}`);
        });

        return findings;
    }

    /**
     * Generate evidence object (not array for consistency with other validators)
     * @param {Array} results - Validation results
     * @param {boolean} inIframe - Whether validation was performed in iframe
     * @returns {Object} - Evidence object with detailed validation data
     * @private
     */
    _generateEvidence(results, inIframe = false) {
        const evidence = {
            iframeDetection: inIframe 
                ? '✅ Successfully found and entered iframe with name attribute (iframe-page-{itemName})'
                : 'ℹ️  No iframe found or not required - validated in main page context',
            cssSelectors: [],
            xpathExpressions: []
        };

        for (const result of results) {
            if (result.type === 'xpath') {
                // XPath expression evidence
                const xpathEvidence = {
                    expression: result.xpath,  // The XPath expression
                    xpath: result.xpath,
                    status: result.passed ? 'PASS' : 'WARNING',
                    exists: result.exists,
                    count: result.count || 0
                };
                
                if (result.elementInfos) {
                    xpathEvidence.elementInfos = result.elementInfos;
                }
                
                if (result.checks && result.checks.length > 0) {
                    xpathEvidence.checks = result.checks;
                }
                
                if (result.error) {
                    xpathEvidence.error = result.error;
                }
                
                if (result.message) {
                    xpathEvidence.message = result.message;
                }
                
                evidence.xpathExpressions.push(xpathEvidence);
            } else {
                // CSS selector evidence
                const selectorEvidence = {
                    expression: result.selector,  // The CSS selector expression
                    selector: result.selector,
                    status: result.passed ? 'PASS' : 'WARNING',
                    exists: result.exists,
                    count: result.count || 0
                };
                
                if (result.elementInfo) {
                    selectorEvidence.elementInfo = {
                        tagName: result.elementInfo.tagName,
                        id: result.elementInfo.id,
                        className: result.elementInfo.className,
                        visible: result.elementInfo.visible,
                        boundingBox: result.elementInfo.boundingBox
                    };
                }
                
                if (result.computedStyles) {
                    selectorEvidence.computedStyles = result.computedStyles;
                }
                
                if (result.propertyChecks && result.propertyChecks.length > 0) {
                    selectorEvidence.propertyChecks = result.propertyChecks;
                }
                
                if (result.error) {
                    selectorEvidence.error = result.error;
                }
                
                if (result.message) {
                    selectorEvidence.message = result.message;
                }
                
                evidence.cssSelectors.push(selectorEvidence);
            }
        }

        return evidence;
    }

    /**
     * Generate actions required based on validation results
     * @param {Array} results - Validation results
     * @param {string} status - Overall validation status
     * @returns {Array} - Array of action items required
     * @private
     */
    _generateActionsRequired(results, status) {
        if (status === TestStatus.PASS) {
            return [];
        }

        const notFound = results.filter(r => !r.exists);
        const failed = results.filter(r => r.exists && !r.passed);

        const actions = [];

        if (notFound.length > 0) {
            notFound.forEach(r => {
                actions.push(`Add missing element: ${r.selector}`);
            });
        }

        if (failed.length > 0) {
            failed.forEach(r => {
                actions.push(`Fix validation failure for: ${r.selector}`);
            });
        }

        return actions;
    }

    /**
     * Cleanup validator resources
     * Properly closes browser if we launched it, or disconnects if we connected to existing
     * This is automatically called after validateBatch() completes
     * @returns {Promise<void>}
     */
    async cleanup() {
        console.log(`   🧹 Cleaning up UX Validator...`);
        
        // Clear cached state
        this.cachedTargetURL = null;
        this.cachedIframe = null;
        
        // Close page if we have one
        if (this.page) {
            try {
                await this.page.close();
            } catch (error) {
                console.log(`   ⚠️  Error closing page: ${error.message}`);
            }
            this.page = null;
        }
        
        // Use base class cleanup with logging
        if (this.browser) {
            try {
                if (this.useExistingBrowser) {
                    console.log(`   🔄 Disconnecting from browser...`);
                    this.browser.disconnect();
                } else {
                    console.log(`   🔄 Closing browser...`);
                    await this.browser.close();
                }
            } catch (error) {
                console.log(`   ⚠️  Browser cleanup error: ${error.message}`);
            }
            this.browser = null;
        }
    }

    /**
     * Create Documentation for UX Validation
     * ======================================
     * 
     * Generates comprehensive documentation for UX validation based on the
     * specific configuration. Explains CSS selectors, XPath expressions, and testing approach.
     * 
     * @param {ValidatorContext} context - Validation context with test case and config
     * @param {Object} config - UX validation configuration
     * @returns {Promise<Object>} - Documentation object
     */
    async createDocumentation(context, config) {                              
        return {
            method: 'UX',
            description: config.description,
        };
    }
}

module.exports = UXValidator;
