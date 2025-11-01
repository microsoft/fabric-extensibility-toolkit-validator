/**
 * Manual Validator Module
 * =======================
 * 
 * Interactive validator for human-in-the-loop UX testing of Microsoft Fabric workloads.
 * Opens workload in browser and prompts user to manually verify UX requirements.
 * 
 * Use Cases:
 * ---------
 * - Subjective UX evaluations (look and feel, branding alignment)
 * - Complex interaction patterns not automatable
 * - Visual design compliance
 * - Accessibility manual checks
 * - Error message clarity
 * - User flow validation
 * 
 * Validation Flow:
 * ---------------
 * 1. **initialize()** - Opens workload detail page in Edge browser
 * 2. **performValidation()** - Displays test requirements and prompts user
 * 3. User manually tests feature in browser
 * 4. User enters result (PASS/FAIL/WARNING/SKIP) with evidence
 * 5. **cleanup()** - Closes browser if launched, disconnects if connected
 * 
 * Browser Management:
 * ------------------
 * Inherits Puppeteer-based browser management from InteractiveBaseValidator:
 * - Connects to existing Edge on port 9222 (preferred)
 * - Launches new Edge with authentication if needed
 * - Automatically navigates to workload detail page
 * - Preserves browser state for entire validation session
 * 
 * Example Test Case Config:
 * ------------------------
 * ```json
 * {
 *   "testNumber": "3.1.1",
 *   "name": "Workload icon displays correctly",
 *   "validation": {
 *     "methods": {
 *       "MANUAL": {
 *         "config": {
 *           "instructions": "Verify icon is clear, professional, and matches brand guidelines"
 *         }
 *       }
 *     }
 *   }
 * }
 * ```
 * 
 * @module validator/validators/manual_validator
 * @extends InteractiveBaseValidator
 */

const InteractiveBaseValidator = require('./interactive_base_validator');
const TestStatus = require('./test_status');

/**
 * ManualValidator
 * ===============
 * 
 * Facilitates manual UX testing with interactive prompts and browser display.
 * Validator opens workload page and guides tester through requirements.
 * 
 * @class ManualValidator
 * @extends InteractiveBaseValidator
 */
/**
 * Manual Validator Module
 * ========================
 * 
 * Interactive validator for human-in-the-loop UX testing of Microsoft Fabric workloads.
 * Opens workload in browser and prompts user for validation results.
 * 
 * Purpose:
 * --------
 * Validates UX requirements that cannot be automated:
 * - Visual design aesthetics
 * - User interaction flows
 * - Contextual appropriateness
 * - Subjective quality assessments
 * 
 * Validation Flow:
 * ---------------
 * 1. **Initialize**: Opens workload detail page in browser
 * 2. **Display**: Shows test requirements and instructions
 * 3. **Manual Test**: User interacts with workload to verify requirement
 * 4. **Prompt**: User enters validation result (PASS/FAIL/WARNING/SKIP)
 * 5. **Evidence**: User provides findings and action items
 * 6. **Record**: Result written to test case
 * 7. **Cleanup**: Browser closed or disconnected
 * 
 * Browser Management:
 * ------------------
 * - Uses unified Puppeteer-based approach (same as UX validator)
 * - Connects to existing Edge (preferred) or launches new Edge
 * - Navigates to workload detail page automatically
 * - Browser window stays visible during validation
 * - Proper cleanup based on connection type
 * 
 * Test Case Configuration:
 * -----------------------
 * ```json
 * {
 *   "testNumber": "3.1.1",
 *   "name": "Visual consistency with Fabric design",
 *   "description": "Workload UI matches Fabric visual language",
 *   "validation": {
 *     "methods": {
 *       "MANUAL": {
 *         "config": {
 *           "instructions": "Verify colors, typography, spacing match Fabric guidelines"
 *         }
 *       }
 *     }
 *   }
 * }
 * ```
 * 
 * Usage Example:
 * -------------
 * ```javascript
 * const manualValidator = new ManualValidator();
 * await manualValidator.initialize(context);
 * const result = await manualValidator.validate(context, testCase);
 * await manualValidator.cleanup();
 * ```
 * 
 * Interactive Prompts:
 * -------------------
 * - Test information displayed with colors and formatting
 * - Standardized status options (PASS/FAIL/WARNING/SKIP)
 * - Follow-up prompts for evidence collection
 * - Support for re-validation (keep current status)
 * 
 * @module validator/validators/manual_validator
 * @extends InteractiveBaseValidator
 */

/**
 * ManualValidator
 * ===============
 * 
 * Enables human validation of UX requirements that require subjective assessment.
 * Opens browser, displays test instructions, prompts for validation results.
 * 
 * Key Features:
 * - Automatic browser initialization and navigation
 * - Standardized interactive prompts
 * - Evidence collection (findings, actions)
 * - Proper cleanup with browser lifecycle management
 * 
 * @class ManualValidator
 * @extends InteractiveBaseValidator
 */
class ManualValidator extends InteractiveBaseValidator {
    /**
     * Create a manual validator
     * @param {Object} config - Validator configuration (inherits from InteractiveBaseValidator)
     */
    constructor(config = {}) {
        super('MANUAL', config);
        // All necessary properties inherited from InteractiveBaseValidator:
        // - browser, page (Puppeteer instances)
        // - cachedTargetURL, cachedIframe (performance optimization)
        // - debugPort, useExistingBrowser (browser connection flag)
    }

    /**
     * Initialize Manual Validator
     * ===========================
     * 
     * Opens workload detail page in browser for manual testing.
     * Uses base class browser initialization for consistency.
     * 
     * @param {ValidationContext} context - Validation context with metadata and manifest
     * @returns {Promise<void>}
     * @throws {Error} If workload name missing or browser init fails
     */
    async initialize(context) {
        const chalk = require('chalk');
        
        try {
            // Get metadata from ValidationContext
            const metadata = await context.getMetadata();
            
            // Extract workload name from metadata
            const workloadName = metadata?.workloadName;
            
            if (!workloadName) {
                console.log(chalk.yellow('   ⚠️  Could not determine workload name'));
                console.log(chalk.dim(`   Available metadata: ${Object.keys(metadata || {}).join(', ')}`));
                return;
            }

            // Generate workload detail URL
            const config = require('../config');
            const fabricBaseURL = config.browser.fabricBaseUrl;
            const workloadUrl = `${fabricBaseURL}/workloadhub/detail/${workloadName}.Product?experience=fabric-developer`;
            
            console.log(chalk.cyan('\n📋 Initializing Manual Validator...'));
            
            // Use base class browser initialization
            // _launchBrowserWithAuth() handles: connect to existing → launch Edge → launch Chromium → retry connect
            // It also sets this.useExistingBrowser flag automatically based on connection success
            await this._launchBrowserWithAuth();
            
            // Navigate to the workload URL
            await this._navigateToURL(workloadUrl);
            
            const logger = require('../utils/logger');
            logger.debug('   ✅ Browser ready for manual validation\n');
        } catch (error) {
            console.error(chalk.red(`\n❌ Failed to initialize: ${error.message}`));
            throw error;
        }
    }

    /**
     * Perform Validation (Interactive Prompt)
     * =======================================
     * 
     * Delegates to InteractiveBaseValidator.promptValidation() which:
     * 1. Displays test information (number, name, requirements)
     * 2. Shows instructions from config
     * 3. Prompts user to test feature manually in browser
     * 4. Collects validation result (PASS/FAIL/WARNING/SKIP)
     * 5. Collects evidence (finding, action required)
     * 6. Returns result object for writing to test case
     * 
     * User Interaction:
     * - Test requirements displayed with visual formatting
     * - User manually tests feature in open browser
     * - Interactive prompt collects status and evidence
     * - Supports re-validation (keep current status option)
     * 
     * @param {ValidatorContext} context - Validation context with test case and config
     * @param {Object} config - Method configuration (validation.methods.MANUAL.config)
     * @returns {Promise<Object>} - Validation result with status, findings, actionsRequired
     */
    async performValidation(context, config) {
        return this.promptValidation(context);
    }

    /**
     * Cleanup Manual Validator Resources
     * ==================================
     * 
     * Uses base class cleanup with logging enabled.
     * 
     * @returns {Promise<void>}
     */
    async cleanup() {
        const logger = require('../utils/logger');
        logger.debug('\n   🧹 Cleaning up Manual Validator...');
        
        // Use base class cleanup with logging enabled (silent = false)
        await super.cleanup(false);
        
        logger.debug('   ✅ Cleanup complete\n');
    }

    /**
     * Create Documentation for Manual Validation
     * ==========================================
     * 
     * Generates comprehensive documentation for manual validation based on the
     * specific configuration. Explains testing instructions and human verification approach.
     * 
     * @param {ValidatorContext} context - Validation context with test case and config
     * @param {Object} config - Manual validation configuration
     * @returns {Promise<Object>} - Documentation object
     */
    async createDocumentation(context, config) {        
        return null;
    }

}

module.exports = ManualValidator;
