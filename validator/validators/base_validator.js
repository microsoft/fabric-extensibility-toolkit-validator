/**
 * Base Validator Module
 * ======================
 * 
 * Core validation infrastructure for Microsoft Fabric Workload Certification.
 * Provides base classes and utilities that all validators inherit from.
 * 
 * Architecture:
 * -------------
 * BaseValidator (this class)
 *   ├─> ManifestValidator - Validates manifest fields
 *   ├─> LinkValidator - Validates URL reachability
 *   ├─> ImageValidator - Validates image dimensions/types
 *   │     └─> ImagesValidator - Validates multiple images (arrays)
 *   ├─> AttestationValidator - Validates attestation documents
 *   ├─> ManifestImageAssetsValidator - Validates manifest image references
 *   └─> InteractiveBaseValidator - Base for interactive validators
 *         ├─> ManualValidator - Interactive manual testing
 *         ├─> UXValidator - Automated UX testing (CSS/XPath)
 *         └─> AttestationValidator - Interactive attestation review
 * 
 * Key Concepts:
 * ------------
 * 1. **Test Cases**: JSON specifications defining what to validate
 * 2. **Validation Methods**: Different ways to validate (MANIFEST, LINK, IMAGE, MANUAL, etc.)
 * 3. **Validation Context**: Runtime data (manifest, metadata, assets)
 * 4. **Results**: Status + evidence + actions written back to test cases
 * 
 * Validation Flow:
 * ---------------
 * 1. initialize() - Setup validator (optional, for stateful validators)
 * 2. validate() - Validate single test case
 * 3. performValidation() - Core logic (implemented by subclasses)
 * 4. writeResult() - Write result back to test case
 * 5. updateTestStatus() - Aggregate method results to test-level status
 * 6. cleanup() - Release resources (optional)
 * 
 * @module validator/validators/base_validator
 */

const TestStatus = require("./test_status");
const logger = require("../utils/logger");

/**
 * ValidatorContext
 * ================
 * 
 * Wraps ValidationContext to provide test-specific view of validation data.
 * Passed to performValidation() in all validators.
 * 
 * Provides access to:
 * - Manifest data (getManifest)
 * - Asset directory (getAssetsDirectory)
 * - Workload metadata (getWorkloadName)
 * - Test case configuration (config)
 * - Current test case (testCase)
 * - Validation options (options)
 * - Current result (currentResult) - for interactive re-validation
 * 
 * @class ValidatorContext
 */
class ValidatorContext {
    /**
     * Create a validator context for a specific test case
     * @param {ValidationContext} context - Global validation context
     * @param {Object} testCase - Test case being validated
     * @param {Object} config - Method-specific configuration from test case
     */
    constructor(context, testCase, config) {
        this.context = context;
        this.testCase = testCase;
        this.config = config;
        this.options = {}; // Initialize options (will be set later)
    }


    /**
     * Get manifest data
     * @returns {Promise<Object>} - Manifest object
     */
    async getManifest(){
        return this.context.getManifest()
    }

    /**
     * Get assets directory path
     * @returns {Promise<string>} - Absolute path to assets directory
     */
    async getAssetsDirectory(){
        return this.context.getAssetsDirectory()
    }

    /**
     * Get workload name/ID
     * @returns {string} - Workload identifier
     */
    getWorkloadName(){
        return this.context._workloadName;
    }

    /**
     * Get validation metadata (stage, validation ID, etc.)
     * @returns {Promise<Object>} - Metadata object
     */
    async getMetadata(){
        return this.context.getMetadata();
    }

    /**
     * Get item name (for item-specific validations)
     * @returns {string|null} - Item name from options
     */
    get itemName() {
        return this.options?.itemName || this.options?.name || null;
    }

}

/**
 * BaseValidator
 * =============
 * 
 * Abstract base class for all validators. Provides:
 * - Consistent validation lifecycle (validate → performValidation → writeResult)
 * - Test case result management (read/write validation results)
 * - Status aggregation (method results → test-level status)
 * - Batch validation support (validateBatch)
 * - Skip-passed-tests optimization
 * - Error handling and logging
 * 
 * Subclass Implementation:
 * -----------------------
 * 1. Override performValidation(context, config) - Core validation logic
 * 2. Override initialize(data) - Optional setup (for stateful validators)
 * 3. Override cleanup() - Optional cleanup (release resources)
 * 4. Override getSupportedMethod() - Return validation method name (if not set in constructor)
 * 
 * @class BaseValidator
 * @abstract
 */
class BaseValidator {
    /**
     * Create a base validator
     * @param {string} method - Validation method name (e.g., 'MANIFEST', 'LINK', 'IMAGE')
     * @param {Object} config - Validator configuration
     */
    constructor(method, config = {}) {
        this.method = method;
        this.isInteractive = false; // Set to true for interactive validators
        this.config = config;
        this.validatorName = this.constructor.name;
    }

    /**
     * Initialize validator before running tests
     * =========================================
     * 
     * Optional lifecycle hook for stateful validators that need setup.
     * Called once before validateBatch() or before first validate() call.
     * 
     * Use cases:
     * - Connect to browser (InteractiveBaseValidator)
     * - Download attestation documents (AttestationValidator)
     * - Initialize caches or connections
     * - Validate configuration
     * 
     * @param {ValidationContext} context - Global validation context
     * @returns {Promise<void>}
     */
    async initialize(context) {
        // Default implementation - can be overridden by subclasses
        // No-op by default
    }

    /**
     * Validate a Single Test Case
     * ============================
     * 
     * Main entry point for validating a test case. Orchestrates the validation lifecycle:
     * 1. Check if should skip (already passed or interactive)
     * 2. Extract method config from test case
     * 3. Call performValidation() with ValidatorContext
     * 4. Write result back to testCase object
     * 5. Update test-level status based on all method results
     * 6. Handle errors gracefully
     * 
     * Result is written to: testCase.validation.methods[method].result
     * Test status updated at: testCase.status
     * 
     * @param {ValidationContext} context - Global validation context with manifest, metadata
     * @param {Object} testCase - Test case from spec (e.g., Testcases_Workload.json)
     * @param {Object} options - Validation options
     * @param {boolean} options.skipPassedTests - Skip tests with PASS status (default: true)
     * @param {boolean} options.skipInteractiveTests - Skip interactive validators (default: false)
     * @returns {Promise<void>}
     */
    async validate(context, testCase, options = {}) {
        const method = this.getSupportedMethod(); // Define at function scope, not in try block
        
        // Check if this test method has already passed
        if (options.skipPassedTests) {
            const existingResult = this.getMethodResult(testCase)
            if (existingResult &&  TestStatus.isPassing(existingResult.status)) {
                console.log(`[${this.validatorName}] ⏭️  Skipping test ${testCase.testNumber} - already PASSED`);
                return;
            }
        } 
        if(options.skipInteractiveTests && this.isInteractive){
            console.log(`[${this.validatorName}] ⏭️  Skipping interactive test ${testCase.testNumber}`);
            return;
        }
     
        try {
            const startTime = Date.now();

            const existingResult = this.getMethodResult(testCase);
            const metadata = await context.getMetadata();
            const validationStage = metadata.stage;
            const testCaseStage = testCase.requirement?.[validationStage] || {}
            var result = {}
            
            //ignoring tests if they are not mandatory
            if(!TestStatus.isCompleted(existingResult.status) && testCaseStage.required === false) {
                result.status = TestStatus.IGNORED
            }
            else {
                const config = this.getMethodConfig(testCase);
                
                // Get existing result for this method if it exists                        
                const valContext = new ValidatorContext(context, testCase, config);
                // Store options separately - don't merge into config to avoid contamination
                valContext.options = options;
                // Add current result to context for interactive validators
                const currentResult = this.getMethodResult(testCase);
                valContext.currentResult = currentResult;

                result = await this.performValidation(valContext, config);
            }
            const endTime = Date.now();
            
            // Ensure findings is always an array
            const findings = result.findings || [];
            const actionsRequired = result.actionsRequired || [];
            
            // Write result directly to testCase
            await this.writeResult(testCase, method, {
                status: result.status || TestStatus.PENDING,
                extractedValue: result.extractedValue || '',
                findings: findings,
                actionsRequired: actionsRequired,
                evidence: result.evidence || {},
                validationTime: endTime - startTime,
                validatedBy: this.validatorName,
                timestamp: new Date().toISOString(),
                skipRemainingTests: result.skipRemainingTests // Preserve the skip flag
            });
        } catch (error) {
            await this.writeErrorResult(testCase, method, error);
        }
    }

    /**
     * Write validation result to testCase object
     * @param {Object} testCase - Test case object
     * @param {string} method - Validation method name
     * @param {Object} result - Validation result
     */
    async writeResult(testCase, method, result) {
        // Ensure validation.methods[method] exists
        if (!testCase.validation) {
            testCase.validation = { methods: {} };
        }
        if (!testCase.validation.methods) {
            testCase.validation.methods = {};
        }
        if (!testCase.validation.methods[method]) {
            testCase.validation.methods[method] = {};
        }
        
        // Write result to method
        testCase.validation.methods[method].result = result;
        
        // Note: Test-level status is calculated by ValidationEngine after all methods complete
    }

    /**
     * Write error result to testCase object
     * @param {Object} testCase - Test case object
     * @param {string} method - Validation method name
     * @param {Error} error - Error that occurred
     */
    async writeErrorResult(testCase, method, error) {
        await this.writeResult(testCase, method, {
            status: TestStatus.FAIL,
            findings: [`Validation error: ${error.message}`],
            actionsRequired: ['Fix validation error'],
            evidence: {
                error: error.message,
                stack: error.stack
            },
            extractedValue: '',
            validatedBy: this.validatorName,
            timestamp: new Date().toISOString()
        });
    }

    /**
     * Update test-level status based on all method results
     * Logic: 
     * - Required tests: FAIL if any method fails, WARNING if any warns, PASS if all pass, PENDING otherwise
     * - Optional tests: WARNING if any method fails, WARNING if any warns, PASS if all pass, PENDING otherwise
     * @param {Object} testCase - Test case object
     */
    async updateTestStatus(testCase) {
        const methods = testCase.validation?.methods || {};
        const methodResults = Object.values(methods)
            .map(m => m.result)
            .filter(r => r && r.status);
        
        if (methodResults.length === 0) {
            testCase.status = TestStatus.PENDING;
            return;
        }
        
        // Determine if this test is required based on current stage
        let isRequired = true; // Default to required
        try {
            if (this.context) {
                const metadata = await this.context.getMetadata();
                const validationStage = metadata.stage;
                const testCaseStage = testCase.requirement?.[validationStage] || {};
                isRequired = testCaseStage.required === true; // Only required if explicitly set to true
            }
        } catch (error) {
            // If we can't determine requirement status, default to required
            isRequired = true;
        }
        
        // Check for failures first
        if (methodResults.some(r => TestStatus.isFailing(r.status))) {
            // For optional tests, failures become warnings
            const newStatus = isRequired ? TestStatus.FAIL : TestStatus.WARNING;
            testCase.status = newStatus;
            return;
        }
        
        // Then check for warnings
        if (methodResults.some(r => TestStatus.isWarning(r.status))) {
            testCase.status = TestStatus.WARNING;
            return;
        }
        
        // Check if all methods have passed
        const allMethodsDefined = Object.keys(methods).length;
        const completedMethods = methodResults.length;
        
        if (completedMethods === allMethodsDefined && 
            methodResults.every(r => TestStatus.isPassing(r.status))) {
            testCase.status = TestStatus.PASS;
        } else {
            testCase.status = TestStatus.PENDING;
        }
    }


    /**
     * Get the test method from the testCase
     * @param {Object} testCase - Test case
     * @param {string} method - Method to check (optional, defaults to this validator's supported method)
     * @returns {Object|null}
     */
    getMethod(testCase, method = null) {
        const methodName = method || this.getSupportedMethod();
        const methodData = testCase.validation?.methods?.[methodName];
        return methodData || null;
    }


    /**
     * Get method config from testCase
     * @param {Object} testCase - Test case
     * @param {string} method - Method to check (optional, defaults to this validator's supported method)
     * @returns {Object|null}
     */
    getMethodConfig(testCase, method = null) {
        const methodData = this.getMethod(testCase, method);
        return methodData ? methodData.config || {} : {};
    }

    /**
     * Get method result from testCase
     * @param {Object} testCase - Test case
     * @param {string} method - Method to check (optional, defaults to this validator's supported method)
     * @returns {Object|null}
     */
    getMethodResult(testCase, method = null) {
        const methodData = this.getMethod(testCase, method);
        return methodData ? methodData.result || {} : {};
    }



    /**
     * Validate multiple test cases in batch
     * Results are written directly to testCase objects
     * @param {Array<Object>} testCases - Array of test cases
     * @param {Object} context - Input data for validation
     * @param {boolean} skipPassedTests - Whether to skip tests that already passed (default: true)
     * @returns {Promise<void>}
     */
    async validateBatch(context, testCases, options = {}) {
        const logger = require('../utils/logger');
        logger.debug(`[${this.validatorName}] Starting validateBatch for ${testCases.length} test cases...`);
        
        let validatedCount = 0;
        let skippedCount = 0;
        const method = this.getSupportedMethod();
        
        for (const testCase of testCases) {
            // Check if should skip
            if (options.skipPassedTests) {
                const existingResult = testCase.validation?.methods?.[method]?.result;
                if (existingResult && TestStatus.isPassing(existingResult.status)) {
                    skippedCount++;
                    continue; // Skip to next test
                }
            }
            
            try {
                await this.validate(context, testCase, options);            
                validatedCount++;
                
                // Check if user chose to skip remaining tests
                const result = testCase.validation?.methods?.[method]?.result;
                if (result?.skipRemainingTests) {
                    const remainingTests = testCases.length - validatedCount - skippedCount;
                    console.log(`❌ Skipping ${remainingTests} remaining tests in ${this.validatorName} due to user request`);
                    break; // Exit the loop, skipping remaining tests
                }
            } catch (error) {
                // Even if validate() itself throws unexpectedly, handle it
                logger.error(`[${this.validatorName}] Unexpected error in validateBatch for ${testCase.testNumber}:`, error.message);
                logger.error(error.stack);
                await this.writeErrorResult(testCase, this.getSupportedMethod(), error);
            }
        }
        
        logger.debug(`[${this.validatorName}] validateBatch completed: ${validatedCount} validated, ${skippedCount} skipped (already passed)`);
        
        // Cleanup after batch validation
        try {
            await this.cleanup();
        } catch (error) {
            console.error(`[${this.validatorName}] Error during cleanup:`, error.message);
            // Don't throw - cleanup errors shouldn't fail the validation
        }
    }
   

    /**
     * Create Documentation for Test Case
     * ===================================
     * 
     * Generates human-readable documentation for a test case based on the validator's
     * specific knowledge of its configuration and validation logic. Used by the
     * Microsoft Learn content generator to create comprehensive validation guidance.
     * 
     * Implementation Guidelines:
     * -------------------------
     * 1. **Method-Specific Guidance**: Explain what this validation method checks
     * 2. **Configuration Details**: Document required/optional config parameters
     * 3. **Expected Values**: Describe what constitutes valid/invalid values
     * 4. **Common Issues**: List frequent problems and solutions
     * 5. **Implementation Examples**: Provide code samples when helpful
     * 
     * Return Format:
     * -------------
     * ```javascript
     * {
     *   method: 'MANIFEST',
     *   description: 'This validation checks that...',
     *   requirements: ['Field must exist', 'Value must be non-empty'],
     *   implementation: {
     *     summary: 'Configure the manifest field...',
     *     examples: ['product.displayName', 'artifacts[0].name'],
     *     commonIssues: ['Field missing', 'Empty value']
     *   }
     * }
     * ```
     * 
     * @param {ValidatorContext} context - Validation context with test case and config
     * @param {Object} config - Method configuration from test case
     * @returns {Promise<Object>} - Documentation object for this validation method
     * @abstract
     */
    async createDocumentation(context, config) {
        return {
            method: this.getSupportedMethod(),
            description: `This validation uses the ${this.getSupportedMethod()} method to verify compliance requirements.`,
            requirements: ['Default implementation - override in subclass'],
            implementation: {
                summary: `Configure the ${this.getSupportedMethod()} validation method.`,
                examples: [],
                commonIssues: ['Not implemented in base class']
            }
        };
    }

    /**
     * Perform Validation Logic (ABSTRACT - MUST OVERRIDE)
     * ===================================================
     * 
     * Core validation logic implemented by each validator subclass.
     * Called by validate() after setup and before result writing.
     * 
     * Implementation Requirements:
     * ---------------------------
     * Return object with:
     * - status: 'PASS' | 'FAIL' | 'WARNING' | 'PENDING' | 'ERROR' | 'IGNORED'
     * - findings: Array of human-readable finding strings (each issue is separate)
     * - actionsRequired: Array of actions needed to fix issues (for FAIL/WARNING)
     * - extractedValue: Value extracted from manifest/URL/image (for audit trail)
     * - evidence: Additional data/screenshots/logs (optional)
     * 
     * Context Access:
     * --------------
     * - context.getManifest() - Get manifest object
     * - context.getAssetsDirectory() - Get assets folder path
     * - context.getWorkloadName() - Get workload identifier
     * - context.getMetadata() - Get validation metadata
     * - context.testCase - Current test case object
     * - context.config - Method-specific config from test case
     * - context.currentResult - Previous result (for re-validation)
     * 
     * @param {ValidatorContext} context - Validation context with test case and data access
     * @param {Object} config - Method configuration from test case (validation.methods[method].config)
     * @returns {Promise<Object>} - Validation result object
     * @abstract
     */
    async performValidation(context, config) {
        throw new Error(`performValidation() must be implemented by ${this.validatorName}`);
    }

    /**
     * Cleanup Validator Resources
     * ===========================
     * 
     * Optional lifecycle hook for releasing resources after validation.
     * Called after validateBatch() completes or validation ends.
     * 
     * Use cases:
     * - Close browser connections (InteractiveBaseValidator)
     * - Release file handles
     * - Clear caches
     * - Disconnect from services
     * 
     * Note: Errors in cleanup() are logged but don't fail validation.
     * 
     * @returns {Promise<void>}
     */
    async cleanup() {
        // Default implementation - no-op
        // Subclasses can override to clean up resources (close connections, browsers, etc.)
    }

    /**
     * Get the validation method this validator supports
     * Should be overridden by subclasses
     * @returns {string}
     */
    getSupportedMethod() {
        return this.method;
    }

    /**
     * Extract Manifest Value Using Field Path
     * =======================================
     * 
     * Safely extracts nested values from manifest using dot-notation paths.
     * Handles missing intermediate properties gracefully (returns undefined).
     * 
     * Examples:
     * - 'product.name' → manifest.product.name
     * - 'product.productDetail.publisher' → manifest.product.productDetail.publisher
     * - 'artifacts[0].name' → manifest.artifacts[0].name (if using array syntax)
     * 
     * Note: Does NOT handle array wildcards like 'artifacts[].name' - use
     * specific array element accessors or ImagesValidator for array paths.
     * 
     * @param {Object} manifest - Manifest object to extract from
     * @param {string} fieldPath - Dot-separated path (e.g., 'product.name')
     * @returns {*} - Extracted value or undefined if path doesn't exist
     */
    extractManifestValue(manifest, fieldPath) {
        if (!manifest || !fieldPath) return undefined;
        
        const parts = fieldPath.split('.');
        let value = manifest;
        
        for (const part of parts) {
            if (value === undefined || value === null) return undefined;
            value = value[part];
        }
        
        return value;
    }

    /**
     * Replace Placeholders with Actual Values
     * ========================================
     * 
     * Replaces placeholder variables in strings/arrays with actual values from context.
     * Supports dynamic validation based on workload/item being validated.
     * 
     * Supported Placeholders:
     * ----------------------
     * - **{{workloadName}}** - Replaced with workload display name
     * - **{{workloadId}}** - Replaced with workload ID (e.g., "2bit.dbt")
     * - **{{itemName}}** - Replaced with item display name (for item validations)
     * - **{{itemId}}** - Replaced with item ID (for item validations)
     * 
     * Example Usage:
     * -------------
     * ```javascript
     * // Single string:
     * const result = this.replacePlaceholders("{{workloadName}}", context);
     * // Returns: "dbt fabricator"
     * 
     * // Array of strings:
     * const results = this.replacePlaceholders(
     *   ["{{workloadName}}", "Microsoft Fabric"],
     *   context
     * );
     * // Returns: ["dbt fabricator", "Microsoft Fabric"]
     * 
     * // Field path with placeholder:
     * const path = this.replacePlaceholders(
     *   "artifacts.find(a => a.name === '{{itemName}}').displayName",
     *   context
     * );
     * // Returns: "artifacts.find(a => a.name === 'Decision').displayName"
     * ```
     * 
     * Value Resolution:
     * ----------------
     * - **Workload Name**: From manifest.product.productDetail.displayName (with locale resolution)
     * - **Workload ID**: From manifest.product.id or context.workloadId
     * - **Item Name**: From context.config.name or context.config.itemName
     * - **Item ID**: From context.config.itemId
     * 
     * Locale Resolution:
     * -----------------
     * - If displayName is a locale key (contains "::"), resolves from locale strings
     * - Fallback: Uses key without package prefix, replacing underscores with spaces
     * - Example: "2bit.dbt::Workload_Display_Name" → "Workload Display Name"
     * 
     * Fallback Behavior:
     * -----------------
     * - If placeholder value not found, keeps original placeholder
     * - Logs warning when placeholder cannot be resolved
     * - Continues processing with unresolved placeholders
     * 
     * @param {string|string[]} input - String or array of strings with potential placeholders
     * @param {ValidatorContext} context - Validation context with manifest and metadata
     * @returns {string|string[]} - Input with placeholders replaced by actual values
     */
    replacePlaceholders(input, context) {
        // Handle null/undefined input
        if (!input) {
            return input;
        }

        // Handle null/undefined context
        if (!context) {
            logger.warn(`⚠️  Warning: replacePlaceholders called with null context for input: ${input}`);
            return input; // Return unchanged if no context
        }

        // Get manifest from context
        const manifest = context.getManifest();
        const replacements = {};

        // Extract workload Name
        if (manifest?.product?.name) {
            replacements.workloadName = manifest.product.name;
        }

        // Extract item name (if validating an item)
        if (context.itemName) {
            replacements.itemName = context.itemName;
        }

                // Extract workload name from manifest (with locale resolution)
        if (manifest?.product?.productDetail?.displayName) {
            const displayName = manifest.product.productDetail.displayName;
            // Check if it's a locale key (contains "::")
            if (displayName.includes('::')) {
                // Try to resolve from locale
                const localeKey = displayName;
                const localeName = manifest.product?.locale?.name || 'en-US';
                const localeStrings = manifest.locale?.strings?.[localeName];
                if (localeStrings && localeStrings[localeKey]) {
                    replacements.workloadName = localeStrings[localeKey];
                } else {
                    // Fallback: use the key without package prefix
                    const parts = localeKey.split('::');
                    replacements.workloadDisplayName = parts[parts.length - 1].replace(/_/g, ' ');
                }
            } else {
                replacements.workloadDisplayName = displayName;
            }
        }

        // Helper function to replace placeholders in a single string
        const replaceInString = (str) => {
            if (typeof str !== 'string') {
                return str;
            }

            let result = str;
            
            // Replace each available placeholder
            Object.keys(replacements).forEach(key => {
                const placeholder = `{{${key}}}`;
                if (result.includes(placeholder)) {
                    // Use regex with global flag to replace all occurrences
                    result = result.replace(new RegExp(placeholder.replace(/[{}]/g, '\\$&'), 'g'), replacements[key]);
                }
            });

            // Log warning if placeholder couldn't be resolved
            const unresolvedMatch = result.match(/{{([^}]+)}}/);
            if (unresolvedMatch) {
                logger.warn(`⚠️  Warning: Could not resolve placeholder {{${unresolvedMatch[1]}}} in ${this.validatorName}`);
            }

            return result;
        };

        // Handle array input
        if (Array.isArray(input)) {
            return input.map(replaceInString);
        }

        // Handle string input
        return replaceInString(input);
    }


}

module.exports = BaseValidator;
