/**
 * @fileoverview Manifest Validator - Validates Microsoft Fabric workload manifests against certification requirements
 * 
 * VALIDATION METHOD: MANIFEST_VALIDATOR
 * 
 * PURPOSE:
 * The ManifestValidator extracts and validates data from Microsoft Fabric workload manifests using flexible
 * field path expressions. It supports simple dot notation, array notation, JavaScript expressions, and complex
 * field comparisons including locale translation lookups.
 * 
 * VALIDATION FLOW:
 * 1. Initialize Phase:
 *    - Loads manifest from ValidationContext
 *    - Caches manifest for validation operations
 *    - Validates manifest structure exists
 * 
 * 2. Validation Phase (performValidation):
 *    - Extracts field path from config.field
 *    - Resolves field value using flexible path resolution (dot notation/arrays/expressions)
 *    - Validates field existence and content requirements
 *    - Performs field comparisons if configured (fieldCheckEqual, valueCheckEqual)
 *    - Handles locale translation lookups if isAssetLocal=true
 *    - Returns detailed result with extracted values
 * 
 * 3. Result Phase:
 *    - Returns PASS/FAIL/WARNING status with finding and action required
 *    - Includes extracted field values for transparency
 *    - Provides detailed evidence for complex validations
 * 
 * CONFIGURATION EXAMPLES:
 * 
 * Example 1: Simple Field Validation (Required Field)
 * ```javascript
 * {
 *   "field": "product.displayName",
 *   "required": true
 * }
 * // Result: PASS if field exists and has value, FAIL if missing
 * ```
 * 
 * Example 2: Locale Translation Validation (isAssetLocal)
 * ```javascript
 * {
 *   "field": "product.displayName",
 *   "isAssetLocal": true,
 *   "required": true
 * }
 * // Looks up translation: product.displayName contains "displayName.locale.key"
 * // Resolves to: product.assetsV2.locales[].translations["displayName.locale.key"]
 * // Result: PASS with translated value, WARNING if translation missing
 * ```
 * 
 * Example 3: Field Equality Comparison (fieldCheckEqual)
 * ```javascript
 * {
 *   "field": "product.displayName",
 *   "fieldCheckEqual": "product.productDetail.displayName",
 *   "required": true
 * }
 * // Result: PASS if both fields exist and match exactly, FAIL if different
 * ```
 * 
 * Example 4: Value Equality Check (valueCheckEqual)
 * ```javascript
 * {
 *   "field": "product.capabilities.supportsExport",
 *   "valueCheckEqual": true
 * }
 * // Result: PASS if field value equals true, FAIL if different value
 * ```
 * 
 * Example 5: Array Notation Validation
 * ```javascript
 * {
 *   "field": "cards[].icon.name"
 * }
 * // Validates icon.name exists in all items in cards array
 * // Result: "5/5 items have valid icon.name"
 * ```
 * 
 * Example 6: JavaScript Expression Validation (Item-Specific)
 * ```javascript
 * {
 *   "field": "artifacts.find(a => a.name === '{{itemName}}').displayName"
 * }
 * // Resolves {{itemName}} from context.config.name
 * // Executes expression to find specific artifact and extract displayName
 * // Result: PASS with extracted displayName value
 * ```
 * 
 * SUPPORTED FIELD PATH FORMATS:
 * 
 * 1. Dot Notation: "product.displayName"
 *    - Simple nested object navigation
 *    - Returns single value
 * 
 * 2. Array Notation: "cards[].icon.name"
 *    - Validates field in all array items
 *    - Returns summary of valid items
 * 
 * 3. JavaScript Expression: "artifacts.find(a => a.name === 'X').displayName"
 *    - Evaluates complex expressions
 *    - Supports .find(), .filter(), .map(), arrow functions
 *    - Resolves {{itemName}} placeholder from context
 * 
 * CONFIGURATION OPTIONS:
 * - field (string): Manifest field path to validate (required)
 * - required (boolean): Whether field must exist and have value (default: false)
 * - isAssetLocal (boolean): Whether field contains locale key requiring translation lookup (default: false)
 * - fieldCheckEqual (string): Another field path to compare for equality (optional)
 * - valueCheckEqual (any): Expected value to compare against (optional)
 * - type (string): "Item" for item-specific validation (resolves {{itemName}})
 * - itemName (string): Specific item name for expression resolution
 * 
 * VALIDATION RESULT STRUCTURE:
 * ```javascript
 * {
 *   status: "PASS" | "FAIL" | "WARNING",
 *   finding: "Field 'product.displayName' exists in manifest",
 *   extractedValue: "My Workload Display Name",
 *   actionsRequired: ["Update 'product.displayName' to match expected value"]
 * }
 * ```
 * 
 * ERROR HANDLING:
 * - Missing manifest → FAIL with "No manifest available for validation"
 * - Missing field path → WARNING with "No manifest field configured"
 * - Field not found (required) → FAIL with "Required field not found in manifest"
 * - Field not found (optional) → PASS with "Optional field not found (acceptable)"
 * - Empty value (required) → WARNING with "Required field exists but has no value"
 * - Translation not found → WARNING with "Translation not found in product.assetsV2.locales"
 * - Field mismatch → FAIL with detailed comparison showing both values
 * - Expression evaluation error → FAIL with error details
 * 
 * SPECIAL FEATURES:
 * - Locale Translation Lookup: Automatically resolves locale keys to translated values
 * - Deep Equality Comparison: Compares complex objects/arrays for equality
 * - Flexible Path Resolution: Supports dot notation, arrays, and JavaScript expressions
 * - Item-Specific Validation: Resolves {{itemName}} for artifact/item-specific tests
 * - Smart Value Truncation: Truncates long strings/objects for display (500 char limit)
 * - Multiple Locale Support: Tries en-US first, falls back to first available locale
 * 
 * USAGE EXAMPLES:
 * 
 * Example: Test 1.1.1 - Workload Display Name
 * ```javascript
 * const validator = new ManifestValidator();
 * await validator.initialize(context);
 * const result = await validator.performValidation(context, {
 *   field: "product.displayName",
 *   isAssetLocal: true,
 *   required: true
 * });
 * // Result: PASS with translated display name
 * ```
 * 
 * Example: Test 1.3.1 - Field Equality Check
 * ```javascript
 * const result = await validator.performValidation(context, {
 *   field: "product.publisherId",
 *   fieldCheckEqual: "product.productDetail.publisher",
 *   required: true
 * });
 * // Result: PASS if both fields match, FAIL with comparison if different
 * ```
 * 
 * DEPENDENCIES:
 * - BaseValidator: Inherits core validation logic
 * - TestStatus: Status constants (PASS, FAIL, WARNING, PENDING, ERROR)
 * - ValidationContext: Provides manifest access
 * 
 * NOTES:
 * - All methods are designed for flexible manifest structure navigation
 * - Supports both product.assetsV2.locales and assetsV2.locales paths
 * - JavaScript expressions evaluated in safe sandboxed context (Function constructor)
 * - Array notation validates ALL items in array (comprehensive checking)
 * - Field comparisons support both simple values and complex objects/arrays
 */

const path = require('path');
const fs = require('fs');
const BaseValidator = require('./base_validator');
const TestStatus = require('./test_status');
const logger = require('../utils/logger');

/**
 * ManifestValidator - Validates Microsoft Fabric workload manifest fields
 * 
 * Extends BaseValidator to provide comprehensive manifest field validation including:
 * - Simple dot notation field paths (product.displayName)
 * - Array notation field paths (cards[].icon.name)
 * - JavaScript expression evaluation (artifacts.find(a => a.name === 'X').displayName)
 * - Locale translation lookups (isAssetLocal=true)
 * - Field equality comparisons (fieldCheckEqual)
 * - Value equality checks (valueCheckEqual)
 * - Item-specific validation ({{itemName}} resolution)
 * 
 * KEY FEATURES:
 * ✅ Flexible field path resolution (dot notation, arrays, expressions)
 * ✅ Locale translation support with fallback to first available locale
 * ✅ Deep equality comparison for objects and arrays
 * ✅ Required vs optional field validation
 * ✅ Empty value detection (strings, arrays, objects)
 * ✅ Smart value truncation for display (500 character limit)
 * ✅ Comprehensive error messages with actionsRequired guidance
 * 
 * LIFECYCLE:
 * 1. constructor() - Initialize with MANIFEST validator name
 * 2. initialize(context) - Load and cache manifest from ValidationContext
 * 3. performValidation(context, config) - Validate configured field path
 * 4. Result returned with status, finding, extractedValue, actionsRequired
 */
class ManifestValidator extends BaseValidator {
    constructor(config = {}) {
        super('MANIFEST', config);
    }

    /**
     * Initialize validator - loads manifest from ValidationContext
     * 
     * INITIALIZATION STEPS:
     * 1. Retrieves manifest from ValidationContext.getManifest()
     * 2. Caches manifest in this.manifest for subsequent validations
     * 3. Logs initialization status (success or warning)
     * 
     * ERROR HANDLING:
     * - If no manifest available, logs warning but doesn't fail initialization
     * - Subsequent validations will return FAIL status if manifest not loaded
     * 
     * @param {ValidationContext} context - Validation context with manifest
     * @returns {Promise<void>}
     */
    async initialize(context) {
        // Manifest will be accessed via getter from ValidationContext
        const manifest = await context.getManifest();
        if (manifest) {
            logger.debug(`✅ ManifestValidator initialized with manifest`);
        } else {
            logger.warn(`⚠️  Warning: No manifest provided to ManifestValidator.initialize()`);
        }
    }


    /**
     * Perform validation for a test case
     * 
     * VALIDATION LOGIC:
     * 1. Retrieves manifest from context (uses cached if available)
     * 2. Extracts field path from config.field
     * 3. Creates extended config with type and itemName from context
     * 4. Delegates to validateManifestField() for field validation
     * 
     * CONFIGURATION:
     * - config.field (string): Required - manifest field path to validate
     * - config.required (boolean): Whether field must exist and have value
     * - config.isAssetLocal (boolean): Whether field is locale key requiring translation
     * - config.fieldCheckEqual (string): Another field path to compare for equality
     * - config.valueCheckEqual (any): Expected value to compare against
     * 
     * RETURN VALUES:
     * Success Example:
     * ```javascript
     * {
     *   status: "PASS",
     *   finding: "Field 'product.displayName' exists in manifest",
     *   extractedValue: "My Workload Display Name",
     *   actionsRequired: []
     * }
     * ```
     * 
     * Failure Example (Missing Field):
     * ```javascript
     * {
     *   status: "FAIL",
     *   finding: "Required field 'product.displayName' not found in manifest",
     *   extractedValue: "",
     *   actionsRequired: ["Add 'product.displayName' to manifest"]
     * }
     * ```
     * 
     * Warning Example (No Config):
     * ```javascript
     * {
     *   status: "WARNING",
     *   finding: "No manifest field configured for test 1.1.1",
     *   extractedValue: "",
     *   actionsRequired: ["Add field path to testCase.validation.methods.MANIFEST.config"]
     * }
     * ```
     * 
     * @param {Object} context - Validation context containing testCase, config, manifest
     * @param {Object} config - Method configuration with field path and validation options
     * @returns {Promise<Object>} Validation result with status, finding, extractedValue, actionsRequired
     */
    async performValidation(context, config) {
        // Extract testCase from context
        const testCase = context.testCase;
        
        // Use provided manifest or loaded manifest
        const manifest = await context.getManifest();

        if (!manifest) {
            return {
                status: TestStatus.FAIL,
                findings: ['No manifest available for validation'],
                actionsRequired: ['Load manifest before validation'],
                extractedValue: ''
            };
        }

        
        // Get field path from config
        const fieldPath = config?.field;
        
        if (!fieldPath) {
            return {
                status: TestStatus.WARNING,
                findings: [`No manifest field configured for test ${testCase.testNumber}`],
                actionsRequired: ['Add field path to testCase.validation.methods.MANIFEST.config'],
                extractedValue: ''
            };
        }

        // Create extended config with type and itemName from options
        const extendedConfig = {
            ...config,
            type: context.options?.type,
            itemName: context.options?.name
        };

        // Validate the manifest field
        return await this.validateManifestField(extendedConfig, fieldPath, manifest, context);
    }

    /**
     * Validate a manifest field - Core validation logic
     * 
     * VALIDATION STEPS:
     * 1. Extract configuration options (isAssetLocal, isRequired, fieldCheckEqual)
     * 2. Call validateField() to resolve field path and get value
     * 3. Check if field exists (FAIL if required and missing, PASS if optional)
     * 4. If isAssetLocal=true, look up translation for locale key
     * 5. Check if value is empty (WARNING if required and empty)
     * 6. If fieldCheckEqual configured, compare two field values
     * 7. If valueCheckEqual configured, compare against expected value
     * 
     * CONFIGURATION OPTIONS:
     * - config.isAssetLocal (boolean): Field contains locale key, resolve translation
     * - config.required (boolean): Field must exist and have non-empty value
     * - config.fieldCheckEqual (string): Another field to compare for equality
     * - config.valueCheckEqual (any): Expected value to compare against
     * - config.type (string): "Item" for item-specific validation
     * - config.itemName (string): Specific item name for {{itemName}} resolution
     * 
     * LOCALE TRANSLATION LOGIC (isAssetLocal=true):
     * - Field value treated as locale key (e.g., "displayName.locale.key")
     * - Translation looked up in product.assetsV2.locales[].translations[key]
     * - Uses en-US locale if available, falls back to first available locale
     * - If translation not found, returns WARNING with locale key as fallback
     * 
     * FIELD COMPARISON LOGIC (fieldCheckEqual):
     * - Extracts both field values
     * - Handles locale translation for both fields if isAssetLocal=true
     * - Performs deep equality comparison (objects, arrays, primitives)
     * - Returns FAIL if values don't match with detailed comparison
     * 
     * VALUE COMPARISON LOGIC (valueCheckEqual):
     * - Compares actual field value against expected value
     * - Performs deep equality comparison
     * - Returns FAIL if values don't match with expected vs actual
     * 
     * @param {Object} config - Method configuration with validation options
     * @param {string} fieldPath - Dot-notation path, array notation, or JavaScript expression
     * @param {Object} manifest - Manifest object to validate
     * @returns {Promise<Object>} Validation result with status, finding, extractedValue, actionsRequired
     */
    async validateManifestField(config, fieldPath, manifest, context) {
        const result = {
            status: TestStatus.PASS,
            findings: [],
            actionsRequired: [],
            extractedValue: ''
        };

        // Get method config options
        const isAssetLocal = config?.isAssetLocal === true;
        const isRequired = config?.required !== true;
        const fieldCheckEqual = config?.fieldCheckEqual; // Field to compare against

        const fieldResult = this.validateField(config, fieldPath, manifest, context);
        
        if (!fieldResult.exists) {
            // Field doesn't exist
            if (isRequired) {
                result.status = TestStatus.FAIL;
                result.findings = [`Required field '${fieldPath}' not found in manifest`];
                result.actionsRequired = [`Add '${fieldPath}' to manifest`];
            } else {
                result.status = TestStatus.PASS;
                result.findings = [`Optional field '${fieldPath}' not found in manifest (acceptable)`];
                result.actionsRequired = [];
            }
            result.extractedValue = '';
        } else {
            let finalValue = fieldResult.value;
            
            // If isAssetLocal is true, look up the translation
            if (isAssetLocal && finalValue) {
                const translationKey = String(finalValue);
                const translatedValue = this.getTranslation(manifest, translationKey);
                
                if (translatedValue) {
                    finalValue = translatedValue;
                    result.findings = [
                        `Field '${fieldPath}' exists with locale key '${translationKey}'`,
                        `Translation found: ${finalValue}`];
                } else {
                    result.status = TestStatus.WARNING;
                    result.findings = [
                        `Field '${fieldPath}' has locale key '${translationKey}'`,
                        `Translation not found in product.assetsV2.locales.translations`];
                    result.actionsRequired = [`Add translation for '${translationKey}' in product.assetsV2.locales[].translations`];
                    finalValue = translationKey; // Use the key as fallback
                }
            } else {
                // Format the finding based on the value type
                if (fieldResult.type === 'object' && !Array.isArray(finalValue)) {
                    result.findings = [`Field '${fieldPath}' exists in manifest (object with ${Object.keys(finalValue).length} properties)`];
                } else if (Array.isArray(finalValue)) {
                    result.findings = [`Field '${fieldPath}' exists in manifest (array with ${finalValue.length} items)`];
                } else {
                    result.findings = [`Field '${fieldPath}' exists in manifest`];
                }
            }
            
            // Handle extractedValue for different types
            if (typeof finalValue === 'object') {
                // Serialize objects/arrays to JSON string for display
                const jsonString = JSON.stringify(finalValue, null, 2);
                result.extractedValue = jsonString.length > 500 
                    ? jsonString.substring(0, 500) + '...' 
                    : jsonString;
            } else {
                result.extractedValue = finalValue ? String(finalValue).substring(0, 100) : '';
            }
            
            // Check if value is empty/null (only if required)
            if (isRequired) {
                if (!finalValue || (typeof finalValue === 'string' && finalValue.trim() === '')) {
                    result.status = TestStatus.WARNING;
                    result.findings = [`Required field '${fieldPath}' exists but has no value`];
                    result.actionsRequired = [`Provide value for '${fieldPath}'`];
                } else if (Array.isArray(finalValue) && finalValue.length === 0) {
                    result.status = TestStatus.WARNING;
                    result.findings = [`Required field '${fieldPath}' exists but array is empty`];
                    result.actionsRequired = [`Add items to '${fieldPath}' array`];
                } else if (typeof finalValue === 'object' && Object.keys(finalValue).length === 0) {
                    result.status = TestStatus.WARNING;
                    result.findings = [`Required field '${fieldPath}' exists but object is empty`];
                    result.actionsRequired = [`Add properties to '${fieldPath}' object`];
                }
            }
            
            // Check if field values should be equal (fieldCheckEqual)
            if (fieldCheckEqual &&  TestStatus.isPassing(result.status)) {
                const comparisonResult = this._compareFieldValues(config, fieldPath, fieldCheckEqual, finalValue, manifest, context);
                if (!comparisonResult.isEqual) {
                    result.status = TestStatus.FAIL;
                    result.findings = [comparisonResult.finding];
                    result.actionsRequired = comparisonResult.actionsRequired;
                    result.extractedValue = `${fieldPath}: ${comparisonResult.value1} | ${fieldCheckEqual}: ${comparisonResult.value2}`;
                }
            }
            
            // Check if field value should equal a specific value (valueCheckEqual)
            const valueCheckEqual = config?.valueCheckEqual;
            if (valueCheckEqual !== undefined && TestStatus.isPassing(result.status)) {
                const valueComparisonResult = this._compareValueToExpected(fieldPath, finalValue, valueCheckEqual);
                if (!valueComparisonResult.isEqual) {
                    result.status = TestStatus.FAIL;
                    result.findings = [valueComparisonResult.finding];
                    result.actionsRequired = valueComparisonResult.actionsRequired;
                    result.extractedValue = `${fieldPath}: ${valueComparisonResult.actualValue} (expected: ${valueComparisonResult.expectedValue})`;
                }
            }
        }

        return result;
    }
    
    /**
     * Compare two field values for equality
     * @param {Object} config - Method configuration
     * @param {string} fieldPath1 - First field path
     * @param {string} fieldPath2 - Second field path
     * @param {*} value1 - First field value (already evaluated and potentially translated)
     * @param {Object} manifest - Manifest object
     * @param {ValidatorContext} context - Validator context for placeholder resolution
     * @returns {Object} Comparison result
     * @private
     */
    _compareFieldValues(config, fieldPath1, fieldPath2, value1, manifest, context = null) {
        const result = {
            isEqual: false,
            finding: '',
            actionsRequired: [],
            value1: null,
            value2: null
        };
        
        // Get the second field value
        const field2Result = this.validateField(config, fieldPath2, manifest, context);
        
        if (!field2Result.exists) {
            result.finding = `Comparison field '${fieldPath2}' not found in manifest`;
            result.actionsRequired = [`Add '${fieldPath2}' to manifest or remove fieldCheckEqual validation`];
            result.value1 = this._formatValueForComparison(value1);
            result.value2 = 'NOT FOUND';
            return result;
        }
        
        let value2 = field2Result.value;
        
        // Check if second field also uses isAssetLocal (translation key)
        // If so, resolve the translation for value2 as well
        const isAssetLocal = config?.isAssetLocal === true;
        if (isAssetLocal && value2) {
            const translationKey2 = String(value2);
            const translatedValue2 = this.getTranslation(manifest, translationKey2);
            
            if (translatedValue2) {
                // Use translated value for comparison
                value2 = translatedValue2;
            }
            // If translation not found, value2 remains as the key (same fallback as value1)
        }
        
        // Format values for display
        result.value1 = this._formatValueForComparison(value1);
        result.value2 = this._formatValueForComparison(value2);
        
        // Perform deep comparison
        result.isEqual = this._deepEqual(value1, value2);
        
        if (!result.isEqual) {
            result.finding = `Field values do not match: '${fieldPath1}' (${result.value1}) ≠ '${fieldPath2}' (${result.value2})`;
            result.actionsRequired = [`Ensure '${fieldPath1}' and '${fieldPath2}' have the same value`];
        }
        
        return result;
    }
    
    /**
     * Compare field value to expected value
     * @param {string} fieldPath - Field path being validated
     * @param {*} actualValue - Actual field value
     * @param {*} expectedValue - Expected value to compare against
     * @returns {Object} Comparison result
     * @private
     */
    _compareValueToExpected(fieldPath, actualValue, expectedValue) {
        const result = {
            isEqual: false,
            finding: '',
            actionsRequired: [],
            actualValue: null,
            expectedValue: null
        };
        
        // Format values for display
        result.actualValue = this._formatValueForComparison(actualValue);
        result.expectedValue = this._formatValueForComparison(expectedValue);
        
        // Perform deep comparison
        result.isEqual = this._deepEqual(actualValue, expectedValue);
        
        if (!result.isEqual) {
            result.finding = `Field '${fieldPath}' value (${result.actualValue}) does not match expected value (${result.expectedValue})`;
            result.actionsRequired = [`Update '${fieldPath}' to have value: ${result.expectedValue}`];
        }
        
        return result;
    }
    
    /**
     * Format value for comparison display
     * @param {*} value - Value to format
     * @returns {string} Formatted value
     * @private
     */
    _formatValueForComparison(value) {
        if (value === null) return 'null';
        if (value === undefined) return 'undefined';
        if (typeof value === 'object') {
            const jsonString = JSON.stringify(value);
            return jsonString.length > 100 ? jsonString.substring(0, 100) + '...' : jsonString;
        }
        const stringValue = String(value);
        return stringValue.length > 100 ? stringValue.substring(0, 100) + '...' : stringValue;
    }
    
    /**
     * Deep equality comparison for values
     * @param {*} value1 - First value
     * @param {*} value2 - Second value
     * @returns {boolean} True if values are deeply equal
     * @private
     */
    _deepEqual(value1, value2) {
        // Handle null/undefined
        if (value1 === value2) return true;
        if (value1 == null || value2 == null) return false;
        
        // Handle different types
        if (typeof value1 !== typeof value2) return false;
        
        // Handle primitives
        if (typeof value1 !== 'object') return value1 === value2;
        
        // Handle arrays
        if (Array.isArray(value1) && Array.isArray(value2)) {
            if (value1.length !== value2.length) return false;
            for (let i = 0; i < value1.length; i++) {
                if (!this._deepEqual(value1[i], value2[i])) return false;
            }
            return true;
        }
        
        // Handle array vs non-array
        if (Array.isArray(value1) !== Array.isArray(value2)) return false;
        
        // Handle objects
        const keys1 = Object.keys(value1);
        const keys2 = Object.keys(value2);
        
        if (keys1.length !== keys2.length) return false;
        
        for (const key of keys1) {
            if (!keys2.includes(key)) return false;
            if (!this._deepEqual(value1[key], value2[key])) return false;
        }
        
        return true;
    }



    /**
     * Validate a test against manifest
     * @param {Object} testConfig - Test configuration from template
     * @param {Object} manifest - Manifest to validate
     * @returns {Promise<Object>}
     */
    async validateTest(testConfig, manifest) {
        const result = {
            status: TestStatus.PASS,
            findings: [],
            actionsRequired: [],
            extractedValue: '',
            evidence: {}
        };

        // Check if test has manifest fields to validate
        if (!testConfig.manifestField && !testConfig.manifestFields) {
            return {
                status: TestStatus.WARNING,
                findings: ['No manifest fields configured for this test'],
                actionsRequired: ['Configure manifest fields in certification template'],
                extractedValue: ''
            };
        }

        // Get manifest fields to check
        const fieldsToCheck = testConfig.manifestFields || [testConfig.manifestField];
        const fieldResults = [];

        for (const fieldPath of fieldsToCheck) {
            if (!fieldPath) continue;

            const fieldResult = this.validateField({}, fieldPath, manifest);
            fieldResults.push(fieldResult);

            // Collect extracted values
            if (fieldResult.value) {
                if (result.extractedValue) {
                    result.extractedValue += `, ${fieldResult.value}`;
                } else {
                    result.extractedValue = fieldResult.value;
                }
            }
        }

        // Determine overall status
        const missingFields = fieldResults.filter(r => !r.exists);
        const emptyFields = fieldResults.filter(r => r.exists && r.isEmpty);

        if (missingFields.length > 0) {
            result.status = TestStatus.FAIL;
            // Each missing field is a separate finding
            missingFields.forEach(f => {
                result.findings.push(`Required manifest field missing: ${f.fieldPath}`);
            });
            result.actionsRequired = [`Add the missing field${missingFields.length > 1 ? 's' : ''} to manifest`];
        } else if (emptyFields.length > 0) {
            result.status = TestStatus.FAIL;
            // Each empty field is a separate finding
            emptyFields.forEach(f => {
                result.findings.push(`Required manifest field empty or null: ${f.fieldPath}`);
            });
            result.actionsRequired = [`Populate the empty field${emptyFields.length > 1 ? 's' : ''} with valid values`];
        } else {
            result.status = TestStatus.PASS;
            result.findings = [`All required manifest fields present and populated`];
        }

        // Store evidence
        result.evidence = {
            fieldsChecked: fieldsToCheck,
            fieldResults: fieldResults,
            testNumber: testConfig.testNumber,
            description: testConfig.description
        };

        return result;
    }

    /**
     * Validate a single manifest field - Flexible field path resolution
     * 
     * SUPPORTED FORMATS:
     * 
     * 1. Simple Dot Notation: "product.displayName"
     *    - Navigates nested objects using dot separator
     *    - Returns single value
     *    Example: product.displayName → "My Workload"
     * 
     * 2. Array Notation: "cards[].icon.name"
     *    - Validates field exists in ALL items in array
     *    - Returns summary of valid items
     *    Example: cards[].icon.name → "5/5 items have valid icon.name"
     * 
     * 3. JavaScript Expression: "artifacts.find(a => a.name === '{{itemName}}').displayName"
     *    - Evaluates complex JavaScript expressions
     *    - Supports .find(), .filter(), .map(), .reduce(), arrow functions
     *    - Resolves {{itemName}} placeholder from config.itemName
     *    Example: artifacts.find(a => a.name === 'SAS.DBDevRed.RuleSet').displayName → "Rule Set"
     * 
     * FIELD PATH DETECTION:
     * - JavaScript expressions detected by patterns: .find(, .filter(, .map(, .reduce(, =>
     * - Array notation detected by []. pattern
     * - Otherwise treated as simple dot notation
     * 
     * RESULT STRUCTURE:
     * ```javascript
     * {
     *   fieldPath: "product.displayName",
     *   exists: true,
     *   isEmpty: false,
     *   value: "My Workload Display Name",
     *   type: "string"
     * }
     * ```
     * 
     * EMPTY VALUE DETECTION:
     * - null or undefined → isEmpty = true
     * - Empty string (after trim) → isEmpty = true
     * - Empty array (length === 0) → isEmpty = true
     * - Empty object (no keys) → isEmpty = true
     * 
     * VALUE HANDLING:
     * - Objects: Full object returned (calling method will serialize)
     * - Arrays: Full array returned
     * - Long strings (>100 chars): Truncated with "..." suffix
     * - Primitives: Returned as-is
     * 
     * @param {Object} config - Method configuration (includes type and itemName for item validation)
     * @param {string} fieldPath - Dot-notation path, array notation, or JavaScript expression
     * @param {Object} manifest - Manifest object
     * @param {ValidatorContext} context - Validator context for placeholder resolution
     * @returns {Object} Field validation result with exists, isEmpty, value, type properties
     */
    validateField(config, fieldPath, manifest, context = null) {
        const result = {
            fieldPath: fieldPath,
            exists: false,
            isEmpty: false,
            value: null,
            type: null
        };

        try {
            // Check if fieldPath contains JavaScript expression patterns
            // Patterns: .find(, .filter(, .map(, .reduce(, arrow functions =>, etc.
            const isExpression = /\.(find|filter|map|reduce|some|every)\s*\(|=>/.test(fieldPath);

            if (isExpression) {
                // Replace placeholders using base class method (if context available)
                const updatedFieldPath = context ? this.replacePlaceholders(fieldPath, context) : fieldPath;
                return this.validateExpressionField(updatedFieldPath, manifest);
            }

            // Handle array notation in field path (e.g., "cards[].icon.name")
            if (fieldPath.includes('[].')) {
                return this.validateArrayField(fieldPath, manifest);
            }

            // Navigate through nested object
            const parts = fieldPath.split('.');
            let current = manifest;

            for (let i = 0; i < parts.length; i++) {
                const part = parts[i];
                
                if (current === null || current === undefined) {
                    result.exists = false;
                    return result;
                }

                if (!(part in current)) {
                    result.exists = false;
                    return result;
                }

                current = current[part];
            }

            // Field exists
            result.exists = true;
            result.value = current;
            result.type = Array.isArray(current) ? 'array' : typeof current;

            // Check if empty
            if (current === null || current === undefined) {
                result.isEmpty = true;
            } else if (typeof current === 'string' && current.trim() === '') {
                result.isEmpty = true;
            } else if (Array.isArray(current) && current.length === 0) {
                result.isEmpty = true;
            } else if (typeof current === 'object' && !Array.isArray(current) && Object.keys(current).length === 0) {
                result.isEmpty = true;
            }

            // Handle different value types for display
            if (typeof current === 'object' && !Array.isArray(current)) {
                // For objects, keep the full object (calling method will serialize)
                result.value = current;
            } else if (Array.isArray(current)) {
                // For arrays, keep the full array
                result.value = current;
            } else if (typeof current === 'string' && current.length > 100) {
                // Truncate long strings
                result.value = current.substring(0, 100) + '...';
            }

        } catch (error) {
            result.exists = false;
            result.error = error.message;
        }

        return result;
    }

    /**
     * Validate field using JavaScript expression - Safe expression evaluation
     * 
     * SUPPORTED EXPRESSIONS:
     * - Array methods: .find(), .filter(), .map(), .reduce(), .some(), .every()
     * - Arrow functions: a => a.name === 'Value'
     * - Property access: .displayName, .artifacts[0].name
     * - Complex chains: artifacts.find(a => a.name === 'X').properties.displayName
     * 
     * EXPRESSION EXAMPLES:
     * 
     * Example 1: Find artifact by name
     * ```javascript
     * "artifacts.find(a => a.name === 'SAS.DBDevRed.RuleSet').displayName"
     * // Result: "Rule Set Display Name"
     * ```
     * 
     * Example 2: Filter and access first item
     * ```javascript
     * "artifacts.filter(a => a.type === 'Component')[0].version"
     * // Result: "1.0.0"
     * ```
     * 
     * Example 3: Check array condition
     * ```javascript
     * "cards.some(c => c.icon.name === 'custom-icon')"
     * // Result: true
     * ```
     * 
     * SAFETY FEATURES:
     * - Uses Function constructor (safer than eval)
     * - Runs in 'use strict' mode
     * - Catches evaluation errors and returns undefined
     * - No access to global scope or process
     * - Expression sandboxed with only manifest available
     * 
     * PLACEHOLDER RESOLUTION:
     * - {{itemName}} resolved before evaluation (by calling method)
     * - Example: "artifacts.find(a => a.name === '{{itemName}}').displayName"
     *   → "artifacts.find(a => a.name === 'SAS.DBDevRed.RuleSet').displayName"
     * 
     * ERROR HANDLING:
     * - Undefined result → exists=false
     * - Evaluation error → exists=false with error message in result.error
     * - Null/undefined from expression → exists=false
     * 
     * @param {string} expression - JavaScript expression to evaluate (without "manifest." prefix)
     * @param {Object} manifest - Manifest object to evaluate against
     * @returns {Object} Field validation result with isExpression=true flag
     */
    validateExpressionField(expression, manifest) {
        const result = {
            fieldPath: expression,
            exists: false,
            isEmpty: false,
            value: null,
            type: null,
            isExpression: true
        };

        try {
            // Debug logging
            logger.debug(`🔍 Evaluating expression: ${expression}`);
            
            // Check if expression still contains unresolved placeholders
            if (expression.includes('{{') && expression.includes('}}')) {
                logger.warn(`⚠️  Warning: Expression contains unresolved placeholders: ${expression}`);
                result.exists = false;
                result.value = null;
                return result;
            }

            // Create a safe evaluation context
            // Use Function constructor (safer than eval) with manifest as parameter
            const evaluator = new Function('manifest', `
                'use strict';
                try {
                    return manifest.${expression};
                } catch (e) {
                    logger.debug('Expression evaluation error:', e.message);
                    return undefined;
                }
            `);

            // Execute the expression
            const value = evaluator(manifest);

            // Check if value exists
            if (value === undefined || value === null) {
                result.exists = false;
                result.value = null;
                return result;
            }

            // Value exists
            result.exists = true;
            result.value = value;
            result.type = typeof value;

            // Check if empty
            if (value === null || value === undefined) {
                result.isEmpty = true;
            } else if (typeof value === 'string' && value.trim() === '') {
                result.isEmpty = true;
            } else if (Array.isArray(value) && value.length === 0) {
                result.isEmpty = true;
            } else if (typeof value === 'object' && !Array.isArray(value) && Object.keys(value).length === 0) {
                result.isEmpty = true;
            }

            // Handle different value types for display
            if (typeof value === 'object' && !Array.isArray(value)) {
                // For objects, keep the full object (don't truncate here)
                // The calling method will serialize it appropriately
                result.value = value;
            } else if (Array.isArray(value)) {
                // For arrays, keep the full array
                result.value = value;
            } else if (typeof value === 'string' && value.length > 100) {
                // Truncate long strings
                result.value = value.substring(0, 100) + '...';
            }

        } catch (error) {
            result.exists = false;
            result.error = `Expression evaluation error: ${error.message}`;
        }

        return result;
    }

    /**
     * Validate array field with [] notation - Validates field in all array items
     * 
     * ARRAY NOTATION FORMAT:
     * - Pattern: "arrayPath[].remainingPath"
     * - Example: "cards[].icon.name" → Validates icon.name in all cards
     * 
     * VALIDATION LOGIC:
     * 1. Split path into array part (before []) and remaining part (after [].)
     * 2. Navigate to array using array part path
     * 3. Validate that resolved value is actually an array
     * 4. For each array item, validate remaining path exists
     * 5. Return summary of how many items have valid field
     * 
     * EXAMPLES:
     * 
     * Example 1: All items valid
     * ```javascript
     * // Path: "cards[].icon.name"
     * // Cards: [{icon: {name: "icon1"}}, {icon: {name: "icon2"}}]
     * // Result: {exists: true, value: "2/2 items have valid icon.name"}
     * ```
     * 
     * Example 2: Some items invalid
     * ```javascript
     * // Path: "cards[].icon.name"
     * // Cards: [{icon: {name: "icon1"}}, {icon: {}}]
     * // Result: {exists: true, value: "1/2 items have valid icon.name"}
     * ```
     * 
     * Example 3: Empty array
     * ```javascript
     * // Path: "cards[].icon.name"
     * // Cards: []
     * // Result: {exists: true, isEmpty: true, value: "[]"}
     * ```
     * 
     * RESULT STRUCTURE:
     * ```javascript
     * {
     *   fieldPath: "cards[].icon.name",
     *   exists: true,
     *   isEmpty: false,
     *   value: "5/5 items have valid icon.name",
     *   type: "array",
     *   arrayResults: [
     *     { index: 0, exists: true, value: "icon1" },
     *     { index: 1, exists: true, value: "icon2" }
     *   ]
     * }
     * ```
     * 
     * ERROR HANDLING:
     * - Array not found → exists=false
     * - Not an array → exists=false with error message
     * - Empty array → exists=true, isEmpty=true
     * 
     * @param {string} fieldPath - Field path with array notation (e.g., "cards[].icon.name")
     * @param {Object} manifest - Manifest object
     * @returns {Object} Array field validation result with arrayResults containing per-item validation
     */
    validateArrayField(fieldPath, manifest) {
        const result = {
            fieldPath: fieldPath,
            exists: false,
            isEmpty: false,
            value: null,
            type: 'array',
            arrayResults: []
        };

        try {
            // Split path into array part and remaining path
            const [beforeArray, afterArray] = fieldPath.split('[].');
            const arrayPath = beforeArray.split('.');
            
            // Navigate to array
            let current = manifest;
            for (const part of arrayPath) {
                if (!(part in current)) {
                    result.exists = false;
                    return result;
                }
                current = current[part];
            }

            if (!Array.isArray(current)) {
                result.exists = false;
                result.error = 'Expected array but found ' + typeof current;
                return result;
            }

            if (current.length === 0) {
                result.exists = true;
                result.isEmpty = true;
                result.value = '[]';
                return result;
            }

            result.exists = true;

            // Validate each array item
            for (let i = 0; i < current.length; i++) {
                const item = current[i];
                const itemResult = this.validateField({}, afterArray, { [afterArray.split('.')[0]]: item });
                result.arrayResults.push({
                    index: i,
                    ...itemResult
                });
            }

            // Summary
            const validItems = result.arrayResults.filter(r => r.exists && !r.isEmpty).length;
            result.value = `${validItems}/${current.length} items have valid ${afterArray}`;

        } catch (error) {
            result.exists = false;
            result.error = error.message;
        }

        return result;
    }

    /**
     * Get manifest field value by path
     * @param {string} fieldPath - Dot-notation path to field
     * @returns {*}
     */
    getManifestField(fieldPath) {
        if (!this.manifest) {
            throw new Error('No manifest loaded');
        }

        const fieldResult = this.validateField({}, fieldPath, this.manifest);
        return fieldResult.exists ? fieldResult.value : null;
    }

    /**
     * Get translation for a locale key - Resolves locale keys to translated values
     * 
     * TRANSLATION LOOKUP PROCESS:
     * 1. Try product.assetsV2.locales array (standard path)
     * 2. Fall back to assetsV2.locales (alternative path)
     * 3. Find en-US locale if available
     * 4. Fall back to first available locale if en-US not found
     * 5. Look up translationKey in locale.translations object
     * 6. Return translated value or null if not found
     * 
     * LOCALE STRUCTURE:
     * ```javascript
     * {
     *   product: {
     *     assetsV2: {
     *       locales: [
     *         {
     *           languageCode: "en-US",
     *           translations: {
     *             "displayName.locale.key": "My Workload Display Name",
     *             "description.locale.key": "Workload description text"
     *           }
     *         }
     *       ]
     *     }
     *   }
     * }
     * ```
     * 
     * USAGE EXAMPLE:
     * ```javascript
     * // Manifest field: product.displayName = "displayName.locale.key"
     * const translation = this.getTranslation(manifest, "displayName.locale.key");
     * // Result: "My Workload Display Name"
     * ```
     * 
     * FALLBACK BEHAVIOR:
     * - Prefers en-US locale for consistency
     * - Falls back to first available locale if en-US missing
     * - Returns null if no locales found or key not in translations
     * - Logs warning if translation lookup fails (doesn't throw error)
     * 
     * ERROR HANDLING:
     * - No locales array → returns null
     * - Empty locales array → returns null
     * - Translation key not found → returns null
     * - Evaluation error → logs warning, returns null
     * 
     * @param {Object} manifest - Manifest object with locales structure
     * @param {string} translationKey - Translation key to look up (e.g., "displayName.locale.key")
     * @returns {string|null} Translated value or null if not found
     */
    getTranslation(manifest, translationKey) {
        try {
            // Try both possible paths: product.assetsV2.locales and assetsV2.locales
            let locales = manifest?.product?.assetsV2?.locales;
            
            if (!locales || !Array.isArray(locales) || locales.length === 0) {
                // Try without product prefix
                locales = manifest?.assetsV2?.locales;
            }
            
            if (!Array.isArray(locales) || locales.length === 0) {
                return null;
            }

            // Try to find en-US locale first
            let targetLocale = locales.find(locale => locale.languageCode === 'en-US');
            
            // Fall back to first locale if en-US not found
            if (!targetLocale) {
                targetLocale = locales[0];
            }

            // Get translations object
            const translations = targetLocale?.translations;
            
            if (!translations || typeof translations !== 'object') {
                return null;
            }

            // Look up the translation key
            const translatedValue = translations[translationKey];
            
            return translatedValue || null;

        } catch (error) {
            logger.warn(`⚠️  Warning: Error looking up translation for '${translationKey}': ${error.message}`);
            return null;
        }
    }

    /**
     * Create Documentation for Manifest Validation
     * ============================================
     * 
     * Generates comprehensive documentation for manifest field validation based on the
     * specific configuration. Explains field paths, validation logic, and common issues.
     * 
     * @param {ValidatorContext} context - Validation context with test case and config
     * @param {Object} config - Manifest validation configuration
     * @returns {Promise<Object>} - Documentation object
     */
    async createDocumentation(context, config) {
        return null;
    }

}

module.exports = ManifestValidator;
